import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

// Built-in scholarly, legal and archive search: shapes recorded from the live APIs on 2026-12-03.
const bundlePath = path.resolve('.scholarlySearch.test.cjs');
await esbuild.build({ entryPoints: ['src/agent/scholarlySearch.ts'], bundle: true, platform: 'node', format: 'cjs', target: 'node20', outfile: bundlePath, logLevel: 'silent' });
const m = createRequire(import.meta.url)(bundlePath);
const dir = await mkdtemp(path.join(tmpdir(), 'marginalia-scholar-'));
test.after(async () => { await rm(bundlePath, { force: true }); await rm(dir, { recursive: true, force: true }); });

const DOI = '10.1093/sleep/zsz306';
const ARXIV_XML = `<?xml version='1.0' encoding='UTF-8'?><feed xmlns:opensearch="http://a9.com/-/spec/opensearch/1.1/" xmlns:arxiv="http://arxiv.org/schemas/atom" xmlns="http://www.w3.org/2005/Atom"><opensearch:totalResults>1</opensearch:totalResults>
<entry><id>http://arxiv.org/abs/1908.11463v2</id><title>Sleep Staging from Electrocardiography and Respiration with Deep Learning</title>
<link href="https://arxiv.org/abs/1908.11463v2" rel="alternate" type="text/html"/><link href="https://arxiv.org/pdf/1908.11463v2" rel="related" type="application/pdf" title="pdf"/>
<summary>Study Objective: Sleep is reflected &amp; more.</summary><published>2019-08-29T22:06:00Z</published><arxiv:doi>${DOI}</arxiv:doi>
<author><name>Haoqi Sun</name></author><author><name>Wolfgang Ganglberger</name></author></entry></feed>`;

function fakeFetch(routes) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push(String(url));
    for (const [match, reply] of routes) {
      if (String(url).includes(match)) {
        const r = typeof reply === 'function' ? reply(String(url), init) : reply;
        if (r instanceof Response) return r;
        if (typeof r === 'string') return new Response(r, { status: 200 });
        return new Response(JSON.stringify(r.body ?? r), { status: r.status ?? 200 });
      }
    }
    return new Response('{}', { status: 404 });
  };
  fn.calls = calls;
  return fn;
}

const OPENALEX = { meta: { count: 713498 }, results: [{ id: 'https://openalex.org/W1', doi: `https://doi.org/${DOI}`, display_name: 'Sleep staging from ECG', publication_year: 2020, type: 'article',
  authorships: [{ author: { display_name: 'Haoqi Sun' } }], primary_location: { source: { display_name: 'SLEEP' } }, open_access: { is_oa: true, oa_url: 'https://example.org/oa.pdf' }, cited_by_count: 120,
  abstract_inverted_index: { Sleep: [0], matters: [1] }, ids: { pmid: 'https://pubmed.ncbi.nlm.nih.gov/31784755' } }] };
const CROSSREF = { message: { 'total-results': 830905, items: [{ DOI: DOI.toUpperCase(), title: ['Sleep staging from ECG'], author: [{ given: 'Haoqi', family: 'Sun' }], issued: { 'date-parts': [[2020]] }, 'container-title': ['SLEEP'], URL: `https://doi.org/${DOI}`, 'is-referenced-by-count': 118, type: 'journal-article', abstract: '<jats:p>A longer abstract from Crossref about sleep and ECG.</jats:p>' }] } };
const ESEARCH = { esearchresult: { count: '15934', idlist: ['31784755'] } };
const ESUMMARY = { result: { 31784755: { title: 'Sleep staging from ECG.', authors: [{ name: 'Sun H' }], pubdate: '2020 Apr 15', fulljournalname: 'Sleep', articleids: [{ idtype: 'doi', value: DOI }], pubtype: ['Journal Article'] } } };

test('scholar_search merges one paper found in four sources and keeps every address', async () => {
  const fetch = fakeFetch([['api.openalex.org', OPENALEX], ['api.crossref.org', CROSSREF], ['esearch.fcgi', ESEARCH], ['esummary.fcgi', ESUMMARY], ['export.arxiv.org', ARXIV_XML]]);
  const { payload, isError } = await m.scholarSearchTool({ query: 'sleep staging ECG', limit: 5 }, fetch, {});
  assert.equal(isError, false);
  assert.deepEqual(payload.sources.map((s) => [s.source, s.status]), [['openalex', 'ok'], ['crossref', 'ok'], ['pubmed', 'ok'], ['arxiv', 'ok']]);
  assert.equal(payload.results.length, 1, 'same DOI from four sources is one result');
  const [paper] = payload.results;
  assert.deepEqual(paper.found_in.sort(), ['arxiv', 'crossref', 'openalex', 'pubmed']);
  assert.equal(paper.doi, DOI);
  assert.equal(paper.pmid, '31784755');
  assert.equal(paper.arxiv_id, '1908.11463v2');
  assert.match(paper.abstract, /longer abstract/, 'keeps the fullest abstract');
  assert.ok(!fetch.calls.some((u) => u.includes('semanticscholar')), 'Semantic Scholar only with a key');
});

