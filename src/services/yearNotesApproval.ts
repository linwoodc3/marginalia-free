// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { YearNotesRepository } from '../agent/yearNotesRepository';
import type { YearNoteRecord, YearNotesPayload } from '../agent/yearNotesStore';
export function approveYearNote(repository: YearNotesRepository, record: YearNoteRecord, by: string, patch?: Partial<YearNotesPayload>): Promise<void>;
export async function approveYearNote(..._args: any[]): any { return undefined; }
export function dismissYearNote(repository: YearNotesRepository, record: YearNoteRecord, patch?: Partial<YearNotesPayload>): Promise<void>;
export async function dismissYearNote(..._args: any[]): any { return undefined; }
export function decideAwardFit(repository: YearNotesRepository, record: YearNoteRecord, nominate: boolean, by: string): Promise<void>;
export async function decideAwardFit(..._args: any[]): any { return undefined; }
export const isAwardFit: (record: YearNoteRecord) => boolean = (..._args: any[]): any => undefined;
export function suggestionText(p: YearNotesPayload): string;
export function suggestionText(..._args: any[]): any { return undefined; }
