import { esc, renderReportPage, type Block, type Card, type FigureSpec, type ReportSpec } from './viz/viz';

import { t as i18nT } from '../i18n/t';
/**
 * Report pages for the file-analysis tools. Each builder turns a tool's
 * result into a ReportSpec for the shared viz library (src/agent/viz/viz.ts):
 * a headline that states the finding, the key numbers, what to fix or
 * confirm first, then figures and tables, so a person takes in what the
 * tool found in seconds.
 *
 * Chart choices follow the library's rules: red only for what needs
 * attention, grey for context, the right form for the data's shape (and
 * none when a picture would mislead), and every chart with a table twin.
 * Tool data is untrusted text, so anything placed in HTML goes through esc().
 */

// These are the report fields emitted by the Python file readers. The JSON
// boundary is in fileAnalysisTools; the builders only read these fields.
interface Place {
  slide?: number; sheet?: string; cell?: string; part?: string;
  heading?: string; paragraph?: number; table?: { table: number; row: number; cell: number };
  where?: string; altText?: string; decorative?: boolean;
}

interface ReportPayload {
  file: string;
  notes?: string[];
  warnings?: string[];
}

interface Column {
  name: string; type: string; typeDescription?: string; unit?: string;
  missing?: number; missingPercent: number; mean?: number; median?: number | string;
  mode?: (number | string)[]; min?: number; max?: number; q1?: number; q3?: number;
  std?: number; shape?: string; outliers?: number; top?: unknown[];
  modeShare?: number; distinct?: number; earliest?: string; latest?: string;
  yes?: number; no?: number; yesPercent?: number; examples?: string[];
  possibleDuplicates?: { label: string }[][];
}

type ColumnChart =
  | { kind: 'histogram'; counts: number[]; edges: number[]; mean?: number; median?: number; beyondLow?: number; beyondHigh?: number }
  | { kind: 'bars'; bars: { label: string; count: number }[]; others: number; ordered?: boolean; flagged?: Record<string, string> }
  | { kind: 'timeline'; unit: string; series: { period: string; count: number }[] }
  | { kind: 'yesno'; yes: number; no: number };

interface DescribePayload extends ReportPayload {
  rows: number; columns: number;
  columnDetails?: Column[];
  charts?: { columns?: Record<string, ColumnChart>; scatter?: { sampled?: boolean; columns: string[]; rows: number[][] } };
  relationships?: { a: string; b: string; spearman: number; description: string; rows: number }[];
  summary?: { thingsToCheck?: number };
  thingsToCheck?: { level: string; text: string }[];
  source?: { sheet?: string; format?: string };
}

interface RevisionChange extends Place {
  author?: string; date?: string; type: string; detail?: string;
  oldText?: string; newText?: string; context?: string;
}
interface RevisionComment extends Place {
  id: string; replyTo?: string | null; author?: string; dateUtc?: string; date?: string;
  text?: string; status?: string; anchoredText?: string;
}
interface RevisionsPayload extends ReportPayload {
  changes?: RevisionChange[]; comments?: RevisionComment[]; trackChangesOn?: boolean;
  summary?: { changes?: number; comments?: number; openComments?: number; byAuthor?: Record<string, { changes: number; comments: number }> };
}

interface ImagePayload extends ReportPayload {
  images?: { file: string; placements: Place[]; gps?: { latitude: number; longitude: number }; widthPx?: number; heightPx?: number; format?: string; exif?: { cameraModel?: string; taken?: string } }[];
  duplicates?: string[][];
  summary?: { images?: number; placements?: number; missingAltText?: number; withGps?: number; duplicateGroups?: number };
}
interface PdfPagesPayload extends ReportPayload {
  pages: number; dpi: number; images?: { file: string; page: number; hasText: boolean }[];
  summary?: { scannedPages?: number };
}

interface ChartMismatch { point: number; chartShows?: number | null; sourceHas?: number | null }
interface ChartSeries {
  name?: string; values: (number | null)[]; categories?: (string | number | null)[];
  sourceCheck?: { status?: string; mismatches?: ChartMismatch[] };
}
interface ChartEntry {
  n: number; title?: string | null; chartTypes?: string[]; placements: Place[]; series?: ChartSeries[];
}
interface ChartsPayload extends ReportPayload {
  charts?: ChartEntry[];
  summary?: { charts?: number; seriesMatchingSource?: number; seriesNotMatchingSource?: number };
}

interface PdfTablesPayload extends ReportPayload {
  searchedPages: number; workbook?: string | null;
  tables?: { page: number; n: number; header?: string[]; rows: number; columns: number; confidence: string; file: string; preview: TableCell[][] }[];
  summary?: { tables?: number; scannedPages?: number };
}
interface PdfReviewPayload extends ReportPayload {
  pages: number; properties?: Record<string, string | number | null>;
  comments?: { type: string; page: number; date?: string; markedText?: string; author?: string; isReply?: boolean; text?: string }[];
  summary?: { byAuthor?: Record<string, number>; scannedPages?: number; links?: number };
}
interface HtmlPagePayload extends ReportPayload {
  page?: { author?: string; title?: string; site?: string; published?: string; address?: string; savedOn?: string };
  text?: string; textTruncated?: boolean;
  links?: { external?: boolean; text?: string; url: string }[];
  tables?: { preview: TableCell[][] }[];
  summary?: { words?: number; readingMinutes?: number; tables?: number; externalLinks?: number };
}

