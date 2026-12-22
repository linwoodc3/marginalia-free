# SWD Gallery Patterns

Embedded guidance from the public storytelling with data chart guide and examples/makeovers pages, summarized for standalone skill use. Sources: https://www.storytellingwithdata.com/chart-guide and https://www.storytellingwithdata.com/makeovers, checked 2026-09-05.

## Chart guide inventory

The public SWD chart guide names this chart vocabulary: area chart, bar chart, boxplot, bubble chart, bullet graph, choropleth map, data table, dot plot, waterfall chart, flow chart, Gantt chart, line graph, pie chart, Sankey diagram, scatterplot, slopegraph, spider chart, square area chart, stacked bar chart, treemap, and unit chart.

Use that list as a menu of recognizable forms, not as permission to choose the flashiest one. Pick the form that matches the comparison:

- Rank or compare categories: bar chart, dot plot, or table when precise lookup matters.
- Show time: line graph for continuous time; slopegraph for two time points; Gantt for schedules; waterfall for sequential additions/subtractions.
- Show distribution: boxplot when spread and outliers matter more than individual labels.
- Show relationship: scatterplot for two continuous variables; bubble chart only when size encodes a necessary third measure.
- Show geography: choropleth only when place is the comparison; normalize rates so population does not masquerade as intensity.
- Show flow or hierarchy: Sankey for meaningful movement between stages; treemap or square area chart for part-to-whole when area reading is acceptable.
- Show process: flow chart when sequence or decision path matters more than numeric magnitude.
- Show progress against target: bullet graph when actual, target, and context bands all matter.
- Show countable units: unit chart when each unit has communicative value and the total is small enough to read.

## Makeover lessons to apply

Use these gallery-derived lessons as critique prompts:

- Make the point explicit. The audience should not have to infer the takeaway or recommendation from unlabeled marks.
- Do not hide the crucial finding. Change chart type, sort order, annotation, or emphasis when the important value is technically present but hard to retrieve.
- Control scope. A visual that answers too many questions usually answers none cleanly; split the story into separate charts or sequence the explanation.
- Convert dashboard exploration into a story when action is needed. Interactive filters help discovery, but a decision audience often needs a tailored presentation with fewer competing elements.
- Improve at the right level. Sometimes the fix is one label or highlight; sometimes it is document structure, chart order, or audience framing.
- Arrange intuitively and emphasize thoughtfully. Position related items together, align text with the data it explains, and use emphasis to show meaning.
- Prefer graphs over tables when the message is a pattern, trend, gap, or comparison. Use tables when lookup precision is the task.
- Resist packing everything into one graph. Use small multiples, separate panels, or staged disclosure instead of one overloaded view.
- Distinguish insight from call to action. A highlighted finding is not automatically a recommendation; name what the audience should do or decide.
- Design for the audience's end-goal. Exploratory charts serve the analyst; explanatory charts serve the recipient's decision.
- Trends are often easier to see in graphs than tables. Use a line graph or aligned time-series view when the shape over time matters.
- Under time pressure, prioritize audience, words, and graph choice before decoration.
- Connect related elements visually. Proximity, alignment, annotation, and consistent color should make relationships legible without a scavenger hunt.
- Use familiar charts when possible. A simple bar chart often beats a novel form because comprehension speed matters.

## Gallery check

Before finalizing a chart, choose the one gallery lesson that best describes the problem you are solving. State it to yourself in this form:

`This visual succeeds if it [makes the point clear / reveals the crucial finding / controls scope / turns exploration into a story / arranges intuitively / shows trend / connects related elements] for [reader] so they can [action].`

If no gallery lesson fits, the work is probably exploratory analysis, not an explanatory SWD deliverable yet.

## Runnable gallery

A standalone, offline HTML gallery implementing these chart forms in D3 (area, bar, boxplot, scatter/bubble, bullet, big-number, dot plot, waterfall, stacked bar, line) ships with this skill at [vendored/swd_gallery/swd_gallery.html](vendored/swd_gallery/swd_gallery.html), with its own vendored copy of D3 v7 at `vendored/swd_gallery/vendor/d3.v7.min.js` so it opens in a browser with no network access. Each chart demonstrates the focus/context color rule (gray for context, one accent color reserved for the focal finding) and click-to-focus interaction. Use it as a live reference when picking a chart type, or copy the folder as a starting point for a D3 build — see [d3-patterns.md](d3-patterns.md) for the underlying code patterns.
