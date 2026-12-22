// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { HttpRequest } from './githubDeviceFlow';
import type { ConnectorConfig, ConnectorSignIn } from './connectors';
import type { SignInApp } from './signInApps';
import type { MicrosoftAccountKind } from '../agent/microsoftGraph';
export const GOOGLE_CALENDAR_MCP_URL = 'https://calendarmcp.googleapis.com/mcp/v1';
export const GOOGLE_DRIVE_MCP_URL = 'https://drivemcp.googleapis.com/mcp/v1';
export const GOOGLE_SCOPES: string = [];
export const GOOGLE_SERVICES: readonly [{
    readonly name: "gmail";
    readonly label: "Gmail";
    readonly url: "https://gmailmcp.googleapis.com/mcp/v1self";
}, {
    readonly name: "google-calendar";
    readonly label: "Google Calendar";
    readonly url: "https://calendarmcp.googleapis.com/mcp/v1";
}, {
    readonly name: "google-drive";
    readonly label: "Google Drive";
    readonly url: "https://drivemcp.googleapis.com/mcp/v1";
}] = [];
export function findGoogleConnector(connectors: ConnectorConfig[], url: string): ConnectorConfig | undefined;
export function findGoogleConnector(..._args: any[]): any { return undefined; }
export function googleAppFor(connectors: ConnectorConfig[], builtIn?: SignInApp): SignInApp | undefined;
export function googleAppFor(..._args: any[]): any { return undefined; }
export function googleConnected(connectors: ConnectorConfig[]): boolean;
export function googleConnected(..._args: any[]): any { return undefined; }
export function connectGoogle(connectors: ConnectorConfig[], app: SignInApp, openBrowser: (url: string) => Promise<void> | void, http: HttpRequest): Promise<ConnectorConfig[]>;
export async function connectGoogle(..._args: any[]): any { return undefined; }
export function disconnectGoogle(connectors: ConnectorConfig[]): void;
export function disconnectGoogle(..._args: any[]): any { return undefined; }
export interface MicrosoftAccount {
    address: string;
    name?: string;
    signIn: ConnectorSignIn;
    kind?: MicrosoftAccountKind;
    scope?: string;
    tenantId?: string;
    itApproved?: boolean;
}
export function tenantFromToken(token: string): string | undefined;
export function tenantFromToken(..._args: any[]): any { return undefined; }
export function connectMicrosoft(app: SignInApp, openBrowser: (url: string) => Promise<void> | void, http: HttpRequest, options?: {
    kind?: MicrosoftAccountKind;
    itApproved?: boolean;
}): Promise<MicrosoftAccount>;
export async function connectMicrosoft(..._args: any[]): any { return undefined; }
export function microsoftAdminConsentUrl(clientId: string, tenantId?: string): string;
export function microsoftAdminConsentUrl(..._args: any[]): any { return undefined; }
export function microsoftItRequest(clientId: string, tenantId?: string): string;
export function microsoftItRequest(..._args: any[]): any { return undefined; }
export function microsoftToolConfig(account: MicrosoftAccount | undefined): object | null;
export function microsoftToolConfig(..._args: any[]): any { return undefined; }
export interface DirectService {
    id: string;
    name: string;
    url: string;
    what: string;
}
export const DIRECT_SERVICES: DirectService[] = [];
export function findDirectConnector(connectors: ConnectorConfig[], service: DirectService): ConnectorConfig | undefined;
export function findDirectConnector(..._args: any[]): any { return undefined; }
export function connectDirect(connectors: ConnectorConfig[], service: DirectService, openBrowser: (url: string) => Promise<void> | void, http: HttpRequest): Promise<ConnectorConfig>;
export async function connectDirect(..._args: any[]): any { return undefined; }
export function pipedreamReachable(http: HttpRequest): Promise<boolean>;
export async function pipedreamReachable(..._args: any[]): any { return undefined; }
