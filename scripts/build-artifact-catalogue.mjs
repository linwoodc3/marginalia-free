// Builds a folder (default: <tmp>/marginalia-artifact-catalogue, not the repo,
// since each page embeds its font) with one page per knowledge-work artifact
// type with realistic data, plus the states every type must handle ("Not
// known", "partly done", "nothing needs you", a page that failed its checks).
// The visual reference for consistency, and what screenshot QA opens.
//
//   node scripts/build-artifact-catalogue.mjs [output-dir] [--accent "#f7e26b"]
import esbuild from 'esbuild';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const root = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const args = process.argv.slice(2);
const openAt = args.indexOf('--open');
if (openAt >= 0) args.splice(openAt, 1);
const accentAt = args.indexOf('--accent');
const accent = accentAt >= 0 ? args.splice(accentAt, 2)[1] : undefined;
const out = args[0] ?? path.join(tmpdir(), 'marginalia-artifact-catalogue');
const dir = mkdtempSync(path.join(tmpdir(), 'mv-art-'));
const entry = path.join(dir, 'entry.ts');
writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/services/artifactPreview.ts'))};\nexport { skillArtifactGuideSpec } from ${JSON.stringify(path.join(root, 'src/services/skillArtifactGuides.ts'))};\nexport { setReportAccent, renderReportPage } from ${JSON.stringify(path.join(root, 'src/agent/viz/viz.ts'))};\n`);
const bundle = path.join(dir, 'a.cjs');
await esbuild.build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', outfile: bundle, loader: { '.txt': 'text', '.ttf': 'base64' }, logLevel: 'error' });
const P = createRequire(import.meta.url)(bundle);
rmSync(dir, { recursive: true, force: true });
if (accent) P.setReportAccent(accent);

