import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// The vault check needs no AI and changes nothing.
const bundlePath = path.resolve('.vaultHealth.test.cjs');
await esbuild.build({
  stdin: { contents: "export * from './src/services/vaultHealth';", resolveDir: path.resolve('.'), loader: 'ts' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath, external: ['obsidian'],
});
const m = createRequire(import.meta.url)(bundlePath);
test.after(() => rm(bundlePath, { force: true }));

const note = (p, content, tags = []) => ({ path: p, basename: p.split('/').pop().replace(/\.md$/, ''), content, tags });
const run = (notes, files = []) => m.vaultHealth({ notes, fileNames: new Set([...notes.map((n) => `${n.basename}.md`.toLowerCase()), ...files]) });
const get = (r, id) => r.checks.find((c) => c.id === id);

test('a link to a note that is not there is broken; a link to a file that is there is not', () => {
  const r = run([note('A.md', 'see [[B]] and [[Missing]] and [[chart.png]] and ![[embed]]'), note('B.md', 'back to [[A]]')], ['chart.png']);
  assert.equal(get(r, 'broken').count, 1);
  assert.match(get(r, 'broken').examples[0], /Missing/);
});

test('links in code and front matter are not counted, and a path link or an alias still resolves', () => {
  const r = run([note('Work/A.md', '---\nrelated: "[[Nope]]"\n---\n`[[Nope2]]` and [[Work/B|the b note]] and [[B#Heading]]'), note('Work/B.md', 'text here')]);
  assert.equal(get(r, 'broken').count, 0);
});

test('an orphan has no links in or out; an empty note is not an orphan, it is empty', () => {
  const r = run([note('A.md', 'links to [[B]]'), note('B.md', 'hello world'), note('C.md', 'alone with some words'), note('D.md', '---\ntitle: x\n---\n  ')]);
  assert.deepEqual(get(r, 'orphans').examples, ['C.md']);
  assert.deepEqual(get(r, 'empty').examples, ['D.md']);
});

test('exact copies are found whatever the spacing, and short notes are not compared', () => {
  const text = 'The same long paragraph of text that appears twice.';
  const r = run([note('A.md', text), note('B.md', `\n${text}  \n`), note('C.md', 'hi'), note('D.md', 'hi')]);
  assert.equal(get(r, 'duplicates').count, 1);
  assert.match(get(r, 'duplicates').examples[0], /A\.md\s+=\s+B\.md/);
});

test('tags used once are listed; tags used twice are not', () => {
  const r = run([note('A.md', 'x', ['work', 'rare']), note('B.md', 'x', ['work'])]);
  assert.equal(get(r, 'tags').count, 1);
  assert.match(get(r, 'tags').examples[0], /#rare/);
});

test('mixed date formats in note names are reported against the most used format', () => {
  const r = run([note('2026-01-01.md', 'a'), note('2026-01-02.md', 'a'), note('20260103.md', 'a'), note('Jan 4, 2026.md', 'a')]);
  assert.equal(get(r, 'dates').count, 2);
  assert.equal(run([note('2026-01-01.md', 'a'), note('2026-01-02.md', 'a')]).checks.find((c) => c.id === 'dates').count, 0);
});

test('the headline leads with the finding, and a clean vault says so', () => {
  assert.match(m.healthHeadline(run([note('A.md', 'see [[B]]'), note('B.md', 'x [[A]]')])), /good shape/);
  const bad = m.healthHeadline(run([note('A.md', 'see [[Gone]]'), note('B.md', '')]));
  assert.match(bad, /2 of 2 notes need a look/);
});
