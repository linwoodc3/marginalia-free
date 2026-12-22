# Edit passes

Mechanical passes for cutting bullshit out of a draft. Run them in order — structure first, then sentences, then words. Fixing word choice inside a paragraph you are about to delete is wasted work.

## Contents

1. Pass 1 — structure
2. Pass 2 — sentences
3. Pass 3 — words
4. Substitution tables
5. Length targets by format
6. Format-specific notes
7. Detecting bullshit in someone else's draft

## 1. Pass 1 — structure

Before touching a sentence:

1. **Find the real first sentence.** Read the draft and mark where the point actually appears. If it is in paragraph four or the last line, move it to the top and delete everything that was leading up to it. Check what was lost — usually nothing.
2. **Test the skim.** Read only the title, headings, and first sentence of each paragraph. If that path does not carry the argument, the headings are labels rather than content. Rewrite them as assertions.
3. **Demote the method.** Anything describing how the work was done moves below the finding, or into an appendix. Exception: when the method *is* the finding, or when a specific reader will reject the conclusion without it — then compress it to two sentences up front and keep the detail below.
4. **Cut to one ask.** If the draft requests three things, either split it or rank them and name the first as the ask. Readers act on one thing.
5. **Delete the recap.** A closing paragraph that restates the opening is throat-clearing at the other end.

## 2. Pass 2 — sentences

- **Restore actors.** Search for `was`, `were`, `been`, `is being`. For each, ask who did it. If the actor is known and matters, rewrite in active voice with the actor as subject.
- **Split the long ones.** Any sentence over roughly 30 words is doing two jobs. Find the conjunction and cut there.
- **One idea per paragraph.** If a paragraph has two, it has a seam — split it and give each a first sentence that carries its point.
- **Kill the setup clause.** Sentences beginning `In order to ensure that`, `Given the fact that`, `As part of our ongoing effort to` can usually start three or four words later.
- **Front-load each sentence too.** Put the news before the qualification: `Renewals fell 12% in Q3, though two accounts closed late` beats `Although two accounts closed late, renewals...`.

## 3. Pass 3 — words

Run these as literal searches. They are faster than reading for them.

- Weasel adverbs: `very`, `really`, `quite`, `rather`, `somewhat`, `fairly`, `pretty`, `basically`, `essentially`, `actually`, `literally`, `arguably`, `certainly`, `clearly`, `obviously`.
- Zombie phrases: `it should be noted that`, `it is important to note`, `as you may be aware`, `at this point in time`, `in order to`, `for the purpose of`, `with regard to`, `in the event that`, `going forward`, `at the end of the day`.
- Nominalization endings: `-tion of`, `-ment of`, `-ance of`, `-ity of`. Each usually hides a verb.
- Hedge stacks: any sentence with two or more of `may`, `might`, `could`, `possibly`, `potentially`, `suggests`. Keep at most one, and only if it describes real uncertainty.
- Intensifier inflation: `critical`, `key`, `robust`, `significant`, `substantial`. Keep only where a number or standard backs it. `Significant` in a statistical context is a technical term — do not strip it there.

## 4. Substitution tables

**Nominalizations**

| Instead of | Write |
|---|---|
| perform an analysis of | analyze |
| conduct a review of | review |
| provide assistance to | help |
| make a determination | decide |
| give consideration to | consider |
| is reflective of | reflects |
| has a requirement for | needs |
| take into account | account for |
| reach an agreement | agree |
| provide clarification | clarify |

**Corporate jargon**

| Instead of | Write |
|---|---|
| leverage | use |
| utilize | use |
| operationalize | put into practice, or name the practice |
| bandwidth | time, or staff |
| circle back | follow up, with a date |
| align on | agree, or decide |
| socialize | share, or brief |
| deep dive | review, or analyze |
| synergies | name the specific overlap |
| best practice | name the practice and who uses it |
| move the needle | name the metric and the change |
| stakeholder | name the person or role |

Two cautions. First, a term with a precise technical meaning in the reader's domain is not jargon — replacing it costs accuracy. Second, some of these are only fillers in some contexts: `alignment` in a design or engineering sense is literal and stays.

**Hedges: cut or keep**

| Cut (protects the writer) | Keep (informs the reader) |
|---|---|
| we believe it may be the case that | two of six sites reported |
| results were somewhat mixed | three metrics improved, two worsened |
| there could potentially be issues | the migration fails on rows without timestamps |
| relatively unreliable | the 2019 data was self-reported |
| roughly speaking | ±3 points at 95% confidence |

## 5. Length targets by format

Set the target before editing. These are starting points, not rules — but pick a number and hit it.

| Format | Target | Hard ceiling |
|---|---|---|
| Email (routine) | under 150 words | 1 screen, no scroll |
| Email (with an ask) | under 200 words, ask in the first 2 sentences | 1 screen |
| Slack / chat | 1–3 sentences | a short paragraph |
| Executive summary | 1 page, ~250–400 words | 1 page |
| Memo | 1–2 pages | 2 pages |
| Report body | as long as the evidence requires, with a standalone summary | — |
| Slide | ~25 words of body text | 40 |
| Release note | 1 sentence per change, user-visible effect first | — |

A first draft that comes in at twice the target is normal. Cutting half is the work.

## 6. Format-specific notes

**Email.** The subject line is read by everyone and the body by fewer. Make it a sentence with a verb. Put the deadline in the first two sentences, not the last. If you need three things, send three emails or number them and say which is first.

**Executive summary.** Write it after the document is done, and test it by deleting the rest — it should still make the case and the ask. If it reads like a table of contents (`This report covers...`), rewrite it as findings.

**Slides.** Assertion headlines. `Renewals fell 12% in Q3` is a headline; `Q3 Renewals` is a filing label. The body exists to support the headline; anything that does not belongs in the notes.

**Documentation.** Organize by the reader's task, not the system's architecture. Lead each section with what it lets the reader do. Put prerequisites before steps, and never make a reader discover a prerequisite mid-procedure.

**Consent, survey, and study copy.** Precision is the point here, and vagueness is the bullshit. Say exactly what is collected, what is not, and what a claim rests on — a checkable claim earns trust that a warm one does not. Cut the reassurance, keep the mechanism.

## 7. Detecting bullshit in someone else's draft

When reviewing rather than writing, four questions find most of it:

1. **What is the ask, and where is it?** If you cannot find it in ten seconds, that is the finding.
2. **Who did what?** Passive voice concentrated around problems usually means the actor is being protected.
3. **What would this sentence mean if it were false?** A sentence that could not be false is not saying anything.
4. **What is the number?** Vague magnitude — `significant improvement`, `many users` — is either unmeasured or unflattering. Ask which.

Report the structural problem first. Word-level fixes on a draft with a buried conclusion are rearranging furniture.
