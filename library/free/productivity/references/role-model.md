# Role Model

Role bundles: `individual_contributor`, `manager`, `manager_of_managers`, `executive`. Role changes defaults, output altitude, routine emphasis, and visible skills. It is not identity, authorization, or access control.

## First-use onboarding
If no valid role profile exists, ask about the job rather than title:
1. Do you directly supervise people?
2. Do any of the people who report to you supervise people themselves? (Senior staff or project leads who supervise no one don't count.)
3. If yes: do any of those managers have managers or supervisors reporting to them?
4. Do you head the whole organization, or sit on its top leadership team? Your own teams, branch or department don't count. If their reports all do the work themselves, ask instead: do you head the whole organization yourself (for example, a small company or office)?
5. What occupies most of your work?

Fixed mapping: no people supervision → IC; supervises ICs → Manager (first line, 1 layer); supervises first-line managers → Manager of Managers (2 layers); supervises managers of managers → Manager of Managers, level `senior_manager_of_managers` (3+ layers); heads the whole organization or sits on its top leadership team → Executive. Record layers as `management_layers` (0–3, 3 = three or more) and the management level as `management_level`: none, L1 (first line), L2 (division or department), L3 (office or element), and, for executives, ask which fits: an organization-wide function such as HR, IT, finance or operations (L4), the deputy head (L5), or the head (L6); store the answer as `org_scope` (function, deputy, head). A chief operating officer is always asked. Levels are responsibility scopes, not a chain of command or a ranking, and never grant access (the knowledge-work plugin's `references/work-profile-model.md`). Never infer the level from a title ("director", "executive director", "chief petty officer") or from "my org" / "the business", which usually mean the person's own part. Ask a follow-up when answers conflict. Show the result and allow confirm/override. Provide `change my role`. Store facts, derived role, confirmation, and date in user-owned persistent state; never in the installed plugin folder.
