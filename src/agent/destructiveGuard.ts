import { inPlaceRewriteReason, KEEP_ORIGINALS_EXTENSIONS } from './keepOriginals';

/**
 * Cross-platform detection of shell commands that would wipe/format a
 * whole drive or volume, or move/delete one of Marginalia's own protected
 * paths (the vault root, or any other path the caller flags). Used by BOTH
 * runtimes:
 *  - OpenCode (openCodeBridge.ts): exact-operand permission globs plus a
 *    pre-execution hook for wildcard operands and command chains, including
 *    Full Computer. Broad path-prefix globs are deliberately avoided.
 *  - Pi (permissionProfiles.ts): converted to JS source embedded in a
 *    generated extension that hooks `tool_call` and requires two separate
 *    `ctx.ui.confirm()` approvals before letting the command through.
 *
 * This is text-pattern matching on a shell command string, the same class
 * of guard Pi's own shipped example (`examples/extensions/permission-gate.ts`)
 * uses — it stops accidental/careless destructive commands, not a
 * deliberately obfuscated one (b64-encoded payloads, `$IFS` tricks, a
 * script file that does the deletion). That is a real limit, not an
 * oversight, and is worth keeping in mind when relying on this as "the"
 * safety boundary rather than one layer of it.
 */

export interface DestructivePattern {
  id: string;
  description: string;
  /** Case-insensitive; tested against the whole command string. */
  regex: RegExp;
  /**
   * OpenCode's `permission.shell` pattern syntax: `*` = zero or more chars,
   * `?` = one char (confirmed via opencode.ai/docs — "simple wildcard
   * matching", last-matching-rule-wins). Case sensitivity of OpenCode's own
   * matcher is NOT confirmed, so Windows-flavored entries below include
   * both a lowercase and a PascalCase variant rather than assuming either.
   */
  openCodeGlobs: string[];
}

/**
 * Tier A — drive/volume-level wipe, format, or partition-table tools. These
 * have no legitimate purpose for an Obsidian-vault coding assistant on any
 * platform, so they are flagged unconditionally, regardless of what (if
 * any) argument follows.
 */
export const DRIVE_WIPE_PATTERNS: DestructivePattern[] = [
  {
    id: 'diskutil-erase',
    description: 'macOS diskutil erase/reformat/partition',
    regex: /\bdiskutil\s+(erase(disk|volume)|reformat|partitiondisk|zerodisk)\b/i,
    openCodeGlobs: ['*diskutil*eraseDisk*', '*diskutil*eraseVolume*', '*diskutil*reformat*', '*diskutil*partitionDisk*', '*diskutil*zeroDisk*'],
  },
  {
    id: 'dd-to-device',
    description: 'dd writing directly to a raw device (/dev/...)',
    regex: /\bdd\b[^\n]*\bof=\/dev\//i,
    openCodeGlobs: ['*dd *of=/dev/*'],
  },
  {
    id: 'mkfs',
    description: 'mkfs (format a filesystem)',
    regex: /\bmkfs(\.\w+)?\b/i,
    openCodeGlobs: ['*mkfs*'],
  },
  {
    id: 'wipefs',
    description: 'wipefs (erase filesystem signatures)',
    regex: /\bwipefs\b/i,
    openCodeGlobs: ['*wipefs*'],
  },
  {
    id: 'blkdiscard',
    description: 'blkdiscard (discard an entire block device)',
    regex: /\bblkdiscard\b/i,
    openCodeGlobs: ['*blkdiscard*'],
  },
  {
    id: 'parted-destructive',
    description: 'parted rm/mklabel (repartition a disk)',
    regex: /\bparted\b[^\n]*\b(rm|mklabel)\b/i,
    openCodeGlobs: ['*parted*rm*', '*parted*mklabel*'],
  },
  {
    id: 'sgdisk-zap',
    description: 'sgdisk --zap (wipe a GPT partition table)',
    regex: /\bsgdisk\b[^\n]*--zap/i,
    openCodeGlobs: ['*sgdisk*--zap*'],
  },
  {
    id: 'fdisk-device',
    description: 'fdisk on a raw device',
    regex: /\bfdisk\s+\/dev\//i,
    openCodeGlobs: ['*fdisk*/dev/*'],
  },
  {
    id: 'windows-format',
    description: 'Windows format command',
    regex: /\bformat\s+[a-z]:/i,
    openCodeGlobs: ['*format *:*', '*FORMAT *:*'],
  },
  {
    id: 'windows-clear-disk',
    description: 'PowerShell Clear-Disk / Remove-Partition / Initialize-Disk',
    regex: /\b(clear-disk|remove-partition|initialize-disk)\b/i,
    openCodeGlobs: ['*clear-disk*', '*Clear-Disk*', '*remove-partition*', '*Remove-Partition*', '*initialize-disk*', '*Initialize-Disk*'],
  },
  {
    id: 'windows-diskpart',
    description: 'diskpart (interactive disk-partitioning tool)',
    regex: /\bdiskpart\b/i,
    openCodeGlobs: ['*diskpart*'],
  },
];

