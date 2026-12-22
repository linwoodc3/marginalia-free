import { existsSync } from 'fs';
import path from 'path';

/**
 * Keep originals: when the agent changes a document that already existed, the
 * change is saved as a new version next to it ("Report (v2).docx") and the
 * original stays byte-for-byte as it was. Only the person can turn this off
 * (Settings → Keep originals). Marginalia's own editors save the person's
 * edits in place and are not affected: this applies to agent tools only.
 *
 * Enforced in three places, all from this module:
 * - an OpenCode plugin that redirects `write`/`edit`/`apply_patch` on an
 *   existing file to a new version (verified live on 1.18.31: a rewritten
 *   `output.args.filePath` is honored and needs no fresh read);
 * - the shell guard, which refuses in-place rewrites (`sed -i`, `>` onto a
 *   file, `cp`/`mv` over one) of files that existed before the agent started;
 * - doc-tools.cjs, which saves to a new version when the agent's output
 *   path is an existing file (env MARGINALIA_KEEP_ORIGINALS=1).
 * Shell parsing is best-effort, like the destructive guard; a script that
 * opens a file for writing itself is covered by instructions only.
 */

export const KEEP_ORIGINALS_ENV = 'MARGINALIA_KEEP_ORIGINALS';

/**
 * Knowledge-work documents: the files people bring Marginalia to help with.
 * Notes, code, config and the agent's own scratch files are not versioned.
 */
export const KEEP_ORIGINALS_EXTENSIONS = [
  'docx', 'docm', 'dotx', 'doc', 'odt', 'rtf',
  'xlsx', 'xlsm', 'xls', 'ods', 'csv', 'tsv',
  'pptx', 'pptm', 'potx', 'ppt', 'odp',
  'pdf', 'eml', 'msg', 'oft', 'ics', 'vcf',
];

export function isKeptDocument(filePath: string): boolean {
  return KEEP_ORIGINALS_EXTENSIONS.includes(path.extname(filePath).slice(1).toLowerCase());
}

/** "Report.docx" → "Report (v2).docx"; "Report (v2).docx" → "Report (v3).docx"; skips names already taken. */
export function nextVersionPath(filePath: string, exists: (p: string) => boolean = existsSync): string {
  const dir = path.dirname(filePath);
  const ext = path.extname(filePath);
  let base = path.basename(filePath, ext);
  let n = 2;
  const numbered = base.match(/^(.*) \(v(\d+)\)$/);
  if (numbered) {
    base = numbered[1];
    n = Number(numbered[2]) + 1;
  }
  for (;; n++) {
    const candidate = path.join(dir, `${base} (v${n})${ext}`);
    if (!exists(candidate)) return candidate;
  }
}

export const KEEP_ORIGINALS_GUIDANCE =
  `Keep originals: never overwrite an existing document (${KEEP_ORIGINALS_EXTENSIONS.map((e) => `.${e}`).join(', ')}). When you change one, save the result as a new version ` +
  'beside it (for example "Report (v2).docx"); Marginalia does this automatically for the edit and write tools and ' +
  'doc-tools.cjs, and tells you the new name. Use that new file from then on, and tell the user both names. Keep the ' +
  "original's formatting, styles, theme and layout: change only what was asked, and patch the existing file (for Word, " +
  'docx-review-write for exact paragraph edits, docx-track-revision for a revised draft: both save a copy with tracked changes the person accepts or rejects) instead of rebuilding it from text. Never delete or rename an original. In shell commands and ' +
  'scripts, copy the file to a new version name first and change only the copy; in-place rewrites of existing files are ' +
  'refused. Only the user can allow overwriting, in Settings.';

