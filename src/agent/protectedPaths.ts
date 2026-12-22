import { realpathSync } from 'fs';
import path from 'path';
import { FORUM_FILE } from './workForum';
import { privatePathRefusal } from './privatePaths';

/**
 * Files no agent tool may change, whatever the access level:
 *
 * - Obsidian's settings folder. A file written under `plugins/` runs as code
 *   the next time Obsidian starts, and Marginalia's own settings there hold
 *   the access level and provider keys. An agent that could write here could
 *   raise its own access.
 * - The agent forum. Only the forum tools write it, so posts stay
 *   append-only and the host records who wrote each one.
 *
 * Agents also may not read Marginalia's settings (provider keys) or its temp
 * folder (the per-session access map and OpenCode config).
 *
 * Paths are compared after resolving links and, on macOS and Windows, without
 * case, because `.OBSIDIAN` names the same folder there.
 */
export interface ProtectedPaths {
  configDirs: string[];
  pluginDir: string | null;
  forumFile: string;
  yearNotesFile?: string;
  privatePaths?: string[];
}

const FOLD_CASE = process.platform === 'darwin' || process.platform === 'win32';

/** The real path of `p`, resolving links on the part that exists. */
function realish(p: string): string {
  const parts: string[] = [];
  let current = path.resolve(p);
  for (;;) {
    try {
      const real = realpathSync(current);
      return parts.length ? path.join(real, ...parts.reverse()) : real;
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return path.resolve(p);
      parts.push(path.basename(current));
      current = parent;
    }
  }
}

const key = (p: string) => (FOLD_CASE ? realish(p).toLowerCase() : realish(p));

function within(parent: string, child: string): boolean {
  const rel = path.relative(key(parent), key(child));
  return rel === '' || (!!rel && !rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * Where these live for one vault. `pluginDir` is where Marginalia's tool
 * server runs from (`<vault>/<config folder>/plugins/marginalia`); the config
 * folder is two levels up when that is inside the vault. `.obsidian` is
 * always included, so a renamed config folder does not open the default one.
 */
export function protectedPathsFor(vaultRoot: string, pluginDir?: string | null, privatePaths: string[] = []): ProtectedPaths {
  const configDirs = [path.join(vaultRoot, '.obsidian')];
  if (pluginDir) {
    const configDir = path.resolve(pluginDir, '..', '..');
    if (within(vaultRoot, configDir) && key(configDir) !== key(vaultRoot)) configDirs.push(configDir);
  }
  return { configDirs, pluginDir: pluginDir ?? null, forumFile: path.join(vaultRoot, FORUM_FILE), yearNotesFile: path.join(vaultRoot, 'Marginalia/Year Notes/records.json'), privatePaths };
}

/** Why an agent tool may not write `target`, or null when it may. */
export function writeRefusal(target: string, protectedPaths: ProtectedPaths): string | null {
  const privateReason = privatePathRefusal(target, protectedPaths.privatePaths ?? []);
  if (privateReason) return privateReason;
  if (protectedPaths.configDirs.some((dir) => within(dir, target))) {
    return "That is inside Obsidian's settings folder, which agents cannot change: files there can run as code or change Marginalia's own access rules. Choose a folder in the vault, or ask the person to make this change themselves.";
  }
  if (protectedPaths.yearNotesFile) {
    const managed = key(protectedPaths.yearNotesFile), candidate = key(target);
    if (candidate === managed || (candidate.startsWith(managed) && /^[-.]/.test(candidate.slice(managed.length)))) return 'That is the Year Notes record file. Use marginalia_year_notes to propose entries, or Open Year Notes to save a reviewed entry, so original wording and history stay intact.';
  }
  const forum = key(protectedPaths.forumFile);
  const t = key(target);
  if (t === forum || (t.startsWith(forum) && /^[-.]/.test(t.slice(forum.length)))) {
    return 'That is the agent forum. Only the forum tools (marginalia_forum_post, marginalia_forum_check_source, marginalia_forum_update) write to it, so every post keeps its author and history.';
  }
  return null;
}

/**
 * Where the chat stages files the person attaches (a copy of a file from
 * outside the vault, or a pasted image). It sits inside the session folder,
 * which is otherwise private, so the guards let agents read this one folder.
 */
export function attachmentsDirFor(sessionDir: string): string {
  return path.join(sessionDir, 'attachments');
}

/** True when `target` is a staged attachment, after resolving links. */
export function isAttachment(target: string, sessionDir: string): boolean {
  const dir = attachmentsDirFor(sessionDir);
  return key(target) !== key(dir) && within(dir, target);
}

/**
 * `command` with staged attachment paths replaced, so a shell check for
 * private folders does not refuse reading what the person attached. A command
 * that also contains `..` is returned unchanged, so it cannot climb out of
 * the attachments folder into the rest of the session folder.
 */
export function withoutAttachmentPaths(command: string, sessionDir: string, vaultRoot: string): string {
  if (command.includes('..')) return command;
  const dir = attachmentsDirFor(sessionDir);
  return [dir, path.relative(vaultRoot, dir)].reduce((out, p) => out.split(p).join('<attachments>'), command);
}

const MARGINALIA_SCRIPTS = ['doc-tools.cjs', 'marginalia-analysis-mcp.cjs', 'marginalia-research-mcp.cjs', 'marginalia-tool-shim.cjs'];

/**
 * `command` with Marginalia's own scripts replaced where node runs them. The
 * scripts live in the plugin folder, so running the documented
 * `node ".../doc-tools.cjs" docx-read args.json` after `mkdir` for the args
 * file looked like changing Obsidian's settings folder. Only a path right after
 * `node` is replaced; `cp x ".../doc-tools.cjs"` keeps it and is still refused.
 */
export function withoutScriptRuns(command: string, pluginDir: string | null | undefined): string {
  if (!pluginDir || command.includes('..')) return command;
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const scripts = MARGINALIA_SCRIPTS.map((name) => escape(path.join(pluginDir, name))).join('|');
  return command.replace(new RegExp(`(\\bnode(?:\\.exe)?["']?\\s+["']?)(?:${scripts})(?=["'\\s]|$)`, 'g'), '$1<marginalia-script>');
}

/** Why an agent tool may not read `target`, or null when it may. */
/**
 * Files in Marginalia's plugin folder that hold keys or passwords. Agents may not read them,
 * and shell commands may not name them. image-provider.json (image model key) was missing
 * until 2026-12-03; mail-accounts.json holds the built-in mail connector's app passwords.
 */
export const PRIVATE_PLUGIN_FILES = ['data.json', 'ignored-drive-changes.jsonl', 'image-provider.json', 'mail-accounts.json', 'microsoft-account.json', 'research-keys.json', 'transcription-provider.json', 'web-search.json', 'signed-in-browser.json'];
export const PRIVATE_PLUGIN_FOLDERS = ['tmp', 'codex-api-sign-in'];

export function readRefusal(target: string, protectedPaths: ProtectedPaths): string | null {
  const privateReason = privatePathRefusal(target, protectedPaths.privatePaths ?? []);
  if (privateReason) return privateReason;
  const dir = protectedPaths.pluginDir;
  if (!dir) return null;
  if (PRIVATE_PLUGIN_FILES.some((name) => key(target) === key(path.join(dir, name))) || PRIVATE_PLUGIN_FOLDERS.some((name) => within(path.join(dir, name), target))) {
    return "That is Marginalia's own settings or session file (it holds provider keys and access rules), so agents cannot read it. Ask the person if you need a setting.";
  }
  return null;
}
