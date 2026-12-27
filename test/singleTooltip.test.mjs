import assert from 'node:assert/strict';
import path from 'node:path';
import { rm } from 'node:fs/promises';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const out = path.resolve('.singleTooltip.test.cjs');
await esbuild.build({ entryPoints: ['src/services/singleTooltip.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'silent' });
const { useOneTooltip } = createRequire(import.meta.url)(out);
test.after(() => rm(out, { force: true }));

const el = (tagName, attrs) => {
  const map = new Map(Object.entries(attrs));
  return { tagName, map, getAttribute: (n) => map.get(n) ?? null, setAttribute: (n, v) => map.set(n, v), removeAttribute: (n) => map.delete(n) };
};

test('a button with an aria-label and a title keeps only the aria-label (one hover, not two)', () => {
  const b = el('BUTTON', { 'aria-label': 'Copy formatted content', title: 'Copy formatted content' });
  assert.equal(useOneTooltip(b), true);
  assert.equal(b.getAttribute('title'), null);
  assert.equal(b.getAttribute('aria-label'), 'Copy formatted content');
});

test('the aria-label wins even when the title says something shorter (the email button)', () => {
  const b = el('button', { 'aria-label': 'Open in email: nothing is sent until you press Send.', title: 'Open in email' });
  useOneTooltip(b);
  assert.equal(b.getAttribute('aria-label'), 'Open in email: nothing is sent until you press Send.');
  assert.equal(b.getAttribute('title'), null);
});

test('a title-only button gets Obsidian\'s pointer tooltip instead of the browser box', () => {
  const b = el('button', { title: 'Retry' });
  useOneTooltip(b);
  assert.equal(b.getAttribute('aria-label'), 'Retry');
  assert.equal(b.getAttribute('title'), null);
});

test('rows, cards and plain text keep their title; an empty aria-label does not hide the title text', () => {
  const row = el('div', { title: 'Chat title\n2026-12-26' });
  assert.equal(useOneTooltip(row), false);
  assert.equal(row.getAttribute('title'), 'Chat title\n2026-12-26');
  const b = el('button', { 'aria-label': '  ', title: 'More' });
  useOneTooltip(b);
  assert.equal(b.getAttribute('aria-label'), 'More');
  const noText = el('button', { title: '' });
  useOneTooltip(noText);
  assert.equal(noText.getAttribute('aria-label'), null);
});
