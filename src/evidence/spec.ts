import { t as i18nT } from '../i18n/t';
/**
 * The evidence explorer's data (marginalia.evidence/1): one bundle that
 * carries what the evidence-ledger, competing-hypotheses and
 * cross-source-consistency skills write (their suite schemas), plus the
 * summary's theme map. The explorer page and the tests run the same
 * recalculate() below, so what is tested is what the reader sees.
 */

export const EVIDENCE_SCHEMA = 'marginalia.evidence/1';

export interface EvidenceSourceCaveat { label: string; why: string; quote?: string }
export interface EvidenceSource { id: string; label: string; path?: string; url?: string; date?: string; origin?: string; caveats?: EvidenceSourceCaveat[] }
export interface EvidenceRef { source_id: string; quote: string; locator?: string; note?: string }
export interface LedgerClaim { id: string; claim: string; supporting: EvidenceRef[]; contradicting: EvidenceRef[]; limitations?: string[] }
export type ConflictClass = 'direct_contradiction' | 'quantitative_conflict' | 'methodological_tension' | 'temporal_change' | 'scope_difference' | 'definition_difference' | 'evidence_quality_difference' | 'qualified_tension' | 'apparent_only' | 'unresolved';
export const CONFLICT_CLASSES: ConflictClass[] = ['direct_contradiction', 'quantitative_conflict', 'methodological_tension', 'temporal_change', 'scope_difference', 'definition_difference', 'evidence_quality_difference', 'qualified_tension', 'apparent_only', 'unresolved'];
export type Level = 'low' | 'medium' | 'high';
export interface Conflict {
  issue_id: string; claim_a: string; source_a: EvidenceRef; claim_b: string; source_b: EvidenceRef;
  classification: ConflictClass; why: string; significance: Level; confidence: Level; resolution_needed: string; stronger_evidence_if_any?: string;
}
export interface Dissent { source_id: string; position: string; quote: string; majority_source_ids: string[]; why: string }
export interface Dependency { source_ids: string[]; kind: 'exact_copy' | 'near_copy' | 'shared_origin'; basis: 'computed' | 'inference'; similarity?: number; origin?: string; evidence?: EvidenceRef[] }
export type Rating = 'CC' | 'C' | 'N' | 'I' | 'II' | 'NA';
export interface Hypotheses {
  items: { id: string; statement: string }[];
  evidence: { id: string; description: string; basis: 'evidence' | 'inference' | 'assumption' | 'absence'; source_id?: string; quote?: string; locator?: string }[];
  ratings: { evidence_id: string; hypothesis_id: string; rating: Rating; note?: string }[];
}
export interface Theme { id: string; label: string; source_ids: string[]; basis: 'model' | 'computed'; terms?: string[] }

export interface EvidenceBundle {
  schema: typeof EVIDENCE_SCHEMA;
  id: string;
  title: string;
  question: string;
  sources: EvidenceSource[];
  claims?: LedgerClaim[];
  hypotheses?: Hypotheses;
  conflicts?: Conflict[];
  dissents?: Dissent[];
  dependencies?: Dependency[];
  themes?: Theme[];
  limitations?: string[];
  /** Per-run threshold and fixed reference date for source-age warnings. */
  caveat_age_months?: number;
  caveat_as_of?: string;
}

export class EvidenceSpecError extends Error {}

const LIMITS = { sources: 400, claims: 300, hypotheses: 12, evidence: 200, conflicts: 300, themes: 40, text: 4000 };
const LEVELS: Level[] = ['low', 'medium', 'high'];
const RATINGS: Rating[] = ['CC', 'C', 'N', 'I', 'II', 'NA'];

function str(value: unknown, where: string, optional = false): string | undefined {
  if (value === undefined && optional) return undefined;
  if (typeof value !== 'string' || !value.trim()) throw new EvidenceSpecError(`${where} must be non-empty text.`);
  if (value.length > LIMITS.text) throw new EvidenceSpecError(`${where} is longer than ${LIMITS.text} characters.`);
  return value;
}
function arr(value: unknown, where: string, max: number): unknown[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new EvidenceSpecError(`${where} must be a list.`);
  if (value.length > max) throw new EvidenceSpecError(`${where} has more than ${max} entries.`);
  return value;
}
function obj(value: unknown, where: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new EvidenceSpecError(`${where} must be an object.`);
  return value as Record<string, unknown>;
}
function oneOf<T extends string>(value: unknown, allowed: readonly T[], where: string): T {
  if (!allowed.includes(value as T)) throw new EvidenceSpecError(`${where} must be one of: ${allowed.join(', ')}.`);
  return value as T;
}