test('a failing source is named with its reason, never silently empty', async () => {
  const fetch = fakeFetch([['api.openalex.org', { status: 429, body: {} }], ['api.crossref.org', CROSSREF], ['esearch.fcgi', ESEARCH], ['esummary.fcgi', ESUMMARY], ['export.arxiv.org', ARXIV_XML]]);
  const { payload } = await m.scholarSearchTool({ query: 'sleep' }, fetch, {});
  const openalex = payload.sources.find((s) => s.source === 'openalex');
  assert.equal(openalex.status, 'failed');
  assert.match(openalex.reason, /429/);
  assert.match(payload.note, /Not searched successfully: openalex/);
  const all = await m.scholarSearchTool({ query: 'sleep' }, async () => { throw new Error('getaddrinfo ENOTFOUND'); }, {});
  assert.equal(all.isError, true);
  assert.equal(all.payload.ok, false);
});

test('arXiv syntax passes through; plain words become all: terms; categories filter', () => {
  assert.equal(decodeURIComponent(m.arxivQuery('ti:"sleep staging" AND au:Sun').replace(/\+/g, ' ')), 'ti:"sleep staging" AND au:Sun');
  assert.equal(decodeURIComponent(m.arxivQuery('sleep memory!').replace(/\+/g, ' ')), 'all:sleep AND all:memory');
  assert.equal(decodeURIComponent(m.arxivQuery('transformers', ['cs.CL', 'bad cat']).replace(/\+/g, ' ')), '(all:transformers) AND (cat:cs.CL)');
});

test('scholar_lookup by DOI, legal search, and the web archive', async () => {
  const fetch = fakeFetch([
    ['api.openalex.org/works/doi:', OPENALEX.results[0]],
    ['api.crossref.org/works/', { message: CROSSREF.message.items[0] }],
    ['federalregister.gov', { count: 10000, results: [{ title: 'Regulations Implementing the Privacy Act', type: 'Proposed Rule', abstract: 'OSHRC proposes…', document_number: '2026-1', html_url: 'https://www.federalregister.gov/d/2026-1', publication_date: '2026-11-30', agencies: [{ name: 'OSHRC' }] }] }],
    ['archive.org/wayback', { archived_snapshots: { closest: { status: '200', available: true, url: 'http://web.archive.org/web/20200101231047/https://example.com/', timestamp: '20200101231047' } } }],
  ]);
  const looked = await m.scholarLookupTool({ id: `https://doi.org/${DOI}` }, fetch, {});
  assert.equal(looked.payload.record.doi, DOI);
  assert.deepEqual(looked.payload.record.found_in.sort(), ['crossref', 'openalex']);
  assert.match((await m.scholarLookupTool({ id: 'not an id' }, fetch, {})).payload.error, /not a DOI/);
  const fr = await m.legalSearchTool({ query: 'privacy' }, fetch, {});
  assert.equal(fr.payload.results[0].url, 'https://www.federalregister.gov/d/2026-1');
  assert.deepEqual(fr.payload.results[0].agencies, ['OSHRC']);
  const court = await m.legalSearchTool({ query: 'fair use', source: 'court_opinions' }, fetch, {});
  assert.equal(court.isError, true);
  assert.match(court.payload.error, /free API token/);
  const wb = await m.webArchiveTool({ url: 'example.com', date: '2020-01-01' }, fetch);
  assert.equal(wb.payload.found, true);
  assert.equal(wb.payload.captured, '2020-01-01 23:10 UTC');
  assert.match(wb.payload.snapshot_url, /^https:/);
});

test('paper_download saves an arXiv PDF into the vault, refuses non-PDFs and Read Only', async () => {
  const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(100)]);
  const fetch = fakeFetch([['export.arxiv.org', ARXIV_XML], ['arxiv.org/pdf/', () => new Response(pdf, { status: 200 })]]);
  const context = { readOnly: false, workspaceRoot: dir, resolveWorkspacePath: (p) => path.resolve(dir, p), refuseWrite: () => null };
  const saved = await m.paperDownloadTool({ id: '1908.11463' }, context, fetch, {});
  assert.equal(saved.payload.ok, true, JSON.stringify(saved.payload));
  assert.match(saved.payload.saved, /^Marginalia\/Papers\/Sun - 2019 - Sleep Staging/);
  assert.deepEqual(await readFile(path.join(dir, saved.payload.saved)), pdf);
  const again = await m.paperDownloadTool({ id: '1908.11463' }, context, fetch, {});
  assert.match(again.payload.saved, /\(2\)\.pdf$/, 'never overwrites a saved paper');
  const html = fakeFetch([['export.arxiv.org', ARXIV_XML], ['arxiv.org/pdf/', '<html>Sign in</html>']]);
  const before = (await readdir(path.join(dir, 'Marginalia/Papers'))).length;
  const refused = await m.paperDownloadTool({ id: '1908.11463' }, context, html, {});
  assert.match(refused.payload.error, /did not return a PDF/);
  assert.equal((await readdir(path.join(dir, 'Marginalia/Papers'))).length, before);
  assert.match((await m.paperDownloadTool({ id: '1908.11463' }, { ...context, readOnly: true }, fetch, {})).payload.error, /Read Only/);
});
