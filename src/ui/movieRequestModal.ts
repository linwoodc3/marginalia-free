// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { App, Modal } from 'obsidian';
import type { Language, LanguageSettings } from '../services/language';
import type { DesignInput } from '../services/workProducts';
import type { DesignChoice } from './styleSetting';
export type MovieOutput = 'html' | 'mp4' | 'both';
export function movieRequestPrompt(details: string, output: MovieOutput, design?: DesignInput, language?: Language): string;
export function movieRequestPrompt(..._args: any[]): any { return undefined; }
export function movieRequestLine(details: string, output: MovieOutput, design?: DesignInput, locale?: Language): string;
export function movieRequestLine(..._args: any[]): any { return undefined; }
declare class __MovieRequestModalShape extends Modal {
    private onUse;
    private preferredStyle;
    private languageSettings;
    constructor(app: App, onUse: (request: {
        shown: string;
        instructions: string;
    }, design: DesignChoice) => void | Promise<void>, preferredStyle?: DesignChoice, languageSettings?: LanguageSettings);
    onOpen(): void;
    onClose(): void;
}
export type MovieRequestModal = __MovieRequestModalShape;
export const MovieRequestModal = class { constructor(..._args: any[]) {} open() {} close() {} } as unknown as typeof __MovieRequestModalShape;
