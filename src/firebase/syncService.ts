import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import type { DownloadHistoryEntry, MusicTrack, Playlist, TrackSource } from '../types.ts';
import { OperationType, db, handleFirestoreError } from './config.ts';

function toSafeDocId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || `id_${Date.now()}`;
}

function normalizeSource(raw: unknown): TrackSource {
  if (raw === 'archive' || raw === 'youtube') return raw;
  return 'audius';
}

function toCompactTrack(track: MusicTrack): Record<string, string | number> {
  const out: Record<string, string | number> = {
    id: String(track.id).slice(0, 120),
    source: normalizeSource(track.source),
    title: String(track.title || 'Sem título').slice(0, 180),
    artist: String(track.artist || 'Artista Independente').slice(0, 120),
    album: String(track.album || '').slice(0, 180),
    genre: String(track.genre || 'Geral').slice(0, 80),
    duration: Math.max(0, Math.min(7200, Math.round(track.duration || 0))),
    bitrateLabel: String(track.bitrateLabel || 'MP3 320 kbps').slice(0, 40),
  };
  if (typeof track.year === 'number' && track.year >= 1900 && track.year <= 2030) {
    out.year = Math.round(track.year);
  }
  if (track.artworkUrl && !track.artworkUrl.startsWith('blob:')) {
    out.artworkUrl = String(track.artworkUrl).slice(0, 300);
  }
  if (track.archiveFile) out.archiveFile = String(track.archiveFile).slice(0, 240);
  return out;
}

function fromCompactTrack(raw: Record<string, unknown>): MusicTrack {
  const source = normalizeSource(raw.source);
  const id = String(raw.id || '');
  const isYt = source === 'youtube';
  return {
    id,
    source,
    title: String(raw.title || 'Sem título'),
    artist: String(raw.artist || 'Artista Independente'),
    album: String(raw.album || ''),
    genre: String(raw.genre || (isYt ? 'YouTube' : 'Geral')),
    year: typeof raw.year === 'number' ? raw.year : null,
    duration: Number(raw.duration || 0),
    bitrateLabel: String(raw.bitrateLabel || (isYt ? 'Streaming YouTube' : 'MP3 320 kbps')),
    artworkUrl:
      typeof raw.artworkUrl === 'string'
        ? raw.artworkUrl
        : isYt
          ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
          : `/api/artwork/${source}/${encodeURIComponent(id)}`,
    streamUrl: isYt ? '' : `/api/stream/${source}/${encodeURIComponent(id)}`,
    downloadUrl: isYt ? '' : `/api/download/track/${source}/${encodeURIComponent(id)}`,
    externalUrl: isYt ? `https://www.youtube.com/watch?v=${id}` : undefined,
    archiveFile: typeof raw.archiveFile === 'string' ? raw.archiveFile : undefined,
    isOriginal: true,
  };
}

