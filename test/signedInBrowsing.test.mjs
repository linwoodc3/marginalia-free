import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { request } from 'node:http';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Pages the person is signed in to become evidence like any other page:
// only sites they added, only page text leaves Obsidian, a copy is kept so
// quotes are checked, and the local reader refuses anyone without its token.
const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-signed-in-'));
const build = async (entry, name) => {
  const outfile = path.join(dir, name);
  await esbuild.build({ entryPoints: [path.resolve(entry)], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile, alias: { electron: path.resolve('test/fixtures/electron-stub.cjs') } });
  return createRequire(import.meta.url)(outfile);
};
const W = await build('src/agent/webTools.ts', 'web.cjs');
const S = await build('src/agent/sourceCheck.ts', 'sources.cjs');
const B = await build('src/services/signedInBrowser.ts', 'browser.cjs');
test.after(() => rm(dir, { recursive: true, force: true }));

test('only the sites the person added, and their subdomains, can be read', () => {
  const sites = ['https://www.jstor.org', 'https://intranet.example.org'];
  assert.equal(W.siteAllows(sites, 'https://www.jstor.org/stable/123'), true);
  assert.equal(W.siteAllows(sites, 'https://wiki.intranet.example.org/page'), true, 'subdomain of an added site');
  assert.equal(W.siteAllows(sites, 'https://evil-intranet.example.org.attacker.net/'), false);
  assert.equal(W.siteAllows(sites, 'https://notjstor.org/'), false, 'a look-alike suffix is not the site');
  assert.equal(W.siteAllows(sites, 'http://www.jstor.org/'), false, 'a different protocol is a different site');
  assert.equal(W.siteAllows(sites, 'file:///etc/passwd'), false);
  assert.equal(W.siteAllows(sites, 'not an address'), false);
});

test('a typed site becomes an origin; other schemes are refused', () => {
  assert.equal(B.normalizeSite('www.jstor.org/stable/1'), 'https://www.jstor.org');
  assert.equal(B.normalizeSite(' https://Intranet.Example.org/x '), 'https://intranet.example.org');
  assert.throws(() => B.normalizeSite('javascript:alert(1)'), /web address|https/);
  assert.throws(() => B.normalizeSite(''), /Enter/);
});

test('browser_read refuses unknown sites without contacting the reader, and labels what it read', async () => {
  const calls = [];
  const config = { url: 'http://127.0.0.1:1/read', token: 't', sites: ['https://www.jstor.org'] };
  const post = async (_c, body) => { calls.push(body); return { ok: true, final_url: 'https://www.jstor.org/stable/1', title: 'A paper', text: 'x'.repeat(30000), retrieved: '2026-12-09T10:00:00.000Z', links: [{ text: 'a', url: 'https://www.jstor.org/a' }] }; };

  const none = await W.browserReadTool({ url: 'https://www.jstor.org/' }, null, post);
  assert.equal(none.isError, true);
  assert.match(none.payload.error, /Signed-in sites/);

  const other = await W.browserReadTool({ url: 'https://www.example.com/' }, config, post);
  assert.equal(other.isError, true);
  assert.match(other.payload.error, /web_fetch/);
  assert.equal(calls.length, 0, 'the reader is not asked for a site the person did not add');

  const ok = await W.browserReadTool({ url: 'https://www.jstor.org/stable/1', max_chars: 1000 }, config, post);
  assert.equal(ok.payload.ok, true);
  assert.equal(ok.payload.signed_in, true);
  assert.equal(ok.payload.text.length, 1000);
  assert.equal(ok.payload.next_offset, 1000);
  assert.match(ok.payload.note, /own sign-in/);
  assert.equal(ok.page.text.length, 30000, 'the full text is kept for the page copy');
  assert.equal(ok.page.signedIn, true);

  const failed = await W.browserReadTool({ url: 'https://www.jstor.org/x' }, config, async () => ({ ok: false, error: 'The site sent Marginalia to login.example.com' }));
  assert.equal(failed.isError, true);
  assert.match(failed.payload.error, /login\.example\.com/);
});

test('web_fetch hands back the whole page for the copy, not just the part shown', async () => {
  const html = `<html><head><title>T</title></head><body><p>${'word '.repeat(5000)}The key sentence is here.</p></body></html>`;
  const fetchImpl = async () => new Response(html, { status: 200, headers: { 'content-type': 'text/html' } });
  const r = await W.webFetchTool({ url: 'https://example.org/a', max_chars: 1000 }, fetchImpl, { allowPrivateHttp: false });
  assert.equal(r.payload.ok, true);
  assert.equal(r.payload.text.length, 1000);
  assert.match(r.page.text, /The key sentence is here\./);
});

