import { toText } from '../services/toText';
import { BASES, SUPPORT_STATUSES } from '../agent/sourceCheck';
import { Forum, textInput, digest, type Access, type Item, type Kind } from './forum';
const writes: Record<string, Kind> = { post_evidence: 'evidence', post_claim: 'claim', propose_hypothesis: 'hypothesis', raise_challenge: 'challenge', respond_to_challenge: 'response', verify_response: 'judgment', revise_claim: 'claim', record_discovery: 'discovery', propose_research_branch: 'branch', submit_report: 'report', request_additional_context: 'gap', reopen_challenge: 'challenge' };
const roles: Record<string, Kind[]> = { research: ['evidence', 'claim', 'hypothesis', 'discovery', 'branch', 'gap', 'report'], challenge: ['evidence', 'challenge', 'gap', 'report'], respond: ['evidence', 'response', 'claim', 'hypothesis', 'discovery', 'gap', 'report'], verify: ['evidence', 'judgment', 'gap', 'report'], revise: ['evidence', 'claim', 'hypothesis', 'discovery', 'branch', 'gap', 'report'] };
export const CHANGE_TYPES = ['minor clarification', 'material correction', 'new evidence', 'new hypothesis', 'new relationship', 'contradiction', 'thesis reversal', 'changed assumptions', 'new research direction', 'unresolved gap', 'no material change'];
const readNames = ['get_research_state', 'retrieve_relevant_memory', 'search_forum', 'inspect_source', 'inspect_record', 'get_open_challenges', 'get_claim_history', 'get_research_changes', 'checkpoint_research'];
export const TOOL_NAMES = [...readNames, ...Object.keys(writes), 'register_external_source'];
function dataSchema(name: string): Record<string, unknown> {
    const requirements: Record<string, string[]> = { post_evidence: ['source', 'quote', 'observation'], post_claim: ['epistemic', 'assumptions', 'limitations'], propose_hypothesis: ['falsifier', 'test', 'alternatives', 'assumptions', 'limitations'], raise_challenge: ['target', 'criteria', 'severity', 'objectionType', 'actionable', 'investigation'], respond_to_challenge: ['challenge', 'decision', 'justification'], verify_response: ['target', 'decision', 'justification'], revise_claim: ['change', 'rationale', 'assumptions', 'limitations'], record_discovery: ['method', 'alternatives', 'assumptions', 'limitations', 'novelty', 'significance', 'contradictingEvidence', 'epistemic'], propose_research_branch: ['question', 'discovery', 'expectedValue', 'effort'], submit_report: ['epistemic', 'limitations', 'change', 'rationale'], request_additional_context: ['actionable', 'investigation', 'expectedValue'], reopen_challenge: ['original', 'justification'] };
    const properties: Record<string, unknown> = {};
    for (const key of requirements[name] ?? [])
        properties[key] = key === 'actionable' ? { type: 'boolean' } : key === 'contradictingEvidence' ? { type: 'array', items: { type: 'string' }, maxItems: 100 } : { type: 'string', minLength: 1, maxLength: 12000 };
    if (name === 'submit_report' || name === 'revise_claim') properties.change = { type: 'string', enum: CHANGE_TYPES };
    properties.computation = { type: 'object', properties: { code: { type: 'string' }, inputs: { type: 'string' }, inputFiles: { type: 'array', items: { type: 'string' } }, parameters: { type: 'string' }, results: { type: 'string' }, limitations: { type: 'string' } } };
    properties.thesis = { type: 'string' };
    return { type: 'object', required: requirements[name] ?? [], properties };
}
export const TOOL_DEFINITIONS = TOOL_NAMES.map(name => ({ name, description: descriptions(name), inputSchema: name === 'register_external_source' ? { type: 'object', additionalProperties: false, required: ['key', 'title', 'content', 'url', 'query', 'tool'], properties: Object.fromEntries(['key', 'title', 'content', 'url', 'query', 'tool'].map(k => [k, { type: 'string', minLength: 1, maxLength: k === 'content' ? 64000 : k === 'query' ? 4000 : k === 'url' ? 2000 : k === 'title' ? 1000 : k === 'key' ? 120 : 200 }])) } : writes[name] ? { type: 'object', additionalProperties: false, required: ['key', 'text', 'data', 'refs'], properties: { key: { type: 'string', minLength: 1, maxLength: 120 }, text: { type: 'string', minLength: 1, maxLength: 24000 }, data: dataSchema(name), refs: { type: 'array', items: { type: 'string' }, maxItems: 100 }, previous: { type: 'string' } } } : { type: 'object', additionalProperties: false, properties: { query: { type: 'string', maxLength: 1000 }, id: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 50 }, offset: { type: 'integer', minimum: 0 }, chars: { type: 'integer', minimum: 100, maximum: 32000 } } } }));
function descriptions(name: string): string {
    const specific: Record<string, string> = { register_external_source: 'Save an immutable passage returned by an authorized research connector. Supply key, title, content (exact retrieved text), url (URL or document ID), query (exact query), tool (authorized external MCP tool name). This is agent-submitted material, not independent verification. Search snippets must be identified as snippets. Use the returned source ID in post_evidence.', post_evidence: 'Quote an immutable source. data: source (source ID), quote, observation. refs must include source. Grounding is checked.', post_claim: 'Interpret evidence. refs: evidence IDs. data: basis (evidence: inspected sources; inference: conclusion from linked evidence; model_knowledge: unverified parametric training recall; assumption: provisional premise, not user approval), epistemic (OBSERVATION/INFERENCE/UNVERIFIED), support_status (agent assessment, not verification), rationale, assumptions, limitations; assumption additionally requires sensitivity.', propose_hypothesis: 'An unverified explanation. data: falsifier, test, alternatives, assumptions, limitations. refs: evidence.', raise_challenge: 'Specific material defect. refs include target claim. data: target, criteria (fixed resolution standard), severity (material/critical), objectionType, actionable (boolean), investigation (what further work could resolve it).', respond_to_challenge: 'Author response. data: challenge ID, decision (concede/reject/investigate), justification. refs include challenge and evidence/claim revisions.', verify_response: 'Independent review. data: target (challenge, claim, report or discovery/hypothesis ID), decision (RESOLVED/CONCEDED/INVALID/CONTESTED/UNRESOLVED or VERIFIED_FINDING/TESTED_FINDING/UNVERIFIED, or CORRECT/INCORRECT/PARTIALLY_SUPPORTED/INDETERMINATE for claims/reports), justification. refs: target, response, primary evidence. A verdict without substantive justification is rejected.', revise_claim: 'Append an author-owned claim version with previous ID. data: change (minor clarification/material correction/new evidence/new hypothesis/new relationship/contradiction/thesis reversal/changed assumptions/new research direction/unresolved gap/no material change), rationale, assumptions, limitations.', record_discovery: 'Qualified discovery. data: method, alternatives, assumptions, limitations, novelty, significance, contradictingEvidence (IDs), epistemic (OBSERVATION/INFERENCE/HYPOTHESIS/TESTED_FINDING). No self-verification. Quantitative tests additionally need computation {code,inputs,parameters,results,limitations}.', propose_research_branch: 'Propose only; never start a branch automatically. data: question, discovery ID, expectedValue, effort. refs include triggering discovery and evidence.', submit_report: 'Final findings for this task, including honest disagreement/gaps. refs: relevant ledger IDs. data: epistemic (SUPPORTED/PARTIALLY_SUPPORTED/CONTESTED/INSUFFICIENT_EVIDENCE/UNKNOWN), limitations, change (choose one exact value from the schema enum; use no material change when no new finding was established), rationale. Every task must submit a report.', inspect_record: 'Expand any visible ledger record as paginated JSON using id, offset and chars. Reassemble pages to read long reports, claims and metadata.', inspect_source: 'Expand a source or evidence by ID. Offset and chars bound text; source originals are authoritative.', get_research_changes: 'Visible record history; sealed peers and their events are excluded.', request_additional_context: 'Persist a consequential missing source or investigation path. data: actionable boolean, investigation, expectedValue; no permission expansion.' };
    return specific[name] ?? `${name}: bounded, phase-filtered forum memory. query searches text; id selects a record; limit and chars bound results. Original records remain available through inspect_source.`;
}
function record(v: unknown): Record<string, unknown> { if (!v || typeof v !== 'object' || Array.isArray(v))
    throw new Error('Expected object arguments'); return v as Record<string, unknown>; }
