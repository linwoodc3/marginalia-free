import { open } from 'fs/promises';
import path from 'path';
import { TextDecoder } from 'util';

import { t } from '../i18n/t';
/** Shell-independent, bounded UTF-8 reading for skills and references. */
export async function readTextFile(args: { inputPath: string; offset?: number; limit?: number }) {
  if (typeof args.inputPath !== 'string' || !args.inputPath.trim()) throw new Error(t('Provide inputPath.'));
  const offset = args.offset ?? 0, limit = args.limit ?? 20000;
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100000) {
    throw new Error('offset must be a non-negative character offset; limit must be between 1 and 100000.');
  }
  const inputPath = path.resolve(args.inputPath);
  const handle = await open(inputPath, 'r');
  let bytes: Buffer;
  try {
    const info = await handle.stat();
    if (!info.isFile()) throw new Error(t('The read location must be a file.'));
    const cap = 4 * 1024 * 1024;
    if (info.size > cap) throw new Error(t('Text files over 4 MB are not supported by this reader.'));
    const buffer = Buffer.alloc(cap + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await handle.read(buffer, length, buffer.length - length, null);
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length > cap) throw new Error(t('Text files over 4 MB are not supported by this reader.'));
    bytes = buffer.subarray(0, length);
  } finally { await handle.close(); }
  if (bytes.includes(0)) throw new Error(t('This is a binary file. Use its document reader.'));
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (offset > text.length) throw new Error('offset is past the end of the file.');
  const end = Math.min(text.length, offset + limit);
  return { inputPath, text: text.slice(offset, end), offset, nextOffset: end < text.length ? end : null, totalCharacters: text.length, truncated: end < text.length };
}

export const SKILL_READ_GUIDANCE = 'Load a skill with marginalia_load_skill and its name, or read its SKILL.md path with the native read tool; never with grep or rg. If that reader fails and shell access is permitted, use the bundled doc-tools file-read command with a JSON args file containing inputPath, optional offset (character offset) and limit (default 20000, maximum 100000). Follow nextOffset until null before applying the instructions. This uses Node filesystem APIs, with no rg, cat, sed or PowerShell dependency. Read referenced text files the same way. Respect active permissions and disabled skills; never use this fallback to evade a denial. Report missing files, invalid text and incomplete reads instead of claiming the skill was loaded.';
