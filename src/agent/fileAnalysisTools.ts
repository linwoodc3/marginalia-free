import { osAccessHint } from './readGrants';
import { promises as fs } from 'fs';
import path from 'path';
import { AnalysisSandboxUnavailableError, runAnalysis } from './analysisRuntime';
import { renderReport } from './reportPages';
import toolCommon from './python/tool_common.py';
import ooxmlCommon from './python/ooxml_common.py';
import docxRevisionsScript from './python/docx_revisions.py';
import extractImagesScript from './python/extract_images.py';
import chartDataScript from './python/chart_data.py';
import describeDataScript from './python/describe_data.py';
import pdfCommon from './python/pdf_common.py';
import pdfTablesScript from './python/pdf_tables.py';
import pdfPagesScript from './python/pdf_pages.py';
import pdfReviewScript from './python/pdf_review.py';
import htmlPageScript from './python/html_page.py';

/**
 * Deterministic readers for files people work with — Office documents,
 * spreadsheets and CSVs, PDFs, saved web pages — that report what the file
 * actually contains rather than what a model guesses from a rendering.
 *
 * Each tool is a Python script (src/agent/python/*.py, inlined at build time
 * by esbuild's text loader) run through runAnalysis() — the same sandbox as
 * marginalia_run_python: the input file is copied in by basename, network is
 * denied, and only files written under output/ come back. The scripts print
 * one JSON object; that object is what the agent receives.
 *
 * Failures always come back as a ToolProblem saying whose problem it is —
 * the file, this computer's setup, or Marginalia — and what to do, so a
 * damaged or unsupported file never reads as "Marginalia is broken".
 */

export type FileToolName =
  | 'docx_revisions'
  | 'extract_images'
  | 'chart_data'
  | 'describe_data'
  | 'pdf_tables'
  | 'pdf_pages'
  | 'pdf_review'
  | 'html_page';

/** Whose problem a failure is: the user's file, the runtime setup on this computer, or a Marginalia bug. */
export type ProblemSource = 'file' | 'setup' | 'marginalia';

export interface ToolProblem {
  ok: false;
  error: string;
  problemWith: ProblemSource;
  message: string;
  whatToDo: string;
  [key: string]: unknown;
}

type Family = 'ooxml' | 'table' | 'pdf' | 'html';

interface ToolSpec {
  family: Family;
  scripts: string[];
  extensions: string[];
  label: string;
  /**
   * required: the tool's job is saving files (images, tables, page images),
   * so it needs an output folder and is denied in Read Only mode.
   * optional: the tool answers with data; given a folder it also saves a
   * report page (and any data files) there.
   */
  output: 'required' | 'optional';
  /** Output folder name is "<file>-<suffix>". */
  folderSuffix: string;
  timeoutMs: number;
}

const WORD = ['.docx', '.docm', '.dotx', '.dotm'];
const OFFICE = [...WORD, '.pptx', '.pptm', '.potx', '.potm', '.ppsx', '.ppsm', '.xlsx', '.xlsm', '.xltx', '.xltm'];
/** Data formats other tools write; describe_data reads each by its own library (see load_other in describe_data.py). */
const OTHER_DATA = [
  '.feather', '.arrow', '.ipc', '.orc', '.avro',
  '.sav', '.zsav', '.por', '.dta', '.sas7bdat', '.xpt',
  '.json', '.jsonl', '.ndjson', '.xml', '.ods',
  '.h5', '.hdf5', '.hdf', '.nc', '.mat',
  '.gz', '.bz2', '.xz', '.zst', '.zip',
];
const TABLES = ['.csv', '.tsv', '.txt', '.tab', '.xlsx', '.xlsm', '.xltx', '.xls', '.xlsb', '.parquet', ...OTHER_DATA];
const PDF = ['.pdf'];
const HTML = ['.html', '.htm', '.xhtml', '.mhtml', '.mht'];
const LEGACY_OFFICE = ['.doc', '.ppt', '.dot', '.pot', '.pps', '.xlt'];
const OPENDOCUMENT: Record<string, string> = { '.odt': '.docx', '.ods': '.xlsx', '.odp': '.pptx' };

