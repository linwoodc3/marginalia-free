// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { App, Modal } from 'obsidian';
declare class __YearNotesPrivateModalShape extends Modal {
    private file;
    private vault;
    private unlocked;
    private closed;
    private busy;
    private error;
    private recoveryCode;
    private draftText;
    private lockGeneration;
    private idleTimer;
    constructor(app: App, pluginId: string);
    onOpen(): Promise<void>;
    onClose(): void;
    private clearSecrets;
    private resetTimer;
    private button;
    private run;
    private password;
    private render;
}
export type YearNotesPrivateModal = __YearNotesPrivateModalShape;
export const YearNotesPrivateModal = class { constructor(..._args: any[]) {} open() {} close() {} } as unknown as typeof __YearNotesPrivateModalShape;
