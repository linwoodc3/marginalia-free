/**
 * Free scholarly, legal and web-archive search for the analysis MCP server, with no
 * sign-in: OpenAlex, Crossref, PubMed, arXiv (and Semantic Scholar or CourtListener
 * with a free key), the Federal Register and the Wayback Machine.
 *
 * Every record carries the address it came from, so a citation can be checked. A
 * source that fails is reported by name with its reason; results are never filled in.
 * Optional keys come from a private file named by MARGINALIA_RESEARCH_KEYS (written by
 * Marginalia in its plugin folder, which agents cannot read) and never appear in
 * tool results. API shapes checked against the live services on 2026-12-03.
 */
import { fetchCompatible } from './network';
import { readFileSync } from 'fs';
import fsp from 'fs/promises';
import path from 'path';

export const RESEARCH_KEYS_ENV = 'MARGINALIA_RESEARCH_KEYS';
export interface ResearchKeys { openalex?: string; semanticScholar?: string; courtListener?: string }
type Fetch = typeof fetch;

export const SCHOLAR_SOURCES = ['openalex', 'crossref', 'pubmed', 'arxiv', 'semantic_scholar'] as const;
export type ScholarSource = typeof SCHOLAR_SOURCES[number];
const DEFAULT_SOURCES: ScholarSource[] = ['openalex', 'crossref', 'pubmed', 'arxiv'];
const USER_AGENT = 'Marginalia research tool';
const ABSTRACT_CHARS = 700;

export interface ScholarRecord {
  title: string;
  authors: string[];
  year?: number;
  venue?: string;
  type?: string;
  doi?: string;
  pmid?: string;
  arxiv_id?: string;
  url: string;
  pdf_url?: string;
  open_access?: boolean;
  cited_by?: number;
  abstract?: string;
  found_in: ScholarSource[];
}

interface SourceOutcome { source: string; status: 'ok' | 'failed' | 'skipped'; total?: number; returned?: number; reason?: string }

export function readResearchKeys(env: NodeJS.ProcessEnv = process.env): ResearchKeys {
  const file = env[RESEARCH_KEYS_ENV];
  if (!file) return {};
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    const pick = (k: string) => { const v = parsed[k]; return typeof v === 'string' && v.trim() ? v.trim() : undefined; };
    return { openalex: pick('openalex'), semanticScholar: pick('semanticScholar'), courtListener: pick('courtListener') };
  } catch { return {}; }
}

