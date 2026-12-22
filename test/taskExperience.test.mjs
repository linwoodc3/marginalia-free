import test from 'node:test';import assert from 'node:assert/strict';import {readFile,mkdtemp,rm,mkdir,copyFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import path from 'node:path';import {createRequire} from 'node:module';import esbuild from 'esbuild';import ts from 'typescript';
import {I18N_NAMES,I18N_SCRIPT} from './helpers/i18nBundle.mjs';
import { I18N_GLOBALS_SCRIPT } from './helpers/i18nGlobals.mjs';
const require=createRequire(import.meta.url),dir=await mkdtemp(path.join(tmpdir(),'task-experience-'));
await esbuild.build({stdin:{contents:"export * from './src/services/taskExperience'; export * from './src/agent/sessionStore';",resolveDir:process.cwd()},outfile:path.join(dir,'task.cjs'),bundle:true,platform:'node',format:'cjs',logLevel:'silent'});
const api=require(path.join(dir,'task.cjs'));
test.after(()=>rm(dir,{recursive:true,force:true}));
const brief={goal:'Prepare a project update',sources:'Notes/project.md',audience:'Project sponsor',context:'This week',consequence:'routine'};
const profile=(role,layers)=>({derived_role:role,management_layers:layers,primary_work:'technical analysis',user_confirmed:true});
test('six shared responsibilities remain available across all five role experiences',()=>{
 assert.equal(api.CORE_TASKS.length,6);assert.equal(new Set(api.TASKS.map(t=>t.id)).size,10);
 const people=[profile('individual_contributor',0),profile('manager',1),profile('manager_of_managers',2),profile('manager_of_managers',3),profile('executive',3)];
 const orders=people.map(p=>api.taskPriorities(p,api.normalizeTaskExperience({})));
 for(const p of people){const featured=api.startingTasks(p,api.normalizeTaskExperience({}));assert.equal(featured.length,6);assert.equal(new Set(featured.map(t=>t.id)).size,6);}
 assert.equal(api.startingTasks(people[4],api.normalizeTaskExperience({}))[0].id,'decide');
 assert.equal(api.startingTasks(people[0],api.normalizeTaskExperience({priorities:['analyze']}))[0].id,'analyze');
 assert.equal(new Set(orders.map(JSON.stringify)).size,5);
 for(const p of people)for(const task of api.TASKS){const request=api.taskRequest(task,brief,p,api.normalizeTaskExperience({}));assert(request.instructions.includes(task.sections[0]));assert(api.taskById(task.next));assert.equal(api.taskFollowUps(task).length,3);}
 const actual=api.normalizeTaskExperience({priorities:['analyze','coordinate','analyze','invalid'],produce:'Research briefs'});
 assert.deepEqual(api.taskPriorities(people[0],actual),['analyze','coordinate']);
});
test('consequence controls review, without granting extra access or making role a complexity proxy',()=>{
 const task=api.taskById('decide'),person=profile('individual_contributor',0);
 const high=api.taskRequest(task,{...brief,consequence:'decision'},person,api.normalizeTaskExperience({}));
 assert(high.requiresReview);assert.match(high.instructions,/HUMAN REVIEW REQUIRED/);assert.match(high.instructions,/contrary evidence/);assert.match(high.instructions,/Never send, publish/);
 assert.equal(api.taskRequest(task,brief,profile('executive',3),api.normalizeTaskExperience({})).requiresReview,false);
 assert.equal(api.guidedTaskPermission('fullComputer',true,false),'askFirst');assert.equal(api.guidedTaskPermission('readOnly',true,false),'readOnly');assert.equal(api.guidedTaskPermission('vaultEdit',false,true),'readOnly');assert.equal(api.guidedTaskPermission('vaultEdit',false,false),undefined);
});
test('guided task context survives SQLite save and reload',async()=>{
 const vault=path.join(dir,'vault');await mkdir(path.join(vault,'.obsidian/plugins/marginalia'),{recursive:true});await copyFile('sql-wasm.wasm',path.join(vault,'.obsidian/plugins/marginalia/sql-wasm.wasm'));
 const plugin={app:{vault:{adapter:{getBasePath:()=>vault}}},manifest:{dir:'.obsidian/plugins/marginalia'},settings:{agentSessions:[]},async saveSettings(){}};
 const store=new api.SessionStore(plugin);await store.initialize();
 const record={marginaliaSessionId:'task',runtimeId:'codex',runtimeSessionId:null,providerId:'codex',modelId:'default',permissionProfile:'askFirst',vaultPath:vault,activeSkillNames:[],transcript:[],createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),taskWorkflow:{id:'meeting',instructions:'Preserve open actions and ask for missing owners.',requiresReview:true}};
 await store.upsert(record);const saved=await readFile(path.join(vault,'.obsidian/plugins/marginalia/agent-sessions/conversations.sqlite'));assert(saved.length>0);
 const freshPlugin={...plugin,app:{vault:{adapter:{getBasePath:()=>vault}}}};const reloaded=new api.SessionStore(freshPlugin);await reloaded.initialize();assert.deepEqual(reloaded.list().find(r=>r.marginaliaSessionId==='task').taskWorkflow,record.taskWorkflow);
});

