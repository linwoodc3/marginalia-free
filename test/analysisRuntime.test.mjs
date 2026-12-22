import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile, mkdir, symlink, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const testRoot = await mkdtemp(path.join(tmpdir(), 'marginalia-analysis-tests-'));
const bundlePath = path.resolve('.analysisRuntime.test.cjs');
const localPythonPath = path.resolve('.marginalia-python', process.platform === 'win32' ? 'python.exe' : path.join('bin', 'python'));

await esbuild.build({
  entryPoints: [path.resolve('src/agent/analysisRuntime.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: bundlePath,
  external: ['@anthropic-ai/sandbox-runtime'],
});

const require = createRequire(import.meta.url);
const { configureAnalysisRuntimeForTests, configureRRuntimeForTests, describeRRuntime, profileTable, runAnalysis, runRAnalysis, researchInterpreterPaths } = require(bundlePath);

const pythonPath = await stat(localPythonPath)
  .then(() => localPythonPath)
  .catch(() => execFileSync('which', ['python3'], { encoding: 'utf8' }).trim());
const stdlibPaths = execFileSync(pythonPath, [
  '-c',
  'import site, sysconfig; print(sysconfig.get_paths()["stdlib"]); print(site.getsitepackages()[0])',
], { encoding: 'utf8' })
  .trim()
  .split('\n')
  .filter(Boolean);

configureAnalysisRuntimeForTests({
  pythonExecutablePath: pythonPath,
  pythonReadPaths: [path.dirname(path.dirname(pythonPath)), ...stdlibPaths],
});

const localRPath = path.resolve('.marginalia-r', 'bin', process.platform === 'win32' ? 'Rscript.exe' : 'Rscript');
const rInstalled = await stat(localRPath).then(() => true, () => false);
if (rInstalled) configureRRuntimeForTests(localRPath);

test('R runs in the sandbox and copies out computed results', { skip: !rInstalled }, async () => {
  const workDir = await mkdtemp(path.join(testRoot, 'r-analysis-'));
  const input = path.join(workDir, 'values.csv');
  const outputDir = path.join(workDir, 'result');
  await writeFile(input, 'value\n1\n2\n3\n');
  assert.equal(describeRRuntime().available, true);
  const result = await runRAnalysis([input], `values <- read.csv("values.csv")\nwriteLines(as.character(mean(values$value)), "output/mean.txt")`, outputDir);
  assert.equal(result.exitCode, 0, result.stderr);
  assert.equal((await readFile(path.join(outputDir, 'mean.txt'), 'utf8')).trim(), '2');
});

test('R cannot read a file outside its scratch area', { skip: !rInstalled }, async () => {
  const workDir = await mkdtemp(path.join(testRoot, 'r-read-deny-'));
  const outside = path.resolve('package.json');
  const result = await runRAnalysis([], `readLines(${JSON.stringify(outside)})`, path.join(workDir, 'out'));
  assert.notEqual(result.exitCode, 0);
  assert.match(result.stderr, /Operation not permitted|Permission denied|sandbox|cannot open/i);
});

test.after(async () => {
  await rm(bundlePath, { force: true });
  await rm(testRoot, { recursive: true, force: true });
});

test('script attempting to read outside scratch fails', async () => {
  const workDir = await mkdtemp(path.join(testRoot, 'read-deny-'));
  const deniedHomePath = path.resolve('package.json');

  const result = await runAnalysis(
    [],
    `
from pathlib import Path
Path(${JSON.stringify(deniedHomePath)}).read_text()
`,
    path.join(workDir, 'out'),
  );

  assert.notEqual(result.exitCode, 0);
  assert.match(result.stderr, /Operation not permitted|Permission denied|sandbox|deny|not permitted/i);
});

test('script attempting any network call fails', async () => {
  const workDir = await mkdtemp(path.join(testRoot, 'network-deny-'));
  const result = await runAnalysis(
    [],
    `
import urllib.request
urllib.request.urlopen("https://example.com", timeout=5).read()
`,
    path.join(workDir, 'out'),
  );

  assert.notEqual(result.exitCode, 0);
  assert.match(result.stderr, /blocked|denied|sandbox|network|not permitted|urlopen/i);
});

test('script attempting to write outside scratch fails and cannot touch outputDir directly', async () => {
  const workDir = await mkdtemp(path.join(testRoot, 'write-deny-'));
  const outputDir = path.join(workDir, 'real-output');
  const outsidePath = path.join(outputDir, 'escape.txt');

  const result = await runAnalysis(
    [],
    `
from pathlib import Path
Path(${JSON.stringify(outsidePath)}).parent.mkdir(parents=True, exist_ok=True)
Path(${JSON.stringify(outsidePath)}).write_text("escaped")
`,
    outputDir,
  );

  assert.notEqual(result.exitCode, 0);
  await assert.rejects(() => stat(outsidePath));
});

test('cleanup removes scratch dir even when script throws', async () => {
  const workDir = await mkdtemp(path.join(testRoot, 'cleanup-'));
  const result = await runAnalysis(
    [],
    `
from pathlib import Path
print(Path.cwd())
Path("scratch-marker.txt").write_text(str(Path.cwd()))
raise RuntimeError("boom")
`,
    path.join(workDir, 'out'),
  );

  assert.notEqual(result.exitCode, 0);
  const scratchDir = result.stdout.trim().split('\n').at(-1);
  assert.match(scratchDir, /marginalia-analysis-/);
  await assert.rejects(() => stat(scratchDir));
});

test('profileTable returns schema, dtypes, and null counts', async () => {
  const workDir = await mkdtemp(path.join(testRoot, 'profile-'));
  const input = path.join(workDir, 'table.csv');
  await writeFile(input, 'name,count,score\nAda,1,1.5\nGrace,,2.25\n');

  const profile = await profileTable(input);

  assert.equal(profile.rowCount, 2);
  assert.equal(profile.columnCount, 3);
  assert.deepEqual(profile.columns, [
    { name: 'name', dtype: 'str', nullCount: 0 },
    { name: 'count', dtype: 'int', nullCount: 1 },
    { name: 'score', dtype: 'float', nullCount: 0 },
  ]);
});

test('profileTable supports Excel workbooks', async () => {
  const workDir = await mkdtemp(path.join(testRoot, 'profile-xlsx-'));
  const input = path.join(workDir, 'table.xlsx');
  execFileSync(
    pythonPath,
    [
      '-c',
      [
        'from openpyxl import Workbook',
        `path = ${JSON.stringify(input)}`,
        'wb = Workbook()',
        'ws = wb.active',
        'ws.append(["name", "count", "score"])',
        'ws.append(["Ada", 1, 1.5])',
        'ws.append(["Grace", None, 2.25])',
        'wb.save(path)',
      ].join('\n'),
    ],
    { stdio: 'inherit' },
  );

  const profile = await profileTable(input);

  assert.equal(profile.rowCount, 2);
  assert.equal(profile.columnCount, 3);
  assert.deepEqual(profile.columns, [
    { name: 'name', dtype: 'str', nullCount: 0 },
    { name: 'count', dtype: 'int', nullCount: 1 },
    { name: 'score', dtype: 'float', nullCount: 0 },
  ]);
});

test('successful analysis copies designated scratch output files to real outputDir', async () => {
  const workDir = await mkdtemp(path.join(testRoot, 'copy-out-'));
  const outputDir = path.join(workDir, 'out');
  const result = await runAnalysis(
    [],
    `
from pathlib import Path
Path("output/result.txt").write_text("trusted copy out")
`,
    outputDir,
  );

  assert.equal(result.exitCode, 0, result.stderr);
  assert.deepEqual(result.outputFiles, [path.join(outputDir, 'result.txt')]);
  assert.equal(await readFile(path.join(outputDir, 'result.txt'), 'utf8'), 'trusted copy out');
});

test('writable databases are created, committed back, and left alone when unchanged or the script fails', async () => {
  const workDir = await mkdtemp(path.join(testRoot, 'databases-'));
  const outputDir = path.join(workDir, 'out');
  const db = path.join(workDir, 'state', 'work.sqlite');
  const write = `
import sqlite3
con = sqlite3.connect("work.sqlite")
con.execute("CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, title TEXT)")
con.execute("INSERT INTO items VALUES (?, ?)", (ID, "Send budget"))
con.commit(); con.close()
`;
  const created = await runAnalysis([], 'ID = "a"' + write, outputDir, { databases: [db], workspaceRoot: workDir });
  assert.equal(created.exitCode, 0, created.stderr);
  assert.deepEqual(created.databases, [{ path: 'state/work.sqlite', status: 'created' }]);

  const committed = await runAnalysis([], 'ID = "b"' + write, outputDir, { databases: [db], workspaceRoot: workDir });
  assert.equal(committed.databases?.[0]?.path, 'state/work.sqlite');
  assert.equal(committed.databases?.[0]?.status, 'committed');
  assert.match(committed.databases?.[0]?.backupPath ?? '', /^Marginalia\/Backups\/work \(before agent edit .+\)\.sqlite$/);
  assert.equal(execFileSync(pythonPath, ['-c', 'import sqlite3,sys; print(sqlite3.connect(sys.argv[1]).execute("select group_concat(id) from items").fetchone()[0])', path.join(workDir, committed.databases[0].backupPath)], { encoding: 'utf8' }).trim(), 'a');
  const rows = execFileSync(pythonPath, ['-c', 'import sqlite3,sys; print(sqlite3.connect(sys.argv[1]).execute("select group_concat(id) from items").fetchone()[0])', db], { encoding: 'utf8' }).trim();
  assert.equal(rows, 'a,b');

  const readOnly = await runAnalysis([], 'import sqlite3; sqlite3.connect("work.sqlite").execute("select 1").fetchall()', outputDir, { databases: [db], workspaceRoot: workDir });
  assert.deepEqual(readOnly.databases, [{ path: 'state/work.sqlite', status: 'unchanged' }]);

  const before = await readFile(db);
  const failed = await runAnalysis([], 'ID = "c"' + write + '\nraise SystemExit(3)', outputDir, { databases: [db], workspaceRoot: workDir });
  assert.equal(failed.exitCode, 3);
  assert.equal(failed.databases, undefined);
  assert.deepEqual(await readFile(db), before);
});

test('analysis runtime uses only Marginalia\'s own Python and otherwise reports data tools unavailable', async () => {
  const workDir = await mkdtemp(path.join(testRoot, 'own-python-only-'));
  const input = path.join(workDir, 'table.csv');
  await writeFile(input, 'name,count\nAda,1\n');
  const saved = {
    argv1: process.argv[1],
    conda: process.env.CONDA_PYTHON_EXE,
    prefix: process.env.CONDA_PREFIX,
  };
  // A conda or system python3 on this machine must never be picked up.
  configureAnalysisRuntimeForTests({ pythonExecutablePath: path.join(workDir, 'missing', 'python'), pythonReadPaths: [] });
  process.argv[1] = path.join(workDir, 'marginalia-analysis-mcp.cjs');
  process.env.CONDA_PYTHON_EXE = pythonPath;
  process.env.CONDA_PREFIX = path.dirname(path.dirname(pythonPath));
  try {
    await assert.rejects(profileTable(input), /Data tools are not available: Marginalia's own Python is not installed/);
  } finally {
    process.argv[1] = saved.argv1;
    for (const [key, value] of [['CONDA_PYTHON_EXE', saved.conda], ['CONDA_PREFIX', saved.prefix]]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    configureAnalysisRuntimeForTests({ pythonExecutablePath: pythonPath, pythonReadPaths: [path.dirname(path.dirname(pythonPath)), ...stdlibPaths] });
  }
});

 test('research Python read grants cannot reach private data through symlink aliases', async () => {
 const root=await mkdtemp(path.join(testRoot,'research-paths-'));const privateDir=path.join(root,'private');await mkdir(privateDir);const alias=path.join(root,'alias');await symlink(root,alias,'dir');
 assert.throws(()=>researchInterpreterPaths([alias],[privateDir]),/encompasses private/);
 const library=path.join(root,'library');await mkdir(library);assert.deepEqual(researchInterpreterPaths([library],[privateDir]),[await realpath(library)]);
 });
