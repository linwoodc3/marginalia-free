// Runs the same steps as .github/workflows/test.yml on a clean copy of the committed code,
// for when GitHub Actions is unavailable. Uncommitted changes are NOT tested: commit first.
//
//   node scripts/local-ci.mjs linux     the Ubuntu job, inside Docker (node 22)
//   node scripts/local-ci.mjs mac       the macOS job, on this computer
//   node scripts/local-ci.mjs all       both, one after the other
//
// Windows: in the Windows VM, from a clean clone of the branch, run the same steps by hand:
//   npm ci; node scripts/audit-check.mjs; npm run typecheck; npm run lint; npm run build; npm test
// Set MARGINALIA_EDITION to match the repo variable (dev repo: personal; Free repo: free).
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const which = process.argv[2] ?? 'all';
const edition = process.env.MARGINALIA_EDITION ?? 'personal';
if (!['linux', 'mac', 'all'].includes(which)) { console.error('Use linux, mac or all.'); process.exit(2); }

const work = mkdtempSync(path.join(tmpdir(), 'marginalia-ci-'));
const cleanup = () => rmSync(work, { recursive: true, force: true });
process.on('exit', cleanup);
const archive = spawnSync('git', ['archive', 'HEAD'], { cwd: root, maxBuffer: 1 << 30 });
if (archive.status !== 0) { console.error('git archive failed'); process.exit(1); }
execFileSync('tar', ['-x', '-C', work], { input: archive.stdout });
const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
console.log(`Testing commit ${commit} as the ${edition} edition.`);

const steps = 'npm ci && node scripts/audit-check.mjs && npm run typecheck && npm run lint && npm run build && npm test';
const env = { ...process.env, MARGINALIA_EDITION: edition };
const run = (label, command, args, options = {}) => {
  console.log(`== ${label}`);
  const result = spawnSync(command, args, { stdio: 'inherit', env, ...options });
  if (result.status !== 0) { console.error(`${label} failed.`); process.exit(result.status ?? 1); }
};

if (which === 'linux' || which === 'all') {
  run('Linux (Docker)', 'docker', ['run', '--rm', '-e', `MARGINALIA_EDITION=${edition}`, '-v', `${work}:/src`, '-w', '/work', 'node:22', 'sh', '-c', `cp -r /src/. /work/ && ${steps}`]);
}
if (which === 'mac' || which === 'all') {
  run('macOS (this computer)', 'sh', ['-c', steps], { cwd: work });
}
console.log('Local CI passed.');