const today = '2026-10-05';
const cases = {
  'evidence-ledger': {
    artifact: 'evidence-ledger', id: 'ledger', task: 'summarize_sources',
    basis: { read: ['the 3 audit reports you shared', 'the agency website (retrieved today)'], unavailable: ['the 2024 board minutes'] },
    data: {
      question: 'Did the program meet its 2025 targets?',
      claims: [
        { claim: 'Enrollment reached 12,400, above the 12,000 target', basis_classes: ['artifact'], verification_status: 'verified', source_refs: ['audit-2025.pdf'], confidence: { level: 'high', rationale: 'Stated in the audited table on page 4.' },
          quotes: [{ text: 'Total enrollment for FY2025 was 12,412.', cite: 'FY2025 audit', ref: 'Table 2', where: 'page 4' }] },
        { claim: 'Cost per participant fell 8%', basis_classes: ['artifact', 'inference'], verification_status: 'unverified', inference_from: ['FY2024 and FY2025 totals'], confidence: { level: 'medium', rationale: 'Computed from two totals that use different cost definitions.' }, stance: 'limits' },
        { claim: 'The target was set by statute in 2019', basis_classes: ['model_knowledge'], verification_status: 'unverified', volatile: true },
        { claim: 'Who approved the revised target', basis_classes: ['unknown'], verification_status: 'unknown' },
        { claim: 'Completion rate stayed above 70%', basis_classes: ['retrieved'], verification_status: 'corroborated', source_refs: ['audit-2025.pdf', 'agency dashboard'], confidence: { level: 'high', rationale: 'Two independent sources agree.' } },
      ],
      gaps: [{ gap: 'No source for the 2019 target-setting', status: 'retrieval_required' }],
    },
  },
  actions: {
    artifact: 'actions', id: 'todo', task: 'track_actions', basis: { read: ['the meeting notes from Oct 1', 'your follow-up email'] },
    data: { today, items: [
      { text: 'Send revised budget to Finance', owner: 'Ana', due: '2026-10-01', source: 'Meeting notes, item 3' },
      { text: 'Confirm room for the review', owner: 'You', due: today },
      { text: 'Draft reply to Legal', owner: 'Sam', due: '2026-10-12' },
      { text: 'Share agenda', owner: 'You', due: '2026-09-28', status: 'done' },
    ] },
  },
  'decision-record': {
    artifact: 'decision-record', id: 'decision', task: 'decide', basis: { read: ['the options memo', 'the cost table you shared'] },
    data: { question: 'Launch the pilot in November or January?', state: 'open', authority: { decision_owner: 'Dana Reyes' }, proposal: 'Launch in January, after the staffing hires start.',
      reasoning_summary: 'Two of three sites cannot staff a November start; January costs about the same.',
      alternatives_considered: [{ option: 'November, all sites', why_not: 'Two sites lack staff.' }, { option: 'November, one site', why_not: 'Too small to learn from.' }],
      uncertainties: ['Hiring could slip into February'], revisit_trigger: 'If hiring is not complete by December 15', evidence_refs: ['options-memo.docx'] },
  },
  frame: {
    artifact: 'frame', id: 'frame', task: 'plan', basis: { read: ['your request', 'the board calendar'] },
    data: { purpose: 'Brief the board on pilot readiness', audience: 'Board members; not specialists', outcome: 'A go or no-go decision on Nov 14', horizon: 'Two weeks',
      evidence_standard: 'Numbers from the audit; site reports for staffing', authorities: 'Dana Reyes decides; the board approves',
      definition_of_done: 'A two-page brief with a recommendation and its evidence, approved by Dana', assumptions: ['The audit figures are final'], unknowns: ['Whether Site C has signed its lease'] },
  },
  'loop-state': {
    artifact: 'loop-state', id: 'loop', task: 'plan', basis: { read: ['this conversation'] },
    data: { stage: 'test', next_action: 'Check the totals in the cost table against the audit', done: ['Frame agreed', 'First draft written'], open: ['Cost totals', 'Site C status'], stale: ['Staffing numbers from September'],
      specialist_work: [{ what: 'Evidence ledger', by: 'research-evidence', status: 'Done', source: 'ledger preview' }] },
  },
  'state-not-known': {
    artifact: 'evidence-ledger', id: 'unknown', basis: { read: ['the review folder'], unavailable: ['the Legal mailbox'] },
    outcome: { state: 'unknown', question: 'whether Legal reviewed version 3', would_settle: 'The Legal reply, or the tracked-changes file from Legal', can_get: false }, data: {},
  },
  'state-partly-done': {
    artifact: 'actions', id: 'partial', basis: { read: ['the meeting notes'] },
    outcome: { state: 'partial', done: ['read the meeting notes'], not_done: ['the March email thread'], why: 'Email is not connected to Marginalia' },
    data: { today, items: [{ text: 'Send budget', owner: 'Ana', due: '2026-10-12' }] },
  },
  'state-nothing-needs-you': {
    artifact: 'actions', id: 'clean', basis: { read: ['the project tracker'] }, data: { today, items: [{ text: 'Share agenda', owner: 'You', status: 'done' }, { text: 'Book room', owner: 'Sam', status: 'done' }] },
  },
  'state-failed-checks': {
    artifact: 'evidence-ledger', id: 'bad', data: { claims: [{ claim: 'Sales rose 4%', verification_status: 'verified' }] },
  },
  'brag-sheet': {
    artifact: 'brag-sheet', id: 'brag', task: 'track_actions', basis: { read: ['My inbox and sent mail, Sep 29 to Oct 5 (64 emails)', 'My calendar, Sep 29 to Oct 5', 'Career/Brag sheet FY2026.md', 'Career/Hours FY2026.csv'] },
    data: {
      person: 'Jordan Lee', manager: 'Sam Ortiz', period: 'FY2026', today, fiscal_year_start: 10,
      goals: [
        { id: 'G1', text: 'Ship the Q4 planning model', measure: 'board approves by Nov 14', last_evidence: '2026-10-03', last_evidence_text: 'Legal and Finance agreed the timeline' },
        { id: 'G2', text: 'Grow as a briefer', measure: 'lead three program briefs', last_evidence: '2026-08-11', last_evidence_text: 'Second program brief' },
      ],
      focus: [{ text: 'Offer to brief the program leads on the Q4 model', goal: 'G2', due: '2026-10-16', why: 'G2 has been quiet since August' }, { text: 'Draft the data-retention memo', goal: 'G1', due: '2026-10-01' }],
      entries: [
        { date: '2025-11-20', kind: 'Praise', goal: 'G2', text: 'Sam: "That brief was the clearest we have had all year."', evidence: ['email: Re: Program brief, Nov 20'] },
        { date: '2026-02-12', kind: 'Delivered', goal: 'G1', text: 'Rebuilt the cost model; the board pack used it without corrections.', evidence: ['file: Models/Q2 cost model.xlsx', 'email: Board pack final, Feb 12'] },
        { date: '2026-05-06', kind: 'Enabled', text: 'Trained two new analysts on the forecasting workbook; both now run it alone.', evidence: ['calendar: Workbook training, May 6'] },
        { date: '2026-08-11', kind: 'Led', goal: 'G2', text: 'Briefed program leads on the mid-year forecast.', evidence: ['calendar: Program leads brief, Aug 11'] },
        { date: '2026-08-12', kind: 'Training', goal: 'G2', text: 'Finished Advanced forecasting (16 hours).', evidence: ['email: Course completion, Aug 12'] },
        { date: '2026-09-15', kind: 'Feedback', text: 'Asked to send drafts 48 hours earlier so reviewers have time.', private: true, evidence: ['one-on-one notes, Sep 15'] },
        { date: '2026-10-03', kind: 'Delivered', goal: 'G1', text: 'Got Legal and Finance to agree on the planning timeline in one meeting; the board date held.', evidence: ['email: Timeline agreed, Oct 3', 'calendar: Timeline sync, Oct 3'], new: true },
      ],
      job_jar: [
        { text: 'Draft the data-retention memo', goal: 'G1', due: '2026-10-01', source: 'email, Sam, Oct 2' },
        { text: 'Data storytelling course', goal: 'G2', source: 'suggested training' },
        { text: 'Send Legal the revised timeline', goal: 'G1', done: true },
      ],
      training: [{ date: '2026-08-12', type: 'Course', name: 'Advanced forecasting', detail: '16 h · agency academy' }, { date: '2025-04-30', type: 'Certification', name: 'PMP', detail: 'expires 2028-04-30' }],
      suggested_training: [{ name: 'Data storytelling', why: 'Serves G2 and Sam’s feedback on shorter briefs', source: 'agency catalog email, Sep 22' }],
      hours: [
        { week_start: '2026-08-24', hours: 41 }, { week_start: '2026-08-31', hours: 32, leave: true, note: 'Labor Day' }, { week_start: '2026-09-07', hours: 44 },
        { week_start: '2026-09-14', hours: 52, note: 'model deadline' }, { week_start: '2026-09-21', hours: null }, { week_start: '2026-09-28', hours: 49, note: 'board pack' }, { week_start: '2026-10-05', hours: 40 },
      ],
      hours_source: 'Agency timesheet, saved page',
      pay_period: { start: '2026-09-20', days: 14, target_hours: 80 },
      days: [
        { date: '2026-09-21', hours: 8, category: 'Planning model' }, { date: '2026-09-22', hours: 9, category: 'Planning model' }, { date: '2026-09-23', hours: 8, category: 'Planning model' },
        { date: '2026-09-24', hours: 8, category: 'Planning model' }, { date: '2026-09-25', hours: 7, category: 'Admin' },
        { date: '2026-09-28', hours: 10, category: 'Board pack' }, { date: '2026-09-29', hours: 9.5, category: 'Board pack' }, { date: '2026-09-30', hours: 8, category: 'Board pack' },
        { date: '2026-10-01', hours: 8, category: 'Planning model' }, { date: '2026-10-02', hours: 0, leave_hours: 8, leave_type: 'annual leave' },
        { date: '2026-10-05', hours: 9, category: 'Planning model' },
        { date: '2026-10-16', leave_hours: 8, leave_type: 'annual leave' },
      ],
    },
  },
  'brag-sheet-share': {
    artifact: 'brag-sheet', id: 'brag-share', task: 'track_actions', basis: { read: ['Career/Brag sheet FY2026.md'] },
    data: {
      person: 'Jordan Lee', manager: 'Sam Ortiz', period: 'Sep 29 to Oct 3', today, fiscal_year_start: 10,
      share: { cadence: 'weekly', to: 'Sam Ortiz', period: 'Sep 29 to Oct 3', bullets: ['Legal and Finance agreed the planning timeline in one meeting; the Nov 14 board date holds (G1).', 'Data-retention memo slipped to Oct 9; first draft is with Legal (G1).', 'Next: offer to brief the program leads on the Q4 model (G2).'], ask: 'Can I take the program leads brief on Oct 16?' },
      entries: [{ date: '2026-10-03', kind: 'Delivered', goal: 'G1', text: 'Got Legal and Finance to agree on the planning timeline in one meeting; the board date held.', evidence: ['email: Timeline agreed, Oct 3'], new: true }],
    },
  },
  'person-record': {
    artifact: 'person-record', id: 'ana', task: 'manage_team', basis: { read: ['your team notes for Ana Lopez'] },
    data: {
      person: 'Ana Lopez', period: 'FY2026 Q4', manager: 'Dana Reyes', today, objectives: ['Ship the Q4 planning model', 'Mentor one new analyst'],
      job_description: 'Senior analyst: builds the planning model and briefs program leads.',
      fiscal_year_start: 10,
      years: [{ fiscal_year: 'FY2026', notes: 5, strengths: 3, concerns: 1, ratings: 2, training: 1 }, { fiscal_year: 'FY2025', notes: 9, strengths: 5, concerns: 2, ratings: 4, training: 1 }, { fiscal_year: 'FY2024', notes: 4, strengths: 2, concerns: 0, ratings: 4, training: 0 }],
      career: ['2024-02-12 to now · Senior analyst, Planning Office · reports to you', '2021-03-01 to 2024-02-09 · Analyst, Budget Division · before your team', 'Interests: wants to lead a program brief series (one-on-one, 2026-03-10)'],
      training: [{ date: '2026-08-12', type: 'Course', name: 'Advanced forecasting', detail: '16 h · source: Ana’s weekly share, Aug 15' }, { date: '2025-04-30', type: 'Certification', name: 'PMP', detail: 'expires 2028-04-30 · source: Ana told you' }],
      development: ['FY2026 · Briefing senior leaders · evidence so far: two program briefs', 'FY2025 · Estimating under uncertainty · done: Advanced forecasting course'],
      categories: [
        { name: 'Quality of work', definition: 'Accurate, sourced and on time', rating: 'Meets expectations', rating_why: 'Model was accurate; one late delivery in August.' },
        { name: 'Collaboration', definition: 'Brings other teams along', rating: 'Exceeds expectations', rating_why: 'Got Legal and Finance to agree on the timeline twice.' },
        { name: 'Ownership', definition: 'Follows through without being chased' },
        { name: 'Growth', definition: 'Learns and helps others learn' },
      ],
      notes: [
        { date: '2026-07-09', category: 'Quality of work', tone: 'strength', text: 'Caught a double-counted cost line before the board pack went out.', objective: 'Ship the Q4 planning model' },
        { date: '2026-08-14', category: 'Collaboration', tone: 'strength', text: 'Got Legal and Finance to agree on the timeline in one meeting.', original: 'ana totally saved the timeline thing w legal+finance', ai: 'tidied wording; suggested category' },
        { date: '2026-08-28', category: 'Quality of work', tone: 'concern', text: 'Delivered the August forecast two days after the agreed date without flagging it.', original: 'forecast late again, she didnt tell me', ai: 'tidied wording; suggested category' },
        { date: '2026-09-17', category: 'Collaboration', tone: 'strength', text: 'Ran the cross-team review; both teams signed off.', date_basis: 'assumed' },
        { date: '2026-09-24', category: 'Growth', tone: 'neutral', text: 'Started pairing with Sam on model checks.', objective: 'Mentor one new analyst' },
      ],
      follow_ups: [{ text: 'Agree a heads-up rule for late deliveries', due: '2026-09-30' }, { text: 'Ask Sam how the pairing is going', due: '2026-10-12' }],
      checks: [{ level: 'check', text: 'Little to go on for Ownership, Growth this period (fewer than 2 notes each).' }, { level: 'info', text: '1 note had no date given; the day it was written was used.' }],
      suggestions: [
        { kind: 'recognize', text: 'Name the cross-team review in Thursday’s team meeting', basis: 'Notes on Aug 14 and Sep 17' },
        { kind: 'develop', text: 'Offer her the lead on the Q4 model review', basis: 'Two Quality and two Collaboration strengths' },
      ],
    },
  },
  'person-record-employee': {
    artifact: 'person-record', id: 'ana-employee', basis: { read: ['your team notes for Ana Lopez'] },
    data: {
      audience: 'employee', person: 'Ana Lopez', period: 'FY2026 Q4', manager: 'Dana Reyes', today, objectives: ['Ship the Q4 planning model', 'Mentor one new analyst'],
      categories: [
        { name: 'Quality of work', definition: 'Accurate, sourced and on time', rating: 'Meets expectations', rating_why: 'Model was accurate; one late delivery in August.' },
        { name: 'Collaboration', definition: 'Brings other teams along', rating: 'Exceeds expectations', rating_why: 'Got Legal and Finance to agree on the timeline twice.' },
      ],
      notes: [
        { date: '2026-08-14', category: 'Collaboration', tone: 'strength', text: 'Got Legal and Finance to agree on the timeline in one meeting.', original: 'ana totally saved the timeline thing w legal+finance', ai: 'tidied wording' },
        { date: '2026-08-28', category: 'Quality of work', tone: 'concern', text: 'Delivered the August forecast two days after the agreed date without flagging it.', original: 'forecast late again, she didnt tell me', ai: 'tidied wording' },
      ],
    },
  },
  'team-overview': {
    artifact: 'team-overview', id: 'team', task: 'manage_team', basis: { read: ['your team notes (6 people)'] },
    data: {
      period: '2026 Q3', today, categories: ['Quality of work', 'Collaboration', 'Ownership', 'Growth'],
      people: [
        { name: 'Ana Lopez', last_note: '2026-09-24', notes_by_category: { 'Quality of work': 2, Collaboration: 2, Growth: 1 } },
        { name: 'Ben Ito', last_note: '2026-09-30', notes_by_category: { 'Quality of work': 3, Ownership: 2 } },
        { name: 'Chloe Park', last_note: '2026-09-12', notes_by_category: { Collaboration: 1 } },
        { name: 'Dev Shah', last_note: '2026-08-02', notes_by_category: {} },
        { name: 'Priya Raman', last_note: '2026-10-01', notes_by_category: { 'Quality of work': 1, Collaboration: 3, Ownership: 1, Growth: 2 } },
        { name: 'Sam Okafor', last_note: '2026-09-19', notes_by_category: { Growth: 2 } },
      ],
      quiet: ['Dev Shah'],
      rating_scale: ['Below expectations', 'Meets expectations', 'Exceeds expectations'],
      ratings_given: { 'Quality of work': { 'Below expectations': 0, 'Meets expectations': 5, 'Exceeds expectations': 0 }, Collaboration: { 'Below expectations': 0, 'Meets expectations': 2, 'Exceeds expectations': 3 } },
      rating_mismatches: 1,
      follow_ups: [{ text: 'Agree a heads-up rule for late deliveries', person: 'Ana Lopez', due: '2026-09-30' }, { text: 'Approve Ben’s course request', person: 'Ben Ito', due: '2026-10-10' }],
      suggestions: [
        { kind: 'pairing', text: 'Pair Ben and Chloe on the audit write-up', people: ['Ben Ito', 'Chloe Park'], basis: 'Ben: 3 Quality strengths; Chloe asked for writing help (Sep 3)' },
        { kind: 'training', text: 'Short session on flagging slipping deadlines early', people: ['Ana Lopez', 'Ben Ito'], basis: 'Late-without-warning notes for two people' },
        { kind: 'cohesion', text: 'Rotate who runs the weekly review', basis: 'Collaboration notes cluster on two people' },
      ],
    },
  },
  'morning-rollup': {
    artifact: 'morning-rollup', id: 'am', task: 'manage_team', basis: { read: ['Inbox since yesterday (38 emails)', 'Calendar, Oct 5', 'Team notes', 'Team tracker'] },
    data: {
      level: 'manager', for: 'Jordan Wells', today,
      say_first: ['The audit ships Friday, a week early.', 'The Q4 model is at risk until Finance releases the cost data.', 'I need a yes or no on a contract analyst by Wednesday.'],
      asks: [{ text: 'Approve a contract analyst for Q4', by: '2026-10-08', why: 'Two people are carrying the model and the audit' }],
      escalations: [{ text: 'Finance has not released the cost data', impact: 'Q4 model slips a week per week of delay', mitigation: 'Asked their lead twice; meeting at 2pm' }],
      status: [
        { name: 'Audit actions', status: 'on_track', note: 'Ships Friday', owner: 'Ben Ito' },
        { name: 'Q4 planning model', status: 'at_risk', note: 'Waiting on cost data', owner: 'Ana Lopez' },
        { name: 'Reviewer tooling pilot', status: 'blocked', note: 'Budget not approved', owner: 'Priya Raman' },
        { name: 'Style guide refresh', status: 'on_track', note: 'Draft Oct 20', owner: 'Chloe Park' },
      ],
      changes: ['Audit deadline moved from Oct 20 to Oct 13', 'Legal returned comments on the data-sharing terms'],
      people: ['One person out Oct 12 to 16; cover arranged'],
      due_outs: [
        { text: 'Q4 staffing input to Jordan', owner: 'You', due: '2026-10-02' },
        { text: 'Audit actions write-up', owner: 'Ben Ito', due: '2026-10-09' },
        { text: 'Board pre-read', owner: 'You', due: '2026-10-12' },
        { text: 'Q4 planning model', owner: 'Ana Lopez', due: '2026-10-14' },
        { text: 'Style guide draft', owner: 'Chloe Park', due: '2026-10-20' },
        { text: 'Q3 board pack', owner: 'Priya Raman', due: '2026-09-22', done: true },
      ],
      calendar: [
        { date: '2026-10-05', label: 'Staff meeting', kind: 'meeting', start: '09:00' },
        { date: '2026-10-06', label: 'Catch up on email from leave', kind: 'email' },
        { date: '2026-10-07', label: '1:1 Ana', kind: 'meeting' },
        { date: '2026-10-12', label: 'Priya out', kind: 'away' },
        { date: '2026-10-13', label: 'Priya out', kind: 'away' },
      ],
      from_reports: ['Team tracker', 'Inbox since yesterday', 'Calendar for today'],
    },
  },
  'morning-rollup-ic': {
    artifact: 'morning-rollup', id: 'am-ic', task: 'manage_team', basis: { read: ['My inbox since yesterday (21 emails)', 'My calendar, Oct 5', 'My task list'] },
    data: {
      level: 'individual contributor', for: 'Dana Reyes', today,
      say_first: ['Section 3 of the Q4 model is done; section 4 is blocked on cost data.', 'I am out Friday afternoon.'],
      asks: [{ text: 'Chase Finance for the cost data', by: '2026-10-06', why: 'Section 4 cannot start without it' }],
      yesterday: ['Finished section 3 (sensitivity tables)', 'Reviewed Sam’s data checks'],
      today_plan: ['Draft the board pre-read outline', 'Pair with Sam at 2pm'],
      blockers: ['Cost data from Finance (asked Sep 29)'],
      due_outs: [
        { text: 'Board pre-read outline to Dana', owner: 'Me', due: '2026-10-07' },
        { text: 'Q4 model section 4', owner: 'Me', due: '2026-10-10' },
        { text: 'August forecast', owner: 'Me', due: '2026-10-01' },
      ],
      calendar: [
        { date: '2026-10-05', label: 'Stand-up', kind: 'meeting', start: '09:00' },
        { date: '2026-10-07', label: '1:1 with Dana', kind: 'meeting' },
        { date: '2026-10-09', label: 'Out from 1pm', kind: 'away' },
      ],
    },
  },
  'morning-rollup-manager-of-managers': {
    artifact: 'morning-rollup', id: 'am-mom', task: 'manage_team', basis: { read: ['Roll-ups from 3 managers', 'My inbox since yesterday (54 emails)', 'My calendar, Oct 5'] },
    data: {
      level: 'manager of managers', for: 'Maya Chen', today,
      say_first: ['Reviews is the one team off track: the reviewer backlog is two weeks.', 'Planning and Research are on track; the audit ships Friday.', 'I need the tooling budget decision this week.'],
      asks: [{ text: 'Approve the reviewer tooling budget', by: '2026-10-09', why: 'It clears the backlog and is Reviews’ main ask' }],
      escalations: [{ text: 'Reviewer backlog in Reviews', impact: 'Two weeks of delay for authors', mitigation: 'Research lending two reviewers for two weeks' }],
      status: [
        { name: 'Planning (Dana Reyes)', status: 'at_risk', note: 'Q4 model waiting on cost data', owner: 'Dana Reyes' },
        { name: 'Research (Ken Mori)', status: 'on_track', note: 'Spare capacity this month', owner: 'Ken Mori' },
        { name: 'Reviews (Lia Brandt)', status: 'off_track', note: 'Backlog two weeks', owner: 'Lia Brandt' },
      ],
      due_outs: [
        { text: 'Q4 plan to the board', owner: 'Planning', due: '2026-11-14' },
        { text: 'Audit actions', owner: 'Planning', due: '2026-10-13' },
        { text: 'Q4 staffing plan to Maya', owner: 'Me', due: '2026-10-08' },
      ],
      calendar: [
        { date: '2026-10-06', label: 'Staff meeting', kind: 'meeting' },
        { date: '2026-10-08', label: 'Budget review', kind: 'meeting' },
        { date: '2026-10-15', label: 'Quarterly business review', kind: 'meeting' },
      ],
      changes: ['Audit deadline moved from Oct 20 to Oct 13'],
      from_reports: ['Dana Reyes (Planning)', 'Ken Mori (Research)', 'Lia Brandt (Reviews)'],
    },
  },
  'morning-rollup-senior': {
    artifact: 'morning-rollup', id: 'am-senior', task: 'manage_team', basis: { read: ['Roll-ups from 3 directors', 'Leadership inbox since yesterday'] },
    data: {
      level: 'senior manager of managers', for: 'the Chief Operating Officer', today,
      say_first: ['Operations is on track except Reviews, which has a recovery plan.', 'The data-skills program needs a funding decision by Oct 31.'],
      asks: [{ text: 'Decide whether to fund one shared data-skills program', by: '2026-10-31', why: 'Three departments asked for it' }],
      status: [
        { name: 'Analysis and Planning', status: 'on_track', note: 'Audit early; Q4 plan on track' },
        { name: 'Publishing', status: 'at_risk', note: 'Reviews backlog; recovery under way' },
        { name: 'Data Services', status: 'on_track', note: 'Migration 70% done' },
      ],
      due_outs: [{ text: 'Q4 operating plan to the COO', owner: 'Me', due: '2026-10-20' }, { text: 'Board operations update', owner: 'Me', due: '2026-11-14' }],
      calendar: [{ date: '2026-10-15', label: 'Quarterly business review', kind: 'meeting' }, { date: '2026-10-28', label: 'Leadership offsite', kind: 'meeting' }],
      from_reports: ['Maya Chen (Analysis and Planning)', 'Omar Aziz (Publishing)', 'Rita Gomez (Data Services)'],
    },
  },
  'morning-rollup-executive': {
    artifact: 'morning-rollup', id: 'am-exec', task: 'manage_team', basis: { read: ['Roll-ups from 4 senior leaders', 'The change dashboard'] },
    data: {
      level: 'executive', for: 'the Board chair', today,
      say_first: ['Two of three change goals are on track; review workbench adoption is behind.', 'One funding decision this month: the shared data-skills program.'],
      asks: [{ text: 'Agree the data-skills investment at the October board', by: '2026-10-28' }],
      escalations: [{ text: 'Review workbench adoption at 40%', impact: 'Review quality checks stay manual', mitigation: 'Adoption lead named; target 70% by December' }],
      status: [
        { name: 'Every review through the workbench', status: 'off_track', note: '40% of reviews' },
        { name: 'Managers keep a dated record for each person', status: 'on_track', note: '9 of 11 managers' },
        { name: 'Quarterly reports lead with their asks', status: 'done', note: 'All units' },
      ],
      due_outs: [{ text: 'Board pack', owner: 'Chief of staff', due: '2026-10-21' }, { text: 'Regulator annual return', owner: 'Finance', due: '2026-11-30' }],
      calendar: [{ date: '2026-10-28', label: 'Board meeting', kind: 'meeting' }],
      from_reports: ['Chief Operating Officer', 'Chief Financial Officer', 'Chief People Officer', 'Chief Data Officer'],
    },
  },
  'email-catch-up': {
    artifact: 'email-catch-up', id: 'mail', task: 'summarize_sources', basis: { read: ['412 emails in Inbox and Sent, Sep 14 to Oct 3'], unavailable: ['3 encrypted attachments'] },
    data: {
      period: 'Sep 14 to Oct 3', today,
      coverage: { searched: 'Inbox and Sent, Sep 14 to Oct 3 (412 emails)', read: '412 message bodies; 37 threads', complete: false, gaps: ['3 encrypted attachments could not be opened.'] },
      do_first: [
        { text: 'Approve the Q4 cost assumptions', reason: 'Ana asked twice; the model is blocked until you do', owner: 'You', due: '2026-10-07', sources: [{ href: '/Users/me/Mail/ana-costs.eml', subject: 'Q4 model: cost assumptions', sender: 'Ana Lopez', date: '2026-10-01' }] },
        { text: 'Confirm whether the board pack moves to monthly', reason: 'Jordan needs your answer before Thursday’s staff meeting', due: '2026-10-08', sources: [{ href: '/Users/me/Mail/board-pack.eml', subject: 'Board pack cadence', sender: 'Jordan Wells', date: '2026-10-02' }] },
      ],
      changes: [{ text: 'The audit deadline moved from Oct 20 to Oct 13', reason: 'Two of your team’s deliverables depend on it', sources: [{ href: '/Users/me/Mail/audit-date.eml', subject: 'Audit timeline change', sender: 'Lia Brandt', date: '2026-09-26' }] }],
      follow_ups: [{ text: 'Thank Priya for covering the board pack', reason: 'She ran it alone while you were out', sources: [{ href: '/Users/me/Mail/board-pack-sent.eml', subject: 'Q3 board pack sent', sender: 'Priya Raman', date: '2026-09-22' }] }],
      read_next: [
        { text: 'Legal’s comments on the data-sharing terms', reason: 'Changes what the team can publish', sources: [{ href: '/Users/me/Mail/legal-terms.eml', subject: 'Data-sharing terms: our comments', sender: 'Legal', date: '2026-09-30' }] },
        { text: 'All-hands notes', reason: 'New review process starts in November', sources: [{ href: '/Users/me/Mail/all-hands.eml', subject: 'All-hands notes', sender: 'Comms', date: '2026-09-18' }] },
      ],
    },
  },
  'production-tracker': {
    artifact: 'production-tracker', id: 'work', task: 'manage_team', basis: { read: ['the team tracker', 'your follow-ups'] },
    data: {
      period: '2026 Q4', today,
      items: [
        { title: 'Q4 planning model', owner: 'Ana Lopez', stage: 'waiting_on_me', what_i_owe: 'Approve the cost assumptions', waiting_since: '2026-09-29', started: '2026-09-01', due: '2026-10-14', goal: 'Board approves the Q4 plan' },
        { title: 'Audit actions write-up', owner: 'Ben Ito', stage: 'waiting_on_me', what_i_owe: 'Review the draft', waiting_since: '2026-10-02', started: '2026-09-20', due: '2026-10-09' },
        { title: 'Reviewer tooling pilot', owner: 'Priya Raman', stage: 'blocked', started: '2026-09-15', due: '2026-10-20', goal: 'Cut review turnaround by a third' },
        { title: 'August forecast', owner: 'Ana Lopez', stage: 'in_progress', started: '2026-09-10', due: '2026-10-01' },
        { title: 'Style guide refresh', owner: 'Chloe Park', stage: 'in_progress', started: '2026-09-25', due: '2026-10-30' },
        { title: 'Data dictionary', owner: 'Sam Okafor', stage: 'not_started', due: '2026-11-10' },
        { title: 'Q3 board pack', owner: 'Priya Raman', stage: 'done', due: '2026-09-22' },
      ],
      owe_up: [{ text: 'Q4 staffing input to Jordan', by: '2026-10-12' }],
    },
  },
  'one-on-one': {
    artifact: 'one-on-one', id: 'ana-1on1', task: 'manage_team', basis: { read: ['your team notes for Ana Lopez', 'your follow-ups'] },
    data: {
      person: 'Ana Lopez', date: '2026-10-07', today,
      talk_about: [
        { text: 'Agree a heads-up rule for late deliveries', kind: 'follow_up', why: 'You promised this by Sep 30' },
        { text: 'Thank her for the cross-team review', kind: 'recognize', why: 'Both teams signed off on Sep 17' },
        { text: 'Whether she wants to lead the Q4 model review', kind: 'development', why: 'Fits her objective and two strengths noted' },
      ],
      ask_them: ['What would make the forecast easier to deliver on time?', 'How is pairing with Sam going?'],
      follow_ups: [{ text: 'Agree a heads-up rule for late deliveries', owner: 'You', due: '2026-09-30' }, { text: 'Send the Q4 model outline', owner: 'Ana', due: '2026-10-10' }],
      objectives: [{ objective: 'Ship the Q4 planning model', progress: 'draft done' }, { objective: 'Mentor one new analyst', progress: 'pairing with Sam since Sep 24' }],
      recent_notes: [{ date: '2026-09-17', category: 'Collaboration', tone: 'strength', text: 'Ran the cross-team review; both teams signed off.' }, { date: '2026-09-24', category: 'Growth', tone: 'neutral', text: 'Started pairing with Sam on model checks.' }],
    },
  },
  'team-goals': {
    artifact: 'team-goals', id: 'goals', task: 'manage_team', basis: { read: ['your Team profile', 'your team notes'] },
    data: {
      period: '2026 Q4', today,
      goals: [
        { goal: 'Board approves the Q4 plan', why: 'Funds next year’s work', measure: 'Approved by Nov 14', status: 'on_track', progress: 'draft done', contributors: ['Ana Lopez', 'Sam Okafor'], enablers: [{ text: 'Get Finance to release the cost data', due: '2026-10-01' }, { text: 'Book the board pre-read slot', due: '2026-10-20' }] },
        { goal: 'Cut review turnaround by a third', why: 'Authors wait too long', measure: 'Median under 5 days', status: 'at_risk', progress: '7 days now', contributors: ['Priya Raman', 'Chloe Park'], enablers: [{ text: 'Approve the reviewer tooling budget', owner: 'Jordan (my manager)', due: '2026-10-15' }], risks: [{ text: 'Reviewer backlog', impact: 'Two weeks of delay' }] },
        { goal: 'Everyone has a development goal', measure: 'Agreed in 1:1s by Oct 31', status: 'not_started', contributors: ['Whole team'], enablers: [{ text: 'Add a development question to every 1:1', done: true }] },
      ],
    },
  },
  'upward-report': {
    artifact: 'upward-report', id: 'up', task: 'manage_team', basis: { read: ['your team notes', 'the Q3 delivery tracker'] },
    data: {
      period: '2026 Q3', to: 'Jordan Wells', today,
      headline: 'The team delivered the audit and the planning model; to hold the Q4 schedule I need one more analyst.',
      asks: [{ text: 'Approve a contract analyst for Q4', by: '2026-10-15', why: 'Two people are carrying the model and the audit' }, { text: 'Decide whether the board pack moves to monthly' }],
      risks: [{ text: 'Single point of failure on the planning model', impact: 'Q4 plan slips if Ana is out', mitigation: 'Sam is pairing with her' }],
      wins: [{ text: 'Audit delivered a week early', why: 'Signed off Sep 22' }, 'Legal and Finance agreed the timeline'],
      themes: [{ text: 'Deadlines slip without warning more than they should', why: 'Notes on two people this quarter' }],
      development: ['Writing course for Chloe (requested)', 'Ana to lead the Q4 model review'],
      focus_next: ['Q4 plan to the board by Nov 14', 'Close the audit actions'],
      reflection: 'I let deadline slips go unflagged too long; I’ve agreed a heads-up rule with the team.',
    },
  },
  'managers-overview': {
    artifact: 'managers-overview', id: 'mom', task: 'manage_team', basis: { read: ['Q3 reports from 3 managers'] },
    data: {
      period: '2026 Q3',
      managers: [
        { name: 'Dana Reyes', team: 'Planning', asks: [{ text: 'Approve a contract analyst for Q4', by: '2026-10-15' }], risks: ['Single point of failure on the model'], themes: ['Deadlines slip without warning'], development: ['Writing', 'Model review lead'], support_for_manager: [{ text: 'Coach on delegating the model', why: 'Her report names one person carrying it' }] },
        { name: 'Ken Mori', team: 'Research', themes: ['Strong cross-team work'], development: ['Data skills'] },
        { name: 'Lia Brandt', team: 'Reviews', asks: [{ text: 'Budget for review tooling' }], risks: ['Reviewer backlog'], development: ['Data skills'] },
      ],
      cross_team: [
        { kind: 'training', text: 'One data-skills course for Research and Reviews together', managers: ['Ken Mori', 'Lia Brandt'], basis: 'Both reports list data skills' },
        { kind: 'partnership', text: 'Research helps Reviews clear the backlog for two weeks', managers: ['Ken Mori', 'Lia Brandt'], basis: 'Research reports spare capacity; Reviews reports a backlog' },
      ],
    },
  },
  'org-brief': {
    artifact: 'org-brief', id: 'org', task: 'manage_team', basis: { read: ['Q3 reports from 3 directors', 'the adoption dashboard'] },
    data: {
      period: '2026 Q3',
      decisions_needed: [{ text: 'Fund the shared data-skills program', by: '2026-10-31', why: 'one program for all units, or per-unit courses' }],
      change_goals: [
        { goal: 'Every review run through the workbench', status: 'at_risk', owner: 'Reviews', evidence: '40% of reviews this quarter' },
        { goal: 'Managers keep a dated record for each person', status: 'on_track', owner: 'All units', evidence: '9 of 11 managers' },
        { goal: 'Quarterly reports name their asks first', status: 'done', owner: 'All units' },
      ],
      themes: [{ text: 'Data skills are the most common development need', units: ['Research', 'Reviews', 'Planning'], basis: 'All three directors’ reports' }],
      capability_gaps: [{ text: 'Few people can check a model’s numbers end to end', why: 'Two units report single points of failure' }],
      investments: [{ option: 'Shared data-skills program', expected: 'Fewer single points of failure by Q2', cost: 'About 6 days per person', basis: 'Three units ask for it' }, { option: 'Per-unit courses', expected: 'Faster to start', cost: 'Similar total; less cross-unit pairing', basis: 'Two units prefer local control' }],
      risks: [{ text: 'Workbench adoption stalls in Reviews', impact: 'Review quality checks stay manual' }],
    },
  },
  'generic-glossary': {
    artifact: 'glossary', id: 'gloss', basis: { read: ['the French contract'] },
    data: { language: 'French to English', terms: [{ term: 'avenant', meaning: 'amendment', note: 'Not "addendum" in this contract' }, { term: 'résiliation', meaning: 'termination' }] },
  },  // An executive assistant's pages: each names the executive and marks who
  // handles each item (the executive, the assistant, or neither).
  'day-ahead-brief': {
    artifact: 'day-ahead-brief', id: 'day', task: 'prepare_meeting',
    basis: { read: ['your calendar for Oct 6, your inbox since Friday (61 emails) and the meeting folders'] },
    data: {
      executive: 'Elena Ward', assistant: 'Nina Alvarez', today, date: '2026-10-06', time_zone: 'Eastern', meetings_note: 'Pre-reads I have are in tomorrow’s meeting folder.',
      to_do: [
        { text: 'Choose one data-skills option to take to the board', detail: 'Ken Mori and Lia Brandt present one shared program or per-unit courses', meeting: 'Data-skills program options', when: '2:00 pm' },
        { text: 'Read the Q4 operating plan draft', detail: 'Not arrived. Planning promised it for Oct 2; I asked Dana Reyes again at 3 pm', meeting: 'Q4 operating plan review', when: 'Before 9:30 am' },
        { text: 'Say yes or no to the reviewer tooling budget', detail: 'Maya Chen needs the answer by Oct 9', meeting: 'One-on-one with Maya Chen', when: '11:00 am' },
      ],
      meetings: [
        { start: '8:30', end: '9:00', title: 'Staff huddle', why: 'Weekly', you_need_to: 'Nothing to prepare', pre_read: { status: 'none' } },
        { start: '9:30', end: '10:30', title: 'Q4 operating plan review', why: 'Directors present the draft plan', you_need_to: 'Agree what goes to the board on Oct 28', pre_read: { status: 'not_arrived' } },
        { start: '11:00', end: '11:30', title: 'One-on-one with Maya Chen', why: 'Standing', you_need_to: 'Answer on the reviewer tooling budget', pre_read: { status: 'ready', label: 'Maya’s note, Oct 2' } },
        { start: '12:30', end: '1:15', title: 'Lunch with Marcus Hale, Northwind Health', why: 'Marcus asked to talk about renewal', you_need_to: 'Listen; don’t commit to terms until Legal replies', pre_read: { status: 'ready', label: 'Stakeholder card', href: 'stakeholder-card.html' } },
        { start: '2:00', end: '2:45', title: 'Data-skills program options', why: 'Decision due to the board by Oct 31', you_need_to: 'Pick one option', decision: 'the data-skills program', pre_read: { status: 'ready', label: 'Options memo, Oct 2' } },
        { start: '4:00', end: '4:30', title: 'Legal: data-sharing terms', why: 'Legal’s comments on the Northwind terms', you_need_to: 'Hear the comments before the renewal talks', pre_read: { status: 'not_arrived' } },
      ],
      unknowns: [{ question: 'whether Legal’s lead attends the 4:00', detail: 'I asked the lead’s assistant at 3:10 pm and have no reply. If nobody confirms by 9 am, I’ll suggest moving it to Thursday at 4:00, which is free for you and Legal’s lead.' }],
      logistics: [
        { label: 'Lunch', value: 'Harbor Room, table for 2, 12:30. Confirmation HR-4471. Marcus is vegetarian; the booking notes it.' },
        { label: 'Rooms', value: 'All other meetings in your office or Boardroom 2. The 2:00 has the screen booked.' },
        { label: 'Travel', value: 'None tomorrow. Chicago trip starts Oct 14; see the itinerary.' },
      ],
      next_day: { summary: '4 meetings · first at 8:00', items: ['4 meetings, the first at 8:00', 'Town hall ends at 12:00 in Building A; the site visit in Building C now starts at 12:20 so you can walk over'] },
    },
  },
  'scheduling-queue': {
    artifact: 'scheduling-queue', id: 'sched', task: 'plan',
    basis: { read: ['Elena’s calendar, Oct 5 to Oct 16', '14 meeting requests in Elena’s inbox and mine'] },
    data: {
      executive: 'Elena Ward', assistant: 'Nina Alvarez', today, period: 'week of Oct 5',
      requests: [
        { request: '45 minutes on the board pack', from: 'Board chair', proposed: 'Thu Oct 8, 3:00, or Fri Oct 9, 8:30', suggestion: 'Thu 3:00. Moves your one-on-one with Ken Mori to Friday at 10:00; Ken is free', answer_by: '2026-10-05' },
        { request: 'Quarterly business review, Oct 15', from: 'Strategy team', proposed: 'Full day, 9:00 to 4:00', suggestion: 'Join the morning by video from Chicago; you fly home that afternoon', answer_by: '2026-10-07' },
        { request: '15-minute welcome for new starters', from: 'HR', proposed: 'Thu Oct 22, 9:00', suggestion: 'Yes. Nothing else that morning', answer_by: '2026-10-09' },
      ],
      conflicts: [
        { when: 'Thu Oct 8, 10:00', what: 'Budget review with Finance overlaps the end of the vendor demo', suggestion: 'Ask Finance to start at 10:30; the demo ends then', handler: 'executive', note: 'OK to ask Finance?' },
        { when: 'Wed Oct 7, 12:00', what: 'Town hall ends in Building A as the site visit starts in Building C, a 15-minute walk', suggestion: 'Site visit starts at 12:20; the site lead agreed', handler: 'assistant', note: 'done, pending your OK to keep' },
      ],
      holds: [
        { hold: 'Flights to Chicago, Oct 14 and 15', for: 'The Midwest site visit', expires: '2026-10-06', expires_time: '6:00 pm', plan: 'Book at 4:00 pm tomorrow unless you say no' },
        { hold: 'Private room for the board dinner', for: 'Oct 28, after the board meeting', expires: '2026-10-09', plan: 'Confirm once the chief of staff has numbers' },
      ],
      settling: [
        'Move the Facilities walk-through to Oct 13 at 2:00 (they asked to move it)',
        'Decline the vendor webinar on Oct 9 (you asked me to decline webinars)',
        'Push the one-on-one with Lia Brandt 30 minutes later on Oct 8 (Lia asked)',
        'Add 45 minutes of travel time before the Oct 14 flight',
      ],
      scheduled: ['Data-skills program options, Oct 6, 2:00', 'Lunch with Marcus Hale, Oct 6, 12:30', 'Q4 operating plan review, Oct 6, 9:30', 'Site visit, Building C, Oct 7, 12:20', 'Budget review with Finance, Oct 8'],
    },
  },
  'delegated-inbox': {
    artifact: 'delegated-inbox', id: 'inbox', task: 'summarize_sources',
    basis: { read: ['61 emails to Elena since Friday 5:00 pm'] },
    data: {
      executive: 'Elena Ward', assistant: 'Nina Alvarez', today, date: today,
      coverage: { read: '59 of 61 emails to Elena since Friday 5:00 pm', complete: true, not_read: '2 emails marked personal; left for Elena' },
      needs_executive: [
        { text: 'Confirm the data-skills paper goes in the October board pack', why: 'It sets the board agenda; I can’t commit that for you.', by: '2026-10-07', sources: [{ subject: 'Board pack contents', sender: 'Board chair', date: '2026-10-05' }] },
        { text: 'Yes or no on the reviewer tooling budget', why: 'It’s above the spending I can approve for you. It’s on your one-on-one with Maya tomorrow.', by: '2026-10-09', sources: [{ subject: 'Reviewer tooling: the ask', sender: 'Maya Chen', date: '2026-10-02' }] },
      ],
      drafts: [
        { text: 'Reply to Marcus Hale about lunch and the renewal', draft: 'Hi Marcus, looking forward to lunch tomorrow at 12:30 in the Harbor Room. Elena would like to hear your thinking on the renewal and will come back on terms once our Legal team has finished its review. Best, Nina, on behalf of Elena Ward', sources: [{ subject: 'Lunch tomorrow?', sender: 'Marcus Hale', date: '2026-10-02', href: '/Users/me/Mail/marcus-lunch.eml' }] },
        { text: 'Decline the Nov 12 conference panel', draft: 'Thank you for the invitation to speak on Nov 12. Elena has a board follow-up that day and can’t join, and would be glad to be considered for the spring program. Best, Nina, on behalf of Elena Ward', sources: [{ subject: 'Panel invitation', sender: 'Ops Leaders Forum', date: '2026-09-30', href: '/Users/me/Mail/panel-invitation.eml' }] },
      ],
      handling: [
        { email: 'Facilities walk-through', from: 'Facilities', action: 'Move it to Oct 13' },
        { email: 'Expense report, September', from: 'Finance', action: 'Submit it with your receipts' },
        { email: 'Hotel for Chicago', from: 'Travel portal', action: 'Confirm the room; already booked' },
        { email: 'Badge for the Midwest site', from: 'Site security', action: 'Send your photo and details' },
        { email: 'Vendor webinar, Oct 9', from: 'Vendor', action: 'Decline' },
        { email: 'Board dinner numbers', from: 'Chief of staff', action: 'Collect replies by Oct 9' },
        { email: 'Room for the Oct 22 welcome', from: 'HR', action: 'Book once you say yes' },
      ],
      fyi: [
        { text: 'The audit ships Friday, a week early', from: 'Jordan Wells', date: '2026-10-05' },
        { text: 'Reviews has a backlog recovery plan; Research lends two reviewers for two weeks', from: 'Lia Brandt', date: '2026-10-04' },
        { text: 'New review process starts in November', from: 'Comms', date: '2026-10-02' },
        { text: 'The regulator’s annual return is due Nov 30; Finance owns it', from: 'Finance', date: '2026-10-01' },
      ],
    },
  },
  'commitments-ledger': {
    artifact: 'commitments-ledger', id: 'promises', task: 'track_actions',
    basis: { read: ['Elena’s sent email and meeting notes, Sep 1 to Oct 5'] },
    data: {
      executive: 'Elena Ward', today, period: 'Sep 1 to Oct 5',
      owed_by: [
        { text: 'Revised risk register', to: 'Board chair', made_in: 'Board pre-meeting, Sep 22', due: '2026-09-29' },
        { text: 'Answer on the reviewer tooling budget', to: 'Maya Chen', made_in: 'Email, Oct 2', due: '2026-10-09' },
        { text: 'Comments on the Q4 operating plan draft', to: 'Directors', made_in: 'Exec team, Sep 28', due_text: 'Oct 6 review', inferred: true },
        { text: 'Data-skills funding decision', to: 'The board, via the Oct 28 pack', made_in: 'Exec team, Sep 15', due: '2026-10-31' },
        { text: 'Introduction to the university partnership lead', to: 'Ken Mori', made_in: 'One-on-one, Sep 30', inferred: true },
        { text: 'Thank Priya Raman for covering the Q3 board pack', to: 'Priya Raman', made_in: 'Email, Sep 23', done: true },
      ],
      owed_to: [
        { text: 'Q4 operating plan draft', from: 'Dana Reyes, Planning', made_in: 'Email, Sep 28', due: '2026-10-02' },
        { text: 'Comments on the Northwind data-sharing terms', from: 'Legal', made_in: 'Email, Sep 30', due: '2026-10-06' },
        { text: 'Reviewer backlog recovery plan', from: 'Lia Brandt', made_in: 'One-on-one, Sep 24', due: '2026-10-09' },
        { text: 'October board pack', from: 'Chief of staff', made_in: 'Exec team, Sep 15', due: '2026-10-21' },
      ],
      method: [
        'Promises were taken from Elena’s sent email and meeting notes, Sep 1 to Oct 5',
        'Two items rest on wording like “I’ll get you…” with no date; they’re marked “Inferred from wording; check”',
        'Promises made only in conversation don’t appear unless someone wrote them down',
      ],
    },
  },
  'trip-itinerary': {
    artifact: 'trip-itinerary', id: 'chicago', task: 'plan',
    basis: { read: ['booking confirmations in Elena’s inbox and the travel portal, checked Oct 5'] },
    data: {
      traveller: 'Elena Ward', assistant: 'Nina Alvarez', destination: 'Chicago', today,
      times_note: 'Times are Chicago time (CT), one hour behind Eastern, except where marked ET.',
      days: [
        { date: '2026-10-14', items: [
          { time: '5:45 am ET', what: 'Car from home to Reagan National (DCA)', confirmation: 'City Car 88213', status: 'confirmed' },
          { time: '7:30 am ET', what: 'Flight UA 2217, DCA to Chicago O’Hare (ORD), lands 8:52 am CT', confirmation: 'Record KX7P2Q, seat 3C', status: 'confirmed' },
          { time: '9:15 am', what: 'Car from ORD to the Midwest site', confirmation: 'City Car 88214', status: 'confirmed' },
          { time: '11:00 am', what: 'Site walk-through with the site lead', confirmation: 'On site calendar', status: 'confirmed' },
          { time: '1:00 pm', what: 'Lunch with the site leads', confirmation: 'Site cafeteria, booked', status: 'confirmed' },
          { time: '3:00 pm', what: 'Town hall for site staff (30 minutes, slides in your folder)', confirmation: 'On site calendar', status: 'confirmed' },
          { time: '5:30 pm', what: 'Check in, Hotel Marlowe', confirmation: 'Confirmation HM-30917', status: 'confirmed' },
          { time: '7:00 pm', what: 'Dinner with the site leads, Lakeside Table', status: 'not_confirmed', note: 'Requested at Lakeside Table for 6 on Oct 1; the restaurant hasn’t replied. I’ll call when they open, Oct 6 at 11:00 am CT. If they can’t take us, the hotel restaurant has a private room held until Oct 9.' },
        ] },
        { date: '2026-10-15', items: [
          { time: '7:00 am', what: 'Breakfast with the plant manager, hotel restaurant', confirmation: 'Table under Ward', status: 'confirmed' },
          { time: '8:00 am', what: 'Quarterly business review, morning only, by video (9:00 am ET)', confirmation: 'Hotel meeting room 4, HM-5532', status: 'confirmed' },
          { time: '10:30 am', what: 'Car to ORD', confirmation: 'City Car 88215', status: 'confirmed' },
          { time: '12:40 pm', what: 'Flight UA 1871, ORD to DCA, lands 3:45 pm ET', confirmation: 'Record KX7P2Q, seat 2A', status: 'confirmed' },
          { time: '4:15 pm ET', what: 'Car home', confirmation: 'City Car 88216', status: 'confirmed' },
        ] },
      ],
      contacts: [
        { who: 'Ray Dutton', role: 'Midwest site lead', phone: '312-555-0173' },
        { who: 'Nina Alvarez', role: 'Your assistant', phone: '202-555-0148' },
        { who: 'Hotel Marlowe front desk', role: 'Hotel', phone: '312-555-0190' },
        { who: 'City Car dispatch', role: 'Cars, 24 hours', phone: '800-555-0122' },
      ],
      fallbacks: [
        'Missed or cancelled flight home: UA 1873 leaves ORD at 4:10 pm CT with seats; call me and I’ll switch you',
        'Late flight out: the site walk-through can move to 1:30; the site lead agreed',
        'Car doesn’t show: City Car dispatch, 24 hours, 800-555-0122',
      ],
      bring: ['Government ID for the flights', 'Site badge: collect at the security desk; your details were sent Oct 5', 'Town hall slides: in your folder and on the site’s screen'],
    },
  },
  'stakeholder-card': {
    artifact: 'stakeholder-card', id: 'marcus', task: 'prepare_meeting',
    lead: 'Marcus wants to talk about renewing the data-sharing agreement. Legal’s comments aren’t back, so listen and don’t commit to terms.',
    basis: { read: ['23 email threads with Marcus since March 2025', 'Elena’s meeting notes', 'the signed agreement'] },
    data: {
      person: 'Marcus Hale', occasion: 'before lunch on Oct 6', today,
      who: [
        { label: 'Role', value: 'Vice President, Partnerships, Northwind Health', source: 'Marcus’s email signature' },
        { label: 'How Elena knows Marcus', value: 'Northwind shares de-identified data with us under an agreement signed in March 2025' },
        { label: 'Last met', value: 'Jun 18, lunch' },
        { label: 'Assistant', value: 'Kara Linden, 617-555-0137' },
      ],
      open_items: [
        { text: 'Marcus asked whether Elena would co-present at a February conference', status: 'No reply yet', waiting_on: 'us', since: '2026-09-10' },
        { text: 'Renewal of the data-sharing agreement', status: 'Waiting on Legal’s comments (due Oct 6)', waiting_on: 'none', when: 'Expires Dec 31' },
      ],
      unknowns: [{ question: 'whether Northwind wants to change what data is shared', detail: 'Marcus’s Sep 30 email asks for “a conversation about scope” without saying more. It’s worth asking directly. Nothing in our files settles it.' }],
      history: [
        { date: '2025-03-04', what: 'Agreement signed', source: 'Signed agreement' },
        { date: '2026-06-18', what: 'Lunch; Marcus raised a joint study', source: 'Elena’s notes' },
        { date: '2026-09-10', what: 'Asked Elena to co-present in February', source: 'Email from Marcus' },
        { date: '2026-09-30', what: 'Asked to talk about renewal and scope', source: 'Email from Marcus' },
      ],
      told_us: [
        { text: 'Prefers a short agenda sent the day before', source: 'email from Marcus, Jun 10' },
        { text: 'Vegetarian; the lunch booking notes it', source: 'Marcus’s assistant, Oct 2' },
      ],
    },
  },
};

