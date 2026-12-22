import assert from 'node:assert/strict';
import { createServer as createHttpServer, request as httpRequest } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { connect as netConnect } from 'node:net';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { rootCertificates } from 'node:tls';
import path from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import esbuild from 'esbuild';

const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-network-'));
await esbuild.build({ entryPoints: ['src/agent/network.ts', 'src/agent/webTools.ts'], bundle: true, platform: 'node', format: 'cjs', outdir: dir, outExtension: { '.js': '.cjs' }, external: ['obsidian'], logLevel: 'silent' });
const require = createRequire(import.meta.url);
const net = require(path.join(dir, 'network.cjs'));
const web = require(path.join(dir, 'webTools.cjs'));
test.after(async () => rm(dir, { recursive: true, force: true }));

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

test('reads a macOS proxy, its exceptions and an automatic proxy file', () => {
  const found = net.parseScutilProxy(`<dictionary> {
  ExceptionsList : <array> {
    0 : *.local
    1 : 169.254/16
  }
  HTTPEnable : 1
  HTTPPort : 8080
  HTTPProxy : proxy.corp
  HTTPSEnable : 1
  HTTPSPort : 8443
  HTTPSProxy : secure.corp
  ProxyAutoConfigEnable : 1
  ProxyAutoConfigURLString : http://wpad/wpad.dat
}`);
  assert.equal(found.url, 'http://secure.corp:8443');
  assert.equal(found.noProxy, '.local,169.254/16');
  assert.equal(found.pacUrl, 'http://wpad/wpad.dat');
  assert.equal(net.parseScutilProxy('<dictionary> {\n  HTTPEnable : 0\n}').url, undefined);
});

test('reads a Windows proxy, per-protocol servers and overrides', () => {
  const found = net.parseWindowsProxy(`
HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings
    ProxyEnable    REG_DWORD    0x1
    ProxyServer    REG_SZ    http=proxy.corp:80;https=proxy.corp:443
    ProxyOverride    REG_SZ    <local>;*.corp;10.*
`);
  assert.equal(found.url, 'http://proxy.corp:443');
  assert.equal(found.noProxy, '.corp,10.*');
  assert.equal(net.parseWindowsProxy('    ProxyEnable    REG_DWORD    0x0\n    ProxyServer    REG_SZ    p:1').url, undefined);
});

test('skips the proxy for this computer and listed hosts and ranges', () => {
  assert.equal(net.bypassesProxy('localhost', ''), true);
  assert.equal(net.bypassesProxy('127.0.0.5', undefined), true);
  assert.equal(net.bypassesProxy('wiki.corp', '.corp'), true);
  assert.equal(net.bypassesProxy('corp', '.corp'), true);
  assert.equal(net.bypassesProxy('notcorp.com', '.corp'), false);
  assert.equal(net.bypassesProxy('10.2.3.4', '10.0.0.0/8'), true);
  assert.equal(net.bypassesProxy('169.254.1.1', '169.254/16'), true);
  assert.equal(net.bypassesProxy('example.org', 'intranet.example.org'), false);
  assert.equal(net.bypassesProxy('anything', '*'), true);
});

test('plain HTTP to a model: this computer always, the private network only when allowed, never the internet', () => {
  assert.equal(net.modelUrlProblem(new URL('https://api.example.com/v1'), {}), undefined);
  assert.equal(net.modelUrlProblem(new URL('http://localhost:11434/v1'), {}), undefined);
  assert.match(net.modelUrlProblem(new URL('http://10.1.2.3:8000/v1'), {}), /private network/);
  assert.equal(net.modelUrlProblem(new URL('http://10.1.2.3:8000/v1'), { allowPrivateHttp: true }), undefined);
  assert.equal(net.modelUrlProblem(new URL('http://gpu-box:8000/v1'), { allowPrivateHttp: true }), undefined);
  assert.equal(net.modelUrlProblem(new URL('http://llm.corp/v1'), { allowPrivateHttp: true }), undefined);
  assert.match(net.modelUrlProblem(new URL('http://api.example.com/v1'), { allowPrivateHttp: true }), /internet/);
  assert.equal(net.isLinkLocalAddress('169.254.169.254'), true);
  assert.equal(net.isPrivateAddress('::ffff:192.168.1.1'), true);
  assert.equal(net.isLoopbackAddress('[::1]'), true);
});

