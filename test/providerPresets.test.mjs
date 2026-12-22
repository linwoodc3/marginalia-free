import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { rm } from 'node:fs/promises';
import esbuild from 'esbuild';

const bundlePath = path.resolve('.providerPresets.test.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/providerPresets.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath });
const require = createRequire(import.meta.url);
const { PROVIDER_PRESETS, presetForBaseUrl, effectiveProviderApiType, canOfferImageGenerationProvider } = require(bundlePath);
test.after(() => rm(bundlePath, { force: true }));

test('quick-add presets: cloud services over https, local servers on this computer, all with https setup pages', () => {
  assert.deepEqual(PROVIDER_PRESETS.map((p) => p.displayName), ['Google Gemini', 'OpenAI', 'Anthropic', 'Azure OpenAI', 'Amazon Bedrock', 'Mistral', 'Ollama', 'LM Studio', 'llama.cpp']);
  for (const preset of PROVIDER_PRESETS) {
    assert.match(preset.baseUrl, preset.local ? /^http:\/\/localhost:\d+\/v1$/ : /^https:\/\//);
    assert.match(preset.keyPageUrl, /^https:\/\//);
  }
});

test('a saved provider finds its preset by address, ignoring a trailing slash and case', () => {
  assert.equal(presetForBaseUrl('https://API.openai.com/v1/')?.displayName, 'OpenAI');
  assert.equal(presetForBaseUrl('http://localhost:11434/v1/')?.displayName, 'Ollama');
  assert.equal(presetForBaseUrl('http://localhost:9999/v1'), undefined);
  assert.equal(presetForBaseUrl(''), undefined);
});

test('existing native OpenAI providers use Responses without reconnecting', () => {
  for (const apiType of [undefined, 'openai-completions', 'openai-responses']) {
    assert.equal(effectiveProviderApiType({ baseUrl: 'https://API.openai.com/v1/', apiType }), 'openai-responses');
  }
  assert.equal(effectiveProviderApiType({ baseUrl: 'https://custom.example/v1', apiType: 'openai-completions' }), 'openai-completions');
});

test('image settings exclude native chat APIs but keep OpenAI and compatible custom servers', () => {
  assert.equal(canOfferImageGenerationProvider({ baseUrl: 'https://api.openai.com/v1', apiType: 'openai-responses' }), true);
  assert.equal(canOfferImageGenerationProvider({ baseUrl: 'https://images.internal/v1', apiType: 'openai-completions' }), true);
  assert.equal(canOfferImageGenerationProvider({ baseUrl: 'https://api.anthropic.com/v1', apiType: 'openai-completions' }), false);
  assert.equal(canOfferImageGenerationProvider({ baseUrl: 'https://generativelanguage.googleapis.com/v1beta', apiType: 'google-generative-ai' }), false);
  assert.equal(canOfferImageGenerationProvider({ baseUrl: 'https://custom.example/v1', apiType: 'anthropic-messages' }), false);
  assert.equal(canOfferImageGenerationProvider({ baseUrl: '  ' }), false);
});
