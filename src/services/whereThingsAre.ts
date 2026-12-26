import { lockedSkillNames } from './skillRegistry';
import { MANAGER_FEATURES, PRO_FEATURES, TEAM_ONLY_FEATURES, type ProFeature } from '../license/license';
import { hasProFeature, isPersonalEdition, licenseStatus } from '../license/gate';
/**
 * Where things are in Marginalia, so the agent can direct a person to a menu,
 * button or setting by what they see on screen instead of guessing.
 *
 * Built from the live app (Obsidian 1.13.7, Marginalia 0.3.12, captured
 * 2026-12-08 with obsidian-live-drive; reference screenshots in
 * docs/ui-reference/). Served as the "where-things-are" topic guide
 * (view.ts topicGuides), so it travels inside main.js with every install.
 *
 * Every entry in `labels` is the exact English text on screen, and
 * test/whereThingsAre.test.mjs checks each one still exists in the source:
 * renaming a button without updating this map fails the build. Text built at
 * runtime (with a name or count in it) goes in `notes`, which is not checked.
 */

export interface Place {
  /** Where it is, in words a person can follow. */
  where: string;
  /** How to open it. */
  open: string;
  /** Exact on-screen English labels found there, in screen order. */
  labels: string[];
  /** Extra help: dynamic labels, edition limits, what an item does. */
  notes?: string[];
}

