import type MarginaliaPlugin from '../main';
import type {
  AnalyticsDayBucket,
  AnalyticsDimensionKey,
  AnalyticsEventName,
  KnowledgeMoveId,
  MarginaliaAnalyticsSettings,
  MarginaliaSettings,
} from '../types';

import { t } from '../i18n/t';
const RETENTION_DAYS = 90;

export type AnalyticsDimensions = Partial<Record<AnalyticsDimensionKey, string | number | boolean | null | undefined>>;

export interface AnalyticsSummary {
  enabled: boolean;
  startedAt: string | null;
  dayCount: number;
  totals: Partial<Record<AnalyticsEventName, number>>;
  dimensions: Partial<Record<AnalyticsDimensionKey, Record<string, number>>>;
}

export function normalizeAnalytics(settings: MarginaliaSettings): MarginaliaAnalyticsSettings {
  const current = settings.analytics;
  const normalized: MarginaliaAnalyticsSettings = {
    // Counting is opt-out: the first load of this version turns it on for
    // everyone; from then on the user's own choice stands.
    enabled: current?.defaultOnApplied === true ? current.enabled === true : true,
    defaultOnApplied: true,
    startedAt: typeof current?.startedAt === 'string' ? current.startedAt : null,
    ...(typeof current?.exportId === 'string' && /^[0-9a-f]{32}$/.test(current.exportId) ? { exportId: current.exportId } : {}),
    ...(typeof current?.shareTo === 'string' && current.shareTo.trim() ? { shareTo: current.shareTo.trim() } : {}),
    buckets: Array.isArray(current?.buckets) ? current.buckets : [],
  };
  normalized.buckets = normalized.buckets
    .filter((bucket): bucket is AnalyticsDayBucket => !!bucket && typeof bucket.date === 'string')
    .map((bucket) => ({
      date: bucket.date,
      events: bucket.events && typeof bucket.events === 'object' ? bucket.events : {},
      dimensions: bucket.dimensions && typeof bucket.dimensions === 'object' ? bucket.dimensions : {},
      eventDimensions: bucket.eventDimensions && typeof bucket.eventDimensions === 'object' ? bucket.eventDimensions : {},
      pairs: bucket.pairs && typeof bucket.pairs === 'object' ? bucket.pairs : {},
    }));
  normalized.buckets = trimBuckets(normalized.buckets);
  settings.analytics = normalized;
  return normalized;
}

export function recordAnalyticsEvent(
  plugin: MarginaliaPlugin,
  eventName: AnalyticsEventName,
  dimensions: AnalyticsDimensions = {},
): void {
  const analytics = normalizeAnalytics(plugin.settings);
  if (!analytics.enabled) return;
  if (!analytics.startedAt) analytics.startedAt = new Date().toISOString();

  const today = localDay();
  let bucket = analytics.buckets.find((item) => item.date === today);
  if (!bucket) {
    bucket = { date: today, events: {}, dimensions: {} };
    analytics.buckets.push(bucket);
  }
  bucket.events[eventName] = (bucket.events[eventName] ?? 0) + 1;

  const values: Partial<Record<AnalyticsDimensionKey, string>> = {};
  const eventDimensions = ((bucket.eventDimensions ??= {})[eventName] ??= {});
  for (const [key, rawValue] of Object.entries(dimensions) as [AnalyticsDimensionKey, AnalyticsDimensions[AnalyticsDimensionKey]][]) {
    if (rawValue === null || rawValue === undefined || rawValue === '') continue;
    const value = safeDimensionValue(rawValue);
    values[key] = value;
    increment((bucket.dimensions[key] ??= {}), value);
    increment((eventDimensions[key] ??= {}), value);
  }
  for (const [a, b] of ANALYTICS_PAIRS[eventName] ?? []) {
    const va = values[a];
    const vb = values[b];
    if (va === undefined || vb === undefined) continue;
    increment(((bucket.pairs ??= {})[pairKey(eventName, a, b)] ??= {}), `${va}|${vb}`);
  }

  analytics.buckets = trimBuckets(analytics.buckets);
  void plugin.saveSettings().catch((err) => console.warn('[Marginalia] failed to save analytics event:', err));
}

