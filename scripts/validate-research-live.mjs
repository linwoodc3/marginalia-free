// Explicit, optional paid-provider proof. Never part of npm test. Credentials stay in memory.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
import esbuild from 'esbuild';
const settingsFile=process.argv[2];if(!settingsFile)throw new Error('Usage: node scripts/validate-research-live.mjs /path/to/plugin/data.json [output-directory]');
const root=process.cwd();const output=process.argv[3]??await fs.mkdtemp(path.join(os.tmpdir(),'marginalia-research-live-'));
await fs.mkdir(output,{recursive:true});const bundle=path.join(root,'.research-live.cjs');
await esbuild.build({stdin:{contents:"export * from './src/research/forum';export * from './src/research/engine';export * from './src/research/gateway';export * from './src/research/runtime';export * from './src/research/report';",resolveDir:root,loader:'ts'},bundle:true,platform:'node',format:'cjs',target:'node20',external:['sql.js'],outfile:bundle});
const require=createRequire(import.meta.url);const {openForum,DEFAULT_LIMITS,ForumGateway,ResearchEngine,liveExecutor,researchReport,digest}=require(bundle);
const settings=JSON.parse(await fs.readFile(settingsFile,'utf8'));const configured=(settings.providers??[]).filter(p=>p.apiKey);
const pairs=(process.env.MARGINALIA_LIVE_SINGLE_FAMILY==='1'?[['gemini',process.env.MARGINALIA_LIVE_GEMINI_MODEL??'models/gemini-2.5-flash']]:[['gpt','gpt-5-mini'],['gemini',process.env.MARGINALIA_LIVE_GEMINI_MODEL??'models/gemini-2.5-flash']]).map(([family,model])=>{const p=configured.find(p=>p.models.includes(model));if(!p)throw new Error(`No configured ${family} provider for live proof.`);return{family,providerId:p.id,model};});
const pluginDir=path.join(output,'runtime');await fs.mkdir(pluginDir,{recursive:true});await fs.copyFile(path.join(root,'marginalia-research-mcp.cjs'),path.join(pluginDir,'marginalia-research-mcp.cjs'));
const forum=await openForum(path.join(output,'research.sqlite'),path.join(root,'node_modules/sql.js/dist/sql-wasm.wasm'));const gateway=new ForumGateway(forum);await gateway.start();
const question='Use a concise ledger: two or three quoted evidence records, one claim, one testable hypothesis, one qualified discovery, then immediately call research_submit_report. Compare all supplied samples and discover a testable relationship or contradiction not stated explicitly. Do not infer causation. Investigate competing explanations and qualify what is and is not supported. Keep the investigation concise. Independent reviewers should verify the numeric relationship and source inconsistency; no minimum criticism is required.';
const t=forum.create('live-synthetic-validation',question,pairs,{...DEFAULT_LIMITS,rounds:1,concurrency:2,invocations:14,minutes:12,taskSeconds:180,retries:1,contextChars:32000,outputChars:16000,python:false});
const sources={
 'measurements-a.csv':'sample,input,output,definition\nA,2,7,output measured in units\nB,4,13,output measured in units\nC,6,19,output measured in units\n',
 'measurements-b.csv':'sample,input,output,definition\nD,8,25,output measured in units\nE,10,31,output measured in units\nF,12,37,output measured in units\n',
 'notes.md':'The measurements were taken from six selected samples. There was no randomized intervention. A later note reports sample C output as 18 units instead of the 19 recorded in measurements-a.csv. The note provides no correction procedure. All timestamps and calibration information are missing. A common upstream mechanism could generate both measurements.'};
for(const [name,content]of Object.entries(sources))forum.add(t.id,'source',name,{content,hash:digest(content),originalPath:name},[]);
const engine=new ResearchEngine(forum,liveExecutor(forum,gateway,settings,pluginDir),(id,text)=>console.log(text));
try{
 await engine.start(t.id);
 if(forum.thread(t.id).status==='failed'){const tasks=forum.tasks(t.id);const unavailable=pairs.filter(f=>tasks.some(t=>t.family===f.family&&t.status==='failed')&&!tasks.some(t=>t.family===f.family&&t.status==='done'));if(unavailable.length===1&&tasks.some(t=>t.status==='done')){console.log('Continuing in explicitly recorded degraded validation: one provider is unavailable.');forum.disableFamily(t.id,unavailable[0].family,'Live validation provider unavailable; reduced independence is explicitly recorded.');await engine.start(t.id);}}
 await fs.writeFile(path.join(output,'record.json'),JSON.stringify(forum.export(t.id),null,2));await fs.writeFile(path.join(output,'report.md'),researchReport(forum,t.id));
 const state=forum.thread(t.id);const items=forum.items(t.id);const tasks=forum.tasks(t.id);
 const summary={thread:t.id,status:state.status,outcome:state.outcome,reason:state.stopReason,families:pairs.map(f=>f.family),completedTasks:tasks.filter(t=>t.status==='done').length,failedTasks:tasks.filter(t=>t.status==='failed').map(t=>({phase:t.phase,family:t.family,error:t.error})),records:Object.fromEntries(['evidence','claim','hypothesis','discovery','challenge','response','judgment','report'].map(kind=>[kind,items.filter(i=>i.kind===kind).length])),output};
 await fs.writeFile(path.join(output,'summary.json'),JSON.stringify(summary,null,2));console.log(JSON.stringify(summary,null,2));if(state.status!=='completed'||summary.failedTasks.length)process.exitCode=1;
}finally{await engine.shutdown();await gateway.close();forum.close();await fs.rm(bundle,{force:true});}
