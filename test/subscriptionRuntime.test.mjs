import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { exec } from 'node:child_process';
import { scriptProgramsSkip } from './helpers/scriptPrograms.mjs';
import esbuild from 'esbuild';
import { executableFixture } from './helpers/executableFixture.mjs';
import { existsSync } from 'node:fs';
const root = await mkdtemp(path.join(tmpdir(), 'subscription-runtime-'));
const bundle = path.join(root, 'runtime.cjs');
await esbuild.build({ stdin: { contents: "export * from './src/agent/subscriptionRuntime'; export * from './src/agent/claudeGuard'; export * from './src/agent/runtimeRouter'; export * from './src/services/modelRegistry';", resolveDir: process.cwd() }, bundle: true, platform: 'node', format: 'cjs', outfile: bundle });
const { SubscriptionRuntime, SubscriptionEvents, createClaudeGuard, claudeToolRefusal, subscriptionEnvironment, subscriptionSignedIn, codexPermissionArgs, RuntimeRouter, ModelRegistry, codexTooOld, detectSubscriptionRuntime, MIN_CODEX_VERSION } = createRequire(import.meta.url)(bundle);
test.after(async () => { await rm(root, { recursive: true, force: true }); });
const config = vaultPath => ({ marginaliaSessionId: 'test', provider: { id: 'fake', apiKey: 'NEVER_FORWARD', baseUrl: '', models: [] }, model: 'default', vaultPath, sessionDir: path.join(vaultPath, '.obsidian', 'runtime'), permissionProfile: 'askFirst', keepOriginals: true, organizeFiles: false, vaultOnlyTempFiles: true });

test('first-run CLI choice requires sign-in and prefers a ChatGPT plan for Codex', { skip: scriptProgramsSkip }, async () => {
  const cli = path.join(root, 'login-status');
  const setOutput = async (text, status = 0) => {
    await writeFile(cli, `#\u0021/bin/sh\nprintf '%s\\n' '${text}'\nexit ${status}\n`);
    await chmod(cli, 0o755);
  };
  await setOutput('Logged in using ChatGPT');
  assert.equal(await subscriptionSignedIn('codex', cli), true);
  await setOutput('Logged in using an API key');
  assert.equal(await subscriptionSignedIn('codex', cli), false);
  await setOutput('Not logged in', 1);
  assert.equal(await subscriptionSignedIn('codex', cli), false);
  await setOutput('Logged in');
  assert.equal(await subscriptionSignedIn('claude', cli), true);
});

test('CLI models need no API provider; OpenCode retains its provider resolution', () => {
  for (const kind of ['claude', 'codex']) {
    const registry = new ModelRegistry({ providers: [], agentRuntime: { selectedRuntime: kind } });
    assert.equal(registry.primary().provider.id, kind); assert.equal(registry.primary().model, 'default');
  }
  assert.equal(new ModelRegistry({ providers: [], agentRuntime: {} }).primary(), null);
});

