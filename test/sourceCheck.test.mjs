import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import JSZip from 'jszip';

// Sources must be real, decided by code: the file exists, the quote is in
// it, a web address was opened or returned by a tool. Each claim is
// evidence, inference or general knowledge, and the reader can tell which.
const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-sources-'));
const bundle = path.join(dir, 'sources.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/agent/sourceCheck.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundle });
const docTools = path.resolve('.sourceCheck.docTools.test.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/docTools/docTools.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node18', outfile: docTools, loader: { '.py': 'text', '.txt': 'text', '.ttf': 'base64' } });
const S = createRequire(import.meta.url)(bundle);
test.after(async () => { await rm(dir, { recursive: true, force: true }); await rm(docTools, { force: true }); });

const register = path.join(dir, 'register.csv');
await writeFile(register, 'comment_id,outlet,priority\nC-013,Washington Post,Critical\nC-001,ESPN,Major\n');
const page = path.join(dir, 'page.html');
await writeFile(page, '<html><body><p>Only <b>one</b> comment was rated critical.</p><script>var x=1</script></body></html>');
const deps = (seen = []) => ({ resolve: (ref) => path.resolve(dir, ref), readText: (file) => S.readSourceText(file, docTools), seenUrls: new Set(seen) });

test('evidence is verified only when the file exists and holds the exact words', async () => {
  const results = await S.checkSources([
    { id: 'a', basis: 'evidence', source: 'register.csv', quote: 'C-013,Washington Post,Critical' },
    { id: 'b', basis: 'evidence', source: 'register.csv', quote: 'C-099,Reuters,Critical' },
    { id: 'c', basis: 'evidence', source: 'no-such-file.csv', quote: 'anything' },
    { id: 'd', basis: 'evidence', source: 'page.html', quote: 'only one comment was rated critical' },
    { id: 'e', basis: 'evidence', source: 'register.csv' },
    { id: 'f', basis: 'evidence' },
  ], deps());
  assert.deepEqual(results.map((r) => [r.id, r.status, r.ok]), [
    ['a', 'verified', true], ['b', 'quote_not_found', false], ['c', 'missing', false],
    ['d', 'verified', true], ['e', 'no_quote', true], ['f', 'invalid', false],
  ]);
  assert.match(results[1].detail, /register\.csv exists, but these words are not in it/);
});

test('a web address is real only when a tool opened or returned it in this conversation', async () => {
  const [seen, unseen] = await S.checkSources([
    { id: 'w1', basis: 'evidence', source: 'https://Example.org/report/' },
    { id: 'w2', basis: 'evidence', source: 'https://example.org/made-up' },
  ], deps(['https://example.org/report#top']));
  assert.equal(seen.status, 'web_seen');
  assert.equal(unseen.status, 'web_not_seen');
  assert.match(unseen.label, /not opened/);
});

test('inference must rest on checked evidence; general knowledge never carries a source', async () => {
  const results = await S.checkSources([
    { id: 'i1', basis: 'inference', from: ['a'] },
    { id: 'a', basis: 'evidence', source: 'register.csv', quote: 'C-013,Washington Post,Critical' },
    { id: 'i2', basis: 'inference', from: ['bad'] },
    { id: 'bad', basis: 'evidence', source: 'gone.csv', quote: 'x' },
    { id: 'i3', basis: 'inference' },
    { id: 'g1', basis: 'general_knowledge', claim: 'Reviews take time.' },
    { id: 'g2', basis: 'general_knowledge', source: 'register.csv' },
    { id: 'x', basis: 'vibes' },
  ], deps());
  const by = Object.fromEntries(results.map((r) => [r.id, r]));
  assert.equal(by.i1.status, 'inference_ok');
  assert.equal(by.i2.status, 'inference_unsupported');
  assert.equal(by.i3.status, 'inference_unsupported');
  assert.equal(by.g1.status, 'general_knowledge');
  assert.equal(by.g1.label, 'General knowledge, not checked against a source');
  assert.equal(by.g2.ok, false);
  assert.equal(by.x.status, 'invalid');
});

