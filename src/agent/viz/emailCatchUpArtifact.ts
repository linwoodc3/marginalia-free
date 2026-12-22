import { ArtifactError, asRecord, basisTag, isModelOnly, optArray, optStr, optStrings, plural, readBasis, registerArtifactBuilder, str, todayIso, type Builder } from './artifacts';
import { shortDate, type Block, type IssueBlock, type LinkItem } from './viz';

import { t } from '../../i18n/t';
/**
 * Email catch-up in the house design: the first thing to do leads; items
 * that need the reader open, the rest fold; the reading list is a plain
 * list of links with the reason beside each; coverage and gaps fold to one
 * line and open when the catch-up is partial. Every item names its email.
 */
export const emailCatchUpBuilder: Builder = {
  label: 'Email catch-up',
  task: 'summarize_sources',
  build(data, env) {
    const coverage = asRecord(data.coverage, 'data.coverage');
    const gaps = optStrings(coverage.gaps, 'data.coverage.gaps');
    const searched = str(coverage.searched, 'data.coverage.searched');
    const read = str(coverage.read, 'data.coverage.read');
    if (typeof coverage.complete !== 'boolean') throw new ArtifactError('data.coverage.complete', 'say whether the selected scope was fully read.');
    const partial = !coverage.complete || gaps.length > 0;
    const today = optStr(data.today) ?? todayIso();
    const blocks: Block[] = [];
    let modelOnly = 0;
    let count = 0;
    let doFirst = 0;
    let firstDo: string | undefined;
    for (const [key, heading] of [['do_first', t('Do first')], ['changes', t('What changed')], ['follow_ups', t('Follow-ups to consider')], ['read_next', t('Emails worth reading')]] as const) {
      const rows: (IssueBlock & { readItem?: LinkItem })[] = optArray(data[key], `data.${key}`).map((raw, index) => {
        const field = `data.${key}[${index}]`;
        const item = asRecord(raw, field);
        const text = str(item.text, `${field}.text`);
        const reason = str(item.reason, `${field}.reason`);
        const sources = optArray(item.sources, `${field}.sources`).map((rawSource, sourceIndex) => {
          const sourceField = `${field}.sources[${sourceIndex}]`;
          const source = asRecord(rawSource, sourceField);
          const href = str(source.href, `${sourceField}.href`);
          if (!/^(https?:\/\/|file:\/\/|\/|[a-z]:[\\/]|\\\\)/i.test(href)) throw new ArtifactError(`${sourceField}.href`, 'use a real email web link or absolute file path.');
          const date = str(source.date, `${sourceField}.date`);
          return { href, sender: str(source.sender, `${sourceField}.sender`), label: [str(source.subject, `${sourceField}.subject`), str(source.sender, `${sourceField}.sender`), /^\d{4}-\d{2}-\d{2}/.test(date) ? shortDate(date, today) : date].join(' · ') };
        });
        if (!sources.length) throw new ArtifactError(`${field}.sources`, 'name the email behind this item, or report the evidence gap instead.');
        const basis = readBasis(item.basis, `${field}.basis`);
        const tag = basisTag(basis);
        if (isModelOnly(basis)) modelOnly++;
        count++;
        const due = optStr(item.due);
        const meta = [optStr(item.owner), due && /^\d{4}-\d{2}-\d{2}/.test(due) ? `due ${shortDate(due, today)}` : due].filter(Boolean).join(' · ');
        if (key === 'do_first' && index === 0) firstDo = meta ? `${text} (${meta})` : text;
        return {
          kind: 'issue', heading: text,
          explanation: reason, explanationLabel: key === 'follow_ups' ? t('Why consider this') : t('Why it matters'),
          status: key === 'follow_ups' ? t('Suggested') : optStr(item.status),
          alert: key === 'do_first', open: key === 'do_first' && index === 0,
          tags: [...(meta ? [meta] : []), ...(tag ? [tag.text] : [])].filter(Boolean),
          blocks: [{ kind: 'links', items: sources.map(({ href, label }) => ({ href, label })) }],
          // The reading list is used differently: one line per email, reason beside it.
          readItem: key === 'read_next' ? { label: sources[0].label, href: sources[0].href, note: `— ${reason}` } : undefined,
        };
      });
      if (key === 'do_first') doFirst = rows.length;
      if (!rows.length) continue;
      if (key === 'read_next') {
        blocks.push({ kind: 'section', heading, blocks: [{ kind: 'links', items: rows.map((r) => r.readItem as LinkItem) }] });
      } else {
        blocks.push({ kind: 'section', heading, ...(key === 'follow_ups' ? { lede: t('Suggestions, not obligations. Each names the email behind it.') } : {}), blocks: rows.map(({ readItem: _r, ...r }) => r) });
      }
    }
    if (!count) blocks.push({ kind: 'note', text: partial ? t('No action items identified in the material read so far.') : t('No action items or material changes found in the emails read.') });
    blocks.push({
      kind: 'section',
      heading: t('Coverage and gaps'),
      fold: { open: partial, summary: partial ? t("Partial: {0}", plural(gaps.length || 1, 'gap')) : t('Everything in scope was read') },
      blocks: [
        { kind: 'facts', items: [{ label: t('Searched'), value: searched }, { label: 'Read', value: read }, { label: t('Period'), value: optStr(data.period) || t('Not stated') }] },
        ...(gaps.length ? [{ kind: 'list' as const, items: gaps.map((text) => ({ text })) }] : partial ? [{ kind: 'list' as const, items: [{ text: t('The selected email scope was not fully read.') }] }] : []),
      ],
    });
    const lead = partial
      ? firstDo
        ? t("Do first: {0}. This catch-up is partial; check the gaps before relying on the rest.", firstDo)
        : t('Partial catch-up; check the gaps before relying on it.')
      : firstDo
        ? `${plural(doFirst, 'item')} ${doFirst === 1 ? 'needs' : 'need'} your attention. First: ${firstDo}.`
        : count ? env.lead || t('Nothing needs you first; what changed and which emails to read are below.') : t('No action items found in the emails read.');
    return {
      title: optStr(data.period) ? t("Email catch-up, {0}", optStr(data.period)) : t('Email catch-up'),
      lead,
      leadAlert: partial || doFirst > 0, blocks, modelOnly, summary: t("Email catch-up, {0}{1}", plural(count, 'item'), doFirst ? t(", {0} to do first", doFirst) : ''), clean: !partial && count === 0,
    };
  },
};

registerArtifactBuilder('email-catch-up', emailCatchUpBuilder);
