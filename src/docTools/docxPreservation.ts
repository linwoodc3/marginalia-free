import JSZip from 'jszip';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { createHash } from 'crypto';
import { readFileSync, writeFileSync } from 'fs';
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const serializer = new XMLSerializer();
const xml = (node: Node) => serializer.serializeToString(node);
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
function parse(text: string) {
  return new DOMParser({ errorHandler: { warning: (message: string) => { throw new Error(message); }, error: (message: string) => { throw new Error(message); }, fatalError: (message: string) => { throw new Error(message); } } }).parseFromString(text, 'application/xml');
}
async function load(inputPath: string) {
  const bytes = readFileSync(inputPath);
  const zip = await JSZip.loadAsync(bytes);
  if (Object.keys(zip.files).some(p => p.startsWith('_xmlsignatures/'))) throw new Error('This document is digitally signed. Edit it in Word to retain its signature workflow.');
  const part = zip.file('word/document.xml');
  if (!part) throw new Error('The Word document body is missing.');
  const document = parse(await part.async('text'));
  const paragraphs = Array.from(document.getElementsByTagNameNS(W, 'p'));
  // Fields and comments can span paragraphs; protect the interior as well
  // as the paragraphs carrying their visible XML markers.
  const anchored = new Set<number>();
  let fieldDepth = 0;
  const comments = new Set<string>();
  paragraphs.forEach((p, index) => {
    if (fieldDepth || comments.size) anchored.add(index);
    for (const marker of Array.from(p.getElementsByTagName('*'))) {
      if (marker.namespaceURI !== W) continue;
      if (marker.localName === 'fldChar') {
        anchored.add(index);
        const kind = marker.getAttributeNS(W, 'fldCharType');
        if (kind === 'begin') fieldDepth++;
        if (kind === 'end') fieldDepth = Math.max(0, fieldDepth - 1);
      }
      if (marker.localName === 'commentRangeStart') { anchored.add(index);comments.add(marker.getAttributeNS(W, 'id') ?? ''); }
      if (marker.localName === 'commentRangeEnd') { anchored.add(index);comments.delete(marker.getAttributeNS(W, 'id') ?? ''); }
    }
  });
  return { bytes, zip, document, paragraphs, anchored };
}
function editable(p: Element): boolean {
  // A conservative allowlist prevents edits from moving anchors, fields,
  // notes, links, existing revisions, content controls or embedded objects.
  if ((p.parentNode as Element | null)?.namespaceURI !== W || !['body', 'tc'].includes((p.parentNode as Element).localName ?? '')) return false;
  let runStyle: string | undefined;
  for (const child of Array.from(p.childNodes)) {
    if (child.nodeType !== 1) continue;
    const e = child as Element;
    if (e.namespaceURI !== W || !['pPr', 'r'].includes(e.localName)) return false;
    if (e.localName === 'pPr') {
      if (e.getElementsByTagNameNS(W, 'pPrChange').length || e.getElementsByTagNameNS(W, 'sectPr').length) return false;
      continue;
    }
    const properties = Array.from(e.childNodes).find(n => n.nodeType === 1 && (n as Element).localName === 'rPr');
    const style = properties ? xml(properties) : '';
    if (runStyle !== undefined && runStyle !== style) return false;
    runStyle = style;
    for (const runChild of Array.from(e.childNodes)) {
      if (runChild.nodeType !== 1) continue;
      const r = runChild as Element;
      if (r.namespaceURI !== W || !['rPr', 't'].includes(r.localName)) return false;
      if (r.localName === 'rPr' && r.getElementsByTagNameNS(W, 'rPrChange').length) return false;
    }
  }
  return true;
}
function text(p: Element) { return Array.from(p.getElementsByTagNameNS(W, 't')).map(t => t.textContent ?? '').join(''); }
export async function readPreservedDocx(inputPath: string) {
  const data = await load(inputPath);
  return { sourceHash: hash(data.bytes), paragraphs: data.paragraphs.map((p, index) => ({ index, text: text(p as never), editable: !data.anchored.has(index) && editable(p as never) })), protectedParts: Object.keys(data.zip.files).filter(p => !data.zip.files[p].dir && p !== 'word/document.xml') };
}
export async function writePreservedDocx(args: { inputPath: string; outputPath: string; sourceHash: string; edits: { index: number; text: string }[]; author?: string }) {
  if (args.inputPath === args.outputPath) throw new Error('Save a separate reviewed copy; the original cannot be overwritten.');
  const data = await load(args.inputPath);
  if (hash(data.bytes) !== args.sourceHash) throw new Error('The original changed after opening. Reopen the review before saving.');
  if (!Array.isArray(args.edits)) throw new Error('Paragraph edits are required.');
  const originalDocumentXml = xml(data.document);
  const before = data.paragraphs.map(p => xml(p as never));
  const touched = new Set<number>();
  let nextId = 1;
  for (const e of Array.from(data.document.getElementsByTagName('*'))) {
    const id = Number(e.getAttributeNS(W, 'id'));
    if (Number.isSafeInteger(id)) nextId = Math.max(nextId, id + 1);
  }
  const author = args.author?.trim() || 'Marginalia';
  const date = new Date().toISOString();
  for (const edit of args.edits) {
    if (!Number.isInteger(edit.index) || !data.paragraphs[edit.index] || typeof edit.text !== 'string' || touched.has(edit.index)) throw new Error('Invalid or duplicate paragraph edit.');
    if (Array.from(edit.text).some((ch) => { const c = ch.charCodeAt(0); return c < 32 && c !== 9; })) throw new Error('Paragraph edits cannot contain line breaks or invalid XML characters.');
    const p = data.paragraphs[edit.index];
    if (text(p) === edit.text) continue;
    if (data.anchored.has(edit.index) || !editable(p)) throw new Error('This paragraph contains protected review or source information. Edit it in Word.');
    touched.add(edit.index);
    const runs = Array.from(p.childNodes).filter(n => n.nodeType === 1 && (n as Element).localName === 'r');
    const makeRevision = (kind: string) => {
      const e = data.document.createElementNS(W, `w:${kind}`);
      e.setAttributeNS(W, 'w:id', String(nextId++)); e.setAttributeNS(W, 'w:author', author); e.setAttributeNS(W, 'w:date', date); return e;
    };
    if (runs.length) {
      const deleted = makeRevision('del');
      for (const run of runs) {
        const clone = run.cloneNode(true) as Element;
        for (const t of Array.from(clone.getElementsByTagNameNS(W, 't'))) {
          const d = data.document.createElementNS(W, 'w:delText'); d.setAttribute('xml:space', 'preserve');d.appendChild(data.document.createTextNode(t.textContent ?? '')); t.parentNode!.replaceChild(d, t);
        }
        deleted.appendChild(clone as never);p.removeChild(run);
      }
      p.appendChild(deleted);
    }
    if (edit.text) {
      const inserted = makeRevision('ins');const r = data.document.createElementNS(W, 'w:r');
      const first = runs[0] as Element | undefined;
      const properties = first && Array.from(first.childNodes).find(n => n.nodeType === 1 && (n as Element).localName === 'rPr');
      if (properties) r.appendChild(properties.cloneNode(true));
      const t = data.document.createElementNS(W, 'w:t');t.setAttribute('xml:space', 'preserve');t.appendChild(data.document.createTextNode(edit.text));r.appendChild(t);inserted.appendChild(r);p.appendChild(inserted);
    }
  }
  if (!touched.size) { writeFileSync(args.outputPath, data.bytes, { flag: 'wx' }); return { outputPath: args.outputPath, changes: 0, verified: true }; }
  const changedXml = xml(data.document);
  const checked = parse(changedXml);
  const after = Array.from(checked.getElementsByTagNameNS(W, 'p'));
  if (after.length !== before.length || before.some((p, i) => !touched.has(i) && xml(after[i]) !== p)) throw new Error('Preservation verification failed: an untouched paragraph changed.');
  const restored = parse(changedXml);
  const original = parse(originalDocumentXml);
  const restoredParagraphs = Array.from(restored.getElementsByTagNameNS(W, 'p'));
  const originalParagraphs = Array.from(original.getElementsByTagNameNS(W, 'p'));
  for (const index of touched) restoredParagraphs[index].parentNode!.replaceChild(restored.importNode(originalParagraphs[index], true), restoredParagraphs[index]);
  if (xml(restored) !== originalDocumentXml) throw new Error('Preservation verification failed: document structure changed outside the edited paragraphs.');
  // Every part except the edited main body must remain byte-identical:
  // comments, notes, sources/custom XML, styles, numbering, headers,
  // relationships, settings, media and template metadata included.
  data.zip.file('word/document.xml', changedXml);
  const result = await data.zip.generateAsync({ type: 'nodebuffer' });
  const output = await JSZip.loadAsync(result);
  for (const [name, part] of Object.entries(data.zip.files)) {
    if (part.dir || name === 'word/document.xml') continue;
    if (!output.file(name) || !(await part.async('nodebuffer')).equals(await output.file(name)!.async('nodebuffer'))) throw new Error(`Preservation verification failed: ${name}`);
  }
  if (hash(readFileSync(args.inputPath)) !== args.sourceHash) throw new Error('The original changed during save. Reopen the review.');
  writeFileSync(args.outputPath, result, { flag: 'wx' });
  return { outputPath: args.outputPath, changes: touched.size, verified: true };
}
