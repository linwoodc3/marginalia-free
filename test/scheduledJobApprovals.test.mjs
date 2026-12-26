import assert from 'node:assert/strict';
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// A scheduled job keeps its own approvals (saved from its test runs), used only when it runs,
// cleared when its request changes, and it runs for 30 days before it needs renewing.
const bundlePath = path.resolve('.scheduledJobApprovals.test.cjs');
await esbuild.build({
  stdin: { contents: "export * from './src/services/scheduledJobs';", resolveDir: path.resolve('.'), loader: 'ts' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath, external: ['obsidian'],
});
const require = createRequire(import.meta.url);
const J = require(bundlePath);
test.after(() => rm(bundlePath, { force: true }));

const DAY = 24 * 60 * 60 * 1000;
const made = new Date(2026, 11, 1, 7, 0).getTime();
const job = (extra = {}) => ({ id: 'job-1', name: 'Morning brief', prompt: 'Summarize /Users/me/Reports and my mail', frequency: 'daily', time: '08:00', enabled: true, createdAt: made, ...extra });

test('a job runs for 30 days after it was made or renewed, then waits', () => {
  const fresh = job({ renewedAt: made });
  assert.equal(J.isJobDue(fresh, new Date(made + 2 * DAY)), true);
  assert.equal(J.jobNeedsRenewal(fresh, new Date(made + 29 * DAY)), false);
  assert.equal(J.jobNeedsRenewal(fresh, new Date(made + 30 * DAY)), true);
  assert.equal(J.isJobDue(fresh, new Date(made + 31 * DAY)), false, 'a job waiting for renewal never runs by itself');
  const renewed = J.renewJob(fresh, made + 31 * DAY);
  assert.equal(renewed.renewedAt, made + 31 * DAY);
  assert.equal(renewed.lastRunAt, made + 31 * DAY, 'runs missed while it waited are skipped');
  assert.equal(J.isJobDue(renewed, new Date(made + 32 * DAY)), true);
});

test('jobs saved before renewal existed get their 30 days from the first load, not from when they were made', () => {
  const now = made + 90 * DAY;
  const [loaded] = J.cleanScheduledJobs([job()], now);
  assert.equal(loaded.renewedAt, now);
  assert.equal(J.jobNeedsRenewal(loaded, new Date(now + DAY)), false);
  assert.deepEqual(loaded.approvals, []);
});

test('approvals saved to a job cover only that job, and only safe reusable rules', () => {
  let jobs = [job({ renewedAt: made }), job({ id: 'job-2', renewedAt: made })];
  jobs = J.withJobApproval(jobs, 'job-1', 'external_directory', ['/Users/me/Reports/*']);
  jobs = J.withJobApproval(jobs, 'job-1', 'gmail_search_threads', ['gmail_search_threads']);
  const [one, two] = jobs;
  assert.equal(J.jobApprovalCovers(one, 'external_directory', ['/Users/me/Reports/*']), true);
  assert.equal(J.jobApprovalCovers(one, 'gmail_search_threads', ['gmail_search_threads']), true);
  assert.equal(J.jobApprovalCovers(one, 'external_directory', ['/Users/me/Private/*']), false);
  assert.equal(J.jobApprovalCovers(two, 'external_directory', ['/Users/me/Reports/*']), false, 'another job does not inherit it');
  assert.equal(J.jobApprovalCovers(undefined, 'external_directory', ['/Users/me/Reports/*']), false);
  // Risky rules may be saved by mistake in old data but never apply.
  const risky = J.withJobApproval(jobs, 'job-1', 'ba' + 'sh', ['*'])[0];
  assert.equal(J.jobApprovalCovers(risky, 'ba' + 'sh', ['*']), false, 'every command is never allowed without asking');
  const home = J.withJobApproval(jobs, 'job-1', 'external_directory', ['/Users/me/*'])[0];
  assert.equal(J.jobApprovalCovers(home, 'external_directory', ['/Users/me/*']), false, 'a whole home folder is never allowed without asking');
});

test('changing the request or project clears the job’s approvals; changing its time keeps them', () => {
  const saved = J.withJobApproval([job({ renewedAt: made })], 'job-1', 'external_directory', ['/Users/me/Reports/*'])[0];
  assert.equal(J.jobAfterEdit(saved, { ...saved, time: '09:30' }).approvals.length, 1);
  assert.equal(J.jobAfterEdit(saved, { ...saved, name: 'Brief' }).approvals.length, 1);
  assert.deepEqual(J.jobAfterEdit(saved, { ...saved, prompt: 'Summarize /Users/me/Other' }).approvals, []);
  assert.deepEqual(J.jobAfterEdit(saved, { ...saved, project: 'Budget' }).approvals, []);
});

test('the chat applies job approvals only in that job’s chat and never saves them vault-wide', async () => {
  const view = await readFile('src/view.ts', 'utf8');
  assert.match(view, /standingApprovalCovers\(saved, event\.permission, scopes, project\) \|\| jobApprovalCovers\(job, event\.permission, scopes\)/);
  assert.match(view, /if \(!run\?\.sessionId \|\| run\.sessionId !== this\.agentSessionId\) return undefined;/);
  assert.match(view, /remember && remember !== 'job' && event\.permission/, 'a job approval must not fall through to a vault-wide save');
  assert.match(view, /this\.jobRun = null;/, 'a new chat is not the job’s chat');
  const modal = await readFile('src/ui/scheduledJobsModal.ts', 'utf8');
  assert.match(modal, /jobAfterEdit\(job,/);
  assert.match(modal, /Save and test run/);
});
