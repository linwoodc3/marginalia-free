// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { YearNotesRepository } from './yearNotesRepository';
import type { YearNotesEvent } from './yearNotesStore';
export const YEAR_NOTES_TOOL: {
    name: string;
    description: string;
    inputSchema: {
        type: string;
        additionalProperties: boolean;
        required: string[];
        properties: {
            action: {
                type: string;
                enum: string[];
            };
            subject: {
                type: string;
            };
            period: {
                type: string;
            };
            today: {
                type: string;
            };
            event: {
                type: string;
            };
            expected_revision: {
                type: string;
                minimum: number;
            };
            record_id: {
                type: string;
            };
            record_ids: {
                type: string;
                items: {
                    type: string;
                };
            };
            recipient: {
                type: string;
            };
            input: {
                type: string;
            };
            source_ref: {
                type: string;
            };
            objectives: {
                type: string;
                items: {
                    type: string;
                };
                description: string;
            };
            job_description: {
                type: string;
                description: string;
            };
            text: {
                type: string;
                description: string;
            };
            date: {
                type: string;
                description: string;
            };
            artifact: {
                type: string;
                enum: string[];
            };
        };
    };
} = undefined;
export function yearNotesTool(args: Record<string, unknown>, repository: YearNotesRepository, readOnly: boolean, opts?: {
    fiscalYearStart?: number;
}): Promise<{
    state: string;
    events: YearNotesEvent[];
    skipped: string[];
    note: string;
} | {
    recipient: string;
    records: {
        record_id: string;
        subject: string;
        period: string;
        text: string;
    }[];
    state: string;
} | {
    status: string;
    saved: boolean;
    chat_card: {
        artifact: string;
        data: {
            notes: {
                date?: string;
                date_basis?: string;
                person: string;
                original: string;
                text: string;
            }[];
        };
    };
    next: string;
    period?: undefined;
    record_ids?: undefined;
    record_id?: undefined;
    revision?: undefined;
    applied?: undefined;
    records?: undefined;
    note?: undefined;
    events?: undefined;
    suggestions?: undefined;
    goals?: undefined;
    state?: undefined;
    format?: undefined;
    text?: undefined;
    artifact?: undefined;
    id?: undefined;
    task?: undefined;
    basis?: undefined;
    data?: undefined;
} | {
    status: string;
    period: string;
    record_ids: string[];
    chat_card: {
        artifact: string;
        data: {
            record_ids: string[];
        };
    };
    next: string;
    saved?: undefined;
    record_id?: undefined;
    revision?: undefined;
    applied?: undefined;
    records?: undefined;
    note?: undefined;
    events?: undefined;
    suggestions?: undefined;
    goals?: undefined;
    state?: undefined;
    format?: undefined;
    text?: undefined;
    artifact?: undefined;
    id?: undefined;
    task?: undefined;
    basis?: undefined;
    data?: undefined;
} | {
    status: string;
    record_id: string;
    revision: number;
    applied: boolean;
    saved?: undefined;
    chat_card?: undefined;
    next?: undefined;
    period?: undefined;
    record_ids?: undefined;
    records?: undefined;
    note?: undefined;
    events?: undefined;
    suggestions?: undefined;
    goals?: undefined;
    state?: undefined;
    format?: undefined;
    text?: undefined;
    artifact?: undefined;
    id?: undefined;
    task?: undefined;
    basis?: undefined;
    data?: undefined;
} | {
    record_id: string;
    record_status: string;
    chat_card: {
        artifact: string;
        data: {
            record_ids: string[];
        };
    };
    next: string;
    status: string;
    revision: number;
    applied: boolean;
    saved?: undefined;
    period?: undefined;
    record_ids?: undefined;
    records?: undefined;
    note?: undefined;
    events?: undefined;
    suggestions?: undefined;
    goals?: undefined;
    state?: undefined;
    format?: undefined;
    text?: undefined;
    artifact?: undefined;
    id?: undefined;
    task?: undefined;
    basis?: undefined;
    data?: undefined;
} | {
    records: import("./yearNotesStore").YearNoteRecord[];
    note: string;
    status?: undefined;
    saved?: undefined;
    chat_card?: undefined;
    next?: undefined;
    period?: undefined;
    record_ids?: undefined;
    record_id?: undefined;
    revision?: undefined;
    applied?: undefined;
    events?: undefined;
    suggestions?: undefined;
    goals?: undefined;
    state?: undefined;
    format?: undefined;
    text?: undefined;
    artifact?: undefined;
    id?: undefined;
    task?: undefined;
    basis?: undefined;
    data?: undefined;
} | {
    events: YearNotesEvent[];
    status?: undefined;
    saved?: undefined;
    chat_card?: undefined;
    next?: undefined;
    period?: undefined;
    record_ids?: undefined;
    record_id?: undefined;
    revision?: undefined;
    applied?: undefined;
    records?: undefined;
    note?: undefined;
    suggestions?: undefined;
    goals?: undefined;
    state?: undefined;
    format?: undefined;
    text?: undefined;
    artifact?: undefined;
    id?: undefined;
    task?: undefined;
    basis?: undefined;
    data?: undefined;
} | {
    suggestions: {
        record_id: string;
        subject: string;
        trigger: string;
        source_refs: string[];
        question: string;
        status: string;
        unknowns: string[];
    }[];
    status?: undefined;
    saved?: undefined;
    chat_card?: undefined;
    next?: undefined;
    period?: undefined;
    record_ids?: undefined;
    record_id?: undefined;
    revision?: undefined;
    applied?: undefined;
    records?: undefined;
    note?: undefined;
    events?: undefined;
    goals?: undefined;
    state?: undefined;
    format?: undefined;
    text?: undefined;
    artifact?: undefined;
    id?: undefined;
    task?: undefined;
    basis?: undefined;
    data?: undefined;
} | {
    goals: {
        goal_id: string;
        title: string;
        source_refs: string[];
        meaning: string;
    }[];
    status?: undefined;
    saved?: undefined;
    chat_card?: undefined;
    next?: undefined;
    period?: undefined;
    record_ids?: undefined;
    record_id?: undefined;
    revision?: undefined;
    applied?: undefined;
    records?: undefined;
    note?: undefined;
    events?: undefined;
    suggestions?: undefined;
    state?: undefined;
    format?: undefined;
    text?: undefined;
    artifact?: undefined;
    id?: undefined;
    task?: undefined;
    basis?: undefined;
    data?: undefined;
} | {
    state: string;
    format: string;
    text: string;
    status?: undefined;
    saved?: undefined;
    chat_card?: undefined;
    next?: undefined;
    period?: undefined;
    record_ids?: undefined;
    record_id?: undefined;
    revision?: undefined;
    applied?: undefined;
    records?: undefined;
    note?: undefined;
    events?: undefined;
    suggestions?: undefined;
    goals?: undefined;
    artifact?: undefined;
    id?: undefined;
    task?: undefined;
    basis?: undefined;
    data?: undefined;
} | {
    artifact: string;
    id: string;
    task: string;
    basis: {
        read: string[];
        unavailable: never[];
        not_checked: string[];
    };
    data: {
        suggestions?: {
            record_id: string;
            subject: string;
            trigger: string;
            source_refs: string[];
            question: string;
            status: string;
            unknowns: string[];
        }[] | undefined;
        records: import("./yearNotesStore").YearNoteRecord[];
        subject: string | undefined;
        period: string | undefined;
        today: string;
    };
    status?: undefined;
    saved?: undefined;
    chat_card?: undefined;
    next?: undefined;
    period?: undefined;
    record_ids?: undefined;
    record_id?: undefined;
    revision?: undefined;
    applied?: undefined;
    records?: undefined;
    note?: undefined;
    events?: undefined;
    suggestions?: undefined;
    goals?: undefined;
    state?: undefined;
    format?: undefined;
    text?: undefined;
}>;
export async function yearNotesTool(..._args: any[]): any { return undefined; }
