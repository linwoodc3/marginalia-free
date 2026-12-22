import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import test from 'node:test';
import { createRequire } from 'node:module';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import esbuild from 'esbuild';

const bundlePath = path.resolve('.errorLog.test.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/services/errorLog.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath });
const { ErrorLog, buildErrorReport, redactSecrets } = createRequire(import.meta.url)(bundlePath);
test.after(() => rm(bundlePath, { force: true }));

test('keys and tokens are masked before anything is saved', () => {
  const out = redactSecrets('401 for sk-proj-abcdefghijklmnop1234 with Authorization: Bearer abc.def.ghi123 and api_key=XYZ987654321');
  assert.doesNotMatch(out, /abcdefghijklmnop1234|abc\.def\.ghi123|XYZ987654321/);
});

test('the log persists, and the report groups repeats with a likely fix', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'mlog-'));
  const file = path.join(dir, 'error-log.json');
  const log = new ErrorLog(() => file);
  for (let i = 0; i < 3; i += 1) log.record({ kind: 'tool_failed', tool: 'skill', message: 'Skill "visualize" not found. Available skills: a, b' });
  log.record({ kind: 'runtime_error', message: 'Provider "x" returned 401: bad key' });
  const reread = new ErrorLog(() => file).recent(7);
  assert.equal(reread.length, 4);
  const report = buildErrorReport(reread, { appVersion: '0.2.0', platform: 'darwin arm64', runtime: 'opencode', runtimeVersion: '1.18.31', connectorNames: [] });
  assert.match(report, /Tool `skill` failed \(3 times\)/);
  assert.match(report, /skill folders are now passed to OpenCode/);
  assert.match(report, /Re-enter it in Settings → Providers/);
  assert.match(report, /Who needs to act: You \(a setting or the request\)/);
  assert.match(report, /Who needs to act: Marginalia/, 'a missing skill is Marginalia’s to fix');
  assert.match(report, /opencode 1\.18\.31/);
  assert.ok(JSON.parse(await readFile(file, 'utf8')).length === 4);
  await rm(dir, { recursive: true, force: true });
});

test('the report tells a signed-out Claude Code user how to sign in, not "No known fix"', () => {
  const now = new Date();
  const report = buildErrorReport([{ kind: 'runtime_error', message: 'Not logged in · Please run /login', at: now.toISOString() }], { appVersion: '0.3.12', platform: 'linux x64', runtime: 'claude', runtimeVersion: '2.1.335', connectorNames: [] }, now);
  assert.doesNotMatch(report, /No known fix/);
  assert.match(report, /Sign in to Claude Code/);
  assert.match(report, /claude auth login/);
  assert.match(report, /You \(a setting or the request\)/);
});
