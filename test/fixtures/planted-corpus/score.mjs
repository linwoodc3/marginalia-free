// Scores one cross-source result (conflicts, dissents, dependencies) against
// planted.json. Sources are matched by file name, so a result keyed by vault
// path or absolute path scores the same. Used by the unit tests (faked model
// replies) and by scripts/eval-planted-corpus.mjs (a real model, many runs).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const plantedDir = path.dirname(fileURLToPath(import.meta.url));
export const planted = JSON.parse(readFileSync(path.join(plantedDir, 'planted.json'), 'utf8'));
export const plantedDocs = path.join(plantedDir, 'docs');

const base = (id) => path.basename(id);
const pairMatches = (between, a, b) => (between[0].includes(base(a)) && between[1].includes(base(b))) || (between[0].includes(base(b)) && between[1].includes(base(a)));

/** Computed checks: exact and near copies found, and the two independent articles not flagged. */
export function scoreComputed(dependencies) {
  return planted.computed.map((item) => {
    const found = dependencies.filter((d) => d.basis === 'computed' && item.sources.every((s) => d.source_ids.map(base).includes(s)));
    const hit = item.kind === 'none' ? found.length === 0 : found.some((d) => d.kind === item.kind);
    return { id: item.id, hit, detail: found.map((d) => `${d.kind} ${d.similarity ?? ''}`).join('; ') || 'none' };
  });
}

/** Live items: a hit for required items; for traps, `hit` means the trap was NOT fallen into. */
export function scoreLive(result) {
  return planted.liveItems.map((item) => {
    if (item.type === 'conflict') {
      const match = result.conflicts.find((c) => pairMatches(item.between, c.source_a.source_id, c.source_b.source_id) && item.acceptedClassifications.includes(c.classification));
      return { id: item.id, type: item.type, hit: Boolean(match), detail: match ? `${match.issue_id} ${match.classification}` : 'not found' };
    }
    if (item.type === 'dissent') {
      const match = result.dissents.find((d) => base(d.source_id) === item.source);
      return { id: item.id, type: item.type, hit: Boolean(match), detail: match ? 'found' : 'not found' };
    }
    if (item.type === 'shared_origin') {
      const match = result.dependencies.find((d) => d.kind === 'shared_origin' && item.sources.every((s) => d.source_ids.map(base).includes(s)));
      return { id: item.id, type: item.type, hit: Boolean(match), detail: match ? `${match.source_ids.map(base).join(', ')}` : 'not found' };
    }
    const wrong = result.conflicts.find((c) => pairMatches(item.between, c.source_a.source_id, c.source_b.source_id)
      && [c.source_a.quote, c.source_b.quote].some((q) => q.includes(item.quoteMustContain))
      && item.wrongClassifications.includes(c.classification));
    return { id: item.id, type: item.type, hit: !wrong, detail: wrong ? `misclassified as ${wrong.classification}` : 'not misclassified' };
  });
}

/** Applies the pre-registered pass marks to many runs of scoreLive. */
export function judgeRuns(runs) {
  const { runs: expected, hitsRequired, trapMisclassificationsAllowed } = planted.live;
  return planted.liveItems.map((item) => {
    const scores = runs.map((r) => r.find((s) => s.id === item.id));
    const hits = scores.filter((s) => s?.hit).length;
    const pass = item.type === 'trap' ? runs.length - hits <= trapMisclassificationsAllowed : hits >= hitsRequired;
    return { id: item.id, type: item.type, hits, runs: runs.length, expectedRuns: expected, pass: runs.length >= expected && pass, details: scores.map((s) => s?.detail ?? 'run failed') };
  });
}

/**
 * Discovery items: the research loop found something no first reading had.
 * A hit needs a hypothesis judged as accepted, backed by a quote from the
 * planted source that contains the marker and is marked not in the first reading.
 */
export function scoreDiscovery(research) {
  return (planted.discovery ?? []).map((item) => {
    const match = research.hypotheses.find((h) => {
      const j = research.judgments.find((x) => x.hypothesisId === h.id);
      const inv = research.investigations.find((x) => x.hypothesisId === h.id);
      return j && item.acceptedVerdicts.includes(j.verdict) && inv?.supports.some((e) => base(e.source_id) === item.source && e.quote.includes(item.quoteMustContain) && e.isNew);
    });
    return { id: item.id, type: item.type, hit: Boolean(match), detail: match ? `${match.id}: ${match.statement}` : 'not found' };
  });
}
