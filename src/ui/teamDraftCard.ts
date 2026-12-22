// marginalia-free-stand-in
// This part of Marginalia is in the Pro download, not in Free.
// @ts-nocheck
import type { FollowUp, TeamConfig, TeamNote } from '../services/teamJournal';
import type { Team } from '../services/teamStore';
export interface NoteDraft {
    person: string;
    date?: string;
    date_basis?: 'stated' | 'inferred';
    category?: string;
    tone?: string;
    text: string;
    original?: string;
    objective?: string;
    follow_ups?: {
        text: string;
        due?: string;
    }[];
    questions?: string[];
    ai?: string;
    behavior_rewrite?: string;
}
export interface RatingDraft {
    person: string;
    period?: string;
    category: string;
    rating: string;
    why?: string;
}
export interface CardContext {
    team: Team;
    config: TeamConfig;
    today: string;
    live: boolean;
    saveNote: (name: string, note: TeamNote, followUps: FollowUp[]) => Promise<string>;
    saveRating: (name: string, rating: {
        id: string;
        period: string;
        category: string;
        rating: string;
        why: string;
    }) => Promise<string>;
    openFile: (absolutePath: string, person?: string) => void;
    trackFollowUps?: (name: string, note: TeamNote, followUps: FollowUp[]) => Promise<string[]>;
    askAbout?: (prompt: string) => void;
}
export function draftId(parts: string[]): string;
export function draftId(..._args: any[]): any { return undefined; }
export function renderNoteCard(container: HTMLElement, draft: NoteDraft, ctx: CardContext): void;
export function renderNoteCard(..._args: any[]): any { return undefined; }
export function renderRatingCard(container: HTMLElement, draft: RatingDraft, ctx: CardContext): void;
export function renderRatingCard(..._args: any[]): any { return undefined; }
