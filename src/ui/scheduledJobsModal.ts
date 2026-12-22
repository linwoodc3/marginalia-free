// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { App, Modal } from 'obsidian';
import type { ScheduledJob } from '../services/scheduledJobs';
declare class __ScheduledJobsModalShape extends Modal {
    private jobs;
    private readonly projects;
    private readonly save;
    private readonly runNow;
    private readonly testSystem;
    private readonly systemInstalled;
    private readonly testRun;
    private readonly describeApproval;
    private editing;
    private committing;
    constructor(app: App, jobs: ScheduledJob[], projects: string[], save: (jobs: ScheduledJob[]) => Promise<void>, runNow: (job: ScheduledJob) => void, testSystem: (job: ScheduledJob) => Promise<void>, systemInstalled: (job: ScheduledJob) => boolean, testRun: (job: ScheduledJob) => void, describeApproval: (permission: string) => string, draft?: ScheduledJob);
    onOpen(): void;
    onClose(): void;
    private commit;
    private render;
    private renderList;
    private renderForm;
    private renderApprovals;
}
export type ScheduledJobsModal = __ScheduledJobsModalShape;
export const ScheduledJobsModal = class { constructor(..._args: any[]) {} open() {} close() {} } as unknown as typeof __ScheduledJobsModalShape;
