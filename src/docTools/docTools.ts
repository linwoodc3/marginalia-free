import { markdownToPdf } from './markdownPdf';
/**
 * Standalone Node CLI, NOT part of the browser-platform main.ts bundle —
 * this is esbuild'd separately (platform: 'node', see esbuild.config.mjs)
 * into doc-tools.cjs, a self-contained script shipped alongside main.js in
 * the plugin folder. The agent invokes it directly via its own shell tool
 * (`node "<pluginDir>/doc-tools.cjs" <subcommand> <argsJsonPath>`) — this
 * is what lets docx/xlsx/pptx creation and docx reading work with nothing
 * external installed, on every agent runtime,
 * since every runtime already has a generic shell tool.
 *
 * Convention: args are a JSON file path (not an inline CLI argument) so a
 * multi-paragraph markdown body never has to survive shell quoting/escaping
 * (this matters most on Windows cmd[.]exe, where argv quoting for anything
 * with quotes/newlines is genuinely unreliable). Result is one JSON object
 * printed to stdout: `{ ok: true, ... }` or `{ ok: false, error: string }`,
 * exit code 0/1 to match.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, writeSync } from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { AsyncLocalStorage } from 'async_hooks';
import { searchTextFiles } from '../services/fileSearch';
import { readTextFile } from '../services/textFileReader';
import * as XLSX from 'xlsx';
import * as mammoth from 'mammoth';
import PptxGenJS from 'pptxgenjs';
import JSZip from 'jszip';
import { DOMParser } from '@xmldom/xmldom';
import { readPresentationComments } from './presentationComments';
import { readWordReviewMarkup } from './wordReviewMarkup';
import { readPreservedDocx, writePreservedDocx } from './docxPreservation';
import { patchDocx, type PatchArgs } from './docxPatch';
import { KEEP_ORIGINALS_ENV, isKeptDocument, nextVersionPath } from '../agent/keepOriginals';
import { ORGANIZE_ROOT_ENV, organizedPath } from '../agent/organizeFiles';
import { markdownToDocx } from './markdownDocx';
import { fillDocxTemplate, findOrgTemplate, managedWordTemplate } from './docxTemplate';
import { mergeDocxTracked } from './docxMerge';
import * as styleProfile from './styleProfile';
import { DEFAULT_VISUAL_STYLE, VISUAL_STYLE_SPECS, type VisualStyle } from '../services/visualStyles';
import { makeStandaloneHtml } from '../services/standaloneHtml';
import { D3_V7_SOURCE } from '../agent/d3Vendor';
import { describeDesign, DesignError, EDITORIAL_SCHEMA, evaluateRequirements, ledgerSummary, normalizeEditorialChoice, officeTokensFor, resolveDesign, validateRequirements, type EditorialTarget, type Requirement, type ResolvedDesign } from '../services/editorialDesign';
import { parseSourceItem, checkSources, readSeenUrls, readPageCopy, readSourceText, SEEN_URLS_ENV, type SourceItem } from '../agent/sourceCheck';
import * as YAML from 'yaml';
import ICAL from 'ical.js';
import { scanCalendar } from '../services/calendarFiles';
import { createEvent, type DateArray, type EventAttributes } from 'ics';
import { createMimeMessage } from 'mimetext';
import PostalMime from 'postal-mime';
import { readEmailFile, scanEmailFolder } from '../services/emailFiles';
import { encodePng } from '../services/pngEncode';
import { iworkText, pptSlides, vsdxPages, wordDocText } from './legacyFormats';
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  ImageRun,
  HeadingLevel,
  AlignmentType,
  Table,
  TableRow,
  TableCell,
  WidthType,
  InsertedTextRun,
  DeletedTextRun,
  ExternalHyperlink,
  CommentRangeStart,
  CommentRangeEnd,
  CommentReference,
  type ParagraphChild,
} from 'docx';

type JsonObject = Record<string, unknown>;

/** CLI arguments are JSON scalars; reject structured values before using them as paths or prose. */
function textArg(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  throw new Error('Expected a text argument.');
}

/** Spreadsheet cells may contain structured values; show those explicitly. */
function cellText(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value) ?? '';
}

function readArgs(argsPath: string): JsonObject {
  return JSON.parse(readFileSync(argsPath, 'utf8')) as JsonObject;
}

/**
 * Writes the whole result before exiting. process.stdout.write() to a pipe
 * is asynchronous, and process.exit() right after it dropped everything
 * past the pipe's 64 KB buffer: a large workbook read back as cut-off JSON
 * ("produced no usable output"). Write synchronously, waiting while the
 * pipe is full.
 */
function writeAllToStdout(text: string): void {
  const bytes = Buffer.from(text, 'utf8');
  const pause = new Int32Array(new SharedArrayBuffer(4));
  let offset = 0;
  while (offset < bytes.length) {
    try {
      offset += writeSync(1, bytes, offset, bytes.length - offset);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EAGAIN') throw err;
      Atomics.wait(pause, 0, 0, 5);
    }
  }
}

/**
 * Per-call state. doc-tools runs either as its own process (one call, then
 * exit) or inside the agent tool server (runDocToolsCommand), where calls can
 * overlap; AsyncLocalStorage keeps one call's keep-originals note out of another.
 */
const callState = new AsyncLocalStorage<{ kept: JsonObject | null }>();
function setKept(value: JsonObject): void { const store = callState.getStore(); if (store) store.kept = value; }
function keptForCall(): JsonObject | null { return callState.getStore()?.kept ?? null; }

/** Thrown by ok() and fail(): ends one call with its result, whichever way doc-tools was started. */
class DocToolsResult extends Error {
  constructor(readonly payload: JsonObject) { super('Document tool result'); }
}

function ok(result: JsonObject): never {
  throw new DocToolsResult({ ok: true, ...result, ...(keptForCall() ?? {}) });
}

function fail(err: unknown): never {
  throw new DocToolsResult({ ok: false, error: err instanceof Error ? err.message : String(err) });
}

/**
 * Runs one doc-tools command in this process and returns its JSON result
 * ({ok: true, ...} or {ok: false, error}). Never exits the process and never
 * writes to stdout, so the agent tool server can read documents without
 * starting Node (Obsidian's own Electron cannot be started as Node).
 */
