import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { rm, writeFile } from 'node:fs/promises';
import esbuild from 'esbuild';
import { PAID_SKIP } from './helpers/edition.mjs';

// One bundle for the pure analytics, combiner and connector modules.
const entry = path.resolve('.analyticsSharing.entry.ts');
const bundlePath = path.resolve('.analyticsSharing.test.cjs');
await writeFile(entry, [
  "export * from './src/services/analytics';",
  "export * from './src/services/analyticsTaxonomy';",
  "export * from './src/services/analyticsAggregate';",
  "export { applyConnectorSettings, connectorServerConfig, splitCommandLine, connectorNameFrom } from './src/services/connectors';",
].join('\n'));
await esbuild.build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath, external: ['obsidian', 'electron'] });
const require = createRequire(import.meta.url);
const m = require(bundlePath);
test.after(async () => { await rm(bundlePath, { force: true }); await rm(entry, { force: true }); });

function plugin(enabled = true) {
  return { settings: { analytics: { enabled, defaultOnApplied: true, startedAt: null, buckets: [] } }, saveSettings: async () => {} };
}

test('tools are grouped by kind of work; connectors are matched by server name', () => {
  assert.deepEqual(m.classifyTool('read', []), { tool_source: 'builtin', tool_category: 'read_files' });
  assert.deepEqual(m.classifyTool('skill', [], { name: 'evidence-weighing' }), { tool_source: 'builtin', tool_category: 'use_skill', skill_name: 'evidence-weighing' });
  assert.equal(m.classifyTool('marginalia_analyze_data', []).tool_category, 'data_analysis');
  const gh = m.classifyTool('github_enterprise_search_issues', ['github', 'github_enterprise']);
  assert.equal(gh.connector, 'github_enterprise');
  assert.equal(gh.connector_tool, 'github_enterprise.search_issues');
  assert.equal(m.classifyTool('my_server_ping', ['my.server']).connector, 'my.server');
  assert.equal(m.classifyTool('mystery', []).tool_source, 'runtime_plugin');
});

test('nothing private survives: errors, file types and model ids are reduced to labels', () => {
  assert.equal(m.errorCategory('Provider "x" returned 401: invalid api key sk-abc'), 'auth');
  assert.equal(m.errorCategory('OpenCode fast-mode server did not become ready within 10 seconds'), 'timeout');
  assert.equal(m.errorCategory('429 Too Many Requests'), 'rate_limit');
  assert.equal(m.safeExtension('docx'), 'docx');
  assert.equal(m.safeExtension('acmeproj'), 'other');
  assert.equal(m.safeModelId('ft:gpt-4o:acme:secret', 'gpt_4', 'openai'), 'fine_tuned');
  assert.equal(m.safeModelId('acme-internal-7b', 'other', 'openai_compatible'), 'other_model');
  assert.equal(m.safeModelId('models/gemini-2.5-flash', 'gemini', 'google'), 'gemini-2.5-flash');
  assert.equal(m.safeModelId('qwen-custom', 'other', 'local'), 'qwen-custom');
});

test('events keep their own dimensions and declared pairs', () => {
  const p = plugin();
  m.recordAnalyticsEvent(p, 'tool_used', { tool_category: 'read_files', tool_outcome: 'ok', connector: 'github' });
  m.recordAnalyticsEvent(p, 'tool_used', { tool_category: 'read_files', tool_outcome: 'failed' });
  m.recordAnalyticsEvent(p, 'turn_completed', { turn_outcome: 'answered', model_family: 'gemini' });
  const bucket = p.settings.analytics.buckets[0];
  assert.equal(bucket.events.tool_used, 2);
  assert.deepEqual(bucket.eventDimensions.tool_used.tool_outcome, { ok: 1, failed: 1 });
  assert.equal(bucket.eventDimensions.turn_completed.tool_outcome, undefined);
  assert.deepEqual(bucket.pairs['tool_used:tool_category×tool_outcome'], { 'read_files|ok': 1, 'read_files|failed': 1 });
  assert.deepEqual(bucket.pairs['tool_used:connector×tool_outcome'], { 'github|ok': 1 });
  assert.deepEqual(bucket.pairs['turn_completed:turn_outcome×model_family'], { 'answered|gemini': 1 });
});

