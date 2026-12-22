// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { YearNotesEvent, YearNotesState } from './yearNotesStore';
export const YEAR_NOTES_FILE = 'Marginalia/Year Notes/records.json';
declare class __YearNotesRepositoryShape {
    readonly file: string;
    constructor(file: string);
    read(): Promise<YearNotesState>;
    save(event: YearNotesEvent, expectedRevision: number): Promise<{
        status: string;
        revision: number;
        applied: boolean;
    }>;
}
export type YearNotesRepository = __YearNotesRepositoryShape;
export const YearNotesRepository = class { constructor(..._args: any[]) {} open() {} close() {} } as unknown as typeof __YearNotesRepositoryShape;
