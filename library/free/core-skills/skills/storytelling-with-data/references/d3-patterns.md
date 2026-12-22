# D3 Patterns

Embedded D3 guidance for standalone skill use. Sources: official D3 by Observable docs for selections/data joins, scales, and axes: https://d3js.org/d3-selection/joining, https://d3js.org/d3-scale, and https://d3js.org/d3-axis, checked 2026-09-05.

## When D3 is the right tool

Use D3 when the chart is part of a web interface, needs custom interaction, requires staged annotation, or must bind changing data to SVG/HTML elements. Do not use D3 only because it is powerful; if the output is a static report figure, matplotlib/seaborn is usually faster and easier to verify.

An offline copy of D3 v7 ships with this skill at [vendored/swd_gallery/vendor/d3.v7.min.js](vendored/swd_gallery/vendor/d3.v7.min.js), alongside a runnable gallery of these patterns at [vendored/swd_gallery/swd_gallery.html](vendored/swd_gallery/swd_gallery.html) (see [swd-gallery-patterns.md](swd-gallery-patterns.md)). A deliverable page must be ONE self-contained file (it gets emailed, moved and opened on air-gapped machines): do not link `vendor/d3.v7.min.js` or a CDN. In Marginalia, write the page with a normal `<script src="vendor/d3.v7.min.js"></script>` tag and then run doc-tools `html-standalone` on it; that inlines Marginalia's embedded d3 and lists anything else still loading from outside. Elsewhere, paste the file's contents into an inline `<script>` block.

## Core build pattern

Use this structure for most explanatory SVG charts:

```js
import * as d3 from "d3";

const margin = { top: 24, right: 32, bottom: 36, left: 48 };
const width = container.clientWidth;
const height = Math.min(520, Math.max(320, width * 0.56));

const svg = d3.select(container)
  .append("svg")
  .attr("viewBox", [0, 0, width, height])
  .attr("role", "img")
  .attr("aria-labelledby", "chart-title chart-desc");

svg.append("title")
  .attr("id", "chart-title")
  .text(title);

svg.append("desc")
  .attr("id", "chart-desc")
  .text(description);

const plot = svg.append("g")
  .attr("transform", `translate(${margin.left},${margin.top})`);

const innerWidth = width - margin.left - margin.right;
const innerHeight = height - margin.top - margin.bottom;
```

Prefer responsive `viewBox` sizing over fixed pixel-only SVG dimensions. Keep margins explicit so labels and annotations do not collide with chart marks.

## Data joins

Bind data to the marks that represent it, then use `.join()` for enter/update/exit. Use a stable key when data can reorder; index joins are acceptable only for static, order-stable arrays.

```js
const bars = plot.selectAll("rect.bar")
  .data(rows, d => d.id)
  .join(
    enter => enter.append("rect")
      .attr("class", "bar")
      .attr("x", d => x(d.label))
      .attr("y", y(0))
      .attr("height", 0),
    update => update,
    exit => exit.transition().duration(180)
      .attr("y", y(0))
      .attr("height", 0)
      .remove()
  );

bars
  .attr("x", d => x(d.label))
  .attr("width", x.bandwidth())
  .attr("y", d => y(d.value))
  .attr("height", d => y(0) - y(d.value))
  .attr("fill", d => d.id === highlightId ? accent : muted);
```

Do not append inside a raw loop when a data join would express the relationship. Do not put the data join on a parent `<g>` and then forget to update the child marks that actually encode values.

## Scales

Choose scales by data type:

- `scaleBand` for categorical bars.
- `scaleLinear` for continuous numeric position or length.
- `scaleTime` for dates.
- `scaleOrdinal` for categorical color only when categories truly need distinct colors.
- `scaleSqrt` for circle radius when area should represent magnitude.

For bar charts, include zero in the quantitative domain:

```js
const x = d3.scaleBand()
  .domain(rows.map(d => d.label))
  .range([0, innerWidth])
  .padding(0.24);

const y = d3.scaleLinear()
  .domain([0, d3.max(rows, d => d.value)])
  .nice()
  .range([innerHeight, 0]);
```

For line charts, a non-zero y-domain can be acceptable when the goal is variation rather than magnitude by length. Say why if the baseline is not zero.

## Axes

Axes are generated from scales, then stripped to what the reader needs.

```js
plot.append("g")
  .attr("transform", `translate(0,${innerHeight})`)
  .call(d3.axisBottom(x).tickSizeOuter(0))
  .call(g => g.select(".domain").remove());

plot.append("g")
  .call(d3.axisLeft(y).ticks(5).tickSize(-innerWidth))
  .call(g => g.select(".domain").remove())
  .call(g => g.selectAll(".tick line").attr("stroke", "#ddd"))
  .call(g => g.selectAll(".tick text").attr("x", -8));
```

Remove axis domain lines, outer ticks, and heavy gridlines unless they carry meaning. Use direct labels instead of legends when the number of series is small.

## Interaction and transitions

Use interaction to reveal or compare, not to hide the point. Good D3 interaction for SWD:

- staged annotation that highlights the load-bearing mark;
- hover details for exact values after the main pattern is visible;
- filters that preserve the title and focal sentence;
- transitions that show change over time or guide attention.

Bad D3 interaction for SWD:

- tooltips required to understand the takeaway;
- decorative motion;
- controls that create many possible stories when the deliverable needs one;
- legends or filters that compete visually with the finding.

Keep transitions short, usually 150-500 ms. Respect reduced-motion preferences when building a production UI.

## Accessibility and verification

Every D3 chart needs:

- semantic title and description in the SVG or adjacent figure;
- text labels or annotations for the focal values;
- color contrast that remains readable in light and dark themes;
- keyboard-accessible controls for filters or steps;
- no color-only encoding when categories or states matter;
- a screenshot or browser check after rendering, because an empty SVG can still compile.

## D3 completion check

- [ ] Chart has a ROAM-derived title or nearby sentence.
- [ ] Data join uses stable keys when data can reorder.
- [ ] Scales match the data type and bar charts start at zero.
- [ ] Axes are stripped to useful ticks, labels, and faint guides.
- [ ] One focal mark or series is emphasized; non-focal marks are muted.
- [ ] Interaction reveals the story instead of making the user discover it.
- [ ] SVG has accessible title/description and does not rely on color alone.
- [ ] Browser screenshot confirms marks, axes, labels, and annotations render.
