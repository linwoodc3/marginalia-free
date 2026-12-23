import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, statSync, unlinkSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { standingApprovalRisk } from './permissionText';

/**
 * Folders and files outside the vault that the person approved for
 * reading, shared with the analysis tools (marginalia-analysis-mcp.cjs).
 *
 * OpenCode enforces the person's answers for its own tools; the analysis
 * server is a separate process that started before those answers, so
 * without this it kept refusing a folder the person had just allowed.
 * Marginalia writes each approval here as the exact scope OpenCode was
 * given, and the server reads these files on every call: an approval works
 * on the next call, and removing a saved approval stops it on the next call.
 *
 * Reading only: anything a tool saves still has to land inside the vault.
 * Home folders, whole drives and sign-in key folders are never recorded.
 */

export const READ_GRANTS_ENV = 'MARGINALIA_ANALYSIS_READ_GRANTS';
const GRANTS_DIR = 'permission-grants';
const VAULT_FILE = 'vault-reads.json';
/** Conversation files older than this are removed when a new one is written. */
const CONVERSATION_FILE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

/** Permissions whose approval means "may read here". */
const READ_PERMISSIONS = new Set(['external_directory', 'read']);

export function vaultGrantFile(pluginDir: string): string {
  return path.join(pluginDir, GRANTS_DIR, VAULT_FILE);
}

export function conversationGrantFile(pluginDir: string, conversationId: string): string {
  return path.join(pluginDir, GRANTS_DIR, `conversation-${conversationId.replace(/[^A-Za-z0-9_-]/g, '_')}.json`);
}

/**
 * The patterns of an approval that may be shared with the analysis tools:
 * read approvals only, minus anything too broad to grant standing access.
 */
export function readGrantPatterns(permission: string | undefined, patterns: string[] | undefined): string[] {
  if (!permission || !READ_PERMISSIONS.has(permission)) return [];
  return (patterns ?? []).filter((pattern) => pattern.trim() && !standingApprovalRisk(permission, [pattern]));
}

/**
 * One spelling per location: forward slashes, no Windows long-path prefix,
 * and case folded on Windows and macOS, whose usual disks treat
 * "Downloads" and "downloads" (and "C:" and "c:") as the same place.
 */
function normalize(p: string, platform: NodeJS.Platform = process.platform): string {
  const slashed = p.replace(/^\\\\\?\\/, '').replace(/\\/g, '/');
  return platform === 'win32' || platform === 'darwin' ? slashed.toLowerCase() : slashed;
}

/** A pattern naming a folder with a trailing separator covers what is inside it. */
function completePattern(pattern: string): string {
  return /[\\/]$/.test(pattern) ? `${pattern}*` : pattern;
}

/**
 * OpenCode's wildcard rule: `*` matches any run of characters (slashes
 * included) and `?` one character, over the whole path. Using the same rule
 * means the analysis tools allow exactly what OpenCode was told to allow.
 */
