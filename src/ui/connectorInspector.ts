// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { App, Modal } from 'obsidian';
import type { LanguageSettings } from '../services/language';
declare class __ConnectorInspectorModalShape extends Modal {
    private readonly connectorName;
    private readonly config;
    private readonly languageSettings?;
    private session;
    private closed;
    constructor(app: App, connectorName: string, config: Record<string, unknown>, languageSettings?: LanguageSettings);
    private copy;
    onOpen(): void;
    onClose(): void;
    private load;
    private fetchEverything;
    private render;
    private renderTools;
    private renderToolDetail;
    private renderField;
    private renderResult;
    private renderResources;
    private renderMaybeHtml;
    private renderPrompts;
    private renderFindings;
    private requireSession;
}
export type ConnectorInspectorModal = __ConnectorInspectorModalShape;
export const ConnectorInspectorModal = class { constructor(..._args: any[]) {} open() {} close() {} } as unknown as typeof __ConnectorInspectorModalShape;