export { esc };

function fmt(n: unknown): string {
  if (typeof n !== 'number' || !isFinite(n)) return n === null || n === undefined ? '–' : esc(n);
  const abs = Math.abs(n);
  const digits = abs >= 1000 ? 0 : abs >= 100 ? 1 : abs >= 1 ? 2 : 3;
  return n.toLocaleString('en-US', { maximumFractionDigits: digits });
}

/** 0.915 -> "0.9%", 12.4 -> "12%", 0.004 -> "under 0.1%". */
function pct(v: number): string {
  if (v === 0) return '0%';
  if (v < 0.1) return 'under 0.1%';
  return `${v < 10 ? v.toFixed(1).replace(/\.0$/, '') : Math.round(v)}%`;
}

function plural(n: number, word: string, words = `${word}s`): string {
  return `${(n ?? 0).toLocaleString('en-US')} ${n === 1 ? word : words}`;
}

function fileLink(path: string | undefined | null, label?: string): string {
  if (!path) return '';
  const portable = String(path).replace(/\\/g, '/');
  const name = portable.split('/').slice(1).join('/') || portable;
  return `<a href="${esc(encodeURI(name))}">${esc(label ?? name)}</a>`;
}

function where(p: Place): string {
  if (!p) return '';
  if (p.slide) return `slide ${p.slide}`;
  if (p.sheet) return `${p.sheet}${p.cell ? ` · ${p.cell}` : ''}`;
  const bits = [p.part && p.part !== 'body' ? p.part : '', p.heading ? `under “${p.heading}”` : '', p.paragraph ? `paragraph ${p.paragraph}` : ''];
  if (p.table) bits.push(`table ${p.table.table}, row ${p.table.row}, cell ${p.table.cell}`);
  return bits.filter(Boolean).join(' · ') || p.where || '';
}

/** A table figure from a header row plus string rows (PDF and web page tables). */
type TableCell = string | number | boolean | null;

function gridTable(rows: TableCell[][], title?: string, subtitle?: string): FigureSpec {
  const [head = [], ...body] = rows;
  const width = Math.max(head.length, ...body.map((r) => r.length));
  const columns = Array.from({ length: width }, (_, i) => ({ key: `c${i}`, label: String(head[i] ?? i18nT("Column {0}", i + 1)) }));
  const toValue = (v: TableCell | undefined) => {
    const t = String(v ?? '').trim();
    const n = Number(t.replace(/,/g, ''));
    return t !== '' && /^[-+]?[\d,]*\.?\d+$/.test(t) && isFinite(n) ? n : t;
  };
  return { type: 'table', title, subtitle, columns, rows: body.map((r) => Object.fromEntries(columns.map((c, i) => [c.key, toValue(r[i])]))) };
}

const checksFrom = (p: ReportPayload) => [
  ...(p.warnings ?? []).map((w: string) => ({ level: 'check', text: w })),
  ...(p.notes ?? []).map((n: string) => ({ level: 'info', text: n })),
];

// ---------------------------------------------------------------------------
// describe_data
// ---------------------------------------------------------------------------

function columnFigure(c: Column, spec: ColumnChart | undefined): FigureSpec | undefined {
  if (!spec) return undefined;
  const unit = c.unit === '%' ? '%' : c.unit || '';
  switch (spec.kind) {
    case 'histogram': {
      const bins = spec.counts.map((n: number, i: number) => ({ x0: spec.edges[i], x1: spec.edges[i + 1], n }));
      const beyond = (spec.beyondLow || 0) + (spec.beyondHigh || 0);
      return {
        type: 'histogram', bins, mean: spec.mean, median: spec.median, unit, height: 150,
        beyond: beyond ? `${plural(beyond, 'value')} far outside this range ${beyond === 1 ? 'is' : 'are'} not drawn.` : undefined,
        twin: { columns: [{ key: 'range', label: i18nT('Range') }, { key: 'n', label: i18nT('Rows') }], rows: bins.map((b) => ({ range: `${fmt(b.x0)} to ${fmt(b.x1)}`, n: b.n })) },
      };
    }
    case 'bars': {
      const rows: { label: string; value: number; tag?: string; quiet?: boolean }[] = spec.bars.map((b) => ({ label: b.label, value: b.count, tag: spec.flagged?.[b.label] ? `same as “${spec.flagged[b.label]}”?` : undefined }));
      if (spec.others > 0) rows.push({ label: i18nT('All others'), value: spec.others, quiet: true });
      const focus = Object.keys(spec.flagged ?? {});
      if (spec.ordered) return { type: 'column', rows, focus, format: 'int', valueLabel: i18nT('Rows'), height: 150 };
      return { type: 'hbar', rows, focus, format: 'int', valueLabel: i18nT('Rows') };
    }
    case 'timeline':
      return {
        type: 'area', x: spec.series.map((s) => s.period), series: [{ name: i18nT('Rows'), values: spec.series.map((s) => s.count) }], format: 'int', height: 150,
        twin: { columns: [{ key: 'period', label: spec.unit }, { key: 'count', label: i18nT('Rows') }], rows: spec.series },
      };
    case 'yesno':
      return { type: 'stacked', keys: [i18nT('Yes'), 'No'], rows: [{ label: '', Yes: spec.yes, No: spec.no }], percent: true, format: 'int' };
    default:
      return undefined;
  }
}

