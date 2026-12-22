import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as docx from 'docx';
import PptxGenJS from 'pptxgenjs';
import JSZip from 'jszip';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';

const root = path.dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(await fs.readFile(path.join(root, 'catalog.json'), 'utf8'));
const output = path.join(root, 'templates');
await fs.mkdir(output, { recursive: true });

const themes = {
  'Halcyon Policy & Analysis': { key: 'halcyon', ink: '102D3A', accent: '007E87', warm: 'C17A4F', soft: 'E9F3F1', titleFont: 'Aptos Display', bodyFont: 'Aptos' },
  'Crownline Sports Research': { key: 'crownline', ink: '231B1E', accent: '8E2638', warm: 'D69B39', soft: 'F7F0ED', titleFont: 'Aptos Display', bodyFont: 'Aptos' },
};
const token = name => `{{${name}}}`;
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const DOC = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';
const DOTM = 'application/vnd.ms-word.template.macroEnabledTemplate.main+xml';

function addControls(xml, fields) {
  const document = new DOMParser().parseFromString(xml, 'application/xml');
  const textNodes = Array.from(document.getElementsByTagNameNS(W, 't'));
  for (const t of textNodes) {
    const match = /^\{\{([^{}]+)\}\}$/.exec(t.textContent ?? '');
    if (!match || !fields.has(match[1]) || match[1] === 'Body') continue;
    const name = match[1], run = t.parentNode, parent = run?.parentNode;
    if (!run || !parent) continue;
    const sdt = document.createElementNS(W, 'w:sdt');
    const pr = document.createElementNS(W, 'w:sdtPr');
    const alias = document.createElementNS(W, 'w:alias'); alias.setAttributeNS(W, 'w:val', name); pr.appendChild(alias);
    const tag = document.createElementNS(W, 'w:tag'); tag.setAttributeNS(W, 'w:val', name); pr.appendChild(tag);
    if (name === 'Circulation' || name === 'Status') {
      const list = document.createElementNS(W, 'w:dropDownList');
      const values = name === 'Circulation' ? ['Working Level', 'Manager Level', 'Executive'] : ['Working Draft', 'For Coordination', 'For Decision', 'Final'];
      for (const value of values) { const item = document.createElementNS(W, 'w:listItem'); item.setAttributeNS(W, 'w:displayText', value); item.setAttributeNS(W, 'w:value', value); list.appendChild(item); }
      pr.appendChild(list);
      t.textContent = name === 'Circulation' ? 'Choose circulation' : 'Choose status';
    } else pr.appendChild(document.createElementNS(W, 'w:text'));
    sdt.appendChild(pr);
    const content = document.createElementNS(W, 'w:sdtContent');
    parent.replaceChild(sdt, run);
    content.appendChild(run); sdt.appendChild(content);
  }
  return new XMLSerializer().serializeToString(document);
}

