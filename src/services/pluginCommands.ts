import type { PluginPromptCommand } from './agentCapabilityRegistry';
import { tokenizePluginCommand } from './managedPlugins';

import { t } from '../i18n/t';
/** Prompt substitution only: never execute Claude's !`shell` preprocessing. */
export function expandPluginPromptCommand(text: string, commands: PluginPromptCommand[]): string | null {
  const match = text.match(/^\/(\S+)(?:\s+([\s\S]*))?$/);
  if (!match) return null;
  const command = commands.find((item) => item.name === match[1]);
  if (!command) return null;
  const raw = (match[2] ?? '').trim();
  const args = tokenizePluginCommand(`/plugin ${raw}`).slice(1);
  const body = command.body.replace(/\$ARGUMENTS\b(?:\[(\d+)\])?|\$(\d+)\b/g,
    (_, index: string | undefined, position: string | undefined) => index !== undefined
      ? args[Number(index)] ?? '' : position !== undefined ? args[Number(position) - 1] ?? '' : raw);
  return `Use the installed plugin command ${command.name}:

${body}

User arguments: ${raw}`;
}
