import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, writeFile, mkdir, symlink, rm, readFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const folder = await mkdtemp(path.join(os.tmpdir(), 'marginalia-reliability-'));
const require = createRequire(import.meta.url);
await Promise.all(['guard', 'search', 'reply', 'products', 'bridge', 'errors'].map((name, i) => esbuild.build({entryPoints:[['src/agent/destructiveGuard.ts', 'src/services/fileSearch.ts', 'src/services/responseDeliverable.ts', 'src/services/workProducts.ts', 'src/agent/openCodeBridge.ts', 'src/services/toolFailureMessage.ts'][i]],bundle:true,platform:'node',format:'cjs',minify:true,outfile:path.join(folder, `${name}.cjs`),external:['obsidian']})));
const guard = require(path.join(folder,'guard.cjs'));
const { searchTextFiles } = require(path.join(folder,'search.cjs'));
const { saveResponseDeliverable, responseFormat } = require(path.join(folder,'reply.cjs'));
const { preferredFormatGuidance } = require(path.join(folder,'products.cjs'));
const { buildOpenCodeConfig } = require(path.join(folder,'bridge.cjs'));
test.after(() => rm(folder,{recursive:true,force:true}));
// Match OpenCode's documented simple wildcard implementation, including optional trailing arguments.
function matches(command, pattern) {
 let expression = pattern.replaceAll('\\','/').replace(/[.+^${}()|[\]\\]/g,'\\$&').replace(/\*/g,'.*').replace(/\?/g,'.');
 if (expression.endsWith(' .*')) expression = expression.slice(0,-3)+'( .*)?';
 return new RegExp('^'+expression+'$','s').test(command.replaceAll('\\','/'));
}
test('ordinary absolute/home/vault subfolder cleanup is allowed while exact roots stay denied',()=>{
 const rules = guard.buildOpenCodeDenyGlobs(['/vault']);
 for(const cmd of ['rm -rf /tmp/scratch','rm -rf ~/scratch','rm -rf $HOME/scratch','rm -rf /vault/scratch','mv /vault/old.md /vault/new.md','cp new-model.md /vault/notes.md']) assert(!rules.some(p=>matches(cmd,p)),cmd);
 for(const cmd of ['rm -rf /','rm -rf ~','rm -rf $HOME','rm -rf "/vault"','mv /vault /backup']) assert(rules.some(p=>matches(cmd,p)),cmd);
});
test('minified generated hook protects literal root wildcards, quotes and chained commands without blocking children',async()=>{
 const source=guard.openCodeShellGuardSource(['/vault']);
 const plugin=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const hook=(await plugin.default())['tool.execute.before'];
 for(const cmd of ['rm -rf /*','rm -rf ~/*','echo okay; rm -rf /','rm -rf ./scratch && rm -rf /','rm -rf "/vault/"','Remove-Item -Recurse -Force C:\\']) await assert.rejects(hook({tool:'bash'},{args:{command:cmd}}),/blocked/,cmd);
 for(const cmd of ['rm -rf /tmp/scratch','rm -rf ~/scratch','rm -rf $HOME/scratch','rm -rf /vault/scratch','mv /vault/a /vault/b']) await hook({tool:'bash'},{args:{command:cmd}});
});
test('every config includes a loadable guard and cleans it with the existing instruction directory',async()=>{
 const result=buildOpenCodeConfig({id:'test',models:['test'],baseUrl:'http://localhost',displayName:'Test'},'test','fullComputer',undefined,folder,false);
 const config=JSON.parse(result.configJson);
 assert(result.instructionsDir);assert(config.plugin.some(p=>p.endsWith('/shell-guard.mjs')));
 const plugin=await import(config.plugin.at(-1));assert.equal(typeof (await plugin.default())['tool.execute.before'],'function');
 await rm(result.instructionsDir,{recursive:true,force:true});
});
test('bundled search handles literal punctuation, no matches, limits, binary files and symlinks without rg',async()=>{
 const root=path.join(folder,'search');await mkdir(root);
 await writeFile(path.join(root,'a.md'),'First\nA [literal] match\nAnother [literal] match');
 await writeFile(path.join(root,'binary'),'[literal]\0binary');
 await symlink(path.join(root,'a.md'),path.join(root,'linked.md'));
 const result=await searchTextFiles({root,query:'[literal]'});assert.equal(result.matches.length,2);assert.equal(result.matches[0].line,2);
 const empty=await searchTextFiles({root,query:'absent'});assert.deepEqual(empty.matches,[]);assert.equal(empty.message,'No matching text found.');
 const limited=await searchTextFiles({root,query:'[literal]',maxMatches:1});assert.equal(limited.matches.length,1);assert(limited.truncated);
 await assert.rejects(searchTextFiles({root:path.join(root,'missing'),query:'x'}),/ENOENT/);
});
test('chat discussion does not become a file because of a preferred format',()=>{
 for (const preferred of ['docx','xlsx','html']) {
  for (const request of ['Summarize the meeting','What chart should I use?','Suggest two chart types and a style. Wait for my choice before making it.','Review the attached email','Explain this Excel formula','Can you make a chart? Suggest options first.']) assert.equal(responseFormat(request,preferred),null,request);
 }
 assert.equal(responseFormat('create a PowerPoint deck','xlsx'),'pptx');
 assert.equal(responseFormat('Make a graphic from this report','xlsx'),'html');
 assert.equal(responseFormat('Write a report for my manager','xlsx'),'docx');
 assert.equal(responseFormat('chat only please','docx'),null);
 const guidance=preferredFormatGuidance('xlsx');
 assert.match(guidance,/Answer questions.*in chat/);assert.match(guidance,/tie-breaker/);assert.match(guidance,/Never put a prose chat answer/);assert.match(guidance,/Preview next to chat/);
});
test('reply fallback retains all prose and sources, uses separate paths, and surfaces writer errors',async()=>{
 const text='# Draft\n\nEvidence [source](source.md)\n\n| A | B |\n|---|---|\n| 1 | 2 |';
 const calls=[];const writer=async(command,args)=>{calls.push({command,args});await writeFile(args.outputPath,'real package fixture');};
 const first=await saveResponseDeliverable(folder,'docx',text,writer);const second=await saveResponseDeliverable(folder,'docx',text,writer);assert.notEqual(first,second);assert.equal(calls[0].args.markdown,text);
 await saveResponseDeliverable(folder,'xlsx',text,writer);assert.deepEqual(calls.at(-1).args.sheets,[{name:'Table 1',rows:[['A','B'],['1','2']]}]);
 const count=calls.length;for(const format of ['xlsx','csv'])await assert.rejects(saveResponseDeliverable(folder,format,'**Which chart?** Try a dumbbell chart.',writer),/structured table data/);assert.equal(calls.length,count);
 const md=await saveResponseDeliverable(folder,'md',text,writer);assert.equal(await readFile(md,'utf8'),text);
 await assert.rejects(saveResponseDeliverable(folder,'docx',text,async()=>{throw new Error('Writer failed')}),/Writer failed/);
});

