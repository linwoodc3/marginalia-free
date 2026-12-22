import { TFile, TFolder, type App } from 'obsidian';
import { ensureVaultFolder, MARGINALIA_FOLDERS } from './vaultLayout';

import { t } from '../i18n/t';
/**
 * A project is a folder under Marginalia/Projects with one instructions
 * note. New chats in a project get its instructions and save their files
 * in its folder. Nothing else is stored: rename or delete the folder and
 * the project changes with it.
 */

export const PROJECT_INSTRUCTIONS_FILE = 'Project instructions.md';
export const ACTIVE_PROJECT_KEY = 'marginalia-active-project';
/** Instructions longer than this are cut, so one long note can't crowd out the conversation. */
const INSTRUCTIONS_CHAR_LIMIT = 6000;

/** Folder names Obsidian and the common file systems accept. */
export function cleanProjectName(name: string): string {
  return name.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 80);
}

export function projectFolder(name: string): string {
  return `${MARGINALIA_FOLDERS.projects}/${name}`;
}

export function listProjects(app: App): string[] {
  const root = app.vault.getAbstractFileByPath(MARGINALIA_FOLDERS.projects);
  if (!(root instanceof TFolder)) return [];
  return root.children
    .filter((child): child is TFolder => child instanceof TFolder && !child.name.startsWith('.'))
    .map((folder) => folder.name)
    .sort((a, b) => a.localeCompare(b));
}

export async function createProject(app: App, rawName: string, instructions: string): Promise<string> {
  const name = cleanProjectName(rawName);
  if (!name) throw new Error(t('Give the project a name.'));
  if (listProjects(app).some((existing) => existing.toLowerCase() === name.toLowerCase())) {
    throw new Error(t("A project called “{0}” already exists.", name));
  }
  await ensureVaultFolder(app, projectFolder(name));
  const body = instructions.trim() || t('Write what Marginalia should know about this project: its goal, audience, sources and style.');
  await app.vault.create(`${projectFolder(name)}/${PROJECT_INSTRUCTIONS_FILE}`, `${body}\n`);
  return name;
}

export function projectInstructionsFile(app: App, name: string): TFile | null {
  const file = app.vault.getAbstractFileByPath(`${projectFolder(name)}/${PROJECT_INSTRUCTIONS_FILE}`);
  return file instanceof TFile ? file : null;
}

/** What a new chat in this project is told. Empty when there is no project or it was removed. */
export async function projectPrompt(app: App, name: string | null, vaultPath: string): Promise<string> {
  if (!name || !listProjects(app).includes(name)) return '';
  const file = projectInstructionsFile(app, name);
  const instructions = file ? (await app.vault.cachedRead(file)).trim() : '';
  const folder = `${vaultPath.replace(/[\\/]+$/, '')}/${projectFolder(name)}`;
  return [
    `This conversation is part of the project “${name}”. Project folder: ${folder}.`,
    `Save new files for this project in that folder unless the person names another place. Files already there are the project's working material; read them when they help.`,
    instructions ? `Project instructions from the person (follow them unless they conflict with safety rules):
${instructions.slice(0, INSTRUCTIONS_CHAR_LIMIT)}` : '',
  ].filter(Boolean).join('\n');
}