// What each page is for, so a designer reviewing the catalogue knows the
// reader and the question before judging the layout.
const META = {
  'frame': ['Knowledge work', 'Frame', 'Anyone starting a piece of work', 'What does done look like, and who decides?'],
  'loop-state': ['Knowledge work', 'Where the work stands', 'Anyone resuming work', 'What is next, and what may be out of date?'],
  'decision-record': ['Knowledge work', 'Decision record', 'Whoever owns the decision', 'What is proposed, and what is still undecided?'],
  'actions': ['Knowledge work', 'Action list', 'Anyone with commitments', 'What is overdue or due today?'],
  'evidence-ledger': ['Knowledge work', 'Evidence ledger', 'Analysts and reviewers', 'Which claims can I rely on?'],
  'generic-glossary': ['Knowledge work', 'Any other type (generic page)', 'Anyone', 'Nothing the agent sent is lost'],
  'state-not-known': ['Honest states', '"I don’t know" as a result', 'Everyone', 'What would settle it?'],
  'state-partly-done': ['Honest states', 'Partly done', 'Everyone', 'What was and wasn’t done?'],
  'state-nothing-needs-you': ['Honest states', 'Nothing needs you', 'Everyone', 'Is there anything to do? (No, and that is fine.)'],
  'state-failed-checks': ['Honest states', 'A page that failed its checks', 'Everyone', 'Can I trust these labels? (Not yet.)'],
  'email-catch-up': ['Email and calendar', 'Email catch-up', 'Anyone back from time away', 'What do I do first, and which emails should I read?'],
  'morning-rollup-ic': ['Morning roll-ups', 'Individual contributor roll-up', 'An IC, for their manager', 'What I did, what I’m doing, what blocks me, what I owe'],
  'morning-rollup': ['Morning roll-ups', 'Manager roll-up', 'A manager, for their manager', 'What my superior needs from my team this morning'],
  'morning-rollup-manager-of-managers': ['Morning roll-ups', 'Manager of managers roll-up', 'A director, for their superior', 'Which team is off track, and what I need'],
  'morning-rollup-senior': ['Morning roll-ups', 'Senior manager of managers roll-up', 'A senior leader, for the COO', 'Department status and the decisions needed'],
  'morning-rollup-executive': ['Morning roll-ups', 'Executive roll-up', 'An executive, for the board chair', 'Change goals, top risks, the decisions this month'],
  'one-on-one': ['Managing people', 'One-on-one prep', 'A manager before a one-on-one', 'What to raise and what to ask'],
  'production-tracker': ['Managing people', 'Production tracker', 'A manager, weekly', 'What is waiting on me, and what is held up?'],
  'brag-sheet': ['My career', 'Brag sheet', 'Anyone, weekly', 'What did I do, which goals went quiet, what to focus on next'],
  'brag-sheet-share': ['My career', 'Weekly share for my manager', 'Anyone, for their manager', 'Three lines my manager can use, ready to send'],
  'person-record': ['Managing people', 'Person record', 'A manager before rating', 'What is thin or inconsistent before I rate?'],
  'person-record-employee': ['Managing people', 'Person record, employee version', 'The person being rated', 'What was observed, and how was AI used?'],
  'team-overview': ['Managing people', 'Team overview and calibration', 'A manager planning', 'Who am I noting least; how am I using my scale?'],
  'team-goals': ['Managing people', 'Team goals', 'A manager planning', 'What must I do to enable each goal?'],
  'upward-report': ['Up the chain', 'Report to my manager', 'A manager, quarterly', 'What I need from you, then risks and wins'],
  'managers-overview': ['Up the chain', 'Managers overview', 'A manager of managers', 'Asks waiting on me; what to do across teams'],
  'org-brief': ['Up the chain', 'Organization brief', 'An executive', 'Decisions needed; change goals at risk'],
  'day-ahead-brief': ['For an executive assistant', 'Day-ahead brief', 'An executive, written by their assistant', 'What does tomorrow need from me, meeting by meeting?'],
  'scheduling-queue': ['For an executive assistant', 'Scheduling queue', 'An executive assistant', 'Which requests need my executive’s yes or no, and what clashes?'],
  'delegated-inbox': ['For an executive assistant', 'Delegated inbox', 'An executive assistant, for their executive', 'What needs my executive personally, and what can I settle?'],
  'commitments-ledger': ['For an executive assistant', 'Commitments ledger', 'An executive and their assistant', 'What has my executive promised, and what is owed to them?'],
  'trip-itinerary': ['For an executive assistant', 'Trip itinerary', 'Whoever is travelling', 'Is everything booked, and what if it goes wrong?'],
  'stakeholder-card': ['For an executive assistant', 'Stakeholder card', 'An executive before meeting someone outside the team', 'Who is this, and what is open between us? Relationship context only, never a rating'],
};
const GROUPS = ['Knowledge work', 'Email and calendar', 'Morning roll-ups', 'My career', 'Managing people', 'Up the chain', 'For an executive assistant', 'Honest states'];
const GROUP_LEDES = {
  'For an executive assistant': 'An assistant acts for someone else, so these pages name the executive and mark who handles each item: the executive, the assistant, or neither (for information).',
};

