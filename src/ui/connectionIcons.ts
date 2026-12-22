/** Recognize services and connection types without inspecting credentials or loading remote images. */
export function connectionIcon(name: string, config: Record<string, unknown> = {}): string {
  const address = typeof config.url === 'string' ? config.url : '';
  let host = '';
  try { host = new URL(address).hostname; } catch { /* Local connectors may have no URL. */ }
  const label = `${name} ${host}`.toLowerCase().replace(/[_-]+/g, ' ');
  if (/github|githubcopilot/.test(label)) return 'github';
  if (/gitlab|bitbucket|\bgit\b|\bsvc\b|\bsvn\b|source control|version control|azure devops/.test(label)) return 'git-branch';
  if (/calendar|caldav|scheduling/.test(label)) return 'calendar-days';
  if (/email|e mail|gmail|outlook|mailbox|\bmail\b|\bimap\b|\bsmtp\b|exchange/.test(label)) return 'mail';
  if (/slack|\bteams\b|discord|messaging|\bchat\b/.test(label)) return 'messages-square';
  if (/postgres|mysql|sqlite|database|mongodb|\bsql\b|snowflake|redis/.test(label)) return 'database';
  if (/spreadsheet|sheets|excel/.test(label)) return 'sheet';
  if (/slides|powerpoint|presentation/.test(label)) return 'presentation';
  if (/drive|dropbox|onedrive|sharepoint|\bbox\b|filesystem|file system|storage/.test(label)) return 'folder';
  if (/jira|linear|asana|trello|clickup|issue|project management/.test(label)) return 'list-checks';
  if (/notion|confluence|obsidian|notes|docs|documents|wiki/.test(label)) return 'notebook-text';
  if (/browser|puppeteer|playwright/.test(label)) return 'globe';
  if (/search|brave|tavily|exa|perplexity/.test(label)) return 'search';
  if (/figma|design/.test(label)) return 'pen-tool';
  if (/memory|knowledge/.test(label)) return 'brain';
  if (/terminal|shell|command/.test(label)) return 'terminal';
  if (/weather/.test(label)) return 'cloud-sun';
  if (/map|location/.test(label)) return 'map-pin';
  if (/\bapi\b|http|webhook/.test(label)) return 'network';
  return 'plug';
}

/** Shared badge colors identify categories, never connection health. */
export const CONNECTION_ICON_COLORS: Record<string, string> = {
  github: 'violet', 'git-branch': 'orange', mail: 'blue', 'calendar-days': 'violet',
  'messages-square': 'violet', database: 'teal', sheet: 'green', presentation: 'orange',
  folder: 'amber', 'list-checks': 'blue', 'notebook-text': 'teal', globe: 'blue',
  search: 'blue', 'pen-tool': 'violet', brain: 'violet', terminal: 'teal',
  'cloud-sun': 'amber', 'map-pin': 'orange', network: 'blue', plug: 'neutral',
};
