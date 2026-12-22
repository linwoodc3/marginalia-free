# Installing from Obsidian's Community plugins

Obsidian's installer downloads only `main.js`, `manifest.json` and `styles.css` from a GitHub release. Free and Pro builds are **self-contained**: everything else Marginalia needs is packed inside `main.js` and written into the plugin folder on first start. Nothing is downloaded.

## Build a store release

```
MARGINALIA_EDITION=free node esbuild.config.mjs     # or pro
```

Attach the three files to the GitHub release. The build prints what it packed, for example `1491 files, 47.1 MB packed into 8.5 MB of main.js`.

- Packed (`scripts/self-contained-payload.mjs`): `doc-tools.cjs`, the tool servers and shim, `pdf.worker.mjs`, `sql-wasm.wasm`, `fonts/`, `skills/`, the edition's `knowledge-work-suite/`, `assets/philosophy`, `assets/geo`, `plugins/README.md` and `plugins/marketplaces.json`.
- Left out: the house-style samples (`examples/`, used only when present), Leader Analysis (`plugins/leader-analysis`, a paid add-on) and the MP4 renderer (`video-toolkit/`).
- Personal builds and watch mode pack nothing (`MARGINALIA_SELF_CONTAINED=1` or `0` overrides). The personal library must never go into a release.

## What happens on a person's computer

`src/selfContained.ts` runs at the start of `onload`. On the first start after an install or update it unpacks the files (measured: 1.35 s for 1,491 files), records them in `.marginalia-payload.json`, and removes files an earlier version shipped that this one does not. Later starts compare that marker only (about 0.2 s plugin start). The person's `data.json` and other files are never touched.

## Verified (2026-12-02)

In a sandboxed Obsidian 1.13.7 with only the three files installed and no Node, Python, LibreOffice, OpenCode, Claude Code or Codex reachable: the plugin unpacked and loaded; first run picked the built-in engine and showed "Built into Marginalia"; the tool host read ODT, ODS, ODP and DOCX files and created Word, Excel, PowerPoint and PDF files; Marginalia's Word editor opened the result. Guard test: `test/selfContained.test.mjs`.

## Obsidian 1.8.7 compatibility smoke test (2026-12-20)

The Free 0.3.12 source export built in a temporary directory. Its `main.js`, `manifest.json` and `styles.css` were the only files installed into a disposable vault. The official Obsidian 1.8.7 macOS app ran with a separate profile on an Intel Mac. The window title and Chromium user agent both reported Obsidian 1.8.7 during the test. Obsidian downloaded a newer app package in the background, but the test session was not restarted.

The vault trusted and enabled Marginalia; the plugin unpacked its payload and loaded without a console error during activation. The **Open AI Partner** command opened the chat view. The **New Word document** command created `Marginalia/Documents/Untitled document.docx`, opened Marginalia's Word editor, and the DOCX passed `unzip -t`. Marginalia's settings tab rendered without a console error.

This smoke test supports keeping `minAppVersion` at 1.8.7 for these desktop paths. It did not test a model call, every document format, a restart, or Windows and Linux. Those paths still need their own checks before claiming full compatibility.

## Open before submitting

- Obsidian's review must accept a plugin writing its own bundled files into its folder (not downloading). Copilot for Obsidian is listed and runs local processes, but unpacking has not been confirmed.
- Not yet tested on Windows or Linux.
