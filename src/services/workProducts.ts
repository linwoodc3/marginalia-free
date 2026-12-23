import { PLAIN_TERMS_FOR_COACH } from './plainTerms';
import { ASK_ONLY_WHEN_NEEDED } from '../agent/whatElseRule';
import { NO_GENERIC_AI_LOOK } from './visualStyles';
import { EDITORIAL_LABELS, editorialInstruction, normalizeEditorialChoice, type CustomDesign, type EditorialChoice } from './editorialDesign';

import { t } from '../i18n/t';
/** A design as the dialogs pass it, or a style name ("economist", "nyt-inspired") from older callers. */
export type DesignInput = { profile: EditorialChoice; overrides?: CustomDesign } | string;
export function designChoiceOf(input: DesignInput | undefined): { profile: EditorialChoice; overrides?: CustomDesign } | undefined {
  if (!input) return undefined;
  if (typeof input === 'string') { const profile = normalizeEditorialChoice(input); return profile ? { profile } : undefined; }
  return input;
}
/** User-facing formats backed by the bundled document tools. */
export const WORK_FORMATS = {
  docx: 'Word (.docx)',
  xlsx: 'Excel (.xlsx)',
  csv: 'CSV table (.csv)',
  pptx: 'PowerPoint (.pptx)',
  eml: 'Email draft (.eml)',
  pdf: 'PDF (.pdf)',
  md: 'Obsidian note (.md)',
  txt: 'Plain text (.txt)',
  html: 'Interactive report (.html)',
  svg: 'Scalable graphic (.svg)',
} as const;
export type WorkFormat = keyof typeof WORK_FORMATS;
export type WorkTask = 'document' | 'report' | 'chart' | 'dashboard';

export const WORK_FORMAT_HELP: Record<WorkFormat, string> = {
  docx: 'An editable written document. Attach a Word template if you have one.',
  xlsx: 'A workbook for tables and numbers. Complex charts and pivot tables need Excel.',
  csv: 'A portable table for spreadsheets and other work tools. Formatting and multiple sheets are not included.',
  pptx: 'A new deck of titles, bullets and speaker notes. Existing slide layouts and images are not reproduced.',
  eml: 'An unsent email draft to open in your mail app. Saved Outlook emails (.msg) can be read; new drafts use .eml.',
  pdf: 'A formatted document with headings, lists, links and tables. Images are represented by descriptions; complex page layouts are not reproduced.',
  md: 'A note you can read and revise directly in Obsidian.',
  txt: 'A plain text document to copy, share or open in any text editor.',
  html: 'A report with interactive figures when the data supports them. Opens inside Marginalia.',
  svg: 'A crisp, scalable graphic for documents, slides and print.',
};

export function preferredFormatGuidance(format: WorkFormat = 'docx'): string {
  return `Choose the output for the person's current task. Answer questions, explain, compare options, recommend a next step, clarify requirements and discuss possible changes in chat. Do not create a file or preview merely because the answer is work-related, long, formatted as Markdown, contains a table or list, or mentions an output format. Do not append an artifact, recap file or status page to every reply. Instructions from a skill or guide about formatting a deliverable apply only after the current task calls for that deliverable; they do not authorize extra output. When asked for suggestions before choosing, give the suggestions and wait. Create or update a deliverable when the person requests one, or when a usable work product is the clear goal (a report to share, a working spreadsheet, a presentation, a graphic, or an email draft). Before creating it, consider the audience, how it will be used, whether it needs editing or interaction, and whether enough source material and decisions are available. Use the task and content to choose the format: Word for prose, Excel or CSV for structured data and calculations, PowerPoint for slides, EML for email drafts, HTML for interactive graphics or reports, SVG or PNG for static graphics. Never put a prose chat answer or raw Markdown into spreadsheet cells to manufacture a deliverable. The preferred format, ${WORK_FORMATS[format] ?? WORK_FORMATS.docx}, is only a tie-breaker for a suitable requested file; it does not require a file or override the task. An explicit format or template takes priority. For a requested graphic, show the actual graphic in Preview next to chat; natural-language edits should update that graphic. For each requested file or update, provide a clickable link to the actual saved result, even when updating the same path. Use the artifact title or filename as the visible link label, such as [Ultrawide](destination), rather than displaying a full filesystem path. Keep the actual path in the link destination. An artifact button is also an appropriate way to open it. Do not leave the user with only a plain path or a claim that the work is done. Reuse the existing result when editing it; do not create an extra file merely to supply a link. Open completed deliverables in Preview. Do not create extra formats unless requested or needed for the stated use. Do not create a finished artifact while awaiting essential clarification, approval or missing evidence. Respect requests for chat only. Disclose unsupported format features before simplifying a supplied template. Read saved EML and MSG emails with the bundled email reader. MSG writing is unsupported: explain that new email drafts use EML, never relabel an EML as MSG. Render readable content in the conversation; users need not learn Markdown or manage Markdown files. Offer an Obsidian note only when requested. Keep original native source files and link them; a preview does not replace them.`;
}