export async function runDocToolsCommand(subcommand: string, args: JsonObject, env: NodeJS.ProcessEnv = process.env): Promise<JsonObject> {
  return callState.run({ kept: null }, async () => {
    try {
      await dispatch(subcommand, { ...args }, env);
      return { ok: false, error: `doc-tools ${subcommand} returned no result.` };
    } catch (err) {
      if (err instanceof DocToolsResult) return err.payload;
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });
}

async function main(): Promise<void> {
  const [, , subcommand, argsPath] = process.argv;
  let payload: JsonObject;
  if (!subcommand || !argsPath) payload = { ok: false, error: 'Usage: doc-tools.cjs <subcommand> <path-to-args.json>' };
  else {
    try { payload = await runDocToolsCommand(subcommand, readArgs(argsPath)); }
    catch (err) { payload = { ok: false, error: err instanceof Error ? err.message : String(err) }; }
  }
  writeAllToStdout(`${JSON.stringify(payload)}\n`);
  process.exit(payload.ok ? 0 : 1);
}

async function dispatch(subcommand: string, args: JsonObject, env: NodeJS.ProcessEnv): Promise<void> {
  // Agent calls only (the env is set on the agent's process, never on
  // Marginalia's own editors): an existing document is never overwritten.
  // Agent calls only: a new document dropped in the vault root is filed under Marginalia/Documents.
  const organizeRoot = env[ORGANIZE_ROOT_ENV];
  if (organizeRoot && typeof args.outputPath === 'string' && args.outputPath) {
    const filed = organizedPath(args.outputPath, organizeRoot, existsSync);
    if (filed) {
      mkdirSync(path.dirname(filed), { recursive: true });
      args.outputPath = filed;
      setKept({ filedUnder: filed, note: `Filed this new document under ${path.relative(organizeRoot, filed)}. Use that path from now on.` });
    }
  }
  if (env[KEEP_ORIGINALS_ENV] === '1' && typeof args.outputPath === 'string' && args.outputPath) {
    const target = path.resolve(args.outputPath);
    if (isKeptDocument(target) && existsSync(target)) {
      args.outputPath = nextVersionPath(target);
      setKept({
        savedAsNewVersion: true,
        original: target,
        note: `Kept the original unchanged; saved to ${textArg(args.outputPath)} instead. Use this new file from now on, and tell the user both names.`,
      });
    }
  }

  switch (subcommand) {
    case 'file-read':
      return ok(await readTextFile(args as unknown as Parameters<typeof readTextFile>[0]));
    case 'file-search':
      return ok(await searchTextFiles(args as unknown as Parameters<typeof searchTextFiles>[0]));
    case 'xlsx-write':
      return xlsxWrite(args);
    case 'xlsx-read':
      return xlsxRead(args);
    case 'xlsx-read-rich':
      return xlsxReadRich(args);
    case 'xlsx-write-rich':
      return xlsxWriteRich(args);
    case 'docx-read':
      return docxRead(args);
    case 'docx-write':
      return docxWrite(args);
    case 'docx-review-markup':
      return ok(await readWordReviewMarkup(textArg(args.inputPath ?? '')));
    case 'docx-review-read':
      return ok(await readPreservedDocx(textArg(args.inputPath ?? '')));
    case 'docx-patch':
      return ok(await patchDocx(args as unknown as PatchArgs));
    case 'docx-template-fill':
      return ok({ ...(await fillDocxTemplate(args as unknown as Parameters<typeof fillDocxTemplate>[0])), ...keptNote(keptForCall()) });
    case 'docx-track-revision':
      return ok(await trackRevision(args));
    case 'style-profile-extract': {
      if (!args.folderPath || !args.outputDir) throw new Error('style-profile-extract requires "folderPath" (the examples) and "outputDir" (where corpus.json and held-back originals go).');
      return ok(await styleProfile.extract(textArg(args.folderPath), textArg(args.outputDir), args.author ? textArg(args.author) : null, args.holdBack === undefined ? 0.2 : Number(args.holdBack)));
    }
    case 'style-profile-count': {
      if (!args.corpusPath || !args.pattern) throw new Error('style-profile-count requires "corpusPath" (corpus.json from style-profile-extract) and "pattern".');
      return ok(styleProfile.count(JSON.parse(readFileSync(textArg(args.corpusPath), 'utf8')) as Parameters<typeof styleProfile.count>[0], textArg(args.pattern), args.ignoreCase === true, args.includeHeldBack === true));
    }
    case 'style-profile-verify': {
      if (!args.profilePath || !args.rootDir) throw new Error('style-profile-verify requires "profilePath" (the profile note) and "rootDir" (the examples folder its evidence lines cite).');
      return ok(await styleProfile.verify(textArg(args.profilePath), textArg(args.rootDir)));
    }
    case 'style-profile-score': {
      const pairs: [string, string][] = args.pairsPath ? styleProfile.readPairs(textArg(args.pairsPath))
        : args.expectedPath && args.revisedPath ? [[textArg(args.expectedPath), textArg(args.revisedPath)]] : [];
      if (!pairs.length) throw new Error('style-profile-score requires "expectedPath" and "revisedPath", or "pairsPath".');
      return ok(await styleProfile.score(pairs, args.author ? textArg(args.author) : null));
    }
    case 'docx-review-write':
      return ok(await writePreservedDocx(args as unknown as Parameters<typeof writePreservedDocx>[0]));
    case 'docx-to-html':
      return docxToHtml(args);
    case 'docx-write-rich':
      return docxWriteRich(args);
    case 'pptx-write':
      return pptxWrite(args);
    case 'pptx-read':
      return pptxRead(args);
    case 'doc-read':
      return ok({ text: wordDocText(readFileSync(requiredPath(args, 'doc-read'))) });
    case 'ppt-read': {
      const slides = pptSlides(readFileSync(requiredPath(args, 'ppt-read')));
      return ok({ slideCount: slides.length, slides: slides.map((s, i) => ({ index: i + 1, ...s })) });
    }
    case 'iwork-read':
      return ok({ ...(await iworkText(readFileSync(requiredPath(args, 'iwork-read')))) });
    case 'vsdx-read': {
      const pages = await vsdxPages(readFileSync(requiredPath(args, 'vsdx-read')));
      return ok({ text: pages.map((pg) => `Page: ${pg.name}\n${pg.text}`).join('\n\n') });
    }
    case 'pdf-pages': {
      const { runFileTool } = await import('../agent/fileAnalysisTools');
      const result = await runFileTool('pdf_pages', textArg(args.inputPath), { outputDir: textArg(args.outputDir), args: { pages: `1-${Number(args.maxPages) || 12}`, dpi: 110 } });
      return ok({ ...result });
    }
    case 'pdf-read':
      return pdfRead(args);
    case 'pdf-scan-images':
      return pdfScanImages(args);
    case 'pdf-write':
      return pdfWrite(args);
    case 'html-standalone':
      return htmlStandalone(args);
    case 'yaml-read':
      return yamlRead(args);
    case 'yaml-write':
      return yamlWrite(args);
    case 'csv-read':
      return csvRead(args);
    case 'csv-write':
      return csvWrite(args);
    case 'ics-read':
      return icsRead(args);
    case 'ics-write':
      return icsWrite(args);
    case 'vcf-read':
      return vcfRead(args);
    case 'vcf-write':
      return vcfWrite(args);
    case 'ipynb-read':
      return ipynbRead(args);
    case 'ipynb-write':
      return ipynbWrite(args);
    case 'eml-read':
      return emlRead(args);
    case 'eml-write':
      return emlWrite(args);
    case 'email-read': {
      const result = await readEmailFile(textArg(args.inputPath ?? ''));
      const offset = Number(args.offset ?? 0);
      const maxChars = Number(args.maxChars ?? 12000);
      if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(maxChars) || maxChars < 1 || maxChars > 200000) throw new Error('Use offset >= 0 and maxChars between 1 and 200000.');
      const body = result.email.body;
      ok({ email: { ...result.email, body: body.slice(offset, offset + maxChars) }, headers: result.sourceLabel === 'Show headers' ? result.source : '', sourceLabel: result.sourceLabel, offset, bodyLength: body.length, nextOffset: offset + maxChars < body.length ? offset + maxChars : null });
      return;
    }
    case 'calendar-scan':
      ok(await scanCalendar({ inputPath: textArg(args.inputPath ?? ''), start: textArg(args.start ?? ''), end: textArg(args.end ?? ''), timezone: textArg(args.timezone ?? 'UTC') }));
      return;
    case 'email-scan':
      ok(await scanEmailFolder({ folderPath: textArg(args.folderPath ?? ''), start: textArg(args.start ?? ''), end: textArg(args.end ?? ''), timezone: textArg(args.timezone ?? 'UTC'), offset: args.offset === undefined ? undefined : Number(args.offset), limit: args.limit === undefined ? undefined : Number(args.limit), expectedSnapshot: args.expectedSnapshot === undefined ? undefined : textArg(args.expectedSnapshot) }));
      return;
    default:
      fail(
        'Unknown subcommand "' +
          subcommand +
          '". Expected one of: file-read, file-search, xlsx-write, xlsx-read, xlsx-read-rich, xlsx-write-rich, docx-read, docx-write, docx-to-html, docx-write-rich, docx-review-read, docx-review-write, docx-review-markup, docx-patch, ' +
          'pptx-write, pptx-read, pdf-read, pdf-write, html-standalone, yaml-read, yaml-write, csv-read, csv-write, ics-read, ' +
          'ics-write, vcf-read, vcf-write, ipynb-read, ipynb-write, eml-read, eml-write, email-read, email-scan, calendar-scan.',
      );
  }
}

// ---- xlsx ----

interface XlsxSheetInput {
  name: string;
  rows: (string | number | boolean | null)[][];
}

function xlsxWrite(args: JsonObject): void {
  const outputPath = textArg(args.outputPath ?? '');
  const sheets = (args.sheets as XlsxSheetInput[] | undefined) ?? [];
  if (!outputPath) throw new Error('xlsx-write requires "outputPath".');
  if (sheets.length === 0) throw new Error('xlsx-write requires at least one entry in "sheets".');

  const workbook = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const worksheet = XLSX.utils.aoa_to_sheet(sheet.rows);
    // Excel's own hard limit — a longer name would otherwise fail the whole write.
    XLSX.utils.book_append_sheet(workbook, worksheet, sheet.name.slice(0, 31) || 'Sheet1');
  }
  // XLSX.writeFile's own Node-environment auto-detection doesn't survive
  // being esbuild-bundled (verified live: throws "cannot save file" here,
  // works fine calling the unbundled package directly) — writing the
  // buffer ourselves sidesteps that entirely.
  const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  writeFileSync(outputPath, buffer);
  ok({ outputPath, sheetCount: sheets.length });
}

/** Same cell-stringification convention as agent/xlsxPreview.ts (used by the preview panel) — kept identical on purpose so a round-tripped read/edit/write sees the same values the UI already showed. */
function xlsxRead(args: JsonObject): void {
  const inputPath = textArg(args.inputPath ?? '');
  if (!inputPath) throw new Error('xlsx-read requires "inputPath".');

  const buffer = readFileSync(inputPath);
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sheets = workbook.SheetNames.map((name) => {
    const sheet = workbook.Sheets[name];
    const raw = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, blankrows: false, defval: '' });
    const rows = raw.map((row) => row.map((cell) => (cell instanceof Date ? cell.toLocaleDateString() : cellText(cell))));
    return { name, rows };
  });

  // Large sheets: full data goes to a file, stdout gets a summary. Printing
  // 1,700 rows of free text straight back into the conversation is what
  // pushed the agent toward writing its own pandas script instead.
  const outputPath = args.outputPath ? textArg(args.outputPath) : '';
  if (outputPath) {
    writeFileSync(outputPath, JSON.stringify({ sheets }), 'utf8');
    ok({
      outputPath,
      sheets: sheets.map((s) => ({ name: s.name, rowCount: Math.max(s.rows.length - 1, 0), header: s.rows[0] ?? [], sampleRows: s.rows.slice(1, 6) })),
    });
  }
  ok({ sheets });
}

type RichCellType = 'n' | 's' | 'b' | 'd';
interface RichCell {
  value: string | number | boolean | null;
  type?: RichCellType;
  formula?: string;
  displayValue?: string;
}

/**
 * Reads every cell's raw {v, f, t, w} directly off the SheetJS cell object
 * (workbook.Sheets[name][cellRef]) instead of sheet_to_json's header:1
 * flattening (xlsxRead above) — that flattening silently drops `.f`
 * (formula text) entirely, which is the data-loss bug this subcommand
 * exists to fix. Used exclusively by SpreadsheetEditorView
 * (src/spreadsheetEditorView.ts); xlsx-read's existing plain-values
 * contract above is untouched so the agent's current usage of it doesn't
 * change. Also surfaces merged-cell ranges and cell comments — features
 * the editor's grid model doesn't represent — as `unsupportedFeatures`
 * strings rather than dropping them with no trace (charts/pivot tables
 * aren't exposed by SheetJS's community build at all, so they can't be
 * counted here; that's an existing, unchanged limitation, not a new gap).
 */
function xlsxReadRich(args: JsonObject): void {
  const inputPath = textArg(args.inputPath ?? '');
  if (!inputPath) throw new Error('xlsx-read-rich requires "inputPath".');

  const buffer = readFileSync(inputPath);
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true, cellFormula: true });
  const unsupportedFeatures: string[] = [];

  const sheets = workbook.SheetNames.map((name) => {
    const sheet = workbook.Sheets[name];
    const ref = sheet['!ref'];
    const rows: (RichCell | null)[][] = [];
    let commentCount = 0;
    if (ref) {
      const range = XLSX.utils.decode_range(ref);
      if ((range.e.r + 1) * (range.e.c + 1) > 1_000_000) throw new Error(`Sheet "${name}" spans more than one million grid cells. Edit it in Excel to keep cell positions intact.`);
      for (let r = 0; r <= range.e.r; r++) {
        const row: (RichCell | null)[] = [];
        for (let c = 0; c <= range.e.c; c++) {
          const cell = sheet[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
          if (!cell) {
            row.push(null);
            continue;
          }
          if (cell.c && cell.c.length > 0) commentCount += cell.c.length;
          let value: RichCell['value'] = null;
          let type: RichCellType | undefined;
          if (cell.t === 'n') {
            value = typeof cell.v === 'number' ? cell.v : Number(cell.v);
            type = 'n';
          } else if (cell.t === 'b') {
            value = Boolean(cell.v);
            type = 'b';
          } else if (cell.t === 'd') {
            value = cell.v instanceof Date ? cell.v.toISOString() : cellText(cell.v);
            type = 'd';
          } else if (cell.t === 's') {
            value = cellText(cell.v);
            type = 's';
          }
          row.push({ value, type, formula: cell.f, displayValue: cell.w });
        }
        rows.push(row);
      }
    }
    const merges = sheet['!merges'];
    if (merges && merges.length > 0) {
      unsupportedFeatures.push(`Sheet "${name}": ${merges.length} merged cell range(s) shown as separate cells, not merged.`);
    }
    if (commentCount > 0) {
      unsupportedFeatures.push(`Sheet "${name}": ${commentCount} cell comment(s) not shown.`);
    }
    return { name, rows };
  });

  ok({ sheets, unsupportedFeatures });
}

