# Reasoning method

Use this reference for material claims, judgments, forecasts, or disputes.

## Input provenance

Label every material premise, parameter, and datum before weighing it:

| Label | Meaning | Permitted use |
| --- | --- | --- |
| Observed prompt/context evidence | Information actually supplied, measured, or directly available in the task context | Treat as an observation, subject to scope and interpretation limits |
| Externally sourced evidence | A traceable source, dataset, record, or cited finding | Assess source and method quality before relying on it |
| AI parametric knowledge | A general pattern, heuristic, base-rate intuition, or model-derived prior not supplied in the current context | State it as an AI input; use it to propose a hypothesis, parameter, or collection need—not as observed evidence |
| Human judgment | An analyst's or stakeholder's interpretation, weighting, or decision preference | Identify who made it, its basis, and its effect on the conclusion |
| Explicit assumption | A stated bridge over a gap | Test it where possible; state consequences if false |
| Unexamined claim | An assertion with no identified observation, source, method, or rationale | Do not use it as support until it is evaluated or relabeled as an assumption |

AI parametric knowledge may be useful, especially for comparison classes, possible mechanisms, or candidate parameters. It is not self-verifying. Do not imply that it was observed in the prompt, measured in the case, or independently sourced. Keep it separate from empirical evidence and test whether the conclusion depends on it.

If any AI parametric knowledge affects the judgment, disclose it in the final answer—even if it only shaped the framing, comparison class, threshold, interpretation, or weighting. State the input, its role, and whether a reasonable alternative would change the result. State `none` when no AI parametric knowledge was used.

## Argument soundness

- A deductive argument is sound only when its premises are true and its conclusion follows from them. Test missing premises; an unstated premise can conceal the failure.
- An inductive argument earns a likely conclusion only when its evidence is sufficiently relevant, representative, and specific. Do not use a small, biased, or vague sample to support a broad claim.
- Define terms and scope before calling two claims contradictory. A statement can differ by time, population, mechanism, or meaning without a logical conflict.

## Alternative analysis

- List mutually distinct explanations when practical. Include the null explanation where apparent change could be noise or normal variation.
- Seek disconfirming or diagnostic evidence. Prefer evidence that separates hypotheses over more evidence that merely agrees with the favored explanation.
- Reject or downweight a hypothesis for compelling inconsistency; do not count confirming facts until they drown out a decisive contradiction.
- Make assumptions visible and challenge key ones. Mark unsupported assumptions as uncertainties or collection needs.

## Analytic checks for argument and judgment

These checks are suite guidance informed by Booth, Colomb, and Williams,
*The Craft of Research*, 2nd ed., chapters 7–11 (local book in
`research-evidence/references/library/`), and Nickerson, “Confirmation Bias:
A Ubiquitous Phenomenon in Many Guises,” *Review of General Psychology* 2(2),
1998, pp. 175–220, DOI 10.1037/1089-2680.2.2.175. The sources support
argument structure and the need to test favored interpretations. They do not
validate this suite's particular reporting format or stopping rules.

For an openly licensed explanation of premises, conclusions, inference, and
counterexamples, see OpenStax, *Introduction to Philosophy* (2022), §§2.6 and
5.3, in [the CC BY 4.0 edition pinned by the Open Book Project](https://open-book-project.github.io/textbooks/social-science-textbooks/introduction_philosophy/index.html).
The current OpenStax web edition has different reuse terms; keep this edition
and attribution distinct.

Apply these standards proportionately to the decision, available time, and intended reader:

- Remain objective and independent of advocacy, preference, or a prior position. Consider contrary information and revise when new developments warrant it.
- Describe material source, data, and method limits: credibility, completeness, currency, collection conditions, access, validation, expertise, incentives, bias, and possible denial or deception. Assess the method independently of the source's reputation: whether its statistical or empirical basis is well established, its assumptions and failure modes are understood, it fits this population and question, and it has been applied within its validated range.
- State the uncertainty's cause and consequence. Keep likelihood separate from confidence; explain how a gap, weak source, or untested assumption limits the conclusion.
- Mark an assumption explicitly when it is a linchpin or bridges a key evidence gap. State what follows if it is false and which observable indicator would change the judgment.
- Evaluate meaningful alternative explanations, outcomes, or futures—especially in complex, high-uncertainty, or low-probability/high-impact work. Give each alternative's evidence, implications, and discriminating indicators.
- Put the main judgment first, support it with relevant evidence and coherent reasoning, acknowledge significant contrary evidence, and state decision-relevant implications.
- For an update, explain an actual change in judgment or reasoning. Do not use routine "unchanged" language when there is no material update to report.

## Calibration

- Separate likelihood (how probable an outcome is) from confidence (how strong and complete the evidence is).
- Do not impose a universal mapping between words and probability ranges.
  Budescu, Broomell, and Por, “Improving Communication of Uncertainty in the
  Reports of the Intergovernmental Panel on Climate Change,” *Psychological
  Science* 20(3), 2009, DOI 10.1111/j.1467-9280.2009.02284.x, examines
  variation in how readers understand verbal probability expressions. When a
  decision needs a numerical estimate, state the event, timeframe, estimate,
  evidential basis, and uncertainty. When the evidence does not support a
  number, use plain qualitative language and say why it cannot be quantified.

- Do not merge likelihood and confidence into one phrase, such as `high confidence it is likely`, or place both in the same sentence. State likelihood in the judgment, then separately explain the evidence strength or gap.
- Keep wording consistent for the same proposition, timeframe, and scope; if a term changes, explain whether the estimated probability changed or only the wording did.
- Signal relayed information with attribution verbs such as `reports`, `states`, `documents`, or `according to`. Signal an analyst's judgment with inferential verbs such as `suggests`, `indicates`, or `points to`. Do not hide an inference inside an attribution clause.
- Treat bare `maybe`, `perhaps`, `possibly`, `good chance`, and `highly likely` as ambiguous when a numerical estimate is required. Give a supported estimate or state that the evidence does not support one.
- For forecasts, state the event, deadline, base rate or reference class if known, drivers, and indicators. Revise incrementally as evidence arrives.
- Reduce bias, extract useful information, and resist noise. New, vivid, or numerous inputs are not automatically more informative.
- Use collaboration to expose different premises and interpretations, not to force consensus. Trace disagreement to evidence, assumptions, or weighting.

## Plain-language output

- Use a direct claim, concrete actors, and clear verbs.
- Attribute reported information to its source; signal an inference as an inference.
- Explain technical terms inline only where required. Avoid an isolated glossary and avoid jargon that hides uncertainty.
