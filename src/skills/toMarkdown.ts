import type { SkillResult } from './types';

/**
 * Converts a narrative SkillResult (summarize-corpus, and any future
 * synthesis-style skill — investigate, debate) into one markdown document
 * for the existing 'markdown' preview kind. A pass/fail checklist-style
 * skill (reground-citations) uses the 'findings' kind directly instead —
 * see regroundCitations.ts — because its result isn't prose, it's a list
 * of checks, which the findings panel already renders better than any
 * markdown could.
 */
export function skillResultToMarkdown(result: SkillResult): string {
  const parts: string[] = [];

  parts.push(`*${result.statusLine}*`);
  if (result.caveat) parts.push(`> ${result.caveat}`);

  if (result.executiveSummary) parts.push(result.executiveSummary);

  if (result.keyPoints?.length) {
    parts.push(['### Key points', ...result.keyPoints.map((p) => `- ${p}`)].join('\n'));
  }

  if (result.fullAnalysis) parts.push(result.fullAnalysis);

  if (result.disagreements?.length) {
    const kindLabel = { sourcing_conflict: 'Different sources disagree', interpretation_conflict: 'Same source, different reading' };
    parts.push(
      [
        '### Where answers disagreed',
        ...result.disagreements.map(
          (d) => `- **${kindLabel[d.kind]}** — ${d.targetLabel} wrote "${d.targetText}"; ${d.challengerLabel}'s own evidence says "${d.challengerClaim}".`,
        ),
      ].join('\n'),
    );
  }

  if (result.citations?.length) {
    const rows = result.citations.map((c) => {
      const verified = c.grounded === undefined ? '—' : c.grounded ? 'verified' : 'not verified';
      const claim = c.claim.replace(/\|/g, '\\|').replace(/\n/g, ' ');
      return `| ${c.label} | ${claim} | ${verified} |`;
    });
    parts.push(['### Evidence', '| Source | Excerpt | Checked against source |', '| --- | --- | --- |', ...rows].join('\n'));
  }

  if (result.followUps?.length) {
    parts.push(
      ['### Explore further', ...result.followUps.map((f) => `- **${f.category}**: ${f.question}`)].join('\n'),
    );
  }

  if (result.exchangeDirNote) parts.push(`*${result.exchangeDirNote}*`);

  return parts.filter(Boolean).join('\n\n');
}
