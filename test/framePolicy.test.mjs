import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';
import { FREE_SOURCE } from './helpers/edition.mjs';

// Preview frames: only pages whose every script Marginalia wrote keep Obsidian access; every other
// page runs isolated, and links never start programs (src/services/framePolicy.ts).
const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-frame-'));
test.after(() => rm(dir, { recursive: true, force: true }));

// Node build: hashes, launch rules, message parsing.
await esbuild.build({ entryPoints: ['src/services/framePolicy.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'node.cjs'), logLevel: 'silent' });
const N = createRequire(import.meta.url)(path.join(dir, 'node.cjs'));

test('script hashes match what a CSP sha256 source expects', () => {
  const text = "console.log('hi')";
  assert.equal(N.scriptHash(text), createHash('sha256').update(text).digest('base64'));
  assert.equal(N.scriptHash('a\r\nb'), N.scriptHash('a\nb'), 'line breaks as the HTML parser reads them');
});

test('links never start programs, scripts, app bundles or executable files', () => {
  for (const p of ['/x/Evil.app', '/x/Evil.app/', 'C:\\x\\run.e' + 'xe', '/x/a.command', '/x/a.s' + 'h', '/x/a.ps1', '/x/a.jar', '/x/a.lnk', '/x/a.js', '/x/a.py', '/x/a.scpt']) assert.equal(N.isLaunchablePath(p), true, p);
  for (const p of ['/x/report.pdf', '/x/notes.docx', '/x/data.csv', '/x/folder', '/x/page.html']) assert.equal(N.isLaunchablePath(p, 0o644), false, p);
  assert.equal(N.isLaunchablePath('/x/tool', 0o755), true, 'executable file with no extension');
  assert.equal(N.isLaunchablePath('/x/report.pdf', 0o755), false, 'an executable bit on a document is not a program');
});

test('only well-formed link messages from the bridge are accepted', () => {
  assert.equal(N.frameLinkRequest({ type: N.FRAME_MESSAGE, href: 'https://a.example' }), 'https://a.example');
  for (const bad of [null, 'x', { type: 'other', href: 'x' }, { type: N.FRAME_MESSAGE, href: 3 }, { type: N.FRAME_MESSAGE, href: 'x'.repeat(9000) }]) assert.equal(N.frameLinkRequest(bad), null);
});

test('policies: trusted pages run only their hashed scripts; isolated pages load nothing from the network', () => {
  const trusted = N.trustedPagePolicy(['abc=']);
  assert.match(trusted, /script-src 'sha256-abc='/);
  assert.doesNotMatch(/script-src[^;]*/.exec(trusted)[0], /unsafe-inline|unsafe-eval/);
  assert.match(N.trustedPagePolicy([]), /script-src 'none'/);
  assert.match(N.isolatedPagePolicy(), /connect-src 'none'/);
});

// Browser build: judgePage with Chromium's own HTML parser.
test('judgePage trusts only pages whose every script is known, in a real browser parser', async (t) => {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright')); } catch { return t.skip('Playwright not available (set MARGINALIA_PLAYWRIGHT_MODULE)'); }
  const shim = path.join(dir, 'shim.js');
  // createHash is replaced by a precomputed table: the test passes known hashes from Node.
  await writeFile(shim, "export function createHash(){let t='';return{update(s){t=s;return this},digest(){return globalThis.__hash(t)}}}export default{extname:(p)=>{const m=/\\.[^./\\\\]*$/.exec(p);return m?m[0]:''}};");
  await esbuild.build({ entryPoints: ['src/services/framePolicy.ts'], bundle: true, platform: 'browser', format: 'iife', globalName: 'FP', outfile: path.join(dir, 'browser.js'), alias: { crypto: shim, path: shim }, logLevel: 'silent' });
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const known = "console.log('marginalia')";
  const hashes = { [known.replace(/\r\n?/g, '\n')]: createHash('sha256').update(known).digest('base64') };
  await page.setContent('<html><body></body></html>');
  await page.evaluate((table) => { globalThis.__hash = (s) => table[s] ?? 'unknown-' + s.length; }, hashes);
  await page.addScriptTag({ path: path.join(dir, 'browser.js') });
  const judge = (html) => page.evaluate(({ html, known }) => FP.judgePage(html, new Set([globalThis.__hash(known)])), { html, known });
  const ok = await judge(`<p>Hi</p><script type="application/json" id="d">{"a":"<b>"}</script><script>${known}</script>`);
  assert.equal(ok.trusted, true);
  const cases = {
    'unknown script': '<script>alert(1)</script>',
    'external script': `<script src="x.js"></script>`,
    'inline handler': '<img src="x" onerror="alert(1)">',
    'SVG handler': '<svg><circle onload="alert(1)"/></svg>',
    'javascript link': '<a href=" java\tscript:alert(1)">x</a>',
    'nested frame': '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
    'object': '<object data="x.html"></object>',
    'template script': '<template><script>alert(1)</script></template>',
    'module script': '<script type="module">alert(1)</script>',
    'importmap': '<script type="importmap">{}</script>',
    'SVG script': '<svg><script>alert(1)</script></svg>',
  };
  for (const [label, html] of Object.entries(cases)) {
    const verdict = await judge(`<script>${known}</script>${html}`);
    assert.equal(verdict.trusted, false, label);
  }
});

// A small synchronous SHA-256 for the browser build (FIPS 180-4), b64 out.
const SHA_SHIM = `
const K=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
function sha(bytes){const l=bytes.length,n=((l+9+63)>>6)<<6,m=new Uint8Array(n);m.set(bytes);m[l]=0x80;const dv=new DataView(m.buffer);dv.setUint32(n-4,l*8>>>0);dv.setUint32(n-8,Math.floor(l/0x20000000));
let h=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];const w=new Uint32Array(64);const r=(x,k)=>(x>>>k)|(x<<(32-k));
for(let o=0;o<n;o+=64){for(let i=0;i<16;i++)w[i]=dv.getUint32(o+i*4);for(let i=16;i<64;i++){const a=w[i-15],b=w[i-2];w[i]=(w[i-16]+(r(a,7)^r(a,18)^(a>>>3))+w[i-7]+(r(b,17)^r(b,19)^(b>>>10)))>>>0;}
let [A,B,C,D,E,F,G,H]=h;for(let i=0;i<64;i++){const t1=(H+(r(E,6)^r(E,11)^r(E,25))+((E&F)^(~E&G))+K[i]+w[i])>>>0,t2=((r(A,2)^r(A,13)^r(A,22))+((A&B)^(A&C)^(B&C)))>>>0;H=G;G=F;F=E;E=(D+t1)>>>0;D=C;C=B;B=A;A=(t1+t2)>>>0;}
h=h.map((v,i)=>(v+[A,B,C,D,E,F,G,H][i])>>>0);}
let s='';for(const v of h)for(let k=24;k>=0;k-=8)s+=String.fromCharCode((v>>>k)&255);return btoa(s);}
export function createHash(){let t='';return{update(x){t=x;return this},digest(){return sha(new TextEncoder().encode(t))}}}
export default{extname:(p)=>{const m=/\\.[^./\\\\]*$/.exec(p);return m?m[0]:''}};`;

test('Marginalia’s own report pages, with charts and dashboards, keep their wiring (judged trusted)', async (t) => {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright')); } catch { return t.skip('Playwright not available (set MARGINALIA_PLAYWRIGHT_MODULE)'); }
  const shim = path.join(dir, 'sha-shim.js');
  await writeFile(shim, SHA_SHIM);
  await esbuild.build({ entryPoints: ['src/services/framePolicy.ts'], bundle: true, platform: 'browser', format: 'iife', globalName: 'FP', outfile: path.join(dir, 'browser-sha.js'), alias: { crypto: shim, path: shim }, logLevel: 'silent' });
  const entry = path.join(dir, 'viz-entry.ts');
  await writeFile(entry, `export { renderReportPage, trustedReportScripts } from '${path.resolve('src/agent/viz/viz').replace(/\\/g, '/')}'; export { D3_V7_SOURCE } from '${path.resolve('src/agent/d3Vendor').replace(/\\/g, '/')}'; export { makeStandaloneHtml } from '${path.resolve('src/services/standaloneHtml').replace(/\\/g, '/')}';`);
  await esbuild.build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', target: 'node20', loader: { '.ttf': 'base64', '.txt': 'text' }, outfile: path.join(dir, 'viz.cjs'), logLevel: 'silent' });
  const V = createRequire(import.meta.url)(path.join(dir, 'viz.cjs'));
  const figure = { kind: 'figure', spec: { type: 'line', title: 'Claims rose <after> March', series: [{ name: 'Claims', points: [{ x: '2026-01', y: 3 }, { x: '2026-02', y: 4 }] }] } };
  // Exactly what the preview frames: theme style, d3, then the page through makeStandaloneHtml.
  const framed = (html) => `<style>:root{}</style>\n<script>${V.D3_V7_SOURCE.replace(/<\/script/gi, '<\\/script')}</script>\n${V.makeStandaloneHtml(html, '').html}`;
  const pages = {
    plain: V.renderReportPage({ title: 'Plain <b>page</b>', source: 'S', blocks: [{ kind: 'note', text: 'N <img src=x onerror=alert(1)>' }] }),
    chart: V.renderReportPage({ title: 'Chart', source: 'S', blocks: [figure] }),
    dashboard: V.renderReportPage({ title: 'Dash', source: 'S', layout: 'dashboard', glance: [{ label: 'A', value: '1' }], blocks: [figure] }),
  };
  const known = [...V.trustedReportScripts(), ''];
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent('<html><body></body></html>');
  await page.addScriptTag({ path: path.join(dir, 'browser-sha.js') });
  for (const [label, html] of Object.entries(pages)) {
    const verdict = await page.evaluate(({ html, known }) => FP.judgePage(html, FP.knownScriptHashes(known)), { html: framed(html), known });
    assert.equal(verdict.trusted, true, `${label}: ${verdict.reason}`);
  }
  // An agent value that slips past escaping becomes an inline handler: the page is then isolated.
  const injected = V.renderReportPage({ title: 'T', subtitle: '<img src=x onerror=alert(1)>', source: 'S', blocks: [] });
  const verdict = await page.evaluate(({ html, known }) => FP.judgePage(html, FP.knownScriptHashes(known)), { html: framed(injected), known });
  assert.equal(verdict.trusted, false, 'unescaped subtitle markup is caught');
});

test('in a real frame, the policy runs Marginalia’s hashed scripts and blocks everything else', async (t) => {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright')); } catch { return t.skip('Playwright not available (set MARGINALIA_PLAYWRIGHT_MODULE)'); }
  const V = createRequire(import.meta.url)(path.join(dir, 'viz.cjs'));
  const html = V.renderReportPage({ title: 'Dash “quotes” – é', source: 'S', layout: 'dashboard', glance: [{ label: 'A', value: '1' }], blocks: [{ kind: 'figure', spec: { type: 'hbar', title: 'Bars', rows: [{ label: 'A', value: 1 }, { label: 'B', value: 2 }] } }] });
  const framedPage = `<script>${V.D3_V7_SOURCE.replace(/<\/script/gi, '<\\/script')}</script>\n${V.makeStandaloneHtml(html, '').html}`;
  // Node computes the hashes, exactly as the preview does; Chromium enforces them.
  const recorder = "window.__v=[];window.__d=[];document.addEventListener('securitypolicyviolation',function(e){window.__v.push(e.violatedDirective);window.__d.push([e.effectiveDirective,e.blockedURI,(e.sample||'').slice(0,40),e.lineNumber])});";
  const scripts = [...V.trustedReportScripts(), "document.documentElement.dataset.ran='yes'", recorder];
  const allowed = [...new Set(scripts.map(N.scriptHash))];
  const srcdoc = `<meta http-equiv="Content-Security-Policy" content="${N.trustedPagePolicy(allowed)}">\n<script>${recorder}</script><script>document.documentElement.dataset.ran='yes'</script><script>document.documentElement.dataset.evil='yes'</script><img src="x:" onerror="document.documentElement.dataset.handler='yes'">\n${framedPage}`;
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent('<html><body><iframe id="f" style="width:900px;height:700px" sandbox="allow-same-origin allow-scripts"></iframe></body></html>');
  await page.evaluate((s) => new Promise((resolve) => { const f = document.getElementById('f'); f.onload = () => resolve(); f.srcdoc = s; }), srcdoc);
  await page.waitForTimeout(800);
  const state = await page.evaluate(() => { const w = document.getElementById('f').contentWindow, d = w.document.documentElement; return { ran: d.dataset.ran, evil: d.dataset.evil, handler: d.dataset.handler, d3: typeof w.d3, bars: d.querySelectorAll('svg rect, svg path').length, violations: w.__v, detail: w.__d }; });
  assert.equal(state.ran, 'yes', 'a hashed script runs');
  assert.equal(state.evil, undefined, 'an unknown script is blocked');
  assert.equal(state.handler, undefined, 'an inline handler is blocked');
  assert.equal(state.d3, 'object', 'the injected d3 runs');
  assert.ok(state.bars > 0, 'the chart drew');
  // Exactly two violations: the unknown script and the handler. Any more means a Marginalia script was blocked.
  const scriptViolations = state.detail.filter(([directive]) => directive.startsWith('script-src'));
  assert.deepEqual(scriptViolations.map(([d]) => d).sort(), ['script-src-attr', 'script-src-elem'], JSON.stringify(state.detail));
});

test('every report subtitle escapes outside text, and artifacts never set one from agent data', async () => {
  const { readFile } = await import('node:fs/promises');
  const pages = await readFile('src/agent/reportPages.ts', 'utf8');
  // Each subtitle built from a variable passes it through esc(); fixed sentences and counts need nothing.
  for (const m of pages.matchAll(/subtitle: (`[^`]*`|\[[^\n]*\]\.filter\(Boolean\)\.map\(esc\)[^\n]*)/g)) {
    const raw = m[1];
    if (raw.startsWith('[')) continue; // the whole list goes through .map(esc)
    for (const v of raw.matchAll(/\$\{([^}]+)\}/g)) {
      const expr = v[1];
      if (/^(esc|plural|fileLink|fmt|where)\(|^firstCheck \?|\? `/.test(expr) || /^(p\.(rows|summary|dpi))/.test(expr)) continue;
      if (/^[\w.?]+ \? '[^']*' : '[^']*'$/.test(expr)) continue; // picks one of two fixed sentences
      assert.match(expr, /esc\(|plural\(|join\(/, `unescaped subtitle value: ${expr}`);
    }
  }
  for (const file of ['src/agent/viz/artifacts.ts', 'src/services/artifactPreview.ts']) assert.doesNotMatch(await readFile(file, 'utf8'), /\bsubtitle\b/, `${file} must not pass agent data to subtitle`);
});

test('page code names the edition font "Marginalia Sans", never a proprietary family', async () => {
  const { readFile } = await import('node:fs/promises');
  // The review calendar is part of the Pro multi-reviewer workbench: the Free source has none.
  for (const file of ['src/agent/viz/runtime.js.txt', ...(FREE_SOURCE ? [] : ['src/services/reviewCalendar.css.txt']), 'src/agent/viz/viz.ts']) {
    const text = await readFile(file, 'utf8');
    assert.doesNotMatch(text, /Anthropic Sans|Bookerly/, file);
  }
  // Chart export carries the page's own font face, which is named Marginalia Sans.
  assert.match(await readFile('src/agent/viz/runtime.js.txt', 'utf8'), /\/Marginalia Sans\/\.test\(r\.cssText\)/);
});
