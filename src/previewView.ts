import { hasProFeature, proFeatureHint } from './license/gate';
import { offerUpgrade } from './ui/upgradeOfferModal';
import { fileURLToPath } from 'url';
import { connectableReviewWorkbenchHtml } from './services/reviewWorkbenchHtml';
import { wireReviewWorkbench } from './services/reviewWorkbenchHost';
import { copyFormattedMarkdown } from './services/formattedCopy';
import { markdownExportChoices, MARKDOWN_EXPORT_TYPES, type MarkdownExportFormat } from './services/markdownExport';
import { saveResponseDeliverable } from './services/responseDeliverable';
import { approvedReadPatterns, grantCovers } from './agent/readGrants';
import { revealInDocument } from './services/documentReview';
import { announceCopy, fixingCopyFor, requestBatchPassageFix, requestPassageFix, type BatchFixItem } from './services/passageFix';
import { MARGINALIA_FOLDERS } from './services/vaultLayout';
import { workingCopyFor } from './services/outsideCopies';
import { ItemView, MarkdownRenderer, WorkspaceLeaf, Menu, Modal, setIcon, FileSystemAdapter, Notice, TFile, getLanguage, type App } from 'obsidian';
import { openPathSafely } from './services/safeOpen';
import { interfaceLanguage, normalizeLanguageSettings } from './services/language';
import { documentResultCopy, type DocumentResultKey } from './services/documentResultCopy';
import { previewActionCopy, type PreviewActionKey } from './services/previewActionCopy';
import { journeyCopy, type JourneyKey } from './services/journeyCopy';
import { MARGINALIA_ICON } from './ui/brandMark';
import { shell } from 'electron';
import { openFileInWorkArea, previewLeaf } from './ui/previewPlacement';
import { existsSync, readdirSync, readFileSync } from 'fs';
import { createHash } from 'crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { D3_V7_SOURCE } from './agent/d3Vendor';
import { makeStandaloneHtml } from './services/standaloneHtml';
import { verifyRenderedContent, wrapRenderedTables } from './renderChecks';
import { parseMailto, reportLinkPath, wireInPageAnchors, wireReportLinks, wireMailLinks } from './services/reportLinks';
import { parseLink } from './services/linkTarget';
import { FRAME_BRIDGE_SCRIPT, frameLinkRequest, isolatedPagePolicy, judgePage, knownScriptHashes, trustedPagePolicy } from './services/framePolicy';
import { wirePageActions } from './services/pageActions';
import { createObligationHost } from './services/pageActionHost';
import { OBLIGATIONS_FILE } from './services/obligationStore';
import { launchMailDraft } from './services/mailLaunch';
import { holdTimeIcs } from './services/holdTime';
import { acceptedWordChanges, markWordChangesSaved, openWordDraft, prepareWordImport, wordDraftStatePath, type WordImport } from './services/wordRoundTrip';
import { isForumPage, wireForumLinks } from './services/forumLinks';
import { obsidianAccentColor } from './services/obsidianAccent';
import { esc, renderReportPage, setReportAccent, trustedReportScripts, type Block, type IssueBlock } from './agent/viz/viz';
import { keepVersion, type ArtifactThread } from './services/artifactPreview';
import { isSuiteTemplatePath, themeSuiteTemplate, themeSyncScript } from './services/templateTheme';
import { serializeVisualSvg } from './services/svgVisualExport';
import { imageExtensionFromBytes } from './services/imageExport';
import { writeOnce } from './services/htmlExportCopy';
import { renderHtmlVisualPng } from './services/htmlVisualExport';
import { saveEditorBytesAs } from './services/editorSaveAs';
import { movieSrcdoc, parseMovieHtml, vetMovieMessage, type ParsedMovie } from './services/moviePreview';
import { offlineFilesFromHtml } from './movie/offline';
import { evidenceSrcdoc, parseEvidenceExplorerHtml, vetEvidenceMessage } from './evidence/explorer';
import JSZip from 'jszip';
import type { EmailPreview } from './services/emailPreview';
import { runDocToolsForPlugin } from './services/docxToolsRunner';
import { attachmentType, draftEml, markdownToEmail, OUTLOOK_ATTACHMENT_LIMIT_BYTES, plainTextToEmail } from './services/emailDraft';
import type MarginaliaPlugin from './main';
// view.ts already imports from this file at runtime, so this makes the
// module graph cyclic — safe here because VIEW_TYPE_MARGINALIA is a plain
// string literal with no dependency on anything else in that module (it's
// fully initialized the instant the module body runs, cycle or not), and
// MarginaliaView is only ever referenced inside a click handler, long
// after both modules have finished loading. Verified: typecheck and the
// esbuild bundle both stay clean with this import in place.
import { VIEW_TYPE_MARGINALIA, type MarginaliaView } from './view';
import { addExpandToggle, type ExpandToggle } from './ui/expandPane';

import { t as i18nT, tn as i18nTn } from './i18n/t';
/** Cosmetic only (the saved file's extension) — CODE_LANGUAGE_BY_EXTENSION in view.ts maps extension -> language name for markdown-fence purposes; this is the reverse, for the handful of languages actually offered there. */
const EXTENSION_BY_LANGUAGE: Record<string, string> = {
  python: 'py',
  javascript: 'js',
  jsx: 'jsx',
  typescript: 'ts',
  tsx: 'tsx',
  css: 'css',
  scss: 'scss',
  html: 'html',
  json: 'json',
  yaml: 'yaml',
  toml: 'toml',
  xml: 'xml',
  sql: 'sql',
  bash: 'sh',
  zsh: 'sh',
  ruby: 'rb',
  diff: 'diff',
};

const EMPTY_PREVIEW_TITLE = 'Nothing to act on yet. Open a file or a result first.';

export const VIEW_TYPE_MARGINALIA_PREVIEW = 'marginalia-preview';

/**
 * Opens (or reuses) the preview pane from OUTSIDE a chat turn — a
 * standalone command (marginalia-reground-citations, marginalia-
 * summarize-corpus) has no MarginaliaView chat session to hang off, so it
 * can't call the private openPreview() those turns use. Deliberately skips
 * that method's turn-history/analytics bookkeeping (recordPreviewHistory,
 * recordAnalyticsEvent) — there's no chat turn for either to attach to —
 * but is otherwise the exact same find-or-create-leaf + setContent core,
 * so a skill result lands in the same panel, with the same Save as Word
 * doc / Download controls, as anything the chat agent produces.
 */
export async function openMarginaliaPreview(app: App, content: PreviewContent): Promise<void> {
  const leaf = await previewLeaf(app, VIEW_TYPE_MARGINALIA, VIEW_TYPE_MARGINALIA_PREVIEW);
  if (leaf.view instanceof MarginaliaPreviewView) leaf.view.setContent(content);
  await app.workspace.revealLeaf(leaf);
}

/**
 * The three Test-stage kinds from the Frame/Make/Test/Refine/Verify/Judge
 * loop (see the Philosophy section in settings.ts) — kept as a closed union
 * so the findings panel can group and label by kind instead of showing an
 * undifferentiated list, which is the whole point of naming them separately
 * in the first place.
 */
export type FindingTestType = 'conformance' | 'inquiry' | 'execution';

/**
 * `external_unavailable` is its own status, distinct from `pass`/`fail`/
 * `open` — an inquiry finding that only checked the local vault must say so
 * plainly rather than being indistinguishable from one that also checked an
 * external source and found nothing. See agent/externalSearchMcp.ts.
 */
export type FindingStatus = 'pass' | 'fail' | 'open' | 'external_unavailable';

export interface Finding {
  /** Exact reviewed file path for placing this finding beside the document. */
  documentPath?: string;
  id: string;
  testType: FindingTestType;
  /** The standard, rule, or question this finding is checked against — e.g. "Style guide: no passive voice" or "What evidence would make this conclusion fail?" */
  standard: string;
  /**
   * Where `standard` itself comes from — a citable authority ("ICD 203
   * Analytic Tradecraft Standard 2", "Org style guide §4.2", "GSA Plain
   * Language Guide") or, when there isn't one, an explicit admission of
   * that ("House convention — not independently sourced"). `detail`
   * explains why THIS passage triggered the rule; `source` establishes
   * that the rule itself is real and not invented for this finding.
   * Required, not optional — a rule presented with no citation and a rule
   * presented as house convention read identically to a user unless this
   * says which one it is; the whole point is that they're different
   * claims, per glasshouse/docs/editorial_review_grounding_sources.md's
   * own standard: flag ungrounded rules explicitly rather than let them
   * pass as sourced doctrine.
   */
  source: string;
  /**
   * The actual rule text, verbatim, from whatever `source` names — a
   * skill file, a grounding doc like
   * glasshouse/docs/editorial_review_grounding_sources.md, or any other
   * document the agent can quote directly. This is what makes `source` a
   * reference you can check rather than a label you have to take on
   * faith. Omit rather than fabricate: a real citation with no excerpt
   * (because the agent doesn't have the source text open to quote
   * accurately) is honest; a made-up-sounding excerpt attributed to a
   * real document is not, and is worse than no excerpt at all.
   */
  sourceExcerpt?: string;
  /** Absolute path to the local file `source`/`sourceExcerpt` came from, when it's a real file in this vault or repo (a skill file, a grounding doc) rather than an external document with no local copy. Rendered as a clickable reveal-in-Finder link, same convention as any other absolute path this app surfaces. */
  sourcePath?: string;
  status: FindingStatus;
  /** What was actually done and found — for `inquiry`, this must name the search performed and its result, not just assert a conclusion. */
  detail: string;
  /** The exact passage IN THE REVIEWED DOCUMENT that this finding depends on — not the rule text (see `sourceExcerpt` for that). Shown for traceability, not currently used for staleness invalidation (no dependency-signature layer here yet; see Glasshouse's draftHealth.js for that pattern if this needs it later). Prose only — if the grounding passage is itself a table, use `blockRefTable` instead of flattening it into this field line by line. */
  blockRef?: string;
  /**
   * Real structured rows (first row = header) when the exact passage a
   * finding depends on is a table in the reviewed document, rather than
   * prose. Deliberately a separate, explicit field instead of something
   * inferred from `blockRef` — a model can hand over real `string[][]`
   * when it has one, but nothing here ever GUESSES row/column boundaries
   * from flattened, undelimited text (checked against real output: a
   * docx table extracted to plain text often has no delimiter at all,
   * just one cell per line — reconstructing columns from that would be
   * pure guessing, which this app avoids everywhere else too).
   */
  blockRefTable?: string[][];
  /** Where `blockRef` sits in the reviewed document ("p. 4, §2.1, para 3"), as the agent read it. Never inferred. */
  location?: string;
  /** A proposed revision for a fail/open finding — a proposal for the author, shown apart from the finding itself. */
  suggestion?: string;
}

export interface ReviewSuggestion {
  rule?: string;
  id: string;
  category: string;
  reason: string;
  original: string;
  replacement: string;
}

type ReviewDisplayMode = 'detailed' | 'simple' | 'final';

/**
 * Verify, from the Frame/Make/Test/Refine/Verify/Judge loop: "rerun the
 * relevant tests — did the failure go away? did the fix cause a new one?"
 * Computed here, deterministically, from two Finding[] rounds — never
 * asserted by the model, same standing rule as the rest of this repo's
 * checkable rules (see glasshouse/docs/editorial_review_grounding_sources.md:
 * "mechanically checkable... enforced in code, not left entirely to model
 * judgment"). A model claiming "fixed" isn't verification; comparing the
 * actual two statuses is.
 */
export type FindingComparison = 'fixed' | 'regressed' | 'still_failing' | 'new_check';

/**
 * Matched by normalized `standard` text, not `id` — `id` is round-scoped
 * (see extractAndStripFindingsBlock in view.ts, which defaults it to
 * `finding-{i}` when the model omits one), so it can't identify "the same
 * check" across two separate agent turns. Exact-string matching after
 * trim/lowercase is a deliberately conservative choice: a match that's
 * missed just falls back to `new_check` (safe — no claim made), while a
 * match that's wrongly made would silently assert "fixed" on an unrelated
 * check, which is the failure direction that actually matters to avoid.
 * Only findings whose status changed, or that are new, get an entry —
 * unchanged pass-to-pass findings return no comparison at all, since
 * "still passing, nothing to say" isn't itself news.
 */
/**
 * One line of "why" for a closed row: the first sentence of the reason,
 * skipping a leading round-status sentence ("Re-check: unchanged.", "New.",
 * "Unchanged.") that says nothing about the problem itself.
 */
export function findingGist(detail: string): string {
  const sentences = (detail.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [detail]).map((s) => s.trim()).filter(Boolean);
  const status = /^(re-?check\b[^.!?]*|unchanged|new(\s+in\s+this\s+version)?|still\s+(failing|open))[.!?]+$/i;
  const firstReal = sentences.find((s) => !status.test(s));
  return (firstReal ?? sentences[0] ?? detail).replace(/^re-?check(,\s*[^:]+)?:\s*/i, '').trim();
}