export async function loadCloudPlaylists(uid: string): Promise<Playlist[]> {
  const path = `users/${uid}/playlists`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const tracks = Array.isArray(data.tracks)
        ? data.tracks.map((t) => fromCompactTrack(t as Record<string, unknown>))
        : [];
      const created = data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString();
      const updated = data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : created;
      return {
        id: d.id,
        name: String(data.name || 'Playlist'),
        description: String(data.description || ''),
        createdAt: created,
        updatedAt: updated,
        tracks,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveCloudPlaylist(uid: string, playlist: Playlist, isUpdate = false): Promise<void> {
  const safeId = toSafeDocId(playlist.id);
  const path = `users/${uid}/playlists/${safeId}`;
  const tracksBounded = playlist.tracks
    .filter((t) => t.source !== 'local')
    .slice(0, 100)
    .map(toCompactTrack);
  try {
    if (isUpdate) {
      await setDoc(
        doc(db, `users/${uid}/playlists`, safeId),
        {
          name: playlist.name.trim().slice(0, 80) || 'Playlist',
          description: (playlist.description || '').trim().slice(0, 200),
          trackCount: tracksBounded.length,
          tracks: tracksBounded,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } else {
      await setDoc(doc(db, `users/${uid}/playlists`, safeId), {
        ownerId: uid,
        name: playlist.name.trim().slice(0, 80) || 'Playlist',
        description: (playlist.description || '').trim().slice(0, 200),
        trackCount: tracksBounded.length,
        tracks: tracksBounded,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, isUpdate ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteCloudPlaylist(uid: string, playlistId: string): Promise<void> {
  const safeId = toSafeDocId(playlistId);
  const path = `users/${uid}/playlists/${safeId}`;
  try {
    await deleteDoc(doc(db, `users/${uid}/playlists`, safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function loadCloudFavorites(uid: string): Promise<MusicTrack[]> {
  const path = `users/${uid}/favorites`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return fromCompactTrack({ ...data, id: data.trackId });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addCloudFavorite(uid: string, track: MusicTrack): Promise<void> {
  if (track.source === 'local') return;
  const favId = toSafeDocId(`${track.source}_${track.id}`);
  const path = `users/${uid}/favorites/${favId}`;
  const payload: Record<string, unknown> = {
    ownerId: uid,
    trackId: String(track.id).slice(0, 120),
    source: normalizeSource(track.source),
    title: String(track.title || 'Sem título').slice(0, 180),
    artist: String(track.artist || 'Artista Independente').slice(0, 120),
    album: String(track.album || '').slice(0, 180),
    genre: String(track.genre || 'Geral').slice(0, 80),
    duration: Math.max(0, Math.min(7200, Math.round(track.duration || 0))),
    bitrateLabel: String(track.bitrateLabel || 'MP3 320 kbps').slice(0, 40),
    createdAt: serverTimestamp(),
  };
  if (typeof track.year === 'number' && track.year >= 1900 && track.year <= 2030) {
    payload.year = Math.round(track.year);
  }
  if (track.artworkUrl) payload.artworkUrl = String(track.artworkUrl).slice(0, 300);
  if (track.archiveFile) payload.archiveFile = String(track.archiveFile).slice(0, 240);

  try {
    await setDoc(doc(db, `users/${uid}/favorites`, favId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function removeCloudFavorite(uid: string, track: Pick<MusicTrack, 'source' | 'id'>): Promise<void> {
  const favId = toSafeDocId(`${track.source}_${track.id}`);
  const path = `users/${uid}/favorites/${favId}`;
  try {
    await deleteDoc(doc(db, `users/${uid}/favorites`, favId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function loadCloudDownloads(uid: string): Promise<DownloadHistoryEntry[]> {
  const path = `users/${uid}/downloads`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const downloadedAt = data.downloadedAt?.toDate
          ? data.downloadedAt.toDate().toISOString()
          : new Date().toISOString();
        return {
          id: d.id,
          trackId: String(data.trackId || ''),
          source: normalizeSource(data.source),
          title: String(data.title || ''),
          artist: String(data.artist || ''),
          genre: String(data.genre || 'Geral'),
          format: data.format === 'ZIP' ? 'ZIP' : 'MP3',
          downloadedAt,
        } as DownloadHistoryEntry;
      })
      .sort((a, b) => b.downloadedAt.localeCompare(a.downloadedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addCloudDownload(uid: string, entry: DownloadHistoryEntry): Promise<void> {
  if (entry.source === 'local') return;
  const docId = toSafeDocId(entry.id);
  const path = `users/${uid}/downloads/${docId}`;
  try {
    await setDoc(doc(db, `users/${uid}/downloads`, docId), {
      ownerId: uid,
      trackId: String(entry.trackId).slice(0, 120),
      source: normalizeSource(entry.source),
      title: String(entry.title).slice(0, 180),
      artist: String(entry.artist).slice(0, 120),
      genre: String(entry.genre).slice(0, 80),
      format: entry.format === 'ZIP' ? 'ZIP' : 'MP3',
      downloadedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}