/**
 * Writes cell-by-cell (not aoa_to_sheet, which only ever produces a literal
 * value — no formula-cell support at all) so a formula entered or
 * preserved in the editor survives the write as a real formula cell
 * instead of a flattened number. Same manual-buffer-write workaround as
 * xlsxWrite above (XLSX.writeFile's auto-detection doesn't survive esbuild
 * bundling).
 */
function xlsxWriteRich(args: JsonObject): void {
  const outputPath = textArg(args.outputPath ?? '');
  const sheetsInput = (args.sheets as { name: string; rows: (RichCell | null)[][] }[] | undefined) ?? [];
  if (!outputPath) throw new Error('xlsx-write-rich requires "outputPath".');
  if (sheetsInput.length === 0) throw new Error('xlsx-write-rich requires at least one entry in "sheets".');

  const workbook = XLSX.utils.book_new();
  for (const sheetInput of sheetsInput) {
    const sheet: XLSX.WorkSheet = {};
    let maxRow = 0;
    let maxCol = 0;
    sheetInput.rows.forEach((row, r) => {
      row.forEach((cell, c) => {
        if (!cell || (cell.value === null && !cell.formula)) return;
        maxRow = Math.max(maxRow, r);
        maxCol = Math.max(maxCol, c);
        const out: Partial<XLSX.CellObject> = {};
        if (cell.formula) {
          out.f = cell.formula;
          out.t = cell.type === 's' ? 's' : cell.type === 'b' ? 'b' : 'n';
          if (cell.value !== null) out.v = cell.value;
        } else if (cell.type === 'd') {
          out.t = 'd';
          out.v = new Date(String(cell.value));
        } else if (cell.type === 'b') {
          out.t = 'b';
          out.v = Boolean(cell.value);
        } else if (cell.type === 'n') {
          out.t = 'n';
          out.v = Number(cell.value);
        } else {
          out.t = 's';
          out.v = String(cell.value ?? '');
        }
        sheet[XLSX.utils.encode_cell({ r, c })] = out as XLSX.CellObject;
      });
    });
    sheet['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: maxRow, c: maxCol } });
    XLSX.utils.book_append_sheet(workbook, sheet, sheetInput.name.slice(0, 31) || 'Sheet1');
  }
  const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  writeFileSync(outputPath, buffer);
  ok({ outputPath, sheetCount: sheetsInput.length });
}

// ---- docx read ----

async function docxRead(args: JsonObject): Promise<void> {
  const inputPath = textArg(args.inputPath ?? '');
  if (!inputPath) throw new Error('docx-read requires "inputPath".');

  const result = await mammoth.extractRawText({ path: inputPath });
  ok({ text: result.value, warnings: result.messages.map((m) => m.message) });
}

/**
 * Real .docx -> HTML for the in-app editor (docxEditorView.ts). Mammoth's
 * default style map keeps this semantic (b/i/u, p/h1-h6) rather than
 * reproducing every run-level style the source .docx used — direct
 * font/size/color from the original file don't survive this pass. That's
 * an accepted limit, not a bug: the editor lets the user re-apply
 * font/size/color going forward, and docx-write-rich below serializes
 * exactly what the editor's own toolbar produced, which is the only
 * formatting round-tripping actually needs to preserve.
 */
async function docxToHtml(args: JsonObject): Promise<void> {
  const inputPath = textArg(args.inputPath ?? '');
  if (!inputPath) throw new Error('docx-to-html requires "inputPath".');

  const result = await mammoth.convertToHtml({ path: inputPath }, { ignoreEmptyParagraphs: args.preserveEmptyParagraphs !== true });
  ok({ html: result.value, warnings: result.messages.map((m) => m.message) });
}

// ---- docx write (constrained markdown -> real .docx) ----


// ---- sources (shared with reports and movies) ----

/**
 * args.sources, checked before anything is written: every file must exist
 * and hold the quoted words, every web address must have been opened or
 * returned by a tool in this conversation (agent/sourceCheck.ts). Returns
 * the lines for a "Where this comes from" section, or throws listing what
 * is not real so the file is never written with it.
 */
async function checkedSources(args: JsonObject, command: string): Promise<{ text: string; label: string }[]> {
  if (!Array.isArray(args.sources) || !args.sources.length) return [];
  const items: SourceItem[] = (args.sources as unknown[]).map((item, i) => parseSourceItem(item, `source-${i + 1}`, 'evidence'));
  const results = await checkSources(items, {
    resolve: (ref) => path.resolve(ref.replace(/^file:\/\//, '')),
    readText: (file) => readSourceText(file, process.argv[1] ?? __filename),
    seenUrls: readSeenUrls(process.env[SEEN_URLS_ENV]),
    pageCopy: (url) => readPageCopy(process.env[SEEN_URLS_ENV], url),
  });
  const failed = results.filter((r) => !r.ok && r.status !== 'unreadable');
  if (failed.length) {
    throw new Error(`${command} did not write the file: ${failed.length} cited source${failed.length === 1 ? ' is' : 's are'} not shown to be real. ${failed.map((r) => `${r.id}: ${r.label}. ${r.detail}`).join(' ')} Fix each (quote the file exactly, cite an address a tool opened, or mark it inference or general_knowledge), then run it again.`);
  }
  return results.map((r, i) => ({ text: items[i].claim || items[i].source || r.id, label: [r.label, r.detail, r.rationale ? `Reason: ${r.rationale}` : '', r.assumptions?.length ? `Assumptions: ${r.assumptions.join('; ')}` : '', r.sensitivity ? `If changed: ${r.sensitivity}` : '', `Claim support (agent assessment): ${r.support_status ?? 'unverified'}`].filter(Boolean).join(' · ') }));
}

const SOURCES_HEADING = 'Where this comes from';

// ---- visual style (shared with reports, charts and movies) ----

type OfficeTokens = ReturnType<typeof officeTokensFor>;

/**
 * The editorial design for a Word, PowerPoint or PDF file, from args.design
 * {profile, overrides, requirements} or the shorter args.style (any profile
 * name, including custom and choose-for-me). Null when neither is given.
 * Shared with movies and pages through services/editorialDesign.ts.
 */
function designArg(args: JsonObject, target: EditorialTarget, parts: string[], text = ''): ResolvedDesign | null {
  const d = (args.design && typeof args.design === 'object' && !Array.isArray(args.design) ? args.design : {}) as JsonObject;
  const profile = d.profile ?? (args.style === '' || args.style === null ? undefined : args.style);
  if (profile === undefined && !d.overrides) return null;
  if (profile !== undefined && !normalizeEditorialChoice(profile)) throw new Error('"style" (or design.profile) must be economist-inspired, reuters-inspired, nyt-inspired, custom, choose-for-me (or economist, reuters, nyt, clean).');
  try {
    return resolveDesign([{ from: 'artifact', profile: profile ?? 'custom', overrides: d.overrides as never }], { target, parts, text });
  } catch (err) {
    if (err instanceof DesignError) throw new Error(err.message);
    throw err;
  }
}

/** The requirement ledger for a document or deck: what the format can do, and whether the exact words and style are there. */
function documentLedger(args: JsonObject, target: EditorialTarget, design: ResolvedDesign | null, allText: string): { requirements?: Requirement[]; ledger?: string } {
  const d = (args.design && typeof args.design === 'object' ? args.design : {}) as JsonObject;
  const { requirements, errors } = validateRequirements(d.requirements ?? args.requirements);
  if (errors.length) throw new Error(errors.join(' '));
  if (!requirements.length) return {};
  const evaluated = evaluateRequirements(target, requirements, (r) => {
    if (r.kind === 'style') {
      const want = normalizeEditorialChoice(r.exactRequest.replace(/.*?(economist|reuters|nyt|new york times|custom|choose for me).*/i, '$1'));
      return want ? { ok: Boolean(design && (design.requested === want || design.profile === want)), implementation: design ? describeDesign(design) : 'no design' } : { ok: null };
    }
    if (r.kind === 'words') {
      const quoted = /"([^"]+)"|“([^”]+)”/.exec(r.exactRequest);
      const want = quoted?.[1] ?? quoted?.[2];
      return want ? { ok: allText.includes(want), ...(allText.includes(want) ? { implementation: 'Exact words present' } : { evidence: `"${want}" does not appear.` }) } : { ok: null };
    }
    return { ok: null };
  });
  return { requirements: evaluated, ledger: ledgerSummary(evaluated) };
}

/** What a file's metadata says about its design: the schema, profile and why. */
function designMetadata(design: ResolvedDesign | null): string | undefined {
  return design ? `${EDITORIAL_SCHEMA} profile=${design.profile} requested=${design.requested}${design.reason ? ` (${design.reason})` : ''}` : undefined;
}

/** Word paragraph styles for a chosen look: fonts and colours only, so Word's own heading structure stays intact. */
/** Space after each paragraph (8 pt) and 1.15 lines, so text is not packed together in Word. */
const READABLE_PARAGRAPH = { spacing: { after: 160, line: 276 } };

function docxStyles(design: ResolvedDesign | VisualStyle | null) {
  // No design chosen: Word's own fallback is Times New Roman 10 pt with no spacing. Use a plain, readable default.
  if (!design) {
    // Each level smaller than the one above, so a reply's headings nest under the conversation title.
    const h = (size: number, italics = false) => ({ run: { font: 'Calibri', color: '1F4E79', bold: true, italics, size }, paragraph: { spacing: { before: 240, after: 120 } } });
    return { default: { document: { run: { font: 'Calibri', size: 22 }, paragraph: READABLE_PARAGRAPH },
      heading1: h(32), heading2: h(28), heading3: h(26), heading4: h(24), heading5: h(22), heading6: h(22, true) } };
  }
  const o: OfficeTokens = typeof design === 'string' ? { ...VISUAL_STYLE_SPECS[design].office } : officeTokensFor(design);
  const head = (size: number) => ({ run: { font: o.headFont, color: o.ink, bold: true, size } });
  return {
    default: {
      document: { run: { font: o.bodyFont, color: o.ink, size: 22 }, paragraph: READABLE_PARAGRAPH },
      title: { run: { font: o.headFont, color: o.ink, bold: true, size: 48 } },
      heading1: head(32), heading2: head(26), heading3: head(23),
    },
  };
}

/**
 * Markdown, or an Obsidian note given as inputPath, to a new Word file.
 * markdownDocx.ts carries every part of the note over (nested lists,
 * images, hyperlinks, footnotes, callouts) and reports what it could not.
 */
/**
 * Suggested edits to someone's Word file, as a copy of it with each change tracked (in `author`'s name) for
 * the person to accept or reject in Word. The original is never touched: the copy is "<name> (v2).docx" unless
 * outputPath names another file. The revision is a .docx (revisedPath) or Markdown (revisedMarkdown).
 */
async function trackRevision(args: JsonObject): Promise<Record<string, unknown>> {
  const original = path.resolve(textArg(args.originalPath ?? ''));
  if (!args.originalPath || !existsSync(original)) throw new Error('docx-track-revision requires "originalPath", the Word file to suggest changes to.');
  const output = args.outputPath ? path.resolve(textArg(args.outputPath)) : nextVersionPath(original);
  if (output === original) throw new Error('The original is never overwritten; leave outputPath out to save a "(v2)" copy.');
  let revised = args.revisedPath ? path.resolve(textArg(args.revisedPath)) : '';
  let temp = '';
  if (!revised) {
    const markdown = textArg(args.revisedMarkdown ?? '');
    if (!markdown.trim()) throw new Error('docx-track-revision requires "revisedPath" (a .docx) or "revisedMarkdown" (the revised text).');
    const { children } = markdownToDocx(markdown, {});
    temp = path.join(path.dirname(output), `.marginalia-revision-${process.pid}-${Date.now()}.docx`);
    writeFileSync(temp, await Packer.toBuffer(new Document({ sections: [{ children }] })));
    revised = temp;
  }
  try {
    const author = textArg(args.author ?? 'Marginalia (suggested)');
    const r = await mergeDocxTracked({ minePath: original, theirsPath: revised, outputPath: output, theirAuthor: author });
    return {
      outputPath: r.outputPath, original, author, changedParagraphs: r.changes,
      note: r.changes
        ? `Saved a copy with ${r.changes} paragraph${r.changes === 1 ? '' : 's'} of tracked changes in the name "${author}". The original is unchanged. The person accepts or rejects each change in Word (Review, Accept or Reject).`
        : 'No differences from the original, so no copy with changes was needed.',
    };
  } finally {
    if (temp) { try { (await import('fs')).unlinkSync(temp); } catch { /* best effort */ } }
  }
}

function keptNote(kept: unknown): Record<string, unknown> {
  return kept && typeof kept === 'object' ? { keptOriginal: kept } : {};
}

async function docxWrite(args: JsonObject): Promise<void> {
  const outputPath = textArg(args.outputPath ?? '');
  const inputPath = args.inputPath ? textArg(args.inputPath) : '';
  if (!outputPath) throw new Error('docx-write requires "outputPath".');
  if (!args.markdown && !inputPath) throw new Error('docx-write requires "markdown" or "inputPath" (a .md file).');
  const markdown = args.markdown ? textArg(args.markdown) : readFileSync(inputPath, 'utf8');
  if (!markdown.trim()) throw new Error('docx-write requires non-empty "markdown".');

  // The organization's own template, when the person has put one in Marginalia/Templates/, is the default.
  // It does not take images or footnotes yet: those documents keep the house style and say why.
  const managedTemplate = managedWordTemplate();
  const orgTemplate = managedTemplate ?? (args.template === false || args.design ? undefined : (typeof args.template === 'string' ? path.resolve(args.template) : findOrgTemplate(outputPath)));
  if (orgTemplate) {
    const unsupported = [/!\[[^\]]*\]\(|!\[\[/.test(markdown) ? 'images' : '', /\[\^[^\]]+\]/.test(markdown) ? 'footnotes' : ''].filter(Boolean);
    if (!unsupported.length) {
      const sources = await checkedSources(args, 'docx-write');
      const body = sources.length ? `${markdown}\n\n## ${SOURCES_HEADING}\n\n${sources.map((x) => `- ${x.text} (${x.label})`).join('\n')}\n` : markdown;
      const filled = await fillDocxTemplate({ templatePath: orgTemplate, markdown: body, fields: (args.fields as Record<string, string>) ?? {}, outputPath });
      ok({ ...filled, templateUsed: orgTemplate });
      return;
    }
    if (managedTemplate) throw new Error(`The organization's required Word template cannot take ${unsupported.join(' or ')} yet. Remove that content or ask IT for a different workflow.`);
    args.templateSkipped = `Your Word template (${path.basename(orgTemplate)}) does not take ${unsupported.join(' or ')} yet, so this document uses the house style.`;
  }

  const sources = await checkedSources(args, 'docx-write');
  const withSources = sources.length ? `${markdown}\n\n## ${SOURCES_HEADING}\n\n${sources.map((x) => `- ${x.text} (${x.label})`).join('\n')}\n` : markdown;
  const baseDir = args.baseDir ? textArg(args.baseDir) : inputPath ? path.dirname(path.resolve(inputPath)) : undefined;
  const vaultPath = args.vaultPath ? textArg(args.vaultPath) : undefined;
  const { children, footnotes, warnings } = markdownToDocx(withSources, { baseDir, vaultPath });

  const design = designArg(args, 'docx', ['text'], markdown);
  const ledger = documentLedger(args, 'docx', design, markdown);
  const styles = docxStyles(design);
  const doc = new Document({ styles, ...(design ? { description: designMetadata(design) } : {}), footnotes, sections: [{ children }] });
  // Awaited, not .then(): run inside the tool server, a callback's result would be lost.
  const buffer = await Packer.toBuffer(doc);
  {
    writeFileSync(outputPath, buffer);
    ok({ outputPath, ...(args.templateSkipped ? { templateSkipped: args.templateSkipped } : {}), ...(warnings.length ? { warnings } : {}), ...(design ? { design: describeDesign(design), profile: design.profile, ...(design.reason ? { designReason: design.reason } : {}), ...(design.warnings.length ? { designWarnings: design.warnings } : {}) } : {}), ...ledger });
  }
}

interface RichRun {
  text?: string;
  bold?: boolean;
  italics?: boolean;
  underline?: boolean;
  font?: string;
  /** Point size, e.g. 12 — converted to docx's native half-points below. */
  sizePt?: number;
  /** 6-hex-digit color, no "#" (docx's own TextRun.color convention). */
  color?: string;
  /** Present instead of `text` for an image run — raw b64, no "data:image/..." prefix. */
  imageBase64?: string;
  imageFormat?: 'png' | 'jpg' | 'gif' | 'bmp';
  imageWidthPx?: number;
  imageHeightPx?: number;
  /** Written as a real Word tracked change (w:ins / w:del) instead of plain text. */
  revision?: { type: 'ins' | 'del'; author: string; date: string };
  /** Absolute http(s)/mailto URL; consecutive runs with the same link become one hyperlink. */
  link?: string;
}

interface RichComment { id: number; author: string; date?: string; text: string }

interface RichBlock {
  /** 'paragraph' | 'heading1'..'heading6' | 'bullet' | 'number' | 'textbox' | 'table' — anything else falls back to a plain paragraph. */
  type: string;
  align?: 'left' | 'center' | 'right' | 'justify';
  /** 1 = single, 1.15, 1.5, 2 = double — matches the multiplier a UI line-spacing dropdown would show. */
  lineSpacing?: number;
  runs: RichRun[];
  /** Only for type 'table': plain text per cell (same flattened fidelity docx-write's own markdown table conversion already uses — no per-cell run formatting). */
  tableRows?: string[][];
  /** Draft tables retain inline formatting instead of flattening each cell. */
  tableCellRuns?: RichRun[][][];
  /** Comments anchored to this whole paragraph (ids from args.comments). */
  commentIds?: number[];
}

/**
 * Structured blocks -> real .docx, used by the in-app editor's Save button
 * (docxEditorView.ts). Deliberately narrower than docx-write above: it
 * takes exactly the block/run shapes a contenteditable toolbar can
 * produce — flat paragraphs/headings, one-level bullet/numbered items, a
 * flattened table, images, and a bordered "text box" paragraph — rather
 * than parsing arbitrary HTML. Real Word text boxes are independently
 * positioned floating shapes; this renders a 'textbox' block as a
 * bordered, shaded paragraph in the normal document flow instead — a
 * deliberate simplification, not an attempt at floating-shape placement.
 */
async function docxWriteRich(args: JsonObject): Promise<void> {
  if (managedWordTemplate()) throw new Error('The organization requires a Word template for new documents. This rich editor cannot preserve that template; create the document through the template writer instead.');
  const outputPath = textArg(args.outputPath ?? '');
  const blocks = [...((args.blocks as RichBlock[] | undefined) ?? [])];
  if (!outputPath) throw new Error('docx-write-rich requires "outputPath".');
  if (blocks.length === 0) throw new Error('docx-write-rich requires at least one entry in "blocks".');
  const sources = await checkedSources(args, 'docx-write-rich');
  if (sources.length) {
    blocks.push({ type: 'heading2', runs: [{ text: SOURCES_HEADING }] });
    for (const x of sources) blocks.push({ type: 'bullet', runs: [{ text: `${x.text} ` }, { text: `(${x.label})`, italics: true }] });
  }

  const ALIGNMENT: Record<string, (typeof AlignmentType)[keyof typeof AlignmentType]> = {
    left: AlignmentType.LEFT,
    center: AlignmentType.CENTER,
    right: AlignmentType.RIGHT,
    justify: AlignmentType.JUSTIFIED,
  };
  const TEXTBOX_BORDER = { style: 'single', size: 8, color: 'AAAAAA' } as const;

  let revisionId = 1;
  function toRun(r: RichRun): ParagraphChild {
    if (r.imageBase64) {
      return new ImageRun({
        data: Buffer.from(r.imageBase64, 'base64'),
        type: r.imageFormat ?? 'png',
        transformation: { width: r.imageWidthPx ?? 300, height: r.imageHeightPx ?? 200 },
      });
    }
    const options = {
      text: r.text ?? '',
      bold: r.bold,
      italics: r.italics,
      underline: r.underline ? {} : undefined,
      font: r.font,
      size: r.sizePt ? Math.round(r.sizePt * 2) : undefined,
      color: r.color,
    };
    if (r.revision) {
      const change = { id: revisionId++, author: r.revision.author || 'Unknown author', date: r.revision.date || new Date().toISOString() };
      return r.revision.type === 'del' ? new DeletedTextRun({ ...options, ...change }) : new InsertedTextRun({ ...options, ...change });
    }
    return new TextRun(options);
  }

  /** Runs -> paragraph children, grouping consecutive runs that share a link. */
  function toChildren(runs: RichRun[]): ParagraphChild[] {
    const children: ParagraphChild[] = [];
    for (let i = 0; i < runs.length; i++) {
      const link = runs[i].link;
      if (!link || !/^(https?:|mailto:)/i.test(link)) { children.push(toRun(runs[i])); continue; }
      const grouped: ParagraphChild[] = [];
      while (i < runs.length && runs[i].link === link) grouped.push(toRun(runs[i++]));
      i--;
      children.push(new ExternalHyperlink({ link, children: grouped }));
    }
    return children;
  }

  const comments = ((args.comments as RichComment[] | undefined) ?? []).filter((c) => Number.isInteger(c.id) && c.text);
  const commentIds = new Set(comments.map((c) => c.id));
  function withComments(children: ParagraphChild[], ids: number[] | undefined): ParagraphChild[] {
    const valid = (ids ?? []).filter((id) => commentIds.has(id));
    if (!valid.length) return children;
    return [
      ...valid.map((id) => new CommentRangeStart(id)),
      ...children,
      ...valid.flatMap((id) => [new CommentRangeEnd(id), new TextRun({ children: [new CommentReference(id)] })]),
    ];
  }

  let numberedIndex = 0;
  const elements: (Paragraph | Table)[] = blocks.map((block) => {
    if (block.type !== 'number') numberedIndex = 0;

    if (block.type === 'table') {
      const rows = (block.tableRows ?? []).map(
        (row, rowIndex) =>
          new TableRow({
            children: row.map((cell, cellIndex) => new TableCell({ children: [block.tableCellRuns?.[rowIndex]?.[cellIndex] ? new Paragraph({ children: toChildren(block.tableCellRuns[rowIndex][cellIndex]) }) : new Paragraph(cell)] })),
          }),
      );
      return new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } });
    }

    const runs = withComments(toChildren(block.runs), block.commentIds);
    const headingMatch = /^heading([1-6])$/.exec(block.type);
    const spacing = block.lineSpacing ? { line: Math.round(block.lineSpacing * 240), lineRule: 'auto' as const } : undefined;

    if (block.type === 'number') {
      numberedIndex += 1;
      return new Paragraph({
        children: [new TextRun(`${numberedIndex}. `), ...runs],
        spacing,
      });
    }
    return new Paragraph({
      heading: headingMatch ? HEADING_LEVELS[Number(headingMatch[1]) - 1] : undefined,
      alignment: block.align ? ALIGNMENT[block.align] : undefined,
      bullet: block.type === 'bullet' ? { level: 0 } : undefined,
      spacing,
      shading: block.type === 'textbox' ? { fill: 'F2F2F2' } : undefined,
      border:
        block.type === 'textbox'
          ? { top: TEXTBOX_BORDER, bottom: TEXTBOX_BORDER, left: TEXTBOX_BORDER, right: TEXTBOX_BORDER }
          : undefined,
      children: runs,
    });
  });

  const richDesign = designArg(args, 'docx', ['text']);
  // A document edited in the Word editor keeps its own look: no house defaults unless a design was chosen.
  const richStyles = richDesign ? docxStyles(richDesign) : undefined;
  const doc = new Document({
    ...(richStyles ? { styles: richStyles } : {}),
    features: { trackRevisions: args.trackRevisions === true },
    comments: {
      children: comments.map((c) => ({
        id: c.id,
        author: c.author || 'Unknown author',
        date: c.date && !Number.isNaN(Date.parse(c.date)) ? new Date(c.date) : new Date(),
        children: c.text.split(/\r?\n/).map((line) => new Paragraph({ children: [new TextRun(line)] })),
      })),
    },
    sections: [{ children: elements }],
  });
  const buffer = await Packer.toBuffer(doc);
  writeFileSync(outputPath, buffer);
  ok({ outputPath });
}

