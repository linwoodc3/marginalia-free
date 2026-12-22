// Builds Marginalia's own Python: a python-build-standalone interpreter plus
// exactly the packages in runtime/, and nothing else. The result is a folder
// that runs from any location, needs no conda, venv or system Python, and is
// never put on PATH. Marginalia uses it (or a Python registered in
// analysis-runtime.yaml) and otherwise reports data tools as not available.
//
//   node scripts/build-standalone-python.mjs                    build for this computer into .marginalia-python/
//   node scripts/build-standalone-python.mjs --out DIR          build somewhere else
//   node scripts/build-standalone-python.mjs --platform win32-x64 --out DIR
//                                                               build for another OS (needs --host-python or python3 here to run pip)
//   node scripts/build-standalone-python.mjs --cache DIR        keep downloads (default: <tmp>/marginalia-python-cache)
//
// Air-gapped networks (nothing reaches github.com or pypi.org):
//   --python-base-url URL   internal mirror of the python-build-standalone release folder
//                           (or env MARGINALIA_PYTHON_BASE_URL); file names as pinned
//   --nltk-url URL          internal copy of cmudict.zip (or env MARGINALIA_NLTK_CMUDICT_URL)
//   --cache DIR             a folder already holding the pinned archive and cmudict.zip: no download
//   PIP_INDEX_URL, PIP_TRUSTED_HOST, PIP_CERT (as in the move's mirror_manifest.json) point pip
//   at the internal PyPI mirror; NODE_EXTRA_CA_CERTS lets the downloads trust a company CA.
//
// Needs `tar` (macOS, Linux, Windows 10+). Every download is checked against
// the SHA-256 pinned in runtime/python-standalone.json, whichever mirror it
// came from.
// See docs/ANALYSIS_RUNTIME.md for what the folder contains and how it is checked.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertProfileReady, loadProfile, lockedSettings, sourceFetch, validatePythonLock } from './dependency-profile.mjs';

const repoDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = parseArgs(process.argv.slice(2));
const markerPath = path.join(repoDir, 'DEPENDENCY_PROFILE.json');
const marker = existsSync(markerPath) ? JSON.parse(readFileSync(markerPath, 'utf8')) : null;
if (marker && args.profile && marker.profile !== args.profile) fail('Cannot substitute another profile inside a prepared workspace.');
assertProfileReady(marker);
const selectedProfile = args.profile ?? marker?.profile ?? process.env.MARGINALIA_DEPENDENCY_PROFILE;
const selected = selectedProfile && !marker ? loadProfile(selectedProfile) : null;
if (selected?.config.status === 'blocked') fail(`Profile blocked: ${selected.config.blockers.join('; ')}`);
const settings = selectedProfile ? lockedSettings(selectedProfile, marker ?? selected.config, { cutoff:args.cutoff }) : null;
const runtimeDir = selected ? path.join(selected.directory, 'runtime') : path.join(repoDir, 'runtime');
const pins = JSON.parse(readFileSync(path.join(runtimeDir, 'python-standalone.json'), 'utf8'));
const requirements = path.join(runtimeDir, 'requirements-analysis.txt');
const constraints = path.join(runtimeDir, 'constraints-standalone.txt');
const analysisPackages = JSON.parse(readFileSync(path.join(repoDir, 'src', 'agent', 'analysisPackages.json'), 'utf8')).packages;

// Where pip may download from on an air-gapped network (see cleanEnv).
const PIP_MIRROR_SETTINGS = new Set(['PIP_INDEX_URL', 'PIP_EXTRA_INDEX_URL', 'PIP_TRUSTED_HOST', 'PIP_CERT']);
const hostKey = `${process.platform}-${process.arch}`;
const targetKey = args.platform ?? hostKey;
const build = pins.builds[targetKey];
if (!build) fail(`no pinned build for "${targetKey}". Pinned: ${Object.keys(pins.builds).join(', ')}.`);
const isWindows = targetKey.startsWith('win32');
const sameOs = targetKey === hostKey;
if (!sameOs && !args.out) fail(`Building for ${targetKey} on ${hostKey} requires --out DIR; the active runtime path is reserved for this computer.`);

