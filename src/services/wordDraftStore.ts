import { readFile, writeFile, mkdir, rename } from 'fs/promises';
import { createHash, randomUUID } from 'crypto';
import path from 'path';
import os from 'os';
import type { TFile } from 'obsidian';
import type MarginaliaPlugin from '../main';
import { runDocToolsForPlugin } from './docxToolsRunner';
import { scratchMkdtemp, cleanupVaultTemp } from '../agent/vaultTemp';
import { t } from '../i18n/t';
export const wordDraftHash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const storePath = (vault: string) => path.join(vault, '.obsidian', 'plugins', 'marginalia', 'word-drafts.json');
type Drafts = Record<string, { html: string }>;
async function readStore(vault: string): Promise<Drafts> {
  try { const data=JSON.parse(await readFile(storePath(vault),'utf8')) as unknown;return data && typeof data==='object' && !Array.isArray(data) ? data as Awaited<ReturnType<typeof readStore>> : {}; }
  catch (error) { if ((error as NodeJS.ErrnoException).code==='ENOENT') return {};throw error; }
}
export async function readWordDraft(vault: string, bytes: Uint8Array): Promise<{ html: string } | null> {
  const draft=(await readStore(vault))[wordDraftHash(bytes)];return draft && typeof draft.html==='string' ? draft : null;
}
let storeWrite: Promise<void> = Promise.resolve();
export function rememberWordDraft(vault: string, bytes: Uint8Array, html: string): Promise<void> {
  const operation = storeWrite.catch(() => {}).then(async () => {
  const drafts=await readStore(vault);const key=wordDraftHash(bytes);delete drafts[key];drafts[key]={html};
  // Keep the newest drafts only; an older entry just reopens through the normal Word reader.
  for (const stale of Object.keys(drafts).slice(0, -100)) delete drafts[stale];
  await mkdir(path.dirname(storePath(vault)),{recursive:true});
  const temporary = `${storePath(vault)}.${randomUUID()}.tmp`;
  await writeFile(temporary,JSON.stringify(drafts),'utf8');
  await rename(temporary,storePath(vault));
  });
  storeWrite = operation;return operation;
}
/** Only an explicitly created new draft uses the rich writer. Imported files never get registered. */
export async function createWordDraft(plugin: MarginaliaPlugin, vault: string, vaultFilePath?: string): Promise<TFile> {
  const scratch=scratchMkdtemp(vault,plugin.settings.vaultOnlyTempFiles,'marginalia-new-draft-',os.tmpdir());
  try {
    const outputPath=path.join(scratch,'draft.docx');
    await runDocToolsForPlugin(plugin,'docx-write-rich',{outputPath,blocks:[{type:'paragraph',runs:[{text:''}]}]});
    const bytes=await readFile(outputPath);
    const file=await plugin.app.vault.createBinary(vaultFilePath ?? t("Untitled draft-{0}.docx", randomUUID().slice(0,8)),bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
    await rememberWordDraft(vault,bytes,'<p><br></p>');return file;
  } finally { cleanupVaultTemp(scratch); }
}
