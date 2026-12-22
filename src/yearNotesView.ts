// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { TeamConfig } from './services/teamJournal';
import type { App, Modal } from 'obsidian';
export interface YearNotesOptions {
    subject?: string;
    author?: string;
    captureOnly?: boolean;
    teamConfig?: Partial<TeamConfig>;
    onLookback?: (subject?: string) => void;
    onPersonSaved?: (name: string) => void;
}
declare class __YearNotesModalShape extends Modal {
    private pluginId;
    private options;
    private repository;
    private records;
    private knownPeople;
    private subject;
    private period;
    private author;
    private pendingText;
    constructor(app: App, pluginId: string, options?: YearNotesOptions);
    onOpen(): void;
    onClose(): void;
    private error;
    private refresh;
    private scoped;
    private render;
    private write;
    private review;
    private simpleEntry;
    private decideAward;
    private closeRecord;
    private preview;
    private export;
    private importFile;
    private pulseActions;
    private share;
}
export type YearNotesModal = __YearNotesModalShape;
export const YearNotesModal = class { constructor(..._args: any[]) {} open() {} close() {} } as unknown as typeof __YearNotesModalShape;
