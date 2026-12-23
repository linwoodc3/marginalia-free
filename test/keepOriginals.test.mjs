import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';

// Keep originals: an agent change to an existing work document is saved as
// a new version; the original is never overwritten unless the person turns
// this off. Marginalia's own editors (no env flag) still save in place.
const dir = await mkdtemp(path.join(os.tmpdir(), 'keep-originals-'));
await esbuild.build({ entryPoints: ['src/agent/keepOriginals.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'keep.cjs') });
await esbuild.build({ entryPoints: ['src/docTools/docTools.ts'], bundle: true, loader: { '.py': 'text', '.txt': 'text', '.ttf': 'base64' }, platform: 'node', format: 'cjs', outfile: path.join(dir, 'doc-tools.cjs') });
await esbuild.build({ entryPoints: ['src/agent/organizeFiles.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'organize.cjs') });
await esbuild.build({ entryPoints: ['src/agent/destructiveGuard.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'guard.cjs') });
const K = createRequire(import.meta.url)(path.join(dir, 'keep.cjs'));
const G = createRequire(import.meta.url)(path.join(dir, 'guard.cjs'));
const O = createRequire(import.meta.url)(path.join(dir, 'organize.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));

test('version names count up and skip taken names', () => {
  // Names are built with this system's separator, as the code builds them.
  const v = (name) => path.join('/v', name);
  const taken = new Set([v('Report (v2).docx')]);
  assert.equal(K.nextVersionPath(v('Report.docx'), (p) => taken.has(p)), v('Report (v3).docx'));
  assert.equal(K.nextVersionPath(v('Report (v3).docx'), () => false), v('Report (v4).docx'));
  assert.equal(K.nextVersionPath(v('notes'), () => false), v('notes (v2)'));
});

test('only work documents are kept', () => {
  for (const f of ['a.docx', 'b.XLSX', 'c.pptx', 'd.pdf', 'e.csv', 'f.eml', 'g.ics']) assert.ok(K.isKeptDocument(f), f);
  for (const f of ['a.md', 'b.json', 'c.py', 'd.txt']) assert.ok(!K.isKeptDocument(f), f);
});

test('shell rewrites of an original are refused, new copies are not', () => {
  const originals = new Set(['/v/data.csv', '/v/Report.docx']);
  const isOriginal = (p) => originals.has(p);
  for (const cmd of ["sed -i '' 's/a/b/' data.csv", 'echo x > data.csv', 'cat a | tee /v/data.csv', 'cp new.docx Report.docx', 'mv Report.docx old.docx', 'perl -pi -e s/a/b/ data.csv']) {
    assert.match(K.inPlaceRewriteReason(cmd, '/v', isOriginal) ?? '', /keeps originals/, cmd);
  }
  for (const cmd of ["cp Report.docx 'Report (v2).docx'", "sed -i '' 's/a/b/' 'data (v2).csv'", 'echo x >> log.txt', 'node tool.cjs docx-write args.json', 'ls > /dev/null', 'cmd 2>&1']) {
    assert.equal(K.inPlaceRewriteReason(cmd, '/v', isOriginal), null, cmd);
  }
});

async function runDocTools(command, args, env) {
  const file = path.join(dir, `args-${Math.random().toString(36).slice(2)}.json`);
  await writeFile(file, JSON.stringify(args));
  return JSON.parse(execFileSync(process.execPath, [path.join(dir, 'doc-tools.cjs'), command, file], { encoding: 'utf8', env: { ...process.env, ...env } }));
}

test('doc-tools saves a new version for the agent and in place for Marginalia itself', async () => {
  const outputPath = path.join(dir, 'Table.csv');
  await writeFile(outputPath, 'original\n');
  const agent = await runDocTools('csv-write', { outputPath, rows: [['changed']] }, { MARGINALIA_KEEP_ORIGINALS: '1' });
  assert.equal(agent.savedAsNewVersion, true);
  assert.equal(agent.outputPath, path.join(dir, 'Table (v2).csv'));
  assert.equal(await readFile(outputPath, 'utf8'), 'original\n');
  assert.match(await readFile(agent.outputPath, 'utf8'), /changed/);
  const editor = await runDocTools('csv-write', { outputPath, rows: [['saved by person']] }, { MARGINALIA_KEEP_ORIGINALS: '' });
  assert.equal(editor.outputPath, outputPath);
  assert.match(await readFile(outputPath, 'utf8'), /saved by person/);
});

test('the OpenCode plugin redirects edits of originals and leaves new files alone', async () => {
  const vault = await mkdtemp(path.join(dir, 'vault-'));
  const original = path.join(vault, 'Budget.csv');
  await writeFile(original, 'a,b\n');
  await new Promise((r) => setTimeout(r, 1100)); // older than the agent start
  const pluginFile = path.join(dir, `plugin-${Date.now()}.mjs`);
  await writeFile(pluginFile, K.openCodeKeepOriginalsSource(vault));
  const hooks = await (await import(pathToFileURL(pluginFile).href)).default({ directory: vault });
  const edit = { args: { filePath: 'Budget.csv', oldString: 'a', newString: 'z' } };
  await hooks['tool.execute.before']({ tool: 'edit', callID: 'c1' }, edit);
  assert.equal(edit.args.filePath, path.join(vault, 'Budget (v2).csv'));
  assert.equal(await readFile(edit.args.filePath, 'utf8'), 'a,b\n'); // copied, ready for the edit
  const after = { output: 'Edit applied successfully.' };
  await hooks['tool.execute.after']({ tool: 'edit', callID: 'c1' }, after);
  assert.match(after.output, /Budget \(v2\)\.csv/);
  const again = { args: { filePath: original, content: 'x' } };
  await hooks['tool.execute.before']({ tool: 'write', callID: 'c2' }, again);
  assert.equal(again.args.filePath, path.join(vault, 'Budget (v2).csv'), 'later changes go to the same new version');
  const fresh = { args: { filePath: 'notes.md', content: 'x' } };
  await hooks['tool.execute.before']({ tool: 'write', callID: 'c3' }, fresh);
  assert.equal(fresh.args.filePath, 'notes.md');
  const patch = { args: { patchText: '*** Begin Patch\n*** Delete File: Budget.csv\n*** End Patch' } };
  await assert.rejects(hooks['tool.execute.before']({ tool: 'apply_patch', callID: 'c4' }, patch), /keeps originals/);
  assert.deepEqual((await readdir(vault)).sort(), ['Budget (v2).csv', 'Budget.csv']);
});

test('the shell guard only adds the rewrite check when keep originals is on', () => {
  assert.doesNotMatch(G.openCodeShellGuardSource(['/v'], false), /inPlace/);
  assert.match(G.openCodeShellGuardSource(['/v'], true), /inPlace/);
});

test('new documents dropped in the vault root are filed under Marginalia/Documents', async () => {
  const none = () => false;
  assert.equal(O.organizedPath('/v/Report.docx', '/v', none), path.join('/v', 'Marginalia/Documents', 'Report.docx'));
  assert.equal(O.organizedPath('/v/Projects/Report.docx', '/v', none), null, 'a named folder is respected');
  assert.equal(O.organizedPath('/v/notes.md', '/v', none), null, 'notes are not deliverables');
  assert.equal(O.organizedPath('/v/script.py', '/v', none), null);
  assert.equal(O.organizedPath('/v/Report.docx', '/v', (p) => p === path.join('/v', 'Marginalia/Documents', 'Report.docx')), null, 'existing files are left alone');
  const vault = await mkdtemp(path.join(dir, 'org-'));
  const result = await runDocTools('csv-write', { outputPath: path.join(vault, 'Totals.csv'), rows: [['a']] }, { MARGINALIA_ORGANIZE_ROOT: vault, MARGINALIA_KEEP_ORIGINALS: '1' });
  assert.equal(result.outputPath, path.join(vault, 'Marginalia/Documents', 'Totals.csv'));
  assert.ok((await readdir(path.join(vault, 'Marginalia/Documents'))).includes('Totals.csv'));
});

test('Windows shell rewrites of an original are refused too', () => {
  const originals = new Set(['C:\\Vault/data.csv', 'C:\\Vault/Report.docx', 'C:\\Vault\\data.csv']);
  const isOriginal = (p) => originals.has(p);
  for (const cmd of ['Set-Content -Path data.csv -Value x', 'Get-Content a.csv | Out-File data.csv', 'Copy-Item -Path new.docx -Destination Report.docx', 'Move-Item Report.docx old.docx', 'copy /Y new.docx Report.docx', 'echo x > data.csv', 'set-content data.csv x']) {
    assert.match(K.inPlaceRewriteReason(cmd, 'C:\\Vault', isOriginal) ?? '', /keeps originals/, cmd);
  }
  for (const cmd of ["Copy-Item Report.docx 'Report (v2).docx'", 'Get-Content data.csv', 'Add-Content log.txt x']) {
    assert.equal(K.inPlaceRewriteReason(cmd, 'C:\\Vault', isOriginal), null, cmd);
  }
});