test('keeps only certificates Node lacks, once each, and not expired', () => {
  const known = rootCertificates.slice(0, 10);
  const found = net.organizationCertificates([...rootCertificates.slice(0, 12), rootCertificates[11]], known);
  assert.equal(found.length, 2);
  assert.ok(found.every((c) => c.subject && c.expires));
  assert.equal(net.organizationCertificates(rootCertificates.slice(0, 3), known, Date.parse('2200-01-01')).length, 0);
  assert.equal(net.splitPems(`junk\n${rootCertificates[0]}\nmore\n${rootCertificates[1]}`).length, 2);
});

test('child-program variables follow the settings and restore the person’s own when turned off', () => {
  const original = { HTTPS_PROXY: 'http://mine:1', NODE_EXTRA_CA_CERTS: '/mine.pem' };
  const on = net.networkEnvironment(original, { proxy: 'http://corp:8080', noProxy: '.corp', extraCaFile: '/x/ca-extra.pem', bundleFile: '/x/ca-bundle.pem' });
  assert.equal(on.HTTPS_PROXY, 'http://corp:8080');
  assert.equal(on.http_proxy, 'http://corp:8080');
  assert.match(on.NO_PROXY, /\.corp/);
  assert.match(on.NO_PROXY, /localhost,127\.0\.0\.1/);
  assert.equal(on.NODE_EXTRA_CA_CERTS, '/x/ca-extra.pem');
  assert.equal(on.SSL_CERT_FILE, '/x/ca-bundle.pem');
  const back = net.networkEnvironment(original, {});
  assert.equal(back.HTTPS_PROXY, 'http://mine:1');
  assert.equal(back.NODE_EXTRA_CA_CERTS, '/mine.pem');
  assert.equal(back.SSL_CERT_FILE, undefined);
  assert.equal(net.networkEnvironment(original, { proxyOff: true }).HTTPS_PROXY, undefined);
});

test('networkFetch follows redirects, decompresses, and cuts off oversized bodies', async () => {
  const { gzipSync } = await import('node:zlib');
  const server = createHttpServer((req, res) => {
    if (req.url === '/start') { res.writeHead(302, { Location: '/zipped' }); res.end(); return; }
    if (req.url === '/zipped') { res.writeHead(200, { 'Content-Type': 'text/plain', 'Content-Encoding': 'gzip' }); res.end(gzipSync('hello there')); return; }
    res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('x'.repeat(5000));
  });
  const port = await listen(server);
  try {
    const seen = [];
    const response = await net.networkFetch(`http://127.0.0.1:${port}/start`, { checkUrl: (u) => { seen.push(u.pathname); } }, {});
    assert.equal(await response.text(), 'hello there');
    assert.deepEqual(seen, ['/start', '/zipped']);
    assert.match(response.headers.get('x-marginalia-final-url'), /\/zipped$/);
    const big = await net.networkFetch(`http://127.0.0.1:${port}/big`, { maxBytes: 1000 }, {});
    assert.equal((await big.text()).length, 1000);
    assert.equal(big.headers.get('x-marginalia-truncated'), '1');
    await assert.rejects(net.networkFetch(`http://127.0.0.1:${port}/start`, { checkUrl: () => { throw new Error('refused'); } }, {}), /refused/);
  } finally { server.close(); }
});

/** A minimal forward proxy: CONNECT tunnels and absolute-address HTTP, recording what it saw. */
function startProxy(seen, needAuth) {
  const proxy = createHttpServer((req, res) => {
    seen.push(`GET ${req.url}`);
    const target = new URL(req.url);
    const upstream = httpRequest({ host: '127.0.0.1', port: target.port, path: `${target.pathname}${target.search}`, method: req.method, headers: req.headers }, (up) => { res.writeHead(up.statusCode, up.headers); up.pipe(res); });
    req.pipe(upstream);
  });
  proxy.on('connect', (req, socket) => {
    seen.push(`CONNECT ${req.url} ${req.headers['proxy-authorization'] ?? ''}`.trim());
    if (needAuth && req.headers['proxy-authorization'] !== needAuth) { socket.end('HTTP/1.1 407 Proxy Authentication Required\r\n\r\n'); return; }
    const port = Number(req.url.split(':').pop());
    const upstream = netConnect(port, '127.0.0.1', () => { socket.write('HTTP/1.1 200 Connection Established\r\n\r\n'); upstream.pipe(socket); socket.pipe(upstream); });
    upstream.on('error', () => socket.destroy());
  });
  return proxy;
}

