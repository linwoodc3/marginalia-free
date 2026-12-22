# Report design references

Two working examples kept as the reference for how Marginalia's report
pages ([src/agent/reportPages.ts](../../src/agent/reportPages.ts)) should look
and behave. Open either file in a browser; both work offline.

| File | What it is | Take from it |
| --- | --- | --- |
| [swd-gallery.html](../../assets/swd-gallery.html) | 30 chart patterns (from Gearhead), each with "use when" and the Storytelling with Data rule it follows. Loads d3 from `vendor/d3.v7.min.js`. | **Which chart for which question**, and the colour rule: grey for context, red only for the focal item. Patterns the reports don't use yet: dot plot with a benchmark line, boxplot, dumbbell, slopegraph, bullet graph, big number + table, text block with one emphasised phrase. Click-to-focus (fade everything else) and per-chart SVG/PNG export. |
| [report-scaffold.html](report-scaffold.html) | A complete spec-driven report: one JSON spec (masthead, executive summary, key figures, figures, tables, caveats) rendered by one `build()` function. 19 chart types. Self-contained (Literata font, D3 7.9, d3-sankey inlined). | **Structure and polish**: semantic colour tokens with measured WCAG contrast in both themes; bottom-line-first summary of expandable findings, each with a sparkline and key number; a key-figures row with one lead number; data tables with right-aligned tabular numbers, one highlighted row and a totals footer; a standing caveat box; structured hover readouts; print stylesheet (light theme pinned, controls hidden, "brief only" option); progress rail and jump navigation for long reports. |

## Skill delivery guides

Every enabled skill receives an artifact delivery guide through Marginalia’s
skill prompt. Existing skill instructions take priority. The guide identifies
the data fields, useful form, evidence limits and relevant gallery patterns;
it also says when chat or the actual requested file is enough.

Run `npm run catalogue` and open **Skill artifact guides** to browse the same
contracts in Marginalia’s house style. Native layouts and generic field/table
layouts are labelled separately. Gallery patterns are references, not a
requirement to chart a result or a promise that every pattern has a native
artifact builder.

The mappings live in
[skillArtifactGuides.json](../../src/services/skillArtifactGuides.json).
[Skill artifact coverage](skill-artifact-coverage.md) records the current
installed-skill audit and its refresh command. A new custom skill receives
a bounded generic guide automatically; add a specific mapping when its
output needs one.

## Already adopted in the report pages

- Economist conventions plus SWD colour discipline: red is reserved for
  what needs attention; everything else is grey.
- Headlines that state the finding; key numbers row; "fix or confirm first"
  list with background notes folded away.
- Light and dark themes, offline d3, reduced-motion support.
- Data tables with right-aligned tabular numbers, and a print stylesheet
  (from the scaffold).

## Shared renderer and catalogue

The report pages now use `src/agent/viz/viz.ts` and its bundled D3 runtime.
A `ReportSpec` supplies the headline, key figures, checks, and blocks;
`FigureSpec` supplies each chart. The library has 25 forms, shared light/dark
styles, table twins, hover/focus readouts, SVG/PNG exports, and motion rules
that honor reduced-motion settings. Anthropic Sans is embedded for offline use.

[The generated chart catalogue](marginalia-chart-catalogue.html) contains 51
figures with realistic, tiny, empty and awkward inputs. Regenerate it with:

```sh
node scripts/build-chart-catalogue.mjs
```

`marginalia_make_report` exposes structured report creation to the agent.
See [custom reports](../ANALYSIS_RUNTIME.md#custom-reports) for arguments and
automatic chart selection. Existing file readers also use this renderer.

## Calendar views

One renderer, [src/agent/viz/calendar.ts](../../src/agent/viz/calendar.ts),
draws every calendar: Marginalia's pages (`calendar` block and artifact
type), the visual gallery ([visual-gallery.html](../../assets/visual-gallery.html),
cards `cal_day` to `cal_year`) and the knowledge-work suite's fallback pages
(`kw_render.py`, block `calendar`). Seven views, with less detail as the
span grows: day, work week, week, 2 weeks, month, quarter, year. The view
fits the dates unless one is named. Overdue, due-today, flagged and
double-booked items carry the accent and a "!" (so colour is never the
only cue). Double-booked means two needed meetings that overlap directly.

Items with `lane: "copied"` (Cc, lists, large invitations, optional
meetings) are hatched and grey, never carry the accent, never count as
double-booked, and hide with "Copied or lists". `collapsed: "day"` or
`"week"` starts the calendar folded to one line (the day's meetings and
open time with a short agenda, or five work-week cells); Expand opens the
views. Labels put the title first; one-line events drop the time; every
item shows in full on hover and in the day panel.

`kw_render.py` follows the same rules in Python; both read
`knowledge-work/scripts/calendar_parity_cases.json` in their tests, so a
rule that changes on one side fails the other until it matches.

After changing `calendar.ts`, run:

```sh
npm run calendar
```

It rebuilds `vendor/calendar-views.js` (global `KWCalendar`), inlines it in
both gallery copies and copies it to the suite
(`knowledge-work/assets/calendar-views.js`). `test/calendarViews.test.mjs`
fails if any copy is stale.

## Knowledge-work artifact catalogue

`node scripts/build-artifact-catalogue.mjs [dir] [--accent "#f7e26b"]`
writes one page per artifact type, plus the states every type must handle
("Not known", "partly done", "nothing needs you", a page that failed its
checks), to a temp folder. Pages embed their font, so they are not
committed. Use them for screenshot review in light and dark.

## Licences

Everything bundled is permissively licensed: Literata (SIL OFL 1.1), D3
(ISC), d3-sankey (BSD-3-Clause). The scaffold refers to a
`vendor/licenses/` folder that did not come with this copy; add the
licence texts there before shipping anything built from it.


## Simple styles

The in-app visual gallery (`../../assets/visual-gallery.html`) includes **Simple bar style** and **Simple table style** as reusable visual examples. Each opens on the simplified style and has Before/After controls using identical sample values. The table demonstrates right-aligned numbers, explicit units, consistent precision, whitespace groups and reduced repetition. The bar example removes decorative borders, strong gridlines, shadows and competing colors. Both keep SVG/PNG export and reset. These are style examples, not additional chart-generation tool kinds. Design references: Darkhorse Analytics’ “Remove to improve” chart and table examples; the gallery uses original illustrative work-queue data.


**Simple map style** adds the same Before/After treatment for a choropleth. It uses existing Natural Earth state boundaries embedded for offline use, explicitly fictional percentage values, a fixed four-class ordered scale, subtle internal borders and a separate no-data key. The geographic scope is the contiguous U.S. plus D.C.; Alaska and Hawaii are excluded explicitly. Hover labels and an expandable table expose exact sample values. Both views preserve the values, class intervals, geographic scope and missing data. The finished map can be exported through the gallery's existing controls. This is a gallery style example, not a new map-generation tool.
