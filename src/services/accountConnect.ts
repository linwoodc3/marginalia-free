import type { HttpRequest } from './githubDeviceFlow';
import { CONNECTOR_SIGN_IN_RETURN_ADDRESS, emptyConnector, GMAIL_MCP_URL, type ConnectorConfig, type ConnectorSignIn } from './connectors';
import { signInConnector, signInWithApp } from './connectorSignIn';
import type { SignInApp } from './signInApps';
import { GRAPH, MICROSOFT_AUTHORITY, MICROSOFT_IT_SCOPES, microsoftScopesFor, type MicrosoftAccountKind } from '../agent/microsoftGraph';

import { t } from '../i18n/t';
/**
 * One-click account connections for people who don't code: Google (Gmail, Calendar, Drive)
 * and Microsoft (Outlook, Calendar, OneDrive) through Marginalia's own sign-in apps, and
 * services whose official servers let Marginalia register itself (no app, no key, no third party).
 * Every path signs in through connectorSignIn, so OpenCode, Claude Code and Codex share it.
 */

export const GOOGLE_CALENDAR_MCP_URL = 'https://calendarmcp.googleapis.com/mcp/v1';
export const GOOGLE_DRIVE_MCP_URL = 'https://drivemcp.googleapis.com/mcp/v1';
/** Read Gmail and Drive; read calendars and manage events. Gmail compose also permits sending, so it is excluded. */
export const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
].join(' ');

export const GOOGLE_SERVICES = [
  { name: 'gmail', label: 'Gmail', url: GMAIL_MCP_URL },
  { name: 'google-calendar', label: 'Google Calendar', url: GOOGLE_CALENDAR_MCP_URL },
  { name: 'google-drive', label: 'Google Drive', url: GOOGLE_DRIVE_MCP_URL },
] as const;

const hostOf = (url: string) => { try { return new URL(url).hostname; } catch { return ''; } };

/** The saved connector for a Google service, matched by server, whatever the person named it. */
export function findGoogleConnector(connectors: ConnectorConfig[], url: string): ConnectorConfig | undefined {
  return connectors.find((c) => c.transport === 'remote' && hostOf(c.url) === hostOf(url));
}

/** The Google app to use: Marginalia's own, else one the person set up earlier on a Google connector. */
export function googleAppFor(connectors: ConnectorConfig[], builtIn?: SignInApp): SignInApp | undefined {
  if (builtIn?.clientId) return builtIn;
  const own = GOOGLE_SERVICES.map((s) => findGoogleConnector(connectors, s.url)).find((c) => c?.oauth?.clientId?.trim());
  return own?.oauth ? { clientId: own.oauth.clientId.trim(), clientSecret: own.oauth.clientSecret?.trim() || undefined } : undefined;
}

export function googleConnected(connectors: ConnectorConfig[]): boolean {
  return GOOGLE_SERVICES.every((s) => Boolean(findGoogleConnector(connectors, s.url)?.signIn?.accessToken));
}

/** Adds Gmail, Google Calendar and Google Drive (when missing), signs in once, and gives all three that sign-in. */
export async function connectGoogle(connectors: ConnectorConfig[], app: SignInApp, openBrowser: (url: string) => Promise<void> | void, http: HttpRequest): Promise<ConnectorConfig[]> {
  const chosen = GOOGLE_SERVICES.map((service) => {
    const existing = findGoogleConnector(connectors, service.url);
    const connector = existing ? { ...existing } : { ...emptyConnector(), name: service.name, url: service.url, headers: [] };
    connector.oauth = { clientId: app.clientId, ...(app.clientSecret ? { clientSecret: app.clientSecret } : {}), scope: GOOGLE_SCOPES };
    return connector;
  });
  await signInConnector(chosen[0], openBrowser, http);
  const signIn = chosen[0].signIn as ConnectorSignIn;
  for (const connector of chosen.slice(1)) connector.signIn = { ...signIn };
  return chosen.map((connector, index) => {
    const existing = findGoogleConnector(connectors, GOOGLE_SERVICES[index].url);
    if (existing) { Object.assign(existing, connector); return existing; }
    connectors.push(connector);
    return connector;
  });
}

export function disconnectGoogle(connectors: ConnectorConfig[]): void {
  for (const service of GOOGLE_SERVICES) {
    const connector = findGoogleConnector(connectors, service.url);
    if (connector) delete connector.signIn;
  }
}

