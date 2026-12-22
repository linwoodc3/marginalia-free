import { draftEml, markdownToEmail, plainTextToEmail } from './emailDraft';

import { t } from '../i18n/t';
/**
 * Opens a message in the person's own email app, ready to edit and send.
 * Nothing is ever sent from Marginalia: the person reads it, changes it and
 * presses Send (or deletes it).
 *
 * Formatted messages open as an HTML/plain-text draft file in the default
 * app registered for .eml files. Plain messages use mailto where practical;
 * long Windows messages use a draft file to avoid mailto length limits.
 */

/** `html`: the formatted version, kept when the message opens as a draft file (all platforms when formatting is supplied). */
export interface MailDraft { to?: string; cc?: string; subject: string; body: string; html?: string; transport?: 'mailto' }
export interface MailLaunchDeps {
  platform: NodeJS.Platform;
  openExternal: (url: string) => Promise<void> | void;
  /** Opens a file with its default app; resolves to an error message, empty when it opened. */
  openPath: (file: string) => Promise<string>;
  /** Writes a temporary draft file and returns its path. */
  writeTemp: (name: string, contents: string) => Promise<string>;
}
export interface MailLaunchResult { how: 'mailto' | 'draft-file'; note: string }

/** Longest mailto: link classic Outlook on Windows opens without cutting the message. */
export const WINDOWS_MAILTO_LIMIT = 2000;

const addresses = (v?: string) => (v ?? '').split(/[,;]/).map((a) => a.trim()).filter((a) => /^[^@\s<>"'\r\n]+@[^@\s<>"'\r\n]+$/.test(a));

/**
 * The email a chat reply drafted: a "Subject:" line (bold or not), an
 * optional "To:" line, and the body after it up to a horizontal rule or the
 * end. Null when the reply holds no message to open.
 */
export function emailDraftIn(markdown: string): MailDraft | null {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const field = (name: string) => new RegExp(`^\\s*(?:\\*\\*|__)?${name}:(?:\\*\\*|__)?\\s*(.*?)\\s*(?:\\*\\*|__)?\\s*$`, 'i');
  const at = lines.findIndex((l) => field(t('Subject')).test(l));
  if (at < 0) return null;
  const subject = lines[at].match(field(t('Subject')))![1].replace(/\*\*|__/g, '').trim();
  const toLine = lines.slice(Math.max(0, at - 3), at).find((l) => field('To').test(l));
  const to = toLine ? toLine.match(field('To'))![1].replace(/\*\*|__/g, '').trim() : '';
  const end = lines.findIndex((l, i) => i > at && /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(l));
  const body = lines.slice(at + 1, end < 0 ? undefined : end).join('\n').trim();
  if (!subject || !body) return null;
  return { to, subject, body: markdownToEmail(body).text, html: markdownToEmail(body).html };
}

/** RFC 6068: each part percent-encoded, line breaks as CRLF so every client keeps the paragraphs. */
export function mailtoUrl(d: MailDraft): string {
  const enc = (s: string) => encodeURIComponent(s).replace(/%0A/g, '%0D%0A').replace(/%0D%0D%0A/g, '%0D%0A');
  const query = [`subject=${enc(d.subject.replace(/[\r\n]+/g, ' '))}`, ...(addresses(d.cc).length ? [`cc=${enc(addresses(d.cc).join(','))}`] : []), `body=${enc(d.body.replace(/\r\n/g, '\n'))}`];
  return `mailto:${addresses(d.to).map(encodeURIComponent).join(',')}?${query.join('&')}`;
}

export async function launchMailDraft(d: MailDraft, deps: MailLaunchDeps): Promise<MailLaunchResult> {
  const url = mailtoUrl(d);
  if (d.transport === 'mailto' || !d.html && (deps.platform !== 'win32' || url.length <= WINDOWS_MAILTO_LIMIT)) {
    await deps.openExternal(url);
    return { how: 'mailto', note: t('Opened in your email app as a new message. Nothing is sent until you press Send.') };
  }
  const name = `${(d.subject || t('Draft')).replace(/[^\p{L}\p{N} ._-]+/gu, '').trim().slice(0, 60) || t('Draft')}.eml`;
  const file = await deps.writeTemp(name, draftEml(d.subject, d.html ? { text: d.body, html: d.html } : plainTextToEmail(d.body), [], undefined, { to: d.to, cc: d.cc }));
  const problem = await deps.openPath(file);
  if (problem) {
    // No app took the draft file: fall back to the link, which every mail app handles, even if long.
    await deps.openExternal(url);
    return { how: 'mailto', note: d.html ? t('Your email app could not open the formatted draft. Opened a plain-text message instead; formatting may be lost. Nothing has been sent.') : t('Opened in your email app. If the message looks cut short, use Copy and paste it in.') };
  }
  return { how: 'draft-file', note: t('Opened in your email app as an unsent draft. Nothing is sent until you press Send.') };
}