const outDir = path.resolve(args.out ?? path.join(repoDir, selectedProfile === 'mirror' ? '.marginalia-python-mirror' : '.marginalia-python'));
if (existsSync(outDir)) fail(`${outDir} already exists. Move it aside first; this script never overwrites a runtime.`);
const cacheDir = path.resolve(args.cache ?? path.join(os.tmpdir(), 'marginalia-python-cache'));
// Built under a temporary name, then renamed. Any file that still contains
// the temporary path afterwards would break when the folder moves, so the
// final check searches for it.
const stagingDir = `${outDir}.building-${process.pid}`;
rmSync(stagingDir, { recursive: true, force: true });
mkdirSync(cacheDir, { recursive: true });

try {
  log(`target ${targetKey}, Python ${pins.python} (python-build-standalone ${pins.release})`);
  if (settings?.profile === 'mirror') {
    if (Date.parse(pins.release.slice(0,4)+'-'+pins.release.slice(4,6)+'-'+pins.release.slice(6,8)) > Date.parse(settings.cutoff)) fail('Python runtime release is newer than the Mirror cutoff');
    if (args.pythonBaseUrl || args.nltkUrl || process.env.MARGINALIA_PYTHON_BASE_URL || process.env.MARGINALIA_NLTK_CMUDICT_URL) fail('Use only MARGINALIA_ASSET_MIRROR for profile-bound downloads; per-file overrides are not allowed');
  }
  const pythonBase = (settings?.profile === 'mirror' ? `${settings.sources.assets.replace(/\/$/,'')}/python/${pins.release}` : args.pythonBaseUrl ?? process.env.MARGINALIA_PYTHON_BASE_URL ?? `https://github.com/astral-sh/python-build-standalone/releases/download/${pins.release}`).replace(/\/+$/, '');
  const archive = await download(
    `${pythonBase}/${encodeURIComponent(build.file)}`,
    path.join(cacheDir, build.file),
    build.sha256,
  );

  // The archive holds one top-level folder, python/.
  const unpackDir = `${stagingDir}.unpack`;
  rmSync(unpackDir, { recursive: true, force: true });
  mkdirSync(unpackDir, { recursive: true });
  run('tar', ['-xzf', archive, '-C', unpackDir]);
  renameSync(path.join(unpackDir, 'python'), stagingDir);
  rmSync(unpackDir, { recursive: true, force: true });

  const layout = runtimeLayout(stagingDir);
  await installPackages(layout);
  await addNltkData(stagingDir);
  trim(layout);
  writeStamp(stagingDir, layout);

  renameSync(stagingDir, outDir);

  const leftovers = filesContaining(outDir, stagingDir);
  if (leftovers.length) setAside(`these files still point at the build folder and would break if moved:\n  ${leftovers.join('\n  ')}`);
  compileBytecode(runtimeLayout(outDir));
  log(`built ${outDir} (${sizeMb(outDir)} MB)`);
  if (sameOs) verify(runtimeLayout(outDir).python);
  else log(`built for ${targetKey} on ${hostKey}: copy it to a ${targetKey} computer and run the check in docs/ANALYSIS_RUNTIME.md there.`);
} catch (err) {
  rmSync(stagingDir, { recursive: true, force: true });
  fail(err instanceof Error ? err.message : String(err));
}

function runtimeLayout(root) {
  return isWindows
    ? { root, python: path.join(root, 'python.exe'), stdlib: path.join(root, 'Lib'), site: path.join(root, 'Lib', 'site-packages') }
    : {
        root,
        python: path.join(root, 'bin', 'python3'),
        stdlib: path.join(root, 'lib', `python${pins.python.split('.').slice(0, 2).join('.')}`),
        site: path.join(root, 'lib', `python${pins.python.split('.').slice(0, 2).join('.')}`, 'site-packages'),
      };
}

