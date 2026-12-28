import { mkdir, readFile, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import JSZip from 'jszip';
import { cleanupVaultTemp, scratchMkdtemp } from './vaultTemp';
import type { AgentSessionRecord, KnowledgeMoveId, OperatingMode, PermissionProfile } from '../types';

/**
 * What actually travels in a shared bundle: the transcript text and the
 * session's own settings, not attachment file bytes. AgentTranscriptEntry
 * only ever kept an attachment's name/kind (see its own doc comment) —
 * the staged file path was never persisted, so there is no reliable way
 * back to the original bytes for a past session, let alone one exported
 * from someone else's machine. Recreating real attachment portability
 * would mean changing what gets persisted per-message, not just this
 * export step — out of scope here; the transcript itself is what "share
 * this conversation" is actually asking for.
 */
interface SessionBundleV1 {
  format: 1;
  exportedAt: string;
  session: {
    knowledgeMoveId?: KnowledgeMoveId;
    operatingMode?: OperatingMode;
    project?: string | null;
    permissionProfile: PermissionProfile;
    providerId: string;
    modelId: string;
    createdAt: string;
    updatedAt: string;
    transcript: AgentSessionRecord['transcript'];
  };
}

export type ImportedSession = SessionBundleV1['session'];

/** Packages one conversation into a `<fileNameHint>.marginaliabundle.zip` under `outDir` — another Marginalia install's Import action reads this back with importSessionBundle(). */
export async function exportSessionBundle(
  record: AgentSessionRecord,
  outDir: string,
  fileNameHint: string,
  vaultPath: string,
  vaultOnlyTemp: boolean,
): Promise<string> {
  const workDir = scratchMkdtemp(vaultPath, vaultOnlyTemp, 'marginalia-share-', os.tmpdir());
  const bundle: SessionBundleV1 = {
    format: 1,
    exportedAt: new Date().toISOString(),
    session: {
      knowledgeMoveId: record.knowledgeMoveId,
      operatingMode: record.operatingMode,
      project: record.project,
      permissionProfile: record.permissionProfile,
      providerId: record.providerId,
      modelId: record.modelId,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      transcript: record.transcript,
    },
  };
  await writeFile(path.join(workDir, 'session.json'), JSON.stringify(bundle, null, 2), 'utf8');

  await mkdir(outDir, { recursive: true });
  const zipPath = path.join(outDir, `${fileNameHint}.marginaliabundle.zip`);
  try {
    const zip = new JSZip();
    zip.file('session.json', await readFile(path.join(workDir, 'session.json')));
    await writeFile(zipPath, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  } finally {
    cleanupVaultTemp(workDir);
  }
  return zipPath;
}

export async function importSessionBundle(zipPath: string, vaultPath: string, vaultOnlyTemp: boolean): Promise<ImportedSession> {
  // Read just the conversation entry, without extracting archive paths to disk.
  void vaultPath;
  void vaultOnlyTemp;
  const zip = await JSZip.loadAsync(await readFile(zipPath));
  const entry = zip.file('session.json');
  if (!entry) throw new Error('This bundle has no conversation (session.json).');
  const bundle = JSON.parse(await entry.async('string')) as SessionBundleV1;
  if (bundle.format !== 1) throw new Error(`Unrecognized bundle format (${String(bundle.format)}).`);
  if (!bundle.session || !Array.isArray(bundle.session.transcript)) throw new Error('This bundle has no valid conversation transcript.');
  return bundle.session;
}
