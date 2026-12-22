// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { FollowUp, PersonRecord, Rating, TeamConfig, TeamNote, TeamProfile } from './teamJournal';
export interface Team {
    profile: TeamProfile;
    names: string[];
    roles: Record<string, string>;
    records: PersonRecord[];
    files: Record<string, string>;
    storage?: {
        canonical: 'year-notes' | 'legacy';
        native_file: string;
        legacy_folder: string;
    };
}
export function loadTeam(vaultBase: string, config: TeamConfig): Promise<Team>;
export async function loadTeam(..._args: any[]): any { return undefined; }
export function saveTeamNote(vaultBase: string, config: TeamConfig, team: Team, name: string, note: TeamNote, followUps: FollowUp[]): Promise<string>;
export async function saveTeamNote(..._args: any[]): any { return undefined; }
export function saveRating(vaultBase: string, config: TeamConfig, team: Team, name: string, rating: Rating): Promise<string>;
export async function saveRating(..._args: any[]): any { return undefined; }
export function ensureTeamProfile(vaultBase: string, config: TeamConfig): Promise<string>;
export async function ensureTeamProfile(..._args: any[]): any { return undefined; }
export function journalView(team: Team, config: TeamConfig, today: string, opts?: {
    person?: string;
    period?: string;
}): Record<string, unknown>;
export function journalView(..._args: any[]): any { return undefined; }
export const DEFAULT_ROSTER_NOTE = 'People/My team';
export function addToRoster(vaultBase: string, config: TeamConfig, name: string): Promise<string | null>;
export async function addToRoster(..._args: any[]): any { return undefined; }