const HEADING_LEVELS = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6,
];

// ---- pptx write ----

interface PptxSlideInput {
  title?: string;
  bullets?: string[];
  notes?: string;
}

async function pptxWrite(args: JsonObject): Promise<void> {
  const outputPath = textArg(args.outputPath ?? '');
  const title = args.title ? textArg(args.title) : undefined;
  const subtitle = args.subtitle ? textArg(args.subtitle) : undefined;
  const slides = (args.slides as PptxSlideInput[] | undefined) ?? [];
  if (!outputPath) throw new Error('pptx-write requires "outputPath".');
  if (slides.length === 0 && !title) throw new Error('pptx-write requires "title" and/or at least one entry in "slides".');

  // Every deck gets a look (the default when none is chosen): left-aligned
  // headlines, a rule in the style's mark, plain background. Never the
  // centred-title, blank-white deck.
  const deckText = [title, subtitle, ...slides.flatMap((s) => [s.title ?? '', ...(s.bullets ?? []), s.notes ?? ''])].join('\n');
  const design = designArg(args, 'pptx', slides.map(() => 'text'), deckText) ?? resolveDesign([{ from: 'artifact', profile: DEFAULT_VISUAL_STYLE }], { target: 'pptx' });
  const style = design.style;
  const o = officeTokensFor(design);
  const ledger = documentLedger(args, 'pptx', design, deckText);
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.subject = designMetadata(design) ?? '';
  const W = 13.333;
  const mark = (s: PptxGenJS.Slide, y: number) => {
    // A short mark above the headline, never a coloured band across the top.
    if (style === 'economist' || style === 'reuters') s.addShape(pptx.ShapeType.rect, { x: 0.6, y, w: style === 'economist' ? 0.55 : 0.4, h: style === 'economist' ? 0.1 : 0.05, fill: { color: o.mark }, line: { color: o.mark, width: 0 } });
    else s.addShape(pptx.ShapeType.line, { x: 0.6, y, w: W - 1.2, h: 0, line: { color: o.rule, width: 0.75 } });
  };

  if (title) {
    const titleSlide = pptx.addSlide();
    titleSlide.background = { color: o.background };
    mark(titleSlide, 2.3);
    titleSlide.addText(title, { x: 0.6, y: 2.5, w: W - 1.2, h: 1.6, fontSize: 40, bold: true, fontFace: o.headFont, color: o.ink, align: 'left', valign: 'top' });
    if (subtitle) titleSlide.addText(subtitle, { x: 0.6, y: 4.2, w: W - 1.2, h: 0.9, fontSize: 20, fontFace: o.bodyFont, color: o.muted, align: 'left', valign: 'top' });
  }

  const sources = await checkedSources(args, 'pptx-write');
  const sourceSlides: PptxSlideInput[] = [];
  for (let i = 0; i < sources.length; i += 6) {
    sourceSlides.push({ title: i ? `${SOURCES_HEADING} (continued)` : SOURCES_HEADING, bullets: sources.slice(i, i + 6).map((x) => `${x.text} (${x.label})`) });
  }
  for (const slide of [...slides, ...sourceSlides]) {
    const s = pptx.addSlide();
    s.background = { color: o.background };
    let nextY = 0.55;
    if (slide.title) {
      mark(s, 0.45);
      s.addText(slide.title, { x: 0.6, y: nextY + 0.05, w: W - 1.2, h: 0.95, fontSize: 28, bold: true, fontFace: o.headFont, color: o.ink, align: 'left', valign: 'top' });
      nextY += 1.25;
    }
    if (slide.bullets && slide.bullets.length > 0) {
      s.addText(
        slide.bullets.map((text) => ({ text, options: { bullet: { indent: 18 }, breakLine: true } })),
        { x: 0.6, y: nextY, w: W - 1.2, h: 7.5 - nextY - 0.6, fontSize: 18, fontFace: o.bodyFont, color: o.ink, valign: 'top', paraSpaceAfter: 8 },
      );
    }
    if (slide.notes) s.addNotes(slide.notes);
  }

  await pptx.writeFile({ fileName: outputPath });
  ok({ outputPath, slideCount: slides.length + sourceSlides.length + (title ? 1 : 0), style, profile: design.profile, design: describeDesign(design), ...(design.reason ? { designReason: design.reason } : {}), ...(design.warnings.length ? { designWarnings: design.warnings } : {}), sourcesChecked: sources.length, ...ledger });
}

