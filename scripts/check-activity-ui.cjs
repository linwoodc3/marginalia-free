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
  window.require=name=>name==='obsidian'?obsidian:name==='fs/promises'?{stat:async p=>({isFile:()=>!p.includes('missing'),isDirectory:()=>false,size:100})}:name==='path'?path:name==='os'?{homedir:()=>'/tmp',tmpdir:()=>'/tmp',platform:()=> 'darwin'}:name==='util'?{promisify:fn=>async()=>({stdout:'',stderr:''})}:name==='crypto'?{randomUUID:()=>crypto.randomUUID()}:name==='electron'?{shell:{showItemInFolder:()=>{}},webUtils:{}}:{};
  window.process={platform:'darwin',env:{}};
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
 assert.equal(await page.locator('.marginalia-chat-activity-label').textContent(),'Thinking');
 assert.equal(await page.locator('.marginalia-chat-activity-label').evaluate(e=>getComputedStyle(e).animationDuration),'1.6s');
 assert(await page.locator('.marginalia-chat-activity-label').evaluate(e=>parseInt(getComputedStyle(e).fontWeight)>=600));
 await page.evaluate(()=>v.onAgentEvent({type:'toolStarted',toolCallId:'read-1',toolName:'read',args:{filePath:'/tmp/cases.csv'}}));
 assert.equal(await page.locator('.marginalia-chat-activity-label').textContent(),'Reading cases.csv');
 assert.equal(await page.locator('.marginalia-chat-activity-icon').getAttribute('data-activity-icon'), 'book-open');
 assert(await page.locator('.marginalia-chat-activity-icon svg').evaluate(e => Math.abs(e.getBoundingClientRect().height - parseFloat(getComputedStyle(e.parentElement).fontSize)) < 1));
 assert(await page.evaluate(()=>label===v.currentAssistantBubble.activity.label && initialY===label.getBoundingClientRect().y && shimmer===label.getAnimations()[0]));
 await page.locator('.marginalia-chat-tool-disclosure-toggle').click();
 assert.equal(await page.locator('.marginalia-chat-tool-disclosure-toggle').getAttribute('aria-expanded'),'true');
 await page.evaluate(()=>v.onAgentEvent({type:'toolProgress',toolCallId:'read-1',partialText:'Read 24 rows'}));
 assert.equal(await page.locator('.marginalia-chat-tool-output').textContent(),'Read 24 rows');
 await page.evaluate(()=>v.onAgentEvent({type:'toolStarted',toolCallId:'run-1',toolName:'bash',args:{command:'python analyze.py'}}));
 await page.evaluate(()=>v.onAgentEvent({type:'toolCompleted',toolCallId:'read-1',resultText:'Read complete'}));
 assert.equal(await page.locator('.marginalia-chat-activity-label').textContent(),'Running python');
 await page.evaluate(()=>{
   for(let i=0;i<2;i++){
     v.onAgentEvent({type:'toolStarted',toolCallId:'message-'+i,toolName:'send_message',args:{target:'reviewer'}});
     v.onAgentEvent({type:'toolCompleted',toolCallId:'message-'+i,resultText:'Message delivered'});
   }
 });
 assert.equal(await page.locator('.marginalia-chat-tool-header').last().getAttribute('data-activity-icon'),'message-circle');
 assert.equal(await page.locator('.marginalia-chat-task-label').last().textContent(),'Sending message');
 await page.evaluate(()=>v.onAgentEvent({type:'fileChanged',kind:'write',path:'/vault/case-report.html'}));
 await page.locator('.marginalia-chat-tool-disclosure-toggle').click();
 await page.mouse.move(1000,700);await page.screenshot({path:path.join(outputDir, 'dark-running.png')});
 const cardBackground = await page.locator('.marginalia-chat-artifact-card').evaluate(e=>getComputedStyle(e).backgroundColor);
 assert.notEqual(cardBackground,'rgba(0, 0, 0, 0)');
 await page.locator('.marginalia-chat-artifact-card').hover();assert.notEqual(await page.locator('.marginalia-chat-artifact-card').evaluate(e=>getComputedStyle(e).backgroundColor),cardBackground);
 await page.locator('.marginalia-chat-artifact-card').focus();await page.keyboard.press('Enter');assert.equal(await page.evaluate(()=>openedPath),'/vault/case-report.html');
 await page.evaluate(()=>{v.onAgentEvent({type:'toolCompleted',toolCallId:'run-1',resultText:'Done'});v.onAgentEvent({type:'thinkingDelta',delta:'Checking the result against the source.'})});
 await page.locator('.marginalia-chat-tool-disclosure-toggle').click();assert(await page.locator('.marginalia-chat-reasoning-toggle').isVisible());
 await page.locator('.marginalia-chat-reasoning-toggle').click();assert.equal(await page.locator('.marginalia-chat-reasoning-toggle').getAttribute('aria-expanded'),'true');
 await page.evaluate(()=>v.onAgentEvent({type:'textDelta',delta:'The report is ready.'}));assert.equal(await page.locator('.marginalia-chat-activity-label').textContent(),'Writing response');
 await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await page.locator('.marginalia-chat-activity-label').evaluate(e=>getComputedStyle(e).animationName),'none');
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.evaluate(() => {
  document.body.classList.replace('theme-dark', 'theme-light');
  document.documentElement.style.setProperty('--text-normal', '#222222');
  document.documentElement.style.setProperty('--text-muted', '#595959');
  document.documentElement.style.setProperty('--text-faint', '#737373');
  document.documentElement.style.setProperty('--background-primary', '#fafafa');
  document.documentElement.style.setProperty('--background-secondary', '#f3f3f3');
  document.documentElement.style.setProperty('--background-modifier-hover', '#eeeeee');
 });
 assert.equal(await page.locator('.marginalia-chat-activity-label').evaluate(e=>getComputedStyle(e).getPropertyValue('--marginalia-shimmer-highlight').trim()),'#c8c8c8');
 await page.screenshot({path:path.join(outputDir, 'light-running.png')});
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.screenshot({path:path.join(outputDir, 'light-expanded.png')});
 await page.setViewportSize({width:390,height:844});
 await page.screenshot({path:path.join(outputDir, 'compact.png')});
 assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
 assert(await page.locator('.marginalia-chat-artifact-card-name').evaluate(e => e.getBoundingClientRect().width > 80));
 await page.evaluate(()=>v.onAgentEvent({type:'sessionEnded'}));await page.waitForTimeout(50);assert.equal(await page.locator('.marginalia-chat-tool-disclosure-toggle').evaluate(e=>e.classList.contains('is-running')),false);
 assert.match(await page.locator('.marginalia-chat-activity-label').textContent(),/Worked for/);
 assert.equal(await page.evaluate(()=>openedPath),'/vault/case-report.html');
 assert.equal(await page.locator('.marginalia-chat-task-icon svg').count(), 4);
 assert.deepEqual(await page.evaluate(()=>savedEntries.at(-1).activity.steps.map(s=>s.icon)), ['book-open','terminal','message-circle','message-circle']);
 await page.evaluate(async()=>{
   const saved=savedEntries.at(-1);const replay=document.body.createDiv({cls:'marginalia-chat-messages'});replay.id='history-replay';
   await v.renderReplayedAssistantBubble(saved.text,replay,saved.activity);
 });
 assert.match(await page.locator('#history-replay .marginalia-chat-activity-label').textContent(),/Worked for/);
 assert.equal(await page.locator('#history-replay .marginalia-chat-tool-disclosure-toggle').getAttribute('aria-expanded'),'false');
 await page.locator('#history-replay .marginalia-chat-tool-disclosure-toggle').focus();await page.keyboard.press('Enter');
 assert.equal(await page.locator('#history-replay .marginalia-chat-task-icon svg').count(),4);
 assert.deepEqual(await page.locator('#history-replay .marginalia-chat-task-label').allTextContents(),['Reading cases.csv','Running python','Sending message','Sending message']);
 await page.evaluate(()=>document.querySelector('#history-replay').remove());
 for(const theme of ['theme-dark','theme-light']){
   await page.evaluate(theme=>{document.body.className=theme;const dark=theme==='theme-dark';for(const [key,value] of Object.entries({'--text-normal':dark?'#eeeeee':'#222222','--text-muted':dark?'#999999':'#595959','--background-primary':dark?'#191919':'#fafafa','--background-secondary':dark?'#222222':'#f3f3f3','--background-modifier-hover':dark?'#292929':'#eeeeee','--text-faint':dark?'#777777':'#737373'}))document.documentElement.style.setProperty(key,value)},theme);
   for(const width of [390,1024,1440]){
     await page.setViewportSize({width,height:900});
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
     await page.screenshot({path:path.join(outputDir,`timeline-finished-${theme}-${width}.png`)});
   }
 }
 await page.evaluate(()=>{
   v.onAgentEvent({type:'toolStarted',toolCallId:'plan-1',toolName:'todowrite',args:{todos:[{content:'Check sources',status:'completed'}]}});
   v.onAgentEvent({type:'toolCompleted',toolCallId:'plan-1',resultText:''});
 });
 assert.equal(await page.locator('.marginalia-chat-tool-header').last().getAttribute('data-activity-icon'),'list-checks');
 assert.equal(await page.locator('.marginalia-chat-task-label').last().textContent(),'Planning next steps');
 // Native deliverables reported by the document writer open without clicking a link.
 await page.evaluate(async()=>{
  v.onAgentEvent({type:'toolStarted',toolCallId:'native-write',toolName:'bash',args:{command:'node doc-tools.cjs docx-write args.json'}});
  v.onAgentEvent({type:'toolCompleted',toolCallId:'native-write',toolName:'bash',resultText:JSON.stringify({ok:true,outputPath:'/vault/brief.docx'})});
  await v.previewTurnDeliverable([...v.turnDeliverables],'Brief ready.','Create a brief',false);
 });
 assert.equal(await page.evaluate(()=>openedPath),'/vault/brief.docx');
 await page.evaluate(async()=>{window.openedPath=null;await v.previewTurnDeliverable(['/vault/brief.docx'],'Done','chat only please',false)});
 assert.equal(await page.evaluate(()=>openedPath),null);
 await page.evaluate(async()=>{await v.previewTurnDeliverable([], '[Template](template.docx) [Draft](brief.docx)', 'Create a brief', false, ['/vault/template.docx'])});
 assert.equal(await page.evaluate(()=>openedPath),'/vault/brief.docx');
 await page.evaluate(async()=>{window.openedPath=null;await v.previewTurnDeliverable([], '[Input file](template.docx)', 'Create a brief', false, ['/vault/template.docx'])});
 assert.equal(await page.evaluate(()=>openedPath),null);
 // Empty search results do not open a failure disclosure or count as an error.
 await page.evaluate(()=>{v.onAgentEvent({type:'toolStarted',toolCallId:'empty-search',toolName:'bash',args:{command:'rg needle .'}});v.onAgentEvent({type:'toolFailed',toolCallId:'empty-search',toolName:'bash',errorText:'Command failed with exit code 1'})});
 assert.equal(await page.locator('.marginalia-chat-tool-header').last().textContent(),'No matching text found');
 assert.equal(await page.locator('.marginalia-chat-tool-card').last().evaluate(e=>e.classList.contains('is-error')),false);
 // The existing automatic HTML preview path is still called by finalization.
 await page.evaluate(async () => {
  const noOp = () => {};
  for (const key of ['stopTypewriter','wireInlinePreviewClicks','linkifyFilesystemPaths','linkifyExternalUrls','collapseLongCodeBlocks','addCopyButton','addRetryButton']) v[key] = noOp;
  v.openPreview = async content => window.autoPreview = content;
  v.currentAssistantBuffer = '<!doctype html><html><head><title>Report</title></head><body><h1>Cases</h1></body></html>';
  await MarginaliaViewQA.MarginaliaView.prototype.finalizeAssistantText.call(v, v.currentAssistantBubble.bubble, v.currentAssistantBubble.textEl);
 });
 assert.equal(await page.evaluate(() => autoPreview.kind), 'html');
 assert.match(await page.evaluate(() => autoPreview.html), /<h1>Cases<\/h1>/);
 // Failed and stopped work must leave readable details and no running shimmer.
 await page.evaluate(() => {
  v.currentAssistantBubble = null; v.currentAssistantBuffer = ''; v.currentReasoningBuffer = ''; v.currentToolBlocks = new Map();
  v.onAgentEvent({type:'toolStarted',toolCallId:'fail-1',toolName:'bash',args:{command:'test'}});
  v.onAgentEvent({type:'toolFailed',toolCallId:'fail-1',errorText:'The check failed.'});
 });
 assert.equal(await page.locator('.marginalia-chat-tool-disclosure-toggle').last().getAttribute('aria-expanded'), 'true');
 assert.equal(await page.locator('.marginalia-chat-tool-card.is-error').count(), 1);
 await page.evaluate(() => v.finalizeAbandonedTurn());
 await page.waitForTimeout(20);
 assert.equal(await page.locator('.marginalia-chat-tool-disclosure-toggle').last().evaluate(e=>e.classList.contains('is-running')), false);
 // Real report iframe: links with target=_blank route through the shared file opener.
 await page.evaluate(()=>{const previous=window.require;window.require=name=>name==='url'?{fileURLToPath:u=>decodeURIComponent(new URL(u).pathname),pathToFileURL:p=>new URL('file://'+p)}:previous(name)});
 await page.addScriptTag({path:previewBundlePath});
 await page.evaluate(()=>{
  const preview=Object.create(MarginaliaPreviewQA.MarginaliaPreviewView.prototype);
  preview.bodyEl=document.body.createDiv({cls:'report-link-test'});
  window.reportOpened=[];preview.app={workspace:{getLeavesOfType:()=>[{view:{openFilesystemPath:async p=>reportOpened.push(p)}}]}};
  preview.current={kind:'html',title:'Review',absolutePath:'/vault/Reports/review.html',html:'<a id="response" href="file:///vault/Responses/Reviewer%20A.docx" target="_blank"><span>Response</span></a><a id="relative" href="../Responses/review.xlsx" target="_blank">Workbook</a><a id="anchor" href="#sources">Sources</a><div id="sources">Sources</div>'};
  preview.render();
 });
 const reportFrame=page.frameLocator('.report-link-test iframe');
 await reportFrame.locator('#response span').click();
 await reportFrame.locator('#relative').click();
 assert.deepEqual(await page.evaluate(()=>reportOpened),['/vault/Responses/Reviewer A.docx','/vault/Responses/review.xlsx']);
 assert.equal(await reportFrame.locator('#sources').count(),1);
 await page.evaluate(()=>document.querySelector('.report-link-test').remove());
 // Production starters and modal handlers: keep attachments, remember format,
 // preserve unsent text, and return a reviewable request without sending it.
 await page.evaluate(()=>{
   document.querySelector('.marginalia-chat-root').style.flexDirection='column';v.outputEl.empty();v.modelRegistry={primary:()=>({model:'qa'})};
   v.plugin.settings.preferredWorkFormat='docx';v.plugin.saveSettings=async()=>window.savedFormat=v.plugin.settings.preferredWorkFormat;
   v.inputEl=document.body.createEl('textarea',{cls:'qa-composer'});
   v.inputBaseHeightPx=32;v.closeSlashMenu=()=>{};v.updateSlashMenu=()=>{};
   v.pendingAttachments=[{name:'Weekly notes.docx'}];
   v.renderConversationHero();
 });
 await page.getByRole('button',{name:'Productivity report',exact:true}).click();
 await page.locator('.qa-work-modal').getByRole('button',{name:'Use in chat'}).click();
 assert.match(await page.evaluate(()=>qaNotices.at(-1)),/Describe/);
 await page.getByRole('textbox',{name:'What do you need?',exact:true}).fill('Weekly project update');
 await page.getByRole('textbox',{name:'Reporting period'}).fill('October 5–9');
 await page.getByRole('textbox',{name:'Who is it for?'}).fill('Project team');
 await page.getByRole('combobox',{name:'File format'}).selectOption('pptx');
 await page.locator('.qa-work-modal').getByRole('button',{name:'Use in chat'}).click();
 assert.equal(await page.locator('.qa-work-modal').count(),0);
 assert.match(await page.locator('.qa-composer').inputValue(),/Reporting period: October 5–9.*PowerPoint/s);
 assert.equal(await page.evaluate(()=>savedFormat),'pptx');
 assert.equal(await page.evaluate(()=>v.pendingAttachments[0].name),'Weekly notes.docx');
 await page.getByRole('button',{name:'Make a skill',exact:true}).click();
 assert.equal(await page.locator('.qa-work-modal').count(),0);
 assert.match(await page.evaluate(()=>qaNotices.at(-1)),/Send or clear/);
 await page.locator('.qa-composer').fill('');
 await page.getByRole('button',{name:'Make a skill',exact:true}).click();
 await page.getByRole('textbox',{name:'What should the skill do?'}).fill('Review our weekly briefs');
 await page.locator('.qa-work-modal').getByRole('button',{name:'Use in chat'}).click();
 assert.match(await page.locator('.qa-composer').inputValue(),/Do not save or activate it until I approve/);
 await page.locator('.qa-composer').fill('');
 await page.getByRole('button',{name:'Create a document',exact:true}).click();
 assert.equal(await page.getByRole('combobox',{name:'File format'}).inputValue(),'pptx');
 await page.locator('.qa-work-modal').getByRole('button',{name:'Cancel',exact:true}).click();
 assert.equal(await page.locator('.qa-composer').inputValue(),'');
 await page.evaluate(()=>{
   v.carouselEl=document.querySelector('.marginalia-chat-root').createDiv({cls:'marginalia-preview-carousel'});
   v.previewHistory=[{id:'qa-report',kind:'html',title:'Weekly report',content:{kind:'html',title:'Weekly report',html:'<p>Report</p>'}}];
   v.activePreviewHistoryId=null;v.openPreviewWithoutHistory=async content=>window.keyboardPreview=content.title;
   v.refreshCarousel();
 });
 await page.getByRole('button',{name:'Open Weekly report',exact:true}).focus();
 await page.keyboard.press('Enter');
 assert.equal(await page.evaluate(()=>keyboardPreview),'Weekly report');
 await page.evaluate(()=>{window.previewDetached=0;v.app.workspace={getLeavesOfType:()=>[{detach:()=>window.previewDetached++}]};});
 await page.getByRole('button',{name:'Remove Weekly report from previews',exact:true}).focus();
 await page.keyboard.press('Enter');
 assert.equal(await page.evaluate(()=>v.previewHistory.length),0);
 assert.equal(await page.evaluate(()=>v.activePreviewHistoryId),null);
 assert.equal(await page.evaluate(()=>previewDetached),1);
 assert.equal(await page.locator('.marginalia-carousel-tile').count(),0);
 await page.evaluate(()=>{v.previewHistory=[{id:'qa-report',kind:'html',title:'Weekly report',content:{kind:'html',title:'Weekly report',html:'<p>Report</p>'}}];v.refreshCarousel();});

 for(const theme of ['theme-light','theme-dark']){
   await page.evaluate(theme=>{document.body.className=theme;const dark=theme==='theme-dark';for(const [k,value]of Object.entries({'--text-normal':dark?'#eeeeee':'#222222','--text-muted':dark?'#999999':'#595959','--background-primary':dark?'#191919':'#fafafa','--background-secondary':dark?'#222222':'#f3f3f3','--background-modifier-hover':dark?'#292929':'#eeeeee','--text-faint':dark?'#777777':'#737373'}))document.documentElement.style.setProperty(k,value);},theme);
   for(const width of [390,1024,1440]){
     await page.setViewportSize({width,height:900});
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
     assert(await page.getByRole('button',{name:'Productivity report',exact:true}).isVisible());assert(await page.getByRole('button',{name:'Open Weekly report',exact:true}).evaluate(el=>el.getBoundingClientRect().height<60));
     await page.screenshot({path:path.join(outputDir,`work-starters-${theme}-${width}.png`)});
   }
 }
 await page.evaluate(()=>{
   document.body.replaceChildren();
   const root=document.body.createDiv({cls:'marginalia-chat-root'});root.style.height='600px';root.style.flexDirection='column';
   const q=Object.create(MarginaliaViewQA.MarginaliaView.prototype);window.q=q;
   q.containerEl=root;q.pendingAttachments=[];q.inputBaseHeightPx=44;q.composerExpanded=false;q.slashMenuItems=[];
   q.plugin={settings:{},pluginOperationActive:false};q.app={};q.busy=false;
   q.updateSlashMenu=()=>{};q.closeSlashMenu=()=>{};q.renderModelPickerRow=()=>{};
   q.submitInput=()=>{window.sentText=q.inputEl.value};q.renderInputRow(root);
   window.largePaste='  > Quoted source\nUser: previous chat\nAssistant: earlier answer\n```js\n'+ '  const text = "quoted 日本語";\n'.repeat(10000)+'```\n\n  ';
   q.inputEl.value=largePaste;q.inputEl.dispatchEvent(new Event('input'));q.inputEl.focus();q.inputEl.setSelectionRange(largePaste.length,largePaste.length);
 });
 const composer=page.getByRole('textbox',{name:'Message to Marginalia'});
 await composer.press('Enter');
 assert.equal(await composer.inputValue(),await page.evaluate(()=>largePaste+'\n'));
 assert.equal(await page.evaluate(()=>window.sentText),undefined);
 await composer.press('Control+Enter');
 assert.equal(await page.evaluate(()=>sentText),await composer.inputValue());
 const shortHeight=await composer.evaluate(el=>el.clientHeight);
 await page.getByRole('button',{name:'Expand message editor',exact:true}).click();
 assert(await composer.evaluate(el=>el.clientHeight)>shortHeight);
 await page.evaluate(()=>{q.inputEl.value='  code with ``` nested fence\n';q.inputEl.select();q.insertComposerBlock('code');});
 assert.match(await composer.inputValue(),/^````\n  code with ``` nested fence\n\n````$/);
 for(const width of [390,1024,1440]){
   await page.setViewportSize({width,height:900});
   assert(await page.getByRole('button',{name:'Send',exact:true}).isVisible());
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 await page.evaluate(async()=>{
   q.submitInput=MarginaliaViewQA.MarginaliaView.prototype.submitInput;
   q.shouldGateDirectAnswerRequest=()=>false;q.runAgentTurn=async text=>window.preservedText=text;
   q.inputEl.value=largePaste;await q.submitInput();
 });
 assert.equal(await page.evaluate(()=>preservedText),await page.evaluate(()=>largePaste));
 // The Word editor has its own end-to-end check: scripts/check-word-ui.cjs.
 await page.addScriptTag({path:presentationBundlePath});
 await page.evaluate(async()=>{
   document.body.replaceChildren();
   const view=Object.create(MarginaliaPresentationQA.PresentationEditorView.prototype);window.deckView=view;
   view.contentEl=document.body.createDiv();view.plugin={};view.slides=[{title:'Original title',bullets:['Evidence'],notes:'Source notes'}];view.baselineSlides=structuredClone(view.slides);view.editing=false;
   view.reviewComments=[{id:'cm',author:'Slide reviewer',date:'',text:'Add the source link',location:'Slide 1'}];
   await view.onOpen();view.renderSlides();
   view.setReviewSuggestions([{id:'slide-edit',category:'Slide 1',reason:'Clarify the title',original:'Original title',replacement:'Suggested title'}]);
 });
 assert.match(await page.locator('.marginalia-document-review').textContent(),/Slide reviewer.*Add the source link/s);
 assert.match(await page.locator('.marginalia-document-review').textContent(),/Suggested title/);
 assert.equal(await page.getByRole('button',{name:'Accept into reviewed copy',exact:true}).count(),0);
 await page.getByRole('button',{name:'Edit in Marginalia',exact:true}).click();
 await page.getByRole('textbox',{name:'Slide 1 title',exact:true}).fill('Edited title');
 assert.match(await page.locator('.marginalia-document-review').textContent(),/Slide 1 · Before.*Original title.*Slide 1 · After.*Edited title/s);
 for(const width of [390,1024,1440]){
   await page.setViewportSize({width,height:900});
   assert(await page.getByRole('textbox',{name:'Slide 1 title',exact:true}).isVisible());
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 await page.evaluate(()=>{
   document.body.replaceChildren();
   const preview=Object.create(MarginaliaPreviewQA.MarginaliaPreviewView.prototype);
   preview.bodyEl=document.body.createDiv();preview.reviewDecisions=new Map();preview.selectedReviewSuggestions=new Set(['slide-edit']);preview.reviewDisplayMode='detailed';
   preview.renderReview([{id:'slide-edit',category:'Slide 1',reason:'Clarify',original:'Before',replacement:'After'}],'Deck.pptx');
 });
 assert(await page.getByRole('button',{name:'Accept all',exact:true}).isDisabled());
 assert(await page.getByRole('button',{name:'Accept selected',exact:true}).isDisabled());
 assert(await page.getByRole('button',{name:'Accept',exact:true}).isDisabled());
 // Portable catalogue: all icons render offline, filter and switch themes.
 await page.setContent(fs.readFileSync(path.join(root,'../move_ready/portable-icons/marginalia/task-icons/index.html'),'utf8'));
 assert.equal(await page.locator('article svg').count(),115);
 await page.getByRole('searchbox',{name:'Find an icon'}).fill('email');
 assert(await page.locator('article:visible').count()>0);
 assert(await page.locator('article:visible').count()<115);
 await page.getByRole('searchbox',{name:'Find an icon'}).fill('');
 for(const theme of ['light','dark']){
   await page.evaluate(theme=>document.documentElement.style.colorScheme=theme,theme);
   await page.setViewportSize({width:1024,height:900});
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.screenshot({path:path.join(outputDir,`portable-icons-${theme}.png`),fullPage:true});
 }
 await page.getByRole('button',{name:'Switch theme'}).click();
 assert.equal(await page.evaluate(()=>document.documentElement.style.colorScheme),'light');
 assert.deepEqual(errors,[]);console.log('Activity lifecycle, report links, document/report/skill starters, remembered formats, unsent text, attachments, keyboard access, long-message composer, document and slide suggestion panels, PowerPoint before/after edits, search and 390/1024/1440px light/dark checks passed.');await browser.close();
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(browser)await browser.close()});
