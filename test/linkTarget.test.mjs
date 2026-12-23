import test from 'node:test';
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(import.meta.url);
const built = await esbuild.build({ stdin: { contents: "export * from './src/services/linkTarget'; export * from './src/services/linkTimeout';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', write: false });
const module = { exports: {} };
new Function('require', 'module', 'exports', built.outputFiles[0].text)(require, module, module.exports);
const { parseLink, parseLinkHref, resolveLink, scanLinks, validateLinkMappings, linkLabel, withLinkTimeout } = module.exports;
const ctx = { platform: 'darwin', home: '/Users/test', base: '/vault', mappings: [] };
const resolve = (raw, overrides = {}) => resolveLink(parseLink(raw, true), { ...ctx, ...overrides });

test('raw path and file URI round trips preserve literal characters and Unicode', () => {
  for (const raw of ["/tmp/日本語/تقرير résumé #1% &+(draft)'[2].pdf", '/tmp/cafe\u0301/😀.txt', "C:\\資料\\تقرير résumé #1% &+(draft)'[2].pdf", '\\\\server\\team\\日本語\\report #%.pdf']) {
    const target = parseLink(raw);
    assert.equal(target.kind, 'path');
    assert.equal(target.original, raw);
    assert.equal(parseLink(target.href).value, target.value);
    assert.equal(parseLink(target.href).href, target.href);
    assert.ok(!target.href.includes('#'));
  }
  assert.equal(parseLink('/tmp/%23.txt').href, 'file:///tmp/%2523.txt');
  assert.equal(parseLink('file:///tmp/%2523.txt').value, '/tmp/%23.txt');
  assert.notEqual(parseLink('/tmp/café').value, parseLink('/tmp/cafe\u0301').value);
});

test('foreign paths require mappings; relative paths require an explicit context', () => {
  assert.equal(resolve('Z:\\資料\\report.pdf').kind, 'error');
  assert.equal(resolve('/home/test/report.pdf', { platform: 'win32', base: 'C:\\vault' }).kind, 'error');
  assert.equal(parseLink('Notes/report.pdf'), null);
  assert.deepEqual(resolve('../report.pdf'), { kind: 'path', path: '/report.pdf' });
  assert.deepEqual(resolve('~/資料/report.pdf'), { kind: 'path', path: '/Users/test/資料/report.pdf' });
  assert.equal(parseLink('C:relative.txt'), null);
});

test('mapped drives, SMB, UNC, named roots, boundaries and longest roots', () => {
  const mappings = [
    { source: 'Z:\\', destination: '/Volumes/team' },
    { source: 'Z:\\資料', destination: '/Volumes/research' },
    { source: '\\\\server\\share', destination: '/mnt/share' },
    { source: 'location://team/', destination: '/Volumes/team' },
  ];
  for (const [raw, expected] of [
    ['z:\\資料\\تقرير #%.pdf', '/Volumes/research/تقرير #%.pdf'],
    ['Z:\\File.txt', '/Volumes/team/File.txt'],
    ['smb://server/share/日本語/a%23.pdf', '/mnt/share/日本語/a#.pdf'],
    ['file://server/share/日本語/a%23.pdf', '/mnt/share/日本語/a#.pdf'],
    ['\\\\SERVER\\SHARE\\日本語\\a#.pdf', '/mnt/share/日本語/a#.pdf'],
    ['location://team/日本語/a%23.pdf', '/Volumes/team/日本語/a#.pdf'],
  ]) assert.deepEqual(resolve(raw, { mappings }), { kind: 'path', path: expected }, raw);
  assert.equal(resolve('\\\\server\\share-other\\a.txt', { mappings }).kind, 'error');
  assert.equal(resolve('/source/../outside', { mappings: [{ source: '/source', destination: '/target' }] }).kind, 'error');
  assert.equal(validateLinkMappings(mappings, ctx), null);
  assert.ok(validateLinkMappings([{ source: 'Z:\\', destination: 'C:\\team' }], ctx));
  const duplicate = [{ source: 'Z:\\', destination: '/a' }, { source: 'z:\\', destination: '/b' }];
  assert.ok(validateLinkMappings(duplicate, ctx));
  assert.equal(resolve('Z:\\a', { mappings: duplicate }).kind, 'error');
});

test('native paths and Windows destination mappings resolve without host OS assumptions', () => {
  const windows = { platform: 'win32', home: 'C:\\Users\\me', base: 'C:\\vault', mappings: [{ source: 'location://team/', destination: 'Z:\\team' }] };
  assert.deepEqual(resolve('location://team/日本語/a.pdf', windows), { kind: 'path', path: 'Z:\\team\\日本語\\a.pdf' });
  assert.deepEqual(resolve('C:\\資料\\A.pdf', windows), { kind: 'path', path: 'C:\\資料\\A.pdf' });
  assert.equal(linkLabel(parseLink('C:\\資料\\A.pdf')), 'A.pdf');
  assert.deepEqual(resolve('~/資料/a.pdf', windows), {kind:'path', path:'C:\\Users\\me\\資料\\a.pdf'});
});

test('reject malformed/unsafe destinations and never decode a raw path as a URL', () => {
  for (const raw of ['javascript:alert(1)', 'data:text/html,test', 'file:///tmp/%ZZ', 'file:///tmp/a%2fb', 'file:///tmp/a%5Cb', 'file:///tmp/a#fragment', 'file:///tmp/a?query', 'smb://user:password@server/share/a', 'https://user:password@example.com', '/tmp/a\u0000b', 'location://team/a%00b']) assert.equal(parseLink(raw), null, raw);
  assert.equal(parseLink('/tmp/a%2fb').value, '/tmp/a%2fb');
  for (const raw of ['https://例え.jp/a?q=1#part', 'mailto:a@example.com', 'tel:+123456789', 'obsidian://open?vault=team']) assert.equal(parseLink(raw).kind, 'external');
});

test('prose scanning respects token boundaries, balanced punctuation and explicit quoted paths', () => {
  for (const raw of ['Movies/movie.json', '資料/movie.json', 'Scratch/*.jpg', 'Notes/nested/report.md', 'a / b']) assert.equal(scanLinks(raw).length, 0, raw);
  const text = 'Open "Z:\\Team Docs\\日本語 #%.pdf" or https://example.com/a_(b). Then /tmp/missing.pdf.';
  const hits = scanLinks(text);
  assert.deepEqual(hits.map(h => h.target.original), ['Z:\\Team Docs\\日本語 #%.pdf', 'https://example.com/a_(b)', '/tmp/missing.pdf']);
  for (const hit of hits) assert.equal(text.slice(hit.start, hit.end), hit.target.original);
});

test('arbitrary deterministic inputs never crash or produce overlapping spans', () => {
  let seed = 7;
  const chars = 'aZ:/\\%#[]() .\u0000資料ت😀';
  for (let i = 0; i < 2000; i++) {
    let text = '';
    for (let j = 0; j < 80; j++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; text += chars[seed % chars.length]; }
    const target = parseLink(text);
    if (target) { assert.equal(target.original, text); resolveLink(target, ctx); }
    let last = 0;
    for (const hit of scanLinks(text)) { assert.ok(hit.start >= last); assert.ok(hit.end > hit.start); last = hit.end; }
  }
});

test('slow network lookup times out; errors and successful results remain visible', async () => {
  await assert.rejects(withLinkTimeout(new Promise(() => {}), 5), /did not respond/);
  await assert.rejects(withLinkTimeout(Promise.reject(new Error('permission denied')), 50), /permission denied/);
  assert.equal(await withLinkTimeout(Promise.resolve('ready'), 50), 'ready');
});


test('explicit hrefs decode once while raw paths preserve percent signs', () => {
  assert.equal(parseLinkHref('Notes/R%C3%A9sum%C3%A9%20%2523.pdf', true).value, 'Notes/Résumé %23.pdf');
  assert.equal(parseLinkHref('/tmp/a%23%25.pdf').value, '/tmp/a#%.pdf');
  assert.equal(parseLink('/tmp/a%23%25.pdf').value, '/tmp/a%23%25.pdf');
  assert.equal(parseLinkHref('/tmp/a%2Fb'), null);
  assert.equal(parseLinkHref('Notes/a%ZZ', true), null);
  assert.equal(parseLink('//server/share', true), null);
  assert.equal(resolve('smb://server/share/file.pdf').kind, 'external');
});


test('chat dispatch opens the resolved href once, without re-decoding or cascading mappings', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile('src/view.ts', 'utf8');
  const method = source.slice(source.indexOf('  private async openLinkTarget('), source.indexOf('  private async openVaultLinkInPreview('));
  const transformed = await esbuild.transform(`return class View { ${method} };`, {loader:'ts', target:'es2020'});
  // Full paths in this system's spelling (a drive letter and backslashes on Windows), as Obsidian gives them.
  const abs = (p) => path.resolve(p);
  const mappings = [{source:abs('/vault/Notes'), destination:abs('/mapped')}, {source:abs('/mapped'), destination:abs('/wrong')}];
  const notices = [];
  const View = new Function('resolveLink', 'readLinkMappings', 'loadDeviceValue', 'LINK_MAPPINGS_KEY', 'os', 'shell', 'Notice', transformed.code)(resolveLink, module.exports.readLinkMappings, () => mappings, 'mappings', {homedir:()=>'/home/test'}, {}, class { constructor(message) { notices.push(message); } });
  const view = new View();
  view.app = {};
  view.vaultBasePath = () => abs('/vault');
  const opened = [];
  view.openResolvedFilesystemPath = async p => { opened.push(p); };
  await view.openLinkTarget(parseLinkHref('Notes/R%C3%A9sum%C3%A9%20%2523.pdf', true));
  assert.deepEqual(opened, [path.join(abs('/mapped'), 'Résumé %23.pdf')]);
  assert.deepEqual(notices, []);
});
