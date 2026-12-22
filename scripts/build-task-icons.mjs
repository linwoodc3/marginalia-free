/**
 * Original outline vectors. Writes portable SVGs and the same bundled runtime registry.
 * --portable-dir DIR writes the portable set elsewhere; --check leaves the bundled
 * registry alone and exits 1 if it differs (the test uses both, since prep_move[.]sh
 * deletes ../move_ready on every run).
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const dirArg = argv.indexOf('--portable-dir');
const checkOnly = argv.includes('--check');
const portable = dirArg >= 0 ? path.resolve(argv[dirArg + 1]) : path.resolve(root, '../move_ready/portable-icons/marginalia/task-icons');
const p = d => `<path d="${d}"/>`;
const r = (x,y,w,h,rx=1) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;
const c = (x,y,radius) => `<circle cx="${x}" cy="${y}" r="${radius}"/>`;
const file = p('M14 2H5v20h14V7zM14 2v5h5');
const book = p('M12 5C8 2 4 3 2 4v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-2-1-6-2-10 1zM12 5v16');
const sheet = r(3,3,18,18)+p('M3 8h18M3 13h18M3 17h18M9 3v18M15 3v18');
const mail = r(2,5,20,14,2)+p('m2 6 10 7L22 6');
const calendar = r(3,5,18,16,2)+p('M7 2v6M17 2v6M3 10h18');
const people = c(8,7,3)+c(17,8,2)+p('M2 21v-3a6 6 0 0 1 12 0v3M16 14a5 5 0 0 1 6 5v2');
const chart = p('M3 2v19h19M7 17v-5M12 17V7M17 17V3');
const slide = r(2,3,20,14)+p('M12 17v5M7 22l5-5 5 5M6 7h12M6 11h7');
const folder = p('M2 6h7l2-3h10v18H2zM2 8h19');
const message = p('M3 3h18v14H8l-5 4zM7 7h10M7 11h7');
const shield = p('m12 2 9 4v6c0 5-5 8-9 10-4-2-9-5-9-10V6z');
const check = p('m6 12 4 4 8-8');
const nodes = c(5,5,2)+c(19,5,2)+c(12,19,2)+p('m7 5 10 0M6 7l5 10M18 7l-5 10');
const pencil = p('m4 16-1 5 5-1L21 7l-4-4zM14 6l4 4');
const search = c(10,10,7)+p('m15 15 7 7');
const clock = c(12,12,9)+p('M12 6v6l4 3');
const icons = {};
function add(id,label,group,shapes){icons[id]={label,group,svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><title>${label}</title>${shapes}</svg>`};}
for(const [id,label,shape] of [
 ['book-open','Read files',book],['file-text','Read document',file+p('M7 11h8M7 15h8M7 18h5')],['file-search','Search documents',file+c(11,13,3)+p('m13 15 3 3')],
 ['folder','Open folder',folder],['folder-search','Search folder',folder+c(11,14,3)+p('m13 16 4 4')],['library','Read library',r(2,4,5,17)+r(9,4,5,17)+p('m17 4 5 16-4 1-5-16z')],
 ['attachment','Read attachment',p('m8 16 9-9a3 3 0 0 0-4-4L4 12a5 5 0 0 0 7 7l9-9M7 14l7-7')],['image','Read image',r(2,3,20,18)+c(8,8,2)+p('m3 18 6-6 4 4 4-6 5 7')],
 ['scan','Scan pages',p('M2 8V2h6M16 2h6v6M22 16v6h-6M8 22H2v-6M6 12h12')],['archive','Read archive',file+p('M10 3v2M10 7v2M10 11v2M10 16h3v3h-3z')],
 ['link','Open link',p('m9 15 6-6M8 11l-3 3a4 4 0 0 0 6 6l3-3M10 7l3-3a4 4 0 0 1 6 6l-3 3')],['source','Read source',book+p('M5 7h4M15 7h4M5 11h4M15 11h4')]
]) add(id,label,'Read and retrieve',shape);
for(const [id,label,shape] of [
 ['pencil','Write or edit',pencil],['draft','Draft document',file+p('M7 11h8M7 15h5')+p('m15 19 3-3 3 3')],['patch','Revise text',pencil+p('M3 4h7M3 8h5')],
 ['save','Save file',p('M3 3h15l3 3v15H3zM7 3v6h9V3M7 21v-8h10v8')],['copy','Copy',r(8,8,13,13)+p('M16 8V3H3v13h5')],
 ['export','Export file',file+p('M9 16h13m-3-3 3 3-3 3')],['import','Import file',file+p('M22 16H9m3-3-3 3 3 3')],['download','Download',p('M12 2v13m-5-5 5 5 5-5M3 17v5h18v-5')],
 ['upload','Upload',p('M12 16V3m-5 5 5-5 5 5M3 17v5h18v-5')],['convert','Convert format',file+p('M2 10h7m-3-3 3 3-3 3M22 16h-7m3-3-3 3 3 3')],
 ['format','Format text',p('M4 3h16M12 3v18M8 21h8M3 8V3M21 8V3')],['template','Use template',file+p('M7 10h8v4H7zM7 17h3M13 17h2')],
 ['track-changes','Track changes',file+p('M7 11h5M7 15h8M17 19h5M20 16v6')],['compare','Compare documents',r(2,3,8,18)+r(14,3,8,18)+p('M5 8h2M17 8h2M5 13h2M17 16h2')],
 ['merge','Merge changes',p('M5 3v5c0 4 7 4 7 8v6M19 3v5c0 4-7 4-7 8m-4 2 4 4 4-4')],['undo','Undo edit',p('M3 8h11a6 6 0 0 1 0 12M3 8l5-5M3 8l5 5')],
 ['redact','Redact sensitive text',file+r(7,10,8,3)+r(7,16,6,2)]
]) add(id,label,'Write and revise',shape);
for(const [id,label,shape] of [
 ['bar-chart-2','Analyze data',chart],['table','Read table',sheet],['calculate','Calculate',r(4,2,16,20)+r(7,5,10,4)+p('M7 13h2M14 13h3M8 12v2M7 18h2M14 18h3')],
 ['line-chart','Plot trends',p('M3 2v19h19M6 16l5-7 5 3 5-8')],['scatter-chart','Compare measurements',p('M3 2v19h19')+c(7,16,1)+c(10,11,1)+c(16,13,1)+c(19,6,1)],
 ['pie-chart','Show proportions',p('M12 2v10h10A10 10 0 0 0 12 2M8 3a10 10 0 1 0 13 13H8z')],['distribution','Check distribution',p('M2 21h20M3 19c5 0 3-15 9-15s4 15 9 15')],
 ['filter','Filter data',p('M2 3h20l-8 9v8l-4 2V12z')],['sort','Sort rows',p('M4 3v18m-3-3 3 3 3-3M11 5h10M11 11h7M11 17h4')],
 ['formula','Edit formula',p('M17 3h-3c-3 0-4 3-4 6l-2 9c-1 3-2 4-5 3M5 10h11M15 15l6 6M21 15l-6 6')],['pivot','Group table data',sheet+p('M18 5h4v4')],
 ['database','Query records','<ellipse cx="12" cy="5" rx="9" ry="3"/>'+p('M3 5v14c0 4 18 4 18 0V5M3 12c0 4 18 4 18 0')],
 ['network','Map relationships',nodes],['map','Map locations',p('m2 5 7-3 6 3 7-3v17l-7 3-6-3-7 3zM9 2v17M15 5v17')],
 ['measure','Measure',p('m3 15 12-12 6 6L9 21zM12 6l3 3M9 9l2 2M6 12l3 3')],['sensitivity','Test assumptions',p('M5 2v20M12 2v20M19 2v20')+r(3,6,4,4)+r(10,14,4,4)+r(17,8,4,4)],
 ['reconcile','Reconcile numbers',sheet+check],['forecast','Explore forecast',p('M3 2v19h19M5 17l5-6 4 2M14 13l2-3M18 8l3-5')],
 ['missing-data','Check missing data',sheet+c(12,12,3)],['deduplicate','Find duplicates',r(3,3,12,14)+r(9,7,12,14)+check]
]) add(id,label,'Analyze and visualize',shape);
for(const [id,label,shape] of [
 ['search','Search',search],['globe','Research online',c(12,12,10)+p('M2 12h20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20z')],
 ['evidence','Check evidence',book+check],['citation','Add citation',p('M4 6h6v7H6l-2 5M14 6h6v7h-4l-2 5')],
 ['hypotheses','Compare explanations',p('M12 2v6M4 16l8-8 8 8M4 16v6M20 16v6')+c(4,16,2)+c(20,16,2)],
 ['confidence','Assess confidence',p('M3 19a10 10 0 1 1 18 0M12 14l6-6')+c(12,14,2)],['question','Clarify a question',c(12,12,10)+p('M9 8a3 3 0 0 1 6 1c0 3-3 2-3 5M12 18h.01')],
 ['review','Review work',file+check],['verify','Verify result',shield+check],['warning','Flag issue',p('m12 2 11 20H1zM12 8v6M12 18h.01')],
 ['cross-check','Cross-check sources',book+p('M6 11l2 2 3-4M15 11l2 2 3-4')],['freshness','Check source date',calendar+c(17,17,5)+p('M17 14v3l2 1')]
]) add(id,label,'Research and review',shape);
for(const [id,label,shape] of [
 ['message-circle','Send message',message],['mail','Read email',mail],['mail-write','Draft email',mail+p('m14 18 5-5 3 3-5 5z')],
 ['mail-reply','Reply to email',mail+p('M11 10H6l3-3M6 10l3 3')],['mail-thread','Read email thread',mail+p('M7 2h14v2M7 22h14v-2')],
 ['mail-attachment','Read email attachments',mail+p('M16 15v5a2 2 0 0 0 4 0v-6')],['meeting','Prepare meeting',people+p('M2 23h20')],
 ['people','Work with team',people],['delegate','Delegate task',people+p('M10 12h6m-3-3 3 3-3 3')],
 ['handoff','Prepare handoff',p('M2 9h7l3 3 3-3h7M2 9v10h7l3-3 3 3h7V9M8 11l8 8M16 11l-8 8')],
 ['feedback','Give feedback',message+check],['coach','Prepare coaching',people+p('M4 2h7M7 1v3')],['contacts','Find contact',r(4,2,17,20)+c(12,8,3)+p('M7 18a5 5 0 0 1 10 0M1 6h5M1 12h5M1 18h5')]
]) add(id,label,'Communicate and collaborate',shape);
for(const [id,label,shape] of [
 ['list-checks','Plan next steps',p('m2 5 2 2 3-4M10 5h12m-20 8 2 2 3-4M10 13h12M3 21h4M10 21h12')],
 ['calendar','Read calendar',calendar],['calendar-check','Confirm schedule',calendar+check],['clock','Track time',clock],
 ['deadline','Check deadline',calendar+p('M12 13v4M12 19h.01')],['goal','Set objective',c(12,12,9)+c(12,12,5)+c(12,12,1)],
 ['priority','Set priorities',p('M5 3v19M5 3h15l-4 5 4 5H5')],['decision','Record decision',nodes+check],
 ['journal','Capture work',book+p('M16 8v6M13 11h6')],['resume','Resume work',clock+p('m10 8 6 4-6 4z')],
 ['check','Complete task',check],['square','Stop work',r(5,5,14,14,2)],['pause','Pause work',r(5,4,4,16)+r(15,4,4,16)],
 ['retry','Retry task',p('M21 9a9 9 0 1 0 0 7M21 3v6h-6')],['blocked','Task blocked',c(12,12,10)+p('m5 5 14 14')]
]) add(id,label,'Plan and track',shape);
for(const [id,label,shape] of [
 ['terminal','Run command',r(2,3,20,18,2)+p('m6 8 4 4-4 4M13 16h5')],['code','Run code',p('m8 5-6 7 6 7M16 5l6 7-6 7M14 3l-4 18')],
 ['test','Run checks',p('M9 2h6M10 2v7L3 20c-1 2 19 2 18 0L14 9V2M7 14h10')],
 ['film','Create movie',r(3,3,18,18,2)+p('M7 3v18M17 3v18M3 7h4M3 12h4M3 17h4M17 7h4M17 12h4M17 17h4m-11-8 4 3-4 3z')],
 ['wrench','Use tool',p('M20 3a6 6 0 0 0-8 8L3 20l1 1 9-9a6 6 0 0 0 8-8l-4 4-3-3z')],
 ['settings','Change settings',p('M4 2v20M12 2v20M20 2v20')+r(2,5,4,4)+r(10,15,4,4)+r(18,9,4,4)],
 ['skill','Read skill',book+p('m7 7 1 3 3 1-3 1-1 3-1-3-3-1 3-1z')],['connector','Use connector',p('M7 2v5M17 2v5M5 7h14v5a7 7 0 0 1-14 0zM12 19v3')],
 ['permission','Request permission',shield+p('M12 8v5M12 17h.01')],['lock','Protected item',r(4,10,16,12)+p('M8 10V6a4 4 0 0 1 8 0v4')],
 ['sync','Sync files',p('M3 8a9 9 0 0 1 16-3l3 3M22 2v6h-6M21 16a9 9 0 0 1-16 3l-3-3M2 22v-6h6')],
 ['translate','Translate text',p('M2 4h12M8 2v2M5 4c0 6 4 9 8 11M11 4c0 6-4 9-8 11M14 22l4-11 4 11M15 18h6')],
 ['sparkles','Think through task',p('m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3zM20 2v4M18 4h4')],
 ['alert-triangle','Action failed',p('m12 2 11 20H1zM12 8v6M12 18h.01')]
]) add(id,label,'Tools and access',shape);
for(const [id,label,shape] of [
 ['word','Word document',file+p('m6 11 2 7 3-5 3 5 2-7')],['excel','Excel workbook',sheet+p('m9 9 6 6M15 9l-6 6')],
 ['csv','CSV table',sheet+p('M4 5h1M11 5h1M17 5h1')],['powerpoint','PowerPoint deck',slide],['pdf','PDF document',file+p('M6 18c5-12 4-12 8-1M6 18c6-4 9-4 11-2')],
 ['eml','Saved email',mail],['msg','Outlook email',mail+c(6,12,3)],['markdown','Obsidian note',file+p('M6 18v-7l3 4 3-4v7M15 11v7m-2-2 2 2 2-2')],
 ['text','Text file',file+p('M7 11h8M7 14h8M7 17h8')],['html','Interactive report',r(2,3,20,18)+p('M2 8h20m-14 4-3 3 3 3M16 12l3 3-3 3')],
 ['presentation','Present findings',slide+check],['report','Create report',file+p('M7 18v-4M11 18v-7M15 18v-5')],['brief','Prepare brief',file+p('M7 10h8M7 14h8M7 18h3')]
]) add(id,label,'Native work formats',shape);
await mkdir(portable,{recursive:true});
await mkdir(path.join(root,'assets/icons'),{recursive:true});
for(const [id,entry] of Object.entries(icons)) await writeFile(path.join(portable,id+'.svg'),entry.svg+'\n');
const json=JSON.stringify(icons,null,2)+'\n';
await writeFile(path.join(portable,'manifest.json'),json);
const runtimePath=path.join(root,'assets/icons/task-icons.json');
if(checkOnly){
  if(await readFile(runtimePath,'utf8').catch(()=>null)!==json){console.error(`${runtimePath} is out of date; run node scripts/build-task-icons.mjs`);process.exitCode=1;}
}else await writeFile(runtimePath,json);
await writeFile(path.join(portable,'README.md'),`# Marginalia portable task icons\n\n${Object.keys(icons).length} original outline SVGs, grouped by task in manifest.json. Each uses a 24×24 viewBox, currentColor and a 1.75px stroke. No fonts, remote assets or runtime dependencies. Inline the SVG to inherit text color; standalone images use the browser's default color. Decorative icons should have aria-hidden; icon-only buttons need an accessible action label.\n\nOpen index.html for a searchable light/dark catalogue. Rebuild with node marginalia/scripts/build-task-icons.mjs from the workspace root. The generator also writes Marginalia's bundled assets/icons/task-icons.json so the same icons work offline in the timeline.\n`);
const cards=Object.entries(icons).map(([id,e])=>`<article data-search="${id} ${e.label.toLowerCase()} ${e.group.toLowerCase()}">${e.svg}<strong>${e.label}</strong><a href="${id}.svg" download>${id}.svg</a><small>${e.group}</small></article>`).join('');
await writeFile(path.join(portable,'index.html'),`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Marginalia task icons</title><style>:root{color-scheme:light dark}body{max-width:1100px;margin:32px auto;padding:0 20px;font:15px/1.5 system-ui;background:Canvas;color:CanvasText}header{display:flex;align-items:center;flex-wrap:wrap;gap:16px}h1{flex:1}input,button{font:inherit;padding:8px 12px;border:1px solid GrayText;border-radius:6px;background:Canvas;color:CanvasText}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(165px,1fr));gap:12px}article{display:flex;flex-direction:column;gap:6px;padding:18px;border:1px solid color-mix(in srgb,CanvasText 15%,Canvas);border-radius:8px}article[hidden]{display:none}svg{width:28px;height:28px;margin-bottom:6px}a{color:inherit;font-size:12px}small{opacity:.7}p{opacity:.7}</style><header><h1>Marginalia task icons</h1><button id="theme">Switch theme</button></header><p>${Object.keys(icons).length} portable SVGs. Click a filename to download.</p><input id="search" type="search" aria-label="Find an icon" placeholder="Find a task or format…"><p id="count" role="status" aria-live="polite">${Object.keys(icons).length} icons</p><main>${cards}</main><script>const cards=[...document.querySelectorAll('article')];document.querySelector('#search').oninput=e=>{let count=0;for(const card of cards){card.hidden=!card.dataset.search.includes(e.target.value.toLowerCase());if(!card.hidden)count++}document.querySelector('#count').textContent=count+' icons'};document.querySelector('#theme').onclick=()=>{const style=document.documentElement.style;style.colorScheme=style.colorScheme==='light'?'dark':'light'};</script></html>`);
console.log(`Wrote ${Object.keys(icons).length} portable icons to ${portable}`);