// Wheels only, every version pinned. Installing with --target and explicit
// platform tags works the same whether the target is this OS or another one.
async function installPackages(layout) {
  const pip = sameOs ? layout.python : args.hostPython ?? whichPython();
  if (!pip) throw new Error(`building for ${targetKey} on ${hostKey} needs a Python here to run pip. Pass --host-python PATH.`);
  const [major, minor] = pins.python.split('.');
  log(`installing packages from ${path.relative(repoDir, requirements)} with ${path.relative(repoDir, constraints)}`);
  let profileInputs = [];
  if (selectedProfile) {
    const lock = path.join(runtimeDir, `requirements-${targetKey}.lock.txt`);
    const index = path.join(runtimeDir, `wheels-${targetKey}.json`);
    if (!existsSync(lock) || !existsSync(index)) throw new Error(`No complete hash-locked Python profile for ${selectedProfile}/${targetKey}; no cross-profile fallback`);
    const wheels = JSON.parse(readFileSync(index,'utf8'));
    const errors = validatePythonLock(readFileSync(lock,'utf8'),wheels,settings);
    if (errors.length) throw new Error(errors.join('\n'));
    const wheelhouse = path.join(cacheDir, selectedProfile, targetKey);
    mkdirSync(wheelhouse,{recursive:true});
    for (const wheel of wheels) {
      if (path.basename(wheel.file) !== wheel.file) throw new Error('Invalid wheel filename');
      await download(wheel.url,path.join(wheelhouse,wheel.file),wheel.sha256);
    }
    profileInputs = ['--no-index','--find-links',wheelhouse,'--require-hashes','-r',lock];
  }
  run(pip, [
    '-I', '-B', '-m', 'pip', 'install',
    '--disable-pip-version-check', '--no-input', '--no-compile', '--no-warn-script-location',
    '--only-binary=:all:',
    '--target', layout.site, '--upgrade',
    '--python-version', `${major}.${minor}`, '--implementation', 'cp', '--abi', `cp${major}${minor}`,
    ...build.pipPlatforms.flatMap((tag) => ['--platform', tag]),
    ...(selectedProfile ? profileInputs : ['-r', requirements, '-c', constraints]),
  ], { env: cleanEnv() });
}

async function addNltkData(root) {
  for (const [name, spec] of Object.entries(pins.nltkData).filter(([key]) => !key.startsWith('$'))) {
    const url = settings?.profile === 'mirror' ? `${settings.sources.assets.replace(/\/$/,'')}/nltk/${name}.zip` : name === 'cmudict' ? args.nltkUrl ?? process.env.MARGINALIA_NLTK_CMUDICT_URL ?? spec.url : spec.url;
    if (settings?.profile === 'mirror' && (!spec.publishedAt || Date.parse(spec.publishedAt) > Date.parse(settings.cutoff))) throw new Error(`${name}: asset cutoff provenance missing or too recent`);
    const file = await download(url, path.join(cacheDir, `nltk-${name}.zip`), spec.sha256);
    const dest = path.join(root, 'nltk_data', spec.into);
    mkdirSync(path.dirname(dest), { recursive: true });
    cpSync(file, dest);
  }
}

// Removes what Marginalia never runs: command-line shims (they hold the build
// path), pip (the runtime is rebuilt, never patched), the Tk GUI toolkit,
// IDLE, and the standard library's own tests.
function trim(layout) {
  const remove = [
    path.join(layout.site, 'bin'),
    path.join(layout.site, 'pip'),
    ...readdirSync(layout.site).filter((name) => /^pip-.*\.dist-info$/.test(name)).map((name) => path.join(layout.site, name)),
    ...['idlelib', 'tkinter', 'turtledemo', 'turtle.py', 'test', 'ensurepip', 'lib2to3'].map((name) => path.join(layout.stdlib, name)),
  ];
  if (isWindows) {
    remove.push(path.join(layout.root, 'Scripts'), path.join(layout.root, 'tcl'));
    for (const name of safeList(path.join(layout.root, 'DLLs'))) {
      if (/^(_tkinter\.pyd|tcl\d+t?\.dll|tk\d+t?\.dll|zlib1\.dll\.tk)$/i.test(name)) remove.push(path.join(layout.root, 'DLLs', name));
    }
  } else {
    const bin = path.join(layout.root, 'bin');
    for (const name of readdirSync(bin)) {
      if (!/^python3?(\.\d+)?$/.test(name)) remove.push(path.join(bin, name));
    }
    const lib = path.join(layout.root, 'lib');
    for (const name of readdirSync(lib)) {
      if (/^(tcl|tk|itcl|thread)\d|^lib(tcl|tk)/.test(name)) remove.push(path.join(lib, name));
    }
    const dynload = path.join(layout.stdlib, 'lib-dynload');
    for (const name of safeList(dynload)) if (name.startsWith('_tkinter')) remove.push(path.join(dynload, name));
  }
  // Package test suites (pandas alone is 36 MB). numpy.testing and
  // pandas._testing are library code and stay.
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const full = path.join(dir, entry.name);
      if (entry.name === 'tests' || entry.name === 'test') remove.push(full);
      else walk(full);
    }
  };
  walk(layout.site);
  for (const target of remove) rmSync(target, { recursive: true, force: true });
}