test('counting is opt-out: the upgrade turns it on once, then the user\'s choice stands', () => {
  const fresh = { analytics: undefined };
  assert.equal(m.normalizeAnalytics(fresh).enabled, true, 'new install');
  const legacyOff = { analytics: { enabled: false, startedAt: null, buckets: [] } };
  assert.equal(m.normalizeAnalytics(legacyOff).enabled, true, 'upgraded install, even if it was off before');
  legacyOff.analytics.enabled = false;
  assert.equal(m.normalizeAnalytics(legacyOff).enabled, false, 'turned off after the upgrade: stays off');
});

test('nothing is recorded while analytics is off', () => {
  const p = plugin(false);
  m.recordAnalyticsEvent(p, 'session_started', { runtime: 'opencode' });
  assert.equal(p.settings.analytics.buckets.length, 0);
});

test('export rolls days into ISO weeks with no time of day and a random id', () => {
  const settings = { analytics: { enabled: true, startedAt: '2026-09-28T09:13:00.000Z', buckets: [
    { date: '2026-09-28', events: { session_started: 2 }, dimensions: {}, eventDimensions: { session_started: { runtime: { opencode: 2 } } }, pairs: {} },
    { date: '2026-09-30', events: { session_started: 1 }, dimensions: {}, eventDimensions: { session_started: { runtime: { opencode: 1 } } }, pairs: {} },
    { date: '2026-10-05', events: { turn_completed: 4 }, dimensions: {}, eventDimensions: {}, pairs: {} },
  ] } };
  const out = m.buildAnalyticsExport(settings, { version: '0.2.0', platform: 'darwin' }, new Date(2026, 9, 6));
  assert.equal(out.schema, 'marginalia.analytics');
  assert.match(out.exportId, /^[0-9a-f]{32}$/);
  assert.equal(settings.analytics.exportId, out.exportId);
  assert.deepEqual(out.weeks.map((w) => [w.week, w.activeDays]), [['2026-W40', 2], ['2026-W41', 1]]);
  assert.equal(out.totals.eventDimensions.session_started.runtime.opencode, 3);
  assert.equal(out.coverage.activeDays, 3);
  assert.doesNotMatch(JSON.stringify(out), /T09:13|startedAt/);
  assert.equal(m.isoWeek('2027-01-01'), '2026-W53');
});

function fakeExport(id, { connector = 'github', sessions = 3, outcome = 'ok', week = '2026-W40' } = {}) {
  const period = {
    events: { session_started: sessions, tool_used: 2 },
    eventDimensions: { tool_used: { connector: { [connector]: 2 }, tool_outcome: { [outcome]: 2 } } },
    pairs: { 'tool_used:connector×tool_outcome': { [`${connector}|${outcome}`]: 2 } },
  };
  return JSON.stringify({ schema: 'marginalia.analytics', schemaVersion: 2, exportId: id, generatedOn: '2026-10-06', app: { version: '0.2.0', platform: 'darwin' },
    coverage: { firstWeek: week, lastWeek: week, weeks: 1, activeDays: 2 }, totals: period, weeks: [{ week, activeDays: 2, ...period }] });
}

test('combining hides values from fewer than k people and counts each person once', () => {
  const inputs = [
    ...['a', 'b', 'c', 'd', 'e'].map((id, i) => ({ name: `${id}.json`, text: fakeExport(id.repeat(32), { sessions: i + 1 }) })),
    { name: 'rare.json', text: fakeExport('f'.repeat(32), { connector: 'acme-secret-crm' }) },
    { name: 'again.json', text: fakeExport('a'.repeat(32), { sessions: 9 }) },
    { name: 'notes.json', text: '{"hello":1}' },
  ];
  const result = m.aggregateAnalyticsExports(inputs, 5);
  assert.equal(result.contributors, 6);
  assert.equal(result.duplicatesIgnored, 1);
  assert.deepEqual(result.skipped.map((s) => s.name), ['notes.json']);
  const csv = m.aggregateRowsToCsv(result.rows);
  assert.doesNotMatch(csv + JSON.stringify(result), /acme-secret-crm|aaaaaaaa|rare\.json/);
  const gh = result.highlights.byConnector.find((r) => r.label === 'github');
  assert.equal(gh.total, 10);
  assert.equal(gh.rate, 1);
  assert.equal(result.highlights.toolSuccessRate, 1);
  assert.equal(result.weeks[0].activeContributors, 6);
  assert.ok(result.suppressedRows > 0);
});

