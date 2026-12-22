import { ANALYTICS_EXPORT_SCHEMA, type AnalyticsExport, type AnalyticsPeriod } from './analytics';

/**
 * Combines many people's analytics exports into one dataset. A value is
 * kept only when at least `minContributors` separate exports contain it,
 * so a rare connector, model or habit can't point back to one person.
 * Output is flat rows (for spreadsheets and BI tools) plus a few ready-made
 * rates for the questions people ask most.
 */

export const DEFAULT_MIN_CONTRIBUTORS = 5;

export interface AggregateInput {
  /** Used only in the skipped list; never written into rows. */
  name: string;
  text: string;
}

export interface AggregateRow {
  scope: 'total' | 'week';
  week: string;
  kind: 'event' | 'dimension' | 'pair' | 'app';
  event: string;
  dimension: string;
  value: string;
  count: number;
  contributors: number;
}

export interface RateRow {
  label: string;
  total: number;
  successes: number;
  rate: number | null;
  contributors: number;
}

export interface AggregateResult {
  schema: 'marginalia.analytics.aggregate';
  schemaVersion: 1;
  generatedOn: string;
  minContributors: number;
  contributors: number;
  skipped: { name: string; reason: string }[];
  duplicatesIgnored: number;
  suppressedRows: number;
  weeks: { week: string; activeContributors: number; activeDays: number }[];
  highlights: {
    sessionsPerContributor: { median: number; p75: number } | null;
    turnAnsweredRate: number | null;
    toolSuccessRate: number | null;
    byConnector: RateRow[];
    byConnectorTool: RateRow[];
    byToolCategory: RateRow[];
    bySkill: RateRow[];
    byAiUseType: RateRow[];
    byModelFamily: RateRow[];
    errorsByCategory: { label: string; count: number; contributors: number }[];
  };
  rows: AggregateRow[];
}

interface Cell {
  row: Omit<AggregateRow, 'count' | 'contributors'>;
  count: number;
  contributors: number;
}

export function aggregateAnalyticsExports(
  inputs: AggregateInput[],
  minContributors = DEFAULT_MIN_CONTRIBUTORS,
  now = new Date(),
): AggregateResult {
  const k = Math.max(1, Math.floor(minContributors));
  const skipped: { name: string; reason: string }[] = [];
  const latestByKey = new Map<string, AnalyticsExport>();
  let duplicatesIgnored = 0;
  const exports: AnalyticsExport[] = [];

  for (const input of inputs) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(input.text);
    } catch {
      skipped.push({ name: input.name, reason: 'not JSON' });
      continue;
    }
    const data = parsed as Partial<AnalyticsExport>;
    if (data?.schema !== ANALYTICS_EXPORT_SCHEMA || typeof data.schemaVersion !== 'number' || !data.totals || !Array.isArray(data.weeks)) {
      skipped.push({ name: input.name, reason: 'not a Marginalia analytics export (version 2 or later)' });
      continue;
    }
    // The same person sharing twice must count once: keep their newest
    // export. The id is random, only used here, and never written out.
    const key = typeof data.exportId === 'string' && data.exportId ? `id:${data.exportId}` : `file:${JSON.stringify({ totals: data.totals, weeks: data.weeks })}`;
    const previous = latestByKey.get(key);
    if (previous) {
      duplicatesIgnored += 1;
      if (newerExport(data as AnalyticsExport, previous)) latestByKey.set(key, data as AnalyticsExport);
      continue;
    }
    latestByKey.set(key, data as AnalyticsExport);
  }
  exports.push(...latestByKey.values());

  const cells = new Map<string, Cell>();
  const weekActivity = new Map<string, { activeContributors: number; activeDays: number }>();
  const sessionsPerExport: number[] = [];

  for (const data of exports) {
    const touched = new Set<string>();
    const add = (row: Cell['row'], count: number) => {
      if (!Number.isFinite(count) || count <= 0) return;
      const key = JSON.stringify(row);
      let cell = cells.get(key);
      if (!cell) {
        cell = { row, count: 0, contributors: 0 };
        cells.set(key, cell);
      }
      cell.count += count;
      if (!touched.has(key)) {
        touched.add(key);
        cell.contributors += 1;
      }
    };
    addPeriod(add, 'total', '', data.totals);
    add({ scope: 'total', week: '', kind: 'app', event: '', dimension: 'app_version', value: String(data.app?.version ?? 'unknown') }, 1);
    add({ scope: 'total', week: '', kind: 'app', event: '', dimension: 'os_platform', value: String(data.app?.platform ?? 'unknown') }, 1);
    for (const week of data.weeks) {
      if (typeof week?.week !== 'string') continue;
      addPeriod(add, 'week', week.week, week);
      const activity = weekActivity.get(week.week) ?? { activeContributors: 0, activeDays: 0 };
      activity.activeContributors += 1;
      activity.activeDays += Number(week.activeDays) || 0;
      weekActivity.set(week.week, activity);
    }
    sessionsPerExport.push(Number(data.totals.events?.session_started) || 0);
  }

  const rows: AggregateRow[] = [];
  let suppressedRows = 0;
  for (const cell of cells.values()) {
    if (cell.contributors < k) {
      suppressedRows += 1;
      continue;
    }
    rows.push({ ...cell.row, count: cell.count, contributors: cell.contributors });
  }
  rows.sort((a, b) =>
    a.scope.localeCompare(b.scope) || a.week.localeCompare(b.week) || a.kind.localeCompare(b.kind) ||
    a.event.localeCompare(b.event) || a.dimension.localeCompare(b.dimension) || b.count - a.count,
  );

  const totalRows = rows.filter((row) => row.scope === 'total');
  return {
    schema: 'marginalia.analytics.aggregate',
    schemaVersion: 1,
    generatedOn: now.toISOString().slice(0, 10),
    minContributors: k,
    contributors: exports.length,
    skipped,
    duplicatesIgnored,
    suppressedRows,
    // A headcount per week names no one; it is shown even below the threshold.
    weeks: [...weekActivity.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([week, v]) => ({ week, ...v })),
    highlights: {
      sessionsPerContributor: exports.length >= k ? { median: quantile(sessionsPerExport, 0.5), p75: quantile(sessionsPerExport, 0.75) } : null,
      turnAnsweredRate: shareOf(totalRows, 'turn_completed', 'turn_outcome', 'answered'),
      toolSuccessRate: shareOf(totalRows, 'tool_used', 'tool_outcome', 'ok'),
      byConnector: ratesFromPair(totalRows, 'tool_used:connector×tool_outcome', 'ok'),
      byConnectorTool: ratesFromPair(totalRows, 'tool_used:connector_tool×tool_outcome', 'ok'),
      byToolCategory: ratesFromPair(totalRows, 'tool_used:tool_category×tool_outcome', 'ok'),
      bySkill: ratesFromPair(totalRows, 'tool_used:skill_name×tool_outcome', 'ok'),
      byAiUseType: ratesFromPair(totalRows, 'turn_completed:turn_outcome×ai_use_type', 'answered', true),
      byModelFamily: ratesFromPair(totalRows, 'turn_completed:turn_outcome×model_family', 'answered', true),
      errorsByCategory: totalRows
        .filter((row) => row.kind === 'dimension' && row.event === 'runtime_error' && row.dimension === 'error_category')
        .map((row) => ({ label: row.value, count: row.count, contributors: row.contributors }))
        .sort((a, b) => b.count - a.count),
    },
    rows,
  };
}

