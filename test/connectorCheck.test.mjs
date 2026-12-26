import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Settings → Connectors → Check: plain statuses, headers and settings, and a real tool list from a local server.
const bundlePath = path.resolve('.connectorCheck.test.cjs');
await esbuild.build({
  stdin: { contents: "export { describeConnectorStatus, plainConnectorError, connectorServerConfig, connectorHeaders, gmailConnector, emptyConnector, ownConnectorNeedsSignIn } from './src/services/connectors'; export { MARKETPLACE_CONNECTORS, MARKETPLACES } from './src/services/connectorCatalog'; export { listConnectorTools, parseMcpHttpReply, resolveEnvRefs } from './src/services/connectorTools';", resolveDir: path.resolve('.'), loader: 'ts' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath, external: ['obsidian'],
});
const require = createRequire(import.meta.url);
const m = require(bundlePath);
const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-connector-'));
test.after(async () => { await rm(bundlePath, { force: true }); await rm(dir, { recursive: true, force: true }); });

test('statuses read as plain words with what to do next', async () => {
  const none = async () => [];
  assert.equal((await m.describeConnectorStatus({ status: 'needs_auth' }, {}, none)).label, 'Needs you to sign in');
  const failed = await m.describeConnectorStatus({ status: 'failed', error: 'Executable not found in $PATH: "uvx"' }, {}, none);
  assert.equal(failed.tone, 'error');
  assert.match(failed.detail, /isn’t installed/);
  assert.match(m.plainConnectorError("'npx' is not recognized as an internal or external command"), /isn’t installed/);
  assert.match(m.plainConnectorError('HTTP 401 Unauthorized'), /refused/);
  const ok = await m.describeConnectorStatus({ status: 'connected' }, { type: 'remote' }, async () => ['b', 'a']);
  assert.deepEqual(ok.tools, ['b', 'a']);
  const browser = await m.describeConnectorStatus({ status: 'connected' }, { type: 'remote' }, async () => null);
  assert.match(browser.detail, /browser/);
  assert.equal((await m.describeConnectorStatus(undefined, {}, none)).label, 'Not checked');
});

test('several headers, settings for local connectors, and the older single header', () => {
  const remote = m.connectorServerConfig({ name: 'x', transport: 'remote', url: 'https://e.test/mcp', command: '', headerName: '', headerValue: '', headers: [{ name: 'Authorization', value: 'Bearer a' }, { name: 'X-Org', value: '42' }, { name: '', value: 'ignored' }] });
  assert.deepEqual(remote.headers, { Authorization: 'Bearer a', 'X-Org': '42' });
  const legacy = m.connectorServerConfig({ name: 'x', transport: 'remote', url: 'https://e.test/mcp', command: '', headerName: 'Authorization', headerValue: 'Bearer old' });
  assert.deepEqual(legacy.headers, { Authorization: 'Bearer old' });
  const browser = m.connectorServerConfig({ name: 'x', transport: 'remote', url: 'https://e.test/mcp', command: '', headerName: 'Authorization', headerValue: '', headers: [] });
  assert.equal(browser.headers, undefined);
  const local = m.connectorServerConfig({ name: 'x', transport: 'local', url: '', command: 'node server.js', headerName: '', headerValue: '', env: [{ name: 'API_KEY', value: 'k' }] });
  assert.deepEqual(local.environment, { API_KEY: 'k' });
});

test('Gmail preset needs a Google OAuth client and requests read-only mail access', () => {
  const gmail = m.gmailConnector();
  assert.equal(gmail.url, 'https://gmailmcp.googleapis.com/mcp/v1self');
  assert.equal(m.connectorServerConfig(gmail), null);
  gmail.oauth.clientId = 'google-client-id';
  assert.equal(m.connectorServerConfig(gmail), null);
  gmail.oauth.clientSecret = 'google-client-secret';
  const config = m.connectorServerConfig(gmail);
  assert.deepEqual(config.oauth, {
    clientId: 'google-client-id',
    clientSecret: 'google-client-secret',
    scope: 'https://www.googleapis.com/auth/gmail.readonly',
  });
  assert.equal(config.url, gmail.url);
});

test('Marginalia sign-in is sent as a header for any online connector, and a typed key wins', () => {
  const custom = { name: 'notes', transport: 'remote', command: '', url: 'https://example.com/mcp', headerName: '', headerValue: '', headers: [], oauth: { clientId: 'id' } };
  assert.deepEqual(m.connectorServerConfig(custom).oauth, { clientId: 'id' });
  custom.signIn = { clientId: 'id', accessToken: 'abc', tokenEndpoint: 'https://example.com/token' };
  const signedIn = m.connectorServerConfig(custom);
  assert.deepEqual(signedIn.headers, { Authorization: 'Bearer abc' });
  // With a header the runtime never starts its own browser sign-in, so Claude Code and Codex get the same access as OpenCode.
  assert.equal(signedIn.oauth, false);
  custom.headers = [{ name: 'Authorization', value: 'Bearer typed' }];
  assert.deepEqual(m.connectorServerConfig(custom).headers, { Authorization: 'Bearer typed' });
  const gmail = m.gmailConnector();
  gmail.signIn = { clientId: 'g', accessToken: 'ya29', tokenEndpoint: 'https://oauth2.googleapis.com/token' };
  assert.deepEqual(m.connectorServerConfig(gmail).headers, { Authorization: 'Bearer ya29' });
});

test('MCP replies are read from JSON or event streams, and env references resolve', () => {
  assert.equal(m.parseMcpHttpReply('{"jsonrpc":"2.0","id":2,"result":{}}', 2).id, 2);
  assert.equal(m.parseMcpHttpReply('event: message\ndata: {"jsonrpc":"2.0","id":2,"result":{"tools":[]}}\n\n', 2).id, 2);
  assert.equal(m.resolveEnvRefs('Bearer {env:TOKEN_X}', { TOKEN_X: 'abc' }), 'Bearer abc');
  assert.equal(m.resolveEnvRefs('Bearer {env:TOKEN_X}', {}), null);
});

test('a local connector is started, listed and stopped', async () => {
  const server = path.join(dir, 'server.js');
  await writeFile(server, `
let buf='';process.stdin.on('data',c=>{buf+=c;let i;while((i=buf.indexOf('\\n'))>=0){const line=buf.slice(0,i);buf=buf.slice(i+1);if(!line.trim())continue;const m=JSON.parse(line);
if(m.method==='initialize')process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'t',version:'1'}}})+'\\n');
if(m.method==='tools/list')process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{tools:[{name:'search'},{name:'echo'}]}})+'\\n');
if(m.method==='initialize'&&process.env.NEEDS!=='yes')process.exit(3);}});`);
  const tools = await m.listConnectorTools({ type: 'local', command: [process.execPath, server], environment: { NEEDS: 'yes' } }, 10000);
  assert.deepEqual(tools, ['echo', 'search']);
  await assert.rejects(m.listConnectorTools({ type: 'local', command: [path.join(dir, 'missing-program')] }, 5000), /Could not start it|stopped/);
});

test('a connector with its own sign-in app but no token asks for sign-in even when tools list without one', () => {
  const gmail = m.gmailConnector();
  assert.equal(m.ownConnectorNeedsSignIn(gmail), true);
  assert.equal(m.ownConnectorNeedsSignIn({ ...gmail, url: 'https://gmailmcp.googleapis.com/mcp/v1', oauth: { clientId: 'id.apps.googleusercontent.com' } }), true);
  assert.equal(m.ownConnectorNeedsSignIn({ ...gmail, signIn: { accessToken: 't' } }), false);
  assert.equal(m.ownConnectorNeedsSignIn({ ...gmail, headers: [{ name: 'Authorization', value: 'Bearer k' }] }), false);
  assert.equal(m.ownConnectorNeedsSignIn({ ...{ ...m.emptyConnector(), name: 'x', url: 'https://x.example/mcp', headers: [] }, url: 'https://example.com/mcp' }), false);
  assert.equal(m.ownConnectorNeedsSignIn(undefined), false);
});

test('marketplace connectors: real addresses, distinct, and both marketplaces are linked', () => {
  const urls = m.MARKETPLACE_CONNECTORS.map((c) => c.url);
  assert.equal(new Set(urls).size, urls.length);
  assert.ok(urls.includes('https://pubmed.mcp.claude.com/mcp'));
  assert.ok(m.MARKETPLACE_CONNECTORS.every((c) => /^https:\/\//.test(c.url) && c.note && ['none', 'sign-in'].includes(c.signIn)));
  assert.deepEqual(m.MARKETPLACES.map((x) => x.url), ['https://claude.com/marketplace/plugins', 'https://openai.com/business/plugins/']);
  const pubmed = { ...m.emptyConnector(), name: 'pubmed', url: 'https://pubmed.mcp.claude.com/mcp', headers: [] };
  assert.ok(m.connectorServerConfig(pubmed), 'a no-sign-in marketplace connector is usable as added');
});