/**
 * Tier B — a recursive, forced delete whose target is a bare filesystem
 * root or home directory rather than some specific vault-relative path.
 * Deliberately narrow (exact root-like targets only) to avoid flagging
 * every ordinary `rm -rf ./scratch` a coding agent legitimately runs.
 */
export const ROOT_LIKE_TARGETS = ['/', '/*', '~', '~/*', '$HOME', '/Users', '/Users/*', '/home', '/home/*', '/Volumes', '/Volumes/*', 'C:\\', 'C:/', '/System', '/Library'];
const RM_FLAG_VARIANTS = ['-rf', '-fr', '-Rf', '-fR', '-r -f', '-f -r', '--recursive --force', '--force --recursive'];

/** Exact operand boundaries; wildcard operands are enforced by the tool hook. */
function generateRootDeleteOpenCodeGlobs(): string[] {
  const globs: string[] = [];
  for (const flag of RM_FLAG_VARIANTS) {
    for (const target of ROOT_LIKE_TARGETS.filter(t => !t.includes('*'))) {
      for (const operand of [target, `"${target}"`, `'${target}'`]) {
        for (const ending of ['', ' *', ';*', '&&*', '||*', '|*']) globs.push(`*rm ${flag} ${operand}${ending}`);
      }
    }
  }
  return globs;
}

export const ROOT_DELETE_OPENCODE_GLOBS = generateRootDeleteOpenCodeGlobs();

/** Splits a shell command into argv-like tokens, honoring simple quoting. Good enough for pattern-matching, not a full shell parser. */
export function tokenizeShellCommand(command: string): string[] {
  const tokens: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(command))) tokens.push(m[1] ?? m[2] ?? m[3]);
  return tokens;
}

function basename(token: string): string {
  return token.replace(/^.*[\\/]/, '');
}

/**
 * Short flags bundle (`-rf`, `-fr`), so a letter can be immediately
 * adjacent to another flag letter — a word-boundary regex like `\bf\b`
 * would miss `-rf` because `r` and `f` are adjacent, not boundary-separated.
 * Concatenate all short-flag tokens' letters and just check character
 * membership instead; long flags (`--recursive`, `--force`) are checked as
 * whole words separately.
 */
function hasFlagLetter(tokens: string[], letter: string, word: string): boolean {
  const shortFlagLetters = tokens
    .filter((t) => /^-[a-zA-Z]+$/.test(t))
    .join('')
    .toLowerCase();
  if (shortFlagLetters.includes(letter)) return true;
  return tokens.some((t) => t.toLowerCase() === `--${word}` || t.toLowerCase() === `--${word}=true`);
}

/** Tier B, available for callers that only need root-delete classification. OpenCode also runs the shared operand guard before execution. */
export function matchRootLikeRecursiveDelete(command: string): DestructivePattern | null {
  const tokens = tokenizeShellCommand(command);
  const verbIdx = tokens.findIndex((t) => /^(rm|remove-item|ri)$/i.test(basename(t)));
  if (verbIdx === -1) return null;
  const rest = tokens.slice(verbIdx + 1);
  const flagTokens = rest.filter((t) => t.startsWith('-'));
  const recursive = hasFlagLetter(flagTokens, 'r', 'recursive');
  const force = hasFlagLetter(flagTokens, 'f', 'force');
  if (!recursive || !force) return null;
  const targets = rest.filter((t) => !t.startsWith('-'));
  const rootLike = targets.some((t) => ROOT_LIKE_TARGETS.some((root) => normalizeForCompare(t) === normalizeForCompare(root)));
  if (!rootLike) return null;
  return {
    id: 'root-recursive-delete',
    description: `Recursive, forced delete targeting a filesystem root/home path (${targets.join(' ')})`,
    regex: /(?:)/,
    openCodeGlobs: [],
  };
}

function normalizeForCompare(p: string): string {
  return p.replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase();
}

