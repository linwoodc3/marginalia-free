// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
export interface YearNotesVisualRecord {
    record_id: string;
    subject: string;
    occurred_on: string;
    status: string;
    source_refs: string[];
    payload: Record<string, unknown>;
}
export function yearNotesRecords(data: Record<string, unknown>): YearNotesVisualRecord[];
export function yearNotesRecords(..._args: any[]): any { return undefined; }
export const YEAR_NOTES_ARTIFACT_TYPES: readonly ["year-notes-record", "year-notes-team", "year-notes-goals", "year-notes-draft", "year-notes-prep", "year-notes-pulse", "year-notes-award"] = [];
