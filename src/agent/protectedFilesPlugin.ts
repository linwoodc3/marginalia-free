import { PRIVATE_PLUGIN_FILES, PRIVATE_PLUGIN_FOLDERS, type ProtectedPaths } from './protectedPaths';

/**
 * Source for the OpenCode plugin that applies protectedPaths.ts to OpenCode's
 * own file tools (write, edit, patch, read), in every session on the server,
 * delegated helpers included. Self-contained: OpenCode loads it as a plain ES
 * module, so the path rules are written out again here (keep them in step
 * with protectedPaths.ts; test/protectedPaths.test.mjs checks both).
 *
 * A plugin, not a permission pattern: OpenCode matches edit patterns against
 * a path relative to its project root, which does not survive links, case
 * differences or a vault outside a git checkout. Registered last, so it sees
 * the path a keep-originals rewrite chose.
 */
export function openCodeProtectedFilesSource(paths: ProtectedPaths, privatePaths: string[] = [], vaultRoot?: string): string {
  return `import fs from "node:fs";
import path from "node:path";
const FOLD = process.platform === "darwin" || process.platform === "win32";
const realish = (p) => {
  const parts = [];
  let current = path.resolve(p);
  for (;;) {
    try { const real = fs.realpathSync(current); return parts.length ? path.join(real, ...parts.reverse()) : real; }
    catch { const parent = path.dirname(current); if (parent === current) return path.resolve(p); parts.push(path.basename(current)); current = parent; }
  }
};
const key = (p) => (FOLD ? realish(p).toLowerCase() : realish(p));
const within = (parent, child) => { const rel = path.relative(key(parent), key(child)); return rel === "" || (!!rel && !rel.startsWith("..") && !path.isAbsolute(rel)); };
const CONFIG_DIRS = ${JSON.stringify(paths.configDirs)};
const PLUGIN_DIR = ${JSON.stringify(paths.pluginDir)};
const FORUM = ${JSON.stringify(paths.forumFile)};
const PRIVATE_PATHS = ${JSON.stringify(privatePaths)};
const VAULT_ROOT = ${JSON.stringify(vaultRoot ?? null)};
const privateRefusal = (target) => PRIVATE_PATHS.some((blocked) => within(blocked, target))
  ? "This location is hidden in Marginalia Settings. To allow access, check Ignored drives and network folders or Private files and folders, then start a new chat."
  : null;
const writeRefusal = (target) => {
  if (VAULT_ROOT && !within(VAULT_ROOT, target)) return "This file points outside the vault. Vault only cannot change it.";
  const privateReason = privateRefusal(target);
  if (privateReason) return privateReason;
  if (CONFIG_DIRS.some((dir) => within(dir, target))) return "Marginalia: " + target + " is inside Obsidian's settings folder, which agents cannot change (files there can run as code or change Marginalia's own access rules). Tell the person what you wanted to change so they can do it themselves.";
  const forum = key(FORUM), t = key(target);
  if (t === forum || (t.startsWith(forum) && /^[-.]/.test(t.slice(forum.length)))) return "Marginalia: the agent forum is written only through the forum tools (marginalia_forum_post, marginalia_forum_check_source, marginalia_forum_update).";
  return null;
};
const readRefusal = (target) => {
  if (VAULT_ROOT && !within(VAULT_ROOT, target)) return "This file points outside the vault. Vault only cannot open it.";
  const privateReason = privateRefusal(target);
  if (privateReason) return privateReason;
  if (!PLUGIN_DIR) return null;
  if (${JSON.stringify(PRIVATE_PLUGIN_FILES)}.some((name) => key(target) === key(path.join(PLUGIN_DIR, name))) || ${JSON.stringify(PRIVATE_PLUGIN_FOLDERS)}.some((name) => within(path.join(PLUGIN_DIR, name), target))) return "Marginalia: " + target + " holds Marginalia's own settings, provider keys or access rules, so agents cannot read it. Ask the person if you need a setting.";
  return null;
};
export default async ({ directory = process.cwd() } = {}) => ({
  "tool.execute.before": async (input, output) => {
    const args = output.args ?? {};
    const tool = input.tool;
    const at = (p) => path.resolve(directory, String(p).trim());
    if ((tool === "write" || tool === "edit" || tool === "multiedit") && typeof args.filePath === "string") {
      const reason = writeRefusal(at(args.filePath));
      if (reason) throw new Error(reason);
    }
    if ((tool === "apply_patch" || tool === "patch") && typeof args.patchText === "string") {
      for (const m of args.patchText.matchAll(/^\\*\\*\\* (?:Add|Update|Delete) File: (.+)$|^\\*\\*\\* Move to: (.+)$/gm)) {
        const reason = writeRefusal(at(m[1] ?? m[2]));
        if (reason) throw new Error(reason);
      }
    }
    if (tool === "read" && typeof args.filePath === "string") {
      const reason = readRefusal(at(args.filePath));
      if (reason) throw new Error(reason);
    }
  },
  // OpenCode's read also lists a folder. Leave hidden locations out of that list, as Marginalia's own folder tools do.
  "tool.execute.after": async (input, output) => {
    if (input.tool !== "read" || !PRIVATE_PATHS.length || typeof output?.output !== "string") return;
    const text = output.output;
    const folder = /^<path>([\\s\\S]*?)<\\/path>\\n<type>directory<\\/type>/.exec(text);
    if (!folder) return;
    const dir = path.resolve(directory, folder[1]);
    let removed = 0;
    const filtered = text.replace(/(<entries>\\n)([\\s\\S]*?)(<\\/entries>)/, (_all, open, body, close) => open + body.split("\\n").filter((line) => {
      const name = line.replace(/[\\\\/]$/, "");
      if (!name || /^\\(.*\\)$/.test(name)) return true;
      if (privateRefusal(path.join(dir, name))) { removed++; return false; }
      return true;
    }).join("\\n") + close);
    if (removed) output.output = filtered.replace(/\\((\\d+) entries\\)/, (_m, n) => "(" + Math.max(0, Number(n) - removed) + " entries)");
  },
});
`;
}