test('ripgrep no-match is distinguished from invalid expressions, permissions and chained commands',()=>{
 const {isRipgrepNoMatch,toolFailureMessage}=require(path.join(folder,'errors.cjs'));
 assert(isRipgrepNoMatch('rg -n needle .','Command failed with exit code 1'));
 for(const [command,error] of [['rg needle .','regex parse error: missing bracket'],['rg needle .','Command failed with exit code 2'],['rg needle .','Permission denied'],['rg needle . && python job.py','Command failed with exit code 1'],['python job.py','Command failed with exit code 1']]) assert(!isRipgrepNoMatch(command,error));
 assert.match(toolFailureMessage('grep','spawn rg ENOENT'),/bundled text search/);
});

test('real bundled writers create all eight response formats without optional Office tools',async()=>{
 const execute=promisify(execFile);
 const writer=async(command,args)=>{
  const argsPath=path.join(folder,'native-args.json');await writeFile(argsPath,JSON.stringify(args));
  const {stdout}=await execute(process.execPath,[path.resolve('doc-tools.cjs'),command,argsPath]);
  assert.equal(JSON.parse(stdout).ok,true);
 };
 const text='# Weekly brief\n\nDelivered the review. Source: project-notes.md.\n\n| Item | Count |\n|---|---|\n| Reviews | 2 |';
 for(const format of ['docx','xlsx','csv','pptx','pdf','md','txt','html']){
  const output=await saveResponseDeliverable(folder,format,text,writer);
  const bytes=await readFile(output);assert(bytes.length>0,format);
  if(['docx','xlsx','pptx'].includes(format))assert.equal(bytes.subarray(0,2).toString(),'PK');
  if(format==='pdf')assert.equal(bytes.subarray(0,4).toString(),'%PDF');
 }
});
