import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, mkdtemp, rm, mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import esbuild from 'esbuild';
import ts from 'typescript';
import { executableFixture } from './helpers/executableFixture.mjs';
import { scriptProgramsSkip } from './helpers/scriptPrograms.mjs';
import { I18N_GLOBALS_SCRIPT } from './helpers/i18nGlobals.mjs';
const require=createRequire(import.meta.url);
const dir=await mkdtemp(path.join(tmpdir(),'reasoning-runtime-'));
await esbuild.build({entryPoints:['src/agent/subscriptionRuntime.ts'],outfile:path.join(dir,'runtime.cjs'),bundle:true,platform:'node',format:'cjs',logLevel:'silent'});
const {SubscriptionEvents,SubscriptionRuntime}=require(path.join(dir,'runtime.cjs'));
test.after(()=>rm(dir,{recursive:true,force:true}));
const normalized=(kind,inputs)=>{const events=[];const parser=new SubscriptionEvents(kind,e=>events.push(e),()=>{});inputs.forEach(e=>parser.accept(e));return events;};
const thinking=events=>events.filter(e=>e.type==='thinkingDelta').map(e=>e.delta).join('');
const codexInputs=[
 {method:'item/reasoning/summaryTextDelta',params:{itemId:'r',summaryIndex:0,delta:'Check '}},
 {method:'item/reasoning/summaryTextDelta',params:{itemId:'r',summaryIndex:0,delta:'sources.'}},
 {method:'item/reasoning/summaryTextDelta',params:{itemId:'r',summaryIndex:1,delta:'Compare dates.'}},
 {method:'item/completed',params:{item:{id:'r',type:'reasoning',summary:['Check sources.','Compare dates.'],content:[]}}},
 {method:'item/completed',params:{item:{id:'answer',type:'agentMessage',text:'The answer.'}}}
];
const claudeInputs=[
 {type:'stream_event',event:{type:'message_start',message:{id:'m'}}},
 {type:'stream_event',event:{type:'content_block_delta',index:0,delta:{type:'thinking_delta',thinking:'Check '}}},
 {type:'stream_event',event:{type:'content_block_delta',index:0,delta:{type:'thinking_delta',thinking:'sources.'}}},
 {type:'assistant',message:{id:'m',content:[{type:'thinking',thinking:'Check sources.',signature:'signature-not-displayable'},{type:'text',text:'The answer.'}]}}
];
test('Codex reasoning streams by section and final snapshots do not duplicate it',()=>{
 const events=normalized('codex',codexInputs);assert.equal(thinking(events),'Check sources.\n\nCompare dates.');
 assert.equal(events.filter(e=>e.type==='textDelta').map(e=>e.delta).join(''),'The answer.');
});
test('Codex reasoning snapshots and legacy reasoning go to Thinking, not the answer',()=>{
 const events=normalized('codex',[
 {method:'item/completed',params:{item:{id:'r',type:'reasoning',summary:['First summary.'],content:[]}}},
 {type:'item.completed',item:{id:'legacy',type:'reasoning',text:'Second summary.'}}
 ]);assert.equal(thinking(events),'First summary.\n\nSecond summary.');assert(events.every(e=>e.type==='thinkingDelta'));
});
test('Claude streamed and final-only thinking blocks are preserved without signatures or duplicates',()=>{
 const events=normalized('claude',claudeInputs);assert.equal(thinking(events),'Check sources.');
 assert.equal(events.filter(e=>e.type==='textDelta').map(e=>e.delta).join(''),'The answer.');
 const finalOnly=normalized('claude',[
 {type:'assistant',message:{content:[{type:'thinking',thinking:'First.'},{type:'redacted_thinking',data:'hidden'}]}},
 {type:'assistant',message:{content:[{type:'thinking',thinking:'Second.'}]}}
 ]);assert.equal(thinking(finalOnly),'First.\n\nSecond.');assert(!JSON.stringify(events).includes('signature-not-displayable'));
});
test('completed reasoning adds a missing streamed suffix only once',()=>{
 const events=normalized('codex',[
 {method:'item/reasoning/summaryTextDelta',params:{itemId:'r',summaryIndex:0,delta:'Partial'}},
 {method:'item/completed',params:{item:{id:'r',type:'reasoning',summary:['Partial summary.']}}},
 {method:'item/completed',params:{item:{id:'r',type:'reasoning',summary:['Partial summary.']}}}
 ]);assert.equal(thinking(events),'Partial summary.');
});
test('subscription launches request supported reasoning summaries',{skip:scriptProgramsSkip},async()=>{
 for(const kind of ['codex','claude']){
 const vault=path.join(dir,kind);await mkdir(vault);const log=path.join(dir,kind+'.log');
 const saved=process.env.MARGINALIA_CLI_TEST_LOG;process.env.MARGINALIA_CLI_TEST_LOG=log;
 const runtime=new SubscriptionRuntime(kind,()=>({path:executableFixture('fake-subscription.mjs'),model:'default',effort:''}));
 try{
 await runtime.start({marginaliaSessionId:kind,provider:{id:kind,apiKey:'',baseUrl:'',models:[]},model:'default',vaultPath:vault,sessionDir:path.join(vault,'.obsidian','runtime'),permissionProfile:'askFirst',keepOriginals:true,organizeFiles:false},()=>{});
 await runtime.send(kind,'hello');
 if(kind==='codex'){
 const messages=(await readFile(log+'.rpc','utf8')).trim().split('\n').map(JSON.parse);
 assert.equal(messages.find(m=>m.method==='turn/start').params.summary,'auto');
 }else{
 const args=JSON.parse((await readFile(log,'utf8')).trim().split('\n')[0]);
 assert.equal(JSON.parse(args[args.indexOf('--settings')+1]).showThinkingSummaries,true);
 assert.equal(args[args.indexOf('--thinking-display')+1],'summarized');
 assert.equal(args[args.indexOf('--thinking')+1],'adaptive');
 }
 }finally{await runtime.disposeAll();if(saved===undefined)delete process.env.MARGINALIA_CLI_TEST_LOG;else process.env.MARGINALIA_CLI_TEST_LOG=saved;}
 }
});

