import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import esbuild from 'esbuild';

const dir = await mkdtemp(path.join(tmpdir(), 'corpus-run-'));
const fixtureKey = '__marginaliaCorpusRunTest';
const stubs = {
  obsidian: 'export class Notice {}',
  electron: 'export const shell = {};',
  '../agent/agentPaths': `export const resolveAgentPaths = () => ({vaultPath:${JSON.stringify(dir)},pluginDir:${JSON.stringify(dir)},sessionDir:${JSON.stringify(dir)}});`,
  '../agent/multiModelOrchestrator': `export const runFanOut = (...a) => globalThis.${fixtureKey}.run(...a);`,
  '../agent/teamRuntime': 'export const agentTeamRunOptions = async () => ({});',
  '../agent/team': "export const agentTeamRunKey = () => '';",
  '../agent/runDatabase': `export const openRunDatabase = async () => globalThis.${fixtureKey}.db;`,
  '../previewView': `export const openMarginaliaPreview = async (_app, result) => { globalThis.${fixtureKey}.result = {...result,markdown:result.markdown ?? result.html}; };`,
  '../services/modelCapabilities': `export const supportsImageInput = async () => globalThis.${fixtureKey}.visionSupport ?? true;`,
  '../services/summaryVisuals': `export const extractSummaryVisuals = async (options) => globalThis.${fixtureKey}.visualResults?.[options.sourcePath] ?? {assets:[],structuredEvidence:[],gaps:[],totalVisuals:0};`,
  '../services/summaryReport': `export const saveSummaryReport = async (options) => { globalThis.${fixtureKey}.savedReport=options; return {path:'/saved/report.'+options.format,html:JSON.stringify(options.result),markdown:JSON.stringify(options.result)}; };`,
  './skillReport': `export const openSkillReport = async (_app,spec) => { globalThis.${fixtureKey}.planPreview=spec; };`,
  '../services/summaryForum': `
    export const planSummaryCoordination = (metrics,overrides={}) => { const thresholds={documentCount:12,documentChars:48000,chunkCount:16,...overrides}; return {...metrics,thresholds,reasons:['threshold plan'],mode:metrics.documentCount>thresholds.documentCount||metrics.largestDocumentChars>thresholds.documentChars||metrics.chunkCount>thresholds.chunkCount?'forum':'direct'}; };
    export class SummaryForum { static async open(){const state=globalThis.${fixtureKey};state.forumEvents=[];let id=0; const event=async(kind,...args)=>{state.forumEvents.push({kind,args});return 'post-'+id++;};return {file:'/forum.sqlite',topic:'summary-topic',planPost:'plan-post',assign:(...a)=>event('assign',...a),complete:(...a)=>event('result',...a),fail:(...a)=>event('fail',...a),review:(...a)=>event('review',...a),challenge:(...a)=>event('challenge',...a),finish:(...a)=>event('finish',...a),hypothesis:(...a)=>event('hypothesis',...a),evidence:(...a)=>event('evidence',...a),judgment:(...a)=>event('judgment',...a)};} }
  `,
  '../services/docxToolsRunner': 'export const runDocToolsForPlugin = async () => { throw Error("corrupt document"); };',
  './confirmModal': `export const confirmBeforeRun = async () => globalThis.${fixtureKey}.confirm;`,
  './validate': `export const requirePrimaryModel = () => ({provider:globalThis.${fixtureKey}.provider ?? {id:"test",baseUrl:"https://provider.invalid",apiType:"openai-responses"}, model:"test-model"});`,
};
await esbuild.build({
  entryPoints: [path.resolve('src/skills/summarizeCorpus.ts')], outfile: path.join(dir, 'run.cjs'), bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent',
  plugins: [{name:'run-fixture',setup(build) {
    build.onResolve({filter:/.*/}, (args) => stubs[args.path] ? {path:args.path,namespace:'fixture'} : null);
    build.onLoad({filter:/.*/,namespace:'fixture'}, (args) => ({contents:stubs[args.path],loader:'js'}));
  }}],
});
const {runSummarizeCorpus} = createRequire(import.meta.url)(path.join(dir,'run.cjs'));
test.after(async () => { delete globalThis[fixtureKey]; await rm(dir,{recursive:true,force:true}); });
const synthesis = {answer:'A sourced overview (report.md)',themes:['finding'],agreements:[],contradictions:[],gaps:[]};
function setup(respond) {
  const state = {calls:[],closed:0,statuses:[],taskStatuses:[],confirm:true,result:null};
  state.db = {close(){state.closed++;},startOrResumeRun(_kind,target){state.target=target;return {runId:'run',isResume:false,doneTasks:new Map()};},markRunStatus(_id,status){state.statuses.push(status);},recordTask(_run,id,status){state.taskStatuses.push({id,status});},recordCitationCheck(){}};
  state.run = async (tasks,options) => {
    state.calls.push(tasks);
    const isPlan=tasks[0].id.startsWith('corpus-plan');
    const isReview=tasks[0].id.startsWith('forum-review');
    const isCross=tasks[0].id.startsWith('cross-source');
    const isResearch=tasks[0].id.startsWith('research-');
    const reply = isPlan ? state.planReply ?? {} : isReview ? state.reviewReply ?? {} : isCross ? (state.crossReply ? await state.crossReply(tasks,state) : {}) : isResearch ? (state.researchReply ? await state.researchReply(tasks,state) : {}) : await respond(tasks,options,state);
    const researchDefault = (id) => id.startsWith('research-discover') ? {hypotheses:[]} : id.startsWith('research-judge') ? {judgments:[]} : {supports:[],contradicts:[]};
    return {outcomes:tasks.map((task) => ({id:task.id,ok:true,text:JSON.stringify(isPlan ? {description:'Mixed selected sources',approach:['Read sources independently'],cautions:[],requiresTeam:false} : isReview ? {concerns:[],gaps:[]} : isCross ? {conflicts:[],dissents:[],shared_origin:[]} : isResearch ? researchDefault(task.id) : task.id.includes('reduce') ? synthesis : {relevant:true,excerpts:['finding'],stance:'A finding'})})),quotaExhausted:false,cleanup(){},persist(){return '/saved';},...reply};
  };
  globalThis[fixtureKey]=state;
  return state;
}
const plugin={settings:{agentRuntime:{},vaultOnlyTempFiles:true}};
const options={filePaths:[],sourceTexts:[{id:'remote-1',label:'report.md',text:'A finding in this report.',url:'https://drive.google.com/file/d/1'}]};

