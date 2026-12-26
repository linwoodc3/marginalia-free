import { createHash, randomBytes } from 'crypto';
import { createServer } from 'http';
import { get as httpsGet } from 'https';
import type { HttpRequest } from './githubDeviceFlow';
import { CONNECTOR_SIGN_IN_RETURN_ADDRESS, GMAIL_READONLY_SCOPE, type ConnectorConfig, type ConnectorSignIn } from './connectors';

import { t } from '../i18n/t';
/**
 * Marginalia's own browser sign-in for online connectors.
 *
 * Marginalia holds the token and sends it as an Authorization header, so
 * OpenCode, Claude Code and Codex all use the same sign-in. A sign-in kept in
 * one runtime's own store reaches only that runtime: a Gmail sign-in done
 * through OpenCode left Claude Code saying "needs sign-in" (2026-12-03).
 *
 * Works with any MCP server that follows the MCP authorization spec:
 * protected-resource metadata (RFC 9728) → authorization-server metadata
 * (RFC 8414, or OpenID discovery) → a registered app or dynamic client
 * registration (RFC 7591) → authorization code with PKCE (RFC 7636).
 */

/** Servers whose authorization server isn't advertised (none known). */
const KNOWN_AUTHORIZATION_SERVERS: Record<string, string> = {};
const DEFAULT_SCOPES: Record<string, string> = {};
const RETURN = new URL(CONNECTOR_SIGN_IN_RETURN_ADDRESS);

interface ServerMetadata {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  registration_endpoint?: string;
}

export interface Tokens { access_token: string; refresh_token?: string; expires_in?: number; id_token?: string }
/** Anything that keeps a Marginalia sign-in: a connector, or Marginalia's own Microsoft account. */
export interface SignInHolder { signIn?: ConnectorSignIn; oauth?: { clientSecret?: string } }

async function getJson(http: HttpRequest, url: string): Promise<Record<string, unknown> | null> {
  try {
    const response = await http({ url, method: 'GET', headers: { Accept: 'application/json' } });
    if (response.status < 200 || response.status >= 300) return null;
    const body = JSON.parse(response.text) as unknown;
    return body && typeof body === 'object' ? body as Record<string, unknown> : null;
  } catch { return null; }
}

function isGoogle(issuer: string): boolean {
  try { return new URL(issuer).hostname === 'accounts.google.com'; } catch { return false; }
}

/** The resource's authorization server, from its published metadata, or the server's own origin. */
export async function findAuthorizationServer(http: HttpRequest, mcpUrl: string): Promise<{ issuer: string; resource: string }> {
  const known = KNOWN_AUTHORIZATION_SERVERS[mcpUrl];
  if (known) return { issuer: known, resource: mcpUrl };
  const url = new URL(mcpUrl);
  const path = url.pathname.replace(/\/+$/, '');
  for (const candidate of [`${url.origin}/.well-known/oauth-protected-resource${path}`, `${url.origin}/.well-known/oauth-protected-resource`]) {
    const meta = await getJson(http, candidate);
    const servers = meta?.authorization_servers;
    if (Array.isArray(servers) && typeof servers[0] === 'string') {
      return { issuer: servers[0], resource: typeof meta?.resource === 'string' ? meta.resource : mcpUrl };
    }
  }
  return { issuer: url.origin, resource: mcpUrl };
}

/** RFC 8414 metadata, then OpenID discovery (Google publishes only the second). */
export async function readServerMetadata(http: HttpRequest, issuer: string): Promise<ServerMetadata> {
  const base = new URL(issuer);
  const path = base.pathname.replace(/\/+$/, '');
  const candidates = [
    `${base.origin}/.well-known/oauth-authorization-server${path}`,
    `${base.origin}/.well-known/openid-configuration${path}`,
    `${base.origin}${path}/.well-known/openid-configuration`,
  ];
  for (const candidate of [...new Set(candidates)]) {
    const meta = await getJson(http, candidate);
    if (meta && typeof meta.authorization_endpoint === 'string' && typeof meta.token_endpoint === 'string') return meta as unknown as ServerMetadata;
  }
  throw new Error(t("This service doesn’t publish browser sign-in details (looked at {0}). Use a key in Sign-in headers instead.", base.origin));
}

