import { toText } from '../../services/toText';
import { D3_V7_SOURCE } from '../d3Vendor';
import { matrixCellText, type MatrixCell } from './matrixCell';
import { CALENDAR_CSS, CALENDAR_SCRIPT, renderCalendar, type CalendarBlock } from './calendar';
import { JOBJAR_CSS, JOBJAR_SCRIPT } from './jobJar';
export type { MatrixCell } from './matrixCell';
import runtimeSource from './runtime.js.txt';
import { isSafeCssColor, readableAccent } from './cssColor';
import editionSans from '../../../assets/fonts/open/Geist-Variable.ttf';
import { normalizeVisualStyle, visualStylePageCss } from '../../services/visualStyles';

import { t as i18nT, tn as i18nTn } from '../../i18n/t';
/**
 * Marginalia Sans, the edition's sans font (scripts/font-editions.mjs):
 * Geist in the free and pro editions, the personal report font in the
 * personal build. Embedded so reports and exported charts look the same on
 * any machine, offline.
 */
export const FONT_FACE = `@font-face{font-family:"Marginalia Sans";src:url(data:font/ttf;base64,${editionSans}) format("truetype");font-weight:100 900;font-style:normal;font-display:block}`;

/**
 * Marginalia's chart and report library: one way to turn numbers into a
 * page a person can take in at a glance, used by every file tool's report
 * and by marginalia_make_report.
 *
 * A report is a ReportSpec (headline, key numbers, things to check, then
 * blocks). Each figure is a FigureSpec; chooseChart() picks its form from
 * the data's shape and the question when the caller says "auto", and
 * decideBehaviour() sets motion and interaction. The page draws itself
 * with the bundled runtime (runtime.js.txt) and d3, offline.
 *
 * Design rules, in one place:
 *  - The headline and every figure title state the finding (Storytelling
 *    with Data); subtitles say what is measured, in what unit, over when.
 *  - Red (--focus) marks only what needs attention; context is grey;
 *    categorical colours (validated palette) only when the series
 *    themselves are the subject.
 *  - Economist layout: red accent bar, y-axis on the right, hairline
 *    horizontal gridlines, direct labels, a source line.
 *  - Every chart has a table twin; tooltips enhance, never gate.
 *  - Motion only where it encodes something, once, never with reduced
 *    motion or in print; dense or exact-value forms are static.
 */

export type ChartType =
  | 'hbar'
  | 'column'
  | 'grouped'
  | 'stacked'
  | 'line'
  | 'area'
  | 'slope'
  | 'dumbbell'
  | 'dot'
  | 'lollipop'
  | 'histogram'
  | 'box'
  | 'strip'
  | 'scatter'
  | 'bubble'
  | 'splom'
  | 'heatmap'
  | 'waffle'
  | 'treemap'
  | 'waterfall'
  | 'bullet'
  | 'gantt'
  | 'ban'
  | 'text'
  | 'table';

export const CHART_TYPES: ChartType[] = [
  'hbar', 'column', 'grouped', 'stacked', 'line', 'area', 'slope', 'dumbbell', 'dot', 'lollipop', 'histogram', 'box', 'strip',
  'scatter', 'bubble', 'splom', 'heatmap', 'waffle', 'treemap', 'waterfall', 'bullet', 'gantt', 'ban', 'text', 'table',
];

/** What the reader needs to do with the figure; drives chooseChart for "auto". */
export type Intent =
  | 'compare'
  | 'rank'
  | 'trend'
  | 'distribution'
  | 'relationship'
  | 'composition'
  | 'change'
  | 'target'
  | 'contribution'
  | 'matrix'
  | 'schedule'
  | 'single'
  | 'exact';

export type Motion = 'grow' | 'draw' | 'fade' | 'none';

export type FigureData = Record<string, any>;

export interface FigureSpec extends FigureData {
  type: ChartType;
  /** The finding, as a sentence ("Legal is the only team below target"). */
  title?: string;
  /** What is measured, unit and period ("Share of goal reached, %, Sept 2026"). */
  subtitle?: string;
  source?: string;
  note?: string;
  /** Keys (labels / series names) to draw in red; everything else is context. */
  focus?: string[];
  palette?: 'emphasis' | 'categorical';
  format?: 'auto' | 'int' | 'pct';
  unit?: string;
  motion?: Motion;
  /** Numbers behind the chart, shown on demand ("Show the numbers"). */
  twin?: { columns: { key: string; label: string; format?: string; unit?: string }[]; rows: FigureData[] };
}

export type Block =
  /**
   * `fold` makes the section expand and collapse: closed by default unless
   * `open`, with `summary` saying what's inside so a closed section still
   * informs ("5 notes, 1 concern"). Print opens every section.
   */
  | { kind: 'section'; heading: string; lede?: string; blocks: Block[]; fold?: { open?: boolean; summary?: string } }
  | { kind: 'figure'; spec: FigureSpec; wide?: boolean }
  | { kind: 'row'; blocks: Block[] }
  | { kind: 'html'; html: string }
  /** The shared item row (docs/template-design): Done, title, lane and reason, source link, due in words, history, goal, one main action, More. `focus` is the page's one tinted band. */
  | { kind: 'items'; items: RowItem[]; today?: string; focus?: boolean; live?: boolean; empty?: string }
  /** `alert` puts the label in the accent; by default a label is neutral, so the accent stays for what needs the reader. */
  /** `plain` is a quiet closing line, not a box: for a page's standing caveat. */
  | { kind: 'note'; label?: string; text: string; alert?: boolean; plain?: boolean }
  /** A plain bulleted list, no box: for short lists that don't need emphasis. */
  | { kind: 'list'; items: { text: string; tag?: BasisTag }[] }
  | { kind: 'cards'; cards: Card[] }
  /** Text the person sends themselves (a follow-up, a reply, questions back): shown whole, with Copy and Open in email in Marginalia. */
  | { kind: 'draft'; label?: string; to?: string; subject?: string; text: string; mail?: boolean }
  | IssueBlock
  | { kind: 'details'; summary: string; blocks: Block[] }
  | { kind: 'links'; items: LinkItem[] }
  | { kind: 'sources'; items: SourceEntry[] }
  | FactsBlock
  | ActionsBlock
  | ParallelBlock
  | MatrixBlock
  | TimelineBlock
  | JournalBlock
  | CalendarBlock
  | GridBlock;

export type { CalendarBlock, CalendarItem, CalendarView } from './calendar';

/**
 * A static table of text with named columns (a day's meetings, an
 * itinerary, who handles what). Rows that need the reader carry the
 * accent; done rows are muted. The first column can be the row's main
 * entry (link, basis tag and a muted second line); `when` columns don't
 * wrap. No script, so it prints and exports as it shows.
 */
export interface GridCell {
  text: string;
  /** Muted second line under the text (the main cell only). */
  sub?: string;
  href?: string;
  tag?: BasisTag;
  /** Show as a status pill; `alert` pills carry the accent. */
  pill?: 'plain' | 'alert';
}
export interface GridBlock {
  kind: 'grid';
  columns: { label: string; when?: boolean }[];
  /** `kw`: the row is the person's to act on (same payload as an actions row; see renderActions). */
  rows: { cells: (GridCell | string)[]; alert?: boolean; done?: boolean; id?: string; kw?: Record<string, unknown> }[];
  /** Full width (`wide`) and the action-table row styling (`actions`). */
  wide?: boolean;
  actions?: boolean;
  /** The first column is the row's main entry (shown as a span or link, with sub and tag). */
  lead?: boolean;
  empty?: string;
}

/**
 * A vertical, scrolling journal: entries newest last, grouped by month with
 * the month label pinned while its entries scroll past. Reads as a story;
 * the horizontal timeline gives the pattern. No animation: the scroll is
 * the motion.
 */
export interface JournalBlock {
  kind: 'journal';
  entries: {
    id?: string; date: string; label?: string; text: string; detail?: string; focus?: boolean; strong?: boolean;
    /** Filter groups this entry belongs to (category, kind). */ groups?: string[];
    /** The person's own words, shown apart from the cleaned-up text when they differ. */ original?: string;
    /** Who wrote the text as shown ("Cleaned up by AI, then edited by you; approved Oct 21"). */ provenance?: string;
    /** Evidence and sources behind the entry. */ links?: { label: string; href?: string }[];
  }[];
  today?: string;
  /** Filter buttons, e.g. the categories and "Strengths"/"Concerns". */
  filters?: string[];
  /** Most recent first, for pages that lead with what is newest. */
  newestFirst?: boolean;
}

/**
 * Dated points in rows (a person's notes by category over a period). Static
 * SVG, no script: `focus` points (concerns) carry the accent, `strong`
 * points are ink, the rest grey. The list under it is the table twin.
 */
export interface TimelineBlock {
  kind: 'timeline';
  title?: string;
  subtitle?: string;
  from: string;
  to: string;
  rows: string[];
  points: { row: string; date: string; label: string; focus?: boolean; strong?: boolean; /** Journal entry to jump to when clicked. */ target?: string }[];
  legend?: { symbol: 'focus' | 'strong' | 'plain'; meaning: string }[];
}

/**
 * A short plain tag beside a value whose basis the reader should know:
 * "From general knowledge, not checked against a source", "Inferred from
 * rows 3 and 5", "Not known". Builders decide when a tag is warranted;
 * the renderer only shows it. `alert` uses the accent (for "Not known").
 */
export interface BasisTag {
  text: string;
  alert?: boolean;
}

/** Label/value pairs: a frame, a decision record's metadata. */
export interface FactsBlock {
  kind: 'facts';
  items: { label: string; value: string; tag?: BasisTag }[];
}

/**
 * Rows of work with an owner and a due date. Overdue and due-today rows
 * carry the accent; `today` (YYYY-MM-DD) is passed in so tests and saved
 * files agree on what "overdue" meant when the page was made.
 */
export interface ActionItem {
  text: string;
  owner?: string;
  due?: string;
  status?: string;
  done?: boolean;
  /** Why the step matters: what it could change. Shown under the step. */
  why?: string;
  source?: string;
  href?: string;
  tag?: BasisTag;
  /** Anchor id for the row, so a calendar day can jump to it. */
  id?: string;
  /** The obligation record this row shows (Marginalia/Work state/obligations.sqlite), so Done, Move date and Hand off reach it. */
  record?: string;
  /** The record's updated_at when the page was made: a record that changed since is never overwritten. */
  seen?: string;
  /** Who the item is owed to or by, kept when the person adds it to their list. */
  counterparty?: string;
  /** Their email address, so a suggested message (Remind, Tell) opens addressed. */
  email?: string;
  /** The day the work is planned for (not a deadline): Hold time puts the block on it. */
  plan?: string;
  /** The person is waiting on the owner: Remind is offered whatever the date. */
  waiting?: boolean;
  /** Working days waited so far and since when: drawn as a bar in a Waiting column. */
  waited?: { days: number; since: string };
}
export interface RowItem {
  id: string;
  title: string;
  lane?: 'to_you' | 'team' | 'copied';
  lane_reason?: string;
  source?: { label: string; href?: string };
  due?: string;
  done?: boolean;
  /** Shown only when something happened: moved, handed off, asked twice. */
  history?: { at: string; what: string; by?: string }[];
  goal?: string;
  /** Why it is first, in words ("Dana is blocked on you"). */
  why?: string;
  part?: string;
  status?: string;
  waiting_on?: string;
  since?: string;
  opportunity?: { time: string; evidence: string };
  action?: { label: string; href?: string };
  record?: string;
  seen?: string;
  /** Next steps beside the main action (Raise my hand, Not this time, Keep for my brag sheet). */
  buttons?: { label: string; do: Record<string, unknown> }[];
}
export interface ActionsBlock {
  kind: 'actions';
  items: ActionItem[];
  /**
   * These rows are the person's own work: Marginalia offers Done, Move date, Hand off or Add to my list on
   * each (services/pageActions.ts), and a row with no source says so. Off for rows that are not theirs to
   * tick, such as asks written for a manager.
   */
  live?: boolean;
  today?: string;
  empty?: string;
  /** Where every row came from, said once under the table instead of on each row (e.g. steps a report suggests). */
  origin?: string;
}

/**
 * Two aligned text columns: source and translation, before and after,
 * claim A and claim B. `diff` marks word changes between the columns.
 */
export interface ParallelBlock {
  kind: 'parallel';
  leftLabel: string;
  rightLabel: string;
  rows: { left: string; right: string; note?: string; diff?: boolean; alert?: boolean }[];
}

/**
 * Rows by columns of short categorical cells (++ + 0 - --, or words),
 * with a legend. `focus` rows carry the accent, as diagnostic evidence
 * does in a hypothesis matrix.
 */
export interface MatrixBlock {
  kind: 'matrix';
  columns: string[];
  /** Heading over the row labels (e.g. "Option"); empty by default. */
  corner?: string;
  rows: { label: string; cells: MatrixCell[]; focus?: boolean; tag?: BasisTag }[];
  legend?: { symbol: string; meaning: string }[];
}

/**
 * One quotation beside the claim it supports. `cite` names who said it
 * (reviewer, source file, model role); `ref` is the comment ID, round or
 * version; `where` is the location in that source. A paraphrase is shown
 * without quotation marks and labelled, so it never reads as a quote.
 * `flag` marks a quote that needs the reader (e.g. "Not found in source").
 */
export interface IssueQuote {
  text: string;
  cite: string;
  ref?: string;
  where?: string;
  href?: string;
  paraphrase?: boolean;
  flag?: string;
  /** The report source this quote comes from: its caveats sit beside the citation and link to its entry. */
  sourceId?: string;
  caveats?: SourceCaveatBadge[];
}

/**
 * One substantive issue, laid out as the review-coordination report does:
 * the passage and where it sits, what the problem is, the attributed
 * evidence, then a separately labelled proposed resolution and the decision
 * still needed. Issues render as an accordion, one open at a time.
 */
export interface IssueBlock {
  kind: 'issue';
  heading: string;
  /** Short labels in the closed row (reviewer names, test type). */
  tags?: string[];
  /** One word or phrase for the issue's state ("Fail", "Pending decision"). */
  status?: string;
  /** Red marks only issues that need the reader. */
  alert?: boolean;
  excerpt?: { text: string; where?: string; label?: string };
  explanation?: string;
  /** Kicker over the explanation; "The issue" by default (review reports). */
  explanationLabel?: string;
  quotes?: IssueQuote[];
  quotesLabel?: string;
  resolution?: { text: string; label?: string; rationale?: string };
  /** What the author still has to decide, or the recorded decision. */
  decision?: string;
  blocks?: Block[];
  open?: boolean;
  /** Tags that need the reader ("Elena · by Oct 7"); shown before `tags`, in the accent. */
  alertTags?: string[];
  /** Where the item came from, as one line ("From: subject · sender · date"). */
  where?: string;
  whereHref?: string;
  /** Text the reader may send as is: shown with a Copy button. `id` must be unique on the page. */
  /** `mail`: the draft is a message; Marginalia adds Open in email (services/pageActions.ts). */
  draft?: { text: string; id: string; label?: string; mail?: { to?: string; subject?: string } };
}

export interface LinkItem {
  label: string;
  href?: string;
  note?: string;
  /** Warnings on the source this link opens, shown beside it (see SourceCaveatBadge). */
  caveats?: SourceCaveatBadge[];
  sourceId?: string;
}

/**
 * A source warning shown beside a citation (research-evidence caveat-lector):
 * `computed` labels come from the evidence explorer's code (Copy, Shared
 * origin, Sole support...), `model` ones are judgment with a stated reason.
 * The badge links to the source's entry in "Where this comes from", where
 * the full reason sits.
 */
export interface SourceCaveatBadge {
  label: string;
  why: string;
  basis: 'computed' | 'model';
}

/** One checked source in "Where this comes from", anchored so citations can link to it. */
export interface SourceEntry {
  id: string;
  text: string;
  basis: string;
  detail?: string;
  caveats?: SourceCaveatBadge[];
  alert?: boolean;
}

/** A small titled panel (one per data column, for example): a figure plus escaped HTML details. */
export interface Card {
  title: string;
  /** Escaped HTML shown beside the title (a "7% missing" pill, for example). */
  badge?: string;
  kind?: string;
  figure?: FigureSpec;
  /** Escaped HTML under the figure. */
  html?: string;
}

