import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildSync } from 'esbuild';
import JSZip from 'jszip';
import { Document, Packer, Paragraph } from 'docx';
import { DOMParser } from '@xmldom/xmldom';
const dir = mkdtempSync(path.join(tmpdir(), 'marginalia-preservation-test-'));
const bundle = path.join(dir, 'preservation.cjs');
buildSync({ entryPoints: ['src/docTools/docxPreservation.ts'], outfile: bundle, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' });
const markupBundle = path.join(dir, 'markup.cjs');
buildSync({ entryPoints: ['src/docTools/wordReviewMarkup.ts'], outfile: markupBundle, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' });
const { readWordReviewMarkup } = (await import(pathToFileURL(markupBundle).href)).default;
const { readPreservedDocx, writePreservedDocx } = (await import(pathToFileURL(bundle).href)).default;
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const paragraphs = '<w:p><w:pPr><w:pStyle w:val="TemplateBody"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>Old text</w:t></w:r></w:p>'
 + '<w:p><w:commentRangeStart w:id="3"/><w:r><w:t>Commented text</w:t></w:r><w:commentRangeEnd w:id="3"/><w:r><w:commentReference w:id="3"/></w:r></w:p>'
 + '<w:p><w:ins w:id="99" w:author="Reviewer"><w:r><w:t>Existing revision</w:t></w:r></w:ins></w:p>'
 + '<w:p><w:r><w:t>Note</w:t><w:footnoteReference w:id="2"/><w:endnoteReference w:id="4"/></w:r></w:p>'
 + '<w:p><w:fldSimple w:instr=" CITATION Smith2026 "><w:r><w:t>Smith (2026)</w:t></w:r></w:fldSimple></w:p>';
async function fixture(name, signed = false) {
 const zip = await JSZip.loadAsync(await Packer.toBuffer(new Document({ styles: { paragraphStyles: [{ id: 'TemplateBody', name: 'Template body', basedOn: 'Normal' }] }, sections: [{ children: [new Paragraph('Original')] }] })));
 zip.file('word/document.xml', `<w:document xmlns:w="${W}"><w:body>${paragraphs}<w:sectPr/></w:body></w:document>`);
 zip.file('word/comments.xml', `<w:comments xmlns:w="${W}"><w:comment w:id="3" w:author="Reviewer" w:date="2026-10-08T12:00:00Z"><w:p><w:r><w:t>Keep this source</w:t></w:r></w:p></w:comment></w:comments>`);
 zip.file('word/footnotes.xml', `<w:footnotes xmlns:w="${W}"><w:footnote w:id="2"><w:p><w:r><w:t>Footnote source</w:t></w:r></w:p></w:footnote></w:footnotes>`);
 zip.file('word/endnotes.xml', `<w:endnotes xmlns:w="${W}"><w:endnote w:id="4"><w:p><w:r><w:t>Endnote source</w:t></w:r></w:p></w:endnote></w:endnotes>`);
 zip.file('customXml/item1.xml', '<b:Sources xmlns:b="http://schemas.openxmlformats.org/officeDocument/2006/bibliography"><b:Source><b:Tag>Smith2026</b:Tag><b:Title>Original source</b:Title></b:Source></b:Sources>');
 const relPath='word/_rels/document.xml.rels';let rels=await zip.file(relPath).async('text');
 let types=await zip.file('[Content_Types].xml').async('text');
 for (const kind of ['comments','footnotes','endnotes']) {
   if (!rels.includes(`Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${kind}"`)) rels=rels.replace('</Relationships>',`<Relationship Id="preserved-${kind}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${kind}" Target="${kind}.xml"/></Relationships>`);
   if (!types.includes(`PartName="/word/${kind}.xml"`)) types=types.replace('</Types>',`<Override PartName="/word/${kind}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml"/></Types>`);
 }
 rels=rels.replace('</Relationships>','<Relationship Id="source-data" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXml" Target="../customXml/item1.xml"/></Relationships>');
 zip.file(relPath,rels);zip.file('[Content_Types].xml',types);
 zip.file('word/media/image1.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==', 'base64'));
 if (signed) zip.file('_xmlsignatures/sig1.xml', '<signature/>');
 const file=path.join(dir,name);writeFileSync(file,await zip.generateAsync({type:'nodebuffer'}));return file;
}
test('tracked replacement retains every auxiliary part, protected paragraph, template style and original', async () => {
 const inputPath=await fixture('source.docx');const original=readFileSync(inputPath);
 const review=await readPreservedDocx(inputPath);
 assert.deepEqual(review.paragraphs.map(p=>p.editable),[true,false,false,false,false]);
 const outputPath=path.join(dir,'reviewed.docx');
 const result=await writePreservedDocx({inputPath,outputPath,sourceHash:review.sourceHash,edits:[{index:0,text:'New source-backed text & 日本語'}],author:'Linwood'});
 assert.equal(result.verified,true);assert.equal(result.changes,1);assert.deepEqual(readFileSync(inputPath),original);
 const before=await JSZip.loadAsync(original);const after=await JSZip.loadAsync(readFileSync(outputPath));
 assert.deepEqual(Object.keys(after.files),Object.keys(before.files));
 for(const part of Object.keys(before.files)) if(!before.files[part].dir && part!=='word/document.xml') assert.deepEqual(await after.file(part).async('nodebuffer'),await before.file(part).async('nodebuffer'));
 const doc=new DOMParser().parseFromString(await after.file('word/document.xml').async('text'),'application/xml');
 assert.equal(doc.getElementsByTagNameNS(W,'delText')[0].textContent,'Old text');
 const insertions=Array.from(doc.getElementsByTagNameNS(W,'ins'));assert.equal(insertions.length,2);
 const fresh=insertions.find(e=>e.getAttributeNS(W,'author')==='Linwood');assert.equal(fresh.textContent,'New source-backed text & 日本語');assert(Number(fresh.getAttributeNS(W,'id'))>99);
 const markup = await readWordReviewMarkup(outputPath);
 assert.equal(markup.changes.length, 3);
 assert.deepEqual(markup.paragraphs[0].runs.map(r=>[r.type,r.text]),[['del','Old text'],['ins','New source-backed text & 日本語']]);
 assert.equal(markup.changes.find(c => c.type === 'del').text, 'Old text');
 assert.equal(markup.changes.find(c => c.type === 'ins' && c.author === 'Linwood').text, 'New source-backed text & 日本語');
 assert.equal(markup.comments[0].author, 'Reviewer');assert.equal(markup.comments[0].text, 'Keep this source');
 assert.match(markup.comments[0].location, /document.xml.*Paragraph 2/);
 assert.equal(doc.getElementsByTagNameNS(W,'pStyle')[0].getAttributeNS(W,'val'),'TemplateBody');
 assert.equal(doc.getElementsByTagNameNS(W,'commentReference').length,1);assert.equal(doc.getElementsByTagNameNS(W,'footnoteReference').length,1);assert.equal(doc.getElementsByTagNameNS(W,'endnoteReference').length,1);assert.equal(doc.getElementsByTagNameNS(W,'fldSimple').length,1);
});
test('protected paragraph edits, stale source, overwrite and malformed requests fail without output',async()=>{
 const inputPath=await fixture('blocked.docx');const review=await readPreservedDocx(inputPath);const outputPath=path.join(dir,'blocked-output.docx');
 const args={inputPath,outputPath,sourceHash:review.sourceHash,edits:[{index:1,text:'Delete comment'}]};
 await assert.rejects(writePreservedDocx(args),/protected/);assert(!existsSync(outputPath));
 await assert.rejects(writePreservedDocx({...args,edits:[{index:0,text:'two\nparagraphs'}]}),/line breaks/);
 await assert.rejects(writePreservedDocx({...args,sourceHash:'stale',edits:[]}),/original changed/i);
 await assert.rejects(writePreservedDocx({...args,outputPath:inputPath}),/overwritten/);
 await assert.rejects(writePreservedDocx({...args,edits:[{index:-1,text:'bad'}]}),/Invalid/);
 assert(!existsSync(outputPath));
});
test('no-op copies are byte identical and existing outputs cannot be replaced',async()=>{
 const inputPath=await fixture('noop.docx');const review=await readPreservedDocx(inputPath);const outputPath=path.join(dir,'noop-copy.docx');
 const args={inputPath,outputPath,sourceHash:review.sourceHash,edits:[]};await writePreservedDocx(args);
 assert.deepEqual(readFileSync(inputPath),readFileSync(outputPath));await assert.rejects(writePreservedDocx(args),/EEXIST/);
});
test('signed files are refused',async()=>{await assert.rejects(readPreservedDocx(await fixture('signed.docx',true)),/digitally signed/);});
test('cross-paragraph comments and bibliography fields, and mixed formatting, stay protected', async () => {
 const inputPath=await fixture('ranges.docx');const zip=await JSZip.loadAsync(readFileSync(inputPath));
 const extras='<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r></w:p>'
  + '<w:p><w:r><w:t>Bibliography field result</w:t></w:r></w:p>'
  + '<w:p><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>'
  + '<w:p><w:commentRangeStart w:id="8"/><w:r><w:t>Start comment</w:t></w:r></w:p>'
  + '<w:p><w:r><w:t>Inside comment</w:t></w:r></w:p>'
  + '<w:p><w:commentRangeEnd w:id="8"/><w:r><w:t>End comment</w:t></w:r></w:p>'
  + '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Bold</w:t></w:r><w:r><w:t>Plain</w:t></w:r></w:p>'
  + '<w:p><w:r><w:t>Safe text after anchors</w:t></w:r></w:p>';
 zip.file('word/document.xml',(await zip.file('word/document.xml').async('text')).replace('<w:sectPr/>',extras+'<w:sectPr/>'));
 writeFileSync(inputPath,await zip.generateAsync({type:'nodebuffer'}));
 const review=await readPreservedDocx(inputPath);
 assert.deepEqual(review.paragraphs.slice(5).map(p=>p.editable),[false,false,false,false,false,false,false,true]);
 for(const index of [6,9,11]) await assert.rejects(writePreservedDocx({inputPath,outputPath:path.join(dir,'ranges-reviewed.docx'),sourceHash:review.sourceHash,edits:[{index,text:'Unsafe change'}]}),/protected/);
 assert(!existsSync(path.join(dir,'ranges-reviewed.docx')));
});
test.after(()=>rmSync(dir,{recursive:true,force:true}));
