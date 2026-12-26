import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, stat, writeFile, copyFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Runs the three Office tools end to end through the real analysis sandbox,
// against files built by test/fixtures/make_office_fixtures.py. Every
// expected value below is planted by that script.

const testRoot = await mkdtemp(path.join(tmpdir(), 'marginalia-office-tests-'));
const bundlePath = path.resolve('.fileAnalysisTools.test.cjs');
const localPythonPath = process.env.MARGINALIA_TEST_PYTHON || path.resolve('.marginalia-python', process.platform === 'win32' ? 'python.exe' : path.join('bin', 'python'));

await esbuild.build({
  stdin: {
    contents: [
      "export * from './src/agent/fileAnalysisTools';",
      "export { configureAnalysisRuntimeForTests, describeAnalysisRuntime, fontCacheDir, fontListToKeep, runAnalysis } from './src/agent/analysisRuntime';",
    ].join('\n'),
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: bundlePath,
  loader: { '.py': 'text', '.txt': 'text', '.ttf': 'base64' },
  external: ['@anthropic-ai/sandbox-runtime'],
});

// Every top-level await happens here, before any test is declared: an await
// after declarations lets node:test start running tests (and their cleanup
// hooks) while the rest of the file is still loading.
const mcpBundlePath = path.resolve('.officeAnalysisMcp.test.cjs');
await esbuild.build({
  entryPoints: [path.resolve('src/agent/analysisMcpServer.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  define: { 'import.meta.url': 'globalThis.__marginaliaImportMetaUrl' },
  banner: { js: 'globalThis.__marginaliaImportMetaUrl = require("url").pathToFileURL(__filename).href;' },
  loader: { '.py': 'text', '.txt': 'text', '.ttf': 'base64' },
  outfile: mcpBundlePath,
});

const require = createRequire(import.meta.url);
const { configureAnalysisRuntimeForTests, describeAnalysisRuntime, fontCacheDir, fontListToKeep, runAnalysis, runFileTool, checkFileInput } = require(bundlePath);

const pythonPath = await stat(localPythonPath).then(() => localPythonPath).catch(() => null);
const fixtureDir = path.join(testRoot, 'fixtures');
let fixtureProblem = pythonPath ? null : `no analysis Python at ${localPythonPath} (run npm run setup:analysis-python)`;
if (!fixtureProblem) {
  try {
    execFileSync(pythonPath, [path.resolve('test/fixtures/make_office_fixtures.py'), fixtureDir], { encoding: 'utf8', stdio: 'pipe' });
    execFileSync(pythonPath, [path.resolve('test/fixtures/make_pdf_html_fixtures.py'), fixtureDir], { encoding: 'utf8', stdio: 'pipe' });
    execFileSync(pythonPath, [path.resolve('test/fixtures/make_edge_fixtures.py'), path.join(fixtureDir, 'edge')], { encoding: 'utf8', stdio: 'pipe' });
    const stdlibPaths = execFileSync(pythonPath, ['-c', 'import site, sysconfig; print(sysconfig.get_paths()["stdlib"]); print(site.getsitepackages()[0])'], {
      encoding: 'utf8',
    })
      .trim()
      .split('\n')
      .filter(Boolean);
    configureAnalysisRuntimeForTests({
      pythonExecutablePath: pythonPath,
      pythonReadPaths: [path.dirname(path.dirname(pythonPath)), ...stdlibPaths],
    });
  } catch (err) {
    fixtureProblem = `could not build Office fixtures: ${err.stderr || err.message}`;
  }
}
const skip = fixtureProblem ?? false;

test.after(async () => {
  await rm(bundlePath, { force: true });
  await rm(mcpBundlePath, { force: true });
  await rm(testRoot, { recursive: true, force: true });
});

test('Office tools reject legacy and unrelated formats before running anything', () => {
  assert.equal(checkFileInput('docx_revisions', 'old.doc').error, 'legacy_format');
  assert.equal(checkFileInput('docx_revisions', 'deck.pptx').error, 'wrong_type');
  assert.equal(checkFileInput('chart_data', 'notes.txt').error, 'wrong_type');
  assert.equal(checkFileInput('chart_data', 'report.odt').error, 'opendocument');
  assert.equal(checkFileInput('extract_images', '~$Deck.pptx').error, 'lock_file');
  assert.equal(checkFileInput('extract_images', 'Deck.PPTX'), null);
  for (const result of [checkFileInput('docx_revisions', 'old.doc'), checkFileInput('chart_data', 'notes.txt')]) {
    assert.equal(result.problemWith, 'file');
    assert.ok(result.whatToDo.length > 0, 'every problem says what to do');
  }
});

test('docx_revisions reports who changed what, where, and comment threads', { skip }, async () => {
  const { ok, payload } = await runFileTool('docx_revisions', path.join(fixtureDir, 'revisions.docx'));
  assert.equal(ok, true, JSON.stringify(payload));
  assert.equal(payload.trackChangesOn, true);
  assert.equal(payload.report, undefined, 'no outputDir, so no report');

  const byAuthor = Object.fromEntries(payload.changes.map((c) => [c.author, c]));
  // A deletion immediately followed by an insertion from the same person is one replacement.
  assert.equal(byAuthor.Bob.type, 'replacement');
  assert.equal(byAuthor.Bob.oldText, '$4.2M');
  assert.equal(byAuthor.Bob.newText, '$4.5M');
  assert.equal(byAuthor.Bob.heading, 'Budget');
  assert.match(byAuthor.Bob.context, /\[-\$4\.2M-\]\{\+\$4\.5M\+\}/);
  // Word splits one typed insertion across runs; it comes back as one change spanning both times.
  assert.equal(byAuthor.Alice.type, 'insertion');
  assert.equal(byAuthor.Alice.newText, ' Pending approval.');
  assert.equal(byAuthor.Alice.date, '2026-09-02T09:00:00Z');
  assert.equal(byAuthor.Alice.lastDate, '2026-09-02T09:05:00Z');
  assert.equal(byAuthor.Carol.type, 'formatting');
  assert.match(byAuthor.Carol.detail, /text formatting: b/);
  assert.equal(byAuthor.Dana.type, 'deletion');
  assert.equal(byAuthor.Dana.oldText, '(was 6)');
  assert.deepEqual(byAuthor.Dana.table, { table: 1, row: 2, cell: 2 });
  assert.equal(byAuthor.Dana.heading, 'Staffing');

  const comments = Object.fromEntries(payload.comments.map((c) => [c.id, c]));
  assert.equal(comments['0'].author, 'Erin');
  assert.equal(comments['0'].anchoredText, 'Total cost');
  assert.equal(comments['0'].status, 'answered');
  assert.equal(comments['1'].replyTo, '0');
  assert.equal(comments['2'].status, 'resolved');
  assert.equal(comments['2'].anchoredText, 'Key risk');
  assert.equal(payload.summary.byAuthor.Erin.comments, 2);
});

test('docx_revisions explains that it only reads Word files', { skip }, async () => {
  const { ok, payload } = await runFileTool('docx_revisions', path.join(fixtureDir, 'deck.pptx'));
  assert.equal(ok, false);
  assert.equal(payload.error, 'wrong_type');
});

test('extract_images saves each image once, with placements, alt text and photo metadata', { skip }, async () => {
  const outputDir = path.join(testRoot, 'images-out');
  const { ok, payload, outputFiles } = await runFileTool('extract_images', path.join(fixtureDir, 'revisions.docx'), { outputDir });
  assert.equal(ok, true, JSON.stringify(payload));
  assert.equal(payload.summary.images, 2);
  assert.equal(payload.summary.placements, 3);
  assert.equal(payload.summary.missingAltText, 2);
  assert.equal(payload.summary.withGps, 1);

  const [blue, photo] = payload.images;
  assert.equal(blue.placements.length, 2);
  assert.equal(blue.placements[0].altText, 'Blue status bar');
  assert.equal(blue.placements[0].heading, 'Figures');
  assert.equal(photo.exif.cameraMake, 'TestCam');
  assert.equal(photo.gps.latitude, 38.89);
  assert.equal(photo.gps.longitude, -77.033333);

  const saved = outputFiles.map((f) => path.relative(outputDir, f)).sort();
  assert.deepEqual(
    saved,
    ['revisions-images/001-image1.png', 'revisions-images/002-image2.jpg', 'revisions-images/images.csv', 'revisions-images/report.html'].map((p) => p.split('/').join(path.sep)),
  );
  const manifest = await readFile(path.join(outputDir, 'revisions-images', 'images.csv'), 'utf8');
  assert.equal(manifest.trim().split(/\r?\n/).length, 4, 'header plus one row per placement');
});

test('extract_images locates pictures by slide and by sheet cell', { skip }, async () => {
  const deck = await runFileTool('extract_images', path.join(fixtureDir, 'deck.pptx'), { outputDir: path.join(testRoot, 'deck-out') });
  assert.deepEqual(
    { slide: deck.payload.images[0].placements[0].slide, alt: deck.payload.images[0].placements[0].altText },
    { slide: 1, alt: 'Green box' },
  );
  const book = await runFileTool('extract_images', path.join(fixtureDir, 'workbook.xlsx'), { outputDir: path.join(testRoot, 'book-out') });
  assert.equal(book.payload.images[0].placements[0].sheet, 'Data');
  assert.equal(book.payload.images[0].placements[0].cell, 'E2');
});

test('chart_data flags a chart whose displayed numbers no longer match its workbook', { skip }, async () => {
  const { ok, payload } = await runFileTool('chart_data', path.join(fixtureDir, 'deck.pptx'));
  assert.equal(ok, true, JSON.stringify(payload));
  const chart = payload.charts[0];
  assert.equal(chart.title, 'Quarterly revenue');
  assert.equal(chart.placements[0].slide, 2);
  const series = chart.series[0];
  assert.equal(series.name, 'Revenue');
  assert.deepEqual(series.categories, ['Q1', 'Q2', 'Q3']);
  assert.deepEqual(series.values, [10, 99, 15]);
  assert.equal(series.sourceCheck.status, 'mismatch');
  assert.deepEqual(series.sourceCheck.mismatches, [{ point: 2, chartShows: 99, sourceHas: 12 }]);
  assert.equal(payload.summary.seriesNotMatchingSource, 1);
});

test('chart_data reads source cells when a chart stores no copy of its numbers', { skip }, async () => {
  const { payload } = await runFileTool('chart_data', path.join(fixtureDir, 'workbook.xlsx'));
  const series = payload.charts[0].series[0];
  assert.equal(payload.charts[0].placements[0].cell, 'H2');
  assert.equal(series.name, 'Cases');
  assert.deepEqual(series.categories, ['North', 'South', 'West']);
  assert.deepEqual(series.values, [5, 7, 3]);
  assert.equal(series.sourceCheck.status, 'read_from_source');
});

test('runtime check reports a version and import status for every listed package', { skip }, async () => {
  const info = await describeAnalysisRuntime([
    { name: 'lxml', imports: ['lxml.etree'], usedFor: 'Office XML' },
    { name: 'not-a-real-package-xyz', imports: ['not_a_real_package_xyz'], usedFor: 'testing' },
    { name: 'pillow', imports: ['PIL.Image', 'PIL.NoSuchModule'], usedFor: 'images' },
  ]);
  assert.equal(info.checks.lxml.status, 'ok');
  assert.equal(typeof info.checks.lxml.version, 'string');
  assert.equal(info.checks['not-a-real-package-xyz'].status, 'missing');
  assert.equal(info.checks.pillow.status, 'broken');
  assert.equal(info.checks.pillow.failedImports[0].module, 'PIL.NoSuchModule');
  assert.equal(info.problems.length, 2);
});

// ---------------------------------------------------------------------------
// The analysis server must exit when stopped, even after a sandboxed run.
// sandbox-runtime registers its own SIGTERM/SIGINT listeners on first use,
// which disables Node's default exit-on-signal; the server handles it.
// ---------------------------------------------------------------------------


async function serverAfterSandboxedCall() {
  const { spawn } = await import('node:child_process');
  const child = spawn(process.execPath, [mcpBundlePath], {
    env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: fixtureDir, MARGINALIA_ANALYSIS_PYTHON_PATH: pythonPath },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const exited = new Promise((resolve) => child.on('exit', (code, signal) => resolve({ code, signal })));
  let buffer = '';
  const answered = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('no reply to tools/call')), 60000);
    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      if (buffer.includes('"id":2')) {
        clearTimeout(timer);
        resolve();
      }
    });
  });
  for (const [id, method, params] of [
    [1, 'initialize', {}],
    [2, 'tools/call', { name: 'chart_data', arguments: { inputFile: 'deck.pptx' } }],
  ]) {
    const body = JSON.stringify({ jsonrpc: '2.0', id, method, params });
    child.stdin.write(`Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n${body}`);
  }
  await answered;
  assert.match(buffer, /"seriesNotMatchingSource\\":1/);
  return { child, exited };
}