/** The same findings shown again: same ids, standards and statuses, in any order. */
export function sameFindingsRound(a: Finding[], b: Finding[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  const key = (f: Finding) => `${f.id}\u0000${f.standard.trim().toLowerCase()}\u0000${f.status}`;
  const seen = new Set(a.map(key));
  return b.every((f) => seen.has(key(f)));
}

/**
 * Whether two rounds reviewed the same document. Fixes land in a numbered
 * copy ("Draft (v2).docx"), so the copy number is ignored. Findings with no
 * document path are treated as comparable, as before.
 */
export function sameReviewedDocument(a: Finding[], b: Finding[]): boolean {
  const docKey = (list: Finding[]) => {
    const p = list.find((f) => f.documentPath)?.documentPath;
    if (!p) return null;
    return path.basename(p).replace(/\.[^.]+$/, '').replace(/\s*\(v\d+\)$/i, '').trim().toLowerCase();
  };
  const ka = docKey(a);
  const kb = docKey(b);
  return ka === null || kb === null || ka === kb;
}

export function compareFindingsRound(previous: Finding[] | null, current: Finding[]): Map<string, FindingComparison> {
  const result = new Map<string, FindingComparison>();
  if (!previous) return result;
  const priorByStandard = new Map<string, Finding>();
  for (const f of previous) priorByStandard.set(f.standard.trim().toLowerCase(), f);

  for (const f of current) {
    const prior = priorByStandard.get(f.standard.trim().toLowerCase());
    if (!prior) {
      result.set(f.id, 'new_check');
      continue;
    }
    const wasBad = prior.status === 'fail' || prior.status === 'open';
    const isBad = f.status === 'fail' || f.status === 'open';
    if (wasBad && !isBad) result.set(f.id, 'fixed');
    else if (!wasBad && isBad) result.set(f.id, 'regressed');
    else if (wasBad && isBad) result.set(f.id, 'still_failing');
    // pass -> pass: no entry, nothing changed worth flagging.
  }
  return result;
}

/**
 * `absolutePath` (on every variant) — known and passed through whenever
 * the caller already resolved one, so the Download button can reveal the
 * real file directly instead of writing a redundant copy. Left undefined
 * for synthetic content with no real file yet (a fenced ```html block the
 * agent's response included inline, an inline `<img>` click where only
 * the already-resolved browser src is available) — Download falls back
 * to writing a fresh copy there.
 */
export type PreviewContent =
  | { kind: 'html'; html: string; title: string; forum?: boolean; baseHref?: string; absolutePath?: string; linkBase?: string }
  /** An interactive movie (src/movie/): shown in an opaque-origin sandbox, see services/moviePreview.ts. */
  | { kind: 'movie'; html: string; title: string; absolutePath?: string }
  /** An evidence explorer (src/evidence/): its own opaque-origin sandbox, separate from the movie's. */
  | { kind: 'evidence'; html: string; title: string; absolutePath?: string }
  | { kind: 'docx'; html: string; title: string; absolutePath: string; vaultPath?: string; warnings: string[] }
  | { kind: 'image'; src: string; title: string; absolutePath?: string }
  | { kind: 'markdown'; markdown: string; title: string; absolutePath?: string }
  | { kind: 'email'; email: EmailPreview; source: string; sourceLabel?: string; title: string; absolutePath?: string }
  | { kind: 'code'; code: string; title: string; language: string; absolutePath?: string }
  | { kind: 'table'; rows: string[][]; title: string; absolutePath?: string }
  /** xlsx/xls parsed by the bundled doc-tools.cjs processor. */
  | { kind: 'spreadsheet'; sheets: { name: string; rows: string[][] }[]; title: string; absolutePath?: string; vaultPath?: string }
  | { kind: 'powerpoint'; slides: { index: number; text: string; notes?: string }[]; title: string; absolutePath: string; vaultPath?: string }
  /** Existing PDFs are shown through Chromium's built-in PDF viewer. */
  | { kind: 'pdf'; src: string; title: string; absolutePath?: string }
  /** zip/tar/tar.gz/tgz, listed (not extracted) — see agent/archivePreview.ts. Always carries absolutePath: this kind only exists for a real file already on disk. */
  | { kind: 'archive'; entries: { name: string; size: number; isDir: boolean }[]; title: string; absolutePath: string }
  /** Test-stage results from a challenge/review knowledge move — see extractAndStripFindingsBlock in view.ts for how the agent's fenced ```marginalia-findings block becomes this. */
  | { kind: 'findings'; findings: Finding[]; title: string; absolutePath?: string }
  | { kind: 'review'; suggestions: ReviewSuggestion[]; title: string; documentPath: string }
  /**
   * A knowledge-work artifact (services/artifactPreview.ts): one thread of
   * versions, shown at `index`. Nothing is on disk until the reader keeps
   * it; `absolutePath` is the kept file once there is one.
   */
  | { kind: 'artifact'; thread: ArtifactThread; index: number; title: string; absolutePath?: string; keepAsWord?: boolean; onEvent?: (event: ArtifactPreviewEvent) => void };

/** What the reader did with an artifact preview, for learning from use (counts only). */
export type ArtifactPreviewEvent = { action: 'kept' | 'exported' | 'browsed_versions' | 'closed_fast'; type: string; format?: string };

/** An automatic preview closed this soon, with nothing done in it, counts as "closed right away". */
const CLOSED_FAST_MS = 8000;

/**
 * Kinds that are fundamentally prose/structured-text (a real markdown
 * representation already exists or is cheap to build) and therefore
 * meaningful as a Word document — excludes image/pdf/docx (already a real
 * file)/spreadsheet/archive (reconstructing those as .docx would lose or
 * misrepresent the original). 'table' is left out for now: its markdown
 * table conversion would work, but no caller produces a 'table' preview
 * from a skill result yet — add it here if one does.
 */
const DOCX_EXPORTABLE_KINDS = new Set<PreviewContent['kind']>(['docx', 'markdown', 'code', 'review', 'findings', 'artifact']);
/** Previews of these files attach the file itself to an email draft. */
const ATTACHABLE_KINDS = new Set<PreviewContent['kind']>(['docx', 'spreadsheet', 'powerpoint', 'pdf', 'image', 'archive', 'table']);

/**
 * Right-side panel for content that doesn't belong inline in the chat —
 * HTML the agent generates, and full-size image viewing. Each result
 * opens in its own tab in the work area beside the chat (see
 * ui/previewPlacement.ts), so opening something new never replaces what
 * the person already has open.
 */
export class MarginaliaPreviewView extends ItemView {
  private text(key: JourneyKey, value = ''): string {
    const locale = interfaceLanguage(normalizeLanguageSettings(this.plugin?.settings.language), getLanguage());
    return journeyCopy(locale, key, value);
  }

  private documentText(key: DocumentResultKey, value = ''): string {
    const locale = interfaceLanguage(normalizeLanguageSettings(this.plugin?.settings.language), getLanguage());
    return documentResultCopy(locale, key, value);
  }

  private actionText(key: PreviewActionKey, value = ''): string {
    const locale = interfaceLanguage(normalizeLanguageSettings(this.plugin?.settings.language), getLanguage());
    return previewActionCopy(locale, key, value);
  }
  private current: PreviewContent | null = null;
  private bodyEl!: HTMLElement;
  private expandToggle: ExpandToggle | null = null;
  private titleEl!: HTMLElement;
  private downloadBtn!: HTMLButtonElement;
  private downloadIcon!: HTMLSpanElement;
  private downloadLabel!: HTMLSpanElement;
  private exportPngBtn?: HTMLButtonElement;
  private exportSvgBtn?: HTMLButtonElement;
  private emailDraftBtn?: HTMLButtonElement;
  private copyContentBtn?: HTMLButtonElement;
  private openNativeBtn?: HTMLButtonElement;
  private openWordBtn?: HTMLButtonElement;
  private bringBackWordBtn?: HTMLButtonElement;
  private saveAsDocxBtn!: HTMLButtonElement;
  private saveAsDocxIcon!: HTMLSpanElement;
  private saveAsDocxLabel!: HTMLSpanElement;
  private primaryBtn!: HTMLButtonElement;
  private versionNavEl!: HTMLElement;
  /** When the current content arrived, and whether the reader did anything with it (for "closed right away"). */
  private shownAt = 0;
  private interacted = false;
  private versionLabelEl!: HTMLElement;
  private versionBackBtn!: HTMLButtonElement;
  private versionForwardBtn!: HTMLButtonElement;
  private reviewDecisions = new Map<string, 'accepted' | 'rejected' | 'stale'>();
  private selectedReviewSuggestions = new Set<string>();
  private reviewDisplayMode: ReviewDisplayMode = 'detailed';
  /** In-memory only — see renderFindings' doc comment. Keyed by Finding.id. One action (Dismiss), not three — see the doc comment on the Dismiss button in renderFindingRow. */
  private decisions = new Map<string, 'dismissed'>();
  /** Findings ticked for "Fix selected"; none ticked means the batch button fixes them all. */
  private batchFixSelection = new Set<string>();
  /** Redraws the batch bar after a tick or a Dismiss. */
  private refreshBatchFix: (() => void) | null = null;
  /** The previous round's findings, kept as the Verify baseline for the NEXT round — see setContent and compareFindingsRound. In-memory/per-view-instance only, same scope and same disclosed limitation as `decisions`. */
  /** Shared by every preview tab: each result opens in its own tab, so a second review of the same document must still find the first round to compare against. */
  private static lastFindings: Finding[] | null = null;
  private static lastComparison = new Map<string, FindingComparison>();
  private static lastHadPreviousRound = false;
  private findingsComparison = new Map<string, FindingComparison>();
  private hadPreviousFindingsRound = false;

  private static scriptHashes: Set<string> | null = null;
  private isolatedFrame: { frame: HTMLIFrameElement; reportPath?: string } | null = null;
  constructor(leaf: WorkspaceLeaf, private readonly plugin?: MarginaliaPlugin) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE_MARGINALIA_PREVIEW;
  }

  getDisplayText(): string {
    return this.current?.title ?? this.text('preview');
  }

  getIcon(): string {
    if (this.current?.kind === 'image') return 'image';
    if (this.current?.kind === 'pdf') return 'file-text';
    if (this.current?.kind === 'docx') return 'file-text';
    if (this.current?.kind === 'code') return 'file-code';
    if (this.current?.kind === 'table') return 'table';
    if (this.current?.kind === 'spreadsheet') return 'file-spreadsheet';
    if (this.current?.kind === 'powerpoint') return 'presentation';
    if (this.current?.kind === 'archive') return 'archive';
    if (this.current?.kind === 'findings') return 'shield-check';
    if (this.current?.kind === 'review') return 'scan-text';
    if (this.current?.kind === 'artifact') return 'layout-list';
    if (this.current?.kind === 'movie') return 'clapperboard';
    if (this.current?.kind === 'evidence') return 'scale';
    return MARGINALIA_ICON;
  }

  async onClose(): Promise<void> {
    this.expandToggle?.dispose();
    this.disposeMovie();
    this.reviewGeneration++;
    await this.reviewCleanup?.();
    this.reviewCleanup = null;
  }

  /** The live movie frame's message listener; removed whenever the content changes or the panel closes. */
  private reviewCleanup: (() => void | Promise<void>) | null = null;
  private reviewGeneration = 0;
  private reviewPending: Promise<void> = Promise.resolve();
  private movieCleanup: (() => void) | null = null;
  private movieExportBtn?: HTMLButtonElement;

  private disposeMovie(): void {
    this.movieCleanup?.();
    this.movieCleanup = null;
  }

  /**
   * Shows a movie with no privileges: sandbox allow-scripts only (opaque
   * origin), the host CSP, and requests vetted against the movie's own spec
   * (vetMovieMessage) before anything is opened or copied.
   */
  private renderMovie(content: Extract<PreviewContent, { kind: 'movie' }>): void {
    const movie = parseMovieHtml(content.html);
    if (!movie) {
      this.bodyEl.createDiv({ cls: 'marginalia-preview-empty', text: i18nT('This movie file could not be read. Rebuild it with make_movie.') });
      return;
    }
    this.bodyEl.addClass('is-movie');
    const iframe = this.bodyEl.createEl('iframe', { cls: 'marginalia-preview-iframe marginalia-movie-frame' });
    iframe.setAttr('sandbox', 'allow-scripts');
    iframe.setAttr('allow', 'fullscreen');
    iframe.setAttr('allowfullscreen', 'true');
    iframe.setAttr('referrerpolicy', 'no-referrer');
    iframe.setAttr('title', i18nT("{0} (interactive movie)", movie.spec.title));
    const key = `marginalia-movie:${movie.id}:frame`;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) return;
      const vetted = vetMovieMessage(event.data, movie);
      if (!vetted) return;
      if (!vetted.ok) {
        console.warn(`Marginalia movie request refused: ${vetted.reason}`);
        new Notice(i18nT("The movie asked for something it is not allowed to do, so nothing happened. ({0})", vetted.reason), 6000);
        return;
      }
      const request = vetted.request;
      if (request.type === 'ready') {
        const saved = Number(this.app.loadLocalStorage(key));
        if (saved > 0) iframe.contentWindow?.postMessage({ __marginaliaMovie: 1, type: 'resume', frame: saved }, '*');
      } else if (request.type === 'position') {
        this.app.saveLocalStorage(key, String(request.frame));
      } else if (request.type === 'open-link') {
        void shell.openExternal(request.url);
      } else if (request.type === 'open-source') {
        this.openMovieSource(request.path, movie);
      } else if (request.type === 'copy') {
        void navigator.clipboard.writeText(request.text).catch(() => new Notice(i18nT('Could not copy to the clipboard.')));
      } else if (request.type === 'self-check') {
        this.lastMovieSelfCheck = request.result;
      }
    };
    window.addEventListener('message', onMessage);
    this.movieCleanup = () => {
      window.removeEventListener('message', onMessage);
      iframe.srcdoc = '';
      iframe.remove();
    };
    iframe.srcdoc = movieSrcdoc(content.html);
  }

  /**
   * Shows an evidence explorer with no privileges, like a movie but through
   * its own vetting: the frame can only ask to open a source its own bundle
   * declares. movieCleanup is reused so switching previews tears it down.
   */
  private renderEvidence(content: Extract<PreviewContent, { kind: 'evidence' }>): void {
    const bundle = parseEvidenceExplorerHtml(content.html);
    if (!bundle) {
      this.bodyEl.createDiv({ cls: 'marginalia-preview-empty', text: i18nT('This evidence explorer could not be read. Its data block is missing or no longer valid; rebuild it.') });
      return;
    }
    this.bodyEl.addClass('is-movie');
    const iframe = this.bodyEl.createEl('iframe', { cls: 'marginalia-preview-iframe marginalia-movie-frame' });
    iframe.setAttr('sandbox', 'allow-scripts');
    iframe.setAttr('referrerpolicy', 'no-referrer');
    iframe.setAttr('title', i18nT("{0} (evidence explorer)", bundle.title));
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) return;
      const vetted = vetEvidenceMessage(event.data, bundle);
      if (!vetted) return;
      if (!vetted.ok) {
        console.warn(`Marginalia evidence explorer request refused: ${vetted.reason}`);
        new Notice(i18nT("The evidence explorer asked for something it is not allowed to do, so nothing happened. ({0})", vetted.reason), 6000);
        return;
      }
      const request = vetted.request;
      if (request.type === 'open-source' && request.url) void shell.openExternal(request.url);
      else if (request.type === 'open-source' && request.path) this.openDeclaredSource(request.path, bundle.title);
    };
    window.addEventListener('message', onMessage);
    this.movieCleanup = () => {
      window.removeEventListener('message', onMessage);
      iframe.srcdoc = '';
      iframe.remove();
    };
    iframe.srcdoc = evidenceSrcdoc(content.html);
  }

  /** Last layout self-check a movie reported (tests and diagnostics read it). */
  lastMovieSelfCheck: unknown = null;

  private openMovieSource(sourcePath: string, movie: ParsedMovie): void {
    this.openDeclaredSource(sourcePath, movie.spec.title);
  }

  /** Opens a source a movie or explorer declared: in the vault, or in an outside folder the person allowed. */
  private openDeclaredSource(sourcePath: string, citedBy: string): void {
    const adapter = this.app.vault.adapter;
    const base = adapter instanceof FileSystemAdapter ? adapter.getBasePath() : '';
    const absolute = path.resolve(base, sourcePath);
    const relative = path.relative(base, absolute);
    if (!base || !relative || relative.startsWith('..') || path.isAbsolute(relative)) {
      // Outside the vault: open it when the person already allowed Marginalia to read that folder.
      const manifestDir = (this.app as unknown as { plugins?: { getPlugin?(id: string): { manifest?: { dir?: string } } | null } }).plugins?.getPlugin?.('marginalia')?.manifest?.dir;
      const pluginDir = path.join(base, manifestDir ?? '.obsidian/plugins/marginalia');
      if (base && grantCovers(approvedReadPatterns(pluginDir), absolute)) {
        void openPathSafely(absolute).then((error) => { if (error) new Notice(i18nT("Could not open {0}: {1}", path.basename(absolute), error), 8000); });
        return;
      }
      new Notice(i18nT("{0} cites {1}, outside this vault in a folder Marginalia hasn't been allowed to read. To open it from here, allow that folder when Marginalia asks, or copy the file into the vault.", citedBy, path.basename(sourcePath)), 10000);
      return;
    }
    const file = this.app.vault.getAbstractFileByPath(relative.split(path.sep).join('/'));
    if (!(file instanceof TFile)) {
      new Notice(i18nT("The cited file {0} is not in this vault any more.", sourcePath), 8000);
      return;
    }
    void openFileInWorkArea(this.app, file);
  }

  /** Writes the offline folder (index.html, player.js, assets/) as a ZIP the reader chooses where to save. */
  private async exportMovieZip(): Promise<void> {
    if (this.current?.kind !== 'movie') return;
    const movie = parseMovieHtml(this.current.html);
    if (!movie) return;
    try {
      const files = offlineFilesFromHtml(movie);
      const zip = new JSZip();
      const slug = (this.current.absolutePath ? path.basename(this.current.absolutePath, path.extname(this.current.absolutePath)) : movie.id).replace(/[^A-Za-z0-9._-]+/g, '-');
      const root = zip.folder(slug)!;
      for (const file of files) root.file(file.path, file.data);
      const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
      const saved = await saveEditorBytesAs(bytes, `${slug}.zip`, i18nT('ZIP archive'), 'application/zip', '.zip', false);
      if (saved) new Notice(i18nT("Saved {0}. Unzip it and open index.html in a browser; it works offline.", saved), 8000);
    } catch (err) {
      new Notice(i18nT("Could not export the movie: {0}", (err as Error).message), 8000);
    }
  }

  async onOpen(): Promise<void> {
    // A tab restored from a saved layout has nothing to show (preview content is not kept between sessions): close it rather than leave a blank tab. New tabs get their content straight away.
    window.setTimeout(() => { if (!this.current) this.leaf.detach(); }, 1500);
    // Links from an isolated preview page arrive as messages (onIsolatedFrameMessage).
    this.registerDomEvent(window, 'message', (event) => this.onIsolatedFrameMessage(event));
    this.registerEvent(this.app.vault.on('modify', file => {
      const current=this.current;
      if(current?.kind!=='html' || !current.absolutePath || !current.html.includes('review-workbench/1'))return;
      const adapter=this.app.vault.adapter;
      if(!(adapter instanceof FileSystemAdapter) || path.resolve(adapter.getBasePath(),file.path)!==path.resolve(current.absolutePath))return;
      void this.app.vault.read(file as TFile).then(html=>{if(this.current===current){current.html=html;this.render();}}).catch(error=>new Notice(i18nT("Could not refresh the workbench: {0}", (error as Error).message)));
    }));
    const root = this.containerEl.children[1] as HTMLElement;
    root.empty();
    const locale = interfaceLanguage(normalizeLanguageSettings(this.plugin?.settings.language), getLanguage());
    root.setAttr('lang', locale);
    root.setAttr('dir', locale === 'ar' ? 'rtl' : 'ltr');
    root.addClass('marginalia-preview-root');

    const header = root.createDiv({ cls: 'marginalia-preview-header' });
    this.titleEl = header.createDiv({ cls: 'marginalia-preview-title', text: this.current?.title ?? this.text('preview') });
    this.primaryBtn = header.createEl('button', { cls: 'marginalia-preview-primary-btn', text: this.text('editHere') });
    this.primaryBtn.onclick = () => void this.editCurrentFile();
    // Back and Forward through an artifact's versions: a follow-up request
    // ("only the overdue ones") updates the same preview, and the reader
    // can step back to what it showed before.
    this.versionNavEl = header.createDiv({ cls: 'marginalia-preview-versions is-hidden' });
    this.versionBackBtn = this.versionNavEl.createEl('button', { cls: 'marginalia-preview-version-btn', attr: { 'aria-label': this.actionText('earlier') } });
    setIcon(this.versionBackBtn, 'chevron-left');
    this.versionLabelEl = this.versionNavEl.createSpan({ cls: 'marginalia-preview-version-label' });
    this.versionForwardBtn = this.versionNavEl.createEl('button', { cls: 'marginalia-preview-version-btn', attr: { 'aria-label': this.actionText('later') } });
    setIcon(this.versionForwardBtn, 'chevron-right');
    this.versionBackBtn.onclick = () => this.stepVersion(-1);
    this.versionForwardBtn.onclick = () => this.stepVersion(1);
    this.downloadBtn = header.createEl('button', { cls: 'marginalia-preview-download-btn' });
    this.downloadIcon = this.downloadBtn.createSpan();
    setIcon(this.downloadIcon, 'folder-open');
    this.downloadLabel = this.downloadBtn.createSpan({ text: this.text('revealFile') });
    this.downloadBtn.onclick = () => void this.download();
    this.saveAsDocxBtn = header.createEl('button', { cls: 'marginalia-preview-docx-btn' });
    this.saveAsDocxIcon = this.saveAsDocxBtn.createSpan();
    setIcon(this.saveAsDocxIcon, 'file-text');
    this.saveAsDocxLabel = this.saveAsDocxBtn.createSpan({ text: this.text('saveWord') });
    this.saveAsDocxBtn.onclick = () => void this.saveCurrent();
    this.exportPngBtn = header.createEl('button', { text: i18nT('Export PNG'), cls: 'marginalia-preview-docx-btn is-hidden' });
    this.exportPngBtn.setAttr('title', i18nT('Save this HTML graphic as a PNG image'));
    this.exportPngBtn.onclick = () => void this.exportPng();
    this.exportSvgBtn = header.createEl('button', { text: i18nT('Export SVG'), cls: 'marginalia-preview-docx-btn is-hidden' });
    this.exportSvgBtn.setAttr('title', i18nT('Save SVG artwork from this preview as a vector image'));
    this.exportSvgBtn.onclick = event => void this.exportSvg(event);
    this.movieExportBtn = header.createEl('button', { text: i18nT('Export ZIP'), cls: 'marginalia-preview-docx-btn is-hidden' });
    this.movieExportBtn.setAttr('title', i18nT('Save index.html, player.js and assets as a ZIP that plays offline in any browser'));
    this.movieExportBtn.onclick = () => void this.exportMovieZip();
    this.copyContentBtn = header.createEl('button', { text: this.actionText('copy'), cls: 'marginalia-preview-docx-btn', attr: { title: this.actionText('copyHelp') } });
    this.copyContentBtn.onclick = async () => {
      const content = this.current;
      if (!content) return;
      const markdown = content.kind === 'email' ? content.email.body : this.markdownForExport(content);
      if (!markdown?.trim()) return;
      try {
        const mode = await copyFormattedMarkdown(markdown);
        new Notice(this.actionText(mode === 'formatted' ? 'copied' : 'plainCopied'));
      } catch (error) { new Notice(this.actionText('copyFailed', (error as Error).message)); }
    };
    this.emailDraftBtn = header.createEl('button', { text: this.actionText('openEmail'), cls: 'marginalia-preview-docx-btn', attr: { title: this.actionText('emailHelp') } });
    this.emailDraftBtn.onclick = () => void this.createEmailDraft();
    this.openNativeBtn = header.createEl('button', { text: this.text('openDefault'), cls: 'marginalia-preview-docx-btn' });
    this.openNativeBtn.onclick = async () => {
      const filePath = this.current && 'absolutePath' in this.current ? this.current.absolutePath : undefined;
      if (!filePath) return;
      try {
        const error = await shell.openPath(filePath);
        if (error) new Notice(this.actionText('openDefaultFailed', error), 8000);
      } catch (error) { new Notice(this.actionText('openDefaultFailed', (error as Error).message), 8000); }
    };
    this.openWordBtn = header.createEl('button', { text: this.actionText('openWord'), cls: 'marginalia-preview-docx-btn' });
    this.openWordBtn.setAttr('title', this.actionText('openWordHelp'));
    this.openWordBtn.onclick = () => void this.openNoteInWord();
    this.bringBackWordBtn = header.createEl('button', { text: this.actionText('bringBack'), cls: 'marginalia-preview-docx-btn' });
    this.bringBackWordBtn.setAttr('title', this.actionText('bringBackHelp'));
    this.bringBackWordBtn.onclick = () => void this.bringBackFromWord();
    this.expandToggle?.dispose();
    this.expandToggle = addExpandToggle(header, this.containerEl, 'preview');
    const closeBtn = header.createEl('button', { cls: 'marginalia-preview-close-btn' });
    closeBtn.setAttr('aria-label', this.text('closePreview'));
    setIcon(closeBtn, 'x');
    closeBtn.onclick = () => {
      if (this.current?.kind === 'artifact' && !this.interacted && Date.now() - this.shownAt < CLOSED_FAST_MS) {
        this.current.onEvent?.({ action: 'closed_fast', type: this.current.thread.versions[this.current.index].built.type });
      }
      void this.leaf.detach();
    };

    this.bodyEl = root.createDiv({ cls: 'marginalia-preview-body' });
    if (this.current) this.render();
    else this.setActionsAvailable(false);
  }

  /**
   * An empty preview has nothing to edit, reveal, save or send: its buttons
   * are disabled so they read as unavailable instead of looking clickable.
   */
  private setActionsAvailable(available: boolean): void {
    const why = available ? null : EMPTY_PREVIEW_TITLE;
    for (const button of [this.primaryBtn, this.downloadBtn, this.saveAsDocxBtn, this.exportPngBtn, this.exportSvgBtn, this.emailDraftBtn, this.openNativeBtn, this.openWordBtn, this.bringBackWordBtn]) {
      if (!button) continue;
      button.disabled = !available;
      if (why) button.setAttr('title', i18nT(why));
      else if (button.getAttr('title') === EMPTY_PREVIEW_TITLE) button.removeAttribute('title');
    }
  }

  /** False for a tab Obsidian restored from a saved layout: preview content is not kept between sessions. */
  hasContent(): boolean {
    return this.current !== null;
  }

  /** True when this tab already shows exactly this result, so reopening it brings the tab forward instead of opening a copy. */
  isShowing(content: PreviewContent): boolean {
    return this.current === content;
  }

  setContent(content: PreviewContent): void {
    // A fresh findings result replaces the last one's basis entirely (new
    // ids, possibly a different document state) — carrying over stale
    // Dismiss state onto unrelated findings would be worse than
    // resetting, given there's no dependency-signature check here to
    // tell the two apart. See renderFindings' doc comment.
    // Reopening the same review (the chat's "Review findings" chip, back/forward)
    // is not a new round: keep its comparison, dismissals and ticks as they were.
    // Comparing a review with itself made a first review read "No change — N
    // still failing".
    const lastFindings = MarginaliaPreviewView.lastFindings;
    if (content.kind === 'findings' && this.current?.kind === 'findings' && sameFindingsRound(this.current.findings, content.findings)) {
      MarginaliaPreviewView.lastFindings = content.findings;
    } else if (content.kind === 'findings' && lastFindings && sameFindingsRound(lastFindings, content.findings)) {
      // The same round reopened in a different tab: show it with the comparison it already had.
      MarginaliaPreviewView.lastFindings = content.findings;
      this.decisions.clear();
      this.batchFixSelection.clear();
      this.findingsComparison = MarginaliaPreviewView.lastComparison;
      this.hadPreviousFindingsRound = MarginaliaPreviewView.lastHadPreviousRound;
    } else if (content.kind === 'findings') {
      this.decisions.clear();
      this.batchFixSelection.clear();
      // Compare against whatever round is currently the baseline BEFORE
      // overwriting it — this is what turns a second review of the same
      // material into a Verify pass instead of just another fresh report.
      // See compareFindingsRound's doc comment for why the match is
      // conservative (standard text, exact) rather than fuzzy. Read
      // hadPreviousRound BEFORE the overwrite too — after it, lastFindings
      // is always non-null, so the class field alone can't answer "was
      // there a round before this one."
      // Only a round on the same document is a Verify pass; a review of a
      // different document starts a fresh baseline.
      const baseline = lastFindings && sameReviewedDocument(lastFindings, content.findings) ? lastFindings : null;
      this.hadPreviousFindingsRound = baseline !== null;
      this.findingsComparison = compareFindingsRound(baseline, content.findings);
      MarginaliaPreviewView.lastFindings = content.findings;
      MarginaliaPreviewView.lastComparison = this.findingsComparison;
      MarginaliaPreviewView.lastHadPreviousRound = this.hadPreviousFindingsRound;
    }
    if (content.kind === 'review') {
      this.reviewDecisions.clear();
      this.selectedReviewSuggestions = new Set(content.suggestions.map((item) => item.id));
      this.reviewDisplayMode = 'detailed';
    }
    this.current = content;
    this.shownAt = Date.now();
    this.interacted = false;
    this.leaf.setEphemeralState({ title: content.title });
    // Each result has its own tab, so the tab must name it (Obsidian redraws a tab's title and icon only when asked).
    (this.leaf as unknown as { updateHeader?: () => void }).updateHeader?.();
    if (this.titleEl) this.titleEl.setText(i18nT(content.title));
    if (this.bodyEl) this.render();
  }

  /**
   * When `absolutePath` is known (see PreviewContent's doc comment), the
   * real file already exists on disk — reveal it directly rather than
   * writing a redundant copy. Otherwise this is synthetic content (a
   * fenced ```html block from a response, or an inline <img> whose
   * absolute path wasn't resolved at the click site) with no file yet, so
   * a fresh one is written into the vault's "Marginalia Exports" folder,
   * the same destination Share → Export already uses, then revealed.
   */
  private async download(): Promise<void> {
    if (!this.current) return;
    if (this.current.kind === 'artifact') {
      await this.keepArtifact();
      return;
    }
    const knownPath = 'absolutePath' in this.current ? this.current.absolutePath : undefined;
    if (knownPath) {
      shell.showItemInFolder(knownPath);
      return;
    }

    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) {
      new Notice(i18nT('Download requires the desktop app.'));
      return;
    }

    try {
      const written = await this.writeExportCopy(adapter.getBasePath());
      if (!written) {
        new Notice(i18nT('Nothing downloadable for this preview yet.'));
        return;
      }
      new Notice(this.text('savedTo', path.relative(adapter.getBasePath(), written)));
      shell.showItemInFolder(written);
    } catch (error) {
      new Notice(this.text('saveFailed', (error as Error).message), 8000);
    }
  }

  private stepVersion(delta: number): void {
    if (this.current?.kind !== 'artifact') return;
    this.interacted = true;
    const next = this.current.index + delta;
    if (next < 0 || next >= this.current.thread.versions.length) return;
    this.current = { ...this.current, index: next };
    this.render();
    this.current.onEvent?.({ action: 'browsed_versions', type: this.current.thread.versions[next].built.type });
  }

  /**
   * Keep: saves the version on screen to "Marginalia Exports". The file
   * name carries a hash of the content, so keeping the same thing twice
   * reuses the file instead of writing a duplicate. Once kept, a later
   * version updates that same file (the reader asked for this page, not a
   * pile of copies); Back/Forward still reach every version in the session.
   */
  private async keepArtifact(): Promise<void> {
    if (this.current?.kind !== 'artifact') return;
    this.interacted = true;
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) {
      new Notice(i18nT('Keeping a preview requires the desktop app.'));
      return;
    }
    const { thread, index } = this.current;
    try {
      const result = await keepVersion(adapter.getBasePath(), thread, index);
      if (result.action === 'unchanged') {
        shell.showItemInFolder(result.path);
        return;
      }
      this.current = { ...this.current, absolutePath: result.path };
      this.render();
      const where = path.relative(adapter.getBasePath(), result.path);
      new Notice(result.action === 'updated' ? i18nT("Updated the kept copy: {0}", where) : result.action === 'reused' ? i18nT("Already kept: {0}", where) : i18nT("Kept: {0}", where));
      this.current.onEvent?.({ action: 'kept', type: thread.versions[index].built.type });
      // The reader chose "Keep as Word too" on How I work.
      if (this.current.keepAsWord && result.action !== 'reused') await this.saveAsDocx();
    } catch (err) {
      new Notice(i18nT("Could not keep the preview: {0}", (err as Error).message), 8000);
    }
  }

  /** Returns the path it wrote, or null when this preview kind has no exportable bytes without a known absolutePath (an image/pdf reached only via a blob/app:// URL this view never resolved to a real file). */
  private async writeExportCopy(vaultBasePath: string): Promise<string | null> {
    if (!this.current) return null;
    const dir = path.join(vaultBasePath, MARGINALIA_FOLDERS.exports);
    await mkdir(dir, { recursive: true });
    const safeTitle = (this.current.title || 'preview').replace(/[^A-Za-z0-9._-]/g, '_');

    if (this.current.kind === 'html') return writeOnce(dir, safeTitle, this.current.html);
    if (this.current.kind === 'email') {
      if (this.current.sourceLabel === 'Show headers') return null;
      const filePath = withExt(dir, safeTitle, 'eml');
      await writeFile(filePath, this.current.source, 'utf8');
      return filePath;
    }
    if (this.current.kind === 'markdown') {
      const filePath = withExt(dir, safeTitle, 'md');
      await writeFile(filePath, this.current.markdown, 'utf8');
      return filePath;
    }
    if (this.current.kind === 'code') {
      const filePath = withExt(dir, safeTitle, EXTENSION_BY_LANGUAGE[this.current.language] ?? 'txt');
      await writeFile(filePath, this.current.code, 'utf8');
      return filePath;
    }
    if (this.current.kind === 'table') {
      const filePath = withExt(dir, safeTitle, 'csv');
      const csv = this.current.rows.map((row) => row.map(csvEscape).join(',')).join('\n');
      await writeFile(filePath, csv, 'utf8');
      return filePath;
    }
    if (this.current.kind === 'review') {
      const filePath = withExt(dir, safeTitle, 'md');
      const markdown = this.current.suggestions.map((item) =>
        `## ${item.category}\n\n${item.reason}\n\n**Before**\n\n${item.original}\n\n**After**\n\n${item.replacement}`,
      ).join('\n\n');
      await writeFile(filePath, markdown, 'utf8');
      return filePath;
    }
    // A spreadsheet preview always carries the real source file's
    // absolutePath (see view.ts openSpreadsheetPreview) — download() only
    // reaches here when that's missing, which shouldn't happen for this
    // kind. Nothing to reconstruct without it (re-serializing the parsed
    // rows would lose formulas/formatting the original file has).
    if (this.current.kind === 'spreadsheet') return null;
    // A PowerPoint preview also always represents an existing native
    // file. saveCurrent() copies those bytes directly; it must never fall
    // through to the image/PDF URL fallback below.
    if (this.current.kind === 'powerpoint') return null;
    // An archive preview always carries its real absolutePath (see
    // view.ts openArchivePreview) — download() only reaches here when
    // that's missing, which can't happen for this kind, since it only
    // exists for a real file already on disk.
    if (this.current.kind === 'archive') return null;
    if (this.current.kind === 'findings') {
      setReportAccent(obsidianAccentColor());
      return writeOnce(dir, safeTitle, findingsToHtml(this.current.findings, this.current.title));
    }
    if (this.current.kind === 'docx') return null;
    if (this.current.kind === 'movie' || this.current.kind === 'evidence') return writeOnce(dir, safeTitle, this.current.html);
    if (this.current.kind === 'artifact') {
      const filePath = withExt(dir, safeTitle, 'html');
      await writeFile(filePath, this.current.thread.versions[this.current.index].html, 'utf8');
      return filePath;
    }
    // image/pdf with no absolutePath: fetch the already-resolved browser
    // src (works for blob:/app:// resource URLs the renderer can read)
    // and write the raw bytes — the one case genuinely worth a network
    // fetch here, since it's the only way to get real bytes back for a
    // resource this view was only ever handed a URL for.
    const res = await fetch(this.current.src);
    if (!res.ok) throw new Error(i18nT("The preview file returned HTTP {0}.", res.status));
    const buf = new Uint8Array(await res.arrayBuffer());
    const ext = this.current.kind === 'pdf' ? 'pdf' : imageExtensionFromBytes(buf);
    const filePath = withExt(dir, safeTitle, ext);
    await writeFile(filePath, buf);
    return filePath;
  }

  /** Plain markdown/text representation for kinds this preview can turn into a real .docx — distinct from writeExportCopy's per-kind file-writing, which writes .md/.csv/code-extension files, not .docx. */
  private markdownForExport(content: PreviewContent): string | null {
    if (content.kind === 'markdown') return content.markdown;
    if (content.kind === 'findings') return findingsToMarkdown(content.findings, this.findingsComparison, this.hadPreviousFindingsRound);
    if (content.kind === 'review') {
      return content.suggestions
        .map((item) => `## ${item.category}\n\n${item.reason}\n\n**Before**\n\n${item.original}\n\n**After**\n\n${item.replacement}`)
        .join('\n\n');
    }
    if (content.kind === 'code') return fencedCode(content.code, content.language);
    if (content.kind === 'artifact') return content.thread.versions[content.index]?.markdown ?? null;
    return null;
  }

  /**
   * Converts the current preview to a real .docx (via doc-tools.cjs's
   * docx-write subcommand — the same hand-rolled DOCX writer the agent
   * itself uses, see docTools.ts) and opens it in Marginalia's own DOCX
   * editor. This is "Edit in Marginalia," made reachable from a skill
   * result/findings report/review, not just from a .docx the agent already
   * created — the editor itself (docxEditorView.ts) doesn't change at all.
   */
  private async exportSvg(event: MouseEvent): Promise<void> {
    const content = this.current;
    if (!content || (content.kind !== 'html' && content.kind !== 'artifact')) return;
    const doc = this.bodyEl.querySelector('iframe')?.contentDocument;
    if (!doc) { new Notice(i18nT('Wait for the graphic preview to load.')); return; }
    await doc.fonts.ready;
    const gallery = content.kind === 'html' && content.title === 'Visual gallery';
    const galleryGraphic = this.galleryGraphic(doc);
    const graphics = (gallery ? (galleryGraphic ? [galleryGraphic] : []) : Array.from(doc.querySelectorAll<SVGSVGElement>('svg'))).filter(svg => {
      const bounds = svg.getBoundingClientRect(); return bounds.width > 0 && bounds.height > 0;
    });
    if (!graphics.length) { new Notice(gallery ? i18nT('This example has no SVG artwork. Use Export PNG.') : i18nT('This preview contains no SVG artwork. Use Export PNG for the full HTML layout.'), 8000); return; }
    const save = async (svg: SVGSVGElement, index: number) => {
      const button = this.exportSvgBtn;
      if (button?.disabled) return;
      if (button) { button.disabled = true; button.setText(i18nT('Exporting…')); }
      try {
        if (this.current !== content || !svg.isConnected) throw new Error(i18nT('The preview changed. Export from the current preview instead.'));
        const text = serializeVisualSvg(svg);
        const name = (gallery ? `visual-${svg.closest('section')?.id || 'gallery'}` : (content.title || 'graphic').replace(/\.(html?|svg)$/i, '') + (graphics.length > 1 ? `-${index + 1}` : '')) + '.svg';
        const saved = await saveEditorBytesAs(new TextEncoder().encode(text), name, i18nT('SVG vector image'), 'image/svg+xml', '.svg', false);
        if (saved) new Notice(i18nT("Exported {0}.", saved));
      } catch (error) { new Notice(i18nT("Could not export SVG: {0}", (error as Error).message), 10000); }
      finally { if (button) { button.disabled = false; button.setText(i18nT('Export SVG')); } }
    };
    if (graphics.length === 1) { await save(graphics[0], 0); return; }
    const menu = new Menu();
    graphics.forEach((svg, index) => {
      const bounds = svg.getBoundingClientRect();
      const title = svg.getAttribute('aria-label') || svg.querySelector('title')?.textContent || i18nT("Graphic {0}", index + 1);
      menu.addItem(item => item.setTitle(`${title} (${Math.round(bounds.width)} × ${Math.round(bounds.height)})`).onClick(() => void save(svg, index)));
    });
    menu.showAtMouseEvent(event);
  }

  private async exportPng(): Promise<void> {
    const content = this.current;
    if (!content || (content.kind !== 'html' && content.kind !== 'artifact')) return;
    const button = this.exportPngBtn;
    if (button?.disabled) return;
    if (button) { button.disabled = true; button.setText(i18nT('Exporting…')); }
    try {
      const galleryGraphic = this.galleryGraphic(this.bodyEl.querySelector('iframe')?.contentDocument ?? null);
      let dataUrl: string;
      if (galleryGraphic) {
        const svg = serializeVisualSvg(galleryGraphic);
        const bounds = galleryGraphic.getBoundingClientRect();
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(bounds.width); canvas.height = Math.ceil(bounds.height);
        const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
        try {
          const image = new Image(); image.src = url; await image.decode();
          const context = canvas.getContext('2d');
          if (!context) throw new Error(i18nT('Could not create the PNG canvas.'));
          context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          dataUrl = canvas.toDataURL('image/png');
        } finally { URL.revokeObjectURL(url); }
      } else {
        const source = content.kind === 'html' ? content.html : content.thread.versions[content.index].html;
        const baseHref = content.kind === 'html' ? content.baseHref : undefined;
        const selectedId = this.gallerySection(this.bodyEl.querySelector('iframe')?.contentDocument ?? null)?.id;
        dataUrl = await renderHtmlVisualPng(`${this.themeBaseStyle()}\n${source}`, baseHref, selectedId ? `#${CSS.escape(selectedId)}` : undefined);
      }
      const binary = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
      const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
      const name = (content.kind === 'html' && content.title === 'Visual gallery'
        ? `visual-${this.gallerySection(this.bodyEl.querySelector('iframe')?.contentDocument ?? null)?.id || 'gallery'}`
        : (content.title || 'graphic').replace(/\.(html?|svg)$/i, '')) + '.png';
      const saved = await saveEditorBytesAs(bytes, name, i18nT('PNG image'), 'image/png', '.png', false);
      if (saved) new Notice(i18nT("Exported {0}. Insert it with Add visual in your draft.", saved));
    } catch (error) { new Notice(i18nT("Could not export PNG: {0}", (error as Error).message), 10000); }
    finally { if (button) { button.disabled = false; button.setText(i18nT('Export PNG')); } }
  }

  /** The gallery has many charts; export the selected chart as it looks now. */
  private galleryGraphic(doc: Document | null): SVGSVGElement | null {
    return this.gallerySection(doc)?.querySelector<SVGSVGElement>('svg') ?? null;
  }

  private gallerySection(doc: Document | null): Element | null {
    if (this.current?.kind !== 'html' || this.current.title !== 'Visual gallery' || !doc) return null;
    const id = decodeURIComponent(doc.location.hash.slice(1));
    return (id && doc.getElementById(id)) || doc.querySelector('#gallery > section');
  }

  private async saveAsDocx(chooseLocation = false): Promise<void> {
    if (!this.current) return;
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) {
      new Notice(this.actionText('desktopOnly'));
      return;
    }
    const vaultBasePath = adapter.getBasePath();

    const markdown = this.markdownForExport(this.current);
    if (!markdown || !markdown.trim()) {
      new Notice(this.documentText('nothingToExport'));
      return;
    }
    const dir = path.join(vaultBasePath, MARGINALIA_FOLDERS.exports);
    await mkdir(dir, { recursive: true });
    if (!this.plugin) {
      new Notice(this.documentText('toolsNotReady'));
      return;
    }

    const safeTitle = (this.current.title || 'preview').replace(/[^A-Za-z0-9._-]/g, '_');
    const outputPath = withExt(dir, safeTitle, 'docx');

    new Notice(this.documentText('creating'));
    try {
      // Same Node.js the editors use. Obsidian is built with Electron's
      // RunAsNode fuse off, so its own binary with ELECTRON_RUN_AS_NODE
      // starts another copy of the app instead of running the script.
      const made = await runDocToolsForPlugin<{ templateUsed?: string; templateSkipped?: string } | undefined>(this.plugin, 'docx-write', { outputPath, markdown, vaultPath: vaultBasePath });
      if (made?.templateUsed) new Notice(this.documentText('templateUsed', path.basename(made.templateUsed)));
      else if (made?.templateSkipped) new Notice(i18nT(made.templateSkipped), 8000);
    } catch (err) {
      new Notice(this.documentText('createFailed', (err as Error).message));
      return;
    }

    if (chooseLocation) {
      try {
        const name = await saveEditorBytesAs(await readFile(outputPath), path.basename(outputPath), i18nT('Word document'),
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.docx');
        if (name) new Notice(this.documentText('savedAs', name));
      } catch (error) { new Notice(this.documentText('copyFailed', (error as Error).message), 8000); }
      return;
    }
    if (this.current?.kind === 'artifact') this.current.onEvent?.({ action: 'exported', type: this.current.thread.versions[this.current.index].built.type, format: 'docx' });
    const relativePath = path.relative(vaultBasePath, outputPath).split(path.sep).join('/');
    const file = await this.waitForVaultFile(relativePath);
    if (!file) {
      new Notice(this.documentText('indexedLater', relativePath));
      return;
    }
    const leaf = await openFileInWorkArea(this.app, file);
    (leaf?.view as unknown as { startEditing?: () => void })?.startEditing?.();
    new Notice(this.documentText('savedOpened', relativePath));
  }

  /** Files that go with an email as an attachment rather than as its text. */
  private attachmentPathFor(content: PreviewContent): string | null {
    const filePath = 'absolutePath' in content ? content.absolutePath : undefined;
    return filePath && ATTACHABLE_KINDS.has(content.kind) ? filePath : null;
  }

  /**
   * An unsent .eml that opens in Outlook (or the default mail app) as a new
   * message: formatted text, never Markdown symbols, and the previewed
   * Word, Excel, PowerPoint, PDF, image or archive file attached.
   */
  private async createEmailDraft(): Promise<void> {
    const content = this.current;
    if (!content) return;
    const attachmentPath = this.attachmentPathFor(content);
    const markdown = content.kind === 'email' ? null : this.markdownForExport(content);
    const body = content.kind === 'email'
      ? plainTextToEmail(content.email.body)
      : markdown?.trim() ? markdownToEmail(markdown) : plainTextToEmail('');
    if (!attachmentPath && !body.text.trim()) return;
    const subject = (content.kind === 'email' ? content.email.subject : content.title).replace(/[\r\n]+/g, ' ');
    // No file to attach: open it straight in the person's email app (any page: a roll-up, a report up, a close-out).
    if (!attachmentPath) {
      this.openMailDraft({ to: this.mailRecipient(content), subject, body: body.text, html: body.html });
      return;
    }
    const button = this.emailDraftBtn;
    if (button) button.disabled = true;
    try {
      const attachments = [];
      if (attachmentPath) {
        const bytes = await readFile(attachmentPath);
        if (bytes.byteLength > OUTLOOK_ATTACHMENT_LIMIT_BYTES) {
          new Notice(i18nT("{0} is {1} MB, over Outlook's usual 20 MB limit. Share a link to it instead.", path.basename(attachmentPath), Math.round(bytes.byteLength / 1048576)), 10000);
          return;
        }
        attachments.push({ name: path.basename(attachmentPath), mime: attachmentType(attachmentPath), bytes });
      }
      const draft = draftEml(subject, body, attachments, undefined, { to: this.mailRecipient(content) });
      // Open the unsent draft in the person's email app; save it only when no app takes it.
      const fileName = `${(subject || i18nT('Draft')).replace(/[^\p{L}\p{N} ._-]+/gu, '').trim().slice(0, 60) || i18nT('Draft')}.eml`;
      const temp = path.join(await mkdtemp(path.join(os.tmpdir(), 'marginalia-draft-')), fileName);
      await writeFile(temp, draft, 'utf8');
      if (!(await shell.openPath(temp))) {
        new Notice(i18nT("Opened in your email app{0}. Nothing is sent until you press Send.", attachments.length ? i18nT(" with {0} attached", attachments[0].name) : ''), 6000);
        return;
      }
      const name = await saveEditorBytesAs(Buffer.from(draft, 'utf8'), `${path.parse(subject).name.replace(/[^A-Za-z0-9._-]/g, '_') || i18nT('Email draft')}.eml`, i18nT('Email draft'), 'message/rfc822', '.eml');
      if (name) new Notice(i18nT("Saved email draft as {0}{1}. Add recipients in your mail app.", name, attachments.length ? i18nT(" with {0} attached", attachments[0].name) : ''));
    } catch (error) { new Notice(i18nT("Could not save the email draft: {0}", (error as Error).message), 8000); }
    finally { if (button) button.disabled = false; }
  }

  private async saveCurrent(): Promise<void> {
    if (!this.current) return;
    if (this.current.kind === 'table') {
      await this.saveTableAsXlsx([{ name: i18nT('Table'), rows: this.current.rows }], this.current.title);
      return;
    }
    if (this.current.kind === 'spreadsheet') {
      if (this.current.absolutePath?.toLowerCase().endsWith('.xlsx')) {
        await this.saveNativeCopy(this.current.absolutePath, this.current.title, i18nT('Excel workbook'),
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.xlsx');
      } else {
        await this.saveTableAsXlsx(this.current.sheets, this.current.title);
      }
      return;
    }
    if (this.current.kind === 'docx') {
      await this.saveNativeCopy(this.current.absolutePath, this.current.title, i18nT('Microsoft Word document'),
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.docx');
      return;
    }
    if (this.current.kind === 'powerpoint') {
      await this.saveNativeCopy(this.current.absolutePath, this.current.title, i18nT('Microsoft PowerPoint presentation'),
        'application/vnd.openxmlformats-officedocument.presentationml.presentation', '.pptx');
      return;
    }
    const markdown = this.markdownForExport(this.current);
    if (DOCX_EXPORTABLE_KINDS.has(this.current.kind) && markdown?.trim()) {
      const menu = new Menu();
      for (const choice of markdownExportChoices(markdown)) menu.addItem(item => item.setTitle(i18nT(choice.label)).onClick(() => void this.saveMarkdownAs(markdown, choice.format)));
      menu.addSeparator();
      menu.addItem(item => item.setTitle(i18nT('Open in email')).onClick(() => void this.createEmailDraft()));
      menu.showAtPosition({ x: this.saveAsDocxBtn.getBoundingClientRect().left, y: this.saveAsDocxBtn.getBoundingClientRect().bottom });
      return;
    }
    const knownPath = 'absolutePath' in this.current ? this.current.absolutePath : undefined;
    if (knownPath) {
      const ext = path.extname(knownPath) || '.txt';
      await this.saveNativeCopy(knownPath, this.current.title, `${ext.slice(1).toUpperCase()} file`, 'application/octet-stream', ext);
      return;
    }
    await this.saveAsDocx(true);
  }

  private async saveMarkdownAs(markdown: string, format: MarkdownExportFormat): Promise<void> {
    if (!this.plugin) { new Notice(i18nT('Document tools are not ready yet.')); return; }
    const temp = await mkdtemp(path.join(os.tmpdir(), 'marginalia-export-'));
    try {
      const output = await saveResponseDeliverable(temp, format, markdown, async (command, args) => {
        const result = await runDocToolsForPlugin<{warnings?: string[]} | undefined>(this.plugin!, command, args);
        if (result?.warnings?.length) new Notice(i18nT(result.warnings.join('\n')), 10000);
        return result;
      });
      const title = (this.current?.title || i18nT('Export')).replace(/[^\p{L}\p{N} ._-]/gu, '_').replace(/\.(md|markdown)$/i, '');
      const saved = await saveEditorBytesAs(await readFile(output), `${title}.${format}`, format.toUpperCase(), MARKDOWN_EXPORT_TYPES[format], `.${format}`);
      if (saved) new Notice(i18nT("Saved {0}", saved));
    } catch (error) { new Notice(i18nT("Could not export: {0}", (error as Error).message), 8000); }
    finally { await rm(temp, {recursive:true, force:true}); }
  }

  private async saveNativeCopy(sourcePath: string, title: string, description: string, mime: string, extension: string): Promise<void> {
    const baseName = path.parse(title || path.basename(sourcePath)).name.replace(/[^A-Za-z0-9._-]/g, '_') || 'artifact';
    try {
      const bytes = await readFile(sourcePath);
      const name = await saveEditorBytesAs(bytes, `${baseName}${extension}`, description, mime, extension);
      if (name) new Notice(i18nT("Saved copy as {0}", name));
    } catch (err) {
      new Notice(i18nT("Could not save the copy: {0}", (err as Error).message), 8000);
    }
  }

  private async saveTableAsXlsx(sheets: { name: string; rows: string[][] }[], title: string): Promise<void> {
    const baseName = path.parse(title || 'table').name.replace(/[^A-Za-z0-9._-]/g, '_') || 'table';
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) return;
    if (!this.plugin) {
      new Notice(i18nT('Document tools are not ready yet — try reloading the plugin.'));
      return;
    }
    const workDir = await mkdtemp(path.join(os.tmpdir(), 'marginalia-xlsx-export-'));
    const outputPath = path.join(workDir, 'table.xlsx');
    try {
      await runDocToolsForPlugin(this.plugin, 'xlsx-write', { outputPath, sheets });
      const name = await saveEditorBytesAs(await readFile(outputPath), `${baseName}.xlsx`, i18nT('Excel workbook'),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.xlsx');
      if (name) new Notice(i18nT("Saved Excel workbook as {0}", name));
    } catch (err) {
      new Notice(i18nT("Could not save the Excel workbook: {0}", (err as Error).message), 8000);
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  }

  /** Obsidian's vault index updates from a real filesystem write via its own watcher, not synchronously with that write — this is a real race (confirmed by this codebase's other direct-fs-write call sites never assuming otherwise), not a hypothetical one, so it's polled briefly rather than assumed present on the next line. */
  private async waitForVaultFile(relativePath: string, tries = 10, delayMs = 150): Promise<TFile | null> {
    for (let i = 0; i < tries; i++) {
      const found = this.app.vault.getAbstractFileByPath(relativePath);
      if (found instanceof TFile) return found;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    return null;
  }

  private render(): void {
    if (!this.current) {
      this.setActionsAvailable(false);
      return;
    }
    this.setActionsAvailable(true);
    this.disposeMovie();
    this.reviewGeneration++;
    this.reviewPending = Promise.resolve(this.reviewCleanup?.());
    this.reviewCleanup = null;
    this.bodyEl.empty();
    this.bodyEl.removeClass('is-document');
    this.bodyEl.removeClass('is-movie');
    this.bodyEl.removeClass('is-image');
    this.movieExportBtn?.toggleClass('is-hidden', this.current.kind !== 'movie');
    const editableDoc = this.current.kind === 'docx' || this.current.kind === 'spreadsheet' || this.current.kind === 'powerpoint' ? this.current : null;
    const outsideFile = Boolean(editableDoc && !editableDoc.vaultPath && editableDoc.absolutePath);
    this.primaryBtn?.toggleClass('is-hidden', !(editableDoc && (editableDoc.vaultPath || outsideFile)));
    // Files outside the vault are edited as a working copy; the original changes only on Save back.
    this.primaryBtn?.setText(outsideFile ? i18nT('Edit a copy in Marginalia') : i18nT('Edit in Marginalia'));
    if (outsideFile) this.primaryBtn?.setAttr('title', i18nT('Copies this file into Marginalia/Outside files and opens the copy. Your original is not changed until you choose Save back to original.'));
    else this.primaryBtn?.removeAttribute('title');
    const hasKnownPath = 'absolutePath' in this.current && Boolean(this.current.absolutePath);
    const artifact = this.current.kind === 'artifact' ? this.current : null;
    if (this.versionNavEl) {
      const count = artifact?.thread.versions.length ?? 0;
      this.versionNavEl.toggleClass('is-hidden', count < 2);
      if (artifact && count > 1) {
        this.versionLabelEl.setText(i18nT("Version {0} of {1}", artifact.index + 1, count));
        this.versionBackBtn.disabled = artifact.index === 0;
        this.versionForwardBtn.disabled = artifact.index === count - 1;
      }
    }
    if (artifact && this.downloadLabel) {
      const version = artifact.thread.versions[artifact.index];
      const kept = Boolean(artifact.thread.keptPath);
      const current = kept && artifact.thread.keptHash === version.hash;
      const label = current ? i18nT('Reveal in folder') : kept ? i18nT('Update kept copy') : i18nT('Keep');
      setIcon(this.downloadIcon, current ? 'folder-open' : 'bookmark-plus');
      this.downloadLabel.setText(i18nT(label));
      this.downloadBtn.setAttr('aria-label', i18nT(label));
      this.downloadBtn.setAttr('title', current ? artifact.thread.keptPath ?? '' : i18nT('Save this page to Marginalia Exports'));
    } else if (this.downloadLabel) {
      setIcon(this.downloadIcon, hasKnownPath ? 'folder-open' : 'folder-down');
      const label = hasKnownPath ? i18nT('Reveal in folder') : i18nT('Save to Marginalia Exports');
      this.downloadLabel.setText(i18nT(label));
      this.downloadBtn.setAttr('aria-label', i18nT(label));
      if (hasKnownPath && 'absolutePath' in this.current && this.current.absolutePath) {
        this.downloadBtn.setAttr('title', i18nT(this.current.absolutePath));
      } else {
        this.downloadBtn.removeAttribute('title');
      }
    }
    this.exportPngBtn?.toggleClass('is-hidden', this.current.kind !== 'html' && this.current.kind !== 'artifact');
    this.exportSvgBtn?.toggleClass('is-hidden', this.current.kind !== 'html' && this.current.kind !== 'artifact');
    const canSave = hasKnownPath || this.current.kind === 'table' || this.current.kind === 'spreadsheet' || DOCX_EXPORTABLE_KINDS.has(this.current.kind);
    const draftBody = this.current.kind === 'email' ? this.current.email.body : this.markdownForExport(this.current);
    this.copyContentBtn?.toggleClass('is-hidden', !draftBody?.trim());
    this.emailDraftBtn?.toggleClass('is-hidden', !draftBody?.trim() && !this.attachmentPathFor(this.current));
    this.openNativeBtn?.toggleClass('is-hidden', !hasKnownPath);
    const wordNote = this.wordNotePaths();
    this.openWordBtn?.toggleClass('is-hidden', !wordNote);
    this.bringBackWordBtn?.toggleClass('is-hidden', !wordNote || !existsSync(wordDraftStatePath(wordNote.source, wordNote.states)));
    if (this.saveAsDocxBtn) this.saveAsDocxBtn.disabled = !hasKnownPath && this.current.kind !== 'table' && this.current.kind !== 'spreadsheet' && !draftBody?.trim();
    this.saveAsDocxBtn?.toggleClass('is-hidden', !canSave);
    if (this.saveAsDocxLabel) {
      const icon = this.current.kind === 'table' || this.current.kind === 'spreadsheet'
        ? 'file-spreadsheet'
        : this.current.kind === 'powerpoint'
          ? 'presentation'
          : 'file-text';
      setIcon(this.saveAsDocxIcon, icon);
      const label = this.current.kind === 'docx'
        ? i18nT('Save as Word (.docx)...')
        : this.current.kind === 'table' || this.current.kind === 'spreadsheet'
          ? i18nT('Save as Excel (.xlsx)...')
          : this.current.kind === 'powerpoint'
            ? i18nT('Save as PowerPoint (.pptx)...')
            : i18nT('Save as...');
      this.saveAsDocxLabel.setText(i18nT(label));
      this.saveAsDocxBtn.setAttr('aria-label', i18nT(label));
    }

    if (this.current.kind === 'movie') {
      this.renderMovie(this.current);
      return;
    }

    if (this.current.kind === 'evidence') {
      this.renderEvidence(this.current);
      return;
    }

    if (this.current.kind === 'image') {
      this.bodyEl.addClass('is-image');
      const img = this.bodyEl.createEl('img', { cls: 'marginalia-preview-image' });
      const status = this.bodyEl.createDiv({ cls: 'marginalia-preview-image-status', text: i18nT('Loading image…'), attr: { role: 'status' } });
      img.onload = () => status.setText(i18nT('Image loaded in Preview.'));
      img.onerror = () => status.setText(i18nT('Preview could not load this image. Use Open in default app to view the saved file.'));
      img.alt = this.current.title;
      img.src = this.current.src;
      return;
    }

    if (this.current.kind === 'pdf') {
      // No sandbox restriction — this is Chromium's own built-in PDF.js
      // viewer rendering a PDF, not arbitrary page script execution.
      const iframe = this.bodyEl.createEl('iframe', { cls: 'marginalia-preview-iframe' });
      iframe.src = this.current.src;
      return;
    }

    if (this.current.kind === 'docx') {
      this.bodyEl.addClass('is-document');
      const wrap = this.bodyEl.createDiv({ cls: 'marginalia-preview-document is-docx' });
      if (this.current.warnings.length > 0) {
        wrap.createDiv({ cls: 'marginalia-docx-preview-note', text: i18nTn(this.current.warnings.length, "{0} formatting detail may look different here. The saved Word file is unchanged.", "{0} formatting details may look different here. The saved Word file is unchanged.", this.current.warnings.length, '') });
      }
      const iframe = wrap.createEl('iframe', { cls: 'marginalia-docx-preview-frame' });
      iframe.setAttr('sandbox', 'allow-same-origin');
      iframe.srcdoc = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">${this.themeBaseStyle()}<style>body{margin:0}.docx-preview{max-width:760px;margin:0 auto;padding:42px 48px;font:16px/1.55 system-ui,sans-serif}.docx-preview img{max-width:100%;height:auto}.docx-preview table{width:100%;border-collapse:collapse}.docx-preview td,.docx-preview th{border:1px solid currentColor;padding:6px 9px;text-align:left}</style><main class="docx-preview">${this.current.html}</main>`;
      return;
    }

    if (this.current.kind === 'email') {
      this.bodyEl.addClass('is-document');
      const doc = this.bodyEl.createDiv({ cls: 'marginalia-preview-document marginalia-email-preview' });
      const email = this.current.email;
      doc.createEl('h1', { text: i18nT(email.subject) });
      for (const warning of email.warnings ?? []) doc.createEl('p', { cls: 'marginalia-docx-preview-note', text: i18nT(warning) });
      const headers = doc.createEl('dl', { cls: 'marginalia-email-headers' });
      for (const [label, value] of [[i18nT('From'), email.from], ['To', email.to], ['Cc', email.cc], [i18nT('Date'), email.date]]) {
        if (!value && label === 'Cc') continue;
        headers.createEl('dt', { text: i18nT(label) });
        headers.createEl('dd', { text: value || i18nT('Not provided') });
      }
      doc.createDiv({ cls: 'marginalia-email-body', text: email.body.trim() ? i18nT(email.body) : i18nT('No message text.') });
      if (email.attachments.length) {
        const details = doc.createEl('details', { cls: 'marginalia-email-details' });
        details.createEl('summary', { text: i18nT("Attachments ({0})", email.attachments.length) });
        details.createEl('p', { text: i18nT('Names only. Attachment contents are not shown here.') });
        const list = details.createEl('ul');
        for (const attachment of email.attachments) list.createEl('li', { text: `${attachment.name} · ${attachment.mimeType}` });
      }
      if (this.current.source) {
        const source = doc.createEl('details', { cls: 'marginalia-email-details' });
        source.createEl('summary', { text: this.current.sourceLabel ?? i18nT('Show source') });
        source.createEl('pre', { text: i18nT(this.current.source) });
      }
      return;
    }

    if (this.current.kind === 'markdown') {
      this.bodyEl.addClass('is-document');
      const doc = this.bodyEl.createDiv({ cls: 'marginalia-preview-document marginalia-rendered-markdown markdown-rendered' });
      const markdown = this.current.markdown;
      void MarkdownRenderer.render(this.app, markdown, doc, '', this).then(() => {
        verifyRenderedContent(doc, markdown, 'markdown preview');
      });
      return;
    }

    if (this.current.kind === 'code') {
      this.bodyEl.addClass('is-document');
      const doc = this.bodyEl.createDiv({ cls: 'marginalia-preview-document marginalia-rendered-markdown markdown-rendered is-code' });
      const code = fencedCode(this.current.code, this.current.language);
      void MarkdownRenderer.render(this.app, code, doc, '', this).then(() => {
        verifyRenderedContent(doc, code, 'code preview');
      });
      return;
    }

    if (this.current.kind === 'table') {
      this.bodyEl.addClass('is-document');
      const doc = this.bodyEl.createDiv({ cls: 'marginalia-preview-document is-table' });
      renderTable(doc, this.current.rows);
      wrapRenderedTables(doc);
      return;
    }

    if (this.current.kind === 'spreadsheet') {
      this.bodyEl.addClass('is-document');
      this.renderSpreadsheet(this.current.sheets);
      return;
    }

    if (this.current.kind === 'powerpoint') {
      this.bodyEl.addClass('is-document');
      const deck = this.bodyEl.createDiv({ cls: 'marginalia-preview-presentation' });
      for (const slide of this.current.slides) {
        const slideEl = deck.createDiv({ cls: 'marginalia-preview-slide' });
        slideEl.createDiv({ cls: 'marginalia-preview-slide-number', text: i18nT("Slide {0}", slide.index) });
        slideEl.createDiv({ cls: 'marginalia-preview-slide-text', text: slide.text || i18nT('(No text on this slide)') });
        if (slide.notes) slideEl.createDiv({ cls: 'marginalia-preview-slide-notes', text: i18nT("Notes: {0}", slide.notes) });
      }
      return;
    }

    if (this.current.kind === 'archive') {
      this.bodyEl.addClass('is-document');
      this.renderArchive(this.current.entries);
      return;
    }

    if (this.current.kind === 'findings') {
      this.bodyEl.addClass('is-document');
      this.renderFindings(this.current.findings);
      return;
    }

    if (this.current.kind === 'review') {
      this.bodyEl.addClass('is-document');
      this.renderReview(this.current.suggestions, this.current.documentPath);
      return;
    }

    // Originally shipped WITHOUT allow-scripts as the cautious default —
    // reversed after a real test: a D3 chart draws entirely via JS, so a
    // script-less sandbox rendered a blank page with nothing visible at
    // all, defeating the actual advertised use case (animated D3 charts).
    // This content is the user's own agent's own local output (something
    // they explicitly asked the agent to build), not arbitrary third-party
    // content from the web, so allow-scripts here is a considered
    // trade-off, not an oversight. allow-same-origin stays so relative
    // resource references inside the srcdoc still resolve.
    const iframe = this.bodyEl.createEl('iframe', { cls: 'marginalia-preview-iframe' });
    // Every forum page, however it was opened (fresh, or a saved snapshot reopened later).
    if (this.current.kind === 'html' && (this.current.forum || isForumPage(this.current.html))) {
      iframe.setAttr('sandbox', 'allow-same-origin allow-downloads');
      const vaultBase = this.app.vault.adapter instanceof FileSystemAdapter ? this.app.vault.adapter.getBasePath() : '';
      iframe.addEventListener('load', () => {
        if (!iframe.contentDocument) return;
        wireForumLinks(iframe.contentDocument, {
          openUrl: (url) => void shell.openExternal(url),
          openVaultFile: (relative) => { if (vaultBase) this.openInChat(path.join(vaultBase, relative)); },
        });
      });
      iframe.srcdoc = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">${this.current.html}`;
      return;
    }
    // A report shown before it is saved resolves its relative source links
    // as if it already sat where Keep will put it (linkBase).
    const reportPath = this.current.absolutePath ?? (this.current.kind === 'html' ? this.current.linkBase : undefined);
    let html = this.current.kind === 'artifact' ? this.current.thread.versions[this.current.index].html : this.current.html;
    // A knowledge-work suite template opened here takes the house look
    // (font, surfaces, readable accent); the file itself is unchanged.
    if (this.current.kind === 'html' && (isSuiteTemplatePath(this.current.absolutePath) || (html.includes('review-workbench/1') && html.includes('id="case-data"')))) html = themeSuiteTemplate(html, obsidianAccentColor()) ?? html;
    html = connectableReviewWorkbenchHtml(html);
    const baseHref = this.current.kind === 'html' ? this.current.baseHref : undefined;
    const pageTitle = this.current.kind === 'artifact' ? this.current.title : undefined;
    // d3 is injected as a global before the page's own markup, so a chart works offline even if its HTML
    // has no <script> for it; a page's own vendor/, .js.txt or CDN d3 tag is dropped. The theme base style
    // goes first so the page's own colours still win. Scripts, styles and fonts never load from the network.
    const page =
      `${this.themeBaseStyle()}\n` +
      `${baseHref ? `<base href="${escapeHtmlAttribute(baseHref)}">\n` : ''}` +
      `<script>${D3_V7_SOURCE.replace(/<\/script/gi, '<\\/script')}</script>\n` +
      makeStandaloneHtml(html, '').html;
    // Obsidian access only for pages whose every script Marginalia wrote (services/framePolicy.ts).
    const verdict = judgePage(page, this.knownScripts());
    if (verdict.trusted) {
      iframe.setAttr('sandbox', 'allow-same-origin allow-scripts');
      iframe.addEventListener('load', () => {
        if (!iframe.contentDocument) return;
        wireReportLinks(iframe.contentDocument, reportPath, (file) => this.openInChat(file), (url) => {
          void shell.openExternal(url).catch(error => new Notice(i18nT("Could not open that link: {0}", (error as Error).message)));
        }, (file) => {
          void openPathSafely(file).then((error) => { if (error) new Notice(i18nT("Could not open {0}: {1}", path.basename(file), error), 8000); });
        });
        wireInPageAnchors(iframe.contentDocument);
        const generation = this.reviewGeneration;
        // The review workbench (several reviewers, merging, ledgers) is a Pro feature in the free edition.
        if (!hasProFeature('doc_review_multi')) void this.reviewPending.then(() => { if (iframe.contentWindow && '__reviewWorkbench' in iframe.contentWindow) { if (this.plugin) offerUpgrade(this.plugin, 'doc_review_multi'); else new Notice(proFeatureHint('doc_review_multi'), 10000); } });
        else void this.reviewPending.then(() => iframe.contentDocument ? wireReviewWorkbench(iframe.contentDocument, this.app, reportPath) : null).then(cleanup => { if (generation !== this.reviewGeneration) void cleanup?.(); else this.reviewCleanup = cleanup; }).catch(error => new Notice(i18nT("Could not connect the review workbench: {0}", (error as Error).message), 8000));
        wireMailLinks(iframe.contentDocument, (d) => this.openMailDraft(d));
        // A knowledge-work page's own rows and drafts: Done, Move date, Hand off, Add to my list, Copy. Written by Marginalia, not an agent.
        if (pageTitle !== undefined) this.wireRowActions(iframe.contentDocument, pageTitle);
      });
      iframe.srcdoc = `<meta http-equiv="Content-Security-Policy" content="${trustedPagePolicy(verdict.hashes)}">\n${page}`;
      return;
    }
    // Isolated: the page's own scripts run, but it cannot reach Obsidian; links come back as messages.
    iframe.setAttr('sandbox', 'allow-scripts');
    iframe.setAttr('data-marginalia-isolated', verdict.reason);
    this.isolatedFrame = { frame: iframe, reportPath };
    if (/review-workbench\/1/.test(html)) new Notice(i18nT("This review page opened in safe mode because {0}, so its document controls are off. Rebuild the workbench to connect them again.", verdict.reason), 12000);
    iframe.srcdoc = `<meta http-equiv="Content-Security-Policy" content="${isolatedPagePolicy()}">\n<script>${FRAME_BRIDGE_SCRIPT}</script>\n${page}`;
  }

  /** Marginalia's own page scripts, by hash: the report renderer's, the theme sync, and the suite's templates. */
  private knownScripts(): Set<string> {
    if (MarginaliaPreviewView.scriptHashes) return MarginaliaPreviewView.scriptHashes;
    const scripts = [...trustedReportScripts(), themeSyncScript(), ''];
    const adapter = this.app.vault.adapter;
    const pluginDir = adapter instanceof FileSystemAdapter ? path.join(adapter.getBasePath(), this.plugin?.manifest.dir ?? '.obsidian/plugins/marginalia') : '';
    const suite = pluginDir ? path.join(pluginDir, 'knowledge-work-suite') : '';
    try {
      for (const plugin of suite && existsSync(suite) ? readdirSync(suite) : []) {
        const templates = path.join(suite, plugin, 'templates');
        if (!existsSync(templates)) continue;
        const vendor = path.join(templates, 'vendor', 'd3.v7.min.js');
        // build_workbench.py inlines vendor d3 as "<script>\n" + d3 + "\n</script>".
        if (existsSync(vendor)) scripts.push(`\n${readFileSync(vendor, 'utf8').replace(/^\uFEFF/, '').replace(/<\/script/g, '<\\/script')}\n`);
        for (const name of readdirSync(templates).filter((n) => /\.html?$/i.test(n))) {
          const template = readFileSync(path.join(templates, name), 'utf8');
          // A built workbench carries its schema in the data, which is what makes the preview patch it; the empty template doesn't.
          for (const variant of [template, connectableReviewWorkbenchHtml(`${template}<!-- review-workbench/1 -->`)]) {
            const doc = new DOMParser().parseFromString(variant, 'text/html');
            for (const script of Array.from(doc.querySelectorAll('script:not([src])'))) scripts.push(script.textContent ?? '');
          }
        }
      }
    } catch (error) { console.warn('[Marginalia] Could not read the suite templates for the preview', error); }
    MarginaliaPreviewView.scriptHashes = knownScriptHashes(scripts);
    return MarginaliaPreviewView.scriptHashes;
  }

  /** A link clicked in the isolated page: only right after a real click, and only links, files and mail drafts. */
  private onIsolatedFrameMessage(event: MessageEvent): void {
    const current = this.isolatedFrame;
    if (!current || event.source !== current.frame.contentWindow) return;
    const href = frameLinkRequest(event.data);
    if (href === null) return;
    // A page can post messages whenever it likes; act only during the person's own click.
    if (!(navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation?.isActive) return;
    const draft = parseMailto(href);
    if (draft) { this.openMailDraft(draft); return; }
    const link = parseLink(href);
    if (link?.kind === 'external') {
      if (/^https?:\/\//i.test(link.href)) void shell.openExternal(link.href).catch(error => new Notice(i18nT("Could not open that link: {0}", (error as Error).message)));
      return;
    }
    const file = reportLinkPath(href, current.reportPath);
    if (file) this.openInChat(file);
  }

  private wireRowActions(doc: Document, page: string): void {
    if (!doc.querySelector('[data-kw], [data-kw-draft], [data-kw-do], a[data-kw-open]')) return;
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) return;
    wirePageActions(doc, createObligationHost({
      file: path.join(adapter.getBasePath(), OBLIGATIONS_FILE),
      page,
      copy: (text) => navigator.clipboard.writeText(text),
      openMail: (to, subject, body) => this.openMailDraft({ to, subject, body }),
      saveIdentity: async (emails) => { const plugin = this.plugin; if (!plugin) return i18nT('This view cannot save that; answer in chat.'); const id = await plugin.saveOwnerIdentity({ ...(plugin.ownerIdentity ?? {}), emails, confirmed: true, at: new Date().toISOString() }); return id ? i18nT("Saved: {0}. Pages use these from now on.", id.emails.join(', ')) : i18nT('Those did not look like email addresses; nothing saved.'); },
      // Every open goes to the system's default app; no app is named here.
      holdTime: (row) => void (async () => {
        const file = path.join(await mkdtemp(path.join(os.tmpdir(), 'marginalia-hold-')), i18nT('Hold time.ics'));
        await writeFile(file, holdTimeIcs({ title: row.t, who: row.o, due: row.d, page, on: row.p }), 'utf8');
        const error = await shell.openPath(file);
        new Notice(error ? i18nT("Could not open your calendar app: {0}", error) : i18nT('Opened in your calendar app. Nothing is booked until you save it there.'), error ? 8000 : 6000);
      })().catch((err: Error) => new Notice(i18nT("Could not make the calendar hold: {0}", err.message), 8000)),
      openLink: (href) => {
        if (/^obsidian:\/\//i.test(href)) { void shell.openExternal(href).catch((err: Error) => new Notice(i18nT("Could not open that note: {0}", err.message), 8000)); return; }
        if (/^file:\/\//i.test(href)) { const f = fileURLToPath(href); void openPathSafely(f).then((error) => { if (error) new Notice(i18nT("Could not open {0}: {1}", path.basename(f), error), 8000); }); return; }
        if (/^https?:\/\//i.test(href)) { void shell.openExternal(href).catch((err: Error) => new Notice(i18nT("Could not open that link: {0}", err.message), 8000)); return; }
        const file = path.isAbsolute(href) ? href : path.join(adapter.getBasePath(), href);
        void openPathSafely(file).then((error) => { if (error) new Notice(i18nT("Could not open {0}: {1}", path.basename(file), error), 8000); });
      },
      ask: (prompt) => void (async () => {
        let leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA)[0];
        if (!leaf) { leaf = this.app.workspace.getLeaf('split'); await leaf.setViewState({ type: VIEW_TYPE_MARGINALIA, active: true }); }
        void this.app.workspace.revealLeaf(leaf);
        (leaf.view as MarginaliaView).prefillComposer(prompt);
      })(),
    }));
  }

  private wordNotePaths(): { source: string; states: string; drafts: string; vault: string; file: TFile } | null {
    const content = this.current;
    const adapter = this.app.vault.adapter;
    if (content?.kind !== 'markdown' || !content.absolutePath || !(adapter instanceof FileSystemAdapter)) return null;
    const vault = adapter.getBasePath();
    const source = path.resolve(content.absolutePath);
    const relative = path.relative(vault, source);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative) || path.extname(relative).toLowerCase() !== '.md') return null;
    const file = this.app.vault.getAbstractFileByPath(relative.split(path.sep).join('/'));
    if (!(file instanceof TFile)) return null;
    return {
      source, file, vault,
      states: path.join(vault, this.app.vault.configDir, 'plugins', this.plugin?.manifest.id ?? 'marginalia', 'word-roundtrip'),
      drafts: path.join(vault, i18nT('Marginalia'), i18nT('Word drafts')),
    };
  }

  private async openNoteInWord(): Promise<void> {
    const note = this.wordNotePaths();
    if (!note || !this.openWordBtn) return;
    this.openWordBtn.disabled = true;
    try {
      const draft = await openWordDraft(note.source, note.states, note.drafts, note.vault);
      this.render();
      const error = await shell.openPath(draft.wordPath);
      new Notice(error ? i18nT("Could not open the Word copy: {0}", error) : i18nT('Opened a Word copy. Your note is unchanged until you bring edits back and choose which to save.'), error ? 8000 : 6000);
    } catch (error) { new Notice(i18nT("Could not open a Word copy: {0}", (error as Error).message), 8000); }
    finally { this.openWordBtn.disabled = false; }
  }

  private async bringBackFromWord(): Promise<void> {
    const note = this.wordNotePaths();
    if (!note || !this.bringBackWordBtn) return;
    this.bringBackWordBtn.disabled = true;
    try {
      const review = await prepareWordImport(note.source, note.states, note.drafts);
      if (!review.proposals.length) { new Notice(i18nT('No Word edits to bring back. Your note is unchanged.')); return; }
      new WordChangesModal(this.app, review, async (accepted) => {
        const { markdown, backupPath } = await acceptedWordChanges(review, accepted, note.states, note.drafts);
        const currentText = await this.app.vault.read(note.file);
        if (createHash('sha256').update(currentText).digest('hex') !== review.state.sourceHash) throw new Error(i18nT('The note changed while you were reviewing. Open the Word review again.'));
        await this.app.vault.modify(note.file, markdown);
        if (this.current?.kind === 'markdown' && this.current.absolutePath === note.source) {
          this.current.markdown = markdown;
          this.render();
        }
        try { await markWordChangesSaved(review.state, markdown, note.states); }
        catch { new Notice(i18nT("Edits were saved to the note, and the earlier note is backed up at {0}. Marginalia could not update its Word copy details. Review both files before bringing back more edits.", backupPath), 10000); return; }
        new Notice(i18nT("Saved {0} Word {1} to the note. The earlier note is backed up at {2}.", accepted.size, accepted.size === 1 ? 'edit' : 'edits', backupPath), 8000);
      }).open();
    } catch (error) { new Notice(i18nT("Could not review Word edits: {0}", (error as Error).message), 8000); }
    finally { this.bringBackWordBtn.disabled = false; }
  }

  /** Who a page is for, when its data names an address (to_email, or a to / for that is an address). Otherwise the person picks. */
  private mailRecipient(content: PreviewContent): string {
    return content.kind === 'artifact' ? content.thread.versions[content.index].built.mailTo ?? '' : '';
  }

  /** A message the person will edit and send in their own email app; nothing is sent from here. */
  private openMailDraft(d: { to?: string; cc?: string; subject: string; body: string; html?: string }): void {
    void launchMailDraft({ ...d, transport: 'mailto' }, {
      platform: process.platform,
      openExternal: (url) => shell.openExternal(url),
      openPath: (file) => openPathSafely(file),
      writeTemp: async (name, contents) => {
        const dir = await mkdtemp(path.join(os.tmpdir(), 'marginalia-draft-'));
        const file = path.join(dir, name);
        await writeFile(file, contents, 'utf8');
        return file;
      },
    }).then((r) => new Notice(i18nT(r.note), 6000), (err: Error) => new Notice(i18nT("Could not open your email app: {0}. Use Copy instead.", err.message), 8000));
  }

  /** Opens a file a page links to, the way the chat opens files (preview or its own editor). */
  private openInChat(file: string): void {
    void (async () => {
      let chatLeaf = this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA)[0];
      if (!chatLeaf) {
        chatLeaf = this.app.workspace.getLeaf('split');
        await chatLeaf.setViewState({ type: VIEW_TYPE_MARGINALIA, active: false });
      }
      const chat = chatLeaf.view as MarginaliaView;
      await chat.openFilesystemPath(file);
    })().catch((error) => new Notice(i18nT("Could not open that link: {0}", (error as Error).message)));
  }

  /**
   * "Edit in Marginalia," made reachable from a read-only preview (a .docx
   * opened via the chat's attachment/path click, or a .xlsx/.xls opened the
   * same way) — not just from the file-explorer click that already opens
   * the live editor directly. Deliberately generic: `leaf.openFile(file)`
   * dispatches through Obsidian's own extension->view registration
   * (main.ts's registerExtensions calls for both .docx and .xlsx/.xls), so
   * this never needs to import or branch on MarginaliaDocxEditorView vs.
   * SpreadsheetEditorView by name. `.startEditing?.()` only does anything
   * for the docx editor, which opens into its own quick-preview-first mode
   * and needs an explicit nudge into the live contentEditable surface; the
   * spreadsheet editor has no such intermediate state (it's already fully
   * editable on open), so the optional call is simply a no-op there.
   */
  private async editCurrentFile(): Promise<void> {
    if (!this.current || (this.current.kind !== 'docx' && this.current.kind !== 'spreadsheet' && this.current.kind !== 'powerpoint')) return;
    let vaultPath = this.current.vaultPath;
    if (!vaultPath && this.current.absolutePath) {
      try {
        vaultPath = await workingCopyFor(this.app, this.current.absolutePath);
        new Notice(i18nT("Editing a copy in {0}. Your original is unchanged until you choose Save back to original.", vaultPath), 8000);
      } catch (err) {
        new Notice(i18nT("Could not make a working copy: {0}", (err as Error).message), 8000);
        return;
      }
      // Obsidian may not have indexed the new copy yet.
      for (let i = 0; i < 20 && !(this.app.vault.getAbstractFileByPath(vaultPath) instanceof TFile); i++) await new Promise((r) => setTimeout(r, 100));
    }
    if (!vaultPath) return;
    const file = this.app.vault.getAbstractFileByPath(vaultPath);
    if (!(file instanceof TFile)) {
      new Notice(i18nT('This file is no longer in the vault.'));
      return;
    }
    const leaf = await openFileInWorkArea(this.app, file);
    (leaf?.view as unknown as { startEditing?: () => void })?.startEditing?.();
  }

  private renderReview(suggestions: ReviewSuggestion[], documentPath: string): void {
    const isPresentation = /\.pptx$/i.test(documentPath);
    const wrap = this.bodyEl.createDiv({ cls: 'marginalia-preview-document marginalia-review-changes' });
    const heading = wrap.createDiv({ cls: 'marginalia-review-heading' });
    const title = heading.createDiv();
    title.createEl('h2', { text: i18nTn(suggestions.length, "{0} proposed change", "{0} proposed changes", suggestions.length, '') });
    title.createDiv({ text: isPresentation ? i18nT('Slide suggestions are also shown in the presentation view. Apply them manually there; editing saves a simplified copy.') : i18nT('Nothing changes until you accept it.') });
    const batch = heading.createDiv({ cls: 'marginalia-review-batch-actions' });
    const rejectAll = batch.createEl('button', { text: i18nT('Reject all') });
    rejectAll.onclick = () => {
      suggestions.forEach((item) => {
        if (!this.reviewDecisions.has(item.id)) this.reviewDecisions.set(item.id, 'rejected');
      });
      this.render();
    };
    const acceptAll = batch.createEl('button', { text: i18nT('Accept all') });
    acceptAll.disabled = isPresentation;
    acceptAll.onclick = () => void this.applyReviewChanges(suggestions.filter((item) => !this.reviewDecisions.has(item.id)), documentPath);
    const rejectSelected = batch.createEl('button', { text: i18nT('Reject selected') });
    rejectSelected.onclick = () => {
      suggestions.forEach((item) => {
        if (this.selectedReviewSuggestions.has(item.id) && !this.reviewDecisions.has(item.id)) this.reviewDecisions.set(item.id, 'rejected');
      });
      this.render();
    };
    const acceptSelected = batch.createEl('button', { text: i18nT('Accept selected'), cls: 'mod-cta' });
    acceptSelected.disabled = isPresentation;
    acceptSelected.onclick = () => void this.applyReviewChanges(
      suggestions.filter((item) => this.selectedReviewSuggestions.has(item.id) && !this.reviewDecisions.has(item.id)),
      documentPath,
    );

    const viewModes = wrap.createDiv({ cls: 'marginalia-review-view-modes', attr: { role: 'group', 'aria-label': i18nT('Change display') } });
    const modes: [ReviewDisplayMode, string, string][] = [
      ['detailed', i18nT('Detailed changes'), i18nT('Show removed and replacement text side by side')],
      ['simple', i18nT('Simple markup'), i18nT('Show proposed text with a change marker')],
      ['final', i18nT('Final text'), i18nT('Show proposed text without change marks')],
    ];
    for (const [mode, label, titleText] of modes) {
      const button = viewModes.createEl('button', { text: i18nT(label) });
      button.toggleClass('is-active', this.reviewDisplayMode === mode);
      button.setAttr('aria-pressed', this.reviewDisplayMode === mode ? 'true' : 'false');
      button.setAttr('title', i18nT(titleText));
      button.onclick = () => {
        if (this.reviewDisplayMode === mode) return;
        this.reviewDisplayMode = mode;
        this.render();
      };
    }

    if (suggestions.length === 0) {
      wrap.createDiv({ cls: 'marginalia-review-empty', text: i18nT('AI did not propose any text changes.') });
      return;
    }
    for (const suggestion of suggestions) {
      const decision = this.reviewDecisions.get(suggestion.id);
      const row = wrap.createDiv({ cls: `marginalia-review-change${decision ? ` is-${decision}` : ''}` });
      const meta = row.createDiv({ cls: 'marginalia-review-change-meta' });
      const selectLabel = meta.createEl('label', { cls: 'marginalia-review-select' });
      const select = selectLabel.createEl('input', { attr: { type: 'checkbox', 'aria-label': i18nT("Select {0}", suggestion.category || 'edit') } });
      select.checked = this.selectedReviewSuggestions.has(suggestion.id);
      select.disabled = !!decision;
      select.onchange = () => select.checked ? this.selectedReviewSuggestions.add(suggestion.id) : this.selectedReviewSuggestions.delete(suggestion.id);
      selectLabel.createSpan({ text: suggestion.category || i18nT('Edit') });
      if (decision) meta.createSpan({ text: decision === 'stale' ? i18nT('Could not apply') : decision === 'accepted' ? i18nT('Accepted') : i18nT('Rejected') });
      row.createDiv({ cls: 'marginalia-review-reason', text: i18nT(suggestion.reason) });
      if (this.reviewDisplayMode === 'detailed') {
        const diff = row.createDiv({ cls: 'marginalia-review-diff' });
        const before = diff.createDiv({ cls: 'marginalia-review-before' });
        before.createDiv({ cls: 'marginalia-review-diff-label', text: i18nT('Remove') });
        before.createDiv({ text: i18nT(suggestion.original) });
        const after = diff.createDiv({ cls: 'marginalia-review-after' });
        after.createDiv({ cls: 'marginalia-review-diff-label', text: i18nT('Replace with') });
        after.createDiv({ text: i18nT(suggestion.replacement) });
      } else {
        const proposed = row.createDiv({
          cls: `marginalia-review-proposed${this.reviewDisplayMode === 'simple' ? ' is-marked' : ' is-final'}`,
        });
        if (this.reviewDisplayMode === 'simple') {
          proposed.createDiv({ cls: 'marginalia-review-diff-label', text: i18nT('Changed') });
        }
        proposed.createDiv({ text: i18nT(suggestion.replacement) });
      }
      if (!decision) {
        const actions = row.createDiv({ cls: 'marginalia-review-change-actions' });
        actions.createEl('button', { text: i18nT('Reject') }).onclick = () => {
          this.reviewDecisions.set(suggestion.id, 'rejected');
          this.render();
        };
        const accept = actions.createEl('button', { text: i18nT('Accept'), cls: 'mod-cta' });
        accept.disabled = isPresentation;
        accept.onclick = () => void this.applyReviewChanges([suggestion], documentPath);
      } else if (decision === 'stale') {
        row.createDiv({ cls: 'marginalia-review-stale', text: i18nT('The original text is missing or appears more than once. Reopen the document and make this change manually.') });
      }
    }
  }

  private async applyReviewChanges(suggestions: ReviewSuggestion[], documentPath: string): Promise<void> {
    if (suggestions.length === 0) return;
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter)) return;
    // Changes go into an exact copy in the vault (a file outside it included); the original stays as it was.
    let relative: string;
    try {
      const copy = await fixingCopyFor(this.app, documentPath, { create: true });
      if (!copy) return;
      announceCopy(copy);
      relative = copy.vaultPath;
    } catch (err) {
      new Notice(i18nT("Could not copy the Word file to work on: {0}", (err as Error).message), 8000);
      return;
    }
    const file = this.app.vault.getAbstractFileByPath(relative);
    if (!(file instanceof TFile)) {
      new Notice(i18nT('Could not find the reviewed Word file in this vault.'));
      return;
    }
    let leaf = this.app.workspace.getLeavesOfType('marginalia-docx-editor').find((candidate) =>
      (candidate.view as unknown as { file?: TFile }).file?.path === file.path,
    );
    if (!leaf) {
      leaf = await openFileInWorkArea(this.app, file);
    }
    const editor = leaf.view as unknown as { applyReviewSuggestions?: (items: ReviewSuggestion[]) => Promise<{ applied: string[]; skipped: string[] }> };
    if (!editor.applyReviewSuggestions) {
      new Notice(i18nT('Could not open the Word editor for these changes.'));
      return;
    }
    const result = await editor.applyReviewSuggestions(suggestions);
    result.applied.forEach((id) => this.reviewDecisions.set(id, 'accepted'));
    result.skipped.forEach((id) => this.reviewDecisions.set(id, 'stale'));
    this.render();
    new Notice(result.skipped.length > 0 ? i18nT("Applied {0}; {1} need manual review.", result.applied.length, result.skipped.length) : i18nTn(result.applied.length, "Applied and saved {0} change.", "Applied and saved {0} changes.", result.applied.length, ''));
  }

  /**
   * Real sheet-by-sheet navigation — a tab per sheet (only rendered when
   * there's more than one, so a single-sheet file isn't cluttered with a
   * one-item tab bar), each showing its own real rows/columns via the same
   * scrollable table treatment as a Markdown table. This is what makes an
   * xlsx "look-aroundable" rather than a flattened snapshot: switching
   * tabs re-renders from the already-parsed data, no re-read of the file.
   */
  private renderSpreadsheet(sheets: { name: string; rows: string[][] }[]): void {
    const wrap = this.bodyEl.createDiv({ cls: 'marginalia-preview-document is-spreadsheet' });
    const tabs = sheets.length > 1 ? wrap.createDiv({ cls: 'marginalia-spreadsheet-tabs' }) : null;
    const tableHost = wrap.createDiv({ cls: 'marginalia-spreadsheet-table-host' });

    const showSheet = (index: number) => {
      tableHost.empty();
      const sheet = sheets[index];
      if (!sheet || sheet.rows.length === 0) {
        tableHost.createDiv({ cls: 'marginalia-spreadsheet-empty', text: sheet ? i18nT("\"{0}\" is empty.", sheet.name) : i18nT('No sheets found.') });
        return;
      }
      renderTable(tableHost, sheet.rows);
      wrapRenderedTables(tableHost);
      tabs?.querySelectorAll('button').forEach((btn, i) => btn.classList.toggle('is-active', i === index));
    };

    tabs?.empty();
    sheets.forEach((sheet, i) => {
      const btn = tabs?.createEl('button', { cls: 'marginalia-spreadsheet-tab', text: i18nT(sheet.name) });
      btn?.addEventListener('click', () => showSheet(i));
    });
    showSheet(0);
  }

  /** A plain name/size listing — this is a "what's in here" viewer, not an archive manager: no extract, no nested browsing into a folder entry, just enough to tell you whether this is the zip you meant to open. */
  private renderArchive(entries: { name: string; size: number; isDir: boolean }[]): void {
    const wrap = this.bodyEl.createDiv({ cls: 'marginalia-preview-document is-archive' });
    const fileCount = entries.filter((e) => !e.isDir).length;
    const totalSize = entries.reduce((sum, e) => (e.isDir ? sum : sum + e.size), 0);
    wrap.createDiv({
      cls: 'marginalia-archive-summary',
      text: i18nTn(fileCount, "{0} file · {2} uncompressed", "{0} files · {2} uncompressed", fileCount, '', formatBytes(totalSize)),
    });
    const rows: string[][] = [
      [i18nT('Name'), i18nT('Size')],
      ...entries.map((e) => [e.isDir ? `${e.name}/` : e.name, e.isDir ? '' : formatBytes(e.size)]),
    ];
    const tableHost = wrap.createDiv({ cls: 'marginalia-archive-table-host' });
    renderTable(tableHost, rows);
    wrapRenderedTables(tableHost);
  }

  /** The question each section answers, in the writer's words. */
  private static readonly SECTION_QUESTION: Record<FindingTestType, string> = {
    inquiry: 'Does the argument hold up?',
    execution: 'Do the numbers check out?',
    conformance: 'Does it follow the house rules?',
  };

  private static readonly TEST_TYPE_LABEL: Record<FindingTestType, string> = {
    conformance: 'Conformance — style, structure, sourcing rules',
    inquiry: 'Inquiry — gaps, assumptions, counterevidence',
    execution: 'Execution — calculations, reruns, robustness checks',
  };

  /**
   * "Fail" is the only status that gets the report's one accent color
   * (SWD rule 4: pick exactly one focal thing, everything else neutral) —
   * pass/open/external_unavailable are a plain muted word, not a
   * competing badge color, so a reader's eye goes straight to what's
   * actually wrong instead of a row of equally-loud pills.
   */
  private static readonly STATUS_WORD: Record<FindingStatus, string> = {
    pass: 'Pass',
    fail: 'Fail',
    open: 'Open',
    external_unavailable: 'Not checked externally',
  };

  /**
   * Dismiss here is deliberately in-memory only (a `Map` on
   * this view instance, cleared on every fresh findings result — see
   * setContent) — there is no dependency-signature/staleness layer here
   * yet (Glasshouse's draftHealth.js has one for its own draft model; this
   * doesn't have an equivalent document model to hang it off yet). Saying
   * so in the panel itself, rather than silently discarding a decision on
   * next reopen, is the point — see agent/externalSearchMcp.ts's comment
   * on the same "visible gap, not a silent one" standard.
   *
   * Layout follows the Economist-style conventions this was asked to
   * match: a thick accent bar over a headline that states the finding
   * (not "Review findings" — the actual pass/fail count), a descriptive
   * subtitle, sentence case throughout, hairline section dividers instead
   * of boxes, and a source/footnote line at the bottom. Colors come from
   * CSS custom properties scoped under `.marginalia-findings-report`
   * (styles.css) with a `body.theme-dark` override — a light warm-canvas
   * palette and a dark one, not one theme dimmed for the other.
   */
  private renderFindings(findings: Finding[]): void {
    const wrap = this.bodyEl.createDiv({ cls: 'marginalia-preview-document marginalia-findings-report' });
    const summary = summarizeFindings(findings);
    const cmpCounts = summarizeComparison(this.findingsComparison);
    // Red is reserved for an actual problem (SWD: color only when it does
    // work) — a regression is exactly as much a problem as a fresh fail,
    // so it counts toward the alert bar the same way.
    const isAlert = summary.fail > 0 || cmpCounts.regressed > 0;
    wrap.createDiv({ cls: `marginalia-report-accent-bar${isAlert ? ' is-alert' : ''}` });
    wrap.createEl('h2', { cls: 'marginalia-report-headline', text: i18nT(findingsHeadline(summary, this.hadPreviousFindingsRound, cmpCounts)) });
    wrap.createDiv({ cls: 'marginalia-report-subtitle', text: i18nT(findingsSubtitle(summary, findings)) });

    // One line of reassurance, not a paragraph of process: the copy is the
    // safety net, and it is the only fact a writer needs before clicking Fix.
    // What the comparison is against stays named when there is one, so a
    // "Fixed" tag is trustworthy rather than a bare claim.
    const noteParts: string[] = [];
    if (this.hadPreviousFindingsRound) noteParts.push(i18nT('Compared with the last review of this document.'));
    if (findings.some((f) => this.fixableFinding(f))) noteParts.push(i18nT('Fixes go into a copy. Nothing changes until you accept.'));
    if (noteParts.length > 0) wrap.createDiv({ cls: 'marginalia-report-note', text: i18nT(noteParts.join(' ')) });
    this.renderBatchFixBar(wrap, findings);

    const byType = new Map<FindingTestType, Finding[]>();
    for (const finding of findings) {
      const list = byType.get(finding.testType) ?? [];
      list.push(finding);
      byType.set(finding.testType, list);
    }

    // Work order, not catalogue order: reasoning, then numbers, then style.
    // Only the first finding that needs the writer opens; the rest are one
    // line each (status, rule, gist) until opened — the eye lands on the
    // next fix instead of eleven paragraphs.
    let openFirst = true;
    FINDING_WORK_ORDER.forEach((testType) => {
      const group = byType.get(testType);
      if (!group || group.length === 0) return;
      const sorted = sortFindingsForDisplay(group, this.findingsComparison);
      const important = sorted.filter((f) => MarginaliaPreviewView.IMPORTANT_STATUSES.includes(f.status));
      const minor = sorted.filter((f) => !MarginaliaPreviewView.IMPORTANT_STATUSES.includes(f.status));

      // Inverted pyramid at the section level too: a section with nothing
      // wrong in it collapses to one line by default (progressive
      // disclosure — the count is enough unless the user wants to check
      // the detail themselves), so scanning the report top to bottom hits
      // problems first, not three screens of "Pass."
      // Every section folds. One with something to fix starts open; one that
      // passed starts closed, so the page reads as the work left to do. The
      // header leads with a plain question in normal text, so it stands out
      // from the rows; the original test label stays underneath it.
      const section = wrap.createEl('details', { cls: `marginalia-findings-section${important.length === 0 ? ' is-collapsed-section' : ''}` });
      if (important.length > 0) section.setAttr('open', '');
      const label = section.createEl('summary', { cls: 'marginalia-report-section-head' });
      const titles = label.createDiv({ cls: 'marginalia-report-section-titles' });
      titles.createDiv({ cls: 'marginalia-report-section-title', text: i18nT(MarginaliaPreviewView.SECTION_QUESTION[testType]) });
      titles.createDiv({ cls: 'marginalia-report-section-label', text: i18nT(MarginaliaPreviewView.TEST_TYPE_LABEL[testType]) });
      label.createSpan({
        cls: `marginalia-report-section-count${important.length ? ' needs-you' : ''}`,
        text: important.length ? i18nT("{0} to fix", important.length) : i18nT("All {0} passed", minor.length),
      });
      if (important.length === 0) {
        for (const finding of minor) this.renderFindingRow(section, finding);
        return;
      }
      for (const finding of important) {
        this.renderFindingRow(section, finding, openFirst);
        openFirst = false;
      }
      if (minor.length > 0) {
        const details = section.createEl('details', { cls: 'marginalia-finding-minor-group' });
        details.createEl('summary', { cls: 'marginalia-finding-minor-summary', text: i18nT("Show {0} that passed", minor.length) });
        for (const finding of minor) this.renderFindingRow(details, finding);
      }
    });

    if (byType.size === 0) {
      wrap.createDiv({ cls: 'marginalia-findings-empty', text: i18nT('No findings in this review.') });
    }

    const footer = wrap.createDiv({ cls: 'marginalia-report-footer' });
    footer.createSpan({ cls: 'marginalia-report-source', text: i18nTn(summary.total, "Source: Marginalia review — {0} check ({2} conformance, {3} inquiry, {4} execution).", "Source: Marginalia review — {0} checks ({2} conformance, {3} inquiry, {4} execution).", summary.total, '', summary.conformance, summary.inquiry, summary.execution) });
    if (summary.externalUnavailable > 0) {
      footer.createSpan({ cls: 'marginalia-report-footnote', text: i18nT('*External evidence search not configured — local material only.') });
    }
  }

  /** A finding "Fix this passage" can act on: a Word passage that failed or is open, and not dismissed. */
  private fixableFinding(finding: Finding): boolean {
    return Boolean(finding.documentPath && /\.docx$/i.test(finding.documentPath) && finding.blockRef
      && (finding.status === 'fail' || finding.status === 'open') && !this.decisions.has(finding.id));
  }

  /**
   * Fix several passages in one request: all fixable findings, or only the
   * ticked ones. Each fix still arrives as its own change to accept or
   * reject; overlapping passages are joined into one fix (groupBatchFixes).
   */
  private renderBatchFixBar(wrap: HTMLElement, findings: Finding[]): void {
    this.refreshBatchFix = null;
    if (findings.filter((f) => this.fixableFinding(f)).length < 2) return;
    const bar = wrap.createDiv({ cls: 'marginalia-findings-batch' });
    const button = bar.createEl('button', { cls: 'marginalia-finding-action-btn is-primary' });
    const hint = bar.createSpan({ cls: 'marginalia-findings-batch-hint' });
    const clear = bar.createEl('button', { cls: 'marginalia-findings-batch-clear', text: i18nT('Clear selection') });
    const targets = () => {
      const open = findings.filter((f) => this.fixableFinding(f));
      const picked = open.filter((f) => this.batchFixSelection.has(f.id));
      return picked.length ? picked : open;
    };
    this.refreshBatchFix = () => {
      const open = findings.filter((f) => this.fixableFinding(f));
      const picked = open.filter((f) => this.batchFixSelection.has(f.id)).length;
      const count = picked || open.length;
      bar.toggleClass('is-hidden', open.length === 0);
      button.setText(picked ? i18nTn(picked, "Fix {0} selected passage", "Fix {0} selected passages", picked, '') : count === 1 ? i18nT('Fix 1 passage') : i18nT("Fix all {0} passages", count));
      button.disabled = count === 0;
      hint.setText(picked ? i18nT('Only the ticked ones.') : i18nT('Or tick only the ones you want.'));
      button.setAttr('title', i18nT('One request. Each fix comes back as its own change to accept or reject.'));
      clear.toggleClass('is-hidden', picked === 0);
    };
    clear.onclick = () => {
      this.batchFixSelection.clear();
      for (const pick of Array.from(wrap.querySelectorAll<HTMLInputElement>('.marginalia-finding-batch-pick'))) pick.checked = false;
      this.refreshBatchFix?.();
    };
    button.onclick = async () => {
      const chosen = targets();
      if (!chosen.length) return;
      const documentPath = chosen[0].documentPath!;
      const sameDocument = chosen.filter((f) => f.documentPath === documentPath);
      button.disabled = true;
      try {
        const copy = await fixingCopyFor(this.app, documentPath, { create: true });
        if (!copy) { new Notice(i18nT('Fixing needs the desktop app.')); return; }
        announceCopy(copy);
        await revealInDocument(this.app, copy.vaultPath, `finding-${sameDocument[0].id}`, sameDocument[0].blockRef);
        const items: BatchFixItem[] = sameDocument.map((f) => ({
          passage: f.blockRef!,
          problem: [f.detail, f.suggestion ? i18nT("Suggested approach: {0}", f.suggestion) : ''].filter(Boolean).join(' '),
          rule: f.standard,
          anchorId: `finding-${f.id}`,
        }));
        await requestBatchPassageFix(this.app, copy.vaultPath, items);
        if (sameDocument.length < chosen.length) new Notice(i18nT("Fixing the {0} passages in {1} first. Fix the others once those are back.", sameDocument.length, path.basename(documentPath)), 8000);
      } catch (err) {
        new Notice(i18nT("Could not start the fixes: {0}", (err as Error).message), 8000);
      } finally {
        this.refreshBatchFix?.();
      }
    };
    this.refreshBatchFix();
  }

  /** Only fail/open findings are actually a decision the user needs to make — pass and external_unavailable are informational, not something to dismiss. */
  private static readonly ACTIONABLE_STATUSES: FindingStatus[] = ['fail', 'open'];
  /** Same set as ACTIONABLE_STATUSES today, kept as its own name because the two rules could diverge later (e.g. a future status that's actionable but not "important" to lead with) — collapsing here is about inverted-pyramid ordering, not about which rows get a Dismiss button. */
  private static readonly IMPORTANT_STATUSES: FindingStatus[] = ['fail', 'open'];

  /**
   * Only 'fixed' and 'regressed' get a visible tag — those are the two
   * outcomes that are actually news (the status changed since last
   * check). 'still_failing' already reads as Fail, same as before;
   * 'new_check' reads as an ordinary first-time finding; neither needs an
   * extra label. 'regressed' is deliberately the loudest thing on the
   * page it can appear on — per the loop's own "did the fix cause a new
   * one?" question, this is the outcome most likely to be missed if it
   * doesn't stand out from an ordinary Fail.
   */
  private renderFindingRow(container: HTMLElement, finding: Finding, open = false): void {
    // A disclosure row: the summary line is status, rule and a one-line gist;
    // opening it shows the full reason, the evidence toggle and the actions.
    const row = container.createEl('details', { cls: `marginalia-finding-row is-status-${finding.status}` });
    if (open) row.setAttr('open', '');
    const header = row.createEl('summary', { cls: 'marginalia-finding-header' });
    if (this.refreshBatchFix && this.fixableFinding(finding)) {
      const pick = header.createEl('input', { cls: 'marginalia-finding-batch-pick', attr: { type: 'checkbox', 'aria-label': i18nT("Include in batch fix: {0}", finding.standard) } });
      pick.checked = this.batchFixSelection.has(finding.id);
      // Ticking is not opening the row.
      pick.onclick = (event) => event.stopPropagation();
      pick.onchange = () => {
        if (pick.checked) this.batchFixSelection.add(finding.id); else this.batchFixSelection.delete(finding.id);
        this.refreshBatchFix?.();
      };
    }
    header.createSpan({ cls: `marginalia-finding-status-word is-status-${finding.status}`, text: i18nT(MarginaliaPreviewView.STATUS_WORD[finding.status]) });
    header.createSpan({ cls: 'marginalia-finding-standard', text: i18nT(finding.standard) });
    const cmp = this.findingsComparison.get(finding.id);
    if (cmp === 'fixed') {
      header.createSpan({ cls: 'marginalia-finding-comparison-tag is-fixed', text: i18nT('· Fixed — failed last check') });
    } else if (cmp === 'regressed') {
      header.createSpan({ cls: 'marginalia-finding-comparison-tag is-regressed', text: i18nT('· New failure — passed last check') });
    }
    // The gist: the reason's first real sentence, shown only while the row is closed.
    header.createDiv({ cls: 'marginalia-finding-gist', text: findingGist(finding.detail) });
    // Just enough to know what was tested and what happened — the header
    // (status + standard) plus this one line of "why." Everything else
    // (where the rule comes from, the quoted evidence on both sides) is
    // real but secondary: proof you can check, not something you need to
    // read to know the outcome. That's the actual point of progressive
    // disclosure here — not hiding information, deciding what's load-
    // bearing for a first pass versus what's there for verification.
    // Every finding points to its reason: "Why" (what is wrong in this
    // passage) and "Basis" (where the rule comes from) are always visible
    // once the row is open — never behind a toggle. A writer should not have
    // to take a correction on faith.
    const why = row.createDiv({ cls: 'marginalia-finding-why' });
    why.createSpan({ cls: 'marginalia-finding-why-label', text: finding.status === 'pass' ? i18nT('Result') : i18nT('Why') });
    why.createSpan({ cls: 'marginalia-finding-detail', text: i18nT(finding.detail) });

    // A citation to a real, checkable authority ("ICD 203 Analytic
    // Tradecraft Standard 2") and an admitted-unsourced rule ("House
    // convention — not independently sourced") look different: the
    // unsourced one says so in plain words, so the two never read as the
    // same kind of claim.
    const looksUnsourced = /house convention|not (independently )?sourced|not specified/i.test(finding.source);
    const basis = row.createDiv({ cls: `marginalia-finding-why marginalia-finding-source${looksUnsourced ? ' is-unsourced' : ''}` });
    basis.createSpan({ cls: 'marginalia-finding-why-label', text: i18nT('Basis') });
    basis.createSpan({ text: finding.source?.trim() || i18nT('No source given — treat this as the reviewer’s judgment.') });
    if (finding.sourcePath) {
      const link = basis.createEl('button', { cls: 'marginalia-finding-source-link', text: i18nT('Open source file') });
      link.onclick = () => finding.sourcePath && shell.showItemInFolder(finding.sourcePath);
    }

    const hasEvidence = !!(finding.sourceExcerpt || finding.blockRef || (finding.blockRefTable && finding.blockRefTable.length > 0));
    if (hasEvidence) {
      const evidence = row.createEl('details', { cls: 'marginalia-finding-evidence' });
      evidence.createEl('summary', { cls: 'marginalia-finding-evidence-toggle', text: finding.sourceExcerpt ? i18nT('Show the passage and the rule') : i18nT('Show the passage') });
      // The rule's own text, when the agent could quote it — distinct
      // from blockRef below (the passage IN THE REVIEWED DOCUMENT). Two
      // differently-captioned quotes so a reader can't mix up "this is
      // what the rule says" with "this is what your document says."
      const showCaptions = !!(finding.sourceExcerpt && finding.blockRef);
      if (finding.sourceExcerpt) {
        renderQuoteBlock(evidence, 'marginalia-finding-source-excerpt', finding.sourceExcerpt, showCaptions ? i18nT('From the source:') : null);
      }
      if (finding.blockRef) {
        renderQuoteBlock(evidence, 'marginalia-finding-blockref', finding.blockRef, showCaptions ? i18nT('From your document:') : null);
      }
      if (finding.blockRefTable && finding.blockRefTable.length > 0) {
        const tableWrap = evidence.createDiv({ cls: 'marginalia-finding-quote-block' });
        if (finding.blockRef) tableWrap.createDiv({ cls: 'marginalia-finding-quote-caption', text: i18nT('From your document:') });
        renderFindingsTable(tableWrap, finding.blockRefTable);
      }
    }

    if (!MarginaliaPreviewView.ACTIONABLE_STATUSES.includes(finding.status)) return;

    // One real action, not three that behaved identically. Accept/
    // Dismiss/Defer used to sit here as separate buttons, but nothing
    // downstream ever read which of the three was clicked — same fade,
    // same disable, same nothing-persisted outcome regardless of label.
    // That's worse than one honest button: it implies a choice with
    // consequences that don't exist. If a real distinction (e.g. Accept
    // feeding the export, Defer carrying into the next Verify round) is
    // ever built, it earns separate buttons back at that point — not
    // before.
    const actions = row.createDiv({ cls: 'marginalia-finding-actions' });

    // Straight to the spot in the Word document, where the finding waits as
    // a tracked change or comment to accept, edit or reject.
    const documentPath = finding.documentPath;
    const fixable = Boolean(documentPath && /\.docx$/i.test(documentPath) && finding.blockRef && (finding.status === 'fail' || finding.status === 'open'));
    if (fixable) {
      // Straight from the problem to its fix: an exact copy, then a rewrite of only this passage as a tracked change.
      const fixPassage = actions.createEl('button', { text: i18nT('Fix this passage'), cls: 'marginalia-finding-action-btn is-primary' });
      fixPassage.setAttr('title', i18nT('Rewrites only this passage, in a copy of the document, as a change you accept or reject.'));
      fixPassage.onclick = async () => {
        fixPassage.disabled = true;
        try {
          const copy = await fixingCopyFor(this.app, documentPath!, { create: true });
          if (!copy) { new Notice(i18nT('Fixing needs the desktop app.')); return; }
          announceCopy(copy);
          await revealInDocument(this.app, copy.vaultPath, `finding-${finding.id}`, finding.blockRef);
          await requestPassageFix(this.app, { documentPath: copy.vaultPath, passage: finding.blockRef!, problem: [finding.detail, finding.suggestion ? i18nT("Suggested approach: {0}", finding.suggestion) : ''].filter(Boolean).join(' '), rule: finding.standard, anchorId: `finding-${finding.id}` });
        } catch (err) {
          new Notice(i18nT("Could not start the fix: {0}", (err as Error).message), 8000);
        } finally {
          fixPassage.disabled = false;
        }
      };
    }
    if (documentPath && /\.docx$/i.test(documentPath) && finding.blockRef) {
      const showBtn = actions.createEl('button', { text: i18nT('Show in document'), cls: 'marginalia-finding-action-btn is-quiet' });
      showBtn.onclick = () => void revealInDocument(this.app, documentPath, `finding-${finding.id}`, finding.blockRef);
    }

    // The other half of the loop this report was missing: Test produces a
    // finding, but nothing connected it back to Refine — the user had to
    // leave the panel and retype the whole thing from scratch in chat.
    // This closes that gap without skipping the user's OWN judgment about
    // how to fix it (see buildFixPrompt's doc comment): the composer gets
    // filled with the finding restated for context, ending mid-sentence
    // with the cursor placed right where the user's own fix approach
    // goes — not a complete "fix this" command the agent could just run
    // with unprompted.
    const fixBtn = actions.createEl('button', { text: fixable ? i18nT('Fix it my way') : i18nT('Draft a fix'), cls: `marginalia-finding-action-btn${fixable ? ' is-quiet' : ' is-primary'}` });
    fixBtn.onclick = () => {
      const chatLeaf = this.app.workspace.getLeavesOfType(VIEW_TYPE_MARGINALIA)[0];
      const chatView = chatLeaf?.view as MarginaliaView | undefined;
      if (!chatLeaf || !chatView || typeof chatView.prefillComposer !== 'function') {
        new Notice(i18nT('Open the AI Partner chat pane first.'));
        return;
      }
      chatView.prefillComposer(buildFixPrompt(finding));
      void this.app.workspace.revealLeaf(chatLeaf);
    };

    const dismissBtn = actions.createEl('button', { text: i18nT('Dismiss'), cls: 'marginalia-finding-action-btn is-quiet' });
    dismissBtn.setAttr('title', i18nT("Hides this finding. Dismissals aren't saved across sessions yet."));
    const existing = this.decisions.get(finding.id);
    if (existing) dismissBtn.setAttr('disabled', 'true');
    if (existing) row.setAttr('data-decision', 'dismissed');
    dismissBtn.onclick = () => {
      this.decisions.set(finding.id, 'dismissed');
      row.setAttr('data-decision', 'dismissed');
      dismissBtn.setAttr('disabled', 'true');
      this.batchFixSelection.delete(finding.id);
      const pick = row.querySelector<HTMLInputElement>('.marginalia-finding-batch-pick');
      if (pick) { pick.checked = false; pick.disabled = true; }
      this.refreshBatchFix?.();
    };
  }

  /**
   * A light/dark base style matched to Obsidian's OWN current theme (not
   * the OS's — a user can run Obsidian in dark mode on a light-OS
   * desktop, or vice versa, and `prefers-color-scheme` would get that
   * wrong). Read as resolved computed values, not raw `var(--x)` strings —
   * the iframe's srcdoc is a separate document with no access to the
   * parent page's CSS custom properties.
   */
  private themeBaseStyle(): string {
    const isDark = document.body.classList.contains('theme-dark');
    const computed = getComputedStyle(document.body);
    const bg = computed.getPropertyValue('--background-primary').trim() || (isDark ? '#1e1e1e' : '#ffffff');
    const fg = computed.getPropertyValue('--text-normal').trim() || (isDark ? '#dcddde' : '#2e3338');
    return `<style>:root{color-scheme:${isDark ? 'dark' : 'light'};}html,body{background:${bg};color:${fg};}</style>`;
  }
}

function withExt(dir: string, base: string, ext: string): string {
  return path.join(dir, base.toLowerCase().endsWith(`.${ext}`) ? base : `${base}.${ext}`);
}

function csvEscape(cell: string): string {
  return /[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex++;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unitIndex]}`;
}

/**
 * SWD decluttering applied to a quoted excerpt (blockRef/sourceExcerpt),
 * not just a chart: a finding is one rule and one passage, not a copy of
 * a whole table or section pasted verbatim — a model that quotes an
 * entire multi-row table as its "exact passage" buries the actual finding
 * under structure that doesn't belong in a quote. Capped at 4 lines /
 * 200 chars per line; every consumer (live panel, markdown export, HTML
 * export) uses this SAME cap so the three never disagree about what a
 * reader sees. The full, untruncated text always stays in the Finding
 * object and in any exported file's underlying data — this only bounds
 * what's DISPLAYED.
 */
const EXCERPT_MAX_LINES = 4;
const EXCERPT_MAX_CHARS_PER_LINE = 200;

/**
 * Deliberately NOT a complete, sendable "fix this" command — that would
 * hand the agent an open instruction to invent its own approach, which is
 * exactly the judgment-bearing move the loop's own philosophy keeps with
 * the user ("Your conclusion depends on three assumptions. Which one
 * would most change it?" not "Your key assumption is X."). The finding
 * already did the hard part by flagging the problem with a specific
 * standard and reason; what's still missing is the user's OWN decision
 * about how to address it. So this restates the finding for context, then
 * ends mid-sentence, cursor placed right after the colon (see
 * prefillComposer's setSelectionRange) — structurally pulling the fix
 * approach out of the user instead of composing one for them. Sending it
 * unedited would read as a half-finished thought, which is the point: it
 * isn't meant to be sendable as-is.
 */
function buildFixPrompt(finding: Finding): string {
  const parts = [`Finding: "${finding.standard}" — ${finding.detail}`];
  if (finding.blockRef) parts.push(`Passage: "${finding.blockRef}"`);
  parts.push('Here\'s how I want it fixed:');
  return parts.join('\n\n');
}

function formatQuotedExcerpt(text: string): { display: string; truncated: boolean } {
  const rawLines = text.split('\n');
  const cappedLines = rawLines
    .slice(0, EXCERPT_MAX_LINES)
    .map((line) => (line.length > EXCERPT_MAX_CHARS_PER_LINE ? `${line.slice(0, EXCERPT_MAX_CHARS_PER_LINE)}…` : line));
  const truncated = rawLines.length > EXCERPT_MAX_LINES || rawLines.some((l) => l.length > EXCERPT_MAX_CHARS_PER_LINE);
  return { display: cappedLines.join('\n'), truncated };
}

/**
 * A findings-report table gets its OWN styling, not the generic CSV-viewer
 * table (`.marginalia-chat-csv-table`, full grid on every cell) used
 * elsewhere in this panel — that full grid is right for browsing raw data,
 * but wrong for a table inside a narrative report: SWD's decluttering rule
 * applies here exactly as it does to the report's own chrome (accent bar,
 * hairline section dividers, no heavy borders). This one gets horizontal
 * hairlines only, a muted uppercase header, no vertical grid lines at all —
 * matching the report's `--report-*` tokens (light/dark aware) instead of
 * Obsidian's generic theme variables, so it doesn't visually clash with
 * the rest of the row it's sitting in.
 */
function renderFindingsTable(container: HTMLElement, rows: string[][]): void {
  if (rows.length === 0) return;
  const table = container.createEl('table', { cls: 'marginalia-finding-table' });
  const [headerRow, ...bodyRows] = rows;
  const thead = table.createEl('thead');
  const headTr = thead.createEl('tr');
  for (const cell of headerRow) headTr.createEl('th', { text: i18nT(cell.trim()) });
  const tbody = table.createEl('tbody');
  for (const row of bodyRows) {
    const tr = tbody.createEl('tr');
    for (const cell of row) tr.createEl('td', { text: i18nT(cell.trim()) });
  }
}

/** Shared by both quote types (sourceExcerpt/blockRef) in a finding row — applies the same length cap and, when truncated, the same "excerpt shortened" note, so the two quote kinds never drift into different display rules. `caption` is null for the common single-quote case (no label needed when there's nothing to disambiguate from). */
function renderQuoteBlock(container: HTMLElement, cls: string, text: string, caption: string | null): void {
  const { display, truncated } = formatQuotedExcerpt(text);
  const wrap = caption ? container.createDiv({ cls: 'marginalia-finding-quote-block' }) : container;
  if (caption) wrap.createDiv({ cls: 'marginalia-finding-quote-caption', text: i18nT(caption) });
  wrap.createEl('blockquote', { cls, text: i18nT(display) });
  if (truncated) wrap.createDiv({ cls: 'marginalia-finding-quote-truncated', text: i18nT('Excerpt shortened for display.') });
}

/**
 * Prefixes EVERY line with `> `, not just the first — the actual bug seen
 * in real output: a multi-line quoted passage (a table's cells, each on
 * their own line, pasted verbatim into blockRef) only got `>` on line one
 * when this was a single string interpolation, so every line after the
 * first fell out of the blockquote and became its own loose paragraph —
 * exactly the sprawling, broken-looking spacing this was reported over.
 */
function markdownBlockquote(text: string): string[] {
  const { display, truncated } = formatQuotedExcerpt(text);
  const quoted = display.split('\n').map((line) => `> ${line}`);
  return truncated ? [...quoted, '', '_Excerpt shortened for display._'] : quoted;
}

/** GFM table syntax — used only for `blockRefTable` (real structured rows the model supplied deliberately), never reconstructed by guessing at column boundaries in flattened prose. */
function markdownTable(rows: string[][]): string[] {
  if (rows.length === 0) return [];
  const [header, ...body] = rows;
  return [
    `| ${header.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
    ...body.map((row) => `| ${row.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`),
  ];
}