test('quotes are checked inside Word files through the Node document tools (no Python)', async () => {
  const docx = path.join(dir, 'brief.docx');
  const args = path.join(dir, 'w.json');
  await writeFile(args, JSON.stringify({ outputPath: docx, markdown: '# Brief\n\nThe Washington Post raised the only critical comment.' }));
  execFileSync(process.execPath, [docTools, 'docx-write', args]);
  const [ok, no] = await S.checkSources([
    { id: 'd1', basis: 'evidence', source: 'brief.docx', quote: 'raised the only critical comment' },
    { id: 'd2', basis: 'evidence', source: 'brief.docx', quote: 'raised three critical comments' },
  ], deps());
  assert.equal(ok.status, 'verified');
  assert.equal(no.status, 'quote_not_found');
});

test('only tools that open or search the web can prove an address is real', () => {
  assert.deepEqual([...S.realUrlsFromTool('webfetch', { url: 'https://a.org/x' }, 'page text')], ['https://a.org/x']);
  assert.deepEqual([...S.realUrlsFromTool('websearch', { query: 'q' }, 'Results: https://b.org/1 and https://c.org/2.')].sort(), ['https://b.org/1', 'https://c.org/2']);
  assert.equal(S.realUrlsFromTool('bash', { command: 'echo https://fake.org' }, 'https://fake.org').size, 0, 'a shell can echo anything');
  assert.equal(S.realUrlsFromTool('marginalia_check_sources', {}, '{"source":"https://fake.org"}').size, 0, 'checking a source must not launder it');
  assert.equal(S.realUrlsFromTool('task', {}, 'see https://fake.org').size, 0);
  assert.equal(S.realUrlsFromTool('webfetch', 'not an object', null).size, 0);
});

test('a finished answer\'s citations are found: links, notes, bare addresses and paths, never code', () => {
  const answer = [
    'From [the register](03_ground_truth/expected_comment_register.csv) and [[Review notes#Critical|notes]].',
    'See https://example.org/report. Also /Users/me/Downloads/sim/brief.docx and [site](https://a.org/x).',
    '```\nhttps://in-code.org/ignored /Users/me/ignored.csv\n```',
    'Inline `https://inline.org` is code too. [Jump](#section) is not a source.',
  ].join('\n');
  const refs = S.extractCitedRefs(answer).map((r) => `${r.kind}:${r.ref}`);
  assert.deepEqual(refs.sort(), [
    'file:/Users/me/Downloads/sim/brief.docx', 'file:03_ground_truth/expected_comment_register.csv',
    'note:Review notes', 'url:https://a.org/x', 'url:https://example.org/report',
  ].sort());
  const audits = S.auditCitedRefs(S.extractCitedRefs(answer), { seenUrls: new Set(['https://a.org/x']), locate: (ref) => (ref.kind === 'note' ? '/v/Review notes.md' : null) });
  const status = Object.fromEntries(audits.map((a) => [a.ref.ref, a.status]));
  assert.equal(status['https://a.org/x'], 'web_seen');
  assert.equal(status['https://example.org/report'], 'web_not_seen');
  assert.equal(status['Review notes'], 'found');
  assert.equal(status['03_ground_truth/expected_comment_register.csv'], 'missing');
});