async function wordFile(product, theme) {
  const isLong = product.form === 'long';
  const isShort = product.form === 'short';
  const cover = await fs.readFile(path.join(root, 'assets', `${theme.key}-${isLong ? 'full' : 'watermark'}-cover.png`));
  const dark = isLong;
  const color = dark ? 'FFFFFF' : theme.ink;
  const p = (text, options = {}) => new docx.Paragraph({ children: [new docx.TextRun({ text, color: options.color || theme.ink, size: options.size || 21, bold: options.bold || false, font: options.font || theme.bodyFont })], spacing: { after: options.after ?? 150 }, ...options });
  const label = (text, value) => new docx.Paragraph({ children: [new docx.TextRun({ text: `${text.toUpperCase()}  `, bold: true, color: theme.accent, size: 16 }), new docx.TextRun({ text: token(value), color: theme.ink, size: 18 })], spacing: { after: 95 } });
  const children = [];
  children.push(new docx.Paragraph({ children: [new docx.ImageRun({ data: cover, type: 'png', transformation: { width: 816, height: 1056 }, floating: { horizontalPosition: { relative: docx.HorizontalPositionRelativeFrom.PAGE, offset: 0 }, verticalPosition: { relative: docx.VerticalPositionRelativeFrom.PAGE, offset: 0 }, behindDocument: true, wrap: { type: docx.TextWrappingType.NONE } } })], spacing: { after: 0 } }));
  children.push(new docx.Paragraph({ children: [new docx.TextRun({ text: product.org.toUpperCase(), bold: true, color, size: 20, font: theme.bodyFont })], spacing: { before: 250, after: 1700 } }));
  children.push(new docx.Paragraph({ children: [new docx.TextRun({ text: product.label.toUpperCase(), bold: true, color: dark ? theme.warm : theme.accent, size: 21, font: theme.bodyFont })], spacing: { after: 230 } }));
  children.push(new docx.Paragraph({ children: [new docx.TextRun({ text: token('Title'), bold: true, color, size: isLong ? 54 : 46, font: theme.titleFont })], spacing: { after: 190 } }));
  children.push(new docx.Paragraph({ children: [new docx.TextRun({ text: token('Subtitle'), color, size: 26, font: theme.bodyFont })], spacing: { after: 1120 } }));
  for (const field of ['AuthoringOrg', 'Author', 'Date']) children.push(new docx.Paragraph({ children: [new docx.TextRun({ text: token(field), color, size: 18, font: theme.bodyFont })], spacing: { after: 95 } }));
  children.push(new docx.Paragraph({ children: [new docx.TextRun({ text: `FICTIONAL EXAMPLE · ${isLong ? 'FULL COVER' : 'FADED WATERMARK'}`, color, size: 13 })], spacing: { before: 850 } }));
  children.push(new docx.Paragraph({ children: [new docx.PageBreak()] }));
  children.push(p('Document record', { heading: docx.HeadingLevel.HEADING_1, size: 29, bold: true, color: theme.accent, after: 260 }));
  for (const [title, field] of [['Product', 'ProductType'], ['Title', 'Title'], ['Authoring organization', 'AuthoringOrg'], ['Lead author', 'Author'], ['Co-authors', 'Coauthors'], ['Coordinating organizations', 'CoordinatingOrgs'], ['Date', 'Date'], ['Document ID', 'DocumentID'], ['Version', 'Version'], ['Circulation', 'Circulation'], ['Status', 'Status'], ['Source thread or file', 'SourceThread']]) {
    if (field === 'ProductType') children.push(p(`${title.toUpperCase()}  ${product.label}`, { size: 17, after: 95 }));
    else children.push(label(title, field));
  }
  children.push(p('Use this record to confirm circulation and attribution before sharing. A name in a source thread is a candidate, not an approved co-author or coordinating organization.', { size: 17, color: '5B6870', after: 320 }));
  for (const [index, section] of product.sections.entries()) {
    children.push(p(`${isLong ? `${index + 1}. ` : ''}${section}`, { heading: docx.HeadingLevel.HEADING_1, size: isLong ? 27 : 24, bold: true, color: theme.accent, before: 260, after: 120 }));
    children.push(p(`[Write ${section.toLowerCase()} here. Keep claims tied to checked sources.]`, { size: 20, after: isShort ? 170 : 260 }));
  }
  children.push(p('Source note process', { heading: docx.HeadingLevel.HEADING_1, size: 25, bold: true, color: theme.accent, before: 230 }));
  children.push(new docx.Paragraph({ children: [new docx.TextRun({ text: isShort ? 'Use a compact endnote for each material claim; include source, locator and date checked.' : 'Use numbered endnotes for material claims. First mention: full source, locator and date checked. Later mentions: short form. Keep a separate source register for uncertain or disputed evidence.', color: theme.ink, size: 18 }), new docx.EndnoteReferenceRun(1)], spacing: { after: 180 } }));
  children.push(p('Draft body for Marginalia template fill', { heading: docx.HeadingLevel.HEADING_2, size: 19, bold: true, color: theme.accent }));
  children.push(p(token('Body'), { size: 18 }));
  const document = new docx.Document({
    title: `${product.org} ${product.label} template`, subject: 'Fictional house style example', creator: product.org,
    styles: { default: { document: { run: { font: theme.bodyFont, size: 21, color: theme.ink }, paragraph: { spacing: { after: 140, line: 310 } } } }, paragraphStyles: [
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: theme.titleFont, size: isLong ? 28 : 24, bold: true, color: theme.accent }, paragraph: { spacing: { before: 300, after: 120 }, outlineLevel: 0 } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: theme.titleFont, size: 21, bold: true, color: theme.ink }, paragraph: { spacing: { before: 220, after: 90 }, outlineLevel: 1 } },
      { id: 'EndnoteText', name: 'Endnote Text', basedOn: 'Normal', run: { font: theme.bodyFont, size: 17, color: theme.ink } },
    ] },
    endnotes: { 1: { children: [p('EXAMPLE ONLY — replace with a verified source, exact locator, date checked and any uncertainty.', { size: 17 })] } },
    sections: [{ properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1060, right: 1050, bottom: 1000, left: 1050 } }, titlePage: true },
      headers: { default: new docx.Header({ children: [p(`${product.org.toUpperCase()}   /   ${product.label.toUpperCase()}`, { size: 13, color: theme.accent, after: 0 })] }) },
      footers: { default: new docx.Footer({ children: [p(`FICTIONAL EXAMPLE  ·  ${token('DocumentID')}  ·  ${token('Circulation')}`, { size: 13, color: '69767C', after: 0 })] }) }, children }],
  });
  const raw = await docx.Packer.toBuffer(document);
  const zip = await JSZip.loadAsync(raw);
  const fields = new Set(catalog.sharedFields.map(field => field.id));
  for (const part of Object.keys(zip.files).filter(name => /^word\/(document|header\d+|footer\d+)\.xml$/.test(name))) {
    zip.file(part, addControls(await zip.file(part).async('string'), fields));
  }
  const bytes = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  await fs.writeFile(path.join(output, `${product.id}.docx`), bytes);
  if (product.id === 'halcyon-policy-study') {
    const macro = await JSZip.loadAsync(bytes);
    const types = await macro.file('[Content_Types].xml').async('string');
    macro.file('[Content_Types].xml', types.replace(DOC, DOTM));
    await fs.writeFile(path.join(output, 'halcyon-house-style.dotm'), await macro.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  }
}