function missingHeadline(cols: Column[]): string {
  const gaps = cols.filter((c) => c.missing).sort((a, b) => b.missingPercent - a.missingPercent);
  if (gaps.length === 1) return `${gaps[0].name} is the only column with gaps (${pct(gaps[0].missingPercent)})`;
  return `${gaps.length} columns have gaps; ${gaps[0].name} has the most (${pct(gaps[0].missingPercent)})`;
}

function relationshipHeadline(rel: NonNullable<DescribePayload['relationships']>): string {
  const top = rel[0];
  if (!top || Math.abs(top.spearman) < 0.3) return i18nT('No strong relationships between the number columns');
  return `${top.a} and ${top.b} ${top.spearman > 0 ? 'rise together' : 'move in opposite directions'} (${top.description})`;
}

function describeData(p: DescribePayload): ReportSpec {
  const cols = p.columnDetails ?? [];
  const charts = p.charts ?? {};
  const totalCells = (p.rows || 0) * (p.columns || 0);
  const missingCells = cols.reduce((s, c) => s + (c.missing || 0), 0);
  const blocks: Block[] = [];

  const gaps = cols.filter((c) => c.missing);
  if (gaps.length) {
    blocks.push({
      kind: 'section', heading: missingHeadline(cols),
      lede: i18nT('Share of each column left blank, marked as missing (such as “N/A”), or holding a spreadsheet error. Red bars are over 20%.'),
      blocks: [{
        kind: 'figure',
        spec: {
          type: 'hbar', unit: '%', valueLabel: i18nT('Missing'), threshold: 20, thresholdLabel: '20%',
          rows: gaps.sort((a, b) => b.missingPercent - a.missingPercent).map((c) => ({ label: c.name, value: c.missingPercent })),
          focus: gaps.filter((c) => c.missingPercent > 20).map((c) => c.name),
        },
      }],
    });
  }

  const cards: Card[] = cols.map((c) => {
    const v = (x: unknown) => `${c.unit && c.unit !== '%' ? esc(c.unit) : ''}${fmt(x)}${c.unit === '%' ? '%' : ''}`;
    let html = '';
    if (c.mean !== undefined) {
      html =
        `<dl><div><dt>Mean</dt><dd>${v(c.mean)}</dd></div><div><dt>Median</dt><dd class="key">${v(c.median)}</dd></div>` +
        `<div><dt>Mode</dt><dd>${c.mode ? c.mode.map(v).join(', ') : '<span class="muted">none repeats</span>'}</dd></div>` +
        `<div><dt>Range</dt><dd>${v(c.min)} to ${v(c.max)}</dd></div><div><dt>Middle half</dt><dd>${v(c.q1)} to ${v(c.q3)}</dd></div>` +
        `<div><dt>Std dev</dt><dd>${fmt(c.std)}</dd></div></dl>` +
        `<p class="note">${c.min === c.max ? i18nT("Every value is {0}.", v(c.min)) : `${esc(c.shape ?? '')}${c.outliers ? `; ${plural(c.outliers, 'value')} far from the rest` : ''}.`}</p>`;
    } else if (c.top) {
      html = `<dl><div><dt>Most common</dt><dd class="key">${esc(c.mode?.join(', '))}</dd></div><div><dt>Share</dt><dd>${fmt(c.modeShare)}%</dd></div><div><dt>Different values</dt><dd>${fmt(c.distinct)}</dd></div></dl>${c.distinct === 1 ? '<p class="note">Every row has the same value.</p>' : ''}`;
    } else if (c.earliest) {
      html = `<dl><div><dt>From</dt><dd>${esc(c.earliest)}</dd></div><div><dt>To</dt><dd>${esc(c.latest)}</dd></div><div><dt>Median</dt><dd class="key">${esc(c.median)}</dd></div></dl>`;
    } else if (c.yes !== undefined) {
      html = `<dl><div><dt>Yes</dt><dd class="key">${fmt(c.yes)} (${fmt(c.yesPercent)}%)</dd></div><div><dt>No</dt><dd>${fmt(c.no)}</dd></div></dl>`;
    } else if (c.examples) {
      html = `<p class="note">For example: ${c.examples.map((e: unknown) => `“${esc(e)}”`).join(', ')}</p>`;
    } else if (c.type === 'empty') {
      html = '<p class="note">Nothing to describe: every cell is blank or a placeholder.</p>';
    }
    const spec = charts.columns?.[c.name];
    const flagged: Record<string, string> = {};
    for (const group of c.possibleDuplicates ?? []) for (const d of group.slice(1)) flagged[d.label] = group[0].label;
    return {
      title: c.name,
      badge: c.missing ? `<span class="pill ${c.missingPercent > 20 ? 'alert' : ''}">${pct(c.missingPercent)} missing</span>` : '',
      kind: c.typeDescription ?? c.type,
      figure: columnFigure(c, spec?.kind === 'bars' ? { ...spec, flagged } : spec),
      html,
    };
  });
  blocks.push({ kind: 'section', heading: i18nT('Column by column'), lede: i18nT('Each column’s type in plain terms, its key numbers, and how its values are spread. Red marks only what needs attention.'), blocks: [{ kind: 'cards', cards }] });

  if (charts.scatter) {
    blocks.push({
      kind: 'section', heading: i18nT('How the number columns move together'),
      lede: i18nT("Each dot is a row{0}. A rising band means two columns go up together; hollow red dots are values far outside the usual range, pinned to the edge.", charts.scatter.sampled ? i18nT(" (a random sample of rows)") : ''),
      blocks: [{ kind: 'figure', spec: { type: 'splom', columns: charts.scatter.columns, rows: charts.scatter.rows }, wide: true }],
    });
  }
  const rel = p.relationships ?? [];
  if (rel.length) {
    blocks.push({
      kind: 'section', heading: relationshipHeadline(rel),
      blocks: [{
        kind: 'figure',
        spec: {
          type: 'table', note: i18nT('Strength is a rank correlation: 0 means no pattern, ±1 means the two always move together. A strong relationship is not evidence that one causes the other.'),
          columns: [{ key: 'pair', label: i18nT('Columns') }, { key: 'description', label: 'Relationship' }, { key: 'spearman', label: i18nT('Strength (−1 to 1)') }, { key: 'rows', label: i18nT('Rows compared'), format: 'int' }],
          rows: rel.map((r) => ({ pair: `${r.a} and ${r.b}`, description: r.description, spearman: r.spearman, rows: r.rows })),
        },
      }],
    });
  }

  const nChecks = p.summary?.thingsToCheck ?? 0;
  const firstCheck = (p.thingsToCheck ?? []).find((i) => i.level === 'check');
  const source = p.source ?? {};
  return {
    title: nChecks ? `${plural(nChecks, 'thing')} to check before using ${p.file}` : `${p.file} looks clean: nothing needs fixing first`,
    subtitle: `${firstCheck ? i18nT("Most pressing: {0} ", esc(firstCheck.text)) : ''}<span class="muted">${plural(p.rows, 'row')} × ${plural(p.columns, 'column')}${source.sheet ? `, sheet “${esc(source.sheet)}”` : ''}; ${esc(source.format ?? '')}</span>`,
    glance: [
      { label: i18nT('Rows'), value: fmt(p.rows) },
      { label: i18nT('Columns'), value: fmt(p.columns) },
      { label: i18nT('Cells missing'), value: pct(totalCells ? (100 * missingCells) / totalCells : 0), tone: missingCells / Math.max(1, totalCells) > 0.1 ? 'alert' : undefined },
      { label: i18nT('To fix or confirm'), value: nChecks, tone: nChecks ? 'alert' : undefined },
    ],
    checks: p.thingsToCheck,
    blocks,
    source: p.file,
  };
}