// The analysis sandbox can write only to its scratch folder, so Python can
// never cache bytecode next to the runtime: without this, every run compiles
// pandas, scipy and statsmodels again (8-9 s instead of about 3 s on a 2019
// Intel Mac). unchecked-hash bytecode is used without comparing file times,
// which zip archives round to 2 seconds. -s stores paths relative to the
// runtime folder, so tracebacks don't name the build folder.
function compileBytecode(layout) {
  const compiler = sameOs ? layout.python : args.hostPython ?? whichPython();
  const version = compiler && spawnSync(compiler, ['-c', 'import sys; print("%d.%d" % sys.version_info[:2])'], { encoding: 'utf8' }).stdout?.trim();
  const wanted = pins.python.split('.').slice(0, 2).join('.');
  if (version !== wanted) {
    log(`skipped precompiling: needs Python ${wanted} here (found ${version || 'none'}). On the target, run: python -I -m compileall -q -j0 --invalidation-mode unchecked-hash -s <runtime> <runtime>`);
    return;
  }
  run(compiler, ['-I', '-m', 'compileall', '-q', '-j0', '--invalidation-mode', 'unchecked-hash', '-s', layout.root, layout.root], { env: cleanEnv() });
}

function writeStamp(root, layout) {
  const installed = readdirSync(layout.site)
    .map((name) => /^(.+?)-([^-]+)\.dist-info$/.exec(name))
    .filter(Boolean)
    .map(([, name, version]) => `${name}==${version}`)
    .sort((a, b) => a.localeCompare(b));
  writeFileSync(path.join(root, 'MARGINALIA_RUNTIME.json'), `${JSON.stringify({
    schema: 1,
    dependencyProfile: selectedProfile ?? 'legacy-current',
    platform: targetKey,
    python: pins.python,
    pythonBuild: { release: pins.release, file: build.file, sha256: build.sha256 },
    packages: installed,
    builtAt: new Date().toISOString(),
  }, null, 2)}\n`);
}

// Runs the new interpreter with nothing from this computer: isolated mode,
// an empty home folder and a bare PATH. Imports every module Marginalia
// uses, draws a chart, and looks a word up in the bundled dictionary.
function verify(python) {
  const imports = analysisPackages.flatMap((p) => p.imports);
  const home = path.join(os.tmpdir(), `marginalia-python-verify-${process.pid}`);
  mkdirSync(home, { recursive: true });
  const script = [
    'import importlib, json, sys',
    `for name in ${JSON.stringify(imports)}: importlib.import_module(name)`,
    'import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt',
    'import io; plt.plot([1, 2]); plt.savefig(io.BytesIO(), format="png")',
    'from nltk.corpus import cmudict; assert "beautiful" in cmudict.dict()',
    'import textstat; assert textstat.syllable_count("beautiful") == 3',
    'print(json.dumps({"prefix": sys.prefix, "path": sys.path}))',
  ].join('\n');
  const result = spawnSync(python, ['-I', '-B', '-c', script], {
    encoding: 'utf8',
    timeout: 180000,
    env: { HOME: home, USERPROFILE: home, PATH: isWindows ? process.env.SystemRoot ?? 'C:\\Windows' : '/usr/bin:/bin', MPLCONFIGDIR: home, ...(isWindows ? { SystemRoot: process.env.SystemRoot } : {}) },
  });
  rmSync(home, { recursive: true, force: true });
  if (result.status !== 0) setAside(`verification failed:\n${result.stderr || result.stdout}`);
  const { prefix, path: searchPath } = JSON.parse(result.stdout.trim().split(/\r?\n/).pop());
  const outside = searchPath.filter((p) => p && !path.resolve(p).startsWith(path.resolve(prefix)));
  if (outside.length) setAside(`Python searches outside its own folder: ${outside.join(', ')}`);
  log(`verified: ${imports.length} imports, chart, syllable dictionary; searches only ${prefix}`);
}

