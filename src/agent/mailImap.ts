// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
export const MAIL_CONFIG_ENV = 'MARGINALIA_MAIL_CONFIG';
export interface MailAccount {
    id: string;
    address: string;
    host: string;
    port: number;
    security: 'tls' | 'starttls';
    username: string;
    password: string;
    provider?: string;
}
export const MAIL_PRESETS = {} as Record<string, any>;
export const readMailAccounts: { (env?: NodeJS.ProcessEnv): MailAccount[] } = (): any[] => [];
export function quote(value: string): string;
export function quote(..._args: any[]): any { return undefined; }
export function decodeFolderName(name: string): string;
export function decodeFolderName(..._args: any[]): any { return undefined; }
export function imapDate(iso: string): string;
export function imapDate(..._args: any[]): any { return undefined; }
declare class __ImapSessionShape {
    private socket;
    private buffer;
    private waiting;
    private closed;
    private tag;
    capabilities: Set<string>;
    static open(account: Pick<MailAccount, 'host' | 'port' | 'security'>, timeoutMs?: number): Promise<ImapSession>;
    private attach;
    private more;
    private readLine;
    private readBytes;
    command(text: string): Promise<Untagged[]>;
    login(username: string, password: string): Promise<void>;
    logout(): Promise<void>;
}
export type ImapSession = __ImapSessionShape;
export const ImapSession = class { constructor(..._args: any[]) {} open() {} close() {} } as unknown as typeof __ImapSessionShape;
export interface FolderInfo {
    folder: string;
    name: string;
    role?: string;
}
export function parseList(items: Untagged[]): FolderInfo[];
export function parseList(..._args: any[]): any { return undefined; }
export function parseHeaders(block: string): Record<string, string>;
export function parseHeaders(..._args: any[]): any { return undefined; }
export function decodeWords(value: string): string;
export function decodeWords(..._args: any[]): any { return undefined; }
export interface MessageSummary {
    id: string;
    uid: number;
    folder: string;
    date?: string;
    from?: string;
    to?: string;
    cc?: string;
    subject?: string;
    message_id?: string;
    thread_id?: string;
    unread: boolean;
    size?: number;
    list_id?: string;
    precedence?: string;
    auto_submitted?: string;
    link?: string;
}
export function parseFetchSummaries(items: Untagged[], account: MailAccount, folder: string): MessageSummary[];
export function parseFetchSummaries(..._args: any[]): any { return undefined; }
export function mailAccountsTool(args: Record<string, unknown>, accounts?: MailAccount[], open?: Opener): Promise<Reply>;
export async function mailAccountsTool(..._args: any[]): any { return undefined; }
export function mailSearchTool(args: Record<string, unknown>, accounts?: MailAccount[], open?: Opener): Promise<Reply>;
export async function mailSearchTool(..._args: any[]): any { return undefined; }
export function mailReadTool(args: Record<string, unknown>, accounts?: MailAccount[], open?: Opener): Promise<Reply>;
export async function mailReadTool(..._args: any[]): any { return undefined; }
export function testMailAccount(account: MailAccount): Promise<{
    ok: true;
    folders: number;
} | {
    ok: false;
    error: string;
}>;
export async function testMailAccount(..._args: any[]): any { return undefined; }
export const MAIL_TOOLS: ({
    name: string;
    description: string;
    annotations: {
        readOnlyHint: boolean;
    };
    inputSchema: {
        type: string;
        additionalProperties: boolean;
        properties: {
            account?: undefined;
            folder?: undefined;
            since?: undefined;
            until?: undefined;
            from?: undefined;
            to?: undefined;
            subject?: undefined;
            text?: undefined;
            unread_only?: undefined;
            limit?: undefined;
            offset?: undefined;
            id?: undefined;
            max_chars?: undefined;
        };
        required?: undefined;
    };
} | {
    name: string;
    description: string;
    annotations: {
        readOnlyHint: boolean;
    };
    inputSchema: {
        type: string;
        additionalProperties: boolean;
        properties: {
            account: {
                type: string;
                description: string;
            };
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
            };
            limit: {
                type: string;
                description: string;
            };
            offset: {
                type: string;
            };
            id?: undefined;
            max_chars?: undefined;
        };
        required?: undefined;
    };
} | {
    name: string;
    description: string;
    annotations: {
        readOnlyHint: boolean;
    };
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
            account?: undefined;
            folder?: undefined;
            since?: undefined;
            until?: undefined;
            from?: undefined;
            to?: undefined;
            subject?: undefined;
            text?: undefined;
            unread_only?: undefined;
            limit?: undefined;
            offset?: undefined;
        };
    };
})[] = [];
type Untagged = {
    text: string;
    literals: Buffer[];
};
type Reply = {
    payload: Record<string, unknown>;
    isError?: boolean;
};
type Opener = (account: MailAccount) => Promise<ImapSession>;
