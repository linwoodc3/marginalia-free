# Work profile model

How `learn-me`, `kw-setup` and the role pages describe a person's work, so
help fits them. Adapted from the Marginalia knowledge profile bundle
(v1.1, 2026-10-14): its levels, archetypes, functions, relationships and
evidence rules, mapped onto the suite's own skills and page types. Its four
draft skills are folded into existing ones rather than added (see the end).
The offline page `work-profile-reference.html` beside this file shows the
same model to browse; its "About me" demonstration is fictional and is not
an inference engine.

Four things stay separate and are never inferred from each other:

| What | Says | Where it is kept |
| --- | --- | --- |
| Management level | Scope of responsibility | Profile (`kw_profile.mjs`, Marginalia's Your role) |
| Work archetypes and functions | What the work is | `learn-me` facts (`core_work`) |
| Relationships | Who they work with, and how | Team list (confirmed); `learn-me` (other relationships) |
| Authority and access | What they or the agent may do | The host's permissions and the person's say, never learned |

**Authority is never inferred.** A title, signature block, email thread,
calendar invite or team chart grants no access and no right to act. A level
or an archetype never unlocks a page, a mailbox or an action.

## Management levels

| Level | Responsibility | Suite level (`kw_profile` level) | Role |
| --- | --- | --- | --- |
| none | No one reports to them | individual_contributor | Individual contributor |
| L1 | First-line manager: direct supervision, team delivery, coaching | manager | Manager (first line) |
| L2 | Division or department leader: several teams and their supervisors | manager_of_managers | Manager of managers |
| L3 | Office or element leader: several divisions, broader outcomes | senior_manager_of_managers | Manager of managers (senior) |
| L4 | Enterprise function executive: an organization-wide function such as HR, IT, finance or operations | executive | Executive (enterprise function) |
| L5 | Deputy organization head: integration across functions, delegated direction | executive | Executive (deputy head) |
| L6 | Organization head: whole-organization direction and accountability | executive | Executive (organization head) |
| unknown | Not established yet | (ask; use the individual contributor baseline meanwhile) | |

Rules: levels are responsibility scopes, not a required chain of command
(a head of HR may report straight to L6). Titles and head counts alone never
set a level: "Director" is unknown until asked; a chief operating officer
may be L4 or L5, so ask. What the person confirmed outranks any inference;
a later reading that disagrees is offered as a question, never applied.

## Work archetypes

Non-exclusive patterns of work, never a judgment of the person: one primary
and any number of secondary, each inferred until they confirm. Archetypes
never set a level or grant anything.

| Archetype (id) | The work | Typical functions |
| --- | --- | --- |
| Administrative supporter (`administrative_supporter`) | Coordinating routine work, records, scheduling and requests | intake_triage, organize_retrieve, coordinate_followup, create_produce |
| Executive enabler (`executive_enabler`) | Helping a principal prepare, coordinate, decide and follow through | coordinate_followup, communicate_influence, plan_prioritize, monitor_adapt |
| Service and operations practitioner (`operations_practitioner`) | Delivering repeatable service and processing work | intake_triage, review_assure, create_produce, monitor_adapt |
| Knowledge and content producer (`content_producer`) | Producing, editing and maintaining communications and knowledge | research_learn, create_produce, review_assure, communicate_influence |
| Analyst and investigator (`analyst_investigator`) | Reducing uncertainty through evidence and analysis | research_learn, analyze_evaluate, review_assure, communicate_influence |
| Specialist and expert advisor (`specialist_advisor`) | Applying specialized expertise and advice | research_learn, analyze_evaluate, review_assure, decide_approve |
| Builder and problem solver (`builder_problem_solver`) | Developing and improving tools, systems and processes | analyze_evaluate, create_produce, review_assure, monitor_adapt |
| Project and program orchestrator (`project_orchestrator`) | Coordinating scope, milestones, contributors and risks | plan_prioritize, coordinate_followup, monitor_adapt, communicate_influence |
| Governance and assurance steward (`governance_steward`) | Evaluating requirements, compliance, evidence and controls | review_assure, analyze_evaluate, monitor_adapt, communicate_influence |
| Team leader (`team_leader`) | Delivering outcomes through a team and developing people | lead_develop, plan_prioritize, review_assure, monitor_adapt |
| Functional or division leader (`functional_division_leader`) | Stewarding several teams, resources and delivery | lead_develop, plan_prioritize, decide_approve, monitor_adapt |
| Strategic integrator (`strategic_integrator`) | Aligning execution across organizational boundaries | coordinate_followup, plan_prioritize, analyze_evaluate, monitor_adapt |
| Enterprise executive (`enterprise_executive`) | Setting enterprise direction and stewarding outcomes | decide_approve, plan_prioritize, monitor_adapt, communicate_influence |

## Work functions

The twelve recurring activities, each a question the person's work answers:
intake_triage (what is coming in and needs action?), organize_retrieve
(where is the right information?), research_learn (what do we need to
understand?), analyze_evaluate (what does the evidence support?),
create_produce (what should be written, built or delivered?), review_assure
(is it correct and does it meet standards?), plan_prioritize (what happens
next, in what order?), coordinate_followup (who owes what by when?),
decide_approve (what choice or approval is needed?), communicate_influence
(who must know, understand or act?), lead_develop (how do we support and
develop people?), monitor_adapt (what changed and what follows?).

## Relationships

Kinds: supervisor, principal (for an executive enabler), direct_report,
peer, collaborator, project_owner, reviewer, approver, stakeholder, advisor,
delegate. Each carries its source, whether the person confirmed it, and when
it was last checked. **A direct report is never recorded until the person
confirms it**; the stores refuse an inferred team fact. A relationship is
never a permission.

## Evidence classes

| Class | Kept as |
| --- | --- |
| Declared by the person | `confirmed` |
| Confirmed by the person from a source shown to them | `confirmed` |
| Supported by a source, not yet confirmed | `inferred`, with the source |
| Speculative | not kept; ask if it matters |
| Unknown | not kept; say "not known" |

Keep stable facts apart from temporary assignments (say "acting until
Dec 31" in the value) and from preferences. An inferred fact not checked
for 90 days is stale: re-check it before relying on it. Missing evidence is
never permission to fill in; report not known or partial, and show
contradictions instead of averaging them away.

## Pages that fit

Suggestions only, from existing page types, at most two at a time, and
never switched on for them. A page they turned off stays off whatever the
profile later says.

| Level | Start with |
| --- | --- |
| none | morning-rollup (individual contributor), end-of-day-rollup, email-catch-up, brag-sheet |
| L1 | morning-rollup (manager), one-on-one, production-tracker, team-overview, team-goals, upward-report |
| L2 | morning-rollup (manager of managers), managers-overview, upward-report, org-brief |
| L3 | morning-rollup (senior manager of managers), managers-overview, org-brief, upward-report |
| L4 | morning-rollup (senior manager of managers, scoped to the function), org-brief for the function, managers-overview, decision-record |
| L5, L6 | morning-rollup (executive), org-brief, decision-record, commitments-ledger |

| Archetype | Adds |
| --- | --- |
| executive_enabler | day-ahead-brief, delegated-inbox, scheduling-queue, commitments-ledger, stakeholder-card, trip-itinerary |
| analyst_investigator, specialist_advisor | evidence-ledger, frame, decision-record |
| project_orchestrator, operations_practitioner | actions, production-tracker, commitments-ledger |
| governance_steward | evidence-ledger, decision-record |
| content_producer, builder_problem_solver | frame, loop-state, actions |
| administrative_supporter | actions, scheduling-queue, commitments-ledger |
| team_leader | one-on-one, team-overview, team-goals |
| functional_division_leader | managers-overview, org-brief, team-goals |
| strategic_integrator, enterprise_executive | org-brief, decision-record, commitments-ledger |

An executive enabler may need the principal's visibility without the
principal's authority: only what was explicitly delegated, drafts marked as
drafts.

## Audience

A morning roll-up is written for the person's superior; a personal morning
view uses the same layout addressed to the person. Never address, share or
send either upward on the profile's say; sending is always the person's
explicit act.

## Where the bundle's draft skills went

| Bundle skill | In this suite |
| --- | --- |
| discover-work-profile | `kw-setup` (questions, level) and `learn-me` (everything learned while working) |
| refine-work-profile | `learn-me` (evidence, confirmation, staleness, forgetting) |
| compose-morning-brief | `morning-rollup` (audience and repeat rules added) and `end-of-day-rollup` |
| recommend-workflows | `learn-me` (pages that fit) and `work-preferences` (offers, at most one a week) |
