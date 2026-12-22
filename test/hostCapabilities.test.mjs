import test from 'node:test';
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import {createRequire} from 'node:module';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const dir=await mkdtemp(path.join(os.tmpdir(),'marginalia-host-'));
const outfile=path.join(dir,'host.cjs');
await esbuild.build({entryPoints:['src/agent/hostCapabilities.ts'],bundle:true,platform:'node',format:'cjs',outfile});
const {hostPlatformGuidance}=createRequire(import.meta.url)(outfile);
test.after(()=>rm(dir,{recursive:true,force:true}));
for(const [platform,name,shell] of [['win32','Windows','cmd.exe'],['darwin','macOS','POSIX sh'],['linux','Linux','POSIX sh']])test(`${name}: optional tools absent do not block basic capability`,()=>{
 const text=hostPlatformGuidance(platform,()=>null);
 assert(text.includes(`Host: ${name}`));assert(text.includes(shell));
 assert(text.includes('rg: not detected'));assert(text.includes('Python is optional'));
 assert(text.includes('find_files, search_text and document tools'));
 assert(text.includes('Do not install missing software automatically'));
});