/**
 * Inverted pyramid, most concerning to least: a NEW failure (regressed —
 * passed last check, fails now) outranks everything, including an
 * ordinary fail, because "did the fix cause a new one?" is the more
 * alarming Verify question — same priority order findingsHeadline already
 * uses. Then plain fail, then open, then not-checked-externally, then
 * pass last. Used by every renderer (live panel, markdown export) so a
 * report never leads with three passing checks and buries the one that
 * failed — let alone the one that just broke — at the bottom. A stable
 * sort, so findings sharing a rank keep whatever order the model emitted
 * them in. `comparison` is optional: without it (no Verify baseline yet),
 * this is a plain status-rank sort.
 */
const STATUS_RANK: Record<FindingStatus, number> = { fail: 1, open: 2, external_unavailable: 3, pass: 4 };
const REGRESSED_RANK = 0;

function sortFindingsForDisplay(findings: Finding[], comparison?: Map<string, FindingComparison>): Finding[] {
  const rankOf = (f: Finding) => (comparison?.get(f.id) === 'regressed' ? REGRESSED_RANK : STATUS_RANK[f.status]);
  return findings
    .map((f, i) => ({ f, i }))
    .sort((a, b) => rankOf(a.f) - rankOf(b.f) || a.i - b.i)
    .map(({ f }) => f);
}