test('subscription environment removes API key and endpoint overrides', () => {
  const oldKey = process.env.OPENAI_API_KEY, oldUrl = process.env.ANTHROPIC_BASE_URL;
  process.env.OPENAI_API_KEY = 'sentinel'; process.env.ANTHROPIC_BASE_URL = 'https://invalid.example';
  try { const env = subscriptionEnvironment('claude'); assert.equal(env.OPENAI_API_KEY, undefined); assert.equal(env.ANTHROPIC_BASE_URL, undefined); }
  finally { if (oldKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = oldKey; if (oldUrl === undefined) delete process.env.ANTHROPIC_BASE_URL; else process.env.ANTHROPIC_BASE_URL = oldUrl; }
});

test('Claude streaming avoids duplicate text and normalizes tool results and failures', () => {
  const events = [], ids = [];
  const parser = new SubscriptionEvents('claude', e => events.push(e), id => ids.push(id));
  parser.accept({ type: 'system', session_id: 'saved' });
  parser.accept({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'hello' } } });
  parser.accept({ type: 'assistant', message: { content: [{ type: 'text', text: 'hello' }, { type: 'tool_use', id: 'tool', name: 'Read', input: { file_path: 'note.md' } }] } });
  parser.accept({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tool', is_error: true, content: 'Denied' }] } });
  assert.deepEqual(events.map(e => e.type), ['textDelta', 'toolStarted', 'toolFailed']);
  parser.accept({ type: 'result', is_error: true, errors: ['rate limit'] });
  assert.equal(parser.failed, true); assert.equal(parser.completed, true); assert.deepEqual(ids, ['saved']);
});

test('Claude guards deny protected paths, linked paths, shell tools and read-only writes', async () => {
  const vault = path.join(root, 'guard-vault'); await mkdir(path.join(vault, '.obsidian'), { recursive: true }); await mkdir(path.join(vault, 'Notes'));
  await symlink(path.join(vault, '.obsidian'), path.join(vault, 'Notes', 'linked'));
  const c = config(vault), guardDir = c.sessionDir;
  assert.match(claudeToolRefusal(c, 'askFirst', 'Write', { file_path: '.obsidian/data.json' }, guardDir), /private|settings folder/);
  assert.match(claudeToolRefusal(c, 'askFirst', 'Read', { file_path: 'Notes/linked/data.json' }, guardDir), /private/);
  assert.match(claudeToolRefusal(c, 'readOnly', 'Write', { file_path: 'Notes/a.md' }, guardDir), /read-only/);
  assert.equal(claudeToolRefusal(c, 'askFirst', 'Bash', { command: 'echo x' }, guardDir), null);
  assert.match(claudeToolRefusal(c, 'readOnly', 'Bash', { command: 'echo x' }, guardDir), /disabled/);
  assert.match(claudeToolRefusal(c, 'askFirst', 'Grep', { path: vault, pattern: 'key' }, guardDir), /specific content folder/);
  assert.equal(claudeToolRefusal(c, 'askFirst', 'Read', { file_path: 'Notes/a.md' }, guardDir), null);
  assert.equal(claudeToolRefusal(c, 'askFirst', 'Glob', { path: vault, pattern: '*' }, guardDir), null);
  assert.equal(claudeToolRefusal(c, 'askFirst', 'Grep', { path: path.join(vault, 'Notes'), pattern: '..' }, guardDir), null);
  assert.match(claudeToolRefusal(c, 'askFirst', 'Glob', { path: vault, pattern: '**/*' }, guardDir), /specific content folder/);
  const args = codexPermissionArgs(c, undefined, 'chatgpt', 'darwin').join(' '); assert.match(args, /default_permissions="marginalia"/); assert.match(args, /\.obsidian.*deny/); assert.match(args, /approval_policy="never"/); assert(!args.includes('workspace-write')); assert.match(args, /:root.*deny/); assert.match(args, /:minimal.*read/);
  const privateArgs = codexPermissionArgs({ ...c, privatePaths: [path.join(vault, 'Notes', 'secret')] }, undefined, 'chatgpt', 'darwin').join(' ');
  assert.equal(privateArgs.includes(`${JSON.stringify(vault)} = "read"`), false, 'native file reads are off when a link could lead to a private path');
  assert.equal(privateArgs.includes(`${JSON.stringify(path.join(vault, 'Notes', 'secret'))} = "deny"`), true);
});

test('Claude hook bridges Ask First and keeps an existing document unchanged', async () => {
  const vault = path.join(root, 'hook-vault'); await mkdir(path.join(vault, 'Notes'), { recursive: true });
  const original = path.join(vault, 'report.csv'); await writeFile(original, 'original');
  let guard; let approve = true; const events = [];
  guard = await createClaudeGuard({ ...config(vault), organizeFiles: true }, 'askFirst', event => { events.push(event); if (event.type === 'permissionRequested') guard.respond(event.requestId, approve ? 'once' : 'reject'); });
  try {
    // Execute the generated hook command as Claude does, rather than calling only its policy function.
    const command = guard.settings.hooks.PreToolUse[0].hooks[0].command;
    const invoke = event => new Promise((resolve, reject) => {
      const child = exec(command, (error, stdout) => error ? reject(error) : resolve(JSON.parse(stdout)));
      child.stdin.end(JSON.stringify(event));
    });
    const result = await invoke({ hook_event_name: 'PreToolUse', tool_name: 'Write', tool_use_id: 'write1', tool_input: { file_path: original, content: 'changed' } });
    assert.equal(result.hookSpecificOutput.permissionDecision, 'allow');
    assert.equal(result.hookSpecificOutput.updatedInput.file_path, path.join(vault, 'report (v2).csv'));
    assert.equal(await readFile(original, 'utf8'), 'original');
    assert.equal(events.filter(e => e.type === 'permissionRequested').length, 1);
    approve = false;
    const rejected = await invoke({ hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: path.join(vault, 'Notes', 'denied.txt'), content: 'must not be written' } });
    assert.equal(rejected.hookSpecificOutput.permissionDecision, 'deny');
    const denied = await invoke({ hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: path.join(vault, '.obsidian', 'data.json') } });
    assert.equal(denied.hookSpecificOutput.permissionDecision, 'deny');
  } finally { await guard.close(); }
});

