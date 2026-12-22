import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import { executableFixture } from './helpers/executableFixture.mjs';

// Provider and runtime failures: what each one is classified as, which next
// steps it offers, and how the OpenCode runtime reports them. Every log and
// event line below was captured from OpenCode 1.18.31 against a local fake
// provider returning 401, 429, quota, 500 and 503 (2026-10-05).

const classifierBundle = path.resolve('.failureClassifier.test.cjs');
const runtimeBundle = path.resolve('.openCodeRuntime.failure.test.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/agent/failureClassifier.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: classifierBundle });
// Like esbuild.config.mjs: bundled ESM dependencies (sandbox-runtime) read import.meta.url, which a CJS bundle leaves empty.
await esbuild.build({ entryPoints: [path.resolve('src/agent/openCodeRuntime.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: runtimeBundle, define: { 'import.meta.url': JSON.stringify(pathToFileURL(runtimeBundle).href) } });
const require = createRequire(import.meta.url);
const { classifyFailure, shouldGiveUpRetrying, buildInvestigationPrompt } = require(classifierBundle);
const { OpenCodeRuntime, providerFailureInLogLine } = require(runtimeBundle);

const fixturePath = executableFixture('fake-opencode.mjs');
const fixtureDir = await mkdtemp(path.join(tmpdir(), 'marginalia-fake-opencode-failure-'));
const fakeOpencode = process.platform === 'win32' ? path.join(fixtureDir, 'opencode.cmd') : fixturePath;
if (process.platform === 'win32') await writeFile(fakeOpencode, `@echo off\r\n"${process.execPath}" "${fixturePath}" %*\r\n`);

test.after(async () => {
  await rm(classifierBundle, { force: true });
  await rm(runtimeBundle, { force: true });
  await rm(fixtureDir, { recursive: true, force: true });
});

const STREAM_ERROR = (text, small = false) =>
  `timestamp=2026-10-05T14:30:43.277Z level=ERROR run=db08163f message="stream error" providerID=fake modelID=m session.id=ses_x small=${small} agent=build mode=primary error.error="AI_APICallError: ${text}"`;
const ERROR_EVENT_429 = JSON.stringify({
  type: 'error', timestamp: 1791210591597, sessionID: 'ses_ef387fdc7ffeuMJGkoT0oXz6BC',
  error: { name: 'APIError', data: { message: 'Rate limit reached for requests', statusCode: 429, isRetryable: true, responseHeaders: { 'content-type': 'application/json', 'retry-after': '7' }, responseBody: '{}' } },
});

test('each provider failure says who must act and offers only steps that can help', () => {
  const rate = classifyFailure({ message: 'The provider returned 429: Rate limit reached for requests', statusCode: 429, retryAfterSeconds: 7 });
  assert.equal(rate.kind, 'rate_limit');
  assert.equal(rate.owner, 'provider');
  assert.equal(rate.waitSeconds, 7);
  assert.equal(rate.agentCanInvestigate, false, 'the failing model cannot be asked to diagnose itself');

  const quota = classifyFailure({ message: 'The provider returned 429: You exceeded your current quota, please check your plan and billing details.', statusCode: 429 });
  assert.equal(quota.kind, 'quota');
  assert.equal(quota.waitSeconds, null, 'waiting never restores a quota');
  assert.equal(quota.offerRetry, false);
  assert.equal(quota.offerSwitchModel, true);

  // Gemini words short-term limits as quota; a retry-after header means waiting works.
  assert.equal(classifyFailure({ message: 'Quota exceeded for metric: requests per minute', statusCode: 429 }).kind, 'rate_limit');

  for (const [statusCode, text] of [[500, 'The server had an error while processing your request.'], [503, 'The model is overloaded. Please try again later.'], [529, 'Overloaded']]) {
    const down = classifyFailure({ message: `The provider returned ${statusCode}: ${text}`, statusCode });
    assert.equal(down.kind, 'provider_down', String(statusCode));
    assert.equal(down.owner, 'provider');
    assert.ok(down.offerRetry && down.offerSwitchModel);
    assert.equal(down.autoContinue, false, 'OpenCode already retried for over a minute');
    assert.match(down.message, new RegExp(text.slice(0, 20)), 'the provider’s own words are shown');
  }
  // Without a status code, from the stderr text alone.
  assert.equal(classifyFailure({ message: 'The model is overloaded. Please try again later.' }).kind, 'provider_down');

  const auth = classifyFailure({ message: 'The provider returned 401: Incorrect API key provided', statusCode: 401 });
  assert.equal(auth.kind, 'auth');
  assert.equal(auth.owner, 'setup');
  assert.equal(auth.offerRetry, false);
});

test('Marginalia’s own failures point to a report and let the agent look into it', () => {
  for (const message of ['Skill "visualize" not found. Available skills: a, b', 'opencode exited with code 1 (no stderr output)', "TypeError: Cannot read properties of undefined (reading 'part')"]) {
    const f = classifyFailure({ message });
    assert.equal(f.kind, 'marginalia', message);
    assert.equal(f.owner, 'marginalia');
    assert.equal(f.agentCanInvestigate, true);
    assert.match(f.message, /Save an error report/);
  }
  const unknown = classifyFailure({ message: 'opencode exited with code 1: something new' });
  assert.equal(unknown.kind, 'unknown');
  assert.equal(unknown.autoContinue, true, 'unexplained mid-task exits still continue on their own');
  assert.equal(classifyFailure({ message: 'something new', isRetryable: false }).autoContinue, false);
});

test('errors that waiting cannot fix stop early; transient ones are left to OpenCode', () => {
  assert.equal(shouldGiveUpRetrying('quota', 1, 1), false);
  assert.equal(shouldGiveUpRetrying('quota', 2, 3), true);
  assert.equal(shouldGiveUpRetrying('provider_down', 9, 76), false, 'OpenCode ends a 500 itself at about 76 s');
  assert.equal(shouldGiveUpRetrying('provider_down', 12, 181), true);
});

test('the agent is asked to check read-only and to say when it cannot tell', () => {
  const failure = classifyFailure({ message: 'Skill "visualize" not found.' });
  const prompt = buildInvestigationPrompt({ failure, rawMessage: 'Skill "visualize" not found. api_key=abc', recentErrors: ['x'], setup: 'Marginalia 0.2.0' });
  assert.match(prompt, /read-only checks only/);
  assert.match(prompt, /which parts you saw and which you are inferring/);
  assert.match(prompt, /can’t tell from here, say that/);
  assert.match(prompt, /save an error report/);
});

test('retry lines are read from OpenCode’s real log format; title-generation retries are ignored', () => {
  assert.equal(providerFailureInLogLine(STREAM_ERROR('The model is overloaded. Please try again later.')), 'The model is overloaded. Please try again later.');
  assert.equal(providerFailureInLogLine(STREAM_ERROR('Rate limit reached', true)), null);
  assert.equal(providerFailureInLogLine('timestamp=x level=WARN message="duplicate skill name"'), null);
});

function baseConfig(vaultPath, sessionDir, id) {
  return {
    marginaliaSessionId: id,
    provider: { id: 'test-provider', displayName: 'Test', baseUrl: 'https://example.invalid', apiKey: 'x', models: ['m'] },
    model: 'm', permissionProfile: 'fullComputer', vaultPath, sessionDir, vaultOnlyTempFiles: false,
  };
}

async function runTurn(id, env) {
  const vaultPath = await mkdtemp(path.join(tmpdir(), 'marginalia-failure-vault-'));
  const sessionDir = await mkdtemp(path.join(tmpdir(), 'marginalia-failure-session-'));
  const saved = { ...process.env };
  Object.assign(process.env, env);
  try {
    const runtime = new OpenCodeRuntime(() => fakeOpencode);
    const events = [];
    let onEnded;
    const ended = new Promise((resolve) => { onEnded = resolve; });
    await runtime.start(baseConfig(vaultPath, sessionDir, id), (e) => {
      events.push(e);
      if (e.type === 'sessionEnded') onEnded();
    });
    await runtime.send(id, 'hello');
    await Promise.race([ended, new Promise((_, reject) => setTimeout(() => reject(new Error(`timed out; events: ${JSON.stringify(events)}`)), 10_000))]);
    await runtime.disposeAll();
    return events;
  } finally {
    for (const key of Object.keys(env)) delete process.env[key];
    Object.assign(process.env, saved);
    await rm(vaultPath, { recursive: true, force: true });
    await rm(sessionDir, { recursive: true, force: true });
  }
}

test('OpenCode’s final error event is reported once, with status code and retry-after', async () => {
  const events = await runTurn('error-event', { FAKE_OPENCODE_LINE: ERROR_EVENT_429, FAKE_OPENCODE_EXIT_CODE: '1' });
  const errors = events.filter((e) => e.type === 'runtimeError');
  assert.equal(errors.length, 1, JSON.stringify(errors));
  assert.equal(errors[0].statusCode, 429);
  assert.equal(errors[0].retryAfterSeconds, 7);
  assert.match(errors[0].message, /429: Rate limit reached/);
  assert.equal(events.at(-1).reason, 'error');
});

test('silent provider retries are surfaced, and a quota failure stops the turn early', async () => {
  const quota = STREAM_ERROR('You exceeded your current quota, please check your plan and billing details.');
  const events = await runTurn('quota-giveup', {
    FAKE_OPENCODE_STDERR_LINES: JSON.stringify([STREAM_ERROR('ignored title call', true), quota, quota, quota]),
    FAKE_OPENCODE_EXIT_DELAY_MS: '10',
  });
  const retries = events.filter((e) => e.type === 'providerRetrying');
  assert.deepEqual(retries.map((e) => e.attempt), [1, 2]);
  const errors = events.filter((e) => e.type === 'runtimeError');
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /retrying won't fix this.*exceeded your current quota/);
  assert.equal(classifyFailure(errors[0]).kind, 'quota');
  assert.equal(events.at(-1).reason, 'error');
});

test('a stray non-JSON stdout line does not fail a turn that succeeds', async () => {
  const events = await runTurn('stray-line', { FAKE_OPENCODE_LINE: 'warning: something printed to stdout' });
  assert.equal(events.filter((e) => e.type === 'runtimeError').length, 0);
  assert.equal(events.at(-1).reason, 'settled');
});

// Captured 2026-12-06 from a Linux VM: Claude Code 2.1.335 run by Marginalia
// answered this while the person's own terminal was signed in.
test('a missing Claude Code / Codex sign-in is a sign-in problem, not an API key or unknown error', () => {
  const claude = classifyFailure({ message: 'Not logged in · Please run /login' });
  assert.equal(claude.kind, 'signed_out');
  assert.equal(claude.owner, 'setup');
  assert.match(claude.message, /Sign in to Claude Code/);
  assert.equal(claude.autoContinue, false, 'resending can never work until the person signs in');
  assert.equal(claude.offerRetry, true);
  const codex = classifyFailure({ message: 'Not logged in. Run `codex login` first.' });
  assert.equal(codex.kind, 'signed_out');
  assert.match(codex.message, /Sign in to Codex/);
  assert.notEqual(classifyFailure({ message: '401 Unauthorized: invalid api key' }).kind, 'signed_out');
});
