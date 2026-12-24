import { t } from '../i18n/t';
/** A persistent task label: text changes, while its DOM and shimmer stay in place. */
export interface ActivityLine {
  button: HTMLButtonElement;
  icon: HTMLElement;
  label: HTMLElement;
  running: boolean;
  renderIcon: (container: HTMLElement, icon: string) => void;
}

export function createActivityLine(button: HTMLButtonElement, renderIcon: ActivityLine['renderIcon']): ActivityLine {
  button.textContent = '';
  const icon = document.createElement('span');
  icon.className = 'marginalia-chat-activity-icon';
  icon.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.className = 'marginalia-chat-activity-label';
  label.setAttribute('role', 'status');
  label.setAttribute('aria-live', 'polite');
  button.append(icon, label);
  const line = { button, icon, label, running: false, renderIcon };
  updateActivityLine(line, t('Activity'), 'sparkles', false);
  return line;
}

export function updateActivityLine(line: ActivityLine, label: string, icon: string, running: boolean): void {
  if (line.label.textContent !== label) line.label.textContent = label;
  if (line.icon.dataset.activityIcon !== icon) {
    line.renderIcon(line.icon, icon);
    line.icon.dataset.activityIcon = icon;
  }
  line.button.title = label;
  line.running = running;
  line.button.classList.toggle('is-running', running);
}

export interface ActivityStep { label: string; icon?: string; running: boolean; failed: boolean }

/**
 * What the always-visible line shows while a reply runs: the step running now, else
 * the latest step that finished (so the line keeps saying what the work is, such as
 * "Searching", while the model decides its next move), else nothing (the caller shows Thinking).
 */
export function currentActivity(steps: ActivityStep[]): { label: string; icon: string } | null {
  const running = steps.filter(step => step.running && step.label);
  const pick = running[running.length - 1] ?? [...steps].reverse().find(step => !step.failed && step.label);
  return pick ? { label: pick.label, icon: pick.icon || 'sparkles' } : null;
}

/** Icons identify the real task; waiting never invents work or cycles random labels. */
export function taskActivityIcon(toolName: string, args?: unknown): string {
  const obj = args && typeof args === 'object' ? args as Record<string, unknown> : {};
  let name = toolName.toLowerCase();
  if (/^(bash|shell|exec|exec_command)$/.test(name) && typeof obj.command === 'string') {
    const helper = /doc-tools\.cjs["']?\s+([\w-]+)/i.exec(obj.command);
    if (helper) name = helper[1].toLowerCase();
    else if (/^\s*rg\b/.test(obj.command)) name = 'search';
    else if (/\b(?:pytest|vitest|jest|npm (?:run )?test|node --test)\b/.test(obj.command)) name = 'test';
  }
  const rules: [RegExp, string][] = [
    [/(?:^|[_:-])make_movie$/, 'film'],
    [/(?:^|[_:-])make_evidence_explorer$/, 'scale'],
    [/send.*message|message.*send|reply.*parent/, 'message-circle'],
    [/mail.*(?:write|draft|compose)|eml-write/, 'mail-write'],
    [/mail.*reply/, 'mail-reply'], [/email|eml|msg|mail/, 'mail'],
    [/calendar.*(?:write|create)|schedule/, 'calendar-check'], [/calendar|(?:^|[_:-])ics(?:$|[_:-])/, 'calendar'],
    [/todo|plan/, 'list-checks'],
    [/contacts|vcf/, 'contacts'], [/task|delegate|agent/, 'delegate'],
    [/skill/, 'skill'], [/permission|approve/, 'permission'],
    [/translate|transliterat/, 'translate'], [/reconcil/, 'reconcile'],
    [/sensitivity|assumption/, 'sensitivity'], [/hypothes/, 'hypotheses'],
    [/citation/, 'citation'], [/freshness/, 'freshness'],
    [/verify|validat/, 'verify'], [/review|revision/, 'review'],
    [/compare|diff/, 'compare'], [/merge/, 'merge'], [/track.*change/, 'track-changes'],
    [/export|convert/, 'convert'], [/download/, 'download'], [/upload/, 'upload'],
    [/sync/, 'sync'], [/template/, 'template'], [/redact/, 'redact'],
    [/search|grep|glob|find|fetch|browse/, 'search'],
    [/chart|plot|describe_data|analy[sz]|python/, 'bar-chart-2'],
    [/csv.*(?:write|read)|table/, 'table'], [/xlsx.*write|spreadsheet.*write/, 'excel'],
    [/pptx.*write|presentation/, 'powerpoint'], [/report/, 'report'],
    [/write|edit|patch|save/, 'pencil'],
    [/read|extract|pdf|docx|page/, 'book-open'],
    [/test|check/, 'test'],
    [/bash|shell|exec|run/, 'terminal'],
  ];
  for (const [pattern, icon] of rules) if (pattern.test(name)) return icon;
  return 'wrench';
}
