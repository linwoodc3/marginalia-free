import { toText } from '../services/toText';
import { desktopAppCandidates } from './desktopAppEngines';
import { execFile } from 'child_process';
import { accessSync, statSync, constants as fsConstants } from 'fs';
import { npmGlobalBinDirs } from './npmGlobalPaths';
import os from 'os';
import path from 'path';
import type { RuntimeStatus } from './types';

const isWindows = process.platform === 'win32';

function envPathValue(): string {
  return [process.env.PATH, process.env.Path, process.env.path].find((value) => value && value.trim()) ?? '';
}

function pathListDelimiter(): string {
  return isWindows ? ';' : path.delimiter;
}

/**
 * Obsidian/Electron does not inherit the user's interactive shell PATH (no
 * .zshrc/.shellrc is sourced for a GUI-launched app on macOS/Linux, and on
 * Windows a GUI process similarly does not re-run the profile scripts a
 * fresh terminal would), so `pi` being on the user's terminal PATH does not
 * mean process.env.PATH sees it here. We probe process.env.PATH first, then
 * the same handful of common per-OS install directories, before giving up
 * and asking the user for an explicit path.
 */
const COMMON_BIN_DIRS = isWindows
  ? [
      path.join(process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'), 'npm'),
      path.join(process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'), 'pnpm'),
      path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'pnpm'),
      path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'Yarn', 'bin'),
      path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'Programs', 'nodejs'),
      path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'Marginalia', 'bin'),
      path.join(process.env.ProgramData ?? 'C:\\ProgramData', 'Marginalia', 'runtime', 'bin'),
      path.join(process.env.ProgramData ?? 'C:\\ProgramData', 'Marginalia', 'runtime', 'node'),
      path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32'),
      path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0'),
      'C:\\Program Files\\nodejs',
      path.join(os.homedir(), '.pi', 'bin'),
      path.join(os.homedir(), '.opencode', 'bin'),
      path.join(os.homedir(), '.bun', 'bin'),
      path.join(os.homedir(), '.local', 'bin'),
      path.join(os.homedir(), '.local', 'share', 'mise', 'shims'),
      // OpenCode's own docs list choco/scoop/npm as the three Windows
      // install paths (opencode.ai/docs) — npm is covered above via the
      // AppData\npm dir, these two are their own package managers'
      // conventional shim locations, confirmed against their own docs
      // (chocolatey.org, scoop[.]sh), not guessed.
      'C:\\ProgramData\\chocolatey\\bin',
      path.join(os.homedir(), 'scoop', 'shims'),
      path.join(os.homedir(), 'anaconda3', 'Scripts'),
      path.join(os.homedir(), 'miniconda3', 'Scripts'),
      // Git for Windows' own installer DOES add itself to PATH by default
      // (unlike the tools above) — these are only a fallback for whoever
      // unchecked that option, or an isolated/minimal PATH scenario, same
      // defensive reasoning as the rest of this list. `cmd` is Git's own
      // documented recommended PATH entry; `bin` is the alternate location
      // some installs use instead.
      'C:\\Program Files\\Git\\cmd',
      'C:\\Program Files\\Git\\bin',
      // Git for Windows installed for one user only (winget --scope user, or "Only for me").
      path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'Programs', 'Git', 'cmd'),
      // `cargo install ripgrep` (or any other cargo-installed tool) puts
      // its shim here regardless of platform — cargo's own default,
      // not guessed. Same directory added to the POSIX branch below.
      path.join(os.homedir(), '.cargo', 'bin'),
      // Every place npm (and pnpm, Yarn, Bun) puts global commands, incl. version managers.
      ...npmGlobalBinDirs(),
    ]
  : [
      '/opt/homebrew/bin',
      '/usr/local/bin',
      path.join(os.homedir(), '.local', 'bin'),
      path.join(os.homedir(), '.npm-global', 'bin'),
      path.join(os.homedir(), '.pi', 'bin'),
      path.join(os.homedir(), '.cargo', 'bin'),
      // Ubuntu/Debian's `snap install` convention — some distros' package
      // manager routes a tool through snap rather than apt, and snap's
      // own bin shims live here regardless of which specific package.
      '/snap/bin',
      // OpenCode's own install script (curl -fsSL https://opencode.ai/install
      // | shell) defaults to ~/.opencode/bin, falling back through
      // $OPENCODE_INSTALL_DIR / $XDG_BIN_DIR / $HOME/bin first — confirmed
      // against opencode.ai's own install-path priority order, not guessed.
      // Only the two concrete, always-the-same defaults are addable here;
      // OPENCODE_INSTALL_DIR/XDG_BIN_DIR are themselves user-set env vars,
      // already covered since we read process.env.PATH first.
      path.join(os.homedir(), '.opencode', 'bin'),
      path.join(os.homedir(), 'bin'),
      // Not just for pi/opencode themselves — this is also the PATH the
      // agent's OWN shell tool inherits (see piRuntime/openCodeRuntime
      // spawn env). Without these, a shell command like `python3` or
      // `pandoc` silently resolves to a different, tool-less install (or
      // nothing at all) than the one the user actually has set up, same
      // root cause as the earlier pi/node PATH bug.
      '/opt/anaconda3/bin',
      '/opt/anaconda3/condabin',
      path.join(os.homedir(), 'anaconda3', 'bin'),
      path.join(os.homedir(), 'miniconda3', 'bin'),
      // Linux package managers (apt/dnf/pacman) install to /usr/bin, which
      // is already on the base PATH — no extra dir needed there.
      // Every place npm (and pnpm, Yarn, Bun) puts global commands, incl. version managers.
      ...npmGlobalBinDirs(),
    ];

