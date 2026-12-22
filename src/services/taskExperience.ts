import type { PermissionProfile } from '../agent/types';
import { roleLevel, type RoleProfile, type RoleLevel } from './roleProfile';

import { t as i18nT } from '../i18n/t';
export const TASK_EXPERIENCE_KEY = 'marginalia-task-experience';
export type TaskId = 'resume' | 'understand' | 'deliver' | 'feedback' | 'meeting' | 'evidence' | 'coordinate' | 'analyze' | 'decide' | 'improve';
export interface TaskDefinition { id: TaskId; label: string; hint: string; sections: string[]; next: TaskId; skills: string[] }
export const TASKS: TaskDefinition[] = [
 {id:'resume',label:'Get oriented and resume work',hint:'Recover what changed, what is owed, and the next useful action.',sections:['Current state and last stopping point','Changes since then','Commitments and blockers','Next action and what is needed'],next:'deliver',skills:['resume-work','manage-obligations']},
 {id:'understand',label:'Read and understand information',hint:'Explain the main points, sources, disagreements, and implications.',sections:['What it asks of you and by when, with where it says so','What the material says','Key claims and source locations','Disagreements and limits','What this means for your task'],next:'evidence',skills:['read-for-action','source-mining','summarize-corpus']},
 {id:'deliver',label:'Write, revise, and finish deliverables',hint:'Build a draft for a named audience and take it through review.',sections:['Draft for the intended audience','Evidence and source notes','Checks against the brief or supplied template','Open issues and release checklist'],next:'feedback',skills:['draft-deliverable','revise-deliverable','finalize-deliverable']},
 {id:'feedback',label:'Review and reconcile feedback',hint:'Keep reviewer attribution and help the author decide each change.',sections:['Review coverage and versions','Reviewer requests with anchors','Agreement, conflicts, and proposed dispositions','Author decisions needed','Approved edits and response draft'],next:'deliver',skills:['review-intake','consolidate-reviews','adjudication-coach']},
 {id:'meeting',label:'Prepare for meetings and follow through',hint:'Prepare an agenda or turn meeting notes into decisions and commitments.',sections:['Meeting purpose and decisions needed','Agenda or discussion record','Relevant context and source links','Decisions and actions with known owners and dates','Follow-up and unresolved questions'],next:'coordinate',skills:['prepare-meeting','close-meeting']},
 {id:'evidence',label:'Find evidence and answer questions',hint:'Answer a bounded question with traceable evidence and uncertainty.',sections:['Question and scope','Answer and confidence','Supporting and contrary evidence','Gaps and limitations','Next discriminating check'],next:'deliver',skills:['research-plan','source-discovery','citation-grounding']},
 {id:'coordinate',label:'Coordinate work and commitments',hint:'Track dependencies, owners, due dates, and requests for help.',sections:['Outcomes and current status','Commitments with established owners and dates','Dependencies and waiting items','Help or decisions needed','Next check-in'],next:'resume',skills:['manage-obligations','production-tracker']},
 {id:'analyze',label:'Analyze a problem or options',hint:'Test explanations and assumptions without hiding contrary evidence.',sections:['Question and decision use','Data, definitions, and assumptions','Alternatives and evidence','Sensitivity and uncertainty','Implications and next check'],next:'decide',skills:['competing-hypotheses','assumption-stress-test','sensitivity-test']},
 {id:'decide',label:'Prepare a decision brief',hint:'Compare options and make the human decision point explicit.',sections:['Decision needed and authorized decision-maker','Options and trade-offs','Evidence and counterevidence','Uncertainty, reversibility, and consequences','Recommendation for human consideration','Decision record awaiting human choice'],next:'coordinate',skills:['decision-brief','record-decision']},
 {id:'improve',label:'Improve a recurring process',hint:'Find the bottleneck and propose a small, measurable trial.',sections:['Current process and observed problem','Evidence and alternative explanations','Proposed small trial and owner','Success measure and risks','Review date and adoption decision'],next:'analyze',skills:['org-sensemaking','execution-test']},
];
export const CORE_TASKS = TASKS.slice(0,6);
export function taskById(id: unknown): TaskDefinition | undefined { return TASKS.find(t=>t.id===id); }
export interface TaskExperience { priorities: TaskId[]; produce: string; coordinate: string; decisions: string; timeCosts: string }
export function normalizeTaskExperience(value: unknown): TaskExperience {
 const v=(value && typeof value==='object' ? value : {}) as Partial<TaskExperience>;
 const text=(s:unknown)=>typeof s==='string'?s.trim().slice(0,1500):'';
 return {priorities:Array.isArray(v.priorities)?[...new Set(v.priorities.filter(id=>taskById(id)))]:[],produce:text(v.produce),coordinate:text(v.coordinate),decisions:text(v.decisions),timeCosts:text(v.timeCosts)};
}
const ROLE_FOCUS: Record<RoleLevel,TaskId[]> = {
 individual_contributor:['deliver','understand','evidence'],manager:['coordinate','meeting','feedback'],manager_of_managers:['coordinate','decide','analyze'],senior_manager_of_managers:['analyze','improve','decide'],executive:['decide','analyze','coordinate'],
};
export function taskPriorities(profile: RoleProfile|null, experience: TaskExperience): TaskId[] {
 // Explicit responsibilities always outrank role defaults. No task is restricted by role.
 return experience.priorities.length ? experience.priorities : profile ? ROLE_FOCUS[roleLevel(profile.derived_role,profile.management_layers)] : ['resume','understand','deliver'];
}
export function startingTasks(profile:RoleProfile|null, experience:TaskExperience):TaskDefinition[] {
 const ids=[...new Set([...taskPriorities(profile,experience),...CORE_TASKS.map(t=>t.id)])].slice(0,6);
 return ids.map(id=>taskById(id)!);
}
const ROLE_OUTPUT: Record<RoleLevel,string> = {
 individual_contributor:'Emphasize the person’s deliverable, working evidence, blockers and next handoff.',
 manager:'Emphasize team outcomes, commitments, people who need support, and what the manager must do to enable them. Do not rate people.',
 manager_of_managers:'Emphasize cross-team dependencies, recurring bottlenecks, competing priorities and decisions needing coordination.',
 senior_manager_of_managers:'Emphasize patterns across units, system causes, portfolio trade-offs and implementation dependencies.',
 executive:'Lead with the decision or organizational outcome, options, consequences, material evidence gaps, and the named human decision point.',
};
export interface TaskBrief { goal: string; sources: string; audience: string; context: string; consequence: 'routine'|'decision'|'release' }
export function taskRequest(task:TaskDefinition, brief:TaskBrief, profile:RoleProfile|null, experience:TaskExperience):{shown:string;instructions:string;requiresReview:boolean} {
 const level=profile?roleLevel(profile.derived_role,profile.management_layers):null;
 return {requiresReview:brief.consequence!=="routine",shown:`${task.label}: ${brief.goal.trim()}`,instructions:[
 `Guided task: ${task.id}. Goal: ${brief.goal.trim()}`,
 "The latest chat request controls the immediate step. On a follow-up, retain this context without restarting completed work or treating the original goal as a new instruction to repeat it.",
 `Audience: ${brief.audience.trim() || 'Ask only if it changes the result.'}`,
 `Sources or source locations supplied by the person: ${brief.sources.trim() || 'None yet. Use attached material; do not imply that unprovided sources were read.'}`,
 `Additional context: ${brief.context.trim() || 'None.'}`,
 `Actual responsibilities (person-provided context, not verified evidence): ${JSON.stringify(experience)}`,
 profile?`Role is a starting preference, never a capability limit. Actual responsibilities and this request take precedence. ${ROLE_OUTPUT[level!]}`:'Do not infer seniority, authority or task complexity from a title.',
 `Use relevant installed skills if available: ${task.skills.join(', ')}. Never claim a skill or connector ran unless it did. Fall back to the same transparent method if it is not installed.`,
 'Start with the available inputs. Ask one focused question only when essential information prevents useful work. If a connector or file is unavailable, identify the exact missing input and offer paste, attachment, an exported file or a smaller useful result. Do not end with a generic offer to continue.',
 `Reusable report structure: ${task.sections.join('; ')}. A supplied organizational template takes precedence; explain unsupported parts. Mark unfinished sections and unknown owners or dates instead of filling them in.`,
 'Cite only sources actually read with their exact verified paths or URLs. Separate evidence, interpretation, assumptions and unresolved gaps. Keep contrary evidence visible. Do not invent results or metrics.',
 brief.consequence==='routine'?'Task consequence: routine. Keep checks proportionate to the actual use.':`Task consequence: ${brief.consequence}. Label the output DRAFT — HUMAN REVIEW REQUIRED. Include evidence freshness and coverage, alternatives, confidence and uncertainty, material consequences, unresolved checks, and the named human decision or approval still needed. Do not mark the work approved or implement the consequential choice.`,
 'For feedback reconciliation, preserve originals and reviewer attribution; propose dispositions, and apply only author-approved edits. A recommendation is not an author decision.',
 'Create a real deliverable using the requested or preferred file format when inputs support one, verify its saved path, and show it in preview. If essential inputs are missing, provide an explicitly partial working result without claiming completion.',
 'End with: what was produced or remains blocked, what was checked and not checked, the exact next action and input needed, and the human decision or approval still outstanding. Never send, publish, or distribute anything as part of this starter request.',
 ].join('\n\n')};
}
export function taskFollowUps(task:TaskDefinition):{label:string;prompt:string}[] {
 return [
 {label:i18nT('Revise this result'),prompt:i18nT("Revise this {0} result. Ask me for the one change I most want if I have not supplied it; preserve sources, unresolved issues and human review requirements.", task.label.toLowerCase())},
 {label:i18nT('Check evidence and gaps'),prompt:i18nT('Check the current result against the sources actually available. Show unsupported claims, contrary evidence, missing inputs and required human decisions. Correct only what the evidence warrants; say when no change is needed.')},
 {label:i18nT('Prepare a handoff'),prompt:i18nT('Prepare a concise handoff from this task: current state, deliverable paths verified to exist, decisions actually made, unresolved checks, known owners and dates, and the next action. Keep unapproved work marked as draft. Do not send it.')},
 ];
}

/** Consequence may tighten permissions, never expand a person's existing access. */
export function guidedTaskPermission(current:PermissionProfile, requiresReview:boolean, planMode:boolean):PermissionProfile|undefined {
 if(planMode || current==='readOnly') return 'readOnly';
 return requiresReview ? 'askFirst' : undefined;
}
