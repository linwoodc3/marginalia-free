import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import esbuild from 'esbuild';
const require=createRequire(import.meta.url),dir=await mkdtemp(path.join(os.tmpdir(),'permission-explanation-'));
await esbuild.build({stdin:{contents:"export * from './src/agent/permissionExplanation';export * from './src/ui/permissionExplanation';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',outfile:path.join(dir,'api.cjs')});
const api=require(path.join(dir,'api.cjs'));test.after(()=>rm(dir,{recursive:true,force:true}));
const request={permission:'bash',message:'Run command',patterns:['node report.js']};
test('local explanation covers choices and uncertainty without inventing safeguards',()=>{
 const text=api.localPermissionExplanation(request,true,'This command needs an answer each time.');
 assert.match(text,/Allow once:/);assert.match(text,/Allow for this conversation:/);assert.match(text,/Always allow in this vault:/);assert.match(text,/Deny:/);assert.match(text,/cannot prove it is harmless/);assert.match(text,/does not answer/);
 assert(!api.localPermissionExplanation(request,false).includes('Always allow in this vault:'));
 const prompt=api.permissionExplanationPrompt({...request,patterns:['API_KEY=secret123 curl -H "Authorization: Bearer token123"']},text);assert(!prompt.includes('secret123'));assert(!prompt.includes('token123'));assert.match(prompt,/untrusted data/);
});
function fakeRuntime(mode='ok'){
 const state={calls:[],config:null,emit:null};const runtime={id:'fake',name:'Fake',async detect(){return {installed:true}},async start(config,emit){state.config=config;state.emit=emit;state.calls.push(['start',config.marginaliaSessionId]);return {id:config.marginaliaSessionId}},async send(id,prompt){state.calls.push(['send',id]);if(mode==='ok'){state.emit({type:'textDelta',delta:'Plain explanation'});state.emit({type:'sessionEnded',reason:'settled'});}if(mode==='tool')state.emit({type:'toolStarted',toolCallId:'tool'});},async cancel(id){state.calls.push(['cancel',id])},async dispose(id){state.calls.push(['dispose',id])}};return {runtime,state};
}
const config={marginaliaSessionId:'explanation-only',permissionProfile:'fullComputer',provider:{id:'fake'},model:'m',vaultPath:dir,sessionDir:dir,analysisMcpServerPath:'SHOULD_NOT_INHERIT',externalMcpServers:{secrets:{}},resumeRuntimeSessionId:'MAIN_SESSION',agentTeam:{agents:[]}};
test('isolated call uses a new read-only session with no tools, history, connectors or delegates',async()=>{
 const {runtime,state}=fakeRuntime();assert.equal(await api.runPermissionExplanation(runtime,config,'Explain',new AbortController().signal),'Plain explanation');assert.equal(state.config.permissionProfile,'readOnly');assert.deepEqual(state.config.toolPermissions,{'*':'deny'});assert.equal(state.config.resumeRuntimeSessionId,undefined);assert.equal(state.config.analysisMcpServerPath,undefined);assert.deepEqual(state.config.externalMcpServers,{});assert.equal(state.config.agentTeam,undefined);assert(state.calls.every(call=>call[1]==='explanation-only'));
});
test('timeout, cancellation and attempted tools never answer the working approval',async()=>{
 for(const mode of ['wait','tool']){const {runtime,state}=fakeRuntime(mode);await assert.rejects(api.runPermissionExplanation(runtime,config,'Explain',new AbortController().signal,20),mode==='tool'?/attempted an action/:/timed out/);assert(state.calls.some(c=>c[0]==='cancel'));}
 const {runtime,state}=fakeRuntime();const controller=new AbortController();controller.abort();await assert.rejects(api.runPermissionExplanation(runtime,config,'Explain',controller.signal),/cancelled/);assert(!state.calls.some(c=>c[0]==='start'));
});
let JSDOM;try{({JSDOM}=require(process.env.MARGINALIA_JSDOM_MODULE||'jsdom'))}catch{}
test('inline panel keeps decisions active, offers local fallback and discards late model responses',{skip:!JSDOM},async()=>{
 const dom=new JSDOM('<div id="card"><button id="allow">Allow once</button><button id="deny">Deny</button></div>');const old=globalThis.document;globalThis.document=dom.window.document;const card=document.getElementById('card');let calls=0,release,signal,pending=true;
 try{
  const panel=api.mountPermissionExplanation(card,{request,standing:false,isPending:()=>pending,explainModel:async(prompt,s)=>{calls++;signal=s;return new Promise(r=>release=r)}});
  const toggle=card.querySelector('.marginalia-permission-explain-toggle');toggle.click();assert.equal(calls,0);assert.equal(card.querySelector('.marginalia-permission-explanation').hidden,false);assert.match(card.textContent,/Deny:/);
  const ask=[...card.querySelectorAll('button')].find(b=>b.textContent==='Ask the model to explain');ask.click();assert.equal(calls,1);assert.equal(document.getElementById('allow').disabled,false);assert.equal(document.getElementById('deny').disabled,false);
  pending=false;panel.dispose();assert.equal(signal.aborted,true);release('LATE <script>bad</script>');await new Promise(r=>setImmediate(r));assert(!card.textContent.includes('LATE'));assert.equal(card.querySelector('.marginalia-permission-explanation'),null);
  const unavailable=api.mountPermissionExplanation(card,{request,standing:false,isPending:()=>true,explainModel:async()=>{throw Error('quota exhausted')}});card.querySelector('.marginalia-permission-explain-toggle').click();[...card.querySelectorAll('button')].find(b=>b.textContent==='Ask the model to explain').click();await new Promise(r=>setImmediate(r));assert.match(card.textContent,/local explanation is still available/);assert.equal(document.getElementById('allow').disabled,false);unavailable.dispose();
 }finally{dom.window.close();if(old===undefined)delete globalThis.document;else globalThis.document=old;}
});

for (const message of ['Out of quota', 'HTTP 429: rate limit exceeded', 'HTTP 500: server error']) test(`${message}: isolated runtime failure cannot cancel the working session`, async () => {
 const {runtime,state}=fakeRuntime();runtime.send=async id=>{state.calls.push(['send',id]);state.emit({type:'runtimeError',message});};
 await assert.rejects(api.runPermissionExplanation(runtime,config,'Explain',new AbortController().signal),error=>error.message===message);
 await new Promise(r=>setImmediate(r));assert(state.calls.every(call=>call[1]==='explanation-only'));assert(state.calls.some(call=>call[0]==='dispose'));
});
test('quota, 429, 500 and broken explanation setup or cleanup leave Allow and Deny working',{skip:!JSDOM},async()=>{
 const dom=new JSDOM('<div id="card"><button id="allow">Allow once</button><button id="deny">Deny</button></div>');const old=globalThis.document;globalThis.document=dom.window.document;
 try{
  const card=document.getElementById('card');let allowed=0,denied=0;document.getElementById('allow').onclick=()=>allowed++;document.getElementById('deny').onclick=()=>denied++;
  const broken=api.protectApprovalExplanation(card,()=>{throw Error('Explanation setup failed')});broken.dispose();assert.match(card.textContent,/still allow or deny/);
  const cleanup=api.protectApprovalExplanation(card,()=>({dispose(){throw Error('Cleanup failed')}}));assert.doesNotThrow(()=>cleanup.dispose());
  for(const message of ['Out of quota','HTTP 429','HTTP 500']){
   const panel=api.protectApprovalExplanation(card,()=>api.mountPermissionExplanation(card,{request,standing:false,isPending:()=>true,explainModel:async()=>{throw Error(message)}}));
   card.querySelector('.marginalia-permission-explain-toggle').click();const ask=[...card.querySelectorAll('button')].find(b=>b.textContent==='Ask the model to explain');ask.click();await new Promise(r=>setImmediate(r));
   assert.match(card.textContent,/approval has not been answered/);document.getElementById('allow').click();document.getElementById('deny').click();panel.dispose();
  }
  assert.equal(allowed,3);assert.equal(denied,3);
 }finally{dom.window.close();if(old===undefined)delete globalThis.document;else globalThis.document=old;}
});