/** Tier A + Tier B, run in order — the single entry point for "is this command a whole-drive/root wipe." */
export function matchDriveOrRootWipe(command: string): DestructivePattern | null {
  for (const pattern of DRIVE_WIPE_PATTERNS) {
    if (pattern.regex.test(command)) return pattern;
  }
  return matchRootLikeRecursiveDelete(command);
}

/**
 * Deliberately excludes short, ambiguous "aliases" like `ri`/`mi` — those
 * are not real, ubiquitous shell commands, and including them as bare
 * substrings would only add false-positive surface (e.g. matching inside
 * an unrelated argument) for no real detection benefit.
 */
const PROTECTED_PATH_VERBS = ['rm', 'rmdir', 'rd', 'del', 'mv', 'move', 'ren', 'rename', 'remove-item', 'move-item', 'rename-item'];

/**
 * Tier C — delete/move/rename operands that name the protected path itself
 * or its contents wildcard. Child files and similarly named siblings are
 * ordinary targets. Shell path resolution remains outside this text guard.
 */
export function matchProtectedPathMutation(command: string, protectedPaths: string[]): { path: string } | null {
  for (const protectedPath of protectedPaths) {
    if (shellMutationReason(command, [], [protectedPath], [])) return { path: protectedPath };
  }
  return null;
}

/**
 * OpenCode's glob syntax (`*`/`?` only, confirmed via opencode.ai docs) has
 * no word-boundary concept — a bare `*del*<path>*` pattern matches "del"
 * inside "model" just as readily as a real `del` command, and since this
 * whole map feeds a hard `deny` with no override, a false positive there
 * silently breaks an ordinary, unrelated command (verified live: a glob
 * built as del-then-wildcard-then-vault-path matched a plain
 * "cp new-model.md /vault/notes.md"). Each verb is
 * therefore required to appear as its own whitespace/shell-delimited
 * token — one glob per (left boundary × verb × trailing space) — rather
 * than as a bare substring. This trades a little recall (a verb glued
 * directly to a separator with no space, e.g. `;rm/vault` with no space
 * before the path) for not blocking ordinary commands, which matters more
 * for something that can't be appealed once denied.
 */
const SHELL_LEFT_BOUNDARIES = ['', ' ', ';', '&&', '||', '|'];

function protectedPathVerbGlobs(verb: string, pathVariant: string): string[] {
  if (/[?*]/.test(pathVariant)) return []; // checked literally by the tool hook
  return SHELL_LEFT_BOUNDARIES.flatMap(boundary =>
    [pathVariant, `"${pathVariant}"`, `'${pathVariant}'`].flatMap(operand =>
      ['', ' *', ';*', '&&*', '||*', '|*'].flatMap(ending =>
        ['', '* '].map(flags => `${boundary === '' ? '' : `*${boundary}`}${verb} ${flags}${operand}${ending}`))));
}

