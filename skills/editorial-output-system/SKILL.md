---
name: editorial-output-system
description: Shared design choice, Storytelling with Data rules, instruction ledger and render QA for everything Marginalia makes for people to see - PowerPoint, Word, PDF, report and dashboard pages, HTML charts, interactive movies and MP4. Use with the format's own skill whenever a deliverable's look, style ("Economist/Reuters/NYT style", "our brand colours", "make it professional") or explicit visual instructions matter.
metadata:
  version: 1.1.0
  updated: 2026-10-18
---

# Editorial output system

One design choice, one set of rules, every format. The format's own tool makes the file; this skill decides how it looks and how you prove it does what was asked.

## 1. Choice, not coercion

Five profiles: **Economist-inspired**, **Reuters-inspired**, **NYT-inspired**, **Custom**, **Choose for me**. If the person named a style or colours, apply them and don't ask again. If not, and it matters, offer the five in one line or use Choose for me; the tool returns which profile it chose and why, and you say so in one line so they can switch. The Design picker in Marginalia's create and movie dialogs offers the same five, previewed on identical content, and remembers the choice.

Precedence: element > artifact > project > saved preference > Choose-for-me suggestion. An explicit colour, font or effect always beats a preset. A profile switch changes visual tokens only, never facts, numbers, citations, order, the person's words or interactions. These are inspired-by idioms: no publication names, logos, mastheads or proprietary fonts in the output.

| Where | How to pass it |
| --- | --- |
| Movies | `marginalia_make_movie` spec `design: {profile, overrides?, requirements?}` (see video-creation) |
| Reports, dashboards, charts | `marginalia_make_report` spec `design: {profile, overrides?}` (or `style`) |
| Word, PowerPoint, PDF | doc-tools `docx-write`, `docx-write-rich`, `pptx-write`, `pdf-write` args `design: {profile, overrides?, requirements?}` (or `style`) |
| Excel | not styled (the workbook writer doesn't style cells) |

Custom `overrides`: `{background, surface, ink, muted, accent, font: sans|serif|mono, base?: economist|reuters|nyt|clean}` as hex. They are kept exactly; when an accent is too light to read as text, words use a readable shade of the same hue and the accent stays on marks. Profiles are recorded in file metadata (`marginalia.editorial/1 profile=...`).

## 2. Storytelling with Data, every time

1. The title states the conclusion in plain words, never a topic.
2. Grey for context; the accent only on the one thing the viewer must see, and the words about it in the same colour.
3. Label data directly; no legends to decode.
4. Remove clutter: no gridlines, borders, 3D, shadows or ornament that carry no information.
5. Maximum purposeful contrast: dark ink on a plain ground.
6. Annotate at the point: say what to notice right where it is.
7. One idea per view; the first second should tell the reader what it means. Nothing cut off: wrap, shorten or split instead.

The renderers enforce what they can (grey context, accent focus, matching annotation colour, contrast edges, wrapping instead of ellipses, a context veil on movie screenshots); the tools warn on the rest.

## 3. The request is a contract

Record every explicit instruction as `requirements: [{id, exactRequest (their exact words), priority: hard|preference|default, scope?, kind?, acceptanceTest}]`. The tool returns each one's status and a `ledger` line. Semantic checks come from the spec; render checks stay **unverified** until real output has been looked at. Never report a hard requirement as met when it failed or was not checked.

Formats cannot all do the same things, and the ledger says so: a document or deck **cannot type, animate or play a time-lapse**. Give a truthful still equivalent (numbered states, before/after) and offer an interactive movie or MP4 companion; never claim the effect. "Typing" is characters appearing by frame, never a fade. "Time-lapse" is real ordered states, never a camera move. "Highlight this" means a box on the target's own pixels.

## 4. Standalone and offline

Every page handed to a person is one self-contained file: fonts, data, images and d3 inlined, no CDN, no `vendor/` folder beside it. After writing an HTML page, run doc-tools `html-standalone {inputPath}`: it inlines Marginalia's embedded d3 (one canonical copy) and lists anything else still loading from outside, writing a new "(standalone)" file so the original is kept.

## 5. Render, look, repair

Render the real output and look at it before calling it finished: movie stills (`exports: ["stills"]`, `stillFrames`), every slide, every page. Check cut-off text, overlaps, contrast, the focus being the only loud thing, sources visible, and each requirement. Fix the scene or slide, not the whole artifact. Say plainly what was and was not visually checked.

See `references/presets.md`, `references/instruction-contract.md`, `references/quality-gates.md`, `references/design-schema.json` and `adapters/` (pptx, document, html, movie).
