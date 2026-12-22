/** Pulls ```marginalia-evidence {"path": ...}``` blocks out of a reply, as moviePreview.ts does for movies. */
export const EVIDENCE_FENCE = /```marginalia-evidence[^\n]*\n([\s\S]*?)```/g;

export function extractEvidenceFences(markdown: string): { stripped: string; paths: string[] } {
  const paths: string[] = [];
  const stripped = markdown.replace(EVIDENCE_FENCE, (_whole, body: string) => {
    try {
      const value = JSON.parse(body) as { path?: unknown };
      if (typeof value.path === 'string' && /\.html?$/i.test(value.path)) paths.push(value.path);
    } catch {
      const line = body.trim();
      if (/\.html?$/i.test(line)) paths.push(line);
    }
    return '';
  });
  return { stripped: paths.length ? stripped.replace(/\n{3,}/g, '\n\n').trim() : markdown, paths };
}

/**
 * ```marginalia-forum {"topic": "..."}``` (topic optional): the agent asks the
 * host to show this conversation's forum, or one topic of it. The host reads
 * the forum itself; the fence carries no rows, so it cannot misreport them.
 */
export const FORUM_FENCE = /```marginalia-forum[^\n]*\n([\s\S]*?)```/g;

export function extractForumFences(markdown: string): { stripped: string; items: { topic?: string }[] } {
  const items: { topic?: string }[] = [];
  const stripped = markdown.replace(FORUM_FENCE, (_whole, body: string) => {
    try {
      const value = JSON.parse(body.trim() || '{}') as { topic?: unknown };
      items.push(typeof value.topic === 'string' && value.topic.trim() ? { topic: value.topic.trim().slice(0, 200) } : {});
    } catch {
      items.push({});
    }
    return '';
  });
  return { stripped: items.length ? stripped.replace(/\n{3,}/g, '\n\n').trim() : markdown, items };
}
