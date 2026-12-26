import assert from 'node:assert/strict';
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import { FREE_SOURCE } from './helpers/edition.mjs';

// Suite skills name capabilities (email-search, calendar-read, …); this binds them to Marginalia's tools.
const bundlePath = path.resolve('.workCapabilities.test.cjs');
await esbuild.build({
  stdin: { contents: "export * from './src/agent/workCapabilities'; export { MICROSOFT_TOOLS } from './src/agent/microsoftGraph'; export { MICROSOFT_365_TOOLS } from './src/agent/microsoft365'; export { MAIL_TOOLS } from './src/agent/mailImap'; export { SCHOLARLY_TOOLS } from './src/agent/scholarlySearch'; export { WEB_SEARCH_TOOL, WEB_FETCH_TOOL } from './src/agent/webTools';", resolveDir: path.resolve('.'), loader: 'ts' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath, external: ['obsidian', 'electron'],
});
const w = createRequire(import.meta.url)(bundlePath);
test.after(() => rm(bundlePath, { force: true }));

const none = { microsoft: null, mail: false, connectors: [], webSearch: false, learningEnabled: true };
const line = (text, id) => text.split('\n').find((l) => l.startsWith(`- ${id},`)) ?? '';

test('guard: every connector tool has a line in the binding', () => {
  const tools = [...w.MICROSOFT_TOOLS, ...w.MICROSOFT_365_TOOLS, ...w.MAIL_TOOLS, ...w.SCHOLARLY_TOOLS, w.WEB_SEARCH_TOOL, w.WEB_FETCH_TOOL].map((t) => t.name);
  const bound = new Set(w.boundToolNames());
  assert.deepEqual(tools.filter((n) => !bound.has(n)), []);
});

test('guard: every bound tool name is a real tool', async () => {
  const sources = await Promise.all(['analysisMcpServer', 'microsoftGraph', 'microsoft365', 'mailImap', 'scholarlySearch', 'webTools', 'aboutMe', 'forumTools', 'agentForum'].map((f) => readFile(`src/agent/${f}.ts`, 'utf8').catch(() => '')));
  const all = sources.join('\n');
  // The Free source leaves out the Outlook write tools (Pro feature connector_actions), though the binding still names them.
  const paidOnly = FREE_SOURCE ? ['outlook_draft', 'outlook_hold'] : [];
  const missing = w.boundToolNames().filter((n) => !paidOnly.includes(n) && !all.includes(`'${n}'`) && !all.includes(`"${n}"`));
  assert.deepEqual(missing, []);
});

test('every capability in the suite contract is bound', async () => {
  const ids = new Set(w.WORK_CAPABILITIES.map((c) => c.id));
  for (const id of ['email-search', 'thread-read', 'draft-write', 'calendar-read', 'calendar-write', 'directory-read', 'notes-read', 'file-read', 'data-query', 'corpus-search', 'web-search', 'work-state-store', 'agent-forum']) assert.ok(ids.has(id), id);
});

test('nothing connected: vault tools ready, connector sources say where to connect', () => {
  const text = w.workCapabilityGuidance(none);
  assert.match(line(text, 'email-search'), /marginalia_outlook_search[^;]*: not connected \(Settings → Connect your accounts → Microsoft\)/);
  assert.match(line(text, 'file-read'), /marginalia_read_file[^;]*: ready/);
  assert.match(line(text, 'profile-store'), /about_me_save[^;]*: ready/);
  assert.doesNotMatch(text, /gmail connector tools: ready/);
});

test('learning off leaves memory review available but does not offer saving', () => {
  const text = w.workCapabilityGuidance({ ...none, learningEnabled: false });
  assert.match(line(text, 'profile-store'), /marginalia_about_me_read, marginalia_about_me_forget[^;]*: ready/);
  assert.match(line(text, 'profile-store'), /marginalia_about_me_save[^;]*: not connected/);
  assert.match(text, /ready.*configured.*not that a service accepted its sign-in/);
});

test('work account: mail, Teams chats, files ready; channels wait for IT', () => {
  const text = w.workCapabilityGuidance({ ...none, microsoft: 'work' });
  assert.match(line(text, 'email-search'), /marginalia_m365_search \(kind mail\)[^;]*: ready/);
  assert.match(line(text, 'draft-write'), /marginalia_outlook_draft[^;]*: ready/);
  assert.match(line(text, 'chat-read'), /teams_chats[^;]*: ready/);
  assert.match(line(text, 'chat-read'), /teams_channels[^;]*: not connected \([^)]*Turn on\)/);
  assert.match(line(text, 'meeting-transcript'), /not connected/);
  const it = w.workCapabilityGuidance({ ...none, microsoft: 'work', microsoftItApproved: true });
  assert.match(line(it, 'meeting-transcript'), /: ready/);
});

test('personal and older Microsoft accounts get only what they allow', () => {
  const personal = w.workCapabilityGuidance({ ...none, microsoft: 'personal' });
  assert.match(line(personal, 'draft-write'), /outlook_draft[^;]*: ready/);
  assert.match(line(personal, 'chat-read'), /teams_chats[^;]*: not connected/);
  const legacy = w.workCapabilityGuidance({ ...none, microsoft: 'legacy' });
  assert.match(line(legacy, 'email-search'), /marginalia_outlook_search[^;]*: ready/);
  assert.match(line(legacy, 'draft-write'), /outlook_draft[^;]*: not connected \([^)]*connect again/);
});

test('Google connectors and app-password mail count when present', () => {
  const text = w.workCapabilityGuidance({ ...none, mail: true, connectors: ['gmail', 'google-calendar', 'google-drive'], webSearch: true });
  assert.match(line(text, 'email-search'), /gmail connector tools: ready/);
  assert.match(line(text, 'email-search'), /mail_search[^;]*: ready/);
  assert.match(line(text, 'calendar-read'), /google-calendar connector tools: ready/);
  assert.match(line(text, 'file-read'), /google-drive connector tools: ready/);
  assert.match(line(text, 'web-search'), /marginalia_web_search: ready/);
});

test('notes never use the separator between sources', () => {
  for (const c of w.WORK_CAPABILITIES) for (const s of c.sources) assert.ok(!`${s.tools} ${s.note ?? ''}`.includes(';'), `${c.id}: ${s.tools}`);
});
