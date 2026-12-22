import JSZip from 'jszip';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import catalog from '../../examples/house-style-lab/catalog.json';

import { t } from '../i18n/t';
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const serializer = new XMLSerializer();

export type HouseStyleField = (typeof catalog.sharedFields)[number];
export type HouseStyleProduct = (typeof catalog.products)[number];
export type HouseStyleValues = Record<string, string>;
export const HOUSE_STYLE_FIELDS: HouseStyleField[] = catalog.sharedFields;
export const HOUSE_STYLE_PRODUCTS: HouseStyleProduct[] = catalog.products;

export function houseStyleProductFor(filename: string): HouseStyleProduct | null {
  const id = filename.replace(/\.(docx|pptx)$/i, '').toLowerCase();
  return catalog.products.find(product => product.id === id) ?? null;
}

export function suggestedHouseStyleValues(profile: { authorName?: string; authoringOrg?: string }, date: string): HouseStyleValues {
  return {
    ...(profile.authoringOrg?.trim() ? { AuthoringOrg: profile.authoringOrg.trim() } : {}),
    ...(profile.authorName?.trim() ? { Author: profile.authorName.trim() } : {}),
    Date: date,
  };
}

export function validateHouseStyleValues(values: HouseStyleValues): string[] {
  return HOUSE_STYLE_FIELDS.filter(field => field.required && !values[field.id]?.trim()).map(field => field.label);
}

function contentControlName(control: Element): string {
  const pr = Array.from(control.childNodes).find(node => (node as Element).namespaceURI === W && (node as Element).localName === 'sdtPr') as Element | undefined;
  const tag = pr && Array.from(pr.childNodes).find(node => (node as Element).namespaceURI === W && (node as Element).localName === 'tag') as Element | undefined;
  const alias = pr && Array.from(pr.childNodes).find(node => (node as Element).namespaceURI === W && (node as Element).localName === 'alias') as Element | undefined;
  return tag?.getAttributeNS(W, 'val') || alias?.getAttributeNS(W, 'val') || '';
}

/** Fill only named metadata; keep the template's body, layouts, media and notes. */
export async function fillHouseStyleMetadata(bytes: Uint8Array, format: 'docx' | 'pptx', values: HouseStyleValues): Promise<Uint8Array> {
  const missing = validateHouseStyleValues(values);
  if (missing.length) throw new Error(t("Fill these fields first: {0}.", missing.join(', ')));
  const zip = await JSZip.loadAsync(bytes);
  const selected: HouseStyleValues = Object.fromEntries(HOUSE_STYLE_FIELDS.map(field => [field.id, values[field.id]?.trim() ?? '']));
  const names = Object.keys(zip.files).filter(name => format === 'docx'
    ? /^word\/(document|header\d+|footer\d+)\.xml$/.test(name)
    : /^ppt\/(slides\/slide\d+|notesSlides\/notesSlide\d+)\.xml$/.test(name));
  if (!names.length) throw new Error(t("The {0} template has no editable document content.", format === 'docx' ? 'Word' : 'PowerPoint'));
  for (const name of names) {
    const original = await zip.file(name)!.async('string');
    const doc = new DOMParser().parseFromString(original, 'application/xml');
    if (format === 'docx') {
      for (const control of Array.from(doc.getElementsByTagNameNS(W, 'sdt'))) {
        const value = selected[contentControlName(control)];
        if (value === undefined) continue;
        const content = Array.from(control.childNodes).find(node => (node as Element).namespaceURI === W && (node as Element).localName === 'sdtContent') as Element | undefined;
        const texts = content ? Array.from(content.getElementsByTagNameNS(W, 't')) : [];
        if (!texts.length) continue;
        texts[0].textContent = value;
        texts[0].setAttribute('xml:space', 'preserve');
        texts.slice(1).forEach(text => { text.textContent = ''; });
      }
    }
    const textNodes = Array.from(doc.getElementsByTagNameNS(format === 'docx' ? W : A, 't'));
    for (const node of textNodes) {
      const before = node.textContent ?? '';
      const after = before.replace(/\{\{([A-Za-z][A-Za-z0-9]*)\}\}/g, (token, field: string) => selected[field] ?? token);
      if (after !== before) { node.textContent = after; node.setAttribute('xml:space', 'preserve'); }
    }
    const changed = serializer.serializeToString(doc);
    if (changed !== original) zip.file(name, changed);
  }
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
