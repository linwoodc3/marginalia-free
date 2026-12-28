import { t as i18nT } from '../i18n/t';
/**
 * A check of a vault that needs no AI and changes nothing: broken links, notes that connect to nothing,
 * empty notes, exact copies, tags used once, and mixed date formats in note names. It reads text only.
 */

export interface HealthNote { path: string; basename: string; content: string; tags: string[] }
export interface HealthInput { notes: HealthNote[]; /** Every file name in the vault, notes and others, lower case. */ fileNames: Set<string> }

export type CheckId = 'broken' | 'orphans' | 'empty' | 'duplicates' | 'tags' | 'dates';
export interface Check { id: CheckId; count: number; examples: string[]; /** How many notes this touches, for the summary. */ notes: number }
export interface HealthReport { notes: number; checks: Check[]; /** Notes with at least one finding. */ flagged: number }

const strip = (text: string) => text.replace(/^---\n[\s\S]*?\n---\n?/, '').replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
const links = (text: string): string[] => {
  const out: string[] = [];
  for (const m of strip(text).matchAll(/(?<!!)\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|[^\]\n]*)?\]\]/g)) out.push(m[1].trim());
  return out;
};
const body = (text: string) => text.replace(/^---\n[\s\S]*?\n---\n?/, '').trim();

const DATE_FORMATS: Array<{ id: string; re: RegExp }> = [
  { id: 'YYYY-MM-DD', re: /^\d{4}-\d{2}-\d{2}\b/ },
  { id: 'YYYYMMDD', re: /^\d{8}\b/ },
  { id: 'DD-MM-YYYY or MM-DD-YYYY', re: /^\d{2}[-.]\d{2}[-.]\d{4}\b/ },
  { id: 'YYYY.MM.DD', re: /^\d{4}\.\d{2}\.\d{2}\b/ },
  { id: 'Month D, YYYY', re: /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2},? \d{4}\b/i },
];

export function vaultHealth(input: HealthInput): HealthReport {
  const { notes, fileNames } = input;
  const byBase = new Map<string, HealthNote>();
  const byPath = new Map<string, HealthNote>();
  for (const n of notes) { byBase.set(n.basename.toLowerCase(), n); byPath.set(n.path.toLowerCase().replace(/\.md$/, ''), n); }
  const resolve = (target: string) => {
    const k = target.toLowerCase().replace(/\.md$/, '');
    return byPath.get(k) ?? byBase.get(k.slice(k.lastIndexOf('/') + 1)) ?? null;
  };
  const inbound = new Map<string, number>();
  const outbound = new Map<string, number>();
  const broken: string[] = [];
  for (const n of notes) {
    for (const target of links(n.content)) {
      const hit = resolve(target);
      if (hit) {
        if (hit === n) continue;
        outbound.set(n.path, (outbound.get(n.path) ?? 0) + 1);
        inbound.set(hit.path, (inbound.get(hit.path) ?? 0) + 1);
      } else if (!fileNames.has(target.toLowerCase().slice(target.lastIndexOf('/') + 1))) {
        broken.push(`${n.path}: [[${target}]]`);
      }
    }
  }
  const orphans = notes.filter((n) => !inbound.get(n.path) && !outbound.get(n.path) && body(n.content).length > 0).map((n) => n.path);
  const empty = notes.filter((n) => body(n.content).length === 0).map((n) => n.path);
  const hashes = new Map<string, string[]>();
  for (const n of notes) {
    const b = body(n.content).replace(/\s+/g, ' ');
    if (b.length < 20) continue;
    hashes.set(b, [...(hashes.get(b) ?? []), n.path]);
  }
  const dupGroups = [...hashes.values()].filter((g) => g.length > 1);
  const tagUse = new Map<string, string[]>();
  for (const n of notes) for (const tag of new Set(n.tags)) tagUse.set(tag, [...(tagUse.get(tag) ?? []), n.path]);
  const onceTags = [...tagUse.entries()].filter(([, v]) => v.length === 1).map(([k, v]) => `#${k}: ${v[0]}`);
  const formatCount = new Map<string, string[]>();
  for (const n of notes) {
    const f = DATE_FORMATS.find((x) => x.re.test(n.basename));
    if (f) formatCount.set(f.id, [...(formatCount.get(f.id) ?? []), n.path]);
  }
  const mixed = formatCount.size > 1 ? [...formatCount.entries()].sort((a, b) => b[1].length - a[1].length) : [];
  const minority = mixed.slice(1).flatMap(([id, paths]) => paths.map((p) => `${p} (${id})`));
  const checks: Check[] = [
    { id: 'broken', count: broken.length, examples: broken.slice(0, 5), notes: new Set(broken.map((b) => b.split(': ')[0])).size },
    { id: 'orphans', count: orphans.length, examples: orphans.slice(0, 5), notes: orphans.length },
    { id: 'empty', count: empty.length, examples: empty.slice(0, 5), notes: empty.length },
    { id: 'duplicates', count: dupGroups.length, examples: dupGroups.slice(0, 5).map((g) => g.join('  =  ')), notes: dupGroups.reduce((s, g) => s + g.length, 0) },
    { id: 'tags', count: onceTags.length, examples: onceTags.slice(0, 5), notes: onceTags.length },
    { id: 'dates', count: minority.length, examples: minority.slice(0, 5), notes: minority.length },
  ];
  const flagged = new Set<string>([...broken.map((b) => b.split(': ')[0]), ...orphans, ...empty, ...dupGroups.flat(), ...minority.map((m) => m.split(' (')[0])]).size;
  return { notes: notes.length, checks, flagged };
}

/** One sentence that leads: what the check found, and what to do about it. */
export function healthHeadline(report: HealthReport): string {
  const found = report.checks.filter((c) => c.count > 0);
  if (!report.notes) return i18nT('There are no notes to check.');
  if (!found.length) return i18nT('Your {0} notes are in good shape. Nothing to fix.', report.notes);
  const worst = [...found].sort((a, b) => b.notes - a.notes)[0];
  return i18nT('{0} of {1} notes need a look. The biggest group: {2}.', report.flagged, report.notes, healthLabel(worst.id, worst.count));
}

/** What each finding is, in the words a person uses. */
export function healthLabel(id: CheckId, n: number): string {
  switch (id) {
    case 'broken': return n === 1 ? i18nT('1 link goes nowhere') : i18nT('{0} links go nowhere', n);
    case 'orphans': return n === 1 ? i18nT('1 note connects to nothing') : i18nT('{0} notes connect to nothing', n);
    case 'empty': return n === 1 ? i18nT('1 empty note') : i18nT('{0} empty notes', n);
    case 'duplicates': return n === 1 ? i18nT('1 set of identical notes') : i18nT('{0} sets of identical notes', n);
    case 'tags': return n === 1 ? i18nT('1 tag used only once') : i18nT('{0} tags used only once', n);
    case 'dates': return n === 1 ? i18nT('1 note named with a different date format') : i18nT('{0} notes named with a different date format', n);
  }
}