const MINUTE = 60 * 1000;
/** Larger than any real document; past this the copy into the sandbox alone gets slow. */
export const MAX_INPUT_BYTES = 500 * 1024 * 1024;
/** Kept for callers of the Office tools; each tool has its own limit in TOOLS. */
export const OFFICE_TOOL_TIMEOUT_MS = 3 * MINUTE;

const OFFICE_LABEL = 'Word, PowerPoint or Excel files (.docx/.pptx/.xlsx)';
const TOOLS: Record<FileToolName, ToolSpec> = {
  docx_revisions: { family: 'ooxml', scripts: [ooxmlCommon, docxRevisionsScript], extensions: WORD, label: 'Word files (.docx)', output: 'optional', folderSuffix: 'changes', timeoutMs: 3 * MINUTE },
  extract_images: { family: 'ooxml', scripts: [ooxmlCommon, extractImagesScript], extensions: OFFICE, label: OFFICE_LABEL, output: 'required', folderSuffix: 'images', timeoutMs: 3 * MINUTE },
  chart_data: { family: 'ooxml', scripts: [ooxmlCommon, chartDataScript], extensions: OFFICE, label: OFFICE_LABEL, output: 'optional', folderSuffix: 'charts', timeoutMs: 3 * MINUTE },
  describe_data: { family: 'table', scripts: [describeDataScript], extensions: TABLES, label: 'spreadsheets and data files (.xlsx/.xls/.csv/.tsv/.parquet/.feather/.json/.sav/.dta/.sas7bdat/.h5/.nc and similar)', output: 'optional', folderSuffix: 'profile', timeoutMs: 5 * MINUTE },
  pdf_tables: { family: 'pdf', scripts: [pdfCommon, pdfTablesScript], extensions: PDF, label: 'PDF files', output: 'required', folderSuffix: 'tables', timeoutMs: 5 * MINUTE },
  pdf_pages: { family: 'pdf', scripts: [pdfCommon, pdfPagesScript], extensions: PDF, label: 'PDF files', output: 'required', folderSuffix: 'pages', timeoutMs: 5 * MINUTE },
  pdf_review: { family: 'pdf', scripts: [pdfCommon, pdfReviewScript], extensions: PDF, label: 'PDF files', output: 'optional', folderSuffix: 'review', timeoutMs: 3 * MINUTE },
  html_page: { family: 'html', scripts: [htmlPageScript], extensions: HTML, label: 'saved web pages (.html/.htm/.mhtml)', output: 'optional', folderSuffix: 'page', timeoutMs: 2 * MINUTE },
};

/** True for tools whose job is saving files; these are denied in Read Only mode. */
export function toolRequiresOutput(tool: FileToolName): boolean {
  return TOOLS[tool].output === 'required';
}

export function isFileToolName(name: string): name is FileToolName {
  return Object.prototype.hasOwnProperty.call(TOOLS, name);
}

export interface FileToolResult {
  ok: boolean;
  payload: Record<string, unknown>;
  outputFiles: string[];
  /** Absolute path of the report page, when one was written. */
  reportPath?: string;
}

export function problem(error: string, problemWith: ProblemSource, message: string, whatToDo: string, extra: Record<string, unknown> = {}): ToolProblem {
  return { ok: false, error, problemWith, message, whatToDo, ...extra };
}

/** The full script for a tool, with its arguments embedded as a JSON string literal (valid Python). */
export function buildToolScript(tool: FileToolName, args: Record<string, unknown>): string {
  return [`import json\nARGS = json.loads(${JSON.stringify(JSON.stringify(args))})`, toolCommon, ...TOOLS[tool].scripts].join('\n');
}

