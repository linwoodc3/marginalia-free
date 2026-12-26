import { existsSync, readFileSync } from 'fs';
import { promises as fsp } from 'fs';
import path from 'path';

/**
 * Outlook mail, Outlook Calendar and OneDrive through Microsoft Graph, read-only, with the
 * Microsoft account the person connected in Settings → Connectors (one sign-in, Marginalia's
 * own Microsoft app). No third party sits between Microsoft and this computer.
 *
 * The plugin writes the account's tokens to a private file (protectedPaths.ts) and passes only
 * its path in MARGINALIA_MICROSOFT_CONFIG. The token is renewed here in memory when it runs out.
 */
export const MICROSOFT_CONFIG_ENV = 'MARGINALIA_MICROSOFT_CONFIG';
export const GRAPH = 'https://graph.microsoft.com/v1.0';
export const MICROSOFT_AUTHORITY = 'https://login.microsoftonline.com/common/oauth2/v2.0';
/** The first, read-only scopes. Accounts connected before 2026-12-06 hold exactly these. */
export const MICROSOFT_SCOPES = 'openid profile email offline_access User.Read Mail.Read Calendars.Read Files.Read.All';
/**
 * Scopes a person can approve themselves (Microsoft Graph permissions reference, "Admin consent
 * required: No" for delegated use, read 2026-12-06). Mail.ReadWrite is only used to save drafts and
 * Calendars.ReadWrite only to add holds to the person's own calendar: no tool sends, deletes or invites.
 */
export const MICROSOFT_PERSONAL_SCOPES = 'openid profile email offline_access User.Read Mail.ReadWrite Calendars.ReadWrite Files.Read.All Notes.Read Tasks.Read';
/** Work or school accounts add SharePoint, Teams chats, team and channel names, and meeting lookup. */
export const MICROSOFT_WORK_SCOPES = `${MICROSOFT_PERSONAL_SCOPES} Sites.Read.All Chat.Read Team.ReadBasic.All Channel.ReadBasic.All OnlineMeetings.Read`;
/** Need an administrator's approval (same reference): Teams channel messages and meeting transcripts. */
export const MICROSOFT_IT_SCOPES = 'ChannelMessage.Read.All OnlineMeetingTranscript.Read.All';
export type MicrosoftAccountKind = 'work' | 'personal';

export function microsoftScopesFor(kind: MicrosoftAccountKind, itApproved = false): string {
  if (kind === 'personal') return MICROSOFT_PERSONAL_SCOPES;
  return itApproved ? `${MICROSOFT_WORK_SCOPES} ${MICROSOFT_IT_SCOPES}` : MICROSOFT_WORK_SCOPES;
}
const ONEDRIVE_FOLDER = 'Marginalia/OneDrive';

export interface MicrosoftAccountConfig {
  address: string;
  clientId: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  /** The scopes granted at sign-in; missing on accounts connected with MICROSOFT_SCOPES. */
  scope?: string;
  kind?: MicrosoftAccountKind;
}

/** True when the account's sign-in included this scope (a ReadWrite scope covers its Read). */
export function hasMicrosoftScope(account: MicrosoftAccountConfig, scope: string): boolean {
  const granted = (account.scope ?? MICROSOFT_SCOPES).split(/\s+/);
  return granted.includes(scope) || (scope.endsWith('.Read') && granted.includes(scope.replace(/\.Read$/, '.ReadWrite')))
    || (scope.endsWith('.Read.All') && granted.includes(scope.replace(/\.Read\.All$/, '.ReadWrite.All')));
}

export type Fetch = typeof fetch;
export interface Reply { payload: Record<string, unknown>; isError?: boolean }

export function readMicrosoftAccount(env: NodeJS.ProcessEnv = process.env): MicrosoftAccountConfig | null {
  const file = env[MICROSOFT_CONFIG_ENV];
  if (!file || !existsSync(file)) return null;
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<MicrosoftAccountConfig>;
    return parsed.accessToken && parsed.clientId ? parsed as MicrosoftAccountConfig : null;
  } catch { return null; }
}

export const NOT_CONNECTED: Reply = { payload: { ok: false, error: 'No Microsoft account is connected.', fix: 'Ask the person to choose Connect next to Microsoft in Marginalia Settings → Connectors.' }, isError: true };