test('runner covers a long local document and remote document and emits clickable sources',async () => {
  const local=path.join(dir,'long.txt');await writeFile(local,'finding '.repeat(20000));
  const state=setup(async()=>({}));
  await runSummarizeCorpus({},plugin,'','',{...options,filePaths:[local]});
  const sources=state.calls.find(tasks=>tasks[0].id.includes('#chunk-'));
  assert.ok(sources.length>2);
  assert.ok(sources.every((t)=>t.prompt.length<15000));
  assert.match(state.result.markdown,/https:\/\/drive.google.com/);
  assert.equal(state.statuses.at(-1),'completed');assert.equal(state.closed,1);
});
test('runner excludes fabricated quotes from synthesis and reports incomplete coverage',async()=>{
  const state=setup(async(tasks)=> tasks[0].id.includes('reduce') ? {} : {outcomes:[{id:tasks[0].id,ok:true,text:JSON.stringify({relevant:true,excerpts:['fabricated quote'],stance:'Fake'})}]});
  await runSummarizeCorpus({},plugin,'','',options);
  assert.equal(state.calls.length,2);assert.equal(state.statuses.at(-1),'failed');assert.match(state.result.markdown,/no relevant verified evidence/);assert.equal(state.closed,1);
});
test('runner labels source extraction failures incomplete',async()=>{
  const state=setup(async()=>({}));
  await runSummarizeCorpus({},plugin,'','',{...options,filePaths:[path.join(dir,'missing.pdf')]});
  assert.match(state.result.markdown,/incomplete/);assert.match(state.result.markdown,/corrupt document/);assert.equal(state.statuses.at(-1),'failed');
});
test('runner preserves failed Drive selection details when no document is readable',async()=>{
  const state=setup(async()=>({}));
  await runSummarizeCorpus({},plugin,'','',{filePaths:[],sourceFailures:[{label:'Drive folder',reason:'Permission denied'}]});
  assert.equal(state.calls.length,0);assert.match(state.result.markdown,/Permission denied/);assert.equal(state.closed,1);
});
test('runner clearly pauses on final synthesis quota exhaustion',async()=>{
  const state=setup(async(tasks)=>tasks[0].id.includes('reduce') ? {quotaExhausted:true} : {});
  await runSummarizeCorpus({},plugin,'','',options);
  assert.equal(state.statuses.at(-1),'paused_quota');assert.match(state.result.markdown,/Paused — quota reached during synthesis/);
});
test('runner clearly cancels during final synthesis and always closes database',async()=>{
  let handle;const state=setup(async(tasks)=>{if(tasks[0].id.includes('reduce'))handle.cancel();return {};});
  await runSummarizeCorpus({},plugin,'','',{...options,onHandle(value){handle=value;}});
  assert.equal(state.statuses.at(-1),'cancelled');assert.match(state.result.markdown,/Cancelled during synthesis/);assert.equal(state.closed,1);
});
test('runner decline makes no model calls and closes database',async()=>{
  const state=setup(async()=>({}));state.confirm=false;
  await runSummarizeCorpus({},plugin,'','',options);
  assert.equal(state.calls.length,0);assert.equal(state.closed,1);
});
test('runner hashes actual reduce evidence so improved map results cannot reuse stale synthesis',async()=>{
  const first=setup(async()=>({}));await runSummarizeCorpus({},plugin,'','',options);
  const second=setup(async(tasks)=>tasks[0].id.includes('reduce')?{}:{outcomes:[{id:tasks[0].id,ok:true,text:JSON.stringify({relevant:true,excerpts:['this report'],stance:'Different'})}]});
  await runSummarizeCorpus({},plugin,'','',options);
  assert.notEqual(first.calls.find(tasks=>tasks[0].id.startsWith('reduce-final'))[0].id,second.calls.find(tasks=>tasks[0].id.startsWith('reduce-final'))[0].id);
});