const clip = (text: string | undefined, n = ABSTRACT_CHARS) => {
  const clean = (text ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return clean ? (clean.length > n ? `${clean.slice(0, n - 1)}…` : clean) : undefined;
};
const normDoi = (doi: string | undefined | null) => (doi ? doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').replace(/^doi:/i, '').trim().toLowerCase() || undefined : undefined);
const decodeXml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');

/** API replies are untrusted JSON: read them through these, never as untyped values. */
type Json = unknown;
function get(value: Json, ...path: (string | number)[]): Json {
  let current = value;
  for (const key of path) {
    if (current === null || typeof current !== 'object') return undefined;
    current = (current as Record<string | number, unknown>)[key];
  }
  return current;
}
const str = (v: Json): string | undefined => (typeof v === 'string' && v.trim() ? v : typeof v === 'number' ? String(v) : undefined);
const num = (v: Json): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined);
const bool = (v: Json): boolean | undefined => (typeof v === 'boolean' ? v : undefined);
const list = (v: Json): Json[] => (Array.isArray(v) ? (v as Json[]) : []);
const strs = (values: Json[]): string[] => values.map(str).filter((s): s is string => s !== undefined);

/** This module runs in the Node tool server, not Obsidian's window, so Node's fetch is the right client here. */
// Through the proxy and organization certificates, with the automatic certificate retry (network.ts).
const nodeFetch: Fetch = (input, init) => fetchCompatible()(input, init);

async function getJson(fetchImpl: Fetch, url: string, headers: Record<string, string> = {}): Promise<Json> {
  const response = await fetchImpl(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(20_000) });
  if (response.status === 429) throw new Error('the service is rate-limiting requests right now (HTTP 429); try again later or add a free key in Settings → Research sources');
  if (response.status === 401 || response.status === 403) throw new Error(`the service needs a key (HTTP ${response.status}); add one in Settings → Research sources`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const body: Json = await response.json();
  return body;
}

async function getText(fetchImpl: Fetch, url: string): Promise<string> {
  const response = await fetchImpl(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

/** OpenAlex stores abstracts as word → positions. */
function openAlexAbstract(index: Json): string | undefined {
  if (!index || typeof index !== 'object') return undefined;
  const words: string[] = [];
  for (const [word, positions] of Object.entries(index as Record<string, unknown>)) for (const at of list(positions)) if (typeof at === 'number') words[at] = word;
  return clip(words.filter(Boolean).join(' '));
}

function openalexRecord(w: Json): ScholarRecord {
  const doiUrl = str(get(w, 'doi'));
  const pmid = str(get(w, 'ids', 'pmid'));
  return {
    title: str(get(w, 'display_name')) ?? '(untitled)',
    authors: strs(list(get(w, 'authorships')).map((a) => get(a, 'author', 'display_name'))),
    year: num(get(w, 'publication_year')),
    venue: str(get(w, 'primary_location', 'source', 'display_name')),
    type: str(get(w, 'type')),
    doi: normDoi(doiUrl),
    pmid: pmid ? pmid.replace(/\D/g, '') : undefined,
    url: doiUrl ?? str(get(w, 'id')) ?? '',
    pdf_url: str(get(w, 'open_access', 'oa_url')),
    open_access: bool(get(w, 'open_access', 'is_oa')),
    cited_by: num(get(w, 'cited_by_count')),
    abstract: openAlexAbstract(get(w, 'abstract_inverted_index')),
    found_in: ['openalex'],
  };
}

async function openalex(fetchImpl: Fetch, q: Query, keys: ResearchKeys): Promise<{ total: number; records: ScholarRecord[] }> {
  const params = new URLSearchParams({ search: q.query, 'per-page': String(q.limit), page: String(Math.floor(q.offset / q.limit) + 1), select: 'id,doi,display_name,publication_year,type,authorships,primary_location,open_access,cited_by_count,abstract_inverted_index,ids' });
  const filters = [q.fromYear && `from_publication_date:${q.fromYear}-01-01`, q.toYear && `to_publication_date:${q.toYear}-12-31`].filter(Boolean);
  if (filters.length) params.set('filter', filters.join(','));
  if (keys.openalex) params.set('api_key', keys.openalex);
  const body = await getJson(fetchImpl, `https://api.openalex.org/works?${params}`);
  return { total: num(get(body, 'meta', 'count')) ?? 0, records: list(get(body, 'results')).map(openalexRecord) };
}

function crossrefRecord(w: Json): ScholarRecord {
  const doi = str(get(w, 'DOI'));
  const pdf = list(get(w, 'link')).find((l) => /pdf/i.test(str(get(l, 'content-type')) ?? ''));
  return {
    title: str(get(w, 'title', 0)) ?? '(untitled)',
    authors: strs(list(get(w, 'author')).map((a) => [str(get(a, 'given')), str(get(a, 'family'))].filter(Boolean).join(' ') || get(a, 'name'))),
    year: num(get(w, 'issued', 'date-parts', 0, 0)),
    venue: str(get(w, 'container-title', 0)),
    type: str(get(w, 'type')),
    doi: normDoi(doi),
    url: str(get(w, 'URL')) ?? (doi ? `https://doi.org/${doi}` : ''),
    pdf_url: str(get(pdf, 'URL')),
    cited_by: num(get(w, 'is-referenced-by-count')),
    abstract: clip(str(get(w, 'abstract'))),
    found_in: ['crossref'],
  };
}

async function crossref(fetchImpl: Fetch, q: Query): Promise<{ total: number; records: ScholarRecord[] }> {
  const params = new URLSearchParams({ query: q.query, rows: String(q.limit), offset: String(q.offset), select: 'DOI,title,author,issued,container-title,URL,is-referenced-by-count,type,abstract,link' });
  const filters = [q.fromYear && `from-pub-date:${q.fromYear}`, q.toYear && `until-pub-date:${q.toYear}`].filter(Boolean);
  if (filters.length) params.set('filter', filters.join(','));
  const body = await getJson(fetchImpl, `https://api.crossref.org/works?${params}`);
  return { total: num(get(body, 'message', 'total-results')) ?? 0, records: list(get(body, 'message', 'items')).map(crossrefRecord) };
}

async function pubmed(fetchImpl: Fetch, q: Query): Promise<{ total: number; records: ScholarRecord[] }> {
  const range = q.fromYear || q.toYear ? ` AND ${q.fromYear ?? 1800}:${q.toYear ?? 3000}[dp]` : '';
  const search = await getJson(fetchImpl, `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?${new URLSearchParams({ db: 'pubmed', term: q.query + range, retmode: 'json', retmax: String(q.limit), retstart: String(q.offset), sort: 'relevance' })}`);
  const ids = strs(list(get(search, 'esearchresult', 'idlist')));
  const total = num(get(search, 'esearchresult', 'count')) ?? 0;
  if (!ids.length) return { total, records: [] };
  const summary = await getJson(fetchImpl, `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?${new URLSearchParams({ db: 'pubmed', id: ids.join(','), retmode: 'json' })}`);
  return {
    total,
    records: ids.map((id): ScholarRecord | null => {
      const item = get(summary, 'result', id);
      if (!item || typeof item !== 'object') return null;
      const doi = str(get(list(get(item, 'articleids')).find((a) => get(a, 'idtype') === 'doi'), 'value'));
      return {
        title: str(get(item, 'title')) ?? '(untitled)',
        authors: strs(list(get(item, 'authors')).map((a) => get(a, 'name'))),
        year: num((str(get(item, 'pubdate')) ?? '').slice(0, 4)),
        venue: str(get(item, 'fulljournalname')) ?? str(get(item, 'source')),
        type: str(get(item, 'pubtype', 0)),
        doi: normDoi(doi),
        pmid: id,
        url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
        found_in: ['pubmed'],
      };
    }).filter((r): r is ScholarRecord => r !== null),
  };
}

function parseArxiv(xml: string): { total: number; records: ScholarRecord[] } {
  const total = Number(xml.match(/<opensearch:totalResults[^>]*>(\d+)</)?.[1] ?? 0);
  const records = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, entry]): ScholarRecord => {
    const tag = (name: string) => decodeXml(entry.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] ?? '').replace(/\s+/g, ' ').trim();
    const abs = tag('id');
    return {
      title: tag('title') || '(untitled)',
      authors: [...entry.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/g)].map((m) => decodeXml(m[1]).trim()),
      year: Number(tag('published').slice(0, 4)) || undefined,
      venue: 'arXiv',
      type: 'preprint',
      doi: normDoi(tag('arxiv:doi')),
      arxiv_id: abs.replace(/^https?:\/\/arxiv\.org\/abs\//, '') || undefined,
      url: abs.replace(/^http:/, 'https:'),
      pdf_url: entry.match(/<link[^>]*title="pdf"[^>]*href="([^"]+)"/)?.[1] ?? entry.match(/<link[^>]*href="([^"]+)"[^>]*title="pdf"/)?.[1],
      open_access: true,
      abstract: clip(tag('summary')),
      found_in: ['arxiv'],
    };
  });
  return { total, records };
}

