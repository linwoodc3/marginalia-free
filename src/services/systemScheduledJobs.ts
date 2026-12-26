import { execFile } from 'child_process';
import { createHash, randomBytes } from 'crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'fs/promises';
import { existsSync, readFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { parseJobTime, type ScheduledJob } from './scheduledJobs';

import { t } from '../i18n/t';
const runFile = promisify(execFile);
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const FULL_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function ps(value: string): string { return `'${value.replace(/'/g, "''")}'`; }

function keyFor(job: ScheduledJob, vaultPath: string): string {
  return createHash('sha256').update(vaultPath).update('\0').update(job.id).digest('hex').slice(0, 24);
}

function xml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]!);
}

function unit(value: string): string {
  // systemd unit values use C-style escapes for spaces and percent is a specifier.
  return value.replace(/\\/g, '\\\\').replace(/%/g, '%%').replace(/ /g, '\\x20');
}

function executable(name: string): string | null {
  for (const folder of [...(process.env.PATH ?? '').split(path.delimiter), '/usr/bin', '/bin']) {
    if (!path.isAbsolute(folder)) continue;
    const candidate = path.join(folder, name);
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

export function scheduledJobUrl(job: ScheduledJob, vaultName: string): string {
  if (!job.triggerKey || !/^[a-f0-9]{32,}$/i.test(job.triggerKey)) throw new Error(t('This job needs a new trigger key. Save it again.'));
  const query = Object.entries({ vault: vaultName, job: job.id, key: job.triggerKey })
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('&');
  return `obsidian://marginalia-job?${query}`;
}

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

/** Pure plan: the platform-specific file and registration command. */
export function systemJobPlan(job: ScheduledJob, vaultName: string, vaultPath: string,
  platform: NodeJS.Platform = process.platform, home = os.homedir(), xdgOpen = '/usr/bin/xdg-open'): SystemJobPlan {
  // The path rules of the system planned for, not of this one, so each plan can be checked anywhere.
  const paths = platform === 'win32' ? path.win32 : path.posix;
  if (!['daily', 'weekdays', 'weekly'].includes(job.frequency)) throw new Error(t('Choose a valid frequency.'));
  const time = parseJobTime(job.time);
  if (!time) throw new Error(t('Choose a valid time for this job.'));
  const weekday = job.weekday ?? 1;
  if (job.frequency === 'weekly' && (!Number.isInteger(weekday) || weekday < 0 || weekday > 6)) throw new Error(t('Choose a valid weekday.'));
  const id = keyFor(job, vaultPath);
  const url = scheduledJobUrl(job, vaultName);
  const name = `marginalia-${id}`;
  if (platform === 'win32') {
    const file = paths.join(home, '.marginalia', 'scheduled', `${name}.ps1`);
    const content = `$ErrorActionPreference = 'Stop'\r\nStart-Process '${url.replace(/'/g, "''")}'\r\n`;
    const taskName = `Marginalia-${id}`;
    const days = job.frequency === 'weekdays' ? FULL_DAYS.slice(1, 6).join(',') : FULL_DAYS[weekday];
    const trigger = job.frequency === 'daily' ? 'New-ScheduledTaskTrigger -Daily -At $at' : `New-ScheduledTaskTrigger -Weekly -DaysOfWeek ${days} -At $at`;
    const actionArgs = `-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "${file}"`;
    const registration = [
      "$ErrorActionPreference = 'Stop'",
      `$at = [datetime]::Today.AddHours(${time.hours}).AddMinutes(${time.minutes})`,
      `$trigger = ${trigger}`,
      `$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ${ps(actionArgs)}`,
      '$principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited',
      '$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable',
      `Register-ScheduledTask -TaskName ${ps(taskName)} -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null`,
    ].join('; ');
    return { file, content, name: taskName, command: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-Command', registration], platform };
  }
  if (platform === 'darwin') {
    const file = paths.join(home, 'Library', 'LaunchAgents', `com.marginalia.${id}.plist`);
    const days = job.frequency === 'daily' ? [undefined] : job.frequency === 'weekdays' ? [1, 2, 3, 4, 5] : [weekday];
    const intervals = days.map((day) => `<dict><key>Hour</key><integer>${time.hours}</integer><key>Minute</key><integer>${time.minutes}</integer>${day === undefined ? '' : `<key>Weekday</key><integer>${day}</integer>`}</dict>`).join('');
    const content = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>Label</key><string>com.marginalia.${id}</string><key>ProgramArguments</key><array><string>/usr/bin/open</string><string>${xml(url)}</string></array><key>StartCalendarInterval</key><array>${intervals}</array></dict></plist>\n`;
    return { file, content, name: `com.marginalia.${id}`, command: 'launchctl', args: ['bootstrap', `gui/${process.getuid?.() ?? 0}`, file], platform };
  }
  if (platform === 'linux') {
    const xdgConfig = process.env.XDG_CONFIG_HOME && paths.isAbsolute(process.env.XDG_CONFIG_HOME)
      ? process.env.XDG_CONFIG_HOME : paths.join(home, '.config');
    const file = paths.join(xdgConfig, 'systemd', 'user', `${name}.timer`);
    const serviceFile = file.replace(/\.timer$/, '.service');
    const day = job.frequency === 'daily' ? '*' : job.frequency === 'weekdays' ? 'Mon..Fri' : DAYS[weekday].slice(0, 1) + DAYS[weekday].slice(1).toLowerCase();
    const clock = `${String(time.hours).padStart(2, '0')}:${String(time.minutes).padStart(2, '0')}`;
    const content = `[Unit]\nDescription=Marginalia scheduled job ${id}\n\n[Timer]\nOnCalendar=${day} *-*-* ${clock}:00\nPersistent=true\nAccuracySec=1min\n\n[Install]\nWantedBy=timers.target\n`;
    const serviceContent = `[Unit]\nDescription=Open Marginalia scheduled job\n\n[Service]\nType=oneshot\nExecStart=${unit(xdgOpen)} ${unit(url)}\n`;
    return { file, content, name, command: 'systemctl', args: ['--user', 'enable', '--now', `${name}.timer`], platform, serviceFile, serviceContent };
  }
  throw new Error(t("System scheduling is unavailable on {0}.", platform));
}

/** Check the device-local files against this job's current schedule and key. */
export function systemJobFilePresent(job: ScheduledJob, vaultName: string, vaultPath: string): boolean {
  try {
    const plan = systemJobPlan(job, vaultName, vaultPath, process.platform, os.homedir(), executable('xdg-open') ?? '/usr/bin/xdg-open');
    return readFileSync(plan.file, 'utf8') === plan.content
      && (!plan.serviceFile || readFileSync(plan.serviceFile, 'utf8') === plan.serviceContent);
  }
  catch { return false; }
}

/** Cleanup also needs to find a task whose local file was edited or truncated. */
export function systemJobFileExists(job: ScheduledJob, vaultName: string, vaultPath: string): boolean {
  try { return existsSync(systemJobPlan(job, vaultName, vaultPath).file); }
  catch { return false; }
}

async function command(file: string, args: string[]): Promise<void> {
  try { await runFile(file, args, { timeout: 20_000, windowsHide: true }); }
  catch (error) {
    const detail = (error as { stderr?: string }).stderr?.trim() || (error as Error).message;
    throw new Error(`${path.basename(file)}: ${detail.slice(0, 400)}`);
  }
}

async function writePrivateFile(file: string, content: string): Promise<void> {
  const temporary = `${file}.${randomBytes(8).toString('hex')}.tmp`;
  try {
    await writeFile(temporary, content, { mode: 0o600 });
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}

async function loadedLaunchAgent(name: string): Promise<boolean> {
  try { await runFile('launchctl', ['print', `gui/${process.getuid?.() ?? 0}/${name}`], { timeout: 20_000 }); return true; }
  catch { return false; }
}

/** Register with this computer's user scheduler. The prompt stays in Marginalia, never in the OS command. */
export async function installSystemJob(job: ScheduledJob, vaultName: string, vaultPath: string): Promise<void> {
  const xdgOpen = process.platform === 'linux' ? executable('xdg-open') : null;
  if (process.platform === 'linux' && !xdgOpen) throw new Error(t('This Linux computer needs xdg-open to open Obsidian from its schedule.'));
  const plan = systemJobPlan(job, vaultName, vaultPath, process.platform, os.homedir(), xdgOpen ?? '/usr/bin/xdg-open');
  await mkdir(path.dirname(plan.file), { recursive: true });
  const previous = existsSync(plan.file) ? await readFile(plan.file, 'utf8') : null;
  const previousService = plan.serviceFile && existsSync(plan.serviceFile) ? await readFile(plan.serviceFile, 'utf8') : null;
  const wasLoaded = plan.platform === 'darwin' && previous !== null && await loadedLaunchAgent(plan.name);
  let bootedOut = false;
  await writePrivateFile(plan.file, plan.content);
  try {
    if (plan.platform === 'win32') await command(plan.command, plan.args);
    else if (plan.platform === 'darwin') {
      if (wasLoaded) {
        await command('launchctl', ['bootout', `gui/${process.getuid?.() ?? 0}`, plan.file]);
        bootedOut = true;
      }
      await command(plan.command, plan.args);
    } else {
      let handler = '';
      try { handler = (await runFile('xdg-mime', ['query', 'default', 'x-scheme-handler/obsidian'], { timeout: 20_000 })).stdout.trim(); }
      catch { /* Show the same setup instruction below. */ }
      if (!handler) throw new Error(t('Obsidian is not registered to open obsidian:// links on this Linux computer. Register its desktop app first.'));
      await writePrivateFile(plan.serviceFile!, plan.serviceContent!);
      const desktopVars = ['DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY', 'DBUS_SESSION_BUS_ADDRESS', 'XDG_CURRENT_DESKTOP'].filter((name) => process.env[name]);
      if (desktopVars.length) await command('systemctl', ['--user', 'import-environment', ...desktopVars]);
      await command('systemctl', ['--user', 'daemon-reload']);
      await command(plan.command, plan.args);
      await command('systemctl', ['--user', 'restart', `${plan.name}.timer`]);
    }
  } catch (error) {
    const failed: string[] = [];
    const restore = async (step: () => Promise<void>): Promise<void> => {
      try { await step(); } catch (failure) { failed.push((failure as Error).message); }
    };
    if (plan.platform === 'darwin' && (bootedOut || !wasLoaded) && await loadedLaunchAgent(plan.name)) {
      await restore(() => command('launchctl', ['bootout', `gui/${process.getuid?.() ?? 0}`, plan.file]));
    }
    if (plan.platform === 'linux' && previous === null) {
      await restore(() => command('systemctl', ['--user', 'disable', '--now', `${plan.name}.timer`]));
    }
    await restore(() => previous === null ? rm(plan.file, { force: true }) : writePrivateFile(plan.file, previous));
    if (plan.platform === 'darwin' && bootedOut) {
      await restore(() => command('launchctl', ['bootstrap', `gui/${process.getuid?.() ?? 0}`, plan.file]));
    }
    if (plan.platform === 'linux') {
      await restore(() => previousService === null ? rm(plan.serviceFile!, { force: true }) : writePrivateFile(plan.serviceFile!, previousService));
      await restore(() => command('systemctl', ['--user', 'daemon-reload']));
      if (previous !== null) await restore(() => command('systemctl', ['--user', 'restart', `${plan.name}.timer`]));
    }
    if (failed.length) throw new Error(`${(error as Error).message} Could not fully restore the previous computer schedule: ${failed.join(' ')}`);
    throw error;
  }
}

export async function removeSystemJob(job: ScheduledJob, vaultName: string, vaultPath: string): Promise<void> {
  const plan = systemJobPlan(job, vaultName, vaultPath);
  if (plan.platform === 'win32') await command('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$task = Get-ScheduledTask -TaskName ${ps(plan.name)} -ErrorAction SilentlyContinue; if ($task) { Unregister-ScheduledTask -TaskName ${ps(plan.name)} -Confirm:$false }`]);
  else if (plan.platform === 'darwin') {
    if (await loadedLaunchAgent(plan.name)) await command('launchctl', ['bootout', `gui/${process.getuid?.() ?? 0}`, plan.file]);
  } else await command('systemctl', ['--user', 'disable', '--now', `${plan.name}.timer`]);
  await rm(plan.file, { force: true });
  if (plan.platform === 'linux') {
    await rm(plan.serviceFile!, { force: true });
    await command('systemctl', ['--user', 'daemon-reload']);
  }
}

/** Fires the registered task now so the person can test the OS-to-Obsidian handoff. */
export async function testSystemJob(job: ScheduledJob, vaultName: string, vaultPath: string): Promise<void> {
  const plan = systemJobPlan(job, vaultName, vaultPath);
  if (plan.platform === 'win32') await command('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Start-ScheduledTask -TaskName ${ps(plan.name)} -ErrorAction Stop`]);
  else if (plan.platform === 'darwin') await command('launchctl', ['kickstart', `gui/${process.getuid?.() ?? 0}/${plan.name}`]);
  else await command('systemctl', ['--user', 'start', plan.serviceFile ? path.basename(plan.serviceFile) : `${plan.name}.service`]);
}
