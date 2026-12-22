// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
export const MICROSOFT_CONFIG_ENV = 'MARGINALIA_MICROSOFT_CONFIG';
export const GRAPH = 'https://graph.microsoft.com/v1.0';
export const MICROSOFT_AUTHORITY = 'https://login.microsoftonline.com/common/oauth2/v2.0';
export const MICROSOFT_SCOPES = 'openid profile email offline_access User.Read Mail.Read Calendars.Read Files.Read.All';
export const MICROSOFT_PERSONAL_SCOPES = 'openid profile email offline_access User.Read Mail.ReadWrite Calendars.ReadWrite Files.Read.All Notes.Read Tasks.Read';
export const MICROSOFT_WORK_SCOPES: any = undefined;
export const MICROSOFT_IT_SCOPES = 'ChannelMessage.Read.All OnlineMeetingTranscript.Read.All';
export type MicrosoftAccountKind = 'work' | 'personal';
export function microsoftScopesFor(kind: MicrosoftAccountKind, itApproved?: boolean): string;
export function microsoftScopesFor(..._args: any[]): any { return undefined; }
export interface MicrosoftAccountConfig {
    address: string;
    clientId: string;
    accessToken: string;
    refreshToken?: string;
    expiresAt?: number;
    scope?: string;
    kind?: MicrosoftAccountKind;
}
export function hasMicrosoftScope(account: MicrosoftAccountConfig, scope: string): boolean;
export function hasMicrosoftScope(..._args: any[]): any { return undefined; }
export type Fetch = typeof fetch;
export interface Reply {
    payload: Record<string, unknown>;
    isError?: boolean;
}
export function readMicrosoftAccount(env?: NodeJS.ProcessEnv): MicrosoftAccountConfig | null;
export function readMicrosoftAccount(..._args: any[]): any { return undefined; }
export const NOT_CONNECTED: Reply = undefined;
declare class __GraphClientShape {
    private account;
    private fetchImpl;
    constructor(account: MicrosoftAccountConfig, fetchImpl?: Fetch);
    private renew;
    request(url: string, headers?: Record<string, string>, method?: string, body?: unknown): Promise<Response>;
    json<T>(url: string, headers?: Record<string, string>, method?: string, payload?: unknown): Promise<T>;
}
export type GraphClient = __GraphClientShape;
export const GraphClient = class { constructor(..._args: any[]) {} open() {} close() {} } as unknown as typeof __GraphClientShape;
export function graphError(status: number, code?: string, message?: string): string;
export function graphError(..._args: any[]): any { return undefined; }
export function outlookQuery(args: Record<string, unknown>): string;
export function outlookQuery(..._args: any[]): any { return undefined; }
export function outlookSearchTool(args: Record<string, unknown>, account?: MicrosoftAccountConfig | null, fetchImpl?: Fetch): Promise<Reply>;
export async function outlookSearchTool(..._args: any[]): any { return undefined; }
export function outlookReadTool(args: Record<string, unknown>, account?: MicrosoftAccountConfig | null, fetchImpl?: Fetch): Promise<Reply>;
export async function outlookReadTool(..._args: any[]): any { return undefined; }
export function outlookCalendarTool(args: Record<string, unknown>, account?: MicrosoftAccountConfig | null, fetchImpl?: Fetch): Promise<Reply>;
export async function outlookCalendarTool(..._args: any[]): any { return undefined; }
export function onedriveSearchTool(args: Record<string, unknown>, account?: MicrosoftAccountConfig | null, fetchImpl?: Fetch): Promise<Reply>;
export async function onedriveSearchTool(..._args: any[]): any { return undefined; }
export interface SaveContext {
    readOnly: boolean;
    workspaceRoot: string;
    resolveWorkspacePath: (p: string, o: {
        allowMissing: boolean;
    }) => string;
    refuseWrite?: (target: string) => string | null | undefined;
}
export function onedriveSaveTool(args: Record<string, unknown>, context: SaveContext, account?: MicrosoftAccountConfig | null, fetchImpl?: Fetch): Promise<Reply>;
export async function onedriveSaveTool(..._args: any[]): any { return undefined; }
export const MICROSOFT_TOOLS: ({
    name: string;
    annotations: {
        readOnlyHint: boolean;
    };
    description: string;
    inputSchema: {
        type: string;
        additionalProperties: boolean;
        properties: {
            folder: {
                type: string;
                description: string;
            };
            since: {
                type: string;
                description: string;
            };
            until: {
                type: string;
                description: string;
            };
            from: {
                type: string;
            };
            to: {
                type: string;
            };
            subject: {
                type: string;
            };
            text: {
                type: string;
                description: string;
            };
            unread_only: {
                type: string;
                description: string;
            };
            limit: {
                type: string;
                description: string;
            };
            page: {
                type: string;
                description: string;
            };
            id?: undefined;
            max_chars?: undefined;
            start?: undefined;
            end?: undefined;
            query?: undefined;
            drive_id?: undefined;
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
                description: string;
            };
            folder?: undefined;
            since?: undefined;
            until?: undefined;
            from?: undefined;
            to?: undefined;
            subject?: undefined;
            text?: undefined;
            unread_only?: undefined;
            limit?: undefined;
            page?: undefined;
            start?: undefined;
            end?: undefined;
            query?: undefined;
            drive_id?: undefined;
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
            start: {
                type: string;
                description: string;
            };
            end: {
                type: string;
                description: string;
            };
            limit: {
                type: string;
                description: string;
            };
            folder?: undefined;
            since?: undefined;
            until?: undefined;
            from?: undefined;
            to?: undefined;
            subject?: undefined;
            text?: undefined;
            unread_only?: undefined;
            page?: undefined;
            id?: undefined;
            max_chars?: undefined;
            query?: undefined;
            drive_id?: undefined;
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
            query: {
                type: string;
            };
            limit: {
                type: string;
                description: string;
            };
            folder?: undefined;
            since?: undefined;
            until?: undefined;
            from?: undefined;
            to?: undefined;
            subject?: undefined;
            text?: undefined;
            unread_only?: undefined;
            page?: undefined;
            id?: undefined;
            max_chars?: undefined;
            start?: undefined;
            end?: undefined;
            drive_id?: undefined;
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
            id: {
                type: string;
            };
            drive_id: {
                type: string;
                description: string;
            };
            folder: {
                type: string;
                description: string;
            };
            since?: undefined;
            until?: undefined;
            from?: undefined;
            to?: undefined;
            subject?: undefined;
            text?: undefined;
            unread_only?: undefined;
            limit?: undefined;
            page?: undefined;
            max_chars?: undefined;
            start?: undefined;
            end?: undefined;
            query?: undefined;
        };
    };
})[] = [];
