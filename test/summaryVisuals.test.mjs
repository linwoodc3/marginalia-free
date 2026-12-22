import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import esbuild from 'esbuild';
import JSZip from 'jszip';
const bundle = path.resolve('.summaryVisuals.test.cjs');
await esbuild.build({entryPoints:['src/services/summaryVisuals.ts'],bundle:true,platform:'node',format:'cjs',outfile:bundle,external:['obsidian','electron'],loader:{'.py':'text','.ttf':'dataurl'}});
const { extractSummaryVisuals } = createRequire(import.meta.url)(bundle);
const dir = await mkdtemp(path.join(tmpdir(),'summary-visuals-'));
test.after(async()=>{await rm(bundle,{force:true});await rm(dir,{recursive:true,force:true});});
for (const [ext,root,owner] of [['docx','word','document.xml'],['pptx','ppt','slides/slide1.xml'],['xlsx','xl','drawings/drawing1.xml']]) {
 test(`${ext} preserves actual asset bytes and source locators, reports caps and chart limitations`,async()=>{
  const zip = new JSZip();
  zip.file(`${root}/media/image1.png`,Buffer.from([137,80,78,71]));
  zip.file(`${root}/media/image2.png`,Buffer.from([137,80,78,71]));
  zip.file(`${root}/charts/chart1.xml`,'<c:chart xmlns:c="chart"><c:ser><c:tx><c:v>Revenue</c:v></c:tx><c:numCache><c:pt idx="0"><c:v>42</c:v></c:pt></c:numCache></c:ser></c:chart>');
  const ownerDir = path.posix.dirname(owner);
  zip.file(`${root}/${ownerDir==='.'?'':ownerDir+'/'}_rels/${path.posix.basename(owner)}.rels`,`<Relationships><Relationship Id="rId1" Target="${ownerDir==='.'?'':'../'}media/image1.png"/></Relationships>`);
  const input=path.join(dir,`input.${ext}`); await writeFile(input,await zip.generateAsync({type:'nodebuffer'}));
  const out=await extractSummaryVisuals({sourcePath:input,sourceLabel:'Source A',outputDir:dir,maxAssets:1});
  assert.equal(out.assets.length,1);assert.equal(out.assets[0].sourceLabel,'Source A');assert.match(out.assets[0].locator,/rId1/);
  assert.deepEqual(await readFile(out.assets[0].path),Buffer.from([137,80,78,71]));
  assert.match(out.structuredEvidence.join(''),/42/);assert.match(out.gaps.join(''),/asset limit/);assert.match(out.gaps.join(''),/not rendered/);
 });
}
test('PDF renderer assets retain page identity and omitted page count',async()=>{
 const out=await extractSummaryVisuals({sourcePath:path.join(dir,'a.pdf'),outputDir:dir,maxAssets:2,renderPdfPages:async(_,destination,count)=>{
  assert.equal(count,2);await mkdir(path.join(destination,'pages'),{recursive:true});await writeFile(path.join(destination,'pages','1.png'),'image');
  return {ok:true,payload:{pages:9,images:[{page:1,file:'pages/1.png'}]},outputFiles:[]};
 }});
 assert.equal(out.assets[0].locator,'page 1');assert.match(out.gaps.join(''),/8 PDF pages not rendered/);
});
test('failed renderer and protected Office archives produce honest coverage gaps',async()=>{
 const pdf=await extractSummaryVisuals({sourcePath:'a.pdf',outputDir:dir,renderPdfPages:async()=>({ok:false,payload:{message:'Setup required'},outputFiles:[]})});
 assert.match(pdf.gaps[0],/Setup required/);
 const sourcePath=path.join(dir,'protected.docx');await writeFile(sourcePath,'encrypted');
 const office=await extractSummaryVisuals({sourcePath,outputDir:dir});assert.equal(office.assets.length,0);assert.match(office.gaps[0],/failed/);
});
test('text-only Markdown and Office documents do not invent visual gaps',async()=>{
 const md=path.join(dir,'plain.md');await writeFile(md,'# Notes\nNo illustrations here.');
 assert.deepEqual((await extractSummaryVisuals({sourcePath:md,outputDir:dir})).gaps,[]);
 await writeFile(md,'![A chart](chart.png)');assert.match((await extractSummaryVisuals({sourcePath:md,outputDir:dir})).gaps[0],/Markdown images/);
 const zip=new JSZip();zip.file('word/document.xml','<w:document xmlns:w="word"><w:p>Text</w:p></w:document>');
 const doc=path.join(dir,'plain.docx');await writeFile(doc,await zip.generateAsync({type:'nodebuffer'}));
 assert.deepEqual((await extractSummaryVisuals({sourcePath:doc,outputDir:dir})).gaps,[]);
});
test('malformed relationships fail explicitly and external targets are withheld',async()=>{
 const zip=new JSZip();zip.file('word/_rels/document.xml.rels','<Relationships><Relationship Id="rId1" Target="https://secret.test?token=private" TargetMode="External"/></Relationships>');
 const doc=path.join(dir,'external.docx');await writeFile(doc,await zip.generateAsync({type:'nodebuffer'}));
 const out=await extractSummaryVisuals({sourcePath:doc,outputDir:dir});assert.match(out.gaps.join(''),/external target withheld/);assert.doesNotMatch(out.gaps.join(''),/private|secret.test/);
 zip.file('word/_rels/document.xml.rels','<Relationships><Relationship');await writeFile(doc,await zip.generateAsync({type:'nodebuffer'}));
 assert.match((await extractSummaryVisuals({sourcePath:doc,outputDir:dir})).gaps.join(''),/Malformed Office XML/);
});
test('standalone image attachments are immutable snapshots of source bytes',async()=>{
 const sourcePath=path.join(dir,'standalone.png');const bytes=Buffer.from([137,80,78,71,1]);await writeFile(sourcePath,bytes);
 const out=await extractSummaryVisuals({sourcePath,sourceLabel:'Original chart',outputDir:dir});
 assert.notEqual(out.assets[0].path,sourcePath);assert.equal(out.assets[0].sourcePath,sourcePath);assert.equal(out.assets[0].sourceLabel,'Original chart');
 assert.match(path.basename(out.assets[0].path),new RegExp(`^${out.assets[0].sha256}\\.png$`));
 await writeFile(sourcePath,'changed later');assert.deepEqual(await readFile(out.assets[0].path),bytes);
});
