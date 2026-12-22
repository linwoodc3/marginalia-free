import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';

// transcribe_audio: a recording in the vault becomes text, with the key kept
// out of everything the agent sees.
const dir = await mkdtemp(path.join(os.tmpdir(), 'transcribe-'));
await esbuild.build({ entryPoints: ['src/agent/audioTranscription.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'audio.cjs') });
const A = createRequire(import.meta.url)(path.join(dir, 'audio.cjs'));
await esbuild.build({ entryPoints: ['src/agent/protectedPaths.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'protected.cjs') });
const P = createRequire(import.meta.url)(path.join(dir, 'protected.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));

const config = { baseUrl: 'https://speech.example/v1/', apiKey: 'sk-secret-key', model: 'whisper-1' };
const ctx = (vault, extra = {}) => ({
  workspaceRoot: vault, readOnly: false, config,
  resolveWorkspacePath: (p) => { const t = path.resolve(vault, p); if (!t.startsWith(vault)) throw new Error('Outside the vault.'); return t; },
  ...extra,
});
const fakeFetch = (calls, reply) => async (url, init) => { calls.push({ url, init }); return reply(url, init); };
const ok = (body) => ({ ok: true, status: 200, text: async () => JSON.stringify(body) });
async function vaultWith(name, bytes = Buffer.from('ID3fake-audio')) {
  const vault = await mkdtemp(path.join(dir, 'vault-'));
  await mkdir(path.dirname(path.join(vault, name)), { recursive: true });
  await writeFile(path.join(vault, name), bytes);
  return vault;
}

test('sends the recording as multipart and returns the text, never the key', async () => {
  const vault = await vaultWith('Interviews/ana.m4a');
  const calls = [];
  const r = await A.transcribeAudioTool({ path: 'Interviews/ana.m4a', language: 'ES', prompt: 'Ana Ruiz, Cádiz' }, ctx(vault, { fetchImpl: fakeFetch(calls, () => ok({ text: ' Hola, soy Ana. ', language: 'spanish', duration: 12.4 })) }));
  assert.equal(r.isError, false);
  assert.equal(calls[0].url, 'https://speech.example/v1/audio/transcriptions');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer sk-secret-key');
  const form = calls[0].init.body;
  assert.ok(form instanceof FormData);
  assert.equal(form.get('model'), 'whisper-1');
  assert.equal(form.get('language'), 'es');
  assert.equal(form.get('prompt'), 'Ana Ruiz, Cádiz');
  assert.equal(form.get('file').name, 'ana.m4a');
  assert.equal(form.get('file').type, 'audio/mp4');
  assert.equal(r.payload.text, 'Hola, soy Ana.');
  assert.equal(r.payload.source, 'Interviews/ana.m4a');
  assert.equal(r.payload.durationSeconds, 12);
  assert.equal(r.payload.savedFiles, undefined);
  assert.doesNotMatch(JSON.stringify(r.payload), /sk-secret-key/);
});

test('save: true writes a labelled transcript note and never overwrites', async () => {
  const vault = await vaultWith('memo.mp3');
  const fetchImpl = fakeFetch([], () => ok({ text: 'Call the printer on Monday.' }));
  const first = await A.transcribeAudioTool({ path: 'memo.mp3', save: true }, ctx(vault, { fetchImpl }));
  const second = await A.transcribeAudioTool({ path: 'memo.mp3', save: true }, ctx(vault, { fetchImpl }));
  assert.deepEqual(first.payload.savedFiles, ['Marginalia/Transcripts/memo transcript.md']);
  assert.deepEqual(second.payload.savedFiles, ['Marginalia/Transcripts/memo transcript 2.md']);
  const note = await readFile(path.join(vault, first.payload.savedFiles[0]), 'utf8');
  assert.match(note, /source: "\[\[memo\.mp3\]\]"/);
  assert.match(note, /kind: machine transcript/);
  assert.match(note, /Check names, numbers and quotes/);
  assert.match(note, /Call the printer on Monday\./);
});

test('read only may transcribe but not save', async () => {
  const vault = await vaultWith('memo.wav');
  const calls = [];
  const fetchImpl = fakeFetch(calls, () => ok({ text: 'hello' }));
  const refused = await A.transcribeAudioTool({ path: 'memo.wav', save: true }, ctx(vault, { readOnly: true, fetchImpl }));
  assert.equal(refused.isError, true);
  assert.equal(calls.length, 0);
  const plain = await A.transcribeAudioTool({ path: 'memo.wav' }, ctx(vault, { readOnly: true, fetchImpl }));
  assert.equal(plain.isError, false);
});

test('refuses unknown formats, oversized files, missing setup, and reports service errors', async () => {
  const vault = await vaultWith('notes.txt');
  const calls = [];
  const fetchImpl = fakeFetch(calls, () => ({ ok: false, status: 400, text: async () => JSON.stringify({ error: { message: 'model not found' } }) }));
  assert.match((await A.transcribeAudioTool({ path: 'notes.txt' }, ctx(vault, { fetchImpl }))).payload.error, /not a recording format/);
  await writeFile(path.join(vault, 'big.mp3'), Buffer.alloc(A.MAX_AUDIO_BYTES + 1));
  assert.match((await A.transcribeAudioTool({ path: 'big.mp3' }, ctx(vault, { fetchImpl }))).payload.error, /limit is 25 MB/);
  assert.equal(calls.length, 0);
  assert.match((await A.transcribeAudioTool({ path: 'big.mp3' }, ctx(vault, { config: null }))).payload.error, /not set up/);
  await writeFile(path.join(vault, 'a.ogg'), Buffer.from('OggS'));
  const r = await A.transcribeAudioTool({ path: 'a.ogg' }, ctx(vault, { fetchImpl }));
  assert.equal(r.isError, true);
  assert.match(r.payload.error, /HTTP 400.*model not found/);
  assert.doesNotMatch(JSON.stringify(r.payload), /sk-secret-key/);
});

test('reads the private config file and keeps it away from agents', async () => {
  const file = path.join(dir, 'transcription-provider.json');
  await writeFile(file, JSON.stringify({ baseUrl: ' http://localhost:8000/v1 ', apiKey: '', model: 'whisper-large-v3', language: 'en' }));
  assert.deepEqual(A.readTranscriptionConfig({ [A.TRANSCRIPTION_CONFIG_ENV]: file }), { baseUrl: 'http://localhost:8000/v1', apiKey: '', model: 'whisper-large-v3', language: 'en' });
  assert.equal(A.readTranscriptionConfig({}), null);
  assert.ok(P.PRIVATE_PLUGIN_FILES.includes('transcription-provider.json'));
});
