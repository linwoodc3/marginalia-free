import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import esbuild from 'esbuild';

// Execute the production method with an intentionally delayed Markdown renderer.
const source=await readFile('src/view.ts','utf8');
const start=source.indexOf('  private async renderStreamingMarkdown(');
const end=source.indexOf('\n  private stopTypewriter(',start);
const {code}=await esbuild.transform(`class View { ${source.slice(start,end)} }; return View;`,{loader:'ts',target:'es2020'});

test('streaming keeps the old render visible and preserves text arriving during rendering',async()=>{
 let release;const rendering=new Promise(r=>release=r);let replacements=0;
 const rendered={childNodes:['previous'],replaceChildren(...nodes){this.childNodes=nodes;replacements++;}};
 const tail={value:'',setText(value){this.value=value;}};
 const element={addClass(){},contains(node){return node===rendered;}};
 const View=new Function('window','document','MarkdownRenderer','verifyRenderedContent',code)(
  {requestAnimationFrame:cb=>cb()}, {createElement:()=>({childNodes:[]})},
  {async render(_app,text,next){await rendering;next.childNodes=[text];}},()=>{});
 const view=new View();view.currentAssistantBuffer='First update.';
 view.streamLayers=()=>({renderedEl:rendered,tailTextEl:tail});
 for(const name of ['wireInlinePreviewClicks','linkifyFilesystemPaths','linkifyExternalUrls','scheduleScrollToResponseText'])view[name]=()=>{};
 const pending=view.renderStreamingMarkdown(element);
 await Promise.resolve();
 assert.deepEqual(rendered.childNodes,['previous']);
 assert.equal(replacements,0);
 view.currentAssistantBuffer+=' More text.';
 release();await pending;
 assert.deepEqual(rendered.childNodes,['First update.']);
 assert.equal(tail.value,' More text.');
 assert.equal(replacements,1);
});

test('progress moves into a collapsed activity step before tool work',async()=>{
 const from=source.indexOf('  private archiveAssistantProgress(');
 const until=source.indexOf('\n  private onAgentEvent(',from);
 // The card body and its Copy button come from addProgressDetail.
 const detailFrom=source.indexOf('  private addProgressDetail(');
 const detailUntil=source.indexOf('\n  /**',detailFrom);
 const {code}=await esbuild.transform(`class View { ${source.slice(from,until)}\n${source.slice(detailFrom,detailUntil)} }; return View;`,{loader:'ts',target:'es2020'});
 const View=new Function('setTaskHeader',code)((header,label,icon)=>Object.assign(header,{label,icon}));
 const view=new View();let cleared=false,updated=false,stopped=false,copied;
 const children=[];
 const summary={createSpan(){return {addEventListener(){}};}};
 const toolsEl={createEl(tag,options){const card={tag,options,createEl(){return summary;},querySelector(){return summary;},createDiv(detail){this.detail=detail;}};children.push(card);return card;}};
 view.currentAssistantBuffer='Checking the files.';view.typewriterPending=' Still working.';view.streamTailBuffer='tail';
 view.stopTypewriter=()=>stopped=true;view.updateToolDisclosure=()=>updated=true;
 view.addCopyButton=(_actions,getText,label)=>{copied={text:getText(),label};};
 view.archiveAssistantProgress({textEl:{empty(){cleared=true;}},toolsEl});
 assert(stopped&&cleared&&updated);
 assert.equal(view.currentAssistantBuffer,'');assert.equal(view.typewriterPending,'');
 assert.equal(children[0].tag,'details');
 assert.equal(children[0].detail.text,'Checking the files. Still working.');
 assert.deepEqual(copied,{text:'Checking the files. Still working.',label:'Copy details'});
 assert.equal(children[0].open,undefined);
});