export function wildcardMatches(pattern: string, target: string): boolean {
  const source = normalize(completePattern(pattern)).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${source}$`, 's').test(normalize(target));
}

/** True when a grant covers this file, or this folder (a grant for "folder/*" covers listing the folder). */
export function grantCovers(patterns: string[], target: string): boolean {
  const resolved = path.resolve(target);
  return patterns.some((pattern) => wildcardMatches(pattern, resolved) || wildcardMatches(pattern, `${resolved}/x`));
}

/**
 * The same grants written against real locations too: a folder reached
 * through a link (macOS /var is /private/var; a synced drive may be a link)
 * must match whether a path names the link or where it leads.
 */
export function withRealLocations(patterns: string[]): string[] {
  const out = new Set(patterns);
  for (const pattern of patterns) {
    const wild = pattern.search(/[*?]/);
    let prefix = wild === -1 ? pattern : pattern.slice(0, wild);
    let rest = wild === -1 ? '' : pattern.slice(wild);
    // Walk up to the deepest folder that exists, then resolve it.
    while (prefix && prefix !== path.dirname(prefix)) {
      try {
        // realpath drops a trailing separator; keep it, or "sim/*" would become "sim*" and
        // also cover a sibling such as "sim-other".
        const resolved = realpathSync(prefix);
        const real = /[\\/]$/.test(prefix) && !/[\\/]$/.test(resolved) ? `${resolved}${path.sep}` : resolved;
        if (real !== prefix) out.add(`${real}${rest}`);
        break;
      } catch {
        rest = `${prefix.slice(path.dirname(prefix).length)}${rest}`;
        prefix = path.dirname(prefix);
      }
    }
  }
  return [...out];
}

export function readGrantFile(file: string): string[] {
  // A second try covers the moment a Windows fallback write is half done.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let text: string;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      return []; // No approvals yet.
    }
    try {
      const parsed = JSON.parse(text) as { patterns?: unknown };
      return Array.isArray(parsed.patterns) ? parsed.patterns.filter((p): p is string => typeof p === 'string' && p.length > 0) : [];
    } catch {
      pause(25);
    }
  }
  return [];
}

function pause(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * The grant files named in the environment. A JSON list, because a folder
 * name may contain ";" (Windows) or ":" (macOS); a plain PATH-style list is
 * still read.
 */
export function grantFilesFromEnv(value = process.env[READ_GRANTS_ENV] ?? ''): string[] {
  const trimmed = value.trim();
  if (trimmed.startsWith('[')) {
    try {
      const files = JSON.parse(trimmed) as unknown;
      return Array.isArray(files) ? files.filter((f): f is string => typeof f === 'string' && f.length > 0) : [];
    } catch {
      return [];
    }
  }
  return trimmed.split(path.delimiter).filter(Boolean);
}

/** Every pattern in the grant files named by the environment (separated like PATH). */
export function grantsFromEnv(value = process.env[READ_GRANTS_ENV] ?? ''): string[] {
  return withRealLocations(grantFilesFromEnv(value).flatMap(readGrantFile));
}

/**
 * A home folder or whole drive is never saved as a standing approval, but
 * the person can still allow it once from the card. That answer is kept
 * here for a few minutes, for the exact location only (a folder, not what
 * is inside it), so the call they just approved can go ahead. These are
 * matched by exact path, never as patterns: "/" must not mean "everything".
 */
const SHORT_GRANT_MS = 3 * 60 * 1000;
export function shortGrantFile(grantFile: string): string {
  return grantFile.replace(/\.json$/, '') + '.short.json';
}

function readShortGrants(file: string, now = Date.now()): string[] {
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as { entries?: Array<{ pattern?: unknown; until?: unknown }> };
    return (parsed.entries ?? []).filter(e => typeof e.pattern === 'string' && typeof e.until === 'number' && e.until > now).map(e => e.pattern as string);
  } catch {
    return [];
  }
}

/** True when the person allowed exactly this location a moment ago (see recordShortConversationGrant). */
export function shortGrantCovers(target: string, value = process.env[READ_GRANTS_ENV] ?? '', now = Date.now()): boolean {
  const wanted = normalize(path.resolve(target));
  let real = wanted;
  try { real = normalize(realpathSync(target)); } catch { /* missing: the tool reports it */ }
  return grantFilesFromEnv(value).some(file => readShortGrants(shortGrantFile(file), now).some(pattern => {
    const p = normalize(path.resolve(pattern));
    return p === wanted || p === real;
  }));
}

/** Records the broad read scopes that a standing grant leaves out. Returns what was recorded. */
export function recordShortConversationGrant(pluginDir: string, conversationId: string, permission: string | undefined, patterns: string[] | undefined, now = Date.now()): string[] {
  if (!permission || !READ_PERMISSIONS.has(permission)) return [];
  const exact = [...new Set((patterns ?? []).filter(p => p.trim() && standingApprovalRisk(permission, [p])).map(p => {
    const folder = p.replace(/[\\/]\*$/, '');
    return path.resolve(folder && !/^[A-Za-z]:$/.test(folder) ? folder : path.parse(p).root || p);
  }))];
  if (!exact.length) return [];
  const file = shortGrantFile(conversationGrantFile(pluginDir, conversationId));
  let entries: Array<{ pattern: string; until: number }> = [];
  try { entries = (JSON.parse(readFileSync(file, 'utf8')) as { entries?: typeof entries }).entries ?? []; } catch { /* none yet */ }
  entries = entries.filter(e => e.until > now && !exact.includes(e.pattern)).concat(exact.map(pattern => ({ pattern, until: now + SHORT_GRANT_MS })));
  mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify({ schema: 1, entries }, null, 2)}\n`);
  renameSync(temp, file);
  return exact;
}

