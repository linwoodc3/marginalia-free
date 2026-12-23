/**
 * Single source of truth mapping a file extension to what doc-tools.cjs
 * can do with it — the "one registry" this file-handling layer is built
 * around. Two independent consumers read this instead of each keeping
 * their own copy of the same facts:
 *  - view.ts's docToolsGuidance() enumerates every extension's extract/
 *    write subcommands into the agent's system prompt from here, so a
 *    format added here is automatically told to the agent — the previous
 *    approach (docToolsGuidance as one hand-maintained string) silently
 *    fell behind doc-tools.cjs's real subcommand list, which is exactly
 *    what happened before this file existed: pdf-read/pptx-read shipped
 *    in docTools.ts before the guidance text ever mentioned them.
 *  - view.ts's isPreviewableExtension()/openPathInPreview() (their own
 *    hard-coded Sets predate this file and aren't migrated here — see
 *    each format's `preview` field below for what those Sets already do;
 *    this registry documents the fact rather than driving that code path
 *    yet, to avoid a larger unrelated refactor of working preview logic).
 *
 * Extraction is `extract: null` for a format Obsidian/the agent's generic
 * `read` tool already handles correctly as plain text (txt, code files,
 * markdown) — those are deliberately NOT given doc-tools.cjs subcommands,
 * since reimplementing a working path adds a failure mode without adding
 * capability.
 */
export interface FormatEntry {
  /** Extension(s) without the leading dot, lowercase. */
  extensions: string[];
  mimeTypes: string[];
  /** doc-tools.cjs subcommand that extracts structured content, or null when the generic text `read` tool already handles this format correctly. */
  extract: string | null;
  /** doc-tools.cjs subcommand that writes a new file of this format, or null when nothing here writes it. */
  write: string | null;
  /** How Marginalia's own preview panel currently handles this format — informational, not itself a dispatch mechanism (see module doc comment). */
  preview: 'native-obsidian' | 'pdf-viewer' | 'docx-editor' | 'spreadsheet-editor' | 'presentation-editor' | 'spreadsheet' | 'table' | 'plain-text' | 'email' | 'syntax-highlighted-text' | 'archive-listing' | 'not-previewed';
  /** One line, used verbatim in the agent's system-prompt guidance — states what's covered and the one biggest limitation, not a full feature list. */
  summary: string;
}

