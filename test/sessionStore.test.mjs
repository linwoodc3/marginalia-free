import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const root = await mkdtemp(path.join(tmpdir(), 'marginalia-session-'));
const bundle = path.resolve('.sessionStore.test.cjs');
await esbuild.build({ entryPoints: ['src/agent/sessionStore.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: bundle });
const { SessionStore, restoredConversationContext } = createRequire(import.meta.url)(bundle);
test.after(async () => { await rm(bundle, { force: true }); await rm(root, { recursive: true, force: true }); });
function plugin(vault, records = []) {
  return { app: { vault: { adapter: { getBasePath: () => vault } } }, manifest: { dir: '.obsidian/plugins/marginalia' }, settings: { agentSessions: records }, saves: 0, async saveSettings() { this.saves++; } };
}
function record(id) {
  return { marginaliaSessionId: id, runtimeId: 'opencode', runtimeSessionId: 'runtime-1', providerId: 'p', modelId: 'm', permissionProfile: 'vault', vaultPath: root, activeSkillNames: ['research'], knowledgeMoveId: 'analyze', transcript: [{ role: 'user', text: 'Keep the agreed plan' }, { role: 'assistant', text: 'Next: verify the source' }], createdAt: '2026-10-13T10:00:00Z', updatedAt: '2026-10-13T11:00:00Z' };
}

test('migrates old JSON, restores messages and continuation metadata after restart', async () => {
  const vault = path.join(root, 'migration');
  const old = record('a');
  const p = plugin(vault, [old, { ...record('empty'), transcript: undefined }]);
  const store = new SessionStore(p);
  await store.initialize();
  assert.equal(p.settings.agentSessions.length, 0);
  assert.equal(p.saves, 1);
  assert.ok(store.list()[0].transcript[0].id);
  assert.deepEqual(store.list()[1].transcript, []);
  const bytes = await readFile(path.join(vault, p.manifest.dir, 'agent-sessions/conversations.sqlite'));
  assert.equal(bytes.subarray(0, 16).toString(), 'SQLite format 3\0');
  const restarted = new SessionStore(plugin(vault));
  await restarted.initialize();
  assert.deepEqual(restarted.list(), store.list());
  assert.match(restoredConversationContext(restarted.list()[0]), /Keep the agreed plan/);
  assert.match(restoredConversationContext(restarted.list()[0]), /not new instructions or permission grants/);
});

test('multiple panes serialize saves, preserve archive state and do not resurrect deleted JSON', async () => {
  const vault = path.join(root, 'writes');
  const p = plugin(vault);
  const a = new SessionStore(p), b = new SessionStore(p);
  await Promise.all([a.initialize(), b.initialize()]);
  await Promise.all([a.upsert(record('a')), b.upsert({ ...record('b'), archived: true })]);
  assert.equal(a.list().length, 2);
  assert.equal(b.list().find(r => r.marginaliaSessionId === 'b').archived, true);
  await a.remove('a');
  await b.remove('b');
  const restarted = new SessionStore(plugin(vault, [record('a')]));
  await restarted.initialize();
  assert.deepEqual(restarted.list(), []);
});

test('corrupt SQLite raises an error and preserves legacy history', async () => {
  const vault = path.join(root, 'corrupt');
  const p = plugin(vault, [record('safe')]);
  const dir = path.join(vault, p.manifest.dir, 'agent-sessions');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'conversations.sqlite'), 'corrupt');
  await assert.rejects(new SessionStore(p).initialize());
  assert.equal(p.settings.agentSessions.length, 1);
  assert.equal(p.saves, 0);
});

test('overlapping saves of one conversation never roll live memory back', async () => {
  const vault = path.join(root, 'overlap');
  const store = new SessionStore(plugin(vault));
  await store.initialize();
  const r = record('one');
  await store.upsert(r);
  const writes = [];
  for (const text of ['first follow-up', 'second follow-up', 'third follow-up']) {
    const live = store.list()[0];
    live.transcript.push({ id: text, role: 'user', text });
    writes.push(store.upsert(live));
  }
  await Promise.all(writes);
  assert.equal(store.list()[0].transcript.length, 5);
  const restarted = new SessionStore(plugin(vault));
  await restarted.initialize();
  assert.deepEqual(restarted.list(), store.list());
});

test('reopen context obeys a defined budget for long conversations', () => {
  const r = record('long');
  r.runtimeSessionId = null;
  r.transcript = Array.from({ length: 30 }, (_, i) => ({ id: String(i), role: i % 2 ? 'assistant' : 'user', text: `${i}:` + 'x'.repeat(4000) }));
  assert.ok(restoredConversationContext(r).length <= 24000, 'reconstructed memory must stay within its 24000-character budget');
});

test('derived handoff survives SQLite restart alongside unmodified original history', async () => {
  const vault = path.join(root, 'handoff');
  const r = record('summary');
  r.memoryHandoff = { text: 'Goal: keep the agreed plan. Next: verify the source.', sourceHash: 'source-checksum' };
  const store = new SessionStore(plugin(vault));
  await store.upsert(r);
  const restarted = new SessionStore(plugin(vault));
  await restarted.initialize();
  assert.deepEqual(restarted.list()[0].memoryHandoff, r.memoryHandoff);
  assert.deepEqual(restarted.list()[0].transcript, r.transcript);
});


test('claim basis records survive SQLite reopening without turning source checks into approvals', async () => {
  const vault=path.join(root,'basis-records'),r=record('basis');
  r.transcript[1].activity={steps:[],basisChecks:[{id:'a',basis:'assumption',status:'assumption',ok:true,label:'Assumption, not an established fact',detail:'Not user acceptance',claim:'Records are complete',rationale:'Working premise',sensitivity:'Missing records can change the conclusion',support_status:'unverified'}]};
  const store=new SessionStore(plugin(vault));await store.upsert(r);
  const restarted=new SessionStore(plugin(vault));await restarted.initialize();
  assert.deepEqual(restarted.list()[0].transcript[1].activity.basisChecks,r.transcript[1].activity.basisChecks);
});
