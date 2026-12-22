// Seen live on Windows 2026-12-08: Codex failed with "spawn ENAMETOOLONG" because Marginalia's
// instructions (tens of thousands of characters) rode on the command line as developer_instructions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const runtime = readFileSync('src/agent/subscriptionRuntime.ts', 'utf8');
const appServer = readFileSync('src/agent/codexAppServer.ts', 'utf8');

test('Codex instructions never go on the command line', () => {
  assert.doesNotMatch(runtime, /developer_instructions=/);
  assert.doesNotMatch(runtime, /'-c',\s*`[^`]*\$\{JSON\.stringify\(instructions\)\}/);
});

test('Codex instructions go in both thread/start and thread/resume', () => {
  assert.match(appServer, /developerInstructions:input\.instructions/);
  assert.match(appServer, /input\.threadId\?'thread\/resume':'thread\/start'/);
});

test('Windows command lines are checked before Codex starts, with a plain message', () => {
  assert.match(appServer, /process\.platform === 'win32' && commandLineLength\(input\.executable, input\.args\) > WINDOWS_COMMAND_LINE_LIMIT/);
  assert.match(appServer, /more than Windows allows on one command line/);
});

// Seen on Windows 2026-12-18 (Codex 0.174), Vault access: "failed to load AGENTS.md instructions ...
// windows unelevated restricted-token sandbox cannot enforce split filesystem read restrictions".
// Codex reads project AGENTS.md through its sandbox and fails the chat on any sandbox error.
test('Codex never loads project AGENTS.md, so no sandbox step runs at chat start', () => {
  assert.match(runtime, /'-c', 'project_doc_max_bytes=0'/);
  assert.doesNotMatch(runtime, /windows\.sandbox="elevated"/, 'no admin prompt is needed');
});

test('the error report opens in the preview pane beside the chat, not a full-window tab', () => {
  const view = readFileSync('src/view.ts', 'utf8');
  const body = view.slice(view.indexOf('async saveErrorReport()'), view.indexOf('private turnAnalyticsDims()'));
  assert.doesNotMatch(body, /getLeaf\(/);
  assert.match(body, /openResolvedFilesystemPath\(/);
});
