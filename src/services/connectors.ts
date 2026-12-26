import { activePolicy, connectorAllowed } from './adminPolicy';
import type { MarginaliaSettings } from '../types';
import { augmentedPath } from '../agent/runtimeDetector';
import { githubHostKind } from './githubDeviceFlow';
import { githubConnectionsOf, githubConnectorPlans, githubHostedMcpUrl } from './githubConnections';
import { discoverInstalledAgentCapabilities, platformMcpCommand, type InstalledAgentCapabilities, type OpenCodeMcpConfig } from './agentCapabilityRegistry';

import { t } from '../i18n/t';
/**
 * Connectors are MCP servers the agent can call. Marginalia finds the ones
 * already set up for OpenCode or shipped inside installed plugins, and also
 * accepts connectors added in Settings → Connectors. Any of them can be
 * turned off there without touching the original configuration.
 */

export const CONNECTOR_ORIGIN_SETTINGS = 'marginalia_settings';
export const CONNECTOR_ORIGIN_GITHUB = 'marginalia_github';

/** GitHub's hosted MCP server for github.com. */
export const GITHUB_MCP_URL = 'https://api.githubcopilot.com/mcp/';
export const GMAIL_MCP_URL = 'https://gmailmcp.googleapis.com/mcp/v1self';
export const GMAIL_READONLY_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

export function githubHostIsDotCom(host: string | undefined): boolean {
  return githubHostKind(host) === 'dotcom';
}

/**
 * A connection as GitHub's hosted, read-only connector (github.com and
 * ghe.com). Null without a token, after an expired sign-in, or for
 * Enterprise Server, which has no hosted server (see githubConnectorPlans).
 */
export function githubConnectorConfig(connection: { host: string; token: string; signInExpired?: boolean } | undefined): Record<string, unknown> | null {
  if (!connection || connection.signInExpired) return null;
  const token = connection.token.trim();
  const url = githubHostedMcpUrl(connection.host);
  if (!token || !url) return null;
  return { type: 'remote', url, enabled: true, headers: { Authorization: `Bearer ${token}`, 'X-MCP-Readonly': 'true' }, oauth: false };
}

export interface ConnectorConfig {
  /** Becomes the MCP server name, so the agent sees tools as `<name>_<tool>`. */
  name: string;
  transport: 'local' | 'remote';
  /** Local: the command line that starts the server, e.g. `npx -y @modelcontextprotocol/server-memory`. */
  command: string;
  /** Remote: the server's MCP address. */
  url: string;
  /** Remote: optional header, e.g. Authorization. Older single-header form; `headers` replaces it once edited. */
  headerName: string;
  headerValue: string;
  /** Remote: every header to send, such as a key plus an organization ID. */
  headers?: NameValue[];
  /** Local: settings the server reads when it starts, such as an API key. */
  env?: NameValue[];
  /** Remote: an app registered with the service, for services that don't let apps register themselves. */
  oauth?: { clientId: string; clientSecret?: string; scope?: string };
  /** Marginalia's own browser sign-in (connectorSignIn.ts). Sent as a header, so every chat runtime uses it. */
  signIn?: ConnectorSignIn;
}

export interface ConnectorSignIn {
  clientId: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  tokenEndpoint: string;
  /** RFC 8707 resource sent with token requests; omitted for Google, which rejects it. */
  resource?: string;
  /** Renewal was refused: the person must sign in again. */
  expired?: boolean;
}

/** Where a browser sign-in returns to: OpenCode's fixed local address. Register it in the service's app. */
export const CONNECTOR_SIGN_IN_RETURN_ADDRESS = 'http://127.0.0.1:19876/mcp/oauth/callback';

export interface NameValue {
  name: string;
  value: string;
}

/** The headers to send: the list when set, otherwise the older single header. */
export function connectorHeaders(connector: ConnectorConfig): NameValue[] {
  if (connector.headers) return connector.headers;
  return connector.headerName.trim() || connector.headerValue.trim() ? [{ name: connector.headerName, value: connector.headerValue }] : [];
}

function nameValueRecord(pairs: NameValue[] | undefined): Record<string, string> {
  const record: Record<string, string> = {};
  for (const pair of pairs ?? []) {
    const name = pair.name.trim();
    const value = pair.value.trim();
    if (name && value) record[name] = value;
  }
  return record;
}

export function emptyConnector(): ConnectorConfig {
  return { name: '', transport: 'remote', command: '', url: '', headerName: 'Authorization', headerValue: '' };
}

/** Google's self-mode endpoint works without MCP form elicitation; the OAuth app is supplied in Settings. */
export function gmailConnector(): ConnectorConfig {
  return { ...emptyConnector(), name: 'gmail', url: GMAIL_MCP_URL, headers: [], oauth: { clientId: '', scope: GMAIL_READONLY_SCOPE } };
}

