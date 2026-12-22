# Daily execution contracts

Read the section for the operation being performed. Host permissions and the person's existing authorization control mutations. A skill invocation alone does not authorize sending correspondence or inviting attendees.

## Correspondence

Resolve `email-search` to search with pagination and `thread-read` to complete bodies, message IDs, dates, recipients, and attachments. For chat, use the equivalent thread reader and stable message links. A pasted thread is a valid fallback; identify its cutoff and missing attachments.

Resolve `draft-write` only when a host actually supports saving drafts. Resolve `draft-read` to fetching the draft body, recipients, subject, and attachment references. Without read-back, report `saved_unverified`, not verified. Sending is a separate operation requiring existing explicit authorization or one concrete batch approval. Do not label, archive, or mark read as a side effect of drafting.

Before saving, check whether the person already has a draft for this reply. Preserve unrelated drafts. Record a local operation key comprising thread ID, reply-to message ID, and reviewed draft revision. After a timeout, inspect that exact draft or operation result before retrying. If existence cannot be determined, stop the write and return the draft in chat; do not create duplicates. Changed thread contents invalidate the prepared draft until re-read.

Delivery record: `thread_ref`, `reply_to_ref`, `coverage`, `asks_addressed`, `draft_text`, `recipients`, `subject`, `attachments`, `new_commitments`, `sources`, `unresolved`, `delivery {status, draft_ref, checked_at}`. Status is `prepared`, `saved_verified`, `saved_unverified`, `sent_verified`, `failed`, or `unknown`. A ready draft can still require the person to choose an exception or a proposed deadline; put that decision outside the recipient text.

## Capacity planning

Resolve `calendar-read` to expanded occurrences for the requested horizon, including moved/cancelled events and availability status. An all-day event is not automatically an all-day block: inspect free/busy status. Resolve `analysis-runtime` to a real executable and use `../scripts/plan_work.py` for the portable planning contract. An exported or pasted calendar plus explicit availability windows works without a connector. Without availability or effort estimates, return a provisional priority list, not a verified schedule.

The planner consumes JSON:

```json
{
  "windows": [{"start":"2026-10-12T09:00:00-04:00","end":"2026-10-12T12:00:00-04:00"}],
  "busy": [{"start":"2026-10-12T10:00:00-04:00","end":"2026-10-12T10:30:00-04:00"}],
  "buffer_minutes": 15,
  "completed_ids": [],
  "tasks": [{"id":"report","title":"Finish report","minutes":60,"priority":1,
             "due":"2026-10-12T12:00:00-04:00","not_before":null,
             "depends_on":[],"splittable":false}]
}
```

Supply offset-aware timestamps, whole positive effort minutes, and unique task IDs. `priority` is the person's chosen order (lower first), default 100; do not derive it from job title or message tone. `buffer_minutes` is reserved at the end of each merged availability window after subtracting busy intervals; it is not a claim about optimal buffer size. Use explicit local offsets across daylight-saving changes. Due dates without a time require a stated convention or a clarification, never an invented contractual deadline.

The deterministic heuristic handles ready tasks by priority, deadline, then ID, respecting dependencies and `not_before`. Tasks are indivisible unless explicitly splittable. It does not optimize all possible schedules. Report `no_slot_before_due` as "This plan did not find a slot before the deadline", not proof that no feasible schedule exists. Try an explicitly justified priority/splitting change before recommending a deadline move. Missing dependencies, cycles, blocked predecessors, and insufficient capacity are reported separately. A scheduled task's completion is only a plan assumption.

Run `python3 scripts/plan_work.py INPUT.json --out PLAN.json` from this plugin. It creates a new output file and refuses to overwrite one. Output includes scheduled blocks, unscheduled tasks with reasons, remaining minutes, and the assumptions used. Preserve the calendar cutoff and estimate sources alongside it. An `--out` result is a local file, not a calendar update.

Resolve `calendar-write` only for explicitly requested calendar changes. Re-read affected events immediately before writing, preserve existing meetings, use host operation IDs when available, and read back created blocks. If a write times out, inspect the result before retrying. On changed availability, replan. Never claim background reminders or automatic replanning unless a real scheduler exists.

## Obligation updates

Resolve `work-state-store` to a user-owned workspace or store with version-aware writes. Do not store personal records in the plugin. The portable helper `../scripts/obligation_store.py` stores state in SQLite by default (`obligations.sqlite`: `records`, `events` and an `open_obligations` view any agent can query), with revision checks, an exclusive writer transaction, source-bearing history, event-ID deduplication and read-back. Legacy JSON snapshots still work with a lock file and atomic replacement; `--import-json OLD.json obligations.sqlite` moves them over once. Remote stores must preserve the same semantics; they are not wired by this helper.

Use `python3 scripts/obligation_store.py obligations.sqlite EVENT.json --expected-revision N`. A new state starts at revision 0. Each accepted event increments the revision; replaying an identical event is a no-op, including after a lost response. Reusing an event ID for different content fails. A revision conflict requires re-reading and reconciling; never retry blindly. The helper prints the resulting revision and whether the event was applied, and reads back the saved snapshot. Writer contention fails without editing (SQLite waits up to 10 seconds for the writer slot); a lock left by a crashed writer needs inspection and recovery by the host, not automatic deletion.

Event fields: `event_id`, `record_id`, `kind`, `at` (offset-aware timestamp), `source_refs` (nonempty stable references), and `fields`. Kinds:

- `create`: fields `title`, `owner`, `counterparty`, `status` (`requested` or `committed`), optional `due`, `due_basis`, `completion_criterion`, `related_refs`. A proposed ask is `requested`, not a promise.
- `accept`: requested → committed; fields may include a supported `due` and `due_basis`.
- `amend`: active record → same status; only title, owner, counterparty, due, due_basis, completion_criterion, related_refs. Amending a deadline must carry the source of the agreement, or remain a proposal outside the store.
- `complete`, `cancel`, `supersede`: active record → corresponding terminal status; require `reason`; supersede also requires `replacement_id` referring to an existing active record.
- `reopen`: terminal record → committed; require `reason` and explicit evidence of the new agreement.

Omitted fields preserve old values. `due: null` deliberately clears a deadline. Due values are ISO dates or offset-aware timestamps. Every dated deadline requires `due_basis` identifying the source or stated convention. Owner/counterparty are nonempty source-supported references; unresolved identities stay outside the durable store. IDs are assigned once and reused for later events. Similar wording is only a merge candidate; do not merge obligations without checking deliverable, owner, counterparty, and scope.

The helper validates shape and transitions, not whether a message truly establishes agreement. The skill must perform that evidence check. Return the current view (`owed_by_me`, `owed_to_me`, `waiting`, `requested`, `unresolved`) plus the change set and persistence status. An old source cannot establish an obligation's current status without checking subsequent replies.
