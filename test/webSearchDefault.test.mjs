import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';

const dir = await mkdtemp(path.join(tmpdir(), 'web-search-default-'));
await esbuild.build({ entryPoints: ['src/agent/webTools.ts'], bundle: true, platform: 'node', format: 'cjs', outdir: dir, outExtension: { '.js': '.cjs' }, logLevel: 'silent', external: ['electron'] });
const web = createRequire(import.meta.url)(path.join(dir, 'webTools.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));

test('web search is on with no setup, and only an explicit Off turns it off', () => {
  assert.deepEqual(web.webSearchConfigFor(undefined), { provider: 'duckduckgo' });
  assert.equal(web.webSearchConfigFor({ provider: 'off' }), null);
  assert.deepEqual(web.webSearchConfigFor({ provider: 'brave', apiKey: ' k ' }), { provider: 'brave', apiKey: 'k' });
  assert.equal(web.webSearchConfigFor({ provider: 'brave' }), null, 'a keyed service without its key is not on');
});

const PAGE = `<div class="result results_links"><h2 class="result__title"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.courtlistener.com%2Fopinion%2F1%2Fa-v-b%2F&amp;rut=abc">A v. B &amp; Co.</a></h2>
<a class="result__snippet" href="x">The court <b>held</b> that the claim failed.</a></div>
<div class="result"><h2><a class="result__a" href="https://example.org/page">Plain link</a></h2><a class="result__snippet">Second snippet</a></div>
<div class="result"><a class="result__a" href="javascript:alert(1)">Bad</a></div>`;

test('DuckDuckGo results are read to real addresses, titles and snippets, and unsafe links are dropped', () => {
  const r = web.parseDuckDuckGoHtml(PAGE, 8);
  assert.deepEqual(r.map((x) => x.url), ['https://www.courtlistener.com/opinion/1/a-v-b/', 'https://example.org/page']);
  assert.equal(r[0].title, 'A v. B & Co.');
  assert.equal(r[0].snippet, 'The court held that the claim failed.');
  assert.equal(web.parseDuckDuckGoHtml(PAGE, 1).length, 1);
});

test('a human-check page is explained, not reported as "no results"', () => {
  assert.throws(() => web.parseDuckDuckGoHtml('<html><body>Unfortunately, bots use DuckDuckGo too. Please complete the following challenge: anomaly-modal</body></html>', 5), /human check/);
  assert.deepEqual(web.parseDuckDuckGoHtml('<html><body>No results.</body></html>', 5), []);
});

test('requests carry this computer\'s own browser identity when it is known, and a plain name otherwise', () => {
  const real = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) obsidian/1.16.2 Chrome/140.0.0.0 Electron/38.0.0 Safari/537.36';
  assert.equal(web.userAgent({ MARGINALIA_USER_AGENT: real }), real);
  assert.match(web.userAgent({}), /^Marginalia\//);
  assert.match(web.userAgent({ MARGINALIA_USER_AGENT: 'x\ny' }), /^Marginalia\//, 'a header-injection string is ignored');
});

test('the search tool calls DuckDuckGo with that identity and returns the results', async () => {
  let seen;
  const fetchImpl = async (url, options) => { seen = { url: String(url), ua: options.headers['User-Agent'] }; return new Response(PAGE, { status: 200 }); };
  const out = await web.webSearchTool({ query: 'smith v jones' }, { provider: 'duckduckgo' }, fetchImpl);
  assert.equal(out.payload.ok, true);
  assert.equal(out.payload.count, 2);
  assert.match(seen.url, /html\.duckduckgo\.com\/html\/\?q=smith\+v\+jones/);
  assert.ok(seen.ua.length > 10);
});

const html = (t) => `<html><head><title>${t}</title></head><body><p>${t} body text</p></body></html>`;
function router(routes) {
  const seen = [];
  const fn = async (url, options = {}) => {
    const href = String(url); seen.push(href);
    for (const [match, make] of routes) if (href.includes(match)) return make(href, options);
    return new Response('nope', { status: 500 });
  };
  fn.seen = seen; return fn;
}
const okPage = (body) => new Response(body, { status: 200, headers: { 'content-type': 'text/html' } });
const noNet = { allowPrivateHttp: true };

test('a page that is gone falls back to the Wayback copy, and says it is a saved copy with its date', async () => {
  const f = router([
    ['archive.org/wayback/available', () => new Response(JSON.stringify({ archived_snapshots: { closest: { available: true, url: 'http://web.archive.org/web/20200102030405/https://gone.example.org/a', timestamp: '20200102030405' } } }), { status: 200 })],
    ['web.archive.org/web/', () => okPage(html('Old page'))],
    ['gone.example.org', () => new Response('gone', { status: 404 })],
  ]);
  const out = await web.webFetchTool({ url: 'https://gone.example.org/a' }, f, noNet);
  assert.equal(out.payload.ok, true);
  assert.equal(out.payload.saved_copy, true);
  assert.equal(out.payload.captured, '2020-01-02');
  assert.equal(out.payload.live_status, 404);
  assert.match(out.payload.note, /saved copy from 2020-01-02, not the page as it reads today/);
  assert.match(out.payload.snapshot_url, /^https:\/\/web\.archive\.org\//);
  assert.equal(out.payload.url, 'https://gone.example.org/a');
});

test('no saved copy, a page that works, a switch-off, and an archive address all behave plainly', async () => {
  const none = router([['archive.org/wayback/available', () => new Response(JSON.stringify({ archived_snapshots: {} }), { status: 200 })], ['gone.example.org', () => new Response('x', { status: 403 })]]);
  const a = await web.webFetchTool({ url: 'https://gone.example.org/a' }, none, noNet);
  assert.equal(a.payload.ok, false);
  assert.equal(a.payload.status, 403);
  assert.match(a.payload.archive, /no saved copy/);
  const live = router([['fine.example.org', () => okPage(html('Fine'))]]);
  const b = await web.webFetchTool({ url: 'https://fine.example.org/' }, live, noNet);
  assert.equal(b.payload.ok, true); assert.equal(b.payload.saved_copy, undefined);
  assert.equal(live.seen.some((u) => u.includes('archive.org')), false, 'a working page never touches the archive');
  const off = router([['gone.example.org', () => new Response('x', { status: 404 })]]);
  const c = await web.webFetchTool({ url: 'https://gone.example.org/a', archive_fallback: false }, off, noNet);
  assert.equal(c.payload.ok, false); assert.equal(off.seen.length, 1);
  const arch = router([['web.archive.org', () => new Response('x', { status: 404 })]]);
  const d = await web.webFetchTool({ url: 'https://web.archive.org/web/2020/https://x.org/' }, arch, noNet);
  assert.equal(d.payload.ok, false); assert.equal(arch.seen.length, 1, 'an archive address is not looked up in the archive');
});
