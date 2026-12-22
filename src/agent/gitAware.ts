import { spawn } from 'child_process';
import { augmentedPath, findExecutable } from './runtimeDetector';

/** POSIX's /dev/null has no Windows equivalent — NUL is the actual device name there (confirmed: git for Windows, like every other Windows CLI tool, accepts NUL the same way *nix tools accept /dev/null). */
const NULL_DEVICE = process.platform === 'win32' ? 'NUL' : '/dev/null';

function runGit(args: string[], cwd: string): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const git = findExecutable('git');
    if (!git) {
      reject(new Error('git not found'));
      return;
    }
    // Both PATH and Path: Windows treats env var names case-sensitively
    // once Node hands them to CreateProcess, but the ambient env may
    // already carry "Path" (capital P only) — setting only "PATH" would
    // leave that original, non-augmented key as the one that actually
    // wins. Same defensive move as runtimeDetector.ts's probeVersion()
    // and docxEditorView.ts's spawn, for the identical reason.
    const child = spawn(git, args, { cwd, env: { ...process.env, PATH: augmentedPath(), Path: augmentedPath() }, windowsHide: true });
    let stdout = '';
    let stderr = '';
    // setEncoding decodes across chunk boundaries; per-chunk toString() would
    // garble any multi-byte character split between two chunks.
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => (stdout += chunk));
    child.stderr.on('data', (chunk: string) => (stderr += chunk));
    child.on('error', reject);
    // 'close' so stdout has fully drained before it's read.
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

/** Whether the vault root is (inside) a git working tree — checked once per pane-open, not per file, since it never changes mid-session. */
export async function isGitRepo(vaultPath: string): Promise<boolean> {
  try {
    const { code, stdout } = await runGit(['rev-parse', '--is-inside-work-tree'], vaultPath);
    return code === 0 && stdout.trim() === 'true';
  } catch {
    return false;
  }
}

/**
 * The working-tree diff for one file, relative to HEAD — covers both an
 * edit to a tracked file (real `git diff`) and a brand new untracked file
 * (git diff shows nothing for those, so this falls back to `git diff --no-index
 * /dev/null <file>` to still show something useful: the whole new file as
 * an addition, the same way `git add -N` + `git diff` would read).
 * Returns null when there is genuinely nothing to show (git missing, not
 * a repo, or a real git error) rather than throwing — this is a
 * "nice-to-have if available" UI affordance, not a hard requirement.
 */
export async function getFileDiff(vaultPath: string, absoluteFilePath: string): Promise<string | null> {
  try {
    const tracked = await runGit(['diff', '--no-color', '--', absoluteFilePath], vaultPath);
    if (tracked.code === 0 && tracked.stdout.trim()) return tracked.stdout;

    const status = await runGit(['status', '--porcelain', '--', absoluteFilePath], vaultPath);
    if (status.code === 0 && status.stdout.trim().startsWith('??')) {
      const untracked = await runGit(['diff', '--no-color', '--no-index', NULL_DEVICE, absoluteFilePath], vaultPath);
      // --no-index exits 1 when it successfully finds a difference (which
      // is always, comparing against the null device) — 1 is the expected
      // success case here, not an error.
      if (untracked.stdout.trim()) return untracked.stdout;
    }
    return null;
  } catch {
    return null;
  }
}
