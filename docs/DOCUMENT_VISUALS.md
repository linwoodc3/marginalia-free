# Visuals in a Word draft

Every HTML/graphic preview now has **Export PNG** and **Export SVG** beside **Save as…**. SVG exports the rendered vector artwork, including computed colors and text styles; if there are multiple SVG graphics, choose one from the menu. A page without SVG artwork uses PNG for its complete HTML layout. This exports the complete HTML layout through the existing Electron engine and opens a PNG save chooser. It also works for an unsaved HTML preview. This toolbar action is separate from the built-in chart renderer’s optional SVG/PNG controls.

You can start in normal chat while your draft is open: **“Now I want to think of an image to complement the analysis.”** Marginalia receives the current draft text and discusses concepts and data needs before creation. Choose a concept in chat; its completed design uses the same preview, refinement and insertion flow. Your most recently edited Word tab supplies the context and insertion paragraph. Equally recent ambiguous tabs are not chosen automatically.

Or, in **Edit in Marginalia**, place the cursor in the paragraph the visual should follow and choose **Add visual…**.

- **Design a chart, table or graphic**: describe the visual, data, sources and style. Work with Marginalia in chat; a completed design opens a preview.
- **Suggest visuals and data for this draft**: ask what would help the reader, what data and sources are needed, and whether a complementary image would help. Choose a suggestion in chat before it is made.
- **Insert an existing chart, image or table**: choose a PNG/JPEG image, an HTML/SVG visual, or an exported chart, or import a CSV/TSV table. The first table row becomes its headings.

Preview the result, request changes with **Refine with Marginalia**, then choose **Insert into draft**. It goes after the remembered paragraph, with its caption if supplied. One undo removes that insertion. Save writes the result into the Word file: tables remain editable and images are embedded.

Image imports are copied into `Marginalia/Designs` in the vault so the agent can read them when refining. HTML and SVG sources render to PNG in an isolated hidden window using Obsidian’s existing Electron renderer. No separate Chromium, Playwright, Puppeteer or npm package is installed. Inline scripts/styles and embedded images/fonts are recommended; D3 v7 is supplied offline. A `selector` can limit export to one figure. Async drawings can set `window.marginaliaVisualReady` to a promise. If Electron’s remote window API is unavailable, export reports a clear error rather than installing a browser; the chart preview’s existing SVG/PNG controls remain available. Whole HTML layouts are rasterized; exporting a chart as true SVG requires that chart to already contain SVG.

Generated designs must also live inside the vault; the request asks the agent to retain the editable source beside the exported image. Imported tables support up to 30 columns and 500 data rows. Imports are limited to 20 MB.

Design requests belong to the open editor. If the destination paragraph is removed, the document is reloaded, or Obsidian restarts, start a new request. Chat history displays previous design replies without automatically reopening an insertion dialog. The agent can propose a design; only the insert button changes the document.

## Verification

- `npm run typecheck`
- `npm run build`
- `node --test test/documentVisual.test.mjs test/wordDraftStore.test.mjs test/docxPatch.test.mjs test/docxPreservation.test.mjs`
- `MARGINALIA_PLAYWRIGHT_MODULE=/path/to/playwright MARGINALIA_UI_QA_DIR=/tmp/marginalia-document-visual-qa node scripts/check-word-ui.cjs`

The Chromium harness runs the production editor with adapted Obsidian host APIs and real Word reading/writing. It checks requests, preview, refinement, remembered insertion, duplicate-reply handling, undo/redo, image import, CSV import and Word save/reload. Preview screenshots cover light/dark themes and 390/800/1440 widths. No client certificate is involved in this offline harness. A live provider-driven design session inside Obsidian is a separate manual check.

`node scripts/check-html-export.cjs` (with the same existing Playwright module) tests the production exporter through a Chromium adapter for Electron’s host APIs: real HTML and D3 pixels, selector capture, invalid/oversized content, unavailable host API and window cleanup. This does not establish live Electron compatibility inside Obsidian.
