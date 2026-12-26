// 2026-12-18: Vault only is the default and blocks outside files and commands. A new person must
// learn that during setup, and a blocked step must say why and offer the next level, not just fail.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const onboarding = readFileSync('src/onboarding.ts', 'utf8');
const view = readFileSync('src/view.ts', 'utf8');
const types = readFileSync('src/types.ts', 'utf8');

test('setup shows the access level with its plain explanation and lets the person change it', () => {
  assert.match(types, /agentPermissionProfile: 'vault'/, 'if the default changes, revisit the setup hint text');
  assert.match(onboarding, /if \(this\.access\) this\.accessStep\(screen, this\.access\)/);
  assert.match(onboarding, /help\.setText\(`\$\{copy\.label\}: \$\{copy\.help\}`\)/);
  assert.match(view, /choose: \(level\) => this\.switchAccess\(level\)/);
  assert.match(view, /PERMISSION_PROFILE_ORDER\.indexOf\(level\) <= PERMISSION_PROFILE_ORDER\.indexOf\(max\)/, 'never offers more than policy allows');
});

test('a step blocked by the access level explains itself once per chat and offers Ask me first', () => {
  assert.match(view, /this\.explainAccessBlock\(event\.errorText\)/);
  assert.match(view, /Your access level stopped a step\./);
  assert.match(view, /await this\.switchAccess\('askFirst'\);[\s\S]{0,160}this\.setInputValue\(prompt\)/);
  // A new chat explains a blocked step again: the flag is reset at the start of startNewSession.
  assert.match(view, /startNewSession\(\): Promise<void> \{[^}]*?this\.accessBlockExplained = false;/);
});

test('a refused step shows only its reason, not the engine hook plumbing', () => {
  const src = view.slice(view.indexOf('export function plainToolError'));
  const body = /return (text\.replace\([\s\S]*?\));\n\}/.exec(src)[1];
  const plainToolError = new Function('text', `return ${body};`);
  assert.equal(plainToolError('PreToolUse:mcp__marginalia__list_folder hook error: This access level only uses files inside the vault.'), 'This access level only uses files inside the vault.');
  assert.equal(plainToolError('Nothing to strip.'), 'Nothing to strip.');
});

test('the agent guide lists every plan feature from the license code and says which plan this copy is', () => {
  const guide = readFileSync('src/services/whereThingsAre.ts', 'utf8');
  assert.match(guide, /const FEATURE_DESCRIPTION: Record<ProFeature, string>/, 'a new paid feature must get a description');
  assert.match(guide, /\.\.\.PRO_FEATURES\.map/);
  assert.match(guide, /\.\.\.MANAGER_FEATURES\.map/);
  assert.match(guide, /\.\.\.TEAM_ONLY_FEATURES\.map/);
  assert.match(guide, /This copy: \$\{plan\}/);
  assert.match(view, /when they ask about plans \(Free, Pro, Manage, Team\)/);
});