/**
 * npm/pnpm can leave the installed package intact while its top-level
 * `opencode[.]cmd` shim is missing. OpenCode ships a native executable inside
 * that package, so probe those real package locations as a fallback.
 */
function windowsOpenCodePackageBinDirs(): string[] {
  if (!isWindows) return [];
  const appData = process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming');
  const roots = [
    path.join(appData, 'npm', 'node_modules'),
    ...(process.env.NPM_CONFIG_PREFIX ? [path.join(process.env.NPM_CONFIG_PREFIX, 'node_modules')] : []),
  ];
  const pnpmHome = process.env.PNPM_HOME ?? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'pnpm');
  for (let version = 5; version <= 10; version += 1) roots.push(path.join(pnpmHome, 'global', String(version), 'node_modules'));

  const platformPackages = [
    `opencode-windows-${process.arch}`,
    `opencode-windows-${process.arch}-baseline`,
    'opencode-windows-x64',
    'opencode-windows-x64-baseline',
    'opencode-windows-arm64',
  ];
  return roots.flatMap((root) => [
    path.join(root, 'opencode-ai', 'bin'),
    ...platformPackages.map((name) => path.join(root, 'opencode-ai', 'node_modules', name, 'bin')),
  ]);
}

/**
 * On Windows, `npm install -g` creates a shim with an extension (pi[.]cmd,
 * pi[.]ps1, sometimes pi[.]exe) — there is no bare `pi` file the way there is on
 * macOS/Linux. Node doesn't apply PATHEXT resolution itself (that's a
 * cmd[.]exe/CreateProcess behavior for unqualified names), so a direct file
 * existence check has to try each PATHEXT candidate explicitly. Order
 * matters: prefer [.]exe/[.]cmd (directly/shell-invokable) over [.]ps1 (needs
 * PowerShell specifically).
 */
function candidateNames(binName: string): string[] {
  if (!isWindows) return [binName];
  const pathext = executableExtensions();
  // npm may leave an extensionless POSIX shim named `opencode` beside
  // `opencode[.]cmd`. It exists, so F_OK succeeds, but Windows CreateProcess
  // cannot execute it and reports ENOENT. Only return Windows-runnable
  // names here; never let the bare shim win detection.
  return pathext.map((ext) => `${binName}${ext}`);
}

function candidateDirs(): string[] {
  const fromPath = envPathValue().split(pathListDelimiter()).filter(Boolean);
  return [...fromPath, ...COMMON_BIN_DIRS, ...windowsOpenCodePackageBinDirs()];
}

/**
 * Exposed for Settings' diagnostic display only — when detection fails,
 * showing exactly which directories were actually searched (not just "not
 * found") lets a user on an unfamiliar or locked-down machine tell the
 * difference between "genuinely not installed" and "installed somewhere
 * this list doesn't cover yet," and hand a support request the concrete
 * list instead of re-deriving it from source.
 */
