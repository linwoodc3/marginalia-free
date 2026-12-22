# Translating Marginalia into one language

You translate Marginalia (an Obsidian plugin, an AI partner for knowledge work) into ONE
language, named in your task as `<lang>`. Work only inside the paths named here. Do not run
git, do not build, do not edit any other source file, and do not touch another language's files.
Repository root: the marginalia checkout (run commands from there).

## How the text must read

- Write as a careful native speaker would for software: short, plain, active, friendly; the
  way a well-made app in your language talks. Not word-for-word.
- Keep the English meaning exactly. Do not add or drop information, warnings or conditions.
- Keep untranslated: product and company names (Marginalia, Obsidian, Claude, Claude Code,
  Codex, ChatGPT, OpenCode, Gemini, Google, Microsoft, Word, Excel, PowerPoint, Outlook,
  GitHub, Ollama, LM Studio, Node.js, Python, R, MCP, API, Stripe…), file names and
  extensions (.docx, data.json), paths, URLs, commands, code, keyboard keys, model names.
- Keep every placeholder `{0}`, `{1}` … exactly once each; move it wherever your grammar needs.
- Keep the same line breaks (`\n`) and any leading or trailing space.
- Keep typographic marks that carry meaning: `…` on menu items that open a dialog, `→` in
  click paths, quotes around names.
- One term, one translation: before starting, read your language's entries in
  `src/services/*Copy.ts` and `src/services/uiCore.ts` (look for the `<lang>:` rows, where they
  exist) and reuse their words for the same ideas (vault, chat, project, access level,
  connector, skill, plugin, artifact, scheduled job, settings…). Where Obsidian itself has an
  official term in your language (vault, community plugins, settings, command palette), use it.
  Keep a short glossary for yourself and stay consistent across every batch and every page.
- Arabic: right to left; keep Latin names and code as they are, with no direction marks.

## Part 1: interface text (everyone)

1. `node scripts/i18n/locale.cjs batches <lang>` lists what is left as
   `src/i18n/work/<lang>/todo-NNN.json` (arrays of English keys).
2. For each `todo-NNN.json`, write `src/i18n/work/<lang>/done-NNN.json`: one JSON object,
   English key → translation, covering every key in that batch. Write valid JSON (escape `"`
   and `\n` correctly). Some keys are short labels (a button, a column), some are whole
   sentences; translate each as text a person sees on screen.
3. After every few batches run `node scripts/i18n/locale.cjs merge <lang>`. It merges valid
   entries and lists rejected ones with the reason; fix those in the done file and merge again.
4. Finish when `node scripts/i18n/locale.cjs check <lang>` prints `missing 0; invalid 0`.

## Part 2: feature tables (Traditional Chinese `zh-TW` only)

`src/i18n/work/<lang>/tables-en.json` lists 35 small tables: `{ file, line, done, source }`,
where `source` is the TypeScript text of the table's English entry (an array or object of
strings, sometimes functions or template strings). Skip entries whose `done` already contains
`<lang>`. Write `src/i18n/work/<lang>/tables-done.json`: an array of `{ file, line, source }`
with `source` being the same TypeScript value translated: identical shape, keys, order,
length, function parameters and `${…}` expressions; only the human-readable string content
changes. Use single quotes in the TypeScript and escape any `'` inside them. Do not insert it
into the source files yourself; it is merged later.

## Part 3: help pages (everyone, after Part 1)

Translate these 17 English pages from `docs/user/<slug>.md` into
`docs/user/translations/<lang>/<slug>.md` (overwrite any existing file):
ai-setup, audience-faqs, chat-and-files, connections, for-it-admins, getting-started,
install-update-remove, license-and-billing, own-models-and-network, plans-and-data,
privacy-and-security, pro-features, reference, scheduled-jobs, team-features, troubleshooting,
and README is NOT included.

- First line after the title: one italic note in your language saying this page is an
  AI-drafted translation not yet reviewed by a native speaker, that the English page is
  authoritative, and that the screenshots show Marginalia in this language. (Do not say that
  buttons stay in English: they are translated now.)
- Names of Marginalia buttons, menus and settings in **bold** must be exactly what the app
  shows in your language: look each one up in `src/i18n/locales/<lang>.json` (the English is
  the key) or in the `<lang>` rows of `src/services/*Copy.ts` / `uiCore.ts`. Obsidian's own
  menu names (Settings, Community plugins) use Obsidian's official translation.
- Keep the Markdown exactly: headings, lists, tables, `<details>`/`<summary>`, code blocks
  (do not translate code), link targets (translate only the link text), image paths
  (`images/…` stays the same), and HTML tags.
- Same plain, active, conclusion-first style as the English.

## When you finish

Report: number of keys merged and the `check` line; for zh-TW whether tables-done.json covers
every entry; the list of help pages written; and any English text you think is wrong,
ambiguous or not meant for people (for example SQL or code that slipped into the keys:
translate it as the identical English text and list it).
