import { GraphClient, graphError, hasMicrosoftScope, NOT_CONNECTED, readMicrosoftAccount, GRAPH, type Fetch, type MicrosoftAccountConfig, type Reply } from './microsoftGraph';
import { htmlToText } from './webTools';

/**
 * The rest of Microsoft 365 through the same Microsoft sign-in (microsoftGraph.ts): search across
 * SharePoint, OneDrive and Teams files, mail, events and chats; Teams chats and channels; OneNote;
 * Planner and To Do; meeting transcripts; and meeting transcripts. The two careful writes (an Outlook draft, never sent, and a hold on the person's own
 * calendar) are in connectorActions.ts: they are the part of connectors that is Pro.
 *
 * Each tool checks the account's granted scopes first, so an account connected before a scope
 * was added gets "connect Microsoft again" instead of a bare Microsoft refusal.
 */

export const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const int = (v: unknown, fallback: number, max: number) => Math.max(1, Math.min(max, Number.isInteger(v) ? v as number : fallback));
export const fail = (error: string, fix?: string): Reply => ({ payload: { ok: false, error, ...(fix ? { fix } : {}) }, isError: true });
export const ID = /^[\w=+/:@.!,-]+$/;
interface Address { emailAddress?: { name?: string; address?: string } }
const who = (a?: Address) => a?.emailAddress?.name || a?.emailAddress?.address || '';

const RECONNECT = 'Ask the person to choose Disconnect, then Connect next to Microsoft in Marginalia Settings → Connectors. The new sign-in asks Microsoft for this.';
const IT_NEEDED = 'This needs an administrator to approve Marginalia for Teams channels and meeting transcripts. In Settings → Connectors → Microsoft, the person can copy a request for their IT team; after IT approves, they turn on “My IT team approved this” and connect again.';

/** Null when the account may do this; otherwise the reason and the fix. */
export function needs(account: MicrosoftAccountConfig, scope: string, what: string, options: { workOnly?: boolean; itOnly?: boolean } = {}): Reply | null {
  if (options.workOnly && account.kind === 'personal') return fail(`${what} needs a work or school Microsoft account; ${account.address} is a personal account.`);
  if (hasMicrosoftScope(account, scope)) return null;
  return fail(`The Microsoft sign-in for ${account.address} does not include ${what} yet.`, options.itOnly ? IT_NEEDED : RECONNECT);
}

export async function attempt(run: () => Promise<Reply>, itOnly = false): Promise<Reply> {
  try { return await run(); }
  catch (error) {
    const message = (error as Error).message;
    return fail(message, itOnly && /did not allow/.test(message) ? IT_NEEDED : undefined);
  }
}

// ---------- Search across Microsoft 365 ----------

/** Graph allows message, event and chatMessage only on their own; file kinds combine (Search API known limitations). */
const SEARCH_KINDS: Record<string, { types: string[]; scope: string; what: string }> = {
  files: { types: ['driveItem', 'listItem'], scope: 'Sites.Read.All', what: 'SharePoint search' },
  sites: { types: ['site'], scope: 'Sites.Read.All', what: 'SharePoint search' },
  mail: { types: ['message'], scope: 'Mail.Read', what: 'mail search' },
  events: { types: ['event'], scope: 'Calendars.Read', what: 'calendar search' },
  chats: { types: ['chatMessage'], scope: 'Chat.Read', what: 'Teams chat search' },
};

interface SearchHit { hitId?: string; summary?: string; resource?: Record<string, unknown> }

export async function m365SearchTool(args: Record<string, unknown>, account = readMicrosoftAccount(), fetchImpl: Fetch = fetch): Promise<Reply> {
  if (!account) return NOT_CONNECTED;
  const query = str(args.query);
  if (!query) return fail('Give words to search for.');
  const kind = str(args.kind).toLowerCase() || 'files';
  const spec = SEARCH_KINDS[kind];
  if (!spec) return fail(`Unknown kind "${kind}".`, `Use one of: ${Object.keys(SEARCH_KINDS).join(', ')}.`);
  const blocked = needs(account, spec.scope, spec.what, { workOnly: true });
  if (blocked) return blocked;
  // Mail and events: at most 25 per page (Search API).
  const size = int(args.limit, 25, kind === 'mail' || kind === 'events' ? 25 : 200);
  const from = Number.isInteger(args.from) && (args.from as number) > 0 ? args.from as number : 0;
  return attempt(async () => {
    const body = await new GraphClient(account, fetchImpl).json<{ value?: Array<{ hitsContainers?: Array<{ hits?: SearchHit[]; total?: number; moreResultsAvailable?: boolean }> }> }>(
      '/search/query', kind === 'chats' ? { Prefer: 'include-unknown-enum-members' } : {}, 'POST',
      { requests: [{ entityTypes: spec.types, query: { queryString: query }, from, size }] },
    );
    const container = body.value?.[0]?.hitsContainers?.[0];
    const hits = (container?.hits ?? []).map((hit) => searchResult(kind, hit));
    const more = container?.moreResultsAvailable === true;
    return { payload: { ok: true, account: account.address, kind, count: hits.length, total: container?.total, complete: !more, ...(more ? { next_from: from + hits.length } : {}), results: hits,
      next: kind === 'files' ? 'Save a file with onedrive_save (id and drive_id), then read it with read_file.' : kind === 'mail' ? 'Read a message with outlook_read.' : kind === 'chats' ? 'Read the conversation with teams_messages (chat_id).' : undefined } };
  });
}

