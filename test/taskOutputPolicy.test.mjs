import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import esbuild from 'esbuild';
const dir=await mkdtemp(path.join(tmpdir(),'output-policy-'));
await esbuild.build({entryPoints:['src/services/outputPolicy.ts'],bundle:true,platform:'node',format:'cjs',outfile:path.join(dir,'policy.cjs')});
const {withTaskOutputPolicy,TASK_OUTPUT_POLICY,HONESTY_POLICY}=createRequire(import.meta.url)(path.join(dir,'policy.cjs'));
test.after(()=>rm(dir,{recursive:true,force:true}));
test('policy preserves existing instructions and settings without duplication',()=>{
 const original={systemPromptAppend:'Existing rules.',model:'example'};
 const result=withTaskOutputPolicy(original);
 assert.equal(original.systemPromptAppend,'Existing rules.');assert.equal(result.model,'example');
 assert(result.systemPromptAppend.startsWith(original.systemPromptAppend));
 assert(result.systemPromptAppend.includes(TASK_OUTPUT_POLICY));
 assert(result.systemPromptAppend.includes(HONESTY_POLICY));
 assert.deepEqual(withTaskOutputPolicy(result),result);
 assert.equal(withTaskOutputPolicy({}).systemPromptAppend,[TASK_OUTPUT_POLICY,HONESTY_POLICY].join('\n\n'));
});
test('all concrete runtime entry points apply shared policy',async()=>{
 for(const name of ['piRuntime','openCodeRuntime','subscriptionRuntime']) {
  assert.match(await readFile(`src/agent/${name}.ts`,'utf8'),/async start\(config: AgentSessionConfig[^\n]+\{\s*config = withTaskOutputPolicy\(config\);/,name);
 }
});
test('a report someone else will receive is a requested page, with the writer triage kept off it',()=>{
 for(const phrase of ['weekly roll-up','report to the person\'s manager','upward-report','morning-rollup','org-brief','separate my-week page','with a status such as confirmed','never put in the report','not the report retyped']) assert(TASK_OUTPUT_POLICY.includes(phrase),phrase);
});