/**
 * arXiv's own query syntax passes through untouched (ti:, au:, abs:, cat:, all:, AND/OR/ANDNOT,
 * quoted phrases), as the popular arxiv-mcp-server offers; plain words become all:word AND ….
 */
export function arxivQuery(query: string, categories: string[] = []): string {
  const trimmed = query.trim();
  const advanced = /\b(ti|au|abs|cat|all|co|jr|rn|id):|\b(AND|OR|ANDNOT)\b/.test(trimmed);
  const base = advanced ? trimmed : trimmed.split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}-]/gu, '')).filter(Boolean).map((w) => `all:${w}`).join(' AND ');
  const cats = categories.map((c) => c.trim()).filter((c) => /^[a-z-]+(\.[A-Za-z-]+)?$/.test(c));
  const withCats = cats.length ? `(${base}) AND (${cats.map((c) => `cat:${c}`).join(' OR ')})` : base;
  return encodeURIComponent(withCats).replace(/%20/g, '+');
}

async function arxiv(fetchImpl: Fetch, q: Query): Promise<{ total: number; records: ScholarRecord[] }> {
  const terms = arxivQuery(q.query, q.categories);
  const range = q.fromYear || q.toYear ? `+AND+submittedDate:[${q.fromYear ?? 1990}01010000+TO+${q.toYear ?? 2999}12312359]` : '';
  return parseArxiv(await getText(fetchImpl, `https://export.arxiv.org/api/query?search_query=${terms}${range}&start=${q.offset}&max_results=${q.limit}&sortBy=relevance`));
}

