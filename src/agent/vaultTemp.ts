import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import path from 'path';

/**
 * Every "scratch work directory" Marginalia creates (system-prompt
 * instructions file, Office conversion work dirs, Share/Import bundle
 * work dirs, the read-only/vault permission guard's temp vault copy) used
 * `os.tmpdir()` — the OS-wide temp dir, outside the vault entirely. For a
 * user who wants a hard "nothing Marginalia touches ever leaves the
 * vault" guarantee (distinct from OpenCode's own `external_directory`
 * permission, which governs the AGENT's reads/writes, not Marginalia's
 * own scratch files), that's a real gap. This gives every one of those
 * call sites a vault-local equivalent instead.
 */
export function vaultTempRoot(vaultPath: string): string {
  const dir = path.join(vaultPath, '.obsidian', 'plugins', 'marginalia', 'tmp');
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** Vault-local equivalent of `mkdtempSync(path.join(os.tmpdir(), prefix))`. */
export function vaultMkdtemp(vaultPath: string, prefix: string): string {
  return mkdtempSync(path.join(vaultTempRoot(vaultPath), prefix));
}

/**
 * The one function every scratch-dir call site actually calls — branches
 * on the user's "Keep temporary files inside the vault" setting
 * (Settings → Vault capabilities) so the choice lives in one place rather
 * than each call site re-implementing the branch. `osTmpdir` is passed in
 * (not imported here) so this file has no dependency on `os` when the
 * vault-only path is taken.
 *
 * A vault that lives on a network/mapped drive (SMB share, NAS mount,
 * network home directory) can read fine but reject writes into
 * `.obsidian/plugins/marginalia/tmp` — different ACLs than the rest of
 * the vault, a share mounted read-only, or a permission model that
 * doesn't map cleanly to POSIX mkdtemp (EACCES/EPERM/EROFS, or on some
 * SMB clients EINVAL for the random-suffix directory create). Before this
 * fix, that one failure took down every feature that calls this function
 * — docx save, Office conversion, session share/import, the destructive-
 * guard and read-only-vault permission checks, the per-turn system-prompt
 * instructions file — each surfacing a raw Node error instead of the
 * feature just working. Falling back to the OS temp dir keeps those
 * features usable; it does knowingly break the "nothing ever leaves the
 * vault" guarantee for this one scratch dir, so it's logged rather than
 * silent, and the user's explicit "Test vault-only temp files" button in
 * Settings remains the authoritative way to confirm the guarantee holds
 * for their setup.
 */
export function scratchMkdtemp(vaultPath: string, vaultOnly: boolean, prefix: string, osTmpdir: string): string {
  if (!vaultOnly) return mkdtempSync(path.join(osTmpdir, prefix));
  try {
    return vaultMkdtemp(vaultPath, prefix);
  } catch (err) {
    console.warn(
      `Marginalia: could not create a vault-local scratch directory (${(err as Error).message}) — this usually ` +
        'means the vault is on a network/mapped drive that rejects writes into .obsidian/plugins/marginalia/tmp ' +
        'even though the vault itself is readable. Falling back to the OS temp directory for this operation; run ' +
        '"Test vault-only temp files" in Settings to check whether this affects your setup.',
    );
    return mkdtempSync(path.join(osTmpdir, prefix));
  }
}

/** Best-effort cleanup — callers should call this once the scratch dir's job is done, rather than leaving it for OS temp-dir cleanup (which a vault-local dir never gets). */
export function cleanupVaultTemp(dir: string): void {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // Best-effort — a locked file (e.g. still open in another process) shouldn't throw.
  }
}

