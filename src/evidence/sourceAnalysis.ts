import { createHash } from 'crypto';
import type { Dependency, Theme } from './spec';

import { t as i18nT } from '../i18n/t';
/**
 * Computed (not model-judged) checks on a set of source texts: which are
 * copies of each other, and which share vocabulary. Plain TypeScript, so
 * they run whether or not the analysis Python is installed.
 *
 * Duplicates: an identical text after normalizing case, spacing and
 * punctuation is an exact copy (a file re-saved in another format often
 * lands here). Otherwise word 5-gram overlap finds a near copy: a report
 * forwarded with a new header or a few edited sentences. Two sources that
 * independently describe one origin are not copies; that is a
 * source-independence judgment the cross-source check makes from the text.
 */

export interface SourceText { id: string; text: string }

const SHINGLE = 5;
/** Fewer shingles than this and overlap is noise (a short note shares phrases with anything). */
const MIN_SHINGLES = 20;
export const NEAR_COPY = { jaccard: 0.5, containment: 0.8 };

export function normalizeForComparison(text: string): string {
  return text.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function shingles(normalized: string): Set<string> {
  const words = normalized.split(' ').filter(Boolean);
  const out = new Set<string>();
  for (let i = 0; i + SHINGLE <= words.length; i++) out.add(words.slice(i, i + SHINGLE).join(' '));
  return out;
}

export function findDuplicateSources(sources: SourceText[]): Dependency[] {
  const normalized = sources.map((s) => ({ id: s.id, text: normalizeForComparison(s.text) })).filter((s) => s.text);
  const deps: Dependency[] = [];
  const exactGroups = new Map<string, string[]>();
  for (const s of normalized) {
    const key = createHash('sha256').update(s.text).digest('hex');
    exactGroups.set(key, [...(exactGroups.get(key) ?? []), s.id]);
  }
  const exactOf = new Map<string, string>();
  for (const group of exactGroups.values()) {
    if (group.length < 2) continue;
    deps.push({ source_ids: group, kind: 'exact_copy', basis: 'computed', similarity: 1 });
    for (const id of group) exactOf.set(id, group[0]);
  }
  // One representative per exact group, so a near copy of two identical files is reported once.
  const candidates = normalized.filter((s) => !exactOf.has(s.id) || exactOf.get(s.id) === s.id).map((s) => ({ id: s.id, set: shingles(s.text) })).filter((s) => s.set.size >= MIN_SHINGLES);
  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const [small, large] = candidates[i].set.size <= candidates[j].set.size ? [candidates[i].set, candidates[j].set] : [candidates[j].set, candidates[i].set];
      let shared = 0;
      for (const sh of small) if (large.has(sh)) shared++;
      if (!shared) continue;
      const jaccard = shared / (small.size + large.size - shared);
      const containment = shared / small.size;
      if (jaccard >= NEAR_COPY.jaccard || containment >= NEAR_COPY.containment) {
        deps.push({ source_ids: [candidates[i].id, candidates[j].id], kind: 'near_copy', basis: 'computed', similarity: Math.round(Math.max(jaccard, containment) * 100) / 100 });
      }
    }
  }
  return deps;
}

const STOPWORDS = new Set('a about above after again against all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its itself just me more most my no nor not now of off on once only or other our ours out over own same she should so some such than that the their theirs them then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours said says per one two three may might must shall within without across among upon via etc'.split(' '));
/** Above this many documents the pairwise grouping is skipped and the reason reported. */
export const MAX_GROUPED_DOCUMENTS = 300;
export const GROUP_SIMILARITY = 0.15;

function terms(text: string): string[] {
  return normalizeForComparison(text).split(' ').filter((w) => w.length > 2 && !STOPWORDS.has(w) && !/^\d+$/.test(w));
}

/**
 * Groups documents by shared vocabulary: TF-IDF vectors, cosine similarity,
 * average-linkage merging while the closest pair of groups is at least
 * GROUP_SIMILARITY alike. Deterministic for the same texts. Labels are the
 * group's heaviest shared words, not a model's reading of its meaning.
 */
export function wordOverlapGroups(sources: SourceText[]): { themes: Theme[]; limitation?: string } {
  if (sources.length < 3) return { themes: [], limitation: i18nT('Word-overlap groups need at least three readable sources.') };
  if (sources.length > MAX_GROUPED_DOCUMENTS) return { themes: [], limitation: i18nT("Word-overlap groups were skipped: {0} sources exceed the {1}-source limit for pairwise comparison.", sources.length, MAX_GROUPED_DOCUMENTS) };
  const docs = sources.map((s) => { const counts = new Map<string, number>(); const ts = terms(s.text); for (const t of ts) counts.set(t, (counts.get(t) ?? 0) + 1); return { id: s.id, counts, length: ts.length }; });
  const df = new Map<string, number>();
  for (const d of docs) for (const t of d.counts.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const n = docs.length;
  // A word in one document cannot link two; a word in nearly all of them links everything.
  const useful = (t: string) => { const f = df.get(t)!; return f >= 2 && f <= Math.max(2, Math.floor(0.8 * n)); };
  const vectors = docs.map((d) => {
    const v = new Map<string, number>();
    for (const [t, c] of d.counts) if (useful(t)) v.set(t, (c / d.length) * (Math.log((1 + n) / (1 + df.get(t)!)) + 1));
    const norm = Math.sqrt([...v.values()].reduce((s, x) => s + x * x, 0)) || 1;
    for (const [t, x] of v) v.set(t, x / norm);
    return v;
  });
  const sim: number[][] = vectors.map((a) => vectors.map((b) => { let s = 0; const [small, large] = a.size <= b.size ? [a, b] : [b, a]; for (const [t, x] of small) { const y = large.get(t); if (y) s += x * y; } return s; }));
  let clusters = docs.map((_, i) => [i]);
  for (;;) {
    let best = -1, bi = -1, bj = -1;
    for (let i = 0; i < clusters.length; i++) for (let j = i + 1; j < clusters.length; j++) {
      let total = 0;
      for (const a of clusters[i]) for (const b of clusters[j]) total += sim[a][b];
      const avg = total / (clusters[i].length * clusters[j].length);
      if (avg > best) { best = avg; bi = i; bj = j; }
    }
    if (bi < 0 || best < GROUP_SIMILARITY) break;
    clusters = [...clusters.filter((_, k) => k !== bi && k !== bj), [...clusters[bi], ...clusters[bj]].sort((a, b) => a - b)];
  }
  const themes = clusters.filter((c) => c.length >= 2).sort((a, b) => b.length - a.length || a[0] - b[0]).map((c, index) => {
    const weight = new Map<string, number>();
    for (const i of c) for (const [t, x] of vectors[i]) if (c.filter((k) => vectors[k].has(t)).length >= 2) weight.set(t, (weight.get(t) ?? 0) + x);
    const top = [...weight.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([t]) => t);
    return { id: `group-${index + 1}`, label: top.slice(0, 3).join(', ') || i18nT("Group {0}", index + 1), source_ids: c.map((i) => docs[i].id), basis: 'computed' as const, terms: top };
  });
  return { themes };
}
