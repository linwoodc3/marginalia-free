import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import { PAID_SKIP } from './helpers/edition.mjs';

// What each plan gets. A person with a Pro key gets every Pro feature and no Team feature; a person with a
// Team key gets both; a person with no key (or the Free download) gets neither. This test checks the tier
// table, that every feature is enforced somewhere, that the in-app doors to Team work are guarded, and that
// the tool server agrees for each tier. (The signed-key path is in license.test.mjs and licenseBypass.test.mjs.)
const bundlePath = path.resolve('.entitlements.test.cjs');
await esbuild.build({ stdin: { contents: "export { PRO_FEATURES, MANAGER_FEATURES, TEAM_ONLY_FEATURES, TIER_FEATURES } from './src/license/license';", resolveDir: path.resolve('.'), loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile: bundlePath, logLevel: 'silent' });
const lic = createRequire(import.meta.url)(bundlePath);
const root = await mkdtemp(path.join(tmpdir(), 'marginalia-ent-'));
test.after(async () => { await rm(bundlePath, { force: true }); await rm(root, { recursive: true, force: true }); });

const PRO = [...lic.PRO_FEATURES];
const MANAGER = [...lic.MANAGER_FEATURES];
const TEAM_ONLY = [...lic.TEAM_ONLY_FEATURES];

test('the tier table: Manage is Pro plus the manager tools, Team adds shared folders, and each tier has nothing from above', () => {
  assert.deepEqual([...lic.TIER_FEATURES.pro].sort(), [...PRO].sort());
  assert.deepEqual([...lic.TIER_FEATURES.manage].sort(), [...PRO, ...MANAGER].sort());
  assert.deepEqual([...lic.TIER_FEATURES.team].sort(), [...PRO, ...MANAGER, ...TEAM_ONLY].sort());
  for (const feature of [...MANAGER, ...TEAM_ONLY]) assert.ok(!lic.TIER_FEATURES.pro.includes(feature), `${feature} must not be in Pro`);
  for (const feature of TEAM_ONLY) assert.ok(!lic.TIER_FEATURES.manage.includes(feature), `${feature} must not be in Manage`);
  assert.equal(new Set([...PRO, ...MANAGER, ...TEAM_ONLY]).size, PRO.length + MANAGER.length + TEAM_ONLY.length, 'a feature is listed twice');
});

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? sourceFiles(full) : full.endsWith('.ts') && !full.endsWith('license/license.ts') ? [full] : [];
  });
}

// The Free source has the paid code replaced by stand-ins, so only the paid source can show the checks.
test('every paid feature is enforced somewhere in the source', { skip: PAID_SKIP }, () => {
  const text = sourceFiles('src').map((file) => readFileSync(file, 'utf8')).join('\n');
  // python_full is enforced by shipping: the bundled Python is only in the Pro files (see analysisMcpServer.ts).
  for (const feature of [...PRO, ...MANAGER, ...TEAM_ONLY].filter((f) => f !== 'python_full')) {
    assert.ok(text.includes(`'${feature}'`), `${feature} is in the tier table but nothing checks it`);
  }
});

test('every in-app door to Team work checks the license first', () => {
  const view = readFileSync('src/view.ts', 'utf8');
  const main = readFileSync('src/main.ts', 'utf8');
  const body = (text, header) => {
    const start = text.indexOf(header);
    assert.ok(start >= 0, `${header} is missing`);
    return text.slice(start, start + 700);
  };
  // Cards in the chat save records directly, so they are not covered by the licensed tool.
  assert.match(body(view, 'private async presentYearNotesApprovals('), /hasProFeature\('year_notes'\)/);
  assert.match(body(view, 'private async presentTeamDrafts('), /hasProFeature\('team_journal'\)/);
  assert.match(body(main, '  openPeopleRecord('), /hasProFeature\('year_notes'\)/);
  assert.match(body(main, '  openManagerStart('), /hasProFeature\('manager_tools'\)/);
  assert.match(body(main, 'private async startManagerTask('), /hasProFeature\('manager_tools'\)/);
  assert.match(body(main, 'async addPersonToTeam('), /hasProFeature\('manager_tools'\)/);
  assert.match(body(main, "id: 'open-private-year-notes'"), /hasProFeature\('year_notes'\)/);
  assert.match(body(main, "id: 'shared-files'"), /hasProFeature\('shared_folders'\)/);
  // Manage and Team both get the manager tools; only Team gets shared folders.
  // Pro sees the people-management skills, so the model is told to say they need Team.
  assert.match(view, /hasProFeature\('manager_tools'\) \? '' : teamLicenseGuidance\(\)/);
  // A Team key pasted while Obsidian is open starts shared folders without a restart.
  assert.match(main.slice(main.indexOf('applyLicense(): LicenseStatus')), /startSharedFiles\(/);
});

function call(env, name, args = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['marginalia-analysis-mcp.cjs'], { env: { ...process.env, MARGINALIA_ANALYSIS_WORKSPACE: root, ...env }, stdio: ['pipe', 'pipe', 'ignore'] });
    let buf = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('timeout')); }, 30_000);
    child.stdout.on('data', (chunk) => {
      buf += chunk; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        const msg = JSON.parse(line);
        if (msg.id === 2) { clearTimeout(timer); child.kill(); resolve(msg.result); }
      }
    });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) + '\n');
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } }) + '\n');
  });
}
const refused = (result) => result.isError === true && /pro_feature/.test(result.content[0].text);

test('the tool server gives each plan exactly its tools', { skip: PAID_SKIP }, async () => {
  const proTools = ['make_movie', 'make_evidence_explorer'];
  const teamTools = ['team_journal', 'year_notes', 'shared_files'];
  const plans = {
    none: { features: '', gets: [] },
    pro: { features: lic.TIER_FEATURES.pro.join(','), gets: proTools },
    manage: { features: lic.TIER_FEATURES.manage.join(','), gets: [...proTools, 'team_journal', 'year_notes'] },
    team: { features: lic.TIER_FEATURES.team.join(','), gets: [...proTools, ...teamTools] },
  };
  for (const [plan, { features, gets }] of Object.entries(plans)) {
    for (const tool of [...proTools, ...teamTools]) {
      const result = await call({ MARGINALIA_LICENSE_FEATURES: features }, tool, { action: 'read' });
      assert.equal(refused(result), !gets.includes(tool), `${plan} plan, tool ${tool}`);
    }
  }
});
