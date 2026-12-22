import test from 'node:test';
import assert from 'node:assert/strict';
import * as esbuild from 'esbuild';
import fs from 'node:fs';

const { code } = await esbuild.transform(fs.readFileSync(new URL('../src/services/deleteChats.ts', import.meta.url), 'utf8'), { loader: 'ts', format: 'esm' });
const mod = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

test('only the chat’s own engine logs are matched', () => {
  const files = ['2026-09-22T08-47_01a0c84c-a199-7570.jsonl', '2026-09-22_other-id-123456.jsonl', 'attachments', '01a0c84c-a199-7570.txt'];
  assert.deepEqual(mod.sessionLogFiles(files, '01a0c84c-a199-7570'), ['2026-09-22T08-47_01a0c84c-a199-7570.jsonl']);
});

test('a missing, short or path-like engine id matches nothing', () => {
  const files = ['a.jsonl', 'abc.jsonl'];
  assert.deepEqual(mod.sessionLogFiles(files, null), []);
  assert.deepEqual(mod.sessionLogFiles(files, ''), []);
  assert.deepEqual(mod.sessionLogFiles(files, 'a'), []);
  assert.deepEqual(mod.sessionLogFiles(['x/../y-12345678.jsonl'], '../y-12345678'), []);
});

test('deleting a project keeps or removes exactly its chats and reports running ones', () => {
  const records = [
    { marginaliaSessionId: 'a', project: 'P' },
    { marginaliaSessionId: 'b', project: 'P' },
    { marginaliaSessionId: 'c', project: 'Q' },
    { marginaliaSessionId: 'd', project: null },
  ];
  assert.deepEqual(mod.planProjectDelete(records, 'P', false, () => false), { running: [], keep: ['a', 'b'], remove: [] });
  assert.deepEqual(mod.planProjectDelete(records, 'P', true, (id) => id === 'b'), { running: ['b'], keep: [], remove: ['a', 'b'] });
  assert.deepEqual(mod.planProjectDelete(records, 'Z', true, () => false), { running: [], keep: [], remove: [] });
});
