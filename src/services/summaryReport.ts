import { mkdir, stat, writeFile } from 'fs/promises';
import path from 'path';
import { pathToFileURL } from 'url';
import { randomUUID } from 'crypto';
import { CONFLICT_LABEL } from '../evidence/crossSource';
import { evidenceExplorerHtml } from '../evidence/explorer';
import { hasProFeature } from '../license/gate';
import { validateEvidenceBundle, type EvidenceBundle } from '../evidence/spec';
import { esc, renderReportPage, type Block } from '../agent/viz/viz';
import { MARGINALIA_FOLDERS } from './vaultLayout';
import type { SkillResult } from '../skills/types';

import { t } from '../i18n/t';
/** Only inert text and explicit source links enter the native report's HTML blocks. */
function inline(text: string): string {
  const link = /\[([^\]\n]+)\]\(([^\s)]+)\)/g;
  let output = '', cursor = 0;
  for (const match of text.matchAll(link)) {
    output += esc(text.slice(cursor, match.index));
    const href = match[2];
    // Relative vault paths and supported source schemes; reject protocol-relative URLs,
    // control characters, backslashes, and every active-content URL scheme.
    const safe = !Array.from(href).some((ch) => ch.charCodeAt(0) <= 32 || ch.charCodeAt(0) === 127 || ch === '\\') && !href.startsWith('//') &&
      (!/^[a-z][a-z0-9+.-]*:/i.test(href) || /^(https?:|obsidian:|file:)/i.test(href));
    output += safe ? `<a href="${esc(href)}" rel="noopener noreferrer">${esc(match[1])}</a>` : esc(match[1]);
    cursor = match.index + match[0].length;
  }
  return output + esc(text.slice(cursor));
}

function markdownHtml(markdown: string): string {
  return markdown.split(/\r?\n/).map(line => {
    const heading = line.match(/^#{1,6}\s+(.+)$/);
    if (heading) return `<h3>${inline(heading[1])}</h3>`;
    const bullet = line.match(/^\s*(?:[-*+] |\d+[.)] )(.+)$/);
    if (bullet) return `<p>• ${inline(bullet[1])}</p>`;
    return line.trim() ? `<p>${inline(line)}</p>` : '';
  }).join('\n');
}

export interface SummaryReportOptions {
  vaultPath: string;
  format: 'html' | 'docx';
  result: SkillResult;
  planMarkdown?: string;
  /** Cross-source results and theme map; when present they get their own sections and an evidence explorer is saved beside the report. */
  evidence?: EvidenceBundle;
  runDocTools: (command: string, args: Record<string, unknown>) => Promise<unknown>;
}

/** Disagreements, lone dissents, copies and themes as report sections (Markdown, shared by HTML and Word). */
export function evidenceSections(evidence: EvidenceBundle): { heading: string; text: string }[] {
  const key = new Map(evidence.sources.map((s, i) => [s.id, `S${i + 1}`]));
  const name = (id: string) => `${key.get(id)} ${evidence.sources.find((s) => s.id === id)?.label ?? id}`;
  const sections: { heading: string; text: string }[] = [];
  if (evidence.conflicts?.length) sections.push({ heading: t('Where sources disagree'), text: [
    t('Both quotes in each entry were found in their sources by code. The type of disagreement is the model\u2019s judgment.'),
    ...evidence.conflicts.map((c) => `- ${c.issue_id} · ${CONFLICT_LABEL[c.classification]} (${c.significance} significance): ${c.claim_a} — ${name(c.source_a.source_id)}: "${c.source_a.quote}". ${c.claim_b} — ${name(c.source_b.source_id)}: "${c.source_b.quote}". ${c.why}${c.resolution_needed ? t(" To resolve: {0}", c.resolution_needed) : ''}`),
  ].join('\n') });
  if (evidence.dissents?.length) sections.push({ heading: t('Sources that stand alone'), text: [
    t('Standing alone does not make a source wrong.'),
    ...evidence.dissents.map((d) => `- ${name(d.source_id)}: ${d.position} "${d.quote}" Against ${d.majority_source_ids.map((id) => key.get(id)).join(', ')}. ${d.why}`),
  ].join('\n') });
  if (evidence.dependencies?.length) sections.push({ heading: t('Copies and shared origins'), text: [
    t('These sources are not independent, so their agreement counts once.'),
    ...evidence.dependencies.map((d) => `- ${d.source_ids.map(name).join('; ')}: ${d.kind === 'exact_copy' ? 'exact copies (computed from the text)' : d.kind === 'near_copy' ? `near copies, ${Math.round((d.similarity ?? 0) * 100)}% overlap (computed from the text)` : `same origin${d.origin ? `: ${d.origin}` : ''} (inferred from the quotes${d.evidence?.length ? `: ${d.evidence.map((e) => `${key.get(e.source_id)} "${e.quote}"`).join('; ')}` : ''})`}`),
  ].join('\n') });
  if (evidence.themes?.length) sections.push({ heading: 'Theme map', text: [
    ...evidence.themes.map((th) => `- ${th.label}${th.basis === 'computed' ? t(' (word-overlap group)') : ''}: ${th.source_ids.map((id) => key.get(id)).join(', ')}`),
    t('Themes are the model\u2019s grouping of the verified evidence. Word-overlap groups are computed from shared vocabulary and do not read meaning; where the two disagree, look at the sources.'),
    t('Source key: ') + evidence.sources.map((s, i) => `S${i + 1} ${s.label}`).join('; '),
  ].join('\n') });
  return sections;
}

