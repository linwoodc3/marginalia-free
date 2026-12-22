import test from 'node:test';import assert from 'node:assert/strict';import esbuild from 'esbuild';
import {createRequire} from 'node:module';import {readdir,readFile,mkdir} from 'node:fs/promises';import path from 'node:path';import {homedir,tmpdir} from 'node:os';
const require=createRequire(import.meta.url);let pw;
try{pw=require('playwright');}catch{try{for(const d of await readdir(path.join(homedir(),'.npm/_npx'))){try{pw=require(path.join(homedir(),'.npm/_npx',d,'node_modules/playwright'));break;}catch{}}}catch{}}
const folder='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>';
const row=t=>`<div class="marginalia-history-row"><div class="marginalia-history-row-main"><div class="marginalia-history-row-title"><span class="marginalia-history-row-title-text">${t}</span></div></div><button class="marginalia-history-row-archive">…</button></div>`;
const html=`<div class="marginalia-chat-root"><div class="marginalia-history-sidebar" style="width:260px;height:640px"><div class="marginalia-history-list">
 <details class="marginalia-history-group is-projects" open><summary class="marginalia-history-group-label is-section" id="projects">Projects (2)</summary>
 <details class="marginalia-history-group is-project" open><summary class="marginalia-history-group-label is-folder" id="folder"><span class="marginalia-history-folder-icon">${folder}</span><span class="marginalia-history-folder-name">Q4 budget review</span><span class="marginalia-history-folder-count">2</span></summary>
  ${row('Reviewer comments on section 2')}${row('Baseline figures')}</details>
 <details class="marginalia-history-group is-project"><summary class="marginalia-history-group-label is-folder"><span class="marginalia-history-folder-icon">${folder}</span><span class="marginalia-history-folder-name">Hiring plan</span><span class="marginalia-history-folder-count">5</span></summary></details>
 </details>
 <details class="marginalia-history-group" open><summary class="marginalia-history-group-label is-section" id="today">Today</summary>
  <div id="long">${row('Summarize the three reviewer comments on section 2 and draft replies for each one')}</div><div id="short">${row('Draft agenda')}</div></details>
 <details class="marginalia-history-group" open><summary class="marginalia-history-group-label is-section">Yesterday</summary>${row('Compare vendor quotes')}</details>
</div></div></div>`;

test('history sidebar: three distinct text levels, and long titles scroll on hover only when clipped',{skip:!pw},async()=>{
 const ui=await esbuild.build({entryPoints:['src/ui/titleCarousel.ts'],bundle:true,write:false,platform:'browser',format:'iife',globalName:'Carousel'});
 const css=await readFile('styles.css','utf8');
 const browser=await pw.chromium.launch({headless:true});const page=await browser.newPage({viewport:{width:420,height:680}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const out=path.join(tmpdir(),'marginalia-history-sidebar');await mkdir(out,{recursive:true});
 try{
  for(const theme of ['theme-light','theme-dark']){
   await page.setContent(`<style>${css}\nbody{margin:0;font-family:sans-serif;font-size:15px;--background-primary:#fff;--background-secondary:#f6f6f6;--text-normal:#222;--text-muted:#666;--text-faint:#999;--background-modifier-border:#ddd;--interactive-accent:#7b6cd9}
    body.theme-dark{--background-primary:#1e1e1e;--background-secondary:#262626;--text-normal:#dcddde;--text-muted:#999;--text-faint:#666;--background-modifier-border:#333}.marginalia-history-sidebar{background:var(--marginalia-sidebar-bg)}</style>
    <script>${ui.outputFiles[0].text}</script><body class="${theme}">${html}<script>document.querySelectorAll('.marginalia-history-row').forEach(r=>Carousel.attachTitleCarousel(r,r.querySelector('.marginalia-history-row-title')));</script></body>`);
   const s=await page.evaluate(()=>{const cs=sel=>{const c=getComputedStyle(document.querySelector(sel));return {size:parseFloat(c.fontSize),weight:c.fontWeight,transform:c.textTransform,color:c.color};};
    return {section:cs('#projects'),date:cs('#today'),folder:cs('#folder'),chat:cs('#short .marginalia-history-row-title')};});
   // Section headings (Projects, dates) match each other and differ from folders and chats.
   assert.deepEqual(s.section,s.date);assert.equal(s.section.transform,'uppercase');assert(s.section.size<s.chat.size);
   assert.equal(s.folder.weight,'600');assert.equal(s.chat.weight,'400');assert.notEqual(s.folder.color,s.section.color);
   await page.screenshot({path:path.join(out,`sidebar-${theme}.png`)});
   // The Projects heading folds the whole list away and opens it again.
   await page.click('#projects');assert.equal(await page.locator('.is-projects .is-project').first().isVisible(),false,'Projects folds away');
   await page.click('#projects');assert.equal(await page.locator('.is-projects .is-project').first().isVisible(),true,'Projects opens again');
   await page.hover('#short .marginalia-history-row');
   assert.equal(await page.locator('#short .marginalia-history-row-title').evaluate(e=>e.classList.contains('is-carousel')),false,'a title that fits does not move');
   await page.hover('#long .marginalia-history-row');
   const moving=await page.locator('#long .marginalia-history-row-title').evaluate(e=>({on:e.classList.contains('is-carousel'),shift:e.style.getPropertyValue('--marginalia-title-shift'),anim:getComputedStyle(e.firstElementChild).animationName}));
   assert(moving.on);assert.match(moving.shift,/^-\d+px$/);assert.equal(moving.anim,'marginalia-title-carousel');
   await page.waitForTimeout(3500);await page.screenshot({path:path.join(out,`sidebar-${theme}-hover.png`)});
   await page.mouse.move(400,600);
   assert.equal(await page.locator('#long .marginalia-history-row-title').evaluate(e=>e.classList.contains('is-carousel')),false,'stops when the pointer leaves');
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