export interface ReportSpec {
  title: string;
  /**
   * Trusted HTML, written as-is (muted spans, file links). Every caller escapes outside text with esc()
   * first; an agent's artifact never sets it. The preview's frame policy is the backstop if one forgets.
   */
  subtitle?: string;
  /** One line, first thing under the headline: the next action or the bottom line. Plain text. */
  lead?: string;
  /** Rendered with the accent when the lead is something the reader must act on or is "Not known". */
  leadAlert?: boolean;
  /**
   * The one step the reader should take first, shown under the lead with
   * what it would change. Marginalia offers Add to my list on it.
   */
  next?: { text: string; why?: string; owner?: string; due?: string; href?: string };
  /** "What this is based on", above the key numbers: what was read, what wasn't available, what comes from general knowledge. Plain text. */
  basis?: string;
  /** Where the work is in a staged process (the knowledge-work loop). */
  stage?: { stages: string[]; current: string };
  /**
   * Key numbers. On a dashboard each is a tile, after the monitors' big
   * numbers: `change` ("+12%") against `compare` ("vs previous 30 days"),
   * and `base` for the numbers behind it ("1,204 of 9,880 records").
   */
  glance?: { label: string; value: string | number; tone?: 'alert'; change?: string; compare?: string; base?: string }[];
  checks?: { level: string; text: string; action?: string }[];
  /** economist (default), reuters, nyt or clean: see src/services/visualStyles.ts. */
  style?: string;
  /** Custom design tokens (from editorialDesign.pageTokensFor); replace the style's colours. */
  pageTokens?: { light: import('../../services/visualStyles').PageTokens; dark: import('../../services/visualStyles').PageTokens };
  /** dashboard: key-number cards, then each figure and folded section in its own card. */
  layout?: 'page' | 'dashboard';
  /** false drops the "On this page" rail: short pages whose folded groups already act as contents. */
  toc?: boolean;
  /** Dashboard only. landscape (default): wide screen, figures two to a row; portrait: one column for a page or phone. Also sets the printed page. */
  orientation?: 'landscape' | 'portrait';
  blocks: Block[];
  source: string;
  tool?: string;
  generatedAt?: Date;
  /** Replaces the footer's provenance line; say plainly when a model wrote the content. */
  footnote?: string;
}

// ---------------------------------------------------------------------------
// Choosing the form
// ---------------------------------------------------------------------------

export interface Shape {
  intent?: Intent;
  /** Rows of categories or items. */
  items?: number;
  /** Numeric values per item (1 = a simple compare; 2 = before/after). */
  measures?: number;
  /** Series over an ordered x (time, steps). */
  series?: number;
  points?: number;
  /** Raw values for a distribution. */
  values?: number;
  groups?: number;
  numericColumns?: number;
  hasSize?: boolean;
  hasTarget?: boolean;
  hierarchy?: boolean;
  parts?: number;
}

/**
 * Picks the chart form from the question and the data's shape. Encodes the
 * gallery's "use when" rules and the dataviz form heuristics: a single
 * number is a big number, not a one-bar chart; never a pie; more than
 * ~7 classes that all matter is a table; a trend needs three points; two
 * points per item is a slope or dumbbell.
 */
export function chooseChart(shape: Shape): { type: ChartType; why: string } {
  const items = shape.items ?? 0;
  switch (shape.intent) {
    case 'single':
      return { type: 'ban', why: 'one number answers the question' };
    case 'exact':
      return { type: 'table', why: 'readers need exact values to look up' };
    case 'trend': {
      const points = shape.points ?? 0;
      if (points === 2) return { type: 'slope', why: 'only two points in time: a slope shows the change directly' };
      if (points < 3) return { type: 'table', why: 'fewer than three points in time is a list, not a trend' };
      return (shape.series ?? 1) > 1 ? { type: 'line', why: 'change over time for several series' } : { type: 'area', why: 'change over time for one series' };
    }
    case 'distribution': {
      if ((shape.groups ?? 0) > 1) return { type: 'box', why: 'compares spread across groups' };
      if ((shape.values ?? 0) < 20) return { type: 'strip', why: 'few values: show each one rather than bins' };
      return { type: 'histogram', why: 'the shape of many values' };
    }
    case 'relationship':
      if ((shape.numericColumns ?? 2) > 2 && !shape.hasSize) return { type: 'splom', why: 'every pair among several number columns' };
      return shape.hasSize ? { type: 'bubble', why: 'two numbers plus a size' } : { type: 'scatter', why: 'how two numbers move together' };
    case 'composition':
      if (shape.hierarchy || (shape.parts ?? 0) > 8) return { type: 'treemap', why: 'many parts of one whole' };
      if ((shape.parts ?? 0) === 1) return { type: 'waffle', why: 'one share of a whole, made countable' };
      return { type: 'stacked', why: 'parts of a whole (never a pie: bars are easier to compare)' };
    case 'change':
      return items > 8 ? { type: 'dumbbell', why: 'before and after for many items' } : { type: 'slope', why: 'before and after for a few items' };
    case 'target':
      return { type: 'bullet', why: 'actual against target' };
    case 'contribution':
      return { type: 'waterfall', why: 'how steps add up to a total' };
    case 'matrix':
      return { type: 'heatmap', why: 'a grid of values across two categories' };
    case 'schedule':
      return { type: 'gantt', why: 'phases over time' };
    case 'rank':
    case 'compare':
    default:
      if (items <= 1) return { type: 'ban', why: 'a single value is a number, not a one-bar chart' };
      if ((shape.measures ?? 1) === 2) return { type: 'dumbbell', why: 'two values per item' };
      if ((shape.series ?? 1) > 1) return { type: 'grouped', why: 'a few series per category' };
      if (items > 25) return { type: 'dot', why: 'many categories: dots use less ink than bars' };
      return { type: 'hbar', why: 'comparing categories (horizontal leaves room for labels)' };
  }
}

/**
 * Motion and interaction for a figure. Motion only where movement encodes
 * the data (bars grow from the baseline, lines draw through time, dots
 * appear) and only when the figure is small enough for it to read as
 * meaning rather than noise; exact-value and dense forms stay still.
 */
export function decideBehaviour(spec: FigureSpec, figureIndex: number): Motion {
  if (spec.motion) return spec.motion;
  const marks = countMarks(spec);
  // Animate the first few figures only; a page where everything moves is noise.
  if (figureIndex > 8) return 'none';
  switch (spec.type) {
    case 'hbar':
    case 'column':
    case 'grouped':
    case 'stacked':
    case 'histogram':
    case 'waterfall':
    case 'bullet':
    case 'gantt':
    case 'waffle':
    case 'lollipop':
      return marks <= 80 ? 'grow' : 'none';
    case 'line':
    case 'area':
    case 'slope':
    case 'dumbbell':
      return marks <= 300 ? 'draw' : 'none';
    case 'scatter':
    case 'bubble':
    case 'strip':
    case 'splom':
      return marks <= 600 ? 'fade' : 'none';
    default:
      return 'none'; // tables, text, big numbers, heatmaps, treemaps, boxes, dot plots
  }
}

function countMarks(spec: FigureSpec): number {
  if (Array.isArray(spec.rows)) return spec.rows.length * Math.max(1, Array.isArray(spec.keys) ? spec.keys.length : 1);
  if (Array.isArray(spec.series)) return (spec.series as FigureData[]).reduce((n: number, s) => n + (Array.isArray(s.values) ? s.values.length : 0), 0);
  if (Array.isArray(spec.points)) return spec.points.length;
  if (Array.isArray(spec.bins)) return spec.bins.length;
  if (Array.isArray(spec.values)) return spec.values.length;
  return 0;
}

// ---------------------------------------------------------------------------
// Rendering a report page
// ---------------------------------------------------------------------------

/**
 * The report accent (--focus): Marginalia's red by default, or the
 * Obsidian accent the user chose. The plugin sets it from Obsidian's
 * --interactive-accent before rendering; the analysis MCP server gets it
 * through MARGINALIA_REPORT_ACCENT. Only plain colour values are accepted,
 * since it is written into the page's CSS.
 */
let reportAccent: string | undefined;

export function setReportAccent(value: string | undefined | null): void {
  const color = String(value ?? '').trim();
  reportAccent = color && isSafeCssColor(color) ? color : undefined;
}

/** Light and dark page surfaces the accent sits on (see VIZ_CSS --bg/--panel). */
export const LIGHT_SURFACES = ['#F5F4EF', '#FFFFFF'];
export const DARK_SURFACES = ['#16181B', '#1D2024'];

/**
 * The accent marks what needs the reader, so it has to read clearly as
 * text in both themes: each theme gets its own shade, adjusted to at least
 * 4.5:1 against that theme's surfaces with the hue kept.
 */
function accentCss(): string {
  if (!reportAccent) return '';
  const light = readableAccent(reportAccent, LIGHT_SURFACES) ?? reportAccent;
  const dark = readableAccent(reportAccent, DARK_SURFACES) ?? reportAccent;
  return `:root{--focus:${light};--focus-soft:color-mix(in srgb,${light} 14%,var(--bg))}:root[data-theme="dark"]{--focus:${dark};--focus-soft:color-mix(in srgb,${dark} 22%,var(--bg))}`;
}

