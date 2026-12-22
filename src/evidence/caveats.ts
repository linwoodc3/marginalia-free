import { recalculate, type EvidenceBundle, type Recalculation } from './spec';

export interface JudgmentCaveat { label: string; why: string; quote?: string }
export interface SourceCaveat {
  label: string; why: string; basis: 'computed' | 'model'; count?: number;
  related_source_ids?: string[]; claim_ids?: string[]; conflict_ids?: string[]; quote?: string;
}
export interface CaveatComputation {
  sources: { source_id: string; labels: SourceCaveat[] }[];
  labelCounts: Record<string, number>;
  topWarnings: { source_id: string; label: string; why: string; basis: 'computed' | 'model'; count?: number }[];
  lineageGroups: { source_ids: string[]; kinds: ('copy' | 'shared_origin')[] }[];
  independentVoices: number;
  conflictCells: { source_a: string; source_b: string; count: number; issue_ids: string[]; active: boolean }[];
}

/**
 * Computes source warnings for the active sources. The explorer embeds this
 * exact function and passes its embedded recalculate(), so saved pages and
 * tests execute the same implementation as the module.
 */
export function computeCaveats(
  bundle: EvidenceBundle,
  offIds: string[],
  nowIso?: string,
  recalcFn: (bundle: EvidenceBundle, offIds: string[]) => Recalculation = recalculate,
): CaveatComputation {
  const off = new Set(offIds);
  const active = new Set(bundle.sources.filter((s) => !off.has(s.id)).map((s) => s.id));
  const bySource = new Map(bundle.sources.map((s) => [s.id, [] as SourceCaveat[]]));
  const add = (id: string, caveat: SourceCaveat) => {
    const labels = bySource.get(id);
    if (!labels) return;
    const prior = labels.find((x) => x.label === caveat.label && x.basis === caveat.basis);
    if (!prior) { labels.push(caveat); return; }
    prior.count = Math.max(prior.count ?? 0, caveat.count ?? 0) || undefined;
    prior.related_source_ids = [...new Set([...(prior.related_source_ids ?? []), ...(caveat.related_source_ids ?? [])])];
    prior.claim_ids = [...new Set([...(prior.claim_ids ?? []), ...(caveat.claim_ids ?? [])])];
    prior.conflict_ids = [...new Set([...(prior.conflict_ids ?? []), ...(caveat.conflict_ids ?? [])])];
  };

  for (const source of bundle.sources) for (const caveat of source.caveats ?? []) {
    add(source.id, { ...caveat, basis: 'model' });
  }

  const cited = new Set<string>();
  for (const c of bundle.claims ?? []) for (const r of [...c.supporting, ...c.contradicting]) cited.add(r.source_id);
  for (const e of bundle.hypotheses?.evidence ?? []) if (e.source_id) cited.add(e.source_id);
  for (const c of bundle.conflicts ?? []) { cited.add(c.source_a.source_id); cited.add(c.source_b.source_id); }
  for (const d of bundle.dissents ?? []) cited.add(d.source_id);
  for (const d of bundle.dependencies ?? []) for (const r of d.evidence ?? []) cited.add(r.source_id);

  const ageMonths = bundle.caveat_age_months ?? 24;
  const cutoff = new Date(nowIso ?? bundle.caveat_as_of ?? new Date().toISOString());
  cutoff.setUTCMonth(cutoff.getUTCMonth() - ageMonths);
  for (const source of bundle.sources) {
    const date = source.date ? new Date(source.date) : null;
    if (!date || Number.isNaN(date.getTime())) {
      add(source.id, { label: 'Old or undated', why: `No usable source date is recorded; the run treats sources older than ${ageMonths} months as old.`, basis: 'computed' });
    } else if (date < cutoff) {
      add(source.id, { label: 'Old or undated', why: `Dated ${source.date}, older than the run's ${ageMonths}-month threshold.`, basis: 'computed' });
    }
    if (!cited.has(source.id)) add(source.id, { label: 'Unused', why: 'Nothing in this evidence bundle cites this source.', basis: 'computed' });
  }

  const parent = new Map<string, string>();
  const kinds = new Map<string, Set<'copy' | 'shared_origin'>>();
  for (const id of active) parent.set(id, id);
  const find = (id: string): string => {
    let root = id;
    while (parent.has(root) && parent.get(root) !== root) root = parent.get(root)!;
    return root;
  };
  const union = (ids: string[], kind: 'copy' | 'shared_origin') => {
    const on = ids.filter((id) => active.has(id));
    if (on.length < 2) return;
    const root = find(on[0]);
    for (const id of on.slice(1)) { const other = find(id); if (root !== other) parent.set(other, root); }
    const merged = new Set<'copy' | 'shared_origin'>([kind]);
    for (const [key, values] of [...kinds]) if (find(key) === root) {
      for (const value of values) merged.add(value);
      if (key !== root) kinds.delete(key);
    }
    kinds.set(root, merged);
  };

  const origins = new Map<string, string[]>();
  for (const source of bundle.sources) if (source.origin) {
    const key = source.origin.trim().toLowerCase();
    origins.set(key, [...(origins.get(key) ?? []), source.id]);
  }
  for (const ids of origins.values()) union(ids, 'shared_origin');

  for (const dep of bundle.dependencies ?? []) {
    const kind = dep.kind === 'shared_origin' ? 'shared_origin' : 'copy';
    union(dep.source_ids, kind);
    const on = dep.source_ids.filter((id) => active.has(id));
    if (on.length < 2) continue;
    for (const id of on) {
      const related = on.filter((x) => x !== id);
      add(id, kind === 'copy'
        ? { label: 'Copy', why: `An exact or near copy of ${related.join(', ')}; this group counts as one voice.`, basis: 'computed', related_source_ids: related }
        : { label: 'Shared origin', why: `Repeats a shared origin with ${related.join(', ')} rather than independently confirming it.`, basis: 'computed', related_source_ids: related });
    }
  }
  for (const ids of origins.values()) {
    const on = ids.filter((id) => active.has(id));
    if (on.length < 2) continue;
    for (const id of on) {
      const related = on.filter((x) => x !== id);
      add(id, { label: 'Shared origin', why: `Shares the recorded origin with ${related.join(', ')} rather than independently confirming it.`, basis: 'computed', related_source_ids: related });
    }
  }

  for (const claim of bundle.claims ?? []) {
    const support = [...new Set(claim.supporting.map((r) => r.source_id).filter((id) => active.has(id)))];
    if (support.length === 1) add(support[0], { label: 'Sole support', why: `Claim ${claim.id} loses all support without this source.`, basis: 'computed', claim_ids: [claim.id] });
  }

  const current = recalcFn(bundle, offIds);
  for (const id of active) {
    const without = recalcFn(bundle, [...off, id]);
    if (without.leader !== current.leader) add(id, { label: 'Hinge', why: `Switching this source off changes the leading hypothesis from ${current.leader ?? 'a tie'} to ${without.leader ?? 'a tie'}.`, basis: 'computed' });
  }

  const conflicts = new Map<string, string[]>();
  const cells = new Map<string, { source_a: string; source_b: string; count: number; issue_ids: string[]; active: boolean }>();
  for (const conflict of bundle.conflicts ?? []) {
    const a = conflict.source_a.source_id, b = conflict.source_b.source_id;
    const on = active.has(a) && active.has(b);
    if (on) {
      conflicts.set(a, [...(conflicts.get(a) ?? []), conflict.issue_id]);
      conflicts.set(b, [...(conflicts.get(b) ?? []), conflict.issue_id]);
    }
    const pair = [a, b].sort(), key = pair.join('\u0000');
    const cell = cells.get(key) ?? { source_a: pair[0], source_b: pair[1], count: 0, issue_ids: [], active: true };
    cell.count++; cell.issue_ids.push(conflict.issue_id); cell.active = cell.active && on; cells.set(key, cell);
  }
  for (const [id, issueIds] of conflicts) add(id, { label: 'Contested', why: `Sits on one side of ${issueIds.length} active conflict${issueIds.length === 1 ? '' : 's'}.`, basis: 'computed', count: issueIds.length, conflict_ids: issueIds });

  for (const dissent of bundle.dissents ?? []) {
    if (!active.has(dissent.source_id)) continue;
    const majority = dissent.majority_source_ids.filter((id) => active.has(id));
    if (majority.length) add(dissent.source_id, { label: 'Lone dissent', why: `Stands against ${majority.length} other active source${majority.length === 1 ? '' : 's'}; this is not a sign it is wrong.`, basis: 'computed', count: majority.length, related_source_ids: majority });
  }

  const groups = new Map<string, string[]>();
  for (const id of active) { const root = find(id); groups.set(root, [...(groups.get(root) ?? []), id]); }
  const lineageGroups = [...groups.entries()].filter(([, ids]) => ids.length > 1)
    .map(([root, ids]) => ({ source_ids: ids, kinds: [...(kinds.get(find(root)) ?? [])] as ('copy' | 'shared_origin')[] }))
    .sort((a, b) => a.source_ids[0].localeCompare(b.source_ids[0]));

  const sources = bundle.sources.map((s) => ({ source_id: s.id, labels: bySource.get(s.id) ?? [] }));
  const labelCounts: Record<string, number> = {};
  for (const source of sources) for (const label of source.labels) labelCounts[label.label] = (labelCounts[label.label] ?? 0) + 1;
  const priority: Record<string, number> = { Hinge: 0, 'Sole support': 1, Contested: 2, 'Lone dissent': 3, Copy: 5, 'Shared origin': 6, 'Old or undated': 7, Unused: 8 };
  const topWarnings = sources.flatMap((s) => s.labels.map((x) => ({ source_id: s.source_id, label: x.label, why: x.why, basis: x.basis, count: x.count })))
    .sort((a, b) => (priority[a.label] ?? 4) - (priority[b.label] ?? 4) || a.source_id.localeCompare(b.source_id) || a.label.localeCompare(b.label)).slice(0, 8);
  return { sources, labelCounts, topWarnings, lineageGroups, independentVoices: groups.size, conflictCells: [...cells.values()].sort((a, b) => a.source_a.localeCompare(b.source_a) || a.source_b.localeCompare(b.source_b)) };
}