// ---- pptx read ----

/**
 * A .pptx is a zip of XML parts (jszip already bundled for archivePreview.ts,
 * reused here rather than adding a whole new pptx-parsing dependency).
 * Slide text lives in `ppt/slides/slideN.xml` as a sequence of `<a:t>` runs
 * — this reads slide/notes text only (same "plain values only" scope as
 * every other -read subcommand here), not layout, images, or speaker-note
 * formatting.
 */
function requiredPath(args: JsonObject, command: string): string {
  const inputPath = textArg(args.inputPath ?? '');
  if (!inputPath) throw new Error(`${command} requires "inputPath".`);
  return inputPath;
}

async function pptxRead(args: JsonObject): Promise<void> {
  const inputPath = textArg(args.inputPath ?? '');
  if (!inputPath) throw new Error('pptx-read requires "inputPath".');

  const zip = await JSZip.loadAsync(readFileSync(inputPath));
  const numberedSlideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));

  const slides: { index: number; text: string; notes: string; comments: Awaited<ReturnType<typeof readPresentationComments>> }[] = [];
  const warnings: string[] = [];
  const slideOrder = zip.file('ppt/presentation.xml');
  const deckRels = zip.file('ppt/_rels/presentation.xml.rels');
  let slideFiles = numberedSlideFiles;
  if (slideOrder && deckRels) {
    const presentation = new DOMParser().parseFromString(await slideOrder.async('text'), 'application/xml');
    const relationships = new DOMParser().parseFromString(await deckRels.async('text'), 'application/xml');
    const targets = new Map(Array.from(relationships.getElementsByTagName('Relationship')).map((rel) => [rel.getAttribute('Id'), rel.getAttribute('Target')]));
    const ids = Array.from(presentation.getElementsByTagNameNS('http://schemas.openxmlformats.org/presentationml/2006/main', 'sldId'));
    slideFiles = ids.map((slide) => {
      const id = slide.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? slide.getAttribute('r:id');
      const target = targets.get(id);
      if (!target) throw new Error('A slide in the PowerPoint order list has no file relationship. Nothing was opened.');
      const file = target.startsWith('/') ? target.slice(1) : path.posix.normalize(path.posix.join('ppt', target));
      if (!zip.file(file)) throw new Error(`A slide in the PowerPoint order list is missing: ${file}. Nothing was opened.`);
      return file;
    });
  } else warnings.push('Slide order could not be verified; showing slides by file number.');
  for (const slideFile of slideFiles) {
    const index = Number(slideFile.match(/\d+/)![0]);
    const xml = await zip.file(slideFile)!.async('text');
    const text = extractPptxRunText(xml);

    const slideRels = zip.file(`ppt/slides/_rels/slide${index}.xml.rels`);
    const noteTarget = slideRels && Array.from(new DOMParser().parseFromString(await slideRels.async('text'), 'application/xml').getElementsByTagName('Relationship'))
      .find((rel) => rel.getAttribute('Type')?.endsWith('/notesSlide'))?.getAttribute('Target');
    const notesFile = noteTarget ? path.posix.normalize(path.posix.join('ppt/slides', noteTarget)) : '';
    const notesEntry = notesFile ? zip.file(notesFile) : null;
    const notes = notesEntry ? extractPptxRunText(await notesEntry.async('text')) : '';

    let comments: Awaited<ReturnType<typeof readPresentationComments>> = [];
    try { comments = await readPresentationComments(zip, slideFile, index); }
    catch (error) { warnings.push(`Slide ${index}: could not read comments (${(error as Error).message}).`); }
    slides.push({ index, text, notes, comments });
  }

  ok({ slideCount: slides.length, slides, warnings });
}