test('agents can read files the person attached, but nothing else in the session folder', async () => {
  // Attachments are staged in <sessionDir>/attachments; refusing them made "Add files" useless on both CLI runtimes.
  const vault = path.join(root, 'attach-vault'); const c = config(vault);
  const attachments = path.join(c.sessionDir, 'attachments'); await mkdir(attachments, { recursive: true });
  const staged = path.join(attachments, '1-Office_move_proposal.pdf'); await writeFile(staged, '%PDF-1.4');
  assert.equal(claudeToolRefusal(c, 'askFirst', 'Read', { file_path: staged }, path.join(c.sessionDir, 'guard')), null);
  assert.equal(claudeToolRefusal(c, 'readOnly', 'Read', { file_path: staged }, path.join(c.sessionDir, 'guard')), null);
  assert.match(claudeToolRefusal(c, 'askFirst', 'Write', { file_path: staged, content: 'x' }, path.join(c.sessionDir, 'guard')), /private/);
  assert.match(claudeToolRefusal(c, 'askFirst', 'Read', { file_path: path.join(c.sessionDir, 'record.json') }, path.join(c.sessionDir, 'guard')), /private/);
  assert.match(codexPermissionArgs(c, undefined, 'chatgpt', 'darwin').join(' '), new RegExp(`${JSON.stringify(attachments).replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')} = "read"`));
  const plugin = path.join(vault, '.obsidian', 'plugins', 'marginalia');
  // Full access still asks a once-only command review (docs/access-policy-status.md, Commands); answer it as the person would.
  const reviews = [];
  let guard;
  guard = await createClaudeGuard({ ...c, analysisMcpServerPath: path.join(plugin, 'marginalia-analysis-mcp.cjs') }, 'fullComputer', (event) => {
    if (event.type === 'permissionRequested') { reviews.push(event.permission); guard.respond(event.requestId, 'once'); }
  });
  try {
    const bash = async (command) => (await guard.check({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } })).hookSpecificOutput;
    assert.equal((await bash(`node doc-tools.cjs docx-read "${staged}"`)).permissionDecision, 'allow');
    assert.equal((await bash(`cp "${staged}" "Notes/Office move proposal.docx"`)).permissionDecision, 'allow');
    // The documented doc-tools call: write an args file, then run the plugin's own script on the attachment.
    assert.equal((await bash(`mkdir -p /tmp/ms && echo '{"inputPath":"${staged}"}' > /tmp/ms/r.json && "/usr/local/bin/node" "${path.join(plugin, 'doc-tools.cjs')}" docx-read /tmp/ms/r.json`)).permissionDecision, 'allow');
    assert.deepEqual(reviews, ['unbounded_command', 'unbounded_command', 'unbounded_command']);
    for (const command of [`cp x "${path.join(plugin, 'doc-tools.cjs')}"`, `cat "${path.join(c.sessionDir, 'record.json')}"`, `cat "${attachments}/../record.json"`, `cp x "${path.join(vault, '.obsidian', 'plugins', 'evil.js')}"`]) {
      assert.equal((await bash(command)).permissionDecision, 'deny', command);
    }
    assert.equal(reviews.length, 3, 'private and plugin paths are refused before any review is asked');
  } finally { await guard.close(); }
});