/** Combined glob list for OpenCode's `permission.shell` map: drive/root wipes plus protected-path mutations for the given paths, each entry to be set to "deny". */
export function buildOpenCodeDenyGlobs(protectedPaths: string[]): string[] {
  const globs: string[] = [...ROOT_DELETE_OPENCODE_GLOBS];
  for (const p of DRIVE_WIPE_PATTERNS) globs.push(...p.openCodeGlobs);
  for (const raw of protectedPaths) {
    if (!raw || !raw.trim()) continue;
    const variants = new Set([raw, raw.replace(/\\/g, '/'), raw.replace(/\//g, '\\')]);
    for (const variant of variants) {
      for (const verb of PROTECTED_PATH_VERBS) globs.push(...protectedPathVerbGlobs(verb, variant));
    }
  }
  return [...new Set(globs)];
}

/**
 * Serializes the drive/root-wipe regex list as JS source, for embedding
 * into the generated Pi extension file (a standalone script Pi loads
 * directly — it cannot `import` this TypeScript module, so the pattern
 * data crosses that boundary as a literal).
 */
export function serializeDriveWipePatternsForExtension(): string {
  return serializePatternsForExtension(DRIVE_WIPE_PATTERNS);
}

function serializePatternsForExtension(patterns: DestructivePattern[]): string {
  const entries = patterns.map((p) => `{ id: ${JSON.stringify(p.id)}, description: ${JSON.stringify(p.description)}, source: ${JSON.stringify(p.regex.source)}, flags: ${JSON.stringify(p.regex.flags)} }`);
  return `[${entries.join(', ')}]`;
}

/** Dependency-free guard shared with the generated OpenCode pre-execution hook.
 * Checks operands, not path prefixes. Like the other guards, this is not a shell sandbox.
 */
export function shellMutationReason(command: string, roots: string[], protectedPaths: string[], drivePatterns: { source: string; flags: string; description: string }[]): string | null {
  protectedPaths = protectedPaths.filter(p => p.trim());
  for (const pattern of drivePatterns) if (new RegExp(pattern.source, pattern.flags).test(command)) return pattern.description;
  const normal = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  // Split separators outside simple quotes so every command in a chain is checked.
  const tokens = command.match(/"[^"]*"|'[^']*'|&&|\|\||[;|\n]|[^\s;|&]+/g) ?? [];
  let segment: string[] = [];
  const check = (): string | null => {
    const verbIndex = segment.findIndex(t => /^(rm|rmdir|rd|del|mv|move|ren|rename|remove-item|move-item|rename-item|ri)$/i.test(t.replace(/^.*[\\/]/, '')));
    if (verbIndex < 0) return null;
    const verb = segment[verbIndex].replace(/^.*[\\/]/, '').toLowerCase();
    const operands = segment.slice(verbIndex + 1);
    const flags = operands.filter(t => t.startsWith('-'));
    const short = flags.filter(t => /^-[a-z]+$/i.test(t)).join('').toLowerCase();
    const recursive = short.includes('r') || flags.some(t => /^--recursive(?:=true)?$|^-recurse$/i.test(t));
    const force = short.includes('f') || flags.some(t => /^--force(?:=true)?$|^-force$/i.test(t));
    const targets = operands.filter(t => !t.startsWith('-'));
    if (/^(rm|remove-item|ri)$/.test(verb) && recursive && force && targets.some(t => roots.some(root => normal(t) === normal(root)))) return 'Deleting a filesystem root or home directory is blocked.';
    if (targets.some(t => protectedPaths.some(root => normal(t) === normal(root) || normal(t) === normal(root) + '/*'))) return 'Deleting or moving the vault root is blocked.';
    return null;
  };
  for (const token of [...tokens, ';']) {
    if (/^(;|&&|\|\||\||\n)$/.test(token)) { const reason = check(); if (reason) return reason; segment = []; }
    else segment.push(token.replace(/^(["'])(.*)\1$/, '$2'));
  }
  return null;
}

export function openCodeShellGuardSource(protectedPaths: string[], keepOriginals = false): string {
  const patterns = DRIVE_WIPE_PATTERNS.map(p => ({ source: p.regex.source, flags: p.regex.flags, description: p.description }));
  if (!keepOriginals) {
    return `const check = ${shellMutationReason.toString()};
export default async () => ({ "tool.execute.before": async (input, output) => {
  if (input.tool !== "bash" && input.tool !== "shell") return;
  const reason = check(String(output.args?.command ?? ""), ${JSON.stringify(ROOT_LIKE_TARGETS)}, ${JSON.stringify(protectedPaths)}, ${JSON.stringify(patterns)});
  if (reason) throw new Error(reason + " Marginalia stopped this command. Check the target and make a backup before using your computer's own tools if this is intentional.");
}});`;
  }
  // Keep originals: also refuse in-place rewrites of documents that existed before this agent started.
  return `import fs from "node:fs";
import path from "node:path";
const check = ${shellMutationReason.toString()};
const inPlace = ${inPlaceRewriteReason.toString()};
const startedAt = Date.now();
const kept = new Set(${JSON.stringify(KEEP_ORIGINALS_EXTENSIONS)});
const isOriginal = (p) => {
  if (!kept.has(path.extname(p).slice(1).toLowerCase())) return false;
  try { const s = fs.statSync(p); return s.isFile() && !(s.birthtimeMs > 0 && s.birthtimeMs >= startedAt - 1000); } catch { return false; }
};
export default async ({ directory = ${JSON.stringify(protectedPaths[0] ?? '.')} } = {}) => ({ "tool.execute.before": async (input, output) => {
  if (input.tool !== "bash" && input.tool !== "shell") return;
  const command = String(output.args?.command ?? "");
  const destructive = check(command, ${JSON.stringify(ROOT_LIKE_TARGETS)}, ${JSON.stringify(protectedPaths)}, ${JSON.stringify(patterns)});
  if (destructive) throw new Error(destructive + " Marginalia stopped this command. Check the target and make a backup before using your computer's own tools if this is intentional.");
  const reason = inPlace(command, String(output.args?.workdir ?? directory), isOriginal);
  if (reason) throw new Error(reason + " Ask the agent to use a file tool so you can review where the change goes.");
}});`;
}