/** Every `<a:t>...</a:t>` text run, in document order, joined with newlines between paragraphs (`</a:p>`) so wrapped/multi-run text doesn't collapse onto one line. */
function extractPptxRunText(xml: string): string {
  const paragraphs = xml.split(/<a:p[ >]/).slice(1);
  const lines = paragraphs.map((p) => {
    const runs = [...p.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((m) => decodeXmlEntities(m[1]));
    return runs.join('');
  });
  return lines.filter((line) => line.length > 0).join('\n');
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

// ---- pdf read ----

/**
 * Text extraction only, via pdf.js (Mozilla's own PDF engine — the same
 * one Chromium's built-in PDF viewer is descended from, so it handles the
 * same real-world PDF quirks that viewer does rather than a narrower
 * from-scratch parser). Imported dynamically, not at module top-level —
 * pdf.js prints DOMMatrix/Path2D canvas-polyfill warnings to stderr as a
 * side effect of merely loading (even when this text-only extraction never
 * touches canvas), and every OTHER subcommand (xlsx-read, docx-write, …)
 * would otherwise pay that noise on every single invocation.
 */
/**
 * The scanned images on pages that have no text layer, saved as PNG, so a
 * vision model can read a scanned PDF with no OCR program, Python or native
 * canvas: pdf.js decodes every image filter (JPEG, JBIG2, CCITT fax, Flate)
 * itself. {inputPath, outputDir, fromPage?, maxPages? (default 10)}.
 */
async function pdfScanImages(args: JsonObject): Promise<void> {
  const inputPath = textArg(args.inputPath ?? '');
  const outputDir = textArg(args.outputDir ?? '');
  if (!inputPath || !outputDir) throw new Error('pdf-scan-images requires "inputPath" and "outputDir".');
  const fromPage = Math.max(1, Number(args.fromPage) || 1);
  const maxPages = Math.min(30, Math.max(1, Number(args.maxPages) || 10));
  const { getDocument, GlobalWorkerOptions, OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  GlobalWorkerOptions.workerSrc = pathToFileURL(path.join(__dirname, 'pdf.worker.mjs')).href;
  mkdirSync(outputDir, { recursive: true });
  const loadingTask = getDocument({ data: new Uint8Array(readFileSync(inputPath)), useSystemFonts: true });
  const doc = await loadingTask.promise;
  const images: { page: number; path: string; width: number; height: number }[] = [];
  const scannedPages: number[] = [];
  let nextPage: number | null = null;
  for (let i = fromPage; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    if (content.items.some((item) => 'str' in item && item.str.trim())) continue;
    if (scannedPages.length >= maxPages) { nextPage = i; break; }
    scannedPages.push(i);
    const ops = await page.getOperatorList();
    let n = 0;
    for (let k = 0; k < ops.fnArray.length; k++) {
      const fn = ops.fnArray[k];
      let candidate: unknown;
      const operatorArgs: unknown = ops.argsArray[k];
      const operatorArg: unknown = Array.isArray(operatorArgs) ? operatorArgs[0] : undefined;
      if (fn === OPS.paintImageXObject) {
        if (typeof operatorArg !== 'string') continue;
        candidate = await new Promise<unknown>((resolve) => {
          (operatorArg.startsWith('g_') ? page.commonObjs : page.objs).get(operatorArg, resolve);
        });
      } else if (fn === OPS.paintInlineImageXObject) candidate = operatorArg;
      if (!isPdfOperatorImage(candidate) || candidate.width < 16 || candidate.height < 16) continue;
      const img = candidate;
      const file = path.join(outputDir, `page-${i}${n ? `-${n + 1}` : ''}.png`);
      writeFileSync(file, encodePng(img.width, img.height, img.data, img.kind));
      images.push({ page: i, path: file, width: img.width, height: img.height });
      n++;
    }
    page.cleanup();
  }
  await loadingTask.destroy();
  ok({ pageCount: doc.numPages, scannedPages, images, nextPage });
}

function isPdfOperatorImage(value: unknown): value is { width: number; height: number; data: Uint8Array | Uint8ClampedArray; kind: number } {
  if (!value || typeof value !== 'object') return false;
  const image = value as Record<string, unknown>;
  return typeof image.width === 'number' && typeof image.height === 'number'
    && typeof image.kind === 'number' && image.kind !== 0
    && (image.data instanceof Uint8Array || image.data instanceof Uint8ClampedArray);
}

async function pdfRead(args: JsonObject): Promise<void> {
  const inputPath = textArg(args.inputPath ?? '');
  if (!inputPath) throw new Error('pdf-read requires "inputPath".');

  const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  // pdf.worker.mjs is copied next to doc-tools.cjs by esbuild.config.mjs's
  // copyPdfWorker() at build time (see its comment for why it can't just
  // be bundled in) — __dirname here is doc-tools.cjs's real runtime
  // directory, not a bundle-time path, so this resolves correctly wherever
  // the plugin folder actually lives on disk.
  GlobalWorkerOptions.workerSrc = pathToFileURL(path.join(__dirname, 'pdf.worker.mjs')).href;
  const data = new Uint8Array(readFileSync(inputPath));
  const loadingTask = getDocument({ data, useSystemFonts: true });
  const doc = await loadingTask.promise;

  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    // pdf.js reports items with hasEOL to mark line breaks it detected from
    // glyph positioning — used here instead of guessing from whitespace
    // alone, so wrapped lines in the source PDF stay separate lines here too.
    let text = '';
    for (const item of content.items) {
      if ('str' in item) {
        text += item.str;
        if (item.hasEOL) text += '\n';
      }
    }
    pages.push(text.trim());
  }
  await loadingTask.destroy();

  const fullText = pages.join('\n\n');
  const outputPath = args.outputPath ? textArg(args.outputPath) : '';
  if (outputPath) {
    writeFileSync(outputPath, JSON.stringify({ pages }), 'utf8');
    ok({ outputPath, pageCount: pages.length, preview: fullText.slice(0, 2000) });
  }
  ok({ pageCount: pages.length, pages, text: fullText });
}

// ---- pdf write ----

/**
 * Constrained on purpose, same "plain values only" scope as every other
 * -write subcommand here: a title plus a flat list of paragraphs, no
 * tables/images/custom layout. pdfmake (not pdf-lib — see VERSIONS.md:
 * pdf-lib hasn't shipped a stable release in ~4 years) needs real font
 * files on disk since a PDF embeds actual font program bytes, not
 * something bundlable as JS source; esbuild.config.mjs's
 * copyPdfMakeFonts() copies the four Roboto .ttf files next to
 * doc-tools.cjs at build time, resolved here via __dirname the same way
 * pdf-read resolves pdf.worker.mjs. Imported dynamically for the same
 * reason pdf-read imports pdf.js lazily: keep pdfmake's module-load cost
 * off every unrelated subcommand.
 */
async function pdfWrite(args: JsonObject): Promise<void> {
  const outputPath = textArg(args.outputPath ?? '');
  const title = args.title ? textArg(args.title) : undefined;
  const paragraphs = (args.paragraphs as string[] | undefined) ?? [];
  const markdown = args.markdown ? textArg(args.markdown) : args.inputPath ? readFileSync(textArg(args.inputPath), 'utf8') : '';
  if (!outputPath) throw new Error('pdf-write requires "outputPath".');
  if (!title && !markdown.trim() && paragraphs.length === 0) throw new Error('pdf-write requires "markdown", "inputPath", "title" or non-empty "paragraphs".');

  const { default: pdfMake } = await import('pdfmake');
  const fontsDir = path.join(__dirname, 'fonts', 'Roboto');
  pdfMake.fonts = {
    Roboto: {
      normal: path.join(fontsDir, 'Roboto-Regular.ttf'),
      bold: path.join(fontsDir, 'Roboto-Medium.ttf'),
      italics: path.join(fontsDir, 'Roboto-Italic.ttf'),
      bolditalics: path.join(fontsDir, 'Roboto-MediumItalic.ttf'),
    },
  };
  // No network calls from any writer, per this file's own security
  // convention (see the doc-tools.cjs module doc) — pdfmake can otherwise
  // fetch remote images/fonts referenced in a docDefinition.
  pdfMake.setUrlAccessPolicy(() => false);
  // Only the Roboto files above are ever read locally; nothing in this
  // subcommand's input schema can reference an arbitrary local path.
  pdfMake.setLocalAccessPolicy(() => true);

  // PDF embeds real font files and only Roboto ships, so a style sets
  // colours and the rule under the title, not the typeface.
  const pdfDesign = designArg(args, 'pdf', ['text'], markdown || paragraphs.join('\n'));
  const pdfStyle = pdfDesign?.style ?? null;
  const po = pdfDesign ? officeTokensFor(pdfDesign) : null;
  const pdfLedger = documentLedger(args, 'pdf', pdfDesign, markdown || paragraphs.join('\n'));
  const content: Record<string, unknown>[] = [];
  if (title) {
    content.push({ text: title, fontSize: 20, bold: true, color: po ? `#${po.ink}` : undefined, margin: [0, 0, 0, po ? 6 : 12] });
    if (po) content.push({ canvas: [{ type: 'line', x1: 0, y1: 0, x2: pdfStyle === 'economist' || pdfStyle === 'reuters' ? 40 : 515, y2: 0, lineWidth: pdfStyle === 'economist' ? 4 : pdfStyle === 'reuters' ? 3 : 1, lineColor: `#${pdfStyle === 'economist' || pdfStyle === 'reuters' ? po.mark : po.rule}` }], margin: [0, 0, 0, 12] });
  }
  const rendered = markdown.trim() ? markdownToPdf(markdown) : null;
  if (rendered) content.push(...rendered.content);
  else for (const p of paragraphs) content.push({ text: p, margin: [0, 0, 0, 8] });
  const sources = await checkedSources(args, 'pdf-write');
  if (sources.length) {
    content.push({ text: SOURCES_HEADING, fontSize: 14, bold: true, margin: [0, 14, 0, 6] });
    content.push({ ul: sources.map((x) => ({ text: [x.text, { text: ` (${x.label})`, italics: true }] })) });
  }

  const doc = pdfMake.createPdf({ content, ...(pdfDesign ? { info: { title: title ?? '', subject: designMetadata(pdfDesign) } } : {}), defaultStyle: { font: 'Roboto', ...(po ? { color: `#${po.ink}` } : {}) } });
  await doc.write(outputPath);
  ok({ outputPath, warnings: rendered?.warnings ?? [], paragraphCount: paragraphs.length, ...(pdfDesign ? { profile: pdfDesign.profile, design: describeDesign(pdfDesign), ...(pdfDesign.reason ? { designReason: pdfDesign.reason } : {}) } : {}), ...pdfLedger });
}

// ---- standalone HTML ----

/**
 * html-standalone {inputPath, outputPath?}: one self-contained page. d3
 * loaded from vendor/, a .js.txt copy or a CDN becomes Marginalia's embedded
 * d3; anything else still outside the file is reported. Writes a new file
 * ("<name> (standalone).html") unless outputPath is given, so the original
 * is never overwritten.
 */
function htmlStandalone(args: JsonObject): void {
  const inputPath = textArg(args.inputPath ?? '');
  if (!inputPath) throw new Error('html-standalone requires "inputPath" (an .html file).');
  const outputPath = args.outputPath ? textArg(args.outputPath) : inputPath.replace(/(\.html?)$/i, ' (standalone)$1');
  const result = makeStandaloneHtml(readFileSync(inputPath, 'utf8'), D3_V7_SOURCE);
  writeFileSync(outputPath, result.html, 'utf8');
  ok({ outputPath, inlinedD3: result.inlinedD3, standalone: result.external.length === 0, ...(result.external.length ? { stillExternal: result.external, fix: 'Inline these (data: URLs or <style>/<script> blocks); an air-gapped or emailed copy cannot load them.' } : {}) });
}

// ---- yaml ----

function yamlRead(args: JsonObject): void {
  const inputPath = textArg(args.inputPath ?? '');
  if (!inputPath) throw new Error('yaml-read requires "inputPath".');
  const data: unknown = YAML.parse(readFileSync(inputPath, 'utf8'));
  ok({ data: data ?? null });
}

function yamlWrite(args: JsonObject): void {
  const outputPath = textArg(args.outputPath ?? '');
  if (!outputPath) throw new Error('yaml-write requires "outputPath".');
  if (!('data' in args)) throw new Error('yaml-write requires "data".');
  writeFileSync(outputPath, YAML.stringify(args.data), 'utf8');
  ok({ outputPath });
}

// ---- csv / tsv ----

/** Reuses SheetJS (already a dependency for xlsx) rather than adding PapaParse for a second implementation of the same job — SheetJS's own CSV parser already handles quoted commas/embedded newlines correctly, which naive text.split(',') does not. */
function delimiterFor(inputPath: string, explicit: unknown): string {
  if (typeof explicit === 'string' && explicit) return explicit;
  return inputPath.toLowerCase().endsWith('.tsv') ? '\t' : ',';
}

function csvRead(args: JsonObject): void {
  const inputPath = textArg(args.inputPath ?? '');
  if (!inputPath) throw new Error('csv-read requires "inputPath".');
  const text = readFileSync(inputPath, 'utf8');
  const workbook = XLSX.read(text, { type: 'string', FS: delimiterFor(inputPath, args.delimiter), raw: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const raw = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, blankrows: false, defval: '' });
  const rows = raw.map((row) => row.map((cell) => (cell instanceof Date ? cell.toLocaleDateString() : cellText(cell))));
  ok({ rows });
}

function csvWrite(args: JsonObject): void {
  const outputPath = textArg(args.outputPath ?? '');
  const rows = (args.rows as (string | number | boolean | null)[][] | undefined) ?? [];
  if (!outputPath) throw new Error('csv-write requires "outputPath".');
  if (rows.length === 0) throw new Error('csv-write requires at least one row in "rows".');
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const csv = XLSX.utils.sheet_to_csv(sheet, { FS: delimiterFor(outputPath, args.delimiter) });
  writeFileSync(outputPath, csv, 'utf8');
  ok({ outputPath, rowCount: rows.length });
}

// ---- ics (calendar) ----

function parseIcalComponent(input: string): unknown[] {
  const parsed: unknown = ICAL.parse(input);
  if (!Array.isArray(parsed)) throw new Error('Invalid calendar or contact data.');
  return parsed as unknown[];
}

/** ICAL.Time's own toJSDate() needs a fully-parsed Time/VCardTime instance — getFirstPropertyValue already returns one for date-time properties, so this only exists to give the JSON output a plain ISO string instead of leaking ical.js's internal object shape into the tool's stdout contract. */
function icalTimeToIso(value: unknown): string | null {
  if (value && typeof value === 'object' && 'toJSDate' in value) {
    return (value as { toJSDate(): Date }).toJSDate().toISOString();
  }
  return null;
}

function icsRead(args: JsonObject): void {
  const inputPath = textArg(args.inputPath ?? '');
  if (!inputPath) throw new Error('ics-read requires "inputPath".');

  const jcal = parseIcalComponent(readFileSync(inputPath, 'utf8'));
  const comp = new ICAL.Component(jcal);
  const vevents = comp.getAllSubcomponents('vevent');
  const events = vevents.map((vevent) => {
    const event = new ICAL.Event(vevent);
    return {
      uid: event.uid ?? null,
      summary: event.summary ?? null,
      description: event.description ?? null,
      location: event.location ?? null,
      start: icalTimeToIso(event.startDate),
      end: icalTimeToIso(event.endDate),
      organizer: event.organizer ?? null,
      attendees: event.attendees.map((a) => a.getFirstValue()),
    };
  });
  ok({ eventCount: events.length, events });
}

function toDateArray(iso: string): DateArray {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error(`ics-write: "${iso}" is not a valid date/time.`);
  return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes()];
}

function icsWrite(args: JsonObject): void {
  const outputPath = textArg(args.outputPath ?? '');
  const start = textArg(args.start ?? '');
  if (!outputPath) throw new Error('ics-write requires "outputPath".');
  if (!start) throw new Error('ics-write requires "start" (an ISO date/time string).');

  const attributes: EventAttributes = {
    start: toDateArray(start),
    startInputType: 'utc',
    startOutputType: 'utc',
    title: args.title ? textArg(args.title) : undefined,
    description: args.description ? textArg(args.description) : undefined,
    location: args.location ? textArg(args.location) : undefined,
    ...(args.end
      ? { end: toDateArray(textArg(args.end)), endInputType: 'utc', endOutputType: 'utc' }
      : { duration: { minutes: typeof args.durationMinutes === 'number' ? args.durationMinutes : 30 } }),
  };
  if (args.organizer) attributes.organizer = args.organizer;
  if (args.attendees) attributes.attendees = args.attendees as EventAttributes['attendees'];

  const { error, value } = createEvent(attributes);
  if (error || !value) throw error ?? new Error('ics-write: createEvent returned no value.');
  writeFileSync(outputPath, value, 'utf8');
  ok({ outputPath });
}

// ---- vcf (contacts) ----

/**
 * ical.js's design-set system (design.getDesignSet("vcard3"/"vcard4"))
 * parses vCard, not just iCalendar, despite the package name — reused here
 * rather than hand-rolling a parser, on the same "don't reimplement a
 * format a bundled library already handles correctly" reasoning as
 * everywhere else in this file. A .vcf file can hold multiple concatenated
 * VCARDs, which ICAL.parse's single-component-per-call API doesn't expect,
 * so each BEGIN:VCARD...END:VCARD block is split out and parsed on its own.
 */
function vcfRead(args: JsonObject): void {
  const inputPath = textArg(args.inputPath ?? '');
  if (!inputPath) throw new Error('vcf-read requires "inputPath".');

  const text = readFileSync(inputPath, 'utf8');
  const blocks = text.split(/(?=BEGIN:VCARD)/i).filter((b) => /BEGIN:VCARD/i.test(b));
  const contacts = blocks.map((block) => {
    const comp = new ICAL.Component(parseIcalComponent(block.trim()));
    const emails = comp.getAllProperties('email').map((p) => String(p.getFirstValue()));
    const phones = comp.getAllProperties('tel').map((p) => String(p.getFirstValue()));
    return {
      fn: comp.getFirstPropertyValue('fn') ?? null,
      emails,
      phones,
      org: comp.getFirstPropertyValue('org') ?? null,
      title: comp.getFirstPropertyValue('title') ?? null,
    };
  });
  ok({ contactCount: contacts.length, contacts });
}

function vcfEscape(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/,/g, '\\,').replace(/;/g, '\\;').replace(/\n/g, '\\n');
}

