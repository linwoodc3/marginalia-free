import MsgReaderExport, { type FieldsData } from '@kenjiuno/msgreader';
import { emailHtmlToText, parseEmailPreview, type EmailPreview } from './emailPreview';

import { t } from '../i18n/t';
// The published CommonJS package wraps its constructor in a default export;
// esbuild's Node interop can retain that wrapper when this module is bundled.
const MsgReader = typeof MsgReaderExport === 'function' ? MsgReaderExport
  : (MsgReaderExport as unknown as { default: typeof MsgReaderExport }).default;

/** Read Outlook mail and mail templates, not PST/OST archives or other Outlook item types. */
export async function parseOutlookEmail(bytes: Uint8Array): Promise<{ email: EmailPreview; headers: string }> {
  const array = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  let reader = new MsgReader(array);
  let data = reader.getFileData();
  if (data.error || data.dataType !== 'msg') throw new Error(data.error || t('Not a valid Outlook MSG/OFT message.'));
  // Re-read ANSI properties with the message's stored code page.
  if (data.messageCodepage) {
    reader = new MsgReader(array);
    reader.parserConfig = { ansiEncoding: `cp${data.messageCodepage}` };
    data = reader.getFileData();
    if (data.error) throw new Error(data.error);
  }
  if (!data.messageClass || !/^IPM\.(Note|Post)(\.|$)/i.test(data.messageClass)) throw new Error(t("This Outlook item is not an email ({0}).", data.messageClass || 'message class missing'));
  const headers = data.headers || '';
  const headerEmail = headers ? await parseEmailPreview(`${headers}\r\n\r\n`) : undefined;
  const warnings: string[] = [];
  let body = data.body || '';
  if (!body.trim()) {
    let html = data.bodyHtml || '';
    if (!html && data.html) {
      const codepage = data.internetCodepage ?? data.messageCodepage ?? 65001;
      const label = codepage === 65001 ? 'utf-8' : codepage === 1200 ? 'utf-16le' : codepage === 932 ? 'shift_jis' : codepage === 936 ? 'gbk' : codepage === 949 ? 'euc-kr' : codepage === 950 ? 'big5' : `windows-${codepage}`;
      try { html = new TextDecoder(label).decode(data.html); }
      catch { html = new TextDecoder('utf-8').decode(data.html); warnings.push(t("HTML code page {0} could not be decoded; some characters may be incorrect.", codepage)); }
    }
    if (html) body = await emailHtmlToText(html.replace(/\0+$/g, ''));
  }
  if (!body.trim() && data.compressedRtf) warnings.push(t('Only a compressed rich-text body is available. Open the message in Outlook to read it.'));
  if (/SMIME/i.test(data.messageClass)) warnings.push(t('This email is signed or encrypted. Protected contents may be unavailable.'));
  const address = (name?: string, email?: string) => name && email ? `${name} <${email}>` : email || name || '';
  const recipients = (type: 'to' | 'cc') => (data.recipients ?? []).filter((item) => item.recipType === type).map((item) => address(item.name, item.smtpAddress || item.email)).join(', ');
  return {
    headers,
    email: {
      subject: data.subject || headerEmail?.subject || t('(No subject)'),
      from: address(data.senderName, data.senderSmtpAddress || data.senderEmail) || headerEmail?.from || '',
      to: recipients('to') || headerEmail?.to || '',
      cc: recipients('cc') || headerEmail?.cc || '',
      date: data.clientSubmitTime || headerEmail?.date || data.messageDeliveryTime || '',
      receivedDate: data.messageDeliveryTime,
      body,
      messageId: data.messageId || headerEmail?.messageId,
      inReplyTo: headerEmail?.inReplyTo,
      attachments: (data.attachments ?? []).map((item: FieldsData) => ({ name: item.fileName || item.fileNameShort || item.name || t('Unnamed attachment'), mimeType: item.attachMimeTag || 'application/octet-stream' })),
      warnings,
    },
  };
}