test('runner bounds hierarchical reduction and refuses empty intermediate JSON',async()=>{
  const quote='x'.repeat(500);
  const sources=Array.from({length:20},(_,i)=>({id:`large-${i}`,label:`source-${i}`,text:quote}));
  const state=setup(async(tasks)=> {
    if(tasks[0].id.includes('reduce')) return {outcomes:tasks.map((task)=>({id:task.id,ok:true,text:'{}'}))};
    return {outcomes:tasks.map((task)=>({id:task.id,ok:true,text:JSON.stringify({relevant:true,excerpts:Array(8).fill(quote),stance:'Finding'})}))};
  });
  await runSummarizeCorpus({},plugin,'','',{filePaths:[],sourceTexts:sources});
  const reductions=state.calls.find(tasks=>tasks[0].id.startsWith('reduce-'));
  assert.ok(reductions.length>1);
  assert.ok(reductions.every((task)=>task.prompt.length<26000));
  assert.equal(state.statuses.at(-1),'failed');
  assert.match(state.result.markdown,/No final summary was generated without evidence/);
});

test('runner closes database when orchestration throws',async()=>{
  const state=setup(async()=>{throw Error('provider crashed');});
  await assert.rejects(runSummarizeCorpus({},plugin,'','',options),/provider crashed/);
  assert.equal(state.closed,1);
});

test('runner changes checkpoint identity when provider endpoint changes',async()=>{
  const first=setup(async()=>({}));
  first.provider={id:'same',baseUrl:'https://first.invalid',apiType:'openai-responses'};
  await runSummarizeCorpus({},plugin,'','',options);
  const second=setup(async()=>({}));
  second.provider={id:'same',baseUrl:'https://second.invalid',apiType:'openai-responses'};
  await runSummarizeCorpus({},plugin,'','',options);
  assert.notEqual(first.target,second.target);
});