export function searchedDirectoriesForDiagnostics(): string[] {
  return [...new Set(candidateDirs())];
}

function executableExtensions(): string[] {
  if (!isWindows) return [''];
  const configured = (process.env.PATHEXT ?? '.EXE;.CMD;.BAT;.PS1')
    .split(';')
    .map((ext) => ext.trim().toLowerCase())
    .filter(Boolean)
    .map((ext) => (ext.startsWith('.') ? ext : `.${ext}`));
  // A [.]ps1 file is not directly executable through CreateProcess and this
  // runtime does not invoke PowerShell. Do not report it as a working
  // runtime merely because PATHEXT contains [.]PS1.
  return [...new Set(['.exe', '.cmd', '.bat', ...configured.filter((ext) => ext !== '.ps1')])];
}

function normalizeOverridePath(overridePath: string): string {
  const trimmed = overridePath.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function isExecutable(p: string): boolean {
  try {
    // Windows has no POSIX execute bit — fs.constants.X_OK there just
    // degrades to an existence check anyway, but pass F_OK explicitly so
    // intent is clear and this doesn't depend on that Node behavior.
    accessSync(p, isWindows ? fsConstants.F_OK : fsConstants.X_OK);
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

/** Finds an executable by name, honoring an explicit override path first. */
export function findExecutable(binName: string, overridePath?: string): string | null {
  if (overridePath && overridePath.trim()) {
    const normalized = normalizeOverridePath(overridePath);
    const ext = path.extname(normalized);
    const stem = isWindows && ext ? normalized.slice(0, -ext.length) : normalized;
    const overrideCandidates = isWindows
      ? ext
        ? [normalized, ...executableExtensions().map((candidateExt) => `${stem}${candidateExt}`)]
        : executableExtensions().map((candidateExt) => `${stem}${candidateExt}`)
      : [normalized];
    for (const candidate of overrideCandidates) {
      if (isExecutable(candidate)) return candidate;
    }
    for (const name of candidateNames(binName)) {
      const candidate = path.join(normalized, name);
      if (isExecutable(candidate)) return candidate;
    }
    return null;
  }
  const dirs = candidateDirs();
  // OpenCode ships a native Windows executable. Prefer it over a shell shim,
  // keeping prompts and paths out of cmd[.]exe whenever it is available.
  if (isWindows && binName === 'opencode') {
    for (const dir of dirs) {
      const executable = path.join(dir, 'opencode.exe');
      if (isExecutable(executable)) return executable;
    }
  }
  for (const dir of dirs) {
    for (const name of candidateNames(binName)) {
      const candidate = path.join(dir, name);
      if (isExecutable(candidate)) return candidate;
    }
  }
  return null;
}

/** True for the Windows shim extensions that require cmd[.]exe/shell invocation to run ([.]cmd/[.]bat), not [.]exe/[.]ps1. */
export function requiresShellToSpawn(executablePath: string): boolean {
  if (!isWindows) return false;
  const ext = path.extname(executablePath).toLowerCase();
  return ext === '.cmd' || ext === '.bat';
}

export function quoteForCmdExe(arg: string): string {
  if (!/[\s"&|<>()^%!]/.test(arg)) return arg;
  return `"${arg.replace(/\^/g, '^^').replace(/%/g, '^%').replace(/!/g, '^!').replace(/"/g, '""')}"`;
}

/**
 * `pi` (like most npm-installed CLIs) is a `#[!]/usr/bin[/]env node` script, so
 * running it depends on `node` being resolvable through the CHILD PROCESS'S
 * PATH — not on `pi`'s own location being known. A GUI-launched Obsidian
 * gets a minimal PATH from launchd (no .zshrc/.zprofile sourced, and often
 * not even the `/etc/paths`-derived one a Terminal gets via path_helper), so
 * `process.env.PATH` here can genuinely lack `/usr/local/bin` or
 * `/opt/homebrew/bin` even though a Terminal on the same machine has them.
 * Every process we spawn gets this augmented PATH explicitly rather than
 * trusting whatever Electron inherited.
 */
export function augmentedPath(): string {
  const fromPath = envPathValue().split(pathListDelimiter()).filter(Boolean);
  const merged = [...fromPath, ...COMMON_BIN_DIRS, ...windowsOpenCodePackageBinDirs()];
  return [...new Set(merged)].join(pathListDelimiter());
}

/**
 * The environment for probing an interpreter, minus anything that would make
 * it load code from outside its own folder (PYTHONPATH, PYTHONHOME, a
 * startup file, an activated conda or virtual environment).
 */
export function isolatedPythonEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const kept = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^(PYTHON|CONDA_|VIRTUAL_ENV$|__PYVENV_LAUNCHER__$)/i.test(key)),
  );
  return { ...kept, PATH: augmentedPath(), Path: augmentedPath(), PYTHONNOUSERSITE: '1', ...extra };
}

/**
 * Runs `<bin> --version` without blocking Obsidian. The probe takes about
 * 0.7 s for OpenCode (measured 2026-10-17), and used to run synchronously
 * on every message, freezing the window for that long each time.
 */
function probeVersion(executablePath: string): Promise<{ version: string | null; error?: string }> {
  const env = { ...process.env, PATH: augmentedPath(), Path: augmentedPath() };
  return new Promise((resolve) => {
    const done = (error: Error | null, stdout: string, stderr: string) => {
      if (error) {
        const code = (error as NodeJS.ErrnoException & { code?: unknown }).code;
        const message = typeof code === 'number' ? (stderr || stdout || `exit code ${toText(code)}`).trim().slice(0, 200) : error.message;
        resolve({ version: null, error: message });
        return;
      }
      resolve({ version: stdout.trim() || null });
    };
    try {
      if (requiresShellToSpawn(executablePath)) {
        execFile([executablePath, '--version'].map(quoteForCmdExe).join(' '), [], { timeout: 8000, encoding: 'utf8', env, shell: true, windowsHide: true }, done);
      } else {
        execFile(executablePath, ['--version'], { timeout: 8000, encoding: 'utf8', env, windowsHide: true }, done);
      }
    } catch (err) {
      resolve({ version: null, error: (err as Error).message });
    }
  });
}

/** Successful probes by binary, kept until that file changes (an update changes its size or time). */
const probeCache = new Map<string, { stamp: string; status: RuntimeStatus }>();

function fileStamp(executablePath: string): string | null {
  try {
    const s = statSync(executablePath);
    return `${s.size}:${s.mtimeMs}`;
  } catch {
    return null;
  }
}

/** Forget remembered probes, e.g. after a run failed because the binary was missing. */
export function forgetRuntimeDetection(): void {
  probeCache.clear();
}

/**
 * Finds the runtime and its version. A successful result is remembered until
 * the binary changes, so sending a message no longer waits for a version
 * probe. `fresh` forces a new probe (Settings and onboarding use it).
 */
export async function detectRuntime(binName: string, overridePath?: string, options: { fresh?: boolean } = {}): Promise<RuntimeStatus> {
  const executablePath = findExecutable(binName, overridePath);
  if (!executablePath) {
    return { installed: false, executablePath: null, version: null };
  }
  const stamp = fileStamp(executablePath);
  const key = `${binName}\u0000${executablePath}`;
  const cached = probeCache.get(key);
  if (!options.fresh && stamp && cached?.stamp === stamp) return cached.status;
  const { version, error } = await probeVersion(executablePath);
  const status: RuntimeStatus = { installed: !error, executablePath, version, error };
  if (status.installed && stamp) probeCache.set(key, { stamp, status });
  else probeCache.delete(key);
  return status;
}

export async function detectPi(overridePath?: string, options: { fresh?: boolean } = {}): Promise<RuntimeStatus> {
  return detectRuntime('pi', overridePath, options);
}

export async function detectOpenCode(overridePath?: string, options: { fresh?: boolean } = {}): Promise<RuntimeStatus> {
  const found = await detectRuntime('opencode', overridePath, options);
  if (found.installed || overridePath?.trim()) return found;
  // OpenCode Desktop's own engine (opencode-cli), when the app ships it (desktopAppEngines.ts).
  for (const candidate of desktopAppCandidates('opencode')) {
    const probed = await new Promise<RuntimeStatus>((resolve) => execFile(candidate, ['--version'], { timeout: 10000, windowsHide: true }, (error, stdout) =>
      resolve(error ? { installed: false, executablePath: candidate, version: null, error: error.message } : { installed: true, executablePath: candidate, version: String(stdout).trim() })));
    if (probed.installed) return probed;
  }
  return found;
}
