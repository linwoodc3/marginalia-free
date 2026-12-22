// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
export type ConnectionAudience = 'office' | 'research' | 'legal' | 'investigation' | 'reporting' | 'freelance';
export type ConnectionGroup = 'mail' | 'chat' | 'files' | 'notes' | 'research' | 'legal' | 'investigation' | 'publishing' | 'business';
export interface HostedService {
    name: string;
    slug: string;
    group: ConnectionGroup;
    audiences: readonly ConnectionAudience[];
}
export const CONNECTION_AUDIENCES: readonly {
    id: ConnectionAudience | 'all';
    label: string;
}[] = [];
export const CONNECTION_GROUPS: readonly {
    id: ConnectionGroup;
    label: string;
}[] = [];
export const HOSTED_CONNECTOR_SERVICES: readonly HostedService[] = [];
export function servicesFor(audience: ConnectionAudience | 'all'): HostedService[];
export function servicesFor(..._args: any[]): any { return undefined; }