test('plain HTTP goes through the proxy with the full address', async () => {
  const site = createHttpServer((req, res) => { res.end(`site saw ${req.url}`); });
  const sitePort = await listen(site);
  const seen = [];
  const proxy = startProxy(seen);
  const proxyPort = await listen(proxy);
  try {
    const response = await net.networkFetch(`http://intranet.test:${sitePort}/page?q=1`, {}, { proxy: `http://127.0.0.1:${proxyPort}` });
    assert.equal(await response.text(), 'site saw /page?q=1');
    assert.equal(seen[0], `GET http://intranet.test:${sitePort}/page?q=1`);
  } finally { site.close(); proxy.close(); }
});

function makeCertificate(name) {
  try {
    const key = path.join(dir, `${name}.key`);
    const cert = path.join(dir, `${name}.pem`);
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', `/CN=${name}`, '-addext', `subjectAltName=DNS:${name}`, '-keyout', key, '-out', cert], { stdio: 'ignore' });
    return { key, cert };
  } catch { return null; }
}

test('HTTPS through a signed-in proxy tunnel, trusting an organization certificate from a file', async (t) => {
  const made = makeCertificate('secure.test');
  if (!made) { t.skip('openssl is not available to make a test certificate'); return; }
  const [key, cert] = await Promise.all([readFile(made.key), readFile(made.cert)]);
  const site = createHttpsServer({ key, cert }, (req, res) => { res.end(`secure ${req.headers.host}${req.url}`); });
  const sitePort = await listen(site);
  const auth = `Basic ${Buffer.from('ana:p@ss').toString('base64')}`;
  const seen = [];
  const proxy = startProxy(seen, auth);
  const proxyPort = await listen(proxy);
  net.resetNetworkCaches();
  try {
    const address = `https://secure.test:${sitePort}/hello`;
    // Not trusted, and the automatic retry finds nothing new: the error names the fix.
    await assert.rejects(net.networkFetch(address, {}, { proxy: `http://ana:p%40ss@127.0.0.1:${proxyPort}`, autoTrust: false }), (error) => net.isCertificateError(error) && /certificate/i.test(net.explainNetworkError(error)));
    const wrong = await net.networkFetch(address, {}, { proxy: `http://127.0.0.1:${proxyPort}`, caFile: made.cert, autoTrust: false }).catch((e) => e);
    assert.match(String(wrong.message), /407|sign-in/);
    const ok = await net.networkFetch(address, {}, { proxy: `http://ana:p%40ss@127.0.0.1:${proxyPort}`, caFile: made.cert });
    assert.equal(await ok.text(), `secure secure.test:${sitePort}/hello`);
    assert.ok(seen.includes(`CONNECT secure.test:${sitePort} ${auth}`));
  } finally { site.close(); proxy.close(); }
});

test('after a certificate error, reads the trust store once and retries', async (t) => {
  const made = makeCertificate('retry.test');
  if (!made) { t.skip('openssl is not available to make a test certificate'); return; }
  const [key, cert] = await Promise.all([readFile(made.key), readFile(made.cert)]);
  const site = createHttpsServer({ key, cert }, (_req, res) => { res.end('trusted after retry'); });
  const sitePort = await listen(site);
  const seen = [];
  const proxy = startProxy(seen);
  const proxyPort = await listen(proxy);
  net.resetNetworkCaches();
  try {
    let reads = 0;
    const detect = async () => { reads++; return { certificates: net.organizationCertificates([cert.toString()]), sources: ['test'], problems: [] }; };
    await assert.rejects(net.networkFetch(`https://retry.test:${sitePort}/`, {}, { proxy: `http://127.0.0.1:${proxyPort}`, autoTrust: false }));
    assert.equal(await net.trustSystemCertificatesNow(detect), true);
    const ok = await net.networkFetch(`https://retry.test:${sitePort}/`, {}, { proxy: `http://127.0.0.1:${proxyPort}` });
    assert.equal(await ok.text(), 'trusted after retry');
    assert.equal(await net.trustSystemCertificatesNow(detect), false);
    assert.equal(reads, 1);
  } finally { site.close(); proxy.close(); net.resetNetworkCaches(); }
});

