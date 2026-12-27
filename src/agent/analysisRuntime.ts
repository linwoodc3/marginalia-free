import { spawn, spawnSync } from 'child_process';
import { createHash } from 'crypto';
import { existsSync, realpathSync, promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { SandboxManager, type SandboxRuntimeConfig } from '@anthropic-ai/sandbox-runtime';
import { sandboxRipgrepConfig } from './rgCompat';
import { augmentedPath, isolatedPythonEnv, requiresShellToSpawn } from './runtimeDetector';
import analysisPackages from './analysisPackages.json';
import { windowsSandboxConfig } from './windowsSandbox';
import { osAccessHint } from './readGrants';
import { commitDatabases, stageDatabases, type DatabaseCommit } from './vaultDatabase';
import { resolveRRuntime } from './rRuntimeProbe';
export { configureRRuntimeForTests, describeRRuntime } from './rRuntimeProbe';

export interface AnalysisPackageSpec {
  name: string;
  imports: string[];
  usedFor: string;
}

export const ANALYSIS_PACKAGES: AnalysisPackageSpec[] = analysisPackages.packages;

export const BUNDLED_PYTHON_PATH_ENV = 'MARGINALIA_BUNDLED_PYTHON_PATH';
export const BUNDLED_PYTHON_READ_PATHS_ENV = 'MARGINALIA_BUNDLED_PYTHON_READ_PATHS';
export const ANALYSIS_PYTHON_PATH_ENV = 'MARGINALIA_ANALYSIS_PYTHON_PATH';
export const ANALYSIS_PYTHON_READ_PATHS_ENV = 'MARGINALIA_ANALYSIS_PYTHON_READ_PATHS';

export interface AnalysisResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  outputFiles: string[];
  /** Set when the run was stopped for exceeding its time limit. */
  timedOut?: boolean;
  /** Set when stdout or stderr passed MAX_CAPTURED_BYTES and the rest was dropped. */
  outputTruncated?: boolean;
  /** What happened to each writable database the run was given. */
  databases?: DatabaseCommit[];
}

export interface AnalysisRunOptions {
  /** Stop the run (and everything it started) after this long. Default DEFAULT_ANALYSIS_TIMEOUT_MS. */
  timeoutMs?: number;
  /** SQLite files the script may change. Copied in by basename; committed back only after exit 0 and only if unchanged meanwhile. */
  databases?: string[];
  /** Vault root, for the relative paths reported in `databases`. */
  workspaceRoot?: string;
  /** Why an output may not be written at its destination (protectedPaths.ts); such outputs are skipped. */
  refuseWrite?: (target: string) => string | null;
}

/** Thrown when the sandbox itself cannot start — a setup problem, not a script or file problem. */
export class AnalysisSandboxUnavailableError extends Error {}

export const DEFAULT_ANALYSIS_TIMEOUT_MS = 10 * 60 * 1000;
// Enough for any real result; more than this would flood the agent's context
// (and the MCP message) without telling it anything more.
const MAX_CAPTURED_BYTES = 4 * 1024 * 1024;

export interface TableProfileColumn {
  name: string;
  dtype: string;
  nullCount: number;
}

export interface TableProfile {
  rowCount: number;
  columnCount: number;
  columns: TableProfileColumn[];
}

export interface PackageCheck {
  /** Installed version, or null when the package is not installed. Reported, never enforced. */
  version: string | null;
  /** ok: every listed module imports. broken: installed but a module failed to import. missing: not installed. */
  status: 'ok' | 'broken' | 'missing' | 'unchecked';
  failedImports: { module: string; error: string }[];
  usedFor: string;
}

export interface AnalysisRuntimeInfo {
  executablePath: string;
  pythonVersion: string | null;
  readPaths: string[];
  /** Version per package (kept for callers that only want versions). */
  packages: Record<string, string | null>;
  /** Version plus an import of each module Marginalia's tools use. */
  checks: Record<string, PackageCheck>;
  problems: string[];
}

interface AnalysisRuntimeConfig {
  pythonExecutablePath: string;
  pythonReadPaths: string[];
}

interface PythonRuntime {
  executablePath: string;
  readPaths: string[];
}

type AnalysisLanguage = 'python' | 'r';

let runtimeConfig: AnalysisRuntimeConfig = {
  // Prefer the future bundled python-build-standalone interpreter when present,
  // but fall back to a user-selected/local/conda Python so analysis works today.
  pythonExecutablePath: process.env[BUNDLED_PYTHON_PATH_ENV] ?? process.env[ANALYSIS_PYTHON_PATH_ENV] ?? '',
  pythonReadPaths: process.env.MARGINALIA_RESEARCH_ISOLATED === '1' ? [] : [
    ...envPathList(BUNDLED_PYTHON_READ_PATHS_ENV),
    ...envPathList(ANALYSIS_PYTHON_READ_PATHS_ENV),
  ],
};