async function postForm(http: HttpRequest, url: string, fields: Record<string, string>): Promise<Tokens> {
  const response = await http({ url, method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams(fields).toString() });
  let body: Partial<Tokens> & { error?: string; error_description?: string } = {};
  try { body = JSON.parse(response.text) as typeof body; } catch { /* reported below */ }
  if (response.status < 200 || response.status >= 300 || !body.access_token) {
    throw new Error(body.error_description ?? body.error ?? t("Sign-in returned HTTP {0}.", response.status));
  }
  return body as Tokens;
}

export async function registerClient(http: HttpRequest, endpoint: string): Promise<string> {
  const response = await http({
    url: endpoint, method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ client_name: t('Marginalia'), redirect_uris: [CONNECTOR_SIGN_IN_RETURN_ADDRESS], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' }),
  });
  let body: { client_id?: string; error?: string; error_description?: string } = {};
  try { body = JSON.parse(response.text) as typeof body; } catch { /* reported below */ }
  if (response.status >= 300 || !body.client_id) throw new Error(body.error_description ?? body.error ?? t("The service refused to register Marginalia (HTTP {0}).", response.status));
  return body.client_id;
}

function store(connector: SignInHolder, base: Omit<ConnectorSignIn, 'accessToken' | 'refreshToken' | 'expiresAt'>, tokens: Tokens): void {
  connector.signIn = {
    ...base,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token ?? connector.signIn?.refreshToken,
    expiresAt: tokens.expires_in ? Date.now() + tokens.expires_in * 1000 : undefined,
  };
}

/** Waits for the browser to come back to the fixed return address. */
function waitForCode(state: string, timeoutMs: number): { ready: Promise<void>; code: Promise<string>; close: () => void } {
  let resolveCode!: (code: string) => void;
  let rejectCode!: (error: Error) => void;
  const code = new Promise<string>((resolve, reject) => { resolveCode = resolve; rejectCode = reject; });
  const server = createServer((request, response) => {
    const address = new URL(request.url ?? '/', CONNECTOR_SIGN_IN_RETURN_ADDRESS);
    if (request.method !== 'GET' || address.pathname !== RETURN.pathname || request.headers.host !== RETURN.host) { response.writeHead(404).end(); return; }
    if (address.searchParams.get('state') !== state) { response.writeHead(400).end(t('Sign-in state did not match.')); return; }
    const error = address.searchParams.get('error');
    const value = address.searchParams.get('code');
    response.writeHead(error || !value ? 400 : 200, { 'Content-Type': 'text/plain; charset=utf-8', Connection: 'close' })
      .end(error || !value ? t('Sign-in did not finish. You can return to Marginalia and try again.') : t('Sign-in finished. You can close this tab and return to Marginalia.'));
    if (error || !value) rejectCode(new Error(address.searchParams.get('error_description') ?? error ?? t('The service did not return a sign-in code.')));
    else resolveCode(value);
  });
  const ready = new Promise<void>((resolve, reject) => {
    server.once('error', (err: NodeJS.ErrnoException) => reject(err.code === 'EADDRINUSE' ? new Error(t('Another program is using Marginalia’s sign-in return address (port 19876). Close other OpenCode or Marginalia windows, then try again.')) : err));
    server.listen(Number(RETURN.port), RETURN.hostname, resolve);
  });
  const timer = setTimeout(() => rejectCode(new Error(t('Browser sign-in timed out. Try again.'))), timeoutMs);
  // Close gently: forcing every connection shut could cut off the browser's "Sign-in finished" page.
  return { ready, code, close: () => { clearTimeout(timer); server.close(); server.closeIdleConnections?.(); } };
}

/**
 * Opens the browser to sign in to an online connector and saves the token on
 * `connector.signIn`. Uses the connector's registered app when it has one
 * (Google requires one), otherwise registers Marginalia with the service.
 */
