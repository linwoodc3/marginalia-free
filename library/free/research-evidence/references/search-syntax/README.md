# Search syntax reference library

`tools.json` is the maintained source for tool links, query modes, supported operators, caveats, and verification dates. `research-prep/scripts/build_artifact.py` embeds it in the standalone page. Rebuild after changing it; do not hand-maintain a second copy of tool rules in the HTML.

Read only entries for tools the researcher can access and that fit the evidence needed. Ask for a library or institutional link when it matters. Do not invent a tenant URL or silently transfer syntax between products. These are starter queries, not executed searches or validated retrieval results. EBSCO and ProQuest links open tools; their queries must be pasted after selecting databases. PubMed and Google links can carry plain queries. A search endpoint is not a method source.

## Adding a tool

Add an entry with `id`, `name`, `kind` (`boolean` or `simple`), `url`, `help`, `notes`, `checked` (inspection date), and `basis` (what was actually checked). Optional `queryUrl` is a verified URL prefix accepting an encoded query; optional `proximity` is a supported operator. The builder rejects unsupported modes and unsafe URLs. For a different query grammar, extend and test the adapter rather than marking it Boolean. Verify phrases, grouping, exclusions, fields, wildcards, precedence, and link behavior in official help. Do not implement advanced syntax from memory.

## Sources inspected

- EBSCO, “How do I create a proximity search?”, Oct 28, 2025: local `Downloads/EBSCO_How do I create a proximity search_.pdf`, pp. 1–2. [Publisher link](https://connect.ebsco.com/s/article/How-do-I-create-a-proximity-search?language=en_US). Local capture inspected; live documentation unavailable.
- ProQuest, “Command Line Search”: local `Downloads/ProQuest Advanced Search.pdf`, pp. 13–18, with field-code cautions on pp. 2–3. [Publisher link](https://www.proquest.com/help/academic/Command_Line_Search.html). The filename differs from the actual document title. [Search Tips](https://www.proquest.com/help/academic/Search_Tips.html) was found in publisher search results; the saved guide supplies the inspected details.
- PubMed is retained only as an operational biomedical literature endpoint. This library does not use government help pages to ground its search method; verify query interpretation on the live site when used.
- [Google Scholar Search Help](https://scholar.google.com/intl/en/scholar/help.html): quotes, author/title/date searching, citation trails; retrieved Oct 5, 2026.
- [Google quoted-search guidance](https://blog.google/products-and-platforms/products/search/how-were-improving-search-results-when-you-use-quotes/), [Google search guide](https://static.googleusercontent.com/media/www.google.com/en//pdf/GoogleSearchGuide-back.pdf), and [Google Search Help](https://support.google.com/websearch/answer/2466433): exact phrases, site restriction and Advanced Search; retrieved Oct 5, 2026.

Do not bundle the user's books or captured manuals in a distributable skill. Store compact paraphrases and locatable citations instead.
