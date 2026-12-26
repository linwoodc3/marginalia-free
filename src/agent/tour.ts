import type { App } from 'obsidian';
import { hasProFeature, proFeatureHint } from '../license/gate';
import type { ProFeature } from '../license/license';
import { TOUR_BINARY_SAMPLES } from './tourSamples';

/** Folder the tour copies its sample files into, at the vault root. */
export const TOUR_FOLDER = 'Marginalia tour';

export interface TourStep {
  id: string;
  /** What this step shows, in a few words. */
  title: string;
  /** The exact words to type into Marginalia. */
  ask: string;
  /** What a correct answer contains. Empty when the step checks something else. */
  expect: string;
  /** A paid feature this step needs. When the plan lacks it, the step shows the locked message instead. */
  needs?: ProFeature;
}

const folder = (name: string): string => `${TOUR_FOLDER}/${name}`;

/** The steps, in order. The same ones the install test checks. */
export const TOUR_STEPS: TourStep[] = [
  { id: 'word', title: 'Read a Word file', ask: `What is the harbor dredging budget in ${folder('Reports/Harbor plan.docx')}?`, expect: '$48,210' },
  { id: 'excel', title: 'Read an Excel file', ask: `In ${folder('Data/Field counts.xlsx')}, which site had the most samples and how many?`, expect: 'Lantern Point, 63' },
  { id: 'powerpoint', title: 'Read a PowerPoint file and its notes', ask: `When is the next review in ${folder('Slides/Quarterly review.pptx')}, and what do the speaker notes say?`, expect: 'Thursday 12 March; storm silt' },
  { id: 'pdf', title: 'Read a PDF', ask: `What was the mean tide rise in ${folder('Papers/Tide study.pdf')}?`, expect: '3.4 millimetres per year' },
  { id: 'csv', title: 'Read a CSV file', ask: `Which site had the most visitors in ${folder('Data/visits.csv')}?`, expect: 'Lantern Point, 57' },
  { id: 'email', title: 'Read a saved email', ask: `What does Dana want, and by when? (${folder('Mail/Request from Dana.eml')})`, expect: 'silt survey numbers, Friday 6 March' },
  { id: 'owe', title: 'Find what you owe across files', ask: 'What do I owe and to whom?', expect: 'Dana, silt numbers, Friday 6 March' },
  { id: 'write', title: 'Write a Word document', ask: 'Make a one-page Word summary of the harbor plan.', expect: 'a new .docx in your vault that opens and reads back' },
  { id: 'python', title: 'Analyze data with Python', ask: `Profile ${folder('Data/visits.csv')}.`, expect: 'a column summary', needs: 'python_full' },
  { id: 'learn', title: 'Teach Marginalia something', ask: 'I deliver the silt report to Dana every month.', expect: 'a notice that it remembered. Then, in a new chat, ask: What do I deliver, and to whom? The answer: silt report, Dana, monthly', },
  { id: 'manager', title: 'Manager tools', ask: 'Save a Year Notes note that Dana sent the silt request on time.', expect: 'the note is saved to Dana’s private record', needs: 'manager_tools' },
  { id: 'shared', title: 'Shared folders for a team', ask: 'Run the command “Shared files: check the shared folder”.', expect: 'the shared folder opens', needs: 'shared_folders' },
];

export interface TourPlanStep extends TourStep {
  /** True when this plan has the feature. */
  open: boolean;
  /** The message the app shows when the plan lacks the feature. */
  lockedMessage: string;
}

/** Every step with whether this install can do it. */
export function tourPlan(has: (feature: ProFeature) => boolean = hasProFeature, hint: (feature: ProFeature) => string = proFeatureHint): TourPlanStep[] {
  return TOUR_STEPS.map((step) => ({ ...step, open: !step.needs || has(step.needs), lockedMessage: step.needs && !has(step.needs) ? hint(step.needs) : '' }));
}