export async function signInConnector(
  connector: ConnectorConfig,
  openBrowser: (url: string) => Promise<void> | void,
  http: HttpRequest,
  timeoutMs = 5 * 60_000,
): Promise<void> {
  const mcpUrl = connector.url.trim();
  const { issuer, resource } = await findAuthorizationServer(http, mcpUrl);
  const meta = await readServerMetadata(http, issuer);
  const google = isGoogle(meta.issuer ?? issuer);
  let clientId = connector.oauth?.clientId.trim();
  const clientSecret = connector.oauth?.clientSecret?.trim() || undefined;
  if (!clientId) {
    if (!meta.registration_endpoint) throw new Error(t('This service needs an app registered with it before you can sign in. Add its client ID under Sign-in app, or put a key in Sign-in headers.'));
    clientId = await registerClient(http, meta.registration_endpoint);
  }
  // Google refuses a sign-in with no scope; a Gmail connector saved without one reads mail only.
  const googleDefault = google && new URL(mcpUrl).hostname === 'gmailmcp.googleapis.com' ? GMAIL_READONLY_SCOPE : '';
  const scope = connector.oauth?.scope?.trim() || DEFAULT_SCOPES[new URL(issuer).origin] || googleDefault;
  const tokens = await signInWithApp({
    authorizationEndpoint: meta.authorization_endpoint, tokenEndpoint: meta.token_endpoint, clientId, clientSecret, scope,
    // Google rejects the resource parameter and returns a refresh token only for offline access with consent.
    extra: google ? { access_type: 'offline', prompt: 'consent' } : { resource },
    tokenExtra: google ? {} : { resource },
  }, openBrowser, http, timeoutMs);
  store(connector, { clientId, tokenEndpoint: meta.token_endpoint, ...(google ? {} : { resource }) }, tokens);
}

/**
 * Google refuses a sign-in app it can't use (wrong return address, deleted or disabled app) on a
 * dead-end page in the browser, and never returns to Marginalia. Google says why in the address it
 * redirects to, before any sign-in, so Marginalia asks first and explains here instead.
 */
export class SignInAppProblem extends Error {
  constructor(readonly code: string, readonly clientId: string, message: string) {
    super(message);
    this.name = 'SignInAppProblem';
  }
}

const GOOGLE_PROBLEMS: Record<string, string> = {
  redirect_uri_mismatch: `This Google sign-in app is a Web application type, and Marginalia’s return address isn’t on its list, so Google blocks the sign-in. Easiest fix: in Google Cloud, create a Desktop app sign-in app instead, with “Use this client for an AI-powered agent” selected; it needs no address. Or open this app and add ${CONNECTOR_SIGN_IN_RETURN_ADDRESS} under Authorized redirect URIs. Google can take a few minutes to update.`,
  deleted_client: 'This Google sign-in app was deleted in Google Cloud. Create a new one, or remove it here to use Marginalia’s own.',
  invalid_client: 'Google doesn’t recognize this sign-in app’s client ID. Check it, or remove it here to use Marginalia’s own.',
  disabled_client: 'This Google sign-in app is turned off in Google Cloud. Turn it back on, or use another.',
  org_internal: 'This Google sign-in app only allows accounts from the organization that made it. Sign in with one of those accounts, or make the app external.',
};