test('runner reads selected CSV source text without a document conversion',async()=>{
  const local=path.join(dir,'data.csv');await writeFile(local,'Item,Result\nfinding,20\n');
  const state=setup(async()=>({}));
  await runSummarizeCorpus({},plugin,'','',{filePaths:[local]});
  assert.match(state.calls.find(tasks=>tasks[0].id.includes('#chunk-'))[0].prompt,/Item,Result/);
  assert.equal(state.statuses.at(-1),'completed');
});

test('assesses corpus first, opens a reading-plan preview and saves an HTML report',async()=>{
  const state=setup(async()=>({}));
  await runSummarizeCorpus({},plugin,'','',options);
  assert.match(state.calls[0][0].id,/^corpus-plan/);
  assert.match(state.planPreview.title,/reading plan/);
  assert.match(state.savedReport.planMarkdown,/Mixed selected sources/);
  assert.equal(state.savedReport.format,'html');
  assert.equal(state.result.kind,'html');
  assert.equal(state.result.absolutePath,'/saved/report.html');
});
test('large corpus uses forum assignments and two independent review roles',async()=>{
  const state=setup(async()=>({}));
  const sources=Array.from({length:13},(_,i)=>({id:`doc-${i}`,label:`doc-${i}.txt`,text:'finding'}));
  await runSummarizeCorpus({},plugin,'','',{filePaths:[],sourceTexts:sources});
  assert.ok(state.forumEvents.some(e=>e.kind==='assign'));
  assert.ok(state.forumEvents.some(e=>e.kind==='review'));
  assert.ok(state.forumEvents.some(e=>e.kind==='finish'));
  const reviews=state.calls.find(tasks=>tasks[0].id.startsWith('forum-review'));
  assert.equal(reviews.length,2);
  assert.match(state.savedReport.result.statusLine,/forum team/);
});
test('semantic assessment can escalate a small complex corpus into forum review',async()=>{
  const state=setup(async()=>({}));
  state.planReply={outcomes:[{id:'plan',ok:true,text:JSON.stringify({description:'Conflicting mixed sources',approach:['Compare conflicting definitions'],cautions:['Visual evidence uncertain'],requiresTeam:true})}]};
  await runSummarizeCorpus({},plugin,'','',options);
  assert.ok(state.forumEvents.some(e=>e.kind==='assign'));
  assert.match(state.savedReport.planMarkdown,/Compare conflicting definitions/);
});
test('standalone image uses a real attachment path and keeps visual interpretation separate from quotes',async()=>{
  const image=path.join(dir,'chart.png');await writeFile(image,'image fixture');
  const state=setup(async(tasks)=>({outcomes:tasks.map(task=>({id:task.id,ok:true,text:JSON.stringify(task.id.includes('#visual-')?{observations:['The chart labels two categories.'],limitations:['The units are unreadable.']}:synthesis)}))}));
  state.visualResults={[image]:{assets:[{path:image,sourcePath:image,sourceLabel:image,mimeType:'image/png',locator:'image',sha256:'snapshot-hash'}],structuredEvidence:[],gaps:[],totalVisuals:1}};
  await runSummarizeCorpus({},plugin,'','',{filePaths:[image]});
  const visualTask=state.calls.find(tasks=>tasks[0].id.includes('#visual-'))[0];
  assert.deepEqual(visualTask.attachmentPaths,[image]);
  assert.match(state.savedReport.result.fullAnalysis,/not a verified quotation/);
  assert.match(state.savedReport.result.caveat,/units are unreadable/);
  assert.equal(state.savedReport.result.citations.length,0);
});
test('text-only model reports visual coverage gaps instead of pretending it saw the image',async()=>{
  const image=path.join(dir,'unsupported-model.png');
  const state=setup(async()=>({}));state.visionSupport=false;
  state.visualResults={[image]:{assets:[{path:image,locator:'image',sha256:'hash'}],structuredEvidence:[],gaps:[],totalVisuals:1}};
  await runSummarizeCorpus({},plugin,'','',{filePaths:[image]});
  assert.equal(state.calls.length,0);
  assert.match(state.result.markdown,/does not support image input/);
  assert.equal(state.statuses.at(-1),'failed');
});
test('invalid visual output is excluded and marked retryable',async()=>{
  const image=path.join(dir,'bad-image.png');
  const state=setup(async(tasks)=>({outcomes:tasks.map(task=>({id:task.id,ok:true,text:'{"observations":["invented structure"]}'}))}));
  state.visualResults={[image]:{assets:[{path:image,locator:'image',sha256:'hash'}],structuredEvidence:[],gaps:[],totalVisuals:1}};
  await runSummarizeCorpus({},plugin,'','',{filePaths:[image]});
  assert.equal(state.statuses.at(-1),'failed');
  assert.ok(state.taskStatuses.some(t=>t.id.includes('#visual-')&&t.status==='failed'));
  assert.match(state.result.markdown,/visual interpretation failed/);
});
test('review concerns remain open challenges and appear in the saved report',async()=>{
  const state=setup(async()=>({}));
  state.reviewReply={outcomes:[{id:'forum-review-evidence',ok:true,text:JSON.stringify({concerns:['report.md: check the missing date qualification'],gaps:[]})}]};
  await runSummarizeCorpus({},plugin,'','',{...options,coordinationThresholds:{documentCount:0}});
  assert.ok(state.forumEvents.some(e=>e.kind==='challenge'));
  assert.match(state.savedReport.result.fullAnalysis,/missing date qualification/);
  assert.match(state.savedReport.result.caveat,/concerns remain open/);
});