/** Calls Graph, renewing the token once when it has run out. */
export class GraphClient {
  constructor(private account: MicrosoftAccountConfig, private fetchImpl: Fetch = fetch) {}

  private async renew(): Promise<boolean> {
    if (!this.account.refreshToken) return false;
    const response = await this.fetchImpl(`${MICROSOFT_AUTHORITY}/token`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: this.account.refreshToken, client_id: this.account.clientId, scope: this.account.scope ?? MICROSOFT_SCOPES }).toString(),
    });
    const body = await response.json().catch(() => ({})) as { access_token?: string; refresh_token?: string; expires_in?: number };
    if (!response.ok || !body.access_token) return false;
    this.account = { ...this.account, accessToken: body.access_token, refreshToken: body.refresh_token ?? this.account.refreshToken, expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000 };
    return true;
  }

  async request(url: string, headers: Record<string, string> = {}, method = 'GET', body?: unknown): Promise<Response> {
    if (this.account.expiresAt && this.account.expiresAt < Date.now() + 60_000) await this.renew();
    const send = () => this.fetchImpl(url.startsWith('http') ? url : `${GRAPH}${url}`, {
      method,
      headers: { Authorization: `Bearer ${this.account.accessToken}`, Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(60_000),
    });
    let response = await send();
    if (response.status === 401 && await this.renew()) response = await send();
    return response;
  }

  async json<T>(url: string, headers: Record<string, string> = {}, method = 'GET', payload?: unknown): Promise<T> {
    const response = await this.request(url, headers, method, payload);
    const body = await response.json().catch(() => ({})) as T & { error?: { code?: string; message?: string } };
    if (!response.ok) throw new Error(graphError(response.status, body.error?.code, body.error?.message));
    return body;
  }
}

