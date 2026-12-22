# Where everything comes from

Whatever Marginalia makes (an answer, a summary, a Word file, a deck, a PDF,
a report, a dashboard, a movie, or a skill's or plugin's output), the person
can see where each statement came from, and every cited source is real.

## Three kinds of statement

| Basis | Meaning | Shown as |
| --- | --- | --- |
| evidence | From a source the agent opened in this conversation, with the exact words | "From register.csv, row 14 (quote checked)" |
| inference | The agent's reasoning from named evidence | "Inferred from e1, e2" |
| general knowledge | The model's own background knowledge; no source | "General knowledge, not checked against a source" |

## What is guaranteed, and by what

Code decides, never a model ([src/agent/sourceCheck.ts](../src/agent/sourceCheck.ts)):

- **A file is real** when it exists where Marginalia may read it (the vault,
  or a folder the person allowed; see [ANALYSIS_RUNTIME.md](ANALYSIS_RUNTIME.md#files-outside-the-vault)).
- **A quote is real** when its words are in the file's current text: PDF,
  Word, PowerPoint, Excel, HTML or text, read by the bundled Node tools (no
  Python). Case, spacing and quote marks are ignored; the words and their
  order are not. A scanned PDF has no text, so its quote is reported as not
  checked.
- **A web address is real** when a tool opened it successfully, or a web
  search or page-reading tool returned it, in this conversation. Addresses
  that only the model wrote (in its answer, a shell `echo`, a sub-agent's
  text, or Marginalia's own tools) don't count.

What code cannot guarantee: that a summary or interpretation of a real source
is right. A real quote that only partly supports a claim must say so.

## Where it is enforced

| Output | Enforcement |
| --- | --- |
| Every conversation | The rule is in the agent's instructions (`SOURCE_INTEGRITY_GUIDANCE`) |
| Any claim | `marginalia_check_sources` tool, for agents, skills and plugins |
| Reports, dashboards, summaries, charts | `make_report` `spec.sources` are checked and listed in a folded "Where this comes from"; linked files and pages must be real; otherwise nothing is saved |
| Movies | `make_movie` refuses a missing source file, a quote not in it, or an address never opened |
| Word, PowerPoint, PDF | `docx-write`, `docx-write-rich`, `pptx-write`, `pdf-write` take `sources`; nothing is written unless all are real; a "Where this comes from" section (or slide) lists them |
| Every answer | After each turn, every file, note and web address cited in the answer and in files written that turn is checked; problems ("Not found", "Never opened by Marginalia, so it may not exist") show under the answer. A long answer that cites nothing says its content is the model's own knowledge |
| New skills | The skill author's guidance requires skills that cite to run the check |

Tests: [test/sourceCheck.test.mjs](../test/sourceCheck.test.mjs) and the
"refuse sources that are not real" test in
[test/analysisMcp.test.mjs](../test/analysisMcp.test.mjs).