async function semanticScholar(fetchImpl: Fetch, q: Query, keys: ResearchKeys): Promise<{ total: number; records: ScholarRecord[] }> {
  const params = new URLSearchParams({ query: q.query, limit: String(q.limit), offset: String(q.offset), fields: 'title,year,authors,venue,externalIds,url,citationCount,openAccessPdf,abstract,publicationTypes' });
  if (q.fromYear || q.toYear) params.set('year', `${q.fromYear ?? ''}-${q.toYear ?? ''}`);
  const body = await getJson(fetchImpl, `https://api.semanticscholar.org/graph/v1/paper/search?${params}`, keys.semanticScholar ? { 'x-api-key': keys.semanticScholar } : {});
  return {
    total: num(get(body, 'total')) ?? 0,
    records: list(get(body, 'data')).map((p): ScholarRecord => ({
      title: str(get(p, 'title')) ?? '(untitled)',
      authors: strs(list(get(p, 'authors')).map((a) => get(a, 'name'))),
      year: num(get(p, 'year')),
      venue: str(get(p, 'venue')),
      type: str(get(p, 'publicationTypes', 0)),
      doi: normDoi(str(get(p, 'externalIds', 'DOI'))),
      pmid: str(get(p, 'externalIds', 'PubMed')),
      arxiv_id: str(get(p, 'externalIds', 'ArXiv')),
      url: str(get(p, 'url')) ?? '',
      pdf_url: str(get(p, 'openAccessPdf', 'url')),
      cited_by: num(get(p, 'citationCount')),
      abstract: clip(str(get(p, 'abstract'))),
      found_in: ['semantic_scholar'],
    })),
  };
}

interface Query { query: string; limit: number; offset: number; fromYear?: number; toYear?: number; categories?: string[] }
const RUNNERS: Record<ScholarSource, (f: Fetch, q: Query, k: ResearchKeys) => Promise<{ total: number; records: ScholarRecord[] }>> = {
  openalex, crossref, pubmed, arxiv, semantic_scholar: semanticScholar,
};

/** Merges the same work found in several sources (by DOI, then PubMed or arXiv id), keeping the fullest fields. */
export function mergeRecords(lists: ScholarRecord[][]): ScholarRecord[] {
  const merged: ScholarRecord[] = [];
  const byKey = new Map<string, ScholarRecord>();
  const keysOf = (r: ScholarRecord) => [r.doi && `doi:${r.doi}`, r.pmid && `pmid:${r.pmid}`, r.arxiv_id && `arxiv:${r.arxiv_id.replace(/v\d+$/, '')}`].filter(Boolean) as string[];
  const longest = Math.max(0, ...lists.map((l) => l.length));
  // Interleave so each source's best match stays near the top.
  for (let i = 0; i < longest; i++) for (const list of lists) {
    const record = list[i];
    if (!record) continue;
    const existing = keysOf(record).map((k) => byKey.get(k)).find(Boolean);
    if (existing) {
      const target = existing as unknown as Record<string, unknown>;
      for (const [field, value] of Object.entries(record) as [keyof ScholarRecord, unknown][]) {
        if (field === 'found_in' || value === undefined) continue;
        if (target[field] === undefined || (field === 'abstract' && (existing.abstract?.length ?? 0) < (typeof value === 'string' ? value.length : 0))) target[field] = value;
      }
      for (const source of record.found_in) if (!existing.found_in.includes(source)) existing.found_in.push(source);
      for (const k of keysOf(record)) byKey.set(k, existing);
    } else {
      const copy = { ...record, found_in: [...record.found_in] };
      merged.push(copy);
      for (const k of keysOf(copy)) byKey.set(k, copy);
    }
  }
  return merged;
}

const int = (value: unknown, fallback: number, min: number, max: number) => (typeof value === 'number' && Number.isFinite(value) ? Math.min(Math.max(Math.trunc(value), min), max) : fallback);
type Reply = { payload: Record<string, unknown>; isError?: boolean };

