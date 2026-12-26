// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { Fetch, Reply } from './microsoftGraph';
export function outlookDraftTool(args: Record<string, unknown>, context: {
    readOnly: boolean;
}, account?: import("./microsoftGraph").MicrosoftAccountConfig | null, fetchImpl?: Fetch): Promise<Reply>;
export async function outlookDraftTool(..._args: any[]): any { return undefined; }
export function outlookHoldTool(args: Record<string, unknown>, context: {
    readOnly: boolean;
}, account?: import("./microsoftGraph").MicrosoftAccountConfig | null, fetchImpl?: Fetch): Promise<Reply>;
export async function outlookHoldTool(..._args: any[]): any { return undefined; }
export const CONNECTOR_ACTION_TOOLS: ({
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
            start?: undefined;
            end?: undefined;
            show_as?: undefined;
            notes?: undefined;
            reminder?: undefined;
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
            to?: undefined;
            cc?: undefined;
            body?: undefined;
            html?: undefined;
            reply_to_id?: undefined;
            reply_all?: undefined;
        };
    };
})[] = [];
