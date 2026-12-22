# Durable work state in SQLite

## Decide what belongs in the store

Before persistence, use a brief maieutic check: What is the record actually claiming? Which source establishes it? What alternative or missing fact would change it? Who has authority to approve or decide? Ask the user only when an unresolved answer changes the record. Capture a concise rationale, sources and unresolved questions, not private reasoning transcripts. Reasoning alone is not evidence or approval.

Store records that must survive sessions, change over time or be queried by owner, subject or date. A single draft, source document, webpage or finished deliverable need not become a database record just because the suite touched it.

| Element | SQLite namespace | Authority and content |
| --- | --- | --- |
| Work loop and resumable task state | loop | Existing loop-state payload, findings and coverage |
| Human decisions | decision | Decision owner, stated decision, basis and revisit condition |
| Manager/team operating picture | manager-state | Person/team reference, obligations and supported observations |
| Team journal | team-journal | Derived index of approved Markdown notes; source path and digest |
| Evidence ledger | evidence | Claim, source passage/location, qualification and evidence status |
| Review case and rationale | review | Draft/version, reviewer request, human disposition and applied change |
| Analysis findings and checks | analysis | Test criterion, observed result, confidence and unresolved material gap |
| Deliverable revisions | deliverable | Artifact/version references and approved change metadata, not replacement document content |
| Terminology | terminology | Concept, language, approved equivalent, domain and governing reference |

Obligations already use `obligation_store.py`; the forum already uses `agent_forum.py`; what `learn-me` learns about the person uses `about_me.mjs` or `about_me.py` (its own file, so a fact can be truly forgotten, which this store's permanent history would prevent). Keep those specialized stores and their contracts. Do not create a second authoritative copy in this helper. Profiles and human-edited career notes keep their existing formats. Host stores still take precedence when bound and available.

## Resolve the backend

Resolve `work-state-store` using the capability contract. Use the bound host store if it supports the required record and read-back semantics. Otherwise, with a real shell/filesystem capability, use this plugin's `../scripts/work_state_store.py`, Python standard library only. Each plugin carries the same format/helper so it works independently. Choose `<resolved state.dir>/work.sqlite` outside the installed suite. A vault location must be resolved by its host; this helper does not implement Marginalia's native database format or automatically register tools.

An unavailable explicit binding is a reported limitation, not permission to silently replace it. Without a usable backend, return an exportable record and state that it was not saved.

## Read, reconcile, save, read back

1. Read current state for the namespace and subject/record ID. An absent database means no store has been initialized; it is not proof of complete historical coverage.
2. Reconcile the proposed record with current source versions and the relevant domain schema. The helper validates its envelope, not the plugin's full domain schema.
3. Mark unsupported or unresolved findings `provisional`; mark evidence-supported factual records `confirmed`; reserve `approved` for an actual human approval. A human decision still needs the decision owner's statement. Record IDs and subject references must identify the same work/person consistently, not rely on first-name guessing.
4. Submit a stable `event_id` and the exact current record revision (`0` for a new record). Current records and event history are written in one transaction. A repeated identical event does not duplicate history; changing its contents under the same ID is rejected. An old revision is rejected. On conflict or uncertain completion, read before retrying; do not loop blindly.
5. Read the record again and compare payload, source refs and revision before claiming verified persistence. A successful write result means committed; a previously applied event reports its original revision, which may no longer be current.

Example event file (`event.json` is an input/export, not the durable database):

```json
{
  "event_id": "meeting-2026-10-13-decision-1",
  "namespace": "decision",
  "record_id": "project-a-decision-1",
  "subject": "project-a",
  "occurred_on": "2026-10-13",
  "status": "confirmed",
  "payload": {"decision_owner": "manager:lee", "decision": "Use the approved release plan"},
  "source_refs": ["meeting-notes:2026-10-13#decision-1"]
}
```

```text
python scripts/work_state_store.py /resolved/state/work.sqlite put --event event.json --expected-revision 0
python scripts/work_state_store.py /resolved/state/work.sqlite list --namespace decision --record-id project-a-decision-1
python scripts/work_state_store.py /resolved/state/work.sqlite list --namespace team-journal --subject person:ana
python scripts/work_state_store.py /resolved/state/work.sqlite history --namespace decision --record-id project-a-decision-1
```

Run from the plugin folder, substituting the resolved state path. Unicode input is UTF-8; `--event -` accepts stdin. `list` orders the current timeline by `occurred_on`; `history` shows capture/revision order. The record's date and capture date are distinct. Domain date ranges can be filtered from list output or with SQL.

## Team journal remains quick and editable

After the manager approves a note, append it to the existing person Markdown record first. Index it using its stable note ID as `record_id`, stable person reference as `subject`, observation date as `occurred_on`, and `status: approved`. Payload includes `approved_by`, the Markdown source's SHA-256 as `source_digest`, note text/category and source version. `source_refs` names the Markdown record and note anchor. Never index an unapproved draft as an approved observation. The helper checks attribution fields, but cannot establish that a human really approved; the workflow must establish that fact.

The Markdown record is authoritative for human-edited journal content. If edited, reconcile its digest and approved note content before updating the derived index with the next revision. If indexing fails, say the note was saved in Markdown but its SQLite index is stale; do not append the note again. Existing notes are not automatically imported or rewritten. SQL supports a cross-team timeline without changing the manager's original records.

## Portability and limits

Ship the helper and schema instructions, not personal databases. The prep-move binary policy does not carry SQLite databases; a requested data migration needs a separate agreed export/import path. Do not rename or encode a database to evade that policy. The source webpages and reference notes remain files.

SQLite serializes writers; this helper uses `BEGIN IMMEDIATE` and a bounded timeout, not a multiuser synchronization service. [SQLite transaction documentation](https://www.sqlite.org/lang_transaction.html), §§2.1–2.2, checked 2026-10-13. For a live database backup, use SQLite's backup API rather than copying an open file: [official backup documentation](https://www.sqlite.org/backup.html), §1. These are implementation sources, not authority for what a person approved.

Saved implementation sources: [transactions](source-pages/sq1.html), [backups](source-pages/sq2.html). Each copy displays its original URL.
