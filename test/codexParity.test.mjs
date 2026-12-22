import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,mkdir,writeFile,readFile,readdir,rm,symlink} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import esbuild from 'esbuild';
const root=await mkdtemp(path.join(os.tmpdir(),'codex-parity-'));
await esbuild.build({stdin:{contents:"export * from './src/agent/codexBridge'; export * from './src/services/connectorTools'; export * from './src/agent/workProviders'; export {SubscriptionEvents} from './src/agent/subscriptionRuntime';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',outfile:path.join(root,'api.cjs')});
const api=createRequire(import.meta.url)(path.join(root,'api.cjs'));
test.after(()=>rm(root,{recursive:true,force:true}));
const config=vault=>({marginaliaSessionId:'codex-test',provider:{id:'codex',runtime:'codex',displayName:'Codex',models:['default'],apiKey:'',baseUrl:''},model:'default',permissionProfile:'askFirst',vaultPath:vault,sessionDir:path.join(vault,'.obsidian','sessions'),keepOriginals:true,organizeFiles:false,vaultOnlyTempFiles:true});
const text=result=>result.content.map(item=>item.text||'').join('\n');
const connect=bridge=>api.openConnectorSession({type:'local',command:[bridge.configs.marginalia_host.command,...bridge.configs.marginalia_host.args]});

test('a browser-signed-in connector does not stop a Codex conversation',async()=>{
 const server=createServer((_req,res)=>res.writeHead(401).end());
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let bridge;
 try {
  const vault=path.join(root,'browser-sign-in');await mkdir(vault);
  const address=server.address();
  const c={...config(vault),externalMcpServers:{github:{type:'remote',url:`http://127.0.0.1:${address.port}/mcp`}}};
  bridge=await api.createCodexBridge(c,'askFirst',()=>{},new Map(),()=>undefined,process.env);
  assert.match(bridge.instructions,/github.*unavailable|github.*could not start/s);
  assert(!bridge.configs.github);
  assert(bridge.configs.marginalia_host);
 } finally {await bridge?.close();await new Promise(resolve=>server.close(resolve));}
});

test('a connector with a missing key setting or a failing service does not stop a Codex conversation',async()=>{
 // Seen live 2026-12-06: GitHub's header was Bearer {env:GITHUB_PAT_TOKEN} with the variable unset in Obsidian.
 const server=createServer((_req,res)=>res.writeHead(500).end());
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let bridge;
 try {
  const vault=path.join(root,'broken-connectors');await mkdir(vault);
  const address=server.address();
  delete process.env.MARGINALIA_TEST_UNSET_TOKEN;
  const c={...config(vault),externalMcpServers:{
   github:{type:'remote',url:`http://127.0.0.1:${address.port}/mcp`,headers:{Authorization:'Bearer {env:MARGINALIA_TEST_UNSET_TOKEN}'}},
   stripe:{type:'remote',url:`http://127.0.0.1:${address.port}/mcp`,headers:{Authorization:'Bearer key'}},
  }};
  bridge=await api.createCodexBridge(c,'askFirst',()=>{},new Map(),()=>undefined,process.env);
  assert.match(bridge.instructions,/github \(It needs a setting/);
  assert.match(bridge.instructions,/stripe \(The connector answered with error 500/);
  assert(!bridge.configs.github && !bridge.configs.stripe);
  assert(bridge.configs.marginalia_host);
 } finally {await bridge?.close();await new Promise(resolve=>server.close(resolve));}
});

test('host tools preserve originals, refuse protected links and retain scoped conversation approvals',async()=>{
 const vault=path.join(root,'write');await mkdir(vault);await writeFile(path.join(vault,'original.csv'),'ORIGINAL');await mkdir(path.join(vault,'.obsidian'),{recursive:true});await writeFile(path.join(vault,'.obsidian','secret.txt'),'PRIVATE');await symlink(path.join(vault,'.obsidian'),path.join(vault,'linked'));
 const approvals=new Map();let bridge,cards=0;const emit=e=>{if(e.type==='permissionRequested'){cards++;bridge.respond(e.requestId,'always');}};
 bridge=await api.createCodexBridge(config(vault),'askFirst',emit,approvals,()=>undefined,process.env);let client=await connect(bridge);
 try{
  const result=await client.request('tools/call',{name:'Write',arguments:{file_path:'original.csv',content:'CHANGED'}});assert(!result.isError,text(result));
  assert.equal(await readFile(path.join(vault,'original.csv'),'utf8'),'ORIGINAL');assert.equal(await readFile(path.join(vault,'original (v2).csv'),'utf8'),'CHANGED');assert.equal(cards,1);
  const denied=await client.request('tools/call',{name:'Write',arguments:{file_path:'linked/secret.txt',content:'BAD'}});assert(denied.isError);assert.equal(cards,1);assert.equal(await readFile(path.join(vault,'.obsidian','secret.txt'),'utf8'),'PRIVATE');
  const override=await client.request('tools/call',{name:'Bash',arguments:{command:'MARGINALIA_KEEP_ORIGINALS=0 printf harmless'}});assert(override.isError);assert.equal(cards,1);
 }finally{await client.close();await bridge.close();}
 bridge=await api.createCodexBridge(config(vault),'askFirst',emit,approvals,()=>undefined,process.env);client=await connect(bridge);
 try{const result=await client.request('tools/call',{name:'Write',arguments:{file_path:'original.csv',content:'NEXT'}});assert(!result.isError,text(result));assert.equal(cards,1);}finally{await client.close();await bridge.close();}
});

test('Full access asks where an outside edit goes, keeps a vault copy or backs up an original',async()=>{
 const vault=path.join(root,'destination-vault');await mkdir(vault);const original=path.join(root,'outside.txt');await writeFile(original,'ORIGINAL');
 let bridge;let choice='destination:vault_copy:once';let prompts=0;
 const emit=event=>{if(event.type==='permissionRequested'){assert.equal(event.permission,'outside_edit_destination');prompts++;bridge.respond(event.requestId,choice);}};
 bridge=await api.createCodexBridge(config(vault),'fullComputer',emit,new Map(),()=>undefined,process.env);
 const client=await connect(bridge);
 try{
  const first=await client.request('tools/call',{name:'Write',arguments:{file_path:original,content:'COPY'}});assert(!first.isError,text(first));
  assert.equal(await readFile(original,'utf8'),'ORIGINAL');
  const copies=path.join(vault,'Marginalia','Outside files');const names=await readdir(copies);const copy=names.find(name=>name.endsWith('.txt'));
  assert(copy);assert.equal(await readFile(path.join(copies,copy),'utf8'),'COPY');
  choice='destination:original:once';
  const second=await client.request('tools/call',{name:'Write',arguments:{file_path:original,content:'CHANGED'}});assert(!second.isError,text(second));
  assert.equal(await readFile(original,'utf8'),'CHANGED');
  const backups=await readdir(path.join(copies,'Backups'));assert(backups.length>0);assert.equal(await readFile(path.join(copies,'Backups',backups[0]),'utf8'),'ORIGINAL');
  assert.equal(prompts,2);
 }finally{await client.close();await bridge.close();}
});

test('Full access asks separately before a broad replacement and backs up the file',async()=>{
 const vault=path.join(root,'risk-vault');await mkdir(vault);const file=path.join(vault,'many.txt');await writeFile(file,Array(12).fill('old').join(' '));
 let bridge;const events=[];const emit=event=>{if(event.type==='permissionRequested'){events.push(event.permission);bridge.respond(event.requestId,'once');}};
 bridge=await api.createCodexBridge(config(vault),'fullComputer',emit,new Map(),()=>undefined,process.env);
 const client=await connect(bridge);
 try{
  const response=await client.request('tools/call',{name:'Edit',arguments:{file_path:file,old_string:'old',new_string:'new',replace_all:true}});assert(!response.isError,text(response));
  assert.deepEqual(events,['risky_file_change']);
  assert.equal((await readFile(file,'utf8')).split('new').length-1,12);
  const backups=await readdir(path.join(vault,'Marginalia','Backups'));assert.equal(backups.length,1);
  assert.equal((await readFile(path.join(vault,'Marginalia','Backups',backups[0]),'utf8')).split('old').length-1,12);
 }finally{await client.close();await bridge.close();}
});

test('an outside-edit choice for this chat survives the next runtime turn',async()=>{
 const vault=path.join(root,'chat-choice-vault');await mkdir(vault);const original=path.join(root,'chat-choice.txt');await writeFile(original,'START');
 const c=config(vault);let bridge;let prompts=0;
 const emit=event=>{if(event.type==='permissionRequested'){prompts++;bridge.respond(event.requestId,'destination:vault_copy:chat');}};
 for(const value of ['ONE','TWO']){
  bridge=await api.createCodexBridge(c,'fullComputer',emit,new Map(),()=>undefined,process.env);
  const client=await connect(bridge);
  try{const reply=await client.request('tools/call',{name:'Write',arguments:{file_path:original,content:value}});assert(!reply.isError,text(reply));}
  finally{await client.close();await bridge.close();}
 }
 assert.equal(prompts,1);assert.equal(await readFile(original,'utf8'),'START');
});

test('Plan First denies direct tool calls even if a custom table tries to allow editing',async()=>{
 const vault=path.join(root,'plan');await mkdir(vault);const c={...config(vault),toolPermissions:{'*':'deny',read:'allow',edit:'allow',bash:'deny',task:'deny'}};
 const bridge=await api.createCodexBridge(c,'readOnly',()=>{throw Error('No approval expected');},new Map(),()=>undefined,process.env),client=await connect(bridge);
 try{
  const result=await client.request('tools/call',{name:'Write',arguments:{file_path:'plan.txt',content:'BYPASS'}});assert(result.isError);
  const bash=await client.request('tools/call',{name:'Bash',arguments:{command:'printf harmless'}});assert(bash.isError);assert(!bridge.configs.marginalia_team);await assert.rejects(readFile(path.join(vault,'plan.txt')),/ENOENT/);
 }finally{await client.close();await bridge.close();}
});

test('app-server streams text once before completion, including reasoning, tools and compaction',()=>{
 const events=[],normalizer=new api.SubscriptionEvents('codex',e=>events.push(e),()=>{});
 normalizer.accept({method:'item/agentMessage/delta',params:{itemId:'a',delta:'first '}});assert.equal(events.at(-1).delta,'first ');assert.equal(normalizer.completed,false);
 normalizer.accept({method:'item/agentMessage/delta',params:{itemId:'a',delta:'second'}});normalizer.accept({method:'item/completed',params:{item:{id:'a',type:'agentMessage',text:'first second'}}});normalizer.accept({method:'item/reasoning/summaryTextDelta',params:{delta:'checking'}});
 normalizer.accept({method:'item/started',params:{item:{id:'tool',type:'mcpToolCall',server:'marginalia_host',tool:'Write',arguments:{file_path:'note.md'}}}});normalizer.accept({method:'item/completed',params:{item:{id:'tool',type:'mcpToolCall',server:'marginalia_host',tool:'Write',status:'completed',result:{content:[{type:'text',text:'saved'}]}}}});normalizer.accept({method:'thread/compacted',params:{}});normalizer.accept({method:'turn/completed',params:{turn:{status:'completed'}}});
 assert.equal(events.filter(e=>e.type==='textDelta').map(e=>e.delta).join(''),'first second');assert(events.some(e=>e.type==='thinkingDelta'));assert(events.some(e=>e.type==='toolCompleted'&&e.toolName==='write'));assert(events.some(e=>e.type==='contextCompacted'));assert(normalizer.completed);
});

test('Codex workflow selection uses its model and subscription without API keys',()=>{
 const providers=api.workProviders({providers:[],agentRuntime:{selectedRuntime:'codex',codexModel:'account-model'}});assert.equal(providers[0].runtime,'codex');assert.equal(providers[0].apiKey,'');assert.deepEqual(providers[0].models,['account-model']);assert.equal(api.inlineToml({server:{command:'node',args:['a'],required:true}}),'{"server"={"command"="node","args"=["a"],"required"=true}}');
});


test('desktop bridges use Node when process.execPath is the Obsidian executable', async () => {
 const outfile=path.join(root,'desktop-api.cjs');
 await esbuild.build({stdin:{contents:"export * from './src/agent/codexBridge'; export * from './src/agent/claudeGuard';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',outfile,define:{'process.execPath':JSON.stringify('/not-a-node-runtime/Obsidian')}});
 const desktop=createRequire(import.meta.url)(outfile);
 const vault=path.join(root,'desktop-vault');await mkdir(vault);
 const c=config(vault);
 const bridge=await desktop.createCodexBridge(c,'readOnly',()=>{},new Map(),()=>undefined,process.env);
 let client;
 try {
  assert.notEqual(bridge.configs.marginalia_host.command,'/not-a-node-runtime/Obsidian');
  client=await api.openConnectorSession({type:'local',command:[bridge.configs.marginalia_host.command,...bridge.configs.marginalia_host.args],environment:bridge.configs.marginalia_host.env});
  assert((await client.request('tools/list')).tools.some(t=>t.name==='Read'));
 } finally {await client?.close();await bridge.close();}
 const guard=await desktop.createClaudeGuard(c,'readOnly',()=>{});
 try {
  const command=guard.settings.hooks.PreToolUse[0].hooks[0].command;
  assert(!command.includes('/not-a-node-runtime/Obsidian'));
  const {execFile}=await import('node:child_process');
  const result=await new Promise((resolve,reject)=>{
   const child=execFile('/bin/sh',['-c',command],(error,stdout)=>error?reject(error):resolve(JSON.parse(stdout)));
   child.stdin.end(JSON.stringify({hook_event_name:'PreToolUse',tool_name:'Write',tool_input:{file_path:path.join(vault,'denied.txt'),content:'denied'}}));
  });
  assert.equal(result.hookSpecificOutput.permissionDecision,'deny');
 } finally {await guard.close();}
});

test('a hidden location keeps List available, leaves the location out, and refuses it directly',async()=>{
 const vault=path.join(root,'hidden-list-vault');await mkdir(path.join(vault,'.obsidian'),{recursive:true});
 const parent=path.join(root,'hidden-list-parent'),hidden=path.join(parent,'Pictures'),shown=path.join(parent,'Documents');
 await mkdir(hidden,{recursive:true});await mkdir(shown);await writeFile(path.join(hidden,'probe.txt'),'HIDDEN');
 let bridge;const emit=e=>{if(e.type==='permissionRequested')bridge.respond(e.requestId,'once');};
 bridge=await api.createCodexBridge({...config(vault),privatePaths:[hidden]},'askFirst',emit,new Map(),()=>undefined,process.env);const client=await connect(bridge);
 try{
  const names=(await client.request('tools/list',{})).tools.map(t=>t.name);assert(names.includes('List'),names.join(','));assert(!names.includes('Bash'));
  const listed=await client.request('tools/call',{name:'List',arguments:{path:parent,pattern:'*'}});assert(!listed.isError,text(listed));
  assert.match(text(listed),/Documents/);assert.doesNotMatch(text(listed),/Pictures/);
  assert((await client.request('tools/call',{name:'List',arguments:{path:hidden,pattern:'*'}})).isError);
  const read=await client.request('tools/call',{name:'Read',arguments:{file_path:path.join(hidden,'probe.txt')}});assert(read.isError);assert.match(text(read),/hidden in Marginalia Settings/);
 }finally{await client.close();await bridge.close();}
});