function searchResult(kind: string, hit: SearchHit): Record<string, unknown> {
  const r = hit.resource ?? {};
  const summary = str(hit.summary).replace(/<\/?c0>/g, '').replace(/<ddd\/>/g, '…');
  if (kind === 'files' || kind === 'sites') {
    const parent = (r.parentReference ?? {}) as { driveId?: string; siteId?: string };
    const modifiedBy = (r.lastModifiedBy as { user?: { displayName?: string } } | undefined)?.user?.displayName;
    return { id: r.id, drive_id: parent.driveId, name: r.name ?? r.displayName, link: r.webUrl, modified: r.lastModifiedDateTime, modified_by: modifiedBy, bytes: r.size, summary };
  }
  if (kind === 'mail') return { id: r.id, subject: r.subject, from: who(r.from as Address), date: r.receivedDateTime ?? r.sentDateTime, link: r.webLink, summary };
  if (kind === 'events') return { id: r.id, subject: r.subject, start: (r.start as { dateTime?: string } | undefined)?.dateTime, end: (r.end as { dateTime?: string } | undefined)?.dateTime, link: r.webLink, summary };
  const fromUser = (r.from as { user?: { displayName?: string } } | undefined)?.user?.displayName;
  return { id: r.id, chat_id: r.chatId, channel: (r.channelIdentity as { channelId?: string } | undefined)?.channelId, from: fromUser, date: r.createdDateTime, link: r.webUrl, summary };
}

// ---------- Teams ----------

export async function teamsChatsTool(args: Record<string, unknown>, account = readMicrosoftAccount(), fetchImpl: Fetch = fetch): Promise<Reply> {
  if (!account) return NOT_CONNECTED;
  const blocked = needs(account, 'Chat.Read', 'Teams chats', { workOnly: true });
  if (blocked) return blocked;
  return attempt(async () => {
    const body = await new GraphClient(account, fetchImpl).json<{ value: Array<Record<string, unknown>> }>(`/me/chats?$top=${int(args.limit, 25, 50)}&$expand=lastMessagePreview&$orderby=lastMessagePreview/createdDateTime desc`);
    const chats = body.value.map((c) => {
      const last = (c.lastMessagePreview ?? {}) as { createdDateTime?: string; from?: { user?: { displayName?: string } }; body?: { content?: string } };
      return { chat_id: c.id, topic: c.topic || undefined, kind: c.chatType, link: c.webUrl, last_message: last.createdDateTime, last_from: last.from?.user?.displayName, last_preview: htmlToText(str(last.body?.content)).text.slice(0, 200) };
    });
    return { payload: { ok: true, account: account.address, count: chats.length, chats, next: 'Read one with teams_messages (chat_id).' } };
  });
}

export async function teamsChannelsTool(_args: Record<string, unknown>, account = readMicrosoftAccount(), fetchImpl: Fetch = fetch): Promise<Reply> {
  if (!account) return NOT_CONNECTED;
  const blocked = needs(account, 'Channel.ReadBasic.All', 'Teams teams and channels', { workOnly: true });
  if (blocked) return blocked;
  return attempt(async () => {
    const client = new GraphClient(account, fetchImpl);
    const teams = (await client.json<{ value: Array<{ id: string; displayName?: string }> }>('/me/joinedTeams?$select=id,displayName')).value.slice(0, 30);
    const out = [];
    for (const team of teams) {
      const channels = (await client.json<{ value: Array<{ id: string; displayName?: string; webUrl?: string }> }>(`/teams/${encodeURIComponent(team.id)}/channels?$select=id,displayName,webUrl`)).value;
      out.push({ team_id: team.id, team: team.displayName, channels: channels.map((c) => ({ channel_id: c.id, name: c.displayName, link: c.webUrl })) });
    }
    return { payload: { ok: true, account: account.address, count: out.length, teams: out, next: hasMicrosoftScope(account, 'ChannelMessage.Read.All') ? 'Read a channel with teams_messages (team_id and channel_id).' : 'Channel names only: reading channel messages needs IT approval (see Settings → Connectors → Microsoft).' } };
  });
}