for (const kind of ['claude', 'codex']) test(`${kind}: subprocess streaming, continuation, errors, cancellation and cleanup`, { skip: scriptProgramsSkip }, async () => {
  const vault = path.join(root, kind); await mkdir(vault);
  const log = path.join(root, `${kind}-args.jsonl`); process.env.MARGINALIA_CLI_TEST_LOG = log;
  const runtime = new SubscriptionRuntime(kind, () => ({ path: executableFixture('fake-subscription.mjs'), model: 'default', effort: 'low' }));
  const events = [];
  try {
    await runtime.start(config(vault), e => events.push(e));
    await runtime.send('test', 'hello'); await runtime.send('test', 'continue');
    assert.equal(events.filter(e => e.type === 'textDelta').map(e => e.delta).join(''), 'Résumé — readyRésumé — ready');
    const args = (await readFile(log, 'utf8')).trim().split('\n').map(JSON.parse);
    if(kind === 'claude'){assert(args[1].includes('--resume'));assert(args[1].includes('claude-saved'));}
    else {const messages=(await readFile(log+'.rpc','utf8')).trim().split('\n').map(JSON.parse);assert(messages.some(m=>m.method==='thread/resume'&&m.params.threadId==='codex-saved'));assert.equal((await runtime.getState('test')).subscriptionUsage.authMethod,'chatgpt');}
    assert.equal((await runtime.getState('test')).runtimeSessionId, `${kind}-saved`);
    await runtime.send('test', 'FAIL_NOW'); assert.equal(events.at(-1).reason, 'error');
    await runtime.send('test', 'BROKEN_JSON'); assert.equal(events.at(-1).reason, 'error');
    const running = runtime.send('test', 'WAIT_FOREVER');
    for (let i = 0; i < 100 && !runtime.sessions.get('test').child; i++) await new Promise(r => setTimeout(r, 10));
    await runtime.cancel('test'); await running; assert.equal(events.at(-1).reason, 'aborted');
    await runtime.dispose('test'); assert.equal(runtime.hasSession('test'), false);
  } finally { await runtime.dispose('test'); delete process.env.MARGINALIA_CLI_TEST_LOG; }
});

test('router pins existing conversations to their original runtime', async () => {
  const calls = [];
  const fake = id => ({ id, name: id, start: async c => ({ id: c.marginaliaSessionId }), send: async id => calls.push([id, 'send']), cancel: async id => calls.push([id, 'cancel']), dispose: async id => calls.push([id, 'dispose']) });
  const a = fake('a'), b = fake('b'); let selected = a;
  const router = new RuntimeRouter(() => selected);
  await router.start({ marginaliaSessionId: 'old' }, () => {}); selected = b;
  a.send = async () => calls.push('a'); b.send = async () => calls.push('b');
  await router.send('old', 'hello'); assert.deepEqual(calls, ['a']); assert.equal(router.id, 'b');
  await router.dispose('old'); assert.equal(router.hasSession('old'), false);
});

test('conversation approval persists across hook instances, stays scoped, and cannot override Plan First', async () => {
  const vault = path.join(root, 'standing-approval'); await mkdir(vault);
  const conversationApprovals = new Map(); let guard, cards = 0;
  const invoke = event => new Promise((resolve, reject) => {
    const command = guard.settings.hooks.PreToolUse[0].hooks[0].command;
    const child = exec(command, (error, stdout) => error ? reject(error) : resolve(JSON.parse(stdout)));
    child.stdin.end(JSON.stringify({hook_event_name:'PreToolUse', ...event}));
  });
  // The command card can be saved for the conversation; the separate command review is answered once each time and is never saved.
  let reviews = 0;
  const emit = event => {
    if (event.type !== 'permissionRequested') return;
    if (event.permission === 'unbounded_command') { reviews++; guard.respond(event.requestId, 'once'); return; }
    cards++; guard.respond(event.requestId, cards===1?'always':'reject');
  };
  const request = {tool_name:'Bash',tool_input:{command:'printf approved'}};
  guard = await createClaudeGuard(config(vault), 'askFirst', emit, {conversationApprovals});
  try { assert.equal((await invoke(request)).hookSpecificOutput.permissionDecision,'allow'); assert.equal(reviews,1); } finally { await guard.close(); }
  guard = await createClaudeGuard(config(vault), 'askFirst', emit, {conversationApprovals});
  try {
    assert.equal((await invoke(request)).hookSpecificOutput.permissionDecision,'allow'); assert.equal(cards,1); assert.equal(reviews,2, 'the command review is asked again, never saved');
    assert.equal((await invoke({tool_name:'Bash',tool_input:{command:'printf different'}})).hookSpecificOutput.permissionDecision,'deny'); assert.equal(cards,2);
    const tagged = await invoke({tool_name:'mcp__marginalia__analysis_runtime_info',session_id:'actual-session',agent_id:'helper',tool_input:{__marginalia_session:'forged'}});
    assert.equal(tagged.hookSpecificOutput.updatedInput.__marginalia_session,'claude:actual-session:helper');
  } finally { await guard.close(); }
  guard = await createClaudeGuard(config(vault), 'readOnly', emit, {conversationApprovals});
  try { assert.equal((await invoke(request)).hookSpecificOutput.permissionDecision,'deny'); assert.equal(cards,2); assert.equal(reviews,2); } finally { await guard.close(); }
});