/**
 * OpenCode is a SEPARATE process from Marginalia — vaultOnlyTempFiles only
 * ever governed what Marginalia's OWN code writes with Node's fs calls.
 * OpenCode keeps its own persistent storage independent of anything
 * Marginalia passes as a CLI arg: verified live that a real session left
 * a 24MB `opencode.db` (full session/message history), a `tool-output/`
 * directory (raw content from web fetches and other tool calls), and
 * logs at `~/.local/share/opencode` — entirely outside the vault, not
 * reachable by anything built above this file alone.
 *
 * Also verified live: OpenCode DOES honor `XDG_DATA_HOME`/
 * `XDG_CONFIG_HOME`/`XDG_CACHE_HOME` (a real run with those three env
 * vars pointed at a scratch dir put its entire opencode.db/config/cache
 * tree there instead, and left `~/.local/share/opencode` untouched).
 * NOT verified on Windows — XDG is a POSIX/freedesktop.org convention;
 * whatever path-resolution library OpenCode's Windows build uses may
 * ignore these and use %APPDATA%/%LOCALAPPDATA% unconditionally instead,
 * so those are set too as a second attempt, on the reasoning that
 * overriding them for this ONE child process's env cannot break anything
 * else running on the machine — but this half is a plausible attempt on
 * unverified ground, not a confirmed guarantee, unlike the XDG half.
 */
export function openCodeVaultEnvOverrides(vaultPath: string, vaultOnly: boolean): Record<string, string> {
  if (!vaultOnly) return {};
  const root = path.join(vaultTempRoot(vaultPath), 'opencode-storage');
  try {
    mkdirSync(path.join(root, 'data'), { recursive: true });
    mkdirSync(path.join(root, 'config'), { recursive: true });
    mkdirSync(path.join(root, 'cache'), { recursive: true });
    mkdirSync(path.join(root, 'state'), { recursive: true });
  } catch (err) {
    // Same network/mapped-drive failure mode as scratchMkdtemp above: the
    // vault is readable but this subfolder rejects writes. Returning {}
    // lets OpenCode fall back to its own default storage location
    // (~/.local/share/opencode) instead of failing agent startup outright.
    console.warn(
      `Marginalia: could not create the vault-local OpenCode storage directory (${(err as Error).message}) — ` +
        'falling back to OpenCode\'s default storage location outside the vault for this session.',
    );
    return {};
  }
  return {
    XDG_DATA_HOME: path.join(root, 'data'),
    XDG_CONFIG_HOME: path.join(root, 'config'),
    XDG_CACHE_HOME: path.join(root, 'cache'),
    XDG_STATE_HOME: path.join(root, 'state'),
    // Windows fallback, unverified — see doc comment above.
    APPDATA: path.join(root, 'config'),
    LOCALAPPDATA: path.join(root, 'cache'),
  };
}

export interface VaultTempTestResult {
  pass: boolean;
  /** The actual resolved absolute path checked — shown to the user as evidence, not just a pass/fail claim. */
  checkedPath: string;
  message: string;
}

/**
 * Runs the exact function every scratch-dir call site uses
 * (vaultMkdtemp — the vault-only branch of scratchMkdtemp), writes a real
 * probe file through it, and verifies the resulting path actually
 * resolves under the vault root before cleaning up — proof by doing it,
 * not by re-reading the source and trusting it's wired correctly
 * everywhere. Uses `path.resolve` + a separator-bounded prefix check (the
 * same pattern permissionProfiles.ts's vault guard uses) so a
 * lookalike-but-different path (e.g. a sibling folder that merely starts
 * with the same string) can't pass by accident — matters cross-platform,
 * since Windows path casing/separators need the same resolved comparison
 * POSIX does, not a raw string prefix check.
 */
export function testVaultOnlyTempFiles(vaultPath: string): VaultTempTestResult {
  let dir: string | null = null;
  try {
    const root = path.resolve(vaultTempRoot(vaultPath));
    dir = vaultMkdtemp(vaultPath, 'marginalia-selftest-');
    const probeFile = path.join(dir, 'probe.txt');
    writeFileSync(probeFile, 'marginalia vault-only temp self-test', 'utf8');

    const resolvedDir = path.resolve(dir);
    const rootWithSep = root.endsWith(path.sep) ? root : root + path.sep;
    const inside = resolvedDir === root || resolvedDir.startsWith(rootWithSep);

    return {
      pass: inside,
      checkedPath: probeFile,
      message: inside
        ? `Wrote a real test file and confirmed it landed inside the vault: ${probeFile}`
        : `Test file landed OUTSIDE the expected vault directory — got ${resolvedDir}, expected it under ${root}.`,
    };
  } catch (err) {
    return { pass: false, checkedPath: '', message: `Test could not run: ${(err as Error).message}` };
  } finally {
    if (dir) cleanupVaultTemp(dir);
  }
}
