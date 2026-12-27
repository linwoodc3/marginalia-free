import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import esbuild from 'esbuild';
const require=createRequire(import.meta.url), dir=await mkdtemp(path.join(tmpdir(),'source-basis-'));
const output=path.join(dir,'basis.cjs');
await esbuild.build({entryPoints:['src/ui/sourceBasis.ts'],bundle:true,platform:'node',format:'cjs',outfile:output});
const api=require(output);test.after(()=>rm(dir,{recursive:true,force:true}));
const record=(basis,id)=>({id,basis,status:basis==='evidence'?'verified':basis==='inference'?'inference_ok':basis,ok:true,label:basis,detail:'Source checks do not establish claim truth.',claim:`${basis} <img src=x onerror=alert(1)>`,source:basis==='evidence'?'records.md':undefined,quote:basis==='evidence'?'Recorded observations':undefined,from:basis==='inference'?['e']:undefined,rationale:'Why this premise or conclusion is used',sensitivity:basis==='assumption'?'Missing cases could reverse the conclusion':undefined,support_status:'unverified'});
const records=[record('evidence','e'),record('inference','i'),record('model_knowledge','m'),record('assumption','a')];
test('only actual source-check tool output becomes a basis record; missing basis is never guessed',()=>{
 assert.deepEqual(api.sourceBasisFromTool('marginalia_check_sources',JSON.stringify({ok:true,results:records})),JSON.parse(JSON.stringify(records)));
 assert.deepEqual(api.sourceBasisFromTool('mcp__marginalia__check_sources',JSON.stringify({content:[{type:'text',text:JSON.stringify({results:records})}]})),JSON.parse(JSON.stringify(records)));
 for(const name of ['bash','task','untrusted_check_sources'])assert.deepEqual(api.sourceBasisFromTool(name,JSON.stringify({results:records})),[]);
 for(const value of ['not JSON','{}','{"results":[{}]}'])assert.deepEqual(api.sourceBasisFromTool('marginalia_check_sources',value),[]);
});
test('citation disclosure stays absent without citations and surfaces only concrete checks',async()=>{
 const ref=(status,ref='records.md')=>({ref:{kind:status.startsWith('web_')?'url':'file',ref,label:ref},status,...(status==='found'?{where:`/vault/${ref}`}:{})});
 assert.equal(api.citationAuditPresentation([]),null);
 assert.deepEqual(api.citationAuditPresentation([ref('found'),ref('web_seen','https://example.com')]),{summary:'Citations checked · 2 sources available',problems:0});
 assert.deepEqual(api.citationAuditPresentation([ref('missing'),ref('web_not_seen','https://example.com')]),{summary:'Check citations · 2 of 2 need attention',problems:2});
 const view=await readFile('src/view.ts','utf8');
 assert.doesNotMatch(view,/No sources cited\. The basis is not recorded/);
 assert.match(view,/renderCitationAudit\(bubbleEl, audits/);
});
test('Show basis groups four categories, stays collapsed, escapes source content and replays saved records',async t=>{
 let chromium;try{({chromium}=require(process.env.MARGINALIA_PLAYWRIGHT_MODULE||'playwright'));}catch{return t.skip('Playwright unavailable');}
 const bundle=await esbuild.build({entryPoints:['src/ui/sourceBasis.ts'],bundle:true,platform:'browser',format:'iife',globalName:'Basis',write:false});
 const {installHost}=require('../scripts/qa/obsidian-host.cjs'), browser=await chromium.launch({headless:true});
 try{const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('requestfailed',r=>errors.push(r.url()));
 for(const width of [390,1280])for(const theme of ['theme-light','theme-dark']){
 await page.setViewportSize({width,height:900});await page.evaluate(installHost);
 await page.addStyleTag({content:await readFile('styles.css','utf8')});await page.addScriptTag({content:bundle.outputFiles[0].text});
 const result=await page.evaluate(({records,theme})=>{
 document.body.replaceChildren();document.body.className=theme;
 const parent=document.body.createDiv();let sources=0,guides=0;
 window.Basis.renderSourceBasis(parent,JSON.parse(JSON.stringify(records)),()=>sources++,()=>guides++);
 let details=parent.querySelector('details');const collapsed=!details.open;
 details.querySelector('summary').click();
 const guide=details.querySelector('a[href="#ask-it-to-show-its-basis"]');guide?.click();
 const headings=[...details.querySelectorAll('h4')].map(h=>h.textContent);
 const unsafe=details.querySelectorAll('img,script').length;
 const visible=details.open;const content=details.textContent;const overflow=details.scrollWidth>details.clientWidth+1;
 window.Basis.renderSourceBasis(parent,records);
 return {collapsed,visible,headings,unsafe,sources,guides,hasGuide:!!guide,content,overflow,count:parent.querySelectorAll('details').length};
 },{records,theme});
 assert(result.collapsed&&result.visible);assert.equal(result.overflow,false);assert.equal(result.count,1);assert.equal(result.unsafe,0);assert.equal(result.sources,1);assert.equal(result.guides,1);assert.equal(result.hasGuide,true);
 assert.deepEqual(result.headings,['Evidence','Inference from evidence','Model knowledge (parametric knowledge)','Assumptions']);
 assert.match(result.content,/Not rated: the agent did not say whether the source backs this claim/);assert.match(result.content,/Not checked against a source: this is background knowledge or an assumption/);assert.match(result.content,/could reverse/);
 }assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

test('each support status says in plain words what it means, and "unverified" never reads like a failed check',()=>{
 assert.match(api.claimSupportText('directly_supported','evidence'),/^Supported: the agent read the source/);
 assert.match(api.claimSupportText('supported_by_inference','evidence'),/follows from the source but the source does not state it/);
 assert.match(api.claimSupportText('contested','evidence'),/sources that disagree/);
 assert.match(api.claimSupportText('unsupported','evidence'),/does not back this claim up/);
 for(const status of [undefined,'unverified'])assert.match(api.claimSupportText(status,'evidence'),/Not rated.*for you to judge/);
 for(const basis of ['model_knowledge','general_knowledge','assumption'])assert.match(api.claimSupportText('directly_supported',basis),/Not checked against a source/);
});
