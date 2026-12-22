import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import esbuild from 'esbuild';
import JSZip from 'jszip';
import XLSX from 'xlsx';
import ts from 'typescript';
const dir=await mkdtemp(path.join(tmpdir(),'markdown-export-'));
await esbuild.build({stdin:{contents:"export * from './src/services/markdownExport'; export * from './src/services/responseDeliverable'; export * from './src/docTools/markdownPdf';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',outfile:path.join(dir,'api.cjs')});
const M=createRequire(import.meta.url)(path.join(dir,'api.cjs'));
const execute=promisify(execFile);
async function writer(command,args){const file=path.join(dir,'args.json');await writeFile(file,JSON.stringify(args));const {stdout}=await execute(process.execPath,[path.resolve('doc-tools.cjs'),command,file]);return JSON.parse(stdout);}
test.after(()=>rm(dir,{recursive:true,force:true}));
const table='| Item | Count |\n|---|---|\n| Résumé | 42 |\n| Pipe \\| value | 007 |';
const markdown='# Weekly review\n\n**Delivered** the *review*. [Evidence](https://example.org).\n\n- First item\n- Second item\n\n'+table+'\n\n```js\nconst value = 42;\n```\n\nFinal sentinel.';
test('Save As defaults follow content; Markdown and PowerPoint remain choices',()=>{
 assert.equal(M.markdownExportChoices(markdown)[0].format,'docx');
 assert.equal(M.markdownExportChoices(table)[0].format,'xlsx');
 assert.equal(M.markdownExportChoices(markdown).at(-1).format,'md');
 assert(M.markdownExportChoices(markdown).some(c=>c.format==='pptx'));
 assert(!M.markdownExportChoices('Only prose').some(c=>c.format==='xlsx'));
});
test('PDF conversion contains real heading, emphasis, hyperlink, table and list structures',()=>{
 const result=M.markdownToPdf(markdown);
 assert.deepEqual(result.warnings,[]);
 assert(result.content.some(n=>n.fontSize===22&&n.bold));
 assert(result.content.some(n=>n.table?.headerRows===1));
 assert(result.content.some(n=>n.ul?.length===2));
 assert.match(JSON.stringify(result.content),/"bold":true/);
 assert.match(JSON.stringify(result.content),/https:\/\/example.org/);
 const unsupported=M.markdownToPdf('![Photo](photo.png)\n\n<div>Raw block</div>');
 assert(unsupported.warnings.length>=2);
 assert.match(JSON.stringify(unsupported.content),/photo.png/);
});
test('real exports preserve content when read back from Word, PDF, Excel, CSV and PowerPoint',async()=>{
 for(const format of ['docx','pdf','xlsx','csv','pptx']) {
  const output=await M.saveResponseDeliverable(dir,format,markdown,writer);
  const bytes=await readFile(output);assert(bytes.length>0);
  if(format==='pdf') {
   const read=await writer('pdf-read',{inputPath:output});
   assert.match(read.text,/Weekly review/);assert.match(read.text,/Final sentinel/);
   assert.match(read.text,/Résumé/);assert.match(read.text,/42/);
   assert(!read.text.includes('**Delivered**'));
  } else if(format==='xlsx') {
   const book=XLSX.read(bytes,{type:'buffer'});
   const rows=XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]],{header:1});
   assert.deepEqual(rows,[['Item','Count'],['Résumé','42'],['Pipe | value','007']]);
  } else if(format==='csv') assert.match(bytes.toString(),/Pipe \| value/);
  else {
   const zip=await JSZip.loadAsync(bytes);
   const entries=Object.keys(zip.files).filter(n=>format==='docx'? n==='word/document.xml':/^ppt\/slides\/slide\d+\.xml$/.test(n));
   const xml=(await Promise.all(entries.map(n=>zip.file(n).async('string')))).join('');
   assert.match(xml,/Weekly review/);assert.match(xml,/Final sentinel/);assert.match(xml,/Résumé/);
   if(format==='docx') {assert.match(xml,/<w:tbl>/);assert.match(xml,/<w:b\/>/);}
  }
 }
});
test('multiple tables become separate worksheets and prose cannot become a fake sheet',async()=>{
 const output=await M.saveResponseDeliverable(dir,'xlsx',table+'\n\n'+table,writer);
 const book=XLSX.read(await readFile(output),{type:'buffer'});assert.equal(book.SheetNames.length,2);
 await assert.rejects(M.saveResponseDeliverable(dir,'xlsx','Only prose',writer),/structured table data/);
});
test('PowerPoint slides keep long text rather than cutting off the tail',()=>{
 const text='Long content '.repeat(300)+'END_SENTINEL';
 const slides=M.markdownSlides('# Title\n\n'+text);
 assert(slides.length>1);assert(slides.every(s=>s.bullets.length<=5));
 assert.equal(slides.flatMap(s=>s.bullets).join(''),text);
});
test('preview Save As opens choices without creating a file or rerunning an agent',async()=>{
 const source=await readFile('src/previewView.ts','utf8');
 const parsed=ts.createSourceFile('preview.ts',source,ts.ScriptTarget.Latest,true);
 const cls=parsed.statements.find(n=>ts.isClassDeclaration(n)&&n.members.some(m=>m.name?.getText(parsed)==='saveCurrent'));
 const method=cls.members.find(m=>m.name?.getText(parsed)==='saveCurrent');
 const code=ts.transpileModule(`class Preview {${method.getText(parsed)}}; return Preview;`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const items=[];
 class Menu {addItem(fn){const item={setTitle(t){this.title=t;return this;},onClick(fn){items.push({title:this.title,click:fn});return this;}};fn(item);return this;}addSeparator(){}showAtPosition(){}}
 const Preview=new Function('Menu','markdownExportChoices','DOCX_EXPORTABLE_KINDS',code)(Menu,M.markdownExportChoices,new Set(['markdown','artifact','code','review','findings','docx']));
 const preview=new Preview();preview.current={kind:'markdown',title:'Answer.md',absolutePath:'/source/answer.md'};
 preview.markdownForExport=()=>table;preview.saveAsDocxBtn={getBoundingClientRect:()=>({left:1,bottom:2})};
 const calls=[];preview.saveMarkdownAs=(md,format)=>calls.push(format);preview.createEmailDraft=()=>calls.push('email');
 const before=await readdir(dir);await preview.saveCurrent();
 assert.equal(items[0].title,'Excel workbook — tables (.xlsx)');assert.deepEqual(await readdir(dir),before);assert.deepEqual(calls,[]);
 items.find(i=>i.title.includes('PowerPoint')).click();assert.deepEqual(calls,['pptx']);
 items.find(i=>i.title==='Open in email').click();assert.deepEqual(calls,['pptx','email']);
});

test('chat response Save As offers content-aware formats and email without saving on open',async()=>{
 const source=await readFile('src/view.ts','utf8');
 const parsed=ts.createSourceFile('view.ts',source,ts.ScriptTarget.Latest,true);
 const cls=parsed.statements.find(n=>ts.isClassDeclaration(n)&&n.members.some(m=>m.name?.getText(parsed)==='showMarkdownSaveMenu'));
 const method=cls.members.find(m=>m.name?.getText(parsed)==='showMarkdownSaveMenu');
 const code=ts.transpileModule(`class Chat {${method.getText(parsed)}}; return Chat;`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const items=[];
 class Menu {addItem(fn){const item={setTitle(t){this.title=t;return this;},onClick(fn){items.push({title:this.title,click:fn});return this;}};fn(item);return this;}addSeparator(){}showAtMouseEvent(){}}
 const Chat=new Function('Menu','markdownExportChoices','markdownToEmail',code)(Menu,M.markdownExportChoices,md=>({text:'Formatted content',html:'<strong>Formatted content</strong>'}));
 const chat=new Chat();const opened=[];chat.openMailDraft=d=>opened.push(d);chat.menuText=key=>key;
 const before=await readdir(dir);chat.showMarkdownSaveMenu(table,'Response',{});
 assert.equal(items[0].title,'Excel workbook — tables (.xlsx)');assert.deepEqual(await readdir(dir),before);
 items.find(i=>i.title==='Open in email').click();assert.match(opened[0].html,/<strong>/);
});

test('cancelled and failed exports clean up scratch files and never claim a saved result',async()=>{
 const fs=await import('node:fs/promises');
 const source=await readFile('src/previewView.ts','utf8');
 const parsed=ts.createSourceFile('preview.ts',source,ts.ScriptTarget.Latest,true);
 const cls=parsed.statements.find(n=>ts.isClassDeclaration(n)&&n.members.some(m=>m.name?.getText(parsed)==='saveMarkdownAs'));
 const method=cls.members.find(m=>m.name?.getText(parsed)==='saveMarkdownAs');
 const code=ts.transpileModule(`class Preview {${method.getText(parsed)}}; return Preview;`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 for(const fail of [false,true]) {
  let scratch;const notices=[];
  const Preview=new Function('mkdtemp','path','os','saveResponseDeliverable','runDocToolsForPlugin','Notice','saveEditorBytesAs','readFile','MARKDOWN_EXPORT_TYPES','rm',code)(
   async prefix=>(scratch=await fs.mkdtemp(prefix)),path,{tmpdir:()=>dir},M.saveResponseDeliverable,
   async(command,args)=>{if(fail)throw Error('Writer unavailable');await fs.writeFile(args.outputPath,'document');return {};},
   class {constructor(message){notices.push(message);}},async()=>null,fs.readFile,M.MARKDOWN_EXPORT_TYPES,fs.rm);
  const preview=new Preview();preview.plugin={};preview.current={title:'Response'};
  await preview.saveMarkdownAs('Text','docx');
  await assert.rejects(fs.stat(scratch),/ENOENT/);
  assert(!notices.some(n=>n.startsWith('Saved')));
  if(fail)assert(notices.some(n=>n.includes('Writer unavailable')));
 }
});

test('a chat saved as Word keeps its formatting, hides note markers and reads cleanly',async()=>{
 const reply='## Bottom line\n\nThe budget is **on track**, but *travel* is ***12% over*** plan; one tool ~~cancelled~~ paused. See `budget.xlsx`.\n\n```md\n## not a heading\n```';
 const chat=`## Budget review\n\n**You:** <!-- 17944-abc -->\n\nCan you *summarize*?\n\n**Assistant:** <!-- 17944-def -->\n\n${M.headingsBelowTitle(reply)}\n\n<!-- note:k3j2 -->\n\nEnd.`;
 assert.match(M.headingsBelowTitle(reply),/^#### Bottom line/m);
 assert.match(M.headingsBelowTitle(reply),/^## not a heading/m,'code blocks are left alone');
 assert.equal(M.headingsBelowTitle('###### deep'),'###### deep','never past level 6');
 const outputPath=path.join(dir,'chat.docx');
 assert.equal((await writer('docx-write',{markdown:chat,outputPath})).ok,true);
 const zip=await JSZip.loadAsync(await readFile(outputPath));
 const xml=await zip.file('word/document.xml').async('string');
 const styles=await zip.file('word/styles.xml').async('string');
 assert.doesNotMatch(xml,/&lt;!--|17944|note:k3j2/,'hidden notes stay hidden');
 const run=word=>new RegExp(`<w:r>(?:(?!</w:r>).)*${word}`,'s').exec(xml)?.[0]??'';
 assert.match(run('on track'),/<w:b\/>/);
 assert.match(run('travel'),/<w:i\/>/);
 assert.match(run('12% over'),/<w:b\/>.*<w:i\/>|<w:i\/>.*<w:b\/>/s);
 assert.match(run('cancelled'),/<w:strike\/>/);
 assert.match(xml,/w:val="Heading4"/,'reply heading sits under the conversation title');
 assert.match(styles,/<w:docDefaults>.*w:ascii="Calibri".*<w:spacing w:after="160" w:line="276"\/>/s,'readable default font and spacing');
});
