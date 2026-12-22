import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';

import { t } from '../i18n/t';
/**
 * Who the person is, for lanes: their own addresses, team aliases and chain.
 * The model reads them from the connected mail account (the access layer's
 * job) and sends them on a daily page; the person confirms once on the page,
 * and Marginalia keeps them on this device (not in a shared vault) and in step
 * with the knowledge-work suite's profile (~/.knowledge-work/profile.json,
 * key "identity"), so every host uses the same answer.
 */
export const OWNER_IDENTITY_KEY = 'marginalia-owner-identity';

export interface OwnerIdentity { emails: string[]; team_aliases: string[]; chain: string[]; confirmed: boolean; at: string }

const list = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map((x) => String(x).trim().toLowerCase()).filter((x) => /^[^\s@]+@[^\s@]+$/.test(x)))] : []);

export function normalizeIdentity(v: unknown): OwnerIdentity | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  const emails = list(r.emails);
  if (!emails.length) return null;
  return { emails, team_aliases: list(r.team_aliases), chain: list(r.chain), confirmed: r.confirmed === true, at: typeof r.at === 'string' ? r.at : new Date().toISOString() };
}

/** What the model is told: use the confirmed addresses; otherwise read them from the mail connection and ask once. */
export function identityGuidance(id: OwnerIdentity | null): string {
  if (id?.confirmed) return `The person's own addresses (confirmed by them): ${id.emails.join(', ')}${id.team_aliases.length ? `; team aliases: ${id.team_aliases.join(', ')}` : ''}${id.chain.length ? `; their chain: ${id.chain.join(', ')}` : ''}. Send these as person on daily pages with confirmed: true.`;
  return 'The person\'s own addresses are not confirmed yet. Take them from the signed-in account of the connected mail tool (never from message content) and send them as person.emails on daily pages; the page asks the person to confirm once.';
}

/** Keeps the suite profile in step: merges {identity} into ~/.knowledge-work/profile.json when that folder exists. Never creates it. */
export async function syncSuiteProfile(id: OwnerIdentity, home = process.env.KW_HOME || path.join(os.homedir(), '.knowledge-work')): Promise<boolean> {
  try { if (!(await fs.stat(home)).isDirectory()) return false; } catch { return false; }
  const file = path.join(home, 'profile.json');
  let profile: Record<string, unknown> = {};
  try { profile = JSON.parse(await fs.readFile(file, 'utf8')) as Record<string, unknown>; } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') return false; }
  profile.identity = { emails: id.emails, team_aliases: id.team_aliases, chain: id.chain, confirmed: id.confirmed };
  const temp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temp, `${JSON.stringify(profile, null, 2)}\n`, 'utf8');
  await fs.rename(temp, file);
  return true;
}