test('documents with sources that are not real are never written; real ones list where each claim comes from', async () => {
  const run = async (command, args) => {
    const file = path.join(dir, `${command}-${Date.now()}.json`);
    await writeFile(file, JSON.stringify(args));
    try { return JSON.parse(execFileSync(process.execPath, [docTools, command, file], { cwd: dir, encoding: 'utf8' }).trim().split('\n').at(-1)); }
    catch (err) { return JSON.parse(String(err.stdout).trim().split('\n').at(-1) || '{}'); }
  };
  const bad = path.join(dir, 'bad.docx');
  const refused = await run('docx-write', { outputPath: bad, markdown: '# Findings', sources: [{ basis: 'evidence', claim: 'Reuters raised C-099', source: 'register.csv', quote: 'C-099,Reuters' }] });
  assert.equal(refused.ok, false);
  assert.match(refused.error, /did not write the file.*Quote not in register\.csv/s);
  assert.equal((await import('node:fs')).existsSync(bad), false);
  const good = path.join(dir, 'good.docx');
  const written = await run('docx-write', { outputPath: good, markdown: '# Findings\n\nOne critical comment.', sources: [
    { id: 'e1', basis: 'evidence', claim: 'The Post raised the critical comment', source: 'register.csv', quote: 'C-013,Washington Post,Critical' },
    { id: 'g1', basis: 'general_knowledge', claim: 'Critical comments usually go first' },
    { id: 'm1', basis: 'model_knowledge', claim: 'Training-based background' },
    { id: 'a1', basis: 'assumption', claim: 'The register is complete', rationale: 'No other records supplied', sensitivity: 'Missing records could change the conclusion' },
  ] });
  assert.equal(written.ok, true);
  const xml = await (await JSZip.loadAsync((await import('node:fs')).readFileSync(good))).file('word/document.xml').async('string');
  assert.match(xml, /Where this comes from/);
  assert.match(xml, /From register\.csv \(quote checked\)/);
  assert.match(xml, /General knowledge, not checked against a source/);
  assert.match(xml, /Model knowledge, not checked against a source/);
  assert.match(xml, /Assumption, not an established fact/);
  assert.match(xml, /No other records supplied/);
  assert.match(xml, /Missing records could change the conclusion/);
  const deck = await run('pptx-write', { outputPath: path.join(dir, 'deck.pptx'), title: 'Findings', sources: [{ basis: 'evidence', claim: 'x', source: 'https://never-opened.org/a' }] });
  assert.equal(deck.ok, false, 'a deck citing an address no tool opened is refused');
});


test('four bases retain their record while source fidelity never certifies claim support', async () => {
  const items = [
    {id:'e',basis:'evidence',claim:'The register contains one critical item',source:'register.csv',quote:'C-013,Washington Post,Critical'},
    {id:'i',basis:'inference',claim:'That item may need attention first',from:['e'],rationale:'Its recorded priority is critical',assumptions:['The register is complete'],support_status:'supported_by_inference'},
    {id:'m',basis:'model_knowledge',claim:'Priority often guides sequencing'},
    {id:'a',basis:'assumption',claim:'The register is complete',rationale:'No other register was supplied',sensitivity:'Missing items could change the priority order'},
  ];
  const results=await S.checkSources(items,deps());
  assert.deepEqual(results.map(r=>r.status),['verified','inference_ok','model_knowledge','assumption']);
  assert.equal(results[0].support_status,'unverified');
  assert.match(results[0].detail,/not source truth/);
  assert.match(results[1].detail,/do not establish.*inferential validity/);
  assert.deepEqual(results[1].assumptions,['The register is complete']);
  assert.match(results[2].label,/not checked/);
  assert.match(results[3].detail,/neither truth nor user acceptance/);
});

test('assumptions and model knowledge cannot be laundered as verified evidence', async () => {
  const invalid = [
    {id:'a',basis:'assumption',claim:'Complete'},
    {id:'b',basis:'assumption',claim:'Complete',rationale:'Needed',sensitivity:'Reverses',source:'register.csv'},
    {id:'c',basis:'model_knowledge',claim:'Known',support_status:'directly_supported'},
    {id:'d',basis:'model_knowledge',quote:'Pretend quote'},
    {id:'e',basis:'inference',from:['c'],support_status:'directly_supported'},
    {id:'f',basis:'evidence',source:'register.csv',support_status:'certified'},
  ];
  const results=await S.checkSources(invalid,deps());assert(results.every(r=>!r.ok));
  assert((await S.checkSources([{id:'x',basis:'evidence',source:'register.csv'},{id:'x',basis:'inference',from:['x']}],deps())).every(r=>r.status==='invalid'));
});