/**
 * A remote connector with its own sign-in app (client ID) but no token yet must be signed in,
 * even when the server lists tools without a sign-in (Google's Gmail server does): otherwise the
 * check reads "Working", no Sign in button shows, and every real tool call is refused.
 */
export function ownConnectorNeedsSignIn(connector: ConnectorConfig | undefined): boolean {
  if (!connector || connector.transport !== 'remote') return false;
  if (connector.signIn?.accessToken) return false;
  if (connector.headerValue?.trim() || connector.headers?.some((h) => h.value?.trim())) return false;
  return Boolean(connector.oauth?.clientId?.trim()) || isGmailConnector(connector);
}

/**
 * Makes a remote connector that came from elsewhere (an OpenCode config, a plugin) Marginalia's own,
 * under the same name and address, so Marginalia's browser sign-in covers it and every agent engine
 * (OpenCode, Claude Code, Codex, built-in) uses that one sign-in. Settings connectors win by name.
 */
export function adoptConnectorForSignIn(connectors: ConnectorConfig[], name: string, config: Record<string, unknown> | undefined): ConnectorConfig | null {
  if (config?.type !== 'remote' || typeof config.url !== 'string' || !/^https?:\/\//i.test(config.url)) return null;
  const existing = connectors.find((c) => c.transport === 'remote' && connectorNameFrom(c.name) === name);
  if (existing) return existing;
  const oauth = config.oauth && typeof config.oauth === 'object' ? config.oauth as { clientId?: unknown; clientSecret?: unknown; scope?: unknown } : undefined;
  const adopted: ConnectorConfig = { ...emptyConnector(), name, url: config.url, headers: [],
    ...(typeof oauth?.clientId === 'string' && oauth.clientId ? { oauth: { clientId: oauth.clientId, ...(typeof oauth.clientSecret === 'string' ? { clientSecret: oauth.clientSecret } : {}), ...(typeof oauth.scope === 'string' ? { scope: oauth.scope } : {}) } } : {}) };
  connectors.push(adopted);
  return adopted;
}

export function isGmailConnector(connector: ConnectorConfig): boolean {
  try { return new URL(connector.url).hostname === 'gmailmcp.googleapis.com'; }
  catch { return false; }
}

/** Lowercase letters, digits, `-` and `_`, matching how the runtime names tools. */
export function connectorNameFrom(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
}

/** Splits a command line on spaces, keeping "quoted parts" together. */
export function splitCommandLine(command: string): string[] {
  const parts: string[] = [];
  const pattern = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(command)) !== null) parts.push(match[1] ?? match[2] ?? match[3]);
  return parts;
}