function envPathList(name: string): string[] {
  return (process.env[name] ?? '')
    .split(path.delimiter)
    .map((p) => p.trim())
    .filter(Boolean);
}

let sandboxQueue = Promise.resolve();

export function configureAnalysisRuntimeForTests(config: Partial<AnalysisRuntimeConfig>): void {
  runtimeConfig = {
    pythonExecutablePath: config.pythonExecutablePath ?? runtimeConfig.pythonExecutablePath,
    pythonReadPaths: config.pythonReadPaths ?? runtimeConfig.pythonReadPaths,
  };
}

export async function runAnalysis(
  inputFiles: string[],
  script: string,
  outputDir: string,
  options: AnalysisRunOptions = {},
): Promise<AnalysisResult> {
  return runLanguageAnalysis('python', inputFiles, script, outputDir, options);
}

export async function runRAnalysis(
  inputFiles: string[], script: string, outputDir: string, options: AnalysisRunOptions = {},
): Promise<AnalysisResult> {
  return runLanguageAnalysis('r', inputFiles, script, outputDir, options);
}

async function runLanguageAnalysis(
  language: AnalysisLanguage, inputFiles: string[], script: string, outputDir: string, options: AnalysisRunOptions,
): Promise<AnalysisResult> {
  // Runs are serialized (one sandbox at a time), so a run that never ends
  // would block every later one — the time limit below is what guarantees
  // the queue keeps moving.
  const previous = sandboxQueue;
  let release!: () => void;
  sandboxQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await runAnalysisExclusive(language, inputFiles, script, outputDir, options.timeoutMs ?? DEFAULT_ANALYSIS_TIMEOUT_MS, options);
  } finally {
    release();
  }
}

async function runAnalysisExclusive(
  language: AnalysisLanguage,
  inputFiles: string[],
  script: string,
  outputDir: string,
  timeoutMs: number,
  options: AnalysisRunOptions = {},
): Promise<AnalysisResult> {
  const runtime = language === 'python' ? await resolvePythonRuntime() : resolveRRuntime();
  const interpreterReadPaths = await existingPaths(runtime.readPaths);
  const scratchDir = await fs.mkdtemp(path.join(os.tmpdir(), 'marginalia-analysis-'));
  const scratchOutputDir = path.join(scratchDir, 'output');

  try {
    await fs.mkdir(scratchOutputDir, { recursive: true });
    const basenames = await copyInputsIntoScratch(inputFiles, scratchDir);
    const stagedDatabases = await stageDatabases(options.databases ?? [], scratchDir, basenames);
    const scriptPath = path.join(scratchDir, language === 'python' ? 'analysis.py' : 'analysis.R');
    await fs.writeFile(scriptPath, script, 'utf8');
    if (language === 'python') {
      await installChartFont(scratchDir);
      await seedFontCache(scratchDir, runtime.executablePath);
    }

    const commandId = `marginalia-analysis-${path.basename(scratchDir)}`;
    const command = language === 'python'
      ? analysisPythonCommand(runtime.executablePath, scriptPath)
      : analysisRCommand(runtime.executablePath, scriptPath);
    let wrappedCommand: { argv: string[]; env: NodeJS.ProcessEnv };
    try {
      const sandboxConfig = buildSandboxConfig(scratchDir, interpreterReadPaths);
      await SandboxManager.initialize(sandboxConfig);
      wrappedCommand = await SandboxManager.wrapWithSandboxArgv(command, process.platform === 'win32' ? 'powershell' : undefined, undefined, undefined, scratchDir, {
        commandId,
        commandText: `marginalia ${path.basename(scriptPath)}`,
      });
      if (process.platform === 'win32') {
        // The broker's environment does not reach the separate sandbox
        // account. Carry only the analysis-specific variables into that
        // child via the SDK's explicit --env overlay, before its separator.
        const separator = wrappedCommand.argv.indexOf('--');
        if (separator < 0) throw new Error('Windows sandbox returned no argument separator.');
        const overlay = Object.entries(analysisEnvironment(scratchDir, language, runtime.executablePath)).filter(([key]) => key.startsWith('PYTHON') || key.startsWith('R_') || key.startsWith('MARGINALIA_') || ['HOME', 'TMPDIR', 'TMP', 'TEMP', 'MPLCONFIGDIR', 'XDG_CACHE_HOME'].includes(key));
        wrappedCommand.argv.splice(separator, 0, ...overlay.flatMap(([key, value]) => ['--env', `${key}=${value}`]));
      }
    } catch (err) {
      throw new AnalysisSandboxUnavailableError(
        `The analysis sandbox could not start on this computer: ${(err as Error).message}. ` +
          'This is a setup problem with the analysis runtime (see docs/RUNTIME_PACKAGING.md), not a problem with the file or script.',
      );
    }
    const childResult = await runWrappedCommand(wrappedCommand, scratchDir, timeoutMs, analysisEnvironment(scratchDir, language, runtime.executablePath));
    if (language === 'python') await keepFontCache(scratchDir, runtime.executablePath);
    let stderr = SandboxManager.annotateStderrWithSandboxFailures(commandId, childResult.stderr);
    if (childResult.timedOut) {
      stderr += `\n[marginalia] Stopped after ${Math.round(timeoutMs / 1000)} seconds (time limit).`;
    }

    let outputFiles: string[] = [];
    let databases: DatabaseCommit[] | undefined;
    if (childResult.exitCode === 0 && !childResult.timedOut) {
      const copied = await copyOutputs(scratchOutputDir, outputDir, options.refuseWrite);
      outputFiles = copied.files;
      for (const skipped of copied.refused) stderr += `\n[marginalia] Not saved: ${skipped.file}. ${skipped.reason}`;
      if (stagedDatabases.length) databases = await commitDatabases(stagedDatabases, options.workspaceRoot ?? path.dirname(outputDir), options.refuseWrite);
    }

    return {
      stdout: childResult.stdout,
      stderr,
      exitCode: childResult.timedOut ? 124 : childResult.exitCode,
      outputFiles,
      ...(childResult.timedOut ? { timedOut: true } : {}),
      ...(childResult.truncated ? { outputTruncated: true } : {}),
      ...(databases ? { databases } : {}),
    };
  } finally {
    await resetSandbox();
    await fs.rm(scratchDir, { recursive: true, force: true });
  }
}