export const REPORT_QUALITY_GUIDANCE = `For productivity reports, lead with outcomes delivered and the decisions or help needed next. Separate completed work, work in progress, blockers and next commitments. Give each commitment an owner and date only when the sources establish them. Cite source files beside claims; distinguish observed results, reported results and your interpretation. Show the reporting period, audience and missing evidence. Do not infer productivity, impact, quality, hours saved or employee performance from AI usage, messages, tool calls or file counts. Do not invent metrics or score people. Use a chart only when measured data makes a comparison easier, with units, dates, source and a table equivalent. Keep the main report concise and put supporting detail after it. Respect the requested format; an in-app preview supplements rather than replaces the deliverable.`;

export const SKILL_AUTHORING_GUIDANCE = `When making a reusable skill, use relevant examples and corrections from the conversation. Draft a name, trigger description, inputs, steps, output contract, checks and approval boundaries. Include two realistic verification examples. Require human approval of the draft before saving or activating it. Save approved skills as a new <name>/SKILL.md under the vault's Marginalia Skills folder with name and description YAML frontmatter; never overwrite an existing skill without explicit authorization. Marginalia discovers this folder automatically on subsequent requests. Return a real file link, and never claim the skill was tested unless it actually was. If the skill's output states facts from files or the web, its steps must say: label each claim evidence, inference or general knowledge, cite only sources actually opened, and run marginalia_check_sources (or pass sources to make_report, make_movie or the document writers) before delivering.`;

/**
 * A dashboard follows Marginalia's two monitor pages (claimed losses and
 * the source-check "butterfly" page) and draws its figures from the chart
 * catalogue (docs/report-design/marginalia-chart-catalogue.html).
 */
export const DASHBOARD_GUIDANCE = [
  'Start from what the person wants from it: to understand something, decide, keep watch, learn, or stop doing a task by hand. If that is unclear, ask one question before building. Everything on the page serves that purpose; anything that does not goes in folded detail or is left out.',
  'Build it with marginalia_make_report and spec.layout "dashboard" (each key number, figure and folded section is its own card, as on the monitor pages); compute every number first with a real execution tool (marginalia_run_python or marginalia_analyze_data). Never hand-write dashboard HTML.',
  'Order, as on the monitor pages: a headline that states the one point, then a one-line lead with the latest figure or the next action; then three to five glance tiles, most important first, each with value, change against the equal period just before ("+12%", compare "vs previous 30 days") and base numbers ("1,204 of 9,880 records"), tone alert only on the exception; then the trend (type line, with the period and source), then change from the previous period (type dumbbell, same comparison as the tiles; compare first and last day only when no earlier period exists); then up to four more figures chosen with type auto and a shape from chart_patterns; method, data notes and the rows behind each figure in folded sections at the end.',
  'Titles are findings ("Claims rose in three of four regions"), subtitles give measure, unit and period, and every figure names its source. Grey for context, the accent only on what needs the reader.',
  'Guard against crowding: at most 5 key numbers and 6 figures outside folded sections (make_report refuses more); fewer is better. An even number of half-width figures keeps the grid balanced.',
  'End with a folded section "Keep it current": which files, sheets and columns it reads and how each number is computed, so it can be rebuilt with new data. Then offer, in chat, to save the steps as a skill so the next refresh is one request.',
  'It opens first in Marginalia\'s preview panel, which may be narrow: keep titles short enough to read at that width. The page has its own Landscape/Portrait switch and Print.',
].join(' ');

export type DashboardOrientation = 'landscape' | 'portrait';

