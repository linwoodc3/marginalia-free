// Seen 2026-12-18 on a new Mac Free install: the welcome screen said "Check sign-in in Settings"
// with no button, though Codex was not signed in. A new person must be able to sign in right there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const onboarding = readFileSync('src/onboarding.ts', 'utf8');
const view = readFileSync('src/view.ts', 'utf8');

test('the welcome screen checks the engine sign-in and offers the same browser sign-in as Settings', () => {
  assert.match(onboarding, /await subscriptionSignedIn\(account\.kind, executable\)/);
  assert.match(onboarding, /browserSignIn\(account\.kind, executable,/);
  assert.match(onboarding, /signInButton\.toggle\(!signedIn/);
  assert.match(onboarding, /onboardingReady\([^)]*\) && signedIn/, 'not ready until signed in');
  assert.match(view, /account: this\.plugin\.agentRuntime\.id === 'claude' \|\| this\.plugin\.agentRuntime\.id === 'codex'/);
});

test('a chat with Claude Code or Codex not signed in guides setup instead of sending into an error', () => {
  const main = readFileSync('src/main.ts', 'utf8');
  assert.match(main, /async refreshSubscriptionSignIn\(\)/);
  assert.match(main, /subscriptionSignIn\?\.runtime === this\.agentRuntime\.id && !this\.subscriptionSignIn\.signedIn\) \{\s*return \{ state: 'not-set-up'/);
  assert.match(view, /\['builtin', 'claude', 'codex'\]\.includes\(this\.plugin\.agentRuntime\.id\) && this\.plugin\.connectionState\(\)\.state === 'not-set-up'/);
  const submit = view.slice(view.indexOf('private async submitInput()'), view.indexOf('private async submitInput()') + 900);
  assert.match(submit, /if \(this\.needsSetup\(\)\) \{ this\.openOnboardingModal\(\); return; \}/);
});