mkdirSync(out, { recursive: true });
const built = {};
for (const [name, value] of Object.entries(cases)) {
  const b = P.buildVersion({ value });
  if (!b.ok) throw new Error(`${name}: ${b.message}`);
  writeFileSync(path.join(out, `${name}.html`), b.version.html);
  built[name] = b.version.built;
}
// The visual gallery and the written rules travel with the catalogue.
copyFileSync(path.join(root, 'assets/visual-gallery.html'), path.join(out, 'visual-gallery.html'));
writeFileSync(path.join(out, 'skill-artifact-guides.html'), P.renderReportPage({ ...P.skillArtifactGuideSpec(), generatedAt: new Date() }));
const designRules = path.join(root, '..', 'knowledge-work-plugin-suite', 'knowledge-work', 'references', 'artifact-design.md');
const hasRules = existsSync(designRules);
if (hasRules) copyFileSync(designRules, path.join(out, 'artifact-design.md'));

const today_ = new Date().toISOString().slice(0, 10);
const indexSpec = {
  title: 'Marginalia artifact catalogue',
  lead: `Every page Marginalia makes for knowledge workers, managers, leaders and their assistants: ${Object.keys(cases).length} pages with sample data. Open any page; use ◐ at its top right to switch light and dark.`,
  basis: 'All names, dates and numbers are invented. Built by scripts/build-artifact-catalogue.mjs.',
  blocks: [
    {
      kind: 'section', heading: 'For a designer: what to look at', fold: { open: true },
      lede: 'The rules every page follows, and the open questions where a designer’s eye would help most.',
      blocks: [
        { kind: 'facts', items: [
          { label: 'The golden rule', value: 'The reader’s time and their ability to get value quickly, without losing rigor. Value, not flash.' },
          { label: 'Structure', value: 'Title, one lead line (the next action or bottom line), a "Based on" line, then sections: what needs the reader is open; the rest folds to a line that previews its first entry.' },
          { label: 'Colour', value: 'Grey for context; one accent (the user’s, else red) only for what needs the reader. Text at least 4.5:1 in light and dark.' },
          { label: 'Gestalt', value: 'Proximity, enclosure in hairline panels, similarity, connection (a dot or day links to its entry), alignment.' },
        ] },
        { kind: 'list', items: [
          { text: 'Do the lead lines and folded summaries tell enough without opening anything?' },
          { text: 'Are panel edges, section rules and spacing doing their job, or is anything boxed twice?' },
          { text: 'Does the accent ever compete with itself (more than one thing shouting)?' },
          { text: 'The calendar: cell density, truncated labels, how "read email" and "away" days read.' },
          { text: 'Tables of status words (roll-ups, goals): would a different encoding read faster?' },
          { text: 'Dark mode: contrast of muted text and hairlines.' },
          { text: 'Desktop only by design; say if a narrow window breaks anything badly.' },
        ] },
      ],
    },
    ...GROUPS.map((group) => ({
      kind: 'section', heading: group, ...(GROUP_LEDES[group] ? { lede: GROUP_LEDES[group] } : {}), fold: { open: group !== 'Honest states', summary: `${Object.values(META).filter((m) => m[0] === group).length} pages` },
      blocks: [{ kind: 'links', items: Object.entries(META).filter(([n, m]) => m[0] === group && built[n]).map(([n, m]) => ({ label: m[1], href: `${n}.html`, note: `— for ${m[2].charAt(0).toLowerCase()}${m[2].slice(1)}. Answers: ${m[3]}${/[?.)]$/.test(m[3]) ? '' : '.'} Lead: “${built[n].spec.lead}”` })) }],
    })),
    {
      kind: 'section', heading: 'References', fold: { open: true },
      blocks: [{ kind: 'links', items: [
        { label: 'Skill artifact guides', href: 'skill-artifact-guides.html', note: '— delivery contracts for each skill, native versus generic layouts, and links to useful gallery patterns.' },
        { label: 'Visual gallery', href: 'visual-gallery.html', note: '— 31 chart patterns with when to use each and the Storytelling with Data rule it follows; the reference the pages mimic.' },
        ...(hasRules ? [{ label: 'Design rules (artifact-design.md)', href: 'artifact-design.md', note: '— the written rules, used by Marginalia and by the knowledge-work plugins in ChatGPT, Claude and Cowork.' }] : []),
      ] }],
    },
  ],
  source: `Marginalia sample data, ${today_}`,
  footnote: 'Sample pages generated by Marginalia; all content is invented',
};
writeFileSync(path.join(out, 'index.html'), P.renderReportPage({ ...indexSpec, generatedAt: new Date() }));
console.log(`Wrote ${Object.keys(built).length} pages, the gallery and an index to ${out}`);
if (process.argv.includes('--open')) execFileSync('open', [path.join(out, 'index.html')]);
