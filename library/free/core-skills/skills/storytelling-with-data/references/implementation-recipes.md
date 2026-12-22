# Implementation recipes: matplotlib/seaborn, D3, pyvis

Concrete steps for applying SWD's decluttering and focus-attention rules in the three preferred toolchains. Pick the tool by output medium: matplotlib/seaborn for a static analysis figure or report image, D3 for an interactive/web narrative piece, pyvis for a network/relationship graph.

## matplotlib / seaborn (static, default choice)

**Strip clutter first:**

```python
import matplotlib.pyplot as plt
import seaborn as sns

sns.set_theme(style="white")  # no gridlines, no gray panel background
fig, ax = plt.subplots(figsize=(8, 5))

# ... plot ...

ax.spines[["top", "right", "left"]].set_visible(False)   # keep only bottom spine (or none)
ax.tick_params(left=False)                                # drop tick marks if labels are direct
ax.grid(False)                                             # or: ax.grid(axis="y", alpha=0.15) if faint gridlines genuinely help reading
```

**Focus attention with one accent color, everything else muted:**

```python
muted = "#B0B0B0"
accent = "#C0392B"  # or your project's chart/design accent token

colors = [accent if cat == highlight_category else muted for cat in categories]
ax.bar(categories, values, color=colors)
```

**Title states the finding, not the field names:**

```python
ax.set_title("Q3 revenue fell 12% below plan — the first miss in six quarters",
             loc="left", fontsize=13, fontweight="bold")
# not: ax.set_title("Revenue by Quarter")
```

**Bar charts: always start the axis at 0.** Never call `ax.set_ylim(bottom=...)` on a bar chart to exaggerate a difference. Line charts and scatter plots may legitimately use a non-zero axis to show variation — bar charts may not, because bar length itself encodes magnitude.

**Direct-label lines instead of a legend when there are ≤4-5 series:**

```python
for name, series in data.items():
    ax.plot(series.index, series.values, color=muted if name != highlight else accent)
    ax.annotate(name, xy=(series.index[-1], series.values.iloc[-1]),
                xytext=(4, 0), textcoords="offset points", va="center")
ax.legend_ = None
```

**Slopegraph (two time points across categories) — matplotlib has no built-in, build it directly:**

```python
for cat, (v0, v1) in data.items():
    is_highlight = cat == highlight_category
    ax.plot([0, 1], [v0, v1], color=accent if is_highlight else muted,
             linewidth=2.5 if is_highlight else 1, marker="o")
    ax.text(-0.05, v0, f"{cat} {v0}", ha="right", va="center")
    ax.text(1.05, v1, f"{v1}", ha="left", va="center")
ax.set_xticks([0, 1]); ax.set_xticklabels(["Before", "After"])
ax.spines[["top", "right", "left", "bottom"]].set_visible(False)
ax.set_yticks([])
```

## D3 (interactive / web narrative)

Use D3 when the deliverable is a webpage, dashboard, or step-through narrative — not just because an artifact happens to support it. Before writing D3 code, read [d3-patterns.md](d3-patterns.md) and use its responsive SVG, data join, scale, axis, transition, and accessibility rules.

- Build the "aha" incrementally: reveal the setup state first (e.g., all series in muted gray), then transition the highlighted series/point into the accent color on scroll or interaction — D3 transitions make the SWD "focus attention" moment literal instead of static.
- Strip SVG chrome the same way as matplotlib: no default axis domain lines/ticks unless they carry information (`axis.tickSize(0)`, remove `.domain()` path stroke), no gridlines unless faint and deliberate.
- Direct-label with `<text>` elements positioned at each line/bar's end rather than a `<g class="legend">` block, for the same reason as matplotlib.
- Put the takeaway sentence (from the ROAM step) in an `<h2>`/`<figcaption>` above or below the chart in plain text — don't rely on the visual alone to carry a nuanced point a title sentence states directly.
- Respect the same chart-selection and avoid-list from [chart-selection.md](chart-selection.md) — D3's flexibility is not license to build a 3D or dual-axis chart; it makes it *possible*, which is the trap.

## pyvis (network / relationship graphs)

SWD doesn't cover network graphs directly, but its declutter and focus-attention principles transfer:

```python
from pyvis.network import Network

net = Network(height="600px", width="100%", bgcolor="#ffffff", font_color="#333333",
               notebook=False, directed=False)

# Focus attention: one accent color for the node(s)/edge(s) that matter, muted gray for the rest
for node_id, attrs in graph.nodes(data=True):
    is_focus = node_id in highlight_set
    net.add_node(node_id, label=attrs.get("label", str(node_id)),
                 color="#C0392B" if is_focus else "#CCCCCC",
                 size=25 if is_focus else 12)

for u, v, attrs in graph.edges(data=True):
    is_focus = u in highlight_set or v in highlight_set
    net.add_edge(u, v, color="#C0392B" if is_focus else "#DDDDDD",
                 width=2 if is_focus else 0.5)

net.toggle_physics(True)          # let force layout declutter overlaps for you
net.show_buttons(filter_=[])      # hide pyvis's default UI-config panel in a delivered/explanatory view
```

- Cap the rendered node count for an explanatory (not exploratory) deliverable — a dense hairball fails "eliminate clutter" as surely as a busy bar chart. Filter to the ROAM-relevant subgraph (e.g., k-hop neighborhood of the highlighted node) before rendering, or pre-cluster and let the user drill in.
- Turn off pyvis's default physics/filter/edit UI controls (`show_buttons`) for a final explanatory deliverable — those are exploratory-mode affordances, not part of the story you're telling.
- Give the graph the same title-states-the-finding treatment via an HTML wrapper (`<h2>` above the embedded network) rather than leaving the reader to infer the point from topology alone.
