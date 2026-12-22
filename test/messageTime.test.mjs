import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const bundle = path.resolve('.messageTime.test.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/ui/messageTime.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundle });
const { messageTimeLabel, messageTimeTitle } = createRequire(import.meta.url)(bundle);
test.after(() => rm(bundle, { force: true }));

const now = new Date(2026, 9, 31, 14, 5);

test('a message sent today shows the time alone', () => {
  assert.equal(messageTimeLabel(new Date(2026, 9, 31, 8, 20), now, 'en-US'), '8:20 AM');
});

test('an earlier day this year shows month, day and time', () => {
  assert.equal(messageTimeLabel(new Date(2026, 9, 30, 20, 7), now, 'en-US'), 'Oct 30, 8:07 PM');
});

test('another year adds the year', () => {
  assert.equal(messageTimeLabel(new Date(2025, 11, 31, 23, 59), now, 'en-US'), 'Dec 31, 2025, 11:59 PM');
});

test('the system locale decides the clock', () => {
  assert.equal(messageTimeLabel(new Date(2026, 9, 31, 20, 7), now, 'en-GB'), '20:07');
});

test('the tooltip carries the full date', () => {
  assert.match(messageTimeTitle(new Date(2026, 9, 31, 8, 20), 'en-US'), /Saturday, October 31, 2026 at 8:20\sAM/);
});
