import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
import esbuild from 'esbuild';
const root=await mkdtemp(path.join(os.tmpdir(),'capability-tests-'));
await esbuild.build({stdin:{contents:"export * from './src/agent/toolCapabilities'; export * from './src/agent/toolAttempts'; export * from './src/agent/subscriptionHostTools'; export * from './src/services/toolFailureMessage';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',outfile:path.join(root,'api.cjs')});
const api=createRequire(import.meta.url)(path.join(root,'api.cjs'));
test.after(()=>rm(root,{recursive:true,force:true}));
test('missing optional capabilities are findings; imports resolve from the actual working folder',async()=>{
 await mkdir(path.join(root,'node_modules','fixture'),{recursive:true});await writeFile(path.join(root,'node_modules','fixture','index.js'),'throw Error("must not execute imports")');
 const result=await api.checkToolCapabilities(root,['fixture','missing-fixture'],false,()=>null);
 assert.equal(result.ok,true);assert.equal(result.executables.ffmpeg.status,'not_detected');assert.equal(result.imports[0].locations[0].status,'resolved_not_loaded');assert.equal(result.imports[1].locations[0].status,'not_resolved');assert.equal(result.ffmpeg.status,'not_checked');
 await assert.rejects(api.checkToolCapabilities(root,['../../private'],false,()=>null),/import names/);
});
test('unsupported FFmpeg probes remain explicit findings',async()=>{
 const result=await api.checkToolCapabilities(root,[],true,name=>name==='ffmpeg'?process.execPath:null);
 assert.equal(result.ok,true);assert.equal(result.ffmpeg.encoders.status,'probe_failed');assert.equal(result.ffmpeg.filters.status,'probe_failed');
});
test('repeated failures stop, changed evidence and success permit progress',()=>{
 const attempts=new api.ToolAttempts();const key='session\ntool\ninput';attempts.failed(key,'missing');assert.equal(attempts.blocked(key),null);attempts.failed(key,'missing');assert.match(attempts.blocked(key),/not run again/);assert.equal(attempts.blocked(key+'changed'),null);attempts.clearScope('other');assert(attempts.blocked(key));attempts.clearScope('session');assert.equal(attempts.blocked(key),null);attempts.failed(key,'failed');attempts.succeeded(key);assert.equal(attempts.blocked(key),null);
});
test('Playwright missing-module diagnostic is not mislabeled as search syntax',()=>{
 const message=api.toolFailureMessage('bash',"Cannot find module 'playwright/test'\nNo tests found. Make sure arguments are regular expressions matching test files.");assert.match(message,/package import/);assert(!message.includes('search expression'));
 assert.match(api.toolFailureMessage('marginalia_search_text','regex parse error: unclosed character class'),/search expression/);
 assert.equal(api.toolFailureMessage('bash','parse error in configuration'), '');
 assert.match(api.toolFailureMessage('bash',"Requested output format 'null' is not known"),/exact executable/);
 assert.match(api.toolFailureMessage('bash','Invalid data found when processing input'),/previous step finished/);
 assert.match(api.toolFailureMessage('bash','Command timed out'),/20000/);
});
test('shell rejects seconds mistaken for milliseconds before running; repeated failures execute only twice',async()=>{
 const log=path.join(root,'invocations');const script=path.join(root,'fail.cjs');await writeFile(script,`require('fs').appendFileSync(${JSON.stringify(log)},'x');process.exit(1);`);
 const host=api.subscriptionHostTools({vaultPath:root},process.env);const command=`"${process.execPath}" "${script}"`;
 try{await assert.rejects(host.invoke('Bash',{command,timeout:20}),/milliseconds/);for(let i=0;i<2;i++)await assert.rejects(host.invoke('Bash',{command,timeout:20000}),/Exit 1/);await assert.rejects(host.invoke('Bash',{command,timeout:20000}),/not run again/);assert.equal(await readFile(log,'utf8'),'xx');}finally{await host.close();}
});
