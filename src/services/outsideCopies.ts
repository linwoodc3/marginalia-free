import { App, Modal, Notice, TFile } from 'obsidian';
import { copyFile, mkdir, stat } from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';
import { resolveAgentPaths } from '../agent/agentPaths';
import { nextVersionPath } from '../agent/keepOriginals';
import type { PermissionProfile } from '../types';
import { MARGINALIA_FOLDERS } from './vaultLayout';

/**
 * Working copies for Word, Excel and PowerPoint files outside the vault.
 * Marginalia's editors only open vault files, so "Edit in Marginalia" copies
 * the file into Marginalia/Outside files and edits the copy. The original
 * changes only when the person clicks "Save back to original", and the
 * version it replaces is kept in Outside files/Backups first.
 */

export { isOutsideVault, originalOf, workingCopyFor, type CopyEntry } from './outsideCopyIndex';
import { loadIndex, originalOf, saveIndex, type CopyEntry } from './outsideCopyIndex';

import { t } from '../i18n/t';
/** Saving back writes outside the vault, so only levels that allow outside files offer it. */
export function allowsSaveBack(profile: PermissionProfile): boolean {
  return profile === 'askFirst' || profile === 'fullComputer';
}

class ConfirmSaveBack extends Modal {
  constructor(app: App, private message: string, private onConfirm: () => void) {
    super(app);
  }
  onOpen(): void {
    this.titleEl.setText(t('Replace the original?'));
    this.contentEl.createEl('p', { text: t(this.message) });
    const actions = this.contentEl.createDiv({ cls: 'modal-button-container' });
    actions.createEl('button', { text: t('Replace original'), cls: 'mod-cta' }).onclick = () => {
      this.close();
      this.onConfirm();
    };
    actions.createEl('button', { text: t('Cancel') }).onclick = () => this.close();
  }
  onClose(): void {
    this.contentEl.empty();
  }
}

export async function saveBack(app: App, file: TFile, entry: CopyEntry, savedVaultPath = file.path): Promise<void> {
  const vaultPath = resolveAgentPaths(app).vaultPath;
  const backups = path.join(vaultPath, MARGINALIA_FOLDERS.outsideBackups);
  await mkdir(backups, { recursive: true });
  const ext = path.extname(entry.original);
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  // Local time, as the person reads a clock.
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}${pad(now.getMinutes())}`;
  let backup = path.join(backups, `${path.basename(entry.original, ext)} (before save ${stamp})${ext}`);
  if (existsSync(backup)) backup = nextVersionPath(backup);
  if (existsSync(entry.original)) await copyFile(entry.original, backup);
  await copyFile(path.join(vaultPath, savedVaultPath), entry.original);
  const index = await loadIndex(app);
  index[file.path] = { ...entry, originalMtimeMs: (await stat(entry.original)).mtimeMs };
  await saveIndex(app, index);
  new Notice(t("Saved back to {0}. The version it replaced is in {1}.", entry.original, MARGINALIA_FOLDERS.outsideBackups), 8000);
}

/**
 * "Save back to original" for an editor's status row. Shown only for a
 * working copy, and only when the access level allows files outside the
 * vault. Always confirms first; the editor's pending changes save first.
 */
export function renderSaveBackButton(
  parent: HTMLElement,
  opts: { app: App; file: () => TFile | null; save: () => Promise<unknown>; dirty: () => boolean; profile: () => PermissionProfile; savedVaultPath?: () => string | null; lossSummary?: string; cls?: string },
): { refresh: () => Promise<void> } {
  const button = parent.createEl('button', { text: t('Save back to original'), cls: opts.cls ?? '' });
  button.hide();
  const refresh = async () => {
    const entry = await originalOf(opts.app, opts.file()).catch(() => null);
    if (entry && fileExtensionAllowsSaveBack(entry.original) && allowsSaveBack(opts.profile())) {
      button.show();
      button.setAttr('title', t("Replace {0} with this copy. The current original is backed up first.", entry.original));
    } else {
      button.hide();
    }
  };
  button.onclick = async () => {
    const file = opts.file();
    const entry = await originalOf(opts.app, file);
    if (!file || !entry) return;
    if (!fileExtensionAllowsSaveBack(entry.original)) {
      new Notice(t('This editor saves Excel files as .xlsx. Save that copy instead of replacing the original .xls file.'), 8000);
      return;
    }
    if (!allowsSaveBack(opts.profile())) {
      new Notice(t('Your access level does not allow changing files outside the vault. Change it in Settings → Default access level.'));
      return;
    }
    let changedNote = '';
    try {
      if ((await stat(entry.original)).mtimeMs !== entry.originalMtimeMs) {
        changedNote = t(' The original has changed since this copy was made; those changes will be replaced, but the backup keeps them.');
      }
    } catch {
      changedNote = t(' The original is missing; this copy will be saved in its place.');
    }
    new ConfirmSaveBack(
      opts.app,
      t("This replaces {0} with your edited copy. The current original is saved to {1} first.{2}{3}", entry.original, MARGINALIA_FOLDERS.outsideBackups, opts.lossSummary ? ` ${opts.lossSummary}` : '', changedNote),
      () => {
        void (async () => {
          try {
            await opts.save();
            // A save can stop for a question (a workbook with formulas); never copy stale bytes.
            if (opts.dirty()) {
              new Notice(t('Save your changes in this copy first, then click Save back to original.'), 8000);
              return;
            }
            await saveBack(opts.app, file, entry, opts.savedVaultPath?.() ?? file.path);
          } catch (err) {
            new Notice(t("Could not save back: {0}", (err as Error).message), 8000);
          }
        })();
      },
    ).open();
  };
  return { refresh };
}

function fileExtensionAllowsSaveBack(original: string): boolean {
  return path.extname(original).toLowerCase() !== '.xls';
}