export async function teamsMessagesTool(args: Record<string, unknown>, account = readMicrosoftAccount(), fetchImpl: Fetch = fetch): Promise<Reply> {
  if (!account) return NOT_CONNECTED;
  const chatId = str(args.chat_id), teamId = str(args.team_id), channelId = str(args.channel_id);
  const channel = Boolean(teamId || channelId);
  if (channel ? !(teamId && channelId) : !chatId) return fail('Give chat_id (from teams_chats or m365_search), or team_id and channel_id (from teams_channels).');
  if (![chatId, teamId, channelId].filter(Boolean).every((v) => ID.test(v))) return fail('Those ids do not look like Teams ids.');
  const blocked = channel ? needs(account, 'ChannelMessage.Read.All', 'reading Teams channel messages', { workOnly: true, itOnly: true }) : needs(account, 'Chat.Read', 'Teams chats', { workOnly: true });
  if (blocked) return blocked;
  const url = channel ? `/teams/${encodeURIComponent(teamId)}/channels/${encodeURIComponent(channelId)}/messages?$top=${int(args.limit, 30, 50)}` : `/chats/${encodeURIComponent(chatId)}/messages?$top=${int(args.limit, 30, 50)}`;
  return attempt(async () => {
    const body = await new GraphClient(account, fetchImpl).json<{ value: Array<Record<string, unknown>>; '@odata.nextLink'?: string }>(url);
    const messages = body.value.filter((m) => m.messageType === 'message' || m.messageType === undefined).map((m) => ({
      id: m.id, date: m.createdDateTime, from: (m.from as { user?: { displayName?: string } } | null)?.user?.displayName,
      subject: m.subject || undefined, text: htmlToText(str((m.body as { content?: string } | undefined)?.content)).text.slice(0, 4000), link: m.webUrl,
    }));
    return { payload: { ok: true, count: messages.length, newest_first: true, complete: !body['@odata.nextLink'], messages } };
  }, channel);
}

// ---------- OneNote ----------

export async function onenotePagesTool(args: Record<string, unknown>, account = readMicrosoftAccount(), fetchImpl: Fetch = fetch): Promise<Reply> {
  if (!account) return NOT_CONNECTED;
  const blocked = needs(account, 'Notes.Read', 'OneNote');
  if (blocked) return blocked;
  const words = str(args.query).toLowerCase().split(/\s+/).filter(Boolean);
  return attempt(async () => {
    // Recent pages, matched by title and section here: OneNote's own page search is limited.
    const body = await new GraphClient(account, fetchImpl).json<{ value: Array<Record<string, unknown>> }>('/me/onenote/pages?$top=100&$orderby=lastModifiedDateTime desc&$select=id,title,lastModifiedDateTime,links&$expand=parentSection($select=displayName),parentNotebook($select=displayName)');
    const pages = body.value.map((p) => ({ id: p.id, title: str(p.title), section: (p.parentSection as { displayName?: string } | undefined)?.displayName, notebook: (p.parentNotebook as { displayName?: string } | undefined)?.displayName, modified: p.lastModifiedDateTime, link: (p.links as { oneNoteWebUrl?: { href?: string } } | undefined)?.oneNoteWebUrl?.href }))
      .filter((p) => !words.length || words.every((w) => `${p.title} ${p.section ?? ''} ${p.notebook ?? ''}`.toLowerCase().includes(w)))
      .slice(0, int(args.limit, 25, 100));
    return { payload: { ok: true, account: account.address, count: pages.length, searched: 'titles, sections and notebooks of the 100 most recently changed pages', pages, next: 'Read one with onenote_read.' } };
  });
}

