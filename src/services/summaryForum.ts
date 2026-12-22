import path from 'path';
import { FORUM_FILE, forumConversationKey, forumPost, forumRead, forumUpdate, type PostKind, type Provenance } from '../agent/workForum';
import { redactSecrets } from './errorLog';
import { t, tn } from '../i18n/t';
export interface SummaryMetrics { documentCount: number; largestDocumentChars: number; chunkCount: number }
export interface SummaryThresholds { documentCount: number; documentChars: number; chunkCount: number }
export interface SummaryCoordinationPlan extends SummaryMetrics { mode: 'direct' | 'forum'; reasons: string[]; thresholds: SummaryThresholds }
export const DEFAULT_SUMMARY_THRESHOLDS: Readonly<SummaryThresholds> = Object.freeze({ documentCount: 12, documentChars: 48000, chunkCount: 16 });
/** Scheduling choices, not accuracy or confidence scores. */
export function planSummaryCoordination(metrics: SummaryMetrics, overrides: Partial<SummaryThresholds> = {}): SummaryCoordinationPlan {
 const thresholds = { ...DEFAULT_SUMMARY_THRESHOLDS, ...overrides };
 for (const value of [...Object.values(metrics as unknown as Record<string, number>), ...Object.values(thresholds as Record<string, number>)]) if (!Number.isSafeInteger(value) || value < 0) throw new Error(t('Summary counts and thresholds must be nonnegative safe integers.'));
 const reasons: string[] = [];
 if (metrics.documentCount > thresholds.documentCount) reasons.push(`${metrics.documentCount} documents exceed the ${thresholds.documentCount}-document threshold.`);
 if (metrics.largestDocumentChars > thresholds.documentChars) reasons.push(t("Largest document ({0} characters) exceeds the {1}-character threshold.", metrics.largestDocumentChars, thresholds.documentChars));
 if (metrics.chunkCount > thresholds.chunkCount) reasons.push(`${metrics.chunkCount} sections exceed the ${thresholds.chunkCount}-section threshold.`);
 return { ...metrics, thresholds, reasons, mode: reasons.length ? 'forum' : 'direct' };
}
function bounded(body: string): string {
 const clean = redactSecrets(body).trim() || t('(No substantive output returned.)');
 return clean.length > 18000 ? `${clean.slice(0, 18000)}\n[Forum excerpt truncated; consult run checkpoint for full output.]` : clean;
}
/** A short plain title: the first line, trimmed. */
function headline(text: string, max = 80): string {
 const first = text.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? '';
 return first.length > max ? `${first.slice(0, max - 1).trimEnd()}…` : first || t('(no text)');
}
/**
 * Host-written real task/result/review threads. Recorded output is not verification. Errors propagate.
 * Every post has a plain title; the host is the origin and the configured model is recorded with it.
 */
