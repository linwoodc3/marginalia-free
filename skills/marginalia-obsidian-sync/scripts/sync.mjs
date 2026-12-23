import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, promises as fs } from 'node:fs';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { stageReleaseZip } from './release-zip.mjs';

const FILES = ['main.js', 'styles.css', 'manifest.json', 'versions.json', 'doc-tools.cjs', 'marginalia-analysis-mcp.cjs', 'marginalia-research-mcp.cjs', 'marginalia-tool-shim.cjs', 'pdf.worker.mjs', 'sql-wasm.wasm', 'RELEASE_MANIFEST.json'];
const REQUIRED_DIRECTORIES = ['fonts', 'assets'];
// Shipped with newer builds (this updater itself); older releases without it still install.
// The house-style templates are read from the plugin folder at runtime (blankOfficeFiles.ts);
// scripts/package-handoff.mjs ships exactly this folder, not the rest of examples/.
const OPTIONAL_DIRECTORIES = ['skills', 'plugins', 'knowledge-work-suite', 'examples/house-style-lab/templates'];
// The MP4 renderer's own files and built dependencies. The browser cache is
// machine-specific and remains outside this directory.
const TOOLKIT_FILES = ['render.mjs', 'package.json', 'package-lock.json'];
const TOOLKIT_DIRECTORIES = ['src'];
const SKILL_MANIFEST = '.marginalia-managed.json';
const MANAGED_FILES = '.marginalia-managed-files.json';
let DIRECTORIES = REQUIRED_DIRECTORIES;
// No machine paths in code: the checkout and vault come from --source/--vault, then
// MARGINALIA_CHECKOUT/MARGINALIA_VAULT, then ~/.marginalia-sync.json ({"source": "...", "vault": "..."}).
// Run from inside a checkout, that checkout is the default source.
const SYNC_CONFIG = path.join(os.homedir(), '.marginalia-sync.json');
const saved = (() => { try { return JSON.parse(readFileSync(SYNC_CONFIG, 'utf8')); } catch { return {}; } })();
const checkoutHere = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const options = {
  sourceProvided: false,
  source: process.env.MARGINALIA_CHECKOUT || saved.source || (existsSync(path.join(checkoutHere, 'esbuild.config.mjs')) ? checkoutHere : ''),
  vault: process.env.MARGINALIA_VAULT || saved.vault || '',
  dryRun: false, noBuild: false, syncPython: true, release: false, allowDowngrade: false, allowEditionChange: false, linkedTarget: null, suite: true, toolkit: true, pruneSkills: true,
};
for (let i = 2; i < process.argv.length; i++) {
  const arg = process.argv[i];
  if (arg === '--source' || arg === '--vault' || arg === '--linked-target') {
    const value = process.argv[++i];
    if (!value || value.startsWith('--')) throw new Error(`${arg} needs a path.`);
    if (arg === '--source') options.sourceProvided = true;
    options[arg === '--linked-target' ? 'linkedTarget' : arg.slice(2)] = path.resolve(value);
  } else if (arg === '--dry-run') options.dryRun = true;
  else if (arg === '--no-build') options.noBuild = true;
  else if (arg === '--release') { options.release = true; options.noBuild = true; options.syncPython = false; }
  else if (arg === '--allow-downgrade') options.allowDowngrade = true;
  else if (arg === '--allow-edition-change') options.allowEditionChange = true;
  else if (arg === '--sync-python') options.syncPython = true;
  else if (arg === '--no-python') options.syncPython = false;
  else if (arg === '--no-suite') options.suite = false;
  else if (arg === '--no-toolkit') options.toolkit = false;
  else if (arg === '--no-prune-skills') options.pruneSkills = false;
  else if (arg === '--help') {
    console.log('node sync.mjs [--source PATH] [--vault PATH] [--dry-run] [--no-build] [--no-python] [--sync-python] [--release] [--allow-downgrade] [--allow-edition-change] [--linked-target PATH] [--no-suite] [--no-toolkit] [--no-prune-skills]');
    console.log('Dry run performs no build or writes. Developer sync includes the standalone Python runtime by default; --no-python skips it.');
    process.exit(0);
  } else throw new Error(`Unknown option: ${arg}`);
}

