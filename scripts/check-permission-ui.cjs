/**
 * Exercises the production view's activity event handlers in Chromium.
 * Obsidian/Node host APIs are adapted; no provider, vault or live app is touched.
 * Use an existing Playwright installation via MARGINALIA_PLAYWRIGHT_MODULE.
 */
const path = require('node:path');
const fs = require('node:fs');
const esbuild = require('esbuild');
const { chromium } = require(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const outputDir = path.resolve(process.env.MARGINALIA_UI_QA_DIR || path.join(root, 'tmp-artifacts/activity-ui'));
fs.mkdirSync(outputDir, { recursive: true });
const bundlePath = path.join(outputDir, 'view.js');
const previewBundlePath = path.join(outputDir, 'preview.js');
esbuild.buildSync({entryPoints:[path.join(root,'src/previewView.ts')],bundle:true,platform:'browser',format:'iife',globalName:'MarginaliaPreviewQA',outfile:previewBundlePath,external:['obsidian','electron','fs','fs/promises','path','url','os','child_process','crypto','util','http','https','zlib','stream','buffer','events','@anthropic-ai/sandbox-runtime'],loader:{'.txt':'text','.ttf':'base64','.html':'text'},logLevel:'warning'});
esbuild.buildSync({
  entryPoints: [path.join(root, 'src/view.ts')], bundle: true,
  platform: 'browser', format: 'iife', globalName: 'MarginaliaViewQA',
  outfile: bundlePath,
  external: ['obsidian', 'electron', 'fs', 'fs/promises', 'path', 'url', 'os', 'child_process', 'crypto', 'util', 'http', 'https', 'zlib', 'stream', 'buffer', 'events', '@anthropic-ai/sandbox-runtime'],
  loader: { '.txt': 'text', '.ttf': 'base64', '.html': 'text' }, logLevel: 'warning',
});
const presentationBundlePath = path.join(outputDir, 'presentation-editor.js');
esbuild.buildSync({entryPoints:[path.join(root,'src/presentationEditorView.ts')],bundle:true,platform:'browser',format:'iife',globalName:'MarginaliaPresentationQA',outfile:presentationBundlePath,external:['obsidian','electron','fs','fs/promises','path','url','os','child_process','crypto','util','http','https','zlib','stream','buffer','events','@anthropic-ai/sandbox-runtime'],loader:{'.txt':'text','.ttf':'base64','.html':'text'},logLevel:'warning'});
let browser;

const assert=require('node:assert/strict');
(async()=>{
 browser=await chromium.launch({headless:true}); const page=await browser.newPage({viewport:{width:1024,height:768}}); const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error('Browser error:',e.message)});page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});page.on('requestfailed',r=>errors.push(r.url()+': '+r.failure()?.errorText));
 await page.setContent('<body class="theme-dark"><div class="marginalia-chat-root"><div id="output" class="marginalia-chat-messages"></div></div></body>');
 await page.addStyleTag({path:path.join(root, 'styles.css')});
 await page.addStyleTag({content:`body{margin:0;padding:48px;font:16px Arial;background:var(--background-primary);color:var(--text-normal)}:root{--font-interface:Arial;--text-normal:#eeeeee;--text-muted:#999999;--text-faint:#777777;--background-primary:#191919;--background-secondary:#222;--background-modifier-hover:#292929;--background-modifier-border:#444;--interactive-accent:#8ea8dd;--marginalia-panel-border:#444}.marginalia-chat-root{max-width:780px;height:auto}.marginalia-chat-messages{padding:0;gap:12px}`});
 await page.evaluate(()=>{
  class Mock {};
  window.qaNotices=[];
  class Modal {
    constructor(app){this.app=app;this.contentEl=document.createElement('div');this.contentEl.className='qa-work-modal';}
    open(){document.body.append(this.contentEl);this.onOpen();}
    close(){this.onClose();this.contentEl.remove();}
  }
  class Setting {
    constructor(parent){this.settingEl=parent.createDiv({cls:'setting-item'});this.name=this.settingEl.createEl('label');}
    setName(text){this.name.textContent=text;return this;}
    setDesc(text){this.settingEl.createEl('p',{text});return this;}
    input(tag,callback){const el=this.settingEl.createEl(tag);el.setAttribute('aria-label',this.name.textContent);const c={inputEl:el,setPlaceholder:t=>{el.placeholder=t;return c},onChange:fn=>{el.addEventListener('input',()=>fn(el.value));return c}};callback(c);return this;}
    addText(fn){return this.input('input',fn);}
    addTextArea(fn){return this.input('textarea',fn);}
    addDropdown(fn){const el=this.settingEl.createEl('select');el.setAttribute('aria-label',this.name.textContent);const c={addOptions:options=>{for(const [value,text]of Object.entries(options)){const o=el.createEl('option',{text});o.value=value;}return c},setValue:v=>{el.value=v;return c},onChange:f=>{el.onchange=()=>f(el.value);return c}};fn(c);return this;}
    addButton(fn){const el=this.settingEl.createEl('button');const c={setButtonText:t=>{el.textContent=t;return c},setCta:()=>{el.classList.add('mod-cta');return c},setDisabled:v=>{el.disabled=v;return c},onClick:f=>{el.onclick=f;return c}};fn(c);return this;}
  }
  const path={sep:'/',relative:(p,c)=>c.startsWith(p+'/')?c.slice(p.length+1):c===p?'':'../'+c,basename:p=>p.split('/').pop(),dirname:p=>p.split('/').slice(0,-1).join('/'),extname:p=>{const n=p.split('/').pop();return n.includes('.')?'.'+n.split('.').pop():''},join:(...p)=>p.join('/'),resolve:(...p)=>p.join('/'),isAbsolute:p=>p.startsWith('/')};
  const obsidian=new Proxy({Modal,Setting,Notice:class{constructor(text){qaNotices.push(text)}},setIcon:(el,name)=>{
    // Minimal outline SVG adapter for the host's Lucide setIcon API.
    const shapes = {
      search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>',
      terminal: '<rect x="2" y="3" width="20" height="18" rx="2"/><path d="m7 9 3 3-3 3M13 15h4"/>',
      file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6"/>',
    };
    el.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">'+(shapes[name]||'<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z"/>')+'</svg>';
  },normalizePath:p=>p,MarkdownRenderer:{render:async(app,text,el)=>el.textContent=text}}, {get:(o,k)=>o[k]||Mock});
  window.require=name=>name==='obsidian'?obsidian:name==='fs/promises'?{stat:async p=>({isFile:()=>!p.includes('missing'),isDirectory:()=>false,size:100})}:name==='path'?path:name==='os'?{homedir:()=>'/tmp',tmpdir:()=>'/tmp',platform:()=> 'darwin'}:name==='util'?{promisify:fn=>async()=>({stdout:'',stderr:''})}:name==='crypto'?{randomUUID:()=>crypto.randomUUID()}:name==='buffer'?{Buffer:window.Buffer}:name==='electron'?{shell:{showItemInFolder:()=>{}},webUtils:{}}:{};
  window.Buffer={from:s=>new TextEncoder().encode(s),isBuffer:()=>false};
  window.process={platform:'darwin',env:{}};
  window.createEl=(tag,options)=>{const holder=document.createElement('div');const e=holder.createEl(tag,options);e.remove();return e};window.createDiv=options=>createEl('div',options);
  HTMLElement.prototype.createEl=function(tag,options={}){const e=document.createElement(tag);if(options.cls)e.className=options.cls;if(options.text)e.textContent=options.text;for(const [k,v]of Object.entries(options.attr||{}))e.setAttribute(k,v);this.append(e);return e};
  HTMLElement.prototype.createDiv=function(options){return this.createEl('div',options)};
  HTMLElement.prototype.createSpan=function(options){return this.createEl('span',options)};
  HTMLElement.prototype.hide=function(){this.style.display='none'};HTMLElement.prototype.show=function(){this.style.display=''};
  HTMLElement.prototype.setText=function(text){this.textContent=text};HTMLElement.prototype.empty=function(){this.replaceChildren()};HTMLElement.prototype.addClass=function(c){this.classList.add(c)};HTMLElement.prototype.removeClass=function(c){this.classList.remove(c)};HTMLElement.prototype.hasClass=function(c){return this.classList.contains(c)};HTMLElement.prototype.toggleClass=function(c,v){this.classList.toggle(c,v)};HTMLElement.prototype.setAttr=function(k,v){this.setAttribute(k,v)};
 });
 await page.addScriptTag({path:bundlePath});
 await page.evaluate(()=>{
  const v=Object.create(MarginaliaViewQA.MarginaliaView.prototype);window.v=v;v.outputEl=document.querySelector('#output');v.currentAssistantBubble=null;v.currentAssistantBuffer='';v.currentReasoningBuffer='';v.currentToolBlocks=new Map();v.plugin={settings:{preferredWorkFormat:'docx',analytics:{enabled:false}},saveSettings:async()=>{}};v.app={};v.vaultBasePath=()=>'/vault';v.permissionProfile='readOnly';v.lastTurnPrompt='Create a report';v.busy=true;v.turnStartedAt=Date.now();v.autoRetryCount=0;v.messageQueue=[];v.stopBtn=document.createElement('button');v.scrollToBottom=()=>{};v.scrollResponseTextIntoView=()=>{};window.savedEntries=[];v.appendTranscript=async entry=>savedEntries.push(entry);v.finalizeAssistantText=async()=>{};v.setTruncatableOutput=(block,text)=>block.out.textContent=text;v.openFilesystemPath=async(p)=>window.openedPath=p;v.isPreviewableExtension=()=>true;v.queueTypewriter=(text,el)=>{v.currentAssistantBuffer+=text;el.textContent=v.currentAssistantBuffer};v.wireArtifactPath=(el,p)=>{el.classList.add('has-path');el.onclick=()=>{window.openedPath=p}};
  // Object.create bypasses the view constructor; initialize the newer
  // analytics/error-report host fields without replacing production handlers.
  v.pendingPermissionCards=new Map();v.pendingPermissionAnswers=new Map();v.permissionBatchEl=null;v.turnToolMeta=new Map();v.turnToolCalls=0;v.turnToolFailures=0;v.turnFilesChanged=0;
  v.plugin.errorLog={record:()=>{}};v.plugin.agentRuntime={id:'opencode'};v.errorLogContext=()=>({runtime:'opencode'});
  v.ensureAssistantBubble();window.label=v.currentAssistantBubble.activity.label;window.initialY=label.getBoundingClientRect().y;window.shimmer=label.getAnimations()[0];
 });

 await page.evaluate(()=>{
   v.currentAssistantBubble=null;v.outputEl.empty();v.agentSessionId='session-1';
   window.answers=[];window.persisted=null;
   v.plugin.agentRuntime.respondPermission=async(...args)=>answers.push(args);
   v.plugin.settings.savedPermissionApprovals=[];
   v.plugin.saveSettings=async()=>{persisted=JSON.stringify(v.plugin.settings)};
   window.request={type:'permissionRequested',requestId:'r1',permission:'bash',patterns:['git status'],always:['git *'],message:'Run git status'};
   v.renderPermissionCard(request);
 });
 for(const width of [390,1024,1440]){
   await page.setViewportSize({width,height:800});
   assert(await page.getByRole('button',{name:'Always allow in this vault',exact:true}).isVisible());
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.screenshot({path:path.join(outputDir,`permissions-${width}.png`),fullPage:true});
 }
 await page.getByRole('button',{name:'Always allow in this vault',exact:true}).click();
 await page.waitForFunction(()=>answers.length===1);
 assert.deepEqual(await page.evaluate(()=>answers[0]),['session-1','r1','always']);
 await page.evaluate(()=>{
   v.plugin.settings=JSON.parse(persisted);v.agentSessionId='session-2';v.outputEl.empty();
   v.renderPermissionCard({...request,requestId:'r2'});
 });
 await page.waitForFunction(()=>answers.length===2);
 assert.equal(await page.getByRole('button',{name:'Allow once',exact:true}).count(),0);
 await page.evaluate(()=>v.renderPermissionCard({...request,requestId:'r3',permission:'external_directory'}));
 assert.equal(await page.getByRole('button',{name:'Allow once',exact:true}).count(),1);
 await page.getByRole('button',{name:'Deny',exact:true}).click();
 await page.waitForFunction(()=>answers.length===3);
 await page.evaluate(()=>{v.outputEl.empty();v.plugin.settings.savedPermissionApprovals=[];v.renderPermissionCard({...request,requestId:'r4'});});
 assert.equal(await page.getByRole('button',{name:'Allow once',exact:true}).count(),1);
 await page.getByRole('button',{name:'Allow for this conversation',exact:true}).click();
 await page.waitForFunction(()=>answers.length===4);
 assert.deepEqual(await page.evaluate(()=>v.plugin.settings.savedPermissionApprovals),[]);
 await page.evaluate(()=>{v.outputEl.empty();v.plugin.saveSettings=async()=>{throw new Error('disk full')};v.renderPermissionCard({...request,requestId:'r5'});});
 await page.getByRole('button',{name:'Always allow in this vault',exact:true}).click();
 await page.waitForFunction(()=>qaNotices.length>0);
 assert.equal(await page.evaluate(()=>answers.length),4);
 assert.deepEqual(await page.evaluate(()=>v.plugin.settings.savedPermissionApprovals),[]);
 // Two helper agents ask at once: each card names its helper, and one bar answers both once.
 await page.evaluate(()=>{v.expirePermissionCards('reset');v.outputEl.empty();v.plugin.saveSettings=async()=>{};
   v.renderPermissionCard({...request,requestId:'h1',permission:'webfetch',patterns:['https://example.org'],always:['*'],subagent:'Check the sources'});
   v.renderPermissionCard({...request,requestId:'h2',subagent:'Read the survey files'});});
 assert(await page.getByText('Asked by a helper agent working on: Check the sources').isVisible());
 assert(await page.getByText('2 requests are waiting for you').isVisible());
 for(const width of [390,1024]){await page.setViewportSize({width,height:900});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:path.join(outputDir,`permissions-batch-${width}.png`),fullPage:true});}
 await page.getByRole('button',{name:'Allow all 2 once',exact:true}).click();
 await page.waitForFunction(()=>answers.length===6);
 assert.deepEqual(await page.evaluate(()=>answers.slice(4)),[['session-2','h1','once'],['session-2','h2','once']]);
 assert.equal(await page.locator('.marginalia-permission-batch').count(),0);
 assert.equal(await page.getByRole('button',{name:'Allow once',exact:true}).count(),0);
 // A single waiting card gets no batch bar; Deny all refuses every card.
 await page.evaluate(()=>{v.renderPermissionCard({...request,requestId:'h3'});});
 assert.equal(await page.locator('.marginalia-permission-batch').count(),0);
 await page.evaluate(()=>{v.renderPermissionCard({...request,requestId:'h4'});});
 await page.getByRole('button',{name:'Deny all 2',exact:true}).click();
 await page.waitForFunction(()=>answers.length===8);
 assert.deepEqual(await page.evaluate(()=>answers.slice(6).map(a=>a[2])),['reject','reject']);
 // A request that reaches Obsidian's settings is flagged, offered once only, and left out of the batch.
 await page.evaluate(()=>{v.expirePermissionCards('reset');v.outputEl.empty();
   v.renderPermissionCard({...request,requestId:'g1',patterns:['cat .obsidian/plugins/marginalia/data.json'],always:['cat *'],subagent:'Read settings'});
   v.renderPermissionCard({...request,requestId:'g2'});v.renderPermissionCard({...request,requestId:'g3'});});
 assert(await page.getByText(/touches Obsidian's settings folder/).isVisible());
 assert(await page.getByText('One request touches Obsidian\'s settings or the forum and needs its own answer.',{exact:false}).isVisible());
 await page.screenshot({path:path.join(outputDir,'permissions-guarded-390.png'),fullPage:true});
 await page.getByRole('button',{name:'Allow all 2 once',exact:true}).click();
 await page.waitForFunction(()=>answers.length===10);
 assert.deepEqual(await page.evaluate(()=>answers.slice(8).map(a=>a[1])),['g2','g3']);
 assert.equal(await page.locator('.marginalia-permission-card.is-guarded .marginalia-permission-actions button').count(),2,'guarded card waits with Allow once and Deny only');
 // The forum check under an answer: what goes beyond the forum, and where every claim stands.
 await page.evaluate(()=>{v.expirePermissionCards('reset');v.outputEl.empty();const bubble=v.outputEl.createDiv();window.bubble=bubble;
   v.drawForumStanding(bubble,{flags:[{post:'p-d6b27cfd56',title:'Crews began early in Riverbend',status:'narrow',why:'a checker found the source supports only part of the claim',sentence:'The agents concluded that crews moved ahead of schedule into Riverbend, which caused the rise.',problem:'beyond_status'},
     {post:'p-17d72a54e3',title:'No other disruptions',status:'verified',why:'every supporting quote was already known',sentence:'The agents discovered there were no other disruptions.',problem:'not_new'}],
     verified:[{post:'p-964e53632c',title:'Data confirms anomalous spike in Riverbend',isNew:true},{post:'p-17d72a54e3',title:'No other disruptions',isNew:false}],
     leads:[{post:'p-d6b27cfd56',title:'Crews began early in Riverbend',status:'narrow',why:''}],revised:2,unknownCitations:[]});});
 assert(await page.getByText('Goes beyond the forum: 2 statements in this answer claim more than the forum shows').isVisible());
 assert(await page.getByText(/stated as fact, but on the forum \(p-d6b27cfd56\) the source supports only part of it/).isVisible());
 assert(await page.getByText(/called new, but on the forum \(p-17d72a54e3\)/).isVisible());
 assert(await page.getByText('Where the forum stands: 2 verified (1 new), 1 not verified, 2 revised').isVisible());
 assert(await page.getByText(/Data confirms anomalous spike in Riverbend — new: no first answer had this evidence/).isVisible(),'the list starts open when something is flagged');
 for(const width of [390,1024]){await page.setViewportSize({width,height:900});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:path.join(outputDir,`forum-standing-${width}.png`),fullPage:true});}
 assert.deepEqual(errors,[]);
 console.log('Helper labels and batch allow/deny passed.');
 console.log('Approval persistence, new-session reuse, permission isolation, revocation, conversation-only approval, save failure, and 390/1024/1440px layout passed.');
 await browser.close();
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(browser)await browser.close()});