function withinSeconds(promise, seconds) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error(`still running after ${seconds}s`)), seconds * 1000))]);
}

test('analysis server exits on SIGTERM after a sandboxed tool run', { skip, timeout: 90000 }, async () => {
  const { child, exited } = await serverAfterSandboxedCall();
  child.kill('SIGTERM');
  try {
    await withinSeconds(exited, 5);
  } finally {
    forceKill(child);
  }
});

test('analysis server exits when its client closes stdin', { skip, timeout: 90000 }, async () => {
  const { child, exited } = await serverAfterSandboxedCall();
  child.stdin.end();
  try {
    await withinSeconds(exited, 5);
  } finally {
    forceKill(child);
  }
});

function forceKill(child) {
  try {
    process.kill(child.pid, 'SIGKILL');
  } catch {
    // already exited
  }
}


// ---------------------------------------------------------------------------
// Bad inputs: each must come back as a plain explanation that names the file
// as the problem, never as a crash, a hang, or an empty "success".
// ---------------------------------------------------------------------------

const BAD_INPUTS = [
  ['docx_revisions', 'empty.docx', 'empty_file'],
  ['docx_revisions', 'truncated.docx', 'incomplete_file'],
  ['docx_revisions', 'renamed-pdf.docx', 'wrong_content'],
  ['chart_data', 'web-page.xlsx', 'wrong_content'],
  ['docx_revisions', 'zeros.docx', 'no_data'],
  ['docx_revisions', 'old-format.docx', 'legacy_format'],
  ['docx_revisions', 'password.docx', 'password_protected'],
  ['docx_revisions', 'labelled.docx', 'rights_managed'],
  ['docx_revisions', '~$revisions.docx', 'lock_file'],
  ['docx_revisions', 'folder.docx', 'is_folder'],
  ['docx_revisions', 'does-not-exist.docx', 'not_found'],
  ['docx_revisions', 'opendocument.docx', 'opendocument'],
  ['docx_revisions', 'plain-zip.docx', 'not_office'],
  ['docx_revisions', 'strict.docx', 'strict_format'],
];