export async function onenoteReadTool(args: Record<string, unknown>, account = readMicrosoftAccount(), fetchImpl: Fetch = fetch): Promise<Reply> {
  if (!account) return NOT_CONNECTED;
  const blocked = needs(account, 'Notes.Read', 'OneNote');
  if (blocked) return blocked;
  const id = str(args.id);
  if (!id || !ID.test(id)) return fail('Give the id onenote_pages returned.');
  return attempt(async () => {
    const response = await new GraphClient(account, fetchImpl).request(`/me/onenote/pages/${encodeURIComponent(id)}/content`, { Accept: 'text/html' });
    if (!response.ok) throw new Error(graphError(response.status));
    const page = htmlToText(await response.text());
    const max = int(args.max_chars, 40_000, 200_000);
    return { payload: { ok: true, id, title: page.title, text: page.text.slice(0, max), truncated: page.text.length > max } };
  });
}

// ---------- Planner and To Do ----------

export async function tasksListTool(args: Record<string, unknown>, account = readMicrosoftAccount(), fetchImpl: Fetch = fetch): Promise<Reply> {
  if (!account) return NOT_CONNECTED;
  const blocked = needs(account, 'Tasks.Read', 'Planner and To Do tasks');
  if (blocked) return blocked;
  const source = str(args.source).toLowerCase() || (account.kind === 'personal' ? 'todo' : 'both');
  if (!['planner', 'todo', 'both'].includes(source)) return fail('source is planner, todo or both.');
  if (source === 'planner' && account.kind === 'personal') return fail('Planner needs a work or school Microsoft account.');
  const includeDone = args.include_done === true;
  return attempt(async () => {
    const client = new GraphClient(account, fetchImpl);
    const tasks: Record<string, unknown>[] = [];
    const notes: string[] = [];
    if (source !== 'todo' && account.kind !== 'personal') {
      try {
        const planner = await client.json<{ value: Array<Record<string, unknown>> }>('/me/planner/tasks');
        for (const t of planner.value) {
          if (!includeDone && t.percentComplete === 100) continue;
          tasks.push({ source: 'Planner', id: t.id, title: t.title, due: t.dueDateTime, percent_complete: t.percentComplete, plan_id: t.planId, created: t.createdDateTime });
        }
      } catch (error) { notes.push(`Planner: ${(error as Error).message}`); }
    }
    if (source !== 'planner') {
      const lists = (await client.json<{ value: Array<{ id: string; displayName?: string }> }>('/me/todo/lists')).value.slice(0, 25);
      for (const list of lists) {
        const filter = includeDone ? '' : `&$filter=${encodeURIComponent("status ne 'completed'")}`;
        const items = (await client.json<{ value: Array<Record<string, unknown>> }>(`/me/todo/lists/${encodeURIComponent(list.id)}/tasks?$top=100${filter}`)).value;
        for (const t of items) tasks.push({ source: 'To Do', list: list.displayName, id: t.id, title: t.title, status: t.status, importance: t.importance, due: (t.dueDateTime as { dateTime?: string } | undefined)?.dateTime, created: t.createdDateTime });
      }
    }
    return { payload: { ok: true, account: account.address, count: tasks.length, include_done: includeDone, tasks, ...(notes.length ? { not_read: notes } : {}) } };
  });
}

// ---------- Meeting transcripts ----------

/** WebVTT to plain "Speaker: words" lines. */
export function vttToText(vtt: string): string {
  const lines: string[] = [];
  for (const block of vtt.replace(/\r/g, '').split(/\n\n+/)) {
    const rows = block.split('\n');
    const timing = rows.findIndex((row) => row.includes('-->'));
    if (timing < 0) continue;
    const text = rows.slice(timing + 1).join(' ').trim();
    const voice = text.match(/^<v ([^>]+)>([\s\S]*?)(?:<\/v>)?$/);
    const line = voice ? `${voice[1].trim()}: ${voice[2].replace(/<[^>]+>/g, '').trim()}` : text.replace(/<[^>]+>/g, '').trim();
    if (line) lines.push(line);
  }
  return lines.join('\n');
}

