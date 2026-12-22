import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
const bundle = path.resolve('.conversationHandoffProvider.test.cjs');
await esbuild.build({ entryPoints: ['src/services/providerClient.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: bundle,
  plugins: [{ name: 'obsidian-host-transport', setup(build) {
    build.onResolve({ filter: /^obsidian$/ }, () => ({ path: 'obsidian', namespace: 'test-host' }));
    build.onLoad({ filter: /.*/, namespace: 'test-host' }, () => ({ contents: `export async function requestUrl(o) { const r = await fetch(o.url, {method:o.method, headers:o.headers, body:o.body}); return {status:r.status, text:await r.text(), headers:Object.fromEntries(r.headers)}; }`, loader: 'js' }));
  } }] });
const { ProviderClient } = createRequire(import.meta.url)(bundle);
test.after(() => rm(bundle, { force: true }));

test('handoff requests use each configured API and extract only response text', async () => {
  const requests = [];
  const server = createServer(async (req, res) => {
    let raw = ''; for await (const chunk of req) raw += chunk;
    requests.push({ url: req.url, headers: req.headers, body: JSON.parse(raw) });
    res.setHeader('Content-Type', 'application/json');
    const reply = req.url.endsWith('/messages') ? { content: [{ type: 'text', text: 'handoff' }] }
      : req.url.includes(':generateContent') ? { candidates: [{ content: { parts: [{ text: 'handoff' }] } }] }
      : req.url.endsWith('/responses') ? { output: [{ content: [{ type: 'output_text', text: 'handoff' }] }] }
      : { choices: [{ message: { content: 'handoff' } }] };
    res.end(JSON.stringify(reply));
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}/v1`;
    for (const apiType of ['openai-completions', 'openai-responses', 'anthropic-messages', 'google-generative-ai']) {
      const result = await new ProviderClient().conversationHandoff({ id: 'test', displayName: 'Fixture', apiType, baseUrl, apiKey: 'fixture-key', models: ['m'] }, 'm', 'Preserve the agreed constraint.');
      assert.equal(result, 'handoff');
    }
    assert.deepEqual(requests.map(r => r.url), ['/v1/chat/completions', '/v1/responses', '/v1/messages', '/v1/models/m:generateContent']);
    assert.equal(requests[0].body.messages[0].content, 'Preserve the agreed constraint.');
    assert.equal(requests[1].body.input, 'Preserve the agreed constraint.');
    assert.equal(requests[2].headers['x-api-key'], 'fixture-key');
    assert.equal(requests[3].headers['x-goog-api-key'], 'fixture-key');
    assert.equal(requests[3].body.contents[0].parts[0].text, 'Preserve the agreed constraint.');
  } finally { await new Promise(resolve => server.close(resolve)); }
});