interface FindingsSummary {
  total: number;
  pass: number;
  fail: number;
  open: number;
  externalUnavailable: number;
  conformance: number;
  inquiry: number;
  execution: number;
}

export function summarizeFindings(findings: Finding[]): FindingsSummary {
  const s: FindingsSummary = { total: findings.length, pass: 0, fail: 0, open: 0, externalUnavailable: 0, conformance: 0, inquiry: 0, execution: 0 };
  for (const f of findings) {
    if (f.status === 'pass') s.pass++;
    else if (f.status === 'fail') s.fail++;
    else if (f.status === 'open') s.open++;
    else if (f.status === 'external_unavailable') s.externalUnavailable++;
    s[f.testType]++;
  }
  return s;
}

interface ComparisonCounts {
  fixed: number;
  regressed: number;
  stillFailing: number;
  newChecks: number;
}

function summarizeComparison(comparison: Map<string, FindingComparison>): ComparisonCounts {
  const c: ComparisonCounts = { fixed: 0, regressed: 0, stillFailing: 0, newChecks: 0 };
  for (const v of comparison.values()) {
    if (v === 'fixed') c.fixed++;
    else if (v === 'regressed') c.regressed++;
    else if (v === 'still_failing') c.stillFailing++;
    else if (v === 'new_check') c.newChecks++;
  }
  return c;
}

