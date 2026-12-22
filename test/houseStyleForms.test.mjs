import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import esbuild from 'esbuild';
import JSZip from 'jszip';

const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-house-style-'));
await esbuild.build({ entryPoints: ['src/services/houseStyleForms.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: path.join(dir, 'forms.cjs'), logLevel: 'error' });
const forms = createRequire(import.meta.url)(path.join(dir, 'forms.cjs'));
test.after(() => rm(dir, { recursive: true, force: true }));

test('the catalog recognizes all six products and requires deliberate circulation and status', () => {
  const ids = ['halcyon-decision-note', 'halcyon-research-brief', 'halcyon-policy-study', 'crownline-game-note', 'crownline-season-brief', 'crownline-coordination-review'];
  for (const id of ids) assert.equal(forms.houseStyleProductFor(`${id}.docx`)?.id, id);
  assert.equal(forms.houseStyleProductFor('other.docx'), null);
  const product = forms.houseStyleProductFor('halcyon-decision-note.docx');
  assert.deepEqual(forms.suggestedHouseStyleValues({ authorName: 'Pat', authoringOrg: 'A different organization' }, '2026-11-21'), { AuthoringOrg: 'A different organization', Author: 'Pat', Date: '2026-11-21' });
  assert.deepEqual(forms.suggestedHouseStyleValues({}, '2026-11-21'), { Date: '2026-11-21' }, 'the template brand is not treated as the authoring organization');
  assert.deepEqual(forms.validateHouseStyleValues({ AuthoringOrg: product.org, Author: 'Pat', Date: '2026-11-21' }), ['Title', 'Circulation', 'Status']);
});

test('Word and PowerPoint form fills replace named fields while preserving source template assets', async () => {
  const ids = ['halcyon-decision-note', 'halcyon-research-brief', 'halcyon-policy-study', 'crownline-game-note', 'crownline-season-brief', 'crownline-coordination-review'];
  for (const id of ids) for (const format of ['docx', 'pptx']) {
    const values = { Title: 'Q4 decision', AuthoringOrg: forms.houseStyleProductFor(`${id}.${format}`).org, Author: 'Pat', Date: '2026-11-21', Circulation: 'Manager Level', Status: 'Working Draft' };
    const input = await readFile(`examples/house-style-lab/templates/${id}.${format}`);
    const before = await JSZip.loadAsync(input);
    const after = await JSZip.loadAsync(await forms.fillHouseStyleMetadata(input, format, values));
    const main = format === 'docx' ? 'word/document.xml' : 'ppt/slides/slide1.xml';
    const xml = await after.file(main).async('string');
    assert.match(xml, /Q4 decision/);
    assert.doesNotMatch(xml, /\{\{Title\}\}/);
    assert.doesNotMatch(xml, /\{\{Subtitle\}\}/, 'unused optional fields are blank');
    const record = format === 'docx' ? xml : await after.file('ppt/slides/slide2.xml').async('string');
    assert.match(record, /Manager Level/);
    assert.match(record, /Working Draft/);
    if (format === 'docx') assert.match(xml, /\{\{Body\}\}/, 'body remains available for later writing');
    const media = Object.keys(before.files).find(name => name.includes('/media/') && !before.files[name].dir);
    assert.ok(media);
    assert.deepEqual(await after.file(media).async('uint8array'), await before.file(media).async('uint8array'));
    assert.match(await before.file(main).async('string'), /\{\{Title\}\}/, 'the source remains unchanged');
  }
});
