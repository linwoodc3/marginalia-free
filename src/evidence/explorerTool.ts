// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { SourceItem, SourceResult } from '../agent/sourceCheck';
import type { EvidenceBundle } from './spec';
export interface EvidenceToolContext {
    readOnly: boolean;
    resolveWorkspacePath: (value: string, options?: {
        allowMissing?: boolean;
    }) => string;
    realWorkspaceRoot: () => string;
    isInside: (parent: string, child: string) => boolean;
    workspaceRoot: string;
    checkSources?: (items: SourceItem[]) => Promise<SourceResult[]>;
}
export const MAKE_EVIDENCE_EXPLORER_TOOL: {
    name: string;
    description: string;
    inputSchema: {
        type: string;
        additionalProperties: boolean;
        required: string[];
        properties: {
            title: {
                type: string;
            };
            question: {
                type: string;
            };
            output: {
                type: string;
                description: string;
            };
            ledger: {
                type: string;
            };
            hypotheses: {
                type: string;
            };
            consistency: {
                type: string;
            };
            oldAfterMonths: {
                type: string;
                minimum: number;
                maximum: number;
                default: number;
                description: string;
            };
            themes: {
                type: string;
                items: {
                    type: string;
                    required: string[];
                    properties: {
                        id: {
                            type: string;
                        };
                        label: {
                            type: string;
                        };
                        source_ids: {
                            type: string;
                            items: {
                                type: string;
                            };
                        };
                    };
                };
            };
        };
    };
} = undefined;
export function bundleFromSkillRecords(args: Rec, id: string): EvidenceBundle;
export function bundleFromSkillRecords(..._args: any[]): any { return undefined; }
export function quoteChecks(bundle: EvidenceBundle): SourceItem[];
export function quoteChecks(..._args: any[]): any { return undefined; }
export function makeEvidenceExplorerTool(args: Rec, ctx: EvidenceToolContext): Promise<{
    payload: Rec;
    isError: boolean;
}>;
export async function makeEvidenceExplorerTool(..._args: any[]): any { return undefined; }
type Rec = Record<string, unknown>;