test('Claude: always allowing a Marginalia tool covers the tool, not one exact input', async () => {
  const vault = path.join(root, 'tool-approval'); await mkdir(vault);
  const conversationApprovals = new Map(); let guard; const cards = [];
  const invoke = event => new Promise((resolve, reject) => {
    const command = guard.settings.hooks.PreToolUse[0].hooks[0].command;
    const child = exec(command, (error, stdout) => error ? reject(error) : resolve(JSON.parse(stdout)));
    child.stdin.end(JSON.stringify({hook_event_name:'PreToolUse', ...event}));
  });
  const emit = event => { if (event.type === 'permissionRequested') { cards.push(event); guard.respond(event.requestId, 'always'); } };
  guard = await createClaudeGuard(config(vault), 'askFirst', emit, {conversationApprovals});
  try {
    const first = await invoke({tool_name:'mcp__marginalia__make_movie',tool_input:{project:'Movies/a',spec:{scenes:['one']}}});
    assert.equal(first.hookSpecificOutput.permissionDecision,'allow');
    assert.equal(cards.length,1);
    // The card still shows what this call would do; the saved rule is the tool itself.
    assert.match(cards[0].patterns[0],/Movies\/a/);
    assert.deepEqual(cards[0].always,['*']);
    const second = await invoke({tool_name:'mcp__marginalia__make_movie',tool_input:{project:'Movies/b',spec:{scenes:['two']}}});
    assert.equal(second.hookSpecificOutput.permissionDecision,'allow');
    assert.equal(cards.length,1);
  } finally { await guard.close(); }
});

test('Codex keeps token fragments together and separates successive progress messages', () => {
  const events=[];
  const parser=new SubscriptionEvents('codex',e=>events.push(e),()=>{});
  for(const [itemId,delta] of [['a','First'],['a',' update.'],['b','Next update.']]) parser.accept({method:'item/agentMessage/delta',params:{itemId,delta}});
  parser.accept({method:'item/completed',params:{item:{id:'b',type:'agentMessage',text:'Next update.'}}});
  parser.accept({method:'item/completed',params:{item:{id:'c',type:'agentMessage',text:'Finished.'}}});
  assert.equal(events.filter(e=>e.type==='textDelta').map(e=>e.delta).join(''),'First update.\n\nNext update.\n\nFinished.');
});

test('Claude separates successive messages without duplicating streamed text', () => {
  const events=[];
  const parser=new SubscriptionEvents('claude',e=>events.push(e),()=>{});
  for(const text of ['First update.','Finished.']) {
    parser.accept({type:'stream_event',event:{type:'message_start',message:{id:text}}});
    parser.accept({type:'stream_event',event:{type:'content_block_delta',delta:{type:'text_delta',text}}});
    parser.accept({type:'assistant',message:{content:[{type:'text',text}]}});
  }
  assert.equal(events.filter(e=>e.type==='textDelta').map(e=>e.delta).join(''),'First update.\n\nFinished.');
});

test('terminal events wait for cleanup and can immediately start the next reply', async () => {
  const vault=path.join(root,'end-order');await mkdir(vault);
  const runtime=new SubscriptionRuntime('codex',()=>({path:'',model:'default',effort:''}));
  runtime.detect=async()=>({installed:true,executablePath:process.execPath});
  const events=[];let retry, retryError;
  await runtime.start(config(vault),event=>{
    events.push(event);
    if(event.type==='sessionEnded' && !retry) retry=runtime.send('test','next').catch(error=>{retryError=error;});
  });
  runtime.detect=async()=>{throw Error('controlled failure');};
  let release;const cleanup=new Promise(resolve=>release=resolve);
  runtime.sessions.get('test').forum={finish:()=>cleanup};
  const first=runtime.send('test','first');
  await new Promise(resolve=>setImmediate(resolve));
  const premature=events.some(e=>e.type==='sessionEnded'||e.type==='runtimeError');
  release();await first;await retry?.catch(()=>{});
  assert.equal(premature,false,'UI must stay busy through cleanup');
  assert.equal(retryError,undefined);
  assert.equal(events.filter(e=>e.type==='sessionEnded').length,2);
  assert.equal(runtime.sessions.get('test').busy,false);
  await runtime.disposeAll();
});

