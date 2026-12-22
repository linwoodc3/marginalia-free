import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,writeFile,readdir,rm} from 'node:fs/promises';
import {stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
import ts from 'typescript';
import esbuild from 'esbuild';
const dir=await mkdtemp(path.join(os.tmpdir(),'preview-decision-'));
await esbuild.build({entryPoints:['src/services/responseDeliverable.ts'],bundle:true,platform:'node',format:'cjs',outfile:path.join(dir,'reply.cjs')});
const {responseFormat,wantsChatOnlyResponse,saveResponseDeliverable}=createRequire(import.meta.url)(path.join(dir,'reply.cjs'));
const source=await readFile('src/view.ts','utf8'),parsed=ts.createSourceFile('view.ts',source,ts.ScriptTarget.Latest,true);
const cls=parsed.statements.find(n=>ts.isClassDeclaration(n)&&n.members.some(m=>m.name?.getText(parsed)==='previewTurnDeliverable'));
const method=cls.members.find(m=>m.name?.getText(parsed)==='previewTurnDeliverable');
const {code}=await esbuild.transform('class Delivery {'+method.getText(parsed)+'}; return Delivery;', {loader:'ts'});
const Delivery=new Function('path','stat','fileURLToPath','responseFormat','wantsChatOnlyResponse','saveResponseDeliverable','shouldShowArtifact','runDocToolsForPlugin',code)(path,stat,fileURLToPath,responseFormat,wantsChatOnlyResponse,saveResponseDeliverable,()=>true,()=>{throw Error('Unexpected file writer')});
test.after(()=>rm(dir,{recursive:true,force:true}));
function view(){const v=new Delivery();v.plugin={settings:{preferredWorkFormat:'xlsx'}};v.vaultBasePath=()=>dir;v.opened=[];v.artifactNotes=[];v.printArtifactNote=(verb,file)=>v.artifactNotes.push({verb,file});v.openFilesystemPath=async p=>v.opened.push(p);v.printErrorNote=s=>{throw Error(s)};return v;}
test('ordinary chart advice neither writes a spreadsheet nor opens Preview',async()=>{const v=view(),before=await readdir(dir);await v.previewTurnDeliverable([], '**Option A:** slope chart.\n\n**Option B:** dumbbell chart.', 'Suggest chart options. Wait for my choice.',true);assert.deepEqual(v.opened,[]);assert.deepEqual(await readdir(dir),before);});
test('a generated graphic opens in Preview even without a fallback format',async()=>{const v=view(),file=path.join(dir,'actual-chart.html');await writeFile(file,'<svg xmlns="http://www.w3.org/2000/svg"></svg>');assert.equal(responseFormat('Put Appeals first, in teal.','xlsx'),null);await v.previewTurnDeliverable([file],'Updated the graphic.','Put Appeals first, in teal.',true);assert.deepEqual(v.opened,[file]);});
test('explicit chat-only request suppresses automatic Preview',async()=>{const v=view(),file=path.join(dir,'actual-chart.html');await v.previewTurnDeliverable([file],'Here is the explanation.','Just answer in chat only.',true);assert.deepEqual(v.opened,[]);});

test('ordinary chat and implementation requests do not become response files',()=>{
  for (const request of [
    'Write a brief explanation of the error.',
    'Create a plan for fixing the report viewer.',
    'Make file links open correctly.',
    'Write a reply to my last question.',
    'Make the chart button work.',
    'Create a document preview component.',
  ]) assert.equal(responseFormat(request, 'xlsx'), null, request);
});
test('a source link in an ordinary reply does not automatically open Preview',async()=>{
  const v=view(),file=path.join(dir,'project-notes.md');await writeFile(file,'Source notes.');
  await v.previewTurnDeliverable([],`The explanation is in [project notes](${file}).`,'Where is this described?',true);
  assert.deepEqual(v.opened,[]);
});

test('explicit file formats still override conversational wording',()=>{
  assert.equal(responseFormat('Write a brief explanation as PDF.', 'xlsx'), 'pdf');
  assert.equal(responseFormat('Explain the result in Word.', 'xlsx'), 'docx');
  assert.equal(responseFormat('Draft a reply to this email.', 'docx'), 'eml');
});

test('created and updated outputs get a control even when the model omits a link',async()=>{
  const v=view(),files=[path.join(dir,'updated-brief.docx'),path.join(dir,'updated-chart.svg')];
  for(const file of files) await writeFile(file,'Saved result.');
  await v.previewTurnDeliverable(files,'Updated both files.','Apply those changes.',true);
  assert.deepEqual(new Set(v.artifactNotes.map(n=>n.file)),new Set(files));
  assert.equal(v.opened.length,1,'Open one preview without hiding controls for the other outputs.');
});
test('missing outputs do not get a misleading artifact button',async()=>{
  const v=view();
  await v.previewTurnDeliverable([path.join(dir,'missing-result.docx')],'The update failed.','Update it.',true);
  assert.deepEqual(v.artifactNotes,[]);
  assert.deepEqual(v.opened,[]);
});

test('questions about exporting do not create files or output controls',async()=>{
 for(const request of ['How do I export a PDF?','Which format should I save this in?','Explain how to create a Word document.','What does save as HTML mean?']) {
  const v=view(),before=await readdir(dir);
  await v.previewTurnDeliverable([],'Use the export menu.',request,true);
  assert.deepEqual(await readdir(dir),before,request);
  assert.deepEqual(v.artifactNotes,[],request);assert.deepEqual(v.opened,[],request);
 }
 assert.equal(responseFormat('Please export this as PDF.','xlsx'),'pdf');
});

test('save follow-ups produce outputs and explanation follow-ups stay in chat',()=>{
 assert.equal(responseFormat('Save that.', 'docx'),'docx');
 assert.equal(responseFormat('Just explain the PDF export.', 'docx'),null);
});