export async function profileTable(inputFile: string): Promise<TableProfile> {
  const result = await runAnalysis([inputFile], PROFILE_TABLE_SCRIPT, '');
  if (result.exitCode !== 0) {
    throw new Error(`Table profiling failed with exit code ${result.exitCode}: ${result.stderr || result.stdout}`);
  }
  const parsed = JSON.parse(result.stdout) as TableProfile;
  if (!Array.isArray(parsed.columns)) {
    throw new Error('Table profiling returned invalid JSON.');
  }
  return parsed;
}

export async function describeAnalysisRuntime(packages: AnalysisPackageSpec[] = ANALYSIS_PACKAGES): Promise<AnalysisRuntimeInfo> {
  const runtime = await resolvePythonRuntime();
  const probe = probePackageImports(runtime.executablePath, packages);
  const problems = Object.entries(probe.checks)
    .filter(([, check]) => check.status !== 'ok')
    .map(([name, check]) =>
      check.status === 'missing'
        ? `${name} is not installed (used for ${check.usedFor})`
        : check.status === 'broken'
          ? `${name} ${check.version} is installed but ${check.failedImports.map((f) => f.module).join(', ')} failed to import`
          : `${name} could not be checked`,
    );
  if (probe.error) problems.unshift(probe.error);
  return {
    executablePath: runtime.executablePath,
    pythonVersion: probe.pythonVersion,
    readPaths: await existingPaths(runtime.readPaths),
    packages: Object.fromEntries(Object.entries(probe.checks).map(([name, check]) => [name, check.version])),
    checks: probe.checks,
    problems,
  };
}

/**
 * Reports each package's installed version and imports every module listed
 * for it in analysisPackages.json, so "installed" means "works" — a wheel
 * built for the wrong platform, or a dependency that's missing, shows up as
 * `broken` with the import error rather than as a version number. Runs the
 * interpreter outside the sandbox (read-only imports of the trusted env);
 * cold imports of scipy/statsmodels/matplotlib can take several seconds,
 * hence the long timeout. Called from the MCP server, not Obsidian's UI thread.
 */
