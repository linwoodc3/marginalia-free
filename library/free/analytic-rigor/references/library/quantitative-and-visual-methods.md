# Quantitative and visual methods: which source answers which question

A routing table from a numbers or charts question to the method and the
chapter that grounds it. Two kinds of source:

- **Shipped** with the suite (openly licensed): *Tidy Data* (Wickham,
  *Journal of Statistical Software* 59(10), 2014, CC BY,
  doi:10.18637/jss.v059.i10), in `writing-deliverables/references/library/`.
  The analytic-rigor method guide links to eligible research on arguments,
  uncertainty, competing explanations and composite scores.
- **Local only**: books the person owns, found through the profile's
  `library` block (`knowledge-work/references/customization.md`). They're
  searched with `knowledge-work/scripts/library_search.py` and opened from
  `library.local_paths`. They are **not** redistributed. Quote short
  passages with a citation; never paste chapters into shared output. If
  the library isn't configured or reachable, the skill says "local
  library not available" and works from the shipped sources and labelled
  general knowledge.

Chapter titles and the passages behind the rules below were checked
against the local copies on 2026-10-05 (table-of-contents extraction, plus
library search of the `reference_library_e5_instruct` collection).

## Before any number: shape and audience

| Question | Rule | Source |
| --- | --- | --- |
| Is the data in a usable shape? | Each variable a column, each observation a row, each type of observational unit a table. Missing values that "should have been made" are kept; structural ones ("count of pregnant males") can go. The five common messes: column headers that are values, several variables in one column, variables in both rows and columns, several types in one table, one type across several tables. | *Tidy Data* §2-3 (shipped) |
| Who is this for, and what must they know or do? | Name a specific audience (not "stakeholders") and the action. Only then decide how data supports it. | Knaflic, *Storytelling with Data*, ch. 1 "The importance of context" (local) |
| Will a plain number or table do? | Highlighting one or two numbers: simple text. A plain table often beats a clever chart. | Knaflic ch. 2; Vanamo, *Communicating Numbers* (local) |

## Choosing the chart (extends `artifact-design.md` §4)

| Question | Rule | Source |
| --- | --- | --- |
| Amounts | Bars need a zero baseline (proportional ink). When bars can't start at zero, as on log scales, use dots, with labels next to the dots. | Wilke, *Fundamentals of Data Visualization*, ch. 6 "Visualizing Amounts" and ch. 17 "The Principle of Proportional Ink" (local) |
| Distributions | Histograms or densities for one; ECDF or Q-Q for skew; boxes, violins or strips along an axis for many | Wilke ch. 7-9 (local) |
| Proportions | Pie is acceptable for a few parts of one whole; side-by-side bars to compare across wholes; stacked bars for change in parts | Wilke ch. 10-11 (local) |
| Time series and trends | Lines; smoothing or decomposition only when you say so on the chart | Wilke ch. 13-14; Hyndman, *FPP* notes, "Time series decomposition" (local) |
| Uncertainty | Show it. Error bars combine with almost any chart; graded bars or quantile dot plots carry more detail; frame probabilities as frequencies for general readers | Wilke ch. 16 "Visualizing Uncertainty" (local) |
| Colour | Colour to distinguish, to represent values, or to highlight. Don't encode irrelevant information. Use monotonic scales for values. Design for colour-vision deficiency, and add redundant coding. | Wilke ch. 4, 19, 20 (local) |
| Clutter and focus | Remove clutter; use one emphasis colour; titles state the point | Knaflic ch. 3-4 (local); house style |
| No 3D, no dual axes, no gratuitous pies or donuts | | Wilke ch. 26; Knaflic ch. 10 "final thoughts" (local) |

## Analysis traps that change conclusions

| Trap | Check | Source | Suite skill |
| --- | --- | --- | --- |
| Treating p < 0.05 as success | Report effect sizes and intervals. Don't sort results into "significant" or not. At the 5% level, the share of false findings among rejections can be large when few tested effects are real. | Gelman, Hill & Vehtari, *Regression and Other Stories*, App. B.2 "Forget about statistical significance"; Stock & Watson ch. 3 (local) | `confidence-calibration` |
| Aggregation reverses a relationship | Before reporting a pooled rate, check whether a third variable (group, period, mix) reverses it within groups | Pearl, *Causality*, ch. 6 "Simpson's Paradox, Confounding, and Collapsibility" (local) | `definition-scope-audit`, `quantitative-reconciliation` |
| Regression read as causal | Check internal validity (omitted variables, wrong functional form, measurement error, sample selection, simultaneous causality) and external validity (does the setting transfer?). Do causal inference deliberately, not as a by-product. | Stock & Watson ch. 9 "Assessing Studies Based on Multiple Regression"; ROS App. B.9 and Part 5 (local). The five-item list is from general knowledge of ch. 9; check §9.2 before quoting. | `assumption-stress-test`, `alternative-explanations` |
| A forecast with no benchmark | Compare against naive, seasonal naive and drift on a held-out test set. Residual plots, not just one accuracy number. | Hyndman, *FPP* notes, "The forecaster's toolbox" and "Time series cross-validation" (local) | `sensitivity-test` |
| A composite score or index | Make normalization and weighting explicit; test reasonable alternatives and report how rankings move | Greco et al., “On the Methodological Framework of Composite Indices,” *Social Indicators Research* (2019), A6 in `../../references/online-method-sources.md` | `sensitivity-test`, `definition-scope-audit` |
| Skewed counts or amounts | Re-express, logs first for amounts that can't go below zero; compare on the re-expressed scale | Tukey, *Exploratory Data Analysis*, ch. 3 "Easy re-expression" and ch. 4 "Effective comparison" (local) | `quantitative-reconciliation` |
| One study, one fit | Expect variation across datasets; fit many models from simple to complex; check with fake-data simulation | ROS App. B.1, B.5, B.6 (local) | `sensitivity-test` |
| Text treated as data | Automated text measures need validation against human reading for the task at hand | Grimmer & Stewart, "Text as Data" (2013) (local) | `diagnosticity-check` |

## How a skill uses this table

1. Find the row that matches the question. If none matches, say so and
   use labelled general knowledge.
2. If the local library is configured, run one batched search
   (`library_search.py "q1" "q2" …`) to get the passage. Cite title,
   chapter and page when present. The passage is retrieved evidence
   (`basis: retrieved`).
3. Without the library, cite the chapter from this table and label the
   rule "from the method reference, not checked against the book in this
   run".
4. Never pad a result with method talk. Apply the check, and report only
   what changed the conclusion or confidence. "Checked for Simpson's
   reversal across regions; none" is a complete line.
