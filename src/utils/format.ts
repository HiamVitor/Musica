import type { MusicTrack, Playlist, ZipFolderLayout } from '../types.ts';
import { isKnownStaticHost, resolveDirectTrackStreamUrl } from './clientCatalog.ts';

export function trackKey(track: Pick<MusicTrack, 'source' | 'id' | 'archiveFile'>): string {
  return track.archiveFile ? `${track.source}:${track.id}:${track.archiveFile}` : `${track.source}:${track.id}`;
}

export function formatDuration(seconds: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatTotalDuration(tracks: MusicTrack[]): string {
  const sum = tracks.reduce((acc, t) => acc + (t.duration || 0), 0);
  if (sum === 0) return '0 min';
  const hours = Math.floor(sum / 3600);
  const mins = Math.round((sum % 3600) / 60);
  if (hours > 0) return `${hours}h ${mins}min`;
  return `${mins} min`;
}

export function sanitizeFolderPreview(name: string): string {
  const cleaned = (name || 'Geral')
    .replace(/[/\\<>:"|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'Geral';
}

export function folderPathForLayout(track: MusicTrack, layout: ZipFolderLayout): string {
  const g = sanitizeFolderPreview(track.genre || 'Geral');
  const a = sanitizeFolderPreview(track.artist || 'Artista Independente');
  const alb = sanitizeFolderPreview(track.album || 'Single');
  const yr = track.year ? String(track.year) : 'Sem ano';
  if (layout === 'artist_album') return `${a}/${alb}`;
  if (layout === 'year') return yr;
  if (layout === 'genre_artist') return `${g}/${a}`;
  return g;
}

export function groupTracksByLayout(
  tracks: MusicTrack[],
  layout: ZipFolderLayout
): Array<{ folder: string; tracks: MusicTrack[] }> {
  const map = new Map<string, MusicTrack[]>();
  for (const track of tracks) {
    const folder = folderPathForLayout(track, layout);
    const existing = map.get(folder);
    if (existing) existing.push(track);
    else map.set(folder, [track]);
  }
  return Array.from(map.entries())
    .map(([folder, items]) => ({ folder, tracks: items }))
    .sort((a, b) => a.folder.localeCompare(b.folder, 'pt-BR'));
}

export function groupTracksByGenre(tracks: MusicTrack[]): Array<{ genre: string; tracks: MusicTrack[] }> {
  const map = new Map<string, MusicTrack[]>();
  for (const track of tracks) {
    const g = track.genre?.trim() || 'Geral';
    const existing = map.get(g);
    if (existing) existing.push(track);
    else map.set(g, [track]);
  }
  return Array.from(map.entries())
    .map(([genre, items]) => ({ genre, tracks: items }))
    .sort((a, b) => b.tracks.length - a.tracks.length || a.genre.localeCompare(b.genre, 'pt-BR'));
}

export function groupTracksByYear(
  tracks: MusicTrack[]
): Array<{ label: string; sortYear: number; tracks: MusicTrack[] }> {
  const map = new Map<string, { sortYear: number; tracks: MusicTrack[] }>();
  for (const track of tracks) {
    const label = track.year ? String(track.year) : 'Sem ano';
    const sortYear = track.year || 0;
    const existing = map.get(label);
    if (existing) existing.tracks.push(track);
    else map.set(label, { sortYear, tracks: [track] });
  }
  return Array.from(map.entries())
    .map(([label, val]) => ({ label, sortYear: val.sortYear, tracks: val.tracks }))
    .sort((a, b) => b.sortYear - a.sortYear);
}

export function groupTracksByArtist(
  tracks: MusicTrack[]
): Array<{ artist: string; tracks: MusicTrack[]; coverUrl: string | null; years: string }> {
  const map = new Map<string, MusicTrack[]>();
  for (const track of tracks) {
    const a = track.artist?.trim() || 'Artista Independente';
    const existing = map.get(a);
    if (existing) existing.push(track);
    else map.set(a, [track]);
  }
  return Array.from(map.entries())
    .map(([artist, items]) => {
      const yrs = items
        .map((t) => t.year)
        .filter((y): y is number => typeof y === 'number')
        .sort((x, y) => x - y);
      let years = 'Catálogo atual';
      if (yrs.length === 1) years = String(yrs[0]);
      else if (yrs.length > 1)
        years = yrs[0] === yrs[yrs.length - 1] ? String(yrs[0]) : `${yrs[0]}–${yrs[yrs.length - 1]}`;
      return {
        artist,
        tracks: items,
        coverUrl: items.find((t) => t.artworkUrl)?.artworkUrl || null,
        years,
      };
    })
    .sort((a, b) => b.tracks.length - a.tracks.length || a.artist.localeCompare(b.artist, 'pt-BR'));
}

export function triggerSingleDownloadUrl(track: MusicTrack): string {
  if (track.downloadUrl && /^https?:\/\//i.test(track.downloadUrl)) {
    return track.downloadUrl;
  }
  if (isKnownStaticHost()) {
    return resolveDirectTrackStreamUrl(track);
  }
  const [basePath] = track.downloadUrl.split('?');
  const params = new URLSearchParams({
    title: track.title,
    artist: track.artist,
    genre: track.genre,
    album: track.album,
  });
  if (track.year) params.set('year', String(track.year));
  if (track.archiveFile) params.set('file', track.archiveFile);
  return `${basePath}?${params.toString()}`;
}

export function exportPlaylistAsJson(playlist: Playlist): void {
  const blob = new Blob([JSON.stringify(playlist, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFolderPreview(playlist.name)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function exportPlaylistAsM3u(playlist: Playlist): void {
  const lines = ['#EXTM3U'];
  for (const t of playlist.tracks) {
    const safeGenre = sanitizeFolderPreview(t.genre || 'Geral');
    const safeName = `${sanitizeFolderPreview(t.artist)} - ${sanitizeFolderPreview(t.title)}.mp3`;
    lines.push(`#EXTINF:${Math.round(t.duration || 0)},${t.artist} - ${t.title}`);
    lines.push(`${safeGenre}/${safeName}`);
  }
  const blob = new Blob([lines.join('\n') + '\n'], { type: 'audio/x-mpegurl;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFolderPreview(playlist.name)}.m3u8`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function parseImportedPlaylistJson(text: string): Playlist | null {
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Record<string, unknown>;
    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 80) : null;
    if (!name || !Array.isArray(obj.tracks)) return null;

    const validTracks: MusicTrack[] = [];
    for (const raw of obj.tracks.slice(0, 100)) {
      if (!raw || typeof raw !== 'object') continue;
      const t = raw as Record<string, unknown>;
      const id = typeof t.id === 'string' && /^[a-zA-Z0-9._-]{1,120}$/.test(t.id) ? t.id : null;
      const source = t.source === 'archive' ? 'archive' : t.source === 'audius' ? 'audius' : null;
      if (!id || !source || typeof t.title !== 'string' || typeof t.artist !== 'string') continue;
      validTracks.push({
        id,
        source,
        title: t.title.slice(0, 180),
        artist: t.artist.slice(0, 120),
        album: typeof t.album === 'string' ? t.album.slice(0, 180) : '',
        genre: typeof t.genre === 'string' ? t.genre.slice(0, 80) : 'Geral',
        year: typeof t.year === 'number' && t.year >= 1900 && t.year <= 2030 ? Math.round(t.year) : null,
        duration: Math.max(0, Number(t.duration || 0)),
        bitrateLabel: typeof t.bitrateLabel === 'string' ? t.bitrateLabel.slice(0, 40) : 'MP3 320 kbps',
        artworkUrl: `/api/artwork/${source}/${encodeURIComponent(id)}`,
        streamUrl: `/api/stream/${source}/${encodeURIComponent(id)}`,
        downloadUrl: `/api/download/track/${source}/${encodeURIComponent(id)}`,
        archiveFile: typeof t.archiveFile === 'string' ? t.archiveFile.slice(0, 240) : undefined,
        isOriginal: true,
      });
    }

    const now = new Date().toISOString();
    return {
      id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      description: typeof obj.description === 'string' ? obj.description.slice(0, 200) : '',
      createdAt: now,
      updatedAt: now,
      tracks: validTracks,
    };
  } catch {
    return null;
  }
}
