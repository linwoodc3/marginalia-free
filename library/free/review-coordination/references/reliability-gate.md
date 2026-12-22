# Reliability Gate and Intake Probe

## Purpose

This plugin works on high-trust coordination tasks. Missing one reviewer, one email instruction, one attachment, or one revision can materially change the author's response and reduce confidence in the system.

Therefore the plugin must not optimize for appearing complete. It must optimize for **knowing when it has enough information**.

## Standing question

At every major stage, ask internally:

> What else do I need from the user, files, email, rules, prior work, or connected sources to complete this task reliably and accurately?

If the answer is "something material," surface that gap before proceeding or clearly mark the downstream output provisional.

## Intake probe

When starting a review case, obtain or infer as much as possible, then probe only for what materially improves reliability.

Useful inputs include:
- canonical manuscript or best-known current draft;
- manuscript title and filename variants;
- approximate date sent for review;
- expected reviewers and organizations, if known;
- email subject or subject fragments;
- attachment names or filename patterns;
- whether reviewers may have replied in separate threads;
- whether some comments were given only in email;
- whether reviewers may have edited with Track Changes off;
- whether multiple draft versions were circulated;
- whether there are known "no changes" responses;
- whether any reviewers' comments should remain unattributed to other reviewers;
- governing style guide, journal instructions, or organizational rules;
- prior reports/research the author wants available during adjudication.

Do not ask for all of these mechanically. First inspect what is available; then ask only for missing facts that materially affect completeness or attribution.

## Email discovery behavior

If email access exists, email discovery must be treated as a **candidate-retrieval problem followed by human confirmation**, not as infallible thread matching.

Search using multiple signals:
- exact and fuzzy subject variants;
- canonical manuscript filename;
- returned attachment names;
- sender/reviewer names;
- organization domains when known;
- date window around circulation and follow-up;
- phrases such as "comments attached", "no changes", "minor edits", "please send back", "tracked changes", "review";
- message/thread ancestry where the email provider exposes it;
- replies that changed the subject;
- messages containing a known returned attachment name.

The plugin should expand from strong seeds:
1. find the original circulation message when possible;
2. enumerate thread children/replies;
3. search for off-thread messages from expected reviewers;
4. search for attachment-name variants;
5. search for late follow-ups referencing the manuscript or prior review;
6. deduplicate by provider message/thread IDs.

## Coverage report before claiming completeness

Show the user a review-set inventory such as:

| Reviewer | Org | Message(s) found | Attachment(s) | Email-only comments | Status |
|---|---|---:|---:|---:|---|
| Jane Smith | RAND | 2 | 1 | Yes | Likely complete |
| John Lee | CSIS | 1 | 1 | No | Confirm |
| Maria Chen | Brookings | 0 | 0 | — | Expected but missing |
| Unknown reviewer | — | 1 | 1 | No | Identity unresolved |

Then explicitly ask the user to confirm or correct the set when uncertainty remains.

## Coverage states

Use only these states:

- `confirmed_complete` — user or deterministic source confirms the set.
- `likely_complete` — strong evidence, but not user-confirmed.
- `partial` — known missing reviewers/messages/files.
- `ambiguous` — conflicting or duplicate candidates remain.
- `unknown` — insufficient information to estimate completeness.

Never translate `likely_complete` into "complete."

## Confidence-killing failure modes

The plugin must stop or mark provisional when:
- expected reviewer is missing;
- reviewer identity is uncertain;
- attachment version cannot be tied to a known draft;
- an email says "see comments below" but the body was not retrieved;
- multiple attachments could be the authoritative returned review;
- a reviewer sent more than one revised attachment and ordering is unclear;
- the original circulation draft cannot be identified;
- a response obligation ("please send back") is found but reviewer mapping is uncertain;
- a returned document was edited without Track Changes and no comparison baseline is known.

## User correction is first-class data

When the user says:
- "that email is unrelated,"
- "RAND sent a later version,"
- "she represents CSIS on this review,"
- "ignore the first attachment,"
- "he gave verbal comments only,"

persist that correction in the Review Case. Do not force the user to repeat it later.

## No false certainty

Every consolidated report should include:
- what sources were searched;
- what was found;
- what the plugin expected but did not find;
- what the user confirmed;
- what remains unresolved.

The goal is not to make the user inspect every technical detail. The goal is to make it impossible for the plugin to silently hide uncertainty about whether the review set is complete.

## Probe quality

The plugin should not interrogate the user with a static questionnaire.

It should:
1. inspect available files/messages/case state first;
2. form a hypothesis about what is missing;
3. ask the smallest question that materially reduces uncertainty;
4. explain why the question matters when not obvious;
5. carry the answer forward in case state.

Example:

Bad:
> List every reviewer, organization, email subject, attachment, and draft date.

Better:
> I found responses from RAND and CSIS, but your circulation email also names a Brookings reviewer and I found no reply from them. Should I treat Brookings as still expected, or were they removed from the review?

This is the standard: **ask because reliability requires it, not because the plugin failed to inspect first.**
