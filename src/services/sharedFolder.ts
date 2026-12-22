// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
export const META_DIR = '.marginalia-shared';
export const LEASE_EXPIRY_MS: number = undefined;
export const LOCK_STALE_MS: number = undefined;
export interface SharedFolderConfig {
    vaultRoot: string;
    vaultFolder: string;
    shareRoot: string;
    stateDir: string;
    person: string;
    machine?: string;
}
export interface SharedRecord {
    rel: string;
    version: number;
    hash: string;
    author: string;
    machine: string;
    publishedAt: string;
    note?: string;
    history: {
        version: number;
        hash: string;
        author: string;
        publishedAt: string;
        copy?: string;
        note?: string;
    }[];
}
export interface EditingNotice {
    person: string;
    machine?: string;
    since?: string;
    via: 'marginalia' | 'word';
    mine: boolean;
}
export type SharedState = 'same' | 'sharedNewer' | 'mineNewer' | 'bothChanged' | 'localOnly' | 'sharedOnly';
export interface SharedStatus {
    rel: string;
    state: SharedState;
    mineHash: string | null;
    sharedHash: string | null;
    baseHash: string | null;
    baseVersion: number | null;
    record: SharedRecord | null;
    editing: EditingNotice[];
    mergeable: 'docx' | 'text' | null;
}
declare class __SharedChangedErrorShape extends Error {
}
export type SharedChangedError = __SharedChangedErrorShape;
export const SharedChangedError = class { constructor(..._args: any[]) {} open() {} close() {} } as unknown as typeof __SharedChangedErrorShape;
export function mergeKind(rel: string): 'docx' | 'text' | null;
export function mergeKind(..._args: any[]): any { return undefined; }
export function syncFolderWarning(shareRoot: string): string | null;
export function syncFolderWarning(..._args: any[]): any { return undefined; }
declare class __SharedFolderShape {
    readonly config: SharedFolderConfig;
    readonly machine: string;
    private hashes;
    private leaseToken;
    private state;
    constructor(config: SharedFolderConfig);
    get localRoot(): string;
    localPath(rel: string): string;
    sharedPath(rel: string): string;
    private meta;
    private recordPath;
    private leasePath;
    private basePath;
    relFromVault(vaultRel: string): string | null;
    hash(file: string): Promise<string | null>;
    private loadState;
    private setBase;
    record(rel: string): Promise<SharedRecord | null>;
    editing(rel: string): Promise<EditingNotice[]>;
    status(rel: string): Promise<SharedStatus>;
    list(): Promise<SharedStatus[]>;
    private lock;
    publish(rel: string, note?: string): Promise<SharedStatus>;
    getLatest(rel: string): Promise<SharedStatus>;
    keepBoth(rel: string): Promise<string>;
    merge(rel: string): Promise<{
        kind: 'docx' | 'text';
        changes: number;
        conflicts: number;
        backup: string;
        status: SharedStatus;
    }>;
    holdLease(rel: string): Promise<void>;
    releaseLease(rel: string): Promise<void>;
}
export type SharedFolder = __SharedFolderShape;
export const SharedFolder = class { constructor(..._args: any[]) {} open() {} close() {} } as unknown as typeof __SharedFolderShape;
export function describeShared(status: SharedStatus): string;
export function describeShared(..._args: any[]): any { return undefined; }
