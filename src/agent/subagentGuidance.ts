import type { PermissionProfile } from './types';

/**
 * OpenCode's own `task` tool (subagent delegation) is available whenever
 * it's not excluded from the current agent's tool list — Marginalia does
 * not restrict tools itself (see openCodeRuntime.ts), so it's on by
 * default. Every tool call already renders as a card in the chat via the
 * generic toolStarted/toolCompleted pipeline (formatToolStep labels a
 * `task` call "Subagent: <description>") — the model just needs telling
 * it's there and worth reaching for, not a new UI mechanism.
 */
export function buildSubagentGuidance(profile: PermissionProfile): string {
  const base =
    'If the `task` tool is available and the request splits into genuinely independent pieces of the same overall ' +
    'job (e.g. researching three unrelated topics, or checking several files for the same kind of issue), use it to ' +
    'delegate each piece to its own subagent rather than doing them one at a time yourself. Each delegated task shows ' +
    'up as its own card in the chat as it runs, so the user can see it in progress and read its result — you do not ' +
    'need to narrate that separately. Start each helper\'s description with what it will do, such as "Find sources on…", "Check the totals in…" or "Draft the summary of…": the chat names the helper by its role from those words. Do not use it for a single, already-sequential task just to appear to parallelize. ' +
    'For research with helpers (a debate, checking claims, or looking for something new), load the forum guide first and follow its discovery steps. ' +
    'Helpers run with this chat\'s access, so they can use the same tools you can, including posting to the agent forum. ' +
    'When a helper needs something this access level must ask about, its request appears in the chat for the person to ' +
    'approve. Tell each helper: if a tool it needs is missing or refused, do not work around it; finish what it can and end ' +
    'its result with a line starting "Access needed:" that names what and why. Pass every such line on to the person in ' +
    'plain words, all together, with what each would unlock.';

  if (profile === 'fullComputer') return base;

  // Same external_directory:'deny' wall that made skillIndexForPrompt inline
  // skill content instead of a path for these two profiles applies to a
  // delegated subagent too — it runs through the same OpenCode process/
  // config. Telling a subagent to "go read {skill path}" fails the exact
  // same way the main agent's own read did, so the fix is the same: put
  // the content in the subagent's prompt, not a path to it.
  return (
    `${base}\n\nThe current permission profile cannot read files outside the vault, and a skill's real file lives ` +
    "outside it. If a subagent needs a skill's guidance, copy the relevant instructions from this prompt's own " +
    "skill section directly into that subagent's prompt text — do not tell the subagent to read the skill's file " +
    'path itself, that read will fail under this permission profile exactly like it would for you.'
  );
}
