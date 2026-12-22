import { asRecord, optArray, optStr, optStrings, registerArtifactBuilder, str, type Builder } from './artifacts';
import type { Block } from './viz';

import { t } from '../../i18n/t';
/** A working sheet with one next move; uses the existing preview/version/Keep controls. */
export const soWhatBuilder: Builder = {
  label: 'So-what practice',
  task: 'review_or_check',
  build(data) {
    const event = str(data.event, 'data.event');
    const question = str(data.question, 'data.question');
    const next = optStr(data.next_question);
    const blocks: Block[] = [];
    blocks.push({ kind: 'section', heading: t('The problem'), lede: t('Working reasoning, not an established conclusion. Reply in chat to continue.'), blocks: [{ kind: 'facts', items: [{ label: t('What changed'), value: event }, { label: t('Who it matters to'), value: optStr(data.audience) || t('Not yet specified') }, { label: t('Question to work through'), value: question }] }] });
    const options = optArray(data.options, 'data.options').map((raw, i) => {
      const field = `data.options[${i}]`;
      const row = asRecord(raw, field);
      return { kind: 'issue' as const, heading: str(row.claim, `${field}.claim`), status: t('Hypothesis'), open: false, blocks: [{ kind: 'facts' as const, items: [{ label: t('How it could happen'), value: str(row.mechanism, `${field}.mechanism`) }, { label: t('What would test it'), value: str(row.test, `${field}.test`) }] }] };
    });
    if (options.length) blocks.push({ kind: 'section', heading: t('Possible implications'), lede: t('Ideas to test, not established conclusions.'), blocks: options });
    for (const [key, heading] of [['draft', t('Your attempt')], ['feedback', t('One thing to improve')], ['revision', t('Coach’s suggested revision')], ['takeaway', t('Use this next time')]] as const) {
      const text = optStr(data[key]);
      if (text) blocks.push({ kind: 'section', heading, blocks: [{ kind: 'note', text }] });
    }
    const evidence = optStrings(data.evidence, 'data.evidence');
    const unknowns = optStrings(data.unknowns, 'data.unknowns');
    blocks.push({ kind: 'section', heading: t('Evidence and limits'), fold: { open: !evidence.length || unknowns.length > 0, summary: unknowns.length ? t('What is supported · what is still unknown') : t('What this rests on') }, blocks: [
      { kind: 'note', label: t('Evidence'), text: evidence.length ? evidence.join('\n') : t('No supporting evidence supplied. Treat the implications as hypotheses.') },
      ...(unknowns.length ? [{ kind: 'list' as const, items: unknowns.map((text) => ({ text })) }] : []),
    ] });
    return { title: t('So-what practice'), lead: next || optStr(data.feedback) || optStr(data.takeaway) || question, blocks, summary: t('So-what practice'), modelOnly: 0 };
  },
};

registerArtifactBuilder('so-what-practice', soWhatBuilder);
