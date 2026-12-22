// Runs the test suite and prints only failures and totals, so reading the
// result costs a few lines instead of the full report. The full report is
// saved to test-results/last-test.log for when a failure needs more detail.
//
//   node scripts/test-brief.mjs                     all of test/*.test.mjs
//   node scripts/test-brief.mjs plantedEval docx    only files whose names contain a word
//   TEST_BRIEF_LINES=12 node scripts/test-brief.mjs  more lines per failure (default 6)
//
// Exit code is the test run's own.
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const words = process.argv.slice(2);
const perFailure = Number(process.env.TEST_BRIEF_LINES ?? 6);
const files = readdirSync(path.join(root, 'test'))
  .filter((f) => f.endsWith('.test.mjs') && (!words.length || words.some((w) => f.includes(w))))
  .sort()
  .map((f) => path.join('test', f));
if (!files.length) { console.error(`No test files match: ${words.join(', ')}`); process.exit(2); }

const child = spawn(process.execPath, ['--test', '--test-reporter=tap', ...files], { cwd: root });
let log = '';
child.stdout.on('data', (c) => { log += c; });
child.stderr.on('data', (c) => { log += c; });
const code = await new Promise((resolve) => child.on('close', resolve));

const logFile = path.join(root, 'test-results', 'last-test.log');
mkdirSync(path.dirname(logFile), { recursive: true });
writeFileSync(logFile, log);

// TAP: a failure is "not ok N - name" followed by an indented YAML block.
// Parents of a failing subtest also report "not ok"; keep the innermost only.
const lines = log.split('\n');
const failures = [];
for (let i = 0; i < lines.length; i++) {
  const m = lines[i].match(/^(\s*)not ok \d+ - (.*)$/);
  if (!m) continue;
  const detail = [];
  for (let j = i + 1; j < lines.length && !/^\s*\.\.\.\s*$/.test(lines[j]); j++) {
    const t = lines[j].trim();
    if (/^(error|expected|actual|location|code|failureType):/.test(t) || (detail.length && !/^[a-z_]+:/.test(t) && t !== '---')) detail.push(t);
  }
  failures.push({ depth: m[1].length, name: m[2], detail, line: i });
}
const innermost = failures.filter((f) => !f.detail.some((d) => /subtests? failed/.test(d)));
const total = (name) => log.match(new RegExp(`^# ${name} (\\d+)`, 'm'))?.[1] ?? '?';

for (const f of innermost) {
  const where = f.detail.find((d) => d.startsWith('location:'))?.replace(/^location: '?(.*?)'?$/, '$1').replace(`${root}/`, '');
  const error = f.detail.filter((d) => d && !/^(location|failureType|code):/.test(d)).map((d) => d.replace(/^error: (\|-)?/, '')).filter(Boolean);
  console.log(`FAIL ${f.name}${where ? ` (${where})` : ''}`);
  for (const d of error.slice(0, perFailure)) console.log(`  ${d.slice(0, 200)}`);
}
console.log(`${files.length} files: ${total('pass')} passed, ${total('fail')} failed, ${total('skipped')} skipped, ${total('todo')} todo (${total('duration_ms')} ms). Full log: test-results/last-test.log`);
process.exit(code ?? 1);
