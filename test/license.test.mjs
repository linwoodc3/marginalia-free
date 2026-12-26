import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Licenses are signed by hand offline (scripts/license/sign-license.mjs) and
// checked in the plugin with the built-in public key (src/license/license.ts).
const dir = await mkdtemp(path.join(tmpdir(), 'license-'));
const bundle = path.join(dir, 'l.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/license/license.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, logLevel: 'silent' });
const L = createRequire(import.meta.url)(bundle);
test.after(() => rm(dir, { recursive: true, force: true }));

const ENC = 'base64url';
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const keys = { 'test-1': publicKey.export({ format: 'jwk' }).x };
const NOW = Date.parse('2026-12-03T12:00:00Z');
function makeKey(claims, key = privateKey) {
  const body = `MARGINALIA-1.${Buffer.from(JSON.stringify({ v: 1, kid: 'test-1', id: 'L1', licensee: 'Ana Ruiz', tier: 'pro', issued: '2026-12-01', expires: '2027-12-01', ...claims })).toString(ENC)}`;
  return `${body}.${sign(null, Buffer.from(body), key).toString(ENC)}`;
}
const check = (text, extra = {}) => L.checkLicense(text, { publicKeys: keys, now: NOW, ...extra });

test('no key means free, with a plain message', () => {
  const s = check('');
  assert.equal(s.state, 'none');
  assert.equal(s.features.size, 0);
});

test('a valid Pro key turns on Pro features, not Team ones', () => {
  const s = check(makeKey({}));
  assert.equal(s.state, 'valid');
  assert.ok(s.features.has('movies') && s.features.has('connector_actions') && s.features.has('scheduled_jobs'));
  assert.ok(!s.features.has('year_notes'));
  // Free since 2026-12-25: reading through connectors and image generation are not licensed features at all.
  assert.ok(!s.features.has('connectors') && !s.features.has('image_generation'));
  assert.match(s.message, /Marginalia Pro for Ana Ruiz, until 2027-12-01/);
});

test('a Team key adds the team features', () => {
  const s = check(makeKey({ tier: 'team' }));
  assert.ok(s.features.has('year_notes') && s.features.has('movies'));
});

test('a Manage key adds the manager tools but not shared folders', () => {
  const s = check(makeKey({ tier: 'manage' }));
  for (const f of ['year_notes', 'manager_tools', 'team_journal', 'movies', 'connector_actions']) assert.ok(s.features.has(f), f);
  assert.ok(!s.features.has('shared_folders'));
  assert.match(s.message, /Marginalia Manage for Ana Ruiz/);
});

test('a feature list narrows a key and cannot exceed its tier', () => {
  const s = check(makeKey({ features: ['movies', 'year_notes'] }));
  assert.deepEqual([...s.features], ['movies']);
});

test('pasted keys survive line breaks and spaces', () => {
  const key = makeKey({});
  assert.equal(check(`  ${key.slice(0, 40)}\n${key.slice(40)}  `).state, 'valid');
});

test('a changed key, a wrong signer or an unknown key id is refused', () => {
  const key = makeKey({});
  const [p, c, s] = key.split('.');
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(c, ENC).toString()), tier: 'team' })).toString(ENC);
  assert.equal(check(`${p}.${forged}.${s}`).state, 'invalid');
  assert.equal(check(makeKey({}, generateKeyPairSync('ed25519').privateKey)).state, 'invalid');
  assert.equal(check(makeKey({ kid: 'other' })).state, 'invalid');
  assert.equal(check('hello').state, 'invalid');
});

test('after the end date: 14 days of grace, then free with nothing lost', () => {
  const grace = check(makeKey({ expires: '2026-11-25' }));
  assert.equal(grace.state, 'grace');
  assert.ok(grace.features.has('movies'));
  assert.match(grace.message, /6 more days/);
  const expired = check(makeKey({ expires: '2026-11-01' }));
  assert.equal(expired.state, 'expired');
  assert.equal(expired.features.size, 0);
  assert.match(expired.message, /nothing you made is lost/);
});

test('turning the clock back does not extend a key', () => {
  const key = makeKey({ expires: '2026-12-10' });
  assert.equal(check(key, { lastSeen: '2027-01-01' }).state, 'expired');
  assert.equal(L.nextLastSeen('2027-01-01', NOW), '2027-01-01');
  assert.equal(L.nextLastSeen('2026-01-01', NOW), '2026-12-03');
});

test('tool servers read the licensed features; outside Marginalia everything is on', () => {
  assert.equal(L.featureFromEnv('movies', {}), true);
  assert.equal(L.featureFromEnv('movies', { MARGINALIA_LICENSE_FEATURES: '*' }), true);
  assert.equal(L.featureFromEnv('movies', { MARGINALIA_LICENSE_FEATURES: '' }), false);
  assert.equal(L.featureFromEnv('movies', { MARGINALIA_LICENSE_FEATURES: 'connector_actions,movies' }), true);
});

