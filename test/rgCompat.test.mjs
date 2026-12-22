import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import esbuild from 'esbuild';

// The Python sandbox on Linux lists dangerous files with ripgrep. Marginalia answers that
// command itself, so no OS tool is needed: same arguments, same output shape, same exit codes.
const dir = await mkdtemp(path.join(tmpdir(), 'rg-compat-'));
await esbuild.build({ entryPoints: [path.resolve('src/agent/rgCompat.ts')], outfile: path.join(dir, 'rg.cjs'), bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' });
const serverPath = path.join(dir, 'server.cjs');
await esbuild.build({
  entryPoints: [path.resolve('src/agent/analysisMcpServer.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: serverPath, logLevel: 'silent',
  define: { 'import.meta.url': 'globalThis.__marginaliaImportMetaUrl' },
  banner: { js: 'globalThis.__marginaliaImportMetaUrl = require("url").pathToFileURL(__filename).href;' },
  loader: { '.py': 'text', '.txt': 'text', '.ttf': 'base64' },
});
const rg = createRequire(import.meta.url)(path.join(dir, 'rg.cjs'));
const { DANGEROUS_FILES, getDangerousDirectories } = await import('@anthropic-ai/sandbox-runtime/dist/sandbox/sandbox-utils.js');
test.after(() => rm(dir, { recursive: true, force: true }));

// The exact argument list linuxGetMandatoryDenyPaths builds (sandbox-runtime 0.0.77).
const sandboxArgs = (target, depth = 3) => [
  '--files', '--hidden', '--max-depth', String(depth),
  ...DANGEROUS_FILES.flatMap((f) => ['--iglob', f]),
  ...getDangerousDirectories().flatMap((d) => ['--iglob', `**/${d}/**`]),
  '--iglob', '**/.git/hooks/**', '--iglob', '**/.git/config',
  '-g', '!**/node_modules/**', target,
];

const root = path.join(dir, 'scratch');
const put = async (rel, text = 'x') => { await mkdir(path.dirname(path.join(root, rel)), { recursive: true }); await writeFile(path.join(root, rel), text); };
await put('analysis.py');
await put('data.csv');
await put('.bashrc');
await put('sub/.GITCONFIG');
await put('sub/deep/.zshrc');
await put('sub/deep/deeper/.profile');
await put('repo/.git/hooks/pre-commit');
await put('repo/.git/config');
await put('repo/.git/HEAD');
await put('node_modules/pkg/.bashrc');
const rel = (lines) => lines.map((l) => path.relative(root, l).split(path.sep).join('/')).sort();

// Expected lists match real ripgrep run with these exact arguments on the same folder (checked 2026-10-17):
// repo/.git/hooks/pre-commit and sub/deep/deeper/.profile are four levels down, past --max-depth 3.
test('lists exactly the dangerous files ripgrep would, within the depth limit and skipping node_modules', async () => {
  const { lines, code } = await rg.rgCompatList(sandboxArgs(root));
  assert.equal(code, 0);
  assert.deepEqual(rel(lines), ['.bashrc', 'repo/.git/config', 'sub/.GITCONFIG', 'sub/deep/.zshrc']);
  assert.ok(lines.every((l) => l.startsWith(root)), 'paths start with the folder as given, as rg prints them');
  const deeper = rel((await rg.rgCompatList(sandboxArgs(root, 4))).lines);
  assert.ok(deeper.includes('repo/.git/hooks/pre-commit') && deeper.includes('sub/deep/deeper/.profile'), 'a deeper limit reaches them');
});

test('no match exits 1 with no output, and unknown arguments fail loudly instead of hiding files', async () => {
  const empty = path.join(dir, 'empty');
  await mkdir(empty);
  assert.deepEqual(await rg.rgCompatList(sandboxArgs(empty)), { lines: [], code: 1 });
  assert.throws(() => rg.parseRgCompatArgs(['--files', '--no-ignore', root]), /Unsupported argument --no-ignore/);
  assert.throws(() => rg.parseRgCompatArgs(['--max-depth', '2', root]), /Only --files/);
  assert.throws(() => rg.parseRgCompatArgs(['--files', '--max-depth', 'x', root]), /whole number/);
});

test('the tool server answers the sandbox command itself and exits with ripgrep codes', async () => {
  const run = (args) => new Promise((resolve) => {
    const child = spawn(process.execPath, [serverPath, rg.RG_COMPAT_FLAG, ...args], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('close', (code) => resolve({ code, out, err }));
  });
  const found = await run(sandboxArgs(root));
  assert.equal(found.code, 0, found.err);
  assert.deepEqual(rel(found.out.trim().split('\n')), ['.bashrc', 'repo/.git/config', 'sub/.GITCONFIG', 'sub/deep/.zshrc']);
  const bad = await run(['--files', '--no-ignore', root]);
  assert.equal(bad.code, 2);
  assert.match(bad.err, /Unsupported argument/);
});

test('the sandbox is configured to call Marginalia, not rg', () => {
  const config = rg.sandboxRipgrepConfig('/plugin/marginalia-analysis-mcp.cjs');
  assert.equal(config.command, process.execPath);
  assert.deepEqual(config.args, ['/plugin/marginalia-analysis-mcp.cjs', rg.RG_COMPAT_FLAG]);
});
