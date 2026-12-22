// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { ScheduledJob } from './scheduledJobs';
export function scheduledJobUrl(job: ScheduledJob, vaultName: string): string;
export function scheduledJobUrl(..._args: any[]): any { return undefined; }
export interface SystemJobPlan {
    file: string;
    content: string;
    name: string;
    command: string;
    args: string[];
    platform: NodeJS.Platform;
    serviceFile?: string;
    serviceContent?: string;
}
export function systemJobPlan(job: ScheduledJob, vaultName: string, vaultPath: string, platform?: NodeJS.Platform, home?: string, xdgOpen?: string): SystemJobPlan;
export function systemJobPlan(..._args: any[]): any { return undefined; }
export function systemJobFilePresent(job: ScheduledJob, vaultName: string, vaultPath: string): boolean;
export function systemJobFilePresent(..._args: any[]): any { return undefined; }
export function systemJobFileExists(job: ScheduledJob, vaultName: string, vaultPath: string): boolean;
export function systemJobFileExists(..._args: any[]): any { return undefined; }
export function installSystemJob(job: ScheduledJob, vaultName: string, vaultPath: string): Promise<void>;
export async function installSystemJob(..._args: any[]): any { return undefined; }
export function removeSystemJob(job: ScheduledJob, vaultName: string, vaultPath: string): Promise<void>;
export async function removeSystemJob(..._args: any[]): any { return undefined; }
export function testSystemJob(job: ScheduledJob, vaultName: string, vaultPath: string): Promise<void>;
export async function testSystemJob(..._args: any[]): any { return undefined; }
