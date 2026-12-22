/**
 * Wording and layout for Ask First approval cards. The action is one short
 * line; what it would run or touch is shown separately as code, because a
 * command can be a whole script and reads as noise when flattened into a
 * sentence.
 */

/** What the agent wants to do, without the details. */
export function permissionAction(permission: string): string {
  switch (permission) {
    case 'bash': return 'Run a command';
    case 'edit': return 'Change a file';
    case 'external_directory': return 'Use files outside the vault';
    case 'webfetch': return 'Fetch a web page';
    case 'task': return 'Delegate work to an agent';
    case 'risky_file_change': return 'Change a large file or many matches';
    case 'unbounded_command': return 'Run a command that may change files';
    case 'risky_connected_action': return 'Change something in a connected service';
    case 'risky_database_change': return 'Change a vault database';
    default: return `Use ${permission.replace(/^marginalia_/, '').replace(/_/g, ' ')}`;
  }
}

/** Details longer than this many lines start collapsed behind "Show all". */
export const PERMISSION_PREVIEW_LINES = 8;
export const PERMISSION_MAX_ITEMS = 12;

export interface PermissionDetails {
  /** Each item exactly as requested (a command, a path, a URL), line breaks kept. */
  items: string[];
  /** Items beyond PERMISSION_MAX_ITEMS, summarized rather than shown. */
  hiddenItems: number;
  lineCount: number;
  collapsed: boolean;
}

export function permissionDetails(patterns: string[] | undefined): PermissionDetails {
  const all = (patterns ?? []).filter((p) => p && p !== '*');
  const items = all.slice(0, PERMISSION_MAX_ITEMS);
  const lineCount = items.reduce((n, item) => n + item.split('\n').length, 0);
  // A one-line command can still be thousands of characters; count it as wrapped lines.
  const wrapped = items.reduce((n, item) => n + item.split('\n').reduce((m, line) => m + Math.max(1, Math.ceil(line.length / 90)), 0), 0);
  return { items, hiddenItems: all.length - items.length, lineCount, collapsed: wrapped > PERMISSION_PREVIEW_LINES };
}

/**
 * Programs that can run any other program, or send data anywhere. Allowing
 * one "for this chat" (`python3 *`) amounts to allowing everything, so these
 * are asked about every time. Names are compared without folder or [.]exe, in
 * lower case, so Windows and Mac spellings match.
 */
const RUNS_ANYTHING = new Set([
  // shells and launchers
  'sh', 'bash', 'zsh', 'fish', 'dash', 'ksh', 'csh', 'tcsh', 'cmd', 'powershell', 'pwsh', 'wsl', 'start', 'start-process',
  'env', 'xargs', 'sudo', 'doas', 'su', 'runas', 'eval', 'exec', 'nohup', 'timeout', 'time', 'watch', 'osascript', 'open',
  'invoke-expression', 'iex', 'invoke-command', 'icm',
  // language runtimes and package runners
  'python', 'python3', 'py', 'pythonw', 'node', 'nodejs', 'deno', 'bun', 'npx', 'npm', 'pnpm', 'yarn', 'uv', 'uvx', 'pipx', 'pip', 'pip3',
  'conda', 'perl', 'ruby', 'php', 'lua', 'java', 'dotnet', 'go', 'cargo', 'make', 'cscript', 'wscript', 'mshta', 'rundll32', 'regsvr32',
  // network
  'curl', 'wget', 'invoke-webrequest', 'iwr', 'invoke-restmethod', 'irm', 'ssh', 'scp', 'sftp', 'rsync', 'nc', 'ncat', 'netcat',
  'telnet', 'ftp', 'certutil', 'bitsadmin', 'docker', 'kubectl',
]);

/**
 * Folders that hold sign-in keys and tokens for other apps. Matched as path
 * segments with / or \ in either case.
 */
const KEY_FOLDERS = [
  '.ssh', '.aws', '.azure', '.gnupg', '.kube', '.docker', '.codex', '.claude', '.config/gh', '.config/gcloud',
  '.password-store', '.netrc', '.npmrc', '.pypirc', '.git-credentials', 'library/keychains',
  'appdata/roaming/microsoft/credentials', 'appdata/local/microsoft/credentials', 'appdata/roaming/microsoft/protect',
  'appdata/roaming/gh', 'appdata/roaming/gnupg',
];

/** The program a command or command rule starts with, without folder, quotes or [.]exe. */
export function commandProgram(command: string): string {
  const first = command.trim().match(/^"([^"]+)"|^'([^']+)'|^(\S+)/);
  const raw = first ? (first[1] ?? first[2] ?? first[3]) : '';
  return (raw.split(/[\\/]/).pop() ?? '').toLowerCase().replace(/\.(exe|cmd|bat|com|ps1)$/, '').replace(/^&$/, '');
}

function normalizedFolder(pattern: string): string {
  return pattern.replace(/\\/g, '/').replace(/\/\*+$/, '').replace(/\/+$/, '').toLowerCase();
}

/** A home folder or drive root on its own: /Users/x, /home/x, C:/Users/x, ~, /, C:. */
function isWholeHomeOrDrive(folder: string): boolean {
  return folder === '' || folder === '~' || folder === '*' || /^[a-z]:$/.test(folder) ||
    /^(\/users|\/home|[a-z]:\/users)\/[^/]+$/.test(folder) || folder === '/users' || folder === '/home' || /^[a-z]:\/users$/.test(folder);
}

