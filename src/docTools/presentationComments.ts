import type JSZip from 'jszip';
import path from 'path';
import { DOMParser } from '@xmldom/xmldom';
function parse(xml: string) { return new DOMParser({ errorHandler: { warning: (message: string) => { throw new Error(message); }, error: (message: string) => { throw new Error(message); }, fatalError: (message: string) => { throw new Error(message); } } }).parseFromString(xml, 'application/xml'); }
export async function readPresentationComments(zip: JSZip, slidePart: string, slideIndex: number) {
  const comments: { id: string; author: string; date: string; text: string; location: string }[] = [];
  const authors = new Map<string,string>();
  for (const name of Object.keys(zip.files).filter(n => /^ppt\/.*(?:commentAuthors|authors)\.xml$/i.test(n))) {
    const doc = parse(await zip.file(name)!.async('text'));
    for (const e of Array.from(doc.getElementsByTagName('*'))) if (['cmAuthor','author'].includes(e.localName)) authors.set(e.getAttribute('id') ?? '', e.getAttribute('name') || e.getAttribute('displayName') || 'Unknown author');
  }
  const rels = zip.file(path.posix.join(path.posix.dirname(slidePart), '_rels', path.posix.basename(slidePart) + '.rels'));
  if (!rels) return comments;
  for (const relationship of Array.from(parse(await rels.async('text')).getElementsByTagName('*'))) {
    if (relationship.localName !== 'Relationship' || !/\/comments?$/.test(relationship.getAttribute('Type') ?? '') || relationship.getAttribute('TargetMode') === 'External') continue;
    const target = relationship.getAttribute('Target') ?? '';
    const partPath = target.startsWith('/') ? target.slice(1) : path.posix.normalize(path.posix.join(path.posix.dirname(slidePart), target));
    const part = zip.file(partPath);if (!part) throw new Error(`Missing slide comments: ${partPath}`);
    const doc = parse(await part.async('text'));
    for (const e of Array.from(doc.getElementsByTagName('*'))) {
      if (e.localName !== 'cm') continue;
      const authorId = e.getAttribute('authorId') ?? '';
      const textNodes = Array.from(e.getElementsByTagName('*')).filter(n => ['t','text'].includes(n.localName));
      const leafText = textNodes.filter(n => !Array.from(n.getElementsByTagName('*')).some(c => ['t','text'].includes(c.localName)));
      comments.push({ id: `${partPath}:${e.getAttribute('idx') || e.getAttribute('id') || comments.length}`, author: authors.get(authorId) || (authorId ? `Author ${authorId}` : 'Unknown author'), date: e.getAttribute('dt') || e.getAttribute('created') || '', text: leafText.map(n => n.textContent ?? '').join('\n'), location: `Slide ${slideIndex}` });
    }
  }
  return comments;
}
