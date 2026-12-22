import PostalMime, { type Address } from 'postal-mime';

import { t } from '../i18n/t';
export interface EmailPreview {
  subject: string;
  from: string;
  to: string;
  cc: string;
  date: string;
  body: string;
  attachments: { name: string; mimeType: string }[];
  warnings?: string[];
  messageId?: string;
  inReplyTo?: string;
  receivedDate?: string;
}

function addressText(address: Address): string {
  if (address.group) return `${address.name}: ${address.group.map(addressText).join(', ')}`;
  return address.name && address.address
    ? `${address.name} <${address.address}>`
    : address.address || address.name || '';
}

/** Decode MIME, including HTML-only messages to text. Never render email HTML. */
export async function parseEmailPreview(source: string): Promise<EmailPreview> {
  const email = await PostalMime.parse(source, { forceRfc822Attachments: true });
  let body = email.text || '';
  if (!body.trim() && email.html) body = await emailHtmlToText(email.html);
  return {
    subject: email.subject || t('(No subject)'),
    from: email.from ? addressText(email.from) : '',
    to: (email.to ?? []).map(addressText).join(', '),
    cc: (email.cc ?? []).map(addressText).join(', '),
    date: email.date || '',
    body,
    messageId: email.messageId,
    inReplyTo: email.inReplyTo,
    attachments: email.attachments.map((attachment) => ({
      name: attachment.filename || t('Unnamed attachment'),
      mimeType: attachment.mimeType,
    })),
  };
}

export async function emailHtmlToText(html: string): Promise<string> {
    // PostalMime only generates a text alternative when a plain-text part
    // exists somewhere in the message. Give its own converter both types,
    // in separate mixed parts, for HTML-only mail. No HTML reaches the DOM.
    let boundary = 'marginalia-email-text';
    while (html.includes(boundary)) boundary += '-';
    const converted = await PostalMime.parse([
      `Content-Type: multipart/mixed; boundary="${boundary}"`, '',
      `--${boundary}`, 'Content-Type: text/html; charset=utf-8', '', html,
      `--${boundary}`, 'Content-Type: text/plain; charset=utf-8', '', '', `--${boundary}--`,
    ].join('\r\n'));
    return converted.text || '';
}
