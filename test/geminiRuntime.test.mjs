import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-gemini-test-'));
const bundle = path.join(dir, 'gemini.cjs');
await esbuild.build({ stdin: { contents: "export { AcpProcess, GeminiRuntime, geminiAcpPolicy } from './src/agent/geminiRuntime';", resolveDir: process.cwd() }, bundle: true, platform: 'node', format: 'cjs', outfile: bundle });
const { AcpProcess, GeminiRuntime, geminiAcpPolicy } = createRequire(import.meta.url)(bundle);
test.after(async () => rm(dir, { recursive: true, force: true }));

test('Gemini policy denies native tools and allows only named Marginalia bridge servers', () => {
  const policy = geminiAcpPolicy(['marginalia', 'marginalia_host']);
  assert.match(policy, /toolName = "\*"\ndecision = "deny"/);
  assert.match(policy, /mcpName = "marginalia_host"\ndecision = "allow"/);
  assert.equal(policy.includes('mcpName = "untrusted"'), false);
});

test('native ACP approval requests are denied and never become Marginalia approval cards', () => {
  const events = [], replies = [];
  const runtime = new GeminiRuntime(() => ({ path: '', model: 'default' }));
  runtime.acceptPermission({ emit: e => events.push(e), process: { reply: (...args) => replies.push(args) } }, 41, { toolCall: { title: 'Run shell command' } });
  assert.deepEqual(events, []);
  assert.deepEqual(replies, [[41, { outcome: { outcome: 'cancelled' } }]]);
});

test('session replay stays out of the new turn and bridge tool names reach the check', () => {
  const events = [];
  const runtime = new GeminiRuntime(() => ({ path: '', model: 'default' }));
  const live = { emit: e => events.push(e), replaying: true, observedTools: ['marginalia_analysis_runtime_info'] };
  runtime.acceptUpdate(live, { update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'old answer' } } });
  assert.deepEqual(events, []);
  live.replaying = false;
  runtime.acceptUpdate(live, { update: { sessionUpdate: 'tool_call_update', toolCallId: 'tool-1', title: 'Runtime information', status: 'completed' } });
  assert.equal(events[0].toolName, 'marginalia_analysis_runtime_info');
});

test('ACP process handles request replies, updates and permission responses', async () => {
  const fixture = path.join(dir, 'fake-acp.cjs');
  await writeFile(fixture, `let buffer='';process.stdin.setEncoding('utf8');process.stdin.on('data',chunk=>{buffer+=chunk;for(;;){const end=buffer.indexOf('\\n');if(end<0)break;const line=buffer.slice(0,end);buffer=buffer.slice(end+1);const m=JSON.parse(line);if(m.method==='initialize'){process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{protocolVersion:1}})+'\\n');process.stdout.write(JSON.stringify({jsonrpc:'2.0',method:'session/update',params:{sessionId:'s',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'hello'}}}})+'\\n');process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:91,method:'session/request_permission',params:{toolCall:{title:'Write file'},options:[{kind:'allow_once',optionId:'once'}]}})+'\\n');}else if(m.id===91){process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:2,result:m.result})+'\\n');}}});`);
  const updates = [];
  let process;
  process = new AcpProcess(globalThis.process.execPath, [fixture], dir, globalThis.process.env, params => updates.push(params), (id, params) => {
    assert.equal(params.toolCall.title, 'Write file');
    process.reply(id, { outcome: { outcome: 'selected', optionId: 'once' } });
  });
  try {
    assert.equal((await process.request('initialize', {})).protocolVersion, 1);
    assert.deepEqual((await process.request('next', {})).outcome, { outcome: 'selected', optionId: 'once' });
    assert.equal(updates[0].update.content.text, 'hello');
  } finally { await process.close(); }
});
