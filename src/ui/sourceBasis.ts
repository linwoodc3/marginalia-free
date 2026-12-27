import type { RefAudit, SourceResult } from '../agent/sourceCheck';

import { t, tn } from '../i18n/t';
const LABELS: Record<string, string> = {
  evidence: 'Evidence', inference: 'Inference from evidence', model_knowledge: 'Model knowledge (parametric knowledge)',
  general_knowledge: 'Model knowledge (parametric knowledge)', assumption: 'Assumptions',
};

function basisRecords(value: unknown): SourceResult[] {
  if (!Array.isArray(value)) return [];
  return (value as unknown[]).slice(0, 200).filter((entry): entry is SourceResult => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
    const r = entry as Record<string, unknown>;
    return typeof r.id === 'string' && typeof r.basis === 'string' && !!LABELS[r.basis] &&
      typeof r.status === 'string' && typeof r.ok === 'boolean' && typeof r.label === 'string' && typeof r.detail === 'string' &&
      ['claim', 'source', 'quote', 'locator', 'rationale', 'sensitivity', 'support_status', 'checked_at'].every(key => r[key] === undefined || typeof r[key] === 'string') &&
      ['from', 'assumptions'].every(key => r[key] === undefined || (Array.isArray(r[key]) && (r[key] as unknown[]).every(v => typeof v === 'string')));
  });
}

/** Accept only the completed source-check tool's structured records, never guessed labels from prose. */
export function sourceBasisFromTool(toolName: string, output: string): SourceResult[] {
  if (!['marginalia_check_sources', 'mcp__marginalia__check_sources'].includes(toolName)) return [];
  try {
    let value: unknown = JSON.parse(output);
    if (value && typeof value === 'object' && 'content' in value && Array.isArray(value.content)) {
      const text = (value.content as unknown[]).find((entry) => entry !== null && typeof entry === 'object' && 'type' in entry && entry.type === 'text' && 'text' in entry && typeof entry.text === 'string');
      if (text && typeof text === 'object' && 'text' in text && typeof text.text === 'string') value = JSON.parse(text.text) as unknown;
    }
    return basisRecords(value && typeof value === 'object' && 'results' in value ? value.results : undefined);
  } catch { return []; }
}

/** Evidence record, not private model reasoning. Opening it performs no source retrieval. */
export function renderSourceBasis(parent: HTMLElement, records: SourceResult[], onSource?: (el: HTMLElement, source: string) => void, onGuide?: () => void): void {
  parent.querySelector(':scope > .marginalia-source-basis')?.remove();
  records = basisRecords(records);
  if (!records.length) return;
  const details = parent.createEl('details', { cls: 'marginalia-source-basis' });
  details.createEl('summary', { text: tn(records.length, "Show basis · {0} recorded claim", "Show basis · {0} recorded claims", records.length, '') });
  details.createEl('p', { text: t('Recorded by the source-check tool. Source existence and quote checks do not establish source truth or claim support. Support assessments are the agent’s, not human approval. This record may not cover every claim in the answer.') });
  if (onGuide) {
    const guide = details.createEl('a', { text: t('How to read Show basis'), href: '#ask-it-to-show-its-basis' });
    guide.addEventListener('click', (event) => { event.preventDefault(); onGuide(); });
  }
  for (const basis of ['evidence', 'inference', 'model_knowledge', 'assumption']) {
    const group = records.filter(r => (r.basis === 'general_knowledge' ? 'model_knowledge' : r.basis) === basis);
    if (!group.length) continue;
    details.createEl('h4', { text: t(LABELS[basis]) });
    details.createEl('p', { text: t(({ evidence: 'Information inspected in a source or tool result.', inference: 'A conclusion drawn from evidence, rather than directly observed.', model_knowledge: 'Background recalled from model training, not retrieved or verified for this task.', assumption: 'A provisional premise, not an established fact or human approval.' } as Record<string, string>)[basis]) });
    const list = details.createEl('ul');
    for (const record of group) {
      const item = list.createEl('li');
      item.createEl('strong', { text: record.claim || record.id });
      item.createEl('p', { text: `${record.label} · ${record.ok ? t('Basis check passed') : t('Needs correction')}` });
      item.createEl('p', { text: t(record.detail) });
      if (record.checked_at) item.createEl('p', { text: t("Check recorded: {0}. Sources may have changed since then.", record.checked_at) });
      if (record.source) {
        const source = item.createEl('button', { text: t("Source: {0}{1}", record.source, record.locator ? ` · ${record.locator}` : ''), attr: { type: 'button' } });
        onSource?.(source, record.source);
      }
      if (record.quote) item.createEl('blockquote', { text: t(record.quote) });
      if (record.from?.length) item.createEl('p', { text: t("Evidence references: {0}", record.from.join(', ')) });
      if (record.rationale) item.createEl('p', { text: t("Reason: {0}", record.rationale) });
      if (record.assumptions?.length) item.createEl('p', { text: t("Assumptions: {0}", record.assumptions.join('; ')) });
      if (record.sensitivity) item.createEl('p', { text: t("If the assumption changes: {0}", record.sensitivity) });
      item.createEl('p', { cls: `marginalia-claim-support is-${record.support_status ?? 'unverified'}`, text: claimSupportText(record.support_status, record.basis) });
    }
  }
}