function newerExport(candidate: AnalyticsExport, current: AnalyticsExport): boolean {
  const a = `${candidate.coverage?.lastWeek ?? ''}|${candidate.generatedOn ?? ''}`;
  const b = `${current.coverage?.lastWeek ?? ''}|${current.generatedOn ?? ''}`;
  if (a !== b) return a > b;
  return (candidate.coverage?.activeDays ?? 0) > (current.coverage?.activeDays ?? 0);
}

function addPeriod(add: (row: Cell['row'], count: number) => void, scope: 'total' | 'week', week: string, period: Partial<AnalyticsPeriod>): void {
  for (const [event, count] of Object.entries(period.events ?? {})) {
    add({ scope, week, kind: 'event', event, dimension: '', value: '' }, Number(count));
  }
  for (const [event, dims] of Object.entries(period.eventDimensions ?? {})) {
    for (const [dimension, counts] of Object.entries(dims ?? {})) {
      for (const [value, count] of Object.entries(counts ?? {})) {
        add({ scope, week, kind: 'dimension', event, dimension, value }, Number(count));
      }
    }
  }
  for (const [key, counts] of Object.entries(period.pairs ?? {})) {
    const [event, dimension] = splitPairKey(key);
    for (const [value, count] of Object.entries(counts ?? {})) {
      add({ scope, week, kind: 'pair', event, dimension, value }, Number(count));
    }
  }
}

function splitPairKey(key: string): [string, string] {
  const colon = key.indexOf(':');
  return colon < 0 ? ['', key] : [key.slice(0, colon), key.slice(colon + 1)];
}

function shareOf(rows: AggregateRow[], event: string, dimension: string, success: string): number | null {
  const matching = rows.filter((row) => row.kind === 'dimension' && row.event === event && row.dimension === dimension);
  const total = matching.reduce((sum, row) => sum + row.count, 0);
  if (total === 0) return null;
  const hits = matching.filter((row) => row.value === success).reduce((sum, row) => sum + row.count, 0);
  return round(hits / total);
}

/**
 * Rates from a pair like `connector×tool_outcome`. `outcomeFirst` is for
 * pairs declared as `turn_outcome×<label>`.
 */
function ratesFromPair(rows: AggregateRow[], pair: string, success: string, outcomeFirst = false): RateRow[] {
  const [event, dimension] = splitPairKey(pair);
  const byLabel = new Map<string, RateRow>();
  for (const row of rows) {
    if (row.kind !== 'pair' || row.event !== event || row.dimension !== dimension) continue;
    const [first, second] = row.value.split('|');
    const label = outcomeFirst ? second : first;
    const outcome = outcomeFirst ? first : second;
    const entry = byLabel.get(label) ?? { label, total: 0, successes: 0, rate: null, contributors: 0 };
    entry.total += row.count;
    if (outcome === success) entry.successes += row.count;
    // Each row already passed the threshold; the smallest row is a safe lower bound.
    entry.contributors = entry.contributors === 0 ? row.contributors : Math.min(entry.contributors, row.contributors);
    byLabel.set(label, entry);
  }
  return [...byLabel.values()]
    .map((entry) => ({ ...entry, rate: entry.total > 0 ? round(entry.successes / entry.total) : null }))
    .sort((a, b) => b.total - a.total);
}

function quantile(values: number[], q: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = (sorted.length - 1) * q;
  const low = Math.floor(index);
  const high = Math.ceil(index);
  return round(sorted[low] + (sorted[high] - sorted[low]) * (index - low));
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

const CSV_COLUMNS: (keyof AggregateRow)[] = ['scope', 'week', 'kind', 'event', 'dimension', 'value', 'count', 'contributors'];

export function aggregateRowsToCsv(rows: AggregateRow[]): string {
  const escape = (value: string | number) => {
    const text = String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [CSV_COLUMNS.join(','), ...rows.map((row) => CSV_COLUMNS.map((column) => escape(row[column])).join(','))].join('\n') + '\n';
}
