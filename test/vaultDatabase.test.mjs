import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';
import vm from 'node:vm';

const testRoot = await mkdtemp(path.join(tmpdir(), 'marginalia-vault-db-'));
const bundlePath = path.resolve('.vaultDatabase.test.cjs');
await esbuild.build({ entryPoints: [path.resolve('src/agent/vaultDatabase.ts')], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath });
const require = createRequire(import.meta.url);
const { queryDatabase, stageDatabases, commitDatabases } = require(bundlePath);

test.after(async () => {
  await rm(bundlePath, { force: true });
  await rm(testRoot, { recursive: true, force: true });
});

function makeDb(file, sql) {
  execFileSync('python3', ['-c', 'import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); c.executescript(sys.argv[2]); c.commit(); c.close()', file, sql]);
}

test('query_database lists tables, runs a bound query, caps rows and never writes', async () => {
  const db = path.join(testRoot, 'q.sqlite');
  makeDb(db, "CREATE TABLE items (id TEXT PRIMARY KEY, n INTEGER); INSERT INTO items VALUES ('a',1),('b',2),('c',3); CREATE VIEW big AS SELECT * FROM items WHERE n > 1;");
  const before = await readFile(db);

  const schema = await queryDatabase(db);
  assert.deepEqual(schema.tables.map((t) => [t.name, t.type, t.rows]), [['items', 'table', 3], ['big', 'view', 2]]);
  assert.deepEqual(schema.tables[0].columns[0], { name: 'id', type: 'TEXT', primaryKey: true });

  const bound = await queryDatabase(db, 'SELECT id FROM items WHERE n >= ? ORDER BY id', [2]);
  assert.deepEqual(bound, { columns: ['id'], rows: [['b'], ['c']], rowCount: 2, truncated: false });
  assert.equal((await queryDatabase(db, 'SELECT * FROM items', [], 2)).truncated, true);

  await queryDatabase(db, "DELETE FROM items");
  assert.deepEqual(await readFile(db), before);
  await assert.rejects(queryDatabase(db, 'SELECT nope FROM items'), /no such column/);
});

test('a file that is not SQLite is refused', async () => {
  const bad = path.join(testRoot, 'bad.db');
  await writeFile(bad, 'not a database at all, just text');
  await assert.rejects(queryDatabase(bad), /not a SQLite database/);
  await assert.rejects(stageDatabases([bad], testRoot, new Set()), /not a SQLite database/);
  await assert.rejects(stageDatabases([path.join(testRoot, 'x.json')], testRoot, new Set()), /must end in/);
});

test('commit is refused when the vault file changed during the run', async () => {
  const vault = path.join(testRoot, 'vault');
  const scratch = path.join(testRoot, 'scratch');
  await mkdir(vault, { recursive: true });
  await mkdir(scratch, { recursive: true });
  const db = path.join(vault, 'work.sqlite');
  makeDb(db, 'CREATE TABLE t (x); INSERT INTO t VALUES (1);');
  const staged = await stageDatabases([db], scratch, new Set());
  makeDb(staged[0].scratchFile, 'INSERT INTO t VALUES (2);');
  makeDb(db, 'INSERT INTO t VALUES (99);');
  const live = await readFile(db);

  const [commit] = await commitDatabases(staged, vault);
  assert.equal(commit.status, 'conflict');
  assert.match(commit.detail, /changed in the vault/);
  assert.deepEqual(await readFile(db), live);
});

test('basename clashes with inputs are refused', async () => {
  await assert.rejects(stageDatabases([path.join(testRoot, 'a', 'w.sqlite')], testRoot, new Set(['w.sqlite'])), /unique basenames/);
});

test('SQLite loads in an Obsidian-style host whose require has no resolve method', async () => {
  const hostRequire = (id) => require(id);
  assert.equal(hostRequire.resolve, undefined);
  const module = { exports: {} };
  const context = vm.createContext({ module, exports: module.exports, require: hostRequire, __dirname: testRoot, __filename: path.join(testRoot, 'main.js'), Buffer, process, console, setTimeout, clearTimeout, WebAssembly, TextDecoder, TextEncoder });
  vm.runInContext(await readFile(bundlePath, 'utf8'), context);
  module.exports.setSqlWasmPath(path.resolve('sql-wasm.wasm'));
  const SQL = await module.exports.loadSql();
  const db = new SQL.Database();
  try { assert.equal(db.exec('SELECT 42')[0].values[0][0], 42); }
  finally { db.close(); }
 });
