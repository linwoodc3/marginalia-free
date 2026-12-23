import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import esbuild from 'esbuild';
import { scriptProgramsSkip } from './helpers/scriptPrograms.mjs';

const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-codex-login-'));
const out = path.join(dir, 'signIn.cjs');
await esbuild.build({ entryPoints: ['src/agent/codexBrowserSignIn.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'silent' });
const { codexBrowserSignIn } = createRequire(import.meta.url)(out);
test.after(() => rm(dir, { recursive: true, force: true }));

test('Codex provides the browser URL and confirms its own ChatGPT login', { skip: scriptProgramsSkip }, async () => {
  const fake = path.join(dir, 'codex');
  await writeFile(fake, `#\u0021${process.execPath}
const rl=require('readline').createInterface({input:process.stdin});
rl.on('line',line=>{const m=JSON.parse(line);if(m.method==='initialize')console.log(JSON.stringify({id:m.id,result:{}}));
if(m.method==='account/login/start'){console.log(JSON.stringify({id:m.id,result:{type:'chatgpt',loginId:'login-1',authUrl:'https://auth.openai.com/test'}}));setTimeout(()=>console.log(JSON.stringify({method:'account/login/completed',params:{loginId:'login-1',success:!process.env.FAIL_LOGIN,error:process.env.FAIL_LOGIN?'Denied':null}})),20)}
if(m.method==='account/read')console.log(JSON.stringify({id:m.id,result:{account:{type:'chatgpt'}}}));});`, { mode: 0o755 });
  const urls = [];
  await codexBrowserSignIn(fake, async (url) => { urls.push(url); }, process.env);
  assert.deepEqual(urls, ['https://auth.openai.com/test']);
  await assert.rejects(codexBrowserSignIn(fake, async () => {}, { ...process.env, FAIL_LOGIN: '1' }), /Denied/);
});
