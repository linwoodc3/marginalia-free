import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {createRequire} from 'node:module';
import esbuild from 'esbuild';
const dir=await mkdtemp(path.join(tmpdir(),'formatted-copy-'));
await esbuild.build({entryPoints:['src/services/formattedCopy.ts'],bundle:true,platform:'node',format:'cjs',outfile:path.join(dir,'copy.cjs')});
const {copyFormattedMarkdown}=createRequire(import.meta.url)(path.join(dir,'copy.cjs'));
test.after(()=>rm(dir,{recursive:true,force:true}));
const markdown='# Review\n\n**Delivered** *today*. [Evidence](https://example.org).\n\n- First\n- Second\n\n| Item | Count |\n|---|---|\n| Résumé | 42 |';
class Item {constructor(values){this.values=values;}}
test('clipboard contains styled HTML and readable plain text for the same content',async()=>{
 let items;const mode=await copyFormattedMarkdown(markdown,{write:async value=>{items=value;},writeText:async()=>{throw Error('unexpected fallback');}},Item);
 assert.equal(mode,'formatted');assert.equal(items.length,1);
 const html=await items[0].values['text/html'].text(),text=await items[0].values['text/plain'].text();
 for(const expression of [/<h1/,/<strong>Delivered<\/strong>/,/<em>today<\/em>/,/<ul/,/<table/,/href="https:\/\/example.org"/,/style=/]) assert.match(html,expression);
 assert.match(text,/Résumé \| 42/);assert.doesNotMatch(text,/\*\*Delivered\*\*/);assert.match(text,/Evidence \(https:\/\/example.org\)/);
});
test('blocked rich copy falls back to readable text and reports the fallback',async()=>{
 let text;assert.equal(await copyFormattedMarkdown(markdown,{write:async()=>{throw Error('not supported');},writeText:async value=>{text=value;}},Item),'plain');assert.match(text,/Delivered today/);
});
test('hosts without rich clipboard support can still copy readable text',async()=>{
 let text;assert.equal(await copyFormattedMarkdown('**Hello**',{writeText:async value=>{text=value;}},Item),'plain');assert.equal(text.trim(),'Hello');
});
test('clipboard failure propagates so UI does not claim success',async()=>{
 await assert.rejects(copyFormattedMarkdown('Hello',{write:async()=>{throw Error('blocked');},writeText:async()=>{throw Error('permission denied');}},Item),/permission denied/);
});
test('chat and preview wire formatted Copy; preview places it beside email',async()=>{
 const chat=await readFile('src/view.ts','utf8'),preview=await readFile('src/previewView.ts','utf8');
 assert.match(chat,/label === 'Copy response'[\s\S]*?copyFormattedMarkdown\(getText\(\)\)/);
 assert(preview.indexOf('this.copyContentBtn =')<preview.indexOf('this.emailDraftBtn ='));
 assert.match(preview,/copyFormattedMarkdown\(markdown\)/);
 assert.match(preview,/copyContentBtn\?\.toggleClass\('is-hidden', !draftBody\?\.trim\(\)\)/);
});