// Planted collection (test/fixtures/planted-corpus): the cross-source check runs whatever the size,
// keeps only conflicts whose quotes are in their sources, and its results reach the report and explorer.
const { plantedDocs, scoreComputed, scoreLive, scoreDiscovery } = await import('./fixtures/planted-corpus/score.mjs');
const { readdir: listDir, readFile: readText } = await import('node:fs/promises');
const plantedFiles = (await listDir(plantedDocs)).sort().map((name) => path.join(plantedDocs, name));
const keysIn = (prompt) => new Map([...prompt.matchAll(/File \[(S\d+)\]: ([^\n]+)/g)].map((m) => [path.basename(m[2]), m[1]]));
async function plantedRespond(tasks) {
  return { outcomes: tasks.map((task) => {
    if (task.id.includes('reduce')) {
      const k = keysIn(task.prompt);
      return { id: task.id, ok: true, text: JSON.stringify({ answer: 'Counts disagree (city-auditor-review-2026.md).', themes: [{ theme: 'Replacement counts', sources: [k.get('city-auditor-review-2026.md'), k.get('utility-annual-report-2025.md')] }, { theme: 'Customer service', sources: [k.get('customer-survey-2025.md'), 'S99'] }], agreements: [], contradictions: [], gaps: [] }) };
    }
    const doc = task.prompt.split('--- DOCUMENT ---\n')[1] ?? '';
    const excerpts = doc.split('\n').map((l) => l.trim()).filter((l) => l.length > 20).slice(0, 4).map((l) => l.slice(0, 480));
    return { id: task.id, ok: true, text: JSON.stringify({ relevant: true, excerpts, stance: 'Planted source' }) };
  }), quotaExhausted: false, cleanup() {}, persist() { return '/saved'; } };
}
async function plantedCross(tasks, state) {
  state.crossPrompts = tasks.map((t) => t.prompt);
  const k = keysIn(tasks[0].prompt);
  const text = JSON.stringify({
    conflicts: [
      { claim_a: 'Auditor counts 2,900', source_a: { source_id: k.get('city-auditor-review-2026.md'), quote: 'Contractor invoices show 2,900 lead service lines were replaced in calendar year 2025.' }, claim_b: 'Utility reports 4,200', source_b: { source_id: k.get('utility-annual-report-2025.md'), quote: 'In calendar year 2025 the utility replaced 4,200 lead service lines.' }, classification: 'direct_contradiction', why: 'Same year, same definition.', significance: 'high', confidence: 'high', resolution_needed: 'Report completed replacements only.' },
      { claim_a: '2023 count', source_a: { source_id: k.get('state-drinking-water-review.md'), quote: 'the utility replaced 1,100 lead service lines in 2023' }, claim_b: '2025 count', source_b: { source_id: k.get('utility-annual-report-2025.md'), quote: 'In calendar year 2025 the utility replaced 4,200 lead service lines.' }, classification: 'temporal_change', why: 'Different years.', significance: 'low', confidence: 'high', resolution_needed: '' },
      { claim_a: 'Invented', source_a: { source_id: k.get('valley-news-article.md'), quote: 'Valley News says 10,000 lines.' }, claim_b: 'x', source_b: { source_id: k.get('utility-annual-report-2025.md'), quote: 'In calendar year 2025' }, classification: 'direct_contradiction', why: 'invented', significance: 'high', confidence: 'high', resolution_needed: '' },
    ],
    dissents: [{ source_id: k.get('engineering-memo-corrosion.md'), position: 'Orthophosphate drove the drop', quote: 'Our analysis attributes most of the drop in lead levels to the orthophosphate dose increase in March 2024, not to line replacement.', majority_source_ids: [k.get('utility-annual-report-2025.md'), k.get('press-release-2026-01-15.md'), k.get('riverton-gazette-article.md')], why: 'Uses operating logs.' }],
    shared_origin: [{ source_ids: [k.get('riverton-gazette-article.md'), k.get('valley-news-article.md')], origin: 'January 15 press release', evidence: [{ source_id: k.get('riverton-gazette-article.md'), quote: 'according to a utility press release issued January 15' }, { source_id: k.get('valley-news-article.md'), quote: "The Riverton utility's January 15 press release says" }] }],
  });
  return { outcomes: tasks.map((task) => ({ id: task.id, ok: true, text })) };
}
function assertPlantedEvidence(state) {
  const evidence = state.savedReport.evidence;
  assert.ok(evidence, 'the report receives the evidence bundle');
  assert.equal(evidence.conflicts.length, 2);
  for (const r of scoreComputed(evidence.dependencies)) assert.ok(r.hit, `${r.id}: ${r.detail}`);
  for (const r of scoreLive(evidence)) assert.ok(r.hit, `${r.id}: ${r.detail}`);
  assert.ok(evidence.dependencies.some((d) => d.kind === 'shared_origin' && d.basis === 'inference'));
  const model = evidence.themes.find((t) => t.basis === 'model' && t.label === 'Replacement counts');
  assert.deepEqual(model.source_ids.map((s) => path.basename(s)).sort(), ['city-auditor-review-2026.md', 'utility-annual-report-2025.md']);
  assert.deepEqual(evidence.themes.find((t) => t.label === 'Customer service').source_ids.map((s) => path.basename(s)), ['customer-survey-2025.md']);
  assert.ok(evidence.themes.some((t) => t.basis === 'computed'));
  assert.match(state.savedReport.result.caveat, /2 disagreements and 1 lone dissents kept/);
  assert.match(state.savedReport.result.caveat, /1 proposed entries were dropped/);
  assert.deepEqual(state.savedReport.result.keyPoints, ['Replacement counts', 'Customer service']);
  const finalPrompt = state.calls.find((tasks) => tasks[0].id.startsWith('reduce-final'))[0].prompt;
  assert.match(finalPrompt, /Cross-source check\. Quotes were found/);
  assert.match(finalPrompt, /Not independent \(exact_copy, computed\)/);
  assert.match(state.crossPrompts[0], /are exact copies/);
  assert.match(state.crossPrompts[0], /are near copies/);
}

