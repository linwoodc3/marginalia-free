// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { SharedFolder } from '../services/sharedFolder';
export const SHARED_CONFIG_ENV = 'MARGINALIA_SHARED_CONFIG';
export const SHARED_FILES_TOOL: {
    name: string;
    description: string;
    inputSchema: {
        type: string;
        additionalProperties: boolean;
        properties: {
            file: {
                type: string;
                description: string;
            };
        };
    };
} = undefined;
export function sharedFolderFromEnv(vaultRoot: string, env?: NodeJS.ProcessEnv): SharedFolder | null;
export function sharedFolderFromEnv(..._args: any[]): any { return undefined; }
export function sharedFilesTool(args: Record<string, unknown>, folder: SharedFolder | null): Promise<{
    payload: Record<string, unknown>;
    isError: boolean;
}>;
export async function sharedFilesTool(..._args: any[]): any { return undefined; }
