import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type DocumentSnapshot,
  type QuerySnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import type { DownloadHistoryEntry, MusicTrack, Playlist, TrackSource } from '../types.ts';
import type { AccentThemeId } from '../utils/accentTheme.ts';
import type { VisualizerStyle } from '../components/CircularVisualizer.tsx';
import {
  DEFAULT_CUSTOM_EQ,
  EQ_MAX_DB,
  EQ_MIN_DB,
  PREAMP_MAX_DB,
  PREAMP_MIN_DB,
  type EqGains,
  type EqPreset,
} from '../utils/equalizer.ts';
import type { RecentPlayEntry } from '../utils/recentPlays.ts';
import { OperationType, db, handleFirestoreError } from './config.ts';
import {
  isKnownStaticHost,
  resolveDirectTrackArtworkUrl,
  resolveDirectTrackStreamUrl,
} from '../utils/clientCatalog.ts';

export interface CloudSyncMeta {
  fromCache: boolean;
  hasPendingWrites: boolean;
}

export interface CloudUserPreferences {
  accentTheme: AccentThemeId;
  visualizerStyle: VisualizerStyle;
  eqPreset: EqPreset;
  customEqGains: EqGains;
  preampDb: number;
  eqBypass: boolean;
  skipSilence: boolean;
  updatedAt: string;
}

export interface CloudSnapshotResult<T> {
  data: T;
  meta: CloudSyncMeta;
}

export type CloudErrorCallback = (error: unknown) => void;

function toSafeDocId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || `id_${Date.now()}`;
}

function normalizeSource(raw: unknown): TrackSource {
  if (raw === 'archive' || raw === 'youtube') return raw;
  return 'audius';
}

function normalizeAccentTheme(raw: unknown): AccentThemeId {
  if (
    raw === 'royal' ||
    raw === 'ruby' ||
    raw === 'emerald' ||
    raw === 'purple' ||
    raw === 'white'
  ) {
    return raw;
  }
  return 'royal';
}

function normalizeVisualizerStyle(raw: unknown): VisualizerStyle {
  if (raw === 'disc' || raw === 'wave' || raw === 'pulse' || raw === 'bars') {
    return raw;
  }
  return 'disc';
}

function normalizeEqPreset(raw: unknown): EqPreset {
  if (
    raw === 'normal' ||
    raw === 'bass' ||
    raw === 'vocal' ||
    raw === 'rock' ||
    raw === 'electronic' ||
    raw === 'custom'
  ) {
    return raw;
  }
  return 'normal';
}

function normalizeEqGains(raw: unknown): EqGains {
  if (Array.isArray(raw) && raw.length === 6) {
    const cleaned = raw.map((v) => {
      const n = typeof v === 'number' && Number.isFinite(v) ? v : 0;
      return Math.max(EQ_MIN_DB, Math.min(EQ_MAX_DB, Math.round(n * 2) / 2));
    });
    return cleaned as EqGains;
  }
  return [...DEFAULT_CUSTOM_EQ] as EqGains;
}

function normalizePreamp(raw: unknown): number {
  const n = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
  return Math.max(PREAMP_MIN_DB, Math.min(PREAMP_MAX_DB, Math.round(n * 2) / 2));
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
  if (track.artworkUrl && !track.artworkUrl.startsWith('blob:') && !track.artworkUrl.startsWith('data:')) {
    out.artworkUrl = String(track.artworkUrl).slice(0, 300);
  }
  if (track.archiveFile) out.archiveFile = String(track.archiveFile).slice(0, 240);
  return out;
}

