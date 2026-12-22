// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { HttpRequest } from './githubDeviceFlow';
import type { ConnectorConfig, ConnectorSignIn } from './connectors';
export interface Tokens {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    id_token?: string;
}
export interface SignInHolder {
    signIn?: ConnectorSignIn;
    oauth?: {
        clientSecret?: string;
    };
}
export function findAuthorizationServer(http: HttpRequest, mcpUrl: string): Promise<{
    issuer: string;
    resource: string;
}>;
export async function findAuthorizationServer(..._args: any[]): any { return undefined; }
export function readServerMetadata(http: HttpRequest, issuer: string): Promise<ServerMetadata>;
export async function readServerMetadata(..._args: any[]): any { return undefined; }
export function registerClient(http: HttpRequest, endpoint: string): Promise<string>;
export async function registerClient(..._args: any[]): any { return undefined; }
export function signInConnector(connector: ConnectorConfig, openBrowser: (url: string) => Promise<void> | void, http: HttpRequest, timeoutMs?: number): Promise<void>;
export async function signInConnector(..._args: any[]): any { return undefined; }
declare class __SignInAppProblemShape extends Error {
    readonly code: string;
    readonly clientId: string;
    constructor(code: string, clientId: string, message: string);
}
export type SignInAppProblem = __SignInAppProblemShape;
export const SignInAppProblem = class { constructor(..._args: any[]) {} open() {} close() {} } as unknown as typeof __SignInAppProblemShape;
export function googleProblemFrom(location: string): string | null;
export function googleProblemFrom(..._args: any[]): any { return undefined; }
export function setGoogleSignInProbe(probe?: Probe): void;
export function setGoogleSignInProbe(..._args: any[]): any { return undefined; }
export function checkGoogleSignInApp(authorizeUrl: string, clientId: string, probe?: Probe): Promise<void>;
export async function checkGoogleSignInApp(..._args: any[]): any { return undefined; }
export function googleClientPage(clientId: string): string;
export function googleClientPage(..._args: any[]): any { return undefined; }
export interface AppSignIn {
    authorizationEndpoint: string;
    tokenEndpoint: string;
    clientId: string;
    clientSecret?: string;
    scope?: string;
    extra?: Record<string, string>;
    tokenExtra?: Record<string, string>;
}
export function signInWithApp(app: AppSignIn, openBrowser: (url: string) => Promise<void> | void, http: HttpRequest, timeoutMs?: number): Promise<Tokens>;
export async function signInWithApp(..._args: any[]): any { return undefined; }
export function storeSignIn(holder: SignInHolder, base: Omit<ConnectorSignIn, 'accessToken' | 'refreshToken' | 'expiresAt'>, tokens: Tokens): void;
export function storeSignIn(..._args: any[]): any { return undefined; }
export function refreshConnectorSignIn(connector: SignInHolder, http: HttpRequest): Promise<boolean>;
export async function refreshConnectorSignIn(..._args: any[]): any { return undefined; }
interface ServerMetadata {
    issuer: string;
    authorization_endpoint: string;
    token_endpoint: string;
    registration_endpoint?: string;
}
type Probe = (url: string) => Promise<string | null>;
