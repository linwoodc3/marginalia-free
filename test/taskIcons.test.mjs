import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
const dir = await mkdtemp(path.join(os.tmpdir(), 'marginalia-task-icons-'));
await esbuild.build({ entryPoints: ['src/ui/activityLine.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'activity.cjs') });
const { taskActivityIcon, currentActivity } = createRequire(import.meta.url)(path.join(dir, 'activity.cjs'));
const icons = JSON.parse(await readFile('assets/icons/task-icons.json', 'utf8'));
// Regenerate the portable set into a temp dir: ../move_ready is a build output that prep_move[.]sh deletes.
const portable = path.join(dir, 'portable');
const { execFileSync } = createRequire(import.meta.url)('node:child_process');
execFileSync(process.execPath, ['scripts/build-task-icons.mjs', '--portable-dir', portable, '--check'], { stdio: 'pipe' });
const { DOMParser } = createRequire(import.meta.url)('@xmldom/xmldom');
test.after(() => rm(dir, { recursive: true, force: true }));
test('generated portable set matches the bundled registry; every icon is a self-contained valid SVG', async () => {
  assert.deepEqual(JSON.parse(await readFile(path.join(portable, 'manifest.json'), 'utf8')), icons);
  assert(Object.keys(icons).length >= 100);
  for (const [name, entry] of Object.entries(icons)) {
    assert.equal((await readFile(path.join(portable, name + '.svg'), 'utf8')).trim(), entry.svg);
    const errors = [];
    const doc = new DOMParser({ errorHandler: { warning: e => errors.push(e), error: e => errors.push(e), fatalError: e => errors.push(e) } }).parseFromString(entry.svg, 'image/svg+xml');
    assert.deepEqual(errors, [], name);
    assert.equal(doc.documentElement.getAttribute('viewBox'), '0 0 24 24');
    assert.equal(doc.documentElement.getAttribute('stroke'), 'currentColor');
    assert.equal(doc.documentElement.getAttribute('fill'), 'none');
    assert(!/<(?:script|image|foreignObject)|\bon\w+=|https?:\/\/(?!www.w3.org)/i.test(entry.svg), name);
  }
});
test('icons describe actions across native files, messaging, research, analysis and execution', () => {
  const cases = [
    ['read', {}, 'book-open'], ['send_message', {}, 'message-circle'], ['task', {}, 'delegate'],
    ['email-read', {}, 'mail'], ['eml-write', {}, 'mail-write'], ['calendar-scan', {}, 'calendar'],
    ['marginalia_describe_data', {}, 'bar-chart-2'], ['todowrite', {}, 'list-checks'],
    ['bash', { command: 'node "/path with spaces/doc-tools.cjs" docx-read args.json' }, 'book-open'],
    ['bash', { command: 'node doc-tools.cjs pptx-write args.json' }, 'powerpoint'],
    ['bash', { command: 'node doc-tools.cjs xlsx-write args.json' }, 'excel'],
    ['bash', { command: 'node doc-tools.cjs csv-read args.json' }, 'table'],
    ['bash', { command: 'rg needle .' }, 'search'], ['bash', { command: 'npm test' }, 'test'],
    ['bash', { command: 'python script.py' }, 'terminal'], ['new_tool', {}, 'wrench'],
    ['citation-check', {}, 'citation'], ['sensitivity-test', {}, 'sensitivity'], ['compare-documents', {}, 'compare'],
  ];
  for (const [name, args, expected] of cases) {
    const icon = taskActivityIcon(name, args);
    assert.equal(icon, expected, name);
    assert(icons[icon], `${name}: ${icon} must exist in the portable set`);
  }
});

test('the always-visible line shows the running step, else the latest finished one, never a failed one', () => {
  const searching = { label: 'Searching', icon: 'search', running: false, failed: false };
  assert.deepEqual(currentActivity([searching, { label: 'Reading', icon: 'book-open', running: true, failed: false }]), { label: 'Reading', icon: 'book-open' });
  assert.deepEqual(currentActivity([{ label: 'Running checks', icon: 'flask', running: false, failed: false }, searching]), { label: 'Searching', icon: 'search' });
  assert.deepEqual(currentActivity([searching, { label: 'Failed: npm test', icon: 'warning', running: false, failed: true }]), { label: 'Searching', icon: 'search' });
  assert.equal(currentActivity([]), null, 'before any step the caller shows Thinking');
});
