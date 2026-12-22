// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { Fetch, MicrosoftAccountConfig, Reply } from './microsoftGraph';
export function m365SearchTool(args: Record<string, unknown>, account?: MicrosoftAccountConfig | null, fetchImpl?: Fetch): Promise<Reply>;
export async function m365SearchTool(..._args: any[]): any { return undefined; }
export function outlookDraftTool(args: Record<string, unknown>, context: {
    readOnly: boolean;
}, account?: MicrosoftAccountConfig | null, fetchImpl?: Fetch): Promise<Reply>;
export async function outlookDraftTool(..._args: any[]): any { return undefined; }
export function outlookHoldTool(args: Record<string, unknown>, context: {
    readOnly: boolean;
}, account?: MicrosoftAccountConfig | null, fetchImpl?: Fetch): Promise<Reply>;
export async function outlookHoldTool(..._args: any[]): any { return undefined; }
export function teamsChatsTool(args: Record<string, unknown>, account?: MicrosoftAccountConfig | null, fetchImpl?: Fetch): Promise<Reply>;
export async function teamsChatsTool(..._args: any[]): any { return undefined; }
export function teamsChannelsTool(_args: Record<string, unknown>, account?: MicrosoftAccountConfig | null, fetchImpl?: Fetch): Promise<Reply>;
export async function teamsChannelsTool(..._args: any[]): any { return undefined; }
export function teamsMessagesTool(args: Record<string, unknown>, account?: MicrosoftAccountConfig | null, fetchImpl?: Fetch): Promise<Reply>;
export async function teamsMessagesTool(..._args: any[]): any { return undefined; }
export function onenotePagesTool(args: Record<string, unknown>, account?: MicrosoftAccountConfig | null, fetchImpl?: Fetch): Promise<Reply>;
export async function onenotePagesTool(..._args: any[]): any { return undefined; }
export function onenoteReadTool(args: Record<string, unknown>, account?: MicrosoftAccountConfig | null, fetchImpl?: Fetch): Promise<Reply>;
export async function onenoteReadTool(..._args: any[]): any { return undefined; }
export function tasksListTool(args: Record<string, unknown>, account?: MicrosoftAccountConfig | null, fetchImpl?: Fetch): Promise<Reply>;
export async function tasksListTool(..._args: any[]): any { return undefined; }
export function vttToText(vtt: string): string;
export function vttToText(..._args: any[]): any { return undefined; }
export function meetingTranscriptTool(args: Record<string, unknown>, account?: MicrosoftAccountConfig | null, fetchImpl?: Fetch): Promise<Reply>;
export async function meetingTranscriptTool(..._args: any[]): any { return undefined; }
export const MICROSOFT_365_TOOLS: ({
    name: string;
    annotations: {
        readOnlyHint: boolean;
    };
    description: string;
    inputSchema: {
        type: string;
        additionalProperties: boolean;
        required: string[];
        properties: {
            query: {
                type: string;
                description: string;
            };
            kind: {
                type: string;
                enum: string[];
            };
            limit: {
                type: string;
                description: string;
            };
            from: {
                type: string;
                description: string;
            };
            to?: undefined;
            cc?: undefined;
            subject?: undefined;
            body?: undefined;
            html?: undefined;
            reply_to_id?: undefined;
            reply_all?: undefined;
            start?: undefined;
            end?: undefined;
            show_as?: undefined;
            notes?: undefined;
            reminder?: undefined;
            chat_id?: undefined;
            team_id?: undefined;
            channel_id?: undefined;
            id?: undefined;
            max_chars?: undefined;
            source?: undefined;
            include_done?: undefined;
            join_url?: undefined;
        };
    };
} | {
    name: string;
    annotations: {
        readOnlyHint: boolean;
    };
    description: string;
    inputSchema: {
        type: string;
        additionalProperties: boolean;
        required: string[];
        properties: {
            to: {
                type: string;
                items: {
                    type: string;
                };
            };
            cc: {
                type: string;
                items: {
                    type: string;
                };
            };
            subject: {
                type: string;
            };
            body: {
                type: string;
            };
            html: {
                type: string;
                description: string;
            };
            reply_to_id: {
                type: string;
            };
            reply_all: {
                type: string;
            };
            query?: undefined;
            kind?: undefined;
            limit?: undefined;
            from?: undefined;
            start?: undefined;
            end?: undefined;
            show_as?: undefined;
            notes?: undefined;
            reminder?: undefined;
            chat_id?: undefined;
            team_id?: undefined;
            channel_id?: undefined;
            id?: undefined;
            max_chars?: undefined;
            source?: undefined;
            include_done?: undefined;
            join_url?: undefined;
        };
    };
} | {
    name: string;
    annotations: {
        readOnlyHint: boolean;
    };
    description: string;
    inputSchema: {
        type: string;
        additionalProperties: boolean;
        required: string[];
        properties: {
            subject: {
                type: string;
            };
            start: {
                type: string;
            };
            end: {
                type: string;
            };
            show_as: {
                type: string;
                enum: string[];
            };
            notes: {
                type: string;
            };
            reminder: {
                type: string;
            };
            query?: undefined;
            kind?: undefined;
            limit?: undefined;
            from?: undefined;
            to?: undefined;
            cc?: undefined;
            body?: undefined;
            html?: undefined;
            reply_to_id?: undefined;
            reply_all?: undefined;
            chat_id?: undefined;
            team_id?: undefined;
            channel_id?: undefined;
            id?: undefined;
            max_chars?: undefined;
            source?: undefined;
            include_done?: undefined;
            join_url?: undefined;
        };
    };
} | {
    name: string;
    annotations: {
        readOnlyHint: boolean;
    };
    description: string;
    inputSchema: {
        type: string;
        additionalProperties: boolean;
        properties: {
            limit: {
                type: string;
                description: string;
            };
            query?: undefined;
            kind?: undefined;
            from?: undefined;
            to?: undefined;
            cc?: undefined;
            subject?: undefined;
            body?: undefined;
            html?: undefined;
            reply_to_id?: undefined;
            reply_all?: undefined;
            start?: undefined;
            end?: undefined;
            show_as?: undefined;
            notes?: undefined;
            reminder?: undefined;
            chat_id?: undefined;
            team_id?: undefined;
            channel_id?: undefined;
            id?: undefined;
            max_chars?: undefined;
            source?: undefined;
            include_done?: undefined;
            join_url?: undefined;
        };
        required?: undefined;
    };
} | {
    name: string;
    annotations: {
        readOnlyHint: boolean;
    };
    description: string;
    inputSchema: {
        type: string;
        additionalProperties: boolean;
        properties: {
            query?: undefined;
            kind?: undefined;
            limit?: undefined;
            from?: undefined;
            to?: undefined;
            cc?: undefined;
            subject?: undefined;
            body?: undefined;
            html?: undefined;
            reply_to_id?: undefined;
            reply_all?: undefined;
            start?: undefined;
            end?: undefined;
            show_as?: undefined;
            notes?: undefined;
            reminder?: undefined;
            chat_id?: undefined;
            team_id?: undefined;
            channel_id?: undefined;
            id?: undefined;
            max_chars?: undefined;
            source?: undefined;
            include_done?: undefined;
            join_url?: undefined;
        };
        required?: undefined;
    };
} | {
    name: string;
    annotations: {
        readOnlyHint: boolean;
    };
    description: string;
    inputSchema: {
        type: string;
        additionalProperties: boolean;
        properties: {
            chat_id: {
                type: string;
            };
            team_id: {
                type: string;
            };
            channel_id: {
                type: string;
            };
            limit: {
                type: string;
                description: string;
            };
            query?: undefined;
            kind?: undefined;
            from?: undefined;
            to?: undefined;
            cc?: undefined;
            subject?: undefined;
            body?: undefined;
            html?: undefined;
            reply_to_id?: undefined;
            reply_all?: undefined;
            start?: undefined;
            end?: undefined;
            show_as?: undefined;
            notes?: undefined;
            reminder?: undefined;
            id?: undefined;
            max_chars?: undefined;
            source?: undefined;
            include_done?: undefined;
            join_url?: undefined;
        };
        required?: undefined;
    };
} | {
    name: string;
    annotations: {
        readOnlyHint: boolean;
    };
    description: string;
    inputSchema: {
        type: string;
        additionalProperties: boolean;
        properties: {
            query: {
                type: string;
                description?: undefined;
            };
            limit: {
                type: string;
                description: string;
            };
            kind?: undefined;
            from?: undefined;
            to?: undefined;
            cc?: undefined;
            subject?: undefined;
            body?: undefined;
            html?: undefined;
            reply_to_id?: undefined;
            reply_all?: undefined;
            start?: undefined;
            end?: undefined;
            show_as?: undefined;
            notes?: undefined;
            reminder?: undefined;
            chat_id?: undefined;
            team_id?: undefined;
            channel_id?: undefined;
            id?: undefined;
            max_chars?: undefined;
            source?: undefined;
            include_done?: undefined;
            join_url?: undefined;
        };
        required?: undefined;
    };
} | {
    name: string;
    annotations: {
        readOnlyHint: boolean;
    };
    description: string;
    inputSchema: {
        type: string;
        additionalProperties: boolean;
        required: string[];
        properties: {
            id: {
                type: string;
            };
            max_chars: {
                type: string;
            };
            query?: undefined;
            kind?: undefined;
            limit?: undefined;
            from?: undefined;
            to?: undefined;
            cc?: undefined;
            subject?: undefined;
            body?: undefined;
            html?: undefined;
            reply_to_id?: undefined;
            reply_all?: undefined;
            start?: undefined;
            end?: undefined;
            show_as?: undefined;
            notes?: undefined;
            reminder?: undefined;
            chat_id?: undefined;
            team_id?: undefined;
            channel_id?: undefined;
            source?: undefined;
            include_done?: undefined;
            join_url?: undefined;
        };
    };
} | {
    name: string;
    annotations: {
        readOnlyHint: boolean;
    };
    description: string;
    inputSchema: {
        type: string;
        additionalProperties: boolean;
        properties: {
            source: {
                type: string;
                enum: string[];
            };
            include_done: {
                type: string;
            };
            query?: undefined;
            kind?: undefined;
            limit?: undefined;
            from?: undefined;
            to?: undefined;
            cc?: undefined;
            subject?: undefined;
            body?: undefined;
            html?: undefined;
            reply_to_id?: undefined;
            reply_all?: undefined;
            start?: undefined;
            end?: undefined;
            show_as?: undefined;
            notes?: undefined;
            reminder?: undefined;
            chat_id?: undefined;
            team_id?: undefined;
            channel_id?: undefined;
            id?: undefined;
            max_chars?: undefined;
            join_url?: undefined;
        };
        required?: undefined;
    };
} | {
    name: string;
    annotations: {
        readOnlyHint: boolean;
    };
    description: string;
    inputSchema: {
        type: string;
        additionalProperties: boolean;
        required: string[];
        properties: {
            join_url: {
                type: string;
            };
            max_chars: {
                type: string;
            };
            query?: undefined;
            kind?: undefined;
            limit?: undefined;
            from?: undefined;
            to?: undefined;
            cc?: undefined;
            subject?: undefined;
            body?: undefined;
            html?: undefined;
            reply_to_id?: undefined;
            reply_all?: undefined;
            start?: undefined;
            end?: undefined;
            show_as?: undefined;
            notes?: undefined;
            reminder?: undefined;
            chat_id?: undefined;
            team_id?: undefined;
            channel_id?: undefined;
            id?: undefined;
            source?: undefined;
            include_done?: undefined;
        };
    };
})[] = [];
export const MICROSOFT_365_WRITE_TOOLS: readonly ["outlook_draft", "outlook_hold"] = [];