/**
 * States the finding, not the process — SWD rule 5 ("title states the
 * finding, not just the field names") applied to a checklist instead of a
 * chart: "2 of 5 checks failed" carries the actual news, "Review
 * findings" doesn't. When there's a previous round to compare against
 * (Verify), the headline reports the loop's own two Verify questions in
 * priority order — "did the fix cause a new one?" before "did the
 * failure go away?" — since a regression is the outcome most likely to
 * get missed if a "some things got fixed" headline is allowed to bury it.
 */
export function findingsHeadline(s: FindingsSummary, hadPreviousRound: boolean, cmp: ComparisonCounts): string {
  if (s.total === 0) return i18nT('No findings in this review');
  if (hadPreviousRound) {
    if (cmp.regressed > 0) return `${cmp.regressed} new failure${cmp.regressed === 1 ? '' : 's'} since last check`;
    if (cmp.fixed > 0 && s.fail === 0 && s.open === 0) return `${cmp.fixed} fixed — all checks now pass`;
    if (cmp.fixed > 0) return `${cmp.fixed} fixed, ${s.fail + s.open} still failing`;
    if (s.fail === 0 && s.open === 0) return i18nT("No change — all {0} checks still pass", s.total);
    return i18nT("No change — {0} of {1} still need you", s.fail + s.open, s.total);
  }
  if (s.fail === 0 && s.open === 0) return i18nTn(s.total, "All {0} check passed", "All {0} checks passed", s.total, '');
  return `${s.fail + s.open} of ${s.total} check${s.total === 1 ? '' : 's'} need you`;
}