/**
 * Why a request may only be allowed once, or null when a standing approval
 * ("for this chat", "in this vault") is reasonable. Applies to what the
 * standing approval would cover (`always`), not just this one request.
 */
export function standingApprovalRisk(permission: string | undefined, always: string[] | undefined): string | null {
  const scopes = (always ?? []).filter(Boolean);
  if (permission === 'bash') {
    if (scopes.some(scope => scope.trim() === '*')) return 'This would allow every command.';
    const program = scopes.map(commandProgram).find(name => RUNS_ANYTHING.has(name));
    if (program) return `“${program}” can run other programs or send data over the internet, so Marginalia asks each time.`;
    return null;
  }
  if (permission === 'external_directory' || permission === 'read' || permission === 'edit') {
    for (const scope of scopes) {
      const folder = normalizedFolder(scope);
      if (isWholeHomeOrDrive(folder)) return 'This would cover your whole home folder or drive, so Marginalia asks each time.';
      if (KEY_FOLDERS.some(key => ('/' + folder + '/').includes('/' + key + '/'))) return 'This folder holds sign-in keys for other apps, so Marginalia asks each time.';
    }
  }
  return null;
}

export interface StandingApproval {
  permission: string;
  patterns: string[];
  /** Earlier unscoped entries remain visible but inactive until approved again. */
  scope?: 'vault' | 'project' | 'legacy';
  project?: string;
}

/** Longer than this, a rule is a pasted input, not a command or path pattern. */
const MAX_STANDING_SCOPE_LENGTH = 1000;

/**
 * Whether a rule can match a later request. A tool's whole input saved as a
 * rule (JSON, often a full movie or report spec) never repeats exactly, so
 * saving it only grows data.json and the Settings list.
 */
export function isReusableScope(scope: string): boolean {
  const trimmed = scope.trim();
  return trimmed.length > 0 && trimmed.length <= MAX_STANDING_SCOPE_LENGTH && !/^[[{]/.test(trimmed);
}

/** Saved approvals plus this one's new, reusable rules; the same list when there are none. */
export function addStandingApproval(saved: StandingApproval[], permission: string, patterns: string[], scope: 'vault' | 'project' = 'vault', project?: string): StandingApproval[] {
  if (scope === 'project' && !project) return saved;
  const fresh = [...new Set(patterns.filter(isReusableScope))]
    .filter(pattern => !saved.some(grant => grant.permission === permission && grant.scope === scope && grant.project === project && grant.patterns.includes(pattern)));
  return fresh.length ? [...saved, { permission, patterns: fresh, scope, ...(project ? { project } : {}) }] : saved;
}

export function standingApprovalCovers(saved: StandingApproval[], permission: string, patterns: string[], project?: string | null): boolean {
  return patterns.length > 0 && patterns.every(pattern => saved.some(grant =>
    grant.permission === permission && grant.patterns.includes(pattern) && !standingApprovalRisk(grant.permission, grant.patterns) &&
    (grant.scope === 'vault' || (grant.scope === 'project' && !!project && grant.project === project))));
}

/** Saved approvals without rules that can never match, duplicates or malformed entries, in their saved order. */
export function cleanStandingApprovals(saved: unknown): StandingApproval[] {
  if (!Array.isArray(saved)) return [];
  return saved.reduce<StandingApproval[]>((kept, grant) => {
    const { permission, patterns, scope, project } = (grant ?? {}) as Partial<StandingApproval>;
    if (typeof permission !== 'string' || !permission || !Array.isArray(patterns)) return kept;
    const safe = [...new Set(patterns.filter((p): p is string => typeof p === 'string' && isReusableScope(p)))];
    if (!safe.length) return kept;
    // The old data has no scope. It is preserved for review, not silently carried into the new policy.
    if (scope !== 'vault' && scope !== 'project') {
      const fresh = safe.filter(pattern => !kept.some(prior => prior.scope === 'legacy' && prior.permission === permission && prior.patterns.includes(pattern)));
      return fresh.length ? [...kept, { permission, patterns: fresh, scope: 'legacy' }] : kept;
    }
    if (scope === 'project' && (!project || typeof project !== 'string')) return kept;
    return addStandingApproval(kept, permission, safe, scope, project);
  }, []);
}

/**
 * A request whose command or path names Obsidian's settings folder or the
 * agent forum. Agent tools are refused there outright (protectedPaths.ts); a
 * shell command can still reach them, so the person sees why it matters and
 * answers this one alone: only once, never in a batch or saved.
 */
export function protectedTargetRisk(patterns: string[] | undefined): string | null {
  const text = (patterns ?? []).join('\n').replace(/\\/g, '/').toLowerCase();
  if (/(^|[\s"'/=])\.obsidian(\/|[\s"']|$)/.test(text)) {
    return "This touches Obsidian's settings folder, where files can run as code and Marginalia keeps its access rules and provider keys. Allow it only if you asked for exactly this.";
  }
  if (text.includes('agent forum.sqlite')) {
    return "This touches the agent forum's file directly. Agents normally write it only through the forum tools, which record who wrote each post.";
  }
  return null;
}
