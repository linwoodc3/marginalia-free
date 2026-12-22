import { builtInSignInApps } from './signInApps';
import { t } from '../i18n/t';
/**
 * "Sign in with GitHub" for Settings → GitHub, using GitHub's device sign-in:
 * Marginalia shows a short code, the person enters it at github.com/login/device
 * (passing through their company's SAML single sign-on page if their
 * organization uses one), and GitHub hands Marginalia a token. No redirect
 * back to the app is needed, so it works the same on Mac and Windows and
 * behind a company proxy.
 *
 * Needs the client ID of a GitHub OAuth app (or GitHub App) with device
 * sign-in turned on. No client secret is used.
 *
 * Every request goes through `HttpRequest`, so Obsidian can pass its own
 * `requestUrl` (system proxy, no browser cross-site limits) and tests can
 * pass a fake GitHub.
 */

export interface HttpResponse {
  status: number;
  headers: Record<string, string>;
  text: string;
}

export type HttpRequest = (request: { url: string; method: 'GET' | 'POST'; headers: Record<string, string>; body?: string }) => Promise<HttpResponse>;

/** Scopes asked for: read repositories (private too), organizations and the user. The agent's GitHub connector is also set to read-only. */
export const GITHUB_SIGN_IN_SCOPE = 'repo read:org read:user';