export async function scholarSearchTool(args: Record<string, unknown>, fetchImpl: Fetch = nodeFetch, keys: ResearchKeys = readResearchKeys()): Promise<Reply> {
  const query = typeof args.query === 'string' ? args.query.trim() : '';
  if (!query) return { payload: { ok: false, error: 'Give a query: words, a title or an author.' }, isError: true };
  const asked = Array.isArray(args.sources) ? (args.sources as unknown[]).filter((s): s is ScholarSource => SCHOLAR_SOURCES.includes(s as ScholarSource)) : [];
  const sources = asked.length ? asked : [...DEFAULT_SOURCES, ...(keys.semanticScholar ? ['semantic_scholar' as const] : [])];
  const q: Query = { query, limit: int(args.limit, 10, 1, 50), offset: int(args.offset, 0, 0, 5000), fromYear: typeof args.from_year === 'number' ? args.from_year : undefined, toYear: typeof args.to_year === 'number' ? args.to_year : undefined, categories: Array.isArray(args.arxiv_categories) ? (args.arxiv_categories as unknown[]).filter((c): c is string => typeof c === 'string') : [] };
  const outcomes: SourceOutcome[] = [];
  const lists = await Promise.all(sources.map(async (source) => {
    try {
      const { total, records } = await RUNNERS[source](fetchImpl, q, keys);
      outcomes.push({ source, status: 'ok', total, returned: records.length });
      return records;
    } catch (error) {
      outcomes.push({ source, status: 'failed', reason: (error as Error).message });
      return [];
    }
  }));
  outcomes.sort((a, b) => sources.indexOf(a.source as ScholarSource) - sources.indexOf(b.source as ScholarSource));
  const results = mergeRecords(lists);
  const failed = outcomes.filter((o) => o.status === 'failed');
  return {
    payload: {
      ok: failed.length < sources.length,
      query, offset: q.offset, per_source_limit: q.limit,
      sources: outcomes,
      results,
      note: 'Each result lists the sources that returned it (found_in) and the address it came from. Cite the url or DOI; open it before quoting. Totals are each source\'s own count of matches; use offset to read further pages.'
        + (failed.length ? ` Not searched successfully: ${failed.map((f) => `${f.source} (${f.reason})`).join('; ')}. Say so rather than treating those sources as having no matches.` : ''),
    },
    isError: failed.length === sources.length,
  };
}

