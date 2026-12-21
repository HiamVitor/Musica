import type { MusicTrack } from '../types.ts';

export type TrackListSort =
  | 'default'
  | 'date_desc'
  | 'date_asc'
  | 'title_asc'
  | 'title_desc'
  | 'artist_asc'
  | 'genre_asc';

export const TRACK_LIST_SORT_OPTIONS: Array<{ value: TrackListSort; label: string }> = [
  { value: 'date_desc', label: 'Data (mais recentes)' },
  { value: 'date_asc', label: 'Data (mais antigas)' },
  { value: 'title_asc', label: 'A–Z (título)' },
  { value: 'title_desc', label: 'Z–A (título)' },
  { value: 'artist_asc', label: 'Artista (A–Z)' },
  { value: 'genre_asc', label: 'Gênero (A–Z)' },
];

export function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function matchesSearchFields(query: string, fields: Array<string | number | null | undefined>): boolean {
  const q = normalizeSearchText(query);
  if (!q) return true;
  const tokens = q.split(/\s+/).filter(Boolean);
  const haystack = normalizeSearchText(
    fields.filter((f) => f !== null && f !== undefined).join(' ')
  );
  return tokens.every((tok) => haystack.includes(tok));
}

export function matchesTrackSearch(track: MusicTrack, query: string): boolean {
  return matchesSearchFields(query, [
    track.title,
    track.artist,
    track.genre,
    track.album,
    track.year,
  ]);
}

function getDateValue(dateStr?: string | null, year?: number | null): number {
  if (dateStr) {
    const t = Date.parse(dateStr);
    if (!Number.isNaN(t)) return t;
  }
  if (year && Number.isFinite(year)) {
    return new Date(year, 0, 1).getTime();
  }
  return 0;
}

export function sortTracksByOption<T>(
  items: T[],
  sortBy: TrackListSort,
  getTrack: (item: T) => MusicTrack,
  getDate?: (item: T) => string | null | undefined
): T[] {
  if (sortBy === 'default') return items;

  const copy = items.map((item, idx) => ({ item, idx }));
  const cmpStr = (a: string, b: string) =>
    a.localeCompare(b, 'pt-BR', { sensitivity: 'base', numeric: true });

  copy.sort((a, b) => {
    const ta = getTrack(a.item);
    const tb = getTrack(b.item);

    switch (sortBy) {
      case 'title_asc':
        return cmpStr(ta.title || '', tb.title || '') || a.idx - b.idx;
      case 'title_desc':
        return cmpStr(tb.title || '', ta.title || '') || a.idx - b.idx;
      case 'artist_asc':
        return (
          cmpStr(ta.artist || '', tb.artist || '') ||
          cmpStr(ta.title || '', tb.title || '') ||
          a.idx - b.idx
        );
      case 'genre_asc':
        return (
          cmpStr(ta.genre || '', tb.genre || '') ||
          cmpStr(ta.artist || '', tb.artist || '') ||
          cmpStr(ta.title || '', tb.title || '') ||
          a.idx - b.idx
        );
      case 'date_desc': {
        const da = getDateValue(getDate?.(a.item), ta.year);
        const db = getDateValue(getDate?.(b.item), tb.year);
        if (da !== db) return db - da;
        return a.idx - b.idx;
      }
      case 'date_asc': {
        const da = getDateValue(getDate?.(a.item), ta.year);
        const db = getDateValue(getDate?.(b.item), tb.year);
        if (da !== db) return da - db;
        return b.idx - a.idx;
      }
      default:
        return a.idx - b.idx;
    }
  });

  return copy.map((c) => c.item);
}
