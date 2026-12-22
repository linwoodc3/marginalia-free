// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
export interface YearNotesApproval {
    by: string;
    at: string;
    source_refs: string[];
}
export interface YearNotesClaim {
    text: string;
    source_refs: string[];
}
export interface YearNotesSection {
    section_type: string;
    title?: string;
    text: string;
    claims: YearNotesClaim[];
}
export interface YearNotesPayload {
    kind: string;
    period: string;
    visibility: 'workspace' | 'private';
    title?: string;
    text?: string;
    original_text?: string;
    what_happened?: string;
    action?: string;
    result?: string;
    category?: string;
    follow_up?: string;
    follow_up_status?: string;
    goal_id?: string;
    goal_link_approved?: boolean;
    source_role?: string;
    approval?: YearNotesApproval;
    sections?: YearNotesSection[];
    draft_type?: string;
    evidence_snapshot?: Record<string, string>;
    support_review_ref?: string;
    approved_cross_subject_sources?: string[];
    share_text?: string;
    snooze_until?: string;
    [key: string]: unknown;
}
export interface YearNoteRecord {
    record_id: string;
    subject: string;
    occurred_on: string;
    status: 'provisional' | 'approved' | 'closed';
    payload: YearNotesPayload;
    source_refs: string[];
    revision: number;
    updated_at?: string;
}
export interface YearNotesEvent extends Omit<YearNoteRecord, 'revision'> {
    event_id: string;
    namespace: 'year-notes';
}
export interface YearNotesState {
    schema_version: 1;
    records: Record<string, YearNoteRecord>;
    events: Record<string, YearNotesEvent>;
}
export const emptyYearNotesState: () => YearNotesState = (..._args: any[]): any => undefined;
export function validDate(value: string): boolean;
export function validDate(..._args: any[]): any { return undefined; }
export function canonical(value: unknown): string;
export function canonical(..._args: any[]): any { return undefined; }
export function validate(event: YearNotesEvent): void;
export function validate(..._args: any[]): any { return undefined; }
export function select(records: YearNoteRecord[], options?: {
    subject?: string;
    period?: string;
    kinds?: Set<string> | string[];
    approved?: boolean;
}): YearNoteRecord[];
export function select(..._args: any[]): any { return undefined; }
export function evidenceSnapshot(records: YearNoteRecord[], draft: YearNoteRecord | YearNotesEvent): Record<string, string>;
export function evidenceSnapshot(..._args: any[]): any { return undefined; }
export function applyEvent(state: YearNotesState, input: YearNotesEvent, expectedRevision: number): {
    state: YearNotesState;
    applied: boolean;
    revision: number;
};
export function applyEvent(..._args: any[]): any { return undefined; }
export function exportDraft(records: YearNoteRecord[], id: string): string;
export function exportDraft(..._args: any[]): any { return undefined; }
export function sharePreview(records: YearNoteRecord[], ids: string[], recipient: string): {
    recipient: string;
    records: {
        record_id: string;
        subject: string;
        period: string;
        text: string;
    }[];
    state: string;
};
export function sharePreview(..._args: any[]): any { return undefined; }
export interface PulseOptions {
    period: string;
    subject?: string;
    follow_up_days?: number;
    accumulating_follow_ups?: number;
    repeated_project_updates?: number;
    repeated_project_days?: number;
}
export function pulse(records: YearNoteRecord[], today: string, options: PulseOptions): {
    record_id: string;
    subject: string;
    trigger: string;
    source_refs: string[];
    question: string;
    status: string;
    unknowns: string[];
}[];
export function pulse(..._args: any[]): any { return undefined; }
export function goalCoverage(records: YearNoteRecord[], subject: string, period: string): {
    goal_id: string;
    title: string;
    source_refs: string[];
    meaning: string;
}[];
export function goalCoverage(..._args: any[]): any { return undefined; }
