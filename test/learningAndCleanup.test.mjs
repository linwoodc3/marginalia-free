import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, writeFile, rm, utimes, readdir, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const require = createRequire(import.meta.url);
const out = path.resolve('.learningAndCleanup.test');
await esbuild.build({ entryPoints: ['src/services/scratchSweep.ts', 'src/agent/network.ts'], bundle: true, platform: 'node', format: 'cjs', outdir: out, outExtension: { '.js': '.cjs' }, logLevel: 'silent' });
// Built at the repo root so sql.js finds its wasm, as the other database tests do.
const aboutBundle = path.resolve('.learningAboutMe.test.cjs');
await esbuild.build({ entryPoints: ['src/agent/aboutMe.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: aboutBundle, logLevel: 'silent' });
const A = require(aboutBundle);
const S = require(path.join(out, 'services', 'scratchSweep.cjs'));
const N = require(path.join(out, 'agent', 'network.cjs'));
test.after(async () => { await rm(out, { recursive: true, force: true }); await rm(aboutBundle, { force: true }); });

const save = (file, key, category, value, status = 'inferred') => A.aboutMeSave(file, { key, category, value, status, source: 'test' });

test('learning stays small: a near-duplicate updates the fact it repeats', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-learn-'));
  const file = path.join(dir, 'About me.sqlite');
  try {
    await save(file, 'deliverable/monthly', 'deliverable', 'Monthly budget report to the finance director');
    const again = await save(file, 'deliverable/budget-report', 'deliverable', 'Monthly budget report for the finance director');
    assert.equal(again.saved, true);
    assert.equal(again.fact.key, 'deliverable/monthly');
    assert.match(again.reason, /near-duplicate/);
    assert.equal((await A.aboutMeRead(file)).length, 1);
    assert(A.factSimilarity('weekly status email to the team', 'quarterly board deck') < 0.2);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('a full category drops its stalest guess, never a confirmed fact', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-learn-'));
  const file = path.join(dir, 'About me.sqlite');
  try {
    const limit = A.ABOUT_ME_LIMITS.misses;
    await save(file, 'misses/confirmed', 'misses', 'Forgets to attach the appendix', 'confirmed');
    for (let i = 1; i < limit; i++) await save(file, `misses/m${i}`, 'misses', `Unrelated miss number ${i} alpha${i} beta${i} gamma${i}`);
    assert.equal((await A.aboutMeRead(file, 'misses')).length, limit);
    const extra = await save(file, 'misses/new', 'misses', 'Leaves expense receipts until month end');
    assert.equal(extra.saved, true);
    assert.match(extra.reason, /oldest guess \(misses\/m1\)/);
    const keys = (await A.aboutMeRead(file, 'misses')).map((f) => f.key);
    assert.equal(keys.length, limit);
    assert(keys.includes('misses/confirmed'));
    assert(!keys.includes('misses/m1'));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('a category full of confirmed facts refuses a new guess with a reason', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-learn-'));
  const file = path.join(dir, 'About me.sqlite');
  try {
    for (let i = 0; i < A.ABOUT_ME_LIMITS.role; i++) await save(file, `role/r${i}`, 'role', `Distinct role statement ${i} delta${i} omega${i}`, 'confirmed');
    const refused = await save(file, 'role/new', 'role', 'Acting program lead until March');
    assert.equal(refused.saved, false);
    assert.match(refused.reason, /confirmed/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('the learning nudge asks for quiet, bounded saves', () => {
  assert.match(A.LEARNING_NUDGE, /At most one save per turn/);
  assert.match(A.LEARNING_NUDGE, /Update an existing key/);
  assert.equal(A.INFERRED_EXPIRY_DAYS, 180);
});

test('the network notice names the organization once, and changes only when what is used changes', () => {
  assert.equal(N.networkNotice(undefined, []), null);
  const certs = [{ pem: 'x', subject: 'Contoso Root CA', expires: 'Jan 1 2030', organization: 'Contoso Ltd' }];
  const a = N.networkNotice('http://user:secret@proxy.contoso.com:8080', certs);
  assert.match(a.text, /You’re on the Contoso Ltd network/);
  assert.match(a.text, /proxy\.contoso\.com:8080/);
  assert.doesNotMatch(a.text, /secret/);
  assert.match(a.text, /Settings → Network and web search/);
  assert.equal(N.networkNotice('http://user:secret@proxy.contoso.com:8080', certs).signature, a.signature);
  assert.notEqual(N.networkNotice('http://proxy2.contoso.com:8080', certs).signature, a.signature);
  assert.match(N.networkNotice(undefined, [{ ...certs[0], organization: undefined }]).text, /organization network.*Contoso Root CA/);
});

test('cleanup removes only Marginalia’s old scratch items and keeps recovery drafts, conversations and new work', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'marginalia-sweep-test-'));
  const pluginTmp = path.join(root, 'plugin-tmp');
  const osTmp = path.join(root, 'os-tmp');
  const old = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const make = async (dir, name, isDir = true, age = old) => {
    const p = path.join(dir, name);
    if (isDir) { await mkdir(p, { recursive: true }); await writeFile(path.join(p, 'f.txt'), 'x'.repeat(1000)); } else await writeFile(p, 'y'.repeat(500));
    await utimes(p, age, age);
    return p;
  };
  try {
    await mkdir(pluginTmp, { recursive: true }); await mkdir(osTmp, { recursive: true });
    await make(pluginTmp, 'marginalia-instructions-abc');
    await make(pluginTmp, 'opencode-storage');
    await make(pluginTmp, 'marginalia-session-new', true, new Date());
    await make(osTmp, 'marginalia-export-1');
    await make(osTmp, 'marginalia-draft-2');
    await make(osTmp, 'marginalia-recovery-Report-1.docx', false);
    await make(osTmp, 'someone-elses-folder');
    await make(osTmp, 'marginalia-unknown-thing');
    const outside = await make(root, 'outside-target');
    await symlink(outside, path.join(osTmp, 'marginalia-export-link'));
    const result = S.sweepScratch({ pluginTmp, osTmp });
    assert.equal(result.removed, 3);
    assert(result.bytes >= 3000);
    assert.deepEqual((await readdir(pluginTmp)).sort(), ['marginalia-session-new', 'opencode-storage']);
    assert.deepEqual((await readdir(osTmp)).sort(), ['marginalia-export-link', 'marginalia-recovery-Report-1.docx', 'marginalia-unknown-thing', 'someone-elses-folder']);
    assert.deepEqual(await readdir(outside), ['f.txt']);
    // At unload this session's own folder goes whatever its age.
    assert.equal(S.sweepScratch({ pluginTmp, minAgeMs: 0 }).removed, 1);
    assert.match(S.sweepNotice(result), /cleared 3 temporary items .* Your notes and documents were not touched/);
    assert.equal(S.sweepNotice({ removed: 0, bytes: 0, failed: 0 }), null);
  } finally { await rm(root, { recursive: true, force: true }); }
});