async function download(url, dest, sha256) {
  if (settings?.profile !== 'mirror' && existsSync(dest) && hashFile(dest) === sha256) return dest;
  log(`downloading ${url}`);
  const allowed = settings?.profile === 'mirror' ? [new URL(settings.sources.assets).origin,new URL(settings.sources.python).origin] : ['https://github.com','https://release-assets.githubusercontent.com','https://raw.githubusercontent.com','https://files.pythonhosted.org','https://pypi.org'];
  const response = settings ? await sourceFetch(url,allowed) : await fetch(url, { redirect: 'follow' });
  if (!response.ok) throw new Error(`download failed (${response.status}): ${url}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const actual = createHash('sha256').update(bytes).digest('hex');
  if (actual !== sha256) throw new Error(`checksum mismatch for ${url}\n  expected ${sha256}\n  got      ${actual}`);
  writeFileSync(dest, bytes);
  return dest;
}

function hashFile(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function filesContaining(root, needle) {
  const hits = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && statSync(full).size < 4 * 1024 * 1024 && readFileSync(full).includes(needle)) hits.push(path.relative(root, full));
    }
  };
  walk(root);
  return hits;
}

function sizeMb(root) {
  let total = 0;
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) total += statSync(full).size;
    }
  };
  walk(root);
  return Math.round(total / 2 ** 20);
}

function safeList(dir) {
  try { return readdirSync(dir); } catch { return []; }
}

// pip reads PIP_* settings and Python reads PYTHON* settings from the
// environment; a developer's own configuration must not change the build.
// Only where pip downloads from may come from outside (an air-gapped
// network's mirror); what it installs is fixed by the pinned files.
function cleanEnv() {
  if (selectedProfile) return { ...Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^(PIP_|PYTHON|CONDA_|VIRTUAL_ENV)/i.test(key))), PIP_CONFIG_FILE: isWindows ? 'NUL' : '/dev/null', PIP_NO_INDEX:'1' };
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => PIP_MIRROR_SETTINGS.has(key.toUpperCase()) || !/^(PIP_|PYTHON|CONDA_|VIRTUAL_ENV)/i.test(key)));
}

function whichPython() {
  for (const name of ['python3', 'python']) {
    const found = spawnSync(name, ['-c', 'import sys; print(sys.executable)'], { encoding: 'utf8' });
    if (found.status === 0) return found.stdout.trim();
  }
  return null;
}

function run(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, { stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${path.basename(command)} ${commandArgs.slice(0, 4).join(' ')} … exited with ${result.status}`);
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = { '--platform': 'platform', '--out': 'out', '--cache': 'cache', '--host-python': 'hostPython', '--python-base-url': 'pythonBaseUrl', '--nltk-url': 'nltkUrl', '--profile': 'profile', '--cutoff': 'cutoff' }[argv[i]];
    if (!key || !argv[i + 1]) fail(`unknown or incomplete option: ${argv[i]}`);
    out[key] = argv[(i += 1)];
  }
  return out;
}

// A runtime that fails its checks must not sit where Marginalia looks for one.
function setAside(message) {
  const failedDir = `${outDir}.failed-${process.pid}`;
  renameSync(outDir, failedDir);
  fail(`${message}\nThe runtime was moved to ${failedDir} for inspection.`);
}

function log(message) {
  console.log(`[marginalia] ${message}`);
}

function fail(message) {
  console.error(`[marginalia] ${message}`);
  process.exit(1);
}
