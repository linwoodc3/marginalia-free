import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Chat-side previews: fences out of the reply, versions per id, Keep that
// never writes a duplicate, and the task marker (plan sections 1, 11).
const bundlePath = path.resolve('.artifactPreview.test.cjs');
const entryPath = path.resolve('.artifactPreview.entry.ts');
await writeFile(entryPath, "export * from './src/services/artifactPreview';\n");
await esbuild.build({
  entryPoints: [entryPath], bundle: true, platform: 'node', format: 'cjs', target: 'node20',
  loader: { '.ttf': 'base64', '.txt': 'text' }, outfile: bundlePath, logLevel: 'silent',
});
const require = createRequire(import.meta.url);
const P = require(bundlePath);
const vault = await mkdtemp(path.join(tmpdir(), 'marginalia-artifacts-'));
test.after(async () => {
  for (const f of [bundlePath, entryPath]) await rm(f, { force: true });
  await rm(vault, { recursive: true, force: true });
});

const fence = (obj) => '```marginalia-artifact\n' + JSON.stringify(obj) + '\n```';
const ledger = (claims) => ({ artifact: 'actions', id: 'todo', data: { today: '2026-10-05', items: claims } });

test('fences are removed from the chat text and parsed; broken JSON is reported, not hidden', () => {
  const reply = `Two items are overdue.\n\n${fence(ledger([{ text: 'A' }]))}\n\n\`\`\`marginalia-artifact\n{oops\n\`\`\``;
  const { stripped, items } = P.extractArtifactFences(reply);
  assert.equal(stripped, 'Two items are overdue.');
  assert.equal(items.length, 2);
  assert.ok(items[0].value);
  const broken = P.buildVersion(items[1]);
  assert.equal(broken.ok, false);
  assert.match(broken.message, /not valid JSON/);
  assert.equal(P.extractArtifactFences('plain answer').stripped, 'plain answer');
});

test('a follow-up with the same id adds a version; an identical one adds nothing', () => {
  const threads = new Map();
  const v1 = P.buildVersion({ value: ledger([{ text: 'A' }, { text: 'B' }]) });
  const v2 = P.buildVersion({ value: ledger([{ text: 'A' }]) });
  const v2again = P.buildVersion({ value: ledger([{ text: 'A' }]) });
  assert.deepEqual(P.addVersion(threads, 's:todo', v1.version).isNew, true);
  const second = P.addVersion(threads, 's:todo', v2.version);
  assert.deepEqual([second.isNew, second.changed, second.thread.versions.length], [false, true, 2]);
  const same = P.addVersion(threads, 's:todo', v2again.version);
  assert.deepEqual([same.changed, same.thread.versions.length], [false, 2]);
});

test('a page that fails its checks is still shown, generically, with a plain warning', () => {
  const out = P.buildVersion({ value: { artifact: 'evidence-ledger', id: 'x', data: { claims: [{ claim: 'Sales rose', verification_status: 'verified' }] } } });
  assert.equal(out.ok, true);
  assert.match(out.version.problem, /didn't pass Marginalia's checks/);
  assert.match(out.version.html, /Sales rose/);
  assert.equal(out.version.built.spec.leadAlert, true);
});

test('Keep writes once, reuses the same content, and updates the kept file for later versions', async () => {
  const thread = { key: 'k', versions: [P.buildVersion({ value: ledger([{ text: 'A' }]) }).version] };
  const first = await P.keepVersion(vault, thread, 0);
  assert.equal(first.action, 'written');
  assert.equal((await P.keepVersion(vault, thread, 0)).action, 'unchanged');
  // Same content kept from a different thread reuses the file.
  const twin = { key: 'k2', versions: [P.buildVersion({ value: ledger([{ text: 'A' }]) }).version] };
  assert.equal((await P.keepVersion(vault, twin, 0)).action, 'reused');
  thread.versions.push(P.buildVersion({ value: ledger([{ text: 'B' }]) }).version);
  const updated = await P.keepVersion(vault, thread, 1);
  assert.deepEqual([updated.action, updated.path], ['updated', first.path]);
  assert.match(await readFile(first.path, 'utf8'), />B</);
  assert.equal((await readdir(path.join(vault, 'Marginalia', 'Exports'))).length, 1, 'one file, not a pile of copies');
});

test('Keep refuses an externally changed or deleted kept preview', async () => {
  const version = P.buildVersion({ value: ledger([{ text: 'External edit' }]) }).version;
  const thread = { key: 'external', versions: [version] };
  const kept = await P.keepVersion(vault, thread, 0);
  await writeFile(kept.path, 'edited outside Marginalia');
  await assert.rejects(P.keepVersion(vault, thread, 0), /changed outside Marginalia/);
  thread.versions.push(P.buildVersion({ value: ledger([{ text: 'Next' }]) }).version);
  await assert.rejects(P.keepVersion(vault, thread, 1), /changed outside Marginalia/);
  assert.equal(await readFile(kept.path, 'utf8'), 'edited outside Marginalia');
  await rm(kept.path);
  await assert.rejects(P.keepVersion(vault, thread, 1), /changed outside Marginalia/);
});

test('simultaneous keeps of the same version share one file', async () => {
  const version = P.buildVersion({ value: ledger([{ text: 'Concurrent' }]) }).version;
  const first = { key: 'concurrent-a', versions: [version] };
  const second = { key: 'concurrent-b', versions: [version] };
  const results = await Promise.all([P.keepVersion(vault, first, 0), P.keepVersion(vault, second, 0)]);
  assert.deepEqual(results.map(result => result.action).sort(), ['reused', 'written']);
  assert.equal(results[0].path, results[1].path);
  assert.equal(await readFile(results[0].path, 'utf8'), version.html);
});

test('the task marker is stripped and only known labels are kept', () => {
  assert.deepEqual(P.stripTaskMarker('Done.\n<!-- task: track_actions -->'), { text: 'Done.', task: 'track_actions' });
  assert.deepEqual(P.stripTaskMarker('Done. <!-- task: my secret project -->'), { text: 'Done. <!-- task: my secret project -->', task: undefined });
  assert.deepEqual(P.stripTaskMarker('Done. <!-- task: hacking -->'), { text: 'Done.', task: undefined });
});
