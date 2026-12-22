import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Where a designed visual goes in a Word draft: after any paragraph, or in
// place of an existing figure, without Python.
const bundlePath = path.resolve('.visualPlacement.test.cjs');
await esbuild.build({ entryPoints: ['src/services/visualPlacement.ts'], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath, logLevel: 'silent' });
const { planPlacements, looksLikeCaption } = createRequire(import.meta.url)(bundlePath);
test.after(() => rm(bundlePath, { force: true }));

const doc = [
  { tag: 'h1', text: 'The Chiefs Win the Games They Should', image: false },
  { tag: 'p', text: 'Kansas City’s 5-2 start rests on beating the teams it should beat.', image: false },
  { tag: 'p', text: '', image: true, alt: 'Points by week', caption: 'Figure 1. Points scored and allowed by week' },
  { tag: 'p', text: 'Figure 1. Points scored and allowed by week', image: false },
  { tag: 'p', text: 'The next month will show whether that is a pattern.', image: false },
];

test('every paragraph and figure is a place; the caption travels with its figure', () => {
  const { placements } = planPlacements(doc, -1);
  assert.deepEqual(placements.map((p) => p.label), [
    'At the start of the document',
    'After heading: The Chiefs Win the Games They Should',
    'After paragraph: Kansas City’s 5-2 start rests on beating the teams it should beat.',
    'Replace figure: Figure 1. Points scored and allowed by week',
    'After figure: Figure 1. Points scored and allowed by week',
    'After paragraph: The next month will show whether that is a pattern.',
  ]);
});

test('starting from a figure defaults to replacing it', () => {
  const { placements, defaultIndex } = planPlacements(doc, 2);
  assert.equal(placements[defaultIndex].mode, 'replace');
  assert.equal(placements[defaultIndex].block, 2);
});

test('starting from a paragraph defaults to after it; no selection defaults to the end', () => {
  assert.equal(planPlacements(doc, 1).placements[planPlacements(doc, 1).defaultIndex].block, 1);
  const end = planPlacements(doc, -1);
  assert.equal(end.placements[end.defaultIndex].block, 4);
});

test('captions are recognised by their label', () => {
  assert.equal(looksLikeCaption('Figure 2: Rushing yards'), true);
  assert.equal(looksLikeCaption('Table 1. Opponents'), true);
  assert.equal(looksLikeCaption('Figures show the Chiefs won.'), false);
});

test('an image sharing a paragraph with text is not offered for whole-paragraph replacement', () => {
  const mixed = [{ tag: 'p', text: 'Keep this explanation', image: true, alt: 'Diagram' }, { tag: 'p', text: 'Figure 1. Separate paragraph', image: false }];
  const { placements, defaultIndex } = planPlacements(mixed, 0);
  assert.deepEqual(placements.map((p) => p.label), [
    'At the start of the document',
    'After paragraph: Keep this explanation',
    'After paragraph: Figure 1. Separate paragraph',
  ]);
  assert.equal(placements[defaultIndex].mode, 'after');
});
