/**
 * Where Marginalia saves in the vault: one "Marginalia" folder, organized by
 * what the file is. Existing files elsewhere are never moved.
 */
export const MARGINALIA_FOLDERS = {
  root: 'Marginalia',
  /** Documents, decks, workbooks and pages the agent makes. */
  documents: 'Marginalia/Documents',
  /** Chat exports, kept previews and reports saved from the preview. */
  exports: 'Marginalia/Exports',
  research: 'Marginalia/Research',
  /** Working copies of files that live outside the vault. */
  outside: 'Marginalia/Outside files',
  /** The originals replaced by "Save back to original", kept just in case. */
  outsideBackups: 'Marginalia/Outside files/Backups',
  /** The agent's helper scripts and argument files. */
  scratch: 'Marginalia/Scratch',
  /** Plugins people build with the plugin coach: <name>/.claude-plugin/plugin.json and <name>/skills/. */
  plugins: 'Marginalia/Plugins',
  /** One folder per project, each with a "Project instructions.md". */
  projects: 'Marginalia/Projects',
} as const;

/** Formats the agent's deliverables are filed under Documents when it drops them in the vault root. */
export const DELIVERABLE_EXTENSIONS = [
  'docx', 'docm', 'doc', 'odt', 'rtf', 'xlsx', 'xlsm', 'xls', 'ods', 'csv', 'tsv',
  'pptx', 'pptm', 'ppt', 'odp', 'pdf', 'html', 'htm', 'eml',
];

export const ORGANIZE_GUIDANCE =
  `Where to save: put new documents, decks, workbooks, PDFs and web pages in "${MARGINALIA_FOLDERS.documents}/" unless the user names ` +
  `another folder. Put helper scripts, argument files and other working files in "${MARGINALIA_FOLDERS.scratch}/", never in the vault ` +
  'root. Create the folder if it is missing. Give files plain names that say what they are.';

/** Creates a vault folder and any missing parents through Obsidian, so it shows up at once. */
export async function ensureVaultFolder(app: { vault: { getAbstractFileByPath(p: string): unknown; createFolder(p: string): Promise<unknown> } }, folder: string): Promise<void> {
  let current = '';
  for (const part of folder.split('/')) {
    current = current ? `${current}/${part}` : part;
    if (!app.vault.getAbstractFileByPath(current)) await app.vault.createFolder(current).catch(() => undefined);
  }
}
