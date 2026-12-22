// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { App } from 'obsidian';
import type { SharedFolder, SharedStatus } from '../services/sharedFolder';
export interface SharedSettings {
    shareRoot: string;
    vaultFolder: string;
    person: string;
}
declare class __SharedFilesControllerShape {
    private app;
    private settings;
    private stateDir;
    private vaultRoot;
    private statusEl;
    private folder;
    private key;
    private leased;
    private lastNotice;
    constructor(app: App, settings: () => SharedSettings | undefined, stateDir: string, vaultRoot: string, statusEl: HTMLElement);
    shared(): SharedFolder | null;
    private activeRel;
    openAll(): void;
    refreshActive(notify?: boolean): Promise<void>;
    run(rel: string, action: 'get' | 'publish' | 'merge' | 'keepBoth', note?: string): Promise<SharedStatus | null>;
    private openVaultFile;
    dispose(): Promise<void>;
    warning(): string | null;
}
export type SharedFilesController = __SharedFilesControllerShape;
export const SharedFilesController = class { constructor(..._args: any[]) {} open() {} close() {} } as unknown as typeof __SharedFilesControllerShape;