/** Written to a temporary name, then renamed, so a reader never sees half a file. */
function writeGrantFile(file: string, patterns: string[]): void {
  mkdirSync(path.dirname(file), { recursive: true });
  const text = `${JSON.stringify({ schema: 1, patterns: [...new Set(patterns)].sort() }, null, 2)}\n`;
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, text);
  // On Windows a reader, antivirus or indexer can hold the file for a moment.
  for (let attempt = 0; ; attempt += 1) {
    try {
      renameSync(temp, file);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (attempt < 6 && (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES')) {
        pause(40 * (attempt + 1));
        continue;
      }
      writeFileSync(file, text); // Last resort; readers retry a half-written file.
      try { unlinkSync(temp); } catch { /* already gone */ }
      return;
    }
  }
}

/** Adds an approval's read scope to this conversation. Returns what was recorded. */
export function recordConversationGrant(pluginDir: string, conversationId: string, permission: string | undefined, patterns: string[] | undefined): string[] {
  const safe = readGrantPatterns(permission, patterns);
  if (!safe.length) return [];
  const file = conversationGrantFile(pluginDir, conversationId);
  writeGrantFile(file, [...readGrantFile(file), ...safe]);
  pruneOldConversationFiles(path.dirname(file), file);
  return safe;
}

/** Rewrites the vault-wide file from the saved approvals, so adding or removing one applies at once. */
export function syncVaultGrants(pluginDir: string, saved: { permission: string; patterns: string[]; scope?: string }[]): string[] {
  const patterns = saved.filter(grant => grant.scope === 'vault').flatMap((grant) => readGrantPatterns(grant.permission, grant.patterns));
  const file = vaultGrantFile(pluginDir);
  if (!patterns.length && !existsSync(file)) return [];
  writeGrantFile(file, patterns);
  return patterns;
}

function pruneOldConversationFiles(dir: string, keep: string): void {
  const now = Date.now();
  for (const name of readdirSync(dir)) {
    const file = path.join(dir, name);
    if (file === keep || !name.startsWith('conversation-')) continue;
    try {
      if (now - statSync(file).mtimeMs > CONVERSATION_FILE_MAX_AGE_MS) unlinkSync(file);
    } catch {
      // Already gone, or in use by another window: harmless.
    }
  }
}

/**
 * What to change when the operating system itself refuses a read (EPERM or
 * EACCES on a file the person approved), or null when nothing specific
 * applies.
 */
export function osAccessHint(file: string, code: string | undefined, platform: NodeJS.Platform = process.platform, home = os.homedir()): string | null {
  if (code !== 'EPERM' && code !== 'EACCES' && code !== 'EBUSY') return null;
  // The path rules of the system named, not of this one, so each branch can be checked anywhere.
  const p = platform === 'win32' ? path.win32 : path.posix;
  const lower = normalize(p.resolve(file), platform);
  if (platform === 'darwin') {
    const protectedFolder = ['Desktop', 'Documents', 'Downloads', 'Library/Mobile Documents', 'Library/CloudStorage']
      .find((folder) => lower.startsWith(`${normalize(p.join(home, folder), platform)}/`));
    if (protectedFolder) {
      const label = protectedFolder.startsWith('Library') ? 'iCloud Drive or the cloud folder' : protectedFolder;
      return `macOS is blocking Obsidian from ${label}. Open System Settings > Privacy & Security > Files and Folders, find Obsidian, and turn on ${label}. Then try again.`;
    }
    if (lower.startsWith('/volumes/')) return 'macOS is blocking Obsidian from this drive. Open System Settings > Privacy & Security > Files and Folders, find Obsidian, and turn on Removable Volumes or Network Volumes. Then try again.';
    return 'macOS is blocking this read. Check the file\'s permissions in Finder (Get Info > Sharing & Permissions), then try again.';
  }
  if (platform === 'win32') {
    if (code === 'EBUSY') return 'Another program has this file open (often Excel). Close it there, or wait for OneDrive to finish syncing, then try again.';
    return 'Windows is blocking this read. If the file is open in Excel or another program, close it. If Windows Security shows "Controlled folder access", allow Obsidian there (Windows Security > Virus & threat protection > Ransomware protection). Then try again.';
  }
  return null;
}

/**
 * Every read approval in this vault: the saved ones and those given in any
 * conversation. For opening a file the person already let Marginalia read
 * (a movie's or report's cited source), not for granting new access.
 */
export function approvedReadPatterns(pluginDir: string): string[] {
  const dir = path.join(pluginDir, GRANTS_DIR);
  let names: string[] = [];
  try { names = readdirSync(dir); } catch { return []; }
  return withRealLocations(names.filter((name) => name.endsWith('.json')).flatMap((name) => readGrantFile(path.join(dir, name))));
}
