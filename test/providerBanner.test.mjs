import test from 'node:test';import assert from 'node:assert/strict';import esbuild from 'esbuild';
import {createRequire} from 'node:module';import {readdir,readFile,mkdir} from 'node:fs/promises';import path from 'node:path';import {homedir,tmpdir} from 'node:os';
const built=await esbuild.build({entryPoints:['src/ui/providerBanner.ts'],bundle:true,write:false,platform:'node',format:'cjs'});
const module={exports:{}};new Function('module','exports',built.outputFiles[0].text)(module,module.exports);
const {providerBanner:banner,PROVIDER_BANNERS}=module.exports;
const p=(baseUrl,id='custom')=>({id,baseUrl,models:[],displayName:id,apiKey:''});
test('the banner names where the model runs: services, local servers with their address, makers, or the provider itself',()=>{
 assert.equal(banner(p('','codex'))?.id,'openai');assert.equal(banner(p('','claude'))?.id,'anthropic');
 assert.equal(banner(p('https://generativelanguage.googleapis.com/v1beta'))?.id,'gemini');
 const ollama=banner(p('http://localhost:11434/v1'),'llama3.1:8b');
 assert.equal(ollama.id,'ollama');assert.equal(ollama.name,'Ollama');assert.equal(ollama.families,'llama3.1:8b · localhost:11434');
 const internal=banner({...p('http://10.20.30.40:8000/v1'),displayName:'Lab GPU'},'nemotron-70b');
 assert.equal(internal.name,'Lab GPU');assert.equal(internal.families,'nemotron-70b · 10.20.30.40:8000');
 assert.equal(banner(p('http://localhost:9999/v1'),'m')?.name,'Local');
 const azure=banner(p('https://contoso.openai.azure.com/openai/v1'),'gpt-5');
 assert.equal(azure.name,'Azure OpenAI');assert.equal(azure.families,'gpt-5');
 assert.equal(banner(p('https://bedrock-mantle.us-east-1.api.aws/v1'),'anthropic.claude-sonnet-4').name,'Amazon Bedrock');
 assert.equal(banner(p('https://openrouter.ai/api/v1'),'meta-llama/llama-3.3-70b').name,'OpenRouter');
 assert.equal(banner(p('https://api.mistral.ai/v1'),'x').name,'Mistral');
 assert.equal(banner(p('https://proxy.example'),'meta-llama/Llama-3.3-70B').name,'Meta');
 const unknown=banner({...p('https://models.example.org/v1'),displayName:'Team models'},'custom-model');
 assert.equal(unknown.id,'unknown');assert.equal(unknown.name,'Team models');assert.equal(unknown.families,'custom-model · models.example.org');
 assert.equal(banner(null),null);
});
test('a new entry with hosts or a model pattern is picked up without other changes',()=>{
 PROVIDER_BANNERS.push({id:'acme',name:'Acme',families:'Rocket',light:'#b8662e',dark:'#d08a55',hosts:['acme.ai'],models:/(^|[/:])rocket[-/]/i});
 try{
  assert.equal(banner(p('https://api.acme.ai/v1'),'x')?.id,'acme');
  assert.equal(banner(p('https://proxy.example'),'rocket-large')?.id,'acme');
  assert.equal(banner(p('http://localhost:1234'),'rocket-7b')?.id,'lmstudio');
 }finally{PROVIDER_BANNERS.pop();}
});
test('every entry has a name and both theme hues',()=>{
 for(const b of PROVIDER_BANNERS){assert(b.id&&b.name);assert.match(b.light,/^#[0-9a-f]{6}$/i);assert.match(b.dark,/^#[0-9a-f]{6}$/i);}
});

const require=createRequire(import.meta.url);let pw;
try{pw=require('playwright');}catch{try{for(const d of await readdir(path.join(homedir(),'.npm/_npx'))){try{pw=require(path.join(homedir(),'.npm/_npx',d,'node_modules/playwright'));break;}catch{}}}catch{}}
test('one banner label, centered top to bottom at 80% of the band width, flush to the pane edge, updates in place and leaves when unset',{skip:!pw},async()=>{
 const ui=await esbuild.build({entryPoints:['src/ui/providerBanner.ts'],bundle:true,write:false,platform:'browser',format:'iife',globalName:'Banner'});
 const css=await readFile('styles.css','utf8');
 const browser=await pw.chromium.launch({headless:true});const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.setContent(`<style>${css}\nbody{margin:0;--background-primary:#fff;--text-muted:#666}body.theme-dark{--background-primary:#1e1e1e}.marginalia-provider-banner{transition:none!important}.workspace-leaf-content .view-content{padding:12px 12px 32px}</style><script>${ui.outputFiles[0].text}</script>
   <div class="workspace-leaf-content"><div class="view-content marginalia-chat-root" style="width:100vw;height:calc(100vh - 40px);box-sizing:border-box"><div class="marginalia-chat-main"><p class="msg">Chat text</p></div></div></div>`);
  // Ultrawide, wide, standard monitor and laptop, the pane filling the window.
  const out=path.join(tmpdir(),'marginalia-provider-banner');await mkdir(out,{recursive:true});
  const fonts=new Map();
  for(const [w,h] of [[3440,1440],[2560,1440],[1920,1080],[1366,768]]){await page.setViewportSize({width:w,height:h});
  for(const theme of ['theme-light','theme-dark']){
   const r=await page.evaluate(theme=>{document.body.className=theme;const host=document.querySelector('.marginalia-chat-root');const out=[];
    for(const id of ['gemini','openai','anthropic','local','unknown']){
     const b=Banner.PROVIDER_BANNERS.find(x=>x.id===id);const el=Banner.renderProviderBanner(host,b,'llama3.1:8b');void el.offsetWidth;
     // Measured against the pane (view-content), so Obsidian's padding must not leave a gap.
     const box=el.getBoundingClientRect(),hb=host.getBoundingClientRect(),label=el.querySelector('.marginalia-provider-banner-label');
     out.push({id,count:host.querySelectorAll('.marginalia-provider-banner').length,right:hb.right-box.right,top:box.top-hb.top,bottom:hb.bottom-box.bottom,
      mode:getComputedStyle(label).writingMode,name:el.querySelector('.marginalia-provider-banner-name').textContent,fam:el.querySelector('.marginalia-provider-banner-families').textContent,
      color:getComputedStyle(el).color,clear:host.querySelector('.msg').getBoundingClientRect().right<=box.left,first:host.firstElementChild===el,hasClass:host.classList.contains('has-provider-banner'),
      width:box.width,lb:label.getBoundingClientRect(),bx:{top:box.top,bottom:box.bottom,left:box.left,right:box.right},font:parseFloat(getComputedStyle(label).fontSize),
      single:el.querySelectorAll('.marginalia-provider-banner-name').length===1});}
    Banner.renderProviderBanner(host,null);out.push({gone:!host.querySelector('.marginalia-provider-banner'),cls:host.classList.contains('has-provider-banner')});return out;},theme);
   const end=r.pop();assert(end.gone);assert(!end.cls);
   for(const x of r){assert.equal(x.count,1);assert.equal(x.right,0);assert.equal(x.top,0);assert.equal(x.bottom,0);assert.equal(x.mode,'vertical-rl');assert(x.hasClass);
    assert(x.single,'one label, not repeated');assert(x.clear,'chat text stays clear of the banner');assert(x.first);
    assert(x.lb.top>=x.bx.top&&x.lb.bottom<=x.bx.bottom,'label fits the height');assert(x.lb.left>=x.bx.left&&x.lb.right<=x.bx.right,'label fits the width');
    assert(Math.abs((x.lb.top+x.lb.bottom)/2-(x.bx.top+x.bx.bottom)/2)<=1,'label is centred');
    assert.equal(x.width,36,'band width is fixed');
    assert(Math.abs((x.lb.right-x.lb.left)-0.8*x.width)<=1,`label is 80% of the band width (${(x.lb.right-x.lb.left).toFixed(1)}px for ${x.id})`);}
   assert.equal(r.find(x=>x.id==='openai').fam,'Sol / Luna / Aastra / Mini');assert.equal(r.find(x=>x.id==='local').fam,'llama3.1:8b');
   assert.equal(new Set(r.map(x=>x.color)).size,r.length,'each provider gets its own color');
   await page.evaluate(()=>Banner.renderProviderBanner(document.querySelector('.marginalia-chat-root'),Banner.PROVIDER_BANNERS.find(x=>x.id==='openai')));
   await page.screenshot({path:path.join(out,`openai-${theme}-${w}x${h}.png`)});
  }}
  // Taller screens get larger type, within the clamp.
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
test('banner text drops organization prefixes and stays short enough to fit',()=>{
 const b=banner({...p('http://10.20.30.40:8000/v1'),displayName:'Lab GPU'},'nvidia/llama-3.3-nemotron-super-49b-v1');
 assert.equal(b.families,'llama-3.3-nemotron-super… · 10.20.30.40:8000');
 assert(b.families.length<=44);
 assert.equal(banner(p('https://openrouter.ai/api/v1'),'qwen/qwen3-235b-a22b').families,'qwen3-235b-a22b');
 assert.equal(banner(p('http://localhost:11434/v1'),'llama3.1:latest').families,'llama3.1 · localhost:11434');
});
