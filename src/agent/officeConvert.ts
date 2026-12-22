import { mkdir } from 'fs/promises';
import path from 'path';
import { randomUUID } from 'crypto';

/**
 * Saves Markdown as a new Word file with Marginalia's own writer (doc-tools
 * docx-write), never an installed program such as Pandoc, so the same
 * conversation exports the same way on every computer and OS.
 */
export async function convertMarkdownToDocx(
  markdown: string,
  outDir: string,
  fileNameHint: string,
  nativeWriter: (markdown: string, outputPath: string) => Promise<unknown>,
): Promise<string> {
  await mkdir(outDir, { recursive: true });
  const outputPath = path.join(outDir, `${fileNameHint}-${randomUUID().slice(0, 8)}.docx`);
  await nativeWriter(markdown, outputPath);
  return outputPath;
}
