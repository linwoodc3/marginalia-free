import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm, symlink } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import os from 'node:os';
import esbuild from 'esbuild';
const dir = await mkdtemp(path.join(os.tmpdir(), 'native-work-'));
const entry = path.join(dir, 'entry.ts');
await writeFile(entry, ['src/services/textFileReader.ts', 'src/services/responseDeliverable.ts', 'src/services/skillRegistry.ts'].map(f => `export * from ${JSON.stringify(path.resolve(f))};`).join('\n'));
await esbuild.build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'tools.cjs') });
await esbuild.build({ entryPoints: ['src/docTools/docTools.ts'], bundle: true, loader: { '.py': 'text', '.txt': 'text', '.ttf': 'base64' }, platform: 'node', format: 'cjs', outfile: path.join(dir, 'doc-tools.cjs') });
const R = createRequire(import.meta.url)(path.join(dir, 'tools.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));
let serial = 0;
async function run(command, args) {
  const file = path.join(dir, `args-${serial++}.json`);
  await writeFile(file, JSON.stringify(args));
  return JSON.parse(execFileSync(process.execPath, [path.join(dir, 'doc-tools.cjs'), command, file], { encoding: 'utf8', env: { ...process.env, PATH: '' } }));
}
test('skills with spaces and linked references read in full without shell utilities', async () => {
  const inputPath = path.join(dir, 'skill with spaces.md');
  const original = 'Référence ✅\n'.repeat(2400) + 'MANDATORY FINAL CHECK';
  await writeFile(inputPath, original);
  let text = '', offset = 0, page;
  do { page = await run('file-read', { inputPath, offset, limit: 9000 }); text += page.text; offset = page.nextOffset; } while (offset !== null);
  assert.equal(text, original); assert.equal(page.truncated, false);
  const link = path.join(dir, 'linked.md'); await symlink(inputPath, link);
  assert.equal((await run('file-read', { inputPath: link })).totalCharacters, original.length);
});
test('reader exposes missing, binary, oversized and invalid paging failures', async () => {
  await assert.rejects(R.readTextFile({ inputPath: path.join(dir, 'missing.md') }), /ENOENT/);
  await assert.rejects(R.readTextFile({ inputPath: dir }), /must be a file/);
  const file = path.join(dir, 'bad.msg'); await writeFile(file, Buffer.from([1, 0, 2]));
  await assert.rejects(R.readTextFile({ inputPath: file }), /binary/);
  await assert.rejects(R.readTextFile({ inputPath: file, offset: -1 }), /offset/);
  await writeFile(file, Buffer.from([0xff])); await assert.rejects(R.readTextFile({ inputPath: file }), /encoded data/);
  await writeFile(file, Buffer.alloc(4 * 1024 * 1024 + 1, 65)); await assert.rejects(R.readTextFile({ inputPath: file }), /4 MB/);
});
test('skills are loaded on demand in every profile, never pasted into the instructions', () => {
  const body = 'x'.repeat(7000) + '\nMANDATORY FINAL CHECK';
  const skill = { name: 'long-playbook', description: 'Review work', body, path: '/external/SKILL.md' };
  for (const profile of ['readOnly', 'vault', 'askFirst', 'fullComputer']) {
    const prompt = R.skillIndexForPrompt([skill], profile);
    assert(!prompt.includes('MANDATORY FINAL CHECK'), `${profile}: the full text stays out of every message`);
    assert.match(prompt, /call marginalia_load_skill with its name/);
    assert.equal(prompt.length, R.skillIndexForPrompt([{ ...skill, body: 'short' }], profile).length, `${profile}: size does not grow with a skill's length`);
  }
  // Without the tool server, a short index; Full Computer can still read the file.
  assert.match(R.skillIndexForPrompt([skill], 'fullComputer', { loadTool: false }), /read \/external\/SKILL\.md.*file-read.*nextOffset/s);
  assert.doesNotMatch(R.skillIndexForPrompt([skill], 'vault', { loadTool: false }), /MANDATORY FINAL CHECK/);
});
test('CSV response export preserves table rows and cells', async () => {
  const output = await R.saveResponseDeliverable(dir, 'csv', '| Name | Notes |\n| --- | --- |\n| Jo | comma, quote "here" |', run);
  const result = await run('csv-read', { inputPath: output });
  assert.deepEqual(result.rows, [['Name', 'Notes'], ['Jo', 'comma, quote "here"']]);
});
test('email draft preserves unicode text without inventing addresses', async () => {
  const text = 'Please review the résumé.\n\nThanks, Jo ✅';
  const output = await R.saveResponseDeliverable(dir, 'eml', text, run);
  const raw = await readFile(output, 'utf8'); assert.match(raw, /X-Unsent: 1\r\n/); assert.doesNotMatch(raw, /^(From|To):/m);
  const result = await run('email-read', { inputPath: output }); assert.equal(result.email.body.trim(), text);
  assert.equal(R.responseFormat('export to eml', 'docx'), 'eml'); assert.equal(R.responseFormat('just answer', 'eml'), null);
  assert.equal(R.responseFormat('draft an email to Jo', 'docx'), 'eml');
  assert.equal(R.responseFormat('create a presentation', 'docx'), 'pptx');
  assert.equal(R.responseFormat('build a workbook', 'docx'), 'xlsx');
  assert.equal(R.responseFormat('review the attached email', 'docx'), null);
  assert.equal(R.responseFormat('draft an email as Word', 'eml'), 'docx');
});