/** Marginalia's own Microsoft account: Outlook, Calendar, OneDrive, and for work accounts SharePoint and Teams, through Graph. */
export interface MicrosoftAccount {
  address: string;
  name?: string;
  signIn: ConnectorSignIn;
  /** Missing on accounts connected before 2026-12-06, which hold the old read-only scopes. */
  kind?: MicrosoftAccountKind;
  scope?: string;
  /** The work organization's directory id, for the IT approval link. */
  tenantId?: string;
  /** The person said IT approved Teams channels and meeting transcripts. */
  itApproved?: boolean;
}

/** Microsoft's personal-account directory id: tokens carrying it come from outlook.com-type accounts. */
const CONSUMER_TENANT = '9188040d-6c67-4c5b-b112-36a304b66dad';

/** The directory id inside a Microsoft access token, when the token is readable (personal tokens often aren't). */
export function tenantFromToken(token: string): string | undefined {
  const part = token.split('.')[1];
  if (!part) return undefined;
  try {
    const claims = JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as { tid?: unknown };
    return typeof claims.tid === 'string' ? claims.tid : undefined;
  } catch { return undefined; }
}

export async function connectMicrosoft(app: SignInApp, openBrowser: (url: string) => Promise<void> | void, http: HttpRequest, options: { kind?: MicrosoftAccountKind; itApproved?: boolean } = {}): Promise<MicrosoftAccount> {
  const kind = options.kind ?? 'work';
  const itApproved = kind === 'work' && options.itApproved === true;
  const scope = microsoftScopesFor(kind, itApproved);
  const tokens = await signInWithApp({
    authorizationEndpoint: `${MICROSOFT_AUTHORITY}/authorize`, tokenEndpoint: `${MICROSOFT_AUTHORITY}/token`,
    // Each button shows only its own kind of account in Microsoft's picker.
    clientId: app.clientId, scope, extra: { prompt: 'select_account', domain_hint: kind === 'personal' ? 'consumers' : 'organizations' },
  }, openBrowser, http);
  const me = await http({ url: `${GRAPH}/me?$select=displayName,mail,userPrincipalName`, method: 'GET', headers: { Authorization: `Bearer ${tokens.access_token}`, Accept: 'application/json' } });
  let profile: { displayName?: string; mail?: string; userPrincipalName?: string } = {};
  try { profile = JSON.parse(me.text) as typeof profile; } catch { /* the address stays unknown */ }
  const tenant = tenantFromToken(tokens.access_token);
  if (kind === 'work' && tenant === CONSUMER_TENANT) throw new Error(t('That is a personal Microsoft account. Use Connect a personal account instead.'));
  return {
    address: profile.mail || profile.userPrincipalName || t('Microsoft account'),
    ...(profile.displayName ? { name: profile.displayName } : {}),
    kind, scope, ...(itApproved ? { itApproved } : {}), ...(kind === 'work' && tenant ? { tenantId: tenant } : {}),
    signIn: { clientId: app.clientId, tokenEndpoint: `${MICROSOFT_AUTHORITY}/token`, accessToken: tokens.access_token, refreshToken: tokens.refresh_token, expiresAt: tokens.expires_in ? Date.now() + tokens.expires_in * 1000 : undefined },
  };
}

/**
 * The link an administrator opens to approve Teams channel messages and meeting transcripts for
 * the whole organization (Microsoft identity platform admin consent endpoint).
 */
export function microsoftAdminConsentUrl(clientId: string, tenantId?: string): string {
  const url = new URL(`https://login.microsoftonline.com/${tenantId || 'organizations'}/v2.0/adminconsent`);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('scope', MICROSOFT_IT_SCOPES.split(' ').map((s) => `https://graph.microsoft.com/${s}`).join(' '));
  url.searchParams.set('redirect_uri', CONNECTOR_SIGN_IN_RETURN_ADDRESS);
  return url.toString();
}

