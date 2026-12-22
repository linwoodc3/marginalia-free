import assert from 'node:assert/strict';
import test from 'node:test';
import {createRequire} from 'node:module';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import esbuild from 'esbuild';
const root=await mkdtemp(path.join(os.tmpdir(),'summary-vision-fanout-'));
await esbuild.build({entryPoints:['src/agent/multiModelOrchestrator.ts'],bundle:true,platform:'node',format:'cjs',outfile:path.join(root,'orchestrator.cjs'),plugins:[{name:'runtime-fixture',setup(build){
 build.onResolve({filter:/^\.\/openCodeRuntime$/},()=>({path:'runtime',namespace:'fixture'}));
 build.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`export class OpenCodeRuntime {async detect(){return {installed:true};} async start(_config,listener){this.listener=listener;return {id:'vision-session'};} async send(id,prompt,paths){globalThis.__visionAttachmentCall={id,prompt,paths};this.listener({type:'textDelta',delta:'Visual observations'});this.listener({type:'sessionEnded'});} async dispose(){}}`,loader:'js'}));
}}]});
const {runFanOut}=createRequire(import.meta.url)(path.join(root,'orchestrator.cjs'));
test.after(async()=>{delete globalThis.__visionAttachmentCall;await rm(root,{recursive:true,force:true});});
test('fan-out sends source image attachments to the native runtime and preserves their provenance',async()=>{
 const image=path.join(root,'source.png');await writeFile(image,'source image');
 const run=await runFanOut([{id:'visual-task',provider:{id:'provider',models:['vision']},model:'vision',prompt:'Inspect source figure',attachmentPaths:[image]}],{vaultPath:root,sessionDir:root,vaultOnlyTempFiles:true,permissionProfile:'readOnly',getOpenCodePathOverride:()=>''});
 assert.deepEqual(globalThis.__visionAttachmentCall.paths,[image]);
 assert.equal(run.outcomes[0].ok,true);
 const files=await readdir(run.runDir);
 const exchange=JSON.parse(await readFile(path.join(run.runDir,files.find(f=>f.endsWith('.json'))),'utf8'));
 assert.deepEqual(exchange.attachmentPaths,[image]);
 run.cleanup();
});