test('planted collection: small folder skips reviewers but still runs the cross-source check', async () => {
  const state = setup(plantedRespond); state.crossReply = plantedCross;
  await runSummarizeCorpus({}, plugin, '', '', { filePaths: plantedFiles });
  assert.equal(state.forumEvents, undefined, 'eleven files stay below the reviewer threshold, and a loop with no hypotheses opens no forum');
  assert.ok(state.calls.some((tasks) => tasks[0].id.startsWith('cross-source')));
  assertPlantedEvidence(state);
  assert.equal(state.statuses.at(-1), 'completed');
});

test('planted collection: forced reviewers and the cross-source check both run', async () => {
  const state = setup(plantedRespond); state.crossReply = plantedCross;
  await runSummarizeCorpus({}, plugin, '', '', { filePaths: plantedFiles, coordinationThresholds: { documentCount: 0 } });
  assert.ok(state.calls.some((tasks) => tasks[0].id.startsWith('forum-review')));
  assert.ok(state.forumEvents.some((e) => e.kind === 'assign' && String(e.args[0]) === 'cross-source checker'));
  assertPlantedEvidence(state);
});

test('a failed cross-source check marks the summary incomplete', async () => {
  const state = setup(plantedRespond); state.crossReply = async (tasks) => ({ outcomes: tasks.map((task) => ({ id: task.id, ok: true, text: 'not json' })) });
  await runSummarizeCorpus({}, plugin, '', '', { filePaths: plantedFiles });
  assert.equal(state.statuses.at(-1), 'failed');
  assert.match(state.savedReport.result.caveat, /cross-source batches failed/);
  assert.ok(state.taskStatuses.some((t) => t.id.startsWith('cross-source') && t.status === 'failed'));
});

