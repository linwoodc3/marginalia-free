// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
export function normalize(text: string): string;
export function normalize(..._args: any[]): any { return undefined; }
export function tokens(text: string): string[];
export function tokens(..._args: any[]): any { return undefined; }
export function readDocx(file: string, subject: string | null): Promise<Doc>;
export async function readDocx(..._args: any[]): any { return undefined; }
export function readTextFile(file: string): Doc;
export function readTextFile(..._args: any[]): any { return undefined; }
export const extract: { (folder: string, out: string, subject: string | null, holdBack: number): Promise<{
    corpusPath: string;
    folder: string;
    subject: string | null;
    documents: number;
    with_subject_changes: number;
    subject_changes: number;
    subject_comments: number;
    held_back: string[];
    learn_from: number;
    warnings: string[];
}> } = (..._args: any[]): any => { throw new Error('pro_feature: style profiles are part of Marginalia Pro.'); };
export const count: { (corpus: {
    documents: CorpusDoc[];
}, pattern: string, ignoreCase: boolean, includeHeldBack: boolean, limit?: number): Record<string, unknown> } = (..._args: any[]): any => { throw new Error('pro_feature: style profiles are part of Marginalia Pro.'); };
export const verify: { (profile: string, root: string): Promise<{
    profile: string;
    rules: number;
    quotes_checked: number;
    problems: Record<string, string>[];
    passed: boolean;
}> } = (..._args: any[]): any => { throw new Error('pro_feature: style profiles are part of Marginalia Pro.'); };
export const score: { (pairs: [string, string][], subject: string | null): Promise<{
    too_few_to_judge: boolean;
    summary: string;
    note: string;
    per_document: {
        expected: string;
        revised: string;
        subject_edits: number;
        same_place: number;
        same_change: number;
        first_pass_edits: number;
        extra: number;
    }[];
    subject_edits: number;
    same_place: number;
    same_change: number;
    first_pass_edits: number;
    extra: number;
    documents: number;
}> } = (..._args: any[]): any => { throw new Error('pro_feature: style profiles are part of Marginalia Pro.'); };
export const readPairs: { (pairsPath: string): [string, string][] } = (..._args: any[]): any => { throw new Error('pro_feature: style profiles are part of Marginalia Pro.'); };
interface Change {
    type: 'ins' | 'del';
    author: string;
    text: string;
}
interface Para {
    n: number;
    original: string;
    final: string;
    changes: Change[];
}
interface Comment {
    author: string;
    text: string;
    paragraph: number | null;
}
interface Doc {
    paragraphs: Para[];
    comments: Comment[];
    other_authors: Record<string, number>;
}
interface CorpusDoc extends Doc {
    file: string;
    kind: string;
    subject_changes: number;
    subject_comments: number;
    held_back: boolean;
}