export async function meetingTranscriptTool(args: Record<string, unknown>, account = readMicrosoftAccount(), fetchImpl: Fetch = fetch): Promise<Reply> {
  if (!account) return NOT_CONNECTED;
  const blocked = needs(account, 'OnlineMeetingTranscript.Read.All', 'Teams meeting transcripts', { workOnly: true, itOnly: true });
  if (blocked) return blocked;
  const joinUrl = str(args.join_url);
  if (!/^https:\/\/teams\.microsoft\.com\//.test(joinUrl) && !/^https:\/\/teams\.live\.com\//.test(joinUrl)) return fail('Give the meeting’s Teams join link (outlook_calendar returns it as join_url).');
  return attempt(async () => {
    const client = new GraphClient(account, fetchImpl);
    const meetings = await client.json<{ value: Array<{ id: string; subject?: string }> }>(`/me/onlineMeetings?$filter=${encodeURIComponent(`JoinWebUrl eq '${joinUrl.replace(/'/g, "''")}'`)}`);
    const meeting = meetings.value[0];
    if (!meeting) return fail('Microsoft found no meeting with that join link that you organized or joined.');
    const transcripts = (await client.json<{ value: Array<{ id: string; createdDateTime?: string }> }>(`/me/onlineMeetings/${encodeURIComponent(meeting.id)}/transcripts`)).value;
    if (!transcripts.length) return fail('This meeting has no transcript. Transcription has to be turned on during the meeting.');
    const latest = transcripts[transcripts.length - 1];
    const response = await client.request(`${GRAPH}/me/onlineMeetings/${encodeURIComponent(meeting.id)}/transcripts/${encodeURIComponent(latest.id)}/content?$format=text/vtt`, { Accept: 'text/vtt' });
    if (!response.ok) throw new Error(graphError(response.status));
    const text = vttToText(await response.text());
    const max = int(args.max_chars, 60_000, 300_000);
    return { payload: { ok: true, meeting: meeting.subject, transcript_created: latest.createdDateTime, transcripts: transcripts.length, text: text.slice(0, max), truncated: text.length > max } };
  }, true);
}

// ---------- Tool list ----------

const ro = { readOnlyHint: true };
export const MICROSOFT_365_TOOLS = [
  {
    name: 'm365_search', annotations: ro,
    description: 'Search the connected work or school Microsoft 365 account the way Microsoft Search does: kind "files" (SharePoint, OneDrive and Teams files, the default), "sites" (SharePoint sites), "mail", "events" or "chats" (Teams chat messages). Returns ids, links, dates and a matching snippet; file results include drive_id for onedrive_save. Page with from = next_from. Read-only.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['query'], properties: {
      query: { type: 'string', description: 'Words, phrases in quotes, or KQL such as filetype:docx author:"Dana Lee".' },
      kind: { type: 'string', enum: Object.keys(SEARCH_KINDS) }, limit: { type: 'integer', description: 'Default 25; mail and events at most 25.' }, from: { type: 'integer', description: 'next_from from the previous result.' },
    } },
  },
  {
    name: 'teams_chats', annotations: ro,
    description: 'List the person’s recent Microsoft Teams chats (one-to-one, group and meeting chats), newest first, with the last message preview. Read-only.',
    inputSchema: { type: 'object', additionalProperties: false, properties: { limit: { type: 'integer', description: 'Default 25, at most 50.' } } },
  },
  {
    name: 'teams_channels', annotations: ro,
    description: 'List the Teams the person belongs to and each team’s channels, with ids for teams_messages. Read-only.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
  },
  {
    name: 'teams_messages', annotations: ro,
    description: 'Read recent messages, newest first, from one Teams chat (chat_id) or one channel (team_id and channel_id; channels need IT approval). Returns sender, time, plain text and a link. Read-only.',
    inputSchema: { type: 'object', additionalProperties: false, properties: { chat_id: { type: 'string' }, team_id: { type: 'string' }, channel_id: { type: 'string' }, limit: { type: 'integer', description: 'Default 30, at most 50.' } } },
  },
  {
    name: 'onenote_pages', annotations: ro,
    description: 'List the person’s recently changed OneNote pages, optionally matching words in the page title, section or notebook. Read-only.',
    inputSchema: { type: 'object', additionalProperties: false, properties: { query: { type: 'string' }, limit: { type: 'integer', description: 'Default 25, at most 100.' } } },
  },
  {
    name: 'onenote_read', annotations: ro,
    description: 'Read one OneNote page as plain text by the id onenote_pages returned. Read-only.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['id'], properties: { id: { type: 'string' }, max_chars: { type: 'integer' } } },
  },
  {
    name: 'tasks_list', annotations: ro,
    description: 'List the person’s Microsoft Planner tasks (work accounts) and Microsoft To Do tasks, open ones by default, with due dates. Read-only.',
    inputSchema: { type: 'object', additionalProperties: false, properties: { source: { type: 'string', enum: ['both', 'planner', 'todo'] }, include_done: { type: 'boolean' } } },
  },
  {
    name: 'meeting_transcript', annotations: ro,
    description: 'Read the transcript of a Teams meeting the person organized or attended, by its join link (outlook_calendar returns join_url). Needs IT approval and transcription turned on in the meeting. Returns "Speaker: words" lines. Read-only.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['join_url'], properties: { join_url: { type: 'string' }, max_chars: { type: 'integer' } } },
  },
];