// ---------------------------------------------------------------------------
// docx_revisions
// ---------------------------------------------------------------------------

function revisions(p: RevisionsPayload): ReportSpec {
  const changes = p.changes ?? [];
  const comments = p.comments ?? [];
  const people = Object.entries(p.summary?.byAuthor ?? {}).map(([name, s]) => ({ label: name, Changes: s.changes || 0, Comments: s.comments || 0 }));
  const mark = (t: string) => esc(t).replace(/\[-([\s\S]*?)-\]/g, '<del>$1</del>').replace(/\{\+([\s\S]*?)\+\}/g, '<ins>$1</ins>');
  const authors = [...new Set(changes.map((c) => c.author || i18nT('(no name)')))];
  const filters = authors.length > 1 ? `<div class="filters"><button class="on" data-value="">Everyone</button>${authors.map((a) => `<button data-value="${esc(a)}">${esc(a)}</button>`).join('')}</div>` : '';
  const rows = changes
    .map(
      (c) =>
        `<tr data-who="${esc(c.author || i18nT('(no name)'))}"><td>${esc(c.author || i18nT('(no name)'))}<div class="muted">${esc((c.date || '').replace('T', ' ').replace('Z', ''))}</div></td><td><span class="pill">${esc(String(c.type).replace(/_/g, ' '))}</span>${c.detail ? `<div class="muted">${esc(c.detail)}</div>` : ''}</td>` +
        `<td class="ctx"><div class="own">${c.type === 'formatting' ? esc(c.newText || '') : `${c.oldText ? `<del>${esc(c.oldText)}</del>` : ''}${c.oldText && c.newText ? ' → ' : ''}${c.newText ? `<ins>${esc(c.newText)}</ins>` : ''}`}</div>${c.context && c.type !== 'formatting' ? `<div class="context">${mark(c.context)}</div>` : ''}<div class="muted">${esc(where(c))}</div></td></tr>`,
    )
    .join('');
  const thread = comments
    .filter((c) => !c.replyTo)
    .map((root) => {
      const replies = comments.filter((c) => c.replyTo === root.id);
      const one = (c: RevisionComment) => `<div class="comment"><b>${esc(c.author)}</b> <span class="muted">${esc((c.dateUtc || c.date || '').replace('T', ' ').replace('Z', ''))}</span><p>${esc(c.text)}</p></div>`;
      return `<article class="thread ${esc(root.status)}"><header><span class="pill ${root.status === 'open' ? 'alert' : ''}">${esc(root.status)}</span> <span class="muted">${esc(where(root))}</span></header>${root.anchoredText ? `<blockquote>${esc(root.anchoredText)}</blockquote>` : ''}${one(root)}${replies.map(one).join('')}</article>`;
    })
    .join('');
  const open = p.summary?.openComments ?? 0;
  const editors = people.filter((x) => x.Changes).length;
  const blocks: Block[] = [];
  if (people.length > 1) {
    blocks.push({
      kind: 'section', heading: i18nT('Who did what'),
      blocks: [{ kind: 'figure', spec: { type: 'stacked', keys: [i18nT('Changes'), i18nT('Comments')], rows: people.sort((a, b) => b.Changes + b.Comments - (a.Changes + a.Comments)), format: 'int', twin: { columns: [{ key: 'label', label: i18nT('Person') }, { key: i18nT('Changes'), label: i18nT('Changes'), format: 'int' }, { key: i18nT('Comments'), label: i18nT('Comments'), format: 'int' }], rows: people } } }],
    });
  }
  if (changes.length) {
    blocks.push({ kind: 'section', heading: i18nT('Every pending change, in document order'), blocks: [{ kind: 'html', html: `${filters}<div class="mv-scroll"><table class="changes"><thead><tr><th>Who, when</th><th>What</th><th>Change in context</th></tr></thead><tbody>${rows}</tbody></table></div>` }] });
  }
  if (thread) {
    blocks.push({ kind: 'section', heading: open ? `${plural(open, 'comment thread')} still ${open === 1 ? 'needs' : 'need'} an answer` : i18nT('Comment threads: all answered or resolved'), blocks: [{ kind: 'html', html: `<div class="threads">${thread}</div>` }] });
  }
  return {
    title: `${plural(p.summary?.changes ?? 0, 'pending change')} from ${plural(editors, 'person', 'people')}; ${open ? `${plural(open, 'comment')} still unanswered` : 'no comments left unanswered'}`,
    subtitle: i18nT("Tracked changes and comment threads recorded in {0}{1}", esc(p.file), p.trackChangesOn ? i18nT("; Track Changes is on") : i18nT("; Track Changes is off")),
    glance: [
      { label: i18nT('Changes'), value: fmt(p.summary?.changes) },
      { label: i18nT('Comments'), value: fmt(p.summary?.comments) },
      { label: i18nT('Open comments'), value: fmt(open), tone: open ? 'alert' : undefined },
      { label: i18nT('People'), value: fmt(people.length) },
    ],
    checks: (p.notes ?? []).map((n: string) => ({ level: 'info', text: n })),
    blocks,
    source: p.file,
  };
}

