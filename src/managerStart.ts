// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { App, Modal } from 'obsidian';
export interface ManagerStartOptions {
    pinned?: boolean;
    onPinChange?: (pinned: boolean) => Promise<void>;
    onToday: (person?: string) => Promise<void> | void;
    onOneOnOne: (person?: string) => Promise<void> | void;
    onCapture: (person?: string) => Promise<void> | void;
    onReview: (person?: string) => Promise<void> | void;
    onLookback: (person?: string) => Promise<void> | void;
}
declare class __ManagerStartModalShape extends Modal {
    private options;
    private person;
    private running;
    constructor(app: App, options: ManagerStartOptions);
    onOpen(): void;
    onClose(): void;
    private choose;
}
export type ManagerStartModal = __ManagerStartModalShape;
export const ManagerStartModal = class { constructor(..._args: any[]) {} open() {} close() {} } as unknown as typeof __ManagerStartModalShape;
