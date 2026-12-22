// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { SourceItem, SourceResult } from '../agent/sourceCheck';
export interface MovieToolContext {
    workspaceRoot: string;
    readOnly: boolean;
    resolveWorkspacePath: (value: string, options?: {
        allowMissing?: boolean;
    }) => string;
    resolveInputPath: (value: string) => string;
    realWorkspaceRoot: () => string;
    isInside: (parent: string, child: string) => boolean;
    checkSources?: (items: SourceItem[]) => Promise<SourceResult[]>;
}
export const MAKE_MOVIE_TOOL: {
    name: string;
    description: string;
    inputSchema: {
        type: string;
        additionalProperties: boolean;
        properties: {
            project: {
                type: string;
                description: string;
            };
            spec: {
                type: string;
                description: string;
                required: string[];
                properties: {
                    title: {
                        type: string;
                    };
                    language: {
                        type: string;
                        enum: string[];
                    };
                    scenes: {
                        type: string;
                        minItems: number;
                        items: {
                            type: string;
                            required: string[];
                            properties: {
                                id: {
                                    type: string;
                                };
                                type: {
                                    type: string;
                                    enum: any[];
                                };
                                duration: {
                                    type: string;
                                };
                                alt: {
                                    type: string;
                                    minLength: number;
                                    description: string;
                                };
                                columns: {
                                    type: string;
                                    items: {
                                        type: string;
                                    };
                                };
                                rows: {
                                    type: string;
                                    items: {
                                        type: string;
                                        items: {
                                            type: string[];
                                        };
                                    };
                                    description: string;
                                };
                                choices: {
                                    type: string;
                                    required: string[];
                                    properties: {
                                        prompt: {
                                            type: string;
                                        };
                                        options: {
                                            type: string;
                                            minItems: number;
                                            items: {
                                                type: string;
                                                required: string[];
                                                properties: {
                                                    label: {
                                                        type: string;
                                                    };
                                                    scene: {
                                                        type: string;
                                                        description: string;
                                                    };
                                                };
                                            };
                                        };
                                    };
                                };
                            };
                        };
                    };
                };
            };
            patches: {
                type: string;
                items: {
                    type: string;
                };
                description: string;
            };
            note: {
                type: string;
                description: string;
            };
            exports: {
                type: string;
                items: {
                    type: string;
                    enum: string[];
                };
            };
            stillFrames: {
                type: string;
                items: {
                    type: string;
                };
                description: string;
            };
            migrate: {
                type: string;
                description: string;
            };
            timeoutSeconds: {
                type: string;
                description: string;
            };
            checkOnly: {
                type: string;
                description: string;
            };
        };
        required: string[];
    };
} = undefined;
export const IMAGE_INFO_TOOL: {
    name: string;
    description: string;
    inputSchema: {
        type: string;
        additionalProperties: boolean;
        properties: {
            paths: {
                type: string;
                items: {
                    type: string;
                };
            };
        };
        required: string[];
    };
} = undefined;
export function makeMovieTool(args: Record<string, unknown>, ctx: MovieToolContext): Promise<ToolReply>;
export async function makeMovieTool(..._args: any[]): any { return undefined; }
export function imageInfoTool(args: Record<string, unknown>, ctx: MovieToolContext): Promise<ToolReply>;
export async function imageInfoTool(..._args: any[]): any { return undefined; }
type ToolReply = {
    payload: Record<string, unknown>;
    isError: boolean;
};