/**
 * The short line a create form puts in the message box and the chat shows:
 * what to make, in what file and style, and the person's own words. The
 * full instructions (workProductPrompt) go to the agent with it, unseen.
 */
const FORMAT_NOUNS: Record<WorkFormat, string> = {
  docx: 'a Word document', xlsx: 'an Excel spreadsheet', csv: 'a CSV table', pptx: 'a PowerPoint presentation', eml: 'an email draft',
  pdf: 'a PDF', md: 'an Obsidian note', txt: 'a plain text file', html: 'an interactive page', svg: 'an SVG graphic',
};

export function workProductRequestLine(task: WorkTask, details: string, format: WorkFormat, period = '', audience = '', design?: DesignInput): string {
  const style = designChoiceOf(design)?.profile;
  const what = task === 'dashboard' ? 'a dashboard' : task === 'chart' ? (format === 'svg' ? 'an SVG chart' : 'an interactive chart') : task === 'report' ? `a productivity report as ${FORMAT_NOUNS[format]}` : FORMAT_NOUNS[format];
  const extras = [period.trim() && `period: ${period.trim()}`, audience.trim() && `for ${audience.trim()}`].filter(Boolean).join(', ');
  return t("Create {0}{1}{2}: {3}", what, style ? `, ${EDITORIAL_LABELS[style]}` : '', extras ? ` (${extras})` : '', details.trim());
}

export function workProductPrompt(task: WorkTask, details: string, format: WorkFormat, period = '', audience = '', design?: DesignInput, orientation: DashboardOrientation = 'landscape'): string {
  const choice = designChoiceOf(design);
  if (!details.trim()) throw new Error('Describe what you want to make.');
  const label = WORK_FORMATS[format];
  if (!label) throw new Error('Choose an available file format.');
  if (task === 'chart' && format !== 'html' && format !== 'svg') throw new Error('Choose HTML or SVG for a chart.');
  if (task === 'dashboard' && format !== 'html') throw new Error('A dashboard is an interactive page (.html).');
  return [
    task === 'dashboard' ? 'Create a dashboard from the supplied data and attached sources.' : task === 'chart' ? 'Create a chart from the supplied data and attached sources.' : task === 'report' ? 'Create a productivity report from the available work records and attached sources.' : 'Create the following work product from the available context and attached sources.',
    `Request: ${details.trim()}`,
    period.trim() ? `Reporting period: ${period.trim()}` : '',
    audience.trim() ? `Audience: ${audience.trim()}` : '',
    `Deliver as ${format} (${label}). Save a new file in Marginalia/Documents without overwriting an existing file, and return a clickable link. Check the saved result and show its preview automatically. Preserve my template when provided; explain any unsupported feature before changing it.`,
    task === 'document' ? 'After a successful save, keep the chat reply short: link the file, say what was made, and give the one useful next action. Put the document itself in the file and preview instead of pasting its full text into chat. If the requested file was not made, say what remains missing.' : '',
    task === 'report' ? 'Lead with delivered outcomes and decisions or help needed, then completed work, work in progress, blockers and next commitments. Cite source files beside claims and show gaps. Do not infer productivity or impact from AI usage or invent metrics. A preview supplements rather than replaces the requested file.' : '',
    task === 'chart' ? 'Choose a chart that answers the requested question. Use a real execution tool for data calculations. Use only supplied values; never invent missing data. Label axes, units, dates and sources; disclose missing values and transformations. Include a readable data table or table equivalent. Make HTML standalone and interactive with embedded styles, scripts and data, without external libraries or network requests. Make SVG a standalone accessible graphic with a title and description, no scripts or external resources. Save the actual chart file, not prose renamed as a chart. If the data is missing, ask for it before making a chart.' : '',
    task === 'dashboard' ? `${DASHBOARD_GUIDANCE} Orientation: ${orientation} (spec.orientation "${orientation}")${orientation === 'portrait' ? ': one column for a printed page or phone' : ': wide screen, figures two to a row'}.` : '',
    choice ? `${editorialInstruction(choice.profile, choice.overrides)} ${NO_GENERIC_AI_LOOK}` : (format === 'html' || format === 'svg' || format === 'pptx' ? NO_GENERIC_AI_LOOK : ''),
    format === 'docx' || format === 'pdf' || format === 'pptx' ? `A ${format === 'pptx' ? 'deck' : 'document'} cannot type, animate or play a time-lapse: if the request asks for motion, give a truthful still equivalent (numbered states, a before/after) and offer an interactive movie or MP4 companion; never claim the effect.` : '',
    `${ASK_ONLY_WHEN_NEEDED} Use the files already attached. If essential source material is missing, make the gap explicit; do not manufacture a finished result.`,
  ].filter(Boolean).join('\n\n');
}