/** The order a writer should work in: reasoning, then numbers, then style. Polishing a sentence the argument fix will rewrite is wasted work. */
const FINDING_WORK_ORDER: FindingTestType[] = ['inquiry', 'execution', 'conformance'];
const FINDING_TYPE_TASK: Record<FindingTestType, string> = {
  inquiry: 'the argument',
  execution: 'the numbers',
  conformance: 'the house rules',
};

/** Says where to start, not how the checks were categorised (the section labels already say that). */
export function findingsSubtitle(s: FindingsSummary, findings: Finding[] = []): string {
  if (s.total === 0) return i18nT('No checks run');
  const needs = (t: FindingTestType) => findings.filter((f) => f.testType === t && (f.status === 'fail' || f.status === 'open')).length;
  const first = FINDING_WORK_ORDER.find((t) => needs(t) > 0);
  if (!first) return `${s.total} check${s.total === 1 ? '' : 's'}, nothing to fix.`;
  const rest = s.fail + s.open - needs(first);
  return i18nT("Start with {0}: {1} to fix{2}.", FINDING_TYPE_TASK[first], needs(first), rest > 0 ? i18nT(", then {0} more", rest) : '');
}

function findingsToMarkdown(findings: Finding[], comparison: Map<string, FindingComparison>, hadPreviousRound: boolean): string {
  const statusWord: Record<FindingStatus, string> = {
    pass: i18nT('Pass'),
    fail: i18nT('Fail'),
    open: i18nT('Open'),
    external_unavailable: i18nT('Not checked externally'),
  };
  const typeLabel: Record<FindingTestType, string> = {
    conformance: i18nT('Conformance'),
    inquiry: i18nT('Inquiry'),
    execution: i18nT('Execution'),
  };
  const comparisonTag: Partial<Record<FindingComparison, string>> = {
    fixed: i18nT(' (fixed — failed last check)'),
    regressed: i18nT(' (new failure — passed last check)'),
  };
  const summary = summarizeFindings(findings);
  const cmpCounts = summarizeComparison(comparison);
  const lines = [`# ${findingsHeadline(summary, hadPreviousRound, cmpCounts)}`, '', findingsSubtitle(summary, findings), ''];
  if (hadPreviousRound) {
    lines.push('_Compared against the previous review shown in this panel._');
    lines.push('');
  }
  // Inverted pyramid: fail/open first, pass last — a reader scanning top
  // to bottom hits what needs attention before three screens of "Pass."
  for (const f of sortFindingsForDisplay(findings, comparison)) {
    lines.push(`## [${typeLabel[f.testType]}] ${f.standard} — ${statusWord[f.status]}${comparisonTag[comparison.get(f.id) as FindingComparison] ?? ''}`);
    lines.push('');
    lines.push(i18nT("Source: {0}{1}", f.source, f.sourcePath ? ` (${f.sourcePath})` : ''));
    if (f.sourceExcerpt) {
      lines.push('');
      lines.push(...markdownBlockquote(f.sourceExcerpt));
    }
    lines.push('');
    lines.push(f.detail);
    if (f.blockRef) {
      lines.push('');
      lines.push(...markdownBlockquote(f.blockRef));
    }
    if (f.blockRefTable && f.blockRefTable.length > 0) {
      lines.push('');
      lines.push(...markdownTable(f.blockRefTable));
    }
    lines.push('');
  }
  lines.push('---');
  lines.push(i18nTn(summary.total, "Source: Marginalia review — {0} check ({2} conformance, {3} inquiry, {4} execution).", "Source: Marginalia review — {0} checks ({2} conformance, {3} inquiry, {4} execution).", summary.total, '', summary.conformance, summary.inquiry, summary.execution));
  if (summary.externalUnavailable > 0) {
    lines.push('');
    lines.push('*External evidence search not configured — local material only.');
  }
  return lines.join('\n');
}

