// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
export type ManagerIntent = 'today' | 'one-on-one' | 'capture' | 'review';
export interface ManagerStartContext {
    today: string;
    person?: string;
    period?: string;
}
export interface ManagerTaskRequest {
    shown: string;
    instructions: string;
}
export const MANAGER_START_CHOICES: ReadonlyArray<{
    intent: ManagerIntent;
    label: string;
    description: string;
}> = [];
export function managerLookbackWindow(today: string): {
    start: string;
    end: string;
    days: 90;
};
export function managerLookbackWindow(..._args: any[]): any { return undefined; }
export function buildManagerRequest(intent: ManagerIntent, context: ManagerStartContext): ManagerTaskRequest;
export function buildManagerRequest(..._args: any[]): any { return undefined; }
export function buildManagerLookbackRequest(context: ManagerStartContext): ManagerTaskRequest;
export function buildManagerLookbackRequest(..._args: any[]): any { return undefined; }
