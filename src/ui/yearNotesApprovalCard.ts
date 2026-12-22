// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { YearNoteRecord } from '../agent/yearNotesStore';
export interface YearNotesCardContext {
    live: boolean;
    read: () => Promise<Record<string, YearNoteRecord>>;
    approve: (record: YearNoteRecord, patch?: Record<string, unknown>) => Promise<void>;
    dismiss: (record: YearNoteRecord) => Promise<void>;
    decideAward: (record: YearNoteRecord, nominate: boolean) => Promise<void>;
    openRecord: (subject: string) => void;
}
export function editedWording(record: YearNoteRecord, value: string): Record<string, unknown>;
export function editedWording(..._args: any[]): any { return undefined; }
export function renderYearNotesApprovalCard(container: HTMLElement, recordId: string, ctx: YearNotesCardContext): Promise<void>;
export async function renderYearNotesApprovalCard(..._args: any[]): any { return undefined; }
