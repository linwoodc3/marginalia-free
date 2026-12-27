// Marginalia one-file installer (built with `bun build --compile`; see
// scripts/build-installer.mjs). For a fresh Mac (Intel or Apple silicon, one build each) with nothing installed:
//   1. Obsidian  — official 1.13.7 DMG (downloaded, or --obsidian-dmg), SHA-256 and
//                  Apple signature checked before it is copied to Applications.
//   2. OpenCode  — embedded binary written to ~/.opencode/bin, where Marginalia looks.
//   3. Vault     — created (default ~/Documents/Marginalia) and registered with Obsidian.
//   4. Marginalia — the embedded release ZIP installed by the shipped updater
//                  (skills/marginalia-obsidian-sync/scripts/sync.mjs), run by this same
//                  executable in bun mode (BUN_BE_BUN=1), so no Node is needed.
//   5. Python / R — asked for (or --python/--no-python, --with-r/--no-r). The release's own
//                  skills/marginalia-obsidian-sync/scripts/runtimes.mjs downloads them with
//                  pinned micromamba from exact, checksum-locked package lists, checks them,
//                  and registers them in the plugin's analysis-runtime.yaml.
//   6. Opens Obsidian on the vault.
// The person still clicks "Trust author and enable plugins" once (Obsidian keeps that
// switch in its own storage) and adds a model provider in Marginalia's first-run setup.
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, existsSync, promises as fs, statfsSync, accessSync, constants } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// Embedded by `bun build --compile` (scripts/build-installer.mjs stages these next to this file).
// @ts-ignore build-time files
import pluginZipFile from './marginalia-plugin.zip' with { type: 'file' };
// @ts-ignore
import opencodeFile from './opencode.bin' with { type: 'file' };
// @ts-ignore
import syncFile from './sync.mjs' with { type: 'file' };
// @ts-ignore
import releaseZipFile from './release-zip.mjs' with { type: 'file' };
const EMBEDDED: Record<string, string> = { 'marginalia-plugin.zip': pluginZipFile, 'opencode.bin': opencodeFile, 'sync.mjs': syncFile, 'release-zip.mjs': releaseZipFile };

const OBSIDIAN = {
  version: '1.13.7',
  url: 'https://github.com/obsidianmd/obsidian-releases/releases/download/v1.13.7/Obsidian-1.13.7.dmg',
  sha256: '05daa54f5e1a4458f75da29f8faaa17e8e37ae16998432537f674c626db99bce',
  identifier: 'md.obsidian',
  team: '6JSW4SJWN9',
};
// Set by scripts/build-installer.mjs (bun build --define), one installer per Mac architecture.
declare const MARGINALIA_PLATFORM: string;
const PLATFORM = MARGINALIA_PLATFORM;
const MAC_KIND = PLATFORM === 'darwin-arm64' ? 'Apple silicon Mac' : 'Intel Mac';
const NEEDED_BYTES = 3 * 1024 ** 3;

const HELP = `Marginalia installer (${MAC_KIND})

Installs Obsidian, OpenCode and Marginalia, sets up a vault and, if you choose,
Python and R for data analysis. Run it with no options for the defaults; it asks.

  --vault PATH          Vault folder (default: ~/Documents/Marginalia)
  --obsidian-dmg PATH   Use this Obsidian ${OBSIDIAN.version} DMG instead of downloading it
  --skip-obsidian       Do not install Obsidian
  --replace-opencode    Replace an OpenCode already in ~/.opencode/bin
  --apps-dir PATH       Where to put Obsidian.app (default: /Applications, or ~/Applications)
  --python / --no-python  Install Python for data analysis, or not, without asking
  --with-r / --no-r       Install R for R analysis, or not, without asking
  --no-open             Do not open Obsidian at the end
  --dry-run             Say what would happen and change nothing
  --help                Show this help
`;

type Options = { vault: string; dmg?: string; skipObsidian: boolean; replaceOpencode: boolean; appsDir?: string; open: boolean; dryRun: boolean; python?: boolean; r?: boolean };

