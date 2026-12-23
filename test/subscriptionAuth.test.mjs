import assert from 'node:assert/strict';
import { chmod, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import { scriptProgramsSkip } from './helpers/scriptPrograms.mjs';

// Optional API keys for Claude Code and Codex. Blank keeps each program's own sign-in.
const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-subauth-'));
const bundle = path.join(dir, 'auth.cjs');
await esbuild.build({ stdin: { contents: "export * from './src/agent/subscriptionAuth'; export { subscriptionEnvironment, codexPermissionArgs } from './src/agent/subscriptionRuntime'; export { protectedPathsFor, readRefusal } from './src/agent/protectedPaths';", resolveDir: path.resolve('.'), loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundle, external: ['obsidian'], logLevel: 'error' });
const A = createRequire(import.meta.url)(bundle);
test.after(() => rm(dir, { recursive: true, force: true }));

// Stands in for `codex login --with-api-key`: records its arguments and what arrived on stdin.
async function fakeCodex(name, exitCode = 0) {
  const file = path.join(dir, name);
  await writeFile(file, `#\u0021/usr/bin/env node
const fs=require('fs'),path=require('path');let key='';process.stdin.on('data',c=>key+=c).on('end',()=>{
const home=process.env.CODEX_HOME;fs.mkdirSync(home,{recursive:true});
fs.appendFileSync(path.join(home,'calls.log'),JSON.stringify({argv:process.argv.slice(2),key})+'\\n');
if(${exitCode}){process.stderr.write('bad key '+key);process.exit(${exitCode});}
fs.writeFileSync(path.join(home,'auth.json'),'{}');});`);
  await chmod(file, 0o755);
  return file;
}

test('Claude Code gets the key only when one is set, and never inherits one from the environment', () => {
  const saved = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = 'inherited';
  try {
    const base = A.subscriptionEnvironment('claude');
    assert.equal(base.ANTHROPIC_API_KEY, undefined);
    assert.equal(A.withApiKey('claude', base, '', '/p').ANTHROPIC_API_KEY, undefined);
    assert.equal(A.withApiKey('claude', base, '  sk-ant-x  ', '/p').ANTHROPIC_API_KEY, 'sk-ant-x');
  } finally { if (saved === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = saved; }
});

test('Codex signs in once per key in its own folder, with the key on stdin, and switches to API sign-in', { skip: scriptProgramsSkip }, async () => {
  const plugin = path.join(dir, 'vault', '.obsidian', 'plugins', 'marginalia');
  await mkdir(plugin, { recursive: true });
  const codex = await fakeCodex('codex-ok');
  const env = A.withApiKey('codex', A.subscriptionEnvironment('codex'), 'sk-one', plugin);
  assert.equal(env.CODEX_HOME, A.codexApiHome(plugin));
  assert.equal(A.withApiKey('codex', { HOME: '/h' }, '', plugin).CODEX_HOME, undefined, 'blank keeps the person’s own Codex sign-in');
  await A.ensureCodexApiSignIn(codex, plugin, 'sk-one', process.env);
  await A.ensureCodexApiSignIn(codex, plugin, 'sk-one', process.env);
  let calls = (await readFile(path.join(A.codexApiHome(plugin), 'calls.log'), 'utf8')).trim().split('\n').map(JSON.parse);
  assert.equal(calls.length, 1, 'the same key signs in once');
  assert.deepEqual(calls[0].argv, ['login', '--with-api-key']);
  assert.equal(calls[0].key, 'sk-one');
  assert.ok(!(await readFile(path.join(A.codexApiHome(plugin), '.marginalia-key-check'), 'utf8')).includes('sk-one'), 'only a fingerprint is kept');
  await A.ensureCodexApiSignIn(codex, plugin, 'sk-two', process.env);
  calls = (await readFile(path.join(A.codexApiHome(plugin), 'calls.log'), 'utf8')).trim().split('\n');
  assert.equal(calls.length, 2, 'a new key signs in again');
  const config = { vaultPath: path.join(dir, 'vault'), sessionDir: path.join(dir, 'vault', '.obsidian', 'sessions'), analysisMcpServerPath: path.join(plugin, 'marginalia-analysis-mcp.cjs') };
  assert.match(A.codexPermissionArgs(config, undefined, 'api').join(' '), /forced_login_method="api"/);
  assert.match(A.codexPermissionArgs(config).join(' '), /forced_login_method="chatgpt"/);
  A.clearCodexApiSignIn(plugin);
  assert.equal(existsSync(A.codexApiHome(plugin)), false);
});

test('a failed Codex sign-in says so without repeating the key', { skip: scriptProgramsSkip }, async () => {
  const plugin = path.join(dir, 'fail-plugin');
  const codex = await fakeCodex('codex-fail', 1);
  await assert.rejects(A.ensureCodexApiSignIn(codex, plugin, 'sk-secret-123', process.env), error => {
    assert.match(error.message, /could not sign in with the API key/);
    assert.doesNotMatch(error.message, /sk-secret-123/);
    return true;
  });
});

test('agents cannot read the Codex key sign-in folder', () => {
  const vault = path.join(dir, 'guard-vault');
  const plugin = path.join(vault, '.obsidian', 'plugins', 'marginalia');
  assert.match(A.readRefusal(path.join(A.codexApiHome(plugin), 'auth.json'), A.protectedPathsFor(vault, plugin)), /settings/i);
});