/**
 * The two-way breakdowns worth answering across many people: which tools
 * and connectors succeed, which kinds of work end in an answer, and where
 * errors come from. Declared here so the export stays small and every
 * recorded combination is one a reader can see in this list.
 */
export const ANALYTICS_PAIRS: Partial<Record<AnalyticsEventName, [AnalyticsDimensionKey, AnalyticsDimensionKey][]>> = {
  session_started: [
    ['ai_use_type', 'proficiency'],
    ['model_family', 'provider_category'],
    ['runtime', 'permission'],
  ],
  turn_completed: [
    ['turn_outcome', 'model_family'],
    ['turn_outcome', 'provider_category'],
    ['turn_outcome', 'ai_use_type'],
    ['turn_outcome', 'turn_duration'],
    ['turn_outcome', 'tool_calls'],
    ['ai_use_type', 'files_changed'],
    ['model_family', 'turn_duration'],
  ],
  tool_used: [
    ['tool_category', 'tool_outcome'],
    ['tool_source', 'tool_outcome'],
    ['connector', 'tool_outcome'],
    ['connector_tool', 'tool_outcome'],
    ['skill_name', 'tool_outcome'],
    ['tool_category', 'model_family'],
  ],
  runtime_error: [
    ['error_category', 'provider_category'],
    ['error_category', 'runtime'],
  ],
  connector_available: [['connector_transport', 'connector_origin']],
  provider_added: [['provider_category', 'provider_setup']],
};

export function pairKey(eventName: AnalyticsEventName, a: AnalyticsDimensionKey, b: AnalyticsDimensionKey): string {
  return `${eventName}:${a}×${b}`;
}

function increment(counts: Record<string, number>, key: string, by = 1): void {
  counts[key] = (counts[key] ?? 0) + by;
}

export function resetAnalytics(settings: MarginaliaSettings): void {
  const { enabled, shareTo } = normalizeAnalytics(settings);
  settings.analytics = { enabled, defaultOnApplied: true, startedAt: enabled ? new Date().toISOString() : null, ...(shareTo ? { shareTo } : {}), buckets: [] };
}

export function summarizeAnalytics(settings: MarginaliaSettings): AnalyticsSummary {
  const analytics = normalizeAnalytics(settings);
  const summary: AnalyticsSummary = {
    enabled: analytics.enabled,
    startedAt: analytics.startedAt,
    dayCount: analytics.buckets.length,
    totals: {},
    dimensions: {},
  };

  for (const bucket of analytics.buckets) {
    for (const [eventName, count] of Object.entries(bucket.events) as [AnalyticsEventName, number][]) {
      summary.totals[eventName] = (summary.totals[eventName] ?? 0) + count;
    }
    for (const [dimension, counts] of Object.entries(bucket.dimensions) as [AnalyticsDimensionKey, Record<string, number>][]) {
      const target = (summary.dimensions[dimension] ??= {});
      for (const [value, count] of Object.entries(counts)) {
        target[value] = (target[value] ?? 0) + count;
      }
    }
  }

  return summary;
}

export function messageLengthBucket(length: number): string {
  if (length <= 0) return 'empty';
  if (length < 80) return 'short';
  if (length < 500) return 'medium';
  if (length < 2000) return 'long';
  return 'very_long';
}

export function countBucket(count: number): string {
  if (count <= 0) return '0';
  if (count === 1) return '1';
  if (count <= 5) return '2-5';
  if (count <= 20) return '6-20';
  return '21+';
}

export function attachmentMix(imageCount: number, fileCount: number): string {
  if (imageCount === 0 && fileCount === 0) return 'none';
  if (imageCount > 0 && fileCount > 0) return 'mixed';
  if (imageCount > 0) return 'images';
  return 'files';
}