/** github.com, or a GitHub Enterprise Server address, as the web address people sign in at. */
export function githubWebBase(host: string | undefined): string {
  const trimmed = (host ?? '').trim().replace(/\/+$/, '');
  const bare = trimmed.replace(/^https?:\/\//i, '').toLowerCase();
  if (bare === '' || bare === 'github.com' || bare === 'www.github.com' || bare === 'api.github.com') return 'https://github.com';
  const withScheme = (/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`).replace(/\/(api\/v3|login.*)$/i, '');
  // People paste the API address of a ghe.com tenant too.
  return withScheme.replace(/^(https?:\/\/)(?:api|copilot-api)\.([^/]+\.ghe\.com)$/i, '$1$2');
}

/**
 * The three kinds of GitHub: github.com; GitHub Enterprise Cloud with data
 * residency (`<name>.ghe.com`); and GitHub Enterprise Server, which a company
 * runs at its own address.
 */
export type GitHubHostKind = 'dotcom' | 'ghe-cloud' | 'server';

export function githubHostKind(host: string | undefined): GitHubHostKind {
  const web = githubWebBase(host);
  if (web === 'https://github.com') return 'dotcom';
  return /^https?:\/\/[^/]+\.ghe\.com$/i.test(web) ? 'ghe-cloud' : 'server';
}

/** REST API address for a host: api.github.com, api.<name>.ghe.com, or <server>/api/v3. */
export function githubRestBase(host: string | undefined): string {
  const web = githubWebBase(host);
  switch (githubHostKind(host)) {
    case 'dotcom': return 'https://api.github.com';
    case 'ghe-cloud': return web.replace(/^(https?:\/\/)/i, '$1api.');
    default: return `${web}/api/v3`;
  }
}

export interface DeviceCode {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  /** When the code stops working, in ms since 1970. */
  expiresAt: number;
  intervalSeconds: number;
}

export interface GitHubToken {
  accessToken: string;
  scope: string;
  /** Only for GitHub Apps with expiring tokens. */
  refreshToken?: string;
  expiresAt?: number;
  refreshTokenExpiresAt?: number;
}

/** A sign-in problem in plain words. `retry` means starting again may work; otherwise something must change first. */
export class GitHubSignInError extends Error {
  constructor(message: string, readonly code: string, readonly retry: boolean) {
    super(message);
    this.name = 'GitHubSignInError';
  }
}

const FORM_HEADERS = { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' };

function form(values: Record<string, string>): string {
  return Object.entries(values).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
}

function parseJson(text: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(text) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** GitHub's error codes, turned into what to do. */
export function signInErrorFor(code: string, description?: string): GitHubSignInError {
  switch (code) {
    case 'expired_token':
      return new GitHubSignInError(t('The code expired before sign-in finished. Click Sign in with GitHub to get a new one.'), code, true);
    case 'access_denied':
      return new GitHubSignInError(t('Sign-in was cancelled on GitHub. Nothing was saved.'), code, true);
    case 'incorrect_device_code':
    case 'bad_verification_code':
      return new GitHubSignInError(t('GitHub didn’t accept that code. Click Sign in with GitHub to start again.'), code, true);
    case 'incorrect_client_credentials':
    case 'unauthorized_client':
      return new GitHubSignInError(t('GitHub doesn’t recognize the client ID. Check it in Settings → GitHub → Sign-in app, or ask whoever set up the app.'), code, false);
    case 'device_flow_disabled':
      return new GitHubSignInError(t('Device sign-in is turned off for this app. On GitHub, open the app’s settings and tick “Enable Device Flow”.'), code, false);
    case 'unsupported_grant_type':
      return new GitHubSignInError(t('This GitHub server doesn’t support device sign-in. Use a personal access token instead.'), code, false);
    case 'bad_refresh_token':
      return new GitHubSignInError(t('Your GitHub sign-in has expired. Click Sign in with GitHub again.'), code, true);
    case 'network':
      return new GitHubSignInError(t("Couldn’t reach GitHub{0}. Check your network or proxy, then try again.", description ? `: ${description}` : ''), code, true);
    case 'not_found':
      // github.com answers 404 {"error":"Not Found"} for a client ID it doesn't know (checked 2026-10-15).
      return new GitHubSignInError(description === 'github.com'
        ? t('GitHub doesn’t recognize the client ID. Check it in Settings → GitHub → Sign-in app.')
        : t('This server didn’t recognize the client ID, or doesn’t offer device sign-in. Check the client ID was created on this server, and ask your GitHub administrator whether device sign-in is allowed.'), code, false);
    case 'cancelled':
      return new GitHubSignInError(t('Sign-in stopped. Nothing was saved.'), code, true);
    default:
      return new GitHubSignInError(t("GitHub sign-in failed{0}.", description ? `: ${description}` : ` (${code})`), code, true);
  }
}

async function post(http: HttpRequest, url: string, values: Record<string, string>): Promise<{ status: number; body: Record<string, unknown> | null }> {
  let response: HttpResponse;
  try {
    response = await http({ url, method: 'POST', headers: FORM_HEADERS, body: form(values) });
  } catch (err) {
    throw signInErrorFor('network', (err as Error).message);
  }
  return { status: response.status, body: parseJson(response.text) };
}

function tokenFrom(body: Record<string, unknown>, now: number): GitHubToken {
  const seconds = (key: string) => { const value = body[key]; return typeof value === 'number' && value > 0 ? now + value * 1000 : undefined; };
  return {
    accessToken: String(body.access_token),
    scope: typeof body.scope === 'string' ? body.scope : '',
    ...(typeof body.refresh_token === 'string' && body.refresh_token ? { refreshToken: body.refresh_token } : {}),
    ...(seconds('expires_in') ? { expiresAt: seconds('expires_in') } : {}),
    ...(seconds('refresh_token_expires_in') ? { refreshTokenExpiresAt: seconds('refresh_token_expires_in') } : {}),
  };
}

/** Step 1: ask GitHub for a code to show the person. */
export async function startDeviceSignIn(http: HttpRequest, host: string, clientId: string, now = Date.now()): Promise<DeviceCode> {
  if (!clientId.trim()) throw new GitHubSignInError(t('Add the client ID of a GitHub app first (Settings → GitHub → Sign-in app).'), 'no_client_id', false);
  const { status, body } = await post(http, `${githubWebBase(host)}/login/device/code`, { client_id: clientId.trim(), scope: GITHUB_SIGN_IN_SCOPE });
  if (status === 404) throw signInErrorFor('not_found', githubWebBase(host) === 'https://github.com' ? 'github.com' : undefined);
  if (body && typeof body.error === 'string') throw signInErrorFor(body.error, typeof body.error_description === 'string' ? body.error_description : undefined);
  if (status >= 500) throw signInErrorFor('network', t("GitHub answered with error {0}", status));
  if (!body || typeof body.device_code !== 'string' || typeof body.user_code !== 'string') {
    throw new GitHubSignInError(t('GitHub’s answer wasn’t a sign-in code. If you use GitHub Enterprise Server, check the host address.'), 'bad_response', false);
  }
  return {
    deviceCode: body.device_code,
    userCode: body.user_code,
    verificationUri: typeof body.verification_uri === 'string' ? body.verification_uri : `${githubWebBase(host)}/login/device`,
    expiresAt: now + (typeof body.expires_in === 'number' ? body.expires_in : 900) * 1000,
    intervalSeconds: typeof body.interval === 'number' && body.interval > 0 ? body.interval : 5,
  };
}

export interface PollOptions {
  signal?: AbortSignal;
  /** Waits; replaced in tests. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  now?: () => number;
  /** Network failures in a row before giving up. */
  maxNetworkFailures?: number;
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signInErrorFor('cancelled'));
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    const onAbort = () => { clearTimeout(timer); reject(signInErrorFor('cancelled')); };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Step 2: wait for the person to finish on GitHub, at the pace GitHub asks for. */
export async function pollForToken(http: HttpRequest, host: string, clientId: string, code: DeviceCode, options: PollOptions = {}): Promise<GitHubToken> {
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? Date.now;
  const maxFailures = options.maxNetworkFailures ?? 4;
  let interval = code.intervalSeconds;
  let failures = 0;
  for (;;) {
    if (options.signal?.aborted) throw signInErrorFor('cancelled');
    await sleep(interval * 1000, options.signal);
    if (now() >= code.expiresAt) throw signInErrorFor('expired_token');
    let result: { status: number; body: Record<string, unknown> | null };
    try {
      result = await post(http, `${githubWebBase(host)}/login/oauth/access_token`, {
        client_id: clientId.trim(),
        device_code: code.deviceCode,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      });
    } catch (err) {
      if (++failures >= maxFailures) throw err;
      continue;
    }
    const { status, body } = result;
    if (status >= 500 || status === 429 || !body) {
      if (++failures >= maxFailures) throw signInErrorFor('network', t("GitHub answered with error {0}", status));
      if (status === 429) interval += 5;
      continue;
    }
    failures = 0;
    if (typeof body.access_token === 'string' && body.access_token) return tokenFrom(body, now());
    if (status === 404) throw signInErrorFor('not_found', githubWebBase(host) === 'https://github.com' ? 'github.com' : undefined);
    const error = typeof body.error === 'string' ? body.error : 'unknown';
    if (error === 'authorization_pending') continue;
    if (error === 'slow_down') {
      interval = typeof body.interval === 'number' && body.interval > interval ? body.interval : interval + 5;
      continue;
    }
    throw signInErrorFor(error, typeof body.error_description === 'string' ? body.error_description : undefined);
  }
}

/** True when a token that expires should be renewed now (within five minutes of expiring). */
export function tokenNeedsRefresh(token: { expiresAt?: number; refreshToken?: string }, now = Date.now()): boolean {
  return Boolean(token.refreshToken && token.expiresAt && token.expiresAt - now < 5 * 60_000);
}

/** Renews an expiring token (GitHub Apps only). */
export async function refreshGitHubToken(http: HttpRequest, host: string, clientId: string, refreshToken: string, now = Date.now()): Promise<GitHubToken> {
  const { status, body } = await post(http, `${githubWebBase(host)}/login/oauth/access_token`, {
    client_id: clientId.trim(),
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  });
  if (body && typeof body.access_token === 'string' && body.access_token) return tokenFrom(body, now);
  if (body && typeof body.error === 'string') throw signInErrorFor(body.error, typeof body.error_description === 'string' ? body.error_description : undefined);
  throw signInErrorFor('network', t("GitHub answered with error {0}", status));
}

export interface OrgAccess {
  org: string;
  /** ok: readable. sso: needs single sign-on authorization for this token. approval: an owner must approve the app. */
  state: 'ok' | 'sso' | 'approval';
  /** Where to fix it. */
  url?: string;
}

function header(headers: Record<string, string>, name: string): string | undefined {
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
  return key ? headers[key] : undefined;
}

/**
 * Which organizations this token can read, and what to do for the ones it
 * can't: SAML single sign-on authorization (GitHub's `X-GitHub-SSO` header)
 * or an owner approving the app (OAuth app access restrictions).
 */
export async function checkOrgAccess(http: HttpRequest, host: string, token: string, clientId?: string): Promise<OrgAccess[]> {
  const api = githubRestBase(host);
  const headers = { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' };
  const orgsResponse = await http({ url: `${api}/user/orgs?per_page=100`, method: 'GET', headers });
  const results: OrgAccess[] = [];
  // Organizations hidden from the list until the token is authorized for SSO.
  const partial = header(orgsResponse.headers, 'x-github-sso');
  if (partial && /partial-results/i.test(partial)) {
    results.push({ org: t('Some organizations'), state: 'sso', url: `${githubWebBase(host)}/settings/connections/applications/${clientId ?? ''}`.replace(/\/$/, '') });
  }
  if (orgsResponse.status === 401) throw new GitHubSignInError(t('GitHub didn’t accept the token. Sign in again or paste a new token.'), 'bad_token', true);
  let orgs: Array<{ login?: string }> = [];
  try {
    const parsed = JSON.parse(orgsResponse.text) as unknown;
    if (Array.isArray(parsed)) orgs = parsed as Array<{ login?: string }>;
  } catch { /* no list: report nothing rather than guess */ }
  for (const org of orgs.slice(0, 30)) {
    if (!org.login) continue;
    const r = await http({ url: `${api}/orgs/${encodeURIComponent(org.login)}/repos?per_page=1`, method: 'GET', headers });
    const sso = header(r.headers, 'x-github-sso');
    if (r.status === 403 && sso && /required/i.test(sso)) {
      results.push({ org: org.login, state: 'sso', url: /url=(\S+)/.exec(sso)?.[1] });
    } else if (r.status === 403 && /access restrictions/i.test(r.text)) {
      results.push({ org: org.login, state: 'approval', url: clientId ? `${githubWebBase(host)}/settings/connections/applications/${clientId}` : `${githubWebBase(host)}/settings/applications` });
    } else {
      results.push({ org: org.login, state: 'ok' });
    }
  }
  return results;
}

/**
 * Client ID of Marginalia's own GitHub app for github.com. Empty until one is
 * registered; then Sign in with GitHub works with no setup. GitHub Enterprise
 * Server always needs its own app, registered on that server.
 */
export const MARGINALIA_GITHUB_CLIENT_ID = builtInSignInApps().github?.clientId ?? '';

/** The client ID to sign in with: the one set in Settings, else the built-in one for github.com. */
export function effectiveGitHubClientId(connection: { host: string; clientId?: string }): string {
  const own = connection.clientId?.trim();
  if (own) return own;
  return githubWebBase(connection.host) === 'https://github.com' ? MARGINALIA_GITHUB_CLIENT_ID : '';
}

export interface RenewableConnection {
  host: string;
  token: string;
  tokenSource?: 'pat' | 'device';
  clientId?: string;
  refreshToken?: string;
  expiresAt?: number;
  refreshTokenExpiresAt?: number;
  signInExpired?: boolean;
  tokenVerifiedAt?: number;
}

/**
 * Renews a GitHub App sign-in that is about to expire, in place. Returns true
 * when the connection changed and should be saved. A refusal from GitHub marks
 * the sign-in expired; a network failure throws and changes nothing, so the
 * next attempt can try again.
 */
export async function renewGitHubSignIn(connection: RenewableConnection, http: HttpRequest, now = Date.now()): Promise<boolean> {
  if (connection.tokenSource !== 'device' || connection.signInExpired || !tokenNeedsRefresh(connection, now)) return false;
  if (connection.refreshTokenExpiresAt && connection.refreshTokenExpiresAt <= now) {
    connection.signInExpired = true;
    return true;
  }
  try {
    const token = await refreshGitHubToken(http, connection.host, effectiveGitHubClientId(connection), connection.refreshToken!, now);
    connection.token = token.accessToken;
    connection.refreshToken = token.refreshToken ?? connection.refreshToken;
    connection.expiresAt = token.expiresAt;
    connection.refreshTokenExpiresAt = token.refreshTokenExpiresAt ?? connection.refreshTokenExpiresAt;
    connection.signInExpired = false;
    return true;
  } catch (err) {
    if (err instanceof GitHubSignInError && err.code === 'network') throw err;
    connection.signInExpired = true;
    return true;
  }
}

/** How often a saved token is re-checked with GitHub before a conversation. */
export const GITHUB_TOKEN_CHECK_MS = 60 * 60 * 1000;

/**
 * Marks a token GitHub refuses (401) as expired, so it stops being sent on every
 * conversation and Settings asks for a new sign-in. Before this, a dead token stayed
 * "connected" and each chat reported "HTTP 401" with no way forward (2026-12-03).
 * Checks at most once an hour. A network failure or any other status changes nothing.
 * Returns true when the connection changed and should be saved.
 */
export async function verifyGitHubToken(connection: RenewableConnection, http: HttpRequest, now = Date.now()): Promise<boolean> {
  if (!connection.token?.trim() || connection.signInExpired) return false;
  if (connection.tokenVerifiedAt && now - connection.tokenVerifiedAt < GITHUB_TOKEN_CHECK_MS) return false;
  let status: number;
  try {
    status = (await http({ url: `${githubRestBase(connection.host)}/user`, method: 'GET', headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${connection.token.trim()}`, 'X-GitHub-Api-Version': '2022-11-28' } })).status;
  } catch { return false; }
  if (status === 401) { connection.signInExpired = true; return true; }
  if (status >= 200 && status < 300) { connection.tokenVerifiedAt = now; return true; }
  return false;
}