/** Extension check only — cheap, and runs before the file is touched. */
export function checkFileInput(tool: FileToolName, inputFile: string): ToolProblem | null {
  const spec = TOOLS[tool];
  const name = path.basename(inputFile);
  const ext = path.extname(inputFile).toLowerCase();
  if (name.startsWith('~$')) {
    return problem(
      'lock_file',
      'file',
      `${name} is a temporary lock file Office creates while a document is open, not the document itself.`,
      'Use the file with the same name without "~$" at the start.',
    );
  }
  if (spec.extensions.includes(ext)) return null;
  if (LEGACY_OFFICE.includes(ext) || (ext === '.xls' && spec.family === 'ooxml')) {
    return problem(
      'legacy_format',
      'file',
      `${name} uses the older Office format (${ext}), which this tool can't read.`,
      `Open it in Office and use Save As to save a ${ext}x copy, then use that copy.`,
    );
  }
  if (ext in OPENDOCUMENT) {
    return problem(
      'opendocument',
      'file',
      `${name} is an OpenDocument file (${ext}), which this tool can't read.`,
      `Save it as ${OPENDOCUMENT[ext]} (Office or LibreOffice: Save As), then use that copy.`,
    );
  }
  return problem('wrong_type', 'file', `${name} is not a file type this tool reads; it reads ${spec.label}.`, suggestTool(ext));
}

function suggestTool(ext: string): string {
  if (PDF.includes(ext)) return 'For PDFs use marginalia_pdf_tables, marginalia_pdf_pages or marginalia_pdf_review.';
  if (HTML.includes(ext)) return 'For saved web pages use marginalia_html_page.';
  if (['.csv', '.tsv', '.xls', '.xlsb'].includes(ext)) return 'For data files use marginalia_describe_data.';
  if (OFFICE.includes(ext)) return 'For Office files use marginalia_docx_revisions (Word), marginalia_extract_images or marginalia_chart_data.';
  return 'Check the file type, or save a copy in a supported format.';
}

type Sniffed = 'zip' | 'ole' | 'pdf' | 'parquet' | 'text' | 'binary';

function sniff(head: Buffer): Sniffed {
  // Parquet files start with PAR1 (and end with it).
  if (head.length >= 4 && head.subarray(0, 4).equals(Buffer.from('PAR1'))) return 'parquet';
  if (head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b && (head[2] === 0x03 || head[2] === 0x05) && (head[3] === 0x04 || head[3] === 0x06)) return 'zip';
  if (head.length >= 8 && head.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))) return 'ole';
  // PDF readers accept up to 1 KB of junk before the header.
  if (head.subarray(0, 1024).includes(Buffer.from('%PDF-'))) return 'pdf';
  // UTF-16 text has NUL bytes by design; recognise it by its byte-order mark.
  if ((head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0xfe && head[1] === 0xff)) return 'text';
  if (head.every((b) => b === 0)) return 'binary';
  return head.includes(0) ? 'binary' : 'text';
}

const DESCRIBE: Record<Sniffed, string> = {
  zip: 'an Office (or other zip) file',
  ole: 'an older-format Office file',
  pdf: 'a PDF',
  parquet: 'a Parquet data file',
  text: 'a text or web-page file',
  binary: 'a binary file',
};

/**
 * Looks at the file itself before anything runs: does it exist, is it
 * readable, is it empty, and do its first bytes match what the tool reads.
 * Catches the common cases where a file *named* one thing is another: a
 * renamed PDF or web page, an old binary Office file, a password-protected
 * or rights-managed document (stored as an encrypted container, not a zip),
 * or a download that never finished.
 */
