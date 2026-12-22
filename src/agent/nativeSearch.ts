import { promises as fs } from 'fs';
import path from 'path';
import { isPrivatePath } from './privatePaths';

/**
 * File search for the agent with no ripgrep. OpenCode's own grep, glob and
 * skill tools run ripgrep and download it from GitHub when it isn't
 * installed, which fails on a network without internet; Marginalia turns
 * those tools off and offers these instead (find_files, search_text,
 * load_skill in its tool server). Plain Node, the same on Mac, Windows and
 * Linux. Bounded: never follows links, skips folders that are only noise,
 * and stops at a time and size budget instead of hanging.
 */

/** Folders that are never worth searching and can be huge. */
const SKIP_DIRS = new Set(['.git', 'node_modules', '.venv', 'venv', '__pycache__', '.marginalia-python', '.trash', '.Trash', '.DS_Store']);
const MAX_FILE_BYTES = 2 * 1024 * 1024;

/**
 * A glob as a regular expression: ** any folders, * and ? within a name,
 * {a,b} alternatives, [abc] sets. A pattern with no / matches the file name
 * at any depth, as ripgrep and .gitignore do.
 */
export function globToRegExp(pattern: string, caseSensitive = process.platform !== 'win32' && process.platform !== 'darwin'): { regex: RegExp; nameOnly: boolean } {
  const glob = pattern.replace(/\\/g, '/').replace(/^\.\//, '');
  const nameOnly = !glob.includes('/');
  let out = '';
  let depth = 0;
  for (let i = 0; i < glob.length; i += 1) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        const slashAfter = glob[i + 2] === '/';
        out += slashAfter ? '(?:.*/)?' : '.*';
        i += slashAfter ? 2 : 1;
      } else out += '[^/]*';
    } else if (c === '?') out += '[^/]';
    else if (c === '{') { out += '(?:'; depth += 1; }
    else if (c === '}' && depth > 0) { out += ')'; depth -= 1; }
    else if (c === ',' && depth > 0) out += '|';
    else if (c === '[') {
      const end = glob.indexOf(']', i + 1);
      if (end < 0) { out += '\\['; continue; }
      const body = glob.slice(i + 1, end).replace(/^!/, '^').replace(/\\/g, '\\\\');
      out += `[${body}]`;
      i = end;
    } else out += c.replace(/[.+^$()|\\]/g, '\\$&');
  }
  return { regex: new RegExp(`^${out}$`, caseSensitive ? '' : 'i'), nameOnly };
}

export function globMatches(compiled: { regex: RegExp; nameOnly: boolean }, relativePath: string): boolean {
  const normalized = relativePath.replace(/\\/g, '/');
  return compiled.regex.test(compiled.nameOnly ? normalized.slice(normalized.lastIndexOf('/') + 1) : normalized);
}

export interface WalkOptions {
  /** Folders (absolute) never entered, such as skills turned off in Settings. */
  blockedDirs?: string[];
  /** Include names starting with a dot. */
  hidden?: boolean;
  /** Stop after this long, reporting the search as partial. */
  timeBudgetMs?: number;
  maxFiles?: number;
}

function isInsideAny(dir: string, roots: string[]): boolean {
  return isPrivatePath(dir, roots);
}

/** Every file under root (relative paths with /), newest first is left to callers. Never follows links. */
async function walk(root: string, options: WalkOptions, onFile: (relative: string, absolute: string) => Promise<boolean> | boolean): Promise<{ partial: boolean; warnings: string[] }> {
  const blocked = options.blockedDirs ?? [];
  const deadline = Date.now() + (options.timeBudgetMs ?? 20_000);
  const maxFiles = options.maxFiles ?? 50_000;
  const warnings: string[] = [];
  let seen = 0;
  let partial = false;
  const queue: string[] = [root];
  while (queue.length) {
    const dir = queue.shift()!;
    if (isInsideAny(dir, blocked)) continue;
    let entries: import('fs').Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch (err) {
      if (dir === root) throw err;
      warnings.push(`${path.relative(root, dir) || '.'}: ${(err as NodeJS.ErrnoException).code ?? (err as Error).message}`);
      continue;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      if (!options.hidden && entry.name.startsWith('.')) continue;
      const absolute = path.join(dir, entry.name);
      if (isInsideAny(absolute, blocked)) continue;
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) queue.push(absolute);
        continue;
      }
      if (!entry.isFile()) continue;
      if (++seen > maxFiles || Date.now() > deadline) return { partial: true, warnings };
      const keepGoing = await onFile(path.relative(root, absolute).split(path.sep).join('/'), absolute);
      if (!keepGoing) { partial = true; return { partial, warnings }; }
    }
  }
  return { partial, warnings };
}

export interface FindResult {
  root: string;
  files: string[];
  truncated: boolean;
  partial: boolean;
  warnings: string[];
}