/** The runtime config for one Settings connector, or null while it is incomplete. */
export function connectorServerConfig(connector: ConnectorConfig): Record<string, unknown> | null {
  if (!connectorNameFrom(connector.name)) return null;
  if (connector.transport === 'local') {
    const command = splitCommandLine(connector.command);
    const environment = nameValueRecord(connector.env);
    return command.length > 0 ? { type: 'local', command: platformMcpCommand(command), enabled: true, ...(Object.keys(environment).length ? { environment } : {}) } : null;
  }
  const url = connector.url.trim();
  if (!/^https?:\/\//i.test(url)) return null;
  const headers = nameValueRecord(connectorHeaders(connector));
  // Marginalia's own sign-in wins over any older OpenCode-only browser sign-in.
  if (connector.signIn?.accessToken && !headers.Authorization) headers.Authorization = `Bearer ${connector.signIn.accessToken}`;
  // With a key in the headers, never fall back to a browser sign-in: a refused key should say so.
  const clientId = connector.oauth?.clientId.trim();
  const clientSecret = connector.oauth?.clientSecret?.trim();
  if (isGmailConnector(connector) && (!clientId || !clientSecret) && !Object.keys(headers).length) return null;
  const oauth = Object.keys(headers).length
    ? false
    : clientId
      ? { clientId, ...(clientSecret ? { clientSecret } : {}), ...(connector.oauth?.scope?.trim() ? { scope: connector.oauth.scope.trim() } : {}) }
      : undefined;
  return {
    type: 'remote',
    url,
    enabled: true,
    ...(Object.keys(headers).length ? { headers } : {}),
    ...(oauth !== undefined ? { oauth } : {}),
  };
}

export function connectorTransport(server: Record<string, unknown> | undefined): string {
  return server?.type === 'remote' ? 'remote' : server?.type === 'local' ? 'local' : 'other';
}

/**
 * Adds the Settings → GitHub token and Settings connectors, and removes the
 * ones turned off. A saved GitHub token replaces a plugin's `github` server
 * (which usually waits on an environment variable Obsidian never sees); a
 * connector you add by hand named `github` wins over both.
 */
export function applyConnectorSettings(
  capabilities: InstalledAgentCapabilities,
  settings: Pick<MarginaliaSettings, 'connectors' | 'disabledConnectorNames'> & Partial<Pick<MarginaliaSettings, 'githubConnection' | 'githubConnections'>>,
  searchPath: string = augmentedPath(),
): InstalledAgentCapabilities {
  const mcpServers: OpenCodeMcpConfig = { ...capabilities.mcpServers };
  const mcpServerSources: Record<string, string> = { ...capabilities.mcpServerSources };
  for (const plan of githubConnectorPlans(githubConnectionsOf(settings), searchPath)) {
    if (!plan.config) continue;
    mcpServers[plan.name] = plan.config;
    mcpServerSources[plan.name] = CONNECTOR_ORIGIN_GITHUB;
  }
  for (const connector of settings.connectors ?? []) {
    const config = connectorServerConfig(connector);
    if (!config) continue;
    const name = connectorNameFrom(connector.name);
    mcpServers[name] = config;
    mcpServerSources[name] = CONNECTOR_ORIGIN_SETTINGS;
  }
  for (const name of settings.disabledConnectorNames ?? []) {
    delete mcpServers[name];
    delete mcpServerSources[name];
  }
  return { ...capabilities, mcpServers, mcpServerSources };
}

/**
 * Plugin folders Marginalia always looks in, set once at startup: plugins
 * that ship inside Marginalia, and plugins built in the vault with the
 * plugin coach. Settings folders (including marketplace installs) come first.
 */
let builtInPluginFolders: string[] = [];
export function setBuiltInPluginFolders(folders: string[]): void {
  builtInPluginFolders = folders;
}

/** Roots of the suite plugins Marginalia ships; set once at startup. They outrank same-named installed plugins. */
let bundledPluginRoots: string[] = [];
export function setBundledPluginRoots(roots: string[]): void {
  bundledPluginRoots = roots;
}
export function getBundledPluginRoots(): string[] {
  return bundledPluginRoots;
}

/**
 * Renews an expiring GitHub sign-in before connectors are gathered. Set once
 * at startup by the plugin (it has the network and saving); a no-op in tests.
 */
let githubTokenRefresher: (() => Promise<void>) | null = null;
export function setGitHubTokenRefresher(refresher: (() => Promise<void>) | null): void {
  githubTokenRefresher = refresher;
}
let hostedTokenRefresher: (() => Promise<void>) | null = null;
export function setHostedTokenRefresher(refresher: (() => Promise<void>) | null): void { hostedTokenRefresher = refresher; }

/** Every installed plugin, OpenCode connector and Settings connector, minus anything turned off. */
function pluginFoldersFor(settings: MarginaliaSettings): string[] {
  return [...(settings.agentPluginFolders ?? []), ...builtInPluginFolders.filter((dir) => !(settings.agentPluginFolders ?? []).includes(dir))];
}

/** What a new conversation gets: only plugins and connectors that are on. */
export async function discoverAgentCapabilitiesForSettings(settings: MarginaliaSettings): Promise<InstalledAgentCapabilities> {
  // Never block a conversation on renewal: a failure is recorded for Settings to show.
  if (githubTokenRefresher) await githubTokenRefresher().catch((err) => console.warn('[Marginalia] GitHub sign-in renewal failed:', err));
  if (hostedTokenRefresher) await hostedTokenRefresher().catch((err) => console.warn('[Marginalia] Hosted connector renewal failed:', err));
  const discovered = await discoverInstalledAgentCapabilities(undefined, pluginFoldersFor(settings), settings.ignoredAgentPluginKeys, bundledPluginRoots);
  const result = applyConnectorSettings(discovered, settings);
  // The organization policy decides which connectors any conversation may use (services/adminPolicy.ts).
  const policy = activePolicy();
  if (policy) for (const [name, config] of Object.entries(result.mcpServers)) if (!connectorAllowed(name, config, policy)) delete result.mcpServers[name];
  return result;
}

/**
 * Every plugin and connector, whether on or off, from the same folders a
 * conversation uses. Lists with switches use this, so turning something off
 * never removes the switch that turns it back on.
 */
export async function discoverAllAgentCapabilities(settings: MarginaliaSettings): Promise<InstalledAgentCapabilities> {
  if (hostedTokenRefresher) await hostedTokenRefresher().catch((err) => console.warn('[Marginalia] Hosted connector renewal failed:', err));
  const discovered = await discoverInstalledAgentCapabilities(undefined, pluginFoldersFor(settings), [], bundledPluginRoots);
  return applyConnectorSettings(discovered, { ...settings, disabledConnectorNames: [] });
}

/** What Settings shows for one connector after Check connectors. */
export interface ConnectorCheckView {
  status: string;
  tone: 'ok' | 'warn' | 'error' | 'neutral';
  label: string;
  detail?: string;
  tools?: string[];
}

/** Turns OpenCode's error text into what to do about it. */
export function plainConnectorError(error: string | undefined): string {
  const text = error ?? '';
  if (/executable not found|ENOENT|not recognized as an internal or external command|command not found/i.test(text)) {
    return t('The program it runs isn’t installed, or Obsidian can’t find it. Install it, or use the full path in Command.');
  }
  if (/dynamic client registration/i.test(text)) return t('This service needs an app registered with it before you can sign in. Add its client ID under Sign-in app, or put a key in Sign-in headers.');
  if (/EADDRINUSE|port.*(in use|already)|19876/i.test(text)) return t('Another program is using Marginalia’s sign-in return address (port 19876). Close other OpenCode or Marginalia windows, then try again.');
  if (/redirect_uri|redirect uri/i.test(text)) return t('The service rejected the return address. Register http://127.0.0.1:19876/mcp/oauth/callback in its app settings.');
  if (/invalid_client|unauthorized_client|client.*not found/i.test(text)) return t('The service doesn’t recognize the client ID or secret. Check them under Sign-in app.');
  if (/access_denied/i.test(text)) return t('Sign-in was cancelled or refused in the browser. Click Sign in to try again.');
  if (/\b401\b|unauthori[sz]ed|invalid.*token|bad credentials/i.test(text)) return t('The key or token was refused. Check it, or make a new one.');
  // GitHub's connector answers a wrong key with 400, not 401 (checked 2026-10-15).
  if (/non-200 status code \((400|401)\)/i.test(text)) return t('The connector refused the request. If it uses a key or token in Sign-in headers, check it, or make a new one.');
  if (/\b403\b|forbidden/i.test(text)) return t('The key or token works but isn’t allowed to do this. Check its permissions.');
  if (/\b404\b|not found/i.test(text)) return t('Nothing answers at that web address. Check it against the maker’s instructions.');
  if (/ENOTFOUND|EAI_AGAIN|getaddrinfo|ECONNREFUSED|network|fetch failed/i.test(text)) return t('Couldn’t reach it. Check the web address and your network.');
  if (/timed? ?out/i.test(text)) return t('It took too long to answer. Try again; if it keeps happening, the service may be down.');
  return text ? t("It reported: {0}", text.slice(0, 240)) : t('It didn’t say why.');
}

/**
 * Plain status for one connector: OpenCode's verdict, plus its tool names
 * when it connected. `listTools` is passed in so tests can skip the network.
 */
export async function describeConnectorStatus(
  status: { status: string; error?: string } | undefined,
  config: Record<string, unknown> | undefined,
  listTools: (config: Record<string, unknown>) => Promise<string[] | null> = async (c) => (await import('./connectorTools')).listConnectorTools(c),
): Promise<ConnectorCheckView> {
  switch (status?.status) {
    case 'connected': {
      if (!config) return { status: 'connected', tone: 'ok', label: t('Working') };
      try {
        const tools = await listTools(config);
        return tools === null
          ? { status: 'connected', tone: 'ok', label: t('Working'), detail: t('Signed in through your browser. Its tools appear in conversations.') }
          : { status: 'connected', tone: 'ok', label: t('Working'), tools };
      } catch (err) {
        return { status: 'connected', tone: 'ok', label: t('Working'), detail: t("Connected, but its tool list couldn’t be read here: {0}", (err as Error).message) };
      }
    }
    case 'needs_auth':
      return { status: 'needs_auth', tone: 'warn', label: t('Needs you to sign in'), detail: t('Click Sign in. Your browser opens so you can sign in to the service; Marginalia never sees your password.') };
    case 'needs_client_registration':
      return { status: 'needs_client_registration', tone: 'error', label: t('Can’t sign in yet'), detail: t('This service needs a client ID from its maker before you can sign in. Ask them, or use a key in Sign-in headers instead.') };
    case 'failed':
      return { status: 'failed', tone: 'error', label: t('Not working'), detail: plainConnectorError(status.error) };
    case 'disabled':
      return { status: 'disabled', tone: 'neutral', label: t('Turned off') };
    default:
      return { status: 'unknown', tone: 'neutral', label: t('Not checked'), detail: status?.error ? plainConnectorError(status.error) : undefined };
  }
}