/** What the agent is told, not shown. A model prompt: it stays in English. */
export function tourInstructions(plan: TourPlanStep[] = tourPlan()): string {
  const lines = plan.map((s, i) => s.open
    ? `${i + 1}. ${s.title}. They type: "${s.ask}" A correct answer contains: ${s.expect}.`
    : `${i + 1}. ${s.title} (locked on this plan). They type: "${s.ask}" The app must refuse and say: "${s.lockedMessage}" If it does not refuse, tell them that is a problem to report.`);
  return [
    'The person asked for the Marginalia tour. They are new. Walk them through the steps below, one at a time.',
    `The sample files are in the "${TOUR_FOLDER}" folder of the vault. They were just copied there.`,
    'Rules:',
    '- Start by saying, in two sentences, what the tour does. Then give step 1 only.',
    '- Show each step as: the step number, the title, and the exact words to type, in a quote. Do not do the step for them.',
    '- When they send the question, answer it normally. Then say plainly whether the answer held the expected fact, and offer the next step.',
    '- For a locked step, say the app should refuse, and ask them to try it. Then check the refusal matched.',
    '- If they say a step failed, ask what they saw, and write down the step number and what happened so they can report it.',
    '- Keep every message short. Plain words. No step is skipped unless they say skip.',
    '- After the last step, tell them: Settings shows their plan and where to paste a license key, the Help guide has more, and they can delete the "' + TOUR_FOLDER + '" folder when done.',
    '',
    'Steps:',
    ...lines,
  ].join('\n');
}

const PLAIN_SAMPLES: Record<string, string> = {
  'Data/visits.csv': 'date,site,visitors\n2026-03-02,North pier,31\n2026-03-03,Old ferry slip,12\n2026-03-04,Lantern Point,57\n2026-03-05,North pier,29\n',
  'Mail/Request from Dana.eml': ['From: Dana Lee <dana@example.net>', 'To: Pat Morgan <pat@example.net>', 'Subject: Silt survey numbers', 'Date: Mon, 2 Mar 2026 09:14:00 +0000',
    'Message-ID: <tour-001@example.net>', 'Content-Type: text/plain; charset=utf-8', '', 'Hi Pat,', '', 'Could you send me the silt survey numbers by Friday 6 March? The board meets the week after.', '', 'Thanks,', 'Dana', ''].join('\r\n'),
  'Notes/Meeting notes.md': '# Port board, 2 March\n\n- Decided: survey the north pier before dredging.\n- Pat owes Dana the silt numbers.\n',
};

function toBytes(encoded: string): ArrayBuffer {
  const raw = atob(encoded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes.buffer;
}

/** Every sample path, relative to the tour folder. */
export function tourSamplePaths(): string[] {
  return [...Object.keys(TOUR_BINARY_SAMPLES), ...Object.keys(PLAIN_SAMPLES)].sort();
}

/** Copies the sample files into the vault. Existing files are kept, so a person's edits survive a second run. Returns how many were written. */
export async function writeTourSamples(app: App): Promise<number> {
  const adapter = app.vault.adapter;
  let written = 0;
  const targets: Array<[string, string | ArrayBuffer]> = [
    ...Object.entries(TOUR_BINARY_SAMPLES).map(([p, b]): [string, ArrayBuffer] => [p, toBytes(b)]),
    ...Object.entries(PLAIN_SAMPLES),
  ];
  for (const [rel, data] of targets) {
    const target = `${TOUR_FOLDER}/${rel}`;
    if (await adapter.exists(target)) continue;
    const dir = target.slice(0, target.lastIndexOf('/'));
    let built = '';
    for (const part of dir.split('/')) {
      built = built ? `${built}/${part}` : part;
      if (!(await adapter.exists(built))) await adapter.mkdir(built);
    }
    if (typeof data === 'string') await adapter.write(target, data);
    else await adapter.writeBinary(target, data);
    written++;
  }
  return written;
}