// ---------------------------------------------------------------------------
// extract_images, pdf_pages (contact sheets)
// ---------------------------------------------------------------------------

function images(p: ImagePayload): ReportSpec {
  const list = p.images ?? [];
  const dupes = new Set<string>((p.duplicates ?? []).flat());
  const cards = list
    .map((img) => {
      const flags = [
        img.placements.some((pl) => !pl.altText && !pl.decorative) ? '<span class="pill alert">no alt text</span>' : '',
        img.gps ? `<span class="pill alert">GPS ${fmt(img.gps.latitude)}, ${fmt(img.gps.longitude)}</span>` : '',
        dupes.has(img.file) ? '<span class="pill">duplicate</span>' : '',
        img.placements.length > 1 ? `<span class="pill">used ${img.placements.length}×</span>` : '',
      ].join(' ');
      const file = String(img.file).replace(/\\/g, '/').split('/').slice(1).join('/');
      const alt = img.placements.map((pl) => pl.altText).find(Boolean);
      return `<figure class="shot"><img src="${esc(encodeURI(file))}" alt="${esc(alt ?? '')}" loading="lazy"><figcaption><div>${flags}</div><div>${alt ? `“${esc(alt)}”` : '<span class="muted">No description</span>'}</div><div class="muted">${img.placements.map((pl) => esc(where(pl))).join('; ')}</div><div class="muted">${img.widthPx ? `${img.widthPx}×${img.heightPx}px` : esc(img.format ?? '')}${img.exif?.cameraModel ? ` · ${esc(img.exif.cameraModel)}` : ''}${img.exif?.taken ? ` · taken ${esc(img.exif.taken)}` : ''}</div></figcaption></figure>`;
    })
    .join('');
  const missingAlt = p.summary?.missingAltText ?? 0;
  const gps = p.summary?.withGps ?? 0;
  const findings = [missingAlt ? `${plural(missingAlt, 'placement')} ${missingAlt === 1 ? 'has' : 'have'} no alt text` : '', gps ? `${plural(gps, 'photo')} ${gps === 1 ? 'reveals' : 'reveal'} where ${gps === 1 ? 'it was' : 'they were'} taken` : ''].filter(Boolean);
  return {
    title: list.length ? (findings.length ? findings.join('; ') : i18nT("All {0} in {1} are described", plural(list.length, 'image'), p.file)) : i18nT("No images in {0}", p.file),
    subtitle: `${plural(p.summary?.images ?? 0, 'image')} in ${plural(p.summary?.placements ?? 0, 'place')} in ${esc(p.file)}; saved alongside this page with images.csv`,
    glance: [
      { label: i18nT('Images'), value: fmt(p.summary?.images) },
      { label: i18nT('Missing alt text'), value: fmt(missingAlt), tone: missingAlt ? 'alert' : undefined },
      { label: i18nT('With GPS location'), value: fmt(gps), tone: gps ? 'alert' : undefined },
      { label: i18nT('Duplicates'), value: fmt(p.summary?.duplicateGroups) },
    ],
    checks: checksFrom(p),
    blocks: list.length ? [{ kind: 'section', heading: i18nT('Contact sheet'), blocks: [{ kind: 'html', html: `<div class="shots">${cards}</div>` }] }] : [],
    source: p.file,
  };
}

