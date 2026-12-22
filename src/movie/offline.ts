// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
type MovieSpec = { id: string; title: string; [key: string]: unknown };
type MovieAsset = any;
export const movieCsp: { (localFiles: boolean): string } = (_localFiles?: any) => '';
export function movieHtml(spec: MovieSpec, assets: Record<string, MovieAsset>, player: {
    inline?: string;
    src?: string;
}, fontBase64?: string): string;
export function movieHtml(..._args: any[]): any { return undefined; }
export interface OfflineFile {
    path: string;
    data: Uint8Array | string;
}
export function offlineFiles(spec: MovieSpec, assets: {
    ref: string;
    name: string;
    bytes: Uint8Array;
    width?: number;
    height?: number;
}[], playerJs: string, fontBase64?: string, inline?: Record<string, MovieAsset>): OfflineFile[];
export function offlineFiles(..._args: any[]): any { return undefined; }
export interface ParsedMovie {
    id: string;
    spec: MovieSpec;
    assets: Record<string, MovieAsset>;
    playerJs?: string;
    fontBase64?: string;
}
export function parseMovieHtml(html: string): ParsedMovie | null;
export function parseMovieHtml(..._args: any[]): any { return undefined; }
export function offlineFilesFromHtml(parsed: ParsedMovie): OfflineFile[];
export function offlineFilesFromHtml(..._args: any[]): any { return undefined; }
export function declaredActions(spec: MovieSpec): {
    urls: Set<string>;
    copies: Set<string>;
    sourcePaths: Map<string, string>;
};
export function declaredActions(..._args: any[]): any { return undefined; }
