import { markdownToEmail } from './emailDraft';

/** Copy rendered content for email/Word, with a readable plain-text alternative. */
export async function copyFormattedMarkdown(
  markdown: string,
  clipboard: Pick<Clipboard, 'write' | 'writeText'> = navigator.clipboard,
  Item: typeof ClipboardItem | undefined = globalThis.ClipboardItem,
): Promise<'formatted' | 'plain'> {
  const body = markdownToEmail(markdown);
  if (Item && typeof clipboard.write === 'function') {
    try {
      await clipboard.write([new Item({
        'text/html': new Blob([body.html], { type: 'text/html' }),
        'text/plain': new Blob([body.text], { type: 'text/plain' }),
      })]);
      return 'formatted';
    } catch { /* Some hosts permit plain-text clipboard writes only. */ }
  }
  await clipboard.writeText(body.text);
  return 'plain';
}