/** Checks a bundle and every source id it uses. Unknown fields are dropped, never passed to the page. */
export function validateEvidenceBundle(input: unknown): EvidenceBundle {
  const root = obj(input, i18nT('The evidence bundle'));
  if (root.schema !== EVIDENCE_SCHEMA) throw new EvidenceSpecError(`schema must be "${EVIDENCE_SCHEMA}".`);
  const sources = arr(root.sources, 'sources', LIMITS.sources).map((raw, i) => {
    const s = obj(raw, `sources[${i}]`);
    return { id: str(s.id, `sources[${i}].id`)!, label: str(s.label, `sources[${i}].label`)!, path: str(s.path, `sources[${i}].path`, true), url: str(s.url, `sources[${i}].url`, true), date: str(s.date, `sources[${i}].date`, true), origin: str(s.origin, `sources[${i}].origin`, true), caveats: arr(s.caveats, `sources[${i}].caveats`, 20).map((raw, j) => { const c = obj(raw, `sources[${i}].caveats[${j}]`); return { label: str(c.label, `sources[${i}].caveats[${j}].label`)!, why: str(c.why, `sources[${i}].caveats[${j}].why`)!, quote: str(c.quote, `sources[${i}].caveats[${j}].quote`, true) }; }) };
  });
  if (!sources.length) throw new EvidenceSpecError('sources must list at least one source.');
  const ids = new Set<string>();
  for (const s of sources) { if (ids.has(s.id)) throw new EvidenceSpecError(i18nT("Source id \"{0}\" is used twice.", s.id)); ids.add(s.id); }
  const sourceId = (value: unknown, where: string) => { const id = str(value, where)!; if (!ids.has(id)) throw new EvidenceSpecError(`${where} names "${id}", which is not in sources.`); return id; };
  const ref = (raw: unknown, where: string): EvidenceRef => {
    const r = obj(raw, where);
    return { source_id: sourceId(r.source_id, `${where}.source_id`), quote: str(r.quote, `${where}.quote`)!, locator: str(r.locator, `${where}.locator`, true), note: str(r.note, `${where}.note`, true) };
  };
  const age = root.caveat_age_months;
  if (age !== undefined && (!Number.isInteger(age) || (age as number) < 1 || (age as number) > 120)) throw new EvidenceSpecError('caveat_age_months must be a whole number from 1 to 120.');
  const bundle: EvidenceBundle = { schema: EVIDENCE_SCHEMA, id: str(root.id, 'id')!, title: str(root.title, 'title')!, question: str(root.question, 'question')!, sources,
    caveat_age_months: age as number | undefined, caveat_as_of: str(root.caveat_as_of, 'caveat_as_of', true) };
  if (root.claims !== undefined) bundle.claims = arr(root.claims, 'claims', LIMITS.claims).map((raw, i) => {
    const c = obj(raw, `claims[${i}]`);
    return { id: str(c.id, `claims[${i}].id`)!, claim: str(c.claim, `claims[${i}].claim`)!, supporting: arr(c.supporting, `claims[${i}].supporting`, 60).map((r, j) => ref(r, `claims[${i}].supporting[${j}]`)), contradicting: arr(c.contradicting, `claims[${i}].contradicting`, 60).map((r, j) => ref(r, `claims[${i}].contradicting[${j}]`)), limitations: arr(c.limitations, `claims[${i}].limitations`, 20).map((l, j) => str(l, `claims[${i}].limitations[${j}]`)!) };
  });
  if (root.hypotheses !== undefined) {
    const h = obj(root.hypotheses, 'hypotheses');
    const items = arr(h.items, 'hypotheses.items', LIMITS.hypotheses).map((raw, i) => { const x = obj(raw, `hypotheses.items[${i}]`); return { id: str(x.id, `hypotheses.items[${i}].id`)!, statement: str(x.statement, `hypotheses.items[${i}].statement`)! }; });
    if (items.length < 2) throw new EvidenceSpecError('hypotheses.items needs at least two hypotheses.');
    const evidence = arr(h.evidence, 'hypotheses.evidence', LIMITS.evidence).map((raw, i) => {
      const e = obj(raw, `hypotheses.evidence[${i}]`);
      const basis = oneOf(e.basis, ['evidence', 'inference', 'assumption', 'absence'] as const, `hypotheses.evidence[${i}].basis`);
      const item = { id: str(e.id, `hypotheses.evidence[${i}].id`)!, description: str(e.description, `hypotheses.evidence[${i}].description`)!, basis,
        source_id: e.source_id === undefined ? undefined : sourceId(e.source_id, `hypotheses.evidence[${i}].source_id`), quote: str(e.quote, `hypotheses.evidence[${i}].quote`, true), locator: str(e.locator, `hypotheses.evidence[${i}].locator`, true) };
      if (basis === 'evidence' && (!item.source_id || !item.quote)) throw new EvidenceSpecError(`hypotheses.evidence[${i}] is evidence, so it needs source_id and quote.`);
      return item;
    });
    const hIds = new Set(items.map((x) => x.id)); const eIds = new Set(evidence.map((x) => x.id));
    const ratings = arr(h.ratings, 'hypotheses.ratings', LIMITS.evidence * LIMITS.hypotheses).map((raw, i) => {
      const r = obj(raw, `hypotheses.ratings[${i}]`);
      const evidenceId = str(r.evidence_id, `hypotheses.ratings[${i}].evidence_id`)!; const hypothesisId = str(r.hypothesis_id, `hypotheses.ratings[${i}].hypothesis_id`)!;
      if (!eIds.has(evidenceId) || !hIds.has(hypothesisId)) throw new EvidenceSpecError(`hypotheses.ratings[${i}] names an unknown evidence or hypothesis id.`);
      return { evidence_id: evidenceId, hypothesis_id: hypothesisId, rating: oneOf(r.rating, RATINGS, `hypotheses.ratings[${i}].rating`), note: str(r.note, `hypotheses.ratings[${i}].note`, true) };
    });
    bundle.hypotheses = { items, evidence, ratings };
  }
  if (root.conflicts !== undefined) bundle.conflicts = arr(root.conflicts, 'conflicts', LIMITS.conflicts).map((raw, i) => {
    const c = obj(raw, `conflicts[${i}]`); const w = `conflicts[${i}]`;
    return { issue_id: str(c.issue_id, `${w}.issue_id`)!, claim_a: str(c.claim_a, `${w}.claim_a`)!, source_a: ref(c.source_a, `${w}.source_a`), claim_b: str(c.claim_b, `${w}.claim_b`)!, source_b: ref(c.source_b, `${w}.source_b`),
      classification: oneOf(c.classification, CONFLICT_CLASSES, `${w}.classification`), why: str(c.why, `${w}.why`)!, significance: oneOf(c.significance, LEVELS, `${w}.significance`), confidence: oneOf(c.confidence, LEVELS, `${w}.confidence`),
      resolution_needed: typeof c.resolution_needed === 'string' ? c.resolution_needed.slice(0, LIMITS.text) : '', stronger_evidence_if_any: str(c.stronger_evidence_if_any, `${w}.stronger_evidence_if_any`, true) };
  });
  if (root.dissents !== undefined) bundle.dissents = arr(root.dissents, 'dissents', LIMITS.conflicts).map((raw, i) => {
    const d = obj(raw, `dissents[${i}]`); const w = `dissents[${i}]`;
    return { source_id: sourceId(d.source_id, `${w}.source_id`), position: str(d.position, `${w}.position`)!, quote: str(d.quote, `${w}.quote`)!, majority_source_ids: arr(d.majority_source_ids, `${w}.majority_source_ids`, LIMITS.sources).map((s, j) => sourceId(s, `${w}.majority_source_ids[${j}]`)), why: typeof d.why === 'string' ? d.why.slice(0, LIMITS.text) : '' };
  });
  if (root.dependencies !== undefined) bundle.dependencies = arr(root.dependencies, 'dependencies', LIMITS.conflicts).map((raw, i) => {
    const d = obj(raw, `dependencies[${i}]`); const w = `dependencies[${i}]`;
    const sourceIds = arr(d.source_ids, `${w}.source_ids`, LIMITS.sources).map((s, j) => sourceId(s, `${w}.source_ids[${j}]`));
    if (sourceIds.length < 2) throw new EvidenceSpecError(`${w}.source_ids needs at least two sources.`);
    const similarity = typeof d.similarity === 'number' && d.similarity >= 0 && d.similarity <= 1 ? d.similarity : undefined;
    return { source_ids: sourceIds, kind: oneOf(d.kind, ['exact_copy', 'near_copy', 'shared_origin'] as const, `${w}.kind`), basis: oneOf(d.basis, ['computed', 'inference'] as const, `${w}.basis`), similarity, origin: str(d.origin, `${w}.origin`, true), evidence: arr(d.evidence, `${w}.evidence`, 10).map((r, j) => ref(r, `${w}.evidence[${j}]`)) };
  });
  if (root.themes !== undefined) bundle.themes = arr(root.themes, 'themes', LIMITS.themes).map((raw, i) => {
    const t = obj(raw, `themes[${i}]`); const w = `themes[${i}]`;
    return { id: str(t.id, `${w}.id`)!, label: str(t.label, `${w}.label`)!, source_ids: arr(t.source_ids, `${w}.source_ids`, LIMITS.sources).map((s, j) => sourceId(s, `${w}.source_ids[${j}]`)), basis: oneOf(t.basis, ['model', 'computed'] as const, `${w}.basis`), terms: arr(t.terms, `${w}.terms`, 12).map((x, j) => str(x, `${w}.terms[${j}]`)!) };
  });
  if (root.limitations !== undefined) bundle.limitations = arr(root.limitations, 'limitations', 40).map((l, i) => str(l, `limitations[${i}]`)!);
  return bundle;
}

