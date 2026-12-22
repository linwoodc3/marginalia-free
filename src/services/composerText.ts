import { t } from '../i18n/t';
export type ComposerBlock = 'quote' | 'code' | 'conversation';

/** Replace only the selection; use a fence that cannot be closed by pasted code. */
export function insertComposerBlock(value: string, start: number, end: number, kind: ComposerBlock): { text: string; start: number; end: number } {
  const selected = value.slice(start, end);
  const content = selected || (kind === 'quote' ? t('Paste a quote here') : kind === 'code' ? t('Paste code here') : t('Paste the previous conversation here'));
  let longest = 0;
  for (const match of content.matchAll(/`+/g)) longest = Math.max(longest, match[0].length);
  const fence = '`'.repeat(Math.max(3, longest + 1));
  const block = kind === 'quote' ? content.split('\n').map((line) => `> ${line}`).join('\n')
    : `${kind === 'conversation' ? 'Previous conversation (reference):\n' : ''}${fence}${kind === 'conversation' ? 'text' : ''}\n${content}\n${fence}`;
  const before = value.slice(0, start), after = value.slice(end);
  const prefix = before && !before.endsWith('\n\n') ? '\n\n' : '';
  const suffix = after && !after.startsWith('\n\n') ? '\n\n' : '';
  const text = before + prefix + block + suffix + after;
  const contentStart = before.length + prefix.length + (kind === 'quote' ? 2 : block.indexOf('\n', kind === 'conversation' ? block.indexOf('\n') + 1 : 0) + 1);
  return selected ? { text, start: before.length + prefix.length + block.length, end: before.length + prefix.length + block.length }
    : { text, start: contentStart, end: contentStart + content.length };
}

export function composerEnterSends(text: string, shift: boolean, command: boolean): boolean {
  return !shift && (command || (!/[\r\n]/.test(text) && text.length < 2000));
}