function fencedCode(code: string, language: string): string {
  return `\`\`\`\`${language}\n${code}\n\`\`\`\``;
}

function renderTable(container: HTMLElement, rows: string[][]): void {
  if (rows.length === 0) return;
  const table = container.createEl('table', { cls: 'marginalia-chat-csv-table' });
  const [headerRow, ...bodyRows] = rows;
  const thead = table.createEl('thead');
  const headTr = thead.createEl('tr');
  for (const cell of headerRow) headTr.createEl('th', { text: i18nT(cell.trim()) });
  const tbody = table.createEl('tbody');
  for (const row of bodyRows) {
    const tr = tbody.createEl('tr');
    for (const cell of row) tr.createEl('td', { text: i18nT(cell.trim()) });
  }
}

/**
 * A real, standalone, self-contained report file — not just the live DOM
 * panel. Written only when the reader saves it from the preview ("Save to
 * Marginalia Exports", see writeExportCopy), under a content-hash name so
 * saving the same findings twice reuses the file. The persistence gap
 * disclosed everywhere else in this file (decisions, Verify baseline) is
 * scoped to the LIVE panel's interactive state; the saved file is static.
 *
 * Deliberately does NOT carry Verify comparison (fixed/regressed tags) —
 * that's live-panel state computed against whatever the panel's own
 * baseline happens to be, and coupling a point-in-time file export to
 * that would need the file write to depend on the panel's internal state
 * at write time. This file is "the findings as of right now," which is
 * what a static export honestly is.
 *
 * Built on the same report library and layout as the review-coordination
 * report: status first, then each failing or open check as an issue (the
 * passage and where it sits, what is wrong, the rule quoted from its
 * source, then a separately labelled suggested revision still awaiting the
 * author), with passed checks and the full check matrix as supporting
 * detail. Light/dark follows the system outside Obsidian and Obsidian's
 * theme inside the preview (THEME_BOOT).
 */
