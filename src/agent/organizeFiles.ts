import path from 'path';
import { DELIVERABLE_EXTENSIONS, MARGINALIA_FOLDERS } from '../services/vaultLayout';

/**
 * Organize files: a new document the agent drops straight into the vault
 * root is filed under Marginalia/Documents instead. Files saved into any
 * folder, existing files and anything that is not a deliverable are left
 * alone. Enforced by an OpenCode plugin (the write tool) and by
 * doc-tools.cjs (env MARGINALIA_ORGANIZE_ROOT); the prompt covers scripts.
 */

export const ORGANIZE_ROOT_ENV = 'MARGINALIA_ORGANIZE_ROOT';

/** Where a new file at `target` should go, or null to leave it. Pure, so doc-tools and tests share it. */
export function organizedPath(target: string, vaultRoot: string, exists: (p: string) => boolean): string | null {
  const resolved = path.resolve(target);
  // Windows paths are case-insensitive: C:\Vault and c:\vault are the same folder.
  const same = (a: string, b: string) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
  if (!same(path.dirname(resolved), path.resolve(vaultRoot))) return null;
  if (!DELIVERABLE_EXTENSIONS.includes(path.extname(resolved).slice(1).toLowerCase())) return null;
  if (exists(resolved)) return null;
  const filed = path.join(vaultRoot, MARGINALIA_FOLDERS.documents, path.basename(resolved));
  return exists(filed) ? null : filed;
}

export function openCodeOrganizeSource(vaultPath: string): string {
  return `import fs from "node:fs";
import path from "node:path";
const root = path.resolve(${JSON.stringify(vaultPath)});
const documents = path.join(root, ${JSON.stringify(MARGINALIA_FOLDERS.documents)});
const kinds = new Set(${JSON.stringify(DELIVERABLE_EXTENSIONS)});
const notes = new Map();
export default async ({ directory = root } = {}) => ({
  "tool.execute.before": async (input, output) => {
    if (input.tool !== "write" || typeof output.args?.filePath !== "string") return;
    const target = path.resolve(directory, output.args.filePath);
    const same = (a, b) => (process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b);
    if (!same(path.dirname(target), root) || !kinds.has(path.extname(target).slice(1).toLowerCase()) || fs.existsSync(target)) return;
    const filed = path.join(documents, path.basename(target));
    if (fs.existsSync(filed)) return;
    fs.mkdirSync(documents, { recursive: true });
    output.args.filePath = filed;
    notes.set(input.callID, "Marginalia filed this new document under " + path.relative(root, filed) + ". Use that path from now on.");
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
