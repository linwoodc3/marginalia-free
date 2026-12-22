import type { Forum, Item } from './forum';
import { researchLineage } from './config';
export function researchReport(forum: Forum, id: string): string {
    const t = forum.thread(id), all = forum.items(id);
    const current = new Set(all.filter(i => i.previous).map(i => i.previous));
    const sections = [`# ${t.question}`, `Project: ${t.project}\nWorkflow: ${t.status}\nStopping outcome: ${t.outcome}\nEpistemic assessment: ${t.epistemic}\n${t.stopReason}`, `Agent-generated findings. Human approval is separate from model verification. Quote grounding confirms passage fidelity, not source truth. ${t.families.length} research model(s); models in the same family do not provide cross-family verification.`];
    sections.push(`Research models: ${t.families.map(f => `${f.family}: ${f.providerId}/${f.model} (family: ${f.lineage || researchLineage(f.providerId, f.model)})`).join('; ')}\nPermitted external research tools: ${(t.limits.researchTools ?? []).join(', ') || 'none'}. Connector passages submitted by agents are snapshots, not independent verification of remote source content.`);
    const show = (i: Item) => `## ${i.kind}: ${i.author} — ${i.status}\n${i.text}\n\nRecord: ${i.id}\nCreated: ${i.created}\nEvidence/related records: ${i.refs.join(', ') || 'none'}\n${Object.entries(i.data).filter(([k]) => !['submissionDigest', 'content'].includes(k)).map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`).join('\n')}`;
    for (const family of t.families) {
        const r = all.filter(i => i.kind === 'report' && i.author === family.family && ['research', 'revise'].includes(i.phase)).slice(-1)[0];
        if (r)
            sections.push(show(r));
        else
            sections.push(`## ${family.family}\nNo completed findings available.`);
    }
    for (const title of ['claim', 'hypothesis', 'discovery', 'challenge', 'gap', 'branch', 'evidence', 'source'] as const) {
        const items = all.filter(i => i.kind === title && !current.has(i.id));
        if (items.length)
            sections.push(`# ${title}\n${items.map(show).join('\n\n')}`);
    }
    sections.push('# Reproducibility and reopening\nThe JSON research record contains immutable source snapshots, original submissions, fixed objections, responses, judgments, model prompts, tool activity, invocation errors, events and checkpoints. Proposed branches do not run automatically. Additional research requires a new human-authorized investigation and meaningful evidence or a test that could change the conclusion.');
    return sections.join('\n\n');
}
