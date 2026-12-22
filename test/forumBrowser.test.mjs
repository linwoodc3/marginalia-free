import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { copyFile, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import esbuild from 'esbuild';

const dir = await mkdtemp(path.join(tmpdir(), 'forum-browser-'));
await esbuild.build({
  stdin: { contents: "export * from './src/agent/forumBrowser'; export * from './src/agent/forumReport'; export * from './src/agent/workForum'; export { loadSql } from './src/agent/vaultDatabase';", resolveDir: path.resolve('.'), loader: 'ts' },
  outfile: path.join(dir, 'forum.cjs'), bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent', external: ['obsidian', 'electron'],
});
await copyFile(path.resolve('node_modules/sql.js/dist/sql-wasm.wasm'), path.join(dir, 'sql-wasm.wasm'));
const fb = createRequire(import.meta.url)(path.join(dir, 'forum.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));

const forum = path.join(dir, 'Agent forum.sqlite');
await writeFile(path.join(dir, 'notes.md'), 'The register lists C-013 as critical.');
const job = (await fb.forumPost(forum, { topic: 'Review job', kind: 'task', title: 'Task for this test', author: 'lead', body: 'Split the review.', conversation: 'conv_A' })).post;
await fb.forumPost(forum, { topic: 'Review job / sources', parent: 'Review job', kind: 'finding', title: 'Finding for this test', author: 'reader-1', body: 'C-013 is critical.', refs: ['notes.md'] });
await fb.forumPost(forum, { topic: 'Other job', kind: 'note', title: 'Note for this test', author: 'someone', body: 'Secret other work.', conversation: 'conv_B' });
await fb.forumUpdate(forum, { item: job.id, action: 'claim', author: 'worker', conversation: 'conv_A' });

test('a conversation\'s slice holds its topics, their sub-topics, and nothing else', async () => {
  const slice = await fb.sliceForum(forum, { conversation: 'conv_A' });
  assert.deepEqual(slice.topics.map((t) => t.title).sort(), ['Review job', 'Review job / sources']);
  assert.deepEqual(slice.rows[0], fb.FORUM_PREVIEW_COLUMNS);
  assert.equal(slice.postCount, 3, 'task, its claim status post, and the sub-topic finding');
  assert.ok(!JSON.stringify(slice.rows).includes('Secret other work'));
  assert.equal(slice.openItems, 1);
  const col = (name) => fb.FORUM_PREVIEW_COLUMNS.indexOf(name);
  const finding = slice.rows.find((r) => r[col('Kind')] === 'finding');
  assert.equal(finding[col('Sourcing')], '0 supporting check(s), 0 failing');
  assert.equal(finding[col('Title')], 'Finding for this test');
  // The snapshot is a real SQLite file with only this conversation in every table.
  const SQL = await fb.loadSql();
  const db = new SQL.Database(slice.snapshot);
  const count = (sql) => db.exec(sql)[0].values[0][0];
  assert.equal(count('SELECT COUNT(*) FROM topics'), 2);
  assert.equal(count("SELECT COUNT(*) FROM posts WHERE body LIKE '%Secret%'"), 0);
  assert.equal(count("SELECT COUNT(*) FROM conversation_topics WHERE conversation <> 'conv_A'"), 0);
  assert.equal(count('SELECT COUNT(*) FROM forum_posts'), 3);
  assert.deepEqual(db.exec('SELECT "From", "To", "How", "Times" FROM agent_interactions')[0].values, [['worker', 'lead', 'status', 1]]);
  db.close();
});

test('the live forum is unchanged by slicing, and a topic can be shown by title', async () => {
  const before = await readFile(forum);
  const slice = await fb.sliceForum(forum, { topic: 'Other job' });
  assert.equal(slice.postCount, 1);
  assert.deepEqual(await readFile(forum), before);
});

test('a conversation that never used the forum gets an empty slice, not an error', async () => {
  const slice = await fb.sliceForum(forum, { conversation: 'conv_never' });
  assert.equal(slice.topics.length, 0);
  assert.equal(slice.rows.length, 1);
  await assert.rejects(fb.sliceForum(forum, {}), /which conversation or topic/);
});

test('conversation keys match the tool server\'s sanitized ids', () => {
  assert.equal(fb.forumConversationKey('abc/def:1'), 'abc_def_1');
});

test('DB Browser is found per platform, honours an override, and opens read-only on the view', () => {
  const has = (set) => (p) => set.includes(p);
  assert.equal(fb.findDbBrowser({}, 'darwin', has(['/Applications/DB Browser for SQLite.app/Contents/MacOS/DB Browser for SQLite'])), '/Applications/DB Browser for SQLite.app/Contents/MacOS/DB Browser for SQLite');
  assert.equal(fb.findDbBrowser({ ProgramFiles: 'C:\\Program Files' }, 'win32', has(['C:\\Program Files\\DB Browser for SQLite\\DB Browser for SQLite.exe'])), 'C:\\Program Files\\DB Browser for SQLite\\DB Browser for SQLite.exe');
  assert.equal(fb.findDbBrowser({}, 'linux', has(['/usr/bin/sqlitebrowser'])), '/usr/bin/sqlitebrowser');
  assert.equal(fb.findDbBrowser({ MARGINALIA_DB_BROWSER: '/opt/x' }, 'linux', has(['/opt/x', '/usr/bin/sqlitebrowser'])), '/opt/x');
  assert.equal(fb.findDbBrowser({}, 'darwin', () => false), null);
  assert.deepEqual(fb.dbBrowserArgs('/s.sqlite'), ['-R', '-t', 'forum_posts', '/s.sqlite']);
});

test('snapshots are kept to the newest ten', async () => {
  const views = path.join(dir, 'views');
  for (let i = 0; i < 12; i++) { await fb.saveForumSnapshot(views, 'conv_A', new Uint8Array([i])); await new Promise((r) => setTimeout(r, 5)); }
  assert.equal((await readdir(views)).length, 10);
});


test('standalone reader preserves full content, escapes HTML and links replies', async () => {
  const body = '<script>alert(1)</script>' + 'Evidence. '.repeat(200);
  const post = (await fb.forumPost(forum, { topic: 'Reader safety', kind: 'finding', title: 'A <finding>', author: 'reader', body, refs: ['notes.md'] })).post;
  await fb.forumPost(forum, { topic: 'Reader safety', kind: 'challenge', title: 'Check this claim', author: 'reviewer', body: 'Needs checking', replyTo: post.id });
  const before = await readFile(forum);
  const html = fb.renderForumReport(await fb.sliceForum(forum, { topic: 'Reader safety' }));
  assert.ok(html.includes('What is an agent forum?'));
  assert.ok(html.includes('A &lt;finding&gt;'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('Evidence. '.repeat(200).trim()));
  assert.ok(html.includes('challenged:'));
  assert.ok(html.includes('href="#post-' + post.id + '"'));
  assert.ok(html.includes('notes.md'));
  assert.deepEqual(await readFile(forum), before);
  const empty = fb.renderForumReport(await fb.sliceForum(forum, { conversation: 'missing' }));
  assert.ok(empty.includes('No posts are available'));
  const saved = await fb.saveForumSnapshot(path.join(dir, 'html'), 'reader', new TextEncoder().encode(html), 'html');
  assert.equal(await readFile(saved, 'utf8'), html);
  if (process.env.FORUM_QA_HTML) await writeFile(process.env.FORUM_QA_HTML, html);
});


test('source status includes challenges outside the displayed topic', async () => {
  const post = (await fb.forumPost(forum, { topic: 'Cross-topic claim', kind: 'finding', title: 'A sourced claim', author: 'reader', body: 'C-013 is critical.', refs: ['notes.md'] })).post;
  await fb.forumPost(forum, { topic: 'Separate review', kind: 'challenge', title: 'A concern elsewhere', author: 'reviewer', body: 'Check this', replyTo: post.id });
  const slice = await fb.sliceForum(forum, { topic: 'Cross-topic claim' });
  assert.equal(slice.postCount, 1);
  assert.match(slice.posts[0].Sourcing, /^challenged:/);
});


test('attachments embed screenshots and downloads, and reject missing and escaped paths', async () => {
  const outside = await mkdtemp(path.join(tmpdir(), 'forum-outside-'));
  try {
    await writeFile(path.join(outside, 'private.txt'), 'not allowed');
    await symlink(path.join(outside, 'private.txt'), path.join(dir, 'escape.txt'));
    await writeFile(path.join(dir, 'shot.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==', 'base64'));
    const parent = (await fb.forumPost(forum, { topic: 'Modern forum', kind: 'note', title: 'Background', author: 'reader', body: 'Original contribution' })).post;
    await fb.forumPost(forum, { topic: 'Modern forum', kind: 'comment', title: 'Reply with attachments', author: 'reviewer', replyTo: parent.id, body: `> A quoted passage\n[Read the source](https://example.com)\n[Earlier contribution](post:${parent.id})\nhttps://example.org\n[Unsafe](javascript:alert(1))`, refs: ['shot.png', 'notes.md', 'missing.txt', 'escape.txt', 'https://example.com'] });
    const slice = await fb.sliceForum(forum, { topic: 'Modern forum' });
    const files = await fb.collectForumAttachments(slice, dir);
    const html = fb.renderForumReport(slice, files);
    assert.match(html, /<img loading="lazy" src="data:image\/png;base64,/);
    assert.ok(html.includes('download="notes.md"'));
    assert.ok(html.includes('outside this vault'));
    assert.ok(html.includes('file not found'));
    assert.ok(html.includes('<blockquote>A quoted passage</blockquote>'));
    assert.ok(html.includes('reader wrote:'));
    assert.ok(html.includes('href="https://example.com"'));
    assert.ok(!html.includes('href="javascript:'));
    assert.ok(html.includes('href="#post-' + parent.id + '"'));
    if (process.env.FORUM_QA_HTML) await writeFile(process.env.FORUM_QA_HTML, html);
  } finally { await rm(outside, { recursive: true, force: true }); }
});

test('owner moderation closes descendants and every write path, then reopens with a record', async () => {
  const root = (await fb.forumPost(forum, { topic: 'Moderated job', kind: 'note', title: 'Start', author: 'lead', body: 'Start' })).post;
  const task = (await fb.forumPost(forum, { topic: 'Moderated child', parent: 'Moderated job', kind: 'task', title: 'Read sources', author: 'lead', body: 'Read sources' })).post;
  const claim = (await fb.forumPost(forum, { topic: 'Moderated child', kind: 'finding', title: 'A claim', author: 'reader', body: 'A claim', refs: ['notes.md'] })).post;
  await fb.forumModerateTopic(forum, root.topic, 'closed');
  await assert.rejects(fb.forumPost(forum, { topic: 'Moderated child', kind: 'note', title: 'New', author: 'agent', body: 'New' }), /closed/);
  await assert.rejects(fb.forumPost(forum, { topic: 'New child', parent: 'Moderated job', kind: 'note', title: 'New', author: 'agent', body: 'New' }), /closed/);
  await assert.rejects(fb.forumUpdate(forum, { item: task.id, action: 'claim', author: 'agent' }), /closed/);
  await assert.rejects(fb.forumCheckSource(forum, { post: claim.id, ref: 'notes.md', author: 'checker', verdict: 'unreadable', note: 'Unavailable' }), /closed/);
  await assert.rejects(fb.forumPost(forum, { topic: 'Open unrelated', kind: 'comment', title: 'Reply', author: 'agent', body: 'Reply', replyTo: claim.id }), /closed/);
  const slice = await fb.sliceForum(forum, { topic: 'Moderated child' });
  assert.equal(slice.topics[0].closedBy, 'Moderated job');
  assert.ok(fb.renderForumReport(slice).includes('🔒 Closed'));
  await fb.forumModerateTopic(forum, root.topic, 'open');
  await fb.forumUpdate(forum, { item: task.id, action: 'claim', author: 'agent' });
  assert.equal((await fb.forumVerify(forum)).ok, true);
});