/** One work by DOI, PubMed id or arXiv id, with its abstract where a source has one. */
export async function scholarLookupTool(args: Record<string, unknown>, fetchImpl: Fetch = nodeFetch, keys: ResearchKeys = readResearchKeys()): Promise<Reply> {
  const raw = typeof args.id === 'string' ? args.id.trim() : '';
  if (!raw) return { payload: { ok: false, error: 'Give a DOI (10.xxxx/…), a PubMed id (PMID) or an arXiv id.' }, isError: true };
  const doi = normDoi(raw.match(/10\.\d{4,9}\/\S+/)?.[0]);
  const pmid = !doi ? raw.match(/^(?:pmid:?\s*)?(\d{5,9})$/i)?.[1] : undefined;
  const arxivId = !doi && !pmid ? raw.replace(/^arxiv:/i, '').replace(/^https?:\/\/arxiv\.org\/(abs|pdf)\//, '').match(/^(\d{4}\.\d{4,5}(v\d+)?|[a-z-]+(\.[A-Z]{2})?\/\d{7})/i)?.[0] : undefined;
  const lists: ScholarRecord[][] = [];
  const problems: string[] = [];
  const attempt = async (source: string, run: () => Promise<ScholarRecord[]>) => {
    try { lists.push(await run()); } catch (error) { problems.push(`${source}: ${(error as Error).message}`); }
  };
  if (doi) {
    await Promise.all([
      attempt('openalex', async () => (await openalexById(fetchImpl, `doi:${doi}`, keys))),
      attempt('crossref', async () => {
        const body = await getJson(fetchImpl, `https://api.crossref.org/works/${encodeURIComponent(doi)}`);
        return [crossrefRecord(get(body, 'message'))];
      }),
    ]);
  } else if (pmid) {
    await Promise.all([
      attempt('pubmed', async () => (await pubmed(fetchImpl, { query: `${pmid}[uid]`, limit: 1, offset: 0 })).records),
      attempt('openalex', async () => (await openalexById(fetchImpl, `pmid:${pmid}`, keys))),
    ]);
  } else if (arxivId) {
    await attempt('arxiv', async () => parseArxiv(await getText(fetchImpl, `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(arxivId)}`)).records);
  } else {
    return { payload: { ok: false, error: `“${raw}” is not a DOI, PubMed id or arXiv id. Use scholar_search to find a work by title.` }, isError: true };
  }
  const [record] = mergeRecords(lists);
  if (!record) return { payload: { ok: false, error: `No source returned ${raw}.`, problems }, isError: true };
  return { payload: { ok: true, id: raw, record, ...(problems.length ? { problems } : {}) } };
}

async function openalexById(fetchImpl: Fetch, id: string, keys: ResearchKeys): Promise<ScholarRecord[]> {
  const params = new URLSearchParams(keys.openalex ? { api_key: keys.openalex } : {});
  return [openalexRecord(await getJson(fetchImpl, `https://api.openalex.org/works/${id}${params.size ? `?${params}` : ''}`))];
}

/** Federal Register documents (no key) and CourtListener opinions (free token). */
export async function legalSearchTool(args: Record<string, unknown>, fetchImpl: Fetch = nodeFetch, keys: ResearchKeys = readResearchKeys()): Promise<Reply> {
  const query = typeof args.query === 'string' ? args.query.trim() : '';
  if (!query) return { payload: { ok: false, error: 'Give a query.' }, isError: true };
  const source = args.source === 'court_opinions' ? 'court_opinions' : 'federal_register';
  const limit = int(args.limit, 10, 1, 50);
  const page = int(args.page, 1, 1, 500);
  const from = typeof args.from_date === 'string' ? args.from_date : undefined;
  const to = typeof args.to_date === 'string' ? args.to_date : undefined;
  try {
    if (source === 'federal_register') {
      const params = new URLSearchParams({ 'conditions[term]': query, per_page: String(limit), page: String(page), order: 'relevance' });
      if (from) params.set('conditions[publication_date][gte]', from);
      if (to) params.set('conditions[publication_date][lte]', to);
      for (const field of ['title', 'type', 'abstract', 'document_number', 'html_url', 'pdf_url', 'publication_date', 'agencies', 'citation']) params.append('fields[]', field);
      const body = await getJson(fetchImpl, `https://www.federalregister.gov/api/v1/documents.json?${params}`);
      return { payload: { ok: true, source, query, total: num(get(body, 'count')) ?? 0, page, results: list(get(body, 'results')).map((d) => ({
        title: str(get(d, 'title')), type: str(get(d, 'type')), date: str(get(d, 'publication_date')), citation: str(get(d, 'citation')), document_number: str(get(d, 'document_number')),
        agencies: strs(list(get(d, 'agencies')).map((a) => get(a, 'name'))), abstract: clip(str(get(d, 'abstract'))), url: str(get(d, 'html_url')), pdf_url: str(get(d, 'pdf_url')),
      })), note: 'Federal Register documents (rules, proposed rules, notices, presidential documents). Cite the url.' } };
    }
    if (!keys.courtListener) return { payload: { ok: false, source, error: 'CourtListener needs a free API token. Ask the person to add one in Settings → Research sources (courtlistener.com → Profile → API).' }, isError: true };
    const params = new URLSearchParams({ q: query, type: 'o', page: String(page) });
    if (from) params.set('filed_after', from);
    if (to) params.set('filed_before', to);
    const body = await getJson(fetchImpl, `https://www.courtlistener.com/api/rest/v4/search/?${params}`, { Authorization: `Token ${keys.courtListener}` });
    return { payload: { ok: true, source, query, total: num(get(body, 'count')) ?? 0, page, results: list(get(body, 'results')).slice(0, limit).map((c) => {
      const path = str(get(c, 'absolute_url'));
      return {
        case_name: str(get(c, 'caseName')), court: str(get(c, 'court')), date_filed: str(get(c, 'dateFiled')), docket_number: str(get(c, 'docketNumber')), citations: strs(list(get(c, 'citation'))),
        snippet: clip(str(get(c, 'opinions', 0, 'snippet')) ?? str(get(c, 'snippet')), 400), url: path ? `https://www.courtlistener.com${path}` : undefined,
      };
    }), note: 'Court opinions from CourtListener (Free Law Project). Check the full opinion before relying on it.' } };
  } catch (error) {
    return { payload: { ok: false, source, error: `${source === 'federal_register' ? 'The Federal Register' : 'CourtListener'} search failed: ${(error as Error).message}` }, isError: true };
  }
}

/** The Wayback Machine's closest saved copy of a page, for checking what a page said and when. */
export async function webArchiveTool(args: Record<string, unknown>, fetchImpl: Fetch = nodeFetch): Promise<Reply> {
  const url = typeof args.url === 'string' ? args.url.trim() : '';
  if (!url) return { payload: { ok: false, error: 'Give the page address.' }, isError: true };
  const date = typeof args.date === 'string' ? args.date.replace(/\D/g, '').slice(0, 14) : '';
  try {
    const body = await getJson(fetchImpl, `https://archive.org/wayback/available?${new URLSearchParams({ url, ...(date ? { timestamp: date } : {}) })}`);
    const closest = get(body, 'archived_snapshots', 'closest');
    const snapshot = str(get(closest, 'url'));
    if (get(closest, 'available') !== true || !snapshot) return { payload: { ok: true, url, found: false, note: 'The Wayback Machine has no saved copy of this address. That does not prove the page never existed.', all_copies: `https://web.archive.org/web/*/${url}` } };
    const ts = str(get(closest, 'timestamp')) ?? '';
    return { payload: { ok: true, url, found: true, snapshot_url: snapshot.replace(/^http:/, 'https:'), captured: `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)} ${ts.slice(8, 10)}:${ts.slice(10, 12)} UTC`, status: str(get(closest, 'status')), all_copies: `https://web.archive.org/web/*/${url}` } };
  } catch (error) {
    return { payload: { ok: false, url, error: `The Wayback Machine could not be reached: ${(error as Error).message}` }, isError: true };
  }
}

export const SCHOLARLY_TOOLS = [
  {
    name: 'scholar_search',
    description: 'Search published research with no sign-in: OpenAlex (all fields), Crossref (DOIs), PubMed (medicine and life sciences), arXiv (preprints) and, with a key, Semantic Scholar. Returns title, authors, year, venue, DOI, links, open-access PDF, citation count and abstract, merged across sources, with each source\'s total and any source that failed. Use for literature reviews, finding papers, checking a citation. Read further with offset. arXiv also accepts its own syntax in query: ti:, au:, abs:, cat:, quoted phrases, AND/OR/ANDNOT.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: { type: 'object', additionalProperties: false, required: ['query'], properties: {
      query: { type: 'string', description: 'Words, a title, or an author name.' },
      sources: { type: 'array', items: { type: 'string', enum: [...SCHOLAR_SOURCES] }, description: 'Which sources; default OpenAlex, Crossref, PubMed and arXiv (plus Semantic Scholar when a key is set).' },
      from_year: { type: 'integer' }, to_year: { type: 'integer' },
      arxiv_categories: { type: 'array', items: { type: 'string' }, description: 'arXiv only: categories such as cs.AI, cs.CL, q-bio.NC, stat.ML.' },
      limit: { type: 'integer', description: 'Results per source (default 10, at most 50).' },
      offset: { type: 'integer', description: 'Skip this many results per source, for the next page.' },
    } },
  },
  {
    name: 'scholar_lookup',
    description: 'Look up one work by DOI, PubMed id or arXiv id: full details, abstract and links. Use to check that a cited paper exists and says what is claimed.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: { type: 'object', additionalProperties: false, required: ['id'], properties: { id: { type: 'string', description: 'A DOI (10.xxxx/…), PMID, or arXiv id such as 1908.11463.' } } },
  },
  {
    name: 'legal_search',
    description: 'Search US legal sources: the Federal Register (rules, proposed rules, notices; no key) or court opinions from CourtListener (needs a free token in Settings). Returns titles, dates, citations, agencies or courts, and links.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: { type: 'object', additionalProperties: false, required: ['query'], properties: {
      query: { type: 'string' },
      source: { type: 'string', enum: ['federal_register', 'court_opinions'], description: 'Default federal_register.' },
      from_date: { type: 'string', description: 'YYYY-MM-DD' }, to_date: { type: 'string', description: 'YYYY-MM-DD' },
      limit: { type: 'integer', description: 'Default 10, at most 50.' }, page: { type: 'integer' },
    } },
  },
  {
    name: 'web_archive',
    description: 'Find the Wayback Machine\'s saved copy of a web page closest to a date, to check what a page said and when, or recover a deleted page.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: { type: 'object', additionalProperties: false, required: ['url'], properties: {
      url: { type: 'string' }, date: { type: 'string', description: 'YYYY-MM-DD or YYYYMMDDhhmmss; default the latest copy.' },
    } },
  },
];

