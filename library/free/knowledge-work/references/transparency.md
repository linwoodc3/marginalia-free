# Transparency: breadcrumbs for the person, disclosure for recipients

Two different readers need to know how a result was made:

1. **The person using the suite** needs breadcrumbs: which skills ran,
   what was read, what wasn't checked, what came from general knowledge.
   That tells them how far to trust it and where to look.
2. **The people who receive what the person sends** (an email, a brief, a
   reply to a customer) receive the suite's disclosure line when the
   person's profile calls for it. This is a suite policy choice.

A disclosure line never replaces a check. Transparent output can still be
wrong, so basis labels and verification stay required.

## 1. Breadcrumbs (to the person)

**When:** after any substantive result that used a suite skill: a
deliverable, analysis, page, plan, triage or catch-up. **Not** after a
one-line answer, a clarifying question or casual chat. Profile
`breadcrumbs`: `brief` (default), `detailed` or `off`.

**Brief form:** one line in chat, after the answer, starting with `Basis:`

> Basis: frame-work → draft-deliverable · read q3-plan.docx and 41 emails (Sep 28 to Oct 5) · 2 points from general knowledge, marked · not checked: the budget figures

**Rules:**

- Name skills by their short name. Name sources by what a person would
  recognize, with ranges.
- Say "not checked: …" for anything material that wasn't verified. Say
  "nothing unchecked" only when that is true.
- Count general-knowledge points. Mark them in the body where they're
  material (`artifact-design.md` §6).
- **Detailed form** adds one line per skill: what it did, what it found,
  and what it didn't do.
- On a page, the same content goes in the "How this was made" footer
  card (the renderer does this from `breadcrumbs` in the spec).
- If asked "how did you get that?", use `knowledge-work:show-basis`.

## 2. Recipient disclosure (to others)

**When:** text written for the person to send or hand to someone else:
email, message, ticket reply, memo, brief, report, slide notes and pages
meant to be shared. Not for the person's own notes, a page only they will
read, or code.

**Default line**, placed at the end, after any signature:

> Drafted with AI assistance.

Profile `disclosure`:

- `recipients`: `footer` (default) or `none`.
- `text`: custom wording, for example "Prepared with help from an AI
  assistant and reviewed by {name}." `{name}` is replaced from the
  profile. Don't use "reviewed" wording unless the person reviews before
  sending; the suite never sends without the person's confirmation
  (`autonomy-policy.md`), so the claim holds when the profile says so.
- `with_sources`: `true` adds a short "Sources: …" line for briefs and
  reports, never for routine email.
- `locked`: set only by an org profile. The person can't turn it off.

**The person's call, stated plainly.** If the profile allows it and the
person asks to drop the line for one message, drop it for that message
only and note "disclosure removed at your request" in the breadcrumb. If
it's locked, keep it and say the org profile requires it.

**Never:**

- Hide the disclosure in white text, metadata or an attachment.
- Write a disclosure that overstates review or verification.
- Add disclosure to quoted text from someone else.
- Claim the person wrote something "personally" when the suite drafted it.

## 3. Pages (house-style artifacts)

Every page has a footer card: source and time, what wasn't checked, the
general-knowledge count, the skills used, and that an AI model wrote the
content (`artifact-design.md` §3.7). If the page is meant for sharing, the
footer also carries the recipient disclosure text.

## 4. Support and service replies

Replies to customers or requesters always carry the disclosure unless the
profile sets `recipients: none` and the org hasn't locked it. They also
say how to reach a person (A-11 §280 "humanity" and "transparency"
drivers; `productivity/references/library/README.md`).

## 5. Session banner

At session start, the suite shows one short line naming the active profile
(role, autonomy preset, disclosure on or off), so the person knows the
suite is on and how it's set. Profile `banner: false` turns it off.