function probePackageImports(
  pythonPath: string,
  packages: AnalysisPackageSpec[],
): { pythonVersion: string | null; checks: Record<string, PackageCheck>; error: string | null } {
  const script = [
    'import importlib, importlib.metadata, json, sys',
    `specs = json.loads(${JSON.stringify(JSON.stringify(packages.map((p) => ({ name: p.name, imports: p.imports }))))})`,
    'out = {}',
    'for spec in specs:',
    '    try:',
    '        version = importlib.metadata.version(spec["name"])',
    '    except importlib.metadata.PackageNotFoundError:',
    '        version = None',
    '    failed = []',
    '    if version is not None:',
    '        for module in spec["imports"]:',
    '            try:',
    '                importlib.import_module(module)',
    '            except Exception as exc:',
    '                failed.append({"module": module, "error": "%s: %s" % (type(exc).__name__, str(exc)[:300])})',
    '    out[spec["name"]] = {"version": version, "failed": failed}',
    'print(json.dumps({"python": sys.version.split()[0], "packages": out}))',
  ].join('\n');

  const unchecked = (): Record<string, PackageCheck> =>
    Object.fromEntries(packages.map((p) => [p.name, { version: null, status: 'unchecked', failedImports: [], usedFor: p.usedFor }]));

  const result = spawnSync(pythonPath, ['-c', script], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 90000,
    // Both PATH and Path — see gitAware.ts's runGit for why. Agg keeps
    // matplotlib.pyplot from looking for a display; MPLCONFIGDIR keeps its
    // font cache out of the user's home folder.
    env: isolatedPythonEnv({ MPLBACKEND: 'Agg', MPLCONFIGDIR: path.join(os.tmpdir(), 'marginalia-mplconfig') }),
    shell: requiresShellToSpawn(pythonPath),
  });
  if (result.error || result.status !== 0) {
    const reason = result.error?.message ?? (result.stderr || '').trim().split(/\r?\n/).slice(-1)[0] ?? `exit ${result.status}`;
    return { pythonVersion: null, checks: unchecked(), error: `Package check could not run: ${reason}` };
  }
  try {
    const parsed = JSON.parse(result.stdout.trim().split(/\r?\n/).pop() ?? '') as {
      python?: string;
      packages?: Record<string, { version: string | null; failed: { module: string; error: string }[] }>;
    };
    const checks: Record<string, PackageCheck> = {};
    for (const spec of packages) {
      const row = parsed.packages?.[spec.name];
      const version = typeof row?.version === 'string' ? row.version : null;
      const failedImports = Array.isArray(row?.failed) ? row.failed : [];
      checks[spec.name] = {
        version,
        status: version === null ? 'missing' : failedImports.length ? 'broken' : 'ok',
        failedImports,
        usedFor: spec.usedFor,
      };
    }
    return { pythonVersion: typeof parsed.python === 'string' ? parsed.python : null, checks, error: null };
  } catch {
    return { pythonVersion: null, checks: unchecked(), error: 'Package check returned output that was not JSON.' };
  }
}

async function resolvePythonRuntime(): Promise<PythonRuntime> {
  const candidates = pythonExecutableCandidates();
  const failures: string[] = [];

  for (const candidate of candidates) {
    const resolved = path.resolve(candidate);
    try {
      const stat = await fs.stat(resolved);
      if (!stat.isFile()) {
        failures.push(`${resolved}: not a file`);
        continue;
      }
    } catch (err) {
      failures.push(`${resolved}: ${(err as Error).message}`);
      continue;
    }

    const probed = probePythonRuntime(resolved);
    if (probed) return probed;
    failures.push(`${resolved}: could not probe interpreter paths`);
  }

  throw new Error(
    'Data tools are not available: Marginalia\'s own Python is not installed. Native reading and writing of PDF, Word, Excel, PowerPoint, images, HTML, movies and SQLite still work without it. ' +
      'Build it with `npm run setup:analysis-python` (docs/ANALYSIS_RUNTIME.md), or register one in analysis-runtime.yaml. ' +
      'Marginalia never uses conda or a Python on PATH. Checked: ' +
      (failures.length ? failures.join('; ') : 'no candidate paths'),
  );
}

// Marginalia's own Python only: the path the plugin passes (from
// analysis-runtime.yaml or <plugin>/.marginalia-python), or the
// .marginalia-python folder next to this server script. Never conda, an
// activated environment, or whatever python3 is on PATH: a different
// interpreter means different package versions and different results, so
// a missing runtime is reported as not available instead.
function pythonExecutableCandidates(): string[] {
  const candidates = [
    runtimeConfig.pythonExecutablePath,
    process.env[BUNDLED_PYTHON_PATH_ENV],
    process.env[ANALYSIS_PYTHON_PATH_ENV],
    ...localMarginaliaPythonCandidates(),
  ].filter((p): p is string => !!p && p.trim().length > 0);

  return [...new Set(candidates)];
}

function localMarginaliaPythonCandidates(): string[] {
  if (!process.argv[1]) return [];
  return [localAnalysisPythonPathFor(path.dirname(process.argv[1]))];
}

function localAnalysisPythonPathFor(pluginDir: string): string {
  return process.platform === 'win32'
    ? path.join(pluginDir, '.marginalia-python', 'python.exe')
    : path.join(pluginDir, '.marginalia-python', 'bin', 'python');
}

