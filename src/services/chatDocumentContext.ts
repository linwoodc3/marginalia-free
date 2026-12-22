import { t } from '../i18n/t';
/**
 * What the chat tells the agent about the document the person has open.
 *
 * Every editor that can hold unsaved edits implements `prepareForChat`:
 * - Word saves its edits first (in place, as Start review does).
 * - Excel and PowerPoint do not save (their save opens a dialog or writes a
 *   new copy), so they hand over the on-screen content as text instead.
 * Any other open file is named by path only.
 */
export interface ChatDocument {
  name: string;
  absolutePath: string;
  /** On-screen content that is not in the file yet. */
  unsavedText?: string;
  /** Why the latest edits could not be saved before sending. */
  saveError?: string;
}

export interface ChatReadyView {
  prepareForChat(): Promise<ChatDocument | null>;
}

export const UNSAVED_TEXT_LIMIT = 20_000;

export function isChatReadyView(view: unknown): view is ChatReadyView {
  return !!view && typeof (view as { prepareForChat?: unknown }).prepareForChat === 'function';
}

function capped(text: string): string {
  return text.length <= UNSAVED_TEXT_LIMIT ? text : `${text.slice(0, UNSAVED_TEXT_LIMIT)}\n… (cut at ${UNSAVED_TEXT_LIMIT.toLocaleString('en-US')} characters)`;
}

export function slidesAsText(slides: { title: string; bullets: string[]; notes: string }[]): string {
  return capped(slides.map((slide, index) => [
    t("Slide {0}: {1}", index + 1, slide.title || '(no title)'),
    ...slide.bullets.filter(b => b.trim()).map(b => `- ${b}`),
    slide.notes.trim() ? t("Notes: {0}", slide.notes.trim()) : '',
  ].filter(Boolean).join('\n')).join('\n\n'));
}

/** Tab-separated rows per sheet, trailing empty rows and cells dropped. */
export function sheetsAsText(sheets: { name: string; rows: string[][] }[]): string {
  return capped(sheets.map(sheet => {
    const rows = sheet.rows.map(row => {
      const cells = [...row];
      while (cells.length && !cells[cells.length - 1].trim()) cells.pop();
      return cells.join('\t');
    });
    while (rows.length && !rows[rows.length - 1].trim()) rows.pop();
    return `Sheet "${sheet.name}":
${rows.length ? rows.join('\n') : '(empty)'}`;
  }).join('\n\n'));
}

export function openDocumentPrompt(doc: ChatDocument): string {
  const lines = [
    `Open document: ${doc.name} at ${doc.absolutePath}`,
    'The person has this file open. When they say "this", "it", "my draft" or "the document" without naming another file, they mean this one.',
  ];
  if (doc.unsavedText !== undefined) {
    lines.push(`It has unsaved edits${doc.saveError ? ` (${doc.saveError})` : ''}. What is on their screen now is below; the file on disk is older. Review this on-screen version.`, '<<<ON SCREEN', capped(doc.unsavedText) || '(empty)', 'ON SCREEN>>>');
  } else if (doc.saveError) {
    lines.push('Their newest edits could not be saved, so the file may be behind what they see. Read it from that path, and say so if it looks incomplete.');
  } else {
    lines.push('Read it from that path before answering.');
  }
  return lines.join('\n');
}