export async function inspectInputFile(tool: FileToolName, inputFile: string): Promise<ToolProblem | null> {
  const family = TOOLS[tool].family;
  const name = path.basename(inputFile);
  const ext = path.extname(inputFile).toLowerCase();
  let stat;
  try {
    stat = await fs.stat(inputFile);
  } catch (err) {
    return fileSystemProblem(err as NodeJS.ErrnoException, name);
  }
  if (stat.isDirectory()) return problem('is_folder', 'file', `${name} is a folder, not a file.`, 'Point the tool at a file inside it.');
  if (!stat.isFile()) return problem('not_a_file', 'file', `${name} is not a regular file.`, 'Point the tool at a saved file.');
  if (stat.size === 0) {
    return problem(
      'empty_file',
      'file',
      `${name} is empty (0 bytes).`,
      'The save or copy may have failed, or a cloud-synced file has not downloaded yet. Open it to check, then try again.',
    );
  }
  if (stat.size > MAX_INPUT_BYTES) {
    return problem(
      'too_large',
      'file',
      `${name} is ${Math.round(stat.size / 1024 / 1024)} MB, over the ${MAX_INPUT_BYTES / 1024 / 1024} MB limit for this tool.`,
      'Split the file into smaller parts and try again.',
    );
  }

  let handle;
  try {
    handle = await fs.open(inputFile, 'r');
    const head = Buffer.alloc(Math.min(stat.size, 8192));
    await handle.read(head, 0, head.length, 0);
    const kind = sniff(head);

    if (kind === 'binary' && head.every((b) => b === 0)) {
      return problem('no_data', 'file', `${name} contains no data (only zero bytes).`, 'It may be damaged or a cloud placeholder that never downloaded. Get a fresh copy and try again.');
    }
    if (kind === 'ole') {
      const encrypted = await encryptedOleProblem(handle, stat.size, name);
      if (encrypted) return encrypted;
    }
    if (kind === 'zip') {
      // A zip ends with an "end of central directory" record. Missing means
      // the file was cut short — an interrupted download, copy or sync.
      const tailLength = Math.min(stat.size, 65536 + 22);
      const tail = Buffer.alloc(tailLength);
      await handle.read(tail, 0, tailLength, stat.size - tailLength);
      if (tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06])) === -1) {
        return problem(
          'incomplete_file',
          'file',
          `${name} is incomplete: the end of the file is missing.`,
          'It was probably cut off while downloading, copying or syncing. Get a fresh copy (or wait for sync to finish) and try again.',
        );
      }
    }

    const accepted: Record<Family, Sniffed[]> = {
      ooxml: ['zip'],
      // Spreadsheets: zip (xlsx/xlsb) or old binary (xls) whatever the
      // extension says — both are read. Text for CSV/TSV.
      table: ['.csv', '.tsv', '.txt', '.tab'].includes(ext) ? ['text'] : ext === '.parquet' ? ['parquet'] : ['zip', 'ole', 'parquet'],
      pdf: ['pdf'],
      html: ['text'],
    };
    if (accepted[family].includes(kind)) return null;
    // Other data formats are checked by the library that reads them, which reports a damaged file by name.
    if (family === 'table' && OTHER_DATA.includes(ext) && kind !== 'pdf') return null;

    if (family === 'ooxml' && kind === 'ole') {
      return problem(
        'legacy_format',
        'file',
        `${name} is really an older Office file (.doc/.xls/.ppt format) with a newer extension.`,
        'Open it in Office and use Save As to save it in the current format, then use that copy.',
      );
    }
    if (family === 'table' && kind === 'text' && !['.csv', '.tsv', '.txt', '.tab'].includes(ext)) {
      const looksHtml = /^\s*(<!doctype html|<html|<table|<\?xml)/i.test(head.toString('latin1').replace(/^\xEF\xBB\xBF/, ''));
      return problem(
        'wrong_content',
        'file',
        looksHtml
          ? `${name} is a web page saved with a spreadsheet extension (some systems export reports this way).`
          : `${name} is a text file saved with a spreadsheet extension.`,
        looksHtml
          ? 'Open it in Excel and use Save As to save a real .xlsx, or read it with marginalia_html_page.'
          : `Rename it to .csv (or .txt) and try again.`,
      );
    }
    if (family === 'table' && (kind === 'zip' || kind === 'ole')) {
      return problem('wrong_content', 'file', `${name} is ${DESCRIBE[kind]}, not a text data file.`, 'If it is a spreadsheet, give it its real extension (.xlsx or .xls) and try again.');
    }
    if (kind === 'binary') {
      return problem('unrecognized', 'file', `${name} is not recognizable as ${TOOLS[tool].label.replace(/ \(.*\)$/, '')}.`, 'Check that it opens in the program that made it; if it does, save a fresh copy and try again.');
    }
    return problem('wrong_content', 'file', `${name} is ${DESCRIBE[kind]}, not one of the ${TOOLS[tool].label} this tool reads.`, suggestTool(kindExtension(kind)));
  } catch (err) {
    return fileSystemProblem(err as NodeJS.ErrnoException, name);
  } finally {
    await handle?.close().catch(() => undefined);
  }
}

