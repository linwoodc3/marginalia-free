// The Marginalia help center. Each topic is one page of the user guide in
// marginalia/docs/user/<slug>.md, copied into src/content/help/ by
// scripts/sync-help.mjs. The sync fails when a guide page has no entry here
// or an entry has no page, so the site and the guide cannot drift apart.
export const HELP_GROUPS = [
  { id: 'start', title: 'Get started', blurb: 'Install, connect your AI, and do your first task.' },
  { id: 'plans', title: 'Plans and paid tools', blurb: 'What each plan includes, license keys, and how to use Pro and Team tools.' },
  { id: 'safe', title: 'Keep it running and safe', blurb: 'Updates, privacy, networks, IT setup, and fixes.' },
]

export const HELP_TOPICS = [
  { slug: 'getting-started', group: 'start', title: 'Install and first chat', editions: ['free', 'pro', 'team'], summary: 'Install the plugin, connect an AI service, and get your first reply in about ten minutes.' },
  { slug: 'ai-setup', group: 'start', title: 'Choose and connect your AI', editions: ['free', 'pro', 'team'], summary: 'Claude or ChatGPT subscriptions, API keys, a free key, or a model on your computer.' },
  { slug: 'pairing-and-your-notes', group: 'start', title: 'Working with AI and your notes', editions: ['free', 'pro', 'team'], summary: 'How people and AI pair in learning and work, how Marginalia fits your Obsidian vault, and how it helps you reorganize existing notes.' },
  { slug: 'workflows', group: 'start', title: 'Ways to work', editions: ['free', 'pro', 'team'], summary: 'Step-by-step examples with public sources for analysts, lawyers, academics, journalists, businesses, and council staff.' },
  { slug: 'chat-and-files', group: 'start', title: 'Chat, files, and results', editions: ['free', 'pro', 'team'], summary: 'Give Marginalia material, make documents, review Word files, and save your work.' },
  { slug: 'credit-and-citation', group: 'start', title: 'Credit and citation', editions: ['free', 'pro', 'team'], summary: 'Explain how you used Marginalia and AI, and cite sources in work you share.' },
  { slug: 'audience-faqs', group: 'start', title: 'Questions by kind of work', editions: ['free', 'pro', 'team'], summary: 'Answers for researchers, academics, students, writers, journalists, translators, developers, designers, analysts, legal teams, and managers.' },
  { slug: 'reference', group: 'start', title: 'Screen, settings, and commands', editions: ['free', 'pro', 'team'], summary: 'Where every button, setting, and command is.' },
  { slug: 'plans-and-data', group: 'plans', title: 'Free, Pro, and Team', editions: ['free', 'pro', 'team'], summary: 'What each plan includes, side by side.' },
  { slug: 'license-and-billing', group: 'plans', title: 'License keys and billing', editions: ['pro', 'team'], summary: 'Buy, enter your key, renew, change, or cancel.' },
  { slug: 'pro-features', group: 'plans', title: 'Pro tools', editions: ['pro', 'team'], summary: 'Several reviewers, deep research, design styles, images, movies, and Python.' },
  { slug: 'deep-research', group: 'plans', title: 'Deep research', editions: ['pro', 'team'], summary: 'Have AI models research a question, challenge each other, and answer.' },
  { slug: 'connections', group: 'plans', title: 'Accounts and connections', editions: ['pro', 'team'], summary: 'Connect Gmail, Outlook, calendars, Drive, OneDrive, and work apps.' },
  { slug: 'scheduled-jobs', group: 'plans', title: 'Scheduled jobs', editions: ['pro', 'team'], summary: 'Run a request every day or week, even when Obsidian is closed.' },
  { slug: 'team-features', group: 'plans', title: 'Team tools', editions: ['team'], summary: 'Manager start, Year Notes, the team journal, and shared folders.' },
  { slug: 'install-update-remove', group: 'safe', title: 'Install, update, or remove', editions: ['free', 'pro', 'team'], summary: 'Update without losing settings, use several computers, or uninstall cleanly.' },
  { slug: 'privacy-and-security', group: 'safe', title: 'Privacy and security', editions: ['free', 'pro', 'team'], summary: 'What is sent to AI services, what can go wrong, and who is responsible.' },
  { slug: 'own-models-and-network', group: 'safe', title: 'Your own models and networks', editions: ['free', 'pro', 'team'], summary: 'Azure, Bedrock, Mistral, local models, work proxies, and closed networks.' },
  { slug: 'for-it-admins', group: 'safe', title: 'For IT and administrators', editions: ['pro', 'team'], summary: 'What to approve, deployment, and locking settings with a policy file.' },
  { slug: 'troubleshooting', group: 'safe', title: 'Troubleshooting', editions: ['free', 'pro', 'team'], summary: 'Fixes for setup, sign-in, license, network, and file problems.' },
]

// Translated pages: docs/user/translations/<code>/<slug>.md. Model-drafted
// until a native speaker reviews them; the English page is authoritative.
export const HELP_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'de', label: 'Deutsch' },
  { code: 'ja', label: '日本語' },
  { code: 'ko', label: '한국어' },
  { code: 'fr', label: 'Français' },
  { code: 'es', label: 'Español' },
  { code: 'pt-BR', label: 'Português (Brasil)' },
  { code: 'it', label: 'Italiano' },
  { code: 'zh-CN', label: '简体中文' },
  { code: 'ar', label: 'العربية', dir: 'rtl' },
]

// The guide's README is the index; the help page replaces it.
export const HELP_INDEX_FILE = 'README'