function probePythonRuntime(pythonPath: string): PythonRuntime | null {
  const probeScript = [
    'import json, os, site, sys, sysconfig',
    'paths = set()',
    'for key in ("stdlib", "platstdlib", "purelib", "platlib", "include", "scripts", "data"):',
    '    value = sysconfig.get_paths().get(key)',
    '    if value: paths.add(value)',
    'for value in (sys.prefix, sys.base_prefix, os.path.dirname(sys.executable)):',
    '    if value: paths.add(value)',
    'for getter in (site.getsitepackages,):',
    '    try:',
    '        for value in getter(): paths.add(value)',
    '    except Exception:',
    '        pass',
    'print(json.dumps({"executable": sys.executable, "paths": sorted(paths)}))',
  ].join('\n');

  const result = spawnSync(pythonPath, ['-c', probeScript], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 30000,
    // Both PATH and Path — see gitAware.ts's runGit for why.
    env: isolatedPythonEnv(),
    shell: requiresShellToSpawn(pythonPath),
  });
  if (result.error || result.status !== 0) return null;

  try {
    const parsed = JSON.parse(result.stdout.trim()) as { executable?: unknown; paths?: unknown };
    if (typeof parsed.executable !== 'string' || !Array.isArray(parsed.paths)) return null;
    const readPaths = [
      path.dirname(parsed.executable),
      ...runtimeConfig.pythonReadPaths,
      ...parsed.paths.filter((p): p is string => typeof p === 'string'),
    ];
    return {
      executablePath: path.resolve(parsed.executable),
      readPaths: [...new Set(readPaths.map((p) => path.resolve(p)))],
    };
  } catch {
    return null;
  }
}

async function existingPaths(candidates: string[]): Promise<string[]> {
  const existing = await Promise.all(
    candidates.map(async (candidate) => {
      try {
        await fs.access(candidate);
        return candidate;
      } catch {
        return null;
      }
    }),
  );
  return [...new Set(existing.filter((p): p is string => p !== null))];
}

/** Library read grants must never encompass the source vault or private forum. */
export function researchInterpreterPaths(paths: string[], privateRoots: string[]): string[] {
  if (!privateRoots.length) return paths;
  const canonical = (p: string) => existsSync(p) ? realpathSync(p) : path.resolve(p);
  const roots = privateRoots.map(canonical);
  const grants = paths.map(canonical);
  for (const candidate of grants) for (const root of roots) {
    const relative = path.relative(candidate, root);
    if (relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))) throw new Error('Research Python runtime read grant encompasses private research data. Use a dedicated Python environment.');
  }
  return grants;
}

function buildSandboxConfig(scratchDir: string, interpreterReadPaths: string[]): SandboxRuntimeConfig {
  const homeDir = os.homedir();
  const privateRoots: string[] = process.env.MARGINALIA_RESEARCH_ISOLATED === '1' ? (JSON.parse(process.env.MARGINALIA_RESEARCH_PRIVATE_ROOTS ?? '[]') as string[]).map((p) => existsSync(p) ? realpathSync(p) : path.resolve(p)) : [];
  const denyRead = [homeDir, ...privateRoots];
  const allowRead = [scratchDir, ...researchInterpreterPaths(interpreterReadPaths, privateRoots)];

  return {
    ...windowsSandboxConfig(path.dirname(process.argv[1] || process.cwd())),
    // Linux scans for dangerous files with ripgrep; Marginalia answers that itself (rgCompat.ts), so rg is never needed.
    ...(process.argv[1] ? { ripgrep: sandboxRipgrepConfig(process.argv[1]) } : {}),
    network: {
      allowedDomains: [],
      deniedDomains: ['*'],
      strictAllowlist: true,
    },
    filesystem: {
      denyRead,
      allowRead,
      allowWrite: [scratchDir],
      denyWrite: [],
    },
  };
}

/**
 * Charts drawn with matplotlib use Marginalia Sans (the edition's sans font), matching the report
 * pages. The font and a small sitecustomize.py go in a hidden folder of the
 * scratch dir (on PYTHONPATH for the run); the hook only acts when a script
 * imports matplotlib, so other scripts pay nothing. Missing font: skipped.
 */
const CHART_FONT_HOOK = `import os, sys
_FONT = os.environ.get("MARGINALIA_CHART_FONT")

def _use_font(module):
    try:
        from matplotlib import font_manager, rcParams
        font_manager.fontManager.addfont(_FONT)
        name = font_manager.FontProperties(fname=_FONT).get_name()
        rcParams["font.family"] = "sans-serif"
        rcParams["font.sans-serif"] = [name] + [f for f in rcParams["font.sans-serif"] if f != name]
        rcParams["font.size"] = max(rcParams["font.size"], 11)
    except Exception:
        pass

class _MatplotlibFont:
    def find_spec(self, name, path=None, target=None):
        if name != "matplotlib":
            return None
        sys.meta_path.remove(self)
        import importlib.util
        spec = importlib.util.find_spec(name)
        if spec is None or spec.loader is None:
            return spec
        original = spec.loader.exec_module
        def exec_module(module):
            original(module)
            _use_font(module)
        spec.loader.exec_module = exec_module
        return spec

if _FONT and os.path.exists(_FONT):
    sys.meta_path.insert(0, _MatplotlibFont())
`;

