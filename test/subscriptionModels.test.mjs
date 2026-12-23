import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, writeFile, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import esbuild from 'esbuild';
import { scriptProgramsSkip } from './helpers/scriptPrograms.mjs';
import {I18N_NAMES,I18N_SCRIPT} from './helpers/i18nBundle.mjs';
import { I18N_GLOBALS_SCRIPT } from './helpers/i18nGlobals.mjs';
const dir=await mkdtemp(path.join(tmpdir(),'subscription-models-'));
await esbuild.build({entryPoints:['src/agent/subscriptionModels.ts'],outfile:path.join(dir,'models.cjs'),bundle:true,platform:'node',format:'cjs',external:['obsidian','electron'],logLevel:'silent'});
const {readCodexModels,listSubscriptionModels,codexStoppedError}=createRequire(import.meta.url)(path.join(dir,'models.cjs'));
test.after(()=>rm(dir,{recursive:true,force:true}));
const executable=path.join(dir,'codex');
await writeFile(executable,`#\u0021${process.execPath}
if(process.argv.includes('--stdio')){console.error("error: unexpected argument '--stdio' found");process.exit(2);}
const rl=require('readline').createInterface({input:process.stdin});
rl.on('line',line=>{const m=JSON.parse(line);if(!m.id)return;let result={};
if(m.method==='account/read')result={account:{type:process.env.TEST_AUTH||'chatgpt'}};
if(m.method==='model/list')result=m.params.cursor?{data:[{model:'model-b',displayName:'Model B'}]}:{data:[{model:'model-a',displayName:'Model A'},{model:'hidden',hidden:true}],nextCursor:'page2'};
if(!['initialize','account/read','model/list'].includes(m.method))process.exit(4);
console.log(JSON.stringify({id:m.id,result}));});`,{mode:0o755});
test('Codex picker reads paginated signed-in catalog without inference',{skip:scriptProgramsSkip},async()=>{
 assert.deepEqual(await readCodexModels(executable,process.env),[{id:'model-a',label:'Model A'},{id:'model-b',label:'Model B'}]);
 await assert.rejects(readCodexModels(executable,{...process.env,TEST_AUTH:'apiKey'}),/Sign in with ChatGPT/);
 assert.deepEqual((await listSubscriptionModels('claude')).map(m=>m.id),['opus','sonnet','haiku']);
});

test('no Codex app-server launch passes --stdio (Codex 0.114 rejects it; stdio is the default)',async()=>{
 for(const f of ['src/agent/subscriptionModels.ts','src/agent/subscriptionRuntime.ts','src/agent/codexBrowserSignIn.ts']){
  assert.doesNotMatch(await readFile(f,'utf8'),/'app-server',\s*'--stdio'/,f);
 }
});

test('Codex model list reports why Codex quit',{skip:scriptProgramsSkip},async()=>{
 const quitter=path.join(dir,'codex-old');
 await writeFile(quitter,`#\u0021${process.execPath}\nconsole.error("error: unrecognized subcommand 'app-server'");process.exit(2);`,{mode:0o755});
 await assert.rejects(readCodexModels(quitter,process.env),/Update Codex.*unrecognized subcommand/);
 assert.match(codexStoppedError(1,'Error: failed to load config\nbad key').message,/exit 1\)\. Codex said: Error: failed to load config bad key/);
 assert.equal(codexStoppedError(null,'').message,'Codex stopped while loading models.');
});

test('chat picker switches subscription models, preserves custom choices, and refuses busy changes',async t=>{
 let chromium;try{({chromium}=createRequire(import.meta.url)(process.env.MARGINALIA_PLAYWRIGHT_MODULE||'playwright'));}catch{return t.skip('Playwright unavailable');}
 const source=await readFile('src/view.ts','utf8');
 const methods=source.slice(source.indexOf('  private modelPickerRequest ='),source.indexOf('  /**\n   * Entry point for other views'));
 const {code}=await esbuild.transform(`class View {${methods}};return View;`,{loader:'ts'});
 const browser=await chromium.launch({headless:true});
 try{const page=await browser.newPage();await page.addInitScript(I18N_GLOBALS_SCRIPT);await page.evaluate(I18N_GLOBALS_SCRIPT);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 for(const width of [390,1280,1920]){
 await page.setViewportSize({width,height:800});await page.addScriptTag({content:I18N_SCRIPT});
 const result=await page.evaluate(async ({code,names})=>{
 HTMLElement.prototype.empty=function(){this.replaceChildren()};
 HTMLElement.prototype.createEl=function(tag,o){const e=document.createElement(tag);e.textContent=o.text;e.value=o.value;this.append(e);return e};
 const notices=[],switches=[];let busy=false;
 const View=new Function('listSubscriptionModels','Notice',...names,code)(async()=>[{id:'model-a',label:'Model A'},{id:'model-b',label:'Model B'}],function(message){notices.push(message)},...names.map(n=>window.I18n[n]));
 const view=new View();view.plugin={agentRuntime:{id:'codex',name:'Codex',async setModel(id,m){if(busy)throw Error('Wait for the current reply to finish.');switches.push(m.modelId)}},settings:{agentRuntime:{codexModel:'custom'}},async saveSettings(){}};
 view.modelRegistry={primary:()=>({provider:{id:'subscription-codex'},model:view.plugin.settings.agentRuntime.codexModel||'default'}),update(){}};
 view.providerSelect=document.createElement('select');view.modelSelect=document.createElement('select');document.body.replaceChildren(view.providerSelect,view.modelSelect);
 view.refreshStatus=()=>{};view.printSystemNote=()=>{};view.agentSessionId='session';view.pluginDirPath=()=>'/vault/.obsidian/plugins/marginalia';view.usesCliSignIn=()=>true;view.currentSessionRecord=()=>undefined;view.refreshWatermark=()=>{};
 view.refreshModelPickers();await new Promise(r=>setTimeout(r,0));
 const initial=[...view.modelSelect.options].map(o=>o.value);const selected=view.modelSelect.value;
 view.modelSelect.value='model-b';await view.applyModelPickerSelection();
 busy=true;view.modelSelect.value='model-a';await view.applyModelPickerSelection();
 return {initial,selected,disabled:view.modelSelect.disabled,model:view.plugin.settings.agentRuntime.codexModel,value:view.modelSelect.value,switches,notices};
 },{code,names:I18N_NAMES});
 assert.deepEqual(result.initial,['default','model-a','model-b','custom']);assert.equal(result.selected,'custom');assert.equal(result.disabled,false);assert.equal(result.model,'model-b');assert.equal(result.value,'model-b');assert.deepEqual(result.switches,['model-b']);assert.match(result.notices[0],/Wait/);
 }assert.deepEqual(errors,[]);
 }finally{await browser.close()}
});