test('Settings connectors join discovered ones, and turned-off connectors are removed', { skip: PAID_SKIP }, () => {
  assert.deepEqual(m.splitCommandLine('npx -y "@scope/my server" --flag'), ['npx', '-y', '@scope/my server', '--flag']);
  assert.equal(m.connectorNameFrom('  Team Wiki! '), 'team-wiki');
  assert.equal(m.connectorServerConfig({ name: 'x', transport: 'remote', url: 'ftp://nope', command: '', headerName: '', headerValue: '' }), null);
  const caps = { mcpServers: { github: { type: 'remote', url: 'https://g' }, old: { type: 'local', command: ['x'] } }, mcpServerSources: { github: 'opencode_config', old: 'some-plugin' } };
  const merged = m.applyConnectorSettings(caps, {
    connectors: [{ name: 'Team Wiki', transport: 'remote', url: 'https://wiki/mcp', command: '', headerName: 'Authorization', headerValue: 'Bearer t' }],
    disabledConnectorNames: ['old'],
  });
  assert.deepEqual(Object.keys(merged.mcpServers).sort(), ['github', 'team-wiki']);
  assert.deepEqual(merged.mcpServers['team-wiki'].headers, { Authorization: 'Bearer t' });
  assert.equal(merged.mcpServerSources['team-wiki'], 'marginalia_settings');
  assert.ok(caps.mcpServers.old, 'discovered config is not mutated');
});

test('the email link names the attachment, keeps the counts out of the body, and survives reset', () => {
  const settings = { analytics: { enabled: true, startedAt: '2026-09-01T00:00:00Z', shareTo: ' research@example.org ', buckets: [] } };
  const data = m.buildAnalyticsExport(settings, { version: '0.2.0', platform: 'win32' }, new Date('2026-10-03T12:00:00Z'));
  const url = m.analyticsEmailUrl(settings.analytics.shareTo, data, 'marginalia-usage-2026-10-03-abc123.json');
  assert.ok(url.startsWith('mailto:research@example.org?subject='));
  const body = decodeURIComponent(new URL(url).searchParams.get('body') ?? '');
  assert.match(body, /Attached: marginalia-usage-2026-10-03-abc123\.json/);
  assert.match(body, /no activity yet/);
  assert.ok(!body.includes('"schema"'), 'export JSON stays in the attachment');
  assert.ok(url.includes('%0D%0A') && !/%0D%0D/.test(url), 'CRLF line breaks for Windows mail clients');
  assert.ok(url.length < 2000, 'short enough for Windows mailto handlers');
  assert.equal(m.analyticsEmailUrl('', data, 'f.json').startsWith('mailto:?subject='), true);

  m.resetAnalytics(settings);
  assert.equal(settings.analytics.shareTo, 'research@example.org');
});

test('the Settings sample is an excerpt of the real export and never adds fields', () => {
  const p = plugin();
  for (const tool of ['read', 'write', 'bash', 'grep']) m.recordAnalyticsEvent(p, 'tool_used', { tool_category: tool, outcome: 'ok' });
  const data = m.buildAnalyticsExport(p.settings, { version: '0.2.0', platform: 'win32' });
  const sample = m.analyticsSample(data, 3);
  assert.deepEqual(sample.eventTotals, data.totals.events);
  for (const [event, dims] of Object.entries(sample.breakdowns)) {
    for (const [dim, counts] of Object.entries(dims)) {
      assert.ok(Object.keys(counts).length <= 3);
      for (const [value, n] of Object.entries(counts)) assert.equal(n, data.totals.eventDimensions[event][dim][value]);
    }
  }
  assert.ok(!('exportId' in sample) && !('weeks' in sample) && !('pairs' in sample));
});