export function workflowPhaseForMove(move: KnowledgeMoveId): string {
  const phaseByMove: Record<KnowledgeMoveId, string> = {
    auto: 'unspecified',
    frame: 'frame',
    plan: 'plan',
    discover: 'gather',
    organize: 'gather',
    explore: 'make',
    challenge: 'test',
    interpret: 'test',
    judge: 'judge',
    draft: 'make',
    visuals: 'make',
    review: 'verify',
    brief: 'release',
    deliver: 'release',
  };
  return phaseByMove[move] ?? 'unspecified';
}

export function kwLoopStepForMove(move: KnowledgeMoveId): string {
  const stepByMove: Record<KnowledgeMoveId, string> = {
    auto: 'auto_detect',
    frame: 'frame_question',
    plan: 'plan_approach',
    discover: 'discover_sources',
    organize: 'extract_evidence',
    explore: 'explore_alternatives',
    challenge: 'challenge_assumptions',
    interpret: 'interpret_evidence',
    judge: 'make_judgment',
    draft: 'draft_product',
    visuals: 'design_visuals',
    review: 'review_and_revise',
    brief: 'prepare_to_brief',
    deliver: 'deliver_product',
  };
  return stepByMove[move] ?? 'auto_detect';
}

export function kwSupportStyleForMove(move: KnowledgeMoveId): string {
  const styleByMove: Record<KnowledgeMoveId, string> = {
    auto: 'infer_best_support',
    frame: 'scaffold_reasoning',
    plan: 'scaffold_reasoning',
    discover: 'use_as_tool',
    organize: 'use_as_tool',
    explore: 'scaffold_reasoning',
    challenge: 'use_as_tool',
    interpret: 'scaffold_reasoning',
    judge: 'no_handoff',
    draft: 'scaffold_reasoning',
    visuals: 'use_as_tool',
    review: 'use_as_tool',
    brief: 'use_as_tool',
    deliver: 'no_handoff',
  };
  return styleByMove[move] ?? 'infer_best_support';
}

export function kwHumanRoleForMove(move: KnowledgeMoveId): string {
  const roleByMove: Record<KnowledgeMoveId, string> = {
    auto: 'owns_goal_judgment_release',
    frame: 'owns_question_and_scope',
    plan: 'owns_priority_risk_timing',
    discover: 'owns_source_trust',
    organize: 'owns_materiality',
    explore: 'owns_alternative_selection',
    challenge: 'owns_whether_challenge_is_decisive',
    interpret: 'owns_final_meaning',
    judge: 'owns_accountable_judgment',
    draft: 'owns_voice_intent_claims',
    visuals: 'owns_visual_message',
    review: 'owns_remaining_risk',
    brief: 'owns_live_delivery',
    deliver: 'owns_release',
  };
  return roleByMove[move] ?? 'owns_goal_judgment_release';
}

export function aiUseTypeForMove(move: KnowledgeMoveId): string {
  const useByMove: Record<KnowledgeMoveId, string> = {
    auto: 'unspecified',
    frame: 'problem_framing',
    plan: 'planning',
    discover: 'research',
    organize: 'evidence_extraction',
    explore: 'ideation',
    challenge: 'critique',
    interpret: 'analysis',
    judge: 'decision_support',
    draft: 'writing',
    visuals: 'visualization',
    review: 'quality_check',
    brief: 'briefing_prep',
    deliver: 'handoff',
  };
  return useByMove[move] ?? 'unspecified';
}

export function productivityAreaForMove(move: KnowledgeMoveId): string {
  const areaByMove: Record<KnowledgeMoveId, string> = {
    auto: 'general_assistant',
    frame: 'orientation_and_intake',
    plan: 'planning_and_project_management',
    discover: 'research_and_information_gathering',
    organize: 'file_and_information_organization',
    explore: 'brainstorming_and_options',
    challenge: 'risk_and_quality_review',
    interpret: 'analysis_and_decision_support',
    judge: 'analysis_and_decision_support',
    draft: 'document_and_communication_work',
    visuals: 'presentation_and_visual_communication',
    review: 'risk_and_quality_review',
    brief: 'meeting_and_stakeholder_prep',
    deliver: 'handoff_and_follow_up',
  };
  return areaByMove[move] ?? 'general_assistant';
}

