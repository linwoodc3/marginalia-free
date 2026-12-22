/**
 * Permanent deletion of chats. Archive hides a chat; delete removes it from Marginalia for good:
 * its saved conversation and the engine log Marginalia kept for it. Pure helpers here; the view
 * does the store and file work.
 */

/** Engine logs in the sessions folder carry the engine's session id in their file name. */
export function sessionLogFiles(fileNames: string[], runtimeSessionId: string | null | undefined): string[] {
  const id = (runtimeSessionId ?? '').trim();
  // A short or empty id could match unrelated files; real engine ids are long.
  if (id.length < 8 || /[\\/]/.test(id)) return [];
  return fileNames.filter((name) => name.endsWith('.jsonl') && name.includes(id));
}

export interface ProjectDeletePlan {
  /** Chats that stay, moved out of the project. */
  keep: string[];
  /** Chats deleted for good. */
  remove: string[];
  /** Chats still answering: the project cannot be deleted until they finish or are stopped. */
  running: string[];
}

export function planProjectDelete(
  records: { marginaliaSessionId: string; project?: string | null }[],
  project: string,
  deleteChats: boolean,
  isRunning: (id: string) => boolean,
): ProjectDeletePlan {
  const ids = records.filter((r) => r.project === project).map((r) => r.marginaliaSessionId);
  const running = ids.filter(isRunning);
  return { running, keep: deleteChats ? [] : ids, remove: deleteChats ? ids : [] };
}
