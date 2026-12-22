import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Create forms put one short line in the chat; their full instructions go
// to the agent with it and never fill the message box or the transcript.
const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-task-line-'));
const bundle = path.join(dir, 'workProducts.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/services/workProducts.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, logLevel: 'silent' });
const { workProductRequestLine, workProductPrompt } = createRequire(import.meta.url)(bundle);
test.after(() => rm(dir, { recursive: true, force: true }));

test('the chat line names what is made, its style and the person’s words, and nothing else', () => {
  const ask = 'Turn our discussion into a short deck for the director.';
  assert.equal(workProductRequestLine('document', ask, 'pptx', '', '', 'economist'), `Create a PowerPoint presentation, Economist-inspired: ${ask}`);
  assert.equal(workProductRequestLine('document', 'Brief', 'docx'), 'Create a Word document: Brief');
  assert.equal(workProductRequestLine('document', 'Totals', 'xlsx'), 'Create an Excel spreadsheet: Totals');
  assert.equal(workProductRequestLine('chart', 'Spend by team', 'svg'), 'Create an SVG chart: Spend by team');
  assert.equal(workProductRequestLine('dashboard', 'Claims', 'html', '', '', 'nyt'), 'Create a dashboard, NYT-inspired: Claims');
  assert.equal(workProductRequestLine('report', 'Weekly update', 'docx', 'Oct 5–9', 'my manager'), 'Create a productivity report as a Word document (period: Oct 5–9, for my manager): Weekly update');
  const line = workProductRequestLine('dashboard', 'Claims', 'html', '', '', 'economist');
  const full = workProductPrompt('dashboard', 'Claims', 'html', '', '', 'economist');
  assert.ok(line.split(/\s+/).length < 12 && full.split(/\s+/).length > 300, 'short line shown, long instructions sent');
});

test('instructions reach the agent with the message, but the chat and transcript keep the short line', () => {
  const view = readFileSync('src/view.ts', 'utf8');
  const send = view.slice(view.indexOf('await this.plugin.agentRuntime.send('), view.indexOf('attachments.map((a) => a.absolutePath),'));
  assert.equal((send.match(/TASK_INSTRUCTIONS_HEADING\}\\n\\n\$\{taskInstructions\}/g) ?? []).length, 2, 'normal and coach paths both carry the instructions');
  assert.match(view, /role: 'user',\s*text: prompt,/);
  assert.match(view, /this\.renderUserBubble\(prompt, attachments, this\.outputEl, planMode\)/);
  assert.match(view, /if \(!this\.inputEl\.value\.trim\(\)\) this\.pendingTaskInstructions = null;/, 'emptying the box drops them');
  for (const call of ['next.taskInstructions', 'this.lastTurnTaskInstructions);']) assert.ok(view.includes(call), `${call} carried through queue and retry`);
});

test('skill and plugin coaches skip steps the person has already answered', () => {
  const { SKILL_COACH_GUIDANCE, PLUGIN_COACH_GUIDANCE, SKIP_ANSWERED_STEPS } = createRequire(import.meta.url)(bundle);
  assert.match(SKIP_ANSWERED_STEPS, /If that already answers a step, do not ask it/);
  assert.match(SKIP_ANSWERED_STEPS, /One answer can cover several steps/);
  for (const guidance of [SKILL_COACH_GUIDANCE, PLUGIN_COACH_GUIDANCE]) assert.ok(guidance.includes(SKIP_ANSWERED_STEPS));
});
