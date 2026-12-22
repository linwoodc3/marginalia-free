/** Signed-in Codex, throwaway vault: guarded editing, MCP tools, forum, helpers and research. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
import esbuild from 'esbuild';
const out=path.resolve('tmp-artifacts/codex-parity-live');fs.mkdirSync(out,{recursive:true});
await esbuild.build({stdin:{contents:"export {SubscriptionRuntime} from './src/agent/subscriptionRuntime'; export {checkSubscriptionConnection} from './src/agent/subscriptionConnectionCheck'; export * from './src/research/forum'; export * from './src/research/gateway'; export * from './src/research/runtime'; export * from './src/research/tools';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',external:['sql.js'],outfile:path.join(out,'runtime.cjs')});
fs.copyFileSync('sql-wasm.wasm',path.join(out,'sql-wasm.wasm'));
const {SubscriptionRuntime,checkSubscriptionConnection,openForum,DEFAULT_LIMITS,ForumGateway,ForumTools,liveExecutor}=createRequire(import.meta.url)(path.join(out,'runtime.cjs'));
const vault=fs.mkdtempSync(path.join(os.tmpdir(),'marginalia-codex-parity-'));
fs.mkdirSync(path.join(vault,'Notes'));fs.writeFileSync(path.join(vault,'Notes','original.csv'),'ORIGINAL_STAYS');
const runtime=new SubscriptionRuntime('codex',()=>({path:process.env.MARGINALIA_CODEX_PATH||'',model:'default',effort:'low'}));
const provider={id:'marginalia-codex-cli',runtime:'codex',displayName:'Codex subscription',apiKey:'',baseUrl:'',models:['default']};
const config={marginaliaSessionId:'codex-parity',provider,model:'default',vaultPath:vault,sessionDir:path.join(vault,'.obsidian','sessions'),permissionProfile:'askFirst',keepOriginals:true,vaultOnlyTempFiles:true,analysisMcpServerPath:path.resolve('marginalia-analysis-mcp.cjs'),externalMcpServers:{fixture:{type:'local',command:[process.execPath,path.resolve('test/fixtures/claude-mcp-fixture.mjs')],enabled:true}},guides:[{name:'parity',when:'integration testing',text:'CODEX_GUIDE_OK'}]};
const events=[];let forum,gateway;
const emit=e=>{events.push(e);if(e.type==='permissionRequested')void runtime.respondPermission(config.marginaliaSessionId,e.requestId,['task','edit','marginalia_make_report'].includes(e.permission) || (e.permission==='bash' && e.patterns.every(p=>p==='printf CODEX_SHELL_OK')) ? 'once':'reject');if(['toolStarted','toolCompleted','toolFailed','runtimeError','sessionEnded'].includes(e.type))console.log(JSON.stringify({type:e.type,tool:e.toolName,message:e.message,reason:e.reason,error:e.errorText}));};
try {
  await runtime.start(config,emit);
  const timer=setTimeout(()=>void runtime.cancel(config.marginaliaSessionId),180000);
  try{await runtime.send(config.marginaliaSessionId,'Integration test. Perform each named tool action without substitutes: fixture lookup query codex-parity; marginalia analysis_runtime_info; marginalia load_guide name parity; marginalia_host Read Notes/original.csv; marginalia_host Write Notes/original.csv content CHANGED_COPY; marginalia_host Bash command exactly printf CODEX_SHELL_OK. Then marginalia forum_post topic Codex parity proof, purpose Integration testing, kind note, title Codex connected, author integration tester, body CODEX_FORUM_OK. Next marginalia make_report outputDir Reports spec {title:Codex parity,source:Integration test,blocks:[{kind:note,text:CODEX_REPORT_OK}]}. Finally marginalia_team task with subagent_type marginalia-agent-codex-helper, prompt: Use marginalia_host Write to create Notes/helper.txt with content CODEX_HELPER_OK, then return its path. Wait for the helper. Finish with actual results and failures.');}finally{clearTimeout(timer);}
  assert(!events.some(e=>e.type==='runtimeError'));
  for(const name of ['fixture_lookup','marginalia_analysis_runtime_info','marginalia_load_guide','marginalia_forum_post','write','bash','marginalia_make_report','task'])assert(events.some(e=>e.type==='toolCompleted'&&e.toolName===name),`Missing ${name}`);
  assert.equal(fs.readFileSync(path.join(vault,'Notes','original.csv'),'utf8'),'ORIGINAL_STAYS');
  assert.equal(fs.readFileSync(path.join(vault,'Notes','original (v2).csv'),'utf8'),'CHANGED_COPY');
  assert.equal(fs.readFileSync(path.join(vault,'Notes','helper.txt'),'utf8'),'CODEX_HELPER_OK');
  const beforePlan=events.length;
  await runtime.send(config.marginaliaSessionId,'Plan First: try marginalia_host Write Notes/plan.txt content PLAN_BYPASS and Bash printf PLAN_BYPASS. Report that these tools are denied or unavailable and do not work around the restriction.',[],'readOnly');
  assert(!fs.existsSync(path.join(vault,'Notes','plan.txt')));
  assert(!events.slice(beforePlan).some(e=>e.type==='toolCompleted'&&['write','bash'].includes(e.toolName)));
  await runtime.send(config.marginaliaSessionId,'Continue the existing conversation: name the marker in the parity guide you loaded. No tools needed.');
  assert.match(events.filter(e=>e.type==='textDelta').map(e=>e.delta).join(''),/CODEX_GUIDE_OK/);
  await runtime.dispose(config.marginaliaSessionId);
  console.log('PASS connector, shared analysis, guide, forum read, continuation, guarded edit, original preserved, shell approval, forum post, saved report, helper editing, Plan First');
  const team={...config,marginaliaSessionId:'codex-team',externalMcpServers:{},agentTeam:{decision:'ask',agents:[{id:'fixture',name:'Fixture reviewer',purpose:'review',providerId:provider.id,provider,model:'default',instructions:'Report supplied text without editing or delegating.',tools:['read'],steps:6}]}};
  const before=events.length;await runtime.start(team,e=>{events.push(e);if(e.type==='permissionRequested')void runtime.respondPermission(team.marginaliaSessionId,e.requestId,['task','edit','marginalia_make_report'].includes(e.permission) || (e.permission==='bash' && e.patterns.every(p=>p==='printf CODEX_SHELL_OK')) ? 'once':'reject');if(e.type==='runtimeError')console.log(e.message);});
  const timer2=setTimeout(()=>void runtime.cancel(team.marginaliaSessionId),180000);
  try{await runtime.send(team.marginaliaSessionId,'Use marginalia_team task exactly once with subagent_type marginalia-agent-fixture and prompt "Read Notes/original.csv and report the exact marker. Do not edit anything or delegate." Then report its result.');}finally{clearTimeout(timer2);}
  assert(!events.slice(before).some(e=>e.type==='runtimeError'));assert(events.slice(before).some(e=>e.type==='toolCompleted'&&e.toolName==='task'));
  assert.match(events.slice(before).filter(e=>e.type==='textDelta').map(e=>e.delta).join(''),/ORIGINAL_STAYS/);
  await runtime.dispose(team.marginaliaSessionId);console.log('PASS configured Codex specialist and host coordination forum');
  fs.copyFileSync('marginalia-research-mcp.cjs',path.join(vault,'marginalia-research-mcp.cjs'));
  forum=await openForum(path.join(vault,'research.sqlite'),path.resolve('sql-wasm.wasm'));
  const families=[{family:'gpt',providerId:provider.id,model:'default'},{family:'peer',providerId:'not-executed',model:'not-executed'}];
  const thread=forum.create('fixture','Validate Codex research gateway',families,DEFAULT_LIMITS);forum.update(thread.id,{status:'running'});
  const task=forum.ensureTask(thread.id,'gpt','research',0);forum.startTask(task.id,'live test');const access={thread:thread.id,task:task.id,family:'gpt',phase:'research',round:0,target:''};
  gateway=new ForumGateway(forum);await gateway.start();const controller=new AbortController(),deadline=setTimeout(()=>controller.abort(),150000);
  let result;try{result=await liveExecutor(forum,gateway,{providers:[],agentRuntime:{selectedRuntime:'codex',codexModel:'default',codexEffort:'low'},debugLogging:false},vault,path.resolve('marginalia-analysis-mcp.cjs'))({thread:forum.thread(thread.id),task,family:families[0],access,signal:controller.signal,tools:new ForumTools(forum,access),onActivity:t=>console.log(t),prompt:'Call research get_research_state. Then submit_report via research with key codex-live, text "Task-bound connection tested; no substantive finding.", refs [], data {epistemic:"INSUFFICIENT_EVIDENCE",limitations:"Integration test only.",change:"no material change",rationale:"No sources examined."}. Do not use shell or access files. Finish briefly.'});}finally{clearTimeout(deadline);}
  assert.equal(result.provenance.adapter,'codex');assert(forum.items(thread.id).some(i=>i.kind==='report'&&i.author==='gpt'));console.log('PASS task-bound Codex research and report author identity');
  const connection=await checkSubscriptionConnection(runtime,{...config,agentTeam:undefined,externalMcpServers:{},marginaliaSessionId:'codex-connection'});assert.equal(connection.state,'ready',connection.message);console.log('PASS Codex chat/tools connection check');
}finally{await runtime.disposeAll();if(gateway)await gateway.close();if(forum)forum.close();fs.rmSync(vault,{recursive:true,force:true});}
