import { readdir, readFile, stat } from 'fs/promises';
import path from 'path';
import { createHash } from 'crypto';
import { parseEmailPreview, type EmailPreview } from './emailPreview';
import { parseOutlookEmail } from './outlookEmail';
import { validCalendarDate } from './emailCatchUp';

import { t } from '../i18n/t';
export const EMAIL_FILE_EXTENSIONS = new Set(['eml', 'msg', 'oft']);
const MAX_FILE_BYTES = 20 * 1024 * 1024;

export async function readEmailFile(inputPath: string): Promise<{ email: EmailPreview; source: string; sourceLabel: string }> {
  const extension = path.extname(inputPath).slice(1).toLowerCase();
  if (!EMAIL_FILE_EXTENSIONS.has(extension)) throw new Error(t('Use an EML, MSG or OFT email file. PST and OST mailbox archives are not supported; export individual messages or use a mailbox connector.'));
  const info = await stat(inputPath);
  if (!info.isFile()) throw new Error(t('Choose an email file, not a folder.'));
  if (info.size > MAX_FILE_BYTES) throw new Error(t('This email exceeds the 20 MB reader limit. Open it in your mail app.'));
  const bytes = await readFile(inputPath);
  if (extension === 'eml') {
    const source = bytes.toString('utf8');
    return { email: await parseEmailPreview(source), source, sourceLabel: t('Show source') };
  }
  const { email, headers } = await parseOutlookEmail(bytes);
  if (extension === 'oft') email.warnings = [...(email.warnings ?? []), t('This is an email template, not evidence that a message was sent or received.')];
  return { email, source: headers, sourceLabel: 'Show headers' };
}

export interface EmailScanArgs {
  folderPath: string;
  start: string;
  end: string;
  timezone: string;
  offset?: number;
  limit?: number;
  expectedSnapshot?: string;
}

/** Scan a page of files, not only matching messages, so failures and undated mail are accounted for. */
export async function scanEmailFolder(args: EmailScanArgs) {
  if (!validCalendarDate(args.start) || !validCalendarDate(args.end) || args.start > args.end) throw new Error(t('Use a valid inclusive start/end date range (YYYY-MM-DD).'));
  const dateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: args.timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const folder = path.resolve(args.folderPath);
  if (!(await stat(folder)).isDirectory()) throw new Error(t('Choose the folder containing saved email files.'));
  const files: { filePath: string; size: number; modified: number }[] = [];
  const traversalGaps: { path: string; reason: string }[] = [];
  let visited = 0;
  let capped = false;
  const walk = async (dir: string) => {
    let entries;
    try { entries = await readdir(dir, { withFileTypes: true }); }
    catch (err) { traversalGaps.push({ path: dir, reason: String(err) }); return; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (++visited > 20000) { capped = true; return; }
      const filePath = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) { traversalGaps.push({ path: filePath, reason: t('Symbolic link not followed.') }); continue; }
      if (entry.isDirectory()) { await walk(filePath); if (capped) return; }
      else if (entry.isFile() && EMAIL_FILE_EXTENSIONS.has(path.extname(entry.name).slice(1).toLowerCase())) {
        try { const info = await stat(filePath); files.push({ filePath, size: info.size, modified: info.mtimeMs }); }
        catch (err) { traversalGaps.push({ path: filePath, reason: String(err) }); }
      } else if (/\.(pst|ost)$/i.test(entry.name)) traversalGaps.push({ path: filePath, reason: t('Mailbox archive not read. Export messages or use a connector.') });
    }
  };
  await walk(folder);
  files.sort((a, b) => a.filePath.localeCompare(b.filePath));
  const snapshot = createHash('sha256').update(JSON.stringify(files)).digest('hex');
  if (args.expectedSnapshot && args.expectedSnapshot !== snapshot) throw new Error(t('The email folder changed during the scan. Restart at offset 0 to avoid missing or repeating messages.'));
  const offset = args.offset ?? 0;
  const limit = args.limit ?? 25;
  if (!Number.isInteger(offset) || offset < 0 || offset > files.length) throw new Error('offset must be a valid file position.');
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('limit must be between 1 and 50.');
  const messages: { filePath: string; email: EmailPreview; inRange: boolean | null; bodyTruncated: boolean }[] = [];
  const failures: { filePath: string; reason: string }[] = [];
  let outsideRange = 0;
  for (const { filePath } of files.slice(offset, offset + limit)) {
    try {
      const { email } = await readEmailFile(filePath);
      const date = new Date(email.receivedDate || email.date);
      const parts = Number.isFinite(date.getTime()) ? dateFormat.formatToParts(date) : [];
      const part = (type: string) => parts.find((item) => item.type === type)?.value;
      const day = parts.length ? `${part('year')}-${part('month')}-${part('day')}` : '';
      const inRange = day ? day >= args.start && day <= args.end : null;
      if (inRange === false) { outsideRange++; continue; }
      messages.push({ filePath, email: { ...email, body: email.body.slice(0, 12000) }, inRange, bodyTruncated: email.body.length > 12000 });
    } catch (err) { failures.push({ filePath, reason: String(err) }); }
  }
  const nextOffset = Math.min(files.length, offset + limit);
  return {
    folderPath: folder, start: args.start, end: args.end, timezone: args.timezone, snapshot,
    totalEmailFiles: files.length, scannedThisPage: nextOffset - offset, outsideRange,
    messages, failures, traversalGaps, traversalCapped: capped,
    nextOffset: nextOffset < files.length ? nextOffset : null,
    enumerationComplete: !capped && traversalGaps.length === 0,
    note: t('Follow nextOffset with expectedSnapshot until null. Combine all pages and retain gaps. Undated messages have inRange:null; do not silently exclude them. Truncated bodies need email-read chunks. Attachment contents have not been read.'),
  };
}