/** Source for the OpenCode plugin. Self-contained: OpenCode loads it as a plain ES module. */
export function openCodeKeepOriginalsSource(vaultPath: string): string {
  return `import fs from "node:fs";
import path from "node:path";
// Same rule as nextVersionPath() in keepOriginals.ts (written out: a bundled function's imports are renamed).
const nextVersionPath = (filePath, exists) => {
  const dir = path.dirname(filePath), ext = path.extname(filePath);
  let base = path.basename(filePath, ext), n = 2;
  const numbered = base.match(/^(.*) \\(v(\\d+)\\)$/);
  if (numbered) { base = numbered[1]; n = Number(numbered[2]) + 1; }
  for (;; n++) { const candidate = path.join(dir, base + " (v" + n + ")" + ext); if (!exists(candidate)) return candidate; }
};
const startedAt = Date.now();
const kept = new Set(${JSON.stringify(KEEP_ORIGINALS_EXTENSIONS)});
const redirected = new Map();
const notes = new Map();
// A file this agent process created may change in place; one that existed before it may not.
const isOriginal = (p) => {
  if (!kept.has(path.extname(p).slice(1).toLowerCase())) return false;
  try { const s = fs.statSync(p); return s.isFile() && !(s.birthtimeMs > 0 && s.birthtimeMs >= startedAt - 1000); } catch { return false; }
};
const shown = (p) => { const r = path.relative(${JSON.stringify(vaultPath)}, p); return r && !r.startsWith("..") && !path.isAbsolute(r) ? r : p; };
const toVersion = (abs, copy) => {
  if (redirected.has(abs)) return redirected.get(abs);
  const version = nextVersionPath(abs, fs.existsSync);
  if (copy) fs.copyFileSync(abs, version);
  redirected.set(abs, version);
  return version;
};
export default async ({ directory = ${JSON.stringify(vaultPath)} } = {}) => ({
  "tool.execute.before": async (input, output) => {
    const args = output.args ?? {};
    const tool = input.tool;
    if ((tool === "write" || tool === "edit" || tool === "multiedit") && typeof args.filePath === "string") {
      const abs = path.resolve(directory, args.filePath);
      // Outside originals are handled by the host guard, which asks where to
      // save and creates a backup before allowing a direct change.
      const relative = path.relative(${JSON.stringify(vaultPath)}, abs);
      if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) return;
      if (!redirected.has(abs) && !isOriginal(abs)) return;
      const version = toVersion(abs, tool !== "write");
      args.filePath = version;
      notes.set(input.callID, "Marginalia kept the original: this change was saved as a new version, " + shown(version) + ". " + shown(abs) + " is unchanged. Use the new file from now on.");
      return;
    }
    if ((tool === "apply_patch" || tool === "patch") && typeof args.patchText === "string") {
      const saved = [];
      args.patchText = args.patchText.replace(/^\\*\\*\\* (Update|Delete) File: (.+)$/gm, (line, kind, file) => {
        const abs = path.resolve(directory, file.trim());
        if (!redirected.has(abs) && !isOriginal(abs)) return line;
        if (kind === "Delete") throw new Error("Marginalia keeps originals: deleting " + shown(abs) + " is not allowed. Only the user can do that.");
        const version = toVersion(abs, true);
        saved.push(shown(version) + " (original " + shown(abs) + " unchanged)");
        return "*** Update File: " + version;
      });
      if (/^\\*\\*\\* Move to:/m.test(args.patchText) && saved.length) throw new Error("Marginalia keeps originals: moving an existing file is not allowed. Save a new version instead.");
      if (saved.length) notes.set(input.callID, "Marginalia kept the originals: changes were saved as new versions: " + saved.join("; ") + ".");
    }
  },
  "tool.execute.after": async (input, output) => {
    const note = notes.get(input.callID);
    if (!note) return;
    notes.delete(input.callID);
    output.output = String(output.output ?? "") + "\\n\\n" + note;
  },
});
`;
}

/**
 * Best-effort check of a shell command for an in-place change to a file
 * that existed before the agent started. Returns why it is refused, or null.
 * Stringified into the shell guard, so it must stay self-contained.
 */
export function inPlaceRewriteReason(command: string, cwd: string, isOriginal: (p: string) => boolean): string | null {
  const resolve = (p: string) => (/^([a-zA-Z]:)?[\\/]/.test(p) ? p : `${cwd.replace(/[\\/]+$/, '')}/${p}`);
  const unquote = (t: string) => t.replace(/^(["'])(.*)\1$/, '$2');
  const refuse = (file: string) =>
    `Marginalia keeps originals: this would change "${file}" in place. Copy it to a new version (for example "name (v2).ext") and change the copy. Only the user can allow overwriting.`;
  for (const m of command.matchAll(/(?:^|[^>&\d])(?:\d)?>>?\|?\s*("[^"]+"|'[^']+'|[^\s;|&<>()]+)/g)) {
    const target = unquote(m[1]);
    if (target === '/dev/null' || target.startsWith('&')) continue;
    if (isOriginal(resolve(target))) return refuse(target);
  }
  const segments = command.split(/&&|\|\||[;|\n]/);
  for (const segment of segments) {
    const tokens = (segment.match(/"[^"]*"|'[^']*'|[^\s]+/g) ?? []).map(unquote);
    // POSIX tools plus their PowerShell and cmd equivalents (Windows), case-insensitive.
    const verbAt = tokens.findIndex((t) => /^(sed|gsed|perl|cp|mv|tee|truncate|install|rsync|set-content|add-content|out-file|copy-item|move-item|rename-item|sc|ac|cpi|mi|copy|move|ren|rename|xcopy|robocopy)$/i.test(t.replace(/^.*[\\/]/, '')));
    if (verbAt < 0) continue;
    const posixVerb = tokens[verbAt].replace(/^.*[\\/]/, '').toLowerCase();
    const verb = ({ 'set-content': 'tee', 'add-content': 'tee', 'out-file': 'tee', sc: 'tee', ac: 'tee', 'copy-item': 'cp', cpi: 'cp', copy: 'cp', xcopy: 'cp', robocopy: 'cp', 'move-item': 'mv', mi: 'mv', move: 'mv', 'rename-item': 'mv', ren: 'mv', rename: 'mv' } as Record<string, string>)[posixVerb] ?? posixVerb;
    const rest = tokens.slice(verbAt + 1);
    // Flags: -x, --x, and cmd's /Y. PowerShell names its parameters (-Path a -Destination b), so values stay in order.
    const operands = rest.filter((t) => !t.startsWith('-') && !/^\/[A-Za-z]{1,3}$/.test(t));
    if (verb === 'sed' || verb === 'gsed' || verb === 'perl') {
      if (!rest.some((t) => /^-[a-zA-Z]*i/.test(t) || t.startsWith('--in-place'))) continue;
      for (const t of operands) if (isOriginal(resolve(t))) return refuse(t);
    } else if (verb === 'tee' || verb === 'truncate') {
      for (const t of operands) if (isOriginal(resolve(t))) return refuse(t);
    } else {
      const dest = operands[operands.length - 1];
      if (operands.length >= 2 && dest && isOriginal(resolve(dest))) return refuse(dest);
      if (verb === 'mv') for (const t of operands.slice(0, -1)) if (isOriginal(resolve(t))) return refuse(t);
    }
  }
  return null;
}