function run(command, args, cwd) {
  // npm is npm[.]cmd on Windows, which Node starts only through a shell.
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} failed (${result.status ?? result.signal}).`);
}

// rsync where it exists (macOS, Linux); a plain Node copy everywhere else (Windows).
const HAS_RSYNC = process.platform !== 'win32' && process.env.MARGINALIA_SYNC_NO_RSYNC !== '1' && spawnSync('rsync', ['--version'], { stdio: 'ignore' }).status === 0;
const sha256 = async (file) => createHash('sha256').update(await fs.readFile(file)).digest('hex');

/** Copies only files whose bytes differ, like rsync --checksum; never deletes. Dry run lists them. */
async function copyChanged(pairs, dryRun) {
  for (const [from, to] of pairs) {
    if (await exists(to) && await sha256(from) === await sha256(to)) continue;
    if (dryRun) { console.log(`>f ${to}`); continue; }
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.copyFile(from, to);
  }
}
async function treePairs(fromDir, toDir) {
  return (await filesUnder(fromDir)).map((file) => [path.join(fromDir, file), path.join(toDir, file)]);
}
function inside(parent, child) {
  const rel = path.relative(parent, child);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}
async function exists(file) {
  try { await fs.lstat(file); return true; }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}
async function filesUnder(directory, base = directory) {
  const result = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await filesUnder(file, base));
    else if (entry.isFile()) result.push(path.relative(base, file));
    else throw new Error(`Unexpected non-file entry in managed assets: ${file}`);
  }
  return result;
}
async function checkDestinationDirectories(directory) {
  if (!await exists(directory)) return;
  const entry = await fs.lstat(directory);
  if (entry.isSymbolicLink()) throw new Error(`Managed destination directory is a symlink: ${directory}`);
  if (!entry.isDirectory()) throw new Error(`Expected destination directory: ${directory}`);
  for (const child of await fs.readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, child.name);
    if (child.isSymbolicLink()) {
      throw new Error(`Managed destination has a symlink: ${file}`);
    } else if (child.isDirectory()) await checkDestinationDirectories(file);
  }
}


/** The video toolkit's own files (render.mjs, package files, src/), verified; dependencies stay installed as they are. */
async function syncToolkit(source, destination, obsidian, dryRun) {
  const from = path.join(source, 'video-toolkit');
  const to = path.join(destination, 'video-toolkit');
  if (!await exists(path.join(from, 'render.mjs'))) return null;
  if (await exists(to) && (await fs.lstat(to)).isSymbolicLink()) return `Video toolkit: kept your link video-toolkit -> ${await fs.readlink(to)}; not synced.`;
  const pairs = [];
  for (const file of TOOLKIT_FILES) if (await exists(path.join(from, file))) pairs.push([path.join(from, file), path.join(to, file)]);
  for (const dir of TOOLKIT_DIRECTORIES) if (await exists(path.join(from, dir))) pairs.push(...await treePairs(path.join(from, dir), path.join(to, dir)));
  const changed = [];
  for (const [a, b] of pairs) if (!await exists(b) || await sha256(a) !== await sha256(b)) changed.push([a, b]);
  const lockChanged = changed.some(([a]) => path.basename(a) === 'package-lock.json' || path.basename(a) === 'package.json');
  if (dryRun) { for (const [, b] of changed) console.log(`>f ${b}`); return null; }
  if (changed.length && await exists(to)) {
    const backup = path.join(obsidian, 'marginalia-update-backups', `video-toolkit-${stamp()}`);
    for (const [, b] of changed) if (await exists(b)) { await fs.mkdir(path.dirname(path.join(backup, path.relative(to, b))), { recursive: true }); await fs.copyFile(b, path.join(backup, path.relative(to, b))); }
  }
  await copyChanged(changed, false);
  for (const [a, b] of pairs) if (await sha256(a) !== await sha256(b)) throw new Error(`Installed toolkit file differs: ${b}`);
  const deps = await exists(path.join(to, 'node_modules', '@remotion', 'renderer'));
  const sourceDeps = path.join(from, 'node_modules');
  if (await exists(sourceDeps)) {
    const targetDeps = path.join(to, 'node_modules');
    if (await exists(targetDeps) && (await fs.lstat(targetDeps)).isSymbolicLink()) throw new Error('Video toolkit dependencies are a destination symlink; inspect before replacing them.');
    if (!dryRun) {
      if (HAS_RSYNC) run('rsync', ['-a', '--checksum', '--', `${sourceDeps}${path.sep}`, `${targetDeps}${path.sep}`], source);
      else await fs.cp(sourceDeps, targetDeps, { recursive: true, force: true, dereference: true });
      const dependencyFiles = await filesUnderWithLinks(sourceDeps);
      for (const file of dependencyFiles) if (await sha256(path.join(sourceDeps, file)) !== await sha256(path.join(targetDeps, file))) throw new Error(`Installed video dependency differs: ${file}`);
    }
  }
  return `Video toolkit: ${changed.length} of ${pairs.length} files updated, all verified by SHA-256.` +
    (await exists(sourceDeps) ? ' Built dependencies copied and verified.' : lockChanged || !deps ? ` Its dependencies ${deps ? 'changed' : 'are not installed'}: run npm --prefix "${to}" ci (from your npm mirror on an air-gapped network) before the next MP4 export.` : ' Dependencies unchanged.');
}

async function filesUnderWithLinks(directory, base = directory) {
  const result = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await filesUnderWithLinks(file, base));
    else if (entry.isFile() || entry.isSymbolicLink() && (await fs.stat(file)).isFile()) result.push(path.relative(base, file));
    else throw new Error(`Unexpected video dependency entry: ${file}`);
  }
  return result;
}

/**
 * Skills the sync manages are recorded in skills/.marginalia-managed.json.
 * A managed skill no longer shipped, or a file removed from a shipped skill,
 * is moved to a dated backup (never deleted). Skills the person added
 * themselves are left alone and listed.
 */
async function pruneSkills(source, destination, obsidian, dryRun) {
  const from = path.join(source, 'skills'), to = path.join(destination, 'skills');
  if (!await exists(to)) return null;
  const shipped = (await fs.readdir(from, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  let previous = [];
  try { previous = JSON.parse(await fs.readFile(path.join(to, SKILL_MANIFEST), 'utf8')).skills ?? []; } catch { previous = []; }
  const installed = (await fs.readdir(to, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name);
  const retired = installed.filter((n) => previous.includes(n) && !shipped.includes(n));
  const local = installed.filter((n) => !previous.includes(n) && !shipped.includes(n));
  const strays = [];
  for (const name of shipped) {
    if (!await exists(path.join(to, name))) continue;
    const want = new Set(await filesUnder(path.join(from, name)));
    for (const file of await filesUnder(path.join(to, name)).catch(() => [])) if (!want.has(file)) strays.push(path.join(name, file));
  }
  if (dryRun) {
    for (const n of retired) console.log(`would retire skill ${n}`);
    for (const f of strays) console.log(`would retire stale file skills/${f}`);
    return null;
  }
  const backup = path.join(obsidian, 'marginalia-update-backups', `skills-retired-${stamp()}`);
  for (const item of [...retired, ...strays]) {
    await fs.mkdir(path.dirname(path.join(backup, item)), { recursive: true });
    await fs.rename(path.join(to, item), path.join(backup, item));
  }
  await fs.writeFile(path.join(to, SKILL_MANIFEST), `${JSON.stringify({ skills: shipped, updated: new Date().toISOString() }, null, 2)}\n`);
  const parts = [`Skills: ${shipped.length} shipped (${shipped.join(', ')}).`];
  if (retired.length || strays.length) parts.push(`Retired ${retired.length} skill(s) and ${strays.length} stale file(s) to ${backup}.`);
  if (local.length) parts.push(`Kept your own: ${local.join(', ')}.`);
  return parts.join(' ');
}

/** Says which knowledge-work suite release the plugin uses (a link to the shared release, or its bundled copy). */
async function reportSuite(destination) {
  const suite = path.join(destination, 'knowledge-work-suite');
  if (!await exists(suite)) return;
  const real = await fs.realpath(suite).catch(() => null);
  if (!real) { console.log(`Knowledge-work suite: ${suite} is a broken link; point it at a release or remove it.`); return; }
  let release = 'unstamped';
  try { release = JSON.parse(await fs.readFile(path.join(real, '_SYNC_RELEASE.json'), 'utf8')).release ?? release; } catch { const m = /releases[\\/]([^\\/]+)[\\/]suite/.exec(real); if (m) release = m[1]; }
  const linked = (await fs.lstat(suite)).isSymbolicLink();
  console.log(`Knowledge-work suite: ${linked ? `linked to ${real}` : 'bundled copy'}, release ${release}.`);
}

function stamp() { return new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-'); }

async function main() {
  if (options.release && !options.sourceProvided) throw new Error('Release updates require --source with the downloaded release folder or ZIP.');
  // A downloaded release ZIP is staged here, in Node, so no Python, unzip or rsync is needed.
  let staged = null;
  if (!options.source) throw new Error(`No Marginalia checkout or release given. Pass --source PATH, set MARGINALIA_CHECKOUT, or put {"source": "..."} in ${SYNC_CONFIG}.`);
  if (!options.vault) throw new Error(`No vault given. Pass --vault PATH, set MARGINALIA_VAULT, or put {"vault": "..."} in ${SYNC_CONFIG}.`);
  if (/\.zip$/i.test(options.source)) {
    options.release = true;
    options.noBuild = true;
    options.syncPython = false;
    staged = await stageReleaseZip(options.source);
    console.log(`Staged release ZIP: ${staged}`);
    options.source = staged;
  }
  try {
    await install();
  } finally {
    if (staged) await fs.rm(staged, { recursive: true, force: true });
  }
}

async function install() {
  const source = await fs.realpath(options.source);
  if (options.release && await exists(path.join(source, '.marginalia-python'))) options.syncPython = true;
  const vault = await fs.realpath(options.vault);
  const metadata = JSON.parse(await fs.readFile(path.join(source, 'manifest.json'), 'utf8'));
  const packageInfo = options.release ? null : JSON.parse(await fs.readFile(path.join(source, 'package.json'), 'utf8'));
  if (metadata.id !== 'marginalia' || (!options.release && packageInfo.name !== 'marginalia')) throw new Error('Source is not the Marginalia plugin project.');
  if (typeof metadata.version !== 'string' || !/^\d+\.\d+\.\d+(?:\.\d+)?$/.test(metadata.version)) throw new Error('Release manifest needs a numeric major.minor.patch or major.minor.patch.revision version.');
  const obsidian = await fs.realpath(path.join(vault, '.obsidian'));
  if (!inside(vault, obsidian)) throw new Error('The .obsidian directory resolves outside this vault.');
  const plugins = path.join(obsidian, 'plugins');
  if (await exists(plugins) && !inside(obsidian, await fs.realpath(plugins))) throw new Error('The plugins directory resolves outside .obsidian.');
  const destination = path.join(plugins, 'marginalia');
  const installed = await exists(destination);
  const realDestination = installed ? await fs.realpath(destination) : destination;
  const linkedToSource = realDestination === source;
  if (!linkedToSource && !inside(vault, realDestination) && (!options.linkedTarget || await fs.realpath(options.linkedTarget) !== realDestination)) throw new Error('Plugin destination resolves outside the vault; inspect this installation before syncing.');
  if (!linkedToSource && (inside(source, realDestination) || inside(realDestination, source))) throw new Error('Source and destination overlap.');
  if (installed && await exists(path.join(destination, 'manifest.json'))) {
    const current = JSON.parse(await fs.readFile(path.join(destination, 'manifest.json'), 'utf8'));
    if (current.id !== metadata.id) throw new Error('Installed manifest belongs to another plugin.');
    const compare = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number);for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0); }return 0; };
    console.log(`Version: ${current.version} → ${metadata.version}`);
    // Free is always 0.x and Pro/Team 1.x or higher; a release manifest, when present, says so directly.
    // Free → paid is the normal upgrade after buying. Paid → Free turns paid features off, so it needs asking.
    const editionOf = async (dir, version) => {
      try { const e = JSON.parse(await fs.readFile(path.join(dir, 'RELEASE_MANIFEST.json'), 'utf8')).edition; if (e) return e === 'free' ? 'free' : 'paid'; } catch { /* no manifest: use the version */ }
      return Number(String(version ?? '').split('.')[0]) >= 1 ? 'paid' : 'free';
    };
    if (options.release) {
      const from = await editionOf(destination, current.version), to = await editionOf(source, metadata.version);
      if (from === 'paid' && to === 'free') {
        if (!options.allowEditionChange) throw new Error('This is the Free download, and this vault has Marginalia Pro or Team. Installing it would turn paid features off (settings and the key are kept). For a Pro or Team update, use the download from your update notice or key email. To switch to Free on purpose, add --allow-edition-change.');
        options.allowDowngrade = true;
        console.log('Edition: Pro/Team → Free, as requested. Paid features turn off; settings and the key are kept.');
      } else if (from === 'free' && to === 'paid') console.log('Edition: Free → Pro/Team. Paste your license key in Settings → Marginalia → License if it is not there yet.');
    }
    if (options.release && /^\d+\.\d+\.\d+(?:\.\d+)?$/.test(current.version ?? '') && compare(metadata.version, current.version) < 0 && !options.allowDowngrade) throw new Error('This release is older than the installed plugin. Use --allow-downgrade only when explicitly requested.');
  }
  console.log(`Source: ${source}\nVault: ${vault}\nPlugin: ${destination}`);
  // Knowledge-work suite first (developer checkouts): its own sync builds a verified
  // release and installs it everywhere, Marginalia's bundle included, so the build
  // below ships that release rather than an unchecked working copy.
  const suiteSync = path.join(source, '..', 'sync_knowledge_work.sh');
  if (options.suite && !options.release && !options.dryRun && await exists(suiteSync)) {
    const bash = spawnSync('bash', ['--version'], { stdio: 'ignore' }).status === 0;
    if (bash) { console.log('Knowledge-work suite: running sync_knowledge_work.sh (release, checks, every target).'); run('bash', [suiteSync], path.dirname(suiteSync)); }
    else console.log('Knowledge-work suite: bash is not available here; run the suite sync separately (scripts/sync_suite.py).');
  }
  if (!options.dryRun && !options.noBuild) run('npm', ['run', 'build'], source);
  if (options.dryRun) console.log('Dry run: build skipped; no files will be changed.');
  // Check every source artifact before the first destination write.
  const verifiedFiles = [];
  const files = FILES.filter(file => options.release ? file !== 'versions.json' && file !== 'RELEASE_MANIFEST.json' : file !== 'RELEASE_MANIFEST.json');
  if (options.release && await exists(path.join(source, 'versions.json'))) files.push('versions.json');
  if (options.release && await exists(path.join(source, 'RELEASE_MANIFEST.json'))) files.push('RELEASE_MANIFEST.json');
  for (const file of files) {
    if ((await fs.lstat(path.join(source, file))).isSymbolicLink()) throw new Error(`Release runtime file is a symlink: ${file}`);
    if (!(await fs.stat(path.join(source, file))).isFile() || (await fs.stat(path.join(source, file))).size === 0) throw new Error(`Missing build file: ${file}`);
    verifiedFiles.push(file);
  }
  DIRECTORIES = [...REQUIRED_DIRECTORIES];
  for (const directory of OPTIONAL_DIRECTORIES) {
    if (!await exists(path.join(source, directory))) continue;
    // An optional folder the person replaced with a link (for example
    // knowledge-work-suite -> ~/.claude/knowledge-work-suite) is their
    // choice: keep the link and skip it, never write through it.
    const target = path.join(destination, directory);
    if (!linkedToSource && await exists(target) && (await fs.lstat(target)).isSymbolicLink()) {
      console.log(`Kept your link ${directory} -> ${await fs.readlink(target)}; that folder was not synced.`);
      continue;
    }
    DIRECTORIES.push(directory);
  }
  for (const directory of DIRECTORIES) {
    if ((await fs.lstat(path.join(source, directory))).isSymbolicLink()) throw new Error(`Source asset directory is a symlink: ${directory}`);
    verifiedFiles.push(...(await filesUnder(path.join(source, directory))).map(file => path.join(directory, file)));
    if (!linkedToSource) await checkDestinationDirectories(path.join(destination, directory));
  }
  if (verifiedFiles.some(file => /(?:^|[\\/])(?:data\.json|analysis-runtime\.yaml|agent-sessions|tmp)(?:[\\/]|$)/i.test(file))) throw new Error('Release contains user settings or session data; refusing to replace it.');
  if (options.release && await exists(path.join(source, 'RELEASE_MANIFEST.json'))) {
    const release = JSON.parse(await fs.readFile(path.join(source, 'RELEASE_MANIFEST.json'), 'utf8'));
    if (release.schema !== 1 || release.platform !== `${process.platform}-${process.arch}` || release.version !== metadata.version) throw new Error('This release does not match this computer or its plugin version.');
    for (const [file, expected] of Object.entries(release.files ?? {})) {
      if (path.isAbsolute(file) || file.split(/[\\/]/).some(part => !part || part === '.' || part === '..')) throw new Error(`Unsafe release file: ${file}`);
      if (!verifiedFiles.includes(file) && !file.startsWith('video-toolkit/') && !file.startsWith('.marginalia-python/')) throw new Error(`Unexpected release file: ${file}`);
      if (!await exists(path.join(source, file)) || await sha256(path.join(source, file)) !== expected) throw new Error(`Release file is missing or changed: ${file}`);
    }
  }
  const requiredFonts = ['fonts/MarginaliaSans.ttf', ...['Regular','Medium','Italic','MediumItalic'].map(style => `fonts/Roboto/Roboto-${style}.ttf`)];
  for (const font of requiredFonts) if (!verifiedFiles.includes(font)) throw new Error(`Missing required font: ${font}`);
  if (!verifiedFiles.some(file => file.startsWith(`assets${path.sep}`))) throw new Error('Release assets are missing.');
  if (!linkedToSource) for (const file of FILES) {
    const target = path.join(destination, file);
    if (await exists(target) && (await fs.lstat(target)).isSymbolicLink()) throw new Error(`Managed destination file is a symlink: ${target}`);
  }
  if (options.syncPython) {
    if (!(await fs.stat(path.join(source, '.marginalia-python'))).isDirectory()) throw new Error('Source analysis environment is missing.');
    if (!linkedToSource) {
      const envDestination = path.join(destination, '.marginalia-python');
      if (await exists(envDestination) && (await fs.lstat(envDestination)).isSymbolicLink()) throw new Error('Destination Python environment is a symlink; inspect before replacing it.');
    }
  }
  const managed = [...verifiedFiles];
  if (options.toolkit && await exists(path.join(source, 'video-toolkit', 'render.mjs'))) {
    for (const file of TOOLKIT_FILES) if (await exists(path.join(source, 'video-toolkit', file))) managed.push(path.join('video-toolkit', file));
    for (const directory of TOOLKIT_DIRECTORIES) if (await exists(path.join(source, 'video-toolkit', directory))) managed.push(...(await filesUnder(path.join(source, 'video-toolkit', directory))).map(file => path.join('video-toolkit', directory, file)));
    if (await exists(path.join(source, 'video-toolkit', 'node_modules'))) managed.push(...(await filesUnderWithLinks(path.join(source, 'video-toolkit', 'node_modules'))).map(file => path.join('video-toolkit', 'node_modules', file)));
  }
  if (options.syncPython) managed.push(...(await filesUnderWithLinks(path.join(source, '.marginalia-python'))).map(file => path.join('.marginalia-python', file)));
  const managedSet = new Set(managed);
  let previousManaged = [];
  if (await exists(path.join(destination, MANAGED_FILES))) {
    const previous = JSON.parse(await fs.readFile(path.join(destination, MANAGED_FILES), 'utf8'));
    if (previous.schema !== 1 || !Array.isArray(previous.files)) throw new Error('Installed managed-file list is invalid; inspect before updating.');
    previousManaged = previous.files;
  }
  const safeManaged = file => typeof file === 'string' && file && !path.isAbsolute(file) && !file.split(/[\\/]/).some(part => !part || part === '.' || part === '..') && !['data.json', 'analysis-runtime.yaml', 'agent-sessions', 'tmp'].includes(file.split(/[\\/]/)[0].toLowerCase());
  if (![...managed, ...previousManaged].every(safeManaged)) throw new Error('Managed-file list includes a user or unsafe path; refusing to update.');
  const authoritative = new Set([...DIRECTORIES, ...(options.toolkit && await exists(path.join(source, 'video-toolkit', 'node_modules')) ? ['video-toolkit'] : []), ...(options.syncPython ? ['.marginalia-python'] : [])]);
  const retired = previousManaged.filter(file => !managedSet.has(file) && (file.split(/[\\/]/).length === 1 || authoritative.has(file.split(/[\\/]/)[0])));
  if (options.dryRun && !installed) {
    console.log(`Would create ${destination} and copy ${verifiedFiles.length} build/asset files${options.syncPython ? ' plus the Python environment' : ''}.`);
    return;
  }
  if (linkedToSource) {
    console.log('Plugin already links to this checkout; the build is installed in place. No copying needed.');
  } else {
    if (!options.dryRun && installed && options.release) {
      const backupRoot = path.join(obsidian, 'marginalia-update-backups');
      if (await exists(backupRoot) && (await fs.lstat(backupRoot)).isSymbolicLink()) throw new Error('Update backup folder is a symlink.');
      await fs.mkdir(backupRoot, { recursive: true });
      const backup = await fs.mkdtemp(path.join(backupRoot, `${metadata.version}-`));
      const originals = [];
      for (const file of FILES) if (await exists(path.join(destination, file))) originals.push(file);
      for (const directory of DIRECTORIES) if (await exists(path.join(destination, directory))) originals.push(...(await filesUnder(path.join(destination, directory))).map(file => path.join(directory, file)));
      for (const file of originals) {
        await fs.mkdir(path.dirname(path.join(backup, file)), { recursive: true });
        await fs.copyFile(path.join(destination, file), path.join(backup, file));
      }
      console.log(`Previous runtime backup: ${backup}`);
    }
    if (!options.dryRun) await fs.mkdir(destination, { recursive: true });
    // No deletion either way: data.json, sessions, tmp, local links and configuration are preserved.
    if (HAS_RSYNC) {
      const flags = options.dryRun ? ['-a', '--checksum', '--dry-run', '--itemize-changes'] : ['-a', '--checksum'];
      run('rsync', [...flags, '--', ...files.map(file => path.join(source, file)), `${destination}${path.sep}`], source);
      for (const directory of DIRECTORIES) {
        run('rsync', [...flags, '--', `${path.join(source, directory)}${path.sep}`, `${path.join(destination, directory)}${path.sep}`], source);
      }
      if (options.syncPython) {
        run('rsync', [...flags, '--', `${path.join(source, '.marginalia-python')}${path.sep}`, `${path.join(destination, '.marginalia-python')}${path.sep}`], source);
      }
    } else {
      await copyChanged(files.map(file => [path.join(source, file), path.join(destination, file)]), options.dryRun);
      for (const directory of DIRECTORIES) await copyChanged(await treePairs(path.join(source, directory), path.join(destination, directory)), options.dryRun);
      if (options.syncPython) await copyChanged(await treePairs(path.join(source, '.marginalia-python'), path.join(destination, '.marginalia-python')), options.dryRun);
    }
  }
  const toolkit = linkedToSource || !options.toolkit ? null : await syncToolkit(source, destination, obsidian, options.dryRun);
  const pruned = linkedToSource || !options.pruneSkills || !DIRECTORIES.includes('skills') ? null : await pruneSkills(source, destination, obsidian, options.dryRun);
  await reportSuite(destination);
  if (options.dryRun) return;
  for (const file of verifiedFiles) {
    const digest = async root => createHash('sha256').update(await fs.readFile(path.join(root, file))).digest('hex');
    if (await digest(source) !== await digest(destination)) throw new Error(`Installed file differs: ${file}`);
  }
  console.log(`Verified ${verifiedFiles.length} installed files by SHA-256.`);
  if (toolkit) console.log(toolkit);
  if (pruned) console.log(pruned);
  if (options.syncPython && !linkedToSource && !HAS_RSYNC) {
    for (const [from, to] of await treePairs(path.join(source, '.marginalia-python'), path.join(destination, '.marginalia-python'))) {
      if (await sha256(from) !== await sha256(to)) throw new Error(`Python environment differs after sync: ${to}`);
    }
    console.log('Python source files match; extra installed files are retained. Interpreter imports have not been checked.');
  } else if (options.syncPython && !linkedToSource) {
    const pending = spawnSync('rsync', ['-a', '--checksum', '--dry-run', '--itemize-changes', '--', `${path.join(source, '.marginalia-python')}${path.sep}`, `${path.join(destination, '.marginalia-python')}${path.sep}`], { encoding: 'utf8' });
    if (pending.error) throw pending.error;
    if (pending.status !== 0 || pending.stdout.trim()) throw new Error('Python environment differs after sync; inspect rsync output before retrying.');
    console.log('Python source files match; extra installed files are retained. Interpreter imports have not been checked.');
  }
  if (!linkedToSource) {
    const stale = [];
    for (const file of retired) if (await exists(path.join(destination, file))) {
      if ((await fs.lstat(path.join(destination, file))).isSymbolicLink()) throw new Error(`Retired managed file is a symlink: ${file}`);
      stale.push(file);
    }
    if (stale.length) {
      const backup = path.join(obsidian, 'marginalia-update-backups', `managed-retired-${stamp()}`);
      for (const file of stale) {
        await fs.mkdir(path.dirname(path.join(backup, file)), { recursive: true });
        await fs.rename(path.join(destination, file), path.join(backup, file));
      }
      console.log(`Retired ${stale.length} superseded runtime file(s) to ${backup}; files not previously managed were retained.`);
    }
    await fs.writeFile(path.join(destination, MANAGED_FILES), JSON.stringify({ schema: 1, files: [...managedSet].sort() }, null, 2) + '\n');
  }
  console.log('Update/sync complete. Reload Marginalia in Obsidian to load the updated files.');
}
main().catch(error => { console.error(`Sync failed: ${error.message}`); process.exitCode = 1; });