/** The problem code Google put in its error address, if any (the code is plain text inside an encoded message). */
export function googleProblemFrom(location: string): string | null {
  try {
    const url = new URL(location, 'https://accounts.google.com');
    if (!url.pathname.includes('/signin/oauth/error')) return null;
    const raw = url.searchParams.get('authError') ?? '';
    const text = Buffer.from(raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('latin1');
    return Object.keys(GOOGLE_PROBLEMS).find((code) => text.includes(code)) ?? 'unknown';
  } catch { return null; }
}

type Probe = (url: string) => Promise<string | null>;
/** Where Google sends the browser first, without following it. Null when it can't be asked. */
const probeLocation: Probe = (url) => new Promise((resolve) => {
  try {
    const req = httpsGet(url, { timeout: 10_000 }, (res) => { res.resume(); resolve(typeof res.headers.location === 'string' ? res.headers.location : null); });
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
  } catch { resolve(null); }
});

let defaultProbe: Probe = probeLocation;
/** Tests replace Google with a stand-in; no argument restores the real check. */
export function setGoogleSignInProbe(probe?: Probe): void { defaultProbe = probe ?? probeLocation; }

/** Throws SignInAppProblem when Google would refuse this sign-in app; anything else goes on to the browser. */
export async function checkGoogleSignInApp(authorizeUrl: string, clientId: string, probe: Probe = defaultProbe): Promise<void> {
  if (new URL(authorizeUrl).hostname !== 'accounts.google.com') return;
  const location = await probe(authorizeUrl);
  const code = location ? googleProblemFrom(location) : null;
  if (code && code !== 'unknown') throw new SignInAppProblem(code, clientId, GOOGLE_PROBLEMS[code]);
}

/** Google Cloud's page for one sign-in app (the project number starts the client ID). */
export function googleClientPage(clientId: string): string {
  const project = clientId.match(/^(\d+)-/)?.[1];
  return `https://console.cloud.google.com/apis/credentials/oauthclient/${encodeURIComponent(clientId)}${project ? `?project=${project}` : ''}`;
}

/** A sign-in app whose addresses Marginalia already knows (Google, Microsoft), or one found from a server's metadata. */
export interface AppSignIn {
  authorizationEndpoint: string;
  tokenEndpoint: string;
  clientId: string;
  clientSecret?: string;
  scope?: string;
  /** Extra parameters for the browser address, such as Google's access_type. */
  extra?: Record<string, string>;
  /** Extra fields for the token request, such as an RFC 8707 resource. */
  tokenExtra?: Record<string, string>;
}

/**
 * Browser sign-in with PKCE that returns to Marginalia's fixed local address.
 * Shared by MCP connectors and Marginalia's own Google and Microsoft sign-ins,
 * so there is one sign-in path for every service.
 */
export async function signInWithApp(app: AppSignIn, openBrowser: (url: string) => Promise<void> | void, http: HttpRequest, timeoutMs = 5 * 60_000): Promise<Tokens> {
  const verifier = randomBytes(32).toString('base64url');
  const state = randomBytes(24).toString('base64url');
  const authorize = new URL(app.authorizationEndpoint);
  const params: Record<string, string> = {
    response_type: 'code', client_id: app.clientId, redirect_uri: CONNECTOR_SIGN_IN_RETURN_ADDRESS, state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
    ...(app.scope ? { scope: app.scope } : {}),
    ...(app.extra ?? {}),
  };
  for (const [key, value] of Object.entries(params)) authorize.searchParams.set(key, value);
  const waiter = waitForCode(state, timeoutMs);
  try {
    await checkGoogleSignInApp(authorize.toString(), app.clientId);
    await waiter.ready;
    await openBrowser(authorize.toString());
    const code = await waiter.code;
    return await postForm(http, app.tokenEndpoint, {
      grant_type: 'authorization_code', code, redirect_uri: CONNECTOR_SIGN_IN_RETURN_ADDRESS, client_id: app.clientId, code_verifier: verifier,
      ...(app.clientSecret ? { client_secret: app.clientSecret } : {}), ...(app.tokenExtra ?? {}),
    });
  } finally {
    waiter.close();
  }
}

/** Saves tokens from signInWithApp on anything that carries a sign-in (a connector, a Microsoft account). */
export function storeSignIn(holder: SignInHolder, base: Omit<ConnectorSignIn, 'accessToken' | 'refreshToken' | 'expiresAt'>, tokens: Tokens): void {
  store(holder, base, tokens);
}

/** Renews a token that ends within two minutes. Returns true when the connector changed and should be saved. */
export async function refreshConnectorSignIn(connector: SignInHolder, http: HttpRequest): Promise<boolean> {
  const auth = connector.signIn;
  if (!auth?.accessToken || !auth.refreshToken || !auth.expiresAt || auth.expiresAt > Date.now() + 120_000) return false;
  const clientSecret = connector.oauth?.clientSecret?.trim();
  try {
    const tokens = await postForm(http, auth.tokenEndpoint, {
      grant_type: 'refresh_token', refresh_token: auth.refreshToken, client_id: auth.clientId,
      ...(clientSecret ? { client_secret: clientSecret } : {}), ...(auth.resource ? { resource: auth.resource } : {}),
    });
    store(connector, { clientId: auth.clientId, tokenEndpoint: auth.tokenEndpoint, ...(auth.resource ? { resource: auth.resource } : {}) }, tokens);
  } catch (error) {
    // A refused renewal means the person must sign in again; keep nothing that would be sent and refused.
    connector.signIn = { ...auth, accessToken: '', refreshToken: undefined, expired: true };
    console.warn('[Marginalia] Connector sign-in renewal failed:', error);
  }
  return true;
}