function buildOfflineDocId(
  source: string,
  trackId: string,
  archiveFile?: string
): string {
  if (!archiveFile) return toSafeDocId(`${source}_${trackId}`);
  let h = 0x811c9dc5;
  for (let i = 0; i < archiveFile.length; i++) {
    h ^= archiveFile.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  const suffix = (h >>> 0).toString(36).slice(0, 7);
  const head = `${source}_${trackId}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 110);
  return `${head}_${suffix}`;
}

export function getFriendlyCloudError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  let inner = raw;
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (typeof parsed?.error === 'string') inner = parsed.error;
  } catch {
    // not JSON-wrapped
  }
  const low = inner.toLowerCase();
  if (low.includes('quota exceeded') || low.includes('resource-exhausted')) {
    return 'Limite diário gratuito da nuvem atingido. Os dados continuam salvos neste aparelho e serão retomados após a renovação diária.';
  }
  if (low.includes('permission-denied') || low.includes('insufficient permissions')) {
    return 'Permissão negada na nuvem. Confirme que sua conta Google está com e-mail verificado e tente entrar novamente.';
  }
  if (low.includes('unavailable') || low.includes('offline') || low.includes('network')) {
    return 'Sem conexão com a nuvem no momento. Seus dados continuam salvos localmente.';
  }
  return 'Falha ao sincronizar com a nuvem. Toque em sincronizar para tentar novamente.';
}

function hydrateTrackUrls(base: MusicTrack): MusicTrack {
  if (base.source === 'youtube' || base.source === 'local') return base;
  if (!isKnownStaticHost()) return base;
  const directStream = resolveDirectTrackStreamUrl({
    ...base,
    streamUrl: base.streamUrl || `/api/stream/${base.source}/${encodeURIComponent(base.id)}`,
  });
  const directArt = resolveDirectTrackArtworkUrl(base);
  return {
    ...base,
    artworkUrl: directArt,
    streamUrl: directStream,
    downloadUrl: directStream,
  };
}

function fromCompactTrack(raw: Record<string, unknown>): MusicTrack {
  const source = normalizeSource(raw.source);
  const id = String(raw.id || '');
  const isYt = source === 'youtube';
  const track: MusicTrack = {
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
      typeof raw.artworkUrl === 'string' && raw.artworkUrl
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
  return hydrateTrackUrls(track);
}

function extractMeta(snap: QuerySnapshot | DocumentSnapshot): CloudSyncMeta {
  return {
    fromCache: snap.metadata.fromCache,
    hasPendingWrites: snap.metadata.hasPendingWrites,
  };
}

function mapPlaylistSnap(snap: QuerySnapshot): Playlist[] {
  return snap.docs
    .map((d) => {
      const data = d.data();
      const tracks = Array.isArray(data.tracks)
        ? data.tracks.map((t) => fromCompactTrack(t as Record<string, unknown>))
        : [];
      const created = data.createdAt?.toDate
        ? data.createdAt.toDate().toISOString()
        : new Date().toISOString();
      const updated = data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : created;
      return {
        id: d.id,
        name: String(data.name || 'Playlist'),
        description: String(data.description || ''),
        createdAt: created,
        updatedAt: updated,
        tracks,
      };
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function mapFavoriteSnap(snap: QuerySnapshot): MusicTrack[] {
  return snap.docs.map((d) => {
    const data = d.data();
    return fromCompactTrack({ ...data, id: data.trackId });
  });
}

function mapDownloadSnap(snap: QuerySnapshot): DownloadHistoryEntry[] {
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
}

function mapRecentPlaysSnap(snap: QuerySnapshot): RecentPlayEntry[] {
  return snap.docs
    .map((d) => {
      const data = d.data();
      const playedAt = data.playedAt?.toDate
        ? data.playedAt.toDate().toISOString()
        : new Date().toISOString();
      return {
        track: fromCompactTrack({ ...data, id: data.trackId }),
        playedAt,
      };
    })
    .sort((a, b) => b.playedAt.localeCompare(a.playedAt));
}

function mapPreferencesSnap(snap: DocumentSnapshot): CloudUserPreferences | null {
  if (!snap.exists()) return null;
  const data = snap.data();
  const updatedAt = data.updatedAt?.toDate
    ? data.updatedAt.toDate().toISOString()
    : new Date().toISOString();
  return {
    accentTheme: normalizeAccentTheme(data.accentTheme),
    visualizerStyle: normalizeVisualizerStyle(data.visualizerStyle),
    eqPreset: normalizeEqPreset(data.eqPreset),
    customEqGains: normalizeEqGains(data.customEqGains),
    preampDb: normalizePreamp(data.preampDb),
    eqBypass: Boolean(data.eqBypass),
    skipSilence: Boolean(data.skipSilence),
    updatedAt,
  };
}

export function subscribeCloudPlaylists(
  uid: string,
  onData: (result: CloudSnapshotResult<Playlist[]>) => void,
  onError?: CloudErrorCallback
): Unsubscribe {
  const path = `users/${uid}/playlists`;
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => {
      onData({ data: mapPlaylistSnap(snap), meta: extractMeta(snap) });
    },
    (err) => {
      onError?.(err);
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export function subscribeCloudFavorites(
  uid: string,
  onData: (result: CloudSnapshotResult<MusicTrack[]>) => void,
  onError?: CloudErrorCallback
): Unsubscribe {
  const path = `users/${uid}/favorites`;
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => {
      onData({ data: mapFavoriteSnap(snap), meta: extractMeta(snap) });
    },
    (err) => {
      onError?.(err);
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export function subscribeCloudDownloads(
  uid: string,
  onData: (result: CloudSnapshotResult<DownloadHistoryEntry[]>) => void,
  onError?: CloudErrorCallback
): Unsubscribe {
  const path = `users/${uid}/downloads`;
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => {
      onData({ data: mapDownloadSnap(snap), meta: extractMeta(snap) });
    },
    (err) => {
      onError?.(err);
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export function subscribeCloudRecentPlays(
  uid: string,
  onData: (result: CloudSnapshotResult<RecentPlayEntry[]>) => void,
  onError?: CloudErrorCallback
): Unsubscribe {
  const path = `users/${uid}/recentPlays`;
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => {
      onData({ data: mapRecentPlaysSnap(snap), meta: extractMeta(snap) });
    },
    (err) => {
      onError?.(err);
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export function subscribeCloudPreferences(
  uid: string,
  onData: (result: CloudSnapshotResult<CloudUserPreferences | null>) => void,
  onError?: CloudErrorCallback
): Unsubscribe {
  const path = `users/${uid}/preferences/main`;
  return onSnapshot(
    doc(db, `users/${uid}/preferences`, 'main'),
    { includeMetadataChanges: true },
    (snap) => {
      onData({ data: mapPreferencesSnap(snap), meta: extractMeta(snap) });
    },
    (err) => {
      onError?.(err);
      handleFirestoreError(err, OperationType.GET, path);
    }
  );
}

export async function loadCloudPlaylists(uid: string): Promise<Playlist[]> {
  const path = `users/${uid}/playlists`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return mapPlaylistSnap(snap);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveCloudPlaylist(
  uid: string,
  playlist: Playlist,
  isUpdate = false
): Promise<void> {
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
    return mapFavoriteSnap(snap);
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
  if (track.artworkUrl && !track.artworkUrl.startsWith('blob:') && !track.artworkUrl.startsWith('data:')) {
    payload.artworkUrl = String(track.artworkUrl).slice(0, 300);
  }
  if (track.archiveFile) payload.archiveFile = String(track.archiveFile).slice(0, 240);

  try {
    await setDoc(doc(db, `users/${uid}/favorites`, favId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function removeCloudFavorite(
  uid: string,
  track: Pick<MusicTrack, 'source' | 'id'>
): Promise<void> {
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
    return mapDownloadSnap(snap);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addCloudDownload(
  uid: string,
  entry: DownloadHistoryEntry
): Promise<void> {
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

export async function upsertCloudRecentPlay(uid: string, track: MusicTrack): Promise<void> {
  if (track.source === 'local') return;
  const docId = toSafeDocId(`${track.source}_${track.id}`);
  const path = `users/${uid}/recentPlays/${docId}`;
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
    playedAt: serverTimestamp(),
  };
  if (typeof track.year === 'number' && track.year >= 1900 && track.year <= 2030) {
    payload.year = Math.round(track.year);
  }
  if (track.artworkUrl && !track.artworkUrl.startsWith('blob:') && !track.artworkUrl.startsWith('data:')) {
    payload.artworkUrl = String(track.artworkUrl).slice(0, 300);
  }
  if (track.archiveFile) payload.archiveFile = String(track.archiveFile).slice(0, 240);
  try {
    await setDoc(doc(db, `users/${uid}/recentPlays`, docId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function clearCloudRecentPlays(
  uid: string,
  entries: RecentPlayEntry[]
): Promise<void> {
  const nonLocal = entries.filter((e) => e.track.source !== 'local').slice(0, 100);
  if (nonLocal.length === 0) return;
  const path = `users/${uid}/recentPlays`;
  try {
    const batch = writeBatch(db);
    for (const entry of nonLocal) {
      const docId = toSafeDocId(`${entry.track.source}_${entry.track.id}`);
      batch.delete(doc(db, path, docId));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveCloudPreferences(
  uid: string,
  prefs: Omit<CloudUserPreferences, 'updatedAt'>,
  existsInCloud = false
): Promise<void> {
  const path = `users/${uid}/preferences/main`;
  const payload = {
    accentTheme: normalizeAccentTheme(prefs.accentTheme),
    visualizerStyle: normalizeVisualizerStyle(prefs.visualizerStyle),
    eqPreset: normalizeEqPreset(prefs.eqPreset),
    customEqGains: normalizeEqGains(prefs.customEqGains),
    preampDb: normalizePreamp(prefs.preampDb),
    eqBypass: Boolean(prefs.eqBypass),
    skipSilence: Boolean(prefs.skipSilence),
    updatedAt: serverTimestamp(),
  };
  try {
    if (existsInCloud) {
      await setDoc(doc(db, `users/${uid}/preferences`, 'main'), payload, { merge: true });
    } else {
      await setDoc(doc(db, `users/${uid}/preferences`, 'main'), {
        ownerId: uid,
        ...payload,
      });
    }
  } catch (err) {
    handleFirestoreError(err, existsInCloud ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export interface CloudOfflineIndexItem {
  docId: string;
  key: string;
  track: MusicTrack;
  isImported: boolean;
  sizeBytes: number;
  savedAt: string;
}

function normalizeOfflineSource(raw: unknown): 'audius' | 'archive' | 'local' {
  if (raw === 'archive' || raw === 'local') return raw;
  return 'audius';
}

function mapOfflineIndexSnap(snap: QuerySnapshot): CloudOfflineIndexItem[] {
  return snap.docs
    .map((d) => {
      const data = d.data();
      const source = normalizeOfflineSource(data.source);
      const id = String(data.trackId || '');
      const isLocal = source === 'local';
      const savedAt = data.savedAt?.toDate
        ? data.savedAt.toDate().toISOString()
        : new Date().toISOString();
      const baseTrack: MusicTrack = {
        id,
        source,
        title: String(data.title || 'Sem título'),
        artist: String(data.artist || (isLocal ? 'Arquivo Local' : 'Artista Independente')),
        album: String(data.album || (isLocal ? 'Biblioteca Local' : '')),
        genre: String(data.genre || (isLocal ? 'Importada' : 'Geral')),
        year: typeof data.year === 'number' ? data.year : null,
        duration: Number(data.duration || 0),
        bitrateLabel: String(data.bitrateLabel || (isLocal ? 'MP3 Local' : 'MP3 320 kbps')),
        artworkUrl:
          typeof data.artworkUrl === 'string' && data.artworkUrl
            ? data.artworkUrl
            : isLocal
              ? null
              : `/api/artwork/${source}/${encodeURIComponent(id)}`,
        streamUrl: isLocal ? '' : `/api/stream/${source}/${encodeURIComponent(id)}`,
        downloadUrl: isLocal ? '' : `/api/download/track/${source}/${encodeURIComponent(id)}`,
        archiveFile: typeof data.archiveFile === 'string' ? data.archiveFile : undefined,
        isOriginal: true,
      };
      const track = isLocal ? baseTrack : hydrateTrackUrls(baseTrack);
      return {
        docId: d.id,
        key: track.archiveFile ? `${source}:${id}:${track.archiveFile}` : `${source}:${id}`,
        track,
        isImported: Boolean(data.isImported),
        sizeBytes: Math.max(0, Math.min(83886080, Math.round(Number(data.sizeBytes || 0)))),
        savedAt,
      };
    })
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export async function loadCloudOfflineIndex(uid: string): Promise<CloudOfflineIndexItem[]> {
  const path = `users/${uid}/offlineIndex`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(150));
    const snap = await getDocs(q);
    return mapOfflineIndexSnap(snap);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribeCloudOfflineIndex(
  uid: string,
  onData: (result: CloudSnapshotResult<CloudOfflineIndexItem[]>) => void,
  onError?: CloudErrorCallback
): Unsubscribe {
  const path = `users/${uid}/offlineIndex`;
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(150));
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => {
      onData({ data: mapOfflineIndexSnap(snap), meta: extractMeta(snap) });
    },
    (err) => {
      onError?.(err);
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function upsertCloudOfflineEntry(
  uid: string,
  track: MusicTrack,
  sizeBytes: number,
  isImported: boolean
): Promise<void> {
  if (track.source !== 'audius' && track.source !== 'archive' && track.source !== 'local') return;
  const cleanId = String(track.id || '').trim().slice(0, 120);
  if (!cleanId) return;
  const source = normalizeOfflineSource(track.source);
  const archiveFile = track.archiveFile ? String(track.archiveFile).slice(0, 240) : undefined;
  const docId = buildOfflineDocId(source, cleanId, archiveFile);
  const path = `users/${uid}/offlineIndex/${docId}`;
  const payload: Record<string, unknown> = {
    ownerId: uid,
    trackId: cleanId,
    source,
    title: String(track.title || 'Sem título').slice(0, 180),
    artist: String(track.artist || (source === 'local' ? 'Arquivo Local' : 'Artista Independente')).slice(0, 120),
    album: String(track.album || '').slice(0, 180),
    genre: String(track.genre || (source === 'local' ? 'Importada' : 'Geral')).slice(0, 80),
    duration: Math.max(0, Math.min(7200, Math.round(track.duration || 0))),
    bitrateLabel: String(track.bitrateLabel || (source === 'local' ? 'MP3 Local' : 'MP3 320 kbps')).slice(0, 40),
    isImported: Boolean(isImported),
    sizeBytes: Math.max(0, Math.min(83886080, Math.round(sizeBytes || 0))),
    savedAt: serverTimestamp(),
  };
  if (typeof track.year === 'number' && track.year >= 1900 && track.year <= 2030) {
    payload.year = Math.round(track.year);
  }
  if (
    track.artworkUrl &&
    !track.artworkUrl.startsWith('blob:') &&
    !track.artworkUrl.startsWith('data:')
  ) {
    payload.artworkUrl = String(track.artworkUrl).slice(0, 300);
  }
  if (archiveFile) payload.archiveFile = archiveFile;

  try {
    await setDoc(doc(db, `users/${uid}/offlineIndex`, docId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

function offlineKeyToDocId(key: string): string | null {
  const firstColon = key.indexOf(':');
  if (firstColon === -1) return null;
  const src = key.slice(0, firstColon);
  const rest = key.slice(firstColon + 1);
  const secondColon = rest.indexOf(':');
  const trackId = secondColon === -1 ? rest : rest.slice(0, secondColon);
  const archiveFile = secondColon === -1 ? undefined : rest.slice(secondColon + 1) || undefined;
  if (!trackId) return null;
  return buildOfflineDocId(src, trackId, archiveFile);
}

export async function deleteCloudOfflineEntry(
  uid: string,
  keyOrTrack: string | Pick<MusicTrack, 'source' | 'id' | 'archiveFile'>
): Promise<void> {
  const docId =
    typeof keyOrTrack === 'string'
      ? offlineKeyToDocId(keyOrTrack)
      : buildOfflineDocId(keyOrTrack.source, keyOrTrack.id, keyOrTrack.archiveFile);
  if (!docId) return;
  const path = `users/${uid}/offlineIndex/${docId}`;
  try {
    await deleteDoc(doc(db, `users/${uid}/offlineIndex`, docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteCloudOfflineEntriesBatch(uid: string, keys: string[]): Promise<void> {
  const docIds = keys
    .map(offlineKeyToDocId)
    .filter((id): id is string => Boolean(id))
    .slice(0, 150);
  if (docIds.length === 0) return;
  const path = `users/${uid}/offlineIndex`;
  try {
    const batch = writeBatch(db);
    for (const docId of docIds) {
      batch.delete(doc(db, path, docId));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

