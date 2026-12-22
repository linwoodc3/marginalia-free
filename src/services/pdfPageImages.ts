// Read on use, so test hosts with a minimal obsidian module still build.
import * as obsidian from 'obsidian';
import { mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';

import { t } from '../i18n/t';
/**
 * PDF pages as PNG images with the pdf.js that Obsidian already ships
 * (loadPdfJs), so summaries can show a vision model the charts and figures
 * in a PDF without Python. Same result shape as the Python pdf_pages tool:
 * { pages, dpi, images: [{ page, file }], notes }, files named page-001.png.
 */

/** Longest side of a page image, in pixels: keeps big-format pages within vision limits. */
const MAX_SIDE = 2000;

interface PdfPage { getViewport(options: { scale: number }): { width: number; height: number }; render(options: { canvasContext: CanvasRenderingContext2D; viewport: unknown }): { promise: Promise<void> }; getTextContent(): Promise<{ items: unknown[] }>; cleanup?(): void }
interface PdfDocument { numPages: number; getPage(n: number): Promise<PdfPage>; destroy(): Promise<void> }

export async function renderPdfPagesJs(inputPath: string, outputDir: string, maxPages: number, dpi = 110): Promise<{ ok: boolean; payload: Record<string, unknown>; outputFiles: string[] }> {
  const outputFiles: string[] = [];
  let pdf: PdfDocument | null = null;
  try {
    if (typeof obsidian.loadPdfJs !== 'function') throw new Error(t('This Obsidian has no built-in PDF reader.'));
    const pdfjs = await obsidian.loadPdfJs() as { getDocument(options: unknown): { promise: Promise<unknown> } };
    pdf = await pdfjs.getDocument({ data: new Uint8Array(await readFile(inputPath)), isEvalSupported: false }).promise as PdfDocument;
    await mkdir(outputDir, { recursive: true });
    const count = pdf.numPages;
    const wanted = Math.min(count, Math.max(1, maxPages));
    const images: { page: number; file: string }[] = [];
    const textless: number[] = [];
    for (let number = 1; number <= wanted; number++) {
      const page = await pdf.getPage(number);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(dpi / 72, MAX_SIDE / Math.max(base.width, base.height));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error(t('This window cannot draw PDF pages.'));
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: context, viewport }).promise;
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error(t("Page {0} could not be saved as an image.", number));
      const file = `page-${String(number).padStart(3, '0')}.png`;
      await writeFile(path.join(outputDir, file), new Uint8Array(await blob.arrayBuffer()));
      outputFiles.push(path.join(outputDir, file));
      images.push({ page: number, file });
      if (!(await page.getTextContent()).items.length) textless.push(number);
      page.cleanup?.();
      canvas.width = 0;
      canvas.height = 0;
    }
    const notes = [
      ...(textless.length ? [t("Pages {0} have no text layer (scanned or image-only); read them from the images.", textless.slice(0, 20).join(', '))] : []),
      t("Images are PNG at up to {0} dots per inch, drawn by Obsidian's built-in PDF reader.", dpi),
    ];
    return { ok: true, payload: { pages: count, dpi, images, notes }, outputFiles };
  } catch (err) {
    return { ok: false, payload: { error: 'pdf_render_failed', message: t("PDF pages could not be drawn: {0}", (err as Error).message) }, outputFiles };
  } finally {
    await pdf?.destroy().catch(() => {});
  }
}