for (const [tool, file, expected] of BAD_INPUTS) {
  test(`${tool} explains a bad input: ${file} -> ${expected}`, { skip }, async () => {
    const { ok, payload } = await runFileTool(tool, path.join(fixtureDir, 'bad', file), { outputDir: path.join(testRoot, 'bad-out') });
    assert.equal(ok, false);
    assert.equal(payload.error, expected, JSON.stringify(payload));
    assert.equal(payload.problemWith, 'file');
    assert.ok(payload.message.includes(file), 'the message names the file');
    assert.ok(payload.whatToDo, 'the message says what to do');
  });
}

test('a damaged part is skipped with a warning; the rest of the file is still read', { skip }, async () => {
  const images = await runFileTool('extract_images', path.join(fixtureDir, 'bad', 'damaged-image.docx'), { outputDir: path.join(testRoot, 'damaged-out') });
  assert.equal(images.ok, true, JSON.stringify(images.payload));
  assert.equal(images.payload.summary.images, 1);
  assert.equal(images.payload.summary.unreferencedMedia, 0, 'a damaged image is not reported as unused');
  assert.match(images.payload.warnings[0], /image2\.jpg was skipped/);

  const charts = await runFileTool('chart_data', path.join(fixtureDir, 'bad', 'broken-chart.pptx'));
  assert.equal(charts.ok, true, JSON.stringify(charts.payload));
  assert.deepEqual(charts.payload.charts[0].chartTypes, ['unreadable']);
  assert.match(charts.payload.warnings[0], /chart1\.xml is damaged/);
});