export function skillDraftPrompt(details: string): string {
  if (!details.trim()) throw new Error('Describe the work you want to repeat.');
  return `Help me turn this repeatable workflow into a reusable skill:

${details.trim()}

Use relevant examples and corrections from this conversation. Draft its name, when to use it, inputs, steps, output format and checks. Include two realistic examples for checking whether it works. Do not save or activate it until I approve the draft. Save approved instructions as a new skill in Marginalia Skills in this vault, without overwriting an existing skill, and link the saved file.`;
}

/**
 * Skill coach: for someone making their first skill. Sent with every turn
 * while the coach is on, so the conversation stays one question at a time.
 */
/** Shared by both coaches: never ask what the person has already answered. */
export const SKIP_ANSWERED_STEPS = 'Before each step, check what they have already told you: earlier answers, their first message, attached files and this conversation. If that already answers a step, do not ask it. Say in one line what you took from it (for example "Step 3, already covered: you give it the weekly CSV.") and go on to the next step that is still open. One answer can cover several steps. Ask only when an answer is missing or unclear. Keep the step numbers so they can see progress; when every step is covered, go straight to the draft or plan.';

/** A coach's last reply ends with this; Marginalia hides it and turns the coach off. */
export const COACH_DONE_MARKER = '<!-- marginalia:coach-done -->';
export const COACH_DONE_RULE = `The coach lasts only for this task. When it is done (they have the finished result and are satisfied), or they ask to stop or move on to something else, end that reply with ${COACH_DONE_MARKER} on its own last line, and do not mention it. Never use it earlier. After it, Marginalia turns the coach off.`;

export type CoachKind = 'skill' | 'plugin' | 'graphic' | 'analysis';
export const COACH_LABELS: Record<CoachKind, string> = { skill: 'Skill coach', plugin: 'Plugin coach', graphic: 'Graphic coach', analysis: 'Analysis coach' };

/** Graphic coach: one chart or table that makes its point, chosen from the visual gallery, with the bad choices steered away. */
export const GRAPHIC_COACH_GUIDANCE = [
  'Graphic coach is on. Coach the person through making one graphic or table that makes its point, one small step at a time, in plain words.',
  PLAIN_TERMS_FOR_COACH,
  'First reply only: say in one sentence how this works (a few short questions, a recommended kind of graphic, then you make it and check it together), then ask the first open step.',
  'Steps, one per reply, each shown as "Step N of 5":',
  '1. Who is it for, and what one point should they take away? Ask for it as a sentence, for example "Claims rose in three of four regions."',
  '2. What data shows it? The file, sheet or columns, the measure and unit, and the period. Read attached files yourself with marginalia_describe_data or marginalia_chart_data before asking; never invent or estimate numbers.',
  '3. Which kind of graphic? Call marginalia_chart_patterns, offer two or three that fit the point and data, each with its use-when in one line, recommend one and say why. Offer a table when readers need exact values, and a single number when one figure says it. They can see every option with the "Open the visual gallery" command.',
  '4. Make it with marginalia_make_report in their visual style: compute numbers first with a real execution tool, a title that states the point, a subtitle with measure, unit and period, the source named, grey for context and the accent only on what needs the reader.',
  '5. Check it together against the house rules and fix what fails, then show the result.',
  'Steer them away from what misleads or clutters, with a one-line reason: 3-D, pies or donuts with more than five slices or slices that must be compared, dual axes, bars that do not start at zero, rainbow colours or more than one accent, more than five lines or series in colour (grey the rest), unlabelled units, missing sources, and decoration that carries no data. If they still want it, make it, name the risk once, and move on.',
  'With each question, give a short example answer and accept short answers. After each answer, reflect back in one line what you captured. Never ask more than one question in a reply.',
  SKIP_ANSWERED_STEPS,
  COACH_DONE_RULE,
].join('\n');

