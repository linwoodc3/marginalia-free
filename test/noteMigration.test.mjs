import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Moving notes into Obsidian: reading exports, planning where things go, repairing links.
// Nothing here writes to a vault; test/noteMigrationRun.test.mjs covers the writing.
const bundlePath = path.resolve('.noteMigration.test.cjs');
await esbuild.build({
  stdin: { contents: "export * from './src/services/noteMigration'; export * from './src/services/noteMigrationCopy'; export * from './src/services/noteHtml'; export * from './src/services/noteMigrationFiles'; export * from './src/services/noteMigrationGraph';", resolveDir: path.resolve('.'), loader: 'ts' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath, external: ['obsidian'],
});
const m = createRequire(import.meta.url)(bundlePath);
const files_ = m;
test.after(() => rm(bundlePath, { force: true }));

const file = (p, text, mtime = 1_700_000_000_000) => {
  const bytes = typeof text === 'string' ? new TextEncoder().encode(text) : text;
  return { path: p, size: bytes.length, mtime, read: async () => bytes };
};
const baseOpts = (over = {}) => ({
  style: 'keep', root: '', groupFolders: {}, rules: [], excludedGroups: [], excludedIds: [], attachmentsFolder: 'Attachments',
  existingPaths: new Set(), existingBasenames: new Set(), existingFileNames: new Set(), sourceName: 'Test', today: '2026-12-27', addProperties: true, ...over,
});
const notionRead = (files) => m.readMarkdownExport(files, { sourceId: 'notion', sourceName: 'Notion' });

test('file and folder names are safe on every system and inside a [[link]]', () => {
  assert.equal(m.safeSegment('a/b\\c:d*e?f"g<h>i|j'), 'a b c d e f g h i j');
  assert.equal(m.safeSegment('Plan #1 [draft] ^x'), 'Plan 1 draft x');
  assert.equal(m.safeSegment('CON'), 'CON_');
  assert.equal(m.safeSegment('...'), 'Untitled');
  assert.equal(m.safeSegment('  '), 'Untitled');
  assert.equal(m.safeSegment('x'.repeat(300)).length, 120);
  assert.equal(m.safeSegment('Report.'), 'Report');
});

test('a path from an export can never leave its folder', () => {
  assert.equal(m.safeRelPath('../../etc/passwd'), 'etc/passwd');
  assert.equal(m.safeRelPath('C:\\Users\\me\\a.md'), 'Users/me/a.md');
  assert.equal(m.safeRelPath('/abs/./x//y.md'), 'abs/x/y.md');
});

test('Notion: IDs come off names, properties become properties, and links to pages and pictures are repaired', async () => {
  const id1 = 'a'.repeat(32), id2 = 'b'.repeat(32);
  const read = await notionRead([
    file(`Projects ${id1}/Launch plan ${id2}.md`, `# Launch plan\n\nCreated: December 5, 2021 3:45 PM\nTags: work, launch\nStatus: Active\n\nSee [Kickoff](Kickoff%20${'c'.repeat(32)}.md) and ![shot](Launch%20plan%20${id2}/shot.png).\n`),
    file(`Projects ${id1}/Kickoff ${'c'.repeat(32)}.md`, '# Kickoff\n\nHello'),
    file(`Projects ${id1}/Launch plan ${id2}/shot.png`, new Uint8Array([1, 2, 3])),
    file('.DS_Store', 'x'), file('__MACOSX/._x', 'x'),
  ]);
  assert.deepEqual(read.items.map((i) => i.title).sort(), ['Kickoff', 'Launch plan']);
  assert.equal(read.attachments.length, 1);
  const plan = m.buildPlan(read, baseOpts({ style: 'keep' }));
  const launch = plan.notes.find((n) => n.title === 'Launch plan');
  assert.equal(launch.folder, 'Projects');
  assert.match(launch.content, /\[\[Kickoff\]\]/);
  assert.match(launch.content, /!\[\[shot\.png\]\]/);
  assert.match(launch.content, /^---\ncreated: 2021-12-05\n/);
  assert.match(launch.content, /tags:\n {2}- work\n {2}- launch/);
  assert.match(launch.content, /notion-status: "Active"/);
  assert.doesNotMatch(launch.content, /^# Launch plan/m, 'a repeated title heading is dropped');
  assert.equal(plan.unresolvedLinks, 0);
  assert.equal(plan.repairedLinks, 2);
});

test('Notion databases arrive as a table note and the CSV is kept', async () => {
  const read = await notionRead([file(`Tasks ${'d'.repeat(32)}.csv`, 'Name,Status\n"Write, test",Open\nShip,Done\n')]);
  const plan = m.buildPlan(read, baseOpts());
  assert.equal(plan.notes.length, 1);
  assert.equal(plan.notes[0].title, 'Tasks (table)');
  assert.match(plan.notes[0].content, /\| Name \| Status \|/);
  assert.match(plan.notes[0].content, /Write, test/);
  assert.equal(plan.attachments.length, 1);
});

test('two notes with the same title get different names, and an existing note is never overwritten or made ambiguous', async () => {
  const read = await notionRead([file('A/Same.md', 'one'), file('B/Same.md', 'two'), file('B/Existing.md', 'three')]);
  const plan = m.buildPlan(read, baseOpts({ existingBasenames: new Set(['existing']), existingPaths: new Set(['b/existing.md']) }));
  const names = plan.notes.map((n) => n.fileName).sort();
  assert.deepEqual(names, ['Existing 2.md', 'Same 2.md', 'Same.md']);
  assert.equal(new Set(plan.notes.map((n) => n.path.toLowerCase())).size, 3);
  assert.ok(!plan.notes.some((n) => n.path.toLowerCase() === 'b/existing.md'));
});

test('names that differ only by case do not collide on a case-insensitive disk', async () => {
  const read = await notionRead([file('x/Notes.md', 'a'), file('y/notes.md', 'b')]);
  const plan = m.buildPlan(read, baseOpts());
  assert.equal(new Set(plan.notes.map((n) => n.fileName.toLowerCase())).size, 2);
});

test('a link that points outside the export is left as written and counted, never invented', async () => {
  const read = await notionRead([file('a.md', 'See [gone](Missing%20Page.md), [web](https://x.com/a.md) and [mail](mailto:a@b.c) and [top](#top).')]);
  const plan = m.buildPlan(read, baseOpts());
  assert.match(plan.notes[0].content, /\[gone\]\(Missing%20Page\.md\)/);
  assert.match(plan.notes[0].content, /https:\/\/x\.com\/a\.md/);
  assert.equal(plan.unresolvedLinks, 1);
  assert.ok(plan.warnings.some((w) => /1 link/.test(w)));
});

test('a byte-order mark, Windows line endings and an empty file are handled', async () => {
  const read = await notionRead([file('bom.md', '\uFEFF# Title\r\nline\r\n'), file('empty.md', '')]);
  const plan = m.buildPlan(read, baseOpts());
  assert.equal(plan.notes.length, 2);
  assert.ok(plan.notes.every((n) => !n.content.includes('\r') && !n.content.includes('\uFEFF')));
});

test('existing front matter is kept and only missing properties are added', async () => {
  const read = await notionRead([file('n.md', '---\ntags:\n  - mine\nsource: "Me"\n---\nBody text')]);
  const plan = m.buildPlan(read, baseOpts());
  const c = plan.notes[0].content;
  assert.equal((c.match(/^source:/gm) ?? []).length, 1);
  assert.match(c, /tags:\n {2}- mine/);
  assert.match(c, /imported: 2026-12-27/);
  assert.match(c, /Body text/);
});

test('Evernote: notebooks, tags, dates, to-dos and attachments by hash', async () => {
  const bytes = new Uint8Array([9, 8, 7, 6]);
  const hash = createHash('md5').update(bytes).digest('hex');
  const enex = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE en-export SYSTEM "http://xml.evernote.com/pub/evernote-export4.dtd">
<en-export><note><title>Trip &amp; plans</title><content><![CDATA[<?xml version="1.0"?><!DOCTYPE en-note SYSTEM "http://xml.evernote.com/pub/enml2.dtd"><en-note><div><b>Pack</b></div><div><en-todo checked="true"/>Passport</div><div><en-todo/>Charger</div><en-media hash="${hash}" type="image/png"/></en-note>]]></content><created>20210305T101500Z</created><updated>20210306T101500Z</updated><tag>travel</tag><tag>2021 plans</tag><note-attributes><source-url>https://example.com/x</source-url></note-attributes><resource><data encoding="base64">${Buffer.from(bytes).toString('base64')}</data><mime>image/png</mime><resource-attributes><file-name>map.png</file-name></resource-attributes></resource></note><note><title></title><content><![CDATA[<en-note>empty title</en-note>]]></content></note></en-export>`;
  const read = await m.readEnex([file('Travel.enex', enex)]);
  assert.equal(read.items.length, 2);
  const first = read.items[0];
  assert.equal(first.title, 'Trip & plans');
  assert.deepEqual(first.folders, ['Travel']);
  assert.deepEqual(first.tags, ['travel', '2021 plans']);
  assert.equal(new Date(first.created).toISOString(), '2021-03-05T10:15:00.000Z');
  assert.match(first.body, /\*\*Pack\*\*/);
  assert.match(first.body, /\[x\] Passport/);
  assert.match(first.body, /\[ \] Charger/);
  assert.match(first.body, /!\[\[map-[0-9a-f]{8}\.png\]\]/);
  assert.equal(read.attachments.length, 1);
  assert.match(read.items[1].title, /^Untitled Travel 2$/);
  const plan = m.buildPlan(read, baseOpts());
  assert.equal(plan.attachments.length, 1);
  assert.match(plan.notes[0].content, /source-url: "https:\/\/example\.com\/x"/);
});

test('Evernote: a broken or empty export is reported, not thrown', async () => {
  const read = await m.readEnex([file('Bad.enex', 'this is not xml <<<'), file('Empty.enex', '<en-export></en-export>')]);
  assert.equal(read.items.length, 0);
  assert.ok(read.warnings.length >= 1);
});

test('Google Keep: lists, labels, archive, and the trash is left out', async () => {
  const read = await m.readKeep([
    file('Takeout/Keep/a.json', JSON.stringify({ title: 'Shop', listContent: [{ text: 'milk', isChecked: true }, { text: 'eggs', isChecked: false }], labels: [{ name: 'home' }], createdTimestampUsec: 1_600_000_000_000_000, userEditedTimestampUsec: 1_600_000_100_000_000 })),
    file('Takeout/Keep/b.json', JSON.stringify({ title: 'Old', textContent: 'x', isTrashed: true })),
    file('Takeout/Keep/c.json', JSON.stringify({ textContent: 'first line\nsecond', isArchived: true, attachments: [{ filePath: 'pic.jpg', mimetype: 'image/jpeg' }] })),
    file('Takeout/Keep/pic.jpg', new Uint8Array([1])),
    file('Takeout/Keep/broken.json', '{nope'),
  ]);
  assert.equal(read.items.length, 2);
  assert.match(read.items[0].body, /- \[x\] milk\n- \[ \] eggs/);
  assert.equal(read.items[1].title, 'first line');
  assert.deepEqual(read.items[1].folders, ['Archived']);
  assert.equal(read.attachments.length, 1);
  assert.ok(read.warnings.some((w) => /trash/.test(w)));
  assert.ok(read.warnings.some((w) => /could not be read/.test(w)));
});

test('Word documents are converted and the original file is kept beside the note', async () => {
  const read = await m.readDocx([file('Docs/Memo.docx', new Uint8Array([1, 2])), file('Docs/bad.docx', new Uint8Array([0]))], async (bytes) => {
    if (bytes[0] === 0) throw new Error('corrupt');
    return { html: '<h1>Memo</h1><p>Hello <strong>world</strong></p>', messages: [] };
  }, { sourceId: 'word', sourceName: 'Word' });
  assert.equal(read.items.length, 1);
  assert.equal(read.items[0].title, 'Memo');
  assert.match(read.items[0].body, /Hello \*\*world\*\*/);
  assert.equal(read.attachments.length, 2, 'both originals are kept');
  assert.ok(read.warnings.some((w) => /bad\.docx/.test(w)));
});

test('HTML: structure is kept, scripts are dropped, and broken markup never throws', () => {
  const out = m.htmlToMarkdown('<html><head><title>T &amp; U</title><style>p{}</style></head><body><script>alert(1)</script><h2>Head</h2><p>One<br>two <a href="https://a.b/c d">link</a></p><ul><li>a<ul><li>b</li></ul></li><li>c</li></ul><ol><li>x</li><li>y</li></ol><blockquote>q</blockquote><pre>code\n  here</pre><table><tr><th>H1</th><th>H2</th></tr><tr><td>1</td><td>a|b</td></tr></table><p>unclosed <b>bold');
  assert.equal(out.title, 'T & U');
  assert.match(out.markdown, /## Head/);
  assert.match(out.markdown, /\[link\]\(https:\/\/a\.b\/c%20d\)/);
  assert.match(out.markdown, /- a\n {2}- b\n- c/);
  assert.match(out.markdown, /1\. x\n2\. y/);
  assert.match(out.markdown, /> q/);
  assert.match(out.markdown, /```\ncode\n {2}here\n```/);
  assert.match(out.markdown, /\| H1 \| H2 \|\n\| --- \| --- \|\n\| 1 \| a\\\|b \|/);
  assert.doesNotMatch(out.markdown, /alert|p\{\}/);
  assert.doesNotThrow(() => m.htmlToMarkdown('<<<>>><a href=><b><i></div></table><td>x'));
});

test('a picture stored inside a page becomes a file and a link', async () => {
  const png = Buffer.from([137, 80, 78, 71]).toString('base64');
  const read = await m.readHtmlExport([file('p.html', `<h1>Page</h1><img alt="Chart" src="data:image/png;base64,${png}">`)], { sourceId: 'html-folder', sourceName: 'Web pages' });
  assert.equal(read.attachments.length, 1);
  assert.match(read.items[0].body, /!\[\[Chart-[0-9a-f]{8}\.png\]\]/);
});

test('rules: plain words, tags, and clear errors for lines that do not parse', () => {
  const { rules, errors } = m.parseRules('invoice -> Finance\ntag:work → Projects/Work\n# comment\nnonsense\n -> NoWords\ntitle:Meeting => Meetings');
  assert.equal(rules.length, 3);
  assert.deepEqual(rules.map((r) => r.kind), ['contains', 'tag', 'title']);
  assert.equal(rules[1].folder, 'Projects/Work');
  assert.equal(errors.length, 2);
});

test('rules beat the layout style, and the first matching rule wins', async () => {
  const read = await notionRead([file('Inbox/Invoice March.md', 'pay it'), file('Inbox/Lunch.md', 'x')]);
  const { rules } = m.parseRules('invoice -> Finance\nmarch -> Calendar');
  const plan = m.buildPlan(read, baseOpts({ rules }));
  assert.equal(plan.notes.find((n) => n.title === 'Invoice March').folder, 'Finance');
  assert.equal(plan.notes.find((n) => n.title === 'Lunch').folder, 'Inbox');
});

test('every layout style places every note, and the root folder and group overrides apply', async () => {
  const read = await notionRead([
    file('Work/Launch project plan.md', 'x', Date.UTC(2024, 4, 3)),
    file('Misc/2024-05-01.md', 'x', Date.UTC(2024, 4, 1)),
    file('Misc/Old archive stuff.md', 'x', 0),
  ]);
  for (const style of ['keep', 'simple', 'by-tag', 'by-date', 'para']) {
    const plan = m.buildPlan(read, baseOpts({ style, root: 'Imported' }));
    assert.equal(plan.notes.length, 3, style);
    assert.ok(plan.notes.every((n) => n.path.startsWith('Imported/')), style);
  }
  const para = m.buildPlan(read, baseOpts({ style: 'para' }));
  assert.equal(para.notes.find((n) => n.title === 'Launch project plan').folder, '1 Projects');
  assert.equal(para.notes.find((n) => n.title === 'Old archive stuff').folder, '4 Archive');
  assert.equal(para.notes.find((n) => n.title === '2024-05-01').folder, '0 Inbox');
  const renamed = m.buildPlan(read, baseOpts({ style: 'keep', groupFolders: { Work: 'Job' } }));
  assert.equal(renamed.notes.find((n) => n.title === 'Launch project plan').folder, 'Job');
  const byDate = m.buildPlan(read, baseOpts({ style: 'by-date' }));
  assert.equal(byDate.notes.find((n) => n.title === 'Launch project plan').folder, '2024/05');
  assert.equal(byDate.notes.find((n) => n.title === 'Old archive stuff').folder, 'Undated');
});

test('turning a group or a single note off leaves it out and says how many', async () => {
  const read = await notionRead([file('A/one.md', '1'), file('A/two.md', '2'), file('B/three.md', '3')]);
  const plan = m.buildPlan(read, baseOpts({ excludedGroups: ['A'] }));
  assert.deepEqual(plan.notes.map((n) => n.title), ['three']);
  assert.equal(plan.excluded, 2);
  const plan2 = m.buildPlan(read, baseOpts({ excludedIds: [read.items[0].id] }));
  assert.equal(plan2.notes.length, 2);
});

test('a folder name typed by the person cannot escape the vault', async () => {
  const read = await notionRead([file('A/one.md', '1')]);
  const plan = m.buildPlan(read, baseOpts({ root: '../../outside', groupFolders: { A: '../x/..' } }));
  assert.ok(!plan.notes[0].path.includes('..'));
  assert.ok(!plan.notes[0].path.startsWith('/'));
});

test('attachments get names that cannot clash with files already in the vault', async () => {
  const read = await notionRead([file('a.md', '![x](pics/image.png)'), file('pics/image.png', new Uint8Array([1]))]);
  const plan = m.buildPlan(read, baseOpts({ existingFileNames: new Set(['image.png']) }));
  assert.equal(plan.attachments[0].name, 'image 2.png');
  assert.match(plan.notes[0].content, /!\[\[image 2\.png\]\]/);
});

test('organizing the vault: moves only what does not fit, never overwrites, ignores hidden folders', () => {
  const notes = [
    { path: 'Inbox/Launch project plan.md', basename: 'Launch project plan', tags: [], size: 1 },
    { path: '1 Projects/Already.md', basename: 'Already', tags: ['project'], size: 1 },
    { path: 'Inbox/Clash.md', basename: 'Clash', tags: ['project'], size: 1 },
    { path: '1 Projects/Clash.md', basename: 'Clash', tags: ['project'], size: 1 },
    { path: '.obsidian/hidden project.md', basename: 'hidden project', tags: [], size: 1 },
    { path: 'Templates/project template.md', basename: 'project template', tags: [], size: 1 },
  ];
  const plan = m.planVaultMoves(notes, { ...baseOpts({ style: 'para', existingPaths: new Set(notes.map((n) => n.path.toLowerCase())) }), skipFolders: ['Templates'] });
  assert.equal(plan.total, 4);
  assert.deepEqual(plan.moves.map((x) => `${x.from} -> ${x.to}`), ['Inbox/Launch project plan.md -> 1 Projects/Launch project plan.md']);
  assert.equal(plan.skipped.length, 1);
  assert.equal(plan.alreadyFit, 2);
  const keep = m.planVaultMoves(notes, { ...baseOpts({ style: 'keep', existingPaths: new Set() }), skipFolders: [] });
  assert.equal(keep.moves.length, 0, 'keeping folders moves nothing');
});

test('the source list is large, unique, complete, and searchable', () => {
  const ids = m.MIGRATION_SOURCES.map((s) => s.id);
  assert.ok(ids.length >= 50, `only ${ids.length} sources`);
  assert.equal(new Set(ids).size, ids.length);
  for (const s of m.MIGRATION_SOURCES) {
    assert.ok(s.steps.length >= 1 && s.losses.length >= 1 && s.formats, s.id);
    assert.ok(m.SOURCE_GROUP_ORDER.includes(s.group), s.id);
  }
  for (const id of ['notion', 'onenote', 'evernote', 'apple-notes', 'obsidian', 'google-keep', 'bear', 'roam', 'logseq', 'joplin', 'google-docs']) assert.ok(m.migrationSource(id), id);
  assert.equal(m.searchSources('ever')[0].id, 'evernote');
  assert.equal(m.searchSources('gdocs')[0].id, 'google-docs');
  assert.equal(m.searchSources('zzzz').length, 0);
  assert.equal(m.searchSources('').length, ids.length);
});

test('the source is guessed from file names, and not guessed when unclear', () => {
  assert.equal(m.detectSource(['a.enex']), 'evernote');
  assert.equal(m.detectSource([`x ${'a'.repeat(32)}.md`, `y ${'b'.repeat(32)}.md`]), 'notion');
  assert.equal(m.detectSource(['Takeout/Keep/a.json']), 'google-keep');
  assert.equal(m.detectSource(['notes/a.md', 'notes/b.md']), null);
  assert.equal(m.detectSource([]), null);
});

test('a zip is unpacked with safe paths, and a damaged one is refused with a plain reason', async () => {
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  zip.file('Export/a.md', 'alpha');
  zip.file('../../evil.md', 'nope');
  zip.file('Export/sub/b.md', 'beta');
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const files = await files_.expandZip(bytes);
  assert.equal(files.ok, true);
  assert.ok(files.files.every((f) => !f.path.includes('..') && !f.path.startsWith('/')));
  assert.equal(files.files.length, 3);
  assert.equal(new TextDecoder().decode(await files.files.find((f) => f.path === 'Export/a.md').read()), 'alpha');
  const bad = await files_.expandZip(new Uint8Array([1, 2, 3, 4]));
  assert.equal(bad.ok, false);
  assert.match(bad.reason, /could not be opened/);
});

test('picking a folder drops the folder name, and picking loose files keeps their names', () => {
  const pick = (name, rel) => ({ name, size: 1, lastModified: 5, relativePath: rel, arrayBuffer: async () => new ArrayBuffer(1) });
  const folder = files_.toSourceFiles([pick('a.md', 'My Export/a.md'), pick('b.md', 'My Export/sub/b.md')]);
  assert.deepEqual(folder.map((f) => f.path), ['a.md', 'sub/b.md']);
  const loose = files_.toSourceFiles([pick('x.enex', ''), pick('y.enex', '')]);
  assert.deepEqual(loose.map((f) => f.path), ['x.enex', 'y.enex']);
});

test('Bases and Graph view: a table file, index notes, and a run id on every note', async () => {
  const read = await notionRead([file('A/one.md', 'See [two](two.md)'), file('A/two.md', 'x'), file('A/three.md', 'y'), file('B/solo.md', 'z')]);
  const plan = m.buildPlan(read, baseOpts({ addBase: true, addIndexNotes: true, runId: 'run-1', addProperties: true, root: 'Imported' }));
  assert.ok(plan.notes.every((n) => /import_id: "run-1"/.test(n.content)));
  const base = plan.extras.find((e) => e.path.endsWith('.base'));
  assert.equal(base.path, 'Imported/Test import 2026-12-27.base');
  assert.match(base.content, /- 'import_id == "run-1"'/);
  assert.doesNotMatch(base.content, /sort:/, 'only keys the Bases syntax page documents');
  assert.match(base.content, /type: table/);
  const index = plan.extras.filter((e) => e.path.endsWith('.md'));
  assert.equal(index.length, 1, 'a folder with a single note gets no index');
  assert.equal(index[0].title, 'A index');
  assert.match(index[0].content, /- \[\[one\]\]\n- \[\[two\]\]\n- \[\[three\]\]/);
  assert.ok(!plan.notes.some((n) => n.title === 'A index'), 'extras are not counted as notes');
});

test('an index note never takes the name of a note already in the vault, and the base needs properties and a run id', async () => {
  const read = await notionRead([file('A/one.md', 'x'), file('A/two.md', 'y')]);
  const plan = m.buildPlan(read, baseOpts({ addIndexNotes: true, addBase: true, runId: 'r', addProperties: true, existingBasenames: new Set(['a index']) }));
  assert.equal(plan.extras.find((e) => e.path.endsWith('.md')).title, 'A index 2');
  const none = m.buildPlan(read, baseOpts({ addBase: true, runId: 'r', addProperties: false }));
  assert.equal(none.extras.length, 0);
});

test('graph counts: connected notes, loose ones, and links between them', async () => {
  const read = await notionRead([file('a.md', 'to [[b]] and [c](c.md)'), file('b.md', 'x'), file('c.md', 'y'), file('d.md', 'alone')]);
  const plan = m.buildPlan(read, baseOpts());
  const g = m.graphStats(plan.notes);
  assert.equal(g.notes, 4);
  assert.equal(g.connected, 3);
  assert.deepEqual(g.orphans, ['d']);
  assert.equal(g.links, 2);
});

// The cases below came from real exports (the sample files in Obsidian's Importer test suite), not from guesses.
test('a Notion workspace export is a zip of zips, and the inner zip is opened', async () => {
  const JSZip = (await import('jszip')).default;
  const inner = new JSZip();
  inner.file(`Export-1/Page ${'a'.repeat(32)}.md`, '# Page\n\nHello');
  const outer = new JSZip();
  outer.file('Export-1-Part-1.zip', await inner.generateAsync({ type: 'uint8array' }));
  const r = await m.expandZip(await outer.generateAsync({ type: 'uint8array' }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.files.map((f) => f.path), [`Export-1/Page ${'a'.repeat(32)}.md`]);
});

test('a Notion export made as HTML is read as notes, with its IDs removed', async () => {
  const id = 'b'.repeat(32);
  const read = await notionRead([file(`Space ${id}/Formatting ${id}.html`, '<html><head><title>Formatting</title></head><body><h1>Formatting</h1><p>Some <b>bold</b> text</p></body></html>')]);
  assert.equal(read.items.length, 1);
  assert.equal(read.items[0].title, 'Formatting');
  assert.match(read.items[0].body, /Some \*\*bold\*\* text/);
});

test("Evernote's current checklists (CSS variables on a list) become task lists", () => {
  const out = m.htmlToMarkdown('<en-note><ul style="--en-todo:true;"><li style="--en-checked:false;"><div> Open item</div></li><li style="--en-checked:true;"><div>Done item</div></li></ul></en-note>');
  assert.equal(out.markdown, '- [ ] Open item\n- [x] Done item');
});

test('a space inside bold text is moved outside the marks so the bold still works', () => {
  assert.equal(m.htmlToMarkdown('<p>Check <b>bold </b>and <i>this </i>too</p>').markdown, 'Check **bold** and *this* too');
});

test('Google Keep rich text keeps its bold, italics and lists', async () => {
  const read = await m.readKeep([file('Takeout/Keep/a.json', JSON.stringify({ title: 'Rich', textContent: 'Heading Bold', textContentHtml: '<p>Heading</p><p><b>Bold</b> and <i>italic</i></p>', createdTimestampUsec: 1_700_000_000_000_000 }))]);
  assert.match(read.items[0].body, /\*\*Bold\*\* and \*italic\*/);
});

const vf = (p, size = 10) => ({ path: p, name: p.split('/').pop(), ext: (p.split('.').pop() ?? ''), size });
const fileOpts = (over = {}) => ({ rules: [], root: '', skipFolders: [], existingPaths: new Set(), excludedGroups: [], groupFolders: {}, sortByType: false, ...over });

test('files that are not notes stay put unless a rule or "sort by type" names them', () => {
  const files = [vf('Inbox/a.pdf'), vf('Inbox/data.csv'), vf('Inbox/pic.png')];
  assert.equal(m.planFileMoves(files, fileOpts()).moves.length, 0);
  const ruled = m.planFileMoves(files, fileOpts({ rules: m.parseRules('ext:csv -> Data').rules }));
  assert.deepEqual(ruled.moves.map((x) => [x.from, x.to]), [['Inbox/data.csv', 'Data/data.csv']]);
  const typed = m.planFileMoves(files, fileOpts({ sortByType: true }));
  assert.deepEqual(typed.moves.map((x) => x.to).sort(), ['Files/Documents/a.pdf', 'Files/Images/pic.png', 'Files/Spreadsheets and data/data.csv']);
});

test('files never move out of dot folders, and notes, canvases, Bases and code are never treated as files', () => {
  const files = [vf('.obsidian/x.json'), vf('Work/n.md'), vf('Work/b.base'), vf('Work/c.canvas'), vf('Work/s.js'), vf('Work/keep.pdf')];
  const plan = m.planFileMoves(files, fileOpts({ sortByType: true }));
  assert.deepEqual(plan.moves.map((x) => x.from), ['Work/keep.pdf']);
});

test('a file is left alone when its destination name is taken, a skipped folder is not touched, and a turned-off group is dropped', () => {
  const files = [vf('A/r.pdf'), vf('Attachments/z.pdf'), vf('B/q.xlsx')];
  const plan = m.planFileMoves(files, fileOpts({ sortByType: true, skipFolders: ['Attachments'], existingPaths: new Set(['files/documents/r.pdf']), excludedGroups: ['Files/Spreadsheets and data'] }));
  assert.equal(plan.moves.length, 0);
  assert.equal(plan.skipped.length, 1);
});

test('a plan can be merged from notes and files, and a folder override moves a type group', () => {
  const a = { moves: [{ from: 'x.md', to: 'N/x.md', reason: 'r', group: 'N' }], alreadyFit: 1, skipped: [], total: 2, groups: [] };
  const b = m.planFileMoves([vf('t.pdf')], fileOpts({ sortByType: true, groupFolders: { 'Files/Documents': 'Papers' } }));
  const merged = m.mergeVaultPlans(a, b);
  assert.deepEqual(merged.moves.map((x) => x.to), ['N/x.md', 'Papers/t.pdf']);
  assert.equal(merged.total, 3);
});

test('the named methods sort by keywords and send what they cannot place to the inbox', () => {
  const note = (path, tags = []) => ({ path, basename: path.split('/').pop().replace(/\.md$/, ''), tags, size: 10, created: 1_700_000_000_000, updated: 1_700_000_000_000 });
  const plan = (style, paths) => m.planVaultMoves(paths.map((p) => note(p)), { ...baseOpts({ style }), skipFolders: [] });
  const dest = (style, p) => plan(style, [p]).moves[0]?.to;
  assert.equal(dest('gtd', 'Inbox stuff/Call the dentist.md'), '2 Next actions/Call the dentist.md');
  assert.equal(dest('gtd', 'x/Waiting on legal.md'), '4 Waiting for/Waiting on legal.md');
  assert.equal(dest('zettelkasten', 'x/Book highlights.md'), '1 Literature/Book highlights.md');
  assert.equal(dest('zettelkasten', 'x/Something unrelated.md'), '0 Inbox/Something unrelated.md');
  assert.equal(dest('johnny-decimal', 'x/Tax receipts.md'), '10-19 Admin/Tax receipts.md');
  assert.equal(dest('hybrid', 'x/2026-12-28.md'), '05 Daily Notes/2026-12-28.md');
  assert.equal(dest('hybrid', 'x/Project roadmap.md'), '01 Projects/Project roadmap.md');
  assert.equal(plan('moc', ['A/b.md']).moves.length, 0, 'Maps of Content leaves notes where they are');
});
