// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
export interface ImageConfig {
    baseUrl: string;
    apiKey: string;
    model: string;
    size?: string;
}
export const IMAGE_CONFIG_ENV = 'MARGINALIA_IMAGE_CONFIG';
export const GENERATE_IMAGE_TOOL: {
    name: string;
    description: string;
    inputSchema: {
        type: string;
        additionalProperties: boolean;
        properties: {
            prompt: {
                type: string;
                description: string;
            };
            size: {
                type: string;
                enum: string[];
                description: string;
            };
            count: {
                type: string;
                minimum: number;
                maximum: number;
                description: string;
            };
            folder: {
                type: string;
                description: string;
            };
            name: {
                type: string;
                description: string;
            };
        };
        required: string[];
    };
} = undefined;
export function readImageConfig(env?: NodeJS.ProcessEnv): ImageConfig | null;
export function readImageConfig(..._args: any[]): any { return undefined; }
export interface ImageToolContext {
    workspaceRoot: string;
    readOnly: boolean;
    resolveWorkspacePath: (value: string, options?: {
        allowMissing?: boolean;
    }) => string;
    refuseWrite?: (target: string) => string | null;
    fetchImpl?: typeof fetch;
    config?: ImageConfig | null;
}
export function generateImageTool(args: Record<string, unknown>, ctx: ImageToolContext): Promise<{
    payload: Record<string, unknown>;
    isError: boolean;
}>;
export async function generateImageTool(..._args: any[]): any { return undefined; }