function parse(argv: string[]): Options {
  const o: Options = { vault: path.join(os.homedir(), 'Documents', 'Marginalia'), skipObsidian: false, replaceOpencode: false, open: true, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => { const v = argv[++i]; if (!v || v.startsWith('--')) throw new Error(`${a} needs a path.`); return path.resolve(v.replace(/^~(?=\/|$)/, os.homedir())); };
    if (a === '--vault') o.vault = value();
    else if (a === '--obsidian-dmg') o.dmg = value();
    else if (a === '--apps-dir') o.appsDir = value();
    else if (a === '--skip-obsidian') o.skipObsidian = true;
    else if (a === '--replace-opencode') o.replaceOpencode = true;
    else if (a === '--no-open') o.open = false;
    else if (a === '--python') o.python = true;
    else if (a === '--no-python') o.python = false;
    else if (a === '--with-r') o.r = true;
    else if (a === '--no-r') o.r = false;
    else if (a === '--dry-run') o.dryRun = true;
    else if (a === '--help' || a === '-h') { console.log(HELP); process.exit(0); }
    else throw new Error(`Unknown option: ${a}. Run with --help.`);
  }
  return o;
}

const step = (n: number, text: string) => console.log(`\n[${n}/6] ${text}`);
const info = (text: string) => console.log(`      ${text}`);

function run(cmd: string, args: string[], opts: { env?: NodeJS.ProcessEnv; inherit?: boolean } = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', env: opts.env ?? process.env, stdio: opts.inherit ? 'inherit' : 'pipe' });
  if (r.error) throw r.error;
  return { code: r.status ?? 1, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim() };
}

function embedded(name: string): Blob {
  const file = EMBEDDED[name] ? Bun.file(EMBEDDED[name]) : undefined;
  if (!file || !file.size) throw new Error(`This installer is incomplete (missing ${name}). Download it again.`);
  return file;
}

