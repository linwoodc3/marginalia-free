/**
 * The knowledge-work suite's skills name what they need (capability-contract.md: email-search,
 * calendar-read, draft-write, notes-read, …), never a tool. This is Marginalia's binding: which of
 * its tools answer each capability, which are connected in this conversation, and where to connect
 * the rest. Every core task (catch-up, morning roll-up, meeting prep and close, obligations,
 * correspondence, plan my day, end of day, brag sheet, research) resolves its sources here.
 *
 * test/workCapabilities.test.mjs fails when a connector tool exists without a line here.
 */

export interface WorkSources {
  /** The connected Microsoft account: work or school, personal, connected before 2026-12-06 (read-only), or none. */
  microsoft: 'work' | 'personal' | 'legacy' | null;
  /** Teams channels and meeting transcripts approved by IT. */
  microsoftItApproved?: boolean;
  /** Mailboxes added with an app password. */
  mail: boolean;
  /** Connector (MCP server) names in this conversation, such as gmail, google-calendar, google-drive, notion. */
  connectors: string[];
  webSearch: boolean;
  learningEnabled: boolean;
}

interface Source { tools: string; note?: string; ready: (s: WorkSources) => boolean; connect?: string }
interface Capability { id: string; what: string; sources: Source[]; otherwise: string }

const ms = (s: WorkSources) => s.microsoft !== null;
const msNew = (s: WorkSources) => s.microsoft === 'work' || s.microsoft === 'personal';
const msWork = (s: WorkSources) => s.microsoft === 'work';
const has = (...names: string[]) => (s: WorkSources) => names.some((n) => s.connectors.includes(n));
const CONNECT = 'Settings → Connect your accounts';
const MS_AGAIN = `${CONNECT} → Microsoft (connect again to add this)`;