export class SummaryForum {
 readonly events: { id: string; kind: PostKind }[] = [];
 private constructor(readonly file: string, readonly topic: string, readonly planPost: string, private readonly provenance: Provenance) {}
 /**
  * conversation: the Marginalia conversation that started the summary, so its forum topic opens from that conversation.
  * question names the topic; a run started before readable names keeps its old topic so a resume stays in one place.
  */
 static async open(vault: string, runId: string, plan: SummaryCoordinationPlan, conversation?: string, details: { question?: string; model?: string } = {}): Promise<SummaryForum> {
  const file = path.join(vault, FORUM_FILE);
  const provenance: Provenance = { origin: 'marginalia-host', model: details.model, conversation: conversation ? forumConversationKey(conversation) : undefined };
  const legacy = t("Document summary / {0}", runId);
  const hasLegacy = Boolean((await forumRead(file, { topic: legacy, limit: 1 })).topic);
  const topic = hasLegacy ? legacy : t("Summary: {0} (run {1})", headline(details.question ?? 'selected documents', 70), runId.slice(0, 8));
  const { post } = await forumPost(file, { topic, kind: 'note', author: 'summary-coordinator', title: t("Coordination plan: {0}", plan.mode === 'forum' ? t("source workers and two reviewers") : t("direct reading")), ...provenance, purpose: t('Source analysis, synthesis, reviews, and unresolved challenges.'), body: bounded(`Coordination plan:
${JSON.stringify(plan)}
Retain source references and visual coverage gaps. Results and reviews remain model outputs, not verified facts; forum source-check rules still apply.`) });
  return new SummaryForum(file, post.topic, post.id, provenance);
 }
 private async post(kind: PostKind | 'hypothesis' | 'judgment', author: string, title: string, body: string, refs: string[] = [], replyTo?: string, relation?: string): Promise<string> {
  const { post } = await forumPost(this.file, { topic: this.topic, kind, author, title: title.slice(0, 120), body: bounded(body), refs: [...new Set(refs)], replyTo, relation, ...this.provenance });
  this.events.push({ id: post.id, kind: post.kind });
  if (this.events.length > 200) this.events.splice(0, this.events.length - 200);
  return post.id;
 }
 async assign(author: string, title: string, body: string, refs: string[] = []): Promise<string> {
  const id = await this.post('task', 'summary-coordinator', t("Task for {0}: {1}", author, title), `Assigned to ${author}.
${body}`, refs, this.planPost);
  await forumUpdate(this.file, { item: id, action: 'claim', author, ...this.provenance }); return id;
 }
 async complete(taskId: string, author: string, title: string, body: string, refs: string[] = []): Promise<string> {
  const result = await this.post('result', author, title, body, refs, taskId);
  await forumUpdate(this.file, { item: taskId, action: 'done', author, note: t("Returned result {0}; recorded, not source-verified.", result), ...this.provenance }); return result;
 }
 async fail(taskId: string, author: string, title: string, error: unknown): Promise<void> {
  const message = bounded(error instanceof Error ? error.message : String(error));
  await this.post('handoff', author, t("Failed: {0}", title), t("Assignment failed: {0}", message), [], taskId);
  await forumUpdate(this.file, { item: taskId, action: 'block', author, note: message, ...this.provenance });
 }
 handoff(taskId: string, author: string, title: string, body: string, refs: string[] = []): Promise<string> { return this.post('handoff', author, t("Handoff: {0}", title), body, refs, taskId); }
 review(resultId: string, author: string, title: string, body: string, refs: string[] = []): Promise<string> { return this.post('review', author, title, body, refs, resultId); }
 async resolve(challengeId: string, author: string, body: string): Promise<void> {
  const response = await this.post('response', author, t("Response: {0}", headline(body, 100)), body, [], challengeId);
  await forumUpdate(this.file, { item: challengeId, action: 'resolve', author, note: t("Response {0}: {1}", response, bounded(body)), ...this.provenance });
 }
 challenge(resultId: string, author: string, body: string, refs: string[] = []): Promise<string> { return this.post('challenge', author, t("Concern: {0}", headline(body, 100)), body, refs, resultId); }
 /** Research loop: a question the first reading did not ask, branching from the plan, with what prompted it. */
 hypothesis(title: string, body: string, refs: string[]): Promise<string> { return this.post('hypothesis', 'discovery agent', t("Hypothesis: {0}", headline(title, 100)), body, refs, this.planPost, 'branches'); }
 /** Evidence found for or against a hypothesis, quotes already checked in their sources. */
 evidence(hypothesisId: string, relation: 'supports' | 'contradicts', title: string, body: string, refs: string[]): Promise<string> { return this.post('finding', 'investigator', title, body, refs, hypothesisId, relation); }
 /** The judge's verdict on a hypothesis and whether to keep investigating; a supported or refuted one is settled. */
 async judgment(hypothesisId: string, title: string, body: string, settle?: string): Promise<string> {
  const id = await this.post('judgment', 'judge', title, body, [], hypothesisId);
  if (settle) await forumUpdate(this.file, { item: hypothesisId, action: 'resolve', author: 'judge', note: `${settle} (judgment ${id})`, ...this.provenance });
  return id;
 }
 async finish(body: string, refs: string[] = []): Promise<string> {
  const open = await forumRead(this.file, { topic: this.topic, openItems: true, limit: 500 });
  const items = open.items as { id: string; kind: string; state: string }[];
  return this.post('result', 'summary-coordinator', tn(items.length, "Summary returned: {0} open item left", "Summary returned: {0} open items left", items.length, ''), `Forum: ${FORUM_FILE}; topic ${this.topic}. Recording synthesis does not verify claims.
Open forum items (first 500; not silently resolved): ${JSON.stringify(items.map(({ id, kind, state }) => ({ id, kind, state })))}

${body}`, refs, this.planPost);
 }
}
