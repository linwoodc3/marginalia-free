// Live-model evaluation of the summary's cross-source check on the planted
// collection (test/fixtures/planted-corpus). Runs the same prompt builder and
// the same grounded parser the summary uses, several times, against any
// OpenAI-compatible chat endpoint, and applies the pass marks fixed in
// planted.json before any run. One run proves nothing about reliability;
// the hit rate over runs is the result.
//
//   MARGINALIA_EVAL_BASE_URL=https://host/v1 MARGINALIA_EVAL_MODEL=model-id \
//   [MARGINALIA_EVAL_API_KEY=...] [MARGINALIA_EVAL_RUNS=5] node scripts/eval-planted-corpus.mjs [results.json]
//
// Token use:
//   --dry-run          build the prompt, save it, print its size; no model calls.
//   --rescore          score the saved replies again (after a parser or scorer
//                      change); no model calls. Needs the same address and model.
//   Replies are saved under <results folder>/planted-replies/<key>/, keyed by
//   prompt, model, address and reply cap, so a rerun resumes instead of paying
//   again. MARGINALIA_EVAL_TAG=name starts a fresh set of samples.
//   MARGINALIA_EVAL_STOP_EARLY=0 keeps calling after an item can no longer pass
//   (on by default). MARGINALIA_EVAL_MAX_TOKENS caps each reply.
//
// Scope: each short planted document is given whole as its excerpts, so this
// measures detection and classification, not the map step's excerpt choice.
// Exit codes: 0 every item passed, 1 some item failed, 2 not configured.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import { planted, plantedDocs, judgeRuns, scoreComputed, scoreLive } from '../test/fixtures/planted-corpus/score.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const rescore = args.includes('--rescore');
const outArg = args.find((a) => !a.startsWith('--'));
const baseUrl = process.env.MARGINALIA_EVAL_BASE_URL?.replace(/\/+$/, '');
const model = process.env.MARGINALIA_EVAL_MODEL;
const runs = Number(process.env.MARGINALIA_EVAL_RUNS ?? planted.live.runs);
const maxTokens = process.env.MARGINALIA_EVAL_MAX_TOKENS ? Number(process.env.MARGINALIA_EVAL_MAX_TOKENS) : undefined;
const stopEarly = process.env.MARGINALIA_EVAL_STOP_EARLY !== '0';
if (!dryRun && (!baseUrl || !model)) {
  console.error('Set MARGINALIA_EVAL_BASE_URL (an OpenAI-compatible /v1 address) and MARGINALIA_EVAL_MODEL. MARGINALIA_EVAL_API_KEY is optional.');
  process.exit(2);
}
if (!Number.isInteger(runs) || runs < 1) { console.error('MARGINALIA_EVAL_RUNS must be a positive whole number.'); process.exit(2); }
if (maxTokens !== undefined && (!Number.isInteger(maxTokens) || maxTokens < 1)) { console.error('MARGINALIA_EVAL_MAX_TOKENS must be a positive whole number.'); process.exit(2); }
const out = outArg ?? path.join(root, 'test-results', `planted-eval-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);

const dir = await mkdtemp(path.join(tmpdir(), 'planted-eval-'));
let ev;
try {
  await esbuild.build({
    stdin: { contents: "export * from './src/evidence/crossSource'; export * from './src/evidence/sourceAnalysis';", resolveDir: root, loader: 'ts' },
    outfile: path.join(dir, 'evidence.cjs'), bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent',
  });
  ev = createRequire(import.meta.url)(path.join(dir, 'evidence.cjs'));
} finally { await rm(dir, { recursive: true, force: true }).catch(() => {}); }

const docs = await Promise.all((await readdir(plantedDocs)).sort().map(async (name) => ({ id: name, text: await readFile(path.join(plantedDocs, name), 'utf8') })));
const text = new Map(docs.map((d) => [d.id, d.text]));
const keyToLabel = new Map(docs.map((d, i) => [`S${i + 1}`, d.id]));
const key = new Map(docs.map((d, i) => [d.id, `S${i + 1}`]));
const copies = ev.findDuplicateSources(docs);
const copyNotes = copies.map((d) => `${d.source_ids.map((id) => key.get(id)).join(' and ')} are ${d.kind === 'exact_copy' ? 'exact copies' : `near copies (${Math.round((d.similarity ?? 0) * 100)}% overlap)`}`);
const blocks = docs.map((d) => ev.crossSourceBlock({ key: key.get(d.id), label: d.id, excerpts: d.text.split('\n').map((l) => l.trim()).filter((l) => l.length > 20).map((l) => l.slice(0, 500)) }));
const prompt = ev.buildCrossSourcePrompt(planted.question, blocks, copyNotes);

if (dryRun) {
  const promptFile = path.join(path.dirname(out), 'planted-prompt.txt');
  await mkdir(path.dirname(promptFile), { recursive: true });
  await writeFile(promptFile, prompt);
  console.log(`Dry run: ${docs.length} documents, ${prompt.length} characters, about ${Math.ceil(prompt.length / 4)} prompt tokens per run (characters / 4; the model's tokenizer decides the real count).`);
  console.log(`${runs} runs send about ${Math.ceil(prompt.length / 4) * runs} prompt tokens plus replies. Prompt saved: ${promptFile}`);
  process.exit(0);
}

const cacheKey = createHash('sha256').update(JSON.stringify([prompt, model, baseUrl, maxTokens ?? null, process.env.MARGINALIA_EVAL_TAG ?? ''])).digest('hex').slice(0, 16);
const replyDir = path.join(path.dirname(out), 'planted-replies', cacheKey);
const replyFile = (i) => path.join(replyDir, `run-${i}.json`);
const exists = (f) => stat(f).then(() => true, () => false);

async function ask() {
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(process.env.MARGINALIA_EVAL_API_KEY ? { authorization: `Bearer ${process.env.MARGINALIA_EVAL_API_KEY}` } : {}) },
    body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }], ...(maxTokens ? { max_tokens: maxTokens } : {}) }),
    signal: AbortSignal.timeout(300_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
  const body = await response.json();
  const content = body?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') throw new Error('The reply had no message content.');
  return { content, usage: body.usage ?? null };
}