test('one relevant source means nothing to compare, and no cross-source call', async () => {
  const state = setup(async () => ({}));
  await runSummarizeCorpus({}, plugin, '', '', options);
  assert.ok(!state.calls.some((tasks) => tasks[0].id.startsWith('cross-source')));
  assert.match(state.savedReport.result.caveat, /fewer than two sources supplied verified text evidence/);
  assert.equal(state.statuses.at(-1), 'completed');
});

// The research loop on the planted collection: the sampling table's Riverbend row is in no
// first-reading excerpt, so finding it is a new finding, and the forum keeps how it emerged.
async function plantedResearch(tasks, state) {
  const task = tasks[0];
  (state.researchPrompts ??= []).push(task.prompt);
  const k = keysIn(task.prompt);
  let reply;
  if (task.id.startsWith('research-discover')) reply = { hypotheses: [
    { statement: 'Lead did not fall in every neighborhood; Riverbend may have risen.', prompted_by: [{ source_id: k.get('press-release-2026-01-15.md'), quote: 'focusing on the Northside and Riverbend neighborhoods' }, { source_id: 'S1', quote: 'words that are in no source' }], search_terms: ['Riverbend', 'p90_ppb_2025', 'neighborhood'] },
    { statement: 'Lead fell where no lines were replaced.', prompted_by: [], search_terms: ['Northside', 'lines_replaced_2025'] },
  ] };
  else if (task.id.startsWith('research-investigate-H1')) reply = { supports: [{ source_id: k.get('lead-samples-2025.csv'), quote: 'Riverbend,0,9,15,58', why: 'Riverbend went from 9 to 15 ppb.' }, { source_id: k.get('lead-samples-2025.csv'), quote: 'Riverbend,0,9,40,58', why: 'invented' }], contradicts: [] };
  else if (task.id.startsWith('research-investigate-H2')) reply = { supports: [{ source_id: k.get('lead-samples-2025.csv'), quote: 'Northside,0,13,6,64', why: 'No lines replaced, lead fell from 13 to 6.' }], contradicts: [] };
  else reply = { judgments: [{ hypothesis: 'H1', verdict: 'supported', reason: 'The sampling table shows Riverbend rose from 9 to 15 ppb.', continue: false }, { hypothesis: 'H2', verdict: 'supported', reason: 'Northside fell with no replacements.', continue: true }, { hypothesis: 'H9', verdict: 'supported', reason: 'unknown' }] };
  return { outcomes: [{ id: task.id, ok: true, text: JSON.stringify(reply) }] };
}

