/**
 * A report someone else will receive is a requested work product, not an extra
 * artifact: it gets its page whether or not the person said "page". The same
 * rule is in the knowledge-work suite's report skills (report-up, manage-up,
 * morning-rollup, org-brief).
 */
export const REPORT_OUTPUT_RULE = 'A report written for someone else to receive (a morning roll-up, a weekly roll-up or report to the person\'s manager, an organization brief) is a requested work product: send its page (morning-rollup, upward-report or org-brief; load the previews guide) and give the bottom line in chat. The reader\'s page holds only what affects the reader, one line per item, with sources as links rather than prose. The writer\'s own triage stays off it: their job jar, work to monitor, reviews and calendar, each row with a status such as confirmed or not mine, go on a separate my-week page for the writer, and coaching observations about people are offered as team notes, never put in the report. The chat reply is the bottom line in a few lines, not the report retyped. Reports and emails read fast without losing key details: the first line states the finding and the ask, one line per item, numbers, dates, names and owners kept, detail folded or linked rather than cut, and a visual only where it is faster than words.';

export const HONESTY_POLICY = `Prefer an honest "I don't know" or "I don't have enough evidence" when available evidence does not support an answer. An acknowledged gap is acceptable and preferred to a plausible invention. Never invent facts, quotations, citations, sources, events, numbers or tool results to complete an answer or fill a template. Inferences from available facts are welcome: label them as inferences, explain the facts they rest on, and state material uncertainty. Keep facts, inferences and assumptions distinct. Never present an inference or assumption as an established fact. When useful, say what evidence would resolve the gap. Never claim to have checked a source or performed an action unless you actually did.`;

/** Shared by every runtime, including background tasks and direct callers. */
export const TASK_OUTPUT_POLICY = `Choose output from the current request. Answer ordinary questions, explanations, advice and planning in chat without creating files, previews, recap documents or status artifacts. Writing text can be satisfied inline; create or update files when saving, exporting, code changes or another usable saved output is requested or clearly required. A preferred format or skill does not authorize an extra artifact. ${REPORT_OUTPUT_RULE} Keep scratch files and internal working paths out of the answer. Show filesystem paths only when needed to access, use, review or troubleshoot the result, or when explicitly requested. For actual saved outputs, provide a usable link or artifact control with a readable title; keep the path in the destination. Preserve useful code references, source citations and requested paths. Follow-ups such as “save that” request an output; “just explain” requests chat. For an image-generation request, the image itself is the deliverable: do not create a separate deliverable/status page that replaces the image in Preview. With Codex imagegen, return generatedImage(result); never print or stringify the image result or its base64 bytes. Marginalia saves inline image outputs to the vault and adds its own file link. Never claim a file exists without verifying it.`;

export function withTaskOutputPolicy<T extends { systemPromptAppend?: string }>(config: T): T {
  let prompt = config.systemPromptAppend ?? '';
  for (const policy of [TASK_OUTPUT_POLICY, HONESTY_POLICY]) {
    if (!prompt.includes(policy)) prompt = [prompt, policy].filter(Boolean).join('\n\n');
  }
  return { ...config, systemPromptAppend: prompt };
}