function chartFontPath(): string | null {
  const candidates = [
    process.env.MARGINALIA_CHART_FONT_SOURCE,
    typeof __dirname !== 'undefined' ? path.join(__dirname, 'fonts', 'MarginaliaSans.ttf') : '',
    process.argv[1] ? path.join(path.dirname(process.argv[1]), 'fonts', 'MarginaliaSans.ttf') : '',
  ].filter((p): p is string => !!p);
  return candidates.find((p) => existsSync(p)) ?? null;
}

async function installChartFont(scratchDir: string): Promise<void> {
  const font = chartFontPath();
  if (!font) return;
  const dir = path.join(scratchDir, '.marginalia');
  try {
    await fs.mkdir(dir, { recursive: true });
    await fs.copyFile(font, path.join(dir, 'MarginaliaSans.ttf'));
    await fs.writeFile(path.join(dir, 'sitecustomize.py'), CHART_FONT_HOOK, 'utf8');
  } catch {
    // Charts fall back to matplotlib's own font; nothing else depends on this.
  }
}

/**
 * matplotlib's font list, kept between runs. Each run has its own empty MPLCONFIGDIR (so a
 * script can't leave anything behind for the next), and matplotlib rebuilt its font list in
 * every one: 50 seconds sandboxed, over three minutes unsandboxed, for a chart that then took
 * ten (seen 2026-12-18; the agent gave up waiting). The list is seeded into each run and
 * saved back after one that built it. It names font files only; a damaged or foreign list is
 * not kept, and one that no longer matches is simply rebuilt by matplotlib.
 */
const FONT_LIST = /^fontlist-v\d+\.json$/;
const MAX_FONT_LIST_BYTES = 20 * 1024 * 1024;

export function fontCacheDir(executablePath: string): string {
  const uid = typeof os.userInfo === 'function' ? (() => { try { return os.userInfo().uid; } catch { return -1; } })() : -1;
  const key = createHash('sha256').update(path.resolve(executablePath)).digest('hex').slice(0, 16);
  return path.join(os.tmpdir(), `marginalia-matplotlib-${uid >= 0 ? uid : 'user'}`, key);
}

async function seedFontCache(scratchDir: string, executablePath: string): Promise<void> {
  try {
    const from = fontCacheDir(executablePath);
    const names = (await fs.readdir(from)).filter((name) => FONT_LIST.test(name));
    if (!names.length) return;
    const to = path.join(scratchDir, '.matplotlib');
    await fs.mkdir(to, { recursive: true });
    for (const name of names) await fs.copyFile(path.join(from, name), path.join(to, name));
  } catch {
    // No list yet, or it can't be read: matplotlib builds one, as before.
  }
}

async function keepFontCache(scratchDir: string, executablePath: string): Promise<void> {
  try {
    const from = path.join(scratchDir, '.matplotlib');
    const names = (await fs.readdir(from)).filter((name) => FONT_LIST.test(name));
    if (!names.length) return;
    const to = fontCacheDir(executablePath);
    await fs.mkdir(to, { recursive: true, mode: 0o700 });
    for (const name of names) {
      const file = path.join(from, name);
      if ((await fs.stat(file)).size > MAX_FONT_LIST_BYTES) continue;
      const text = await fs.readFile(file, 'utf8');
      const list = fontListToKeep(text, scratchDir);
      if (!list) continue;
      const target = path.join(to, name);
      const current = await fs.readFile(target, 'utf8').catch(() => null);
      if (current === list) continue;
      const temp = `${target}.${process.pid}.${Date.now()}.tmp`;
      await fs.writeFile(temp, list, { mode: 0o600 });
      await fs.rename(temp, target);
    }
  } catch {
    // Not kept: the next run builds the list again, as before.
  }
}

/** The font list as matplotlib wrote it, without fonts inside this run's folder; null when it is not one. */
export function fontListToKeep(text: string, scratchDir: string): string | null {
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return null; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const list = parsed as Record<string, unknown>;
  if (list.__class__ !== 'FontManager' || !Array.isArray(list.ttflist) || !list.ttflist.length) return null;
  const inside = (entry: unknown) => {
    const fname = (entry as { fname?: unknown } | null)?.fname;
    if (typeof fname !== 'string') return true;
    // matplotlib's own fonts are named relative to its data folder ("fonts/ttf/…").
    if (!path.isAbsolute(fname)) return false;
    const relative = path.relative(scratchDir, fname);
    return !relative.startsWith('..') && !path.isAbsolute(relative);
  };
  const ttflist = list.ttflist.filter((entry) => !inside(entry));
  const afmlist = Array.isArray(list.afmlist) ? list.afmlist.filter((entry) => !inside(entry)) : list.afmlist;
  if (!ttflist.length) return null;
  return JSON.stringify({ ...list, ttflist, afmlist }, null, 2);
}

