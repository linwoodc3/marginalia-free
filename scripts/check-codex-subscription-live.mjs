/** A short live subscription/streaming check; no account email or credentials are logged. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import esbuild from 'esbuild';
const out=path.resolve('tmp-artifacts/codex-subscription-live');fs.mkdirSync(out,{recursive:true});
await esbuild.build({stdin:{contents:"export {SubscriptionRuntime} from './src/agent/subscriptionRuntime';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',outfile:path.join(out,'runtime.cjs')});
const {SubscriptionRuntime}=createRequire(import.meta.url)(path.join(out,'runtime.cjs'));
const vault=fs.mkdtempSync(path.join(os.tmpdir(),'marginalia-codex-subscription-'));
const runtime=new SubscriptionRuntime('codex',()=>({path:'',model:'default',effort:'low'}));let deltas=0,ended=false,streamedBeforeEnd=false;
try{
 await runtime.start({marginaliaSessionId:'subscription-proof',provider:{id:'codex',models:['default'],baseUrl:'',apiKey:''},model:'default',permissionProfile:'readOnly',vaultPath:vault,sessionDir:path.join(vault,'.obsidian','sessions'),vaultOnlyTempFiles:true},e=>{if(e.type==='textDelta'){deltas++;if(!ended)streamedBeforeEnd=true;}if(e.type==='sessionEnded')ended=true;});
 const timer=setTimeout(()=>void runtime.cancel('subscription-proof'),90000);
 try{await runtime.send('subscription-proof','Reply with three short sentences explaining that this is a subscription integration test. Do not use any tools.');}finally{clearTimeout(timer);}
 const state=await runtime.getState('subscription-proof');assert.equal(state.subscriptionUsage?.authMethod,'chatgpt');assert(streamedBeforeEnd);assert(ended);
 console.log(JSON.stringify({result:'PASS',streamingDeltas:deltas,subscription:state.subscriptionUsage},null,2));
}finally{await runtime.disposeAll();fs.rmSync(vault,{recursive:true,force:true});}
