import { Notice } from 'obsidian';
import { remote, shell } from 'electron';
import { writeFile } from 'fs/promises';
import path from 'path';

import { t } from '../i18n/t';
interface SavePickerWindow extends Window {
  showSaveFilePicker?: (options: {
    suggestedName: string;
    types: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<FileSystemFileHandle>;
}

export async function saveEditorBytesAs(
  bytes: Uint8Array,
  suggestedName: string,
  description: string,
  mime: string,
  extension: string,
  openAfterSave = true,
): Promise<string | null> {
  // Prefer the desktop chooser: it returns a real path for the default app.
  if (remote?.dialog?.showSaveDialog) {
    const result = await remote.dialog.showSaveDialog({
      title: t('Save a copy'), defaultPath: suggestedName,
      filters: [{ name: description, extensions: [extension.replace(/^\./, '')] }],
    });
    if (result.canceled || !result.filePath) return null;
    await writeFile(result.filePath, bytes);
    if (!openAfterSave) {
      shell?.showItemInFolder?.(result.filePath);
    } else if (shell?.openPath) {
      try {
        const error = await shell.openPath(result.filePath);
        if (error) new Notice(t("Saved {0}. The default app could not open it: {1}", path.basename(result.filePath), error), 8000);
      } catch (error) {
        new Notice(t("Saved {0}. The default app could not open it: {1}", path.basename(result.filePath), (error as Error).message), 8000);
      }
    }
    return path.basename(result.filePath);
  }
  const savePicker = (window as SavePickerWindow).showSaveFilePicker;
  if (!savePicker) {
    new Notice(t('Save as needs a desktop file chooser. Use Save to Exports, then Reveal in folder.'), 8000);
    return null;
  }
  try {
    const handle = await savePicker.call(window, {
      suggestedName,
      types: [{ description, accept: { [mime]: [extension] } }],
    });
    const writable = await handle.createWritable();
    try {
      await writable.write(bytes as Uint8Array<ArrayBuffer>);
      await writable.close();
    } catch (error) {
      await writable.abort().catch(() => {});
      throw error;
    }
    return handle.name;
  } catch (err) {
    if ((err as DOMException).name === 'AbortError') return null;
    throw err;
  }
}