interface VcfContactInput {
  fn: string;
  email?: string;
  phone?: string;
  org?: string;
  title?: string;
}

/** Plain text, not ical.js — writing well-formed vCard by hand is simpler and more predictable than driving ical.js's Component/Property construction API for it, and matches the prompt's own "ics package and plain text to write" split (ics has a real writer library; vCard doesn't get one here). */
function vcfWrite(args: JsonObject): void {
  const outputPath = textArg(args.outputPath ?? '');
  const contacts = (args.contacts as VcfContactInput[] | undefined) ?? [];
  if (!outputPath) throw new Error('vcf-write requires "outputPath".');
  if (contacts.length === 0) throw new Error('vcf-write requires at least one entry in "contacts".');
  for (const c of contacts) {
    if (!c.fn) throw new Error('vcf-write: every contact requires "fn".');
  }

  const cards = contacts.map((c) => {
    const lines = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${vcfEscape(c.fn)}`, `N:${vcfEscape(c.fn)};;;;`];
    if (c.email) lines.push(`EMAIL:${vcfEscape(c.email)}`);
    if (c.phone) lines.push(`TEL:${vcfEscape(c.phone)}`);
    if (c.org) lines.push(`ORG:${vcfEscape(c.org)}`);
    if (c.title) lines.push(`TITLE:${vcfEscape(c.title)}`);
    lines.push('END:VCARD');
    return lines.join('\r\n');
  });
  writeFileSync(outputPath, `${cards.join('\r\n')}\r\n`, 'utf8');
  ok({ outputPath, contactCount: contacts.length });
}

// ---- ipynb (Jupyter notebook) ----

interface NotebookCellJson {
  cell_type: string;
  source: string | string[];
  outputs?: { output_type: string; text?: string | string[]; data?: Record<string, string | string[]> }[];
}

/** A .ipynb IS JSON, so "reading" it is only useful when it returns cells parsed into a clean {type, source, output} shape instead of the raw nbformat tree (execution_count, cell IDs, per-output MIME-type dictionaries) — same value-add xlsx-read/pptx-read give over a raw file dump. Output text only, not images/rich MIME outputs (plain values only, this file's usual scope). */
function ipynbRead(args: JsonObject): void {
  const inputPath = textArg(args.inputPath ?? '');
  if (!inputPath) throw new Error('ipynb-read requires "inputPath".');

  const notebook = JSON.parse(readFileSync(inputPath, 'utf8')) as { cells?: NotebookCellJson[] };
  const cells = (notebook.cells ?? []).map((cell, index) => {
    const source = Array.isArray(cell.source) ? cell.source.join('') : (cell.source ?? '');
    const outputText = (cell.outputs ?? [])
      .map((o) => {
        const text = o.text ?? o.data?.['text/plain'];
        return Array.isArray(text) ? text.join('') : (text ?? '');
      })
      .filter((t) => t.length > 0)
      .join('\n');
    return { index, type: cell.cell_type, source, outputText: outputText || undefined };
  });
  ok({ cellCount: cells.length, cells });
}

interface NotebookCellInput {
  type: 'code' | 'markdown' | 'raw';
  source: string;
}

/** Builds the JSON directly rather than depending on a notebook-authoring library — nbformat 4.5's structure for a cell with no outputs/execution history is small and stable enough that a hand-built object is more transparent than a dependency for it. Every written cell starts with no outputs/execution_count (never run), which is accurate — this tool cannot execute code. */
function ipynbWrite(args: JsonObject): void {
  const outputPath = textArg(args.outputPath ?? '');
  const cells = (args.cells as NotebookCellInput[] | undefined) ?? [];
  if (!outputPath) throw new Error('ipynb-write requires "outputPath".');
  if (cells.length === 0) throw new Error('ipynb-write requires at least one entry in "cells".');

  const notebook = {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: {
      kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' },
      language_info: { name: 'python' },
    },
    cells: cells.map((c) => {
      const sourceLines = c.source.split('\n').map((line, i, arr) => (i < arr.length - 1 ? `${line}\n` : line));
      const base = { cell_type: c.type, metadata: {}, source: sourceLines };
      return c.type === 'code' ? { ...base, execution_count: null, outputs: [] } : base;
    }),
  };
  writeFileSync(outputPath, JSON.stringify(notebook, null, 1), 'utf8');
  ok({ outputPath, cellCount: cells.length });
}

// ---- eml (email) ----

function addressToString(addr: { name: string; address?: string } | undefined): string | null {
  if (!addr) return null;
  return addr.address ? (addr.name ? `${addr.name} <${addr.address}>` : addr.address) : addr.name;
}

/**
 * Text/metadata extraction only — this does NOT render the HTML body
 * anywhere. Per this file's security convention, an HTML email body is
 * untrusted content: if a future preview surface ever renders `html`
 * below, that surface (not this subcommand) is responsible for a
 * sandboxed iframe with scripts disabled, DOMPurify sanitization, and
 * blocking remote images/CSS by default — none of that is implemented
 * yet, so nothing in Marginalia currently renders this field, only
 * displays/inspects it as text.
 */
async function emlRead(args: JsonObject): Promise<void> {
  const inputPath = textArg(args.inputPath ?? '');
  if (!inputPath) throw new Error('eml-read requires "inputPath".');

  const email = await PostalMime.parse(readFileSync(inputPath));
  ok({
    from: addressToString(email.from),
    to: (email.to ?? []).map((a) => addressToString(a)).filter(Boolean),
    cc: (email.cc ?? []).map((a) => addressToString(a)).filter(Boolean),
    subject: email.subject ?? null,
    date: email.date ?? null,
    text: email.text ?? null,
    html: email.html ?? null,
    attachments: email.attachments.map((a) => ({
      filename: a.filename,
      mimeType: a.mimeType,
      size: typeof a.content === 'string' ? a.content.length : a.content.byteLength,
    })),
  });
}

interface EmlAddressInput {
  name?: string;
  email: string;
}

/** X-Unsent:1 (Apple Mail's own convention, also honored by several other clients) makes the resulting .eml open as an editable draft instead of a sent/received message when double-clicked — the prompt's specific ask for draft support. */
function emlWrite(args: JsonObject): void {
  const outputPath = textArg(args.outputPath ?? '');
  const to = (args.to as EmlAddressInput[] | undefined) ?? [];
  const subject = textArg(args.subject ?? '');
  if (!outputPath) throw new Error('eml-write requires "outputPath".');
  // An unsent draft can be composed before the sender or recipient is known.
  // Keep supplied addresses on the MIME writer path; never invent addresses.
  if (args.draft === true && !args.from && to.length === 0 && !args.cc) {
    if (!args.text && !args.html) throw new Error('eml-write requires "text" and/or "html".');
    if (/[\r\n]/.test(subject)) throw new Error('Email subject must be one line.');
    const encodedSubject = `=?UTF-8?B?${Buffer.from(subject).toString('base64')}?=`;
    const body = Buffer.from(textArg(args.text ?? args.html), 'utf8').toString('base64').match(/.{1,76}/g)?.join('\r\n') ?? '';
    const contentType = args.text ? 'text/plain' : 'text/html';
    writeFileSync(outputPath, `Subject: ${encodedSubject}\r\nX-Unsent: 1\r\nMIME-Version: 1.0\r\nContent-Type: ${contentType}; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${body}\r\n`, 'utf8');
    return ok({ outputPath });
  }
  if (to.length === 0) throw new Error('eml-write requires at least one entry in "to".');
  if (!args.from) throw new Error('eml-write requires "from".');

  const msg = createMimeMessage();
  const from = args.from as EmlAddressInput;
  msg.setSender({ addr: from.email, name: from.name });
  msg.setTo(to.map((t) => ({ addr: t.email, name: t.name })));
  if (args.cc) msg.setCc((args.cc as EmlAddressInput[]).map((c) => ({ addr: c.email, name: c.name })));
  msg.setSubject(subject);
  if (args.text) msg.addMessage({ contentType: 'text/plain', data: textArg(args.text) });
  if (args.html) msg.addMessage({ contentType: 'text/html', data: textArg(args.html) });
  if (!args.text && !args.html) throw new Error('eml-write requires "text" and/or "html".');
  if (args.draft) msg.setHeader('X-Unsent', '1');

  // mimetext's line-ending choice comes from `node:os`'s EOL constant
  // internally (\n on macOS/Linux, \r\n on Windows) — verified by reading
  // its own bundled source — so asRaw() silently produces DIFFERENT,
  // host-OS-dependent output for byte-for-byte the same input. RFC 5322
  // requires CRLF unconditionally; on macOS/Linux that dependency was
  // producing a non-compliant file. Normalized here so the written .eml
  // is identical and spec-compliant regardless of which OS doc-tools.cjs
  // runs on — the entire point of Marginalia's cross-platform contract.
  const raw = msg.asRaw().replace(/\r\n|\r|\n/g, '\r\n');
  writeFileSync(outputPath, raw, 'utf8');
  ok({ outputPath });
}

// Run as a command only when started directly (node or an Electron utility
// process); the agent tool server loads this file and calls runDocToolsCommand.
// In an Electron utility process started with --parent-port (Obsidian's own
// Node; docToolsUtility.ts), the command arrives as a message and the result
// goes back the same way: no arguments file and no stdout size limit.
interface ParentPort { once(event: 'message', listener: (e: { data: unknown }) => void): void; postMessage(message: unknown): void }
function serveParentPort(port: ParentPort): void {
  port.once('message', (event) => {
    const { command, args, env } = (event.data ?? {}) as { command?: string; args?: JsonObject; env?: Record<string, string> };
    void runDocToolsCommand(String(command ?? ''), args ?? {}, { ...process.env, ...(env ?? {}) }).then((payload) => {
      port.postMessage(payload);
      // The parent stops this process when the result arrives; this is only the fallback.
      setTimeout(() => process.exit(0), 5000).unref();
    });
  });
  // Messages sent before a listener exists are lost (seen live in Obsidian), so the parent waits for this.
  port.postMessage({ ready: true });
}
if (typeof require !== 'undefined' && require.main === module) {
  const port = (process as unknown as { parentPort?: ParentPort }).parentPort;
  if (port && process.argv.includes('--parent-port')) serveParentPort(port);
  else void main();
}
