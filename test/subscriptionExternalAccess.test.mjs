import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
import esbuild from 'esbuild';
const root=await mkdtemp(path.join(os.tmpdir(),'external-access-'));
await esbuild.build({stdin:{contents:"export * from './src/agent/claudeGuard'; export * from './src/agent/subscriptionHostTools'; export {permissionConfigFor} from './src/agent/openCodeBridge';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',outfile:path.join(root,'api.cjs')});
const {createClaudeGuard,subscriptionHostTools,permissionConfigFor}=createRequire(import.meta.url)(path.join(root,'api.cjs'));
await esbuild.build({stdin:{contents:"export * from './src/agent/claudeParity'; export * from './src/services/connectorTools';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',outfile:path.join(root,'parity.cjs'),logLevel:'error',external:['obsidian']});
test.after(()=>rm(root,{recursive:true,force:true}));
for(const runtime of ['codex','claude']) for(const profile of ['askFirst','vault','fullComputer'])test(`${runtime} ${profile}: external reads follow selected access level`,async()=>{
 const vault=path.join(root,runtime+'-'+profile);await mkdir(vault);const external=path.join(root,'drive-'+runtime+'-'+profile);await mkdir(external);await writeFile(path.join(external,'file.txt'),'external content');await writeFile(path.join(external,'paper.docx'),'fixture');
 const config={marginaliaSessionId:'fixture',vaultPath:vault,sessionDir:path.join(vault,'.obsidian','sessions'),provider:{runtime},model:'fixture'};
 const requests=[];let guard;guard=await createClaudeGuard(config,profile,e=>{if(e.type==='permissionRequested'){requests.push(e);guard.respond(e.requestId,'once');}});
 const check=(tool,input)=>guard.check({hook_event_name:'PreToolUse',tool_name:tool,tool_input:input,tool_use_id:'fixture'});
 try{
  const listed=await check('List',{path:external,pattern:'*'});assert.equal(listed.hookSpecificOutput.permissionDecision,profile==='vault'?'deny':'allow');
  if(profile==='askFirst'){assert.equal(requests.length,1);assert.equal(requests[0].permission,'external_directory');assert.equal(requests[0].patterns[0],external);}
  const search=await check('mcp__marginalia__find_files',{path:external,pattern:'*'});assert.equal(search.hookSpecificOutput.permissionDecision,profile==='vault'?'deny':'allow');
  const read=await check('mcp__marginalia__read_file',{path:path.join(external,'paper.docx')});assert.equal(read.hookSpecificOutput.permissionDecision,profile==='vault'?'deny':'allow');
  assert.equal(requests.length,profile==='askFirst'?1:0);
  if(profile!=='vault'){const host=subscriptionHostTools(config,process.env);try{const result=await host.invoke('List',{path:external,pattern:'*'});assert.match(result.content[0].text,/file.txt/);}finally{await host.close();}}
  assert.equal(permissionConfigFor(profile,vault).external_directory,profile==='askFirst'?'ask':profile==='vault'?'deny':'allow');
 }finally{await guard.close();}
});
test('a declined external read stays denied and a fresh attempt asks again',async()=>{
 const vault=path.join(root,'decline');await mkdir(vault);const config={marginaliaSessionId:'deny',vaultPath:vault,sessionDir:path.join(vault,'.obsidian','sessions'),provider:{runtime:'codex'}};
 let guard,count=0;guard=await createClaudeGuard(config,'askFirst',e=>{if(e.type==='permissionRequested'){count++;guard.respond(e.requestId,'reject');}});
 try{for(let i=0;i<2;i++){const result=await guard.check({hook_event_name:'PreToolUse',tool_name:'mcp__marginalia__read_file',tool_input:{path:path.join(root,'outside.txt')}});assert.equal(result.hookSpecificOutput.permissionDecision,'deny');}assert.equal(count,2);}finally{await guard.close();}
});

test('Ask me first: approving a home folder on the card lets that listing run; Read on a folder points to the folder tool first',async()=>{
 const vault=path.join(root,'home-approval');const plugin=path.join(vault,'.obsidian','plugins','marginalia');await mkdir(plugin,{recursive:true});
 const server=path.join(plugin,'marginalia-analysis-mcp.cjs');
 await esbuild.build({entryPoints:[path.resolve('src/agent/analysisMcpServer.ts')],bundle:true,platform:'node',format:'cjs',target:'node20',define:{'import.meta.url':'globalThis.__marginaliaImportMetaUrl'},banner:{js:'globalThis.__marginaliaImportMetaUrl = require("url").pathToFileURL(__filename).href;'},loader:{'.py':'text','.txt':'text','.ttf':'base64'},outfile:server,logLevel:'error'});
 const {prepareClaudeParity,openConnectorSession}=createRequire(import.meta.url)(path.join(root,'parity.cjs'));
 const home=os.homedir();
 const config={marginaliaSessionId:'home-card',vaultPath:vault,sessionDir:path.join(vault,'.obsidian','sessions'),provider:{id:'claude',runtime:'claude',displayName:'Claude',models:['m'],apiKey:'',baseUrl:''},model:'m',analysisMcpServerPath:server,privatePaths:[]};
 const cards=[];let guard;guard=await createClaudeGuard(config,'askFirst',e=>{if(e.type==='permissionRequested'){cards.push(e.patterns[0]);guard.respond(e.requestId,'once');}});
 try{
  const folderRead=await guard.check({hook_event_name:'PreToolUse',tool_name:'Read',tool_input:{file_path:home},tool_use_id:'r'});
  assert.equal(folderRead.hookSpecificOutput.permissionDecision,'deny');assert.match(folderRead.hookSpecificOutput.permissionDecisionReason,/is a folder.*marginalia_list_folder/);assert.equal(cards.length,0,'no card for a call that cannot work');
  const decided=await guard.check({hook_event_name:'PreToolUse',tool_name:'mcp__marginalia__list_folder',tool_input:{path:home},tool_use_id:'l'});
  assert.equal(decided.hookSpecificOutput.permissionDecision,'allow');assert.deepEqual(cards,[home]);
  const parity=prepareClaudeParity(config,'askFirst');const s=parity.servers.marginalia;
  const client=await openConnectorSession({type:'local',command:[s.command,...s.args],environment:s.env},30000);
  try{const r=JSON.parse((await client.request('tools/call',{name:'list_folder',arguments:{path:home}})).content[0].text);assert.equal(r.ok,true,r.reason);assert.ok(r.entries.length>0);}
  finally{await client.close();parity.close();}
 }finally{await guard.close();}
});
