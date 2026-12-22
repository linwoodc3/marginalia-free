# Handoff: Marginalia daily work templates

Paste this whole file to the coding agent, with the `design/` folder and `episode-format.md` placed in the repo (suggested: `docs/template-design/`). Everything below is written to the agent.

---

You are picking up a design effort for Marginalia (an Obsidian plugin for knowledge-worker human-AI pairing) and its bundled knowledge-work plugin suite. The design work happened in a separate session that could not see this repo, so treat every file path below as "seen in a copy; verify before relying on it." Your job is to turn the agreed templates into working code, find where the design and the code disagree, and build out further templates in the same system.

## How to work

1. **Read before you write.** Do Phase 0 completely and report back before changing code.
2. **Applied is not verified.** Every claim in your reports is one of: verified (you ran it, rendered it, or read the code), inferred, or not checked. Say which. Never call a check passed that you did not run.
3. **Ask only when the answer changes the work**; otherwise make the reversible call and say what you chose.
4. **Small, reviewable commits.** One concern per commit. Do not reformat files you are not changing.
5. **Constraints that do not bend:** Marginalia ships to an air-gapped network. No new dependencies without asking; everything works offline; fonts and scripts stay bundled. Escape all untrusted content (email, file text, names). Keep existing data contracts backward compatible (the `status`, `actions` and `calendar` page specs, the obligation store, brag sheet files). Windows and macOS both matter. Interface copy is plain language, sentence case, specific verbs.

## The design materials

- `design/*.dc.html`: one file per artboard from the design canvas. These are not runnable app code. Each is HTML with `{{holes}}`, `<sc-if>` and `<sc-for>` tags, and a `renderVals()` method that computes the data and styles. Read them as visual and behavioral specs: layout, copy, states and interactions.
  - `Main`: the system (one page grammar, four daily jobs, shared record).
  - `Lanes`: lane rules, priority ladder, calendar rules, the questions each page asks, build requirements.
  - `Now`: the current morning roll-up as specified (reconstructed from `page-spec.md` and the sample `ic-morning-rollup.json`), with its problems.
  - `GoodMorning`, `GoodMorningManager`: proposed Good morning at two altitudes.
  - `DueOuts`, `CloseOut`, `BragSheet`, `Episode`: proposed pages.
  - `ItemRow`: the shared item row anatomy, open-original mapping, edit modes, history rules.
  - `Calendar`: a working mock of the shared calendar block. Its `renderVals()` is a deliberate port of the renderer's logic plus the proposed changes; use it as the reference implementation for Phase 1.
- `episode-format.md`: the proposed episode note format, written to sit beside the suite's `brag-sheet-format.md`.

## Files in the repo to read first (Phase 0)

Verify each exists; report any that do not.