/** What the claim's support status means, in a sentence a reader can act on. The status is the agent's reading, never certification. */
export function claimSupportText(status: string | undefined, basis?: string): string {
  const own = basis === 'model_knowledge' || basis === 'general_knowledge' || basis === 'assumption';
  if (own) return t('Not checked against a source: this is background knowledge or an assumption, so treat it as unconfirmed.');
  switch (status) {
    case 'directly_supported': return t('Supported: the agent read the source and says it states this directly. The agent’s reading, not a certification.');
    case 'supported_by_inference': return t('Supported by inference: the agent says this follows from the source but the source does not state it. The agent’s reading, not a certification.');
    case 'contested': return t('Contested: the agent found sources that disagree about this.');
    case 'unsupported': return t('Not supported: the agent says the source does not back this claim up.');
    default: return t('Not rated: the agent did not say whether the source backs this claim. The source and quote above were checked, but whether they support the claim is for you to judge.');
  }
}

/** The one-line state shown before someone chooses whether to inspect details. */
export function citationAuditPresentation(audits: RefAudit[]): { summary: string; problems: number } | null {
  if (!audits.length) return null;
  const problems = audits.filter(a => a.status === 'missing' || a.status === 'web_not_seen').length;
  return {
    problems,
    summary: problems
      ? t("Check citations · {0} of {1} need attention", problems, audits.length)
      : tn(audits.length, "Citations checked · {0} source available", "Citations checked · {0} sources available", audits.length, ''),
  };
}

/**
 * Progressive citation disclosure: no generic warning when an answer cites
 * nothing, a compact confirmation for answer-first readers, and exact source
 * status for people who want to inspect or oversee the work.
 */
export function renderCitationAudit(parent: HTMLElement, audits: RefAudit[], onSource?: (el: HTMLElement, target: string) => void): void {
  parent.querySelector(':scope > .marginalia-source-audit')?.remove();
  const presentation = citationAuditPresentation(audits);
  if (!presentation) return;

  const details = parent.createEl('details', { cls: `marginalia-source-audit${presentation.problems ? ' has-problems' : ''}` });
  details.open = presentation.problems > 0;
  details.setAttr('aria-label', t('Citation checks'));
  details.createEl('summary', { text: t(presentation.summary) });
  details.createEl('p', {
    text: t('This confirms that cited files exist and cited web pages were opened in this conversation. It does not establish that a source is true or that the answer interpreted it correctly.'),
  });

  const list = details.createEl('ul', { cls: 'marginalia-source-audit-list' });
  for (const audit of audits) {
    const item = list.createEl('li', { cls: audit.status === 'missing' || audit.status === 'web_not_seen' ? 'has-problem' : '' });
    const label = audit.ref.label === audit.ref.ref ? audit.ref.ref : `${audit.ref.label} (${audit.ref.ref})`;
    const target = audit.where ?? audit.ref.ref;
    const interactive = !!onSource && (audit.status === 'found' || audit.status === 'web_seen');
    const source = interactive
      ? item.createEl('button', { text: t(label), attr: { type: 'button' } })
      : item.createSpan({ text: t(label) });
    if (interactive) onSource(source, target);
    item.createSpan({ text: audit.status === 'found'
      ? t(' — file found')
      : audit.status === 'web_seen'
        ? t(' — opened in this conversation')
        : audit.status === 'missing'
          ? t(' — not found')
          : t(' — not opened in this conversation') });
  }
}