export interface Recalculation {
  activeSources: number;
  claims: { id: string; status: 'supported' | 'contested' | 'contradicted' | 'no_evidence'; supporting: number; contradicting: number; independentSupporting: number; lostAllSupport: boolean }[];
  conflicts: { issue_id: string; active: boolean }[];
  dissents: { source_id: string; active: boolean; majorityRemaining: number }[];
  hypotheses: { id: string; inconsistency: number; consistent: number; activeEvidence: number; rank: number }[];
  leader: string | null;
  themes: { id: string; activeSources: number }[];
}

/**
 * What the evidence says with some sources switched off. Self-contained on
 * purpose (no imports, no outer names): the explorer page embeds this exact
 * function's source text, so the page and the tests share one implementation.
 * Hypotheses: Heuer's inconsistency count (I = 1, II = 2); a single
 * hypothesis with the fewest leads, and a tie has no leader. A way to read
 * the matrix, not a probability.
 * Independent support: supporting sources that share an origin or are
 * recorded as copies of each other count once.
 */
export function recalculate(bundle: EvidenceBundle, offIds: string[]): Recalculation {
  const off = new Set(offIds);
  const on = (id: string | undefined) => !id || !off.has(id);
  const parent = new Map<string, string>();
  const find = (x: string): string => { let r = x; while (parent.has(r) && parent.get(r) !== r) r = parent.get(r)!; return r; };
  const union = (a: string, b: string) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(rb, ra); };
  for (const s of bundle.sources) parent.set(s.id, s.id);
  const byOrigin = new Map<string, string>();
  for (const s of bundle.sources) if (s.origin) { const key = s.origin.trim().toLowerCase(); if (byOrigin.has(key)) union(byOrigin.get(key)!, s.id); else byOrigin.set(key, s.id); }
  for (const d of bundle.dependencies ?? []) for (let i = 1; i < d.source_ids.length; i++) union(d.source_ids[0], d.source_ids[i]);
  const claims = (bundle.claims ?? []).map((c) => {
    const sup = c.supporting.filter((r) => on(r.source_id));
    const con = c.contradicting.filter((r) => on(r.source_id));
    const independent = new Set(sup.map((r) => find(r.source_id))).size;
    const status: Recalculation['claims'][number]['status'] = sup.length && con.length ? 'contested' : sup.length ? 'supported' : con.length ? 'contradicted' : 'no_evidence';
    return { id: c.id, status, supporting: sup.length, contradicting: con.length, independentSupporting: independent, lostAllSupport: c.supporting.length > 0 && sup.length === 0 };
  });
  const conflicts = (bundle.conflicts ?? []).map((c) => ({ issue_id: c.issue_id, active: on(c.source_a.source_id) && on(c.source_b.source_id) }));
  const dissents = (bundle.dissents ?? []).map((d) => ({ source_id: d.source_id, active: on(d.source_id), majorityRemaining: d.majority_source_ids.filter((id) => on(id)).length }));
  const h = bundle.hypotheses;
  const activeEvidence = new Set((h?.evidence ?? []).filter((e) => on(e.source_id)).map((e) => e.id));
  const scored = (h?.items ?? []).map((item) => {
    let inconsistency = 0, consistent = 0;
    for (const r of h!.ratings) {
      if (r.hypothesis_id !== item.id || !activeEvidence.has(r.evidence_id)) continue;
      if (r.rating === 'I') inconsistency += 1; else if (r.rating === 'II') inconsistency += 2;
      else if (r.rating === 'C' || r.rating === 'CC') consistent += 1;
    }
    return { id: item.id, inconsistency, consistent, activeEvidence: activeEvidence.size, rank: 0 };
  });
  // Ties stay ties: consistent evidence is weak (it usually fits several hypotheses), so it never breaks one.
  for (const s of scored) s.rank = 1 + scored.filter((o) => o.inconsistency < s.inconsistency).length;
  const leaders = scored.filter((s) => s.rank === 1);
  const themes = (bundle.themes ?? []).map((t) => ({ id: t.id, activeSources: t.source_ids.filter((id) => on(id)).length }));
  return { activeSources: bundle.sources.filter((s) => on(s.id)).length, claims, conflicts, dissents, hypotheses: scored, leader: leaders.length === 1 && activeEvidence.size ? leaders[0].id : null, themes };
}
