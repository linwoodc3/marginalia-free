// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { EvidenceBundle } from './spec';
export const isEvidenceExplorerHtml: { (html: string): boolean } = (_html: string) => false;
export const parseEvidenceExplorerHtml: { (html: string): EvidenceBundle | null } = (_html: string): any => null;
export const evidenceExplorerHtml: { (input: EvidenceBundle): string } = (..._args: any[]): string => { throw new Error('pro_feature: evidence explorer'); };
export const evidenceSrcdoc: { (html: string): string } = (_html: string) => "";
export type EvidenceRequest = {
    type: 'ready';
} | {
    type: 'open-source';
    path?: string;
    url?: string;
};
export function vetEvidenceMessage(data: unknown, bundle: EvidenceBundle): {
    ok: true;
    request: EvidenceRequest;
} | {
    ok: false;
    reason: string;
} | null;
export function vetEvidenceMessage(..._args: any[]): any { return undefined; }
