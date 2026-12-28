import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Bases file, folder map notes and treemap for a folder structure. Nothing here touches a vault.
const bundlePath = path.resolve('.folderMap.test.cjs');
await esbuild.build({
  stdin: { contents: "export * from './src/services/folderMap';", resolveDir: path.resolve('.'), loader: 'ts' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath, external: ['obsidian'],
});
const m = createRequire(import.meta.url)(bundlePath);
test.after(() => rm(bundlePath, { force: true }));

const paths = ['Work/a.md', 'Work/Q1/b.md', 'Work/Q1/data.csv', 'Home/c.md', 'Home/.hidden/x.md', 'Work/Work map.md', 'Work/old.base', 'top.md'];

test('a Base for one folder filters on that folder and has a table and a by-folder view', () => {
  const b = m.folderBaseContent({ title: 'Work', folders: ['Work'] });
  assert.match(b, /file\.inFolder\("Work"\)/);
  assert.match(b, /type: table/);
  assert.match(b, /groupBy:\n {6}property: file\.folder/);
});

test('a Base for several folders uses or; for none it has no filter', () => {
  assert.match(m.folderBaseContent({ title: 'x', folders: ['A', 'B'] }), /or:\n.*inFolder\("A"\).*\n.*inFolder\("B"\)/);
  assert.doesNotMatch(m.folderBaseContent({ title: 'x', folders: [] }), /filters:/);
});

test('a folder name with quotes cannot break out of the filter', () => {
  const b = m.folderBaseContent({ title: 'x', folders: ['It\'s "odd"'] });
  assert.ok(b.includes(`'file.inFolder("It''s \\"odd\\"")'`), b);
});

test('map notes: one per folder with files, linked down to files and subfolders and back up', () => {
  const maps = m.folderMapNotes(paths, { root: '', rootLabel: 'Vault', today: '2026-12-28' });
  const byPath = Object.fromEntries(maps.map((f) => [f.path, f.content]));
  assert.deepEqual(Object.keys(byPath).sort(), ['Home/Home map.md', 'Vault map.md', 'Work/Q1/Q1 map.md', 'Work/Work map.md']);
  assert.match(byPath['Vault map.md'], /\[\[Work\/Work map\|Work\]\]/);
  assert.match(byPath['Vault map.md'], /\[\[top\|top\]\]/);
  assert.match(byPath['Work/Q1/Q1 map.md'], /Up: \[\[Work\/Work map\|Work\]\]/);
  assert.match(byPath['Work/Q1/Q1 map.md'], /\[\[Work\/Q1\/data\.csv\|data\.csv\]\]/);
  assert.doesNotMatch(Object.values(byPath).join('\n'), /hidden|old\.base|Work map\|Work map/);
});

test('map notes can be limited to one folder', () => {
  const maps = m.folderMapNotes(paths, { root: 'Work', rootLabel: 'Vault', today: 'd' });
  assert.deepEqual(maps.map((f) => f.path).sort(), ['Work/Q1/Q1 map.md', 'Work/Work map.md']);
});

test('the folder tree adds counts up through parents, and the treemap tiles fill the box', () => {
  const tree = m.buildFolderTree(new Map([['Work', 3], ['Work/Q1', 5], ['Home', 2], ['', 1]]), 'Vault');
  assert.equal(tree.count, 11);
  assert.equal(tree.children[0].name, 'Work');
  assert.equal(tree.children[0].count, 8);
  const tiles = m.treemapTiles(tree, 400, 200);
  const top = tiles.filter((t) => t.depth === 0);
  assert.equal(top.length, 2);
  assert.ok(Math.abs(top.reduce((s, t) => s + t.w * t.h, 0) - 400 * 200 * 10 / 10) < 400 * 200, 'tiles stay inside the box');
  assert.ok(tiles.every((t) => t.x >= 0 && t.y >= 0 && t.x + t.w <= 400.01 && t.y + t.h <= 200.01));
});