/** Files whose path matches a glob, newest first (like OpenCode's glob tool). */
export async function findFiles(root: string, pattern: string, options: WalkOptions & { limit?: number } = {}): Promise<FindResult> {
  const limit = Math.max(1, Math.min(options.limit ?? 100, 1000));
  const compiled = globToRegExp(pattern || '**/*');
  const hidden = options.hidden ?? /(^|\/)\./.test(pattern);
  const found: Array<{ file: string; mtime: number }> = [];
  let more = false;
  const { partial, warnings } = await walk(root, { ...options, hidden }, async (relative, absolute) => {
    if (!globMatches(compiled, relative)) return true;
    if (found.length >= limit * 5) { more = true; return false; }
    let mtime = 0;
    try { mtime = (await fs.stat(absolute)).mtimeMs; } catch { /* still list it */ }
    found.push({ file: relative, mtime });
    return true;
  });
  found.sort((a, b) => b.mtime - a.mtime || a.file.localeCompare(b.file));
  return { root, files: found.slice(0, limit).map((f) => f.file), truncated: more || found.length > limit, partial: partial && !more, warnings };
}

export interface SearchMatch {
  file: string;
  line: number;
  text: string;
}

export interface SearchResult {
  root: string;
  matches: SearchMatch[];
  filesSearched: number;
  truncated: boolean;
  partial: boolean;
  /** Set when the pattern wasn't a valid regular expression and was searched as plain text. */
  literalFallback?: boolean;
  warnings: string[];
}

/** Lines matching a regular expression (or plain text), in files under a folder or in one file. */
export async function searchText(
  target: string,
  pattern: string,
  options: WalkOptions & { include?: string; literal?: boolean; caseSensitive?: boolean; limit?: number } = {},
): Promise<SearchResult> {
  if (!pattern) throw new Error('Give the text or pattern to search for.');
  const limit = Math.max(1, Math.min(options.limit ?? 100, 1000));
  const flags = options.caseSensitive === false ? 'i' : '';
  let regex: RegExp;
  let literalFallback = false;
  const literal = (text: string) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
  if (options.literal) regex = literal(pattern);
  else {
    try { regex = new RegExp(pattern, flags); } catch { regex = literal(pattern); literalFallback = true; }
  }
  const include = options.include ? globToRegExp(options.include) : null;
  const matches: SearchMatch[] = [];
  let filesSearched = 0;
  let truncated = false;
  const searchFile = async (relative: string, absolute: string): Promise<boolean> => {
    if (include && !globMatches(include, relative)) return true;
    let data: Buffer;
    try {
      const stat = await fs.stat(absolute);
      if (stat.size > MAX_FILE_BYTES) return true;
      data = await fs.readFile(absolute);
    } catch { return true; }
    if (data.subarray(0, 8000).includes(0)) return true; // binary
    filesSearched += 1;
    const lines = data.toString('utf8').split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      regex.lastIndex = 0;
      if (!regex.test(lines[i])) continue;
      if (matches.length >= limit) { truncated = true; return false; }
      matches.push({ file: relative, line: i + 1, text: lines[i].length > 300 ? `${lines[i].slice(0, 300)}…` : lines[i] });
    }
    return true;
  };
  const stat = await fs.stat(target);
  if (stat.isFile()) {
    await searchFile(path.basename(target), target);
    return { root: path.dirname(target), matches, filesSearched, truncated, partial: false, ...(literalFallback ? { literalFallback } : {}), warnings: [] };
  }
  const { partial, warnings } = await walk(target, options, searchFile);
  return { root: target, matches, filesSearched, truncated, partial: partial && !truncated, ...(literalFallback ? { literalFallback } : {}), warnings };
}

export interface SkillEntry {
  name: string;
  description: string;
  /** Absolute path to SKILL.md. */
  location: string;
}

/** A skill's instructions and a few of its other files, like OpenCode's skill tool. */
export async function loadSkill(skills: SkillEntry[], name: string): Promise<{ name: string; content: string; baseDirectory: string; files: string[]; truncated: boolean }> {
  const wanted = name.trim().toLowerCase();
  const skill = skills.find((s) => s.name.toLowerCase() === wanted) ?? skills.find((s) => s.name.toLowerCase().endsWith(`:${wanted}`));
  if (!skill) {
    const close = skills.filter((s) => s.name.toLowerCase().includes(wanted)).slice(0, 5).map((s) => s.name);
    throw new Error(`No skill named “${name}” is turned on.${close.length ? ` Did you mean: ${close.join(', ')}?` : ''}`);
  }
  const raw = await fs.readFile(skill.location, 'utf8');
  const baseDirectory = path.dirname(skill.location);
  const files: string[] = [];
  await walk(baseDirectory, { hidden: false, maxFiles: 500, timeBudgetMs: 3000 }, (relative) => {
    if (relative !== 'SKILL.md') files.push(relative);
    return files.length < 10;
  }).catch(() => undefined);
  const limitChars = 100_000;
  return { name: skill.name, content: raw.length > limitChars ? raw.slice(0, limitChars) : raw, baseDirectory, files, truncated: raw.length > limitChars };
}
