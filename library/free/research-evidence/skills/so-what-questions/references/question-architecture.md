# Question architecture: WHAT plus SO WHAT

A decision-grade question has two parts, and it fails if either is missing.

- **WHAT component:** what changed or is changing, or the concrete missing evidence, mechanism, baseline, actor behavior, constraint, or comparator to look for next.
- **SO WHAT component:** why the answer matters. State what finding it would change about decision risk, timing, exposure, confidence, scope, or causality, and for which reader.

The question itself reads as one specific, answerable sentence. The two components sit under it so the reader can check that both are real.

## Anchor first

Before drafting, name:

1. **The reader:** one role or person who acts on the answer, such as an executive, a government official, a military planner, or a finance lead. "Stakeholders" is not a reader.
2. **The decision or exposure** that reader owns now: a budget, a posture, a negotiation, a guidance number, a collection priority.
3. **What the material shows and what it doesn't.** A question may target a gap; it may not assume the gap is filled.

## Three passes

Run them in order before showing anything.

| Pass | Do | Cut |
| --- | --- | --- |
| 1. Baseline | Scan for themes across the time windows that matter (daily, weekly, monthly, quarterly, yearly, decadal). Look for acceleration, deceleration, reversal, and persistence. Draft candidate questions. | Nothing yet |
| 2. Upgrade | Give each candidate a WHAT and a SO WHAT. Run the gates below. | Questions that fail a gate, duplicate another, or can be answered by restating current sources |
| 3. Elite | Raise the stakes: connect signals across sources or instruments, and sharpen each SO WHAT into a specific consequence for the named reader. | All but the strongest three to six |

## Gates

A question must pass every gate. One failure means rework or cut.

1. **Concrete target.** The WHAT names something findable: a measure, a document, an actor's behavior, a baseline period, a comparator. Not "more information" or "the background."
2. **Named payoff.** The SO WHAT names what would change, such as confidence, scope, timing, causality, exposure, or a decision. Not "this suggests," "raises concerns," or "has implications."
3. **Advances the inquiry.** It resolves the next logical uncertainty created by the person's question or the current judgment. It is not a broad topic survey.
4. **Not already answered.** The current sources can't answer it by restatement.
5. **No invented premise.** Every actor, event, figure, or legal detail it assumes is in the material. If it isn't, the question asks for it instead.
6. **Not prescriptive.** It asks what is true or what would change, not what someone should do.

## Optional fields for leadership questions

When a pending decision or a window drives the question, add:

- **Why now:** the timing pressure, such as a budget cycle, a negotiation window, or narrowing warning time.
- **Decision link:** the specific choice the answer feeds, such as hedging and procurement posture, contingency planning, or alliance and sanctions planning.

## Weak to strong

| Weak | Strong |
| --- | --- |
| "What is inflation doing?" | **Question:** Which inflation component is driving margin compression in the next two quarters? **What:** Services inflation remains persistent while goods disinflate unevenly. **So what:** Budget and pricing decisions face asymmetric downside if services costs stay sticky. |
| "What's happening with the protests?" | **Question:** What specific trigger would move current unrest into sustained strategic instability? **What:** Protest scale and repression intensity are rising together. **So what:** A concurrent increase raises the probability of rapid regime stress and spillover. |
| "Are these countries allied now?" | **Question:** Is current alignment tactical coordination or durable strategic convergence? **What:** Joint language converged in technical and economic domains, but security text stayed conditional. **So what:** Mixed convergence changes near-term negotiation leverage without proving alliance durability. |

## Follow-on questions from a judgment

When the input is a judgment sentence and its sources, each follow-on question must:

- target the evidence that would resolve the next uncertainty the judgment creates, such as a missing mechanism, an untested baseline, or an actor whose behavior is assumed;
- state what finding it would change about confidence, scope, timing, causality, exposure, or decision relevance.

Fail conditions:

- The question can be answered by restating the current sources.
- It only asks "what happened" without saying why the answer matters.
- It uses generic implication language without naming the uncertainty it would resolve.
- A challenge question is just the original question with "not" or "opposite" added.

## Reporting versus insight

Use this test on the SO WHAT itself:

- Reporting only: "Export controls increased."
- Insight: "Export controls and subsidy competition jointly re-route capital formation, which changes medium-term cost bases and partner dependence."

If the SO WHAT reads like the first line, it is a WHAT wearing a disguise.

## Source

Adapted from the owner's Ragamuffin agent prompts, `config/agent_prompts.yaml` (checked 2026-11-01):

- `economics_specialist`: the Question Architect role, WHAT and SO WHAT components, three passes, weak/strong example, reporting versus insight.
- `security_stability_specialist`, `foreign_diplomacy_specialist`, and the seven `dimefil_*_specialist` agents: the same role per domain, plus the `target_reader`, `why_now`, and `decision_link` fields.
- `paragraph_maker`, "Investigation Question Test": the follow-on rules and fail conditions.

The gates here combine those rules. Ragamuffin does not number them this way.
