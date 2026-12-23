import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildSync } from 'esbuild';
import JSZip from 'jszip';
const dir = mkdtempSync(path.join(tmpdir(), 'marginalia-pptx-comments-'));
const bundle = path.join(dir,'comments.cjs');
buildSync({entryPoints:['src/docTools/presentationComments.ts'],outfile:bundle,bundle:true,platform:'node',format:'cjs',logLevel:'silent'});
const {readPresentationComments}=(await import(pathToFileURL(bundle).href)).default;
test('slide comments follow relationships instead of assuming matching file numbers',async()=>{
 const zip=new JSZip();
 zip.file('ppt/commentAuthors.xml','<p:cmAuthorLst xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cmAuthor id="7" name="Reviewer A"/></p:cmAuthorLst>');
 zip.file('ppt/slides/_rels/slide3.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="comment" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="../comments/comment19.xml"/></Relationships>');
 zip.file('ppt/comments/comment19.xml','<p:cmLst xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cm authorId="7" idx="2" dt="2026-10-08T12:00:00Z"><p:text>Source &amp; evidence</p:text></p:cm></p:cmLst>');
 assert.deepEqual(await readPresentationComments(zip,'ppt/slides/slide3.xml',3),[{id:'ppt/comments/comment19.xml:2',author:'Reviewer A',date:'2026-10-08T12:00:00Z',text:'Source & evidence',location:'Slide 3'}]);
 assert.deepEqual(await readPresentationComments(zip,'ppt/slides/slide1.xml',1),[]);
});
test('missing related comment parts raise an explicit error',async()=>{
 const zip=new JSZip();zip.file('ppt/slides/_rels/slide1.xml.rels','<Relationships><Relationship Type="https://example.test/comments" Target="../comments/missing.xml"/></Relationships>');
 await assert.rejects(readPresentationComments(zip,'ppt/slides/slide1.xml',1),/Missing slide comments/);
});
test.after(()=>rmSync(dir,{recursive:true,force:true}));
