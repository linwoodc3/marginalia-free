// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { StandingApproval } from '../agent/permissionText';
export type JobFrequency = 'daily' | 'weekdays' | 'weekly';
export interface ScheduledJob {
    id: string;
    name: string;
    prompt: string;
    frequency: JobFrequency;
    time: string;
    weekday?: number;
    enabled: boolean;
    systemSchedule?: boolean;
    triggerKey?: string;
    project?: string;
    createdAt: number;
    lastRunAt?: number;
    approvals?: StandingApproval[];
    renewedAt?: number;
}
export const JOB_RENEWAL_DAYS: any = undefined;
export function jobRenewalDue(job: ScheduledJob): number;
export function jobRenewalDue(..._args: any[]): any { return undefined; }
export function jobNeedsRenewal(job: ScheduledJob, now: Date): boolean;
export function jobNeedsRenewal(..._args: any[]): any { return undefined; }
export function renewJob(job: ScheduledJob, now?: number): ScheduledJob;
export function renewJob(..._args: any[]): any { return undefined; }
export function jobApprovalCovers(job: ScheduledJob | undefined, permission: string, patterns: string[]): boolean;
export function jobApprovalCovers(..._args: any[]): any { return undefined; }
export function withJobApproval(jobs: ScheduledJob[], jobId: string, permission: string, patterns: string[]): ScheduledJob[];
export function withJobApproval(..._args: any[]): any { return undefined; }
export function jobAfterEdit(before: ScheduledJob, after: ScheduledJob): ScheduledJob;
export function jobAfterEdit(..._args: any[]): any { return undefined; }
export const cleanScheduledJobs: { (jobs: ScheduledJob[] | undefined, now?: number): ScheduledJob[] } = (jobs?: ScheduledJob[]) => jobs ?? [];
export const WEEKDAY_NAMES: string[] = [];
export function parseJobTime(time: string): {
    hours: number;
    minutes: number;
} | null;
export function parseJobTime(..._args: any[]): any { return undefined; }
export function lastScheduledAt(job: ScheduledJob, now: Date): Date | null;
export function lastScheduledAt(..._args: any[]): any { return undefined; }
export function nextScheduledAt(job: ScheduledJob, now: Date): Date | null;
export function nextScheduledAt(..._args: any[]): any { return undefined; }
export function isJobDue(job: ScheduledJob, now: Date): boolean;
export function isJobDue(..._args: any[]): any { return undefined; }
export function firstDueJob(jobs: ScheduledJob[], now: Date): ScheduledJob | null;
export function firstDueJob(..._args: any[]): any { return undefined; }
export function dueSystemJob(jobs: ScheduledJob[], id: string, now: Date): ScheduledJob | null;
export function dueSystemJob(..._args: any[]): any { return undefined; }
export function describeSchedule(job: Pick<ScheduledJob, 'frequency' | 'time' | 'weekday'>): string;
export function describeSchedule(..._args: any[]): any { return undefined; }
export function scheduledJobMessage(job: ScheduledJob): string;
export function scheduledJobMessage(..._args: any[]): any { return undefined; }