async function copyInputsIntoScratch(inputFiles: string[], scratchDir: string): Promise<Set<string>> {
  const seenBasenames = new Set<string>();
  for (const inputFile of inputFiles) {
    const source = path.resolve(inputFile);
    const basename = path.basename(source);
    if (seenBasenames.has(basename)) {
      throw new Error(`Input files must have unique basenames for sandbox copy-in: ${basename}`);
    }
    seenBasenames.add(basename);
    const destination = path.join(scratchDir, basename);
    try {
      const stat = await fs.stat(source);
      if (!stat.isFile()) {
        throw new Error(`Analysis inputs must be regular files: ${source}`);
      }
      await fs.copyFile(source, destination);
    } catch (err) {
      const hint = osAccessHint(source, (err as NodeJS.ErrnoException).code);
      if (hint) throw new Error(`${basename} could not be read. ${hint}`);
      throw err;
    }
  }
  return seenBasenames;
}

async function runWrappedCommand(
  command: { argv: string[]; env: NodeJS.ProcessEnv },
  cwd: string,
  timeoutMs: number,
  environment: NodeJS.ProcessEnv,
): Promise<{ stdout: string; stderr: string; exitCode: number; timedOut: boolean; truncated: boolean }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command.argv[0], command.argv.slice(1), {
      cwd,
      shell: false,
      // Own process group on macOS/Linux, so a timeout can stop the shell,
      // the sandbox wrapper and Python together rather than just the shell.
      detached: process.platform !== 'win32',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: environment,
    });
    const stdout = new CappedBuffer(MAX_CAPTURED_BYTES);
    const stderr = new CappedBuffer(MAX_CAPTURED_BYTES);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child.pid);
    }, timeoutMs);
    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        stdout: stdout.text(),
        stderr: stderr.text(),
        exitCode: code ?? 1,
        timedOut,
        truncated: stdout.truncated || stderr.truncated,
      });
    });
  });
}

function analysisEnvironment(cwd: string, language: AnalysisLanguage = 'python', executablePath = ''): NodeJS.ProcessEnv {
  return {
    PATH: language === 'r' ? `${path.dirname(executablePath)}${path.delimiter}${augmentedPath()}` : augmentedPath(),
    ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot ?? 'C:\\Windows', TEMP: cwd, TMP: cwd } : {}),
    PYTHONNOUSERSITE: '1',
    PYTHONIOENCODING: 'utf-8',
    PYTHONPATH: path.join(cwd, '.marginalia'),
    ...(language === 'r' ? {
      HOME: cwd,
      TMPDIR: cwd,
      TMP: cwd,
      TEMP: cwd,
      R_ENVIRON_USER: path.join(cwd, '.no-Renviron'),
      R_PROFILE_USER: path.join(cwd, '.no-Rprofile'),
      R_LIBS_USER: path.join(cwd, '.r-library'),
    } : {}),
    MARGINALIA_CHART_FONT: path.join(cwd, '.marginalia', 'MarginaliaSans.ttf'),
    MARGINALIA_ANALYSIS_OUTPUT_DIR: 'output',
    // Outside output/ so caches are never copied back into the vault.
    MPLCONFIGDIR: path.join(cwd, '.matplotlib'),
    XDG_CACHE_HOME: path.join(cwd, '.cache'),
    HTTP_PROXY: '',
    HTTPS_PROXY: '',
    ALL_PROXY: '',
    NO_PROXY: '',
  };
}

class CappedBuffer {
  private chunks: Buffer[] = [];
  private size = 0;
  truncated = false;

  constructor(private readonly limit: number) {}

  push(chunk: Buffer): void {
    if (this.size >= this.limit) {
      this.truncated = true;
      return;
    }
    const room = this.limit - this.size;
    if (chunk.length > room) {
      this.chunks.push(chunk.subarray(0, room));
      this.size = this.limit;
      this.truncated = true;
      return;
    }
    this.chunks.push(chunk);
    this.size += chunk.length;
  }

  text(): string {
    const text = Buffer.concat(this.chunks).toString('utf8');
    return this.truncated ? `${text}\n[marginalia] Output cut off at ${Math.round(this.limit / 1024 / 1024)} MB.` : text;
  }
}

function killProcessTree(pid: number | undefined): void {
  if (!pid) return;
  try {
    if (process.platform === 'win32') {
      // /T takes the whole tree (sandbox runner and Python), /F forces it.
      spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true, timeout: 10000 });
    } else {
      process.kill(-pid, 'SIGKILL');
    }
  } catch {
    // Already gone.
  }
}

