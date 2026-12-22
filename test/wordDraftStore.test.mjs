import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, copyFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import esbuild from 'esbuild';
import JSZip from 'jszip';
const folder=await mkdtemp(path.join(os.tmpdir(),'marginalia-word-drafts-'));
await esbuild.build({entryPoints:['src/services/wordDraftStore.ts','src/services/documentReview.ts'],bundle:true,platform:'node',format:'cjs',outdir:folder,plugins:[{name:'host',setup(build){build.onResolve({filter:/^obsidian$/},args=>({path:args.path,namespace:'host'}));build.onLoad({filter:/.*/,namespace:'host'},()=>({contents:'export class FileSystemAdapter {static [Symbol.hasInstance](value){return !!value.mockFileSystem}constructor(root){this.root=root}getBasePath(){return this.root}};export class TFile{};export class Notice{};',loader:'js'}));}}]});
const require=createRequire(import.meta.url);
const {readWordDraft,rememberWordDraft,createWordDraft}=require(path.join(folder,'wordDraftStore.js'));
const {documentFindingSuggestions}=require(path.join(folder,'documentReview.js'));
test.after(()=>rm(folder,{recursive:true,force:true}));
test('only exact registered draft bytes reopen with rich controls; imported or externally changed files stay protected',async()=>{
 const bytes=Buffer.from('draft bytes');assert.equal(await readWordDraft(folder,bytes),null);
 await rememberWordDraft(folder,bytes,'<p>Draft <b>text</b></p>');assert.equal((await readWordDraft(folder,bytes)).html,'<p>Draft <b>text</b></p>');
 assert.equal(await readWordDraft(folder,Buffer.from('changed in Word')),null);
 await Promise.all([rememberWordDraft(folder,Buffer.from('second'),'Second'),rememberWordDraft(folder,Buffer.from('third'),'Third')]);
 assert.equal((await readWordDraft(folder,Buffer.from('second'))).html,'Second');assert.equal((await readWordDraft(folder,Buffer.from('third'))).html,'Third');
 // Registry is keyed by bytes, so rename/move/copy does not silently lose draft formatting.
 assert.equal((await readWordDraft(folder,bytes)).html,'<p>Draft <b>text</b></p>');
});
test('rule reports attach only fail/open findings with exact passages and known document targets',()=>{
 const make=(id,status,extra={})=>({id,status,standard:'Evidence policy',source:'Policy §2',detail:'Requires a source',testType:'conformance',blockRef:'Claim text',...extra});
 const findings=[make('fail','fail',{documentPath:'Draft.docx',suggestion:'Sourced claim'}),make('open','open',{documentPath:'Draft.docx'}),make('pass','pass',{documentPath:'Draft.docx'}),make('unknown','fail',{blockRef:undefined})];
 const groups=documentFindingSuggestions(findings);assert.equal(groups.size,1);const items=groups.get('Draft.docx');assert.equal(items.length,2);
 assert.equal(items[0].replacement,'Sourced claim');assert.match(items[0].reason,/Source: Policy §2/);assert.equal(items[1].replacement,items[1].original);
 assert.equal(documentFindingSuggestions([make('no-file','fail')]).size,0);assert.equal(documentFindingSuggestions([make('target','fail')],'Draft.docx').size,1);
});
test('rich draft writer retains heading, font styling, image, lists and formatted table cells in actual Word XML',async()=>{
 const args=path.join(folder,'rich-args.json'),outputPath=path.join(folder,'draft.docx');
 const image='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==';
 await writeFile(args,JSON.stringify({outputPath,blocks:[{type:'heading1',runs:[{text:'Project brief',bold:true,font:'Georgia',sizePt:14}]},{type:'paragraph',align:'center',runs:[{text:'Draft text',italics:true,underline:true,color:'123456'}]},{type:'bullet',runs:[{text:'List item'}]},{type:'paragraph',runs:[{imageBase64:image,imageFormat:'png',imageWidthPx:20,imageHeightPx:20}]},{type:'table',runs:[],tableRows:[['Source']],tableCellRuns:[[[{text:'Source',bold:true,underline:true,font:'Arial'}]]]}]}));
 await promisify(execFile)(process.execPath,[path.resolve('doc-tools.cjs'),'docx-write-rich',args]);
 const zip=await JSZip.loadAsync(await readFile(outputPath));const xml=await zip.file('word/document.xml').async('string');
 assert.match(xml,/Heading1/);assert.match(xml,/Georgia/);assert.match(xml,/123456/);assert.match(xml,/<w:u/);assert.match(xml,/<w:numPr/);assert.match(xml,/<w:tbl/);
 const table=xml.slice(xml.indexOf('<w:tbl>'));assert.match(table,/Arial/);assert.match(table,/<w:b/);assert.match(table,/<w:u/);
 assert(Object.keys(zip.files).some(name=>name.startsWith('word/media/')));
});

test('New Word draft creates an actual registered Word file without modifying imports',async()=>{
 const vault=path.join(folder,'new-vault');const pluginFolder=path.join(vault,'.obsidian','plugins','marginalia');await mkdir(pluginFolder,{recursive:true});await copyFile(path.resolve('doc-tools.cjs'),path.join(pluginFolder,'doc-tools.cjs'));
 const plugin={settings:{vaultOnlyTempFiles:false},app:{vault:{adapter:{mockFileSystem:true,getBasePath:()=>vault},createBinary:async(name,bytes)=>{await writeFile(path.join(vault,name),Buffer.from(bytes),{flag:'wx'});return {path:name,name,basename:name.replace(/\.docx$/,'')};}}}};
 const file=await createWordDraft(plugin,vault);assert.match(file.path,/^Untitled draft-.*\.docx$/);
 const bytes=await readFile(path.join(vault,file.path));assert.equal(bytes.subarray(0,2).toString(),'PK');assert.equal((await readWordDraft(vault,bytes)).html,'<p><br></p>');
});
