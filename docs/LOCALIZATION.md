# Marginalia localization: release gate

## Decision and reader

Marginalia must not call a language “complete” because its switch changes the model prompt or a few headings. A desktop Obsidian user needs to install the plugin, connect a runtime, understand what it can read and change, finish a document task, inspect the result, and recover from an error in the chosen language. Free and Pro use the same source and need the same baseline language quality.

ROAM for the user-facing copy:

| Part | Decision |
| --- | --- |
| Reader | A desktop Obsidian user who may know little English and may have no terminal experience. A Pro buyer repeats source-heavy review and document work. |
| Objective | Make setup, safe use, verification and recovery understandable without translating the user's own source material unexpectedly. |
| Action | Select language, finish setup, try one real task, inspect the saved result; upgrade only when the Pro workflow solves a recurring need. |
| iMpression | Clear, careful, inspectable and honest about model cost, permissions, translation limits and what was actually saved. |

## Market choice

The existing eight interface choices are English, Spanish, French, German, Brazilian Portuguese, Japanese, Simplified Chinese and Modern Standard Arabic. Keep these as the initial completion target. Korean, Italian and Traditional Chinese are strong candidates for the next fully reviewed packs; Hindi, Indonesian and Turkish are candidates for a later demand test. This is a prioritization hypothesis, **not a forecast of paid sales**. Country GDP and internet reach are only broad proxies; there is no verified Marginalia conversion or willingness-to-pay data by language. Obsidian itself offers interface language settings, so the plugin should respect that preference when set to “Follow Obsidian.”

