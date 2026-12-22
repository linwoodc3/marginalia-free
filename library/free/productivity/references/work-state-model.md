# Shared Work-State Model

A small, reusable set of durable objects supports every role profile.

## Core objects

### WorkItem
Generic active matter requiring awareness.

### Commitment
Promise by or to the user.

### Deliverable
Tangible output with purpose, audience, owner, due date, state, quality gate, dependencies.

### Meeting
Purpose, participants, prep, decisions, commitments, follow-up.

### Decision
Question, decision, rationale, evidence, alternatives, owner, revisit trigger.

### Dependency
Blocker/enabler with owner, expected resolution, consequence.

### WaitingOn
Expected response/input/approval from a person, org, or system.

### ContextPacket
Goal, last state, key files, decisions, blockers, questions, next likely action.

### Contribution
What happened, why it existed, evidence, observable outcome, mission relevance, growth, others enabled, organizational learning, feedback, unknowns.

### WorkEvent
Material state change used for timelines, deltas, reports, and routines.

### TeamMemberRef
A lightweight manager-owned reference, not an employee dossier.

Fields:
- personRef
- role/context
- active commitments visible to manager
- agreed development goals
- manager commitments to person
- known blockers requiring manager action
- recent meaningful feedback
- check-in context
- privacy boundary / source permissions

### TeamWorkRef
Team-level workstream with purpose, owner, status, dependencies, risks, decisions, and attention state.

### OrgSignal
A grounded observation about recurring patterns in coordination, capacity, process, stakeholder needs, dependencies, or organizational learning.

Never store speculative motive as an OrgSignal fact.

### SpecialistRef
Reference into an optional subplugin, e.g. ReviewCaseRef.

## Principle

Role views are projections over the same underlying state.

Do not duplicate an employee's personal state into a manager profile when a lightweight reference or explicit shared artifact is sufficient.

## Storage

Durable work state is SQLite by default (`../references/capability-contract.md`): one file per kind of record (for example `obligations.sqlite`), holding current records, their event history and views agents can query. It lives where the person's state lives (the profile's `state.dir`, or the vault in Marginalia), never in the installed plugin. Coordination between agents (findings, results, reviews, challenges, tasks) belongs in the host's agent forum, not in these records; an approved outcome moves from the forum into the record.
