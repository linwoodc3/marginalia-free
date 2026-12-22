import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import esbuild from 'esbuild';
const dir=await mkdtemp(path.join(os.tmpdir(),'completion-'));
await esbuild.build({entryPoints:['src/agent/openCodeRuntime.ts'],bundle:true,platform:'node',format:'cjs',outfile:path.join(dir,'runtime.cjs')});
const {OpenCodeRuntime}=createRequire(import.meta.url)(path.join(dir,'runtime.cjs'));
test.after(()=>rm(dir,{recursive:true,force:true}));
test('idle status settles the correct chat exactly once and flushes its final text',async()=>{
 let stream;
 const server=http.createServer((req,res)=>{
  if(req.url.startsWith('/event')){stream=res;res.writeHead(200,{'Content-Type':'text/event-stream'});res.write('data: {"type":"server.connected"}\n\n');return;}
  res.writeHead(204);res.end();
  for(const event of [
   {type:'message.updated',properties:{info:{id:'answer',role:'assistant'}}},
   {type:'message.part.updated',properties:{part:{id:'text',messageID:'answer',sessionID:'main',type:'text',text:'Finished answer'}}},
   {type:'session.status',properties:{sessionID:'other',status:{type:'idle'}}},
   {type:'session.status',properties:{sessionID:'main',status:{type:'idle'}}},
   {type:'session.idle',properties:{sessionID:'main'}}
  ])stream.write(`data: ${JSON.stringify(event)}\n\n`);
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const events=[];let settle;const done=new Promise(r=>settle=r);
 const live={config:{vaultPath:dir,provider:{id:'openai'},model:'gpt'},runtimeSessionId:'main',onEvent:e=>{events.push(e);if(e.type==='sessionEnded')settle();}};
 try{await new OpenCodeRuntime(()=>null).sendViaServer(live,{url:`http://127.0.0.1:${server.address().port}`,password:'fixture'},'hello',[]);await Promise.race([done,new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error('Chat did not settle')),1500);timer.unref();})]);assert.equal(events.filter(e=>e.type==='sessionEnded').length,1);assert.equal(events.find(e=>e.type==='textDelta').delta,'Finished answer');assert.equal(live.serverTurn,null);}finally{stream?.destroy();server.closeAllConnections();await new Promise(r=>server.close(r));}
});

test('missing optional Codex usage replies cannot hold a completed answer open',async()=>{
 await esbuild.build({entryPoints:['src/agent/codexAppServer.ts'],bundle:true,platform:'node',format:'cjs',outfile:path.join(dir,'codex.cjs')});
 const {runCodexAppTurn}=createRequire(import.meta.url)(path.join(dir,'codex.cjs'));
 const fixture=path.join(dir,'codex-fixture.cjs');
 await writeFile(fixture,`require('readline').createInterface({input:process.stdin}).on('line',line=>{const m=JSON.parse(line);if(m.id===undefined||m.method==='account/rateLimits/read')return;const result=m.method==='account/read'?{account:{type:'chatgpt'}}:m.method==='thread/start'?{thread:{id:'main'}}:{};console.log(JSON.stringify({id:m.id,result}));if(m.method==='turn/start')console.log(JSON.stringify({method:'turn/completed',params:{turn:{status:'completed'}}}));});`);
 const started=Date.now();
 const result=await runCodexAppTurn({executable:process.execPath,args:[fixture],cwd:dir,environment:process.env,threadId:null,model:'gpt',effort:'',instructions:'',prompt:'hello',attachments:[],onChild:()=>{},onEvent:()=>{},onSession:()=>{}});
 assert.equal(result.authMethod,'chatgpt');assert.equal(result.after,undefined);assert(Date.now()-started<6000,'Optional usage requests delayed completion');
});