test('documents with nothing to report say so instead of returning a bare empty list', { skip }, async () => {
  const { payload } = await runFileTool('chart_data', path.join(fixtureDir, 'revisions.docx'));
  assert.equal(payload.summary.charts, 0);
  assert.match(payload.notes[0], /No charts were found/);
});

test('extracting images twice into the same folder never mixes old and new files', { skip }, async () => {
  const outputDir = path.join(testRoot, 'twice-out');
  const first = await runFileTool('extract_images', path.join(fixtureDir, 'deck.pptx'), { outputDir });
  const second = await runFileTool('extract_images', path.join(fixtureDir, 'deck.pptx'), { outputDir });
  assert.equal(first.payload.outputFolder, 'deck-images');
  assert.equal(second.payload.outputFolder, 'deck-images-2');
});

test('a script that never finishes is stopped at its time limit, and the next run still works', { skip, timeout: 60000 }, async () => {
  const started = Date.now();
  const stuck = await runAnalysis([], 'while True:\n    pass\n', path.join(testRoot, 'stuck-out'), { timeoutMs: 2000 });
  assert.equal(stuck.timedOut, true);
  assert.equal(stuck.exitCode, 124);
  assert.match(stuck.stderr, /time limit/);
  assert.ok(Date.now() - started < 20000, 'stopped promptly');

  const next = await runAnalysis([], 'print("still working")\n', path.join(testRoot, 'next-out'));
  assert.equal(next.exitCode, 0);
  assert.match(next.stdout, /still working/);
});

test('huge output is cut off instead of flooding the agent', { skip, timeout: 60000 }, async () => {
  const result = await runAnalysis([], 'import sys\nsys.stdout.write("x" * (6 * 1024 * 1024))\n', path.join(testRoot, 'big-out'));
  assert.equal(result.exitCode, 0);
  assert.equal(result.outputTruncated, true);
  assert.ok(result.stdout.length < 5 * 1024 * 1024);
  assert.match(result.stdout, /Output cut off/);
});

test('analysis server refuses a link that points outside the vault', { skip: skip || (process.platform === 'win32' && 'symlinks need admin on Windows'), timeout: 30000 }, async () => {
  const { symlink } = await import('node:fs/promises');
  const { spawn } = await import('node:child_process');
  const outside = path.join(testRoot, 'outside.docx');
  await (await import('node:fs/promises')).copyFile(path.join(fixtureDir, 'revisions.docx'), outside);
  await symlink(outside, path.join(fixtureDir, 'link-to-outside.docx'));
  const child = spawn(process.execPath, [mcpBundlePath], {
    env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: fixtureDir, MARGINALIA_ANALYSIS_PYTHON_PATH: pythonPath },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  try {
    let buffer = '';
    const reply = new Promise((resolve) => {
      child.stdout.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        if (buffer.includes('"id":2')) resolve(buffer);
      });
    });
    const body = JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'docx_revisions', arguments: { inputFile: 'link-to-outside.docx' } } });
    child.stdin.write(`Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n${body}`);
    const text = await reply;
    assert.match(text, /bad_path/);
    assert.match(text, /outside this vault/);
  } finally {
    child.kill('SIGKILL');
  }
});


// ---------------------------------------------------------------------------
// Data, PDF and web page tools, and the report pages every tool can write.
// ---------------------------------------------------------------------------

function check(payload, pattern) {
  return payload.thingsToCheck.find((i) => pattern.test(i.text));
}