function pdfPages(p: PdfPagesPayload): ReportSpec {
  const list = p.images ?? [];
  const scanned = p.summary?.scannedPages ?? 0;
  return {
    title: `${plural(list.length, 'page')} from ${p.file}${scanned ? `, ${scanned} of them scanned` : ''}`,
    subtitle: i18nT("Saved as images at {0} dots per inch. Scanned pages have no text layer; read them from the images.", esc(p.dpi)),
    glance: [
      { label: i18nT('Pages saved'), value: fmt(list.length) },
      { label: i18nT('In document'), value: fmt(p.pages) },
      { label: i18nT('Scanned (no text)'), value: fmt(scanned), tone: scanned ? 'alert' : undefined },
    ],
    checks: checksFrom(p),
    blocks: [{
      kind: 'html',
      html: `<div class="shots pages">${list
        .map((img) => {
          const file = String(img.file).replace(/\\/g, '/').split('/').slice(1).join('/');
          return `<figure class="shot"><img src="${esc(encodeURI(file))}" alt="Page ${esc(img.page)}" loading="lazy"><figcaption>Page ${esc(img.page)} ${img.hasText ? '' : '<span class="pill alert">scanned</span>'}</figcaption></figure>`;
        })
        .join('')}</div>`,
    }],
    source: p.file,
  };
}

// ---------------------------------------------------------------------------
// chart_data
// ---------------------------------------------------------------------------

function rebuildFigure(ch: ChartEntry): FigureSpec | undefined {
  const series = (ch.series ?? []).filter((s) => Array.isArray(s.values) && s.values.some((v) => typeof v === 'number'));
  if (!series.length) return undefined;
  const type = String((ch.chartTypes ?? [])[0] ?? 'column');
  const cats = (series[0].categories ?? series[0].values.map((_, i) => i + 1)).map((c) => (c == null ? '' : String(c)));
  const twin = {
    columns: [{ key: 'cat', label: i18nT('Category') }, ...series.map((s, i) => ({ key: `s${i}`, label: s.name ?? i18nT("Series {0}", i + 1) }))],
    rows: cats.map((c, k) => {
      const row: Record<string, string | number | null | undefined> = { cat: c };
      series.forEach((s, i) => { row[`s${i}`] = s.values[k]; });
      return row;
    }),
  };
  if (/pie|doughnut|ofPie/i.test(type)) {
    const s = series[0];
    const rows = cats.map((c, i) => ({ label: c, value: s.values[i] })).filter((r): r is { label: string; value: number } => typeof r.value === 'number').sort((a, b) => b.value - a.value);
    return { type: 'hbar', rows, note: i18nT('Redrawn as ranked bars: the original is a pie chart, and bars are easier to compare.'), twin };
  }
  if (/line|area/i.test(type)) {
    return { type: 'line', x: cats, series: series.map((s) => ({ name: s.name ?? i18nT('Series'), values: s.values })), palette: series.length > 1 ? 'categorical' : undefined, zero: false, twin };
  }
  if (series.length > 1) {
    return { type: 'grouped', categories: cats, series: series.map((s) => ({ name: s.name ?? i18nT('Series'), values: s.values })), palette: 'categorical', twin };
  }
  const s = series[0];
  const mismatches = s.sourceCheck?.mismatches ?? [];
  return {
    type: 'column',
    rows: cats.map((c, i) => ({ label: c, value: s.values[i] })),
    focus: mismatches.map((m) => cats[m.point - 1]),
    annotations: mismatches.filter((m) => typeof m.sourceHas === 'number').map((m) => ({ index: m.point - 1, compareTo: m.sourceHas, compareLabel: 'source cell', label: `chart shows ${fmt(m.chartShows)}` })),
    valueLabel: s.name ?? i18nT('Value'),
    twin,
  };
}

