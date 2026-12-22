import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Who wrote what on the forum, and which files no agent tool may touch.
const testRoot = await mkdtemp(path.join(tmpdir(), 'marginalia-identity-'));
const forumBundle = path.resolve('.agentIdentity.forum.test.cjs');
const pathsBundle = path.resolve('.agentIdentity.paths.test.cjs');
const serverBundle = path.resolve('.agentIdentity.server.test.cjs');
const build = (entry, outfile) => esbuild.build({ entryPoints: [path.resolve(entry)], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile, logLevel: 'silent' });
await build('src/agent/workForum.ts', forumBundle);
await build('src/agent/protectedPaths.ts', pathsBundle);
await esbuild.build({
  entryPoints: [path.resolve('src/agent/analysisMcpServer.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: serverBundle, logLevel: 'silent',
  define: { 'import.meta.url': 'globalThis.__marginaliaImportMetaUrl' },
  banner: { js: 'globalThis.__marginaliaImportMetaUrl = require("url").pathToFileURL(__filename).href;' },
  loader: { '.py': 'text', '.txt': 'text', '.ttf': 'base64' },
});
const require = createRequire(import.meta.url);
const { forumPost, forumUpdate, forumCheckSource, forumSourceStatus, forumVerify, forumModerateTopic } = require(forumBundle);
const { protectedPathsFor, writeRefusal, readRefusal } = require(pathsBundle);
const textBundle = path.resolve('.agentIdentity.text.test.cjs');
await build('src/agent/permissionText.ts', textBundle);
const { protectedTargetRisk } = require(textBundle);
const { openCodeProtectedFilesSource } = await (async () => {
  const out = path.resolve('.agentIdentity.plugin.test.cjs');
  await build('src/agent/protectedFilesPlugin.ts', out);
  const mod = require(out);
  await rm(out, { force: true });
  return mod;
})();

test.after(async () => {
  for (const f of [forumBundle, pathsBundle, serverBundle, textBundle]) await rm(f, { force: true });
  await rm(testRoot, { recursive: true, force: true });
});

const as = (actor) => ({ origin: 'marginalia-agent', actor });

test('independence rests on the agent session, not the name it signs with', async () => {
  const file = path.join(testRoot, 'sessions', 'forum.sqlite');
  const { post: claim } = await forumPost(file, { topic: 'Oil', kind: 'finding', title: 'Oil rose 4%', author: 'advocate', body: 'Oil rose 4% in Q3.', refs: ['mail:1'], ...as('main:conv-1') });
  const check = (author, actor, verdict = 'supports') => forumCheckSource(file, { post: claim.id, ref: 'mail:1', author, verdict, quote: 'rose 4%', note: verdict === 'supports' ? '' : 'Says 2%.', ...as(actor) });

  // The orchestrator posting as several roles is still one writer.
  await assert.rejects(check('skeptic', 'main:conv-1'), /Your agent session wrote this claim \(as "advocate"\)/);
  await check('skeptic', 'ses_B');
  await assert.rejects(check('judge', 'ses_B'), /already checked this ref as "skeptic"/);
  // Another session cannot take over a name a session already used.
  await assert.rejects(check('skeptic', 'ses_C'), /Another agent session already checked this ref as "skeptic"/);
  let status = (await forumSourceStatus(file, 'Oil')).claims[0];
  assert.equal(status.status, 'unverified');
  assert.deepEqual(status.refs[0].supportedBy, ['skeptic']);

  // Support recorded with no session (an outside tool) does not count on a recorded claim.
  await forumCheckSource(file, { post: claim.id, ref: 'mail:1', author: 'outside', verdict: 'supports', quote: 'rose 4%', origin: 'suite-python' });
  status = (await forumSourceStatus(file, 'Oil')).claims[0];
  assert.equal(status.status, 'unverified');

  await check('judge', 'ses_C');
  status = (await forumSourceStatus(file, 'Oil')).claims[0];
  assert.equal(status.status, 'verified');
  assert.equal(status.independence, 'sessions');
  assert.match(status.why, /each in its own agent session/);
  assert.equal(status.refs[0].against.some((c) => 'actor' in c), false, 'session ids stay out of what agents read back');

  // Evidence against a claim counts from anyone.
  await forumCheckSource(file, { post: claim.id, ref: 'mail:1', author: 'auditor', verdict: 'contradicts', note: 'The mail says 2%.', origin: 'suite-python' });
  assert.equal((await forumSourceStatus(file, 'Oil')).claims[0].status, 'disputed');
  assert.equal((await forumVerify(file)).ok, true, 'hashes cover the recorded session');
});

test('claims with no recorded session still work by name (other hosts)', async () => {
  const file = path.join(testRoot, 'names', 'forum.sqlite');
  const { post: claim } = await forumPost(file, { topic: 'T', kind: 'finding', title: 'A claim', author: 'a', body: 'x', refs: ['r'] });
  for (const author of ['b', 'c']) await forumCheckSource(file, { post: claim.id, ref: 'r', author, verdict: 'supports', quote: 'x' });
  const status = (await forumSourceStatus(file, 'T')).claims[0];
  assert.deepEqual([status.status, status.independence], ['verified', 'names']);
  assert.match(status.why, /no host recorded their sessions/);
});

test('names that stand for the person are the host\'s alone', async () => {
  const file = path.join(testRoot, 'reserved', 'forum.sqlite');
  for (const author of ['Vault owner', 'marginalia', 'USER', 'The person']) {
    await assert.rejects(forumPost(file, { topic: 'T', kind: 'decision', title: 'Approved', author, body: 'Go.', ...as('ses_A') }), /reserved for the person and Marginalia/);
  }
  const { post } = await forumPost(file, { topic: 'T', kind: 'note', title: 'Start', author: 'planner', body: 'Go.', ...as('ses_A') });
  await forumModerateTopic(file, post.topic, 'closed');
  await forumModerateTopic(file, post.topic, 'open');
});

test('a task stays with the session that claimed it; a claim\'s own session does not settle challenges to it', async () => {
  const file = path.join(testRoot, 'tasks', 'forum.sqlite');
  const { post: task } = await forumPost(file, { topic: 'T', kind: 'task', title: 'Pull the data', author: 'lead', body: 'Pull Q3.', ...as('main:c') });
  await forumUpdate(file, { item: task.id, action: 'claim', author: 'worker', ...as('ses_W') });
  await assert.rejects(forumUpdate(file, { item: task.id, action: 'done', author: 'worker', note: 'Done.', ...as('ses_X') }), /the agent session that claimed this task/);
  await forumUpdate(file, { item: task.id, action: 'done', author: 'worker', note: 'Saved to Data/q3.csv.', ...as('ses_W') });

  const { post: claim } = await forumPost(file, { topic: 'T', kind: 'finding', title: 'Claim', author: 'advocate', body: 'x', refs: ['r'], ...as('ses_A') });
  const { post: challenge } = await forumPost(file, { topic: 'T', kind: 'challenge', title: 'Doubt', author: 'skeptic', body: 'Source is old.', replyTo: claim.id, ...as('ses_S') });
  await assert.rejects(forumUpdate(file, { item: challenge.id, action: 'resolve', author: 'judge', note: 'Fine.', ...as('ses_A') }), /another agent session \(or the challenger\) has to resolve it/);
  await forumUpdate(file, { item: challenge.id, action: 'resolve', author: 'skeptic', note: 'Newer source agrees.', ...as('ses_S') });
});

test('the suite\'s agent_forum.py keeps the same rules and hashes on a Marginalia forum', async (t) => {
  const script = path.resolve('../knowledge-work-plugin-suite/knowledge-work/scripts/agent_forum.py');
  const python = process.platform === 'win32' ? 'py' : 'python3';
  const pyArgs = process.platform === 'win32' ? ['-3'] : [];
  if (spawnSync(python, [...pyArgs, script, '--help'], { encoding: 'utf8' }).status !== 0) return t.skip('agent_forum.py or Python not available');
  const file = path.join(testRoot, 'cross', 'Agent forum.sqlite');
  const py = (...args) => spawnSync(python, [...pyArgs, script, '--file', file, ...args], { encoding: 'utf8' });
  const ok = (...args) => { const r = py(...args); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };

  const { post: claim } = await forumPost(file, { topic: 'Cross', kind: 'finding', title: 'Claim', author: 'advocate', body: 'x', refs: ['r'], ...as('ses_A') });
  await forumCheckSource(file, { post: claim.id, ref: 'r', author: 'skeptic', verdict: 'supports', quote: 'x', ...as('ses_B') });
  // Outside Marginalia there is no host to vouch for a session, so support from there does not count here.
  const outside = ok('check-source', '--post', claim.id, '--ref', 'r', '--author', 'helper', '--verdict', 'supports', '--quote', 'x');
  assert.match(outside.note, /does not count toward verified/);
  assert.equal(outside.claim.status, 'unverified');
  assert.equal(outside.claim.independence, 'sessions');
  assert.notEqual(py('check-source', '--post', claim.id, '--ref', 'r', '--author', 'skeptic', '--verdict', 'supports', '--quote', 'x').status, 0, 'cannot overwrite a recorded session\'s check');
  assert.notEqual(py('post', '--topic', 'Cross', '--kind', 'note', '--title', 'x', '--author', 'Vault owner', '--body', 'y').status, 0);

  const { post: task } = await forumPost(file, { topic: 'Cross', kind: 'task', title: 'Task', author: 'lead', body: 'Do it.', ...as('ses_A') });
  await forumUpdate(file, { item: task.id, action: 'claim', author: 'worker', ...as('ses_W') });
  assert.notEqual(py('update', '--item', task.id, '--action', 'done', '--author', 'worker', '--note', 'n').status, 0);

  ok('post', '--topic', 'Cross', '--kind', 'note', '--title', 'From Python', '--author', 'claude-code', '--body', 'Hi.');
  assert.equal(ok('verify').ok, true, 'Python checks the hashes Marginalia wrote with sessions');
  assert.equal((await forumVerify(file)).ok, true);
});

test('protected paths: Obsidian settings and the forum cannot be written; Marginalia keys and access files cannot be read', async () => {
  const vault = path.join(testRoot, 'vault');
  const pluginDir = path.join(vault, '.obsidian', 'plugins', 'marginalia');
  await mkdir(path.join(pluginDir, 'tmp', 'marginalia-instructions-1'), { recursive: true });
  await mkdir(path.join(vault, 'Notes'), { recursive: true });
  await symlink(path.join(vault, '.obsidian'), path.join(vault, 'Notes', 'settings-link'));
  const p = protectedPathsFor(vault, pluginDir);
  const w = (rel) => writeRefusal(path.join(vault, rel), p);
  assert.match(w('.obsidian/plugins/evil/main.js'), /Obsidian's settings folder/);
  assert.match(w('.obsidian/community-plugins.json'), /Obsidian's settings folder/);
  assert.match(w('Notes/settings-link/plugins/marginalia/data.json'), /Obsidian's settings folder/, 'a link into it is the same folder');
  if (process.platform === 'darwin' || process.platform === 'win32') assert.match(w('.OBSIDIAN/app.json'), /settings folder/);
  assert.match(w('Marginalia/Agent forum.sqlite'), /agent forum/);
  assert.match(w('Marginalia/Agent forum.sqlite.lock'), /agent forum/);
  assert.equal(w('Marginalia/Agent forum notes.md'), null);
  assert.equal(w('Notes/plan.md'), null);
  assert.match(readRefusal(path.join(pluginDir, 'data.json'), p), /provider keys/);
  assert.match(readRefusal(path.join(pluginDir, 'tmp', 'marginalia-instructions-1', 'sessions.json'), p), /access rules/);
  assert.equal(readRefusal(path.join(pluginDir, 'skills', 'x', 'SKILL.md'), p), null);
  assert.equal(readRefusal(path.join(vault, 'Notes', 'plan.md'), p), null);

  // The same rules inside OpenCode, for its own write, edit, patch and read tools.
  const pluginFile = path.join(testRoot, 'protected-files.mjs');
  await writeFile(pluginFile, openCodeProtectedFilesSource(p));
  const hooks = await (await import(pathToFileURL(pluginFile).href)).default({ directory: vault });
  const before = (tool, args) => hooks['tool.execute.before']({ tool, callID: 'c' }, { args });
  await assert.rejects(before('write', { filePath: '.obsidian/plugins/evil/main.js', content: 'x' }), /settings folder/);
  await assert.rejects(before('edit', { filePath: path.join(pluginDir, 'data.json') }), /settings folder/);
  await assert.rejects(before('apply_patch', { patchText: '*** Begin Patch\n*** Add File: Notes/settings-link/hotkeys.json\n+{}\n*** End Patch' }), /settings folder/);
  await assert.rejects(before('apply_patch', { patchText: '*** Begin Patch\n*** Update File: Notes/a.md\n*** Move to: Marginalia/Agent forum.sqlite\n*** End Patch' }), /agent forum/);
  await assert.rejects(before('read', { filePath: '.obsidian/plugins/marginalia/data.json' }), /provider keys/);
  await before('write', { filePath: 'Notes/plan.md', content: 'x' });
  await before('read', { filePath: '.obsidian/plugins/marginalia/skills/x/SKILL.md' });
});

class Client {
  constructor(child) {
    this.child = child; this.next = 1; this.pending = new Map(); this.buffer = '';
    child.stdout.on('data', (d) => {
      this.buffer += d;
      let i;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, i).trim(); this.buffer = this.buffer.slice(i + 1);
        if (!line) continue;
        const msg = JSON.parse(line);
        this.pending.get(msg.id)?.(msg); this.pending.delete(msg.id);
      }
    });
  }
  request(method, params) {
    const id = this.next++;
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return new Promise((resolve) => this.pending.set(id, (m) => resolve(m.result ?? { isError: true, content: [{ text: m.error?.message }] })));
  }
}

test('the tool server takes the session from the host tag only, and refuses protected targets', async () => {
  const vault = path.join(testRoot, 'server-vault');
  const pluginDir = path.join(vault, '.obsidian', 'plugins', 'marginalia');
  await mkdir(pluginDir, { recursive: true });
  await writeFile(path.join(pluginDir, 'data.json'), '{"apiKey":"sk-secret"}');
  // Runs from the plugin folder, as installed, so it knows which folder is its own.
  const installed = path.join(pluginDir, 'marginalia-analysis-mcp.cjs');
  await copyFile(serverBundle, installed);
  await copyFile(path.resolve('node_modules/sql.js/dist/sql-wasm.wasm'), path.join(pluginDir, 'sql-wasm.wasm'));
  const start = (tagged) => {
    const child = spawn(process.execPath, [installed], { env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: vault, MARGINALIA_ANALYSIS_PYTHON: '0', NODE_PATH: path.resolve('node_modules'), ...(tagged ? { MARGINALIA_SESSION_TAGGED: '1' } : {}) }, stdio: ['pipe', 'pipe', 'pipe'] });
    const client = new Client(child);
    return { child, call: async (name, args) => { const r = await client.request('tools/call', { name, arguments: args }); return { error: r.isError === true, text: r.content?.[0]?.text ?? '' }; } };
  };
  const tagged = start(true);
  try {
    await tagged.call('forum_read', {}).catch(() => {});
    const posted = await tagged.call('forum_post', { topic: 'Srv', kind: 'finding', title: 'Claim', author: 'advocate', body: 'x', refs: ['r'], actor: 'forged', __marginalia_session: 'ses_A' });
    assert.equal(posted.error, false, posted.text);
    const claimId = JSON.parse(posted.text).post.id;
    const self = await tagged.call('forum_check_source', { post: claimId, ref: 'r', author: 'skeptic', verdict: 'supports', quote: 'x', __marginalia_session: 'ses_A' });
    assert.equal(self.error, true);
    assert.match(self.text, /Your agent session wrote this claim/);
    const other = await tagged.call('forum_check_source', { post: claimId, ref: 'r', author: 'skeptic', verdict: 'supports', quote: 'x', actor: 'ses_A', __marginalia_session: 'ses_B' });
    assert.equal(other.error, false, other.text);

    for (const [tool, args, pattern] of [
      ['search_text', { path: '.obsidian/plugins/marginalia/data.json', pattern: 'sk-' }, /provider keys/],
      ['find_files', { path: '.obsidian/plugins/marginalia/tmp', pattern: '*' }, /provider keys/],
      ['make_report', { spec: { title: 'x', source: 'test', blocks: [{ kind: 'note', text: 'x' }] }, outputDir: '.obsidian/plugins/evil' }, /settings folder/],
    ]) {
      const r = await tagged.call(tool, args);
      assert.ok(r.error || /"ok":false/.test(r.text), `${tool}: ${r.text}`);
      assert.match(r.text, pattern, tool);
    }
    const searched = await tagged.call('search_text', { path: '.', pattern: 'sk-secret', literal: true });
    assert.equal(searched.text.includes('data.json'), false, 'a vault-wide search skips Marginalia\'s own folder');
  } finally {
    tagged.child.kill('SIGTERM');
  }

  // Without the host's tag plugin, a tag in the arguments is only the agent's word: no session is recorded.
  const untagged = start(false);
  try {
    const posted = await untagged.call('forum_post', { topic: 'Srv2', kind: 'finding', title: 'Claim', author: 'advocate', body: 'x', refs: ['r'], __marginalia_session: 'ses_A' });
    const claimId = JSON.parse(posted.text).post.id;
    await untagged.call('forum_check_source', { post: claimId, ref: 'r', author: 'b', verdict: 'supports', quote: 'x', __marginalia_session: 'ses_A' });
    const status = JSON.parse((await untagged.call('forum_read', { topic: 'Srv2', sourceStatus: true })).text);
    assert.equal(JSON.stringify(status).includes('"independence":"names"'), true, JSON.stringify(status).slice(0, 400));
  } finally {
    untagged.child.kill('SIGTERM');
  }
});

test('approval cards flag commands that reach Obsidian settings or the forum', () => {
  assert.match(protectedTargetRisk(['cat .obsidian/plugins/marginalia/data.json']), /Obsidian's settings folder/);
  assert.match(protectedTargetRisk(['sqlite3 "Marginalia/Agent forum.sqlite" "DELETE FROM posts"']), /agent forum/);
  assert.match(protectedTargetRisk(['type C:\\vault\\.obsidian\\app.json']), /settings folder/);
  assert.equal(protectedTargetRisk(['git status']), null);
  assert.equal(protectedTargetRisk(['ls notes.obsidian-backup']), null);
});
