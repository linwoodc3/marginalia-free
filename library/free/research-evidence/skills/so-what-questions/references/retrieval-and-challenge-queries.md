# Search-ready and challenge queries

## Keep the SO WHAT out of the query

A search tool or vector store matches words. A query that carries its own payoff ("...which would show the policy failed") pulls back text that already agrees with it. So split every question into two lines:

- **Query:** a clean, neutral, question-shaped search string with no SO WHAT clause. It stands alone.
- **Why this query:** the gap, assumption, or uncertainty it resolves, and what changes if strong evidence comes back. Never "adds context" or "provides background."

Work out the payoff before writing the query, then put it only in the second line.

## Broadening queries

Use these when the person's question is too narrow, too vague, or carries hidden assumptions.

- Return 2 to 6 queries, each on a different angle. Choose angles from: definition, context, timeline, comparison, mechanism, alternative explanations, stakeholder perspectives, constraints, exceptions, second-order effects, implementation, baseline.
- When the question has an assumption, at least one query tests the most important one.
- At least one query targets the likely missing mechanism, consequence, second-order effect, decision exposure, or actor adaptation.
- Keep the original question. Broadening adds to it; it never replaces it.
- If the question is vague, broaden by dimension without inventing specifics. If it is already broad and analytic, return only high-value adjacent angles.

## Challenge queries

Use these to counter confirmation bias: find what could disconfirm the premise, prove the opposite case, reveal a binding constraint, expose a measurement artifact, or prevent surprise.

1. **Find the premise.** State the core claim and its hidden assumption. Strip emotional or accusatory framing ("deliberately destroying," "ignored," "covered up"); treat it as a signal of the assumption, not as content.
2. **Name the assumption type** each query attacks: causal mechanism, actor intent, measurement validity, scope of effect, timing of cause, or empirical baseline.
3. **One axis per query.** If two queries would be answered by the same body of evidence, merge them and pick a new axis. Useful failure axes: coordination overhead, capacity limits, denominator ambiguity, baseline effects, selection bias, measurement artifacts, incentive misalignment, legal constraints, enforcement gaps.
4. **Move the wording.** Shift the query into a different vocabulary from the original so retrieval reaches a different neighborhood, while keeping enough of the topic to stay relevant.
5. **Baseline rule.** If the claim implies a trend or ongoing condition, at least one query must test that trend directly against a baseline period, comparator window, or rate measure. A challenge set for a trend claim without one is incomplete.
6. **No mirrors.** "What are the downsides of X" is not a challenge query.

If the input has no discernible framing (a plain factual lookup or a keyword phrase), say so and return broadening queries instead.

## Examples

**Loaded premise:** "Why is management always ignoring engineer feedback?"

| Query | Why this query |
| --- | --- |
| What engineer proposals were adopted by leadership in recent product or roadmap cycles? | Tests causal mechanism. Adoption evidence would show inconsistent behavior, not deliberate policy. |
| What roadmap decisions trace directly to engineering feedback or technical proposals? | Tests actor intent. If engineering input shapes outcomes, the failure is intake process design. |
| What intake metrics compare acted-on versus rejected technical proposals by team or quarter? | Tests empirical baseline. Without a rejection-rate denominator, dismissal can't be told apart from normal prioritization. |

**Loaded premise with a trend:** "Why is the central bank deliberately destroying the housing market?"

| Query | Why this query |
| --- | --- |
| What housing affordability metrics before and after rate hike cycles control for supply levels and income growth? | Tests measurement validity. The causal claim needs a baseline that isolates rate effects from supply and income. |
| What mandate documentation addresses inflation control relative to housing affordability? | Tests actor intent. Mandate conflict would turn "intentional harm" into incentive misalignment. |
| What historical rate hike cycles show housing affordability recovering after inflation correction? | Tests direction of effect over time. Recovery would break the assumption that the harm is permanent. |

**Vague phrase (no framing):** "receiver penalties". Broaden by definition (which penalty categories), mechanism (which actions trigger them), and timeline (enforcement changes by season), each with its payoff.

## Source

Adapted from the owner's Ragamuffin agent prompts, `config/agent_prompts.yaml` (checked 2026-11-01): `question_refiner` (query/payoff split, broadening angles, coverage rules) and `challenge_question` (KERNEL method, assumption types, failure axes, baseline rule, examples). The step list here condenses KERNEL; it does not reproduce its letters.