export function contextSourceForAttachmentMix(mix: string): string {
  const sourceByMix: Record<string, string> = {
    none: 'conversation_only',
    images: 'images',
    files: 'files',
    mixed: 'files_and_images',
  };
  return sourceByMix[mix] ?? 'other_context';
}

export function pathKindForExtension(ext: string): string {
  const normalized = ext.toLowerCase();
  if (!normalized) return 'unknown';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'heic'].includes(normalized)) return 'image';
  if (['docx', 'pptx', 'xlsx', 'xls', 'xlsm', 'ppt', 'doc'].includes(normalized)) return 'office';
  if (normalized === 'pdf') return 'pdf';
  if (['md', 'markdown', 'txt', 'csv', 'tsv', 'json', 'yaml', 'yml', 'xml', 'html', 'htm'].includes(normalized)) return 'text';
  if (['zip', 'tar', 'gz', 'tgz', 'tar.gz'].includes(normalized)) return 'archive';
  if (['ics', 'vcf', 'eml'].includes(normalized)) return 'exchange_file';
  if (['js', 'jsx', 'ts', 'tsx', 'py', 'css', 'scss', 'sql', 'sh', 'zsh', 'rb', 'diff'].includes(normalized)) return 'code';
  return 'other';
}

export function providerCategory(apiType: string | undefined, baseUrl: string): string {
  const normalizedApi = apiType || 'openai-completions';
  const host = safeHost(baseUrl);
  if (host === 'api.openai.com') return 'openai';
  if (host.endsWith('anthropic.com')) return 'anthropic';
  if (host.includes('googleapis.com') || host.includes('generativelanguage')) return 'google';
  if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0') return 'local';
  if (normalizedApi === 'anthropic-messages') return 'anthropic_compatible';
  if (normalizedApi === 'google-generative-ai') return 'google_compatible';
  return 'openai_compatible';
}

export function modelFamily(modelId: string, configuredFamily?: string): string {
  if (configuredFamily?.trim()) return configuredFamily.trim();
  const normalized = modelId.toLowerCase();
  if (normalized.includes('gpt-5')) return 'gpt_5';
  if (normalized.includes('gpt-4')) return 'gpt_4';
  if (normalized.includes('o4')) return 'o4';
  if (normalized.includes('o3')) return 'o3';
  if (normalized.includes('claude') && normalized.includes('opus')) return 'claude_opus';
  if (normalized.includes('claude') && normalized.includes('sonnet')) return 'claude_sonnet';
  if (normalized.includes('claude') && normalized.includes('haiku')) return 'claude_haiku';
  if (normalized.includes('gemini')) return 'gemini';
  if (normalized.includes('llama')) return 'llama';
  if (normalized.includes('mistral')) return 'mistral';
  if (normalized.includes('qwen')) return 'qwen';
  return 'other';
}

export function modelTier(modelId: string, configuredTier?: string): string {
  if (configuredTier?.trim()) return configuredTier.trim();
  const normalized = modelId.toLowerCase();
  if (normalized.includes('mini') || normalized.includes('small') || normalized.includes('haiku') || normalized.includes('flash') || normalized.includes('lite')) return 'fast_small';
  if (normalized.includes('opus') || normalized.includes('pro') || normalized.includes('large') || normalized.includes('max')) return 'large';
  if (normalized.includes('sonnet') || normalized.includes('gpt-4') || normalized.includes('gpt-5') || normalized.includes('o3') || normalized.includes('o4')) return 'frontier_or_balanced';
  return 'unknown';
}

export function turnPositionBucket(priorTranscriptEntries: number): string {
  const priorTurns = Math.floor(priorTranscriptEntries / 2);
  if (priorTurns <= 0) return 'first_turn';
  if (priorTurns <= 2) return 'early_followup';
  if (priorTurns <= 6) return 'extended_work';
  return 'long_running_work';
}

