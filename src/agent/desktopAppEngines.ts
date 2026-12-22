import { existsSync, readdirSync, statSync } from 'fs';
import os from 'os';
import path from 'path';

/**
 * Engines that arrive with a vendor's desktop app, so a person who never
 * opens a terminal still gets one Marginalia can use. Checked 2026-12-02:
 *
 * - Claude desktop app (claude.com/download) keeps a complete Claude Code in
 *   its data folder: ~/Library/Application Support/Claude/claude-code/<version>/<id>/claude.app/Contents/MacOS/claude
 *   (seen on macOS: 2.1.330, `auth status` reported the app's claude.ai sign-in).
 * - ChatGPT/Codex desktop app (learn.chatgpt.com/codex/app, bundle com.openai.codex)
 *   ships ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex
 *   and keeps its sign-in in ${CODEX_HOME:-~/.codex}, the folder codex reads.
 * - OpenCode Desktop (opencode.ai/docs/#desktop): the current release runs its
 *   engine inside the app; its "v2" mode ships Resources/opencode-cli and
 *   copies it to <app data>/cli/<version>/opencode-cli. Both are looked for so
 *   it works as soon as that ships.
 *
 * macOS locations were read from the real apps. Windows and Linux locations
 * follow the same layout (Electron app data and resources folders) but are
 * not yet confirmed on those systems; every candidate is used only if the
 * file exists and answers `--version`.
 */

export type DesktopEngine = 'claude' | 'codex' | 'opencode';

function versionDirs(dir: string): string[] {
  try {
    return readdirSync(dir).filter((name) => !name.startsWith('.')).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })).map((name) => path.join(dir, name));
  } catch {
    return [];
  }
}

/** Files named `file` up to `depth` folders below `root`, newest version folders first. */
function findBelow(root: string, file: string, depth: number): string[] {
  if (depth < 0) return [];
  const direct = path.join(root, file);
  const found: string[] = [];
  try { if (statSync(direct).isFile()) found.push(direct); } catch { /* not here */ }
  for (const child of versionDirs(root)) {
    try { if (statSync(child).isDirectory()) found.push(...findBelow(child, file, depth - 1)); } catch { /* unreadable */ }
  }
  return found;
}

export function desktopAppCandidates(kind: DesktopEngine, home = os.homedir(), platform: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env): string[] {
  const exe = (name: string) => (platform === 'win32' ? `${name}.exe` : name);
  const appData = platform === 'darwin' ? path.join(home, 'Library', 'Application Support')
    : platform === 'win32' ? (env.APPDATA || path.join(home, 'AppData', 'Roaming'))
    : (env.XDG_CONFIG_HOME || path.join(home, '.config'));
  const localPrograms = path.join(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Programs');
  const out: string[] = [];
  if (kind === 'claude') {
    // <app data>/Claude/claude-code/<version>/<id>/... — the macOS binary sits in claude.app.
    for (const version of versionDirs(path.join(appData, 'Claude', 'claude-code'))) {
      for (const id of versionDirs(version)) {
        if (platform === 'darwin') out.push(path.join(id, 'claude.app', 'Contents', 'MacOS', 'claude'));
        else out.push(...findBelow(id, exe('claude'), 2));
      }
    }
  } else if (kind === 'codex') {
    // OpenAI's standalone installer: ${CODEX_HOME:-~/.codex}/packages/standalone/current/bin/codex
    // (seen on macOS 2026-12-07: current -> releases/0.155.1-x86_64-apple-darwin; ~/.local/bin/codex links here).
    // Found even when that link is missing or not on PATH. Windows is assumed to use the same layout.
    const standalone = path.join(env.CODEX_HOME || path.join(home, '.codex'), 'packages', 'standalone');
    out.push(path.join(standalone, 'current', 'bin', exe('codex')));
    for (const release of versionDirs(path.join(standalone, 'releases'))) out.push(path.join(release, 'bin', exe('codex')));
    const tail = ['Contents', 'Resources', 'codex-cli', 'CodexCLI.app', 'Contents', 'MacOS', 'codex'];
    if (platform === 'darwin') {
      // Apps run straight from Downloads (never moved to Applications) count too.
      for (const base of ['/Applications', path.join(home, 'Applications'), path.join(home, 'Downloads')]) for (const app of ['ChatGPT.app', 'Codex.app']) out.push(path.join(base, app, ...tail));
    } else {
      const roots = platform === 'win32' ? [path.join(localPrograms, 'ChatGPT'), path.join(localPrograms, 'Codex')] : ['/opt/ChatGPT', '/opt/Codex', '/usr/lib/chatgpt', '/usr/lib/codex'];
      for (const root of roots) out.push(...findBelow(path.join(root, 'resources', 'codex-cli'), exe('codex'), 3));
      if (platform === 'win32') {
        const local = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
        // OpenAI's Windows installer (chatgpt.com/codex/install[.]ps1): %LOCALAPPDATA%\Programs\OpenAI\Codex\bin.
        out.push(path.join(local, 'Programs', 'OpenAI', 'Codex', 'bin', exe('codex')));
        // Microsoft Store apps: a command alias, then the app folder itself (often unreadable; skipped then).
        out.push(path.join(local, 'Microsoft', 'WindowsApps', exe('codex')));
        const storeApps = path.join(env.ProgramFiles || 'C:\\Program Files', 'WindowsApps');
        for (const app of versionDirs(storeApps).filter((d) => /^OpenAI\./i.test(path.basename(d)))) out.push(...findBelow(path.join(app, 'app', 'resources', 'codex-cli'), exe('codex'), 3), ...findBelow(path.join(app, 'resources', 'codex-cli'), exe('codex'), 3));
      }
    }
  } else {
    if (platform === 'darwin') {
      for (const base of ['/Applications', path.join(home, 'Applications')]) out.push(path.join(base, 'OpenCode.app', 'Contents', 'Resources', 'opencode-cli'));
    } else {
      const roots = platform === 'win32' ? [path.join(localPrograms, 'OpenCode')] : ['/opt/OpenCode', '/usr/lib/opencode'];
      for (const root of roots) out.push(path.join(root, 'resources', exe('opencode-cli')));
    }
    for (const version of versionDirs(path.join(appData, 'OpenCode', 'cli'))) out.push(path.join(version, exe('opencode-cli')));
  }
  return out.filter((file, i) => out.indexOf(file) === i && existsSync(file));
}

/**
 * The desktop app to open so the person signs in there (no terminal), when
 * the engine Marginalia found lives inside that app. macOS only for now.
 */
export function desktopAppForEngine(executablePath: string, platform: NodeJS.Platform = process.platform): string | null {
  if (platform !== 'darwin') return null;
  const inApp = /^(.*?\.app)\/Contents\/Resources\/(?:codex-cli|opencode-cli)/.exec(executablePath);
  if (inApp) return inApp[1];
  if (/\/Application Support\/Claude\/claude-code\//.test(executablePath)) {
    for (const app of ['/Applications/Claude.app', path.join(os.homedir(), 'Applications', 'Claude.app')]) if (existsSync(app)) return app;
  }
  return null;
}
