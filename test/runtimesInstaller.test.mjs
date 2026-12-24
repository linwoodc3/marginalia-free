// The Pro/Team installers' Python and R step (skills/marginalia-obsidian-sync/scripts/runtimes.mjs)
// and how Marginalia reads what it registers (analysis-runtime.yaml).
import assert from 'node:assert/strict';
import test from 'node:test';
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import { parse } from 'yaml';

const require = createRequire(import.meta.url);
const root = await mkdtemp(path.join(tmpdir(), 'marginalia-runtimes-'));
test.after(() => rm(root, { recursive: true, force: true }));
const outfile = path.join(root, 'descriptor.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/agent/analysisRuntimeDescriptor.ts')], bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'silent' });
const { readAnalysisRuntimeManifest, describeDeterministicAnalysis } = require(outfile);
const runtimes = await import(pathToFileURL(path.resolve('skills/marginalia-obsidian-sync/scripts/runtimes.mjs')).href);
const lockDir = path.resolve('skills/marginalia-obsidian-sync/runtimes');

test('runtimes live outside the vault, where each system expects them', () => {
  assert.equal(runtimes.defaultRoot('win32', { ProgramData: 'D:\\Data' }, 'C:\\Users\\x'), 'D:\\Data\\Marginalia\\runtime');
  assert.equal(runtimes.defaultRoot('darwin', {}, '/Users/x'), '/Users/x/Library/Marginalia/runtime');
  assert.equal(runtimes.defaultRoot('linux', {}, '/home/x'), '/home/x/.local/share/marginalia/runtime');
  assert.equal(runtimes.defaultRoot('linux', { XDG_DATA_HOME: '/data' }, '/home/x'), '/data/marginalia/runtime');
  assert.equal(runtimes.executableIn('python', 'C:\\r\\py', 'win32'), 'C:\\r\\py\\python.exe');
  assert.equal(runtimes.executableIn('r', 'C:\\r\\r', 'win32'), 'C:\\r\\r\\lib\\R\\bin\\x64\\Rscript.exe');
  assert.equal(runtimes.executableIn('r', '/r/r', 'darwin'), '/r/r/bin/Rscript');
});

test('registering Python then R keeps both, the read paths, and the installer\'s other settings', () => {
  const start = "schema: 1\nnode_executable: 'C:\\Node # 1\\node.exe'\nsrt_win_path: 'C:\\srt.exe'\n";
  const withPython = runtimes.updatedManifest(start, { python: { executable: '/rt/py/bin/python', prefix: '/rt/py' } });
  const both = runtimes.updatedManifest(withPython, { r: { executable: '/rt/r/bin/Rscript', prefix: '/rt/r' } });
  const data = parse(both);
  assert.equal(data.python_executable, '/rt/py/bin/python');
  assert.equal(data.r_executable, '/rt/r/bin/Rscript');
  assert.deepEqual(data.read_paths, ['/rt/r', '/rt/py']);
  assert.equal(data.node_executable, 'C:\\Node # 1\\node.exe');
  assert.equal(data.srt_win_path, 'C:\\srt.exe');
  assert.equal(data.schema, 1);
  // A newer Python replaces the old one and its read path.
  const again = parse(runtimes.updatedManifest(both, { python: { executable: '/rt/py2/bin/python', prefix: '/rt/py2' } }));
  assert.equal(again.python_executable, '/rt/py2/bin/python');
  assert.deepEqual(again.read_paths, ['/rt/py2', '/rt/r']);
  // A folder added by hand stays.
  const byHand = parse(runtimes.updatedManifest('python_executable: /mine/bin/python\nread_paths:\n  - /mine\n  - /shared/data\n', { r: { executable: '/rt/r/bin/Rscript', prefix: '/rt/r' } }));
  assert.deepEqual(byHand.read_paths, ['/rt/r', '/mine', '/shared/data']);
  assert.equal(byHand.python_executable, '/mine/bin/python');
  assert.equal((runtimes.updatedManifest(both, {}).match(/# Written by/g) ?? []).length, 1);
});

test('Marginalia reads an R-only file and uses the registered R', async () => {
  const plugin = path.join(root, 'plugin');
  await mkdir(plugin, { recursive: true });
  const rscript = path.join(root, 'fake-R', 'bin', 'Rscript');
  await mkdir(path.dirname(rscript), { recursive: true });
  await writeFile(rscript, '#\u0021/bin/sh\nif echo "$*" | grep -q packageVersion; then printf "R version 4.4.3 (fake)\\nggplot2\\t4.0.5\\ndplyr\\t1.1.4\\nreadr\\t2.1.5\\n"; else printf "%s\\n%s\\n" /fake/R/home /fake/R/library; fi\n');
  await chmod(rscript, 0o755);
  await writeFile(path.join(plugin, 'analysis-runtime.yaml'), runtimes.updatedManifest('', { r: { executable: rscript, prefix: path.dirname(path.dirname(rscript)) } }));
  const manifest = readAnalysisRuntimeManifest(plugin);
  assert.equal(manifest.rExecutable, rscript);
  assert.equal(manifest.pythonExecutable, undefined);
  const described = describeDeterministicAnalysis(plugin);
  if (process.platform !== 'win32') {
    assert.equal(described.rAvailable, true);
    assert.equal(described.rPath, rscript);
  }
  assert.equal(described.manifestError, null, 'an R-only file is valid');
  await writeFile(path.join(plugin, 'analysis-runtime.yaml'), 'schema: 1\n');
  assert.throws(() => readAnalysisRuntimeManifest(plugin), /no "python_executable" or "r_executable"/);
});

test('every platform has a checksum-locked Python and R list, pinned to the same versions', async () => {
  const pins = JSON.parse(await readFile(path.join(lockDir, 'micromamba.json'), 'utf8'));
  for (const subdir of ['osx-64', 'osx-arm64', 'linux-64', 'win-64']) {
    assert.match(pins.builds[subdir], /^[0-9a-f]{64}$/, `micromamba ${subdir}`);
    for (const lang of ['python', 'r']) {
      const lines = (await readFile(path.join(lockDir, `${lang}-${subdir}.lock.txt`), 'utf8')).split('\n').filter((l) => l.startsWith('https://'));
      assert.ok(lines.length > 50, `${lang}-${subdir}`);
      for (const line of lines) assert.match(line, /^https:\/\/conda\.anaconda\.org\/conda-forge\/[^#\s]+#[0-9a-f]{64}$/, line);
      const has = (re) => lines.some((l) => re.test(l));
      if (lang === 'python') { assert.ok(has(/\/python-3\.12\.15-/), `${subdir} Python 3.12.15`); assert.ok(has(/\/pandas-2\.3\.1-/), `${subdir} pandas`); }
      else assert.ok(has(/\/r-base-4\.4\.3-/), `${subdir} R 4.4.3`);
    }
  }
  assert.deepEqual((await readdir(lockDir)).filter((f) => f.endsWith('.lock.txt')).length, 8);
});

test('R is refused up front for a folder with a space, before anything is downloaded', { skip: process.platform === 'win32' }, async () => {
  const plugin = path.join(root, 'space-plugin'); await mkdir(plugin, { recursive: true });
  const spaced = path.join(root, 'Application Support', 'runtime');
  await assert.rejects(runtimes.installRuntimes({ plugin, r: true, root: spaced, log: () => {} }), /contains a space/);
  assert.deepEqual(await readdir(root).then(names => names.filter(name => name === 'Application Support')), []);
});
