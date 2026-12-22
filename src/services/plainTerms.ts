/**
 * The words people meet around skills and plugins, in plain language. One
 * source, so Settings, the coaches and plugin messages define them the same
 * way. Written for someone who has never heard any of them.
 */
export interface PlainTerm {
  term: string;
  /** What it is, in one sentence. */
  meaning: string;
  /** An everyday comparison. */
  like: string;
  /** What a person does with it. */
  todo: string;
}

export const PLAIN_TERMS: PlainTerm[] = [
  {
    term: 'Skill',
    meaning: 'Saved instructions for one task you repeat, such as "turn meeting notes into a list of action items." When you ask for that task, Marginalia follows them.',
    like: 'A recipe card: written once, used every time.',
    todo: 'Make your own by typing "I want to make a skill" in the chat; Marginalia walks you through it. Plugins also come with skills.',
  },
  {
    term: 'Connector',
    meaning: 'A link to another app or service, such as your calendar, email or a company database, so Marginalia can look things up or act there. The technical name is "MCP server."',
    like: 'A key to another building.',
    todo: 'Add one under Connectors only when you want Marginalia to reach that app. Plugins can include them.',
  },
  {
    term: 'Command',
    meaning: 'A shortcut you type in the chat, starting with "/", such as /plugin.',
    like: 'A speed-dial button.',
    todo: 'Type "/" in the message box to see the ones you have. Plugins can add more.',
  },
  {
    term: 'Plugin',
    meaning: 'A ready-made pack of skills, connectors and commands for one kind of work, installed and updated as one.',
    like: 'An app on your phone.',
    todo: 'Install one from a marketplace, or type "bundle my skills into a plugin" in the chat to make your own.',
  },
  {
    term: 'Marketplace',
    meaning: 'A catalog of plugins that someone publishes and keeps up to date.',
    like: 'An app store.',
    todo: 'Connect one under Plugin marketplaces, then search it and install plugins. Installed plugins update themselves.',
  },
  {
    term: 'Hook',
    meaning: 'An automatic action a plugin sets to run at a certain moment, such as checking formatting after every edit.',
    like: 'A rule that fires on its own.',
    todo: 'Nothing to do. Marginalia keeps hooks that come with plugins up to date but does not run them.',
  },
];

export const HOW_THEY_FIT =
  'A marketplace lists plugins. A plugin packs skills, connectors and commands together. A skill tells Marginalia how to do a task; a connector lets it reach another app. You can also write your own skills and bundle them into your own plugin.';

export const WHERE_TO_START = [
  'Use Marginalia as it is. It already reads and writes Word, Excel, PowerPoint, PDF and email.',
  'When you notice you keep asking for the same task, type "I want to make a skill" in the chat. Marginalia walks you through it.',
  'To use skills other people made, connect a marketplace and install a plugin.',
  'Add a connector only when you want Marginalia to reach another app, such as your calendar.',
];

/** For the coaches: define any of these terms the same way, in one plain sentence. */
export const PLAIN_TERMS_FOR_COACH =
  'Assume they do not know terms like skill, plugin, marketplace, connector (MCP), command or hook. When one comes up, define it in one plain sentence with an everyday comparison, and say how it relates to the others, using these definitions: ' +
  PLAIN_TERMS.map((t) => `${t.term}: ${t.meaning} (${t.like})`).join(' ') + ` ${HOW_THEY_FIT}`;