function charts(p: ChartsPayload): ReportSpec {
  const list = p.charts ?? [];
  const stale = p.summary?.seriesNotMatchingSource ?? 0;
  const blocks: Block[] = list.map((ch) => {
    const series = ch.series ?? [];
    const statuses = series.map((s) => s.sourceCheck?.status);
    const fig = rebuildFigure(ch);
    const mismatchList = series
      .flatMap((s) => (s.sourceCheck?.mismatches ?? []).map((m) => `${esc(s.name ?? i18nT('Series'))}, point ${m.point}: the chart shows <b>${fmt(m.chartShows)}</b>; the source cell has <b>${fmt(m.sourceHas)}</b>`))
      .map((t: string) => `<li class="alert"><span>${t}</span></li>`)
      .join('');
    const status = statuses.includes('mismatch') ? 'shows numbers its data no longer has' : statuses.includes('match') ? 'matches its source cells' : statuses.includes('read_from_source') ? 'numbers read from its source cells' : '';
    const inner: Block[] = [];
    if (fig) inner.push({ kind: 'figure', spec: { ...fig, subtitle: `${(ch.chartTypes ?? []).join(', ')} · ${ch.placements.map((pl) => where(pl)).join('; ')}${status ? ` · ${status}` : ''}` } });
    else inner.push({ kind: 'html', html: '<p class="muted">No numbers could be read from this chart, so it is not redrawn here.</p>' });
    if (mismatchList) inner.push({ kind: 'html', html: `<ul class="checks">${mismatchList}</ul>` });
    return { kind: 'section', heading: ch.title ?? i18nT("Chart {0}", ch.n), blocks: inner };
  });
  return {
    title: list.length ? (stale ? `${plural(stale, 'chart series', 'chart series')} in ${p.file} ${stale === 1 ? 'shows' : 'show'} numbers ${stale === 1 ? 'its' : 'their'} data no longer has` : i18nT("The charts in {0} match their data", p.file)) : i18nT("No charts in {0}", p.file),
    subtitle: i18nT('Each chart redrawn from the numbers stored in the file, checked against the cells it points to'),
    glance: [
      { label: i18nT('Charts'), value: fmt(p.summary?.charts) },
      { label: i18nT('Series match source'), value: fmt(p.summary?.seriesMatchingSource) },
      { label: i18nT('Series out of date'), value: fmt(stale), tone: stale ? 'alert' : undefined },
    ],
    checks: checksFrom(p),
    blocks,
    source: p.file,
  };
}

// ---------------------------------------------------------------------------
// pdf_tables, pdf_review, html_page
// ---------------------------------------------------------------------------

function pdfTables(p: PdfTablesPayload): ReportSpec {
  const list = p.tables ?? [];
  const scanned = p.summary?.scannedPages ?? 0;
  return {
    title: `${plural(p.summary?.tables ?? 0, 'table')} found in ${p.file}${scanned ? `; ${plural(scanned, 'page')} ${scanned === 1 ? 'is a scan' : 'are scans'} with no text to read` : ''}`,
    subtitle: list.length ? i18nT("Each table is saved as a CSV and together in {0}. Check figures against the page before you rely on them.", p.workbook ? fileLink(p.workbook, 'tables.xlsx') : i18nT("a workbook")) : i18nT('Nothing was saved because no tables were found.'),
    glance: [
      { label: i18nT('Tables'), value: fmt(p.summary?.tables) },
      { label: i18nT('Pages searched'), value: fmt(p.searchedPages) },
      { label: i18nT('Scanned pages'), value: fmt(scanned), tone: scanned ? 'alert' : undefined },
    ],
    checks: checksFrom(p),
    blocks: list.map((t) => ({
      kind: 'section',
      heading: i18nT("Page {0}, table {1}{2}", t.page, t.n, t.header?.length ? `: ${t.header.slice(0, 3).join(', ')}${t.header.length > 3 ? '…' : ''}` : ''),
      blocks: [
        { kind: 'html', html: `<p class="lede">${plural(t.rows, 'row')} × ${plural(t.columns, 'column')} · <span class="pill ${t.confidence === 'low' ? 'alert' : ''}">${t.confidence === 'low' ? 'check against the page' : `${esc(t.confidence)} confidence`}</span> · ${fileLink(t.file, i18nT('Open the CSV'))}</p>` },
        { kind: 'figure', spec: { ...gridTable(t.preview), note: t.rows > t.preview.length ? i18nT("First {0} rows shown; the CSV has all {1}.", t.preview.length, t.rows) : undefined } },
      ],
    })),
    source: p.file,
  };
}