export const PLACES: Record<string, Place> = {
  'Open Marginalia': {
    where: 'Obsidian\'s left ribbon (the narrow icon column on the far left): the bold "m" icon.',
    open: 'Click the "m" icon, or run "Marginalia: Open AI Partner" from the command palette (Ctrl+P, or Cmd+P on a Mac).',
    labels: ['Open Marginalia'],
  },
  'Conversation list': {
    where: 'Left side of the Marginalia chat.',
    open: 'Shown by default; the panel icon at its top hides or shows it.',
    labels: ['New chat', 'Search conversations', 'Hide conversations', 'Show conversations', 'Export all'],
    notes: ['"Export all" saves every conversation in the vault as Word.', 'Conversations are grouped by day (Today, Yesterday, ...).'],
  },
  'Chat header (top of the chat)': {
    where: 'The row of icons at the top of the chat, left to right: Create, Save, Expand, More (…).',
    open: 'Always visible above the conversation.',
    labels: [
      'Create a document, presentation, spreadsheet, chart, movie or dashboard',
      'Save this conversation or its latest table',
      'More: agent forum, full window, introduction, settings',
    ],
    notes: ['The arrows icon between Save and More expands the chat to the full window ("Expand chat"); click it again to return.'],
  },
  'Create menu (page-with-plus icon, top of the chat)': {
    where: 'First icon in the chat header.',
    open: 'Click it.',
    labels: ['Summarize documents', 'Start a work task', 'Productivity report', 'Make a plugin from your skills'],
    notes: ['Cards at the top: Word document, Presentation, Spreadsheet, Chart, Movie or animation, Dashboard.', 'Also "Make a skill".'],
  },
  'Save menu (disk icon, top of the chat)': {
    where: 'Second icon in the chat header.',
    open: 'Click it.',
    labels: [
      'Save conversation as Word (.docx)', 'Save conversation as text (.txt)', 'Save conversation as Excel (.xlsx)',
      'Save conversation as CSV (.csv)', 'Share as Marginalia bundle (.zip)', 'Import a shared conversation…',
    ],
  },
  'More menu (… at the top right of the chat)': {
    where: 'Last icon in the chat header, the three dots.',
    open: 'Click it.',
    labels: ['Introduction', 'Marginalia settings', 'Save error report', 'Show agent forum', 'Manage forum topics…'],
    notes: [
      'Agent forum items appear only after this conversation has used the agent forum.',
      'Project items (add this chat to a project) appear once the conversation is saved.',
      '"Save error report" writes a note (in Marginalia/Exports, named marginalia-error-report-<date>) with the recent errors and setup, ready to send for help.',
    ],
  },
  'Message box (composer)': {
    where: 'Bottom of the chat.',
    open: 'Type in it; press Enter or click Send.',
    labels: ['Ask anything. Type / for commands.', 'Send'],
    notes: [
      'The + button at its left opens the add menu.',
      'The pill next to + shows the current model (for example "CLI default model"); click it to change model.',
      'Type / for slash commands.',
    ],
  },
  'Add menu (+ at the left of the message box)': {
    where: 'The + button at the bottom left of the message box.',
    open: 'Click it.',
    labels: ['Add files', 'Add a folder', 'Slash commands', 'Insert…'],
    notes: ['Files can also be dragged onto the message box.'],
  },
  'Bottom strip (under the message box)': {
    where: 'The row under the message box: Projects, Plugins, Artifacts on the left; the access button and … on the right.',
    open: 'Always visible.',
    labels: ['Projects', 'Plugins', 'Artifacts'],
    notes: [
      'Projects: pick a project or "New project…".',
      'Plugins: turn plugins, skills and connections on or off ("All on", "All off").',
      'Artifacts: files and pages Marginalia made, for "This chat" or "All".',
    ],
  },
  'Access button (bottom right, shows the current access level)': {
    where: 'Right side of the bottom strip; shows "Vault only", "Ask me first" or "Full access".',
    open: 'Click it to choose.',
    labels: ['Ask me first', 'Vault only', 'Full access'],
    notes: ['Ask me first: asks before each change. Vault only: works inside the vault. Full access: can work anywhere on the computer, asking before outside edits.', 'Also in Settings → Access level.'],
  },
  'Chat options menu (… at the bottom right)': {
    where: 'The three dots at the far right of the bottom strip.',
    open: 'Click it.',
    labels: ['Scheduled jobs', 'Connections', 'Plan first', 'Bigger message box', 'Refresh model list', 'Coaches…', 'Chat preferences…', 'Watermark', 'Manager'],
    notes: [
      'Scheduled jobs (three in every plan, more with Pro): chats that run on a schedule, for example every weekday at 08:00. In the window: "New scheduled job", then each job has "Run now", "Pause"/"Resume", change and delete.',
      'Connections: which connectors and outside services are on.',
      'Plan first: the agent investigates and proposes a plan before changing anything.',
      'Chat preferences…: how much the agent explains (Teach me, Standard, Terse) and your role.',
    ],
  },
  'Marginalia settings': {
    where: 'Obsidian Settings → Community plugins → Marginalia (on Windows and macOS Obsidian may open Settings in its own window).',
    open: 'More menu (… at the top right of the chat) → "Marginalia settings". Or Obsidian\'s gear icon (bottom left) → Marginalia.',
    labels: ['Marginalia settings'],
    notes: ['Settings is one long page of sections; click a section heading to open or close it. Sections, top to bottom, are listed under "Settings sections".'],
  },
  'First-run setup': {
    where: 'Opens in the chat the first time, and from More menu → "Introduction".',
    open: 'More menu (…, top right) → Introduction.',
    labels: ['Introduction', 'See how it works', 'Check sign-in in Settings'],
    notes: ['Choices: I pay for Claude, I pay for ChatGPT, I have a key, my organization. Each offers an Install button (Install Claude Code, Install Codex, Install OpenCode) and Sign in.'],
  },
  'Command palette commands': {
    where: 'Obsidian\'s command palette.',
    open: 'Ctrl+P (Cmd+P on a Mac), then type "Marginalia".',
    labels: ['Open AI Partner', 'Save error report', 'Summarize a folder of documents', 'Investigate a question', 'Catch up on email', 'New Word document', 'New Excel workbook', 'New PowerPoint presentation', 'Open the visual gallery', 'Make a reusable skill', 'Agentic research'],
    notes: ['Each shows as "Marginalia: <name>".'],
  },
};

/** Settings sections, top to bottom, with the main settings in each (exact labels). */
/**
 * `paid` lists items that only the Pro or Team download shows. The Free download shows the
 * section with a note naming the plan instead, so the guide names the plan beside them.
 */