async function copyOutputs(scratchOutputDir: string, outputDir: string, refuseWrite?: (target: string) => string | null): Promise<{ files: string[]; refused: { file: string; reason: string }[] }> {
  const entries = await listFilesRecursive(scratchOutputDir);
  const refused: { file: string; reason: string }[] = [];
  if (entries.length === 0) return { files: [], refused };
  if (!outputDir) {
    throw new Error('Analysis produced output files, but outputDir was empty.');
  }

  const resolvedOutputDir = path.resolve(outputDir);
  await fs.mkdir(resolvedOutputDir, { recursive: true });
  const copiedFiles: string[] = [];
  for (const source of entries) {
    const relative = path.relative(scratchOutputDir, source);
    const destination = path.join(resolvedOutputDir, relative);
    // An output's own sub-folders can reach places the output folder itself could not.
    const reason = refuseWrite?.(destination);
    if (reason) { refused.push({ file: relative, reason }); continue; }
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.copyFile(source, destination);
    copiedFiles.push(destination);
  }
  return { files: copiedFiles, refused };
}

async function listFilesRecursive(root: string): Promise<string[]> {
  const dirents = await fs.readdir(root, { withFileTypes: true });
  const files: string[] = [];
  for (const dirent of dirents) {
    const child = path.join(root, dirent.name);
    if (dirent.isDirectory()) {
      files.push(...(await listFilesRecursive(child)));
    } else if (dirent.isFile()) {
      files.push(child);
    }
  }
  return files;
}

/** Release sandbox resources before the analysis server exits. */
export async function shutdownAnalysisSandbox(): Promise<void> {
  await resetSandbox();
}

async function resetSandbox(): Promise<void> {
  try {
    await SandboxManager.reset();
  } catch {
    // Scratch cleanup still needs to run if sandbox reset itself failed.
  }
}

export function shellQuote(value: string, platform: NodeJS.Platform = process.platform): string {
  if (platform === 'win32') return `"${value.replace(/"/g, '""')}"`;
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function analysisPythonCommand(python: string, script: string, platform: NodeJS.Platform = process.platform): string {
  if (platform === 'win32') return `& '${python.replace(/'/g, "''")}' '${script.replace(/'/g, "''")}'`;
  return `${shellQuote(python, platform)} ${shellQuote(script, platform)}`;
}

export function analysisRCommand(rscript: string, script: string, platform: NodeJS.Platform = process.platform): string {
  if (platform === 'win32') return `& '${rscript.replace(/'/g, "''")}' --vanilla '${script.replace(/'/g, "''")}'`;
  return `${shellQuote(rscript, platform)} --vanilla ${shellQuote(script, platform)}`;
}

const PROFILE_TABLE_SCRIPT = String.raw`
import json
from pathlib import Path

import pandas as pd

def infer_value(value):
    if value is None or value == "":
        return None
    value = str(value)
    for kind, caster in (("int", int), ("float", float)):
        try:
            caster(value)
            return kind
        except ValueError:
            pass
    lowered = value.lower()
    if lowered in ("true", "false"):
        return "bool"
    return "str"

def merge_dtype(current, observed):
    if observed is None:
        return current
    if current is None:
        return observed
    if current == observed:
        return current
    if {current, observed} <= {"int", "float"}:
        return "float"
    return "str"

input_files = [
    p for p in Path.cwd().iterdir()
    if p.is_file() and p.name != "analysis.py"
]
if len(input_files) != 1:
    raise RuntimeError(f"Expected exactly one input file, found {len(input_files)}")

input_file = input_files[0]
suffix = input_file.suffix.lower()
if suffix in (".xlsx", ".xlsm", ".xls", ".xlsb"):
    engine = "pyxlsb" if suffix == ".xlsb" else None
    frame = pd.read_excel(input_file, dtype=str, keep_default_na=False, engine=engine)
else:
    frame = pd.read_csv(input_file, dtype=str, keep_default_na=False, encoding="utf-8-sig")

fieldnames = [str(name) for name in frame.columns]
dtypes = {name: None for name in fieldnames}
null_counts = {name: 0 for name in fieldnames}
row_count = int(len(frame.index))

for row in frame.fillna("").to_dict(orient="records"):
    for name in fieldnames:
        value = row.get(name, "")
        observed = infer_value(value)
        if observed is None:
            null_counts[name] += 1
        dtypes[name] = merge_dtype(dtypes[name], observed)

profile = {
    "rowCount": row_count,
    "columnCount": len(fieldnames),
    "columns": [
        {"name": name, "dtype": dtypes[name] or "empty", "nullCount": null_counts[name]}
        for name in fieldnames
    ],
}
print(json.dumps(profile, separators=(",", ":")))
`;