function kindExtension(kind: Sniffed): string {
  return { zip: '.docx', ole: '.xls', pdf: '.pdf', parquet: '.parquet', text: '.html', binary: '' }[kind];
}

/**
 * Encrypted Office files are stored in the old container format with an
 * "EncryptedPackage" stream; rights-managed (sensitivity label with
 * encryption) ones also carry a DRM data space. Stream names are UTF-16.
 */
async function encryptedOleProblem(handle: fs.FileHandle, size: number, name: string): Promise<ToolProblem | null> {
  const scanLength = Math.min(size, 8 * 1024 * 1024);
  const body = Buffer.alloc(scanLength);
  await handle.read(body, 0, scanLength, 0);
  const has = (text: string) => body.includes(Buffer.from(text, 'utf16le'));
  if (!has('EncryptedPackage')) return null;
  if (has('DRMEncrypted') || has('DRMEncryptedTransform')) {
    return problem(
      'rights_managed',
      'file',
      `${name} is protected by a sensitivity label or rights management, so its contents are encrypted.`,
      'Marginalia cannot read protected files. If you are allowed to, save an unprotected copy (or ask the owner for one) and use that.',
    );
  }
  return problem(
    'password_protected',
    'file',
    `${name} is password-protected, so its contents are encrypted.`,
    'Open it in Office, remove the password (File > Info > Protect > Encrypt with Password, clear it), save, and try again.',
  );
}

/** Plain-language explanation for a file-system error on the input. */
export function fileSystemProblem(err: NodeJS.ErrnoException, name: string): ToolProblem {
  switch (err.code) {
    case 'ENOENT':
      return problem('not_found', 'file', `${name} was not found.`, 'Check the file name and folder; it may have been moved, renamed or deleted.');
    case 'EACCES':
    case 'EPERM':
      return problem('no_permission', 'file', `This computer does not allow reading ${name}.`, (err.path && osAccessHint(err.path, err.code)) || 'Check the file permissions, or copy it into the vault from its original location.');
    case 'EBUSY':
      return problem('file_busy', 'file', `${name} is locked by another program.`, (err.path && osAccessHint(err.path, err.code)) || 'Close it in the other program (or wait for sync to finish) and try again.');
    case 'EISDIR':
      return problem('is_folder', 'file', `${name} is a folder, not a file.`, 'Point the tool at a file inside it.');
    case 'EIO':
    case 'ETIMEDOUT':
      return problem(
        'read_failed',
        'file',
        `${name} could not be read from disk (${err.code}).`,
        'If it lives in OneDrive, Dropbox or another synced folder, make it available offline and try again.',
      );
    default:
      return problem('read_failed', 'file', `${name} could not be read: ${err.message}`, 'Check that the file opens in the program that made it, then try again.');
  }
}

/** Picks "<stem>-<suffix>", or "-2", "-3"… if a previous run's folder is already there, so old and new files never mix. */
export async function freshOutputFolderName(outputDir: string, inputFile: string, suffix: string): Promise<string> {
  const stem = path.basename(inputFile, path.extname(inputFile)).replace(/[^\p{L}\p{N}._-]+/gu, '_').replace(/^[._]+|[._]+$/g, '') || 'document';
  for (let n = 1; n < 1000; n += 1) {
    const candidate = n === 1 ? `${stem}-${suffix}` : `${stem}-${suffix}-${n}`;
    try {
      await fs.access(path.join(outputDir, candidate));
    } catch {
      return candidate;
    }
  }
  return `${stem}-${suffix}-${Date.now()}`;
}

