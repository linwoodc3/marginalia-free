# Research sources

Built in, no sign-in, all runtimes (`src/agent/scholarlySearch.ts`):

| Tool | Sources | Key |
| --- | --- | --- |
| `marginalia_scholar_search` | OpenAlex, Crossref, PubMed, arXiv; Semantic Scholar with a key | Optional OpenAlex key raises the shared daily allowance |
| `marginalia_scholar_lookup` | One work by DOI, PMID or arXiv id | — |
| `marginalia_paper_download` | Saves an open-access PDF to `Marginalia/Papers`; read it with `marginalia_read_file` | — |
| `marginalia_legal_search` | Federal Register (no key); CourtListener opinions | CourtListener needs a free token |
| `marginalia_web_archive` | Wayback Machine's closest saved copy of a page | — |

Results from several sources are merged by DOI, PubMed id or arXiv id, and
each lists the sources that returned it (`found_in`) and its address. A source
that fails is named with its reason; results are never filled in. arXiv takes
its own query syntax (`ti:`, `au:`, `abs:`, `cat:`, AND/OR/ANDNOT) and
category filters, covering what the separate arxiv-mcp-server offers without
needing Python or uv.

Keys go in Settings → Connectors → Research sources, are saved to
`research-keys.json` in the plugin folder (agents cannot read it) and never
appear in tool results. Search tools are allowed at every access level, like
web search: they send only the query. `paper_download` writes to the vault, so
it is off in Read Only and asks first in Ask First.

API shapes checked against the live services on 2026-12-03. Not available
without a paid or institutional account, and not built in: Scopus, Web of
Science, Westlaw, Lexis.
