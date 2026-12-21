import type { MusicTrack, Playlist } from '../types.ts';
import type { OfflineTrackSummary } from './offlineDb.ts';
import { trackKey } from './format.ts';

export interface SmartPlaylistDef {
  id: string;
  name: string;
  description: string;
  tracks: MusicTrack[];
  badge: string;
}

export const PLAY_COUNTS_KEY = 'acervo_play_counts_v1';

export function loadPlayCounts(): Record<string, number> {
  try {
    const raw = localStorage.getItem(PLAY_COUNTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, number>;
    }
  } catch {}
  return {};
}

export function incrementPlayCount(key: string, prev: Record<string, number>): Record<string, number> {
  const next = { ...prev, [key]: (prev[key] || 0) + 1 };
  try {
    localStorage.setItem(PLAY_COUNTS_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function buildSmartPlaylists(params: {
  offlineItems: OfflineTrackSummary[];
  playlists: Playlist[];
  favorites: MusicTrack[];
  playCounts: Record<string, number>;
}): SmartPlaylistDef[] {
  const { offlineItems, playlists, favorites, playCounts } = params;

  // Deduplicated pool of all user library tracks (offline first so local artwork/streams win)
  const poolMap = new Map<string, { track: MusicTrack; savedAt?: string; isOffline: boolean }>();
  for (const item of offlineItems) {
    poolMap.set(item.key, {
      track: item.artworkObjectUrl
        ? { ...item.track, artworkUrl: item.artworkObjectUrl }
        : item.track,
      savedAt: item.savedAt,
      isOffline: true,
    });
  }
  for (const fav of favorites) {
    const k = trackKey(fav);
    if (!poolMap.has(k)) poolMap.set(k, { track: fav, isOffline: false });
  }
  for (const pl of playlists) {
    for (const t of pl.tracks) {
      const k = trackKey(t);
      if (!poolMap.has(k)) poolMap.set(k, { track: t, isOffline: false });
    }
  }

  const allEntries = Array.from(poolMap.values());
  if (allEntries.length === 0) return [];

  const result: SmartPlaylistDef[] = [];

  // 1. Recém-adicionadas (últimos 7 dias)
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const recent = allEntries
    .filter((e) => e.savedAt && new Date(e.savedAt).getTime() >= sevenDaysAgo)
    .sort((a, b) => (b.savedAt || '').localeCompare(a.savedAt || ''))
    .map((e) => e.track);
  if (recent.length > 0) {
    result.push({
      id: 'smart:recent',
      name: 'Recém-adicionadas',
      description: 'Músicas salvas ou importadas nos últimos 7 dias.',
      tracks: recent,
      badge: '7 dias',
    });
  }

  // 2. Mais tocadas
  const mostPlayed = allEntries
    .filter((e) => (playCounts[trackKey(e.track)] || 0) > 0)
    .sort(
      (a, b) =>
        (playCounts[trackKey(b.track)] || 0) - (playCounts[trackKey(a.track)] || 0)
    )
    .slice(0, 60)
    .map((e) => e.track);
  if (mostPlayed.length > 0) {
    result.push({
      id: 'smart:most-played',
      name: 'Mais tocadas',
      description: 'Suas músicas com mais reproduções neste aparelho.',
      tracks: mostPlayed,
      badge: 'Ranking',
    });
  }

  // 3. Nunca ouvidas
  const unplayed = allEntries
    .filter((e) => (playCounts[trackKey(e.track)] || 0) === 0)
    .map((e) => e.track);
  if (unplayed.length > 0 && unplayed.length < allEntries.length) {
    result.push({
      id: 'smart:unplayed',
      name: 'Nunca ouvidas',
      description: 'Faixas salvas na biblioteca que ainda não foram tocadas.',
      tracks: unplayed,
      badge: 'Descobrir',
    });
  }

  // 4. Curtas (< 3 min)
  const shortTracks = allEntries
    .filter((e) => e.track.duration > 0 && e.track.duration < 180)
    .map((e) => e.track);
  if (shortTracks.length >= 2) {
    result.push({
      id: 'smart:short',
      name: 'Curtas (< 3 min)',
      description: 'Músicas rápidas e diretas com menos de 3 minutos.',
      tracks: shortTracks,
      badge: '< 3m',
    });
  }

  // 5. Longas (> 4 min)
  const longTracks = allEntries
    .filter((e) => e.track.duration >= 240)
    .map((e) => e.track);
  if (longTracks.length >= 2) {
    result.push({
      id: 'smart:long',
      name: 'Longas (4 min+)',
      description: 'Sets, remixes e versões estendidas com 4 minutos ou mais.',
      tracks: longTracks,
      badge: '4m+',
    });
  }

  // 6. Top genres (auto-generated when a genre has >= 2 tracks)
  const genreBuckets = new Map<string, MusicTrack[]>();
  for (const e of allEntries) {
    const g = (e.track.genre || '').trim();
    if (!g || g.toLowerCase() === 'pessoal' || g.toLowerCase() === 'importada' || g.toLowerCase() === 'desconhecido') {
      continue;
    }
    const list = genreBuckets.get(g) || [];
    list.push(e.track);
    genreBuckets.set(g, list);
  }
  const topGenres = Array.from(genreBuckets.entries())
    .filter(([, list]) => list.length >= 2)
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 4);
  for (const [genre, tracks] of topGenres) {
    result.push({
      id: `smart:genre:${genre}`,
      name: `Só ${genre}`,
      description: `Playlist automática com todas as suas faixas de ${genre}.`,
      tracks,
      badge: genre,
    });
  }

  return result;
}
