import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, copyFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import { existsSync } from 'node:fs';

const bundlePath = path.resolve('.analysisRuntimeDescriptor.test.cjs');

await esbuild.build({
  entryPoints: [path.resolve('src/agent/analysisRuntimeDescriptor.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: bundlePath,
});

const require = createRequire(import.meta.url);
const {
  describeDeterministicAnalysis,
  deterministicAnalysisGuidance,
  localAnalysisPythonPath,
} = require(bundlePath);

test.after(async () => {
  await rm(bundlePath, { force: true });
});

const hasBundledPython = existsSync(localAnalysisPythonPath(process.cwd()));

test('deterministic analysis descriptor reports exact local runtime paths and packages', { skip: !hasBundledPython && 'requires the optional bundled Python runtime' }, () => {
  const pluginDir = process.cwd();
  const descriptor = describeDeterministicAnalysis(pluginDir);

  assert.equal(descriptor.mcpServerPath, path.join(pluginDir, 'marginalia-analysis-mcp.cjs'));
  assert.equal(descriptor.mcpServerInstalled, true);
  assert.equal(descriptor.runtimeAvailable, true);
  assert.equal(descriptor.pythonPath, localAnalysisPythonPath(pluginDir));
  assert.equal(descriptor.pythonInstalled, true);
  assert.match(descriptor.pythonVersion, /^3\./);
  assert.equal(typeof descriptor.packages.pandas, 'string');
  assert.equal(typeof descriptor.packages.numpy, 'string');
  assert.equal(typeof descriptor.packages.openpyxl, 'string');
  assert.equal(typeof descriptor.packages.xlsxwriter, 'string');
  assert.equal(typeof descriptor.packages.xlrd, 'string');
  assert.equal(typeof descriptor.packages.pyxlsb, 'string');
  assert.equal(typeof descriptor.packages.networkx, 'string');
  assert.equal(typeof descriptor.packages.statsmodels, 'string');
  assert.equal(typeof descriptor.packages.scipy, 'string');
  assert.equal(typeof descriptor.packages['python-docx'], 'string');
  assert.equal(typeof descriptor.packages['python-pptx'], 'string');

  const guidance = deterministicAnalysisGuidance(descriptor);
  assert.match(guidance, /marginalia_analysis_runtime_info/);
  assert.match(guidance, /marginalia_analyze_data/);
  assert.match(guidance, /marginalia_run_python/);
  assert.match(guidance, /scratch-only writes/);
  assert.ok(guidance.includes(descriptor.pythonPath));
});

test('deterministic analysis guidance is a non-registration notice when runtime is unavailable', async () => {
  const pluginDir = await mkdtemp(path.join(tmpdir(), 'marginalia-no-analysis-runtime-'));
  try {
    const descriptor = describeDeterministicAnalysis(pluginDir);
    assert.equal(descriptor.mcpServerInstalled, false);
    assert.equal(descriptor.runtimeAvailable, false);

    const guidance = deterministicAnalysisGuidance(descriptor);
    assert.match(guidance, /\(Python or R\) is not available/);
    assert.doesNotMatch(guidance, /^- Tools:/m);
    // No server bundle here, so nothing is registered; the learned facts still reach the prompt.
    assert.match(guidance, /no Marginalia tools are registered/);
  } finally {
    await rm(pluginDir, { recursive: true, force: true });
  }
});

test('data report guidance exposes visual artifacts and separates profiles from question-specific analysis', () => {
  const guidance = deterministicAnalysisGuidance({ ...describeDeterministicAnalysis(process.cwd()), runtimeAvailable: true });
  assert.match(guidance, /File tools:.*`marginalia_make_report`/);
  assert.match(guidance, /pass `outputDir`.*`Reports`/);
  assert.match(guidance, /distributions.*summary.xlsx/);
  assert.match(guidance, /compute the relevant aggregates or comparisons with `marginalia_run_python`/);
  assert.match(guidance, /Link the question-specific report as the main artifact/);
  assert.match(guidance, /Do not substitute a conformance\/inquiry\/execution findings report/);
});

test('auto/review prompt does not turn a generic report request into a review', async () => {
  const source = await readFile('src/view.ts', 'utf8');
  const start = source.indexOf('function buildFindingsBlockGuidance(');
  const end = source.indexOf('\n}\n', start) + 2;
  const compiled = await esbuild.transform(source.slice(start, end) + '\nexports.guidance = buildFindingsBlockGuidance;', { loader: 'ts', format: 'cjs' });
  const module = { exports: {} };
  new Function('exports', 'externalSearchConnector', compiled.code)(module.exports, { configured: false });
  for (const proficiency of ['developing', 'capable', 'expert']) {
    const guidance = module.exports.guidance(proficiency);
    assert.match(guidance, /apply the findings instructions below only to an actual review or challenge request/);
    assert.match(guidance, /do not start a review solely to show a report/);
    assert.doesNotMatch(guidance, /run one now instead of showing anything/);
    assert.match(guidance, /Emit findings as a single fenced/);
  }
});

test('analysis-runtime.yaml overrides the bundled Python path when it points at a real interpreter', { skip: !hasBundledPython && 'requires the optional bundled Python runtime' }, async () => {
  const bundledPluginDir = process.cwd();
  const bundledPython = localAnalysisPythonPath(bundledPluginDir);
  const pluginDir = await mkdtemp(path.join(tmpdir(), 'marginalia-manifest-runtime-'));
  try {
    await copyFile(path.join(bundledPluginDir, 'marginalia-analysis-mcp.cjs'), path.join(pluginDir, 'marginalia-analysis-mcp.cjs'));
    await writeFile(path.join(pluginDir, 'analysis-runtime.yaml'), `schema: 1\npython_executable: ${bundledPython}\n`, 'utf8');

    const descriptor = describeDeterministicAnalysis(pluginDir);
    assert.equal(descriptor.pythonPath, bundledPython);
    assert.equal(descriptor.pythonSource, 'manifest');
    assert.equal(descriptor.manifestError, null);
    assert.equal(descriptor.runtimeAvailable, true);
    assert.equal(typeof descriptor.packages.pandas, 'string');

    const guidance = deterministicAnalysisGuidance(descriptor);
    assert.match(guidance, /hand-registered via analysis-runtime\.yaml/);
  } finally {
    await rm(pluginDir, { recursive: true, force: true });
  }
});

test('analysis-runtime.yaml pointing at a missing interpreter falls back to the bundled path and reports why', async () => {
  const bundledPluginDir = process.cwd();
  const pluginDir = await mkdtemp(path.join(tmpdir(), 'marginalia-manifest-missing-'));
  try {
    await copyFile(path.join(bundledPluginDir, 'marginalia-analysis-mcp.cjs'), path.join(pluginDir, 'marginalia-analysis-mcp.cjs'));
    await writeFile(path.join(pluginDir, 'analysis-runtime.yaml'), 'python_executable: /nonexistent/python\n', 'utf8');

    const descriptor = describeDeterministicAnalysis(pluginDir);
    assert.equal(descriptor.pythonSource, 'bundled');
    assert.match(descriptor.manifestError, /does not exist/);
    // No bundled .marginalia-python in this fresh temp dir, so it's correctly unavailable, not silently pointed at the bad path.
    assert.equal(descriptor.runtimeAvailable, false);

    const guidance = deterministicAnalysisGuidance(descriptor);
    assert.match(guidance, /Note: .*does not exist.*ignored/);
  } finally {
    await rm(pluginDir, { recursive: true, force: true });
  }
});

test('a malformed analysis-runtime.yaml (no python_executable key) is reported, not thrown', async () => {
  const bundledPluginDir = process.cwd();
  const pluginDir = await mkdtemp(path.join(tmpdir(), 'marginalia-manifest-malformed-'));
  try {
    await copyFile(path.join(bundledPluginDir, 'marginalia-analysis-mcp.cjs'), path.join(pluginDir, 'marginalia-analysis-mcp.cjs'));
    await writeFile(path.join(pluginDir, 'analysis-runtime.yaml'), 'not: valid: [\n', 'utf8');

    const descriptor = describeDeterministicAnalysis(pluginDir);
    assert.equal(descriptor.pythonSource, 'bundled');
    assert.match(descriptor.manifestError, /Nested mappings|no "python_executable" key/);
  } finally {
    await rm(pluginDir, { recursive: true, force: true });
  }
});
