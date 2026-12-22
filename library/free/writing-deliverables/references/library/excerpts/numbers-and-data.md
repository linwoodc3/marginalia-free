# Numbers and data: scores, skew, drift, missing values, forecasts

For checking figures, indicators and forecasts before they go out. Method notes from published sources, with page citations. Each note restates the idea in our own words and doesn't reproduce the source's text. Cite the source line; read the source for its original wording.

## nardo-weights

**Idea:** Any scorecard, index or composite rating encodes choices. State the weights and who chose them.

**Source:** Nardo et al., *Handbook on Constructing Composite Indicators* (OECD/JRC, 2008), p. 31.

**Used by:** `numbers-check`, `definition-scope-audit`, `team-goals`, `sensitivity-test`

## nardo-sensitivity

**Idea:** Before ranking anything on a composite score, show how the ranking moves when the weights change.

**Source:** Nardo et al., *Handbook on Constructing Composite Indicators* (OECD/JRC, 2008), p. 49.

**Used by:** `sensitivity-test`, `numbers-check`

## nardo-subjective

**Idea:** The list of choices to disclose for any index or dashboard score.

**Source:** Nardo et al., *Handbook on Constructing Composite Indicators* (OECD/JRC, 2008), p. 117.

**Used by:** `numbers-check`, `assumption-stress-test`

## tukey-logs

**Idea:** For skewed amounts and counts (costs, tickets, durations), compare on a log scale, and add a constant first if there are zeros.

**Source:** Tukey, *Exploratory Data Analysis* (Addison-Wesley, 1977), p. 92.

**Used by:** `numbers-check`, `quantitative-reconciliation`, `economist-visualizations`

## tukey-microscope

**Idea:** Why a re-expressed scale changes which differences look important, and why the scale must be stated on the chart.

**Source:** Tukey, *Exploratory Data Analysis* (Addison-Wesley, 1977), p. 249.

**Used by:** `visual-storytelling`, `storytelling-with-data`

## nist-shift

**Idea:** Plot a running measure (backlog, response time, defects) over time before calling a change real or noise.

**Source:** NIST/SEMATECH, *e-Handbook of Statistical Methods* (2012; U.S. government, public domain; itl.nist.gov/div898/handbook), PDF 674.

**Used by:** `production-tracker`, `review-team`, `numbers-check`

## nist-shewhart

**Idea:** Simple control limits catch big jumps. Small, steady drift needs a trend view.

**Source:** NIST/SEMATECH, *e-Handbook of Statistical Methods* (2012; U.S. government, public domain; itl.nist.gov/div898/handbook), PDF 664.

**Used by:** `production-tracker`, `numbers-check`

## pyle-missing

**Idea:** Say how missing values were handled. A silent default is a hidden assumption.

**Source:** Pyle, *Data Preparation for Data Mining* (Morgan Kaufmann, 1999), PDF 104.

**Used by:** `numbers-check`, `execution-test`, `evidence-weighing`

## pyle-sampling-bias

**Idea:** Checking a dataset against itself can't prove it's representative. Name an outside check, or say none was possible.

**Source:** Pyle, *Data Preparation for Data Mining* (Morgan Kaufmann, 1999), PDF 402.

**Used by:** `evidence-gap`, `evidence-weighing`, `numbers-check`

## mckinney-fill

**Idea:** Dropping rows and filling gaps both change results. Record which was done and how many rows it affected.

**Source:** McKinney, *Python for Data Analysis*, 3rd ed. (O'Reilly, 2022), p. 207. Free from the author: https://wesmckinney.com/book/

**Used by:** `execution-test`, `numbers-check`

## hyndman-benchmarks

**Idea:** Every forecast should beat these simple benchmarks on held-out data before anyone relies on it.

**Source:** Hyndman, *Forecasting: Principles and Practice* (course notes, 2014), p. 13. Free from the author: https://otexts.com/fpp3/

**Used by:** `numbers-check`, `sensitivity-test`, `team-goals`

## hyndman-residuals

**Idea:** Patterned forecast errors mean the forecast is missing something knowable.

**Source:** Hyndman, *Forecasting: Principles and Practice* (course notes, 2014), p. 28. Free from the author: https://otexts.com/fpp3/

**Used by:** `numbers-check`
