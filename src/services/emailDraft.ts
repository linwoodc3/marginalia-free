import { marked, type Token, type Tokens } from 'marked';

import { t as i18nT } from '../i18n/t';
/**
 * Markdown to an email Outlook shows as ordinary formatting: an HTML body
 * with inline styles only (Outlook's Word-based renderer drops <style>
 * blocks and classes), plus a plain-text alternative with no Markdown
 * symbols for mail apps that show text only. Line breaks are kept as
 * written, as people expect in email.
 */
export interface EmailBody {
  text: string;
  html: string;
}

const FONT = "Aptos, Calibri, Arial, sans-serif";
const STYLES: Record<string, string> = {
  p: 'margin:0 0 10pt 0;',
  h1: 'margin:12pt 0 6pt 0;font-size:16pt;font-weight:bold;',
  h2: 'margin:12pt 0 6pt 0;font-size:13pt;font-weight:bold;',
  h3: 'margin:10pt 0 4pt 0;font-size:11pt;font-weight:bold;',
  h4: 'margin:10pt 0 4pt 0;font-size:11pt;font-weight:bold;',
  h5: 'margin:10pt 0 4pt 0;font-size:11pt;font-weight:bold;',
  h6: 'margin:10pt 0 4pt 0;font-size:11pt;font-weight:bold;',
  ul: 'margin:0 0 10pt 0;padding-left:24pt;',
  ol: 'margin:0 0 10pt 0;padding-left:24pt;',
  li: 'margin:0 0 3pt 0;',
  blockquote: 'margin:0 0 10pt 0;padding:0 0 0 10pt;border-left:3px solid #BFBFBF;color:#404040;',
  pre: 'margin:0 0 10pt 0;padding:6pt;background:#F2F2F2;font-family:Consolas,"Courier New",monospace;font-size:10pt;white-space:pre-wrap;',
  code: 'font-family:Consolas,"Courier New",monospace;font-size:10pt;',
  table: 'border-collapse:collapse;margin:0 0 10pt 0;',
  th: 'border:1px solid #BFBFBF;padding:4pt 6pt;background:#F2F2F2;font-weight:bold;text-align:left;',
  td: 'border:1px solid #BFBFBF;padding:4pt 6pt;',
  a: 'color:#0563C1;text-decoration:underline;',
  hr: 'border:none;border-top:1px solid #BFBFBF;margin:10pt 0;',
};

function stripFrontMatter(markdown: string): string {
  return markdown.replace(/^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/, '');
}

/** Obsidian [[link|alias]] reads as its alias; ![[embed]] and footnote markers have no place in a sent email. */
function obsidianToPlain(markdown: string): string {
  return markdown
    .replace(/!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, '[Attachment: $1]')
    .replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g, (_m, target: string, alias?: string) => alias || target.trim());
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Adds the Outlook inline style to each tag marked emits; existing attributes (href, align, start) are kept. */
function inlineStyles(html: string): string {
  return html
    .replace(/<(p|h[1-6]|ul|ol|li|blockquote|pre|code|table|th|td|a|hr)(\s[^>]*?)?(\s*\/)?>/g, (_m, tag: string, attrs: string = '', close: string = '') => {
      const align = /\salign="(left|center|right)"/.exec(attrs)?.[1];
      const style = STYLES[tag] + (align ? `text-align:${align};` : '');
      return `<${tag}${attrs.replace(/\salign="[^"]*"/, '')} style="${style}"${close}>`;
    })
    .replace(/<table style=/g, '<table border="1" cellpadding="4" cellspacing="0" style=')
    // Local images cannot travel in a draft without attaching them; keep their description.
    .replace(/<img\s[^>]*?alt="([^"]*)"[^>]*>/g, (_m, alt: string) => `[Image: ${alt || 'image'}]`);
}

function inlineText(tokens: Token[] | undefined): string {
  return (tokens ?? []).map((t): string => {
    switch (t.type) {
      case 'link': {
        const link = t as Tokens.Link;
        const label = inlineText(link.tokens);
        return label && label !== link.href ? `${label} (${link.href})` : link.href;
      }
      case 'image':
        return `[Image: ${(t as Tokens.Image).text || 'image'}]`;
      case 'br':
        return '\n';
      case 'codespan':
        return (t as Tokens.Codespan).text;
      default:
        if ('tokens' in t && Array.isArray(t.tokens) && t.tokens.length) return inlineText(t.tokens);
        return 'text' in t && typeof t.text === 'string' ? t.text : '';
    }
  }).join('');
}

function blockText(token: Token, indent = ''): string[] {
  switch (token.type) {
    case 'heading':
    case 'paragraph':
      return [inlineText((token as Tokens.Paragraph).tokens).split('\n').map((l) => indent + l).join('\n')];
    case 'list': {
      const list = token as Tokens.List;
      const start = typeof list.start === 'number' ? list.start : 1;
      const lines = list.items.map((item, i) => {
        const marker = (list.ordered ? `${start + i}.` : '•') + ' ' + (item.task ? (item.checked ? '[x] ' : '[ ] ') : '');
        const parts = item.tokens.filter((b) => b.type !== 'checkbox' && b.type !== 'space');
        return parts.map((b, j) => b.type === 'list'
          ? blockText(b, indent + '    ').join('\n')
          : (j === 0 ? indent + marker : indent + '    ') + (b.type === 'text' || b.type === 'paragraph' ? inlineText('tokens' in b ? b.tokens : undefined) : blockText(b).join('\n'))).join('\n');
      });
      return [lines.join('\n')];
    }
    case 'blockquote':
      return [(token as Tokens.Blockquote).tokens.flatMap((b) => blockText(b)).join('\n\n').split('\n').map((l) => `${indent}> ${l}`).join('\n')];
    case 'code':
      return [(token as Tokens.Code).text];
    case 'table': {
      const t = token as Tokens.Table;
      const row = (cells: Tokens.TableCell[]) => cells.map((c) => inlineText(c.tokens)).join(' | ');
      return [[row(t.header), ...t.rows.map(row)].join('\n')];
    }
    case 'hr':
      return ['----------'];
    case 'space':
    case 'def':
      return [];
    default:
      return 'text' in token && typeof token.text === 'string' && token.text.trim() ? [token.text] : [];
  }
}

