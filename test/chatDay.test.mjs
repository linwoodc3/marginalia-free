import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// marginalia_chat_day: the person's own chats on one day, with a time
// estimate by one fixed rule, for the end-of-day job jar.
const dir = await mkdtemp(path.join(tmpdir(), 'chat-day-'));
const bundle = path.join(dir, 'c.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/agent/conversationHistory.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, logLevel: 'silent' });
const H = createRequire(import.meta.url)(bundle);
test.after(() => rm(dir, { recursive: true, force: true }));

// Local times, so the test holds in any time zone.
const at = (d, h, m = 0) => new Date(2026, 9, d, h, m).toISOString();
const reply = (text, seconds, steps = []) => ({ id: Math.random().toString(36), role: 'assistant', text, activity: { durationSeconds: seconds, steps: steps.map((label) => ({ label, icon: 'x' })) } });
const user = (text) => ({ id: Math.random().toString(36), role: 'user', text });
const rec = (id, created, updated, transcript, skills = []) => ({ marginaliaSessionId: id, createdAt: created, updatedAt: updated, transcript, activeSkillNames: skills });

test('a day\'s chats: fixed estimate, capped by the span; skills, task labels and excerpts to match the job jar', () => {
  const records = [
    rec('a', at(13, 9), at(13, 9, 40), [user('Draft the Q4 memo for Dana'), reply('Here it is <!-- task: write -->', 300, ['Reading files', 'Reading files']), user('Shorter please'), reply('Done <!-- task: write -->', 120)], ['nobs-writing']),
    rec('b', at(13, 14), at(13, 14, 3), [user('quick: what is 15% of 80?'), reply('12', 600)]),
    rec('c', at(12, 16), at(13, 10), [user('Plan the offsite'), reply('ok', 60)]),
    rec('d', at(13, 11), at(13, 11, 5), [reply('orphan', 30)]),
    rec('e', at(14, 9), at(14, 9, 30), [user('tomorrow'), reply('x', 60)]),
  ];
  const day = H.chatDay(records, '2026-10-13');
  assert.deepEqual(day.chats.map((c) => c.id), ['c', 'a', 'b']);
  const a = day.chats.find((c) => c.id === 'a');
  assert.equal(a.estimate_minutes, 11, '7 agent minutes + 2 × 2 messages');
  assert.deepEqual(a.tasks, ['write']);
  assert.deepEqual(a.skills, ['nobs-writing']);
  assert.deepEqual(a.steps, ['Reading files ×2']);
  assert.equal(a.title, 'Draft the Q4 memo for Dana');
  const b = day.chats.find((c) => c.id === 'b');
  assert.equal(b.estimate_minutes, 5, 'never more than first-to-last activity plus 2 minutes');
  const c = day.chats.find((c) => c.id === 'c');
  assert.equal(c.estimate_minutes, null);
  assert.equal(c.spans_days, true);
  assert.equal(day.counted_minutes, 16);
  assert.match(day.not_counted[0], /Plan the offsite .*not split by day yet/);
  assert.match(day.rule, /2 minutes for each message you wrote/);
});
