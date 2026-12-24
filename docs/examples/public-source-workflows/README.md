# Public-source workflow examples: source and artifact record

The customer-facing examples are in [`docs/user/workflows.md`](../../user/workflows.md#seven-examples-with-public-sources). This file records what was checked on 2026-12-24 and what remains a proposed workflow. The examples do not claim that seven Marginalia sessions were run.

## Source checks

| Example | Primary material checked | What the material supports | Output status |
| --- | --- | --- | --- |
| Financial analyst | SEC company-facts API documentation; 2025 Coca-Cola and American Express 10-K filings; GE Aerospace shareholder history; saved `compare.json` and screenshots from skills-n-plugins commit `6bf946f` | Filing availability and company context; saved values and warnings in the worked run. GE says the GE Vernova spin-off occurred April 2, 2024. | Existing output. Dated market prices and calculations were checked against saved JSON and screenshot, not independently rebuilt from raw price files. |
| Crime analyst | NYC Open Data `qgea-i56i`; NYPD historical-statistics notes | Dataset is complaint-level and has date, precinct, and offense fields. | Prompt and checks only; no precinct counts asserted. |
| Lawyer | Supreme Court opinion 22-451 and docket | June 28, 2024 opinion; docket says judgment vacated and remanded. | Prompt and checks only; no client-specific legal conclusion. |
| Academic | PubMed records 39438088 and 38616845 | The review reports 12 included of 3,301 screened publications; the London study is a separate modeling estimate. | Prompt and checks only; no combined effect estimate. |
| Journalist | GAO-25-106862 | GAO reports over $3.8 billion FEMA wildfire-related assistance in FY2019–FY2023. The body separates $3.6 billion obligations from about $197 million expenditures. | Live Marginalia source-check run completed 2026-12-24; answer and claim-basis screenshots captured. No article drafted. |
| Small business | Federal Reserve Banks' 2025 Report on Employer Firms | The report says 75% of surveyed employer firms cited rising costs as a financial challenge. | Prompt and checks only; no private-company data or cash plan fabricated. |
| Council member | NYC 311 Open Data `erm2-nwe9`; NYC filtering guide; Council 311 dashboard | Dataset has Council District; city guide demonstrates District 04, 2025 Q4, excluding NYPD. | Prompt and checks only; no request counts asserted. |

Primary source links appear beside each claim in the customer page. The cross-check for each workflow is deliberately executable by a reader: source scope/date, exact page or row, then final output against the original. Public-source claims were checked against their official publisher pages; no claim is presented as an independent Marginalia result when the workflow has not been run.

## Finance artifact lineage

- Source repository: `linwoodc3/skills-n-plugins`, branch `consolidate/devstack-engineering-plugin`, commit `6bf946f`.
- Worked procedure: `financial-analysis/examples/three-company-comparison/README.md`.
- Saved data: `financial-analysis/examples/three-company-comparison/compare.json`; SHA-256 `b9412c900e0d750aa9669d74d422ad69811c42ba87f46ec0f1e6ae955825fa9f`.
- Copied screenshots: `financial-comparison-light.png` (`c3c7aeb682617a3ffa9c6bef1e9ac95b249f6a16c433a175ad89c2de3d0129f6`), `financial-comparison-dark.png` (`e74b277ac0c8183662cee0185dd585e87e82c918ad94ea0468ac1bfb26ae06be`), and `financial-ge-dashboard-light.png` (`dec7166ddc5ad5da25c7cce25e63de034f7691a2f0a9830bd42039a31c8b68ea`). The copies are in `docs/user/images/`.
- `compare.json` rounded values: KO $92.78 close, 7/9 score, $30.86 DCF; AXP $299.53 close, 6/6 available score, no DCF; GE $349.22 close, 5/8 available score, $134.83 DCF. All rows say 2026-12-21. These were checked with Python JSON parsing and against the light screenshot.

The raw daily price files were not committed with the original worked example. The copied screenshots are examples of the financial-analysis skill's HTML output, not screenshots of the Marginalia chat interface. The guide also uses `docs/user/images/add-menu.png` from the existing product guide and three screenshots captured from a live Obsidian/Marginalia chat on 2026-12-24: `example-marginalia-source-prompt.png` before submission, `example-marginalia-gao-answer.png` after the run, and `example-marginalia-gao-basis.png` with Show basis open. The public GAO page was the only source requested. The answer's headline, $3.6 billion obligations, $197 million expenditures, $3.2 billion Public Assistance amount, and $12 million BRIC amount were checked against the GAO report's wildfire-assistance section. The screenshot also exposes a raw Markdown table rendering flaw in this build.

## Reproduction and review

1. Follow the skill's worked procedure to fetch fresh SEC and price data and rebuild the finance dashboards. Record the new retrieval dates and inputs; the saved numbers are not expected to remain current.
2. For another role, follow the source link and export or save the exact input described in its section. Keep the source date and filter or document version with the file.
3. Run the example prompt in Marginalia using the named plan and available tools. Check every cited passage and two independent data cells or calculations against the original before publishing the result.
4. When updating the website, run its `scripts/sync-help.mjs` and build. The site copies the guide text and images from `docs/user/`.

This record distinguishes source verification from workflow execution. It does not certify financial model assumptions, current case law, or operational decisions.