- `docs/report-design/README.md` (report and calendar conventions), `docs/report-design/skill-artifact-coverage.md`
- `src/agent/viz/calendar.ts` (the one calendar renderer; built to `vendor/calendar-views.js`, global `KWCalendar`, copied to the suite by `npm run calendar`; test `test/calendarViews.test.mjs`)
- `src/agent/viz/viz.ts` (report renderer and its colour tokens), `src/agent/reportPages.ts`
- `src/agent/artifactGuidance.ts` (Marginalia's role page types), `src/services/skillArtifactGuides.json`
- `src/services/vaultLayout.ts` (`MARGINALIA_FOLDERS`), `src/services/outsideCopies.ts`, the preview view (`previewView.ts`), document review and tracked-changes code
- The obligation store (`obligations.sqlite`, `obligation_store.py`, the `--apply-page-changes` path)
- Knowledge-work suite: `references/page-spec.md`, `references/artifact-design.md`, `references/brag-sheet-format.md`, `references/autonomy-policy.md`, `scripts/kw_render.py` and its tests; skills `morning-rollup`, `end-of-day-rollup`, `manage-obligations`, `brag-sheet`, `find-vignettes`, `capture-work`, `star-performance-vignettes`, `email-catch-up`, `closeout` (Review Coordination), `year-notes`; the Year Notes native reference (`year-notes-native.md` or equivalent)
- `docs/EMAIL_CALENDAR_WIRING.md`

**Phase 0 output, before any code:** a short gap map with, for each decision below, what the code does today, the difference, the files that would change, and risk. Also answer the open questions you can answer from the code. Then stop and wait for approval of the plan.

## Decisions already made

Status: **Decided** means build it; **Proposed** means build it behind a clear seam and flag it; **Open** means ask.

1. **One page grammar (Decided).** Every daily page uses six slots in order: header (page, date, who it's for, freshness, lane counts, one-line calendar); one line that names the first thing to do, never a topic; a focus band with at most three items that are the person's own, on the only tinted surface; the working list using the shared item row; folded groups with counts and a reason (copied, team on track, waiting, done); sources, with what was not checked. The level (individual contributor, manager, manager of managers, executive) changes what fills the slots, not the layout, following the `morning-rollup` level table.

2. **Item row (Decided).** Done control; title in the person's words, verb first; lane label plus a reason in words; source as a link that opens the original in its default app (Outlook message, Word or Excel file, Obsidian note, calendar event, chat thread, web page); due in words near today; a history hint only when something happened (moved, handed off, asked twice); goal tag only when one is set; one main action named for what it opens. Done, Move date, Hand off, Edit here and Open in Word sit under More. Drafts open unsent; nothing is sent by the agent.

3. **Lanes (Decided).** Every item carries `lane`: `to_you`, `team` or `copied`, plus a one-line `lane_reason`, assigned from routing facts, never tone:
   - To you: in To, named with an ask, promised by the person (sent mail, notes), assigned, their meeting or they present.
   - Your team: sent to the team alias; shared team work owned by someone else; from the person's chain to a group they are in.
   - Copied: Cc, mailing lists (List-Id), broadcasts, invitations to 25 or more people, threads they are only on.
   - Copied moves up when it names the person with an ask, changes a date or rule they depend on, matches an open item, or fits a stated goal (as an opportunity). Bulk mail addressed To the person moves down.
   - When routing and content disagree, the page asks once; the answer is stored as a rule and reused (rule store needed).
   - Priority: to you and someone blocked; to you and due today or overdue; the person's marked "one thing"; to you and serves a goal this week; team at risk with their part named; one opportunity; everything else folded.
   - Items from the copied lane never become due outs without the person's yes.

4. **Questions that draw out judgment (Decided).** At most two per page, each skippable with a default, only when the answer changes the page, never asking what the record already says; answers become rules. The set is listed on the `Lanes` board (one thing today; is this yours; which only you can do; moved twice: still yours; copied-thread drift at close out; work nobody asked for; evidence target for a quiet goal).

5. **Opportunities (Decided).** Only when tied to a goal, feedback or training gap, named on the item; at most one per morning and three per week; always below the person's own work, never in the focus band; show time cost and the evidence it would create; "Not this time" is final for that item.

6. **Calendars (Decided, with renderer changes).** Every roll-up carries a calendar that is collapsed by default: a one-line day strip (or work-week cells) plus a short agenda of the day's items with full titles. Expand opens the shared renderer's views: Good morning day, work week, month; Due outs 2 weeks, month; Close out tomorrow, work week; Brag sheet month, quarter. Changes to `calendar.ts`:
   - `lane: "copied"` items draw hatched and grey, are never hot (red), and never count as double-booked. Today the renderer marks every overlapping undone meeting as double-booked (the `dt()` clash logic), so an optional large-list meeting overlapping a needed one turns both red. Fix that.
   - A "Copied or lists" toggle beside the kind filters.
   - The collapsed strip and agenda as a first-class mode.
   - Readable labels: title first, time second and dropped on one-line events (position shows time); a minimum event height of one readable line; line clamping by available height with "…"; full text on hover and in the day panel; month items up to two lines; titles in work-week cells.
   - Rebuild with `npm run calendar`; extend `test/calendarViews.test.mjs` for lanes, clash exclusion, the strip and truncation.
   - Change the `page-spec.md` rule "never add a calendar for consistency alone" to "roll-ups always carry the one-line strip; the full grid opens on request."

7. **House style (Decided).** Follow `docs/report-design`: red only for what needs attention, grey for context; headline states the finding; a key-numbers row (3 to 4 numbers, alert tone only for real attention); neutral action buttons; links in ink with underline. The design files use `#E3120B` red and assumed greys; **replace them with the real tokens from `viz.ts`** and report the mapping.

8. **Episodes (Proposed; format in `episode-format.md`).** An episode is the story behind several brag entries, possibly across fiscal years. One Markdown note per episode in `Career/Episodes/`, id `ep:xxxx`; entries keep their dated claims and point to the episode; nothing is written in both. Goals are year-qualified (`FY2027.G2`); competencies come from the person's discipline list (to be supplied) and are listed only with evidence; the career record's skills list becomes the competencies index pointing to episodes. Threads join by reply chain or by the same document (match file identity, not just name); topic-only matches are asked once. Evidence is linked, not copied; short cited quotes only; content hash with links where the host allows. Superlatives and unstated numbers stay under "Claims to back" until answered. Rebuilds propose changes and never overwrite the person's text. Add an `episode` page type (Marginalia and `kw_render.py` fallback) and the `Episode:` line on brag entries.

9. **Markdown is the store; people work in pages, Word and Outlook (Decided).** Episodes and brag sheets open in Marginalia's page view by default, never Obsidian's Markdown editor. Store `Career/` under Marginalia-managed folders. Buttons read "Edit here" and "Open in Word"; the raw note sits behind More. **Required new capability:** a Markdown → Word → back round trip: export the note to `.docx`, the person edits in Word, Marginalia reads the edits back as tracked changes to accept into the note, reusing the existing tracked-changes review. Treat returning Word as proposed changes, never a silent overwrite. Recommended: an appraisal export that fills the agency's own Word template. Not wanted: a second store in `.docx` or `.xlsx`.

10. **Naming clash (Decided).** `closeout` is already the Review Coordination skill. The daily page is the end-of-day roll-up. Propose names and change one of them; do not ship two things called close out.

11. **The loop (Decided).** Good morning → Due outs → Close out → Brag sheet, sharing one item ledger with one id per item for life and an append-only history (what, when, which page or person). Close out's "tomorrow starts with" becomes the next Good morning's first line. A finished item's trail becomes its brag evidence.

## Open questions (ask the person; do not guess)

- The competency list for each discipline.
- How mail is reachable on the work network (conversation ids, search, exported `.msg`/`.eml`, attachments).
- The native Year Notes schema: can it hold a long-lived record that entries link to? If yes, propose whether episodes live there with a Markdown copy.
- Whether Obsidian lets Marginalia hide its managed folders from the file list.
- Whether the work network's Word supports the tracked-changes round trip as the home setup does.

## Suggested phases (confirm after Phase 0)

1. **Calendar renderer** (decision 6), with tests and rebuilt copies; screenshots of each view in light and dark from the artifact catalogue.
2. **Lane model and rule store** (decision 3): fields on items, classification from routing facts, rule storage and application, tests with realistic and awkward inputs.
3. **Page types** (decisions 1, 2, 4, 5, 7): update the morning and end-of-day `status` layouts, `actions` for due outs, the brag sheet page, and add `episode`, in Marginalia's artifact renderer and the `kw_render.py` fallback; run `node scripts/build-artifact-catalogue.mjs` and review every state (nothing needs you, partly done, not known, failed checks).
4. **Word round trip** (decision 9).
5. **Skills and references:** update `page-spec.md`, `brag-sheet-format.md`, add `episode-format.md`, the affected `SKILL.md` files, `skillArtifactGuides.json` and the coverage audit; run the suite validator.

## Building more templates

After the core works, propose the next templates in the same grammar and ask which to build: meeting prep and meeting close, one-on-one (both sides), weekly share to a manager, report-up for each level, hand-off or delegate, an episode builder flow (point at a file or thread, review joins, answer claims), and a team status page for managers. Each new template reuses the item row, lanes, calendar block, house style and question rules; none adds a new layout without a reason stated in plain terms.

## What to report each time

Lead with the result. Then: what changed (files), what you verified and how, what you did not verify, any disagreement with these decisions and why, and the next step. End with one of: Ready, Ready with optional refinements, Needs specific correction, Do not proceed, Cannot determine.
