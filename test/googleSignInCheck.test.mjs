import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Google refuses an unusable sign-in app on a dead-end browser page; Marginalia asks first and explains.
const bundlePath = path.resolve('.googleSignInCheck.test.cjs');
await esbuild.build({ entryPoints: ['src/services/connectorSignIn.ts'], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath, external: ['obsidian', 'electron'] });
const m = createRequire(import.meta.url)(bundlePath);
test.after(() => rm(bundlePath, { force: true }));

// Google's own error addresses, as captured 2026-12-06 (the code sits inside an encoded message).
const errorAt = (code) => `https://accounts.google.com/signin/oauth/error?authError=${encodeURIComponent(Buffer.from(`\n${String.fromCharCode(code.length)}${code}\x12 more text`).toString('base64'))}&client_id=1`;
const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth?client_id=123456-abc.apps.googleusercontent.com';

test('the codes Google puts in its error address are read', () => {
  for (const code of ['redirect_uri_mismatch', 'invalid_client', 'deleted_client', 'disabled_client', 'org_internal']) assert.equal(m.googleProblemFrom(errorAt(code)), code);
  assert.equal(m.googleProblemFrom('https://accounts.google.com/signin/oauth/error?authError=ChVyZWRpcmVjdF91cmlfbWlzbWF0Y2g%3D'), 'redirect_uri_mismatch', 'real captured value');
  assert.equal(m.googleProblemFrom('https://accounts.google.com/v3/signin/identifier?x=1'), null, 'a normal sign-in page is no problem');
});

test('a wrong return address stops before the browser, with the fix and the app page', async () => {
  const problem = await m.checkGoogleSignInApp(AUTH, '123456-abc.apps.googleusercontent.com', async () => errorAt('redirect_uri_mismatch')).catch((e) => e);
  assert.ok(problem instanceof m.SignInAppProblem);
  assert.match(problem.message, /127\.0\.0\.1:19876\/mcp\/oauth\/callback/);
  assert.match(problem.message, /Authorized redirect URIs/);
  assert.match(problem.message, /Desktop app/);
  assert.equal(m.googleClientPage(problem.clientId), 'https://console.cloud.google.com/apis/credentials/oauthclient/123456-abc.apps.googleusercontent.com?project=123456');
});

test('anything else goes on to the browser: a good app, an unknown code, no answer, another service', async () => {
  await m.checkGoogleSignInApp(AUTH, 'c', async () => 'https://accounts.google.com/v3/signin/identifier');
  await m.checkGoogleSignInApp(AUTH, 'c', async () => errorAt('something_new'));
  await m.checkGoogleSignInApp(AUTH, 'c', async () => null);
  let asked = false;
  await m.checkGoogleSignInApp('https://login.microsoftonline.com/common/oauth2/v2.0/authorize?x=1', 'c', async () => { asked = true; return errorAt('redirect_uri_mismatch'); });
  assert.equal(asked, false, 'only Google is asked');
});
