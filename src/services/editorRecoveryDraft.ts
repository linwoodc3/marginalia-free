import { randomUUID } from 'crypto';
import { writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { Notice } from 'obsidian';

import { t } from '../i18n/t';
/** Last-resort readable draft when Obsidian is closing an editor after a failed save. */
export async function saveEditorRecoveryDraft(name: string, extension: 'html' | 'json', content: string): Promise<void> {
  const safeName = path.basename(name).replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 50) || 'document';
  const target = path.join(os.tmpdir(), `marginalia-recovery-${safeName}-${randomUUID()}.${extension}`);
  try {
    await writeFile(target, content, { encoding: 'utf8', flag: 'wx' });
    new Notice(t("Your edits could not be saved. A recovery draft is at {0}", target), 20000);
  } catch (err) {
    new Notice(t("Your edits could not be saved or backed up: {0}", (err as Error).message), 20000);
  }
}
