import assert from 'node:assert/strict';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';
import { scriptProgramsSkip } from './helpers/scriptPrograms.mjs';

// 2026-12-18: pages Codex opened with its own web tool (web.run) never reached
// Marginalia, so check_sources called them "Web address not opened" and
// make_report refused a real Swift PDF. Codex sends them as webSearch items.
const root = await mkdtemp(path.join(tmpdir(), 'codex-web-sources-'));
const bundle = path.join(root, 'api.cjs');
await esbuild.build({
  stdin: { contents: "export { SubscriptionEvents, codexWebStep, codexUnguardedFeatureArgs, CODEX_UNGUARDED_FEATURES } from './src/agent/subscriptionRuntime'; export { realUrlsFromTool, checkSources } from './src/agent/sourceCheck';", resolveDir: process.cwd() },
  bundle: true, platform: 'node', format: 'cjs', outfile: bundle,
});
const { SubscriptionEvents, codexWebStep, codexUnguardedFeatureArgs, CODEX_UNGUARDED_FEATURES, realUrlsFromTool, checkSources } = createRequire(import.meta.url)(bundle);
test.after(() => rm(root, { recursive: true, force: true }));

const PDF = 'https://www.swift.com/sites/default/files/files/global_currency_tracker_november_2026.pdf';
// Shapes as Codex 0.155 sends them (codex app-server v2 ThreadItem webSearch).
const opened = { id: 'ws1', type: 'webSearch', query: '', action: { type: 'openPage', url: `${PDF}#page=7` }, results: [{ type: 'text_result', domain: 'www.swift.com', ref_id: 'turn18view0', title: 'Tracker', url: `${PDF}#page=7`, thumbnail_url: 'https://images.example/x.png' }] };
const searched = { id: 'ws2', type: 'webSearch', query: 'swift tracker ...', action: { type: 'search', query: null, queries: ['swift tracker 2026', 'rmb share'] }, results: [{ type: 'text_result', title: 'ECB', url: 'https://www.ecb.europa.eu/press/ire.html', snippet: 'Total lines: 674' }] };
const found = { id: 'ws3', type: 'webSearch', action: { type: 'findInPage', url: null, pattern: '81.18%' }, results: [{ url: `${PDF}#page=7` }] };

test('Codex web items become webfetch and websearch steps that name what they opened', () => {
  const page = codexWebStep(opened);
  assert.equal(page.toolName, 'webfetch');
  assert.deepEqual(page.args, { url: `${PDF}#page=7` });
  assert.deepEqual(JSON.parse(page.resultText), { url: `${PDF}#page=7`, results: [{ title: 'Tracker', url: `${PDF}#page=7` }] });
  const search = codexWebStep(searched);
  assert.equal(search.toolName, 'websearch');
  assert.deepEqual(search.args, { query: 'swift tracker 2026 | rmb share' });
  const find = codexWebStep(found);
  assert.equal(find.toolName, 'webfetch');
  assert.deepEqual(find.args, { pattern: '81.18%' });
  // Odd or missing parts never throw, and only web addresses pass.
  assert.deepEqual(codexWebStep({}), { toolName: 'websearch', args: { query: '' }, resultText: '{"results":[]}' });
  assert.deepEqual(JSON.parse(codexWebStep({ action: { type: 'openPage', url: 'file:///etc/passwd' }, results: [null, 3, { url: 'javascript:alert(1)' }] }).resultText), { results: [] });
});

test('the app-server stream emits one started and one completed step per web item', () => {
  const events = [];
  const parser = new SubscriptionEvents('codex', (e) => events.push(e), () => {});
  parser.accept({ method: 'item/started', params: { item: { id: 'ws1', type: 'webSearch', query: '' } } });
  parser.accept({ method: 'item/completed', params: { item: opened } });
  // Completed without a started item: still shown, still recorded.
  parser.accept({ method: 'item/completed', params: { item: searched } });
  // The opened address is still recorded under the step's search name.
  const done = events.find((e) => e.type === 'toolCompleted' && e.toolCallId === 'ws1');
  assert([...realUrlsFromTool(done.toolName, {}, done.resultText)].some((u) => u.startsWith(PDF)));
  const steps = events.filter((e) => e.type === 'toolStarted' || e.type === 'toolCompleted').map((e) => `${e.type}:${e.toolCallId}:${e.toolName}`);
  assert.deepEqual(steps, ['toolStarted:ws1:websearch', 'toolCompleted:ws1:websearch', 'toolStarted:ws2:websearch', 'toolCompleted:ws2:websearch']);
});

test('what Codex opened counts as opened in check_sources', async () => {
  const seen = new Set();
  for (const item of [opened, searched, found]) {
    const step = codexWebStep(item);
    for (const url of realUrlsFromTool(step.toolName, step.args, step.resultText)) seen.add(url);
  }
  assert(!/images\.example/.test([...seen].join(' ')), 'thumbnails are not sources');
  const [result] = await checkSources([{ id: 'swift', basis: 'evidence', claim: 'USD 81.18%', source: `${PDF}#page=7`, quote: '81.18%' }], { resolve: () => { throw new Error('no files'); }, readText: async () => '', seenUrls: seen });
  assert.equal(result.status, 'web_seen');
  assert.equal(result.ok, true);
  // No copy of the page was kept, so the quote itself is not claimed as checked.
  assert.match(result.detail, /no copy of this page to check the quote against/);
  const [unseen] = await checkSources([{ id: 'x', basis: 'evidence', claim: 'c', source: 'https://never.example/opened' }], { resolve: () => { throw new Error('no files'); }, readText: async () => '', seenUrls: seen });
  assert.equal(unseen.status, 'web_not_seen');
});

test('Codex browser features are turned off only by names this Codex knows', { skip: scriptProgramsSkip }, async () => {
  const fake = async (name, listing, exit = 0) => {
    const file = path.join(root, name);
    await writeFile(file, `#\u0021/bin/sh\n[ "$1" = features ] || exit 9\nprintf '%s\\n' ${listing.map((l) => `'${l}'`).join(' ')}\nexit ${exit}\n`);
    await chmod(file, 0o755);
    return file;
  };
  const current = await fake('codex-new', CODEX_UNGUARDED_FEATURES.map((f) => `${f}   stable   true`).concat(['shell_tool   stable   true']));
  assert.deepEqual(await codexUnguardedFeatureArgs(current), CODEX_UNGUARDED_FEATURES.flatMap((f) => ['-c', `features.${f}=false`]));
  const old = await fake('codex-old', ['shell_tool   stable   true', 'apps   stable   false']);
  assert.deepEqual(await codexUnguardedFeatureArgs(old), []);
  const broken = await fake('codex-broken', [], 2);
  assert.deepEqual(await codexUnguardedFeatureArgs(broken), []);
  assert.deepEqual(await codexUnguardedFeatureArgs(path.join(root, 'missing')), []);
  assert.deepEqual(await codexUnguardedFeatureArgs(null), []);
});
