# Episode note format

An episode is the story behind one piece of work: the ask, the threads and
files it ran through, what the person did, what came of it, and what it shows.
One episode usually produces several brag sheet entries (Delivered, Led,
Praise) and can run across fiscal years. The episode note holds the story;
the entries hold the dated claims and point back to it. No sentence lives in
both.

It is the person's own record. It holds only what they approved, links to
sources rather than copying them, and never counts activity (emails sent,
meetings held) as accomplishment.

## Folder

```text
Career/
  Career record.md            competencies index points to episodes
  Brag sheet FY2026.md        entries carry episode: ep:<id>
  Brag sheet FY2027.md
  Episodes/
    2026-09 Pest-control closure warning.md
    2026-11 Vendor-risk assessment.md
```

- One file per episode, named `YYYY-MM <short title>.md` by the month it
  started. The name can change; the `id` never does.
- Episodes are never closed into a fiscal year. A fiscal-year sheet freezing
  at year end does not freeze the episodes it points to.
- In Marginalia, approved entries stay in native Year Notes and carry the
  episode id; the episode note is the only place the story is written.

## Template

```markdown
---
marginalia: episode
id: ep:xxxx
title: <what happened, in your words>
person: <name>
status: open | closed
started: YYYY-MM-DD
ended: YYYY-MM-DD            # blank while open
fiscal_years: [FY2026]       # every year the episode touches
role: led | contributed | supported
goals: []                    # year-qualified: FY2027.G2
competencies: []             # ids from your discipline's list
seeds:                       # what you pointed at to start it
  - file: <path or name>
  - thread: <subject or conversation id>
join_rules:                  # rules added by your answers
  - <rule>
last_built: YYYY-MM-DD
---
# <title>

## Bottom line
<One sentence: what you did and what it changed for whom.>

## Story
Shape: STAR | SAFI

- **Situation:** 
- **Task:** (STAR)
- **Action:** 
- **Frequency:** (SAFI) one-time, or how often it recurs
- **Result / Impact:** 

## Timeline
- YYYY-MM-DD · <what happened> · [<source label>](<link>) · thread A
- --- FY2026 ends · FY2027 begins ---   # only when the episode crosses a year

## Threads joined
| Thread | Subject | Joined because |
| --- | --- | --- |
| A | <subject> | started here; RE: chain |

## What it shows
| Competency or goal | Evidence | Strength |
| --- | --- | --- |
| <competency id> | <one line> · [source](<link>) | shown / partly / to confirm |
| FY2027.G2 | <one line> | supports / to confirm |

## Claims to back
- [ ] "<claim as written>" · needs: <what would show it> · answer: 

## Recognition
- YYYY-MM-DD · <giver>: "<short exact quote>" · [source](<link>)

## Entries
- Brag sheet FY2026 · Delivered · YYYY-MM-DD <!-- brag:xxxxxx -->

## Gaps
- <what was not read, or could not be found>
```

## Fields

- **id:** `ep:` plus four or more characters. Never changed or reused.
  Entries, the career record and other episodes refer to it.
- **status:** `open` while work continues; `closed` once the result is known.
  An open episode can still feed a share or appraisal; the export says so.
- **role:** what the person did, not the team. `led`, `contributed` or
  `supported`. The story's verbs must match it.
- **goals:** always year-qualified (`FY2027.G2`), because G1 to G3 restart
  each year. An episode can serve goals in more than one year.
- **competencies:** ids from the person's discipline list, held in the career
  record. A competency is listed only when the episode has evidence for it;
  nothing is matched on wording alone.
- **seeds:** what the person pointed at. Rebuilding the episode starts here.
- **join_rules:** rules created by the person's answers ("topic matches with
  these people join automatically"), so the same question is not asked twice.

## Joining threads

An item joins the episode when any of these holds:

1. **Same chain:** a reply or forward in a thread already joined (RE:, FW:,
   or the same conversation id).
2. **Same document:** the same file is attached, linked or named, even under
   a different subject. Match the file, not just the name: strip version
   suffixes (`v2`, `final`, dates), and prefer a path or content hash when
   one is available.
3. **A rule the person set** in `join_rules`.

A match on topic alone (same subject words or people, no shared file or
chain) is never joined automatically. It is asked once:
"A Sep 25 thread about building maintenance mentions the post office but not
the paper. Is it part of this episode?" The answer joins it or leaves it out,
and may add a rule.

## Evidence

- Link to each source: email (message or conversation id and subject), file
  path and version, meeting, note. The note does not copy message bodies.
- Exact text appears only for short quotes that are cited (praise, a stated
  decision), with the giver, date and link.
- Where the host can, record a content hash with each link so a later rebuild
  can show the source has not changed.
- Handling rules of the network the record lives on apply to every quote and
  link. When in doubt, link and summarize; do not quote.

## Claims to back

Superlatives and firsts ("never before," "first time," "only") and unstated
numbers ("more decision space") are listed under **Claims to back** until the
person answers with a source, softens the wording, or drops the claim.
Nothing with an open claim goes into a share or appraisal without a note that
the claim is unbacked.

## Rebuilding

Rebuilding from the seeds re-reads the sources, adds new items in the chain,
and lists what changed. It never removes or rewrites the person's own text or
answers; it proposes, and the person approves.

## Example (abridged)

```markdown
---
marginalia: episode
id: ep:p3st
title: Pest-control closure warning for the post office
person: <name>
status: closed
started: 2026-09-15
ended: 2026-10-02
fiscal_years: [FY2026, FY2027]
role: led
goals: [FY2026.G1, FY2027.G2]
competencies: [analytic-rigor, partnering, communicating-judgments]
seeds:
  - file: Planned Pest_Event_Assessment.docx
join_rules: []
last_built: 2026-11-11
---
# Pest-control closure warning for the post office

## Bottom line
Gave the post office watch board 8 days' warning of a likely pest-control
closure, time to plan and reroute traffic.

## Story
Shape: STAR
- **Situation:** Signs of an infestation raised the question of whether
  treatment would disrupt post office hours.
- **Task:** Estimate the effect of pest-control activity on hours.
- **Action:** Led the analysis: culled evidence, tested assumptions, assessed
  recent activity. Worked with partners to read the employee-room bulletin
  board, a source new to analysts in this role. Wrote the assessment.
- **Result:** The watch board had 8 days to plan and reroute traffic, and
  thanked the analyst in writing, copying the manager.

## Claims to back
- [ ] "insight never before had by people in my position" · needs: a partner
  or record saying so · answer:
- [ ] Frequency · needs: one-time, or reused since? · answer:

## Entries
- Brag sheet FY2026 · Delivered · 2026-09-22 <!-- brag:k3j2a1 -->
- Brag sheet FY2027 · Praise · 2026-10-02 <!-- brag:m4n5b6 -->
```