function required(d: Record<string, unknown>, keys: string[]): void { for (const key of keys)
    textInput(d[key], key, 12000); }
export function bounded<T>(items: T[], chars: number): {
    records: T[];
    truncated: boolean;
    omitted: number;
} { const out: T[] = []; let n = 0; for (const i of items) {
    const size = JSON.stringify(i).length;
    if (n + size > chars)
        break;
    out.push(i);
    n += size;
} return { records: out, truncated: out.length < items.length, omitted: items.length - out.length }; }
export class ForumTools {
    constructor(private forum: Forum, readonly access: Access) { }
    private registerSource(a: Record<string, unknown>): Item {
        const allowed = ['key', 'title', 'content', 'url', 'query', 'tool'];
        if (Object.keys(a).some(k => !allowed.includes(k))) throw new Error('Unknown external source arguments');
        const task = this.forum.task(this.access.task), t = this.forum.thread(this.access.thread);
        this.forum.visible(this.access); // Validate the bound task identity before accepting content.
        if (task.status !== 'running' || t.status !== 'running') throw new Error('Task capability has expired');
        const tool = textInput(a.tool, 'Research tool', 200);
        if (!t.limits.researchTools?.includes(tool)) throw new Error('External source tool was not authorized for this investigation');
        const key = textInput(a.key, 'Idempotency key', 120), title = textInput(a.title, 'Source title', 1000);
        const content = textInput(a.content, 'Retrieved content', 64000), url = textInput(a.url, 'Source URL or document ID', 2000);
        const query = textInput(a.query, 'Exact research query', 4000);
        const raw = JSON.stringify({ title, content, url, query, tool });
        const prior = this.forum.rows('SELECT item FROM submissions WHERE task=? AND key=?', [task.id, key])[0];
        if (prior) {
            const item = this.forum.items(t.id).find(i => i.id === prior.item)!;
            if (item.data.submissionDigest !== digest(raw)) throw new Error('Idempotency key reused with different content');
            return item;
        }
        const sources = this.forum.items(t.id).filter(i => i.kind === 'source');
        if (sources.length >= 200 || sources.reduce((n, i) => n + toText(i.data.content ?? '').length, 0) + content.length > 20000000) throw new Error('Research source budget exhausted');
        return this.forum.add(t.id, 'source', title, {
            content, hash: digest(content), url, query, tool, retrievedAt: new Date().toISOString(),
            extraction: 'Agent-submitted connector passage; not independently verified against the remote source.',
            provenance: 'agent-submitted', submissionDigest: digest(raw),
        }, [], this.access.family, task.id, null, key);
    }
    call(name: string, input: unknown): unknown {
        if (!TOOL_NAMES.includes(name))
            throw new Error('Unauthorized research tool');
        const a = record(input);
        if (name === 'register_external_source') return this.registerSource(a);
        const allowed = writes[name] ? ['key', 'text', 'data', 'refs', 'previous'] : ['query', 'id', 'limit', 'offset', 'chars'];
        if (Object.keys(a).some(k => !allowed.includes(k)))
            throw new Error('Unknown arguments; task identity and permissions cannot be supplied by the agent');
        const task = this.forum.task(this.access.task);
        if (task.status !== 'running')
            throw new Error('Task capability has expired');
        const t = this.forum.thread(this.access.thread);
        if (t.status !== 'running')
            throw new Error('Research is not active');
        const visible = this.forum.visible(this.access);
        const get = (id: unknown): Item => { const i = visible.find(i => i.id === id); if (!i)
            throw new Error('Record not visible in this task'); return i; };
        const kind = writes[name];
        if (kind) {
            if (!roles[this.access.phase].includes(kind))
                throw new Error('Tool is not allowed in this phase');
            const key = textInput(a.key, 'Idempotency key', 120), text = textInput(a.text, 'Submission', t.limits.outputChars), d = JSON.parse(JSON.stringify(record(a.data))) as Record<string, unknown>;
            if (!Array.isArray(a.refs) || a.refs.length > 100 || !a.refs.every(r => typeof r === 'string'))
                throw new Error('refs must be a bounded array of record IDs');
            const refs = a.refs;
            refs.forEach(get);
            const previous = a.previous === undefined ? null : textInput(a.previous, 'previous', 100);
            if (previous)
                get(previous);
            const raw = JSON.stringify({ kind, text, d, refs, previous });
            const prior = this.forum.rows('SELECT item FROM submissions WHERE task=? AND key=?', [task.id, key])[0];
            if (prior) {
                const i = get(prior.item);
                if (i.data.submissionDigest !== digest(raw))
                    throw new Error('Idempotency key reused with different content');
                return i;
            }
            if (name === 'reopen_challenge') {
                required(d, ['original', 'justification']);
                const original = get(d.original);
                if (original.kind !== 'challenge' || !['RESOLVED', 'CONCEDED', 'INVALID'].includes(original.status))
                    throw new Error('Only a closed challenge can reopen.');
                const newEvidence = refs.filter(id => get(id).kind === 'evidence' && !original.refs.includes(id) && get(id).round > original.round);
                if (!newEvidence.length)
                    throw new Error('Reopening requires linked material new primary evidence. A verification defect may be raised as a new explicit challenge.');
                d.target = original.data.target;
                d.criteria = original.data.criteria;
                d.objectionType = original.data.objectionType;
                d.severity = original.data.severity;
                d.actionable = true;
                d.investigation = d.justification;
                d.reopens = original.id;
                if (!refs.includes(original.id) || !refs.includes(String(d.target)))
                    throw new Error('Link the original objection and target when reopening.');
            }
            if (kind === 'evidence') {
                required(d, ['source', 'quote', 'observation']);
                const source = get(d.source);
                if (source.kind !== 'source' || !refs.includes(source.id))
                    throw new Error('Evidence must refer to an authorized primary source');
                if (!String(source.data.content).includes(String(d.quote)))
                    throw new Error('Quoted passage does not occur in immutable source');
                const duplicate = visible.find(i => i.kind === 'evidence' && i.data.source === source.id && i.data.quote === d.quote);
                if (duplicate)
                    return duplicate;
                if (d.testOf !== undefined) {
                    const tested = get(d.testOf);
                    if (!['hypothesis', 'discovery'].includes(tested.kind))
                        throw new Error('testOf must identify a testable finding');
                }
                d.sourceHash = source.data.hash;
                d.independenceKey = digest(JSON.stringify([source.data.hash, d.quote]));
            }
            if (kind === 'claim' || kind === 'hypothesis' || kind === 'discovery') {
                if (refs.some(r => !['evidence', 'hypothesis', 'claim', 'discovery', 'judgment', 'response', 'challenge'].includes(get(r).kind)))
                    throw new Error('Interpretations must link evidence or related reasoning');
                required(d, ['assumptions', 'limitations']);
                if (kind === 'claim') {
                    // Old records keep their explicit observation/inference classification; unknowns remain unknown.
                    d.basis ??= d.epistemic === 'OBSERVATION' ? 'evidence' : d.epistemic === 'INFERENCE' ? 'inference' : undefined;
                    if (d.basis !== undefined && !(BASES as readonly unknown[]).includes(d.basis)) throw new Error('Invalid claim basis');
                    if (d.support_status !== undefined && !(SUPPORT_STATUSES as readonly unknown[]).includes(d.support_status)) throw new Error('Invalid claim support assessment');
                    if (['model_knowledge', 'general_knowledge', 'assumption'].includes(String(d.basis))) {
                        if (d.epistemic !== 'UNVERIFIED' || ['directly_supported', 'supported_by_inference'].includes(String(d.support_status))) throw new Error('Model knowledge and assumptions must remain unverified');
                    }
                    if (d.basis === 'assumption') required(d, ['rationale', 'sensitivity']);
                    if (d.basis === 'inference' && d.support_status === 'directly_supported') throw new Error('Inference is not direct evidence');
                    d.support_status ??= 'unverified';
                }
                if (kind === 'hypothesis')
                    required(d, ['falsifier', 'test', 'alternatives']);
                if (kind === 'claim' && d.epistemic !== undefined && !['OBSERVATION', 'INFERENCE', 'UNVERIFIED'].includes(toText(d.epistemic)))
                    throw new Error('Invalid claim epistemic status');
                if (name === 'revise_claim') {
                    if (!previous)
                        throw new Error('A revision must preserve its original claim');
                    required(d, ['change', 'rationale']);
                    if (!CHANGE_TYPES.includes(String(d.change)))
                        throw new Error('Invalid development classification');
                    if (get(previous).author !== this.access.family)
                        throw new Error('Only the author may revise this claim');
                }
                if (kind === 'discovery') {
                    required(d, ['method', 'alternatives', 'novelty', 'significance']);
                    if (!Array.isArray(d.contradictingEvidence))
                        throw new Error('Declare contradictingEvidence as IDs, including an empty array when none is known');
                    (d.contradictingEvidence as unknown[]).forEach(get);
                    if (!['OBSERVATION', 'INFERENCE', 'HYPOTHESIS', 'TESTED_FINDING'].includes(String(d.epistemic)))
                        throw new Error('A model cannot declare its own discovery verified');
                    if (d.epistemic === 'TESTED_FINDING') {
                        const c = record(d.computation);
                        required(c, ['code', 'inputs', 'parameters', 'results', 'limitations']);
                        if (!Array.isArray(c.inputFiles) || !c.inputFiles.every(p => typeof p === 'string'))
                            throw new Error('Tested findings require the exact run_python inputFiles list.');
                        // Code alone is not evidence that a computation ran. The controller records runtime tool execution.
                        if (!t.limits.python)
                            throw new Error('Quantitative tested findings require authorized Python execution');
                    }
                }
                if (d.epistemic === 'VERIFIED_FINDING')
                    throw new Error('Independent verification is required');
            }
            if (kind === 'challenge') {
                required(d, ['target', 'criteria', 'objectionType', 'investigation']);
                const target = get(d.target);
                if (!['claim', 'hypothesis', 'discovery'].includes(target.kind) || !refs.includes(target.id))
                    throw new Error('Challenge must link the original claim or hypothesis');
                if (target.author === this.access.family)
                    throw new Error('Challengers must be a different family');
                const report = get(task.target);
                if (report.author !== target.author)
                    throw new Error('Challenge target is outside the assigned report');
                if (!['material', 'critical'].includes(String(d.severity)) || typeof d.actionable !== 'boolean')
                    throw new Error('Declare material severity and actionable status');
                const related = visible.filter(i => i.kind === 'challenge' && i.data.target === d.target && i.text.trim().toLowerCase() === text.toLowerCase());
                d.related = related.map(i => i.id); // Preserve each independent submission; exact overlap is grouped after sealing.
            }
            if (kind === 'response') {
                required(d, ['challenge', 'decision', 'justification']);
                const challenge = get(d.challenge);
                const target = get(challenge.data.target);
                if (challenge.kind !== 'challenge' || target.author !== this.access.family || !refs.includes(challenge.id))
                    throw new Error('Respond only to challenges of your own findings');
                if (!['concede', 'reject', 'investigate'].includes(String(d.decision)))
                    throw new Error('Invalid response decision');
                if (String(d.justification).length < 40)
                    throw new Error('Concession and rejection require substantive justification');
            }
            if (kind === 'judgment') {
                required(d, ['target', 'decision', 'justification']);
                const target = get(d.target);
                if (!['challenge', 'discovery', 'hypothesis', 'claim', 'report'].includes(target.kind) || !refs.includes(target.id))
                    throw new Error('Judgment must link its target');
                const subject = target.kind === 'challenge' ? get(target.data.target) : target;
                if (subject.author === this.access.family)
                    throw new Error('A researcher cannot judge its own finding');
                const report = get(task.target);
                if (report.author !== subject.author)
                    throw new Error('Judgment is outside the assigned report');
                if (String(d.justification).length < 60)
                    throw new Error('A verdict requires reasons tied to the fixed objection or test');
                const decisions = target.kind === 'challenge' ? ['RESOLVED', 'CONCEDED', 'INVALID', 'CONTESTED', 'UNRESOLVED'] : ['claim', 'report'].includes(target.kind) ? ['CORRECT', 'INCORRECT', 'PARTIALLY_SUPPORTED', 'INDETERMINATE'] : ['VERIFIED_FINDING', 'TESTED_FINDING', 'UNVERIFIED'];
                if (!decisions.includes(String(d.decision)))
                    throw new Error('Invalid verification decision');
                if (target.kind === 'challenge' && ['RESOLVED', 'CONCEDED'].includes(String(d.decision)) && !refs.some(r => get(r).kind === 'response' && get(r).data.challenge === target.id))
                    throw new Error('Resolution must reference the response addressing the original criteria');
                if (['VERIFIED_FINDING', 'CORRECT'].includes(String(d.decision)) && !refs.some(r => get(r).kind === 'evidence'))
                    throw new Error('Verification requires primary evidence, not repeated model claims');
            }
            if (kind === 'branch') {
                required(d, ['question', 'discovery', 'expectedValue', 'effort']);
                const discovery = get(d.discovery);
                if (discovery.kind !== 'discovery' || !refs.includes(discovery.id))
                    throw new Error('Branch must link its triggering discovery');
                const duplicate = visible.find(i => i.kind === 'branch' && String(i.data.question).trim().toLowerCase() === String(d.question).trim().toLowerCase());
                if (duplicate)
                    return duplicate;
            }
            if (kind === 'gap') {
                required(d, ['investigation', 'expectedValue']);
                if (typeof d.actionable !== 'boolean')
                    throw new Error('Gap must declare actionable status');
            }
            if (kind === 'report') {
                required(d, ['epistemic', 'limitations', 'change', 'rationale']);
                if (!['SUPPORTED', 'PARTIALLY_SUPPORTED', 'CONTESTED', 'INSUFFICIENT_EVIDENCE', 'UNKNOWN'].includes(String(d.epistemic)))
                    throw new Error('Invalid report epistemic status');
                if (!CHANGE_TYPES.includes(String(d.change)))
                    throw new Error('Invalid development classification');
                if (d.epistemic === 'SUPPORTED' && (!refs.some(r => get(r).kind === 'evidence') || !refs.some(r => ['claim', 'discovery'].includes(get(r).kind))))
                    throw new Error('Supported reports must link primary evidence and a supported finding.');
                if (!refs.some(r => ['claim', 'evidence', 'discovery'].includes(get(r).kind)) && ['SUPPORTED', 'PARTIALLY_SUPPORTED'].includes(String(d.epistemic)))
                    d.epistemic = 'INSUFFICIENT_EVIDENCE';
                if (this.access.phase === 'revise' && previous !== task.target)
                    throw new Error('Revision reports must preserve the assigned previous report.');
                if (visible.some(i => i.task === task.id && i.kind === 'report'))
                    throw new Error('Each task may submit only one final report');
            }
            if (kind === 'report' && previous) {
                const original = get(previous);
                d.development = { declared: String(d.change), textChanged: original.text !== text, addedReferences: refs.filter(id => !original.refs.includes(id)), removedReferences: original.refs.filter(id => !refs.includes(id)), potentialThesisChange: d.change === 'thesis reversal' || (d.thesis !== undefined && original.data.thesis !== undefined && d.thesis !== original.data.thesis), requiresHumanReview: d.change === 'thesis reversal' || d.change === 'new research direction' };
            }
            d.submissionDigest = digest(raw);
            const item = this.forum.add(t.id, kind, text, d, refs, this.access.family, task.id, previous, key);
            if (kind === 'evidence')
                this.forum.setStatus(t.id, item.id, 'GROUNDED', 'Exact quote matched the immutable source. This verifies the quote, not source truth.');
            if (kind === 'challenge' && d.reopens)
                this.forum.transaction(() => this.forum.event(t.id, 'challenge_reopened', { original: d.reopens, newChallenge: item.id }, item.id));
            if (kind === 'challenge')
                this.forum.setStatus(t.id, item.id, 'OPEN', 'Original criteria retained.');
            if (kind === 'hypothesis')
                this.forum.setStatus(t.id, item.id, 'HYPOTHESIS', 'Untested explanation.');
            return item;
        }
        if (a.chars !== undefined && (!Number.isInteger(a.chars) || Number(a.chars) < 100 || Number(a.chars) > 32000))
            throw new Error('Invalid retrieval budget');
        const chars = Math.min(t.limits.contextChars, Number(a.chars ?? t.limits.contextChars));
        const limit = Number(a.limit ?? 30);
        if (!Number.isInteger(chars) || chars < 100 || !Number.isInteger(limit) || limit < 1 || limit > 50)
            throw new Error('Invalid retrieval budget');
        if (a.query !== undefined && (typeof a.query !== 'string' || a.query.length > 1000))
            throw new Error('Invalid query');
        if (name === 'get_research_state')
            return { question: t.question, phase: task.phase, round: task.round, task: { family: task.family, target: task.target }, budgets: t.limits, ...bounded(visible.filter(i => i.kind !== 'source').slice(-limit), chars) };
        if (name === 'inspect_record') {
            const item = get(a.id);
            const content = JSON.stringify(item.kind === 'source' ? { ...item, data: { hash: item.data.hash, extraction: item.data.extraction, url: item.data.url, query: item.data.query, tool: item.data.tool, provenance: item.data.provenance, retrievedAt: item.data.retrievedAt, chars: String(item.data.content).length } } : item);
            const offset = Number(a.offset ?? 0);
            if (!Number.isInteger(offset) || offset < 0 || offset > content.length) throw new Error('Invalid record offset');
            return { id: item.id, offset, totalChars: content.length, content: content.slice(offset, offset + chars), truncated: offset + chars < content.length };
        }
        if (name === 'inspect_source') {
            const i = get(a.id);
            const source = i.kind === 'evidence' ? get(i.data.source) : i;
            if (source.kind !== 'source')
                throw new Error('Select a source or evidence record');
            const content = String(source.data.content), offset = Number(a.offset ?? 0);
            if (!Number.isInteger(offset) || offset < 0 || offset > content.length)
                throw new Error('Invalid source offset');
            return { id: source.id, path: source.text, url: source.data.url, query: source.data.query, tool: source.data.tool, provenance: source.data.provenance, retrievedAt: source.data.retrievedAt, hash: source.data.hash, offset, totalChars: content.length, content: content.slice(offset, offset + chars), truncated: offset + chars < content.length };
        }
        if (name === 'checkpoint_research')
            return { saved: true, task: task.id, message: 'Every accepted submission is already durably checkpointed.' };
        let records = a.id && ['search_forum', 'retrieve_relevant_memory'].includes(name) ? [get(a.id)] : visible;
        if (name === 'get_open_challenges')
            records = records.filter(i => i.kind === 'challenge' && ['OPEN', 'ANSWERED', 'CONTESTED', 'UNRESOLVED'].includes(i.status));
        if (name === 'get_claim_history') {
            const original = get(a.id);
            let root = original;
            while (root.previous)
                root = get(root.previous);
            const chain: Item[] = [root];
            while (true) {
                const next = visible.find(i => i.previous === chain[chain.length - 1].id);
                if (!next)
                    break;
                chain.push(next);
            }
            records = chain;
        }
        if (a.query)
            records = records.filter(i => `${i.text} ${JSON.stringify(i.data)}`.toLowerCase().includes(String(a.query).toLowerCase()));
        // Never serialize source bodies into navigation summaries; explicit expansion is separately bounded.
        records = records.map(i => i.kind === 'source' ? { ...i, data: { hash: i.data.hash, extraction: i.data.extraction, url: i.data.url, query: i.data.query, tool: i.data.tool, provenance: i.data.provenance, retrievedAt: i.data.retrievedAt, chars: String(i.data.content).length } } : i);
        if (name === 'retrieve_relevant_memory' || name === 'search_forum') {
            const superseded = new Set(visible.filter(i => i.previous).map(i => i.previous));
            records = records.filter(i => !superseded.has(i.id));
            records.sort((a, b) => Number(b.kind === 'challenge' || b.kind === 'gap') - Number(a.kind === 'challenge' || a.kind === 'gap') || b.round - a.round);
        }
        return bounded(records.slice(0, limit), chars);
    }
}
