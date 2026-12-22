import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import esbuild from 'esbuild';
const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-provider-probe-'));
const bundle = path.join(dir, 'probe.cjs');
await esbuild.build({ entryPoints: ['src/services/providerModelProbe.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: bundle });
const { probeProviderModels } = createRequire(import.meta.url)(bundle);
test.after(() => rm(dir, { recursive: true, force: true }));

test('one rejected model does not hide a working model or alter the provider list', async () => {
  const models = Object.freeze(['unavailable', 'working', 'untested']);
  const calls = [];
  const result = await probeProviderModels(models, async model => { calls.push(model); return {ok: model === 'working', message: 'model access denied'}; });
  assert.equal(result.model, 'working');
  assert.deepEqual(calls, ['unavailable', 'working']);
  assert.deepEqual(result.failures, [{model: 'unavailable', message: 'model access denied'}]);
  assert.deepEqual(models, ['unavailable', 'working', 'untested']);
});

test('reconnecting checks the selected model first and stops after success', async () => {
  const calls = [];
  const result = await probeProviderModels(['bad', 'selected'], async model => { calls.push(model); return {ok: true, message: 'ok'}; }, 'selected');
  assert.equal(result.model, 'selected');
  assert.deepEqual(calls, ['selected']);
});

test('failed and thrown model requests are bounded and do not remove untested models', async () => {
  const models = Object.freeze(['a', 'b', 'c', 'd']);
  const calls = [];
  const result = await probeProviderModels(models, async model => { calls.push(model); if (model === 'b') throw Error('timeout'); return {ok: false, message: 'unavailable'}; });
  assert.equal(result.model, undefined);
  assert.deepEqual(calls, ['a', 'b', 'c']);
  assert.equal(result.failures[1].message, 'timeout');
  assert.equal(models.length, 4);
});

test('empty and repeated catalogs never request an undefined model or repeat calls', async () => {
  const calls = [];
  const testModel = async model => { calls.push(model); return {ok:false, message:'no'}; };
  assert.deepEqual(await probeProviderModels([], testModel), {failures:[]});
  await probeProviderModels(['a', 'a', 'b'], testModel, 'missing');
  assert.deepEqual(calls, ['a', 'b']);
});