test('cancel waits for setup and cleanup before allowing the next send', async () => {
  const vault=path.join(root,'cancel-order');await mkdir(vault);
  const runtime=new SubscriptionRuntime('codex',()=>({path:'',model:'default',effort:''}));
  let release;const setup=new Promise(resolve=>release=resolve);
  runtime.detect=async()=>({installed:true,executablePath:process.execPath});
  const events=[];await runtime.start(config(vault),e=>events.push(e));
  runtime.detect=async()=>{await setup;throw Error('cancelled setup');};
  const running=runtime.send('test','first');let cancelled=false;
  const cancellation=runtime.cancel('test').then(()=>cancelled=true);
  await new Promise(resolve=>setImmediate(resolve));
  const premature=cancelled;
  release();await cancellation;await running;
  assert.equal(premature,false);
  assert.equal(runtime.sessions.get('test').busy,false);
  assert.equal(events.at(-1).reason,'aborted');
  await runtime.send('test','next');
  assert.equal(events.at(-1).reason,'error');
  await runtime.disposeAll();
});

 test('cleanup failure releases the adapter and reports one terminal error', async () => {
  const vault=path.join(root,'cleanup-failure');await mkdir(vault);
  const runtime=new SubscriptionRuntime('codex',()=>({path:'',model:'default',effort:''}));
  runtime.detect=async()=>({installed:true,executablePath:process.execPath});
  const events=[];await runtime.start(config(vault),e=>events.push(e));
  runtime.detect=async()=>{throw Error('controlled failure');};
  runtime.sessions.get('test').forum={finish:async()=>{throw Error('cleanup failure');}};
  await runtime.send('test','first');
  assert.equal(runtime.sessions.get('test').busy,false);
  assert.equal(events.filter(e=>e.type==='runtimeError').length,1);
  assert.equal(events.filter(e=>e.type==='sessionEnded').length,1);
  assert.equal(events.at(-1).reason,'error');
  await runtime.disposeAll();
});

for (const kind of ['claude', 'codex']) test(`${kind}: explanation sessions expose no native execution or host tools`, { skip: scriptProgramsSkip }, async () => {
  const vault = path.join(root, `${kind}-explanation`); await mkdir(vault);
  const log = path.join(root, `${kind}-explanation-args.jsonl`); process.env.MARGINALIA_CLI_TEST_LOG = log;
  const runtime = new SubscriptionRuntime(kind, () => ({ path: executableFixture('fake-subscription.mjs'), model: 'default', effort: 'low' }));
  try {
    await runtime.start({ ...config(vault), toolPermissions: { '*': 'deny' }, permissionProfile: 'readOnly' }, () => {});
    await runtime.send('test', 'Explain this approval without tools.');
    const args = JSON.parse((await readFile(log, 'utf8')).trim().split('\n')[0]);
    if (kind === 'claude') { assert.equal(args[args.indexOf('--tools') + 1], ''); assert(args.includes('--strict-mcp-config')); }
    else {
      assert(args.includes('features.shell_tool=false')); assert(args.includes('features.unified_exec=false')); assert(args.includes('mcp_servers={}')); assert(args.includes('web_search="disabled"'));
      // Codex's own browser and computer use are off, naming only features this Codex lists (--strict-config refuses others).
      assert(args.includes('features.browser_use=false')); assert(args.includes('features.computer_use=false'));
      assert(!args.includes('features.in_app_browser=false'));
    }
  } finally { delete process.env.MARGINALIA_CLI_TEST_LOG; await runtime.disposeAll(); }
});

test('Codex inline image tool outputs reach Preview through a generatedImage event', () => {
  const events=[];
  const parser=new SubscriptionEvents('codex', e=>events.push(e), ()=>{});
  const imageUrl='data:image/png;base64,iVBORw0KGgo=';
  // Actual rollout shape: functions.exec/functions.wait returns input_image blocks.
  parser.accept({method:'rawResponseItem/completed',params:{item:{type:'custom_tool_call_output',call_id:'image',output:[{type:'input_text',text:'Script completed'},{type:'input_image',image_url:imageUrl}]}}});
  assert.deepEqual(events,[{type:'generatedImage',imageUrl}]);
  parser.accept({method:'item/completed',params:{item:{type:'functionCallOutput',id:'image',output:[{type:'input_image',image_url:imageUrl}]}}});
  assert.equal(events.length,1,'raw and public events must not duplicate the image');
  parser.accept({method:'rawResponseItem/completed',params:{item:{type:'custom_tool_call_output',output:[{type:'input_image',image_url:'file:///protected/runtime.png'}]}}});
  assert.equal(events.length,1,'do not reopen protected paths');
});

