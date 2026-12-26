import { t } from '../i18n/t';
import { FREE_SCHEDULED_JOBS } from '../license/license';
import { addStandingApproval, cleanStandingApprovals, standingApprovalCovers, type StandingApproval } from '../agent/permissionText';
/**
 * Scheduled jobs: a saved request Marginalia sends by itself, in a new chat,
 * at a set time. They run while Obsidian is open; a run missed while it was
 * closed happens once, the next time the chat pane is open and idle.
 */

export type JobFrequency = 'daily' | 'weekdays' | 'weekly';

export interface ScheduledJob {
  id: string;
  name: string;
  /** What Marginalia is asked to do, sent as the first message of a new chat. */
  prompt: string;
  frequency: JobFrequency;
  /** Local time, HH:MM (24-hour). */
  time: string;
  /** For weekly jobs: 0 = Sunday … 6 = Saturday. */
  weekday?: number;
  enabled: boolean;
  /** Also register a user-level task with this computer's scheduler. */
  systemSchedule?: boolean;
  /** Random value required by the Obsidian URL opened by the OS task. */
  triggerKey?: string;
  /** Project the new chat opens in, if any. */
  project?: string;
  createdAt: number;
  lastRunAt?: number;
  /**
   * What this job may do without asking, saved from approval cards in its own chats
   * (usually a test run): the folders, files and services its request points to.
   * Cleared when the request or project changes. Risky actions are never saved.
   */
  approvals?: StandingApproval[];
  /** When the person last renewed the job (a test run or Renew). It runs for JOB_RENEWAL_DAYS after that. */
  renewedAt?: number;
}

/** A scheduled job runs this many days after it was made or renewed, then waits for the person to renew it. */
export const JOB_RENEWAL_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** When the job stops running until renewed. */
export function jobRenewalDue(job: ScheduledJob): number {
  return (job.renewedAt ?? job.createdAt) + JOB_RENEWAL_DAYS * DAY_MS;
}

export function jobNeedsRenewal(job: ScheduledJob, now: Date): boolean {
  return now.getTime() >= jobRenewalDue(job);
}

/** Renewed now: runs for another JOB_RENEWAL_DAYS with the same saved approvals. Runs missed while it waited are skipped. */
export function renewJob(job: ScheduledJob, now = Date.now()): ScheduledJob {
  return { ...job, renewedAt: now, lastRunAt: jobNeedsRenewal(job, new Date(now)) ? now : job.lastRunAt };
}

/** Whether this job's saved approvals cover the request. */
export function jobApprovalCovers(job: ScheduledJob | undefined, permission: string, patterns: string[]): boolean {
  return !!job && standingApprovalCovers(job.approvals ?? [], permission, patterns);
}

/** The jobs with this approval saved on one job (reusable, non-risky rules only, as everywhere else). */
export function withJobApproval(jobs: ScheduledJob[], jobId: string, permission: string, patterns: string[]): ScheduledJob[] {
  return jobs.map((job) => (job.id === jobId ? { ...job, approvals: addStandingApproval(job.approvals ?? [], permission, patterns, 'vault') } : job));
}

/** A changed request or project may point somewhere else, so its saved approvals no longer apply. */
export function jobAfterEdit(before: ScheduledJob, after: ScheduledJob): ScheduledJob {
  const pointsElsewhere = before.prompt.trim() !== after.prompt.trim() || (before.project ?? '') !== (after.project ?? '');
  return pointsElsewhere ? { ...after, approvals: [] } : after;
}

/** Saved jobs as loaded: approvals cleaned the same way as the vault's, and a renewal date for jobs saved before renewal existed. */
export function cleanScheduledJobs(jobs: ScheduledJob[] | undefined, now = Date.now()): ScheduledJob[] {
  return (jobs ?? []).map((job) => {
    const approvals = cleanStandingApprovals(job.approvals).filter((grant) => grant.scope === 'vault');
    return { ...job, approvals, renewedAt: typeof job.renewedAt === 'number' ? job.renewedAt : Math.max(job.createdAt, now) };
  });
}

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function parseJobTime(time: string): { hours: number; minutes: number } | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours < 24 && minutes < 60 ? { hours, minutes } : null;
}

function runsOn(job: ScheduledJob, day: Date): boolean {
  const weekday = day.getDay();
  if (job.frequency === 'weekdays') return weekday >= 1 && weekday <= 5;
  if (job.frequency === 'weekly') return weekday === (job.weekday ?? 1);
  return true;
}

/** The latest scheduled moment at or before `now`, looking back up to 8 days. */
export function lastScheduledAt(job: ScheduledJob, now: Date): Date | null {
  const time = parseJobTime(job.time);
  if (!time) return null;
  for (let back = 0; back <= 8; back++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, time.hours, time.minutes);
    if (day.getTime() <= now.getTime() && runsOn(job, day)) return day;
  }
  return null;
}

/** The next scheduled moment after `now`. */
export function nextScheduledAt(job: ScheduledJob, now: Date): Date | null {
  const time = parseJobTime(job.time);
  if (!time) return null;
  for (let ahead = 0; ahead <= 8; ahead++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead, time.hours, time.minutes);
    if (day.getTime() > now.getTime() && runsOn(job, day)) return day;
  }
  return null;
}

/** Due when a scheduled moment has passed since the job was made or last ran. Missed runs collapse into one. */
export function isJobDue(job: ScheduledJob, now: Date): boolean {
  if (!job.enabled || !job.prompt.trim() || jobNeedsRenewal(job, now)) return false;
  const last = lastScheduledAt(job, now);
  if (!last) return false;
  return last.getTime() > Math.max(job.createdAt, job.lastRunAt ?? 0);
}

/**
 * The jobs allowed to run. Pro runs every enabled job; without Pro, the first FREE_SCHEDULED_JOBS enabled
 * jobs run. A job past the limit is kept, not deleted, so a lapsed key never erases someone's setup.
 */
export function jobsAllowedToRun(jobs: ScheduledJob[], unlimited: boolean): ScheduledJob[] {
  if (unlimited) return jobs;
  let enabled = 0;
  return jobs.filter((job) => !job.enabled || ++enabled <= FREE_SCHEDULED_JOBS);
}

/** True when saving this list would enable more jobs than a plan without Pro allows. */
export function overFreeJobLimit(jobs: ScheduledJob[], unlimited: boolean): boolean {
  return !unlimited && jobs.filter((job) => job.enabled).length > FREE_SCHEDULED_JOBS;
}

export function firstDueJob(jobs: ScheduledJob[], now: Date): ScheduledJob | null {
  return jobs.find((job) => isJobDue(job, now)) ?? null;
}

/** A native task may start only the job named by its validated OS link. */
export function dueSystemJob(jobs: ScheduledJob[], id: string, now: Date): ScheduledJob | null {
  return jobs.find((job) => job.id === id && job.systemSchedule && isJobDue(job, now)) ?? null;
}

/** "Every weekday at 08:00", in plain words. */
export function describeSchedule(job: Pick<ScheduledJob, 'frequency' | 'time' | 'weekday'>): string {
  if (job.frequency === 'weekdays') return t("Every weekday at {0}", job.time);
  if (job.frequency === 'weekly') return t("Every {0} at {1}", WEEKDAY_NAMES[job.weekday ?? 1], job.time);
  return t("Every day at {0}", job.time);
}

/** The first message of a scheduled chat. */
export function scheduledJobMessage(job: ScheduledJob): string {
  return t("Scheduled job “{0}”: {1}", job.name, job.prompt.trim());
}