export const FORMAT_REGISTRY: FormatEntry[] = [
  {
    extensions: ['pdf'],
    mimeTypes: ['application/pdf'],
    extract: 'pdf-read',
    write: 'pdf-write',
    preview: 'pdf-viewer',
    summary: 'Text extraction only (no OCR — a scanned/image-only PDF returns little text) via pdf.js; writing is plain title+paragraphs via pdfmake, no tables/images/layout.',
  },
  {
    extensions: ['docx'],
    mimeTypes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    extract: 'docx-read',
    write: 'docx-write',
    preview: 'docx-editor',
    summary: 'Full read (plain text) and write (constrained markdown subset: headings, bold/italic, one list level, tables, no images) via mammoth/docx; existing documents use protected tracked text editing with docx-review-read/docx-review-write, retaining original package parts; complex paragraphs and layout edits require Word.',
  },
  {
    extensions: ['xlsx', 'xls'],
    mimeTypes: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel'],
    extract: 'xlsx-read',
    write: 'xlsx-write',
    preview: 'spreadsheet-editor',
    summary: 'Full read/write of cell values via SheetJS for the agent\'s xlsx-read/xlsx-write tools — formulas read as their last-computed value, not the formula text; no styling, pivot tables, or charts. The in-app editor additionally uses xlsx-read-rich/xlsx-write-rich to read and preserve real formula text on a per-cell basis.',
  },
  {
    extensions: ['ods'],
    mimeTypes: ['application/vnd.oasis.opendocument.spreadsheet'],
    extract: 'xlsx-read',
    write: 'xlsx-write',
    preview: 'not-previewed',
    summary: 'SheetJS reads/writes ODS through the same xlsx-read/xlsx-write subcommands as xlsx — same plain-values-only scope, not independently round-trip tested against ODS-specific features (see VERIFICATION notes).',
  },
  {
    extensions: ['csv', 'tsv'],
    mimeTypes: ['text/csv', 'text/tab-separated-values'],
    extract: 'csv-read',
    write: 'csv-write',
    preview: 'table',
    summary: 'Row/column values via SheetJS\'s own parser (correctly handles quoted commas/embedded newlines, unlike naive text splitting); delimiter auto-detected from the .csv/.tsv extension or set explicitly.',
  },
  {
    extensions: ['doc', 'dot'],
    mimeTypes: ['application/msword'],
    extract: 'doc-read',
    write: null,
    preview: 'not-previewed',
    summary: 'Word 97-2003 text read natively from the document\'s piece table (SheetJS compound-file parser); field codes dropped, their results kept; no layout, images or tracked changes. Word 6/95 files fall back to text recovery.',
  },
  {
    extensions: ['ppt', 'pps', 'pot'],
    mimeTypes: ['application/vnd.ms-powerpoint'],
    extract: 'ppt-read',
    write: null,
    preview: 'not-previewed',
    summary: 'PowerPoint 97-2003 slide and notes text read natively from the presentation records (outline and slide drawings; master placeholders skipped); no layout or images.',
  },
  {
    extensions: ['pages', 'numbers', 'key'],
    mimeTypes: ['application/vnd.apple.pages', 'application/vnd.apple.numbers', 'application/vnd.apple.keynote'],
    extract: 'iwork-read',
    write: null,
    preview: 'not-previewed',
    summary: 'Apple Pages, Numbers and Keynote text recovered natively from the .iwa archives (Snappy + protobuf) or the older XML format; layout, formulas and numeric cell values are not kept.',
  },
  {
    extensions: ['vsdx'],
    mimeTypes: ['application/vnd.ms-visio.drawing.main+xml'],
    extract: 'vsdx-read',
    write: null,
    preview: 'not-previewed',
    summary: 'Visio 2013+ shape text, page by page, from the drawing\'s XML; no layout or connectors.',
  },
  {
    extensions: ['pptx'],
    mimeTypes: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
    extract: 'pptx-read',
    write: 'pptx-write',
    preview: 'presentation-editor',
    summary: 'Slide text and speaker notes only (no images/layout) via jszip\'s own XML parsing; writing is plain title+bullets slides via pptxgenjs — creates a new deck, does not edit an existing one in place.',
  },
  {
    extensions: ['eml'],
    mimeTypes: ['message/rfc822'],
    extract: 'eml-read',
    write: 'eml-write',
    preview: 'email',
    summary: 'Headers, plain-text body, and attachment metadata via postal-mime; writing via mimetext, with an X-Unsent:1 header on request so the file opens as an editable draft. The HTML body is extracted as a field but never rendered as HTML anywhere in Marginalia.',
  },
  {
    extensions: ['msg', 'oft'],
    mimeTypes: ['application/vnd.ms-outlook'],
    extract: 'email-read',
    write: null,
    preview: 'email',
    summary: 'Outlook email and mail-template headers, body and attachment names; HTML is converted to text. No PST/OST mailbox archives, attachment extraction, Outlook item editing or sending.',
  },
  {
    extensions: ['json', 'jsonl', 'yaml', 'yml', 'txt', 'toml', 'xml', 'md', 'markdown'],
    mimeTypes: ['application/json', 'application/x-ndjson', 'application/yaml', 'text/plain', 'text/markdown'],
    extract: null,
    write: null,
    preview: 'syntax-highlighted-text',
    summary: 'Already handled correctly by the generic text read/write tool and Obsidian\'s own rendering — no doc-tools.cjs subcommand needed or provided. yaml-read/yaml-write exist separately for when a real parsed structure (not raw text) is what\'s actually needed.',
  },
  {
    extensions: ['yaml', 'yml'],
    mimeTypes: ['application/yaml', 'text/yaml'],
    extract: 'yaml-read',
    write: 'yaml-write',
    preview: 'syntax-highlighted-text',
    summary: 'A real parsed structure (not just text) via the `yaml` package, for when the agent needs to read or produce actual YAML data rather than treat the file as plain text.',
  },
  {
    extensions: ['ics'],
    mimeTypes: ['text/calendar'],
    extract: 'ics-read',
    write: 'ics-write',
    preview: 'plain-text',
    summary: 'Event fields (summary, description, location, start/end, organizer, attendees) via ical.js; writing one event per call via the `ics` package.',
  },
  {
    extensions: ['vcf'],
    mimeTypes: ['text/vcard'],
    extract: 'vcf-read',
    write: 'vcf-write',
    preview: 'plain-text',
    summary: 'Contact fields (name, emails, phones, org, title) via ical.js\'s vCard support (it parses vCard despite the package name); writing is hand-built plain-text vCard 3.0, supports multiple contacts per file.',
  },
  {
    extensions: ['ipynb'],
    mimeTypes: ['application/x-ipynb+json'],
    extract: 'ipynb-read',
    write: 'ipynb-write',
    preview: 'syntax-highlighted-text',
    summary: 'Cell type, source, and text output per cell (no images/rich MIME outputs) — a notebook IS json, so no library is used for either direction, just direct JSON construction/parsing.',
  },
  {
    extensions: ['zip', 'tar', 'tgz'],
    mimeTypes: ['application/zip', 'application/x-tar', 'application/gzip'],
    extract: null,
    write: null,
    preview: 'archive-listing',
    summary: 'Listed (name/size per entry), not extracted — see agent/archivePreview.ts. No doc-tools.cjs subcommand.',
  },
];

/** Every doc-tools.cjs subcommand this registry knows about, in registry order — used to build the agent guidance text's subcommand list without hand-maintaining a second copy of it. */
export function allSubcommands(): { subcommand: string; extensions: string[] }[] {
  const seen = new Set<string>();
  const result: { subcommand: string; extensions: string[] }[] = [];
  for (const entry of FORMAT_REGISTRY) {
    for (const subcommand of [entry.extract, entry.write]) {
      if (!subcommand || seen.has(subcommand)) continue;
      seen.add(subcommand);
      result.push({ subcommand, extensions: entry.extensions });
    }
  }
  return result;
}