function safeHost(baseUrl: string): string {
  try {
    return new URL(baseUrl).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function localDay(date = new Date()): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function trimBuckets(buckets: AnalyticsDayBucket[]): AnalyticsDayBucket[] {
  const sorted = [...buckets].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.slice(Math.max(0, sorted.length - RETENTION_DAYS));
}

function safeDimensionValue(raw: string | number | boolean): string {
  const value = String(raw).trim().toLowerCase();
  return value.replace(/[^a-z0-9_.:+-]+/g, '_').slice(0, 64) || 'unknown';
}

// ---- Shareable export -------------------------------------------------------

export const ANALYTICS_EXPORT_SCHEMA = 'marginalia.analytics';
export const ANALYTICS_EXPORT_VERSION = 2;

type DimensionCounts = Partial<Record<AnalyticsDimensionKey, Record<string, number>>>;

export interface AnalyticsPeriod {
  events: Partial<Record<AnalyticsEventName, number>>;
  eventDimensions: Partial<Record<AnalyticsEventName, DimensionCounts>>;
  pairs: Record<string, Record<string, number>>;
}

export interface AnalyticsWeek extends AnalyticsPeriod {
  /** ISO week, e.g. 2026-W40. */
  week: string;
  /** Days in this week with at least one recorded event (0–7). */
  activeDays: number;
}

export interface AnalyticsExport {
  schema: typeof ANALYTICS_EXPORT_SCHEMA;
  schemaVersion: typeof ANALYTICS_EXPORT_VERSION;
  /**
   * Random id made on this device, renewed by Reset counts. It lets a
   * combiner keep only someone's newest export; it is not tied to the
   * person, the vault or the device, and combiners never write it out.
   */
  exportId: string;
  /** Date only; no time of day. */
  generatedOn: string;
  app: { version: string; platform: string };
  privacy: string;
  coverage: { firstWeek: string | null; lastWeek: string | null; weeks: number; activeDays: number };
  totals: AnalyticsPeriod;
  weeks: AnalyticsWeek[];
}

export const ANALYTICS_PRIVACY_NOTE =
  'Weekly counts only. No prompts, replies, file names, paths, URLs, note names, user names, account ids or device ids. ' +
  'Connector, plugin and skill names are configuration names. When combining exports, drop any value seen in fewer than 5 exports.';

/**
 * Rolls daily buckets up to ISO weeks: enough to show trends across an
 * organization, without the exact days someone worked.
 */
export function buildAnalyticsExport(
  settings: MarginaliaSettings,
  app: { version: string; platform: string },
  now = new Date(),
): AnalyticsExport {
  const analytics = normalizeAnalytics(settings);
  const byWeek = new Map<string, AnalyticsWeek>();
  const totals = emptyPeriod();
  let activeDays = 0;

  for (const bucket of [...analytics.buckets].sort((a, b) => a.date.localeCompare(b.date))) {
    const hasEvents = Object.values(bucket.events).some((count) => (count ?? 0) > 0);
    if (!hasEvents) continue;
    activeDays += 1;
    const week = isoWeek(bucket.date);
    let target = byWeek.get(week);
    if (!target) {
      target = { week, activeDays: 0, ...emptyPeriod() };
      byWeek.set(week, target);
    }
    target.activeDays += 1;
    addBucket(target, bucket);
    addBucket(totals, bucket);
  }

  const weeks = [...byWeek.values()];
  return {
    schema: ANALYTICS_EXPORT_SCHEMA,
    schemaVersion: ANALYTICS_EXPORT_VERSION,
    exportId: ensureExportId(analytics),
    generatedOn: localDay(now),
    app: { version: safeDimensionValue(app.version || 'unknown'), platform: safeDimensionValue(app.platform || 'unknown') },
    privacy: ANALYTICS_PRIVACY_NOTE,
    coverage: {
      firstWeek: weeks[0]?.week ?? null,
      lastWeek: weeks[weeks.length - 1]?.week ?? null,
      weeks: weeks.length,
      activeDays,
    },
    totals,
    weeks,
  };
}

function ensureExportId(analytics: MarginaliaAnalyticsSettings): string {
  if (!analytics.exportId) {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    analytics.exportId = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return analytics.exportId;
}

function emptyPeriod(): AnalyticsPeriod {
  return { events: {}, eventDimensions: {}, pairs: {} };
}

function addBucket(target: AnalyticsPeriod, bucket: AnalyticsDayBucket): void {
  for (const [eventName, count] of Object.entries(bucket.events) as [AnalyticsEventName, number][]) {
    target.events[eventName] = (target.events[eventName] ?? 0) + count;
  }
  for (const [eventName, dims] of Object.entries(bucket.eventDimensions ?? {}) as [AnalyticsEventName, DimensionCounts][]) {
    const eventTarget = (target.eventDimensions[eventName] ??= {});
    for (const [dimension, counts] of Object.entries(dims) as [AnalyticsDimensionKey, Record<string, number>][]) {
      const dimTarget = (eventTarget[dimension] ??= {});
      for (const [value, count] of Object.entries(counts)) increment(dimTarget, value, count);
    }
  }
  for (const [key, counts] of Object.entries(bucket.pairs ?? {})) {
    const pairTarget = (target.pairs[key] ??= {});
    for (const [value, count] of Object.entries(counts)) increment(pairTarget, value, count);
  }
}

/** ISO 8601 week for a local YYYY-MM-DD date. */
export function isoWeek(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  const utc = new Date(Date.UTC(year, (month || 1) - 1, date || 1));
  const weekday = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - weekday);
  const weekYear = utc.getUTCFullYear();
  const week = Math.ceil(((utc.getTime() - Date.UTC(weekYear, 0, 1)) / 86_400_000 + 1) / 7);
  return `${weekYear}-W${String(week).padStart(2, '0')}`;
}

/**
 * A mailto: link for sending an export. mailto cannot carry an attachment,
 * so the body names the saved file for the user to attach (the caller
 * reveals it in the file manager). The JSON itself stays out of the body:
 * the combiner reads files, and a long mailto URL is cut off or refused by
 * some Windows mail clients.
 */
export function analyticsEmailUrl(to: string, data: AnalyticsExport, fileName: string): string {
  const coverage = data.coverage.firstWeek
    ? `${data.coverage.firstWeek} to ${data.coverage.lastWeek} (${data.coverage.weeks} week${data.coverage.weeks === 1 ? '' : 's'})`
    : 'no activity yet';
  const subject = t("Marginalia usage counts {0}", data.generatedOn);
  const body = [
    t("Attached: {0}", fileName),
    '',
    t("Weeks covered: {0}.", coverage),
    t("Marginalia {0} on {1}.", data.app.version, data.app.platform),
    '',
    data.privacy,
  ].join('\n');
  const query = `subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body).replace(/%0A/g, '%0D%0A')}`;
  return `mailto:${encodeURIComponent(to.trim()).replace(/%40/g, '@')}?${query}`;
}

/**
 * A short, real excerpt of an export for Settings, so people can see the
 * kind of thing recorded without opening a file: event totals, plus the
 * top few values of a few breakdowns. Weekly detail and paired counts are
 * left out and named in `notShown`; the saved file has everything.
 */
export function analyticsSample(data: AnalyticsExport, perList = 3): Record<string, unknown> {
  const top = (counts: Record<string, number>) =>
    Object.fromEntries(Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, perList));
  const breakdowns: Record<string, Record<string, Record<string, number>>> = {};
  for (const [event, dims] of Object.entries(data.totals.eventDimensions).slice(0, perList)) {
    breakdowns[event] = Object.fromEntries(
      Object.entries(dims ?? {}).slice(0, perList).map(([dim, counts]) => [dim, top(counts ?? {})]),
    );
  }
  return {
    generatedOn: data.generatedOn,
    app: data.app,
    coverage: data.coverage,
    eventTotals: data.totals.events,
    breakdowns,
    notShown: `${data.weeks.length} weekly section${data.weeks.length === 1 ? '' : 's'}, paired counts, and the remaining breakdowns`,
  };
}
