import type { PlannedNote } from './noteMigration';

import { t as i18nT } from '../i18n/t';
/**
 * Helpers that make imported notes work well with Obsidian's own tools: a Bases file that lists
 * them, index notes that give Graph view some shape, and counts of how connected they are.
 *
 * The .base layout follows Obsidian's own Bases syntax page (obsidian-help, en/Bases/Bases syntax.md,
 * read 2026-12-27): filters as quoted expression strings, views with type, name and order. It was not opened in
 * the app. If Obsidian shows it as empty or broken, check this file first.
 */

const yamlQuote = (v: string) => `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/** A Bases table of this run's notes. Needs each note to carry `import_id`, which the plan writes with the other properties. */
export function baseFileContent(args: { sourceName: string; runId: string }): string {
  return [
    'filters:',
    '  and:',
    `    - 'import_id == ${JSON.stringify(args.runId).replace(/'/g, "''")}'`,
    'views:',
    '  - type: table',
    `    name: ${yamlQuote(i18nT("Imported from {0}", args.sourceName))}`,
    '    order:',
    '      - file.name',
    '      - created',
    '      - updated',
    '      - tags',
    '      - file.folder',
    '',
  ].join('\n');
}

const MAX_LINKS_PER_INDEX = 1500;

export interface IndexArgs {
  today: string;
  sourceName: string;
  runId?: string;
}

/** The note link used in graph counting and in index notes. */
const wikiTargets = (content: string): string[] => {
  const out: string[] = [];
  for (const m of content.matchAll(/(?<!!)\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|[^\]\n]*)?\]\]/g)) out.push(m[1].trim());
  return out;
};

export function indexNoteContent(group: string, titles: string[], args: IndexArgs): string {
  const shown = titles.slice(0, MAX_LINKS_PER_INDEX);
  const front = ['---', 'type: index', `source: ${yamlQuote(args.sourceName)}`, `imported: ${args.today}`, ...(args.runId ? [`import_id: ${yamlQuote(args.runId)}`] : []), '---'];
  const body = [`# ${group}`, '', ...shown.map((t) => `- [[${t}]]`)];
  if (titles.length > shown.length) body.push('', i18nT('…and {0} more in this folder.', titles.length - shown.length));
  return `${front.join('\n')}\n\n${body.join('\n')}\n`;
}

export interface GraphStats {
  notes: number;
  /** Notes that link to another note, or are linked to. */
  connected: number;
  /** Notes with no link in either direction. They show as loose dots in Graph view. */
  orphans: string[];
  links: number;
}

/** How connected these notes are, counting links between them only. */
export function graphStats(notes: PlannedNote[]): GraphStats {
  const byTitle = new Map(notes.map((n) => [n.title.toLowerCase(), n]));
  const touched = new Set<string>();
  let links = 0;
  for (const n of notes) {
    for (const target of wikiTargets(n.content)) {
      const other = byTitle.get(target.toLowerCase());
      if (!other || other === n) continue;
      links++;
      touched.add(n.id);
      touched.add(other.id);
    }
  }
  return { notes: notes.length, connected: touched.size, orphans: notes.filter((n) => !touched.has(n.id)).map((n) => n.title), links };
}