test('task onboarding, brief preparation and follow-ups work at narrow and wide sizes',async t=>{
 let chromium;try{({chromium}=require(process.env.MARGINALIA_PLAYWRIGHT_MODULE||'playwright'));}catch{return t.skip('Playwright unavailable');}
 const ui=await esbuild.build({stdin:{contents:"export * from './src/services/taskExperience'; export * from './src/ui/taskWorkflowModal';",resolveDir:process.cwd()},bundle:true,platform:'browser',format:'cjs',external:['obsidian'],write:false,logLevel:'silent'});
 const source=await readFile('src/view.ts','utf8'),parsed=ts.createSourceFile('view.ts',source,ts.ScriptTarget.Latest,true),view=parsed.statements.find(n=>ts.isClassDeclaration(n)&&n.name?.text==='MarginaliaView');
 const names=['renderConversationHero','openGuidedTask','personalizeTasks','renderTaskNextSteps','createChoices','moreCreateChoices'];
 const methods=view.members.filter(m=>names.includes(m.name?.getText(parsed))).map(m=>m.getText(parsed)).join('\n');
 const compiled=await esbuild.transform(`class View {${methods}};return View;`,{loader:'ts'});
 const {installHost}=require('../scripts/qa/obsidian-host.cjs');const browser=await chromium.launch({headless:true});
 try{const page=await browser.newPage();await page.addInitScript(I18N_GLOBALS_SCRIPT);await page.evaluate(I18N_GLOBALS_SCRIPT);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 for(const width of [390,1280,1920]){
 await page.setViewportSize({width,height:900});await page.evaluate(installHost);await page.addScriptTag({content:I18N_SCRIPT});
 const result=await page.evaluate(({ui,code,names})=>{
 const module={exports:{}};new Function('require','module','exports',ui)(window.require,module,module.exports);const a=module.exports;
 const notices=[],requests=[];let sent=0,saved=0;
 const Modal=window.require('obsidian').Modal;Modal.prototype.open=function(){document.body.append(this.contentEl);this.onOpen()};Modal.prototype.close=function(){this.contentEl.remove()};
 const dependencies={...Object.fromEntries(names.map(n=>[n,window.I18n[n]])),...a,loadDeviceValue:()=>({priorities:['evidence']}),saveDeviceValue:()=>{},renderBrandMark:()=>{},renderWorkStarterArt:()=>{},Notice:function(text){notices.push(text)},Menu:class{}};
 const View=new Function(...Object.keys(dependencies),code)(...Object.values(dependencies));const v=new View();
 document.body.replaceChildren();v.outputEl=document.createElement('div');document.body.append(v.outputEl);v.inputEl=document.createElement('textarea');v.inputEl.value='';v.busy=false;v.plugin={roleProfile:{derived_role:'individual_contributor',management_layers:0},settings:{},agentRuntime:{id:'codex'}};v.needsSetup=()=>false;v.app={};v.modelRegistry={primary:()=>({model:'default'})};v.prepareTaskRequest=(shown,instructions)=>{requests.push({shown,instructions});v.inputEl.value=shown};v.submitInput=()=>sent++;v.exportCurrentSessionAsDocx=()=>saved++;
 v.renderConversationHero();const buttons=[...v.heroEl.querySelectorAll('.marginalia-work-starters button')];const order=buttons.map(b=>b.textContent);v.openGuidedTask(a.taskById('meeting'));
 const goal=document.querySelector('textarea[aria-label="What do you need?"]');goal.value='Close the project meeting';goal.dispatchEvent(new Event('input'));
 const settings=[...goal.closest('div').parentElement.parentElement.querySelectorAll('.setting-item')];
 const stage=[...document.querySelectorAll('.setting-item')].find(e=>e.querySelector('.setting-item-name')?.textContent==='Meeting stage').querySelector('select');stage.value='after';stage.dispatchEvent(new Event('input'));
 [...document.querySelectorAll('button')].find(b=>b.textContent==='Prepare request').click();
 const prepared=requests[0];v.inputEl.value='';const output=document.createElement('div');document.body.append(output);v.renderTaskNextSteps(output);const controls=[...output.querySelectorAll('button')].map(b=>b.textContent);
 [...output.querySelectorAll('button')].find(b=>b.textContent==='Check evidence and gaps').click();
 const follow=requests.at(-1);v.inputEl.value='Do not overwrite';[...output.querySelectorAll('button')].find(b=>b.textContent==='Prepare a handoff').click();
 return {order,prepared,follow,controls,sent,notices,input:v.inputEl.value,workflow:v.guidedTask};
 },{ui:ui.outputFiles[0].text,code:compiled.code,names:I18N_NAMES});
 assert.deepEqual(result.order,['Summarize documents','Create a file','More']);assert.match(result.prepared.instructions,/close the meeting/);assert.match(result.prepared.shown,/Close the project meeting/);assert.equal(result.sent,0);assert.equal(result.workflow.id,'meeting');assert(result.controls.includes('Prepare a handoff'));assert(result.controls.includes('Save conversation as Word'));assert(result.controls.some(t=>t.startsWith('Next:')));assert.match(result.follow.instructions,/Guided task: meeting/);assert.equal(result.input,'Do not overwrite');assert(result.notices.length>0);
 }assert.deepEqual(errors,[]);
 }finally{await browser.close()}
});

