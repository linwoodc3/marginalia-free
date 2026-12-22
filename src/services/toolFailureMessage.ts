import { t } from '../i18n/t';
/** Keep the full diagnostic available, with a useful explanation first. */
export function toolFailureMessage(tool: string, error: string): string {
  if (/specified a rule|permission.*denied|prevents you from using/i.test(error)) return t('This action was blocked by a permission rule. The agent should check the exact target and choose an allowed action. Your files were not changed by this blocked call.');
  if (/ripgrep|\brg\b/i.test(`${tool} ${error}`) && /command not found|not found|ENOENT|not recognized|spawn|EACCES/i.test(error)) return t('The file search tool is unavailable. The agent can continue with Marginalia’s bundled text search.');
  if (/cannot find (?:module|package)|ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND/i.test(error)) return t('A required package import could not be resolved from the script’s folder. Check the exact import and package location before retrying; a working npx command does not make that package available to the script.');
  if (/command timed out|command timeout|timed out|ETIMEDOUT/i.test(error)) return t('The command exceeded its time limit. Check the tool’s timeout units and whether the process is waiting for input. Marginalia host command timeouts use milliseconds: 20000 means 20 seconds.');
  if (/unknown encoder|encoder .*not found|requested output format .*not known|no such filter|error parsing filterchain|error parsing a filter description|error initializing.*filtergraph/i.test(error)) return t('This program does not support the requested encoder, format or filter. Inspect the capabilities of this exact executable before choosing another command; bundled FFmpeg builds can have fewer features.');
  if (/invalid data found when processing input|moov atom not found|unable to read file/i.test(error)) return t('The input could not be opened as the expected format. Check that the previous step finished and produced a valid, nonempty file before trying thumbnails or more conversions.');
  if (/(?:^|[_:/])(?:grep|search_text|search)(?:$|[_:/])/i.test(tool) && /regex parse error|invalid regular expression|regular expression.*(?:invalid|unterminated)|unterminated.*(?:group|class)|unclosed character class/i.test(error)) return t('The search expression could not be read. Try a literal text search or correct the expression.');
  return '';
}

/** rg's exit 1 is an empty result only for an isolated invocation with no diagnostic. */
export function isRipgrepNoMatch(command: string, error: string): boolean {
  if (!/^\s*(?:"[^"\n]*[\\/]rg"|'[^'\n]*[\\/]rg'|(?:[^\s;|&]*[\\/])?rg)\s+/.test(command)) return false;
  if (/[;|&\n]/.test(command)) return false;
  return /^(?:(?:Command|Process) (?:failed|exited)(?: with)? (?:exit )?code:? 1[.!]?|Exit code:? 1)\s*$/i.test(error.trim());
}