export function esc(value: unknown): string {
  return toText(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Hrefs come from model or tool output, so only relative paths, absolute
 * filesystem paths and web/file/app links survive; anything else (a
 * javascript: URL, for one) becomes plain text.
 */
export function safeHref(href: string | undefined): string | undefined {
  const value = String(href ?? '').trim();
  if (!value) return undefined;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value);
  // obsidian: opens a vault note (where 1:1 promises live); nothing else is added.
  if (scheme && !/^(https?|file|app|obsidian)$/i.test(scheme[1]) && !/^[a-z]:[\\/]/i.test(value)) return undefined;
  return /%[0-9a-f]{2}/i.test(value) ? value : encodeURI(value);
}

function linkOrText(label: string, href: string | undefined, cls = ''): string {
  const safe = safeHref(href);
  return safe ? `<a${cls ? ` class="${cls}"` : ''} href="${esc(safe)}"${safe.startsWith('#') ? '' : ' data-kw-open'}>${esc(label)}</a>` : `<span${cls ? ` class="${cls}"` : ''}>${esc(label)}</span>`;
}

function renderQuote(q: IssueQuote): string {
  const meta = [q.ref, q.where].filter(Boolean).map((m) => esc(m)).join(' · ');
  const text = q.paraphrase ? esc(q.text) : `\u201C${esc(q.text)}\u201D`;
  return (
    `<figure class="mv-quote${q.flag ? ' flagged' : ''}">` +
    `<blockquote${q.paraphrase ? ' class="paraphrase"' : ''}>${q.paraphrase ? '<span class="mv-kicker">Paraphrase</span>' : ''}${text}</blockquote>` +
    `<figcaption>${linkOrText(q.cite, q.href ?? (q.sourceId ? `#${sourceAnchor(q.sourceId)}` : undefined), 'who')}${meta ? `<span class="ref">${meta}</span>` : ''}${caveatBadges(q.caveats, q.sourceId)}${q.flag ? `<span class="pill alert">${esc(q.flag)}</span>` : ''}</figcaption>` +
    `</figure>`
  );
}

/** Anchor of a source's entry in "Where this comes from". */
export function sourceAnchor(id: string): string {
  return `src-${String(id).replace(/[^A-Za-z0-9_-]+/g, '-')}`;
}

/**
 * Short warning badges beside a citation. Each links to the source's entry,
 * where the full reason sits; the reason is also in the accessible name so
 * a screen reader hears it without following the link.
 */
function caveatBadges(caveats: SourceCaveatBadge[] | undefined, sourceId: string | undefined): string {
  // Beside a citation the reader gets the two warnings that most change its weight; the rest wait in the entry.
  const shown = [...(caveats ?? [])].filter((c) => c.label !== 'Unused').sort((a, b) => caveatRank(a) - caveatRank(b));
  if (!shown.length) return '';
  const href = sourceId ? `#${esc(sourceAnchor(sourceId))}` : '';
  const badges = shown.slice(0, 2).map((c) => {
    const cls = `mv-caveat${c.basis === 'model' ? ' judged' : ''}`;
    const hint = plainCaveat(c);
    const name = i18nT("Source warning: {0}. {1}{2}", c.label, hint, c.basis === 'model' ? i18nT(" (judgment)") : '');
    return href
      ? `<a class="${cls}" href="${href}" title="${esc(hint)}" aria-label="${esc(name)}">${esc(c.label)}</a>`
      : `<span class="${cls}" title="${esc(hint)}" aria-label="${esc(name)}">${esc(c.label)}</span>`;
  });
  const more = shown.length - 2;
  if (more > 0) badges.push(href ? `<a class="mv-caveat more" href="${href}" aria-label="${more} more source warning${more === 1 ? '' : 's'}">+${more}</a>` : `<span class="mv-caveat more">+${more}</span>`);
  return `<span class="mv-caveats">${badges.join('')}</span>`;
}

/**
 * What each computed label means for the reader, in plain words. The labels
 * themselves stay exactly as the evidence code returns them (caveat-lector).
 */
const CAVEAT_MEANING: Record<string, string> = {
  'Sole support': 'The only source for a claim: if it is wrong, the claim falls.',
  Hinge: 'The leading answer changes without this source.',
  Copy: 'A copy of another source: counts as one voice, not two.',
  'Shared origin': 'Repeats the same original account: not independent confirmation.',
  Contested: 'Another source disagrees with it.',
  'Lone dissent': 'Stands against the other sources. That does not make it wrong.',
  'Old or undated': 'May be out of date.',
  Unused: 'Collected but not cited.',
};
const CAVEAT_ORDER = ['Sole support', 'Hinge', 'Copy', 'Shared origin', 'Contested', 'Lone dissent', 'Old or undated'];
function caveatRank(c: SourceCaveatBadge): number {
  const i = CAVEAT_ORDER.indexOf(c.label);
  return c.basis === 'computed' && i >= 0 ? i : CAVEAT_ORDER.length;
}
function plainCaveat(c: SourceCaveatBadge): string {
  return (c.basis === 'computed' && CAVEAT_MEANING[c.label]) || c.why;
}

const BASIS_LABEL: Record<string, string> = {
  evidence: 'From a source',
  inference: 'Inferred',
  model_knowledge: 'Model knowledge, not checked',
  general_knowledge: 'Model knowledge, not checked',
  assumption: 'Assumption',
};

function renderSources(items: SourceEntry[]): string {
  return `<ol class="mv-sources">${items.map((s) => {
    // Plain meaning first, then the specific reason; computed or judgment says who decided it.
    const caveats = [...(s.caveats ?? [])].sort((a, b) => caveatRank(a) - caveatRank(b)).map((c) => {
      const meaning = c.basis === 'computed' ? CAVEAT_MEANING[c.label] : undefined;
      return `<li><span class="mv-caveat${c.basis === 'model' ? ' judged' : ''}">${esc(c.label)}</span> ${meaning ? `${esc(meaning)} <span class="muted">${esc(c.why)}</span>` : esc(c.why)} <span class="muted">· ${c.basis === 'computed' ? 'computed' : 'judgment'}</span></li>`;
    }).join('');
    return (
      `<li id="${esc(sourceAnchor(s.id))}"${s.alert ? ' class="alert"' : ''}><span class="mv-src-basis b-${esc(s.basis)}">${esc(BASIS_LABEL[s.basis] ?? s.basis)}</span>` +
      `<p class="mv-src-text">${esc(s.text)}</p>${s.detail ? `<p class="muted">${esc(s.detail)}</p>` : ''}${caveats ? `<ul class="mv-src-caveats">${caveats}</ul>` : ''}</li>`
    );
  }).join('')}</ol>`;
}

function renderTag(tag: BasisTag | undefined): string {
  return tag?.text ? ` <span class="mv-basis-tag${tag.alert ? ' alert' : ''}">${esc(tag.text)}</span>` : '';
}

/** Word-level diff (longest common subsequence). Long texts skip the marks rather than hang the page. */
export function wordDiff(before: string, after: string): { left: string; right: string } {
  const a = before.split(/(\s+)/);
  const b = after.split(/(\s+)/);
  if (a.length * b.length > 250_000) return { left: esc(before), right: esc(after) };
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  let i = 0;
  let j = 0;
  let left = '';
  let right = '';
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { left += esc(a[i]); right += esc(b[j]); i += 1; j += 1; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { left += /^\s+$/.test(a[i]) ? esc(a[i]) : `<del>${esc(a[i])}</del>`; i += 1; }
    else { right += /^\s+$/.test(b[j]) ? esc(b[j]) : `<ins>${esc(b[j])}</ins>`; j += 1; }
  }
  for (; i < a.length; i += 1) left += /^\s+$/.test(a[i]) ? esc(a[i]) : `<del>${esc(a[i])}</del>`;
  for (; j < b.length; j += 1) right += /^\s+$/.test(b[j]) ? esc(b[j]) : `<ins>${esc(b[j])}</ins>`;
  return { left, right };
}

function renderFacts(b: FactsBlock): string {
  return `<dl class="mv-facts">${b.items.map((f) => `<div><dt>${esc(f.label)}</dt><dd>${esc(f.value)}${renderTag(f.tag)}</dd></div>`).join('')}</dl>`;
}

/** "overdue" | "today" | "" for an ISO date against today's ISO date. Undated or done items are never late. */
export function dueState(due: string | undefined, today: string, done?: boolean): 'overdue' | 'today' | '' {
  if (done || !due || !/^\d{4}-\d{2}-\d{2}/.test(due)) return '';
  const d = due.slice(0, 10);
  if (d < today) return 'overdue';
  return d === today ? 'today' : '';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-10-01" → "Oct 1" (or "Oct 1, 2025" outside today's year). Anything else is shown as given. */
export function shortDate(iso: string, today: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const label = `${MONTHS[Number(m[2]) - 1] ?? m[2]} ${Number(m[3])}`;
  return m[1] === today.slice(0, 4) ? label : `${label}, ${m[1]}`;
}

/** A short stable key for a row with no record: the same text and owner give the same key on every render. */
/** The payload a live row carries for Marginalia's Done / Move date / Hand off / Add to my list (services/pageActions.ts). */
export function actionPayload(item: { text: string; owner?: string; due?: string; done?: boolean; record?: string; seen?: string; counterparty?: string; email?: string; href?: string; plan?: string; waiting?: boolean }): Record<string, unknown> {
  return { k: item.record ?? `t-${rowKey(item.text, item.owner)}`, t: item.text, o: item.owner ?? '', d: item.due?.slice(0, 10) ?? '', c: item.counterparty ?? '', x: Boolean(item.done), ...(item.email ? { e: item.email } : {}), ...(item.href ? { h: item.href } : {}), ...(item.plan ? { p: item.plan.slice(0, 10) } : {}), ...(item.waiting ? { w: true } : {}), ...(item.record ? { r: item.record, s: item.seen ?? '' } : {}) };
}

export function rowKey(text: string, owner?: string): string {
  let h = 2166136261;
  for (const ch of `${text}\u0000${owner ?? ''}`) { h ^= ch.codePointAt(0)!; h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(36);
}

function renderDraft(b: { label?: string; to?: string; subject?: string; text: string; mail?: boolean }): string {
  const meta = [b.label || i18nT('Draft'), b.to ? i18nT("To: {0}", b.to) : '', b.subject ? i18nT("Subject: {0}", b.subject) : ''].filter(Boolean).map(esc).join(' · ');
  return `<div class="mv-draft" data-kw-draft${b.mail || b.to ? ' data-kw-mail="1"' : ''} data-to="${esc(b.to ?? '')}" data-subject="${esc(b.subject ?? '')}"><p class="mv-draft-meta">${meta}</p><pre class="mv-draft-text">${esc(b.text)}</pre><p class="muted mv-draft-note">Not sent. You send it.</p><div class="mv-draft-ctl"></div></div>`;
}

/** Working days a wait may run before its bar carries the accent. */
export const STALE_DAYS = 3;

const LANE_LABEL = { to_you: 'To you', team: 'Your team', copied: 'Copied' } as const;
const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Due in words near today: Today, Tomorrow, Thu; dates beyond a week; overdue says by how much. */
/** A page button: one click to the next step (pageActions.ts wires it in Marginalia; a saved copy shows the fallback text instead). */
export function doButton(label: string, payload: Record<string, unknown>, primary = false): string {
  return `<button type="button" class="mv-do${primary ? ' primary' : ''}" data-kw-do="${esc(JSON.stringify(payload))}">${esc(label)}</button>`;
}
export function dueWords(due: string | undefined, today: string): string {
  if (!due) return '';
  const n = Math.round((Date.parse(`${due.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 864e5);
  if (Number.isNaN(n)) return '';
  if (n < 0) return i18nTn(-n, "Overdue {0} day", "Overdue {0} days", -n);
  if (n === 0) return i18nT('Due today');
  if (n === 1) return i18nT('Tomorrow');
  if (n < 7) return WEEKDAY[new Date(`${due.slice(0, 10)}T00:00:00Z`).getUTCDay()];
  return shortDate(due, today);
}
/** The history hint: only when something happened that changes what the person does. */
export function historyHint(h: RowItem['history'], today: string): string {
  const ev = h ?? [];
  const moved = ev.filter((e) => /^moved\b/i.test(e.what));
  const asked = ev.filter((e) => /^asked\b/i.test(e.what)).length;
  const handed = ev.find((e) => /^handed off\b/i.test(e.what));
  const parts: string[] = [];
  if (moved.length) parts.push(i18nT("Moved {0} (from {1})", moved.length === 1 ? 'once' : moved.length === 2 ? 'twice' : i18nT("{0} times", moved.length), shortDate(moved[0].at, today)));
  if (handed) parts.push(handed.what.charAt(0).toUpperCase() + handed.what.slice(1));
  if (asked >= 2) parts.push(asked === 2 ? i18nT('Asked twice') : i18nT("Asked {0} times", asked));
  return parts.join(' · ');
}
function renderItems(b: Extract<Block, { kind: 'items' }>): string {
  const today = b.today ?? new Date().toISOString().slice(0, 10);
  if (!b.items.length) return `<p class="mv-empty">${esc(b.empty ?? i18nT('Nothing here.'))}</p>`;
  const rows = b.items.map((i) => {
    const state = dueState(i.due, today, i.done);
    const act = b.live && i.lane !== 'copied' ? actionPayload({ text: i.title, due: i.due, done: i.done, record: i.record, seen: i.seen, href: i.source?.href, waiting: Boolean(i.waiting_on) }) : undefined;
    const alert = Boolean(state) || Boolean(i.why && /blocked/.test(i.why));
    const due = dueWords(i.due, today);
    const hist = historyHint(i.history, today);
    const src = i.source ? (safeHref(i.source.href) ? `<a href="${esc(safeHref(i.source.href)!)}" data-kw-open>${esc(i.source.label)}</a>` : esc(i.source.label)) : '<span class="muted">source not recorded</span>';
    const tags = [
      due ? `<span class="mv-row-due${state ? ' alert' : ''}">${esc(due)}</span>` : '',
      i.waiting_on ? `<span>Waiting on ${esc(i.waiting_on)}${i.since ? ` since ${esc(shortDate(i.since, today))}` : ''}</span>` : '',
      i.why && !(due && /^(due today|overdue)/i.test(i.why)) ? `<span class="mv-row-why">${esc(i.why.charAt(0).toUpperCase() + i.why.slice(1))}</span>` : '',
      i.part ? `<span>${esc(i.part.charAt(0).toUpperCase() + i.part.slice(1))}</span>` : '',
      hist ? `<span class="mv-row-hist">${esc(hist)}</span>` : '',
      i.goal ? `<span class="mv-row-goal">Goal ${esc(i.goal)}</span>` : '',
      i.opportunity ? `<span>${esc(i.opportunity.time)} · creates ${esc(i.opportunity.evidence)}</span>` : '',
    ].filter(Boolean).join('');
    const main = i.action && safeHref(i.action.href) ? `<a class="mv-row-open" href="${esc(safeHref(i.action.href)!)}" data-kw-open>${esc(i.action.label)}</a>` : i.action ? doButton(i.action.label, { do: 'ask', prompt: `${i.action.label}: "${i.title}". Do not send anything.` }) : '';
    const local = act ? `<label class="mv-local-done"><input type="checkbox" data-local-done="${esc(String(act.k))}"${i.done ? ' checked' : ''} aria-label="${esc(i18nT("Done: {0}", i.title))}"></label>` : '';
    return `<li class="mv-row${alert ? ' alert' : ''}${i.done ? ' done' : ''}${i.lane === 'copied' ? ' copied' : ''}" id="${esc(i.id)}"${act ? ` data-kw="${esc(JSON.stringify(act))}"` : ''}>`
      + `<span class="mv-row-done">${local}</span>`
      + `<div class="mv-row-main"><p class="mv-row-title">${alert && !i.done ? '<span class="mv-cal-bang"><span aria-hidden="true">!</span><span class="mv-cal-sr">Needs you: </span></span> ' : ''}${esc(i.title)}</p>`
      + `<p class="mv-row-meta"><span class="mv-row-lane">${i.lane ? LANE_LABEL[i.lane] : i18nT('To you')}</span>${i.lane_reason ? ` · ${esc(i.lane_reason)}` : ''} · ${src}</p>`
      + `${tags ? `<p class="mv-row-tags">${tags}</p>` : ''}</div>`
      + `<div class="mv-row-act">${main}${(i.buttons ?? []).map((x) => doButton(x.label, x.do)).join('')}${act ? '<details class="mv-more"><summary>More</summary><div class="mv-act-ctl"></div></details>' : ''}</div></li>`;
  });
  return `<ul class="mv-rows${b.focus ? ' focus' : ''}">${rows.join('')}</ul>`;
}

function renderActions(b: ActionsBlock): string {
  const today = b.today ?? new Date().toISOString().slice(0, 10);
  if (!b.items.length) return `<p class="mv-empty">${esc(b.empty ?? i18nT('Nothing to do here.'))}</p>`;
  // A status column only when some open item has a status to show.
  const withStatus = b.items.some((i) => !i.done && i.status);
  const withOwner = b.items.some((i) => i.owner);
  // No dates and nothing done: an empty When column only costs the reader width.
  const withWhen = b.items.some((i) => i.due || i.done);
  // How long each wait has run, as a bar scaled to the longest: the eye goes to whom to chase first.
  const longest = Math.max(0, ...b.items.map((i) => i.waited?.days ?? 0));
  const withAge = longest > 0 || b.items.some((i) => i.waited);
  const rows = b.items.map((item) => {
    const state = dueState(item.due, today, item.done);
    const when = item.done ? 'Done' : state === 'overdue' ? i18nT("Overdue since {0}", shortDate(item.due ?? '', today)) : state === 'today' ? i18nT('Due today') : item.due ? shortDate(item.due, today) : '';
    // What a row offers the person (pageActions.ts adds the buttons when Marginalia shows the page; a saved copy stays plain).
    const act = b.live && actionPayload(item);
    // A saved copy opened outside Marginalia keeps a plain tick box, remembered in that browser only.
    const local = act ? `<label class="mv-local-done"><input type="checkbox" data-local-done="${esc(String(act.k))}"${item.done ? ' checked' : ''} aria-label="${esc(i18nT("Done: {0}", item.text))}"></label>` : '';
    return (
      `<tr class="${state ? 'alert' : ''}${item.done ? ' done' : ''}"${item.id ? ` id="${esc(item.id)}"` : ''}${act ? ` data-kw="${esc(JSON.stringify(act))}"` : ''}>` +
      `<td>${local}${linkOrText(item.text, item.href)}${renderTag(item.tag)}${item.why ? `<div class="mv-why">${esc(item.why)}</div>` : ''}${item.source ? `<div class="muted">${esc(item.source)}</div>` : act && !b.origin ? '<div class="muted mv-nosrc">Source not recorded. Check before acting.</div>' : ''}${act ? '<div class="mv-act-ctl"></div>' : ''}</td>` +
      (withOwner ? `<td>${esc(item.owner ?? '')}</td>` : '') +
      (withAge ? `<td class="mv-age-cell">${item.waited ? `<span class="mv-age${item.waited.days >= STALE_DAYS && !item.done ? ' stale' : ''}" title="${esc(i18nT("Since {0}", shortDate(item.waited.since, today)))}"><span class="mv-age-bar" style="width:${longest ? Math.max(4, Math.round((64 * item.waited.days) / longest)) : 4}px"></span><span class="mv-age-n">${item.waited.days === 0 ? 'today' : `${item.waited.days} ${item.waited.days === 1 ? 'day' : 'days'}`}</span></span>` : ''}</td>` : '') +
      (withWhen ? `<td class="mv-when">${esc(when)}</td>` : '') +
      (withStatus ? `<td>${esc(item.done ? '' : item.status ?? '')}</td>` : '') +
      `</tr>`
    );
  });
  const head = `<tr><th>What</th>${withOwner ? '<th>Who</th>' : ''}${withAge ? '<th title="Working days">Waiting</th>' : ''}${withWhen ? '<th>When</th>' : ''}${withStatus ? '<th>Status</th>' : ''}</tr>`;
  const table = `<div class="mv-scroll"><table class="mv-table wide mv-actions"><thead>${head}</thead><tbody>${rows.join('')}</tbody></table></div>`;
  if (!b.live) return table;
  // The open steps as a plain checklist, to paste into notes, email or a tracker.
  const list = b.items.map((i) => `${i.done ? '[x]' : '[ ]'} ${i.text}${[i.owner, i.due ? shortDate(i.due, today) : ''].filter(Boolean).length ? ` (${[i.owner, i.due ? shortDate(i.due, today) : ''].filter(Boolean).join(', ')})` : ''}${i.why ? `
    Why: ${i.why}` : ''}`).join('\n');
  const id = `cl-${rowKey(list)}`;
  return `${table}<p class="mv-list-ctl">${b.origin ? `<span class="muted">${esc(b.origin)}</span> ` : ''}<button class="copy" type="button" data-copy="${id}">Copy as checklist</button></p><pre id="${id}" hidden>${esc(list)}</pre>`;
}

/** The one step to take first: under the lead, before the numbers. A live row, so Marginalia offers Add to my list. */
function renderNext(next: NonNullable<ReportSpec['next']>): string {
  const act = actionPayload({ text: next.text, owner: next.owner, due: next.due });
  const meta = [next.owner, next.due].filter(Boolean).map(esc).join(' · ');
  return (
    `<section class="mv-next" id="do-next" aria-labelledby="do-next-label" data-kw="${esc(JSON.stringify(act))}">` +
    `<span class="mv-kicker" id="do-next-label">Do next</span><p class="mv-next-text">${linkOrText(next.text, next.href)}</p>` +
    `${next.why ? `<p class="mv-why">${esc(next.why)}</p>` : ''}${meta ? `<p class="muted">${meta}</p>` : ''}<div class="mv-act-ctl"></div></section>`
  );
}

/** A heading's anchor: lower-case words joined by hyphens, numbered when two headings match. */
function slugger(): (text: string) => string {
  const seen = new Map<string, number>();
  return (text: string) => {
    const base = `s-${String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'section'}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  };
}

function renderGrid(b: GridBlock): string {
  if (!b.rows.length) return `<p class="mv-empty">${esc(b.empty ?? i18nT('Nothing here.'))}</p>`;
  const cell = (raw: GridCell | string | undefined, index: number): string => {
    const c: GridCell = typeof raw === 'string' ? { text: raw } : raw ?? { text: '' };
    const when = b.columns[index]?.when;
    const open = when ? '<td class="mv-when" style="white-space:nowrap">' : '<td>';
    if (c.pill) return `${open}<span class="pill${c.pill === 'alert' ? ' alert' : ''}">${esc(c.text)}</span></td>`;
    if (index === 0 && b.lead) return `${open}${linkOrText(c.text, c.href)}${renderTag(c.tag)}${c.sub ? `<div class="muted">${esc(c.sub)}</div>` : ''}</td>`;
    return `${open}${safeHref(c.href) ? linkOrText(c.text, c.href) : esc(c.text)}${renderTag(c.tag)}${c.sub ? `<div class="muted">${esc(c.sub)}</div>` : ''}</td>`;
  };
  const rows = b.rows.map(
    (r) => `<tr class="${r.alert ? 'alert' : ''}${r.done ? ' done' : ''}"${r.id ? ` id="${esc(r.id)}"` : ''}${r.kw ? ` data-kw="${esc(JSON.stringify(r.kw))}"` : ''}>${b.columns.map((_, i) => (r.kw && i === 0 ? cell(r.cells[i], i).replace(/<\/td>$/, '<div class="mv-act-ctl"></div></td>') : cell(r.cells[i], i))).join('')}</tr>`,
  );
  const cls = `mv-table${b.wide ? ' wide' : ''}${b.actions ? ' mv-actions' : ''}`;
  return `<div class="mv-scroll"><table class="${cls}"><thead><tr>${b.columns.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}

function renderParallel(b: ParallelBlock): string {
  const rows = b.rows.map((r) => {
    const marked = r.diff ? wordDiff(r.left, r.right) : { left: esc(r.left), right: esc(r.right) };
    return (
      `<div class="mv-par-row${r.alert ? ' alert' : ''}"><div class="mv-par-cell">${marked.left}</div><div class="mv-par-cell">${marked.right}</div>` +
      `${r.note ? `<p class="mv-par-note">${esc(r.note)}</p>` : ''}</div>`
    );
  });
  return `<div class="mv-parallel"><div class="mv-par-head"><span>${esc(b.leftLabel)}</span><span>${esc(b.rightLabel)}</span></div>${rows.join('')}</div>`;
}

function matrixCell(cell: MatrixCell | undefined): string {
  const { text, focus, numeric } = matrixCellText(cell);
  // Symbols and short words center; numbers and longer text align like a table.
  const cls = numeric ? 'num' : text.length > 12 ? 'mv-celltext' : 'mv-cellsym';
  return `<td class="${cls}${focus ? ' focus' : ''}">${esc(text)}</td>`;
}

function renderMatrix(b: MatrixBlock): string {
  const head = `<tr><th scope="col">${esc(b.corner ?? '')}</th>${b.columns.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr>`;
  const rows = b.rows
    .map((r) => `<tr class="${r.focus ? 'lead' : ''}"><th scope="row">${esc(r.label)}${renderTag(r.tag)}</th>${b.columns.map((_, i) => matrixCell(r.cells[i])).join('')}</tr>`)
    .join('');
  const legend = b.legend?.length ? `<p class="mv-caption">${b.legend.map((l) => `${esc(l.symbol)} ${esc(l.meaning)}`).join(' · ')}</p>` : '';
  return `<div class="mv-scroll"><table class="mv-table wide mv-matrix"><thead>${head}</thead><tbody>${rows}</tbody></table></div>${legend}`;
}

function renderTimeline(b: TimelineBlock): string {
  const day = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
  const start = day(b.from);
  const end = Math.max(day(b.to), start + 86_400_000);
  const labelW = 150;
  const width = 760;
  const plotW = width - labelW - 16;
  const rowH = 34;
  const height = b.rows.length * rowH + 30;
  const x = (iso: string) => labelW + ((Math.min(Math.max(day(iso), start), end) - start) / (end - start)) * plotW;
  const ticks: string[] = [];
  const t = new Date(start);
  t.setUTCDate(1);
  if (t.getTime() < start) t.setUTCMonth(t.getUTCMonth() + 1);
  while (t.getTime() <= end) {
    const iso = t.toISOString().slice(0, 10);
    const tx = x(iso);
    ticks.push(`<line class="mv-grid-line" x1="${tx}" x2="${tx}" y1="0" y2="${b.rows.length * rowH}"/><text class="mv-axis" x="${tx}" y="${b.rows.length * rowH + 18}" text-anchor="middle">${MONTHS[t.getUTCMonth()]}</text>`);
    t.setUTCMonth(t.getUTCMonth() + 1);
  }
  const rows = b.rows.map((r, i) => {
    const y = i * rowH + rowH / 2;
    const dots = b.points
      .filter((p) => p.row === r)
      .map((p) => {
        const dot = `<circle class="mv-tl-dot${p.focus ? ' focus' : p.strong ? ' strong' : ''}" cx="${x(p.date).toFixed(1)}" cy="${y}" r="6"><title>${esc(p.date)}: ${esc(p.label)}</title></circle>`;
        return p.target ? `<a href="#${esc(p.target)}" class="mv-tl-link" aria-label="${esc(`${p.date}: ${p.label}`)}">${dot}</a>` : dot;
      })
      .join('');
    return `<text class="mv-cat" x="0" y="${y + 5}">${esc(r)}</text><line class="mv-track" x1="${labelW}" x2="${labelW + plotW}" y1="${y}" y2="${y}"/>${dots}`;
  });
  const summary = `${b.points.length} dated entries across ${b.rows.length} rows, ${b.from} to ${b.to}`;
  const legend = b.legend?.length
    ? `<p class="mv-legend">${b.legend.map((l) => `<span class="mv-legend-item"><svg width="14" height="14" aria-hidden="true"><circle class="mv-tl-dot${l.symbol === 'focus' ? ' focus' : l.symbol === 'strong' ? ' strong' : ''}" cx="7" cy="7" r="5"/></svg>${esc(l.meaning)}</span>`).join('')}</p>`
    : '';
  return (
    `<figure class="mv-figure mv-timeline">${b.title ? `<h3 class="mv-title">${esc(b.title)}</h3>` : ''}${b.subtitle ? `<p class="mv-subtitle">${esc(b.subtitle)}</p>` : ''}${legend}` +
    `<svg viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="${esc(summary)}">${ticks.join('')}${rows.join('')}</svg></figure>`
  );
}

function renderJournal(b: JournalBlock): string {
  const today = b.today ?? new Date().toISOString().slice(0, 10);
  const sorted = [...b.entries].sort((x, y) => (b.newestFirst ? y.date.localeCompare(x.date) : x.date.localeCompare(y.date)));
  const months = new Map<string, typeof sorted>();
  for (const e of sorted) {
    const key = e.date.slice(0, 7);
    if (!months.has(key)) months.set(key, []);
    months.get(key)!.push(e);
  }
  const groups = [...months.entries()].map(([key, entries]) => {
    const [y, m] = key.split('-');
    const label = `${MONTHS[Number(m) - 1] ?? m}${y !== today.slice(0, 4) ? ` ${y}` : ''}`;
    const items = entries.map((e) =>
      `<li class="mv-jr-entry${e.focus ? ' focus' : e.strong ? ' strong' : ''}"${e.id ? ` id="${esc(e.id)}"` : ''} data-groups="${esc((e.groups ?? []).join('|'))}"><span class="mv-jr-date">${esc(shortDate(e.date, today))}</span>` +
      `<div class="mv-jr-body">${e.label ? `<span class="mv-jr-label">${esc(e.label)}</span>` : ''}<p>${esc(e.text)}</p>` +
      `${e.provenance ? `<p class="mv-jr-detail">${esc(e.provenance)}</p>` : ''}` +
      `${e.original ? `<p class="mv-jr-detail mv-jr-original"><strong>Your words:</strong> “${esc(e.original)}”</p>` : ''}` +
      `${e.detail ? `<p class="mv-jr-detail">${esc(e.detail)}</p>` : ''}` +
      `${e.links?.length ? `<p class="mv-jr-detail mv-jr-links"><strong>Evidence:</strong> ${e.links.map((l) => (l.href ? `<a href="${esc(l.href)}">${esc(l.label)}</a>` : esc(l.label))).join(' · ')}</p>` : ''}</div></li>`,
    ).join('');
    return `<section class="mv-jr-month"><h3 class="mv-jr-head">${esc(label)}</h3><ol class="mv-jr-list">${items}</ol></section>`;
  });
  const filters = b.filters?.length
    ? `<div class="filters mv-jr-filters" role="group" aria-label="Show only"><button type="button" class="on" data-jr="">All</button>${b.filters.map((f) => `<button type="button" data-jr="${esc(f)}">${esc(f)}</button>`).join('')}</div>`
    : '';
  return `<div class="mv-journal">${filters}${groups.join('')}</div>`;
}


function renderStage(stage: { stages: string[]; current: string }): string {
  const at = stage.stages.indexOf(stage.current);
  return `<ol class="mv-stage">${stage.stages.map((s, i) => `<li class="${i === at ? 'now' : i < at ? 'done' : ''}">${esc(s)}</li>`).join('')}</ol>`;
}

function renderIssue(b: IssueBlock, number: number, inner: (blocks: Block[]) => string): string {
  const tags = [
    ...(b.alertTags ?? []).filter(Boolean).map((t) => `<span class="pill alert">${esc(t)}</span>`),
    ...(b.tags ?? []).filter(Boolean).map((t) => `<span class="pill">${esc(t)}</span>`),
  ].join('');
  const status = b.status ? `<span class="mv-issue-status${b.alert ? ' alert' : ''}">${esc(b.status)}</span>` : '';
  const parts: string[] = [];
  if (b.excerpt?.text) {
    parts.push(
      `<div class="mv-issue-part"><span class="mv-kicker">${esc(b.excerpt.label ?? i18nT('From the document'))}</span>` +
        `<blockquote class="mv-excerpt">${esc(b.excerpt.text)}</blockquote>${b.excerpt.where ? `<p class="mv-where">${esc(b.excerpt.where)}</p>` : ''}</div>`,
    );
  }
  if (b.explanation) parts.push(`<div class="mv-issue-part"><span class="mv-kicker">${esc(b.explanationLabel ?? i18nT('The issue'))}</span><p>${esc(b.explanation)}</p></div>`);
  if (b.draft?.text) {
    parts.push(
      `<div class="mv-issue-part"${b.draft.mail ? ` data-kw-draft data-kw-mail="1" data-to="${esc(b.draft.mail.to ?? '')}" data-subject="${esc(b.draft.mail.subject ?? '')}"` : ''}><span class="mv-kicker">${esc(b.draft.label ?? i18nT('Draft'))}</span><p class="mv-excerpt${b.draft.mail ? ' mv-draft-text' : ''}" id="${esc(b.draft.id)}">${esc(b.draft.text)}</p>` +
        `<p class="mv-draft-ctl"><button class="copy" type="button" data-copy="${esc(b.draft.id)}">Copy</button>${safeHref(b.whereHref) ? ` <a class="mv-row-open" href="${esc(safeHref(b.whereHref)!)}" data-kw-open>Open original email</a>` : ''}</p></div>`,
    );
  }
  if (b.quotes?.length) {
    parts.push(`<div class="mv-issue-part"><span class="mv-kicker">${esc(b.quotesLabel ?? i18nT('What the sources say'))}</span>${b.quotes.map(renderQuote).join('')}</div>`);
  }
  if (b.blocks?.length) parts.push(`<div class="mv-issue-part">${inner(b.blocks)}</div>`);
  if (b.where) parts.push(`<div class="mv-issue-part"><p class="mv-where">${safeHref(b.whereHref) ? linkOrText(b.where, b.whereHref) : esc(b.where)}</p></div>`);
  if (b.resolution?.text || b.decision) {
    parts.push(
      `<div class="mv-resolution">` +
        (b.resolution?.text ? `<span class="mv-kicker">${esc(b.resolution.label ?? i18nT('Proposed resolution'))}</span><p>${esc(b.resolution.text)}</p>` : '') +
        (b.resolution?.rationale ? `<p class="muted">Why: ${esc(b.resolution.rationale)}</p>` : '') +
        (b.decision ? `<p class="mv-decision"><strong>Decision:</strong> ${esc(b.decision)}</p>` : '') +
        `</div>`,
    );
  }
  return (
    `<details class="mv-issue${b.alert ? ' alert' : ''}"${b.open ? ' open' : ''}>` +
    `<summary><span class="mv-issue-num">${number}</span><span class="mv-issue-head"><span class="mv-issue-title">${esc(b.heading)}</span>${tags ? `<span class="mv-issue-tags">${tags}</span>` : ''}</span>${status}</summary>` +
    `<div class="mv-issue-body">${parts.join('')}</div></details>`
  );
}

// ---------------------------------------------------------------------------
// Figure data: what each type draws from (runtime.js.txt), checked before saving
// ---------------------------------------------------------------------------

/** The data each figure type draws from, in the words an agent needs to fix a spec. */
export const FIGURE_DATA: Record<ChartType, string> = {
  hbar: 'rows [{label, value}]',
  column: 'rows [{label, value}]',
  dot: 'rows [{label, value}]',
  lollipop: 'rows [{label, value}]',
  treemap: 'rows [{label, value}] with positive values',
  waterfall: 'rows [{label, value}] (a row may be {label, total: true}), at least 2',
  bullet: 'rows [{label, value, target}]',
  grouped: 'categories [..] and series [{name, values: [one per category]}]',
  stacked: 'keys [part names] and rows [{label, <key>: value, ...}]; or categories [..] and series [{name, values}]',
  line: 'x [at least 2 points] and series [{name, values: [one per x]}]',
  area: 'x [at least 2 points] and series [{name, values: [one per x]}]',
  slope: 'rows [{label, from, to}]',
  dumbbell: 'rows [{label, from, to}]',
  histogram: 'bins [{x0, x1, n}]',
  box: 'groups [{label, values: [at least 3 numbers]}]',
  strip: 'values [numbers]',
  scatter: 'points [{label, x, y}], at least 3',
  bubble: 'points [{label, x, y, size}], at least 3',
  splom: 'columns [at least 2 number column names] and rows [at least 3 objects]',
  heatmap: 'rowLabels [..], colLabels [..] and matrix [[numbers per column], one per row]',
  waffle: 'share (a number from 0 to 1)',
  gantt: 'rows [{label, start, end}] with dates',
  ban: 'value (a number) or display (text), with label',
  text: 'text',
  table: 'columns [{key, label}] and rows [{<key>: value}]',
};

const isNum = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
// The renderer reads a date with new Date(value); a string or a number is all it can turn into one.
const isDate = (v: unknown): boolean => (typeof v === 'string' || typeof v === 'number') && v !== '' && !Number.isNaN(new Date(v).getTime());
const objs = (v: unknown): Record<string, unknown>[] => arr(v).filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x));

/**
 * Rewrites the one other shape a figure type is known by into the shape it draws from, so a
 * spec written for make_movie (categories + series for stacked and line) is not drawn blank.
 * Only unambiguous cases: a field the renderer needs is missing and its twin is present.
 */
export function normalizeFigureData(spec: Record<string, unknown>): void {
  if ((spec.type === 'line' || spec.type === 'area') && spec.x === undefined && Array.isArray(spec.categories)) spec.x = spec.categories;
  if (spec.type === 'grouped' && spec.categories === undefined && Array.isArray(spec.x)) spec.categories = spec.x;
  if (spec.type === 'stacked' && spec.keys === undefined && spec.rows === undefined && Array.isArray(spec.categories ?? spec.x) && Array.isArray(spec.series)) {
    const cats = arr(spec.categories ?? spec.x);
    const series = objs(spec.series);
    const names = series.map((s, i) => (typeof s.name === 'string' && s.name.trim() ? s.name : i18nT("Series {0}", i + 1)));
    if (new Set(names).size !== names.length || names.includes('label')) return; // left for figureDataProblem to name
    spec.keys = names;
    spec.rows = cats.map((c, i) => Object.fromEntries([['label', String(c)], ...series.map((s, k): [string, unknown] => [names[k], arr(s.values)[i]])]));
    delete spec.categories;
    delete spec.x;
    delete spec.series;
  }
}

/**
 * Why a figure would be drawn empty ("No parts to show."), or undefined when it has something
 * to draw. Mirrors each renderer's own first check in runtime.js.txt, so a spec that passes
 * here draws marks; one that fails is refused with the shape it needs instead of saved blank.
 */
export function figureDataProblem(spec: Record<string, unknown>): string | undefined {
  const type = spec.type as ChartType;
  const need = FIGURE_DATA[type];
  if (!need) return undefined;
  const rows = objs(spec.rows);
  const fail = (what: string) => `${type} draws nothing: ${what}. It needs ${need}.`;
  const valued = (key: string) => rows.filter((r) => isNum(r[key]));
  const seriesWithValues = objs(spec.series).filter((s) => arr(s.values).some(isNum));
  switch (type) {
    case 'hbar':
    case 'column':
    case 'dot':
    case 'lollipop':
    case 'bullet':
      return valued('value').length ? undefined : fail('no row has a numeric value');
    case 'treemap':
      return rows.some((r) => isNum(r.value) && (r.value as number) > 0) ? undefined : fail('no row has a positive value');
    case 'waterfall':
      return rows.filter((r) => isNum(r.value) || r.total).length >= 2 ? undefined : fail('fewer than 2 steps with a value');
    case 'grouped':
      return arr(spec.categories).length && seriesWithValues.length ? undefined : fail('categories or series with numeric values are missing');
    case 'stacked': {
      const keys = arr(spec.keys).filter((k): k is string => typeof k === 'string');
      if (!keys.length) return fail('keys is missing or empty');
      return rows.some((r) => keys.some((k) => isNum(r[k]))) ? undefined : fail('no row has a numeric value under any key');
    }
    case 'line':
    case 'area':
      if (arr(spec.x).length < 2) return fail('x has fewer than 2 points');
      return seriesWithValues.length ? undefined : fail('no series has numeric values');
    case 'slope':
      return rows.some((r) => isNum(r.from) && isNum(r.to)) ? undefined : fail('no row has both a numeric from and to');
    case 'dumbbell':
      return rows.some((r) => isNum(r.from) || isNum(r.to)) ? undefined : fail('no row has a numeric from or to');
    case 'histogram':
      return objs(spec.bins).some((b) => isNum(b.x0) && isNum(b.x1)) ? undefined : fail('no bin has numeric x0 and x1');
    case 'box':
      return objs(spec.groups).some((g) => arr(g.values).filter(isNum).length >= 3) ? undefined : fail('no group has 3 or more numeric values');
    case 'strip':
      return arr(spec.values).some(isNum) ? undefined : fail('values has no numbers');
    case 'scatter':
    case 'bubble':
      return objs(spec.points).filter((p) => isNum(p.x) && isNum(p.y)).length >= 3 ? undefined : fail('fewer than 3 points have numeric x and y');
    case 'splom':
      return arr(spec.columns).length >= 2 && arr(spec.rows).length >= 3 ? undefined : fail('fewer than 2 columns or 3 rows');
    case 'heatmap':
      return arr(spec.rowLabels).length && arr(spec.colLabels).length && arr(spec.matrix).some((r) => arr(r).some(isNum)) ? undefined : fail('row labels, column labels or numeric matrix values are missing');
    case 'waffle':
      return isNum(spec.share) ? undefined : fail('share is not a number');
    case 'gantt':
      return rows.some((r) => isDate(r.start) && isDate(r.end)) ? undefined : fail('no row has valid start and end dates');
    case 'ban':
      return isNum(spec.value) || ((typeof spec.display === 'string' || typeof spec.display === 'number') && String(spec.display) !== '') ? undefined : fail('value is not a number and there is no display text');
    case 'text':
      return typeof spec.text === 'string' && spec.text.trim() ? undefined : fail('text is empty');
    case 'table':
      // An empty table is an honest result ("The table has no rows."), not a blank chart.
      return arr(spec.columns).length ? undefined : fail('columns is missing or empty');
  }
  return undefined;
}

/**
 * The numbers behind a chart as a table, so no value is reachable only by
 * hovering. Used when a figure doesn't bring its own twin.
 */
export function autoTwin(spec: FigureSpec): FigureSpec['twin'] | undefined {
  // Figure specs come from agents as loose JSON: read each field as the type the table needs.
  const list = (v: unknown): FigureData[] => (Array.isArray(v) ? v.filter((x): x is FigureData => typeof x === 'object' && x !== null) : []);
  const values = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  const texts = (v: unknown): string[] => values(v).map((x) => String(x));
  const text = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
  const format = text(spec.format), unit = text(spec.unit);
  const rows = (items: FigureData[], cols: { key: string; label: string; format?: string; unit?: string }[]) => (items.length ? { columns: cols, rows: items } : undefined);
  const value = { key: 'value', label: text(spec.valueLabel) ?? i18nT('Value'), format, unit };
  switch (spec.type) {
    case 'hbar':
    case 'column':
    case 'dot':
    case 'lollipop':
    case 'treemap':
      return rows(list(spec.rows).map((r) => ({ label: r.label as unknown, value: r.value as unknown })), [{ key: 'label', label: i18nT('Item') }, value]);
    case 'waterfall':
      return rows(list(spec.rows).map((r) => ({ label: r.label as unknown, value: r.total ? 'total' : r.value as unknown })), [{ key: 'label', label: i18nT('Step') }, value]);
    case 'bullet':
      return rows(list(spec.rows), [{ key: 'label', label: i18nT('Measure') }, { key: 'value', label: i18nT('Actual'), format, unit }, { key: 'target', label: 'Target', format, unit }]);
    case 'slope':
    case 'dumbbell':
      return rows(list(spec.rows), [{ key: 'label', label: i18nT('Item') }, { key: 'from', label: text(spec.fromLabel) ?? i18nT('Before'), format, unit }, { key: 'to', label: text(spec.toLabel) ?? i18nT('After'), format, unit }]);
    case 'stacked':
      return rows(list(spec.rows), [{ key: 'label', label: i18nT('Row') }, ...texts(spec.keys).map((k) => ({ key: k, label: k, format, unit }))]);
    case 'line':
    case 'area':
    case 'grouped': {
      const x = values(spec.x ?? spec.categories);
      const series = list(spec.series);
      return rows(x.map((v, i) => Object.fromEntries([['x', v], ...series.map((s, k): [string, unknown] => [`s${k}`, values(s.values)[i]])])), [{ key: 'x', label: text(spec.xLabel) ?? '' }, ...series.map((s, k) => ({ key: `s${k}`, label: String(s.name ?? i18nT("Series {0}", k + 1)), format, unit }))]);
    }
    case 'histogram':
      return rows(list(spec.bins).map((b) => ({ range: `${String(b.x0)} to ${String(b.x1)}`, n: b.n as unknown })), [{ key: 'range', label: i18nT('Range') }, { key: 'n', label: i18nT('Count'), format: 'int' }]);
    case 'scatter':
    case 'bubble':
      return rows(list(spec.points), [{ key: 'label', label: i18nT('Item') }, { key: 'x', label: text(spec.xLabel) ?? 'x' }, { key: 'y', label: text(spec.yLabel) ?? 'y' }, ...(spec.type === 'bubble' ? [{ key: 'size', label: text(spec.sizeLabel) ?? i18nT('Size') }] : [])]);
    case 'box':
      return rows(list(spec.groups).map((g) => ({ label: g.label as unknown, n: values(g.values).length })), [{ key: 'label', label: i18nT('Group') }, { key: 'n', label: i18nT('Values'), format: 'int' }]);
    case 'heatmap': {
      const cols = texts(spec.colLabels), matrix = values(spec.matrix);
      return rows(texts(spec.rowLabels).map((r, i) => Object.fromEntries([['row', r], ...cols.map((_c, j): [string, unknown] => [`c${j}`, values(matrix[i])[j]])])), [{ key: 'row', label: '' }, ...cols.map((c, j) => ({ key: `c${j}`, label: c, format, unit }))]);
    }
    case 'gantt':
      return rows(list(spec.rows), [{ key: 'label', label: 'Task' }, { key: 'start', label: i18nT('Start') }, { key: 'end', label: 'End' }]);
    default:
      return undefined;
  }
}

/** D3 and the chart runtime (about 350 KB) go only into pages that have charts. */
function chartScripts(specs: Record<string, FigureSpec>): string {
  return (
    `<script id="mv-specs" type="application/json">${JSON.stringify(specs).replace(/</g, '\\u003c')}</script>\n` +
    `<script>${D3_V7_SOURCE.replace(/<\/script/gi, '<\\/script')}</script>\n` +
    `<script>${runtimeSource.replace(/<\/script/gi, '<\\/script')}</script>`
  );
}

/**
 * Every script renderReportPage can put in a page, exactly as written there. The preview trusts a
 * page with Obsidian access only when each of its scripts is one of these (services/framePolicy.ts).
 */
export function trustedReportScripts(): string[] {
  return [THEME_BOOT, PAGE_JS, DASH_JS, D3_V7_SOURCE.replace(/<\/script/gi, '<\\/script'), runtimeSource.replace(/<\/script/gi, '<\\/script')];
}

export function renderReportPage(report: ReportSpec): string {
  const specs: Record<string, FigureSpec> = {};
  let counter = 0;
  const figure = (spec: FigureSpec, wide?: boolean): string => {
    const id = `f${counter}`;
    specs[id] = { ...spec, motion: decideBehaviour(spec, counter), twin: spec.twin ?? autoTwin(spec) };
    counter += 1;
    return (
      `<figure class="mv-figure${wide ? ' wide' : ''}" data-mv="${id}">` +
      (spec.title ? `<h3 class="mv-title">${esc(spec.title)}</h3>` : '') +
      (spec.subtitle ? `<p class="mv-subtitle">${esc(spec.subtitle)}</p>` : '') +
      `<div class="mv-plot"></div>` +
      (spec.source || spec.note
        ? `<figcaption>${spec.note ? `<span>${esc(spec.note)}</span>` : ''}${spec.source ? `<span class="mv-source">Source: ${esc(spec.source)}</span>` : ''}</figcaption>`
        : '') +
      `</figure>`
    );
  };
  let issueNumber = 0;
  // Top-level sections get anchors for the contents rail.
  const anchors = new WeakMap<Block, string>();
  const block = (b: Block): string => {
    switch (b.kind) {
      case 'section': {
        const id = anchors.get(b);
        const idAttr = id ? ` id="${id}"` : '';
        if (b.fold) {
          return (
            `<details class="mv-section mv-fold"${b.fold.open ? ' open' : ''}${idAttr}><summary><h2>${esc(b.heading)}</h2>${b.fold.summary ? `<span class="mv-fold-sum">${esc(b.fold.summary)}</span>` : ''}</summary>` +
            `<div class="mv-fold-body">${b.lede ? `<p class="lede">${esc(b.lede)}</p>` : ''}${b.blocks.map(block).join('')}</div></details>`
          );
        }
        return `<section class="mv-section"${idAttr}><h2>${esc(b.heading)}</h2>${b.lede ? `<p class="lede">${esc(b.lede)}</p>` : ''}${b.blocks.map(block).join('')}</section>`;
      }
      case 'sources':
        return renderSources(b.items);
      case 'issue':
        issueNumber += 1;
        return renderIssue(b, issueNumber, (blocks) => blocks.map(block).join(''));
      case 'details':
        return `<details class="more mv-details"><summary>${esc(b.summary)}</summary>${b.blocks.map(block).join('')}</details>`;
      case 'links':
        return `<ul class="links">${b.items.map((l) => `<li>${linkOrText(l.label, l.href)}${l.note ? ` <span class="muted">${esc(l.note)}</span>` : ''}${caveatBadges(l.caveats, l.sourceId)}</li>`).join('')}</ul>`;
      case 'figure':
        return figure(b.spec, b.wide);
      case 'row':
        return `<div class="mv-row">${b.blocks.map(block).join('')}</div>`;
      case 'note':
        if (b.plain) return `<p class="note">${b.label ? `<strong>${esc(b.label)}:</strong> ` : ''}${esc(b.text)}</p>`;
        return `<aside class="mv-callout${b.alert ? ' alert' : ''}">${b.label ? `<span class="mv-callout-label">${esc(b.label)}</span>` : ''}<p>${esc(b.text)}</p></aside>`;
      case 'list':
        return `<ul class="mv-list">${b.items.map((i) => `<li>${esc(i.text)}${renderTag(i.tag)}</li>`).join('')}</ul>`;
      case 'html':
        return b.html;
      case 'facts':
        return renderFacts(b);
      case 'actions':
        return renderActions(b);
      case 'items':
        return renderItems(b);
      case 'draft':
        return renderDraft(b);
      case 'parallel':
        return renderParallel(b);
      case 'matrix':
        return renderMatrix(b);
      case 'timeline':
        return renderTimeline(b);
      case 'journal':
        return renderJournal(b);
      case 'calendar':
        return renderCalendar(b);
      case 'grid':
        return renderGrid(b);
      case 'cards':
        return `<div class="cards">${b.cards
          .map(
            (c) =>
              `<article class="card"><header><h3>${esc(c.title)}</h3>${c.badge ?? ''}</header>${c.kind ? `<p class="type">${esc(c.kind)}</p>` : ''}${c.figure ? figure({ ...c.figure, exportable: false }, false) : ''}${c.html ?? ''}</article>`,
          )
          .join('')}</div>`;
    }
  };

  const all = (report.checks ?? []).filter((c) => c.text);
  const item = (c: { level: string; text: string; action?: string }) =>
    `<li class="${c.level === 'check' ? 'alert' : ''}"><span>${esc(c.text)}</span>${c.action ? `<span class="muted"> ${esc(c.action)}</span>` : ''}</li>`;
  const problems = all.filter((c) => c.level === 'check');
  const background = all.filter((c) => c.level !== 'check');
  const checks =
    (problems.length ? `<section class="mv-section" id="fix-first"><h2>Fix or confirm first</h2><ul class="checks">${problems.map(item).join('')}</ul></section>` : '') +
    (background.length ? `<details class="more"><summary>Also worth knowing (${background.length})</summary><ul class="checks quiet">${background.map(item).join('')}</ul></details>` : '');
  const dashboard = report.layout === 'dashboard';
  const portrait = dashboard && report.orientation === 'portrait';
  // Balance on a dashboard: with an odd number of half-width figures, the
  // last one takes the full row instead of leaving an empty card slot.
  const topBlocks = dashboard ? (() => {
    const half = report.blocks.flatMap((b, i) => (b.kind === 'figure' && !b.wide ? [i] : []));
    return half.length % 2 ? report.blocks.map((b, i) => (i === half[half.length - 1] && b.kind === 'figure' ? { ...b, wide: true } : b)) : report.blocks;
  })() : report.blocks;
  // Contents: on a long page (three or more sections), a rail of the section
  // headings with the one being read marked, plus open/close for folded parts.
  const slug = slugger();
  const entries: { id: string; label: string }[] = [];
  if (report.next?.text) entries.push({ id: 'do-next', label: i18nT('Do next') });
  if (problems.length) entries.push({ id: 'fix-first', label: i18nT('Fix or confirm first') });
  for (const b of topBlocks) if (b.kind === 'section') { const id = slug(b.heading); anchors.set(b, id); entries.push({ id, label: b.heading }); }
  const withToc = report.toc !== false && !dashboard && topBlocks.filter((b) => b.kind === 'section').length >= 3;
  const toc = withToc
    ? `<nav class="mv-toc" aria-label="On this page"><p class="mv-toc-head">On this page</p><ol>${entries.map((e) => `<li><a href="#${e.id}">${esc(e.label)}</a></li>`).join('')}</ol><button type="button" class="mv-toc-fold" aria-pressed="false">Open all</button></nav>`
    : '';
  const body = topBlocks.map(block).join('');
  const stamp = (report.generatedAt ?? new Date()).toISOString().slice(0, 16).replace('T', ' ');
  const style = normalizeVisualStyle(report.style) ?? undefined;
  const glance = (report.glance ?? []).length
    ? `<section class="glance${dashboard ? ` n${(report.glance ?? []).length}${(report.glance ?? []).length % 2 ? ' odd' : ''}` : ''}">${(report.glance ?? []).map((g) => `<div class="stat ${g.tone ?? ''}">${dashboard ? `<div class="label">${esc(g.label)}</div><div class="num">${esc(g.value)}</div>` : `<div class="num">${esc(g.value)}</div><div class="label">${esc(g.label)}</div>`}${g.change || g.compare ? `<div class="change">${g.change ? `<b>${esc(g.change)}</b> ` : ''}${esc(g.compare ?? '')}</div>` : ''}${g.base ? `<div class="base">${esc(g.base)}</div>` : ''}</div>`).join('')}</section>`
    : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(report.title)}</title>
<style>${FONT_FACE}${VIZ_CSS}${PAGE_RHYTHM_CSS}${DASHBOARD_CSS}${accentCss()}${visualStylePageCss(style, report.pageTokens)}</style>
<script>${THEME_BOOT}</script>
</head><body${dashboard ? ` class="dash${portrait ? ' portrait' : ''}"` : withToc ? ' class="has-toc"' : ''}${style ? ` data-style="${style}"` : ''}>
${withToc ? `<a class="mv-skip" href="#${entries[0].id}">Skip to ${report.next?.text ? 'the next step' : 'the content'}</a>\n` : ''}<header class="masthead"><div class="bar"></div><button class="theme" type="button" aria-label="Switch between light and dark">◐</button>
<h1>${esc(report.title)}</h1>${report.subtitle ? `<p class="subtitle">${report.subtitle}</p>` : ''}
${report.lead ? `<p class="mv-lead${report.leadAlert ? ' alert' : ''}">${esc(report.lead)}</p>` : ''}${report.stage ? renderStage(report.stage) : ''}${report.basis ? `<p class="mv-basis">${esc(report.basis)}</p>` : ''}${dashboard ? `<nav class="dash-tools" aria-label="Dashboard view"><span>Layout</span><button type="button" data-orient="landscape" aria-pressed="${!portrait}">Landscape</button><button type="button" data-orient="portrait" aria-pressed="${portrait}">Portrait</button><button type="button" class="dash-print">Print</button><span class="dash-hint" role="status"></span></nav>` : ''}</header>
${report.next?.text ? renderNext(report.next) : ''}
${glance}
${checks}
${toc}
${body}
<footer><span>Source: ${esc(report.source)}${report.tool ? `; Marginalia ${esc(report.tool.replace(/_/g, ' '))}` : ''}, ${esc(stamp)}</span><span>${esc(report.footnote ?? i18nT('Numbers come from the data itself, not from an AI reading of it'))}</span></footer>
${counter ? chartScripts(specs) : ''}
<script>${PAGE_JS}</script>${dashboard ? `<script>${DASH_JS}</script>` : ''}
</body></html>`;
}

// ---------------------------------------------------------------------------
// Look: tokens validated with the dataviz palette checker
// (context grey >= 3:1 on both surfaces; categorical = reference palette)
// ---------------------------------------------------------------------------

/**
 * Type scale and section breaks for every page (applied after VIZ_CSS).
 * Larger type so the page reads at a glance. Sections are told apart by
 * Gestalt grouping, not boxes: a strong ink rule and wide space before each
 * section (a break), tight space inside it (proximity), and a hairline only
 * between figures that share a section.
 */
export const PAGE_RHYTHM_CSS = `
body{font-size:17px;line-height:1.55}
h1{font-size:clamp(30px,4.2vw,44px);line-height:1.12;max-width:28ch}
.subtitle{font-size:19px}
.mv-lead{font-size:clamp(18px,1.9vw,21px)}
h2{font-size:clamp(22px,2.4vw,27px);line-height:1.25}
.lede{font-size:17px}
.mv-title{font-size:clamp(18px,1.8vw,21px)}
.mv-subtitle{font-size:16px}
.stat .num{font-size:clamp(36px,4vw,48px);letter-spacing:-.015em}
.stat .label{font-size:16px}
footer{font-size:14px}
body>.mv-section{background:none;border:0;border-top:2px solid var(--ink);border-radius:0;padding:6px 0 0;margin-top:56px}
body>.mv-section>h2,body>.mv-section.mv-fold>summary h2{margin:14px 0 6px}
body>.mv-section .mv-figure+.mv-figure{border-top:1px solid var(--grid);padding-top:20px}
body>.mv-figure,body>.mv-callout,body>.mv-issue,body>.mv-row>.mv-figure{background:none;border:0;border-top:1px solid var(--axis);border-radius:0;padding:16px 0 0}
body>.mv-figure,body>.mv-callout,body>.mv-issue,body>.mv-journal,body>.mv-parallel,body>.mv-calendar,body>.mv-row{margin-top:40px}
.glance{margin-top:8px}
.mv-section .mv-issue,body>.mv-issue{max-width:none}
:focus-visible{outline:2px solid var(--ink);outline-offset:3px}
.mv-skip{position:absolute;left:-9999px;top:8px}
.mv-skip:focus{left:16px;z-index:30;background:var(--panel);color:var(--ink);padding:6px 12px;border:2px solid var(--ink)}
.mv-next{margin:24px 0 8px;padding:14px 20px 14px 18px;border-left:4px solid var(--focus);background:var(--panel)}
.mv-next .mv-kicker{color:var(--focus)}
.mv-next-text{font-size:clamp(18px,1.9vw,21px);font-weight:650;line-height:1.35;margin:0;max-width:60ch}
.mv-next-text a{color:inherit}
.mv-why{color:var(--ink-soft);font-size:15px;margin:4px 0 0;max-width:68ch}
.mv-toc{font-size:14.5px;line-height:1.35;margin:32px 0 0;padding:12px 0;border-top:1px solid var(--grid);border-bottom:1px solid var(--grid)}
.mv-toc-head{font-size:13px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);margin:0 0 8px}
.mv-toc ol{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:6px 20px}
.mv-toc a{color:var(--muted);text-decoration:none;display:block;border-left:2px solid transparent;padding:2px 0 2px 10px;margin-left:-12px}
.mv-toc a:hover{color:var(--ink)}
.mv-toc a.on{color:var(--ink);font-weight:650;border-left-color:var(--ink)}
.mv-toc-fold{margin-top:12px;color:var(--muted);background:transparent;border:1px solid var(--grid);border-radius:2px;padding:3px 10px;font-size:14px}
.mv-toc-fold:hover{color:var(--ink);border-color:var(--axis)}
@media (min-width:1200px){
body.has-toc{max-width:1400px;padding-left:296px}
body.has-toc .mv-toc{position:fixed;top:32px;left:max(20px,calc((100vw - 1400px)/2 + 32px));width:220px;max-height:calc(100vh - 64px);overflow:auto;margin:0;padding:0 0 0 12px;border:0}
body.has-toc .mv-toc ol{display:block}
body.has-toc .mv-toc li{margin:0 0 6px}
}
.mv-caveats{display:inline-flex;flex-wrap:wrap;gap:4px;margin-left:8px;vertical-align:baseline}
.mv-caveat{display:inline-block;font-size:12.5px;line-height:1.5;font-weight:600;color:var(--ink);border:1px solid var(--axis);border-radius:2px;padding:0 6px;text-decoration:none;white-space:nowrap}
.mv-caveat.judged{border-style:dashed;font-weight:500}
.mv-caveat.more{border-color:var(--grid);color:var(--muted);font-weight:500}
a.mv-caveat:hover{background:var(--wash)}
.mv-sources{list-style:none;margin:8px 0 0;padding:0}
.mv-sources>li{border-top:1px solid var(--grid);padding:12px 8px;scroll-margin-top:24px}
.mv-sources>li:target,.mv-sources>li.mv-flash{background:var(--wash)}
.mv-src-basis{display:block;font-size:12.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)}
.mv-src-basis.b-model_knowledge,.mv-src-basis.b-general_knowledge,.mv-src-basis.b-assumption{color:var(--ink)}
.mv-src-text{margin:2px 0 0}
.mv-src-caveats{list-style:none;margin:6px 0 0;padding:0;font-size:15px}
.mv-src-caveats li{margin:4px 0}
.mv-local-done{display:inline-block;margin:0 10px 0 0;vertical-align:-2px;cursor:pointer}
.mv-local-done input{accent-color:var(--ink);width:16px;height:16px;margin:0}
.mv-rows{list-style:none;margin:8px 0 14px;padding:0;max-width:880px}.mv-rows.focus{background:var(--wash);border-radius:4px;padding:4px 14px}.mv-rows>.mv-row{margin:0}
.mv-row{display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:4px 10px;align-items:start;padding:12px 0;border-top:1px solid var(--grid)}.mv-rows>.mv-row:first-child{border-top:0}
.mv-row-done{padding-top:2px}.mv-row-done button{font:inherit;font-size:13px;padding:2px 8px}
.mv-row-title{margin:0;font-weight:600;line-height:1.35}.mv-row.done .mv-row-title{text-decoration:line-through;color:var(--muted);font-weight:400}.mv-row.copied .mv-row-title{font-weight:400}
.mv-row-meta,.mv-row-tags{margin:3px 0 0;font-size:14px;color:var(--muted)}.mv-row-lane{color:var(--ink-soft);font-weight:600}
.mv-row-meta a{color:var(--ink);text-decoration:underline;text-underline-offset:2px}
.mv-row-tags{display:flex;flex-wrap:wrap;gap:4px 14px}.mv-row-due.alert,.mv-row-why{color:var(--focus);font-weight:600}.mv-row-goal{color:var(--ink-soft)}
.mv-row-act{display:flex;flex-direction:column;align-items:flex-end;gap:6px}
.mv-row-open{font-size:14px;padding:5px 12px;border:1px solid var(--grid);border-radius:3px;color:var(--ink);text-decoration:none;white-space:nowrap;background:var(--panel)}.mv-row-open.quiet{color:var(--muted)}
.mv-more{font-size:13.5px}.mv-more summary{cursor:pointer;color:var(--muted);list-style:none;text-align:right}.mv-more[open] .mv-act-ctl{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end;margin-top:6px}
.mv-row-open:focus-visible,.mv-more summary:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.mv-daily-fresh{margin:-6px 0 10px;font-size:14px}.mv-daily-src{font-size:14px;margin:18px 0}
.mv-tl{list-style:none;padding:0;margin:6px 0;max-width:880px}.mv-tl li{padding:4px 0;border-top:1px solid var(--grid)}.mv-tl li:first-child{border-top:0}
.mv-ep-links{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 14px}.mv-tl li.mv-ep-fy{color:var(--muted);font-size:13.5px;border-top:1px dashed var(--muted);text-align:center;padding:2px 0}
.mv-daily-q{margin:10px 0 16px;max-width:880px}.mv-q{border-left:3px solid var(--ink);padding:6px 12px;margin:8px 0}.mv-q-text{margin:0;font-weight:600}
.mv-do{font:inherit;font-size:14px;padding:4px 12px;border:1px solid var(--grid);border-radius:3px;background:var(--panel);color:var(--ink);cursor:pointer}.mv-do.primary{border-color:var(--ink);font-weight:600}.mv-do:focus-visible{outline:2px solid var(--ink);outline-offset:1px}.mv-do.mv-do-sent{color:var(--muted)}.mv-do.mv-do-sent::after{content:' \\2713'}
:root:not([data-kw-live]) .mv-do,:root:not([data-kw-live]) .mv-do-live-skip{display:none}:root[data-kw-live] .mv-do-fallback{display:none}
.mv-q-opts{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;margin:6px 0 0;font-size:14px}.mv-q-opt{color:var(--ink)}.mv-q-opt+.mv-q-opt::before{content:'·';color:var(--muted);margin-right:10px}
@media (max-width:640px){.mv-row{grid-template-columns:24px minmax(0,1fr)}.mv-row-act{grid-column:2;align-items:flex-start}}
.mv-actions tr.done td:first-child>a,.mv-actions tr.done td:first-child>span:not(.mv-basis-tag){text-decoration:line-through;color:var(--muted)}
:root[data-kw-live] .mv-local-done{display:none}
.mv-list-ctl{margin:6px 0 0;display:flex;gap:16px;align-items:baseline;justify-content:space-between;max-width:860px}.mv-list-ctl .copy{border:0;background:none;padding:0;font-size:13.5px;color:var(--muted);text-decoration:underline;text-underline-offset:3px;cursor:pointer}.mv-list-ctl .copy:hover{color:var(--ink)}
.mv-section{scroll-margin-top:16px}
@media print{.mv-toc,.mv-skip,.mv-local-done,.mv-list-ctl{display:none}body.has-toc{padding-left:0}}
`;

/**
 * Dashboard layout, after the claimed-losses and source-check monitors:
 * headline and latest line, a row of key-number cards (label, big number,
 * change against the previous equal period, base numbers), then each
 * figure and folded section in its own card. Cards copy the monitors:
 * square corners, a hairline edge, the card surface on the page ground, no
 * shadow, a tight 14px gutter (Gestalt common region: each card is one
 * idea; the gutter is the break). The alert card gets the monitors' inset
 * accent rule on its left edge.
 *
 * Landscape (default): wide screen, figures two to a card row. Portrait:
 * one column for a printed page or a phone.
 */
export const DASHBOARD_CSS = `
body.dash{max-width:1480px;padding-top:22px}
body.dash.portrait{max-width:880px}
.dash-tools{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 18px;margin:18px 0 0;font-size:15px;color:var(--muted)}
.dash-tools button{border:0;border-bottom:2px solid transparent;background:none;color:var(--muted);padding:2px 0;border-radius:0;cursor:pointer;font:inherit}
.dash-tools button[aria-pressed="true"]{border-bottom-color:var(--ink);color:var(--ink)}.dash-tools .dash-print{margin-left:auto;color:var(--ink)}
.dash-hint{flex-basis:100%;color:var(--ink-soft)}.dash-hint:empty{display:none}
.dash .glance{display:grid;grid-template-columns:1fr;gap:16px;border-top:0;padding-top:0;margin-top:18px}
.dash .stat{background:var(--panel);border:1px solid var(--grid);padding:18px 22px 16px;min-width:0}
.dash .stat.alert{box-shadow:inset 4px 0 0 var(--mark,var(--focus))}
.dash .stat .label{margin:0 0 4px;font-size:17px;color:var(--muted)}
.dash .stat .num{font-size:clamp(44px,5vw,60px);font-weight:700;letter-spacing:-.02em;line-height:1.05}
.dash .stat .change{font-size:16px;color:var(--muted);margin-top:8px}.dash .stat .change b{color:var(--ink);font-weight:600}.dash .stat.alert .change b{color:var(--focus)}
.dash .stat .base{font-size:14.5px;color:var(--muted);margin-top:2px}
.stat .change{font-size:14.5px;color:var(--muted);margin-top:4px}.stat .base{font-size:13.5px;color:var(--muted)}
.dash>.mv-figure,.dash>.mv-row>.mv-figure,.dash>.mv-section,.dash>.mv-callout,.dash>.mv-issue{background:var(--panel);border:1px solid var(--grid);border-radius:0;padding:20px 24px 16px;margin:16px 0 0;max-width:none}
.dash>.mv-section>h2,.dash>.mv-section.mv-fold>summary h2{margin:4px 0 6px}
.dash .mv-figure,.dash .mv-callout,.dash .mv-section .lede{max-width:none}
.dash>.mv-section .mv-callout{background:none;border:0;border-top:1px solid var(--grid);border-radius:0;padding:12px 0 0}
.dash>.mv-row{gap:16px;margin-top:0}
@media (min-width:560px){.dash .glance{grid-template-columns:1fr 1fr}.dash .glance.odd>.stat:first-child{grid-column:1/-1}}
@media (min-width:760px){.dash.portrait .glance.n3{grid-template-columns:repeat(3,1fr)}.dash.portrait .glance.n3>.stat:first-child{grid-column:auto}}
@media (min-width:1100px){
body.dash:not(.portrait) .glance.n3{grid-template-columns:repeat(3,1fr)}body.dash:not(.portrait) .glance.n4{grid-template-columns:repeat(4,1fr)}body.dash:not(.portrait) .glance.n5{grid-template-columns:repeat(5,1fr)}
body.dash:not(.portrait) .glance.odd>.stat:first-child{grid-column:auto}
body.dash:not(.portrait){display:grid;grid-template-columns:1fr 1fr;column-gap:16px;grid-auto-flow:row dense;align-items:stretch}
body.dash:not(.portrait)>*{grid-column:1/-1}body.dash:not(.portrait)>.mv-figure:not(.wide){grid-column:auto}}
@media print{.dash-tools{display:none}.dash .stat,.dash>.mv-figure,.dash>.mv-section{break-inside:avoid}}
`;

/** Dashboard view controls: switch landscape/portrait (remembered per page) and print in that orientation. */
const DASH_JS = `(function(){var b=document.body;if(!b.classList.contains('dash'))return;
var key='marginalia-dash-orient:'+document.title,ps=document.createElement('style');document.head.appendChild(ps);
function set(o,remember){b.classList.toggle('portrait',o==='portrait');ps.textContent='@media print{@page{size:'+o+'}}';
document.querySelectorAll('[data-orient]').forEach(function(x){x.setAttribute('aria-pressed',String(x.getAttribute('data-orient')===o))});
if(remember){try{localStorage.setItem(key,o)}catch(e){}}window.dispatchEvent(new Event('resize'))}
var saved=null;try{saved=localStorage.getItem(key)}catch(e){}
set(saved==='portrait'||saved==='landscape'?saved:(b.classList.contains('portrait')?'portrait':'landscape'),false);
document.querySelectorAll('[data-orient]').forEach(function(x){x.addEventListener('click',function(){set(x.getAttribute('data-orient'),true)})});
var pr=document.querySelector('.dash-print');if(pr)pr.addEventListener('click',function(){var f=null;try{f=window.frameElement}catch(e){}
if(f&&f.sandbox&&f.sandbox.length&&!f.sandbox.contains('allow-modals')){var h=document.querySelector('.dash-hint');if(h)h.textContent='The preview panel can\\'t print. Choose "Open in default app" above, then Print there; it prints in the layout shown.';return}
window.print()})})();`;

export const VIZ_CSS = `
:root{--bg:#F5F4EF;--panel:#FFFFFF;--ink:#222222;--ink-soft:#4F5B62;--muted:#5F5F5F;--grid:#E2E0DA;--axis:#333333;
--focus:#E3120B;--focus-soft:#FEE7E7;--context:#7E8D96;--context-2:#A9B4BA;--quiet:#CDD3D6;--wash:#E6EBEE;--ins:#1F6F43;--ins-bg:#E3F2E8;
--ramp-low:#EEF1F3;--ramp-high:#1F4E6B;
--cat-1:#2a78d6;--cat-2:#eb6834;--cat-3:#1baf7a;--cat-4:#eda100;--cat-5:#e87ba4;--cat-6:#008300;--cat-7:#4a3aa7;
--font:"Marginalia Sans","Helvetica Neue",Helvetica,Arial,system-ui,sans-serif}
:root[data-theme="dark"]{--bg:#16181B;--panel:#1D2024;--ink:#E8E6E1;--ink-soft:#C3CCD1;--muted:#A6A6A6;--grid:#2F3237;--axis:#C9C9C9;
--focus:#FF4B3E;--focus-soft:#3A1715;--context:#7F8F98;--context-2:#5E6B73;--quiet:#3A4046;--wash:#262D31;--ins:#7FD39F;--ins-bg:#16301F;
--ramp-low:#23282C;--ramp-high:#9CC3DD;
--cat-1:#3987e5;--cat-2:#d95926;--cat-3:#199e70;--cat-4:#c98500;--cat-5:#d55181;--cat-6:#008300;--cat-7:#9085e9}
*{box-sizing:border-box}
a{color:inherit;text-decoration:underline;text-underline-offset:.18em;text-decoration-color:var(--quiet)}a:hover{text-decoration-color:var(--ink)}
body{margin:0 auto;background:var(--bg);color:var(--ink);font:16px/1.55 var(--font);font-optical-sizing:auto;padding:28px clamp(16px,4vw,48px) 48px;max-width:1120px}
.masthead{position:relative;margin-bottom:22px;padding-right:44px}.bar{width:44px;height:8px;background:var(--mark,var(--focus));margin-bottom:12px}
h1{font-size:32px;line-height:1.18;margin:0 0 6px;font-weight:700;letter-spacing:-.01em;max-width:30ch;text-wrap:balance}
.subtitle{margin:0;color:var(--muted);font-size:17.5px;max-width:70ch}
.theme{position:absolute;top:0;right:0;border:1px solid var(--grid);background:var(--panel);color:var(--ink);border-radius:999px;width:34px;height:34px;cursor:pointer;font-size:16px}
h2{font-size:22px;margin:48px 0 8px;line-height:1.3;max-width:52ch;text-wrap:balance}
h3{font-size:17px;margin:0}
.lede{color:var(--muted);margin:0 0 18px;max-width:70ch;font-size:16px}.note{color:var(--muted);font-size:14.5px;margin:8px 0 0}.muted{color:var(--muted);font-size:14.5px}
.glance{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:0 24px;border-top:1px solid var(--axis);padding-top:12px}
.stat .num{font-size:36px;font-weight:700;line-height:1.1}.stat.alert .num{color:var(--focus)}.stat .label{color:var(--muted);font-size:15px;margin-top:4px}
.checks{list-style:none;padding:0;margin:0}.checks li{font-size:16px;padding:8px 0 8px 14px;border-left:3px solid var(--quiet);margin-bottom:6px;max-width:90ch}
.checks li.alert{border-left-color:var(--focus)}.checks.quiet li{border-left-color:var(--grid);color:var(--muted)}
.more{margin-top:14px}.more summary{cursor:pointer;color:var(--muted);font-size:15.5px;margin-bottom:8px}
.mv-section{margin-top:8px}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:30px 34px;margin-top:12px}
.card{border-top:1px solid var(--axis);padding-top:10px;min-width:0}.card header{display:flex;justify-content:space-between;gap:8px;align-items:baseline}
.card .type{color:var(--muted);margin:2px 0 4px;font-size:14.5px}.card .mv-figure{margin:8px 0 6px}
.card dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px 14px;margin:10px 0 0}.card dt{color:var(--muted);font-size:13.5px}
.card dd{margin:0;font-weight:500;overflow-wrap:anywhere;color:var(--muted);font-variant-numeric:tabular-nums}.card dd.key{color:var(--ink);font-weight:700}
.pill{display:inline;font-size:14px;color:var(--muted);white-space:nowrap}.pill.alert{color:var(--focus);font-weight:600}
.filters{display:flex;flex-wrap:wrap;gap:4px 18px;margin:0 0 10px}.filters button{border:0;border-bottom:2px solid transparent;background:none;color:var(--muted);padding:2px 0;border-radius:0;cursor:pointer;font:inherit;font-size:14.5px}
.filters button.on{border-bottom-color:var(--ink);color:var(--ink)}
table.changes{border-collapse:collapse;width:100%;font-size:15px;line-height:1.45}table.changes th{text-align:left;border-bottom:1px solid var(--axis);padding:0 18px 7px 0;font-size:13.5px;color:var(--muted)}
table.changes td{border-bottom:1px solid var(--grid);padding:9px 18px 9px 0;vertical-align:top}table.changes td:nth-child(1){width:18%}table.changes td:nth-child(2){width:16%}
del{color:var(--focus);background:var(--focus-soft);text-decoration:line-through}ins{color:var(--ins);background:var(--ins-bg);text-decoration:none}
.ctx .own{font-weight:600}.ctx .context{font-size:14px;color:var(--muted);margin-top:2px}.ctx .context del,.ctx .context ins{opacity:.75}
.threads{display:grid;gap:18px}.thread{border-top:1px solid var(--grid);padding-top:8px;max-width:80ch}.thread.resolved{opacity:.6}.thread.open{border-top:2px solid var(--focus)}
blockquote{margin:8px 0;padding:4px 12px;border-left:3px solid var(--quiet);color:var(--muted)}.comment p{margin:2px 0 8px}
.shots{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:16px}.shot{margin:0;border-top:1px solid var(--grid);padding-top:6px}
.shot img{display:block;width:100%;height:170px;object-fit:contain;background:repeating-conic-gradient(var(--grid) 0 25%,transparent 0 50%) 0 0/16px 16px}.pages .shot img{height:280px;background:#fff}
.shot figcaption{padding:6px 0;font-size:14px;display:grid;gap:4px}
.reading{max-width:68ch;font-size:17px;line-height:1.65}.reading .row{font-family:ui-monospace,monospace;font-size:14px;margin:2px 0}
.cite{border-left:3px solid var(--mark,var(--focus));padding:8px 14px;margin:0 0 8px;max-width:80ch}.copy{border:1px solid var(--grid);background:var(--panel);color:var(--ink);border-radius:4px;padding:4px 12px;cursor:pointer}
.links{padding-left:18px;max-width:90ch}.links li{margin:4px 0;overflow-wrap:anywhere}
.mv-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:24px 40px;align-items:start}
.mv-figure{margin:22px 0 30px;max-width:760px}.mv-figure.wide{max-width:none}
.mv-title{font-size:18.5px;font-weight:700;line-height:1.35;max-width:60ch;text-wrap:balance}
.mv-subtitle{margin:3px 0 14px;color:var(--muted);font-size:15.5px;max-width:70ch}
.mv-plot{width:100%;position:relative}.mv-plot svg{display:block;overflow:visible;max-width:100%}
.mv-figure figcaption{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-top:10px;padding-top:6px;border-top:1px solid var(--grid);font-size:14px;color:var(--muted)}
.mv-tools{display:flex;gap:6px;justify-content:flex-end;margin-top:6px}
.mv-tools button{font:inherit;font-size:14px;padding:2px 8px;border:1px solid var(--grid);background:transparent;color:var(--muted);border-radius:2px;cursor:pointer}
.mv-tools button:hover{color:var(--ink);border-color:var(--ink-soft)}
.mv-twin{margin-top:8px}.mv-twin summary{cursor:pointer;font-size:14.5px;color:var(--muted)}
.mv-legend{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:14.5px;color:var(--muted);margin:0 0 8px}
.mv-legend-item{display:inline-flex;align-items:center;gap:6px}
.mv-key{display:inline-block;width:12px;height:12px;border-radius:2px}.mv-key.line{height:2px;width:14px;border-radius:1px}
.mv-empty{color:var(--muted);font-style:italic;margin:8px 0;font-size:16px}.mv-caption{color:var(--muted);font-size:14.5px;margin:6px 0 0}
${CALENDAR_CSS}
${JOBJAR_CSS}
.mv-list{margin:10px 0 18px;padding-left:20px;max-width:75ch}.mv-list li{margin:4px 0}
/* marks */
.mv-grid line{stroke:var(--grid);stroke-width:1}
.mv-base{stroke:var(--axis);stroke-width:1.2}
.mv-axis{fill:var(--muted);font:13px var(--font);font-variant-numeric:tabular-nums}
.mv-axis-title{fill:var(--muted);font:13px var(--font)}
.mv-cat{fill:var(--ink);font:13.5px var(--font)}.mv-cat.strong{font-weight:700}
.mv-value{fill:var(--muted);font:13px var(--font);font-variant-numeric:tabular-nums}.mv-value.strong{fill:var(--ink);font-weight:700}
.mv-end{fill:var(--muted);font:13px var(--font)}.mv-end.strong{fill:var(--ink);font-weight:700}
.mv-note{fill:var(--ink);font:13px var(--font)}.mv-note.strong{font-weight:700}
.mv-colhead{fill:var(--ink);font:700 13.5px var(--font)}
.mv-inbar{fill:#fff;font:600 13px var(--font)}.mv-inbar.dark{fill:var(--ink)}
.mv-stem.focus{stroke:var(--focus);stroke-opacity:.45}
.mv-scale{display:flex;align-items:center;gap:8px;font-size:13.5px;color:var(--muted);margin:0 0 8px}.mv-ramp{display:inline-block;width:120px;height:8px;border-radius:2px;background:linear-gradient(90deg,var(--ramp-low),var(--ramp-high))}
.mv-cellbar.lead{background:var(--mark,var(--focus))}
.mv-hero{fill:var(--focus);font:700 44px var(--font)}
.mv-line{fill:none;stroke-width:2;stroke-linejoin:round;stroke-linecap:round}.mv-line.focus{stroke-width:2.6}
.mv-wash{opacity:.1}
.mv-dot{stroke:var(--bg);stroke-width:2;fill:var(--context)}.mv-dot.far,.mv-dot.hollow{fill:none;stroke:var(--focus);stroke-width:1.5}
.mv-stem{stroke:var(--quiet);stroke-width:2}.mv-track{stroke:var(--grid);stroke-width:1}
.mv-ref{stroke:var(--ink-soft);stroke-width:1.2;stroke-dasharray:4 3}
.mv-median{stroke:var(--ink);stroke-width:2}.mv-mean{stroke:var(--muted);stroke-width:1.5;stroke-dasharray:4 3}
.mv-box{fill-opacity:.35;stroke:none}
.mv-ring{fill:none;stroke:var(--focus);stroke-width:2}
.mv-muted{opacity:.4}.mv-ref-label{paint-order:stroke;stroke:var(--bg);stroke-width:4px;stroke-linejoin:round}.mv-compare-halo{stroke:var(--bg);stroke-width:6}.mv-compare{stroke:var(--ink);stroke-width:2;stroke-dasharray:5 3}
.mv-cross{stroke:var(--axis);stroke-width:1;opacity:.5}
.mv-connector{stroke:var(--quiet);stroke-width:1}
.mv-target{stroke:var(--ink);stroke-width:2.5}.mv-track-band{fill:var(--wash)}
.mv-cell{fill:none;stroke:var(--grid)}
.mv-heat.missing{stroke:var(--grid);stroke-dasharray:2 2}
.mv-mark{transition:opacity .15s}.mv-hot{opacity:.75}
[tabindex]:focus{outline:none}[tabindex]:focus-visible{outline:2px solid var(--ink-soft);outline-offset:2px}
.mv-tip{position:fixed;z-index:20;pointer-events:none;display:none;background:var(--panel);color:var(--ink);border:1px solid var(--grid);border-radius:3px;padding:8px 11px;font:13.5px/1.45 var(--font);box-shadow:0 2px 10px rgba(0,0,0,.14);max-width:280px}
.mv-tip-title{font-weight:700;margin-bottom:4px;padding-bottom:3px;border-bottom:1px solid var(--grid)}
.mv-tip-row{display:flex;align-items:center;gap:8px;justify-content:space-between}.mv-tip-row .mv-key{width:12px;height:2px}
.mv-tip-label{color:var(--muted);margin-right:auto}.mv-tip-row strong{font-variant-numeric:tabular-nums}.mv-tip-row.hot strong{color:var(--ink)}
/* big number + text */
.mv-ban{padding:4px 0}.mv-ban-label{color:var(--muted);font-size:15px}.mv-ban-value{font-size:56px;line-height:1.05;font-weight:700;letter-spacing:-.02em}
.mv-ban-value.alert{color:var(--focus)}.mv-ban-context{font-size:16.5px;margin-top:4px;color:var(--ink)}
.mv-text{font-size:20px;line-height:1.5;max-width:60ch;margin:0}.mv-emph{color:var(--focus);font-weight:700}
/* tables: hug content, steady column gap, readable rows, numbers aligned */
.mv-scroll{overflow-x:auto;margin:6px 0}
.mv-table{border-collapse:collapse;width:auto;min-width:min(100%,22rem);max-width:100%;font-size:15px;line-height:1.45}
.mv-table.wide{width:100%}
.mv-nosrc{font-style:italic}.mv-act-ctl:empty{display:none}.mv-act-ctl{display:flex;gap:2px;flex-wrap:wrap;margin:4px 0 0 -8px;align-items:center}
.mv-kwb{font:600 13px var(--font,inherit);background:transparent;border:0;color:var(--muted);border-radius:4px;padding:3px 8px;cursor:pointer}tr:hover .mv-kwb,tr:focus-within .mv-kwb{color:var(--ink)}.mv-kwb:hover{background:var(--grid,#e8e8e8);color:var(--ink)}.mv-kwb:focus-visible{outline:2px solid var(--ink);outline-offset:1px}.mv-kw-more:not([hidden]){display:inline-flex;flex-wrap:wrap;gap:6px;margin-left:6px}
.mv-act-ctl input{font:13.5px inherit;padding:2px 6px;border:1px solid var(--grid,#ccc);border-radius:4px;background:transparent;color:var(--ink)}.mv-kw-note{font-size:13.5px;color:var(--ink)}.mv-kw-note.alert{color:var(--accent)}
tr.mv-changed td:first-child>a,tr.mv-changed td:first-child{color:var(--muted)}tr.mv-done-now .mv-when{color:var(--muted)}tr.mv-done-now td:first-child>:first-child{text-decoration:line-through}
.mv-draft{border:1px solid var(--grid,#ddd);padding:10px 14px;margin:8px 0 14px}.mv-draft-meta{font-size:13.5px;color:var(--muted);margin:0 0 4px}.mv-draft-text{white-space:pre-wrap;font:inherit;font-size:16px;line-height:1.5;margin:0;color:var(--ink)}.mv-draft-note{font-size:13.5px;margin:6px 0 0}.mv-draft-ctl{display:flex;gap:6px;margin-top:6px}.mv-draft-ctl:empty{display:none}
@media print{.mv-act-ctl,.mv-draft-ctl,.mv-nosrc{display:none}}
.mv-table th{text-align:left;border-bottom:1px solid var(--axis);padding:0 18px 7px;font-weight:600;font-size:13.5px;color:var(--muted);vertical-align:bottom;white-space:nowrap}
.mv-table td{border-bottom:1px solid var(--grid);padding:9px 18px;vertical-align:top;max-width:42ch;overflow-wrap:anywhere}
.mv-table th:first-child,.mv-table td:first-child{padding-left:0}.mv-table th:last-child,.mv-table td:last-child{padding-right:0}
.mv-table .num{text-align:right;font-variant-numeric:tabular-nums lining-nums;white-space:nowrap}
.mv-table tbody tr:hover{background:var(--wash)}.mv-table tr.lead td{font-weight:700;background:var(--focus-soft)}
.mv-table tfoot td{border-top:1px solid var(--axis);border-bottom:0;font-weight:700}
.mv-table th.sortable{cursor:pointer}.mv-table th[aria-sort="ascending"]::after{content:" ▲";font-size:9px}.mv-table th[aria-sort="descending"]::after{content:" ▼";font-size:9px}
.mv-cellbar{display:inline-block;height:8px;background:var(--context);border-radius:0 2px 2px 0;margin-right:8px;vertical-align:middle}
footer{display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-top:48px;padding-top:10px;border-top:1px solid var(--grid);color:var(--muted);font-size:13.5px}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
/* Boundaries: each graphic is one enclosed unit (title, plot, caption, numbers,
   export) so a reader can tell where one ends and the next begins. Quiet
   hairlines and a slightly lifted panel, never shadows or heavy boxes, so the
   frame never competes with the data. Sections get a stronger rule above. */
.mv-section{margin-top:44px;padding-top:2px;border-top:1px solid var(--axis)}
.mv-section>h2{margin-top:14px}
.mv-section .mv-section{border-top-color:var(--grid)}
.mv-figure{background:var(--panel);border:1px solid var(--grid);border-radius:4px;padding:18px 20px 14px}
.mv-row>.mv-figure{margin:0}
.mv-row{margin:22px 0 30px}
.mv-figure figcaption{margin-top:12px}
.mv-tools{margin-top:8px}
.mv-twin{margin-top:10px}
.cards{gap:18px}
.card{background:var(--panel);border:1px solid var(--grid);border-radius:4px;padding:14px 16px 16px}
.card header{padding-bottom:8px;border-bottom:1px solid var(--grid);margin-bottom:8px}
.card .mv-figure{background:none;border:0;border-radius:0;padding:0}
.shot{background:var(--panel);border:1px solid var(--grid);border-radius:4px;padding:10px}
.shot img{border:1px solid var(--grid)}
.threads{gap:14px}
.thread{background:var(--panel);border:1px solid var(--grid);border-radius:4px;padding:12px 16px}
.thread.open{border-color:var(--grid);border-left:3px solid var(--mark,var(--focus))}
.shots{margin-top:18px}
.shot figcaption .pill{justify-self:start}
/* issues: an accordion of review issues, evidence beside each decision */
.mv-issue{background:var(--panel);border:1px solid var(--grid);border-radius:4px;margin:10px 0;max-width:900px}
.mv-issue.alert{border-left:3px solid var(--mark,var(--focus))}
.mv-issue>summary{display:flex;gap:14px;align-items:baseline;padding:14px 18px;cursor:pointer;list-style:none}
.mv-issue>summary::-webkit-details-marker{display:none}
.mv-issue-num{font-weight:700;color:var(--muted);font-variant-numeric:tabular-nums;min-width:1.4em}

.mv-issue-head{flex:1;display:flex;flex-direction:column;gap:6px;min-width:0}
.mv-issue-title{font-weight:700;font-size:17px;line-height:1.35}
.mv-issue-tags{display:flex;flex-wrap:wrap;gap:6px}
.mv-issue-status{font-size:13.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted);white-space:nowrap}
.mv-issue-status.alert{color:var(--focus)}
.mv-issue>summary::after{content:"+";color:var(--muted);font-size:18px;line-height:1;margin-left:6px}
.mv-issue[open]>summary::after{content:"\u2212"}
.mv-issue[open]>summary{border-bottom:1px solid var(--grid)}
.mv-issue-body{padding:6px 18px 18px 50px}
.mv-issue-part{margin-top:14px}.mv-issue-part>p{margin:4px 0 0;max-width:75ch}
.mv-kicker{display:block;font-size:13.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);margin-bottom:4px}
.mv-excerpt{margin:4px 0 0;padding:8px 14px;border-left:3px solid var(--context);background:var(--wash);color:var(--ink);font-style:italic;white-space:pre-wrap;max-width:75ch}
.mv-where{margin:4px 0 0;font-size:14px;color:var(--muted)}
.mv-quote{margin:10px 0 0;max-width:75ch}.mv-quote blockquote{margin:0;padding:2px 0 2px 14px;border-left:3px solid var(--quiet);color:var(--ink);white-space:pre-wrap}
.mv-quote blockquote.paraphrase{font-style:italic;color:var(--ink-soft)}.mv-quote blockquote .mv-kicker{font-style:normal}
.mv-quote.flagged blockquote{border-left-color:var(--focus)}
.mv-quote figcaption{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline;margin:4px 0 0 17px;font-size:14px}
.mv-quote .who{font-weight:600;color:var(--ink)}.mv-quote .ref{color:var(--muted)}
.mv-resolution{margin-top:18px;padding:12px 16px;border:1px solid var(--context);border-radius:4px;max-width:75ch}
.mv-resolution p{margin:2px 0 0}.mv-resolution .mv-kicker{color:var(--ink)}
.mv-decision{margin-top:8px!important;padding-top:8px;border-top:1px solid var(--grid)}.mv-resolution>.mv-decision:first-child{margin-top:0!important;padding-top:0;border-top:0}
.mv-details{margin-top:18px}.mv-details[open]>summary{margin-bottom:12px}
.mv-lead{font-size:19px;line-height:1.4;font-weight:600;margin:10px 0 0;max-width:62ch;padding-left:12px;border-left:3px solid var(--context)}
.mv-lead.alert{border-left-color:var(--focus)}
.mv-basis{margin:10px 0 0;color:var(--muted);font-size:14.5px;max-width:80ch}
.mv-basis-tag{display:inline;font-size:14px;line-height:1.3;margin-left:6px;color:var(--muted);white-space:normal;font-weight:400;font-style:italic}
.mv-basis-tag.alert{border:1px solid var(--focus);color:var(--focus)}
.mv-stage{display:flex;flex-wrap:wrap;gap:0;list-style:none;padding:0;margin:14px 0 0;font-size:13.5px}
.mv-stage li{padding:3px 12px;border:1px solid var(--grid);margin-right:-1px;color:var(--muted)}
.mv-stage li.done{color:var(--ink-soft)}.mv-stage li.now{color:var(--ink);font-weight:700;border-color:var(--ink);position:relative;z-index:1}
.mv-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px 28px;margin:14px 0;max-width:900px}
.mv-facts dt{font-size:13.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)}
.mv-facts dd{margin:3px 0 0;white-space:pre-line}
.mv-actions tr.alert td:first-child{box-shadow:inset 3px 0 0 var(--mark,var(--focus));padding-left:10px}.mv-actions tr.alert .mv-when{color:var(--focus);font-weight:700}
.mv-actions tr.done td{color:var(--muted)}.mv-actions tr:target td{background:var(--focus-soft)}
.mv-actions{margin-top:6px}.mv-table.wide.mv-actions{max-width:860px;font-size:16px}.mv-age-cell{width:132px}.mv-age{display:flex;align-items:center;gap:8px;width:120px}.mv-age-bar{display:block;height:8px;background:var(--muted);flex:none}.mv-age-n{font-size:13.5px;color:var(--muted);white-space:nowrap}.mv-age.stale .mv-age-bar{background:var(--accent)}.mv-age.stale .mv-age-n{color:var(--ink);font-weight:600}.mv-actions td{padding-top:12px;padding-bottom:12px}.glance+.mv-scroll,header+.mv-scroll{margin-top:22px}
.mv-parallel{margin:12px 0;max-width:1000px}.mv-par-head,.mv-par-row{display:grid;grid-template-columns:1fr 1fr;gap:0 24px}
.mv-par-head{font-size:13.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);border-bottom:1px solid var(--axis);padding-bottom:6px}
.mv-par-row{border-bottom:1px solid var(--grid);padding:9px 0}.mv-par-row.alert{box-shadow:inset 3px 0 0 var(--mark,var(--focus));padding-left:10px}
.mv-par-cell{white-space:pre-wrap;overflow-wrap:anywhere}.mv-par-note{grid-column:1/-1;margin:6px 0 0;color:var(--muted);font-size:14.5px}
.mv-grid-line{stroke:var(--grid);stroke-width:1}
.mv-flash{animation:mv-flash 1.6s ease-out}@keyframes mv-flash{0%{background:var(--focus-soft)}100%{background:transparent}}@media (prefers-reduced-motion:reduce){.mv-flash{animation:none;outline:2px solid var(--ink)}}
/* Each folding section is one card (Gestalt enclosure): panel surface on the
   page ground, hairline edge, the heading inside. Things inside a card don't
   get a second box; calendar days and issue rows sit on the page ground so
   they still read as separate items within it. */
body>.mv-section{background:var(--panel);border:1px solid var(--grid);border-radius:6px;padding:4px 22px 14px;margin-top:16px}
body>.mv-section>h2,body>.mv-section.mv-fold>summary h2{margin:12px 0 10px}
body>.mv-section .mv-figure{background:none;border:0;border-radius:0;padding:0;margin:14px 0 18px}
body>.mv-section .mv-issue,body>.mv-section .mv-cal td:not(.mv-cal-empty),body>.mv-section .card,body>.mv-section .thread,body>.mv-section .shot{background:var(--bg)}
body>.mv-section .mv-callout{background:var(--bg)}
.mv-fold>summary{display:flex;align-items:baseline;gap:14px;cursor:pointer;list-style:none;padding:2px 0}
.mv-fold>summary::-webkit-details-marker{display:none}
.mv-fold>summary h2{margin:14px 0 8px}
.mv-fold>summary::after{content:"+";margin-left:auto;color:var(--muted);font-size:20px;line-height:1}
.mv-fold[open]>summary::after{content:"\u2212"}
.mv-fold-sum{color:var(--muted);font-size:15.5px}
.mv-fold[open]>summary .mv-fold-sum{display:none}
.mv-fold>summary:focus-visible{outline:2px solid var(--ink-soft);outline-offset:2px}
.mv-journal{max-width:820px;margin:8px 0 24px}
/* Gestalt similarity: every box that sits on the page ground is the same
   card, the full content width, with the same edge, corner and spacing.
   Narrower boxes read as a different kind of thing, so none are allowed at
   the top level; widths inside a card still follow the reading measure.
   Side-by-side figures (.mv-row) share that one width between them. */
body>.mv-figure,body>.mv-callout,body>.mv-issue,body>.mv-journal,body>.mv-parallel,body>.mv-calendar,body>.mv-row{max-width:none;width:auto;box-sizing:border-box;margin:16px 0 0}
body>.mv-figure,body>.mv-callout,body>.mv-issue,body>.mv-row>.mv-figure{background:var(--panel);border:1px solid var(--grid);border-radius:6px}
body>.mv-figure{padding:18px 22px 14px}
/* The card spans the page; the graphic inside keeps its own size. A chart
   supports the text, so it is only as wide as it reads well (wide figures,
   like timelines, opt in to the full card). */
body>.mv-figure:not(.wide)>*{max-width:716px}
body>.mv-callout{padding:14px 22px}
body>.mv-callout.alert{border-left:3px solid var(--mark,var(--focus))}
.mv-jr-head{position:sticky;top:0;z-index:1;background:var(--bg);padding:8px 0 6px;margin:0;font-size:15px;color:var(--ink-soft);border-bottom:1px solid var(--grid)}
.mv-jr-list{list-style:none;margin:0;padding:0 0 8px;border-left:2px solid var(--grid);margin-left:6px}
.mv-jr-entry{position:relative;display:grid;grid-template-columns:64px 1fr;gap:12px;padding:12px 0 12px 18px;transition:opacity .45s ease,transform .45s ease,background-color .6s ease}
.mv-journal.mv-anim .mv-jr-entry:not(.mv-in){opacity:0;transform:translateY(14px)}
.mv-jr-entry:target{background:var(--focus-soft)}.mv-jr-entry.mv-hidden,.mv-jr-month.mv-hidden{display:none}
.mv-tl-link{cursor:pointer}.mv-tl-link:hover .mv-tl-dot,.mv-tl-link:focus .mv-tl-dot{stroke:var(--ink);stroke-width:2}
html{scroll-behavior:smooth}
.mv-jr-entry::before{content:"";position:absolute;left:-7px;top:18px;width:12px;height:12px;border-radius:50%;background:var(--context-2);border:2px solid var(--bg)}
.mv-jr-entry.strong::before{background:var(--ink)}.mv-jr-entry.focus::before{background:var(--focus)}
.mv-jr-date{color:var(--muted);font-size:14.5px;font-variant-numeric:tabular-nums;padding-top:1px}
.mv-jr-body p{margin:0;max-width:65ch}.mv-jr-label{display:block;font-size:13.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted);margin-bottom:2px}
.mv-jr-entry.focus .mv-jr-label{color:var(--focus)}
.mv-jr-detail{color:var(--muted);font-size:14.5px;margin-top:4px!important}
@media print{.mv-jr-head{position:static}.mv-jr-filters{display:none}.mv-journal .mv-jr-entry{opacity:1!important;transform:none!important}}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}.mv-journal .mv-jr-entry{opacity:1!important;transform:none!important}}
.mv-tl-dot{fill:var(--context-2);stroke:var(--panel);stroke-width:1.5}.mv-tl-dot.strong{fill:var(--ink)}.mv-tl-dot.focus{fill:var(--focus)}
.mv-matrix thead th:not(:first-child){text-align:center}.mv-matrix .mv-cellsym{text-align:center;font-variant-numeric:tabular-nums;white-space:nowrap}
.mv-matrix tbody th{text-align:left;font-weight:600;color:var(--ink);font-size:15px;white-space:normal;padding-left:0;border-bottom:1px solid var(--grid);vertical-align:top}
.mv-matrix .mv-celltext{text-align:left}.mv-matrix td.focus{color:var(--focus);font-weight:700;background:var(--focus-soft)}
.mv-matrix thead th:first-child,.mv-matrix tbody th{position:sticky;left:0;background:var(--bg);z-index:1}
@media print{.mv-issue{break-inside:avoid}.mv-issue>summary::after{content:none}}
@media print{.theme,.mv-tools,.mv-tip,.filters,.copy{display:none!important}body{background:#fff;max-width:none;padding:0;font-size:10.5pt}
 .mv-figure,.card,.thread,.shot,.mv-callout{break-inside:avoid}h2{break-after:avoid}a{text-decoration:none}}
`;

/** Runs before paint: an explicit choice wins, then Obsidian's theme (inside Marginalia's preview), then the system setting. */
export const THEME_BOOT = `(function(){var t=null;try{t=localStorage.getItem('marginalia-report-theme')}catch(e){}
if(!t){try{var b=window.parent&&window.parent!==window&&window.parent.document.body;if(b&&b.classList.contains('theme-dark'))t='dark';else if(b&&b.classList.contains('theme-light'))t='light'}catch(e){}}
if(!t)t=window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.setAttribute('data-theme',t);
try{var pb=window.parent&&window.parent!==window&&window.parent.document.body;var raw=pb&&getComputedStyle(pb).getPropertyValue('--interactive-accent').trim(),a='';
if(raw){var pr=document.createElement('i');pr.style.color=raw;if(pr.style.color){document.documentElement.appendChild(pr);a=getComputedStyle(pr).color;pr.remove()}}
if(a&&/^rgba?\\(/i.test(a)){var P=function(c){var m=c.match(/[\\d.]+/g);return [+m[0],+m[1],+m[2]]},
L=function(c){var w=[.2126,.7152,.0722],s=0;for(var i=0;i<3;i++){var v=c[i]/255;s+=w[i]*(v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4))}return s},
C=function(x,y){var p=L(x),q=L(y);return (Math.max(p,q)+.05)/(Math.min(p,q)+.05)},
R=function(c,bgs,to){for(var t=0;t<=1.0001;t+=.05){var m=[0,1,2].map(function(i){return c[i]+(to[i]-c[i])*t});if(bgs.every(function(b){return C(m,b)>=4.5}))return 'rgb('+m.map(Math.round).join(',')+')'}return 'rgb('+to.join(',')+')'},
c=P(a),lt=R(c,[[245,244,239],[255,255,255]],[0,0,0]),dk=R(c,[[22,24,27],[29,32,36]],[255,255,255]),st=document.createElement('style');
st.textContent=':root{--focus:'+lt+';--focus-soft:color-mix(in srgb,'+lt+' 14%,var(--bg))}:root[data-theme="dark"]{--focus:'+dk+';--focus-soft:color-mix(in srgb,'+dk+' 22%,var(--bg))}';document.head.appendChild(st)}}catch(e){}})();`;

/** Page behaviour outside the charts: theme toggle, printing in light, copy buttons, row filters. */
const PAGE_JS = `(function(){
var tb=document.querySelector('.theme');if(tb)tb.addEventListener('click',function(){var r=document.documentElement,n=r.getAttribute('data-theme')==='dark'?'light':'dark';r.setAttribute('data-theme',n);try{localStorage.setItem('marginalia-report-theme',n)}catch(e){}});
var printTheme=null,printing=false;window.addEventListener('beforeprint',function(){printing=true;var r=document.documentElement;printTheme=r.getAttribute('data-theme');r.setAttribute('data-theme','light');document.querySelectorAll('details.more,details.mv-twin,details.mv-issue,details.mv-fold,details.mv-details').forEach(function(d){d.setAttribute('open','')})});
document.querySelectorAll('details.mv-issue').forEach(function(d){d.addEventListener('toggle',function(){if(!d.open||printing)return;document.querySelectorAll('details.mv-issue[open]').forEach(function(o){if(o!==d)o.removeAttribute('open')})})});
window.addEventListener('afterprint',function(){if(printTheme)document.documentElement.setAttribute('data-theme',printTheme);setTimeout(function(){printing=false},0)});
(function(){var reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
document.querySelectorAll('.mv-journal').forEach(function(j){var items=j.querySelectorAll('.mv-jr-entry');
if(!reduce&&'IntersectionObserver' in window){j.classList.add('mv-anim');var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('mv-in');io.unobserve(e.target)}})},{rootMargin:'0px 0px -8% 0px'});items.forEach(function(it){io.observe(it)});window.addEventListener('beforeprint',function(){items.forEach(function(it){it.classList.add('mv-in')})})}
j.querySelectorAll('.mv-jr-filters button').forEach(function(b){b.addEventListener('click',function(){var v=b.getAttribute('data-jr');j.querySelectorAll('.mv-jr-filters button').forEach(function(x){x.classList.toggle('on',x===b)});
items.forEach(function(it){var g=(it.getAttribute('data-groups')||'').split('|');it.classList.toggle('mv-hidden',!!v&&g.indexOf(v)<0);it.classList.add('mv-in')});
j.querySelectorAll('.mv-jr-month').forEach(function(m){m.classList.toggle('mv-hidden',!m.querySelector('.mv-jr-entry:not(.mv-hidden)'))})})})});
document.querySelectorAll('a.mv-tl-link').forEach(function(a){a.addEventListener('click',function(){var t=document.getElementById((a.getAttribute('href')||'').slice(1));if(!t)return;var j=t.closest('.mv-journal');if(j){var all=j.querySelector('.mv-jr-filters button[data-jr=""]');if(all&&t.classList.contains('mv-hidden'))all.click()}t.classList.add('mv-in')})})})();
function mvReveal(t){if(!t)return;for(var p=t.parentElement;p;p=p.parentElement){if(p.tagName==='DETAILS'&&!p.open)p.open=true;if(p.hidden&&p.classList&&p.classList.contains('mv-cal-month'))p.hidden=false}var j=t.closest&&t.closest('.mv-journal');if(j&&t.classList.contains('mv-hidden')){var all=j.querySelector('.mv-jr-filters button[data-jr=""]');if(all)all.click()}t.classList.add('mv-in');try{t.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}catch(e){t.scrollIntoView()}t.classList.remove('mv-flash');void t.offsetWidth;t.classList.add('mv-flash')}
document.addEventListener('click',function(ev){var a=ev.target.closest&&ev.target.closest('a[href^="#"]');if(!a)return;var id=decodeURIComponent((a.getAttribute('href')||'').slice(1));var t=id&&document.getElementById(id);if(!t)return;ev.preventDefault();mvReveal(t);if(history.replaceState)history.replaceState(null,'','#'+id)});
(function(){var nav=document.querySelector('.mv-toc');if(!nav)return;var links=[].slice.call(nav.querySelectorAll('a[href^="#"]'));
var targets=links.map(function(a){return document.getElementById(a.getAttribute('href').slice(1))});
function mark(){var line=window.innerHeight*0.45,cur=-1;targets.forEach(function(t,i){if(t&&t.getBoundingClientRect().top<=line)cur=i});if(cur<0)cur=0;
if(window.innerHeight+window.scrollY>=document.documentElement.scrollHeight-4)cur=targets.length-1;
links.forEach(function(a,i){a.classList.toggle('on',i===cur);if(i===cur)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current')})}
var raf=0;window.addEventListener('scroll',function(){if(!raf)raf=requestAnimationFrame(function(){raf=0;mark()})},{passive:true});mark();
nav.addEventListener('click',function(ev){var a=ev.target.closest&&ev.target.closest('a');if(!a)return;var t=document.getElementById(a.getAttribute('href').slice(1));if(t&&t.tagName==='DETAILS')t.open=true});
var fb=nav.querySelector('.mv-toc-fold');if(fb)fb.addEventListener('click',function(){var open=fb.getAttribute('aria-pressed')!=='true';printing=true;
document.querySelectorAll('details').forEach(function(d){if(open)d.setAttribute('open','');else d.removeAttribute('open')});setTimeout(function(){printing=false},80);
fb.setAttribute('aria-pressed',String(open));fb.textContent=open?'Close all':'Open all'})})();
(function(){if(document.documentElement.hasAttribute('data-kw-live'))return;var pre='marginalia-done:'+location.pathname+':';
document.querySelectorAll('input[data-local-done]').forEach(function(i){var k=pre+i.getAttribute('data-local-done'),tr=i.closest('tr,.mv-row');
try{var v=localStorage.getItem(k);if(v!==null)i.checked=v==='1'}catch(e){}if(tr)tr.classList.toggle('done',i.checked);
i.addEventListener('change',function(){try{localStorage.setItem(k,i.checked?'1':'0')}catch(e){}if(tr)tr.classList.toggle('done',i.checked)})})})();
${CALENDAR_SCRIPT}
${JOBJAR_SCRIPT}
document.querySelectorAll('.copy').forEach(function(b){b.addEventListener('click',function(){var t=document.getElementById(b.getAttribute('data-copy')).textContent;try{navigator.clipboard.writeText(t);b.textContent='Copied'}catch(e){}})});
document.querySelectorAll('.filters').forEach(function(box){box.addEventListener('click',function(ev){var b=ev.target.closest('button');if(!b)return;box.querySelectorAll('button').forEach(function(x){x.classList.toggle('on',x===b)});var v=b.getAttribute('data-value');
 document.querySelectorAll('table.changes tbody tr').forEach(function(tr){tr.style.display=!v||tr.getAttribute('data-who')===v?'':'none'})})});
})();`;