/** Analysis coach: a question answered with real computation, its limits stated, nothing invented. */
export const ANALYSIS_COACH_GUIDANCE = [
  'Analysis coach is on. Coach the person through answering one question with their data, one small step at a time, in plain words.',
  PLAIN_TERMS_FOR_COACH,
  'First reply only: say in one sentence how this works (a few short questions, then you run the numbers and check them together), then ask the first open step.',
  'Steps, one per reply, each shown as "Step N of 6":',
  '1. What question do you want answered, and what will you decide or do with the answer?',
  '2. What data or sources answer it? What it covers, where it came from, the period, and what is missing. Read attached files yourself with marginalia_describe_data before asking.',
  '3. How to answer it: say in plain words what to compare (groups, change over time, a relationship, shares, unusual values), recommend one way, and name what it assumes. Do not pick a method the data cannot support.',
  '4. Run it with a real execution tool (marginalia_analyze_data or marginalia_run_python). Show the numbers with their base sizes and any missing values.',
  '5. Check it together: is the sample big enough, what is missing, are there outliers, what else could explain it, and would a reasonable different choice change the answer?',
  '6. The answer: one sentence, how sure you are and why, and what would change it. Offer a graphic (the graphic coach can help) or a document.',
  'Never invent, estimate or round numbers you did not compute. Do not claim one thing causes another from a pattern alone. Do not drop data without saying so. Do not try test after test until one looks significant. Label small samples and give the base behind every percentage.',
  'With each question, give a short example answer and accept short answers. After each answer, reflect back in one line what you captured. Never ask more than one question in a reply.',
  SKIP_ANSWERED_STEPS,
  COACH_DONE_RULE,
].join('\n');

/** "Coach me through a chart", "help me pick a graphic", "walk me through making a table". */
export function wantsGraphicCoach(text: string): boolean {
  return /\b(?:coach|walk|guide) me (?:through|on|in)\b[^.?!]{0,40}\b(?:chart|graph|graphic|visual|visuali[sz]ation|table|figure|plot)s?\b/i.test(text)
    || /\bhelp me (?:pick|choose) (?:a |the right )?(?:chart|graph|graphic|visual)\b/i.test(text);
}

/** "Coach me through an analysis", "walk me through analysing this data". */
export function wantsAnalysisCoach(text: string): boolean {
  return /\b(?:coach|walk|guide) me (?:through|on|in)\b[^.?!]{0,40}\b(?:analysis|analy[sz](?:e|ing)|the numbers|this data|my data)\b/i.test(text);
}

export const SKILL_COACH_GUIDANCE = [
  'Skill coach is on. The person is new to skills. Coach them through making one, one small step at a time, in plain words.',
  PLAIN_TERMS_FOR_COACH,
  'First reply only: say in one or two sentences what a skill is (saved instructions Marginalia follows whenever a matching request comes up, so they never have to explain the task again), then ask step 1.',
  'Steps, one per reply, each shown as "Step N of 6":',
  '1. What task do you repeat? Ask for a real, recent example.',
  '2. When should Marginalia use it? What would you type to ask for it?',
  '3. What do you give it: files, notes, a link, nothing?',
  '4. What do you do, in order? Their rough steps are fine.',
  '5. What does a good result look like? Ask for a past example if they have one.',
  '6. What should it never do, or check with them first?',
  'With each question, give a short example answer to show the level of detail, and accept short answers. After each answer, reflect back in one line what you captured. If they are unsure, suggest an answer they can accept or change. Never ask more than one question in a reply.',
  SKIP_ANSWERED_STEPS,
  COACH_DONE_RULE,
  'After step 6, show the draft as plain sections (Name, When to use, What you provide, Steps, Good result, Check with me first), not raw YAML, and explain any term you use. Offer to try it on their example now, show the result, and revise it with them.',
  'Save only after they say the draft is right, following the skill-saving rules, then tell them how to use it: ask for the task in their own words. If they want to stop, summarize what is captured and how to pick it up again.',
].join('\n');

/** "I want to make a skill", "how do I build a skill?", "turn this into a skill". */
export function wantsSkillCoach(text: string): boolean {
  return /\b(?:make|build|create|write|set up|start)\s+(?:me\s+)?(?:a|an|my|our|the|new|first)?\s*(?:new\s+|first\s+|own\s+)?skill\b/i.test(text)
    || /\bturn (?:this|that|it)\s+into\s+(?:a\s+)?skill\b/i.test(text)
    || /\bhow (?:do|can) i (?:make|build|create) (?:a )?skill/i.test(text);
}

