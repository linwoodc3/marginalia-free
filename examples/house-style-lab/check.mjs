import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const root = path.dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(await fs.readFile(path.join(root, 'catalog.json'), 'utf8'));
const fields = catalog.sharedFields.map(f => f.id);
const open = async name => JSZip.loadAsync(await fs.readFile(path.join(root, 'templates', name)));
const part = async (zip, name) => zip.file(name)?.async('string') ?? '';

for (const product of catalog.products) {
  const word = await open(`${product.id}.docx`);
  const xml = await part(word, 'word/document.xml');
  assert(xml.includes('<w:sdt'), `${product.id}: missing Word content controls`);
  for (const field of fields) assert(xml.includes(`w:val="${field}"`), `${product.id}: missing ${field}`);
  assert(xml.includes('{{Body}}'), `${product.id}: missing body insertion point`);
  assert(word.file('word/endnotes.xml'), `${product.id}: missing native endnotes`);
  assert((await part(word, 'word/endnotes.xml')).includes('EXAMPLE ONLY'), `${product.id}: missing example endnote`);
  const pptx = await open(`${product.id}.pptx`);
  const slides = Object.keys(pptx.files).filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name));
  assert.equal(slides.length, product.sections.length + 3, `${product.id}: unexpected slide count`);
  assert(Object.keys(pptx.files).some(name => name.startsWith('ppt/media/')), `${product.id}: missing cover art`);
  console.log(`Checked ${product.id}: ${fields.length} fields, endnotes, ${slides.length} slides`);
}
const dotm = await open('halcyon-house-style.dotm');
assert((await part(dotm, '[Content_Types].xml')).includes('macroEnabledTemplate.main+xml'), 'wrong .dotm type');
assert(!Object.keys(dotm.files).some(name => /vbaProject/i.test(name)), 'unexpected macro payload');
console.log('Checked macro-free .dotm');
