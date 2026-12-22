import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import { PAID_SKIP } from './helpers/edition.mjs';

// Sign in with GitHub (device sign-in), renewal, SAML/approval checks, and sign-in apps for other connectors.
const bundlePath = path.resolve('.githubSignIn.test.cjs');
await esbuild.build({
  stdin: { contents: "export * from './src/services/githubDeviceFlow'; export { connectorServerConfig, githubConnectorConfig, plainConnectorError } from './src/services/connectors';", resolveDir: path.resolve('.'), loader: 'ts' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath, external: ['obsidian'],
});
const require = createRequire(import.meta.url);
const g = require(bundlePath);
test.after(() => rm(bundlePath, { force: true }));

/** A fake GitHub: answers each request with the next queued reply for that path. */
function fakeGitHub(routes) {
  const calls = [];
  const http = async (req) => {
    calls.push(req);
    const key = Object.keys(routes).find((k) => req.url.includes(k));
    const queue = routes[key];
    const next = Array.isArray(queue) ? (queue.length > 1 ? queue.shift() : queue[0]) : queue;
    if (next instanceof Error) throw next;
    return { status: next.status ?? 200, headers: next.headers ?? {}, text: typeof next.body === 'string' ? next.body : JSON.stringify(next.body ?? {}) };
  };
  return { http, calls };
}
const code = (over = {}) => ({ deviceCode: 'dc', userCode: 'ABCD-1234', verificationUri: 'https://github.com/login/device', expiresAt: Date.now() + 900_000, intervalSeconds: 5, ...over });
const noWait = { sleep: async () => {} };

test('addresses for github.com and Enterprise Server, on any spelling', () => {
  assert.equal(g.githubWebBase(''), 'https://github.com');
  assert.equal(g.githubWebBase('https://github.com/'), 'https://github.com');
  assert.equal(g.githubRestBase('github.com'), 'https://api.github.com');
  assert.equal(g.githubWebBase('github.corp.example'), 'https://github.corp.example');
  assert.equal(g.githubRestBase('https://github.corp.example/'), 'https://github.corp.example/api/v3');
  assert.equal(g.effectiveGitHubClientId({ host: 'github.corp.example' }), '');
  assert.equal(g.effectiveGitHubClientId({ host: 'github.com', clientId: ' Ov23abc ' }), 'Ov23abc');
});

test('starting sign-in returns the code, or a plain reason it cannot start', async () => {
  const ok = fakeGitHub({ '/login/device/code': { body: { device_code: 'dc', user_code: 'WDJB-MJHT', verification_uri: 'https://github.com/login/device', expires_in: 900, interval: 5 } } });
  const started = await g.startDeviceSignIn(ok.http, 'github.com', 'Ov23abc', 1000);
  assert.equal(started.userCode, 'WDJB-MJHT');
  assert.equal(started.expiresAt, 1000 + 900_000);
  assert.match(ok.calls[0].body, /client_id=Ov23abc/);
  assert.match(ok.calls[0].body, /scope=repo%20read%3Aorg%20read%3Auser/);
  await assert.rejects(g.startDeviceSignIn(ok.http, 'github.com', ' '), /client ID/);
  await assert.rejects(g.startDeviceSignIn(fakeGitHub({ '/login/device/code': { status: 404, body: { error: 'Not Found' } } }).http, 'ghe.example', 'x'), /doesn’t offer device sign-in/);
  // What github.com really answers for an unknown client ID (checked 2026-10-15).
  await assert.rejects(g.startDeviceSignIn(fakeGitHub({ '/login/device/code': { status: 404, body: { error: 'Not Found' } } }).http, 'github.com', 'x'), /doesn’t recognize the client ID/);
  await assert.rejects(g.startDeviceSignIn(fakeGitHub({ '/login/device/code': { body: { error: 'device_flow_disabled' } } }).http, 'github.com', 'x'), /Enable Device Flow/);
  await assert.rejects(g.startDeviceSignIn(fakeGitHub({ '/login/device/code': { body: { error: 'incorrect_client_credentials' } } }).http, 'github.com', 'x'), /doesn’t recognize the client ID/);
  await assert.rejects(g.startDeviceSignIn(fakeGitHub({ '/login/device/code': new Error('getaddrinfo ENOTFOUND') }).http, 'github.com', 'x'), /Couldn’t reach GitHub/);
  await assert.rejects(g.startDeviceSignIn(fakeGitHub({ '/login/device/code': { body: '<html>SSO login</html>' } }).http, 'ghe.example', 'x'), /wasn’t a sign-in code/);
});

test('waiting follows GitHub’s pace: pending, slow down, then a token', async () => {
  const waits = [];
  const f = fakeGitHub({ '/login/oauth/access_token': [
    { body: { error: 'authorization_pending' } },
    { body: { error: 'slow_down', interval: 10 } },
    { body: { error: 'authorization_pending' } },
    { body: { access_token: 'gho_x', scope: 'repo', token_type: 'bearer' } },
  ] });
  const token = await g.pollForToken(f.http, 'github.com', 'id', code(), { sleep: async (ms) => { waits.push(ms); } });
  assert.equal(token.accessToken, 'gho_x');
  assert.deepEqual(waits, [5000, 5000, 10000, 10000]);
  assert.match(f.calls[0].body, /grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Adevice_code/);
});

test('waiting ends with a plain reason when GitHub says no', async () => {
  for (const [error, pattern] of [['expired_token', /expired/], ['access_denied', /cancelled/], ['incorrect_device_code', /didn’t accept/], ['unsupported_grant_type', /personal access token/]]) {
    const f = fakeGitHub({ '/login/oauth/access_token': { body: { error } } });
    await assert.rejects(g.pollForToken(f.http, 'github.com', 'id', code(), noWait), pattern, error);
  }
  // The code runs out on our side too.
  await assert.rejects(g.pollForToken(fakeGitHub({ '/login/oauth/access_token': { body: { error: 'authorization_pending' } } }).http, 'github.com', 'id', code({ expiresAt: 0 }), noWait), /expired/);
});

test('brief network trouble is retried; lasting trouble stops; Cancel stops at once', async () => {
  const flaky = fakeGitHub({ '/login/oauth/access_token': [new Error('ECONNRESET'), { status: 502, body: 'bad gateway' }, { body: { access_token: 'gho_y' } }] });
  assert.equal((await g.pollForToken(flaky.http, 'github.com', 'id', code(), noWait)).accessToken, 'gho_y');
  const down = fakeGitHub({ '/login/oauth/access_token': new Error('ETIMEDOUT') });
  await assert.rejects(g.pollForToken(down.http, 'github.com', 'id', code(), { ...noWait, maxNetworkFailures: 3 }), /Couldn’t reach GitHub/);
  assert.equal(down.calls.length, 3);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(g.pollForToken(down.http, 'github.com', 'id', code(), { signal: controller.signal }), /Sign-in stopped/);
});

test('expiring GitHub App sign-ins renew, and a refused renewal asks to sign in again', async () => {
  const now = 1_000_000;
  const soon = { host: 'github.com', clientId: 'id', token: 'old', tokenSource: 'device', refreshToken: 'r1', expiresAt: now + 60_000 };
  const ok = fakeGitHub({ '/login/oauth/access_token': { body: { access_token: 'new', refresh_token: 'r2', expires_in: 28800, refresh_token_expires_in: 15811200 } } });
  assert.equal(await g.renewGitHubSignIn(soon, ok.http, now), true);
  assert.equal(soon.token, 'new');
  assert.equal(soon.refreshToken, 'r2');
  assert.equal(soon.expiresAt, now + 28_800_000);
  assert.match(ok.calls[0].body, /grant_type=refresh_token/);
  // Not due, pasted tokens and OAuth-app tokens (no expiry) are left alone.
  assert.equal(await g.renewGitHubSignIn({ ...soon, expiresAt: now + 3_600_000 }, ok.http, now), false);
  assert.equal(await g.renewGitHubSignIn({ host: 'github.com', token: 'p', tokenSource: 'pat' }, ok.http, now), false);
  assert.equal(await g.renewGitHubSignIn({ host: 'github.com', token: 'o', tokenSource: 'device' }, ok.http, now), false);
  const refused = { ...soon, refreshToken: 'r1', expiresAt: now + 60_000 };
  assert.equal(await g.renewGitHubSignIn(refused, fakeGitHub({ '/login/oauth/access_token': { body: { error: 'bad_refresh_token' } } }).http, now), true);
  assert.equal(refused.signInExpired, true);
  const offline = { ...soon, refreshToken: 'r1', expiresAt: now + 60_000, signInExpired: false };
  await assert.rejects(g.renewGitHubSignIn(offline, fakeGitHub({ '/login/oauth/access_token': new Error('offline') }).http, now), /Couldn’t reach/);
  assert.equal(offline.signInExpired, false);
  const lapsed = { ...soon, refreshToken: 'r1', expiresAt: now + 60_000, refreshTokenExpiresAt: now - 1 };
  assert.equal(await g.renewGitHubSignIn(lapsed, ok.http, now), true);
  assert.equal(lapsed.signInExpired, true);
  // An expired sign-in is not offered to the agent.
  assert.equal(g.githubConnectorConfig({ host: 'github.com', token: 't', signInExpired: true }), null);
});

test('organizations needing single sign-on or owner approval are named with where to fix them', async () => {
  const f = fakeGitHub({
    '/user/orgs': { body: [{ login: 'open-org' }, { login: 'saml-org' }, { login: 'locked-org' }] },
    '/orgs/open-org/': { body: [] },
    '/orgs/saml-org/': { status: 403, headers: { 'X-GitHub-SSO': 'required; url=https://github.com/orgs/saml-org/sso?authorization_request=abc' }, body: { message: 'Resource protected by organization SAML enforcement.' } },
    '/orgs/locked-org/': { status: 403, body: { message: 'Although you appear to have the correct authorization credentials, the `locked-org` organization has enabled OAuth App access restrictions' } },
  });
  const access = await g.checkOrgAccess(f.http, 'github.com', 'tok', 'Ov23abc');
  assert.deepEqual(access.map((a) => [a.org, a.state]), [['open-org', 'ok'], ['saml-org', 'sso'], ['locked-org', 'approval']]);
  assert.equal(access[1].url, 'https://github.com/orgs/saml-org/sso?authorization_request=abc');
  assert.equal(access[2].url, 'https://github.com/settings/connections/applications/Ov23abc');
  const partial = fakeGitHub({ '/user/orgs': { headers: { 'x-github-sso': 'partial-results; organizations=21955855' }, body: [] } });
  assert.equal((await g.checkOrgAccess(partial.http, 'github.com', 'tok')).at(0).state, 'sso');
  await assert.rejects(g.checkOrgAccess(fakeGitHub({ '/user/orgs': { status: 401, body: {} } }).http, 'github.com', 'bad'), /didn’t accept the token/);
});

test('other online connectors can use a registered sign-in app; keys turn browser sign-in off', { skip: PAID_SKIP }, () => {
  const base = { name: 'svc', transport: 'remote', url: 'https://svc.example/mcp', command: '', headerName: '', headerValue: '' };
  assert.deepEqual(g.connectorServerConfig({ ...base, headers: [], oauth: { clientId: ' cid ', clientSecret: ' sec ', scope: 'read' } }).oauth, { clientId: 'cid', clientSecret: 'sec', scope: 'read' });
  assert.deepEqual(g.connectorServerConfig({ ...base, headers: [], oauth: { clientId: 'cid' } }).oauth, { clientId: 'cid' });
  assert.equal(g.connectorServerConfig({ ...base, headers: [] }).oauth, undefined);
  assert.equal(g.connectorServerConfig({ ...base, headers: [{ name: 'Authorization', value: 'Bearer k' }], oauth: { clientId: 'cid' } }).oauth, false);
  assert.equal(g.githubConnectorConfig({ host: 'github.com', token: 't' }).oauth, false);
});

test('sign-in errors from the engine read as what to do', () => {
  assert.match(g.plainConnectorError('Incompatible auth server: does not support dynamic client registration'), /registered with it/);
  assert.match(g.plainConnectorError('listen EADDRINUSE: address already in use 127.0.0.1:19876'), /port 19876/);
  assert.match(g.plainConnectorError('invalid redirect_uri'), /return address/);
  assert.match(g.plainConnectorError('invalid_client'), /client ID or secret/);
  assert.match(g.plainConnectorError('OAuth error: access_denied'), /cancelled/);
  assert.doesNotMatch(g.plainConnectorError('spawn EACCES permission denied'), /cancelled/);
  assert.match(g.plainConnectorError('SSE error: Non-200 status code (400)'), /refused the request/);
});