test('a web quote is checked against the page as a tool read it', async () => {
  const seenFile = path.join(dir, 'conversation-state', 'seen-urls-c1.json');
  S.addSeenUrls(seenFile, ['https://www.jstor.org/stable/1', 'https://example.org/other']);
  S.savePageCopy(seenFile, { url: 'https://www.jstor.org/stable/1', final_url: 'https://www.jstor.org/stable/1/', title: 'A paper', retrieved: '2026-12-09T10:00:00.000Z', text: 'Rates rose 4 percent in 2025, the report found.', signedIn: true });
  assert.equal(S.readPageCopy(seenFile, 'https://WWW.jstor.org/stable/1#top').title, 'A paper', 'found under the same address however it is written');
  const deps = { resolve: (r) => r, readText: async () => '', seenUrls: S.readSeenUrls(seenFile), pageCopy: (u) => S.readPageCopy(seenFile, u) };
  const results = await S.checkSources([
    { id: 'a', basis: 'evidence', source: 'https://www.jstor.org/stable/1', quote: 'rates rose 4 percent in 2025' },
    { id: 'b', basis: 'evidence', source: 'https://www.jstor.org/stable/1', quote: 'rates fell sharply' },
    { id: 'c', basis: 'evidence', source: 'https://example.org/other', quote: 'anything' },
    { id: 'd', basis: 'evidence', source: 'https://never-opened.org/', quote: 'anything' },
  ], deps);
  assert.deepEqual(results.map((r) => [r.id, r.status, r.ok]), [
    ['a', 'web_quote_ok', true], ['b', 'web_quote_not_found', false], ['c', 'web_seen', true], ['d', 'web_not_seen', false],
  ]);
  assert.match(results[0].label, /read with your sign-in/);
  assert.match(results[2].detail, /no copy of this page/);
});

const post = (url, { headers = {}, body = '{}' } = {}) => new Promise((resolve, reject) => {
  const u = new URL(url);
  const req = request({ hostname: u.hostname, port: u.port, path: u.pathname, method: 'POST', headers: { 'Content-Type': 'application/json', ...headers } }, (res) => {
    let text = ''; res.on('data', (c) => { text += c; }); res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(text) }));
  });
  req.on('error', reject); req.end(body);
});

test('the local reader answers only Marginalia’s tools: token, no browser origin, its own host', async () => {
  const gateway = new B.SignedInBrowserGateway(() => []);
  await gateway.start();
  try {
    assert.match(gateway.url, /^http:\/\/127\.0\.0\.1:\d+\/read$/);
    const body = JSON.stringify({ url: 'https://www.jstor.org/' });
    assert.equal((await post(gateway.url, { body })).status, 403, 'no token');
    assert.equal((await post(gateway.url, { body, headers: { Authorization: 'Bearer wrong' } })).status, 403, 'wrong token');
    assert.equal((await post(gateway.url, { body, headers: { Authorization: `Bearer ${gateway.bearer}`, Origin: 'https://evil.example' } })).status, 403, 'a web page cannot call it');
    const ok = await post(gateway.url, { body, headers: { Authorization: `Bearer ${gateway.bearer}` } });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.ok, false);
    assert.match(ok.body.error, /not one of your signed-in sites/, 'with no sites added, nothing can be read');
  } finally { await gateway.close(); }
});

test('the tool config file is read only when complete', async () => {
  const file = path.join(dir, 'signed-in-browser.json');
  await writeFile(file, JSON.stringify({ url: 'http://127.0.0.1:9/read', token: 'abc', sites: ['https://www.jstor.org'] }));
  assert.deepEqual(W.readBrowserConfig({ MARGINALIA_BROWSER_CONFIG: file }).sites, ['https://www.jstor.org']);
  await writeFile(file, JSON.stringify({ url: 'http://127.0.0.1:9/read', token: 'abc', sites: [] }));
  assert.equal(W.readBrowserConfig({ MARGINALIA_BROWSER_CONFIG: file }), null, 'no sites: the tool is not offered');
  assert.equal(W.readBrowserConfig({}), null);
});
