import { webUtils } from 'electron';
import { copyFile, mkdir, realpath, writeFile } from 'fs/promises';
import path from 'path';
import { generateId } from '../types';
import { privatePathRefusal } from './privatePaths';

export const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp']);

export interface PendingAttachment {
  id: string;
  name: string;
  mimeType: string;
  /** Real absolute path on disk — either the original file's own path, or a staged copy under the session's attachments dir. What actually gets passed to OpenCode's `-f`. */
  absolutePath: string;
  kind: 'image' | 'file';
  /** Object URL for a thumbnail — image attachments only; caller must revoke it when done. */
  previewUrl?: string;
  /** True only for files Marginalia wrote under its own session staging dir, such as pasted screenshots or copies of files from outside the vault. Never set for original user files. */
  temporary?: boolean;
  /** Where a staged copy came from, when the user attached a file from outside the vault. */
  sourcePath?: string;
}

function extensionForMime(mimeType: string): string {
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/jpeg') return 'jpg';
  if (mimeType === 'image/gif') return 'gif';
  if (mimeType === 'image/webp') return 'webp';
  if (mimeType === 'image/svg+xml') return 'svg';
  if (mimeType === 'image/bmp') return 'bmp';
  return '';
}

function kindFor(name: string, mimeType: string): 'image' | 'file' {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return IMAGE_EXTENSIONS.has(ext) || mimeType.startsWith('image/') ? 'image' : 'file';
}

function sanitizeName(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]/g, '_');
}

async function ensureDir(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
}

/**
 * Resolves a real filesystem path for a `File` — from the file picker, a
 * Finder drag-drop, or `ClipboardEvent.clipboardData.items[i].getAsFile()`
 * (a pasted screenshot/file). No byte copy when Electron can hand us the
 * real path (webUtils on current Electron, `.path` as a fallback for older
 * versions); only falls back to reading `file.arrayBuffer()` and writing it
 * ourselves when neither API yields a path — which is always the case for
 * a clipboard paste, since a pasted image never has a real file on disk.
 */
export async function resolveFileAttachment(file: File, stagingDir: string, vaultPath?: string, privatePaths: readonly string[] = [], outsidePolicy: 'allow' | 'deny' = 'allow'): Promise<PendingAttachment> {
  let absolutePath: string | null = null;
  let temporary = false;
  const mimeType = file.type || 'application/octet-stream';
  const fallbackExt = extensionForMime(mimeType);
  const fallbackName = fallbackExt ? `pasted-image.${fallbackExt}` : 'attachment';
  try {
    absolutePath = webUtils.getPathForFile(file);
  } catch {
    absolutePath = null;
  }
  if (!absolutePath) {
    absolutePath = (file as unknown as { path?: string }).path ?? null;
  }

  if (absolutePath) {
    const refusal = privatePathRefusal(absolutePath, privatePaths);
    if (refusal) throw new Error(refusal);
  }
  if (!absolutePath) {
    await ensureDir(stagingDir);
    absolutePath = path.join(stagingDir, `${Date.now()}-${sanitizeName(file.name || fallbackName)}`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    await writeFile(absolutePath, bytes);
    temporary = true;
  }

  // The analysis tools only read inside the vault, so a file from elsewhere
  // gets a private copy in the staging dir (inside the vault). Otherwise the
  // agent copies it into the vault root itself to work around the refusal.
  let sourcePath: string | undefined;
  if (!temporary && vaultPath && !(await isInsideVault(absolutePath, vaultPath))) {
    if (outsidePolicy === 'deny') throw new Error('This access level cannot attach files from outside the vault. Save a copy in the vault or start a new chat with Ask me first.');
    await ensureDir(stagingDir);
    const staged = path.join(stagingDir, `${Date.now()}-${sanitizeName(file.name || path.basename(absolutePath))}`);
    await copyFile(absolutePath, staged);
    sourcePath = absolutePath;
    absolutePath = staged;
    temporary = true;
  }

  const name = file.name || path.basename(absolutePath);
  const kind = kindFor(name, mimeType);
  return {
    id: generateId(),
    name,
    mimeType,
    absolutePath,
    kind,
    previewUrl: kind === 'image' ? URL.createObjectURL(file) : undefined,
    temporary,
    ...(sourcePath ? { sourcePath } : {}),
  };
}

/** Compares real paths so a vault reached through a symlink still counts as inside. */
export async function isInsideVault(filePath: string, vaultPath: string): Promise<boolean> {
  const real = async (p: string): Promise<string> => {
    try {
      return await realpath(p);
    } catch {
      // Not there (yet): resolve the nearest existing folder instead.
      const parent = path.dirname(path.resolve(p));
      return parent === path.resolve(p) ? parent : path.join(await real(parent), path.basename(p));
    }
  };
  const relative = path.relative(await real(vaultPath), await real(filePath));
  return relative === '' || (!!relative && !relative.startsWith('..') && !path.isAbsolute(relative));
}
