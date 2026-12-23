import test from 'node:test';import assert from 'node:assert/strict';import esbuild from 'esbuild';
import {createRequire} from 'node:module';import {readdir,mkdir,readFile} from 'node:fs/promises';import path from 'node:path';import {homedir,tmpdir} from 'node:os';
const require=createRequire(import.meta.url);let pw;
try{pw=require('playwright');}catch{for(const d of await readdir(path.join(homedir(),'.npm/_npx')).catch(()=>[])){try{pw=require(path.join(homedir(),'.npm/_npx',d,'node_modules/playwright'));break;}catch{}}}
const built=await esbuild.build({entryPoints:['src/ui/brandMark.ts'],bundle:true,write:false,platform:'browser',format:'iife',globalName:'Marks'});
const css=await readFile('styles.css','utf8');
test('bundled provider artwork renders offline, switches and hides in both themes', {skip:!pw},async()=>{
 const browser=await pw.chromium.launch({headless:true});const page=await browser.newPage();const errors=[],requests=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith('data:'))requests.push(r.url());});
 const out=path.join(tmpdir(),'marginalia-provider-watermarks');await mkdir(out,{recursive:true});
 try{
 await page.setContent(`<style>${css}\nbody{margin:0;--text-muted:#666}body.theme-dark{background:#171717;--text-muted:#aaa}.host{width:600px;height:450px;position:relative;isolation:isolate;border:1px solid #888}</style><script>${built.outputFiles[0].text}</script><script>
 HTMLElement.prototype.createDiv=function(o){const e=document.createElement('div');e.className=o.cls;for(const [k,v]of Object.entries(o.attr||{}))e.setAttribute(k,v);this.append(e);return e;};
 const svg=function(tag,o){const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const[k,v]of Object.entries(o.attr||{}))e.setAttribute(k,v);this.append(e);return e;};HTMLElement.prototype.createSvg=svg;SVGElement.prototype.createSvg=svg;
 </script><div class="host"></div>`);
 for(const theme of ['theme-light','theme-dark'])for(const width of [390,1366]){
 await page.setViewportSize({width,height:900});await page.evaluate(({theme,width})=>{document.body.className=theme;document.querySelector('.host').style.width=Math.min(width-20,900)+'px';},{theme,width});
 for(const style of ['openai','anthropic','gemini','local','marginalia']){
 const result=await page.evaluate(style=>{const host=document.querySelector('.host');Marks.renderBrandMark(host,style);const wrap=host.firstElementChild,svg=wrap.querySelector('svg');return {count:host.children.length,style:wrap.dataset.watermark,svg:!!svg,hidden:getComputedStyle(wrap).display==='none',viewBox:svg.getAttribute('viewBox')};},style);
 assert.equal(result.count,1);assert.equal(result.style,style);assert(result.svg);assert(!result.hidden);assert(result.viewBox);
 await page.screenshot({path:path.join(out,`${style}-${theme}-${width}.png`)});
 if(width===1366){await page.locator('.marginalia-chat-empty-watermark').evaluate(el=>el.style.opacity='.35');await page.screenshot({path:path.join(out,`${style}-${theme}-inspection.png`)});}
 }
 await page.evaluate(()=>Marks.renderBrandMark(document.querySelector('.host'),'hidden'));
 assert.equal(await page.locator('.marginalia-chat-empty-watermark').isVisible(),false);
 }
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
 }finally{await browser.close();}
});