export const SETTINGS_SECTIONS: { section: string; items: string[]; paid?: { plan: 'Pro' | 'Team'; items: string[] }; notes?: string }[] = [
  { section: 'Language', items: ['Marginalia language'] },
  { section: 'Chat runtime', items: ['Program location', 'API key (optional)', 'Refresh models', 'Custom model', 'Reasoning effort', 'Check again', 'Test connection', 'Document and data tools'], notes: 'Pick Claude Code, Codex, OpenCode or the built-in engine. Has the Install button for the chosen engine and Download Node.js.' },
  { section: 'API providers', items: ['Add provider', 'Add a model on this computer'] },
  { section: 'Network and web search', items: ['Proxy', 'Skip the proxy for', 'Trust this computer’s certificates', 'Extra certificate file', 'Test an address', 'Search service'] },
  { section: 'Agent team', items: ['Automatic team', 'Use agent team', 'When agents may run', 'Model assignments'] },
  { section: 'Access level', items: ['Saved approvals', 'Private files and folders', 'Keep originals', 'Word template', 'Keep Marginalia files in one folder'] },
  { section: 'File links', items: ['Folder mappings'] },
  { section: 'Appearance', items: ['Reading font', 'Where Marginalia opens'] },
  { section: 'How I work', items: ['Show previews', 'Learn from how I work', 'Preferred file format', 'Your name on tracked changes'] },
  { section: 'My objectives and yearly goals', items: ['Objectives and yearly goals'] },
  { section: 'My team', items: ['People notes', 'Team list note (optional)', 'Rating scale', 'Fiscal year starts in'] },
  { section: 'Shared folder', items: [], paid: { plan: 'Team', items: ['Shared drive folder', 'Folder in your vault', 'Your name for colleagues'] } },
  { section: 'Image generation', items: ['Image model', 'Default size'], notes: 'In every plan; you pay your own image provider.' },
  { section: 'Transcription', items: ['Provider', 'Speech-to-text model', 'Usual language (optional)'], notes: 'Free. Recordings up to 25 MB.' },
  { section: 'License', items: ['Plans and payment', 'License key'], notes: 'Where a Pro license key is entered.' },
  { section: 'Skills', items: [] },
  { section: 'Connectors', items: ['Research sources', 'Connect your accounts', 'Check connectors', 'Add connector'], notes: 'In every plan, Google, Microsoft, other email and work apps sign in here, and you can add an MCP connector. Connectors only read; Outlook drafts and calendar holds need Pro.' },
  { section: 'Plugins', items: [], notes: 'Turn plugins on or off; add extra plugin folders.' },
  { section: 'Plugin marketplaces', items: [] },
  { section: 'GitHub', items: ['Add a GitHub connection'] },
  { section: 'Usage counts', items: ['Count how I use Marginalia'] },
  { section: 'Companion tools', items: ['Programs on this computer'], notes: 'Node.js, Git and helpful Obsidian plugins.' },
  { section: 'Troubleshooting', items: ['Keys and sign-ins', 'Debug logging'] },
  { section: 'Why Marginalia works this way', items: [] },
];

function settingsLine(s: (typeof SETTINGS_SECTIONS)[number]): string {
  const quote = (items: string[]) => items.map((i) => `"${i}"`).join(', ');
  const parts = [s.items.length ? quote(s.items) : '', s.paid ? `${quote(s.paid.items)} (${s.paid.plan})` : ''].filter(Boolean);
  return `- ${s.section}${parts.length ? `: ${parts.join(', ')}` : ''}${s.notes ? `. ${s.notes}` : ''}`;
}

/** The guide text the agent loads with marginalia_load_guide("where-things-are"). */
export function whereThingsAreGuide(): string {
  const lines: string[] = [
    'Where things are in Marginalia. Use it to tell the person exactly where to click: name the place first (for example "the … at the top right of the chat"), then the item in quotes, as it appears on screen.',
    'Labels below are the English text. If Marginalia is set to another language, describe the place and icon, and give the label in that language as best you can; positions and icons do not change.',
    'Never invent a menu item or setting that is not listed here or that you have not seen. If something is not here, say you are not sure where it is and suggest Settings, or the command palette (Ctrl+P / Cmd+P, type "Marginalia").',
    '',
  ];
  for (const [name, place] of Object.entries(PLACES)) {
    lines.push(`## ${name}`, `Where: ${place.where}`, `Open: ${place.open}`, `Items: ${place.labels.map((l) => `"${l}"`).join(', ')}`);
    for (const note of place.notes ?? []) lines.push(`- ${note}`);
    lines.push('');
  }
  lines.push(...plansGuide(), '');
  lines.push('## Settings sections (top to bottom)');
  for (const s of SETTINGS_SECTIONS) lines.push(settingsLine(s));
  return lines.join('\n');
}