export async function runFileTool(
  tool: FileToolName,
  inputFile: string,
  options: { outputDir?: string; args?: Record<string, unknown>; timeoutMs?: number; readOnly?: boolean; askFirst?: boolean } = {},
): Promise<FileToolResult> {
  const spec = TOOLS[tool];
  const fail = (payload: ToolProblem): FileToolResult => ({ ok: false, payload, outputFiles: [] });

  const typeProblem = checkFileInput(tool, inputFile);
  if (typeProblem) return fail(typeProblem);
  const fileProblem = await inspectInputFile(tool, inputFile);
  if (fileProblem) return fail(fileProblem);

  const notes: string[] = [];
  let outputDir = options.outputDir;
  if (options.readOnly && outputDir) {
    if (spec.output === 'required') {
      return fail(problem('read_only', 'setup', 'This conversation is in Read Only mode, so files cannot be saved.', 'Switch the permission level to Vault to save these files.'));
    }
    outputDir = undefined;
    notes.push('Read Only mode: no report or files were saved; the results are below.');
  }
  // Ask First: this tool runs without asking, so it must not save. Tools
  // whose whole job is saving files are set to "ask" and keep their folder.
  if (options.askFirst && outputDir && spec.output !== 'required') {
    outputDir = undefined;
    notes.push('Ask First mode: no files were saved; the results are below. To save a report, use make_report, which asks the user first.');
  }
  if (spec.output === 'required' && !outputDir) {
    return fail(problem('missing_output_folder', 'marginalia', 'No output folder was given.', 'Call the tool again with outputDir set to a vault folder.'));
  }

  const args: Record<string, unknown> = { ...(options.args ?? {}), inputName: path.basename(inputFile) };
  if (outputDir) {
    try {
      const existing = await fs.stat(outputDir);
      if (!existing.isDirectory()) {
        return fail(problem('output_not_folder', 'file', `The output location ${path.basename(outputDir)} is a file, not a folder.`, 'Choose a folder (or a new folder name) for the results.'));
      }
    } catch {
      // Doesn't exist yet: it will be created.
    }
    args.folderName = await freshOutputFolderName(outputDir, inputFile, spec.folderSuffix);
    if (tool === 'describe_data') args.report = true;
  }

  const timeoutMs = options.timeoutMs ?? spec.timeoutMs;
  let result;
  try {
    result = await runAnalysis([inputFile], buildToolScript(tool, args), outputDir ?? '', { timeoutMs });
  } catch (err) {
    return fail(runFailureProblem(err, tool, inputFile));
  }

  if (result.timedOut) {
    return fail(
      problem(
        'timed_out',
        'file',
        `Reading ${path.basename(inputFile)} took longer than ${Math.round(timeoutMs / 60000)} minutes and was stopped.`,
        'The file may be damaged or unusually large or complex. Save a fresh copy, or split it, and try again.',
      ),
    );
  }

  const payload = parseLastJsonLine(result.stdout);
  if (payload && payload.ok !== false && result.exitCode === 0) {
    let outputFiles = result.outputFiles;
    let reportPath: string | undefined;
    if (outputDir && typeof args.folderName === 'string') {
      // The report is a convenience on top of the results: if writing it
      // fails, say so and still return everything the tool found.
      try {
        reportPath = path.join(outputDir, args.folderName, 'report.html');
        await fs.mkdir(path.dirname(reportPath), { recursive: true });
        const html = await inlineLocalFiles(renderReport(tool, payload), path.dirname(reportPath));
        await fs.writeFile(reportPath, html, 'utf8');
        outputFiles = [reportPath, ...outputFiles];
      } catch (err) {
        reportPath = undefined;
        notes.push(`The report page could not be saved: ${(err as Error).message}`);
      }
    }
    // describe_data's plotting arrays exist only for the report page.
    if (tool === 'describe_data') delete payload.charts;
    if (result.outputTruncated) payload.outputTruncated = true;
    if (notes.length) payload.notes = [...notes, ...((payload.notes as string[] | undefined) ?? [])];
    return { ok: true, payload, outputFiles, reportPath };
  }
  if (payload && payload.ok === false) {
    // A structured failure from the script itself (bad file, missing package…).
    return { ok: false, payload: { problemWith: 'file', whatToDo: '', ...payload }, outputFiles: [] };
  }
  return fail(
    problem(
      'tool_failed',
      'marginalia',
      `The ${tool} script stopped with exit code ${result.exitCode} without a result.`,
      'Try again; if it keeps happening, report it with the file type and this message.',
      { stderr: result.stderr.slice(-4000) },
    ),
  );
}