export function findingsToHtml(findings: Finding[], title: string): string {
  const summary = summarizeFindings(findings);
  const typeLabel: Record<FindingTestType, string> = { conformance: i18nT('Conformance'), inquiry: i18nT('Inquiry'), execution: i18nT('Execution') };
  const statusWord: Record<FindingStatus, string> = { pass: i18nT('Pass'), fail: i18nT('Fail'), open: i18nT('Open'), external_unavailable: i18nT('Not checked externally') };
  const sorted = sortFindingsForDisplay(findings);
  const looksUnsourced = (f: Finding) => /house convention|not (independently )?sourced|not specified/i.test(f.source);

  const toIssue = (f: Finding): IssueBlock => {
    const table: Block[] = f.blockRefTable && f.blockRefTable.length > 1
      ? [{ kind: 'figure', spec: { type: 'table', title: i18nT('The table this check depends on'), columns: f.blockRefTable[0].map((label, i) => ({ key: `c${i}`, label })), rows: f.blockRefTable.slice(1).map((row) => Object.fromEntries(row.map((cell, i) => [`c${i}`, cell]))) } }]
      : [];
    const needsAuthor = f.status === 'fail' || f.status === 'open';
    return {
      kind: 'issue',
      heading: f.standard,
      tags: [typeLabel[f.testType], ...(looksUnsourced(f) ? [i18nT('Rule not sourced')] : [])],
      status: statusWord[f.status],
      alert: f.status === 'fail',
      excerpt: f.blockRef ? { text: f.blockRef, where: f.location ? i18nT("Location: {0}", f.location) : i18nT('Location not given by the reviewer') } : undefined,
      explanation: f.detail,
      quotesLabel: i18nT('The rule, quoted from its source'),
      quotes: f.sourceExcerpt ? [{ text: f.sourceExcerpt, cite: f.source, href: f.sourcePath }] : undefined,
      // Without a quoted rule, name its source once (or say it has none).
      blocks: f.sourceExcerpt ? table : [{ kind: 'links', items: [{ label: i18nT("Rule source: {0}", f.source), href: f.sourcePath, note: looksUnsourced(f) ? undefined : i18nT('(rule text not quoted)') }] }, ...table],
      resolution: f.suggestion ? { label: i18nT('Suggested revision'), text: f.suggestion } : undefined,
      decision: needsAuthor ? (f.suggestion ? i18nT('Pending author decision on the suggested revision.') : i18nT('Pending author decision.')) : undefined,
    };
  };

  const attention = sorted.filter((f) => f.status !== 'pass').map(toIssue);
  if (attention.length) attention[0].open = true;
  const passed = sorted.filter((f) => f.status === 'pass').map(toIssue);

  const blocks: Block[] = [];
  if (attention.length) {
    blocks.push({ kind: 'section', heading: i18nT("What needs the author ({0})", attention.length), lede: i18nT('Failed checks come first. Each shows the passage, what is wrong and the rule it was checked against.'), blocks: attention });
  }
  const supporting: Block[] = [];
  if (passed.length) supporting.push({ kind: 'details', summary: i18nT("Checks that passed ({0})", passed.length), blocks: passed });
  supporting.push({
    kind: 'details',
    summary: i18nT("Every check ({0})", findings.length),
    blocks: [{
      kind: 'figure',
      wide: true,
      spec: {
        type: 'table',
        columns: [{ key: 'status', label: i18nT('Status') }, { key: 'type', label: 'Type' }, { key: 'standard', label: i18nT('Checked against') }, { key: 'location', label: i18nT('Location') }, { key: 'source', label: i18nT('Rule source') }],
        rows: sorted.map((f) => ({ status: statusWord[f.status], type: typeLabel[f.testType], standard: f.standard, location: f.location ?? '', source: f.source })),
        maxRows: findings.length,
      },
    }],
  });
  blocks.push({ kind: 'section', heading: i18nT('Supporting detail'), blocks: supporting });

  return renderReportPage({
    title: findingsHeadline(summary, false, { fixed: 0, regressed: 0, stillFailing: 0, newChecks: 0 }),
    subtitle: esc(findingsSubtitle(summary, findings)),
    glance: [
      { label: i18nT('Checks run'), value: summary.total },
      { label: i18nT('Failed'), value: summary.fail, ...(summary.fail ? { tone: 'alert' as const } : {}) },
      { label: i18nT('Open questions'), value: summary.open },
      { label: i18nT('Passed'), value: summary.pass },
    ],
    checks: summary.externalUnavailable > 0 ? [{ level: 'info', text: i18nT('External evidence search is not configured, so inquiry checks used only local material.') }] : [],
    blocks,
    source: `${title} · ${summary.conformance} conformance, ${summary.inquiry} inquiry, ${summary.execution} execution check${summary.execution === 1 ? '' : 's'}`,
    footnote: i18nT('Findings are model-written; rule quotes come from the cited sources'),
    generatedAt: new Date(),
  });
}


function escapeHtmlAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

class WordChangesModal extends Modal {
  private selected = new Set<number>();

  constructor(app: App, private readonly review: WordImport, private readonly save: (selected: Set<number>) => Promise<void>) {
    super(app);
  }

  onOpen(): void {
    this.setTitle(i18nT('Review edits from Word'));
    const body = this.contentEl;
    body.empty();
    body.createEl('p', { text: i18nT("{0} {1} found. Choose the ones to save to your note. Nothing changes until you save.", this.review.proposals.length, this.review.proposals.length === 1 ? 'edit' : 'edits') });
    const action = body.createDiv({ cls: 'marginalia-permission-actions' });
    const saveButton = action.createEl('button', { text: i18nT('Save selected edits'), cls: 'mod-cta' });
    saveButton.disabled = true;
    action.createEl('button', { text: i18nT('Keep note unchanged') }).onclick = () => this.close();
    const error = body.createDiv({ cls: 'mod-warning' });
    for (const proposal of this.review.proposals) {
      const row = body.createDiv({ cls: 'marginalia-permission-card' });
      const label = row.createEl('label');
      const check = label.createEl('input', { type: 'checkbox' });
      const verb = proposal.kind === 'change' ? i18nT('Change') : proposal.kind === 'add' ? i18nT('Add') : i18nT('Remove');
      label.createSpan({ text: i18nT(" {0} this text", verb) });
      check.onchange = () => {
        if (check.checked) this.selected.add(proposal.id);
        else this.selected.delete(proposal.id);
        saveButton.disabled = this.selected.size === 0;
        saveButton.setText(this.selected.size === 1 ? i18nT('Save 1 selected edit') : i18nT("Save {0} selected edits", this.selected.size));
      };
      const show = (name: string, value: string) => {
        row.createDiv({ text: i18nT(name) });
        const content = row.createEl('pre', { text: i18nT(value) });
        content.classList.add('marginalia-pre-wrap');
      };
      if (proposal.before) show(i18nT('In your note'), proposal.before);
      if (proposal.text && proposal.kind !== 'remove') show(i18nT('From Word'), proposal.text);
    }
    saveButton.onclick = () => void (async () => {
      saveButton.disabled = true;
      try { await this.save(new Set(this.selected)); this.close(); }
      catch (cause) { error.setText(i18nT("No edits were saved: {0}", (cause as Error).message)); saveButton.disabled = false; }
    })();
  }
}