test('planted collection: the research loop finds what the first reading missed and shows how', async () => {
  const state = setup(plantedRespond); state.crossReply = plantedCross; state.researchReply = plantedResearch;
  await runSummarizeCorpus({}, plugin, '', '', { filePaths: plantedFiles });
  const ids = state.calls.map((tasks) => tasks[0].id).filter((id) => id.startsWith('research-'));
  assert.deepEqual(ids.map((id) => id.replace(/-[0-9a-f]+$/, '')), ['research-discover', 'research-investigate-H1', 'research-investigate-H2', 'research-judge']);
  assert.doesNotMatch(state.researchPrompts[0], /Riverbend,0,9,15/, 'the first reading did not contain the Riverbend row');
  assert.match(state.researchPrompts[1], /Riverbend,0,9,15,58/, 'code searched the full table');

  // The forum records each step, linked to its hypothesis.
  const ev = state.forumEvents;
  const hyps = ev.filter((e) => e.kind === 'hypothesis');
  assert.equal(hyps.length, 2);
  assert.match(hyps[0].args[1], /Prompted by:\n- .*press-release-2026-01-15\.md: "focusing on the Northside and Riverbend neighborhoods"/);
  assert.doesNotMatch(hyps[0].args[1], /words that are in no source/, 'an ungrounded prompt quote is dropped');
  const evidence = ev.filter((e) => e.kind === 'evidence');
  assert.equal(evidence.length, 2, 'the invented quote is dropped');
  const hypId = (n) => `post-${ev.indexOf(hyps[n])}`;
  assert.deepEqual(evidence.map((e) => [e.args[0], e.args[1]]), [[hypId(0), 'supports'], [hypId(1), 'supports']]);
  assert.match(evidence[0].args[2], /not in the first reading/);
  const judgments = ev.filter((e) => e.kind === 'judgment');
  assert.deepEqual(judgments.map((e) => e.args[0]), [hypId(0), hypId(1)]);
  assert.match(judgments[0].args[1], /H1 supported, stop here/);
  assert.match(judgments[1].args[1], /worth investigating further/);

  // Scored against planted.json from the forum record alone.
  const research = {
    hypotheses: hyps.map((e, i) => ({ id: `H${i + 1}`, statement: e.args[0] })),
    investigations: hyps.map((h, i) => ({ hypothesisId: `H${i + 1}`, supports: evidence.filter((e) => e.args[0] === hypId(i) && e.args[1] === 'supports').map((e) => ({ source_id: e.args[4][0], quote: e.args[3].split('\n')[0].replace(/^"|"$/g, ''), isNew: /not in the first reading/.test(e.args[2]) })), contradicts: [] })),
    judgments: judgments.map((e, i) => ({ hypothesisId: `H${i + 1}`, verdict: /supported/.test(e.args[1]) ? 'supported' : 'unresolved' })),
  };
  for (const r of scoreDiscovery(research)) assert.ok(r.hit, `${r.id}: ${r.detail}`);

  // The report says what is new and how it emerged; the explorer gets the hypotheses.
  const report = state.savedReport.result;
  assert.match(report.fullAnalysis, /### New findings and how they emerged/);
  assert.match(report.fullAnalysis, /\*\*H1 \(new finding\): Lead did not fall in every neighborhood/);
  assert.match(report.fullAnalysis, /Searched the full sources for: Riverbend, p90_ppb_2025, neighborhood/);
  assert.match(report.fullAnalysis, /Supports: S\d+ "Riverbend,0,9,15,58" \(not in the first reading\)/);
  assert.match(report.fullAnalysis, /Forum record: hypothesis post-\d+/);
  assert.match(report.caveat, /Research loop: 2 hypotheses .* 2 produced a new finding/);
  assert.match(report.caveat, /judge recommends investigating further/);
  const h = state.savedReport.evidence.hypotheses;
  assert.deepEqual(h.items.map((x) => x.id), ['H1', 'H2']);
  assert.deepEqual(h.ratings.filter((r) => r.evidence_id === 'H1-E1').map((r) => r.rating), ['C', 'NA']);
  const finalPrompt = state.calls.find((tasks) => tasks[0].id.startsWith('reduce-final'))[0].prompt;
  assert.match(finalPrompt, /Research loop: hypotheses the first reading did not establish/);
  assert.equal(state.statuses.at(-1), 'completed');
});

test('a failed research step marks the summary incomplete', async () => {
  const state = setup(plantedRespond); state.crossReply = plantedCross;
  state.researchReply = async (tasks) => ({ outcomes: [{ id: tasks[0].id, ok: true, text: 'not json' }] });
  await runSummarizeCorpus({}, plugin, '', '', { filePaths: plantedFiles });
  assert.equal(state.statuses.at(-1), 'failed');
  assert.match(state.savedReport.result.caveat, /1 research-loop step failed/);
});