function pdfReview(p: PdfReviewPayload): ReportSpec {
  const list = p.comments ?? [];
  const people = Object.entries(p.summary?.byAuthor ?? {}).map(([name, n]) => ({ label: name, value: n }));
  const props = p.properties ?? {};
  const blocks: Block[] = [];
  if (people.length > 1) {
    blocks.push({ kind: 'section', heading: i18nT('Who commented'), blocks: [{ kind: 'figure', spec: { type: 'hbar', rows: people.sort((a, b) => b.value - a.value), format: 'int', valueLabel: i18nT('Comments') } }] });
  }
  if (list.length) {
    blocks.push({
      kind: 'section', heading: i18nT('Comments by page'),
      blocks: [{
        kind: 'html',
        html: `<div class="threads">${list
          .map((c) => `<article class="thread"><header><span class="pill">${esc(c.type)}</span> <span class="muted">page ${esc(c.page)}${c.date ? ` · ${esc(c.date)}` : ''}</span></header>${c.markedText ? `<blockquote>${esc(c.markedText)}</blockquote>` : ''}<div class="comment"><b>${esc(c.author ?? i18nT('(no name)'))}</b>${c.isReply ? ' <span class="muted">reply</span>' : ''}<p>${esc(c.text ?? '')}</p></div></article>`)
          .join('')}</div>`,
      }],
    });
  }
  const propRows = Object.entries(props).map(([k, v]) => ({ property: k.replace(/([A-Z])/g, ' $1').toLowerCase(), value: v }));
  if (propRows.length) {
    blocks.push({ kind: 'section', heading: i18nT('What the file says about itself'), blocks: [{ kind: 'figure', spec: { type: 'table', columns: [{ key: 'property', label: i18nT('Property') }, { key: 'value', label: i18nT('Value') }], rows: propRows } }] });
  }
  return {
    title: list.length ? `${plural(list.length, 'comment')} from ${plural(people.length, 'person', 'people')} in ${p.file}` : i18nT("No comments or markup in {0}", p.file),
    subtitle: `${plural(p.pages ?? 0, 'page')}${props.author ? `; document author “${esc(props.author)}”` : ''}`,
    glance: [
      { label: i18nT('Comments'), value: fmt(list.length) },
      { label: i18nT('People'), value: fmt(people.length) },
      { label: i18nT('Scanned pages'), value: fmt(p.summary?.scannedPages), tone: p.summary?.scannedPages ? 'alert' : undefined },
      { label: i18nT('Links'), value: fmt(p.summary?.links) },
    ],
    checks: checksFrom(p),
    blocks,
    source: p.file,
  };
}

function htmlPage(p: HtmlPagePayload): ReportSpec {
  const page = p.page ?? {};
  const cite = [page.author, page.title, page.site, page.published ? `published ${page.published}` : '', page.address, page.savedOn ? `saved ${page.savedOn}` : ''].filter(Boolean).join('. ');
  const text = String(p.text ?? '')
    .split(/\n\n+/)
    .filter(Boolean)
    .map((block) => {
      const h = block.match(/^(#{1,6}) (.*)$/);
      if (h) return `<h${Math.min(6, h[1].length + 2)}>${esc(h[2])}</h${Math.min(6, h[1].length + 2)}>`;
      if (block.includes(' | ')) return `<p class="row">${esc(block)}</p>`;
      return `<p>${esc(block.replace(/^- /, '• '))}</p>`;
    })
    .join('');
  const links = p.links ?? [];
  const blocks: Block[] = [{ kind: 'section', heading: i18nT('How to cite it'), blocks: [{ kind: 'html', html: `<p class="cite" id="cite">${esc(cite || p.file)}</p><button class="copy" data-copy="cite">Copy</button>` }] }];
  if (p.tables?.length) blocks.push({ kind: 'section', heading: `${plural(p.tables.length, 'table')} on the page`, blocks: p.tables.map((t) => ({ kind: 'figure', spec: gridTable(t.preview) })) });
  blocks.push({ kind: 'section', heading: i18nT('Main text'), blocks: [{ kind: 'html', html: text ? `<div class="reading">${text}</div>${p.textTruncated ? '<p class="note">The text was long; the first part is shown. text.md has all of it.</p>' : ''}` : '<p class="muted">No readable text was found on the page.</p>' }] });
  if (links.length) blocks.push({ kind: 'section', heading: `${plural(links.length, 'link')}, ${p.summary?.externalLinks ?? 0} to other sites`, blocks: [{ kind: 'html', html: `<ul class="links">${links.map((l) => `<li>${l.external ? '<span class="pill">external</span> ' : ''}${esc(l.text ?? l.url)} <span class="muted">${esc(l.url)}</span></li>`).join('')}</ul>` }] });
  return {
    title: page.title ?? p.file,
    subtitle: [page.site, page.author ? `by ${page.author}` : '', page.published ? `published ${page.published}` : 'no publication date stated'].filter(Boolean).map(esc).join(' · '),
    glance: [
      { label: i18nT('Words'), value: fmt(p.summary?.words) },
      { label: i18nT('Minutes to read'), value: fmt(p.summary?.readingMinutes) },
      { label: i18nT('Tables'), value: fmt(p.summary?.tables) },
      { label: i18nT('Links out'), value: fmt(p.summary?.externalLinks) },
    ],
    checks: (p.notes ?? []).map((n: string) => ({ level: 'info', text: n })),
    blocks,
    source: p.file,
  };
}

const BUILDERS: Record<string, (p: unknown) => ReportSpec> = {
  describe_data: (p) => describeData(p as DescribePayload),
  docx_revisions: (p) => revisions(p as RevisionsPayload),
  extract_images: (p) => images(p as ImagePayload),
  chart_data: (p) => charts(p as ChartsPayload),
  pdf_tables: (p) => pdfTables(p as PdfTablesPayload),
  pdf_pages: (p) => pdfPages(p as PdfPagesPayload),
  pdf_review: (p) => pdfReview(p as PdfReviewPayload),
  html_page: (p) => htmlPage(p as HtmlPagePayload),
};

export function hasReport(tool: string): boolean {
  return tool in BUILDERS;
}

export function renderReport(tool: string, payload: unknown, generatedAt = new Date()): string {
  return renderReportPage({ ...BUILDERS[tool](payload), tool, generatedAt });
}
