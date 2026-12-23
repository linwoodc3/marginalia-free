import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import esbuild from 'esbuild';
import { scriptProgramsSkip } from './helpers/scriptPrograms.mjs';

const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-claude-login-'));
const out = path.join(dir, 'signIn.cjs');
await esbuild.build({ entryPoints: ['src/agent/claudeBrowserSignIn.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'silent' });
const { claudeBrowserSignIn, claudeSignInLink } = createRequire(import.meta.url)(out);
test.after(() => rm(dir, { recursive: true, force: true }));

// Mimics Claude Code 2.1.x `auth login --claudeai`: prints the manual link, then waits for the browser callback or a pasted code.
const fake = path.join(dir, 'claude');
await writeFile(fake, `#\u0021${process.execPath}
if (process.argv.slice(2).join(' ') !== 'auth login --claudeai') { console.error('bad args'); process.exit(2); }
console.log('Opening browser to sign in…');
console.log('If the browser didn\\'t open, visit:');
console.log('\\u001b[1mhttps://claude.ai/oauth/authorize?code=true&state=abc\\u001b[0m');
process.stdout.write('Paste code here if prompted > ');
if (process.env.MODE === 'callback') setTimeout(() => { console.log('Login successful.'); process.exit(0); }, 30);
if (process.env.MODE === 'hang') setInterval(() => {}, 1000);
process.stdin.on('data', d => { if (String(d).trim() === 'good-code') { console.log('Login successful.'); process.exit(0); } console.log('OAuth error: Invalid code'); process.exit(1); });
`, { mode: 0o755 });

test('finds only Anthropic sign-in links in coloured output', () => {
  assert.equal(claudeSignInLink('visit:\n\u001b[1mhttps://claude.ai/oauth/authorize?x=1\u001b[0m'), 'https://claude.ai/oauth/authorize?x=1');
  assert.equal(claudeSignInLink('https://evil.example/claude.ai/oauth'), '');
  assert.equal(claudeSignInLink('no link'), '');
});

test('browser callback finishes the sign-in with no input', { skip: scriptProgramsSkip }, async () => {
  const links = [];
  await claudeBrowserSignIn(fake, { ...process.env, MODE: 'callback' }, { onManualLink: (url) => links.push(url) });
  assert.deepEqual(links, ['https://claude.ai/oauth/authorize?code=true&state=abc']);
});

test('a pasted code reaches Claude Code; a wrong code reports its error', { skip: scriptProgramsSkip }, async () => {
  await claudeBrowserSignIn(fake, { ...process.env, MODE: 'paste' }, { onManualLink: (_url, send) => send('  good-code ') });
  await assert.rejects(claudeBrowserSignIn(fake, { ...process.env, MODE: 'paste' }, { onManualLink: (_url, send) => send('bad') }), /Invalid code/);
});

test('times out and stops the program', { skip: scriptProgramsSkip }, async () => {
  await assert.rejects(claudeBrowserSignIn(fake, { ...process.env, MODE: 'hang' }, { timeoutMs: 200 }), /timed out/);
});

test('sign-in checks read Codex status from stderr and Claude status from JSON', { skip: scriptProgramsSkip }, async () => {
  const fs = await import('node:fs/promises');
  const out2 = path.join(dir, 'runtime.cjs');
  await esbuild.build({ entryPoints: ['src/agent/subscriptionRuntime.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: out2, logLevel: 'silent', external: ['obsidian', 'electron'] });
  const { subscriptionSignedIn } = createRequire(import.meta.url)(out2);
  const codex = path.join(dir, 'codex-status');
  await fs.writeFile(codex, `#\u0021${process.execPath}\nprocess.stderr.write(process.env.OUT || 'Logged in using ChatGPT\\n');`, { mode: 0o755 });
  assert.equal(await subscriptionSignedIn('codex', codex), true);
  const claude = path.join(dir, 'claude-status');
  await fs.writeFile(claude, `#\u0021${process.execPath}\nconsole.log(JSON.stringify({ loggedIn: ${'process.env.IN !== "0"'} }));`, { mode: 0o755 });
  assert.equal(await subscriptionSignedIn('claude', claude), true);
});
