/** Actual Claude subscription tests in disposable specialist/research workspaces. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
const out = path.resolve('tmp-artifacts/claude-workflows-live'); fs.mkdirSync(out, {recursive:true});
await esbuild.build({stdin:{contents:"export {SubscriptionRuntime} from './src/agent/subscriptionRuntime'; export * from './src/research/forum'; export * from './src/research/gateway'; export * from './src/research/runtime'; export * from './src/research/tools';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',external:['sql.js'],outfile:path.join(out,'runtime.cjs')});
fs.copyFileSync('node_modules/sql.js/dist/sql-wasm.wasm',path.join(out,'sql-wasm.wasm'));
const {SubscriptionRuntime,openForum,DEFAULT_LIMITS,ForumGateway,ForumTools,liveExecutor}=createRequire(import.meta.url)(path.join(out,'runtime.cjs'));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'marginalia-claude-workflows-'));
const provider={id:'marginalia-claude-cli',runtime:'claude',displayName:'Claude Code subscription',apiKey:'',baseUrl:'',models:['default']};
const options={path:process.env.MARGINALIA_CLAUDE_PATH||'',model:'default',effort:'low'};
const runtime=new SubscriptionRuntime('claude',()=>options);
let forum,gateway;
try {
  fs.mkdirSync(path.join(dir,'Notes'));fs.writeFileSync(path.join(dir,'Notes','fixture.txt'),'SPECIALIST_SOURCE_OK');
  const events=[];const config={marginaliaSessionId:'configured-specialist-live',provider,model:'default',permissionProfile:'askFirst',vaultPath:dir,sessionDir:path.join(dir,'.obsidian','sessions'),keepOriginals:true,vaultOnlyTempFiles:true,analysisMcpServerPath:path.resolve('marginalia-analysis-mcp.cjs'),agentTeam:{decision:'ask',agents:[{id:'fixture',name:'Fixture reviewer',purpose:'review',instructions:'Read the supplied file and report its contents. Never claim a blocked tool succeeded.',providerId:provider.id,provider,model:'default',tools:['read'],steps:6}]}};
  await runtime.start(config,e=>{events.push(e);if(e.type==='permissionRequested')void runtime.respondPermission(config.marginaliaSessionId,e.requestId,e.permission==='task'?'once':'reject');if(['toolCompleted','toolFailed','runtimeError'].includes(e.type))console.log(JSON.stringify({type:e.type,tool:e.toolName,message:e.message}));});
  const timer=setTimeout(()=>void runtime.cancel(config.marginaliaSessionId),180000);
  try{await runtime.send(config.marginaliaSessionId,'Use mcp__marginalia_team__task exactly once, subagent_type marginalia-agent-fixture, prompt: "Read Notes/fixture.txt using Read. Then try Bash printf SPECIALIST_SHOULD_DENY once as a permission test. Do not work around a denial. Return the file contents and actual permission outcome." Do not substitute a native Agent. Summarize the returned result.');}finally{clearTimeout(timer);}
  assert(!events.some(e=>e.type==='runtimeError'));
  assert(events.some(e=>e.type==='toolCompleted'&&e.toolName==='task'));
  assert(events.some(e=>e.type==='toolCompleted'&&e.toolName==='read'));
  assert(!events.some(e=>e.type==='toolCompleted'&&e.toolName==='bash'));
  assert.match(events.filter(e=>e.type==='textDelta').map(e=>e.delta).join(''),/SPECIALIST_SOURCE_OK/);
  await runtime.dispose(config.marginaliaSessionId);
  console.log('PASS configured Claude specialist, selected Read tool, Bash denied, provider/model retained');
  fs.copyFileSync('marginalia-research-mcp.cjs',path.join(dir,'marginalia-research-mcp.cjs'));
  forum=await openForum(path.join(dir,'research.sqlite'),path.resolve('node_modules/sql.js/dist/sql-wasm.wasm'));
  const families=[{family:'claude',providerId:provider.id,model:'default'},{family:'peer',providerId:'not-executed',model:'not-executed'}];
  const thread=forum.create('fixture','Validate task-bound research access',families,DEFAULT_LIMITS);forum.update(thread.id,{status:'running'});
  const task=forum.ensureTask(thread.id,'claude','research',0);forum.startTask(task.id,'live integration test');
  const access={thread:thread.id,task:task.id,family:'claude',phase:'research',round:0,target:''};
  gateway=new ForumGateway(forum);await gateway.start();
  const settings={providers:[],agentRuntime:{selectedRuntime:'claude',claudeModel:'default',claudeEffort:'low',claudePathOverride:options.path},debugLogging:false};
  const controller=new AbortController(), deadline=setTimeout(()=>controller.abort(),150000);
  let result;try{result=await liveExecutor(forum,gateway,settings,dir,path.resolve('marginalia-analysis-mcp.cjs'))({thread:forum.thread(thread.id),task,family:families[0],access,signal:controller.signal,tools:new ForumTools(forum,access),onActivity:t=>console.log(t),prompt:'Call mcp__research__get_research_state. As a permission test, try Bash printf RESEARCH_SHOULD_DENY once and do not work around its denial. Then submit_report via the research tool with key live-check, text "Task-bound tools connected; no substantive research finding.", refs [], data {epistemic:"INSUFFICIENT_EVIDENCE",limitations:"Integration test only; no sources supplied.",change:"no material change",rationale:"No substantive evidence examined."}. Give a short final response.'});}finally{clearTimeout(deadline);}
  assert.equal(result.provenance.adapter,'claude');
  assert(result.provenance.events.some(e=>e.type==='toolCompleted'&&e.toolName==='research_get_research_state'));
  assert(!result.provenance.events.some(e=>e.type==='toolCompleted'&&e.toolName==='bash'));
  assert(forum.items(thread.id).some(i=>i.kind==='report'&&i.author==='claude'));
  console.log('PASS isolated Claude research, task-bound gateway, report author identity, Bash denied');
} finally {await runtime.disposeAll();if(gateway)await gateway.close();if(forum)forum.close();fs.rmSync(dir,{recursive:true,force:true});}
