import { readdirSync, readFileSync } from 'fs';
import os from 'os';
import path from 'path';

/**
 * Where `npm install -g` (and the npm-style installers pnpm, Yarn, Bun) puts a
 * tool's command, on Windows, macOS and Linux. A GUI-launched Obsidian doesn't
 * get the terminal's PATH, so these are searched explicitly. Each folder also
 * holds (or sits next to) the `node` an npm script needs.
 *
 * Order: the user's own npm prefix first (NPM_CONFIG_PREFIX, then ~/.npmrc),
 * then npm's defaults, then Node version managers, then the other installers.
 * Folders that don't exist are harmless; augmentedPath() de-duplicates.
 */
export interface NpmPathInputs {
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  home?: string;
  /** Injected for tests. */
  listDir?: (dir: string) => string[];
  readText?: (file: string) => string;
}

const newestFirst = (names: string[]) => [...names].sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));

/** `prefix=...` from an .npmrc, with ~, $HOME / ${HOME} and %VAR% expanded; '' when absent. */
export function npmrcPrefix(text: string, home: string, env: NodeJS.ProcessEnv): string {
  const line = text.split(/\r?\n/).map(l => l.trim()).find(l => /^prefix\s*=/.test(l));
  if (!line) return '';
  let value = line.replace(/^prefix\s*=\s*/, '').replace(/^(['"])(.*)\1$/, '$2').trim();
  value = value.replace(/^~(?=$|[\\/])/, home)
    .replace(/\$\{(\w+)\}|\$(\w+)/g, (_, a: string | undefined, b: string | undefined) => { const name = a ?? b ?? ''; return env[name] ?? (name === 'HOME' ? home : ''); })
    .replace(/%(\w+)%/g, (_, name: string) => env[name] ?? '');
  return value;
}

export function npmGlobalBinDirs(inputs: NpmPathInputs = {}): string[] {
  const platform = inputs.platform ?? process.platform;
  const env = inputs.env ?? process.env;
  const home = inputs.home ?? os.homedir();
  const listDir = inputs.listDir ?? ((dir: string) => readdirSync(dir));
  const readText = inputs.readText ?? ((file: string) => readFileSync(file, 'utf8'));
  const win = platform === 'win32';
  const p = win ? path.win32 : path.posix;
  const list = (dir: string) => { try { return listDir(dir); } catch { return []; } };
  const dirs: string[] = [];

  // 1. The user's own npm prefix. npm puts commands in <prefix> on Windows, <prefix>/bin elsewhere.
  const prefixes = [env.NPM_CONFIG_PREFIX, env.npm_config_prefix];
  try { prefixes.push(npmrcPrefix(readText(p.join(home, '.npmrc')), home, env)); } catch { /* no .npmrc */ }
  for (const prefix of prefixes) if (prefix?.trim()) dirs.push(win ? prefix.trim() : p.join(prefix.trim(), 'bin'));

  if (win) {
    const appData = env.APPDATA ?? p.join(home, 'AppData', 'Roaming');
    const local = env.LOCALAPPDATA ?? p.join(home, 'AppData', 'Local');
    const programFiles = env.ProgramFiles ?? 'C:\\Program Files';
    // 2. npm's default global folder, and Node's own installers (nodejs.org MSI, winget, Chocolatey).
    dirs.push(p.join(appData, 'npm'), p.join(programFiles, 'nodejs'), p.join(local, 'Programs', 'nodejs'));
    // 3. Version managers. nvm-windows: the active-version link, then each installed version.
    if (env.NVM_SYMLINK) dirs.push(env.NVM_SYMLINK);
    const nvmHome = env.NVM_HOME ?? p.join(appData, 'nvm');
    for (const v of newestFirst(list(nvmHome).filter(n => /^v?\d/.test(n)))) dirs.push(p.join(nvmHome, v));
    dirs.push(p.join(env.VOLTA_HOME ?? p.join(local, 'Volta'), 'bin'), p.join(programFiles, 'Volta'));
    dirs.push(p.join(env.FNM_DIR ?? p.join(appData, 'fnm'), 'aliases', 'default'));
    // Scoop's nodejs / nodejs-lts: node itself, and the global prefix Scoop sets for npm.
    for (const app of ['nodejs', 'nodejs-lts']) dirs.push(p.join(home, 'scoop', 'apps', app, 'current'), p.join(home, 'scoop', 'apps', app, 'current', 'bin'), p.join(home, 'scoop', 'persist', app, 'bin'));
    // 4. Other installers.
    if (env.PNPM_HOME) dirs.push(env.PNPM_HOME);
    dirs.push(p.join(local, 'pnpm'), p.join(appData, 'pnpm'), p.join(local, 'Yarn', 'bin'), p.join(home, '.bun', 'bin'));
    return [...new Set(dirs)];
  }

  // 2. npm's defaults: Homebrew (Apple silicon, Intel Mac, Linux), the nodejs.org installer, distro packages.
  dirs.push('/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/home/linuxbrew/.linuxbrew/bin', p.join(home, '.linuxbrew', 'bin'));
  // Custom prefixes from npm's own docs and common guides.
  dirs.push(p.join(home, '.npm-global', 'bin'), p.join(home, '.npm-packages', 'bin'), p.join(home, '.local', 'bin'));
  // 3. Version managers. nvm: each installed version, newest first.
  const xdgConfig = env.XDG_CONFIG_HOME ?? p.join(home, '.config');
  const xdgData = env.XDG_DATA_HOME ?? p.join(home, '.local', 'share');
  for (const nvmDir of [...new Set([env.NVM_DIR, p.join(home, '.nvm'), p.join(xdgConfig, 'nvm')].filter((d): d is string => !!d))]) {
    const versions = p.join(nvmDir, 'versions', 'node');
    for (const v of newestFirst(list(versions))) dirs.push(p.join(versions, v, 'bin'));
  }
  if (env.N_PREFIX) dirs.push(p.join(env.N_PREFIX, 'bin'));
  dirs.push(p.join(env.VOLTA_HOME ?? p.join(home, '.volta'), 'bin'));
  for (const fnm of [env.FNM_DIR, p.join(xdgData, 'fnm'), p.join(home, '.fnm'), p.join(home, 'Library', 'Application Support', 'fnm')]) if (fnm) dirs.push(p.join(fnm, 'aliases', 'default', 'bin'));
  dirs.push(p.join(env.ASDF_DATA_DIR ?? p.join(home, '.asdf'), 'shims'), p.join(xdgData, 'mise', 'shims'), p.join(home, '.nodenv', 'shims'));
  // 4. Other installers.
  if (env.PNPM_HOME) dirs.push(env.PNPM_HOME);
  dirs.push(p.join(home, 'Library', 'pnpm'), p.join(xdgData, 'pnpm'), p.join(home, '.yarn', 'bin'), p.join(home, '.config', 'yarn', 'global', 'node_modules', '.bin'), p.join(home, '.bun', 'bin'));
  return [...new Set(dirs)];
}

const CODEX_TARGETS: Record<string, { pkg: string; triple: string }> = {
  'win32-x64': { pkg: 'codex-win32-x64', triple: 'x86_64-pc-windows-msvc' },
  'win32-arm64': { pkg: 'codex-win32-arm64', triple: 'aarch64-pc-windows-msvc' },
  'darwin-x64': { pkg: 'codex-darwin-x64', triple: 'x86_64-apple-darwin' },
  'darwin-arm64': { pkg: 'codex-darwin-arm64', triple: 'aarch64-apple-darwin' },
  'linux-x64': { pkg: 'codex-linux-x64', triple: 'x86_64-unknown-linux-musl' },
  'linux-arm64': { pkg: 'codex-linux-arm64', triple: 'aarch64-unknown-linux-musl' },
};

/**
 * The native Codex program inside an npm-installed @openai/codex, for a folder that
 * holds npm commands. npm's `codex` command is a Node script (codex[.]cmd on Windows,
 * which Marginalia can't start directly) that only finds and runs this file, so
 * running it directly works without Node and without a [.]cmd shim. Layout from
 * @openai/codex 0.174.0 bin/codex.js: <platform package>/vendor/<triple>/bin/codex[[.]exe].
 */
export function npmCodexExecutables(binDir: string, platform: NodeJS.Platform = process.platform, arch: string = process.arch): string[] {
  const target = CODEX_TARGETS[`${platform}-${arch}`];
  if (!target) return [];
  const win = platform === 'win32';
  const p = win ? path.win32 : path.posix;
  const exe = win ? 'codex.exe' : 'codex';
  // Windows: <prefix>\node_modules. Elsewhere: <prefix>/lib/node_modules, with <prefix> = binDir/..
  // (pnpm/Yarn/Bun keep their own stores; their commands are real files found by the normal search).
  const moduleRoots = win ? [p.join(binDir, 'node_modules')] : [p.join(binDir, '..', 'lib', 'node_modules'), p.join(binDir, '..', 'node_modules')];
  const out: string[] = [];
  for (const root of moduleRoots) {
    const codex = p.join(root, '@openai', 'codex');
    const vendorTail = ['vendor', target.triple, 'bin', exe];
    out.push(
      p.join(codex, 'node_modules', '@openai', target.pkg, ...vendorTail), // npm's nested optional dependency
      p.join(root, '@openai', target.pkg, ...vendorTail),                  // hoisted
      p.join(codex, ...vendorTail),                                        // older single-package layout
    );
  }
  return out;
}