Sources: [Obsidian language settings](https://obsidian.md/help/language), [World Bank GDP](https://data.worldbank.org/indicator/NY.GDP.MKTP.CD), [World Bank internet use](https://data.worldbank.org/indicator/IT.NET.USER.ZS).

## Current measured gap

Run `npm run audit:i18n` from this directory. On 2026-12-01, a clean snapshot of the staged localization changes found **1,428 direct UI text candidates and 904 possible surfaced errors across 156 TypeScript/TSX files**. The possible errors include internal exceptions; each needs a call-path check before translation. This is a lower bound: templates, dynamic messages, generated HTML, documents, videos, CSS content and release instructions need separate review. The largest files are `src/settings.ts` (373 direct UI candidates), `src/view.ts` (192) and `src/previewView.ts` (118). Run `node scripts/audit-localization.mjs --json` for file, line, surface and text. `npm run audit:i18n:check` exits nonzero while any candidate remains; it is a release check, not proof that the inventory catches every visible string.

The provisional first-run pass now covers runtime detection and the official download link, the default Word request form, all offered file formats and their limitations, the shared design picker, the basic provider connection form, the four access levels, the primary approval choices, outside-file destination, offline approval explanation and known guarded warnings, connection retry, and key Word preview, export and recovery controls. It does **not** pass the full ROAM task yet: the tour example, advanced provider settings, remaining approval receipts and batch controls, installer instructions, and Pro workflows still expose English. Do not use a successful build or catalog test as evidence of complete localization.

The single Marginalia language setting now controls the interface, default reply language, new document language and movie caption language. Reply and document overrides sit under “More language choices.” Existing installations using the former defaults (“match my message” and “match source”) migrate to the master setting; explicit newer overrides remain. The chat strip, project creation dialog, artifacts dialog and Plugins panel controls have provisional translations in all eight locales. The access-level guide, saved-approval controls, hidden-location settings, keep-originals controls and Word template control now have provisional copy too. User-created project and file names remain as written. Plugin and skill names and descriptions are supplied by each plugin, and many are still English. Plugin-provided descriptions, detailed connection inspection, other advanced settings and pop-ups still contain English. These remain release blockers for a claim that every surface is translated.

On 2026-12-01, a clean personal build from the last committed source plus the access UI changes was loaded in Obsidian on macOS. A Spanish switch showed the translated access guide, hidden-location and keep-originals controls, saved-approval actions, and Word template control. The original Follow Obsidian interface choice was restored; the requested master reply/document defaults remain. This check did not create a document or exercise an error path. Windows and Linux remain unverified.

On the available Intel Mac, Obsidian 1.15.1 was launched and resumed an existing research vault without the test control port. The running UI was inspected read-only; the changed build was not installed or exercised there. No Windows or Linux Obsidian runner was available in this workspace. Static checks and edition builds cannot substitute for those walkthroughs.

A live Obsidian check on 2026-11-29 loaded the current personal build. Spanish and Arabic settings switched; Arabic used right-to-left direction. The creation chooser and design sample exposed English text, which was then localized in all eight catalogs. A second live Spanish check confirmed the chooser descriptions and sample chart text. A further chat-shell pass translated the composer input, Send and Stop, key history controls and first creation buttons; a live Spanish switch confirmed Send, the placeholder, the creation button and export tooltip update without restarting. The test form was closed and the original Follow Obsidian setting restored. This check did not create a document or exercise an error path.

The history list now localizes its date groups, project headings, empty states and archive controls on language change. A 2026-12-01 live Spanish switch confirmed translated project and date headings, header Create and More labels, and conversation search. Pop-up menu entries were verified by catalog tests and source inspection; the live helper did not hold the pop-up open for a visual check. A further live Spanish check confirmed the chat and settings default-model selectors; an Arabic check confirmed right-to-left history, the Create control and the model selector. The original Follow Obsidian setting was restored. Dynamic submenu titles and advanced section controls remain to be translated. Header create and save menus, chat action menus, and 13 advanced settings selectors have provisional copy for all eight locales. Many advanced control names, descriptions, notices, and Pro dialogs remain in English. The current `src/services/uiCore.ts` catalog translates the core shell; it does not cover every candidate. The language switch must keep stating that detailed workflows still contain English until the gates below pass.

“Follow Obsidian” uses English when Obsidian reports a language or regional variant without a matching pack. In particular, Traditional Chinese is not relabeled as Simplified Chinese, and European Portuguese is not relabeled as Brazilian Portuguese. Add the distinct packs before claiming support for those readers.

## Required coverage before a locale is called complete

1. **Setup and sale:** first-run path, edition and pricing copy, runtime and dependency installation, provider sign-in, permissions, failure and retry.
2. **Daily work:** Settings, chat composer, history, menus, all dialogs, empty and loading states, notifications, keyboard and screen-reader labels.
3. **Deliverables:** Word, Excel, PowerPoint, PDF, reports, previews, saved HTML, movie player, movie captions and transcript, exported error text and prompts that shape generated copy.
4. **Meaning:** preserve quotes, source passages, identifiers, paths, citations, code, numbers and names; distinguish translated text from the original; never claim a translation has been reviewed when it has not.
5. **Locale behavior:** Arabic right-to-left layout, punctuation and mixed Latin text; Chinese script choice; Brazilian versus European Portuguese; dates, numbers, sorting, wrapping, input methods and font glyph coverage.
6. **Verification:** a catalog coverage test; an untranslated-string audit with every exception documented; native-speaker review of task flows and terminology; a real Obsidian walkthrough on Windows, macOS and Linux where available; Free and Pro builds and regression tests.

The English string is the source of truth for code review. Keep a glossary for terms such as *vault*, *source*, *citation*, *original*, *tracked changes*, *access level*, *runtime*, *provider* and *model*. Mark terms **provisional** until a native reviewer approves them. Do not publish machine or model drafts as professionally reviewed translation.

## Maieutic checks at each surface

- Can a person who does not read English complete the next action without guessing?
- Does the translated label describe what the control really does, including cost or file changes?
- If a command fails, is the cause and next action understandable in that language?
- Does switching language change only interface copy, or does it unintentionally rewrite user content or source citations?
- Can the user verify that a saved file, caption or answer is actually in the language requested?
- Does the choice still work offline and before model sign-in?

An “all languages” release should fail when any of these checks fails on a primary path. Add new language choices only with a complete, reviewed pack; use a clearly labeled partial state during development.