function runFailureProblem(err: unknown, tool: FileToolName, inputFile: string): ToolProblem {
  if (err instanceof AnalysisSandboxUnavailableError) {
    return problem('sandbox_unavailable', 'setup', err.message, 'Ask whoever set up Marginalia to check the analysis runtime; your file is not the problem.');
  }
  const fsErr = err as NodeJS.ErrnoException;
  if (fsErr.code === 'ENOSPC') {
    return problem('disk_full', 'setup', 'The disk is full, so the file could not be copied or the results could not be saved.', 'Free up disk space and try again.');
  }
  if (fsErr.code && ['ENOENT', 'EACCES', 'EPERM', 'EBUSY', 'EIO', 'ETIMEDOUT'].includes(fsErr.code)) {
    return fileSystemProblem(fsErr, path.basename(fsErr.path ?? inputFile));
  }
  if (/No usable Python interpreter/.test(fsErr.message ?? '')) {
    return problem('python_unavailable', 'setup', fsErr.message, 'Set up the analysis Python (npm run setup:analysis-python, or an analysis-runtime.yaml); your file is not the problem.');
  }
  return problem('unexpected', 'marginalia', `The ${tool} tool failed unexpectedly: ${fsErr.message}`, 'Try again; if it keeps happening, report it with the file type and this message.');
}

function parseLastJsonLine(stdout: string): Record<string, unknown> | null {
  const lines = stdout.trim().split(/\r?\n/).reverse();
  for (const line of lines) {
    if (!line.startsWith('{')) continue;
    try {
      const parsed = JSON.parse(line) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch {
      // keep looking — a script may print other lines before its result
    }
  }
  return null;
}

const INLINE_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.emf': 'image/emf',
  '.wmf': 'image/wmf',
  '.csv': 'text/csv',
  '.json': 'application/json',
  '.txt': 'text/plain',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
/** Past this, a page gets slow to open; later files stay as links to the copies beside the report. */
const INLINE_BUDGET_BYTES = 60 * 1024 * 1024;

/**
 * Makes a report page standalone: images and download links that point at
 * files saved beside it (page images, extracted pictures, table CSVs) are
 * embedded as data URIs, so the page still works when it is moved, emailed
 * or opened on its own. Downloads keep their file name. The files stay on
 * disk next to the report as before.
 */
export async function inlineLocalFiles(html: string, reportDir: string): Promise<string> {
  const cache = new Map<string, string | null>();
  let budget = INLINE_BUDGET_BYTES;
  const dataUri = async (relative: string): Promise<string | null> => {
    if (cache.has(relative)) return cache.get(relative) ?? null;
    let uri: string | null = null;
    const full = path.resolve(reportDir, relative);
    const inside = path.relative(reportDir, full);
    const mime = INLINE_MIME[path.extname(full).toLowerCase()] ?? 'application/octet-stream';
    if (inside && !inside.startsWith('..') && !path.isAbsolute(inside)) {
      try {
        const bytes = await fs.readFile(full);
        if (bytes.length <= budget) {
          budget -= bytes.length;
          uri = `data:${mime};base64,${bytes.toString('base64')}`;
        }
      } catch {
        uri = null; // Missing file: leave the reference as it was.
      }
    }
    cache.set(relative, uri);
    return uri;
  };

  const pattern = /(<(?:img|a)\b[^>]*?\s)(src|href)="([^"]+)"/g;
  const parts: string[] = [];
  let last = 0;
  for (const match of html.matchAll(pattern)) {
    const [whole, before, attr, value] = match;
    const start = match.index ?? 0;
    parts.push(html.slice(last, start));
    last = start + whole.length;
    let relative: string | null = null;
    if (!/^(?:[a-z][a-z0-9+.-]*:|#|\/)/i.test(value)) {
      try {
        relative = decodeURI(value.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
      } catch {
        relative = null;
      }
    }
    const uri = relative ? await dataUri(relative) : null;
    if (!uri || !relative) {
      parts.push(whole);
      continue;
    }
    const download = attr === 'href' ? ` download="${path.basename(relative).replace(/"/g, '&quot;')}"` : '';
    parts.push(`${before}${attr}="${uri}"${download}`);
  }
  parts.push(html.slice(last));
  return parts.join('');
}
