# Marginalia's philosophy

This is the thinking behind how Marginalia is built, written for the person
using it, not for a developer reading the source. If you only read one
section, read [Will this make me worse at my job?](#will-this-make-me-worse-at-my-job)

## Agent debate is a discovery-and-revision loop

Core design principle recorded from the user on October 18, 2026.

Challenge → Answer is only one part of a serious multi-agent research
process. It tests an existing claim, but does not necessarily discover
anything new. Marginalia's agent debate philosophy distinguishes six
activities:

1. **Discover:** Independently identify patterns, relationships, anomalies,
   and hypotheses that nobody explicitly asked about.
2. **Construct:** Develop claims, explanations, and competing interpretations
   from evidence.
3. **Challenge:** Test assumptions, contradictions, missing evidence, and
   alternative explanations.
4. **Investigate:** Pursue unresolved questions, retrieve new evidence, and
   run additional analyses or experiments.
5. **Revise:** Update, split, merge, qualify, or abandon claims when the
   evidence changes.
6. **Judge:** Determine what is supported, what remains uncertain, what
   materially changed, and whether further investigation is worthwhile.

This is a discovery-and-revision loop, not merely an adversarial debate.
Agents must be allowed to introduce new questions as well as respond to
existing challenges. While checking a report's central claim, for example,
an agent might find that an overlooked subgroup behaves differently,
creating a new line of investigation.

The standard for evaluating this process is:

> **Can Marginalia produce a materially new, evidence-supported finding
> that was not present in any initial agent response, and show exactly
> how it emerged?**

That is a more meaningful test than whether agents can successfully
challenge one another. The visible record should connect the new question,
evidence, hypothesis branches, revisions, and stopping judgment so a person
can inspect how the finding emerged. Agent judgments support the human
ownership of consequential judgment described below.

**Implementation caveat:** The supplied rationale reported parallel task
execution and references to a shared forum, while explicitly leaving
unverified how completely the forum supports discovery, hypothesis
branching, evidence revision, and stopping decisions. Preserve this as an
unverified observation from that rationale, not a current implementation
assessment. Implementation and validation evidence belongs in
[Agentic research](AGENTIC_RESEARCH.md).

## The loop knowledge work actually runs on

Software engineering has a loop everyone recognizes:

> **write → run → observe → fix → rerun → ship**

Knowledge work runs on the same shape, even though nobody usually names it:

> **frame → make → test → refine → verify → judge**

| Coding | Knowledge work |
|---|---|
| Write it | Frame it |
| Run it | Make it |
| See what broke | Test it |
| Fix it | Refine it |
| Run again | Verify it |
| Ship | Judge / release |

Marginalia is built around this loop, not around a menu of named
techniques (ACH, premortem, SWOT, and the rest). Those techniques still
matter — they're often the right way to run a TEST — but they're tools
inside the loop, not the product surface. The thing you interact with is
the work: the draft, the analysis, the evidence. The technique, if one
gets used, stays connected to that work instead of becoming a separate
worksheet you have to reconcile back into it.

### FRAME

Define what the work is for before producing anything: the question,
audience, objective, action the reader should take, impression it should
leave, evidence standard, product type, org rules, thresholds, definition
of done. For a communication product, **ROAM** — Reader, Objective,
Action, iMpression — is a fast way to do this.

### MAKE

Produce the next real intellectual artifact: an outline, a source matrix,
a statistical pass, a chart concept, an argument, a draft. It doesn't have
to be prose.

### TEST

Probe the work for what would show it's incomplete, unsupported,
noncompliant, or wrong. Three kinds of test, and only the first is "AI
criticizes it":

- **Conformance** — style guide, org rules, required sections,
  thresholds, terminology, length, sourcing rules.
- **Inquiry** — gaps, assumptions, alternatives, counterevidence,
  disconfirming information. Framed as a real question ("what evidence
  would make this fail?") this can become an actual search, not just
  commentary.
- **Execution** — calculations, statistical tests, robustness checks,
  alternate specifications, subgroup comparisons, reproducibility.

### REFINE

Respond to a specific finding — repair a demonstrated weakness, not a
general polish pass. Rewrite, restructure, change the analysis, collect
more evidence, lower confidence, or abandon a hypothesis if that's what
the finding calls for.

### VERIFY

Run the relevant tests again. Did the failure actually go away? Did the
fix introduce a new one? Does the artifact still satisfy the original
frame? This is the knowledge-work version of a regression test.

### JUDGE

You decide whether the work is good enough, defensible enough, and
responsible enough to act on or publish. Marginalia can prepare that
call — summarize the evidence, the uncertainty, the consequences — but it
does not make it, and it will not pretend to.

## Will this make me worse at my job?

It could. Not because of the loop itself, but depending on where
cognition gets handed off, and whether the feedback loop stays visible.

The bad version of a tool like this hands you a finished frame, a
finished outline, a finished analysis, and a finished conclusion, all
passing. You become someone who receives finished cognition instead of
someone who produces it. That does atrophy skill.

The version Marginalia is built toward is closer to a coach plus a test
harness plus a tool executor. The dividing line:

**Lower-risk to hand off** — mostly mechanical or search-heavy work:
finding missing sections, checking template or style compliance,
searching for disconfirming evidence, locating source passages, rerunning
calculations, checking numeric consistency, testing alternate thresholds,
comparing versions, surfacing likely assumptions, tracking open issues.
This reduces clerical burden, not intellectual effort.

**Higher-risk to hand off** — the work expertise is actually made of:
defining the real problem, deciding which evidence matters, deciding
which assumptions are load-bearing, choosing among competing
explanations, deciding what uncertainty means, deciding whether a
conclusion is warranted, deciding what to recommend, deciding whether to
publish or act. If Marginalia quietly completes these for you, it makes
you less capable over time — that's a real cost, not a hypothetical one.

So the working rule is: automate search, execution, checking, and
comparison aggressively. Leave interpretation, prioritization, and
consequential judgment as active work you do, not work done for you.

That doesn't mean the harder functions get no help — it means the help
takes the shape of a question, not a finished answer, when the task is
developmental or judgment-bearing:

- Bad: "Your key assumption is X."
- Better: "Your conclusion depends on three assumptions. Which one would
  most change the conclusion if it turned out false?"

Marginalia can then go test the one you pick. You still had to make the
call about which one mattered — that's the part that builds judgment,
and the part no tool should quietly do for you.

The actual risk isn't AI use. It's **losing ownership of the feedback
loop**. People get better at knowledge work by making a judgment,
exposing it to a real test, seeing where it fails, correcting it, and
recognizing the pattern next time. If that cycle happens invisibly, the
learning signal disappears with it. If it stays visible — what failed,
why, against what standard, what evidence changed the assessment, what
fixed it — it's more instructive than a redline that shows up two days
later with no explanation attached.

The question worth asking about any feature added here isn't "does this
save time." It's:

> **Does this replace the feedback loop, or make it easier to see?**

The second one is what Marginalia is for.