/** The theme map as a matrix block: one row per source, one column per theme. */
function themeMatrix(evidence: EvidenceBundle): Block | null {
  const themes = evidence.themes ?? [];
  if (!themes.length) return null;
  return { kind: 'matrix', corner: t('Source'), columns: themes.map((th) => th.basis === 'computed' ? `${th.label} (words)` : th.label),
    rows: evidence.sources.map((s, i) => ({ label: `S${i + 1} ${s.label}`, cells: themes.map((th) => th.source_ids.includes(s.id) ? '●' : '') })),
    legend: [{ symbol: '●', meaning: t('This source bears on the theme') }] };
}

/** Save a separate report, never reconstruct or overwrite an input document. */
export async function saveSummaryReport(options: SummaryReportOptions): Promise<{ path: string; html: string; markdown: string; explorerPath?: string }> {
  const { result, format } = options;
  if (format !== 'html' && format !== 'docx') throw new Error(t('Choose HTML or DOCX for the summary report.'));
  if (![result.executiveSummary, result.fullAnalysis, ...(result.keyPoints ?? [])].some(value => value?.trim())) {
    throw new Error(t('There is no summary content to save.'));
  }
  const sections: { heading: string; text: string }[] = [
    { heading: t('Executive summary'), text: result.executiveSummary || t('See the findings and analysis below.') },
    { heading: t('Coverage and limitations'), text: [result.statusLine, result.caveat].filter(Boolean).join('\n\n') },
  ];
  if (result.keyPoints?.length) sections.push({ heading: t('Key findings'), text: result.keyPoints.map(point => `- ${point}`).join('\n') });
  const folder = path.join(options.vaultPath, MARGINALIA_FOLDERS.exports);
  await mkdir(folder, { recursive: true });
  let explorerPath: string | undefined;
  let evidence: EvidenceBundle | undefined;
  if (options.evidence) {
    try {
      evidence = validateEvidenceBundle(options.evidence);
      sections.push(...evidenceSections(evidence));
      if (typeof __MARGINALIA_EDITION__ === 'undefined' || hasProFeature('research_deep')) {
        const explorerHtml = evidenceExplorerHtml(evidence);
        explorerPath = path.join(folder, t("Evidence explorer {0}.html", randomUUID()));
        await writeFile(explorerPath, explorerHtml, { flag: 'wx' });
        sections.push({ heading: t('Evidence explorer'), text: t("Switch sources off and see which disagreements and themes depend on them: [Open the evidence explorer]({0})", pathToFileURL(explorerPath).href) });
      }
    } catch (error) {
      explorerPath = undefined;
      evidence = undefined;
      sections.push({ heading: t('Evidence explorer'), text: t("The evidence explorer could not be built: {0} Disagreements and themes are left out of this report; the summary above is unaffected.", error instanceof Error ? error.message : String(error)) });
    }
  }
  if (result.fullAnalysis) sections.push({ heading: t('Analysis'), text: result.fullAnalysis });
  if (result.disagreements?.length) sections.push({ heading: t('Unresolved disagreements'), text: result.disagreements.map(row => `- ${row.targetLabel}: ${row.targetText}\n  ${row.challengerLabel}: ${row.challengerClaim}`).join('\n\n') });
  if (result.citations?.length) sections.push({ heading: t('Sources'), text: result.citations.map(row => `- ${row.label}: ${row.claim}${row.reason ? ` — ${row.reason}` : ''}${row.quotedText ? `\n  ${row.quotedText}` : ''}`).join('\n\n') });
  if (options.planMarkdown) sections.push({ heading: t('Corpus assessment and reading plan'), text: options.planMarkdown });
  if (result.exchangeDirNote) sections.push({ heading: t('Review record'), text: result.exchangeDirNote });
  const markdown = '# Document summary report\n\n' + sections.map(section => `## ${section.heading}\n\n${section.text}`).join('\n\n');
  const matrix = evidence ? themeMatrix(evidence) : null;
  const blocks: Block[] = sections.map(section => ({ kind: 'section', heading: section.heading, blocks: section.heading === 'Theme map' && matrix ? [matrix, { kind: 'html', html: markdownHtml(section.text.split('\n').filter(line => !line.startsWith('- ')).join('\n')) }] : [{ kind: 'html', html: markdownHtml(section.text) }] }));
  const html = renderReportPage({ title: t('Document summary report'), basis: result.statusLine, blocks, source: t('Selected documents'), tool: t('Marginalia'), generatedAt: new Date(), footnote: t('AI-assisted summary. Source coverage, visual limitations, and unresolved disagreements are recorded above.') });
  const outputPath = path.join(folder, t("Document summary {0}.{1}", randomUUID(), format));
  if (format === 'html') await writeFile(outputPath, html, { flag: 'wx' });
  else await options.runDocTools('docx-write', { outputPath, markdown });
  const saved = await stat(outputPath);
  if (!saved.isFile() || saved.size === 0) throw new Error(t('The summary report was not saved.'));
  return { path: outputPath, html, markdown, explorerPath };
}