export interface PaperDownloadContext {
  readOnly: boolean;
  resolveWorkspacePath: (value: string, options?: { allowMissing?: boolean }) => string;
  workspaceRoot: string;
  refuseWrite?: (target: string) => string | null;
}

const PAPERS_FOLDER = 'Marginalia/Papers';

/**
 * Saves an open-access paper's PDF in the vault so read_file can read the whole text.
 * The native counterpart of arxiv-mcp-server's download_paper/read_paper (which needs
 * Python and uv): arXiv ids download from arXiv; DOIs and PMIDs use the open-access
 * copy OpenAlex knows of. Never saves anything that isn't a PDF.
 */
export async function paperDownloadTool(args: Record<string, unknown>, context: PaperDownloadContext, fetchImpl: Fetch = nodeFetch, keys: ResearchKeys = readResearchKeys()): Promise<Reply> {
  if (context.readOnly) return { payload: { ok: false, error: 'Saving a paper writes to the vault, which Read Only does not allow.', fix: 'Give the person the pdf_url from scholar_lookup instead, or ask them to switch access level.' }, isError: true };
  const raw = typeof args.id === 'string' ? args.id.trim() : '';
  if (!raw) return { payload: { ok: false, error: 'Give an arXiv id, a DOI or a PubMed id.' }, isError: true };
  const looked = await scholarLookupTool({ id: raw }, fetchImpl, keys);
  const record = (looked.payload as { record?: ScholarRecord }).record;
  const pdfUrl = record?.arxiv_id ? `https://arxiv.org/pdf/${record.arxiv_id}` : record?.pdf_url;
  if (!record || !pdfUrl) return { payload: { ok: false, id: raw, error: record ? 'No open-access PDF is known for this work.' : `No source returned ${raw}.`, ...(record ? { url: record.url } : {}), fix: 'Tell the person; they may have access through their library.' }, isError: true };
  let bytes: Buffer;
  try {
    const response = await fetchImpl(pdfUrl, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/pdf' }, redirect: 'follow', signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    bytes = Buffer.from(await response.arrayBuffer());
  } catch (error) {
    return { payload: { ok: false, id: raw, pdf_url: pdfUrl, error: `Could not download the PDF: ${(error as Error).message}` }, isError: true };
  }
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') return { payload: { ok: false, id: raw, pdf_url: pdfUrl, error: 'The address did not return a PDF (often a publisher sign-in page). Nothing was saved.' }, isError: true };
  if (bytes.length > 80 * 1024 * 1024) return { payload: { ok: false, id: raw, error: 'The PDF is larger than 80 MB; not saved.' }, isError: true };
  const folder = context.resolveWorkspacePath(typeof args.folder === 'string' && args.folder.trim() ? args.folder.trim() : PAPERS_FOLDER, { allowMissing: true });
  const first = (record.authors[0] ?? '').split(/\s+/).pop() ?? '';
  const stem = [first, record.year, record.title.split(/\s+/).slice(0, 8).join(' ')].filter(Boolean).join(' - ').replace(/[\\/:*?"<>|#^[\]]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'paper';
  let target = path.join(folder, `${stem}.pdf`);
  for (let n = 2; await fsp.stat(target).then(() => true, () => false); n++) target = path.join(folder, `${stem} (${n}).pdf`);
  const refused = context.refuseWrite?.(target);
  if (refused) return { payload: { ok: false, error: refused }, isError: true };
  await fsp.mkdir(folder, { recursive: true });
  await fsp.writeFile(target, bytes);
  return { payload: {
    ok: true, saved: path.relative(context.workspaceRoot, target).split(path.sep).join('/'), bytes: bytes.length, pdf_url: pdfUrl, record,
    next: 'Read the whole paper with read_file on the saved path. List saved papers with find_files pattern "Marginalia/Papers/*.pdf".',
  } };
}

export const PAPER_DOWNLOAD_TOOL = {
  name: 'paper_download',
  description: 'Save an open-access paper\'s PDF in the vault (default Marginalia/Papers) from an arXiv id, DOI or PubMed id, so read_file can read the full text. Only open-access copies; never saves a non-PDF. Then read it with read_file; list saved papers with find_files.',
  inputSchema: { type: 'object', additionalProperties: false, required: ['id'], properties: {
    id: { type: 'string', description: 'arXiv id (1908.11463), DOI (10.xxxx/…) or PMID.' },
    folder: { type: 'string', description: 'Vault-relative folder; default Marginalia/Papers.' },
  } },
};
