/**
 * Live check of the discovery loop against the installed OpenCode: a
 * scripted model drives a real shared server through Marginalia's runtime.
 * Separate helper sessions post first answers (baselines), a discoverer
 * raises a hypothesis, an investigator tests it, two checkers re-read the
 * source, a judge closes the round, and the research status must report the
 * finding as new, with its lineage. This proves the plumbing and the rules,
 * not a model's judgment: the mock follows "DO {json}" lines.
 *
 *   node scripts/check-discovery-live.mjs   (needs `opencode` on PATH and a built marginalia-analysis-mcp.cjs)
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
const work = await mkdtemp(path.join(tmpdir(), 'marginalia-discovery-live-'));
const vault = path.join(work, 'vault');
const pluginDir = path.join(vault, '.obsidian', 'plugins', 'marginalia');
await mkdir(path.join(vault, 'Notes'), { recursive: true });
await mkdir(pluginDir, { recursive: true });
for (const f of ['marginalia-analysis-mcp.cjs', 'sql-wasm.wasm']) await copyFile(path.join(root, f), path.join(pluginDir, f));
await writeFile(path.join(pluginDir, 'data.json'), '{"apiKey":"sk-live-secret"}');
await writeFile(path.join(vault, 'Notes', 'leads.csv'), 'region,change\nNorth,+12%\nSouth,+11%\nRiverbend,-30%\nEast,+13%\n');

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
  // A helper's final answer carries its last tool result, so the main agent sees the ids it posted.
  if (done >= directives.length) return { text: `finished ${done}: ${after.filter((m) => m.role === 'tool').map(textOf).at(-1)?.slice(0, 1500) ?? ''}` };
  // $HYP, $FINDING: the latest post of that kind seen anywhere in this conversation.
  const all = messages.map(textOf).join('\n').replace(/\\"/g, '"');
  const latest = {};
  for (const m of all.matchAll(/"id":"(p-[0-9a-f]+)","topic":"[^"]+","kind":"(\w+)"/g)) latest[m[2]] = m[1];
  const call = JSON.parse(directives[done].replaceAll('$HYP', latest.hypothesis ?? 'missing').replaceAll('$FINDING', latest.finding ?? 'missing'));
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
  marginaliaSessionId: 'discovery-live', provider: { id: 'mock', displayName: 'Mock', baseUrl: `http://127.0.0.1:${port}/v1`, apiKey: 'x', models: ['m'] }, model: 'm',
  permissionProfile: 'vault', vaultPath: vault, sessionDir: path.join(work, 'sessions'), vaultOnlyTempFiles: true, keepOriginals: true, organizeFiles: false,
  analysisMcpServerPath: path.join(pluginDir, 'marginalia-analysis-mcp.cjs'),
};
const turn = async (prompt) => {
  const before = events.filter((e) => e.type === 'sessionEnded').length;
  await runtime.send('discovery-live', prompt);
  const deadline = Date.now() + 120_000;
  while (events.filter((e) => e.type === 'sessionEnded').length === before && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
};
const DO = (name, args) => `DO ${JSON.stringify({ name, arguments: args })}`;
const helper = (description, lines) => DO('task', { description, subagent_type: 'marginalia-vault-helper', prompt: lines.join('\n') });

const JOB = 'Leads study';
const post = (args) => DO('marginalia_forum_post', { topic: JOB, ...args });
const check = (author) => DO('marginalia_forum_check_source', { post: '$FINDING', ref: 'Notes/leads.csv', author, verdict: 'supports', quote: 'Riverbend,-30%' });
try {
  await runtime.start(config, (e) => events.push(e));
  // Each step is its own helper session, run one after another so later prompts can name earlier posts.
  const steps = [
    helper('First answer A', [post({ kind: 'baseline', title: 'First answer: leads grew', author: 'reader-a', body: 'Leads grew about 12% in every region.' })]),
    helper('First answer B', [post({ kind: 'baseline', title: 'First answer: steady growth', author: 'reader-b', body: 'Steady growth across regions, around 12%.' })]),
    helper('Discover', [post({ kind: 'hypothesis', title: 'One region may not follow the trend', author: 'discoverer', body: 'Both first answers say every region grew; the CSV has a fourth row worth checking.' })]),
    helper('Investigate', [post({ kind: 'finding', title: 'Riverbend fell 30%', author: 'investigator', body: 'Riverbend leads fell 30% while the other regions grew.', refs: ['Notes/leads.csv'], replyTo: '$HYP', relation: 'tests' })]),
    helper('Check 1', [check('checker-1')]),
    helper('Check 2', [check('checker-2')]),
    helper('Judge', [post({ kind: 'judgment', title: 'Round 1: supported', author: 'judge', body: 'The CSV row shows it; worth asking why.', replyTo: '$HYP', relation: 'supports' })]),
    DO('marginalia_forum_read', { topic: JOB, research: true }),
    DO('marginalia_forum_read', { lineage: '$FINDING' }),
  ];
  await turn(['Run the discovery check.', ...steps].join('\n'));

  if (process.env.DEBUG) console.log(log.slice(0, 6).join("\n=====\n"));
  const results = log.join('\n---\n');
  const has = (re, what) => assert.match(results, re, `${what}\n\n${results.slice(-5000)}`);
  has(/"newFindings":\[\{"post":"p-[0-9a-f]+","title":"Riverbend fell 30%"/, 'the research status reports the finding as new');
  has(/"next":"continue"/, 'round 1 found new evidence, so the rule says continue');
  has(/"newEvidenceByRound":\[1\]/, 'one new piece of evidence in round 1');
  has(/"baselines":\{"count":2,"sessions":2/, 'two first answers from two sessions');
  has(/"ancestors":\[\{"id":"p-[0-9a-f]+","kind":"hypothesis"/, 'lineage shows the hypothesis it grew from');
  console.log('PASS: first answers from separate sessions, a hypothesis, a verified finding no first answer had, a judged round, next = continue, and its lineage.');
} finally {
  runtime.stopAllNow();
  await runtime.disposeAll().catch(() => {});
  mock.close();
  if (process.env.KEEP !== '1') await rm(work, { recursive: true, force: true });
  else console.log('kept', work);
}
