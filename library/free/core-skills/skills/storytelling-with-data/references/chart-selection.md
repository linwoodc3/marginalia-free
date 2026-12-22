# Chart selection guide

Match the chart to what the audience needs to compare, not to what looks impressive. Cole Nussbaumer Knaflic's "go-to" set covers nearly everything an explanatory chart needs.

## The go-to charts

| Chart | Use when | Avoid when |
|---|---|---|
| **Simple text / big number** | The whole point is 1–2 numbers. Just set the number large and bold with a one-line label. No chart needed. | More than ~2 numbers matter, or the numbers need comparison context. |
| **Table** | The audience needs to look up specific values across categories, or values are heterogeneous (different units). Use sparingly — tables make everyone read, not see. | The point is a trend or comparison shape — use a chart instead. |
| **Bar chart (horizontal or vertical)** | Comparing discrete categories. The default workhorse. Always start the value axis at 0 — a truncated axis on a bar chart visually lies about magnitude. | Comparing more than ~7–10 categories at once (sort and/or filter to the ones that matter); showing continuous time (use a line instead). |
| **Line chart** | A continuous trend over time, especially with many points. Direct-label the lines instead of using a legend when there are only a few. | Comparing unordered categories; fewer than ~4 time points (use a bar chart or slopegraph instead). |
| **Slopegraph** | Comparing exactly two points in time (or two conditions) across multiple categories — shows rank/magnitude change per category at a glance. | More than 2 time points, or too many categories (lines become an unreadable tangle — cap around 8–10, or highlight only the ones that matter). |
| **Scatter plot** | Showing the relationship/correlation between two continuous variables. | One variable is categorical — use a bar chart; more than two variables need showing — consider size/color as a third preattentive channel, sparingly. |
| **Heatmap** | Showing magnitude across two categorical dimensions (e.g., day × hour) where the pattern matters more than exact values. | Precise value reading matters — pair with a table or direct labels. |
| **Area chart** | Rare; only for part-to-whole over time with few (≤3–4) series, and only when the whole matters as much as the parts. Stacked areas are hard to compare after the first series — prefer small multiples of line charts instead in most cases. | More than a handful of series, or when individual-series trend comparison matters (stacking distorts it). |
| **Small multiples** | Comparing the same metric across many categories/segments — repeat one simple chart form side by side with shared axes instead of cramming everything into one chart. | Underused by default — reach for this before adding a second axis or a legend with 8 colors. |

## What to avoid, and why

- **Pie and donut charts** — humans are poor at judging angle/area, so comparisons are guesswork. Use a sorted bar chart instead; it's always at least as clear.
- **3D effects** — perspective distorts perceived size/position of every element. Never use 3D for anything except literal 3D spatial data.
- **Secondary/dual y-axes** — invites the reader to draw a false correlation between two series that happen to be scaled onto the same plot. Prefer two small-multiple panels stacked vertically with a shared x-axis instead.
- **Stacked bar/area charts with many segments** — only the bottom segment (or the one against a fixed baseline) is actually comparable across bars; the rest float on a variable baseline. Fine for ≤3 segments where only total and one highlighted segment matter.
- **"Data fashion"** — gradient fills, drop shadows, clip art, decorative background images, more than ~2–3 colors in a categorical palette. If a color isn't distinguishing something the audience needs to tell apart, remove it.
- **Word clouds** — size ≈ frequency is imprecise and non-comparative; use a sorted bar chart of top terms instead.

## Quick decision path

1. Is it really just 1–2 numbers? → Simple text.
2. Categorical comparison, no time dimension? → Bar chart (sorted, axis at 0).
3. Trend over time? → Line chart (or slopegraph if only 2 time points).
4. Relationship between two continuous variables? → Scatter.
5. Many categories × many segments, magnitude-only? → Heatmap.
6. Comparing the same shape across many groups? → Small multiples, not one crowded chart.