export function markdownToEmail(markdown: string): EmailBody {
  const source = obsidianToPlain(stripFrontMatter(markdown)).trim();
  const tokens = marked.lexer(source, { gfm: true, breaks: true });
  const text = tokens.flatMap((t) => blockText(t)).join('\n\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  const body = inlineStyles(marked.parser(tokens, { gfm: true, breaks: true }));
  const html = '<!DOCTYPE html>\r\n<html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"></head>'
    + `<body><div style="font-family:${FONT};font-size:11pt;color:#000000;">${body}</div></body></html>`;
  return { text, html };
}

/** Plain text kept exactly as written (an email that is already text), in the same Outlook-ready shape. */
export function plainTextToEmail(text: string): EmailBody {
  const paragraphs = text.replace(/\r\n/g, '\n').trim().split(/\n{2,}/)
    .map((p) => `<p style="${STYLES.p}">${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('');
  return {
    text: text.replace(/\r\n/g, '\n').trim() + '\n',
    html: '<!DOCTYPE html>\r\n<html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"></head>'
      + `<body><div style="font-family:${FONT};font-size:11pt;color:#000000;">${paragraphs}</div></body></html>`,
  };
}

function base64Lines(value: string): string {
  return (Buffer.from(value, 'utf8').toString('base64').match(/.{1,76}/g) ?? []).join('\r\n');
}

export interface EmailAttachment {
  name: string;
  mime: string;
  bytes: Uint8Array;
}

/** Outlook's default limit for one message's attachments (Exchange Online default, 20 MB). */
export const OUTLOOK_ATTACHMENT_LIMIT_BYTES = 20 * 1024 * 1024;

const ATTACHMENT_TYPES: Record<string, string> = {
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.doc': 'application/msword',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xlsm': 'application/vnd.ms-excel.sheet.macroEnabled.12',
  '.xls': 'application/vnd.ms-excel',
  '.csv': 'text/csv',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.zip': 'application/zip',
};

/** The MIME type for a file sent as an attachment; unknown types go as generic binary. */
export function attachmentType(fileName: string): string {
  const ext = /\.[^.\\/]+$/.exec(fileName.toLowerCase())?.[0] ?? '';
  return ATTACHMENT_TYPES[ext] ?? 'application/octet-stream';
}

function encodedName(name: string): string {
  return /^[\x20-\x7e]*$/.test(name) && !/["\\]/.test(name) ? `"${name}"` : `"=?UTF-8?B?${Buffer.from(name, 'utf8').toString('base64')}?="`;
}

/**
 * An unsent draft: Outlook (and Apple Mail, Thunderbird) open it as a new
 * message ready for recipients, with the HTML part shown, the text part as
 * the fallback, and any files attached.
 */
export function draftEml(subject: string, body: EmailBody, attachments: EmailAttachment[] = [], seed = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`, recipients: { to?: string; cc?: string } = {}): string {
  const oneLine = subject.replace(/[\r\n]+/g, ' ').trim();
  const alt = `marginalia-alt-${seed}`;
  const mixed = `marginalia-mixed-${seed}`;
  const alternative = [
    `--${alt}`,
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64Lines(body.text),
    `--${alt}`,
    'Content-Type: text/html; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64Lines(body.html),
    `--${alt}--`,
  ];
  // Recipients only when the caller names them, as plain addresses (no display names, no line breaks).
  const address = (v?: string) => (v ?? '').split(/[,;]/).map((a) => a.trim()).filter((a) => /^[^@\s<>"'\r\n]+@[^@\s<>"'\r\n]+$/.test(a)).join(', ');
  const headers = [i18nT("Subject: =?UTF-8?B?{0}?=", Buffer.from(oneLine, 'utf8').toString('base64')), ...(address(recipients.to) ? [i18nT("To: {0}", address(recipients.to))] : []), ...(address(recipients.cc) ? [i18nT("Cc: {0}", address(recipients.cc))] : []), 'X-Unsent: 1', 'MIME-Version: 1.0'];
  if (!attachments.length) {
    return [...headers, `Content-Type: multipart/alternative; boundary="${alt}"`, '', ...alternative, ''].join('\r\n');
  }
  return [
    ...headers,
    `Content-Type: multipart/mixed; boundary="${mixed}"`,
    '',
    `--${mixed}`,
    `Content-Type: multipart/alternative; boundary="${alt}"`,
    '',
    ...alternative,
    ...attachments.flatMap((file) => [
      `--${mixed}`,
      `Content-Type: ${file.mime}; name=${encodedName(file.name)}`,
      `Content-Disposition: attachment; filename=${encodedName(file.name)}`,
      'Content-Transfer-Encoding: base64',
      '',
      (Buffer.from(file.bytes).toString('base64').match(/.{1,76}/g) ?? []).join('\r\n'),
    ]),
    `--${mixed}--`,
    '',
  ].join('\r\n');
}
