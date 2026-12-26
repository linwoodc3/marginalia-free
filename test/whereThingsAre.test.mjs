// The "where-things-are" guide tells the agent where to send a person. Every label in it must
// still be on screen: a renamed button or setting without a map update fails here.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { mkdtemp } from 'node:fs/promises';
import esbuild from 'esbuild';
import { FREE_SOURCE } from './helpers/edition.mjs';

const out = path.join(await mkdtemp(path.join(tmpdir(), 'marginalia-where-')), 'where.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/services/whereThingsAre.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'silent' });
const { PLACES, SETTINGS_SECTIONS, whereThingsAreGuide } = await import(pathToFileURL(out).href);

const walk = (dir) => readdirSync(dir).flatMap((n) => { const p = path.join(dir, n); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') && !p.endsWith('whereThingsAre.ts') ? [p] : []; });
const source = walk('src').map((f) => readFileSync(f, 'utf8')).join('\n');

test('every on-screen label in the map still exists in the code', () => {
  const missing = [];
  for (const [name, place] of Object.entries(PLACES)) for (const label of place.labels) if (!source.includes(label)) missing.push(`${name}: "${label}"`);
  for (const s of SETTINGS_SECTIONS) {
    if (!source.includes(s.section)) missing.push(`Settings section: "${s.section}"`);
    for (const item of s.items) if (!source.includes(item)) missing.push(`Settings → ${s.section}: "${item}"`);
    // Paid items exist only in the Pro and Team source; the Free source shows the plan instead.
    if (!FREE_SOURCE) for (const item of s.paid?.items ?? []) if (!source.includes(item)) missing.push(`Settings → ${s.section}: "${item}"`);
  }
  assert.deepEqual(missing, [], `Update src/services/whereThingsAre.ts for these renamed or removed labels:\n${missing.join('\n')}`);
});

test('the guide is offered to the agent and tells it not to invent places', () => {
  const view = readFileSync('src/view.ts', 'utf8');
  assert.match(view, /name: 'where-things-are'.*text: whereThingsAreGuide\(\)/);
  const guide = whereThingsAreGuide();
  assert.match(guide, /Never invent a menu item or setting/);
  assert.match(guide, /"Save error report"/);
  assert.match(guide, /Scheduled jobs \(three in every plan, more with Pro\)/);
  assert.ok(guide.length < 12000, `guide is ${guide.length} characters; keep it small enough to load on demand`);
});
