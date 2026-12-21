import type { MusicTrack } from '../types.ts';
import { trackKey } from './format.ts';

export interface RecentPlayEntry {
  track: MusicTrack;
  playedAt: string; // ISO string
}

export const RECENT_PLAYS_KEY = 'acervo_recent_plays_v1';
const MAX_RECENT_PLAYS = 100;

export function loadRecentPlays(): RecentPlayEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_PLAYS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RecentPlayEntry =>
          Boolean(
            item &&
              typeof item === 'object' &&
              (item as RecentPlayEntry).track?.id &&
              (item as RecentPlayEntry).track?.source &&
              typeof (item as RecentPlayEntry).playedAt === 'string'
          )
      )
      .slice(0, MAX_RECENT_PLAYS);
  } catch {
    return [];
  }
}

export function recordRecentPlay(
  track: MusicTrack,
  prev: RecentPlayEntry[]
): RecentPlayEntry[] {
  const key = trackKey(track);
  const next: RecentPlayEntry[] = [
    { track, playedAt: new Date().toISOString() },
    ...prev.filter((entry) => trackKey(entry.track) !== key),
  ].slice(0, MAX_RECENT_PLAYS);
  try {
    localStorage.setItem(RECENT_PLAYS_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function clearRecentPlaysStorage(): void {
  try {
    localStorage.removeItem(RECENT_PLAYS_KEY);
  } catch {}
}
