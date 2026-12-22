# Evidence method

## Grounding

Use the following source traditions together. They inform the checks below;
the ledger and reporting format are suite design choices, not validated scales.

- Booth, Colomb, and Williams, *The Craft of Research*, 2nd ed., chapters 7–11
  (local copy in `research-evidence/references/library/`): claims, reasons,
  evidence, warrants, and qualifications. Check whether each inference bridge
  actually connects the evidence to the claim.
- Guyatt et al., “GRADE: an emerging consensus on rating quality of evidence
  and strength of recommendations,” *BMJ* 336 (2008), DOI
  [10.1136/bmj.39489.470347.AD](https://doi.org/10.1136/bmj.39489.470347.AD):
  study limitations, consistency, directness, precision, and publication bias
  affect confidence in an empirical finding. GRADE was developed for health
  evidence; adapt its questions to the domain rather than copying its grades.
- OpenStax, *Introduction to Philosophy* (2022), chapters 2 and 5, in the
  [pinned CC BY 4.0 edition](https://open-book-project.github.io/textbooks/social-science-textbooks/introduction_philosophy/index.html):
  distinguish premises, conclusions, and valid inference; use counterexamples
  to test overbroad claims.

In practice:

- Weight-of-evidence assessment: assemble comparable lines of evidence, evaluate them, then integrate relative support for possible answers. Reliability, relevance, and consistency are separate considerations; report expert judgment, method choice, uncertainty, included evidence, and exclusions transparently.
- Critical source appraisal: assess author expertise and affiliation, date or revision, publisher or venue, purpose, audience, primary or secondary status, coverage, evidence, references, and cross-checking.
- Objective reasoning: distinguish verifiable facts from interpretation and advocacy; check for omissions, emotionally loaded framing, unsupported claims, and failure to address plausible alternatives.

## Evidence ledger

Use a compact row for each source or comparable line:

| Item | Record |
| --- | --- |
| Claim or observation | Exact proposition and whether observed, reported, or inferred |
| Evidence type | Experiment, observational study, measurement, record, review, expert elicitation, model, or other |
| Provenance | Author, institution, date, publication/venue, primary or secondary, purpose/audience |
| Fit | Population, exposure/intervention, comparison, outcome, setting, and timeframe |
| Reliability | Design, measurement, sample, missingness, controls, confounding, bias/conflict, transparency, replication |
| Direction | Supports, weakens, or does not distinguish each alternative |
| Limits | Precision, generalizability, contradictions, gaps, and exclusions |

Do not convert this ledger into a total score unless the decision rule genuinely requires one and the aggregation is defensible.

## Empirical appraisal

- Check whether the design can answer the claim. Association alone does not establish causation; assess comparison groups, confounding, temporal order, and plausible mechanisms.
- Check measurement: operational definition, instrument validity, missing data, detection limits, and whether the outcome captures the decision-relevant construct.
- Check estimation: magnitude, uncertainty interval or variability where available, sample adequacy, multiplicity, and whether the result is practically as well as statistically meaningful.
- Check external fit: population, setting, time, and implementation conditions may limit generalization.
- Treat a review, citation count, publisher reputation, or author credential as context—not a substitute for examining the underlying evidence.

## Parameter register

Keep parameters separate from empirical observations. For every material parameter, record:

| Parameter | Value/range and units | Basis | Role | Sensitivity |
| --- | --- | --- | --- | --- |
| e.g., baseline event rate | 2–5% per year | registry data; 2022–24 | converts relative to absolute effect | conclusion remains under 1–6% |

Use a range when precision is not justified. State whether the parameter is an empirical estimate, an external prior, a structural model assumption, expert elicitation, or a normative decision threshold. A normative threshold can guide an action, but it does not prove a factual claim.

Test the plausible range, alternative defensible sources, and dependencies with other inputs. If the conclusion reverses under reasonable values, report the conclusion as parameter-sensitive rather than decisive.

## Integration and uncertainty

- Compare evidence by the question it answers, not merely by its apparent authority or quantity.
- Explain disagreements through design, population, exposure, outcome, timing, data quality, or unresolved bias where possible. If no explanation is supported, leave the conflict visible.
- Do not use a weighted average, p-value, posterior, or model output as a conclusion without explaining its inputs, assumptions, and limits.
- Identify uncertainty sources and their effect on the conclusion. Separate uncertainty in evidence from uncertainty introduced by parameters or the decision rule.
- Document material exclusions, method choices, and expert judgments so another reviewer can reproduce the route to the conclusion.