test('Settings offers a model dropdown and recovers a failed catalog load with Refresh models', async t => {
 let chromium;try{({chromium}=createRequire(import.meta.url)(process.env.MARGINALIA_PLAYWRIGHT_MODULE||'playwright'));}catch{return t.skip('Playwright unavailable');}
 const source=await readFile('src/settings.ts','utf8');
 const method=source.slice(source.indexOf('  private renderSubscriptionRuntime('),source.indexOf('  private renderProviders('));
 const {code}=await esbuild.transform(`class Settings {${method}};return Settings;`,{loader:'ts'});
 const {installHost}=createRequire(import.meta.url)('../scripts/qa/obsidian-host.cjs');
 const browser=await chromium.launch({headless:true});
 try{
 const page=await browser.newPage();await page.addInitScript(I18N_GLOBALS_SCRIPT);await page.evaluate(I18N_GLOBALS_SCRIPT);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 for(const width of [390,1280,1920]){
 await page.setViewportSize({width,height:900});await page.evaluate(installHost);await page.addScriptTag({content:I18N_SCRIPT});
 const result=await page.evaluate(async ({code,names})=>{
 let loads=0,saves=0;const logins=[];
 const Settings=new Function('Setting','listSubscriptionModels','detectSubscriptionRuntime','subscriptionSignedIn','subscriptionEnvironment','engineDownloadUrl','openSignInTerminal','signInCommand','browserSignIn','shell','Notice','isPersonalEdition',...names,code)(window.require('obsidian').Setting,async()=>{if(++loads===1)throw Error('Temporary catalog failure');return [{id:'model-a',label:'Model A'},{id:'model-b',label:'Model B'}]},async()=>({installed:true,version:'test',executablePath:'/bin/codex'}),async()=>false,()=>({}),(kind)=>'https://example.test/'+kind,()=>{throw Error('Codex must not open a terminal')},()=>'/bin/codex login',async(kind,executable,ui)=>{logins.push(executable);ui.status.setText('Opening ChatGPT sign-in in your browser…');await ui.openUrl('https://auth.openai.com/test');await new Promise(r=>setTimeout(r,200));return true},{openExternal:async()=>{}},function(){},()=>true,...names.map(n=>window.I18n[n]));
 const settings=new Settings();settings.pluginDirPath=()=>'/vault/.obsidian/plugins/marginalia';settings.selectorText=key=>window.I18n.settingsSelectorCopy('en',key);settings.plugin={settings:{agentRuntime:{codexModel:'custom'}},async saveSettings(){saves++},scheduleConnectionCheck(){}};
 document.body.replaceChildren();const root=document.createElement('div');document.body.append(root);
 settings.renderSubscriptionRuntime(root,'codex',()=>{});await new Promise(r=>setTimeout(r,0));
 const signIn=[...root.querySelectorAll('.setting-item')].find(e=>e.querySelector('.setting-item-name')?.textContent==='Sign in');
 const signInVisible=signIn && getComputedStyle(signIn).display!=='none';
 signIn?.querySelector('button')?.click();
 const failed=root.textContent.includes('Could not load models: Temporary catalog failure');
 const model=[...root.querySelectorAll('.setting-item')].find(e=>e.querySelector('.setting-item-name')?.textContent==='Model').querySelector('select');
 const refresh=[...root.querySelectorAll('button')].find(b=>b.textContent==='Refresh models');refresh.click();await new Promise(r=>setTimeout(r,0));
 const options=[...model.options].map(o=>o.value),initial=model.value;
 model.value='model-b';model.dispatchEvent(new Event('input'));await new Promise(r=>setTimeout(r,0));
 const custom=[...root.querySelectorAll('.setting-item')].find(e=>e.querySelector('.setting-item-name')?.textContent==='Custom model').querySelector('input');
 return {failed,options,initial,selected:settings.plugin.settings.agentRuntime.codexModel,custom:custom.value,saves,refreshDisabled:refresh.disabled,loaded:root.textContent.includes('Models loaded from your ChatGPT-signed-in Codex CLI.'),signInVisible,logins,signInStarted:root.textContent.includes('Opening ChatGPT sign-in in your browser')};
 },{code,names:I18N_NAMES});
 assert.equal(result.failed,true);assert.deepEqual(result.options,['','model-a','model-b','custom']);assert.equal(result.initial,'custom');assert.equal(result.selected,'model-b');assert.equal(result.custom,'model-b');assert.equal(result.saves,1);assert.equal(result.refreshDisabled,false);assert.equal(result.loaded,true);assert.equal(result.signInVisible,true);assert.deepEqual(result.logins,['/bin/codex']);assert.equal(result.signInStarted,true);
 }assert.deepEqual(errors,[]);
 }finally{await browser.close()}
});
