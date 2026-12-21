import type { MusicTrack } from '../types.ts';
import { cleanTrackMetadata } from './offlineDb.ts';
import { normalizeSearchText } from './trackFilterSort.ts';

export interface DuplicateGroup<T> {
  signature: string;
  label: string;
  keep: T;
  duplicates: T[];
}

export function buildDuplicateSignature(track: MusicTrack): string {
  const cleaned = cleanTrackMetadata(track.title || '', track.artist || '');
  const titleNorm = normalizeSearchText(cleaned.title).replace(/[^a-z0-9]+/g, ' ').trim();
  const artistNorm = normalizeSearchText(cleaned.artist)
    .replace(/\barquivo local\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  if (!titleNorm) return '';
  if (artistNorm) return `${titleNorm}::${artistNorm}`;
  return titleNorm;
}

export function findDuplicateTracks<T>(
  items: T[],
  getTrack: (item: T) => MusicTrack,
  getKey: (item: T) => string,
  getScore?: (item: T) => number
): {
  groups: DuplicateGroup<T>[];
  duplicateKeys: Set<string>;
  totalDuplicates: number;
} {
  const bySig = new Map<string, T[]>();
  const seenKeys = new Set<string>();
  const exactDupes: T[] = [];

  for (const item of items) {
    const key = getKey(item);
    if (seenKeys.has(key)) {
      exactDupes.push(item);
      continue;
    }
    seenKeys.add(key);

    const sig = buildDuplicateSignature(getTrack(item));
    if (!sig) continue;
    const list = bySig.get(sig) || [];
    list.push(item);
    bySig.set(sig, list);
  }

  const groups: DuplicateGroup<T>[] = [];
  const duplicateKeys = new Set<string>();

  for (const [signature, list] of bySig.entries()) {
    if (list.length < 2) continue;

    const ranked = [...list].sort((a, b) => {
      const sa = getScore ? getScore(a) : (getTrack(a).artworkUrl ? 10 : 0);
      const sb = getScore ? getScore(b) : (getTrack(b).artworkUrl ? 10 : 0);
      return sb - sa;
    });

    const keep = ranked[0];
    const duplicates = ranked.slice(1);
    const keepTrack = getTrack(keep);

    for (const dup of duplicates) {
      duplicateKeys.add(getKey(dup));
    }

    groups.push({
      signature,
      label: `${keepTrack.title}${keepTrack.artist && keepTrack.artist !== 'Arquivo Local' ? ` — ${keepTrack.artist}` : ''}`,
      keep,
      duplicates,
    });
  }

  const totalDuplicates = groups.reduce((acc, g) => acc + g.duplicates.length, 0) + exactDupes.length;
  return { groups, duplicateKeys, totalDuplicates };
}
