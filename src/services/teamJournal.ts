// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
export type Tone = 'strength' | 'concern' | 'neutral';
export const TONES: Tone[] = [];
export interface TeamNote {
    id: string;
    date: string;
    category: string;
    tone: Tone;
    text: string;
    dateBasis?: 'stated' | 'inferred' | 'assumed';
    original?: string;
    objective?: string;
    ai?: string;
}
export interface FollowUp {
    id: string;
    text: string;
    due?: string;
    done: boolean;
    list_id?: string;
}
export interface Rating {
    id: string;
    period: string;
    category: string;
    rating: string;
    why?: string;
}
export interface TrainingLine {
    id: string;
    date: string;
    type: string;
    name: string;
    detail?: string;
}
export interface PersonRecord {
    name: string;
    role?: string;
    objectives: string[];
    jobDescription?: string;
    notes: TeamNote[];
    followUps: FollowUp[];
    ratings: Rating[];
    career: string[];
    training: TrainingLine[];
    development: string[];
}
export interface TeamConfig {
    peopleNotesStore?: 'year-notes' | 'legacy';
    folder: string;
    rosterNote?: string;
    categories: string[];
    scale: string[];
    period: 'quarter' | 'half' | 'year';
    fiscalYearStart: number;
}
export const DEFAULT_TEAM_CONFIG: TeamConfig = {
  peopleNotesStore: 'year-notes',
  folder: 'Team',
  categories: ['Quality of work', 'Collaboration', 'Ownership', 'Growth'],
  scale: ['Below expectations', 'Meets expectations', 'Exceeds expectations'],
  period: 'quarter',
  // US federal fiscal year (October to September).
  fiscalYearStart: 10,
};
export function normalizeTeamConfig(raw: Partial<TeamConfig> | undefined): TeamConfig {
  const clean = (list: unknown, fallback: string[]) => {
    const items = Array.isArray(list) ? list.map((v) => String(v).trim()).filter(Boolean) : [];
    return items.length >= 2 ? [...new Set(items)].slice(0, 6) : fallback;
  };
  return {
    peopleNotesStore: raw?.peopleNotesStore === 'legacy' ? 'legacy' : 'year-notes',
    folder: (raw?.folder ?? '').trim().replace(/^\/+|\/+$/g, '') || DEFAULT_TEAM_CONFIG.folder,
    rosterNote: raw?.rosterNote?.trim() || undefined,
    categories: clean(raw?.categories, DEFAULT_TEAM_CONFIG.categories),
    scale: clean(raw?.scale, DEFAULT_TEAM_CONFIG.scale),
    period: raw?.period === 'half' || raw?.period === 'year' ? raw.period : 'quarter',
    fiscalYearStart: normalizeFiscalStart(raw?.fiscalYearStart),
  };
}
export function normalizeFiscalStart(value: unknown): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 12 ? n : DEFAULT_TEAM_CONFIG.fiscalYearStart;
}
export function newId(): string;
export function newId(..._args: any[]): any { return undefined; }
export function fiscalYearOf(date: string, fiscalYearStart = DEFAULT_TEAM_CONFIG.fiscalYearStart): number {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7)) || 1;
  return fiscalYearStart === 1 || month < fiscalYearStart ? year : year + 1;
}
export function periodOf(date: string, period: TeamConfig['period'], fiscalYearStart?: number): string;
export function periodOf(..._args: any[]): any { return undefined; }
export function fiscalYearLabel(period: string): string | null;
export function fiscalYearLabel(..._args: any[]): any { return undefined; }
export function periodRange(label: string, fiscalYearStart?: number): {
    from: string;
    to: string;
} | null;
export function periodRange(..._args: any[]): any { return undefined; }
export function parseRoster(markdown: string): {
    name: string;
    role?: string;
}[];
export function parseRoster(..._args: any[]): any { return undefined; }
export interface NameMatch {
    match?: string;
    candidates: string[];
}
export function splitPeople(input: string): string[];
export function splitPeople(..._args: any[]): any { return undefined; }
export function resolvePerson(input: string, roster: string[]): NameMatch;
export function resolvePerson(..._args: any[]): any { return undefined; }
export function parsePersonNote(markdown: string, fallbackName: string): PersonRecord;
export function parsePersonNote(..._args: any[]): any { return undefined; }
export function newPersonNote(name: string, role?: string): string;
export function newPersonNote(..._args: any[]): any { return undefined; }
export interface TeamProfile {
    role?: string;
    categories: {
        name: string;
        definition?: string;
    }[];
    scale: {
        level: string;
        definition?: string;
    }[];
    goals: {
        goal: string;
        measure?: string;
    }[];
}
export const TEAM_PROFILE_FILE = 'Team profile.md';
export function parseTeamProfile(markdown: string, config: TeamConfig): TeamProfile;
export function parseTeamProfile(..._args: any[]): any { return undefined; }
export function newTeamProfileNote(config: TeamConfig): string;
export function newTeamProfileNote(..._args: any[]): any { return undefined; }
export function missingSetup(profile: TeamProfile, records: PersonRecord[]): string[];
export function missingSetup(..._args: any[]): any { return undefined; }
export function appendToSection(markdown: string, heading: string, entry: string): string;
export function appendToSection(..._args: any[]): any { return undefined; }
export function formatNote(note: TeamNote): string;
export function formatNote(..._args: any[]): any { return undefined; }
export function formatFollowUp(f: FollowUp): string;
export function formatFollowUp(..._args: any[]): any { return undefined; }
export function formatRating(r: Rating): string;
export function formatRating(..._args: any[]): any { return undefined; }
export function personFileName(name: string): string;
export function personFileName(..._args: any[]): any { return undefined; }
export function sensitiveTerms(text: string): string[];
export function sensitiveTerms(..._args: any[]): any { return undefined; }
export function characterTerms(text: string): string[];
export function characterTerms(..._args: any[]): any { return undefined; }
export interface RecordCheck {
    level: 'check' | 'info';
    text: string;
}
export function evidenceByCategory(record: PersonRecord, categories: string[], period: string, fiscalYearStart?: number): Record<string, {
    strength: number;
    concern: number;
    neutral: number;
}>;
export function evidenceByCategory(..._args: any[]): any { return undefined; }
export function ratingMismatches(record: PersonRecord, period: string, scale: string[], fiscalYearStart?: number): string[];
export function ratingMismatches(..._args: any[]): any { return undefined; }
export function recordChecks(record: PersonRecord, categories: string[], period: string, today: string, scale?: string[], fiscalYearStart?: number): RecordCheck[];
export function recordChecks(..._args: any[]): any { return undefined; }
export function quietPeople(records: PersonRecord[], today: string, days?: number): string[];
export function quietPeople(..._args: any[]): any { return undefined; }
export function yearsOnRecord(record: PersonRecord, fiscalYearStart?: number): {
    fiscal_year: string;
    notes: number;
    strengths: number;
    concerns: number;
    ratings: number;
    training: number;
}[];
export function yearsOnRecord(..._args: any[]): any { return undefined; }
export function inferNoteDate(text: string, today: string): {
    date: string;
    phrase: string;
} | null;
export function inferNoteDate(..._args: any[]): any { return undefined; }
export function noteDateFor(draft: {
    date?: string;
    text: string;
    original?: string;
}, today: string): {
    date: string;
    basis: 'stated' | 'inferred' | 'assumed';
    phrase?: string;
};
export function noteDateFor(..._args: any[]): any { return undefined; }
