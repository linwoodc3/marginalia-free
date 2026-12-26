import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import esbuild from 'esbuild';

const bundlePath = path.resolve('.skillEntitlement.test.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/services/skillRegistry.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath });
const m = createRequire(import.meta.url)(bundlePath);
test.after(async () => { await rm(bundlePath, { force: true }); });

async function suite() {
  const root = await mkdtemp(path.join(tmpdir(), 'skill-tier-'));
  const bundled = path.join(root, 'bundled'), own = path.join(root, 'own');
  for (const [folder, name] of [[bundled, 'prepare-meeting'], [bundled, 'decision-brief'], [bundled, 'year-notes'], [own, 'decision-brief-mine'], [own, 'year-notes']]) {
    const dir = path.join(folder, name === 'year-notes' && folder === own ? 'year-notes-own' : name);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'SKILL.md'), `---\nname: ${name}\ndescription: ${name} ${folder === own ? 'own copy' : 'shipped'} skill for tests\n---\nBody\n`);
  }
  return { root, bundled, own, sources: { enabledFolders: [bundled, own], disabledFolders: [], bundledFolders: [bundled] } };
}
const mine = new Set(['prepare-meeting', 'decision-brief', 'year-notes', 'decision-brief-mine', 'year-notes-own']);
const names = async (sources) => (await m.discoverSkillsFromSources(sources)).map((s) => path.basename(path.dirname(s.path))).filter((n) => mine.has(n)).sort();

test('tiers: Pro-only and manager skills are told apart, and the lists do not overlap', () => {
  const tiers = JSON.parse(readFileSync('src/services/skillTiers.json', 'utf8'));
  assert.ok(tiers.pro.length > 40 && tiers.manager.length >= 10);
  assert.equal(tiers.pro.filter((n) => tiers.manager.includes(n)).length, 0);
  assert.equal(m.skillTier('decision-brief'), 'pro');
  assert.equal(m.skillTier('Year-Notes'), 'manager');
  assert.equal(m.skillTier('prepare-meeting'), null);
  assert.equal(m.skillTier('brag-sheet'), 'pro', 'personal career records are Pro, not manager');
});

test('no key: Free skills only; Pro key: plus Pro skills; Manage or Team key: everything; skills you own are never locked', async () => {
  const { root, sources } = await suite();
  try {
    m.setSkillEntitlement({ pro: false, manager: false });
    assert.deepEqual(await names(sources), ['decision-brief-mine', 'prepare-meeting', 'year-notes-own']);
    m.setSkillEntitlement({ pro: true, manager: false });
    assert.deepEqual(await names(sources), ['decision-brief', 'decision-brief-mine', 'prepare-meeting', 'year-notes-own']);
    m.setSkillEntitlement({ pro: true, manager: true });
    assert.ok((await names(sources)).includes('year-notes'));
    m.setSkillEntitlement(null);
    assert.ok((await names(sources)).includes('year-notes'), 'with no entitlement set, nothing is locked');
  } finally { m.setSkillEntitlement(null); await rm(root, { recursive: true, force: true }); }
});

test('locked skill names are listed for the agent only when the key lacks them', () => {
  assert.deepEqual(m.lockedSkillNames({ pro: true, manager: true }), { pro: [], manager: [] });
  const none = m.lockedSkillNames({ pro: false, manager: false });
  assert.ok(none.pro.includes('decision-brief') && none.manager.includes('year-notes'));
  const pro = m.lockedSkillNames({ pro: true, manager: false });
  assert.equal(pro.pro.length, 0);
  assert.ok(pro.manager.includes('team-journal'));
});