test('Codex and Claude reasoning appears live in the shared expandable Thinking area',async t=>{
 let chromium;try{({chromium}=require(process.env.MARGINALIA_PLAYWRIGHT_MODULE||'playwright'));}catch{return t.skip('Playwright unavailable');}
 const source=await readFile('src/view.ts','utf8');
 const file=ts.createSourceFile('view.ts',source,ts.ScriptTarget.Latest,true);
 const view=file.statements.find(n=>ts.isClassDeclaration(n)&&n.name?.text==='MarginaliaView');
 const methods=view.members.filter(m=>['onAgentEvent','appendReasoningDelta'].includes(m.name?.getText(file))).map(m=>m.getText(file)).join('\n');
 const {code}=await esbuild.transform(`class View {${methods}};return View;`,{loader:'ts'});
 const {installHost}=require('../scripts/qa/obsidian-host.cjs');
 const browser=await chromium.launch({headless:true});
 try{const page=await browser.newPage();await page.addInitScript(I18N_GLOBALS_SCRIPT);await page.evaluate(I18N_GLOBALS_SCRIPT);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 for(const width of [390,1280,1920]){
 await page.setViewportSize({width,height:800});await page.evaluate(installHost);
 for(const [kind,inputs] of [['codex',codexInputs],['claude',claudeInputs]]){
 const events=normalized(kind,inputs).filter(e=>e.type==='thinkingDelta');
 const result=await page.evaluate(({code,events})=>{
 const View=new Function(code)(),v=new View();v.currentReasoningBuffer='';
 document.body.replaceChildren();const toolsEl=document.createElement('div');const answer=document.createElement('div');document.body.append(toolsEl,answer);
 const bubble={toolsEl,reasoningEl:null,reasoningBodyEl:null,textEl:answer};
 v.ensureAssistantBubble=()=>bubble;v.showWorkingIndicator=()=>{};v.updateToolDisclosure=()=>{};v.scrollToBottom=()=>{};
 // The copy control is recorded, not drawn, so the first button stays the expand toggle.
 const copies=[];v.addCopyButton=(_container,getText,label)=>copies.push({getText,label});
 for(const event of events)v.onAgentEvent(event);
 const button=toolsEl.querySelector('button'),collapsed=bubble.reasoningEl.classList.contains('is-collapsed');button.click();
 return {body:bubble.reasoningBodyEl.textContent,answer:answer.textContent,collapsed,expanded:button.getAttribute('aria-expanded'),areas:toolsEl.querySelectorAll('.marginalia-chat-reasoning').length,copies:copies.map(c=>({label:c.label,text:c.getText()}))};
 },{code,events});
 assert.equal(result.body,thinking(events));assert.equal(result.answer,'');assert.equal(result.collapsed,true);assert.equal(result.expanded,'true');assert.equal(result.areas,1);
 assert.deepEqual(result.copies,[{label:'Copy reasoning summary',text:thinking(events)}]);
 }
 }assert.deepEqual(errors,[]);
 }finally{await browser.close()}
});