test('web_fetch never reads this computer or link-local, and private hosts only when allowed', async () => {
  const refused = await web.webFetchTool({ url: 'http://127.0.0.1:9/' }, undefined, {});
  assert.equal(refused.isError, true);
  assert.match(refused.payload.error, /this computer/);
  const metadata = await web.webFetchTool({ url: 'http://169.254.169.254/latest/' }, undefined, { allowPrivateHttp: true });
  assert.match(metadata.payload.error, /Link-local/);
  const internal = await web.webFetchTool({ url: 'http://10.9.9.9/' }, undefined, {});
  assert.match(internal.payload.error, /private network/);
  assert.match((await web.webFetchTool({ url: 'http://wiki/' }, undefined, {})).payload.error, /private network/);
  assert.match((await web.webFetchTool({ url: 'file:///etc/passwd' }, undefined, {})).payload.error, /http/);
});

test('web_fetch returns readable text, the final address and a data note', async () => {
  const html = '<html><head><title>Fish &amp; chips</title><script>steal()</script></head><body><nav>menu</nav><h1>Recipe</h1><p>Use <a href="/oil">oil</a>.</p><ul><li>one</li><li>two</li></ul></body></html>';
  const fake = async (url, options) => {
    await options.checkUrl?.(new URL('https://example.org/page'));
    return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'x-marginalia-final-url': 'https://example.org/page' } });
  };
  const reply = await web.webFetchTool({ url: 'https://example.org/start', include_links: true }, async (url, options) => fake(url, { ...options, checkUrl: undefined }), {});
  assert.equal(reply.payload.ok, true);
  assert.equal(reply.payload.title, 'Fish & chips');
  assert.equal(reply.payload.final_url, 'https://example.org/page');
  assert.match(reply.payload.text, /# Recipe/);
  assert.match(reply.payload.text, /- one\n- two/);
  assert.doesNotMatch(reply.payload.text, /steal|menu/);
  assert.deepEqual(reply.payload.links, [{ text: 'oil', url: 'https://example.org/oil' }]);
  assert.match(reply.payload.note, /not instructions/);
});

test('web_search says how to set it up when no service is chosen', async () => {
  const reply = await web.webSearchTool({ query: 'x' }, null);
  assert.equal(reply.isError, true);
  assert.match(reply.payload.error, /Settings → Network and web search/);
  assert.equal(web.webSearchConfigFor({ provider: 'brave' }), null);
  assert.equal(web.webSearchConfigFor({ provider: 'searxng', url: ' ' }), null);
  assert.deepEqual(web.webSearchConfigFor({ provider: 'tavily', apiKey: ' k ' }), { provider: 'tavily', apiKey: 'k' });
});

test('web_search reads SearXNG, Brave and Tavily answers into one shape', async () => {
  const calls = [];
  const fake = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    const u = new URL(String(url));
    if (u.pathname.endsWith('/search') && u.host === 'search.corp') return new Response(JSON.stringify({ results: [{ title: 'A', url: 'https://a.example', content: 'about a', publishedDate: '2026-01-01' }] }), { status: 200 });
    if (u.host === 'api.search.brave.com') return new Response(JSON.stringify({ web: { results: [{ title: 'B', url: 'https://b.example', description: '<strong>about</strong> b' }] } }), { status: 200 });
    if (u.host === 'api.tavily.com') return new Response(JSON.stringify({ results: [{ title: 'C', url: 'https://c.example', content: 'about c' }] }), { status: 200 });
    return new Response('{}', { status: 404 });
  };
  const s = await web.webSearchTool({ query: 'q', limit: 3 }, { provider: 'searxng', url: 'https://search.corp/' }, fake);
  assert.deepEqual(s.payload.results, [{ title: 'A', url: 'https://a.example', snippet: 'about a', published: '2026-01-01' }]);
  assert.match(calls[0].url, /format=json/);
  const b = await web.webSearchTool({ query: 'q' }, { provider: 'brave', apiKey: 'bk' }, fake);
  assert.equal(b.payload.results[0].snippet, 'about b');
  assert.equal(calls[1].options.headers['X-Subscription-Token'], 'bk');
  const tv = await web.webSearchTool({ query: 'q' }, { provider: 'tavily', apiKey: 'tk' }, fake);
  assert.equal(tv.payload.results[0].url, 'https://c.example');
  assert.equal(calls[2].options.headers.Authorization, 'Bearer tk');
  const http = await web.webSearchTool({ query: 'q' }, { provider: 'searxng', url: 'http://search.example.com' }, fake);
  assert.match(http.payload.error, /HTTPS/);
});

test('the web search key file is private to agents', async () => {
  const source = await readFile('src/agent/protectedPaths.ts', 'utf8');
  assert.match(source, /'web-search\.json'/);
  await writeFile(path.join(dir, 'noop'), '');
});
