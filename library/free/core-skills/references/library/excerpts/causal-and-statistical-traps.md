# Causal and statistical traps

For checking whether a number or comparison supports the conclusion drawn from it. Method notes from published sources, with page citations. Each note restates the idea in our own words and doesn't reproduce the source's text. Cite the source line; read the source for its original wording.

## pearl-seeing-doing

**Idea:** Simpson's reversal: a pooled rate shows what we see, not what an action would do. Check the comparison within groups before claiming an effect.

**Source:** Pearl, *Causality*, 2nd ed. (Cambridge, 2009), p. 174.

**Used by:** `numbers-check`, `definition-scope-audit`, `alternative-explanations`, `evidence-weighing`, `signal-inference`

## pearl-back-door

**Idea:** Adjusting for more variables isn't automatically better. Which ones to adjust for depends on the causal diagram.

**Source:** Pearl, *Causality*, 2nd ed. (Cambridge, 2009), p. 106.

**Used by:** `assumption-stress-test`, `competing-hypotheses`, `graph-analysis-creator`

## pearl-d-separation

**Idea:** Reading a causal or evidence graph: what controlling for a middle factor does, and why conditioning on a common effect creates false links.

**Source:** Pearl, *Causality*, 2nd ed. (Cambridge, 2009), p. 17.

**Used by:** `graph-analysis-creator`, `competing-hypotheses`, `diagnosticity-check`

## stock-validity

**Idea:** Before trusting a regression or study, check internal validity (is the estimate right here?) separately from external validity (does it transfer?).

**Source:** Stock & Watson, *Introduction to Econometrics*, Global Edition (Pearson, 2020), p. 331.

**Used by:** `assumption-stress-test`, `evidence-weighing`, `numbers-check`

## stock-external

**Idea:** A pilot in one team, region or period may not transfer. Name the difference before generalizing.

**Source:** Stock & Watson, *Introduction to Econometrics*, Global Edition (Pearson, 2020), p. 332.

**Used by:** `evidence-weighing`, `so-what-coach`, `brief-deliverable`

## ros-type-m

**Idea:** A "significant" result from a small, noisy study probably overstates the effect, and may even have the wrong sign. Report the size with its uncertainty, not "significant".

**Source:** Gelman, Hill & Vehtari, *Regression and Other Stories* (Cambridge, 2020), p. 59.

**Used by:** `numbers-check`, `confidence-calibration`, `claim-calibration`

## ros-variation

**Idea:** One analysis, one dataset: expect the answer to vary elsewhere. Look for repeat evidence before generalizing.

**Source:** Gelman, Hill & Vehtari, *Regression and Other Stories* (Cambridge, 2020), p. 493.

**Used by:** `sensitivity-test`, `evidence-weighing`

## ros-fake-data

**Idea:** Test a method on made-up data where you know the answer, before trusting it on real data.

**Source:** Gelman, Hill & Vehtari, *Regression and Other Stories* (Cambridge, 2020), p. 495.

**Used by:** `execution-test`, `numbers-check`

## esl-cv-overlap

**Idea:** Results tested on data that overlaps what produced them look better than they are. Ask what the result was tested on.

**Source:** Hastie, Tibshirani & Friedman, *The Elements of Statistical Learning*, 2nd ed. (Springer, 2009), p. 250.

**Used by:** `evidence-weighing`, `sensitivity-test`, `numbers-check`
