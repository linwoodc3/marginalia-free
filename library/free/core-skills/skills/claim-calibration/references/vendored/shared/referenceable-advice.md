<!--
Vendored reference for standalone skill installs.
Canonical source: shared-references/referenceable-advice.md
Canonical SHA-256: 2e890f54f4b3490da6dde54272adaaa81345fa464b684e14985c698360e65d95
Regenerate with: python3 skills/scripts/sync_vendored.py
-->

# Referenceable Advice

Use this standard when a response gives specific advice, a factual basis for a recommendation, an analytic judgment, or a claim the reader may need to verify later. The goal is prose that is inverted-pyramid, active, scannable, plain, and referenceable.

## Core Rule

Lead with the answer, judgment, or recommended action. Then give the evidence that supports it. Put details, caveats, and method after the point.

Every evidence-bearing sentence should point back to its basis:

- For external documents or web sources, end the sentence with `(Source N)` or `(Source N, Source M)`.
- For local files, cite `path:line` when available.
- For command output, cite the command or artifact name in the sentence.
- For screenshots, traces, or logs, cite the artifact path or describe where it was saved.
- For user-provided facts, attribute them as user-provided rather than source-supported.
- For inference, label it as inference and cite the evidence that supports it.

Do not cite common knowledge, purely connective prose, or your own recommendation unless the recommendation rests on specific evidence. When in doubt, cite the factual sentence, not every sentence around it.

## Source-Key Citation Modes

Use source keys when working from numbered source packets, research results, or fetched documents.

Mode 1, provenance anchor: use when source identity does not affect interpretation.

`[Fact] (Source N).`

Mode 2, document identity: use when the document, version, dataset, or year matters.

`[Fact], according to [Clean Short Title Year] (Source N).`

Mode 3, institutional voice: use when who is speaking changes interpretation, especially for governments, militaries, institutions, analysts, intent, posture, behavior, or competing claims.

`[Institution] [verb] [claim] (Source N).`

Default to Mode 3 for analytic, policy, national-security, institutional, or contested claims. Downgrade only when the sentence is purely definitional, chronological, or technical and source identity does not affect interpretation.

## Attribution Discipline

Use natural attribution and vary verbs. Good verbs include `according to`, `reports`, `indicates`, `shows`, `documents`, `records`, `states`, `finds`, `assesses`, `argues`, `frames`, and `characterizes`.

Avoid vague attribution:

- `recent reporting indicates`
- `reporting and analysis show`
- `multiple sources suggest`
- `several reports indicate`
- `available evidence shows`
- `according to various reports`

Name the source, institution, document, file, or source key instead.

Use clean titles or organization names, not raw hashes or opaque IDs, unless the opaque ID is the only stable identifier.

## Multi-Source Rule

Group citations only when every listed source supports the same factual claim. If sources diverge, split the claims into separate sentences with separate citations.

After the first full attribution in a section, later sentences using the same source may use the short source key only. Reintroduce the full attribution at a new section or when source identity matters again.

## Local Work Rule

For code, docs, UI, QA, packaging, or workflow advice, make the pointer usable:

- Cite files as `relative/path.ext:line` or clickable file links when the platform supports them.
- Cite exact commands for verification claims.
- Cite artifact paths for screenshots, logs, generated reports, or bundles.
- Say `not verified` when no source, file, command, or artifact supports the claim.

## Foreign-Language Source Rule

When source material contains foreign-language text, present the original phrase followed by an English translation. Only include phrases that genuinely appear in the source.

Format: `original phrase` (English translation).

## Scannable Advice Shape

Use this order unless the user asks for another format:

1. Recommendation or judgment.
2. Evidence that supports it.
3. Action steps or options.
4. Limits, uncertainty, and what would change the advice.

Use active voice, concrete nouns, and short headings. Keep paragraphs short. Prefer bullets for multiple actions, risks, or evidence lines. Do not bury the answer under method.