async function sha256File(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

function writable(dir: string) { try { accessSync(dir, constants.W_OK); return true; } catch { return false; } }

function findObsidian(appsDir?: string) {
  // An explicit --apps-dir is the only place looked at.
  const places = appsDir ? [appsDir] : ['/Applications', path.join(os.homedir(), 'Applications')];
  return places.map((d) => path.join(d, 'Obsidian.app')).find((p) => existsSync(p));
}

async function installObsidian(o: Options, temp: string): Promise<string | undefined> {
  step(1, 'Obsidian');
  if (o.skipObsidian) { info('Skipped (--skip-obsidian).'); return findObsidian(o.appsDir); }
  const existing = findObsidian(o.appsDir);
  if (existing) { info(`Already installed: ${existing}`); return existing; }
  const appsDir = o.appsDir ?? (writable('/Applications') ? '/Applications' : path.join(os.homedir(), 'Applications'));
  if (o.dryRun) { info(`Would install Obsidian ${OBSIDIAN.version} into ${appsDir}${o.dmg ? ` from ${o.dmg}` : ' (download from GitHub)'}.`); return path.join(appsDir, 'Obsidian.app'); }
  let dmg = o.dmg;
  if (!dmg) {
    dmg = path.join(temp, `Obsidian-${OBSIDIAN.version}.dmg`);
    info(`Downloading Obsidian ${OBSIDIAN.version} (about 230 MB)...`);
    const res = await fetch(OBSIDIAN.url);
    if (!res.ok || !res.body) throw new Error(`Could not download Obsidian (HTTP ${res.status}). On a computer without internet, pass --obsidian-dmg with the DMG from ${OBSIDIAN.url}`);
    await Bun.write(dmg, res);
  }
  const hash = await sha256File(dmg);
  if (hash !== OBSIDIAN.sha256) throw new Error(`The Obsidian DMG is not the expected ${OBSIDIAN.version} release (SHA-256 ${hash}). Nothing was installed.`);
  info('Checked the download: SHA-256 matches the official release.');
  const mount = path.join(temp, 'obsidian-dmg');
  await fs.mkdir(mount, { recursive: true });
  const attach = run('hdiutil', ['attach', '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', mount, dmg]);
  if (attach.code !== 0) throw new Error(`Could not open the Obsidian DMG: ${attach.out}`);
  try {
    await fs.mkdir(appsDir, { recursive: true });
    const target = path.join(appsDir, 'Obsidian.app');
    const copy = run('ditto', [path.join(mount, 'Obsidian.app'), target]);
    if (copy.code !== 0) throw new Error(`Could not copy Obsidian into ${appsDir}: ${copy.out}`);
    const verify = run('codesign', ['--verify', '--deep', '--strict', target]);
    const details = run('codesign', ['-dv', target]).out;
    if (verify.code !== 0 || !details.includes(`Identifier=${OBSIDIAN.identifier}`) || !details.includes(`TeamIdentifier=${OBSIDIAN.team}`)) {
      await fs.rm(target, { recursive: true, force: true });
      throw new Error('The copied Obsidian app failed its Apple signature check, so it was removed.');
    }
    info(`Installed ${target} (Apple signature checked).`);
    return target;
  } finally {
    run('hdiutil', ['detach', mount, '-quiet']);
  }
}

async function installOpenCode(o: Options) {
  step(2, 'OpenCode (the agent Marginalia drives)');
  const dir = path.join(os.homedir(), '.opencode', 'bin');
  const target = path.join(dir, 'opencode');
  if (existsSync(target) && !o.replaceOpencode) {
    const v = run(target, ['--version']);
    info(`Already installed: ${target} (version ${v.code === 0 ? v.out : 'unknown'}). Kept it. Use --replace-opencode to replace it.`);
    return;
  }
  if (o.dryRun) { info(`Would write OpenCode to ${target}.`); return; }
  await fs.mkdir(dir, { recursive: true });
  const partial = `${target}.partial`;
  await Bun.write(partial, embedded('opencode.bin'));
  await fs.chmod(partial, 0o755);
  await fs.rename(partial, target);
  const v = run(target, ['--version']);
  if (v.code !== 0) throw new Error(`OpenCode was written to ${target} but does not run: ${v.out}`);
  info(`Installed ${target} (version ${v.out}).`);
}

async function prepareVault(o: Options) {
  step(3, 'Vault');
  info(o.vault);
  if (o.dryRun) { info(existsSync(o.vault) ? 'Would use this existing folder.' : 'Would create this folder.'); return; }
  await fs.mkdir(path.join(o.vault, '.obsidian'), { recursive: true });
  const welcome = path.join(o.vault, 'Welcome.md');
  if (!existsSync(welcome)) await fs.writeFile(welcome, '# Welcome\n\nOpen Marginalia from the left ribbon to start.\n');
  info('Ready.');
}

async function installPlugin(o: Options, temp: string) {
  step(4, 'Marginalia');
  const zip = path.join(temp, 'marginalia-plugin.zip');
  const scripts = path.join(temp, 'updater');
  if (o.dryRun) { info(`Would install Marginalia into ${path.join(o.vault, '.obsidian', 'plugins', 'marginalia')}.`); return; }
  info('Unpacking (about 1.1 GB once installed)...');
  await Bun.write(zip, embedded('marginalia-plugin.zip'));
  await fs.mkdir(scripts, { recursive: true });
  await Bun.write(path.join(scripts, 'sync.mjs'), embedded('sync.mjs'));
  await Bun.write(path.join(scripts, 'release-zip.mjs'), embedded('release-zip.mjs'));
  const env = { ...process.env, BUN_BE_BUN: '1', TMPDIR: temp };
  const r = run(process.execPath, [path.join(scripts, 'sync.mjs'), '--release', '--source', zip, '--vault', o.vault], { env, inherit: true });
  if (r.code !== 0) throw new Error('The Marginalia updater stopped (see its message above). Your vault was not otherwise changed.');
  const list = path.join(o.vault, '.obsidian', 'community-plugins.json');
  let enabled: string[] = [];
  try { enabled = JSON.parse(await fs.readFile(list, 'utf8')); } catch { /* new vault */ }
  if (!enabled.includes('marginalia')) await fs.writeFile(list, JSON.stringify([...enabled, 'marginalia'], null, 2) + '\n');
  info('Marked Marginalia as enabled in this vault.');
}

/** One question: 1 Python, 2 R, 3 both, 4 neither. The --python/--no-python/--with-r/--no-r flags, or no terminal, skip it. */
function chooseRuntimes(o: Pick<Options, 'python' | 'r'>, input: () => string | null = () => prompt('      Choose 1, 2, 3 or 4 [1]'), tty = process.stdin.isTTY): { python: boolean; r: boolean } {
  if (o.python !== undefined || o.r !== undefined || !tty) return { python: o.python ?? true, r: o.r ?? false };
  console.log('\n      Data analysis (charts, spreadsheets, statistics). Which would you like?');
  console.log('        1  Python (about 500 MB), recommended\n        2  R (about 600 MB)\n        3  Both\n        4  Neither (run this installer again later to add them)');
  for (;;) {
    const answer = (input() ?? '1').trim().toLowerCase();
    if (['', '1', 'python', 'p'].includes(answer)) return { python: true, r: false };
    if (['2', 'r'].includes(answer)) return { python: false, r: true };
    if (['3', 'both', 'b'].includes(answer)) return { python: true, r: true };
    if (['4', 'none', 'neither', 'n'].includes(answer)) return { python: false, r: false };
  }
}

async function installRuntimes(o: Options) {
  step(5, 'Python and R for data analysis');
  const { python, r } = chooseRuntimes(o);
  if (!python && !r) { info('Skipped. To add them later, run this installer again.'); return; }
  const plugin = path.join(o.vault, '.obsidian', 'plugins', 'marginalia');
  const script = path.join(plugin, 'skills', 'marginalia-obsidian-sync', 'scripts', 'runtimes.mjs');
  if (o.dryRun) { info(`Would install ${[python && 'Python', r && 'R'].filter(Boolean).join(' and ')} with the release's runtime installer.`); return; }
  if (!existsSync(script)) throw new Error('This Marginalia release has no runtime installer (runtimes.mjs).');
  const args = [script, '--plugin', plugin, ...(python ? ['--python'] : []), ...(r ? ['--r'] : []), ];
  const result = run(process.execPath, args, { env: { ...process.env, BUN_BE_BUN: '1' }, inherit: true });
  if (result.code !== 0) throw new Error('Installing Python or R stopped (see the message above). Marginalia is installed; run this installer again to retry.');
}

function obsidianRunning() { return run('pgrep', ['-x', 'Obsidian']).code === 0; }

async function openVault(o: Options, app?: string) {
  step(6, 'Open Obsidian');
  const config = path.join(os.homedir(), 'Library', 'Application Support', 'obsidian', 'obsidian.json');
  if (o.dryRun) { info(`Would register the vault in ${config}${o.open ? ' and open Obsidian' : ''}.`); return; }
  if (!obsidianRunning()) {
    let data: any = { vaults: {} };
    try { data = JSON.parse(await fs.readFile(config, 'utf8')); } catch { /* Obsidian never ran */ }
    data.vaults ??= {};
    const known = Object.values<any>(data.vaults).some((v) => path.resolve(v.path) === o.vault);
    if (!known) {
      for (const v of Object.values<any>(data.vaults)) v.open = false;
      data.vaults[randomBytes(8).toString('hex')] = { path: o.vault, ts: Date.now(), open: true };
      await fs.mkdir(path.dirname(config), { recursive: true });
      await fs.writeFile(config, JSON.stringify(data));
      info('Added the vault to Obsidian\'s vault list.');
    }
  }
  if (!o.open) { info('Not opening Obsidian (--no-open).'); return; }
  if (!app) { info('Obsidian is not installed, so it was not opened.'); return; }
  const r = obsidianRunning()
    ? run('open', [`obsidian://open?path=${encodeURIComponent(o.vault)}`])
    : run('open', ['-a', app]);
  info(r.code === 0 ? 'Opened.' : `Could not open Obsidian: ${r.out}`);
}

async function main() {
  const o = parse(process.argv.slice(2));
  console.log('Marginalia installer');
  if (`${process.platform}-${process.arch}` !== PLATFORM) throw new Error(`This installer is for the ${MAC_KIND} (${PLATFORM}); this computer is ${process.platform}-${process.arch}. Download the installer for this Mac.`);
  if (o.dmg && !existsSync(o.dmg)) throw new Error(`No file at ${o.dmg}.`);
  const free = statfsSync(os.homedir()); // the vault, OpenCode and temp files all live under home by default
  if (free.bavail * free.bsize < NEEDED_BYTES) throw new Error('Needs about 3 GB of free disk space.');
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'marginalia-install-'));
  try {
    const app = await installObsidian(o, temp);
    await installOpenCode(o);
    await prepareVault(o);
    await installPlugin(o, temp);
    await installRuntimes(o);
    await openVault(o, app);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
  console.log(`\n${o.dryRun ? 'Dry run finished. Nothing was changed.' : 'Done.'}

Next, in Obsidian:
  1. If Obsidian asks "Do you trust the author of this vault?", choose "Trust author and enable plugins".
     If it does not ask: Settings > Community plugins > Turn on community plugins, then switch on Marginalia.
  2. Open Marginalia from the left ribbon and add a model provider (an API key or sign-in) when it asks.`);
}

main().catch((error) => { console.error(`\nInstall stopped: ${error.message}`); process.exitCode = 1; });