test('the signing scripts make a key the plugin accepts', async () => {
  const keyDir = path.join(dir, 'keys');
  const repo = path.join(dir, 'repo');
  // Run the scripts against a copy of publicKeys.ts so the real one is untouched.
  const { mkdir, copyFile } = await import('node:fs/promises');
  await mkdir(path.join(repo, 'scripts', 'license'), { recursive: true });
  await mkdir(path.join(repo, 'src', 'license'), { recursive: true });
  for (const f of ['make-signing-key.mjs', 'sign-license.mjs', 'months.mjs']) await copyFile(path.resolve('scripts/license', f), path.join(repo, 'scripts', 'license', f));
  await writeFile(path.join(repo, 'src', 'license', 'publicKeys.ts'), 'export const LICENSE_PUBLIC_KEYS: Record<string, string> = {\n};\n');
  execFileSync(process.execPath, [path.join(repo, 'scripts/license/make-signing-key.mjs'), '--kid', 'test-9', '--dir', keyDir], { stdio: 'pipe' });
  const source = await readFile(path.join(repo, 'src/license/publicKeys.ts'), 'utf8');
  const x = /'test-9': '([^']+)'/.exec(source)[1];
  const key = execFileSync(process.execPath, [path.join(repo, 'scripts/license/sign-license.mjs'), '--licensee', 'Org Ltd', '--tier', 'team', '--months', '12', '--dir', keyDir], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const s = L.checkLicense(key, { publicKeys: { 'test-9': x } });
  assert.equal(s.state, 'valid');
  assert.equal(s.claims.tier, 'team');
  assert.match(await readFile(path.join(keyDir, 'issued.jsonl'), 'utf8'), /Org Ltd/);
});

test('monthly keys: a week of grace, a reminder in the last week', () => {
  assert.equal(check(makeKey({ plan: 'monthly', expires: '2026-11-28' })).state, 'grace');
  assert.equal(check(makeKey({ plan: 'monthly', expires: '2026-11-25' })).state, 'expired');
  assert.equal(check(makeKey({ plan: 'yearly', expires: '2026-11-25' })).state, 'grace');
  assert.match(check(makeKey({ plan: 'monthly', expires: '2026-12-06' })).message, /ends in 3 days/);
  assert.doesNotMatch(check(makeKey({ expires: '2027-06-01' })).message, /ends in/);
});

test('monthly signing: renew continues from the last end date; due lists who to renew', async () => {
  const keyDir = path.join(dir, 'monthly-keys');
  const repo = path.join(dir, 'monthly-repo');
  const { mkdir, copyFile } = await import('node:fs/promises');
  await mkdir(path.join(repo, 'scripts', 'license'), { recursive: true });
  await mkdir(path.join(repo, 'src', 'license'), { recursive: true });
  for (const f of ['make-signing-key.mjs', 'sign-license.mjs', 'months.mjs']) await copyFile(path.resolve('scripts/license', f), path.join(repo, 'scripts', 'license', f));
  await writeFile(path.join(repo, 'src', 'license', 'publicKeys.ts'), 'export const LICENSE_PUBLIC_KEYS: Record<string, string> = {\n};\n');
  const run = (...a) => execFileSync(process.execPath, [path.join(repo, 'scripts/license/sign-license.mjs'), ...a, '--dir', keyDir], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  execFileSync(process.execPath, [path.join(repo, 'scripts/license/make-signing-key.mjs'), '--kid', 'test-m', '--dir', keyDir], { stdio: 'pipe' });
  const x = /'test-m': '([^']+)'/.exec(await readFile(path.join(repo, 'src/license/publicKeys.ts'), 'utf8'))[1];
  const first = L.checkLicense(run('--licensee', 'Monthly Co', '--plan', 'monthly'), { publicKeys: { 'test-m': x } });
  assert.equal(first.claims.plan, 'monthly');
  const due = run('--due', '40');
  assert.match(due, /Monthly Co/);
  const id = /--renew (\S+)/.exec(due)[1];
  const second = L.checkLicense(run('--renew', id), { publicKeys: { 'test-m': x } });
  assert.equal(second.claims.id, id);
  assert.equal(second.claims.plan, 'monthly');
  assert.ok(second.claims.expires > first.claims.expires);
  const [y, m] = first.claims.expires.split('-').map(Number);
  assert.equal(second.claims.expires.slice(0, 7), new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7));
});

test('month arithmetic keeps month ends sensible', async () => {
  const { addMonths } = await import(pathToFileURL(path.resolve('scripts/license/months.mjs')).href);
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(addMonths('2026-12-03', 1), '2027-01-03');
  assert.equal(addMonths('2026-12-03', 12), '2027-12-03');
});

test('tiers as decided on 2026-12-05 and 2026-12-22: languages and terminology are free; deep research and policy templates are Pro', async () => {
  assert.equal(L.PRO_FEATURES.includes('research_deep'), true);
  assert.equal(L.PRO_FEATURES.includes('admin_policy'), true);
  for (const free of ['document_language', 'terminology', 'shared_terminology']) {
    assert.equal([...L.PRO_FEATURES, ...L.MANAGER_FEATURES, ...L.TEAM_ONLY_FEATURES].includes(free), false, `${free} stays free`);
  }
  assert.deepEqual([...L.MANAGER_FEATURES], ['year_notes', 'manager_tools', 'team_journal']);
  assert.deepEqual([...L.TEAM_ONLY_FEATURES], ['shared_folders']);
  const { readFile } = await import('node:fs/promises');
  assert.match(await readFile('src/skills/investigate.ts', 'utf8'), /hasProFeature\('research_deep'\) \? FULL_ROUNDS : 1/, 'free Investigate runs one round');
  // 2026-12-22: Free opens agentic research and pauses it after one round and the start of the
  // second; past that needs research_deep. Organization policy restrictions apply in every edition.
  assert.match(await readFile('src/research/service.ts', 'utf8'), /freePreview: \(\) => !hasProFeature\('research_deep'\)/, 'Free agentic research stops early');
  assert.match(await readFile('src/main.ts', 'utf8'), /organizationPolicyFor\(this\.policyLoad\.policy, hasProFeature\('admin_policy'\)\)/, 'policy restrictions apply in Free');
});
