// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { parseMovieHtml as __parseMovieHtmlImport, ParsedMovie as __ParsedMovieImport } from '../movie/offline';
export const MOVIE_FENCE: RegExp = undefined;
export const extractMovieFences: { (markdown: string): {
    stripped: string;
    paths: string[];
} } = (_markdown?: any): any => [];
export const isMovieHtml: { (html: string): boolean } = (_html?: any) => false;
export function parseMovieHtml(..._args: Parameters<typeof __parseMovieHtmlImport>): ReturnType<typeof __parseMovieHtmlImport> { return undefined; }
export type ParsedMovie = __ParsedMovieImport;
export function movieSrcdoc(html: string): string;
export function movieSrcdoc(..._args: any[]): any { return undefined; }
export type MovieRequest = {
    type: 'ready';
} | {
    type: 'position';
    frame: number;
} | {
    type: 'open-link';
    url: string;
} | {
    type: 'open-source';
    path: string;
} | {
    type: 'copy';
    text: string;
} | {
    type: 'self-check';
    result: unknown;
};
export function vetMovieMessage(data: unknown, movie: ParsedMovie): {
    ok: true;
    request: MovieRequest;
} | {
    ok: false;
    reason: string;
} | null;
export function vetMovieMessage(..._args: any[]): any { return undefined; }
