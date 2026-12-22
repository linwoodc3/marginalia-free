// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
export const isMovieTask: (name: string) => boolean = (_name?: any) => false;
export function movieTaskLabel(args: unknown): string;
export function movieTaskLabel(..._args: any[]): any { return undefined; }
export function movieTaskResult(text: string, failed?: boolean): {
    label: string;
    summary: string;
    failed: boolean;
};
export function movieTaskResult(..._args: any[]): any { return undefined; }
