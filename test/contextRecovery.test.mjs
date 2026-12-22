import test from 'node:test';import assert from 'node:assert/strict';import {readFile,mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import path from 'node:path';import {createRequire} from 'node:module';import esbuild from 'esbuild';import ts from 'typescript';
import { I18N_GLOBALS_SCRIPT } from './helpers/i18nGlobals.mjs';
const require=createRequire(import.meta.url),dir=await mkdtemp(path.join(tmpdir(),'context-recovery-'));
await esbuild.build({stdin:{contents:"export * from './src/agent/contextRecovery'; export * from './src/agent/failureClassifier'; export * from './src/agent/subscriptionRuntime';",resolveDir:process.cwd()},outfile:path.join(dir,'recovery.cjs'),bundle:true,platform:'node',format:'cjs',logLevel:'silent'});
const api=require(path.join(dir,'recovery.cjs'));test.after(()=>rm(dir,{recursive:true,force:true}));
const record=(runtime='codex')=>({marginaliaSessionId:'same-chat',runtimeId:runtime,runtimeSessionId:'old-runtime',providerId:runtime,modelId:'selected-model',permissionProfile:'askFirst',transcript:[{id:'first',role:'user',text:'Do not publish anything.'},{id:'last',role:'user',text:'Finish the draft from verified sources.'}],taskWorkflow:{id:'deliver',instructions:'Keep human review and cite sources.',requiresReview:true}});
const input={request:'Finish the draft from verified sources.',partialReply:'Draft partly complete.',attachments:[{name:'source.pdf',absolutePath:'/vault/source.pdf'}],toolSteps:['write — status must be checked — /vault/draft.docx'],planMode:true};
test('bounded handoff retains identity, restrictions, task, partial work and source references',()=>{
 const r=record();r.transcript.push(...Array.from({length:100},(_,i)=>({id:String(i),role:'assistant',text:'long history '.repeat(1000)})));r.memoryHandoff={text:'prior '.repeat(4000)};const before=JSON.stringify(r);
 const checkpoint=api.buildContextCheckpoint(r,{...input,request:input.request+'X'.repeat(100000),partialReply:'partial '.repeat(10000),toolSteps:Array(100).fill('tool '.repeat(2000))});
 assert(checkpoint.text.length<=api.CONTEXT_CHECKPOINT_CHAR_LIMIT);assert(checkpoint.resumePrompt.length<3000);assert.match(checkpoint.text,/same-chat/);assert.match(checkpoint.text,/askFirst/);assert.match(checkpoint.text,/requiresHumanReview/);assert.match(checkpoint.text,/partial historical/);assert.match(checkpoint.text,/marginalia_conversation_history/);assert.equal(JSON.stringify(r),before);
 const exact=api.buildContextCheckpoint(record(),input);assert.equal(exact.interruptedMessageId,'last');assert.match(exact.text,/source.pdf/);assert.match(exact.text,/draft.docx/);assert.match(exact.resumePrompt,/message last/);assert.match(exact.resumePrompt,/side effect/);
});
test('checkpoint persists before restart and cancellation prevents continuation at each async boundary',async()=>{
 const checkpoint=api.buildContextCheckpoint(record(),input);let current=true;const calls=[];
 const hooks={isCurrent:()=>current,persist:async()=>calls.push('persist'),restart:async()=>{calls.push('restart');return true},resume:async()=>calls.push('resume')};
 assert.equal(await api.resumeFromCheckpoint(checkpoint,hooks),true);assert.deepEqual(calls,['persist','restart','resume']);
 for(const stopAt of ['before','persist','restart']){
 current=stopAt!=='before';calls.length=0;
 await api.resumeFromCheckpoint(checkpoint,{...hooks,persist:async()=>{calls.push('persist');if(stopAt==='persist')current=false},restart:async()=>{calls.push('restart');if(stopAt==='restart')current=false;return true}});
 assert(!calls.includes('resume'));
 }
 await assert.rejects(api.resumeFromCheckpoint(checkpoint,{...hooks,isCurrent:()=>true,restart:async()=>false}),/could not restart/);
});
test('context failures are distinct from rate limits, quotas and authentication failures',()=>{
 for(const message of ['context_length_exceeded','Context limit reached','Prompt is too long','prompt_too_long','maximum context length exceeded','Input is too long'])assert.equal(api.classifyFailure({message}).kind,'context_length');
 for(const message of ['rate_limit_exceeded: too many tokens per minute','quota exceeded: token allowance exceeded','Invalid API key'])assert.notEqual(api.classifyFailure({message}).kind,'context_length');
});
test('modern Codex and Claude compaction notices reach the shared chat event',()=>{
 for(const [kind,events] of [['codex',[{method:'item/started',params:{item:{id:'c',type:'contextCompaction'}}},{method:'item/completed',params:{item:{id:'c',type:'contextCompaction'}}}]],['claude',[{type:'system',subtype:'compact_boundary',session_id:'retained-session'}]]]){
 const output=[];const normalizer=new api.SubscriptionEvents(kind,e=>output.push(e),()=>{});events.forEach(e=>normalizer.accept(e));assert.equal(output.filter(e=>e.type==='contextCompacted').length,1);
 }
});
const source=await readFile('src/view.ts','utf8'),parsed=ts.createSourceFile('view.ts',source,ts.ScriptTarget.Latest,true),cls=parsed.statements.find(n=>ts.isClassDeclaration(n)&&n.name?.text==='MarginaliaView');
const names=['recoverFromContextLimit','onAgentEvent','noteActionsFor','printSystemNote','printErrorNote'];
const methods=cls.members.filter(n=>names.includes(n.name?.getText(parsed))).map(n=>n.getText(parsed)).join('\n');
const {code}=await esbuild.transform(`class View {${methods}};return View;`,{loader:'ts',target:'es2020'});
const View=new Function('buildContextCheckpoint','resumeFromCheckpoint','generateId','classifyFailure','recordAnalyticsEvent','errorCategory',code)(api.buildContextCheckpoint,api.resumeFromCheckpoint,()=> 'partial-id',api.classifyFailure,()=>{},()=> 'context');
function host(runtime){
 const r=record(runtime),v=new View(),calls=[],errors=[];
 Object.assign(v,{agentSessionId:r.marginaliaSessionId,contextRecoveryAttempted:false,contextRecoveryInFlight:false,contextRecoveryGeneration:0,userStoppedThisTurn:false,lastTurnWasPlanMode:true,lastTurnTaskInstructions:'Do not release.',lastTurnDirectAnswerOverride:false,lastTurnAttachments:input.attachments,currentAssistantBuffer:input.partialReply,typewriterPending:'',currentToolBlocks:new Map(),lastTurnPrompt:input.request,currentAssistantBubble:null,turnDeliverables:[],pendingImageSaves:[],lastFailure:null,autoRetryCount:0});
 v.plugin={agentRuntime:{id:runtime,name:runtime,getState:async()=>({model:'active-model',provider:runtime})},errorLog:{record(){}},settings:{}};
 v.errorLogContext=()=>({});v.currentSessionRecord=()=>r;v.vaultBasePath=()=>'/vault';v.setBusy=value=>{v.busy=value};v.expirePermissionCards=()=>{};v.printSystemNote=()=>{};v.printErrorNote=(text,options)=>errors.push({text,options});v.hideWorkingIndicator=()=>{};v.clearResolvedRuntimeNotices=()=>{};v.ensureAssistantBubble=()=>({});v.showWorkingIndicator=()=>{};
 v.agentSessionStore={upsert:async saved=>{calls.push({type:'persist',snapshot:JSON.parse(JSON.stringify(saved))})}};
 v.connectToSession=async(saved)=>{calls.push({type:'restart',id:saved.marginaliaSessionId,runtimeSessionId:saved.runtimeSessionId});return true};
 v.runAgentTurn=async(...args)=>{calls.push({type:'resume',args});v.busy=false};
 return {v,r,calls,errors};
}
test('OpenCode, Claude and Codex resume in the same chat with one attempt and preserved Plan First',async()=>{
 for(const runtime of ['opencode','claude','codex']){
 const {v,r,calls}=host(runtime);await v.recoverFromContextLimit();
 assert.deepEqual(calls.map(c=>c.type),['persist','restart','resume']);assert.equal(calls[1].id,'same-chat');assert.equal(calls[1].runtimeSessionId,null);assert.equal(r.marginaliaSessionId,'same-chat');assert.equal(r.permissionProfile,'askFirst');assert.equal(r.modelId,'active-model');assert(r.contextRecovery.text.length<=api.CONTEXT_CHECKPOINT_CHAR_LIMIT);assert.equal(calls[2].args[2],true);assert.equal(calls[2].args[4],true);assert.equal(calls[2].args[5],'Do not release.');assert.deepEqual(calls[2].args[1],[]);
 await v.recoverFromContextLimit();assert.equal(calls.length,3);
 }
});
test('hard-limit runtime event automatically hands off, but repeat errors offer manual compact without looping',async()=>{
 for(const runtime of ['opencode','claude','codex']){
 const {v,calls,errors}=host(runtime);v.onAgentEvent({type:'runtimeError',message:'context_length_exceeded'});assert.equal(errors.length,0);
 v.onAgentEvent({type:'sessionEnded',reason:'error'});await new Promise(r=>setImmediate(r));assert(calls.some(c=>c.type==='resume'));
 v.onAgentEvent({type:'runtimeError',message:'context_length_exceeded'});v.onAgentEvent({type:'sessionEnded',reason:'error'});await new Promise(r=>setImmediate(r));assert.equal(calls.filter(c=>c.type==='resume').length,1);assert(errors.at(-1).options.compact);assert(errors.at(-1).options.switchModel);
 }
});
test('stop and a changed conversation prevent recovery from sending another request',async()=>{
 for(const action of ['stop','switch']){
 const {v,calls}=host('codex');let release;const gate=new Promise(r=>release=r);
 v.agentSessionStore.upsert=async()=>{calls.push({type:'persist'});await gate};
 const running=v.recoverFromContextLimit();await new Promise(r=>setImmediate(r));if(action==='stop')v.userStoppedThisTurn=true;else{v.agentSessionId='different-chat';v.contextRecoveryGeneration++}release();await running;assert.equal(calls.filter(c=>c.type==='resume').length,0);
 }
});
test('restart errors keep the saved checkpoint and expose recovery actions',async()=>{
 const {v,r,errors}=host('claude');v.connectToSession=async()=>{throw Error('program unavailable')};await v.recoverFromContextLimit();assert(r.contextRecovery);assert.equal(v.busy,false);assert.equal(v.contextRecoveryInFlight,false);assert(errors[0].options.compact);assert.match(errors[0].text,/program unavailable/);
});

test('Compact and continue keeps the current chat window and messages for every runtime',async t=>{
 let chromium;try{({chromium}=require(process.env.MARGINALIA_PLAYWRIGHT_MODULE||'playwright'));}catch{return t.skip('Playwright unavailable');}
 const result=await esbuild.build({stdin:{contents:"export * from './src/agent/contextRecovery'; export * from './src/agent/failureClassifier';",resolveDir:process.cwd()},bundle:true,platform:'browser',format:'iife',globalName:'RecoveryAPI',write:false,logLevel:'silent'});
 const {installHost}=require('../scripts/qa/obsidian-host.cjs'),browser=await chromium.launch({headless:true});
 try{const page=await browser.newPage(),errors=[];await page.addInitScript(I18N_GLOBALS_SCRIPT);await page.evaluate(I18N_GLOBALS_SCRIPT);page.on('pageerror',e=>errors.push(e.message));
 for(const width of [390,1280,1920]){
 await page.setViewportSize({width,height:800});await page.evaluate(installHost);await page.addScriptTag({content:result.outputFiles[0].text});
 for(const runtime of ['opencode','claude','codex']){
 const state=await page.evaluate(async({code,runtime,r,input})=>{
 const api=window.RecoveryAPI;
 const View=new Function('buildContextCheckpoint','resumeFromCheckpoint','generateId','classifyFailure','recordAnalyticsEvent','errorCategory','Notice',code)(api.buildContextCheckpoint,api.resumeFromCheckpoint,()=> 'partial',api.classifyFailure,()=>{},()=> 'context',function(){});
 const v=new View();document.body.innerHTML='<main class="marginalia-chat-root"><p id="original">Original user request remains visible</p></main>';
 const original=document.getElementById('original');const root=original.parentElement;let resumed=0;
 Object.assign(v,{agentSessionId:r.marginaliaSessionId,contextRecoveryAttempted:true,contextRecoveryInFlight:false,contextRecoveryGeneration:0,userStoppedThisTurn:false,lastTurnWasPlanMode:true,lastTurnTaskInstructions:'Keep draft status',lastTurnDirectAnswerOverride:false,lastTurnAttachments:input.attachments,currentAssistantBuffer:input.partialReply,typewriterPending:'',currentToolBlocks:new Map(),lastTurnPrompt:input.request,outputEl:root});
 v.plugin={agentRuntime:{id:runtime,name:runtime,getState:async()=>({model:'selected-model',provider:runtime})}};
 v.currentSessionRecord=()=>r;v.vaultBasePath=()=>'/vault';v.setBusy=b=>v.busy=b;v.scrollToBottom=()=>{};v.expirePermissionCards=()=>{};
 v.agentSessionStore={upsert:async()=>{}};v.connectToSession=async record=>record.marginaliaSessionId==='same-chat' && record.runtimeSessionId===null;
 v.runAgentTurn=async()=>{resumed++;root.createEl('p',{text:'Fixture continued in this chat'});v.busy=false};
 v.printErrorNote('Model context is full.',{compact:true,switchModel:true});
 const button=[...root.querySelectorAll('button')].find(b=>b.textContent==='Compact and continue');button.click();await new Promise(r=>setTimeout(r,0));
 return {resumed,id:v.agentSessionId,originalRetained:original.isConnected&&original.parentElement===root,checkpoint:r.contextRecovery?.text,access:r.permissionProfile,inFlight:v.contextRecoveryInFlight};
 },{code,runtime,r:record(runtime),input});
 assert.equal(state.resumed,1);assert.equal(state.id,'same-chat');assert.equal(state.originalRetained,true);assert.match(state.checkpoint,/interrupted/i);assert.equal(state.access,'askFirst');assert.equal(state.inFlight,false);
 }
 }assert.deepEqual(errors,[]);
 }finally{await browser.close()}
});

test('context recovery waits for interrupted-reply finalization and respects Stop while waiting',async()=>{
 for(const stopped of [false,true]){
 const {v,r,calls}=host('codex');let release;const gate=new Promise(resolve=>release=resolve);
 v.currentAssistantBubble={bubble:{isConnected:true},textEl:{empty(){},setText(){}},toolsEl:{childElementCount:0},row:{toggleClass(){}}};
 v.finalizeAssistantText=async()=>{await gate};v.savedActivity=()=>({steps:[]});v.appendTranscript=async entry=>{r.transcript.push({...entry,id:'finalized'})};v.renderSourceAudit=()=>{};v.renderForumStanding=()=>{};v.recordTurnCompleted=()=>{};
 v.onAgentEvent({type:'runtimeError',message:'context window exceeded'});v.onAgentEvent({type:'sessionEnded',reason:'error'});
 await new Promise(resolve=>setImmediate(resolve));assert.equal(calls.length,0);
 if(stopped){v.userStoppedThisTurn=true;v.setBusy(false)}release();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(calls.filter(c=>c.type==='resume').length,stopped?0:1);
 if(!stopped)assert.equal(r.transcript.filter(e=>e.text===input.partialReply).length,1);
 }
});