export const WORK_CAPABILITIES: Capability[] = [
  { id: 'schedule-job', what: 'set a recurring Marginalia request', otherwise: 'open Scheduled jobs from the chat menu', sources: [
    { tools: 'marginalia_schedule_draft', note: 'returns a review link. The person saves the computer schedule and can test it with Run now', ready: () => true },
  ] },
  { id: 'email-search', what: 'find email', otherwise: 'saved .eml/.msg files or a mail folder the person points to (email-scan helper)', sources: [
    { tools: 'marginalia_outlook_search', note: 'date range and folder, follow next_page until complete', ready: ms, connect: `${CONNECT} → Microsoft` },
    { tools: 'marginalia_m365_search (kind mail)', note: 'Microsoft Search across the mailbox', ready: msWork, connect: `${CONNECT} → Microsoft → Work or school` },
    { tools: 'gmail connector tools', ready: has('gmail'), connect: `${CONNECT} → Google` },
    { tools: 'marginalia_mail_accounts, marginalia_mail_search', note: 'mailboxes with an app password', ready: (s) => s.mail, connect: `${CONNECT} → Other email` },
  ] },
  { id: 'thread-read', what: 'read a whole message or thread', otherwise: 'the email-read helper on a saved file', sources: [
    { tools: 'marginalia_outlook_read', ready: ms },
    { tools: 'gmail connector tools', ready: has('gmail') },
    { tools: 'marginalia_mail_read', ready: (s) => s.mail },
  ] },
  { id: 'draft-write', what: 'prepare a reply or message for the person to send', otherwise: 'an email draft page the person opens in their mail app (never sent for them)', sources: [
    { tools: 'marginalia_outlook_draft', note: 'saved in Outlook Drafts, never sent, reply_to_id for replies', ready: msNew, connect: MS_AGAIN },
  ] },
  { id: 'calendar-read', what: 'see meetings and free time', otherwise: 'an .ics file the person provides', sources: [
    { tools: 'marginalia_outlook_calendar', note: 'join_url opens transcripts', ready: ms, connect: `${CONNECT} → Microsoft` },
    { tools: 'marginalia_m365_search (kind events)', ready: msWork },
    { tools: 'google-calendar connector tools', ready: has('google-calendar'), connect: `${CONNECT} → Google` },
  ] },
  { id: 'calendar-write', what: 'hold time on the person’s own calendar', otherwise: 'suggest times in the chat', sources: [
    { tools: 'marginalia_outlook_hold', note: 'own calendar only, no attendees, nobody invited', ready: msNew, connect: MS_AGAIN },
    { tools: 'google-calendar connector event tools', note: 'without attendees unless the person asks to invite', ready: has('google-calendar') },
  ] },
  { id: 'file-read', what: 'find and read documents', otherwise: 'files in the vault or folders the person approves', sources: [
    { tools: 'marginalia_find_files, marginalia_search_text, marginalia_read_file, marginalia_list_folder', note: 'the vault and approved folders, reads Word, Excel, PowerPoint, PDF and more', ready: () => true },
    { tools: 'marginalia_m365_search (kind files or sites), then marginalia_onedrive_save with id and drive_id', note: 'SharePoint, OneDrive and Teams files', ready: msWork, connect: `${CONNECT} → Microsoft → Work or school` },
    { tools: 'marginalia_onedrive_search, marginalia_onedrive_save', note: 'OneDrive', ready: ms },
    { tools: 'google-drive connector tools', ready: has('google-drive'), connect: `${CONNECT} → Google` },
    { tools: 'dropbox connector tools', ready: has('dropbox') },
  ] },
  { id: 'chat-read', what: 'read team conversations', otherwise: 'exported chat files the person provides', sources: [
    { tools: 'marginalia_teams_chats, marginalia_teams_messages (chat_id)', ready: msWork, connect: `${CONNECT} → Microsoft → Work or school` },
    { tools: 'marginalia_teams_channels, marginalia_teams_messages (team_id and channel_id)', note: 'channel messages need IT approval', ready: (s) => msWork(s) && s.microsoftItApproved === true, connect: `${CONNECT} → Microsoft → Teams channels and meeting transcripts → Turn on` },
    { tools: 'marginalia_m365_search (kind chats)', ready: msWork },
    { tools: 'slack connector tools', ready: has('slack') },
  ] },
  { id: 'meeting-transcript', what: 'read what was said in a meeting', otherwise: 'a saved transcript or notes file', sources: [
    { tools: 'marginalia_meeting_transcript (join_url from marginalia_outlook_calendar)', note: 'needs IT approval and transcription on in the meeting', ready: (s) => msWork(s) && s.microsoftItApproved === true, connect: `${CONNECT} → Microsoft → Teams channels and meeting transcripts → Turn on` },
  ] },
  { id: 'directory-read', what: 'look up who someone is: name, address, role, team', otherwise: 'ask the person; never guess an address', sources: [
    { tools: 'marginalia_read_file, marginalia_search_text', note: 'the team list note and People/ notes in the vault', ready: () => true },
    { tools: 'marginalia_outlook_search, marginalia_outlook_calendar', note: 'names and addresses on messages and meetings, no Microsoft directory search', ready: ms },
    { tools: 'gmail connector tools', note: 'names and addresses on messages', ready: has('gmail') },
  ] },
  { id: 'notes-read', what: 'read the person’s notes', otherwise: 'notes in the vault', sources: [
    { tools: 'marginalia_search_text, marginalia_read_file', note: 'this Obsidian vault', ready: () => true },
    { tools: 'marginalia_onenote_pages, marginalia_onenote_read', ready: msNew, connect: MS_AGAIN },
    { tools: 'notion connector tools', ready: has('notion') },
    { tools: 'atlassian connector tools (Confluence)', ready: has('atlassian') },
  ] },
  { id: 'task-read', what: 'see assigned tasks and their status', otherwise: 'the person’s list (marginalia_update_my_list) and the work-state store', sources: [
    { tools: 'marginalia_tasks_list', note: 'Planner (work accounts) and To Do', ready: msNew, connect: MS_AGAIN },
    { tools: 'atlassian, linear, monday, clickup, todoist or airtable connector tools', ready: has('atlassian', 'linear', 'monday', 'clickup', 'todoist', 'airtable') },
  ] },
  { id: 'corpus-search', what: 'search across everything the person has', otherwise: 'search the vault', sources: [
    { tools: 'marginalia_search_text, marginalia_find_files', ready: () => true },
    { tools: 'marginalia_m365_search', note: 'files, sites, mail, events and chats, one kind per call', ready: msWork },
  ] },
  { id: 'web-search', what: 'research outside sources', otherwise: 'scholarly and legal search, or ask the person for links', sources: [
    { tools: 'marginalia_web_search', ready: (s) => s.webSearch, connect: 'Settings → Network and web search' },
    { tools: 'marginalia_web_fetch', note: 'read a page by address', ready: () => true },
    { tools: 'marginalia_scholar_search, marginalia_scholar_lookup, marginalia_legal_search, marginalia_web_archive (saved copies of pages by date)', ready: () => true },
  ] },
  { id: 'data-query', what: 'query tables and databases', otherwise: '', sources: [
    { tools: 'marginalia_query_database, marginalia_describe_data, marginalia_analyze_data', ready: () => true },
  ] },
  { id: 'profile-store', what: 'remember facts about the person and how they work', otherwise: '', sources: [
    { tools: 'marginalia_about_me_read, marginalia_about_me_forget', note: 'review or remove saved facts', ready: () => true },
    { tools: 'marginalia_about_me_save', note: 'save a lasting work fact only when learning is on', ready: (s) => s.learningEnabled, connect: 'Settings → How I work → Learn from how I work' },
    { tools: 'marginalia_work_habits', ready: (s) => s.learningEnabled },
  ] },
  { id: 'work-state-store', what: 'keep obligations and records across conversations', otherwise: '', sources: [
    { tools: 'marginalia_update_my_list', note: 'the person’s list, plus SQLite files in the vault (Marginalia/Work state)', ready: () => true },
  ] },
  { id: 'agent-forum', what: 'coordinate with other agents', otherwise: '', sources: [
    { tools: 'marginalia_forum_read, marginalia_forum_post, marginalia_forum_check_source, marginalia_forum_update', ready: () => true },
  ] },
];

/** The binding for this conversation, for the agent's instructions. */
export function workCapabilityGuidance(sources: WorkSources): string {
  const lines = [
    'Work sources (capability → Marginalia tools). Suite skills name capabilities such as email-search or calendar-read; use these tools for them. "ready" means configured for this conversation, not that a service accepted its sign-in. Check that the tool is available and works before claiming a source was checked. For a missing one, say where to connect it in one line, then continue with what is available.',
  ];
  for (const capability of WORK_CAPABILITIES) {
    const parts = capability.sources.map((source) => {
      const ready = source.ready(sources);
      return `${source.tools}${source.note ? ` (${source.note})` : ''}: ${ready ? 'ready' : `not connected${source.connect ? ` (${source.connect})` : ''}`}`;
    });
    lines.push(`- ${capability.id}, ${capability.what}: ${parts.join('; ')}${capability.otherwise ? `. Otherwise: ${capability.otherwise}` : ''}.`);
  }
  return lines.join('\n');
}

/** Every tool name the binding mentions, for the guard test. */
export function boundToolNames(): string[] {
  return [...new Set(WORK_CAPABILITIES.flatMap((c) => c.sources.flatMap((s) => [...s.tools.matchAll(/marginalia_([a-z0-9_]+)/g)].map((m) => m[1]))))];
}
