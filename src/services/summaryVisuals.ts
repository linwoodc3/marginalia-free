import { toText } from './toText';
import { createHash } from 'crypto';
import { mkdir, readFile, stat, writeFile } from 'fs/promises';
import path from 'path';
import JSZip from 'jszip';
import { DOMParser } from '@xmldom/xmldom';

import { t } from '../i18n/t';
export interface SummaryVisualAsset {
  path: string;
  mimeType: string;
  locator: string;
  sourcePath: string;
  sourceLabel: string;
  sha256?: string;
}
export interface SummaryVisualResult {
  assets: SummaryVisualAsset[];
  structuredEvidence: string[];
  gaps: string[];
  totalVisuals: number;
}
type PdfRunner = (sourcePath: string, outputDir: string, maxPages: number) => Promise<{ ok: boolean; payload: Record<string, unknown>; outputFiles: string[] }>;
export interface SummaryVisualOptions {
  sourcePath: string;
  sourceLabel?: string;
  outputDir: string;
  maxAssets?: number;
  maxAssetBytes?: number;
  maxStructuredChars?: number;
  /** Tests or alternate runtimes may supply a renderer with the native pdf_pages contract. */
  renderPdfPages?: PdfRunner;
}
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
const xml = (text: string) => {
  const errors: string[] = [];
  const doc = new DOMParser({ errorHandler: { warning(message: string) { errors.push(message); }, error(message: string) { errors.push(message); }, fatalError(message: string) { errors.push(message); } } }).parseFromString(text, 'application/xml');
  if (errors.length || !doc.documentElement) throw new Error(t('Malformed Office XML; visual coverage could not be verified.'));
  return doc;
};
function localElements(node: Document | Element, name: string): Element[] {
  return Array.from(node.getElementsByTagName('*')).filter((el) => el.localName === name);
}
/** Source assets are evidence, never generated illustrations or inferred captions. Bounds always produce explicit gaps. */
export async function extractSummaryVisuals(options: SummaryVisualOptions): Promise<SummaryVisualResult> {
  const { sourcePath, outputDir } = options;
  const sourceLabel = options.sourceLabel ?? sourcePath;
  const maxAssets = options.maxAssets ?? 12;
  const maxBytes = options.maxAssetBytes ?? 8 * 1024 * 1024;
  const maxChars = options.maxStructuredChars ?? 16_000;
  if (![maxAssets, maxBytes, maxChars].every((n) => Number.isSafeInteger(n) && n > 0)) throw new Error(t('Visual extraction limits must be positive integers'));
  const result: SummaryVisualResult = { assets: [], structuredEvidence: [], gaps: [], totalVisuals: 0 };
  const asset = async (file: string, mimeType: string, locator: string): Promise<SummaryVisualAsset> => ({ path: file, mimeType, locator, sourcePath, sourceLabel, sha256: createHash('sha256').update(await readFile(file)).digest('hex') });
  let usedChars = 0;
  const evidence = (locator: string, text: string) => {
    const block = `${sourceLabel} — ${locator}\n${text}`;
    if (usedChars + block.length > maxChars) { result.gaps.push(t("Structured visual evidence omitted at {0}: {1}-character budget reached.", locator, maxChars)); return; }
    result.structuredEvidence.push(block); usedChars += block.length;
  };
  try {
    const extension = path.extname(sourcePath).slice(1).toLowerCase();
    if (MIME[extension]) {
      result.totalVisuals = 1;
      if ((await stat(sourcePath)).size > maxBytes) result.gaps.push(t("Image exceeds {0}-byte vision attachment limit.", maxBytes));
      else {
        const bytes = await readFile(sourcePath);
        if (bytes.length > maxBytes) result.gaps.push(t("Image exceeds {0}-byte vision attachment limit.", maxBytes));
        else {
          const digest = createHash('sha256').update(bytes).digest('hex');
          const key = createHash('sha256').update(sourcePath).digest('hex').slice(0, 16);
          const destination = path.join(outputDir, key);
          await mkdir(destination, { recursive: true });
          const snapshot = path.join(destination, `${digest}.${extension}`);
          await writeFile(snapshot, bytes);
          result.assets.push({ path: snapshot, mimeType: MIME[extension], locator: 'image', sourcePath, sourceLabel, sha256: digest });
        }
      }
      return result;
    }
    const key = createHash('sha256').update(sourcePath).digest('hex').slice(0, 16);
    const destination = path.join(outputDir, key);
    if (extension === 'pdf') {
      await mkdir(destination, { recursive: true });
      const render: PdfRunner = options.renderPdfPages ?? (async (input, out, count) => {
        throw new Error(t('PDF page renderer was not supplied by the document runtime.'));
      });
      const rendered = await render(sourcePath, destination, maxAssets);
      if (!rendered.ok) throw new Error(toText(rendered.payload.message ?? rendered.payload.error ?? t('PDF rendering failed')));
      const images = Array.isArray(rendered.payload.images) ? rendered.payload.images as { page: number; file: string }[] : [];
      result.totalVisuals = Number(rendered.payload.pages) || images.length;
      for (const image of images.slice(0, maxAssets)) {
        const file = path.resolve(destination, image.file);
        if (!file.startsWith(path.resolve(destination) + path.sep)) { result.gaps.push(t("Invalid PDF image path for page {0}.", image.page)); continue; }
        if ((await stat(file)).size > maxBytes) { result.gaps.push(t("PDF page {0} exceeds the vision attachment byte limit.", image.page)); continue; }
        result.assets.push(await asset(file, 'image/png', `page ${image.page}`));
      }
      if (result.totalVisuals > images.length) result.gaps.push(`${result.totalVisuals - images.length} PDF pages not rendered; first ${maxAssets} pages requested.`);
      if (Array.isArray(rendered.payload.notes)) result.gaps.push(...rendered.payload.notes.filter((v): v is string => typeof v === 'string' && !v.startsWith('Images are PNG')));
      return result;
    }
    if (!['docx', 'pptx', 'xlsx'].includes(extension)) {
      if (!['md', 'txt', 'csv'].includes(extension)) result.gaps.push(t("Visual extraction unavailable for .{0}; visual content was not inspected.", extension));
      else if (extension === 'md' && /!\[[^\]]*\]\s*(?:\(|\[)|!\[\[|<img\b/i.test(await readFile(sourcePath, 'utf8'))) result.gaps.push(t('Linked or embedded Markdown images are not inspected by this extractor.'));
      return result;
    }
    const zip = await JSZip.loadAsync(await readFile(sourcePath));
    const names = Object.keys(zip.files).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    let hasDrawingShapes = false;
    for (const name of names.filter((n) => /\.xml$/.test(n) && /^(word|ppt|xl)\//.test(n) && !/\/media\//.test(n))) {
      const content = await zip.files[name].async('string');
      if (/<(?:[\w]+:)?(?:drawing|pict|sp|graphicFrame|pic|wsp)\b/.test(content)) hasDrawingShapes = true;
    }
    if (hasDrawingShapes || names.some((n) => /\/(media|charts|drawings|diagrams)\//.test(n))) result.gaps.push(t('Office page/slide/sheet layout and vector drawing shapes are not rendered; embedded raster images and cached chart data are inspected separately.'));
    const locations = new Map<string, string[]>();
    for (const name of names.filter((n) => /\/_rels\/[^/]+\.rels$/.test(n))) {
      const owner = name.replace('/_rels/', '/').replace(/\.rels$/, '');
      const doc = xml(await zip.files[name].async('string'));
      for (const rel of localElements(doc, 'Relationship')) {
        const target = rel.getAttribute('Target') ?? '';
        if (rel.getAttribute('TargetMode') === 'External') { result.gaps.push(t("External linked asset not fetched: {0} (external target withheld)", owner)); continue; }
        const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(owner), target));
        locations.set(resolved, [...(locations.get(resolved) ?? []), `${owner} (${rel.getAttribute('Id')})`]);
      }
    }
    await mkdir(destination, { recursive: true });
    const media = names.filter((n) => /^(word|ppt|xl)\/media\//.test(n) && !zip.files[n].dir);
    result.totalVisuals = media.length;
    for (const name of media) {
      const locator = `${(locations.get(name) ?? []).join('; ') || 'embedded asset'} — ${name}`;
      const type = MIME[path.extname(name).slice(1).toLowerCase()];
      if (!type) { result.gaps.push(t("Unsupported embedded visual at {0}; not inspected.", locator)); continue; }
      if (result.assets.length >= maxAssets) { result.gaps.push(t("Visual omitted at {0}: {1}-asset limit reached.", locator, maxAssets)); continue; }
      const size = (zip.files[name] as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize;
      if (size && size > maxBytes) { result.gaps.push(t("Visual omitted at {0}: byte limit exceeded.", locator)); continue; }
      const bytes = await zip.files[name].async('nodebuffer');
      if (bytes.length > maxBytes) { result.gaps.push(t("Visual omitted at {0}: byte limit exceeded.", locator)); continue; }
      const file = path.join(destination, name.replace(/[^a-zA-Z0-9._-]/g, '_'));
      await writeFile(file, bytes);
      result.assets.push(await asset(file, type, locator));
    }
    for (const name of names.filter((n) => /\/charts\/chart\d+\.xml$/.test(n))) {
      result.totalVisuals++;
      const doc = xml(await zip.files[name].async('string'));
      const values = localElements(doc, 'v').map((el) => el.textContent ?? '');
      const labels = localElements(doc, 't').map((el) => el.textContent ?? '');
      evidence(name, t("Chart XML cached labels/values (may be stale; not a rendered chart): {0}", JSON.stringify({ labels, values })));
      result.gaps.push(t("Chart appearance, axes and layout not rendered at {0}; cached structured values were extracted when within budget.", name));
    }
    const diagrams = names.filter((n) => /\/(diagrams|embeddings)\//.test(n) && !zip.files[n].dir);
    if (diagrams.length) result.gaps.push(`${diagrams.length} diagram/embedded-object parts not rendered; Office layout and drawing shapes are not visually inspected.`);
  } catch (err) {
    result.gaps.push(t("Visual extraction failed for {0}: {1}", sourceLabel, err instanceof Error ? err.message : String(err)));
  }
  return result;
}