export function graphError(status: number, code?: string, message?: string): string {
  if (status === 401) return 'Microsoft refused the sign-in. Ask the person to connect Microsoft again in Settings → Connectors.';
  if (status === 403) return `Microsoft did not allow this${code ? ` (${code})` : ''}. A work or school account may need IT to approve Marginalia.`;
  if (status === 404) return 'Microsoft found nothing at that id.';
  if (status === 429) return 'Microsoft asked Marginalia to slow down. Wait a minute and try again.';
  return `Microsoft returned HTTP ${status}${message ? `: ${message}` : ''}.`;
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const int = (v: unknown, fallback: number, max: number) => Math.max(1, Math.min(max, Number.isInteger(v) ? v as number : fallback));
interface Address { emailAddress?: { name?: string; address?: string } }
const who = (a?: Address) => (a?.emailAddress ? (a.emailAddress.name && a.emailAddress.address && a.emailAddress.name !== a.emailAddress.address ? `${a.emailAddress.name} <${a.emailAddress.address}>` : a.emailAddress.address ?? a.emailAddress.name ?? '') : '');
const FOLDERS: Record<string, string> = { inbox: 'inbox', sent: 'sentitems', sentitems: 'sentitems', drafts: 'drafts', archive: 'archive', deleted: 'deleteditems', junk: 'junkemail' };

/** A next page only ever points back at Graph. */
function nextPage(raw: unknown): string | null {
  const value = str(raw);
  return value.startsWith(`${GRAPH}/`) ? value : null;
}

/** KQL for Outlook search: Graph can't combine $search with date filters, so dates go into the query. */
export function outlookQuery(args: Record<string, unknown>): string {
  const parts: string[] = [];
  const quote = (v: string) => v.replace(/["\\]/g, ' ').trim();
  if (str(args.from)) parts.push(`from:${quote(str(args.from))}`);
  if (str(args.to)) parts.push(`to:${quote(str(args.to))}`);
  if (str(args.subject)) parts.push(`subject:${quote(str(args.subject))}`);
  if (DAY.test(str(args.since))) parts.push(`received>=${str(args.since)}`);
  if (DAY.test(str(args.until))) parts.push(`received<=${str(args.until)}`);
  if (str(args.text)) parts.push(quote(str(args.text)));
  return parts.join(' ');
}

export async function outlookSearchTool(args: Record<string, unknown>, account = readMicrosoftAccount(), fetchImpl: Fetch = fetch): Promise<Reply> {
  if (!account) return NOT_CONNECTED;
  const client = new GraphClient(account, fetchImpl);
  const limit = int(args.limit, 50, 200);
  const select = '$select=id,receivedDateTime,from,toRecipients,ccRecipients,subject,conversationId,isRead,webLink,bodyPreview';
  let url = nextPage(args.page);
  if (!url) {
    const folder = FOLDERS[str(args.folder).toLowerCase()] ?? (str(args.folder) ? '' : 'inbox');
    if (folder === '') return { payload: { ok: false, error: `Unknown folder "${str(args.folder)}".`, fix: `Use one of: ${Object.keys(FOLDERS).join(', ')}, or "all".` }, isError: true };
    const base = str(args.folder).toLowerCase() === 'all' ? '/me/messages' : `/me/mailFolders/${folder}/messages`;
    const hasWords = Boolean(str(args.from) || str(args.to) || str(args.subject) || str(args.text));
    if (hasWords) url = `${base}?$search=${encodeURIComponent(`"${outlookQuery(args)}"`)}&$top=${limit}&${select}`;
    else {
      const filters = [DAY.test(str(args.since)) ? `receivedDateTime ge ${str(args.since)}T00:00:00Z` : '', DAY.test(str(args.until)) ? `receivedDateTime le ${str(args.until)}T23:59:59Z` : '', args.unread_only === true ? 'isRead eq false' : ''].filter(Boolean);
      url = `${base}?$top=${limit}&$orderby=receivedDateTime desc&${select}${filters.length ? `&$filter=${encodeURIComponent(filters.join(' and '))}` : ''}`;
    }
  }
  try {
    const body = await client.json<{ value: Array<Record<string, unknown>>; '@odata.nextLink'?: string }>(url);
    const messages = body.value.map((m) => ({
      id: m.id, date: m.receivedDateTime, from: who(m.from as Address), to: ((m.toRecipients as Address[]) ?? []).map(who), cc: ((m.ccRecipients as Address[]) ?? []).map(who),
      subject: m.subject, thread_id: m.conversationId, unread: m.isRead === false, link: m.webLink, preview: m.bodyPreview,
    }));
    const next = nextPage(body['@odata.nextLink']);
    return { payload: { ok: true, account: account.address, count: messages.length, complete: !next, ...(next ? { next_page: next } : {}), messages } };
  } catch (error) { return { payload: { ok: false, error: (error as Error).message }, isError: true }; }
}

export async function outlookReadTool(args: Record<string, unknown>, account = readMicrosoftAccount(), fetchImpl: Fetch = fetch): Promise<Reply> {
  if (!account) return NOT_CONNECTED;
  const id = str(args.id);
  if (!id || !/^[\w=+/-]+$/.test(id)) return { payload: { ok: false, error: 'Give the id outlook_search returned.' }, isError: true };
  const client = new GraphClient(account, fetchImpl);
  const max = int(args.max_chars, 40_000, 200_000);
  try {
    const m = await client.json<Record<string, unknown>>(`/me/messages/${encodeURIComponent(id)}?$select=id,receivedDateTime,from,toRecipients,ccRecipients,subject,conversationId,internetMessageId,webLink,body,hasAttachments`, { Prefer: 'outlook.body-content-type="text"' });
    const text = str((m.body as { content?: string })?.content);
    const attachments = m.hasAttachments ? (await client.json<{ value: Array<{ name: string; size: number }> }>(`/me/messages/${encodeURIComponent(id)}/attachments?$select=name,size`)).value.map((a) => ({ name: a.name, bytes: a.size })) : [];
    return { payload: { ok: true, id, date: m.receivedDateTime, from: who(m.from as Address), to: ((m.toRecipients as Address[]) ?? []).map(who), cc: ((m.ccRecipients as Address[]) ?? []).map(who), subject: m.subject, thread_id: m.conversationId, message_id: m.internetMessageId, link: m.webLink, body: text.slice(0, max), truncated: text.length > max, attachments } };
  } catch (error) { return { payload: { ok: false, error: (error as Error).message }, isError: true }; }
}

export async function outlookCalendarTool(args: Record<string, unknown>, account = readMicrosoftAccount(), fetchImpl: Fetch = fetch): Promise<Reply> {
  if (!account) return NOT_CONNECTED;
  const start = str(args.start), end = str(args.end);
  if (!DAY.test(start) || !DAY.test(end)) return { payload: { ok: false, error: 'Give start and end as YYYY-MM-DD.' }, isError: true };
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const client = new GraphClient(account, fetchImpl);
  const url = `/me/calendarView?startDateTime=${start}T00:00:00&endDateTime=${end}T23:59:59&$orderby=start/dateTime&$top=${int(args.limit, 100, 500)}&$select=id,subject,start,end,location,organizer,attendees,isAllDay,isCancelled,isOnlineMeeting,onlineMeeting,webLink,bodyPreview,responseStatus`;
  try {
    const body = await client.json<{ value: Array<Record<string, unknown>>; '@odata.nextLink'?: string }>(url, { Prefer: `outlook.timezone="${zone}"` });
    const events = body.value.map((e) => ({
      id: e.id, subject: e.subject, start: (e.start as { dateTime?: string })?.dateTime, end: (e.end as { dateTime?: string })?.dateTime, all_day: e.isAllDay, cancelled: e.isCancelled,
      location: (e.location as { displayName?: string })?.displayName || undefined, organizer: who(e.organizer as Address),
      attendees: ((e.attendees as Array<Address & { status?: { response?: string } }>) ?? []).map((a) => ({ who: who(a), response: a.status?.response })),
      my_response: (e.responseStatus as { response?: string })?.response, join_url: (e.onlineMeeting as { joinUrl?: string } | null)?.joinUrl, link: e.webLink, preview: e.bodyPreview,
    }));
    return { payload: { ok: true, account: account.address, time_zone: zone, count: events.length, complete: !body['@odata.nextLink'], events } };
  } catch (error) { return { payload: { ok: false, error: (error as Error).message }, isError: true }; }
}

export async function onedriveSearchTool(args: Record<string, unknown>, account = readMicrosoftAccount(), fetchImpl: Fetch = fetch): Promise<Reply> {
  if (!account) return NOT_CONNECTED;
  const query = str(args.query);
  if (!query) return { payload: { ok: false, error: 'Give words to search for.' }, isError: true };
  const client = new GraphClient(account, fetchImpl);
  try {
    const body = await client.json<{ value: Array<Record<string, unknown>> }>(`/me/drive/root/search(q='${encodeURIComponent(query.replace(/'/g, "''"))}')?$top=${int(args.limit, 25, 200)}&$select=id,name,webUrl,size,lastModifiedDateTime,file,folder,parentReference,lastModifiedBy`);
    const files = body.value.map((f) => ({ id: f.id, name: f.name, kind: f.folder ? 'folder' : 'file', bytes: f.size, modified: f.lastModifiedDateTime, modified_by: (f.lastModifiedBy as { user?: { displayName?: string } })?.user?.displayName, folder: (f.parentReference as { path?: string })?.path?.replace(/^\/drive\/root:?/, '') || '/', link: f.webUrl }));
    return { payload: { ok: true, account: account.address, count: files.length, files, next: 'Save one with onedrive_save, then read it with read_file.' } };
  } catch (error) { return { payload: { ok: false, error: (error as Error).message }, isError: true }; }
}

export interface SaveContext { readOnly: boolean; workspaceRoot: string; resolveWorkspacePath: (p: string, o: { allowMissing: boolean }) => string; refuseWrite?: (target: string) => string | null | undefined }

export async function onedriveSaveTool(args: Record<string, unknown>, context: SaveContext, account = readMicrosoftAccount(), fetchImpl: Fetch = fetch): Promise<Reply> {
  if (!account) return NOT_CONNECTED;
  if (context.readOnly) return { payload: { ok: false, error: 'Saving a OneDrive file writes to the vault, which Read Only does not allow.', fix: 'Give the person the file’s link from onedrive_search instead.' }, isError: true };
  const id = str(args.id), driveId = str(args.drive_id);
  if (!id || !/^[\w!.-]+$/.test(id)) return { payload: { ok: false, error: 'Give the id onedrive_search or m365_search returned.' }, isError: true };
  if (driveId && !/^[\w!.-]+$/.test(driveId)) return { payload: { ok: false, error: 'Give the drive_id m365_search returned.' }, isError: true };
  const item = driveId ? `/drives/${encodeURIComponent(driveId)}/items/${encodeURIComponent(id)}` : `/me/drive/items/${encodeURIComponent(id)}`;
  const client = new GraphClient(account, fetchImpl);
  try {
    const meta = await client.json<{ name: string; size?: number; folder?: unknown }>(`${item}?$select=name,size,folder`);
    if (meta.folder) return { payload: { ok: false, error: 'That is a folder; choose a file.' }, isError: true };
    if ((meta.size ?? 0) > 100 * 1024 * 1024) return { payload: { ok: false, error: 'The file is larger than 100 MB; not saved.' }, isError: true };
    const response = await client.request(`${item}/content`, { Accept: '*/*' });
    if (!response.ok) return { payload: { ok: false, error: graphError(response.status) }, isError: true };
    const bytes = Buffer.from(await response.arrayBuffer());
    const folder = context.resolveWorkspacePath(str(args.folder) || ONEDRIVE_FOLDER, { allowMissing: true });
    const clean = meta.name.replace(/[\\/:*?"<>|#^[\]]+/g, '').trim() || 'file';
    const ext = path.extname(clean), stem = clean.slice(0, clean.length - ext.length);
    let target = path.join(folder, clean);
    for (let n = 2; await fsp.stat(target).then(() => true, () => false); n++) target = path.join(folder, `${stem} (${n})${ext}`);
    const refused = context.refuseWrite?.(target);
    if (refused) return { payload: { ok: false, error: refused }, isError: true };
    await fsp.mkdir(folder, { recursive: true });
    await fsp.writeFile(target, bytes);
    return { payload: { ok: true, saved: path.relative(context.workspaceRoot, target).split(path.sep).join('/'), bytes: bytes.length, next: 'Read it with read_file on the saved path.' } };
  } catch (error) { return { payload: { ok: false, error: (error as Error).message }, isError: true }; }
}

const ro = { readOnlyHint: true };
export const MICROSOFT_TOOLS = [
  {
    name: 'outlook_search', annotations: ro,
    description: 'Search the connected Outlook or Microsoft 365 mailbox, newest first, by date range and optional sender, recipient, subject or words. Returns id, date, from, to, cc, subject, thread_id, unread, a preview and a web link; follow next_page until complete is true. Read-only.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {
      folder: { type: 'string', description: 'inbox (default), sent, drafts, archive, deleted, junk, or all.' },
      since: { type: 'string', description: 'YYYY-MM-DD, inclusive.' }, until: { type: 'string', description: 'YYYY-MM-DD, inclusive.' },
      from: { type: 'string' }, to: { type: 'string' }, subject: { type: 'string' }, text: { type: 'string', description: 'Words anywhere in the message.' },
      unread_only: { type: 'boolean', description: 'Only without from/to/subject/text.' },
      limit: { type: 'integer', description: 'Default 50, at most 200.' }, page: { type: 'string', description: 'next_page from the previous result.' },
    } },
  },
  {
    name: 'outlook_read', annotations: ro,
    description: 'Read one Outlook message in full by the id outlook_search returned: sender, recipients, date, subject, thread, plain-text body and attachment names. Read-only; never marks it read.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['id'], properties: { id: { type: 'string' }, max_chars: { type: 'integer', description: 'Body length cap (default 40000).' } } },
  },
  {
    name: 'outlook_calendar', annotations: ro,
    description: 'List Outlook Calendar events between two dates (inclusive), in this computer’s time zone: subject, start, end, location, organizer, attendees and their responses, the person’s own response, and the meeting join link. Read-only.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['start', 'end'], properties: { start: { type: 'string', description: 'YYYY-MM-DD' }, end: { type: 'string', description: 'YYYY-MM-DD' }, limit: { type: 'integer', description: 'Default 100, at most 500.' } } },
  },
  {
    name: 'onedrive_search', annotations: ro,
    description: 'Search the connected OneDrive (and files shared with the person) by name or contents. Returns id, name, folder, size, modified date and a web link. Read-only.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['query'], properties: { query: { type: 'string' }, limit: { type: 'integer', description: 'Default 25, at most 200.' } } },
  },
  {
    name: 'onedrive_save', annotations: { readOnlyHint: false },
    description: 'Save a copy of one OneDrive, SharePoint or Teams file in the vault (default Marginalia/OneDrive) so read_file can read it. For a SharePoint or Teams file from m365_search, pass its drive_id too. Never changes the original.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['id'], properties: { id: { type: 'string' }, drive_id: { type: 'string', description: 'drive_id from m365_search, for SharePoint and Teams files.' }, folder: { type: 'string', description: 'Vault-relative folder; default Marginalia/OneDrive.' } } },
  },
];