/** What each paid feature is, in the person's terms. Keys come from license.ts, so this list cannot drift from the gates. */
const FEATURE_DESCRIPTION: Record<ProFeature, string> = {
  doc_review_multi: 'review workbench: more than one reviewer, merging reviews, ledgers and response letters',
  research_deep: 'deep research: Investigate past one round, agentic research past its first round, and the evidence explorer',
  design_profiles: 'every design profile and house-style templates for documents, charts and movies',
  movies: 'interactive movies and MP4 video',
  python_full: 'the bundled Python analysis runtime for data analysis',
  connector_actions: 'connector actions that write to your account: draft mail in Outlook and hold calendar time (reading through connectors is in every plan)',
  scheduled_jobs: 'more than three scheduled jobs (the first three are in every plan)',
  admin_policy: 'organization policy: a required Word template and writing guide for everyone (its restrictions work in every plan)',
  year_notes: 'Year Notes: a manager’s year-round notes and appraisal drafts',
  manager_tools: 'manager tools: team overview, coaching and performance input',
  team_journal: 'team journal',
  shared_folders: 'shared folders: files and versions shared with a team',
};

/** The plans and what this copy has, so the agent answers plan questions from facts and says up front when something needs an upgrade. */
export function plansGuide(): string[] {
  const status = licenseStatus();
  const tier = status.claims?.tier;
  const plan = isPersonalEdition() ? 'every feature (the maker’s own copy)'
    : status.state === 'valid' || status.state === 'grace' ? `Marginalia ${tier === 'team' ? 'Team' : tier === 'manage' ? 'Manage' : 'Pro'}${status.state === 'grace' ? ' (license past its end date, in its grace period)' : ''}`
    : `Marginalia Free${status.state === 'expired' ? ' (a license key was entered but has expired)' : status.state === 'invalid' ? ' (the license key entered is not valid)' : ''}`;
  const has = (feature: ProFeature) => hasProFeature(feature) ? 'available here' : `needs ${(TEAM_ONLY_FEATURES as readonly string[]).includes(feature) ? 'Team' : (MANAGER_FEATURES as readonly string[]).includes(feature) ? 'Manage or Team' : 'Pro'}`;
  return [
    '## Plans: Free, Pro, Manage and Team',
    `This copy: ${plan}.`,
    'There are four plans. Free: chat with your own AI sign-in or service, reading and editing vault files, documents, reports, charts, translation, transcription (recordings up to 25 MB), one round of Investigate, connected accounts that read (mail, calendar, files, work apps, and MCP connectors you add), image generation with your own key, and up to three scheduled jobs. Pro adds the features marked Pro below. Manage is Pro plus the manager features below, for one person who manages a team. Team is Manage plus the Team features below, for a group. Prices are on the License page, not here; do not quote prices.',
    ...PRO_FEATURES.map((feature) => `- Pro: ${FEATURE_DESCRIPTION[feature]} (${has(feature)}).`),
    ...MANAGER_FEATURES.map((feature) => `- Manage and Team: ${FEATURE_DESCRIPTION[feature]} (${has(feature)}).`),
    ...TEAM_ONLY_FEATURES.map((feature) => `- Team: ${FEATURE_DESCRIPTION[feature]} (${has(feature)}).`),
    ...lockedSkillLines(),
    'When a request needs a feature this copy does not have, say so before drafting or doing the work, name the plan it needs, and point to Settings → License → "Plans and payment" and "License key". Offer what Free can do instead when there is something.',
  ];
}

/** Skills Marginalia ships that this key does not unlock: not loadable here, but the agent can name them and the plan that adds them. */
function lockedSkillLines(): string[] {
  const locked = lockedSkillNames();
  return [
    ...(locked.pro.length ? [`- These skills come with a Pro, Manage or Team key and are not loaded in this copy: ${locked.pro.join(', ')}. When a request fits one, name it and say it needs Pro; do the closest Free work meanwhile.`] : []),
    ...(locked.manager.length ? [`- These skills come with a Manage or Team key and are not loaded in this copy: ${locked.manager.join(', ')}. When a request fits one, name it and say it needs Manage or Team.`] : []),
  ];
}