async function deckFile(product, theme) {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; pptx.author = product.org; pptx.company = product.org;
  pptx.subject = 'Fictional house style example'; pptx.title = `${product.org} ${product.label} template`;
  pptx.lang = 'en-US'; pptx.theme = { headFontFace: theme.titleFont, bodyFontFace: theme.bodyFont, lang: 'en-US' };
  const full = path.join(root, 'assets', `${theme.key}-full-cover.png`);
  const light = path.join(root, 'assets', `${theme.key}-watermark-cover.png`);
  const add = (slide, text, opts) => slide.addText(text, { isTextBox: true, margin: 0, breakLine: false, ...opts });
  const cover = pptx.addSlide();
  cover.addImage({ path: full, x: 0, y: 0, w: 13.333, h: 7.5 });
  cover.addShape(pptx.ShapeType.rect, { x: 1.05, y: 2.15, w: 11.2, h: 2.55, line: { color: theme.ink, transparency: 100 }, fill: { color: theme.ink, transparency: 18 } });
  add(cover, product.org.toUpperCase(), { x: 1.13, y: 0.67, w: 10.7, h: 0.35, fontFace: theme.bodyFont, fontSize: 15, bold: true, color: 'FFFFFF', charSpacing: 1.1 });
  add(cover, product.label.toUpperCase(), { x: 1.13, y: 2.36, w: 10.5, h: 0.35, fontSize: 16, bold: true, color: theme.warm, charSpacing: 1.1 });
  add(cover, token('Title'), { x: 1.13, y: 2.83, w: 10.9, h: 0.98, fontFace: theme.titleFont, fontSize: 36, bold: true, color: 'FFFFFF', fit: 'shrink' });
  add(cover, token('Subtitle'), { x: 1.13, y: 3.93, w: 10.7, h: 0.46, fontSize: 18, color: 'FFFFFF', fit: 'shrink' });
  add(cover, `${token('AuthoringOrg')}  /  ${token('Author')}  /  ${token('Date')}`, { x: 1.13, y: 6.52, w: 11, h: 0.32, fontSize: 13, color: 'FFFFFF' });
  cover.addNotes('Fictional template. Fill title, subtitle, authoring organization, author and date. Confirm circulation before sharing.');
  const record = pptx.addSlide();
  record.background = { color: 'FFFFFF' };
  record.addImage({ path: light, x: 0, y: 0, w: 13.333, h: 7.5 });
  add(record, 'DOCUMENT RECORD', { x: 0.92, y: 0.64, w: 10.5, h: 0.4, fontFace: theme.titleFont, fontSize: 25, bold: true, color: theme.ink });
  const rows = [['Product', product.label], ['Authoring organization', token('AuthoringOrg')], ['Lead author', token('Author')], ['Co-authors', token('Coauthors')], ['Coordinating organizations', token('CoordinatingOrgs')], ['Document ID / version', `${token('DocumentID')} / ${token('Version')}`], ['Circulation / status', `${token('Circulation')} / ${token('Status')}`], ['Source email thread', token('SourceThread')]];
  rows.forEach(([name, value], i) => { const y = 1.37 + i * 0.61; add(record, name.toUpperCase(), { x: 0.96, y, w: 3.0, h: 0.31, fontSize: 11, bold: true, color: theme.accent }); add(record, value, { x: 4.0, y: y - 0.02, w: 8.0, h: 0.35, fontSize: 15, color: theme.ink }); record.addShape(pptx.ShapeType.line, { x: 0.94, y: y + 0.40, w: 11.45, h: 0, line: { color: 'D5DBDC', width: 0.7 } }); });
  record.addNotes('Fill from confirmed user profile or source thread only. A sender or CC is not automatically a co-author or coordinating organization.');
  for (const [i, section] of product.sections.entries()) {
    const slide = pptx.addSlide(); slide.background = { color: 'FFFFFF' };
    add(slide, product.org.toUpperCase(), { x: 0.86, y: 0.43, w: 10, h: 0.24, fontSize: 10, bold: true, color: theme.accent, charSpacing: 1 });
    add(slide, `${product.form === 'long' ? `${i + 1}. ` : ''}${section}`, { x: 0.86, y: 1.02, w: 11.6, h: 0.55, fontFace: theme.titleFont, fontSize: 27, bold: true, color: theme.ink });
    slide.addShape(pptx.ShapeType.line, { x: 0.87, y: 1.77, w: 11.55, h: 0, line: { color: theme.accent, width: 2.3 } });
    add(slide, `[Write ${section.toLowerCase()} here. Keep claims tied to checked sources.]`, { x: 0.92, y: 2.18, w: 10.95, h: 2.0, fontSize: 21, color: theme.ink, valign: 'top' });
    add(slide, `SOURCE / LOCATOR  ${token('SourceThread')}`, { x: 0.91, y: 6.72, w: 10.5, h: 0.23, fontSize: 10, color: '69767C' });
    add(slide, `${product.label.toUpperCase()}   ·   ${token('Circulation')}`, { x: 8.15, y: 0.45, w: 4.2, h: 0.22, fontSize: 9, color: theme.accent, align: 'right' });
    slide.addNotes('Use the speaker notes for exact citations and reviewer provenance. Mark unverified claims and open decisions. Do not treat a proposed edit as accepted.');
  }
  const notes = pptx.addSlide(); notes.background = { color: theme.soft };
  add(notes, 'SOURCE NOTES & RELEASE CHECK', { x: 0.88, y: 0.7, w: 11.6, h: 0.58, fontFace: theme.titleFont, fontSize: 27, bold: true, color: theme.ink });
  const process = product.form === 'short'
    ? ['One source note per material claim', 'Source, exact locator and checked date', 'State uncertainty in the slide, not just notes']
    : ['Full source on first mention; short form later', 'Keep exact locator, version, date and review status', 'Resolve disputed facts before release', 'Record author decision on each material reviewer comment'];
  process.forEach((line, i) => add(notes, `${i + 1}.  ${line}`, { x: 1.0, y: 1.72 + i * 0.77, w: 11.1, h: 0.4, fontSize: 19, color: theme.ink }));
  notes.addNotes('Template process only. Replace with checked sources and actual release status.');
  await pptx.writeFile({ fileName: path.join(output, `${product.id}.pptx`) });
}

for (const product of catalog.products) {
  const theme = themes[product.org];
  await wordFile(product, theme);
  await deckFile(product, theme);
  console.log(`Built ${product.id}.docx and .pptx`);
}
console.log('Built macro-free halcyon-house-style.dotm');
