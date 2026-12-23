import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';

// "What else do you need from me?" is one rule (src/agent/whatElseRule.ts), sent in every
// conversation and reused by task prompts, with the same rule in the knowledge-work suite.
const require = createRequire(import.meta.url);
const dir = await mkdtemp(path.join(tmpdir(), 'what-else-'));
await esbuild.build({
  stdin: { contents: "export * from './src/agent/whatElseRule'; export { taskRequest, taskById, normalizeTaskExperience } from './src/services/taskExperience'; export { workProductPrompt } from './src/services/workProducts'; export { aboutMePrompt } from './src/agent/aboutMe';", resolveDir: process.cwd() },
  outfile: path.join(dir, 'rule.cjs'), bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent',
});
const api = require(path.join(dir, 'rule.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));

test('the rule covers before the work, after it, never asking twice, and not being annoying', () => {
  const rule = api.WHAT_ELSE_GUIDANCE;
  for (const part of [/do not ask for anything you can find/, /at most three at once, each with the default/, /When you can start, start/,
    /one to three inputs that would change it most/, /"Nothing else needed"/, /Never invent asks/, /never end with a generic offer/,
    /Never ask twice/, /about_me_save/, /key ask\/<topic>, category need/, /Read about_me before asking/, /shall I continue/]) {
    assert.match(rule, part);
  }
  assert.match(api.ASK_ONLY_WHEN_NEEDED, /at most three at once/);
  assert.match(api.ASK_ONLY_WHEN_NEEDED, /never ask again for anything already answered or skipped/);
  assert.match(api.ASK_ONLY_WHEN_NEEDED, /or with nothing when nothing would/);
});

test('every conversation gets the rule, and task prompts reuse it instead of their own wording', () => {
  const view = readFileSync('src/view.ts', 'utf8');
  const builder = view.slice(view.indexOf('private buildSystemPromptAppend('), view.indexOf('// ---------- history panel'));
  assert.ok(builder.includes('WHAT_ELSE_GUIDANCE,'), 'buildSystemPromptAppend must include WHAT_ELSE_GUIDANCE');

  const brief = { goal: 'Prepare a project update', sources: 'Notes/project.md', audience: 'Sponsor', context: '', consequence: 'routine' };
  const task = api.taskRequest(api.taskById('decide'), brief, null, api.normalizeTaskExperience({}));
  assert.ok(task.instructions.includes(api.ASK_ONLY_WHEN_NEEDED));
  assert.ok(api.workProductPrompt('document', 'Meeting brief', 'docx').includes(api.ASK_ONLY_WHEN_NEEDED));

  // The old generic wordings are gone, so they can't drift from the rule again.
  for (const file of ['src/services/taskExperience.ts', 'src/services/workProducts.ts']) {
    const source = readFileSync(file, 'utf8');
    assert.ok(!source.includes('Ask one focused question only when essential information prevents useful work'), file);
    assert.ok(!source.includes('ask one focused question or make the gap explicit'), file);
  }
});

test('a skipped question is remembered in about-me and honored later', () => {
  const server = readFileSync('src/agent/analysisMcpServer.ts', 'utf8');
  assert.match(server, /ask\/<topic> \(category need: a question they skipped/);
  const prompt = api.aboutMePrompt([{ key: 'ask/holdback-share', category: 'need', value: "Don't ask how many examples to hold back; use 20%.", status: 'confirmed', source: 'said in chat', created: '2026-12-22', updated: '2026-12-22' }]);
  assert.match(prompt, /Needs: Don't ask how many examples to hold back; use 20%\. \(confirmed\)/);
  assert.match(prompt, /An ask\/ fact is a question they skipped .* do not ask it, use the default it names\./);
});

test('the suite carries the same rule, and every core skill points to it', { skip: !['knowledge-work-suite', '../knowledge-work-plugin-suite'].some((r) => { try { readFileSync(path.join(r, 'knowledge-work/references/inputs-and-gaps.md')); return true; } catch { return false; } }) && 'needs the suite beside this checkout' }, () => {
  const root = ['knowledge-work-suite', '../knowledge-work-plugin-suite'].find((r) => { try { readFileSync(path.join(r, 'knowledge-work/references/inputs-and-gaps.md')); return true; } catch { return false; } });
  const reference = readFileSync(path.join(root, 'knowledge-work/references/inputs-and-gaps.md'), 'utf8');
  for (const part of [/at most three in\s+one batch/, /Nothing else needed/, /`ask\/<topic>` in category `need`/, /about_me_save/]) assert.match(reference, part);
  const skill = readFileSync(path.join(root, 'writing-deliverables/skills/first-pass-as/SKILL.md'), 'utf8');
  assert.match(skill, /- \*\*What else is needed:\*\* follow `\.\.\/\.\.\/references\/inputs-and-gaps\.md`/);
});
