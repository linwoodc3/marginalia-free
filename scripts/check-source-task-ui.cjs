/**
 * Exercises the production view's folder/file task picker in Chromium.
 * Obsidian/Node host APIs are adapted; no provider, vault or live app is touched.
 * Use an existing Playwright installation via MARGINALIA_PLAYWRIGHT_MODULE.
 */
const path = require('node:path');
const fs = require('node:fs');
const esbuild = require('esbuild');
const { chromium } = require(process.env.MARGINALIA_PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const outputDir = path.resolve(process.env.MARGINALIA_UI_QA_DIR || path.join(root, 'tmp-artifacts/source-task-ui'));
fs.mkdirSync(outputDir, { recursive: true });
const bundlePath = path.join(outputDir, 'view.js');
esbuild.buildSync({
  entryPoints: [path.join(root, 'src/view.ts')], bundle: true,
  platform: 'browser', format: 'iife', globalName: 'MarginaliaViewQA',
  outfile: bundlePath,
  external: ['obsidian', 'electron', 'fs', 'fs/promises', 'path', 'url', 'os', 'child_process', 'crypto', 'util', 'http', 'https', 'zlib', 'stream', 'string_decoder', 'buffer', 'events', '@anthropic-ai/sandbox-runtime'],
  loader: { '.txt': 'text', '.ttf': 'base64', '.html': 'text' }, logLevel: 'warning',
});
let browser;

const assert=require('node:assert/strict');
(async()=>{
 browser=await chromium.launch({headless:true}); const page=await browser.newPage({viewport:{width:1024,height:768}}); const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error('Browser error:',e.stack || e.message)});page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});page.on('requestfailed',r=>errors.push(r.url()+': '+r.failure()?.errorText));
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
    input(tag,callback){const el=this.settingEl.createEl(tag);el.setAttribute('aria-label',this.name.textContent);const c={inputEl:el,setValue:v=>{el.value=v;return c},setPlaceholder:t=>{el.placeholder=t;return c},onChange:fn=>{el.addEventListener('input',()=>fn(el.value));return c}};callback(c);return this;}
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
  window.require=name=>name==='obsidian'?obsidian:name==='fs/promises'?{stat:async p=>({isFile:()=>!p.includes('missing')&&!['/vault','/vault/Project','/vault/Empty'].includes(p),isDirectory:()=>['/vault','/vault/Project','/vault/Empty'].includes(p),size:100}),readdir:async p=>{if(p==='/vault/Unreadable')throw Error('Permission denied');return (p==='/vault'?[['Project',true],['Empty',true],['Unreadable',true],['notes.txt',false]]:p==='/vault/Project'?[['draft.md',false]]:[]).map(([name,folder])=>({name,isDirectory:()=>folder,isFile:()=>!folder}))}}:name==='path'?path:name==='os'?{homedir:()=>'/tmp',tmpdir:()=>'/tmp',platform:()=> 'darwin'}:name==='util'?{promisify:fn=>async()=>({stdout:'',stderr:''})}:name==='crypto'?{randomUUID:()=>crypto.randomUUID()}:name==='electron'?{shell:{showItemInFolder:()=>{}},webUtils:{},remote:{dialog:{showOpenDialog:async options=>{window.qaPickerOptions=options;return window.qaPickerResult||{canceled:true,filePaths:[]}}}}}:{};
  window.process={platform:'darwin',env:{}};window.Buffer={from:s=>new TextEncoder().encode(String(s)),isBuffer:()=>false};
  HTMLElement.prototype.createEl=function(tag,options={}){const e=document.createElement(tag);if(options.cls)e.className=options.cls;if(options.text)e.textContent=options.text;for(const [k,v]of Object.entries(options.attr||{}))e.setAttribute(k,v);this.append(e);return e};
  HTMLElement.prototype.createDiv=function(options){return this.createEl('div',options)};
  HTMLElement.prototype.createSpan=function(options){return this.createEl('span',options)};
  HTMLElement.prototype.hide=function(){this.style.display='none'};HTMLElement.prototype.show=function(){this.style.display=''};
  HTMLElement.prototype.setText=function(text){this.textContent=text};HTMLElement.prototype.empty=function(){this.replaceChildren()};HTMLElement.prototype.addClass=function(c){this.classList.add(c)};HTMLElement.prototype.removeClass=function(c){this.classList.remove(c)};HTMLElement.prototype.hasClass=function(c){return this.classList.contains(c)};HTMLElement.prototype.toggleClass=function(c,v){this.classList.toggle(c,v)};HTMLElement.prototype.setAttr=function(k,v){this.setAttribute(k,v)};
 });
 await page.addScriptTag({path:bundlePath});
 await page.evaluate(()=>{
   document.body.replaceChildren();
   const root=document.body.createDiv({cls:'marginalia-chat-root'});root.style.height='600px';root.style.flexDirection='column';
   const q=Object.create(MarginaliaViewQA.MarginaliaView.prototype);window.q=q;
   q.containerEl=root;q.pendingAttachments=[];q.inputBaseHeightPx=44;q.composerExpanded=false;q.slashMenuItems=[];
   q.plugin={settings:{},pluginOperationActive:false,onConnectionChange:()=>()=>{},connectionState:()=>({state:'ready',message:'Ready.'})};q.app={};q.busy=false;q.register=()=>{};q.warmUp=async()=>{};
   q.updateSlashMenu=()=>{};q.closeSlashMenu=()=>{};q.renderModelPickerRow=()=>{};
   q.submitInput=()=>{window.sentText=q.inputEl.value};q.renderInputRow(root);
 });
 const composer=page.getByRole('textbox',{name:'Message to Marginalia'});
 // Browse to a folder or file, then start through the real composer send entry point.
 await page.evaluate(()=>{q.vaultBasePath=()=>'/vault';q.inputEl.value='Summarize the sources';window.sentText=undefined;});
 await page.evaluate(()=>q.openSourceTask()); // the + menu's "Add a folder" item
 const sourceModal=page.locator('.marginalia-source-task-modal');
 await sourceModal.getByText('/vault',{exact:true}).waitFor();
 assert(await sourceModal.getByRole('button',{name:'Start task',exact:true}).isDisabled());
 await sourceModal.locator('.setting-item').filter({has:page.getByText('Project',{exact:true})}).getByRole('button',{name:'Open folder'}).click();
 await sourceModal.getByText('/vault/Project',{exact:true}).waitFor();
 await sourceModal.getByRole('button',{name:'Use this folder',exact:true}).click();
 assert.equal(await sourceModal.getByRole('textbox',{name:'What should Marginalia do?'}).inputValue(),'Summarize the sources');
 for(const theme of ['light','dark'])for(const width of [390,1024,1440]){
   await page.setViewportSize({width,height:900});await page.evaluate(theme=>document.body.className='theme-'+theme,theme);
   assert(await sourceModal.getByRole('button',{name:'Start task',exact:true}).isVisible());
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 await sourceModal.getByRole('button',{name:'Start task',exact:true}).click();
 await sourceModal.waitFor({state:'detached'});assert.match(await page.evaluate(()=>sentText),/Selected folder: \"\/vault\/Project\"/);
 await page.evaluate(()=>{q.inputEl.value='Compare this file';sentText=undefined;});
 await page.evaluate(()=>q.openSourceTask()); // the + menu's "Add a folder" item
 await sourceModal.getByText('/vault',{exact:true}).waitFor();
 await sourceModal.locator('.setting-item').filter({has:page.getByText('notes.txt',{exact:true})}).getByRole('button',{name:'Use file'}).click();
 await sourceModal.getByRole('button',{name:'Start task',exact:true}).click();
 await sourceModal.waitFor({state:'detached'});assert.match(await page.evaluate(()=>sentText),/Selected file: \"\/vault\/notes.txt\"/);
 await page.evaluate(()=>{q.inputEl.value='Keep this draft';sentText=undefined;qaPickerResult={canceled:true,filePaths:[]};});
 await page.evaluate(()=>q.openSourceTask()); // the + menu's "Add a folder" item
 await sourceModal.getByRole('button',{name:'Browse folders…',exact:true}).click();
 assert.deepEqual(await page.evaluate(()=>qaPickerOptions.properties),['openDirectory']);
 assert(await sourceModal.getByRole('button',{name:'Start task',exact:true}).isDisabled());
 await sourceModal.getByRole('button',{name:'Cancel',exact:true}).click();
 assert.equal(await composer.inputValue(),'Keep this draft');assert.equal(await page.evaluate(()=>sentText),undefined);
 await page.evaluate(()=>q.openSourceTask()); // the + menu's "Add a folder" item
 await sourceModal.getByText('/vault',{exact:true}).waitFor();
 await sourceModal.locator('.setting-item').filter({has:page.getByText('Unreadable',{exact:true})}).getByRole('button',{name:'Open folder'}).click();
 await sourceModal.getByText('Could not open this folder: Permission denied',{exact:true}).waitFor();
 await sourceModal.getByRole('button',{name:'Vault',exact:true}).click();
 await sourceModal.getByText('/vault',{exact:true}).waitFor();
 await sourceModal.getByRole('button',{name:'Use this folder',exact:true}).click();
 await composer.fill('Newer draft');
 await sourceModal.getByRole('button',{name:'Start task',exact:true}).click();
 assert.equal(await composer.inputValue(),'Newer draft');assert.equal(await page.evaluate(()=>sentText),undefined);
 assert.match(await page.evaluate(()=>qaNotices.at(-1)),/Your message changed/);
 await sourceModal.getByRole('button',{name:'Cancel',exact:true}).click();
 assert.deepEqual(errors,[]);console.log(JSON.stringify({scope:'Production folder/file picker and composer entry point; adapted Obsidian, filesystem and dialog APIs. No live provider or native OS dialog.',viewports:[390,1024,1440],themes:['light','dark'],checks:['folder navigation','folder task start','file task start','native picker cancel','draft preservation','read failure recovery','changed-draft guard'],errors}));await browser.close();
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(browser)await browser.close()});