test('describe_data finds the planted problems in a messy workbook, with original row numbers', { skip }, async () => {
  const { ok, payload } = await runFileTool('describe_data', path.join(fixtureDir, 'messy.xlsx'));
  assert.equal(ok, true, JSON.stringify(payload));
  assert.equal(payload.rows, 41);
  assert.ok(check(payload, /row 46\) looks like totals/), 'totals row left out');
  assert.ok(check(payload, /'TBD' \(row 11\)/), 'non-number named with its row');
  assert.ok(check(payload, /#DIV\/0!/), 'spreadsheet error cell reported, not hidden as blank');
  assert.ok(check(payload, /2 numbers in Amount are stored as text/));
  assert.ok(check(payload, /could be month\/day or day\/month/));
  assert.ok(check(payload, /exact copy of an earlier row \(for example row 45\)/));
  assert.ok(check(payload, /'North' \/ 'north' \/ 'NORTH'/));
  assert.ok(check(payload, /rows above it look like titles/));
  const cols = Object.fromEntries(payload.columnDetails.map((c) => [c.name, c]));
  assert.equal(cols.Amount.type, 'decimal number');
  assert.deepEqual(cols.Amount.missingAs, { 'N/A': 1 });
  assert.equal(cols.Approved.type, 'yes/no');
  assert.equal(cols.ZIP.type, 'code');
  assert.equal(cols.Score.outlierExamples[0].row, 34);
  assert.equal(payload.charts, undefined, 'plotting arrays are only for the report');
});

const hasParquet = (() => { try { execFileSync(pythonPath, ['-c', 'import pyarrow.parquet'], { stdio: 'pipe' }); return false; } catch { return 'the analysis Python has no pyarrow'; } })();
test('describe_data reads a Parquet file with its stored types and column names', { skip: skip || hasParquet }, async () => {
  const file = path.join(testRoot, 'votes.parquet');
  execFileSync(pythonPath, ['-c', [
    'import datetime, decimal, sys',
    'import pyarrow as pa, pyarrow.parquet as pq',
    'n = 300',
    'table = pa.table({',
    '  "Year": [2026] * n,',
    '  "Date": [datetime.date(2026, 7, 1) + datetime.timedelta(days=i % 150) for i in range(n)],',
    '  "Council Member": ["Member %d" % (i % 10) for i in range(n)],',
    '  "Vote": ["Yea"] * n,',
    '  "Amount": [None if i % 50 == 0 else i * 1.5 for i in range(n)],',
    '  "Fee": [decimal.Decimal("%d.25" % i) for i in range(n)],',
    '  "2024": list(range(n)),',
    '  "Tags": [["a", "b"] for _ in range(n)],',
    '})',
    'pq.write_table(table, sys.argv[1])',
  ].join('\n'), file], { stdio: 'pipe' });
  assert.equal(checkFileInput('describe_data', file), null);
  assert.equal(checkFileInput('docx_revisions', file).error, 'wrong_type');
  const { ok, payload } = await runFileTool('describe_data', file);
  assert.equal(ok, true, JSON.stringify(payload));
  assert.equal(payload.rows, 300);
  assert.match(payload.source.format, /Parquet/);
  assert.deepEqual(payload.columnDetails.map((c) => c.name), ['Year', 'Date', 'Council Member', 'Vote', 'Amount', 'Fee', '2024', 'Tags']);
  const cols = Object.fromEntries(payload.columnDetails.map((c) => [c.name, c]));
  assert.match(cols.Date.type, /date/);
  assert.match(cols.Amount.type, /number/);
  assert.equal(cols.Amount.missing, 6, 'nulls are counted as missing');
  assert.equal(cols.Date.earliest, '2026-07-01');
  assert.equal(cols.Date.latest, '2026-11-27');
  assert.equal(cols.Fee.type, 'decimal number', 'decimals read as numbers');
  assert.equal(cols['2024'].type, 'whole number', 'a column named 2024 is still a column name');
});

test('a text file named .parquet is explained, not read as data', { skip }, async () => {
  const file = path.join(testRoot, 'fake.parquet');
  await writeFile(file, 'a,b\n1,2\n');
  const { ok, payload } = await runFileTool('describe_data', file);
  assert.equal(ok, false);
  assert.equal(payload.error, 'wrong_content');
});

test('describe_data reads a semicolon CSV in a legacy encoding and flags the ragged row', { skip }, async () => {
  const { payload } = await runFileTool('describe_data', path.join(fixtureDir, 'messy.csv'));
  assert.match(payload.source.format, /semicolon/);
  assert.deepEqual(payload.columnDetails.map((c) => c.name).slice(0, 3), ['Name', 'Amount', 'When']);
  assert.ok(payload.columnDetails[0].examples.includes('Café Lumière'));
  assert.ok(payload.thingsToCheck.some((i) => /more values than most rows/.test(i.text)));
});

test('describe_data with an output folder writes a report page and summary workbook', { skip }, async () => {
  const outputDir = path.join(testRoot, 'profile-out');
  const { ok, payload, reportPath, outputFiles } = await runFileTool('describe_data', path.join(fixtureDir, 'messy.xlsx'), { outputDir });
  assert.equal(ok, true, JSON.stringify(payload));
  assert.equal(path.relative(outputDir, reportPath), path.join('messy-profile', 'report.html'));
  assert.ok(outputFiles.some((f) => f.endsWith('summary.xlsx')));
  const html = await readFile(reportPath, 'utf8');
  assert.match(html, /<title>8 things to check before using messy\.xlsx<\/title>/);
  assert.match(html, /data-theme/);
  // d3 is inlined (its licence header mentions d3js.org, so check for loads, not mentions).
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href=["']https?:/i, 'nothing is fetched from the network');
});

test('Read Only mode returns results but saves nothing', { skip }, async () => {
  const outputDir = path.join(testRoot, 'readonly-out');
  const { ok, payload, reportPath } = await runFileTool('describe_data', path.join(fixtureDir, 'messy.csv'), { outputDir, readOnly: true });
  assert.equal(ok, true);
  assert.equal(reportPath, undefined);
  assert.match(payload.notes[0], /Read Only mode/);
  await assert.rejects(stat(outputDir));
  const blocked = await runFileTool('pdf_pages', path.join(fixtureDir, 'reviewed.pdf'), { outputDir, readOnly: true });
  assert.equal(blocked.payload.error, 'read_only');
});

test('report pages escape file content instead of running it', { skip }, async () => {
  const csv = path.join(testRoot, 'hostile.csv');
  await writeFile(csv, 'Name,<img src=x onerror=alert(1)>\n"<script>alert(2)</script>",1\nB,2\nC,3\n');
  const { reportPath } = await runFileTool('describe_data', csv, { outputDir: path.join(testRoot, 'hostile-out') });
  const html = await readFile(reportPath, 'utf8');
  assert.doesNotMatch(html, /<img src=x onerror/);
  assert.doesNotMatch(html, /<script>alert\(2\)/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('pdf_tables saves the ruled table and points scanned pages to pdf_pages', { skip }, async () => {
  const outputDir = path.join(testRoot, 'pdf-out');
  const { ok, payload, outputFiles } = await runFileTool('pdf_tables', path.join(fixtureDir, 'reviewed.pdf'), { outputDir });
  assert.equal(ok, true, JSON.stringify(payload));
  assert.equal(payload.summary.tables, 1);
  assert.deepEqual(payload.tables[0].preview, [['Region', 'Cases', 'Change'], ['North', '120', '+4%'], ['South', '95', '-2%'], ['West', '143', '+11%']]);
  assert.equal(payload.tables[0].confidence, 'high');
  assert.deepEqual(payload.scannedPages, [2]);
  assert.match(payload.notes[0], /marginalia_pdf_pages/);
  assert.ok(outputFiles.some((f) => f.endsWith('page-001-table-1.csv')));
  assert.ok(outputFiles.some((f) => f.endsWith('tables.xlsx')));
});

test('pdf_pages renders pages and says which have no text', { skip }, async () => {
  const { ok, payload, outputFiles } = await runFileTool('pdf_pages', path.join(fixtureDir, 'reviewed.pdf'), { outputDir: path.join(testRoot, 'pages-out'), args: { dpi: 60 } });
  assert.equal(ok, true, JSON.stringify(payload));
  assert.deepEqual(payload.images.map((i) => [i.page, i.hasText]), [[1, true], [2, false]]);
  assert.equal(outputFiles.filter((f) => f.endsWith('.png')).length, 2);
});

test('pdf_review attributes comments and reads the highlighted text', { skip }, async () => {
  const { ok, payload } = await runFileTool('pdf_review', path.join(fixtureDir, 'reviewed.pdf'));
  assert.equal(ok, true, JSON.stringify(payload));
  assert.deepEqual(payload.summary.byAuthor, { Erin: 1, Frank: 1 });
  const highlight = payload.comments.find((c) => c.type === 'highlight');
  assert.equal(highlight.author, 'Frank');
  assert.equal(highlight.markedText, 'Cases rose in the West while the South fell.');
  assert.equal(payload.properties.author, 'Data team');
});

test('password-protected PDFs are explained, by every PDF tool', { skip }, async () => {
  for (const tool of ['pdf_review', 'pdf_pages']) {
    const { ok, payload } = await runFileTool(tool, path.join(fixtureDir, 'protected.pdf'), { outputDir: path.join(testRoot, 'prot-out') });
    assert.equal(ok, false);
    assert.equal(payload.error, 'password_protected', tool);
    assert.equal(payload.problemWith, 'file');
  }
});

test('html_page reads saved pages and single-file .mhtml saves alike', { skip }, async () => {
  for (const file of ['article.html', 'article.mhtml']) {
    const { ok, payload } = await runFileTool('html_page', path.join(fixtureDir, file));
    assert.equal(ok, true, JSON.stringify(payload));
    assert.equal(payload.page.author, 'Dana Reyes');
    assert.equal(payload.page.published, '2026-08-14T09:30:00Z');
    assert.equal(payload.page.address, 'https://example.org/news/water-report');
    assert.match(payload.text, /^# Reservoirs fall for a third year/);
    assert.match(payload.text, /North \| 41%/);
    assert.doesNotMatch(payload.text, /Subscribe|Copyright|tracking/, 'menus, footers and scripts are dropped');
    assert.equal(payload.summary.imagesWithoutAltText, 1);
  }
});

test('files whose content does not match the tool are explained, per file family', { skip }, async () => {
  const fakePdf = path.join(testRoot, 'not-really.pdf');
  await copyFile(path.join(fixtureDir, 'revisions.docx'), fakePdf);
  const xlsxAsCsv = path.join(testRoot, 'export.csv');
  await copyFile(path.join(fixtureDir, 'messy.xlsx'), xlsxAsCsv);
  const pdfAsHtml = path.join(testRoot, 'page.html');
  await copyFile(path.join(fixtureDir, 'reviewed.pdf'), pdfAsHtml);
  const emptyCsv = path.join(testRoot, 'empty.csv');
  await writeFile(emptyCsv, '');
  for (const [tool, file, code] of [
    ['pdf_review', fakePdf, 'wrong_content'],
    ['describe_data', xlsxAsCsv, 'wrong_content'],
    ['html_page', pdfAsHtml, 'wrong_content'],
    ['describe_data', emptyCsv, 'empty_file'],
  ]) {
    const { ok, payload } = await runFileTool(tool, file, { outputDir: path.join(testRoot, 'mismatch-out') });
    assert.equal(ok, false);
    assert.equal(payload.error, code, `${tool} ${path.basename(file)}: ${JSON.stringify(payload)}`);
  }
});

test('every tool writes a report page when given an output folder', { skip, timeout: 120000 }, async () => {
  const outputDir = path.join(testRoot, 'all-reports');
  for (const [tool, file] of [
    ['describe_data', 'messy.xlsx'],
    ['docx_revisions', 'revisions.docx'],
    ['extract_images', 'revisions.docx'],
    ['chart_data', 'deck.pptx'],
    ['pdf_tables', 'reviewed.pdf'],
    ['pdf_pages', 'reviewed.pdf'],
    ['pdf_review', 'reviewed.pdf'],
    ['html_page', 'article.mhtml'],
  ]) {
    const { ok, reportPath, payload } = await runFileTool(tool, path.join(fixtureDir, file), { outputDir });
    assert.equal(ok, true, `${tool}: ${JSON.stringify(payload)}`);
    const html = await readFile(reportPath, 'utf8');
    assert.match(html, /^<!doctype html>/);
    assert.match(html, /Source: /);
  }
  assert.equal((await readdir(outputDir)).length, 8);
});

test('charts drawn with matplotlib in the sandbox use the edition sans font', { skip, timeout: 120000 }, async () => {
  const script = [
    'import matplotlib',
    'matplotlib.use("Agg")',
    'import matplotlib.pyplot as plt',
    'from matplotlib import font_manager, rcParams',
    'fig, ax = plt.subplots()',
    'ax.set_title("Cases by region")',
    'fig.savefig("output/chart.png")',
    'used = font_manager.findfont(font_manager.FontProperties(family=rcParams["font.sans-serif"][0]))',
    'print(rcParams["font.sans-serif"][0] + "|" + used)',
  ].join('\n');
  const result = await runAnalysis([], script, path.join(testRoot, 'font-out'));
  assert.equal(result.exitCode, 0, result.stderr);
  const [family, file] = result.stdout.trim().split('|');
  assert.match(family, /Geist|Anthropic Sans/);
  assert.match(file, /MarginaliaSans\.ttf$/);
});

// 2026-12-18: every run rebuilt matplotlib's font list in a fresh folder (50 s sandboxed,
// over 3 min unsandboxed), so a nine-row chart outlasted the agent's wait. The list is now
// kept between runs; the chart font must still be the edition's.
test('matplotlib builds its font list once, not in every run, and charts keep the edition font', { skip, timeout: 400000 }, async () => {
  const previous = process.env.TMPDIR;
  process.env.TMPDIR = await mkdtemp(path.join(testRoot, 'font-cache-'));
  const script = [
    'import matplotlib',
    'matplotlib.use("Agg")',
    'import matplotlib.pyplot as plt',
    'from matplotlib import font_manager, rcParams',
    'fig, ax = plt.subplots()',
    'ax.bar(["2017", "2026"], [84.61, 81.18])',
    'fig.savefig("output/chart.png")',
    'print(font_manager.findfont(font_manager.FontProperties(family=rcParams["font.sans-serif"][0])))',
  ].join('\n');
  try {
    const first = await runAnalysis([], script, path.join(testRoot, 'font-cache-1'));
    assert.equal(first.exitCode, 0, first.stderr);
    const cache = fontCacheDir(pythonPath);
    const kept = (await readdir(cache)).filter((name) => /^fontlist-v\d+\.json$/.test(name));
    assert.equal(kept.length, 1, `kept: ${kept}`);
    const second = await runAnalysis([], script, path.join(testRoot, 'font-cache-2'));
    assert.equal(second.exitCode, 0, second.stderr);
    assert.doesNotMatch(second.stderr, /building the font cache/);
    assert.match(second.stdout.trim(), /MarginaliaSans\.ttf$/);
    // A damaged list is rebuilt by matplotlib and replaced, never kept.
    await writeFile(path.join(cache, kept[0]), '{not json');
    const third = await runAnalysis([], script, path.join(testRoot, 'font-cache-3'));
    assert.equal(third.exitCode, 0, third.stderr);
    assert.equal(JSON.parse(await readFile(path.join(cache, kept[0]), 'utf8')).__class__, 'FontManager');
  } finally {
    if (previous === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = previous;
  }
});

test('only a real matplotlib font list is kept, without fonts from the run\'s own folder', () => {
  const scratch = path.join(testRoot, 'scratch-run');
  const list = (ttflist) => JSON.stringify({ __class__: 'FontManager', _version: 390, ttflist, afmlist: [{ __class__: 'FontEntry', fname: path.join(scratch, 'x.afm') }] });
  const kept = JSON.parse(fontListToKeep(list([
    { __class__: 'FontEntry', fname: 'fonts/ttf/DejaVuSans.ttf' },
    { __class__: 'FontEntry', fname: '/System/Library/Fonts/Helvetica.ttc' },
    { __class__: 'FontEntry', fname: path.join(scratch, '.marginalia', 'MarginaliaSans.ttf') },
  ]), scratch));
  assert.deepEqual(kept.ttflist.map((f) => f.fname), ['fonts/ttf/DejaVuSans.ttf', '/System/Library/Fonts/Helvetica.ttc']);
  assert.deepEqual(kept.afmlist, []);
  assert.equal(fontListToKeep('{not json', scratch), null);
  assert.equal(fontListToKeep('[]', scratch), null);
  assert.equal(fontListToKeep(JSON.stringify({ __class__: 'Other', ttflist: [{ fname: 'a.ttf' }] }), scratch), null);
  assert.equal(fontListToKeep(list([]), scratch), null);
  assert.equal(fontListToKeep(list([{ fname: path.join(scratch, 'only.ttf') }]), scratch), null);
});

// Tiny, missing, extreme and multilingual inputs must still produce useful reports.
test('edge-case gauntlet produces reports for every file family', { skip, timeout: 180000 }, async () => {
  const edge = path.join(fixtureDir, 'edge');
  const cases = (await readdir(edge)).filter(name => name.endsWith('.csv')).map(name => ['describe_data', name]);
  cases.push(['docx_revisions', 'plain.docx'], ['chart_data', 'edge-charts.pptx'], ['pdf_tables', 'memo.pdf'], ['pdf_review', 'memo.pdf'], ['html_page', 'bare.html']);
  for (const [tool, file] of cases) {
    const result = await runFileTool(tool, path.join(edge, file), { outputDir: path.join(testRoot, 'edge-out') });
    if (file === 'header-only.csv') {
      assert.equal(result.ok, false);
      assert.equal(result.payload.error, 'empty_data');
      assert.match(result.payload.message, /header row but no data rows/);
      continue;
    }
    assert.equal(result.ok, true, `${tool} ${file}: ${JSON.stringify(result.payload)}`);
    assert.ok(result.reportPath, `${tool} ${file} has a report`);
    const html = await readFile(result.reportPath, 'utf8');
    assert.match(html, /^<!doctype html>/);
    assert.match(html, /Source: /);
    const visibleHtml = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
    assert.doesNotMatch(visibleHtml, /\b(?:NaN|Infinity)\b/, `${tool} ${file} has finite displayed values`);
  }
});

const hasDataLibs = (() => { try { execFileSync(pythonPath, ['-c', 'import pyarrow, pyreadstat, h5py, xarray, fastavro, zstandard, python_calamine, tables'], { stdio: 'pipe' }); return false; } catch { return 'the analysis Python lacks the data-format libraries'; } })();
test('describe_data reads the data formats statistics and analysis tools write', { skip: skip || hasDataLibs }, async () => {
  const dir = path.join(testRoot, 'formats');
  await mkdir(dir, { recursive: true });
  execFileSync(pythonPath, ['-c', [
    'import sys, os, json, gzip, bz2, lzma, zipfile, numpy as np, pandas as pd',
    'out = sys.argv[1]',
    'df = pd.DataFrame({"id": range(1, 41), "group": ["a", "b", "c", "d"] * 10, "score": [i * 1.5 for i in range(40)]})',
    'df.to_feather(os.path.join(out, "t.feather"))',
    'import pyarrow as pa, pyarrow.orc as orc, pyarrow.feather as ft',
    'orc.write_table(pa.Table.from_pandas(df), os.path.join(out, "t.orc"))',
    'df.to_stata(os.path.join(out, "t.dta"), write_index=False)',
    'import pyreadstat; pyreadstat.write_sav(df, os.path.join(out, "t.sav"))',
    'df.to_json(os.path.join(out, "t.json"), orient="records")',
    'df.to_json(os.path.join(out, "t.jsonl"), orient="records", lines=True)',
    'json.dump({"meta": {"n": 40}, "data": df.to_dict("records")}, open(os.path.join(out, "wrapped.json"), "w"))',
    'df.to_xml(os.path.join(out, "t.xml"), index=False)',
    'df.to_hdf(os.path.join(out, "t.h5"), key="d", mode="w")',
    'df.set_index("id").to_xarray().to_netcdf(os.path.join(out, "t.nc"))',
    'import fastavro; fastavro.writer(open(os.path.join(out, "t.avro"), "wb"), {"type": "record", "name": "r", "fields": [{"name": "id", "type": "long"}, {"name": "group", "type": "string"}, {"name": "score", "type": "double"}]}, df.to_dict("records"))',
    'csv = df.to_csv(index=False).encode()',
    'gzip.open(os.path.join(out, "t.csv.gz"), "wb").write(csv)',
    'bz2.open(os.path.join(out, "t.csv.bz2"), "wb").write(csv)',
    'lzma.open(os.path.join(out, "t.csv.xz"), "wb").write(csv)',
    'import zstandard; open(os.path.join(out, "t.csv.zst"), "wb").write(zstandard.ZstdCompressor().compress(csv))',
    'zipfile.ZipFile(os.path.join(out, "t.csv.zip"), "w").writestr("data.csv", csv)',
    'with pd.ExcelWriter(os.path.join(out, "t.ods"), engine="odf") as w: df.to_excel(w, index=False)',
  ].join('\n'), dir], { stdio: 'pipe' });
  for (const file of (await readdir(dir)).sort()) {
    const full = path.join(dir, file);
    assert.equal(checkFileInput('describe_data', full), null, file);
    const { ok, payload } = await runFileTool('describe_data', full);
    assert.equal(ok, true, `${file}: ${JSON.stringify(payload)}`);
    assert.equal(payload.rows, 40, file);
    const names = payload.columnDetails.map((c) => c.name);
    assert.ok(['id', 'group', 'score'].every((n) => names.includes(n)) || file === 'wrapped.json', `${file}: ${names}`);
  }
});

test('describe_data names a damaged data file instead of failing silently', { skip: skip || hasDataLibs }, async () => {
  const file = path.join(testRoot, 'broken.sav');
  await writeFile(file, 'this is not an spss file');
  const { ok, payload } = await runFileTool('describe_data', file);
  assert.equal(ok, false);
  assert.equal(payload.error, 'damaged_file');
  assert.match(payload.message, /broken\.sav/);
});