// A saved reply is reused; only a run with no saved reply calls the model.
// Failed calls are not saved, so a rerun retries them.
async function reply(i) {
  if (await exists(replyFile(i))) return { ...JSON.parse(await readFile(replyFile(i), 'utf8')), cached: true };
  if (rescore) throw new Error('no saved reply (rescore makes no model calls)');
  const fresh = await ask();
  await mkdir(replyDir, { recursive: true });
  await writeFile(replyFile(i), JSON.stringify({ model, at: new Date().toISOString(), ...fresh }, null, 2));
  return { ...fresh, cached: false };
}

// True once some item cannot reach its pass mark whatever the remaining runs return.
function cannotPass(scored) {
  const { hitsRequired, trapMisclassificationsAllowed } = planted.live;
  return planted.liveItems.some((item) => {
    const misses = scored.filter((r) => !r.find((s) => s.id === item.id)?.hit).length;
    return item.type === 'trap' ? misses > trapMisclassificationsAllowed : misses > runs - hitsRequired;
  });
}

const computed = scoreComputed(copies);
const live = [];
const failures = [];
const dropped = [];
const usage = { calls: 0, reused: 0, prompt_tokens: 0, completion_tokens: 0, cached_prompt_tokens: 0, reported: 0 };
let stoppedEarly = false;
for (let i = 1; i <= runs; i++) {
  try {
    const r = await reply(i);
    if (r.cached) usage.reused++;
    else {
      usage.calls++;
      if (r.usage) {
        usage.reported++;
        usage.prompt_tokens += r.usage.prompt_tokens ?? 0;
        usage.completion_tokens += r.usage.completion_tokens ?? 0;
        usage.cached_prompt_tokens += r.usage.prompt_tokens_details?.cached_tokens ?? 0;
      }
    }
    const parsed = ev.parseCrossSourceReply(r.content, keyToLabel, (label) => text.get(label));
    if (!parsed) throw new Error('The reply was not the requested JSON.');
    const merged = ev.mergeCrossSource([parsed]);
    live.push(scoreLive(merged));
    dropped.push(merged.dropped.length);
    console.log(`Run ${i}/${runs}${r.cached ? ' (saved reply)' : ''}: ${merged.conflicts.length} conflicts, ${merged.dissents.length} dissents, ${merged.dependencies.length} shared origins kept; ${merged.dropped.length} dropped.`);
  } catch (error) {
    failures.push(`Run ${i}: ${error.message}`);
    live.push(planted.liveItems.map((item) => ({ id: item.id, type: item.type, hit: false, detail: `run failed: ${error.message}` })));
    console.log(`Run ${i}/${runs} failed: ${error.message}`);
  }
  if (stopEarly && !rescore && i < runs && cannotPass(live)) {
    stoppedEarly = true;
    console.log(`Stopped after run ${i}: an item can no longer reach its pass mark, so the remaining ${runs - i} runs would not change the result. Set MARGINALIA_EVAL_STOP_EARLY=0 to run them anyway.`);
    break;
  }
}
const judged = judgeRuns(live);
const allPass = computed.every((c) => c.hit) && judged.every((j) => j.pass);
console.log('\nComputed checks (must pass every time):');
for (const c of computed) console.log(`  ${c.hit ? 'PASS' : 'FAIL'}  ${c.id} (${c.detail})`);
console.log(`\nLive items over ${live.length} runs (pass marks from planted.json: ${planted.live.hitsRequired}/${planted.live.runs} hits; traps fallen into at most ${planted.live.trapMisclassificationsAllowed} times):`);
for (const j of judged) console.log(`  ${j.pass ? 'PASS' : 'FAIL'}  ${j.id}: ${j.type === 'trap' ? `avoided in ${j.hits}/${j.runs}` : `found in ${j.hits}/${j.runs}`}${j.runs < j.expectedRuns ? ` (fewer than the ${j.expectedRuns} runs the pass mark needs)` : ''}`);
console.log(`\nModel calls: ${usage.calls} new, ${usage.reused} saved replies reused.${usage.reported ? ` Tokens reported for new calls: ${usage.prompt_tokens} prompt (${usage.cached_prompt_tokens} served from the provider's cache), ${usage.completion_tokens} reply.` : usage.calls ? ' The endpoint reported no token counts.' : ''}`);
await mkdir(path.dirname(out), { recursive: true });
await writeFile(out, JSON.stringify({ model, baseUrl, runs, runsScored: live.length, stoppedEarly, rescore, at: new Date().toISOString(), computed, judged, failures, droppedPerRun: dropped, usage, replyDir, passMarks: planted.live, outOfScope: planted.outOfScope }, null, 2));
console.log(`\n${allPass ? 'All items passed.' : 'Some items failed.'} Results: ${out}`);
process.exit(allPass ? 0 : 1);