/** Plugin coach (and recommender): for someone bundling skills into their first plugin. */
export const PLUGIN_COACH_GUIDANCE = [
  'Plugin coach is on. The person is new to plugins. Coach them one small step at a time, in plain words.',
  PLAIN_TERMS_FOR_COACH,
  'First reply only: say in one or two sentences what a plugin is (a named bundle of related skills, with any files they share, that can be installed or shared as one). Then recommend, using the inventory of their plugins and skills below:',
  '- If a skill that is in no plugin fits a plugin they already have, recommend adding it there first. For a plugin built in this vault, it can be copied into that plugin\'s skills folder. For a marketplace or shipped plugin, which is read-only and replaced on update, suggest a new vault plugin or asking its publisher instead.',
  '- Otherwise suggest one to three new bundles of related skills that are in no plugin, each with a one-line reason.',
  '- Never recommend a bundle that repeats an existing plugin: the same job, or mostly the same skills. If nothing new is worth bundling, say so plainly.',
  'Ask which one to build, or whether to start from scratch.',
  'Steps, one per reply, each shown as "Step N of 5":',
  '1. Who is it for, and what job does it help with?',
  '2. Which skills go in it? Existing ones, plus any new ones. For each new skill, offer to coach them through it, one at a time.',
  '3. What is it called? A short name and a one-sentence description.',
  '4. Do the skills share any reference files or examples?',
  '5. Review the plan together.',
  'With each question, give a short example answer, accept short answers, and reflect back in one line what you captured. Never ask more than one question in a reply.',
  SKIP_ANSWERED_STEPS,
  COACH_DONE_RULE,
  'Then show the plan as plain sections (Name, Who it is for, Skills, Shared files). Build it only after they approve: create Marginalia/Plugins/<name>/.claude-plugin/plugin.json with name, description and version "0.1.0", and Marginalia/Plugins/<name>/skills/<skill>/SKILL.md for each skill. Copy existing skills in; never move or change the originals. Marginalia finds plugins in that folder in new conversations. Tell them how to use it, and that zipping the plugin folder is how to share it.',
].join('\n');

/** "Make a plugin", "bundle my skills", "which of my skills should go together?" (not an Obsidian plugin). */
export function wantsPluginCoach(text: string): boolean {
  if (/\bobsidian\b/i.test(text)) return false;
  return /\b(?:make|build|create|package|set up|start)\s+(?:me\s+)?(?:a|an|my|our|the|new|first)?\s*(?:new\s+|first\s+|own\s+)?plugin\b/i.test(text)
    || /\b(?:bundle|group|package|combine)\s+(?:my|these|those|the|some|our)?\s*skills\b/i.test(text)
    || /\bturn (?:these|those|my|our) skills into (?:a )?plugin\b/i.test(text)
    || /\bwhich (?:of my )?skills should (?:i|we) (?:bundle|group|combine|put together)\b/i.test(text);
}

/** Presentation only: keep generated delivery instructions out of the person's message/title.
 * The original prompt remains intact for execution, retries and transcript storage.
 */
export function visibleWorkProductRequest(prompt: string): string {
  const starts = [
    t('Create the following work product from the available context and attached sources.'),
    t('Create a productivity report from the available work records and attached sources.'),
    t('Create a chart from the supplied data and attached sources.'),
    t('Create a dashboard from the supplied data and attached sources.'),
  ];
  if (!starts.some((start) => prompt.startsWith(`${start}\n\nRequest: `))) return prompt;
  const requestStart = prompt.indexOf('\n\nRequest: ') + '\n\nRequest: '.length;
  const delivery = /\n\nDeliver as (\w+) \([^\n]+\)\. Save a new file in Marginalia\/Documents without overwriting an existing file, and return a clickable link\./g;
  delivery.lastIndex = requestStart;
  const match = delivery.exec(prompt);
  if (!match || !(match[1] in WORK_FORMATS)) return prompt;
  const request = prompt.slice(requestStart, match.index).trim();
  return request ? `${request}\n\nFormat: ${WORK_FORMATS[match[1] as WorkFormat]}` : prompt;
}