/** A ready-to-forward note for the person's IT team. */
export function microsoftItRequest(clientId: string, tenantId?: string): string {
  return [
    'Hello IT team,',
    '',
    'I use Marginalia, an AI assistant in Obsidian, with my work Microsoft account. To summarize my Teams channel conversations and the transcripts of meetings I attend, it needs two read-only Microsoft Graph permissions that only an administrator can approve:',
    '- ChannelMessage.Read.All (read messages in Teams channels I can already see)',
    '- OnlineMeetingTranscript.Read.All (read transcripts of meetings I can already open)',
    '',
    'Both are delegated permissions: Marginalia acts only as me and sees only what I can already see. Nothing is sent or changed.',
    `Application (client) ID: ${clientId}`,
    '',
    'An administrator can approve them for our organization here:',
    microsoftAdminConsentUrl(clientId, tenantId),
    '',
    '(After approving, the page may say it cannot connect. That is expected: the approval is already saved.)',
    '',
    'Thank you.',
  ].join('\n');
}

/** What the tool server reads (microsoft-account.json); null when not connected or the sign-in expired. */
export function microsoftToolConfig(account: MicrosoftAccount | undefined): object | null {
  if (!account?.signIn?.accessToken) return null;
  return { address: account.address, clientId: account.signIn.clientId, accessToken: account.signIn.accessToken, refreshToken: account.signIn.refreshToken, expiresAt: account.signIn.expiresAt,
    ...(account.scope ? { scope: account.scope } : {}), ...(account.kind ? { kind: account.kind } : {}) };
}

/**
 * Official servers that let Marginalia register itself, so Connect is one browser sign-in.
 * Each was checked on 2026-12-05 with connectorSignIn's own discovery and registration.
 * Figma refused registration (HTTP 403); Slack, Box, HubSpot and GitHub need a registered app.
 */
export interface DirectService { id: string; name: string; url: string; what: string }
export const DIRECT_SERVICES: DirectService[] = [
  { id: 'notion', name: 'Notion', url: 'https://mcp.notion.com/mcp', what: 'Pages and databases' },
  { id: 'atlassian', name: 'Jira and Confluence', url: 'https://mcp.atlassian.com/v1/mcp', what: 'Issues and wiki pages' },
  { id: 'dropbox', name: 'Dropbox', url: 'https://mcp.dropbox.com/mcp', what: 'Files' },
  { id: 'linear', name: 'Linear', url: 'https://mcp.linear.app/mcp', what: 'Issues and projects' },
  { id: 'airtable', name: 'Airtable', url: 'https://mcp.airtable.com/mcp', what: 'Bases and records' },
  { id: 'monday', name: 'monday.com', url: 'https://mcp.monday.com/mcp', what: 'Boards and items' },
  { id: 'clickup', name: 'ClickUp', url: 'https://mcp.clickup.com/mcp', what: 'Tasks and docs' },
  { id: 'todoist', name: 'Todoist', url: 'https://ai.todoist.net/mcp', what: 'Tasks' },
  { id: 'canva', name: 'Canva', url: 'https://mcp.canva.com/mcp', what: 'Designs' },
  { id: 'intercom', name: 'Intercom', url: 'https://mcp.intercom.com/mcp', what: 'Customer conversations' },
  { id: 'stripe', name: 'Stripe', url: 'https://mcp.stripe.com', what: 'Payments and customers' },
  { id: 'wix', name: 'Wix', url: 'https://mcp.wix.com/mcp', what: 'Websites' },
  { id: 'sentry', name: 'Sentry', url: 'https://mcp.sentry.dev/mcp', what: 'App errors' },
  { id: 'zapier', name: 'Zapier', url: 'https://mcp.zapier.com/api/mcp/mcp', what: 'Slack and thousands of other apps you set up in your Zapier account' },
];

export function findDirectConnector(connectors: ConnectorConfig[], service: DirectService): ConnectorConfig | undefined {
  return connectors.find((c) => c.transport === 'remote' && c.url.replace(/\/+$/, '') === service.url.replace(/\/+$/, ''));
}

/** Adds the service (when missing) and signs in; the service registers Marginalia itself. */
export async function connectDirect(connectors: ConnectorConfig[], service: DirectService, openBrowser: (url: string) => Promise<void> | void, http: HttpRequest): Promise<ConnectorConfig> {
  let connector = findDirectConnector(connectors, service);
  if (!connector) { connector = { ...emptyConnector(), name: service.id, url: service.url, headers: [] }; connectors.push(connector); }
  await signInConnector(connector, openBrowser, http);
  return connector;
}

