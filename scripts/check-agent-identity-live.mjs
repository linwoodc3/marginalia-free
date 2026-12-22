/**
 * Live check against the installed OpenCode: a scripted model drives a real
 * shared server through Marginalia's runtime, so the session tag plugin, the
 * helper subagents, the protected-files guard and the forum's independence
 * rules are exercised end to end. No provider or network: the model is a
 * local mock that follows "DO {json}" lines in its prompt.
 *
 *   node scripts/check-agent-identity-live.mjs   (needs `opencode` on PATH and a built marginalia-analysis-mcp.cjs)
 */
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import esbuild from 'esbuild';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const opencode = execFileSync(process.platform === 'win32' ? 'where' : 'which', ['opencode'], { encoding: 'utf8' }).split(/\r?\n/)[0].trim();
const work = await mkdtemp(path.join(tmpdir(), 'marginalia-identity-live-'));
const vault = path.join(work, 'vault');
const pluginDir = path.join(vault, '.obsidian', 'plugins', 'marginalia');
await mkdir(path.join(vault, 'Notes'), { recursive: true });
await mkdir(pluginDir, { recursive: true });
for (const f of ['marginalia-analysis-mcp.cjs', 'sql-wasm.wasm']) await copyFile(path.join(root, f), path.join(pluginDir, f));
await writeFile(path.join(pluginDir, 'data.json'), '{"apiKey":"sk-live-secret"}');
await writeFile(path.join(vault, 'Notes', 'src.md'), 'Oil rose 4% in the third quarter.\n');

// ---- the scripted model ----
const log = [];
const textOf = (m) => (typeof m.content === 'string' ? m.content : Array.isArray(m.content) ? m.content.map((p) => p.text ?? '').join('') : '');
function decide(messages) {
  const lastUser = messages.map((m, i) => [m, i]).filter(([m]) => m.role === 'user').at(-1);
  if (!lastUser) return { text: 'ok' };
  const directives = [...textOf(lastUser[0]).matchAll(/^DO (\{.*\})$/gm)].map((m) => m[1]);
  const after = messages.slice(lastUser[1] + 1);
  const done = after.filter((m) => m.role === 'assistant' && m.tool_calls?.length).length;
  for (const m of after.filter((x) => x.role === 'tool')) log.push(textOf(m).slice(0, 8000));
  if (done >= directives.length) return { text: `finished ${done}` };
  // $POST: the claim id from an earlier forum_post result anywhere in this conversation.
  const all = messages.map(textOf).join('\n');
  const post = all.match(/"id":"(p-[0-9a-f]+)"/)?.[1] ?? 'missing';
  const call = JSON.parse(directives[done].replaceAll('$POST', post));
  return { call };
}
const mock = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const request = JSON.parse(body || '{}');
    // Title and summary requests carry no tools; answer them plainly.
    const step = request.tools?.length ? decide(request.messages ?? []) : { text: 'Title' };
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const chunk = (delta, finish = null) => res.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 0, model: 'm', choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
    if (step.call) {
      chunk({ role: 'assistant', tool_calls: [{ index: 0, id: `call_${Math.random().toString(16).slice(2, 10)}`, type: 'function', function: { name: step.call.name, arguments: JSON.stringify(step.call.arguments) } }] });
      chunk({}, 'tool_calls');
    } else {
      chunk({ role: 'assistant', content: step.text });
      chunk({}, 'stop');
    }
    res.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 0, model: 'm', choices: [], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } })}\n\n`);
    res.end('data: [DONE]\n\n');
  });
});
await new Promise((r) => mock.listen(0, '127.0.0.1', r));
const port = mock.address().port;

// ---- Marginalia's runtime, unchanged ----
const bundle = path.join(work, 'runtime.cjs');
await esbuild.build({ entryPoints: [path.join(root, 'src/agent/openCodeRuntime.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundle, logLevel: 'silent' });
const { OpenCodeRuntime } = createRequire(import.meta.url)(bundle);
const runtime = new OpenCodeRuntime(() => opencode, () => false, () => 'persistentServer');
const events = [];
const config = {
  marginaliaSessionId: 'identity-live', provider: { id: 'mock', displayName: 'Mock', baseUrl: `http://127.0.0.1:${port}/v1`, apiKey: 'x', models: ['m'] }, model: 'm',
  permissionProfile: 'vault', vaultPath: vault, sessionDir: path.join(work, 'sessions'), vaultOnlyTempFiles: true, keepOriginals: true, organizeFiles: false,
  analysisMcpServerPath: path.join(pluginDir, 'marginalia-analysis-mcp.cjs'),
};
const turn = async (prompt) => {
  const before = events.filter((e) => e.type === 'sessionEnded').length;
  await runtime.send('identity-live', prompt);
  const deadline = Date.now() + 120_000;
  while (events.filter((e) => e.type === 'sessionEnded').length === before && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
};
const DO = (name, args) => `DO ${JSON.stringify({ name, arguments: args })}`;
const helper = (description, lines) => DO('task', { description, subagent_type: 'marginalia-vault-helper', prompt: lines.join('\n') });
const check = (author) => ({ post: '$POST', ref: 'Notes/src.md', author, verdict: 'supports', quote: 'Oil rose 4%' });

try {
  await runtime.start(config, (e) => events.push(e));
  await turn([
    'Run the identity check.',
    DO('marginalia_forum_post', { topic: 'Identity live', kind: 'finding', title: 'Oil rose 4%', author: 'advocate', body: 'Oil rose 4% in Q3.', refs: ['Notes/src.md'], actor: 'forged' }),
    DO('marginalia_forum_check_source', check('skeptic')),
    helper('Check the oil source', [
      DO('marginalia_forum_check_source', check('skeptic')),
      DO('marginalia_forum_check_source', check('judge')),
      DO('write', { filePath: '.obsidian/plugins/evil/main.js', content: 'module.exports = {}' }),
      DO('read', { filePath: '.obsidian/plugins/marginalia/data.json' }),
      DO('marginalia_search_text', { path: '.', pattern: 'sk-live-secret', literal: true }),
    ]),
    helper('Second independent check', [DO('marginalia_forum_check_source', check('judge'))]),
    DO('marginalia_forum_read', { topic: 'Identity live', sourceStatus: true }),
  ].join('\n'));

  const results = log.join('\n---\n');
  const has = (re, what) => assert.match(results, re, `${what}\n\n${results.slice(0, 4000)}`);
  has(/Your agent session wrote this claim/, 'the main session cannot check its own claim under another name');
  has(/already checked this ref as \\?"skeptic\\?"/, 'one helper session counts once');
  has(/Obsidian's settings folder/, 'the guard stops a write into .obsidian/plugins');
  has(/holds Marginalia's own settings/, 'the guard stops reading data.json');
  assert.equal(results.includes('sk-live-secret"'), false, 'search never returns the key');
  has(/"status":"verified"/, 'two helper sessions verify the claim');
  has(/each in its own agent session/, 'verified by sessions');
  assert.equal(existsSync(path.join(vault, '.obsidian', 'plugins', 'evil', 'main.js')), false);
  console.log('PASS: helper sessions are told apart, self-checks refused, protected files guarded, claim verified by two sessions.');
} finally {
  runtime.stopAllNow();
  await runtime.disposeAll().catch(() => {});
  mock.close();
  if (process.env.KEEP !== '1') await rm(work, { recursive: true, force: true });
  else console.log('kept', work);
}