test('subscription onboarding checks the selected runtime without requiring OpenCode',async t=>{
 let chromium;try{({chromium}=require(process.env.MARGINALIA_PLAYWRIGHT_MODULE||'playwright'));}catch{return t.skip('Playwright unavailable');}
 const source=await readFile('src/onboarding.ts','utf8');const parsed=ts.createSourceFile('onboarding.ts',source,ts.ScriptTarget.Latest,true);const cls=parsed.statements.find(n=>ts.isClassDeclaration(n)&&n.name?.text==='OnboardingModal');
 const {code}=await esbuild.transform(`${cls.getText(parsed).replace('export class','class')};return OnboardingModal;`,{loader:'ts'});
 const {installHost}=require('../scripts/qa/obsidian-host.cjs'),browser=await chromium.launch({headless:true});
 try{const page=await browser.newPage();await page.addInitScript(I18N_GLOBALS_SCRIPT);await page.evaluate(I18N_GLOBALS_SCRIPT);await page.evaluate(installHost);await page.addScriptTag({content:I18N_SCRIPT});
 const results=await page.evaluate(async ({code,names})=>{
 const Modal=window.require('obsidian').Modal;const results=[];
 for(const name of ['Codex','Claude Code']){
 let checked=0,openCode=0;
 const Onboarding=new Function('Modal','detectOpenCode','Notice','setIcon',...names,code)(Modal,async()=>{openCode++;throw Error('Must not require OpenCode')},function(){},()=>{},...names.map(n=>window.I18n[n]));
 const modal=new Onboarding({},()=>{},true,'',()=>{},{name,detect:async()=>{checked++;return {installed:true}}});document.body.append(modal.contentEl);modal.onOpen();await new Promise(r=>setTimeout(r,0));
 results.push({name,checked,openCode,text:modal.contentEl.textContent});modal.contentEl.remove();
 }return results;
 },{code,names:I18N_NAMES});
 for(const result of results){assert.equal(result.checked,1);assert.equal(result.openCode,0);assert(result.text.includes('Check '+result.name));assert(result.text.includes('See how it works'));}
 }finally{await browser.close()}
});