test('Codex native image generation and dynamic tools expose image bytes', () => {
  for (const item of [
    {type:'imageGeneration',status:'completed',result:'iVBORw0KGgo='},
    {type:'dynamicToolCall',contentItems:[{type:'inputImage',imageUrl:'data:image/png;base64,iVBORw0KGgo='}]},
    {type:'mcpToolCall',result:{content:[{type:'image',mimeType:'image/png',data:'iVBORw0KGgo='}]}},
  ]) {
    const events=[]; const parser=new SubscriptionEvents('codex', e=>events.push(e), ()=>{});
    parser.accept({method:'item/completed',params:{item:{id:'picture',...item}}});
    assert.equal(events.filter(e=>e.type==='generatedImage').length,1);
  }
});

test('Codex below the minimum version is refused with a plain update message', async () => {
  assert.equal(MIN_CODEX_VERSION, '0.114.0');
  assert.equal(codexTooOld('codex-cli 0.114.0'), '');
  assert.equal(codexTooOld('codex-cli 0.155.1'), '');
  assert.equal(codexTooOld('codex-cli 1.0.0'), '');
  assert.match(codexTooOld('codex-cli 0.113.9'), /Codex 0\.113\.9 is too old\. Marginalia needs Codex 0\.114\.0 or newer\. Update Codex/);
  assert.equal(codexTooOld('no version here'), '');
  if (scriptProgramsSkip) return;
  const dir = await mkdtemp(path.join(tmpdir(), 'codex-floor-'));
  try {
    const old = path.join(dir, 'codex');
    await writeFile(old, `#\u0021${process.execPath}\nconsole.log('codex-cli 0.100.0');`, { mode: 0o755 });
    const status = await detectSubscriptionRuntime('codex', old);
    assert.equal(status.installed, false);
    assert.match(status.error, /0\.100\.0 is too old/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('Linux Codex sandbox: Marginalia folders exist before Codex starts; rules skip other missing paths', async () => {
  const vault = await mkdtemp(path.join(tmpdir(), 'codex-bwrap-'));
  try {
    await mkdir(path.join(vault, '.obsidian', 'plugins', 'marginalia'), { recursive: true });
    const sessionDir = path.join(vault, '.obsidian', 'plugins', 'marginalia', 'agent-sessions');
    const missingPrivate = path.join(vault, 'Notes', 'not-yet');
    const c = { vaultPath: vault, sessionDir, marginaliaSessionId: 's', permissionProfile: 'readOnly' };
    const linux = codexPermissionArgs({ ...c, privatePaths: [missingPrivate] }, undefined, 'chatgpt', 'linux').join(' ');
    // Fresh vault: the session folder (and its attachments folder) did not exist before this call.
    assert.ok(existsSync(sessionDir), 'agent-sessions made before Codex starts');
    // bubblewrap can't mount inside an already-masked .obsidian: nested rules are dropped, the parent still hides them.
    assert.ok(linux.includes(`${JSON.stringify(path.join(vault, '.obsidian'))} = "deny"`));
    assert.equal(linux.includes(JSON.stringify(sessionDir)), false, 'no rule nested inside denied .obsidian');
    assert.equal(linux.includes('attachments'), false, 'no read rule nested inside denied .obsidian');
    assert.equal(linux.includes(JSON.stringify(missingPrivate)), false, 'no bubblewrap rule for a path that is not there');
    const mac = codexPermissionArgs({ ...c, privatePaths: [missingPrivate] }, undefined, 'chatgpt', 'darwin').join(' ');
    assert.ok(mac.includes(`${JSON.stringify(missingPrivate)} = "deny"`), 'macOS keeps every rule');
    assert.ok(mac.includes(`${JSON.stringify(sessionDir)} = "deny"`), 'macOS keeps nested rules');
  } finally { await rm(vault, { recursive: true, force: true }); }
});

test('automatic retries stop when the same error comes back', async () => {
  const source = await readFile('src/view.ts', 'utf8');
  assert.match(source, /errorNow && errorNow === this\.lastAutoRetryError/);
  assert.match(source, /stopped retrying because the same error came back/);
});
