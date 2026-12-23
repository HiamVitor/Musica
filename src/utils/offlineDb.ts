import type { MusicTrack } from '../types.ts';
import { trackKey } from './format.ts';
import {
  isKnownStaticHost,
  resolveArchiveDirectStreamUrl,
  resolveDirectTrackArtworkUrl,
  resolveDirectTrackStreamUrl,
} from './clientCatalog.ts';

const DB_NAME = 'acervo_sonoro_offline_v1';
const DB_VERSION = 1;
const STORE_NAME = 'tracks';

export interface StoredOfflineRecord {
  key: string;
  track: MusicTrack;
  audioBlob: Blob;
  artworkBlob: Blob | null;
  sizeBytes: number;
  savedAt: string;
  isImported: boolean;
}

export interface OfflineTrackSummary {
  key: string;
  track: MusicTrack;
  sizeBytes: number;
  savedAt: string;
  isImported: boolean;
  artworkObjectUrl: string | null;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Falha ao abrir armazenamento offline.'));
  });
}

export interface StoragePersistenceStatus {
  supported: boolean;
  persisted: boolean;
  usageBytes: number;
  quotaBytes: number;
}

export async function ensurePersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
    const already = await navigator.storage.persisted?.();
    if (already) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function getStorageStatus(): Promise<StoragePersistenceStatus> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage) {
      return { supported: false, persisted: false, usageBytes: 0, quotaBytes: 0 };
    }
    const [persisted, estimate] = await Promise.all([
      navigator.storage.persisted ? navigator.storage.persisted() : Promise.resolve(false),
      navigator.storage.estimate ? navigator.storage.estimate() : Promise.resolve({ usage: 0, quota: 0 }),
    ]);
    return {
      supported: Boolean(navigator.storage.persist),
      persisted: Boolean(persisted),
      usageBytes: Number(estimate?.usage || 0),
      quotaBytes: Number(estimate?.quota || 0),
    };
  } catch {
    return { supported: false, persisted: false, usageBytes: 0, quotaBytes: 0 };
  }
}

export async function saveOfflineTrack(record: StoredOfflineRecord): Promise<void> {
  // Best-effort request for persistent storage whenever saving audio
  ensurePersistentStorage().catch(() => {});
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Erro ao salvar faixa offline.'));
  });
}

export async function getOfflineTrackRecord(key: string): Promise<StoredOfflineRecord | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as StoredOfflineRecord) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteOfflineTrack(key: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Erro ao remover faixa offline.'));
  });
}

export async function listOfflineTracks(): Promise<OfflineTrackSummary[]> {
  try {
    const db = await openDb();
    const records = await new Promise<StoredOfflineRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredOfflineRecord[]) || []);
      req.onerror = () => reject(req.error);
    });

    return records
      .map((rec) => {
        const artworkObjectUrl = rec.artworkBlob ? URL.createObjectURL(rec.artworkBlob) : null;
        return {
          key: rec.key,
          track: {
            ...rec.track,
            artworkUrl: artworkObjectUrl || rec.track.artworkUrl,
          },
          sizeBytes: rec.sizeBytes,
          savedAt: rec.savedAt,
          isImported: rec.isImported,
          artworkObjectUrl,
        };
      })
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  } catch {
    return [];
  }
}

export async function updateOfflineTrackMeta(
  key: string,
  updates: {
    title?: string;
    artist?: string;
    album?: string;
    genre?: string;
    year?: number | null;
    artworkBlob?: Blob | null;
  }
): Promise<StoredOfflineRecord | null> {
  const existing = await getOfflineTrackRecord(key);
  if (!existing) return null;
  const nextArtwork = updates.artworkBlob !== undefined ? updates.artworkBlob : existing.artworkBlob;
  const next: StoredOfflineRecord = {
    ...existing,
    track: {
      ...existing.track,
      title: (updates.title ?? existing.track.title).trim().slice(0, 150) || existing.track.title,
      artist: (updates.artist ?? existing.track.artist).trim().slice(0, 120) || existing.track.artist,
      album: (updates.album ?? existing.track.album).trim().slice(0, 150),
      genre: (updates.genre ?? existing.track.genre).trim().slice(0, 80) || 'Pessoal',
      year: updates.year !== undefined ? updates.year : existing.track.year,
    },
    artworkBlob: nextArtwork,
    sizeBytes: existing.audioBlob.size + (nextArtwork ? nextArtwork.size : 0),
  };
  await saveOfflineTrack(next);
  return next;
}

export async function cleanAllOfflineTrackNames(): Promise<{
  updatedCount: number;
  updatedMap: Map<string, MusicTrack>;
}> {
  const db = await openDb();
  const records = await new Promise<StoredOfflineRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve((req.result as StoredOfflineRecord[]) || []);
    req.onerror = () => reject(req.error);
  });

  let updatedCount = 0;
  const updatedMap = new Map<string, MusicTrack>();

  for (const rec of records) {
    if (!rec.isImported && rec.track.source !== 'local') continue;
    const cleaned = cleanTrackMetadata(rec.track.title || '', rec.track.artist || '');
    if (!cleaned.changed) continue;
    const next: StoredOfflineRecord = {
      ...rec,
      track: {
        ...rec.track,
        title: cleaned.title.slice(0, 150) || rec.track.title,
        artist: cleaned.artist.slice(0, 120) || rec.track.artist,
      },
    };
    await saveOfflineTrack(next);
    updatedCount++;
    updatedMap.set(next.key, next.track);
  }

  return { updatedCount, updatedMap };
}

export async function batchUpdateOfflineTracksMeta(
  keys: string[],
  updates: {
    genre?: string;
    artist?: string;
    album?: string;
  }
): Promise<{
  updatedCount: number;
  updatedMap: Map<string, MusicTrack>;
}> {
  const nextGenre = updates.genre?.trim();
  const nextArtist = updates.artist?.trim();
  const nextAlbum = updates.album?.trim();
  let updatedCount = 0;
  const updatedMap = new Map<string, MusicTrack>();

  if (!nextGenre && !nextArtist && !nextAlbum) {
    return { updatedCount, updatedMap };
  }

  for (const key of keys) {
    const existing = await getOfflineTrackRecord(key);
    if (!existing) continue;
    const next: StoredOfflineRecord = {
      ...existing,
      track: {
        ...existing.track,
        genre: nextGenre ? nextGenre.slice(0, 80) : existing.track.genre,
        artist: nextArtist ? nextArtist.slice(0, 120) : existing.track.artist,
        album: nextAlbum ? nextAlbum.slice(0, 150) : existing.track.album,
      },
    };
    await saveOfflineTrack(next);
    updatedCount++;
    updatedMap.set(key, next.track);
  }

  return { updatedCount, updatedMap };
}

function sanitizeZipSegment(raw: string): string {
  return (raw || 'audio')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90) || 'audio';
}

const BACKUP_MANIFEST_FILE = 'acervo_manifest.json';

interface BackupManifestEntry {
  fileName: string;
  artworkFile?: string | null;
  isImported: boolean;
  track: MusicTrack;
}

interface BackupManifest {
  version: 1;
  exportedAt: string;
  entries: BackupManifestEntry[];
}

export async function exportOfflineTracksAsZip(
  keys: string[],
  zipBaseName = 'Acervo_Offline'
): Promise<number> {
  if (keys.length === 0) return 0;
  const JSZipModule = await import('jszip');
  const JSZip = JSZipModule.default;
  const zip = new JSZip();
  let added = 0;
  const usedNames = new Set<string>();
  const manifestEntries: BackupManifestEntry[] = [];

  for (const key of keys) {
    const rec = await getOfflineTrackRecord(key);
    if (!rec || !rec.audioBlob) continue;
    const mime = (rec.audioBlob.type || '').toLowerCase();
    const ext = mime.includes('mp4') || mime.includes('m4a')
      ? 'm4a'
      : mime.includes('ogg')
        ? 'ogg'
        : mime.includes('wav')
          ? 'wav'
          : mime.includes('flac')
            ? 'flac'
            : 'mp3';
    const genreFolder = sanitizeZipSegment(rec.track.genre || 'Geral');
    const baseName = sanitizeZipSegment(`${rec.track.artist} - ${rec.track.title}`);
    let fileName = `${genreFolder}/${baseName}.${ext}`;
    let counter = 2;
    while (usedNames.has(fileName.toLowerCase())) {
      fileName = `${genreFolder}/${baseName} (${counter}).${ext}`;
      counter++;
    }
    usedNames.add(fileName.toLowerCase());
    zip.file(fileName, rec.audioBlob);

    let artworkFile: string | null = null;
    if (rec.artworkBlob && rec.artworkBlob.size > 0 && rec.artworkBlob.size <= MAX_COVER_FILE_BYTES) {
      const artMime = (rec.artworkBlob.type || '').toLowerCase();
      const artExt = artMime.includes('png') ? 'png' : artMime.includes('webp') ? 'webp' : 'jpg';
      artworkFile = `.capas/cover_${added + 1}.${artExt}`;
      zip.file(artworkFile, rec.artworkBlob);
    }

    manifestEntries.push({
      fileName,
      artworkFile,
      isImported: rec.isImported,
      track: {
        ...rec.track,
        artworkUrl:
          rec.track.artworkUrl && !rec.track.artworkUrl.startsWith('blob:')
            ? rec.track.artworkUrl
            : null,
      },
    });
    added++;
  }

  if (added === 0) return 0;

  const manifest: BackupManifest = {
    version: 1,
    exportedAt: new Date().toISOString(),
    entries: manifestEntries,
  };
  zip.file(BACKUP_MANIFEST_FILE, JSON.stringify(manifest));

  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeZipSegment(zipBaseName)}_${added}_faixas.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return added;
}

export async function importOfflineBackupFromZip(
  zipFile: File,
  onProgress?: (current: number, total: number, name: string) => void
): Promise<{ records: StoredOfflineRecord[]; failed: number }> {
  const JSZipModule = await import('jszip');
  const JSZip = JSZipModule.default;
  const zip = await JSZip.loadAsync(zipFile);

  const records: StoredOfflineRecord[] = [];
  let failed = 0;

  const manifestObj = zip.file(BACKUP_MANIFEST_FILE);
  if (manifestObj) {
    try {
      const raw = await manifestObj.async('string');
      const manifest = JSON.parse(raw) as BackupManifest;
      const entries = Array.isArray(manifest?.entries) ? manifest.entries : [];
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        onProgress?.(i + 1, entries.length, entry.track?.title || entry.fileName);
        try {
          const audioEntry = zip.file(entry.fileName);
          if (!audioEntry) {
            failed++;
            continue;
          }
          const audioBytes = await audioEntry.async('arraybuffer');
          if (!audioBytes || audioBytes.byteLength === 0 || audioBytes.byteLength > MAX_LOCAL_FILE_BYTES) {
            failed++;
            continue;
          }
          const lowerName = entry.fileName.toLowerCase();
          const mime = lowerName.endsWith('.m4a')
            ? 'audio/mp4'
            : lowerName.endsWith('.ogg')
              ? 'audio/ogg'
              : lowerName.endsWith('.wav')
                ? 'audio/wav'
                : lowerName.endsWith('.flac')
                  ? 'audio/flac'
                  : 'audio/mpeg';
          const audioBlob = new Blob([audioBytes], { type: mime });
          let artworkBlob: Blob | null = null;
          if (entry.artworkFile) {
            const artEntry = zip.file(entry.artworkFile);
            if (artEntry) {
              const artBytes = await artEntry.async('arraybuffer');
              const artLower = entry.artworkFile.toLowerCase();
              const artMime = artLower.endsWith('.png')
                ? 'image/png'
                : artLower.endsWith('.webp')
                  ? 'image/webp'
                  : 'image/jpeg';
              artworkBlob = new Blob([artBytes], { type: artMime });
            }
          }
          const safeTrack: MusicTrack = {
            ...entry.track,
            id: String(entry.track.id || '').slice(0, 120),
            artworkUrl:
              entry.track.artworkUrl && !entry.track.artworkUrl.startsWith('blob:')
                ? entry.track.artworkUrl
                : null,
          };
          if (!safeTrack.id) {
            failed++;
            continue;
          }
          const record: StoredOfflineRecord = {
            key: trackKey(safeTrack),
            track: safeTrack,
            audioBlob,
            artworkBlob,
            sizeBytes: audioBlob.size + (artworkBlob ? artworkBlob.size : 0),
            savedAt: new Date().toISOString(),
            isImported: Boolean(entry.isImported || safeTrack.source === 'local'),
          };
          await saveOfflineTrack(record);
          records.push(record);
        } catch {
          failed++;
        }
      }
      return { records, failed };
    } catch {
      // fall through to generic audio extraction inside zip
    }
  }

  const audioFiles = Object.values(zip.files).filter(
    (f) => !f.dir && !f.name.startsWith('__MACOSX/') && AUDIO_EXT_RE.test(f.name)
  );
  for (let i = 0; i < audioFiles.length; i++) {
    const zf = audioFiles[i];
    const baseName = zf.name.split('/').pop() || zf.name;
    onProgress?.(i + 1, audioFiles.length, baseName);
    try {
      const bytes = await zf.async('arraybuffer');
      if (!bytes || bytes.byteLength === 0 || bytes.byteLength > MAX_LOCAL_FILE_BYTES) {
        failed++;
        continue;
      }
      const file = new File([bytes], baseName, { type: 'audio/mpeg' });
      const parts = zf.name.replace(/\\/g, '/').split('/').filter(Boolean);
      const folderName = parts.length >= 2 ? parts[parts.length - 2] : undefined;
      const parsed = parseFilenameToMeta(baseName, folderName);
      const record = await importLocalAudioFile(file, {
        title: parsed.title,
        artist: parsed.artist,
        album: folderName && !GENERIC_FOLDER_RE.test(folderName) ? folderName : 'Biblioteca Local',
        genre: folderName ? inferGenreFromFolderName(folderName) : 'Importada',
      });
      records.push(record);
    } catch {
      failed++;
    }
  }
  return { records, failed };
}

function isAudioLikeResponse(res: Response): boolean {
  const ctype = (res.headers.get('content-type') || '').toLowerCase();
  if (!ctype) return true;
  if (
    ctype.includes('text/html') ||
    ctype.includes('application/json') ||
    ctype.includes('text/plain') ||
    ctype.includes('application/xml')
  ) {
    return false;
  }
  return true;
}

export async function cacheCatalogTrackOffline(
  track: MusicTrack,
  downloadUrl: string
): Promise<StoredOfflineRecord> {
  const candidateUrls: string[] = [];
  const pushUnique = (u?: string | null) => {
    if (!u) return;
    if (!candidateUrls.includes(u)) candidateUrls.push(u);
  };

  if (isKnownStaticHost()) {
    pushUnique(resolveDirectTrackStreamUrl(track));
    if (downloadUrl && /^https?:\/\//i.test(downloadUrl)) pushUnique(downloadUrl);
  } else {
    pushUnique(downloadUrl);
    pushUnique(resolveDirectTrackStreamUrl(track));
  }

  let resolvedArchiveFile = track.archiveFile;
  if (track.source === 'archive' && !resolvedArchiveFile && track.id) {
    const resolved = await resolveArchiveDirectStreamUrl(track.id);
    if (resolved) {
      resolvedArchiveFile = resolved.archiveFile;
      pushUnique(resolved.url);
    }
  }

  let audioBlob: Blob | null = null;
  for (const url of candidateUrls) {
    try {
      const res = await fetch(url);
      if (!res.ok || !isAudioLikeResponse(res)) continue;
      const blob = await res.blob();
      if (blob.size >= 4096) {
        audioBlob = blob;
        break;
      }
    } catch {
      // try next candidate URL
    }
  }

  if (!audioBlob) {
    throw new Error('Não foi possível baixar o áudio para o armazenamento offline.');
  }

  const artUrl = resolveDirectTrackArtworkUrl(track);
  let artworkBlob: Blob | null = null;
  if (artUrl && (!isKnownStaticHost() || /^https?:\/\//i.test(artUrl))) {
    try {
      const artRes = await fetch(artUrl);
      if (artRes.ok && isAudioLikeResponse(artRes)) {
        const ab = await artRes.blob();
        if (ab.size > 0 && ab.size <= MAX_COVER_FILE_BYTES) {
          artworkBlob = ab;
        }
      }
    } catch {
      artworkBlob = null;
    }
  }

  const normalizedTrack: MusicTrack = {
    ...track,
    archiveFile: resolvedArchiveFile,
    artworkUrl: artUrl || track.artworkUrl,
  };
  const key = trackKey(track);
  const record: StoredOfflineRecord = {
    key,
    track: normalizedTrack,
    audioBlob,
    artworkBlob,
    sizeBytes: audioBlob.size + (artworkBlob ? artworkBlob.size : 0),
    savedAt: new Date().toISOString(),
    isImported: false,
  };
  await saveOfflineTrack(record);
  return record;
}

function readAudioDurationFromBlob(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = new Audio();
    const done = (secs: number) => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(secs) && secs > 0 ? Math.round(secs) : 0);
    };
    const timer = window.setTimeout(() => done(0), 3500);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      done(audio.duration);
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      done(0);
    };
    audio.src = url;
  });
}

const AUDIO_EXT_RE = /\.(mp3|m4a|wav|ogg|flac|aac|webm|opus)$/i;
const COVER_IMAGE_RE = /^(cover|folder|album|front|capa)\.(jpe?g|png|webp)$/i;
const GENERIC_FOLDER_RE =
  /^(musicas?|m[uú]sicas?|downloads?|music|songs?|audio|mp3s?|offline|biblioteca|acervo|arquivos?|playlist|nova pasta|new folder)$/i;

const GENRE_MATCHERS: Array<[RegExp, string]> = [
  [/brega\s*funk/i, 'Brega Funk'],
  [/funk|pared[aã]o/i, 'Funk'],
  [/hip\s*hop|rap|boom\s*bap/i, 'Hip Hop / Rap'],
  [/trap/i, 'Trap'],
  [/sertanejo|mod[aã]o/i, 'Sertanejo'],
  [/piseiro|pisadinha/i, 'Piseiro'],
  [/forr[oó]/i, 'Forró'],
  [/pagode/i, 'Pagode'],
  [/samba/i, 'Samba'],
  [/mpb|bossa/i, 'MPB'],
  [/rock|metal|punk/i, 'Rock'],
  [/eletr[oô]nic|edm|house|techno|trance|remix/i, 'Eletrônica'],
  [/reggae/i, 'Reggae'],
  [/gospel|louvor/i, 'Gospel'],
  [/jazz|blues/i, 'Jazz & Blues'],
  [/lo[-\s]?fi|chill|ambient/i, 'Lo-Fi'],
  [/pop/i, 'Pop'],
];

export interface DetectedFolderTrack {
  id: string;
  file: File;
  relativePath: string;
  folderName: string;
  artist: string;
  title: string;
  inferredGenre: string;
  sizeBytes: number;
  coverFile?: File | null;
}

export interface FolderScanResult {
  rootFolderName: string;
  tracks: DetectedFolderTrack[];
  ignoredCount: number;
  ignoredSamples: string[];
  folderCounts: Array<{ folder: string; count: number; bytes: number }>;
  totalBytes: number;
  oversizedCount: number;
  coversFound: number;
}

export interface FileWithRelativePath {
  file: File;
  relativePath: string;
}

export function isSupportedAudioFile(file: File): boolean {
  if (AUDIO_EXT_RE.test(file.name)) return true;
  if ((file.type || '').toLowerCase().startsWith('audio/')) return true;
  return false;
}

export function inferGenreFromFolderName(folderName: string): string {
  const clean = folderName.trim();
  if (!clean) return 'Importada';
  for (const [re, label] of GENRE_MATCHERS) {
    if (re.test(clean)) return label;
  }
  return 'Importada';
}

const NOISE_BRACKET_RE =
  /[\(\[\{]\s*(?:mp3\s*\d*k?(?:bps)?|\d{2,3}\s*kbps|kondzilla\.?com|www\.[^\s\)\]]+|https?:\/\/[^\s\)\]]+|suamusica\.?com(?:\.br)?|palcomp3\.?com|oficial|official\s*(?:music\s*)?(?:video|audio|visualizer|lyric\s*video|hd|4k)?|clipe\s*oficial|v[ií]deo\s*oficial|[aá]udio\s*oficial|lyric\s*video|lyrics?|letra|hd|hq|4k|1080p|720p|download(?:\s*gr[aá]tis)?|gr[aá]tis|lan[cç]amento(?:\s*\d{4})?|dj\s*preview|web\s*clip|h[ií]brido|prod\.?\s*[^\)\]]*|ft\.?\s*[^\)\]]*?\.(?:com|br|net))\s*[\)\]\}]/gi;

const NOISE_INLINE_RE =
  /\b(?:kondzilla\.com|suamusica\.com\.br|suamusica\.com|palcomp3\.com|www\.[a-z0-9\-]+\.[a-z\.]+|mp3\s*\d{2,3}k(?:bps)?|\d{2,3}\s*kbps|official\s+music\s+video|official\s+video|official\s+audio|clipe\s+oficial|v[ií]deo\s+oficial|[aá]udio\s+oficial|lyric\s+video)\b/gi;

export function cleanMusicText(raw: string): string {
  let s = (raw || '')
    .replace(AUDIO_EXT_RE, '')
    .replace(/[_]+/g, ' ')
    .replace(/\|+/g, ' - ')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip leading track numbers like "01 - ", "01. ", "1) "
  s = s.replace(/^\d{1,3}\s*[\.\-\)_]\s*/, '').trim();

  // Strip noisy tags in (), [], {}
  let prev = '';
  while (s !== prev) {
    prev = s;
    s = s.replace(NOISE_BRACKET_RE, ' ');
    s = s.replace(NOISE_INLINE_RE, ' ');
    // Remove empty/broken brackets left behind
    s = s.replace(/[\(\[\{]\s*[\)\]\}]?/g, (match) => {
      if (/^[\(\[\{]\s*[\)\]\}]$/.test(match)) return ' ';
      return match;
    });
    // Clean dangling unclosed bracket suffixes at the very end like "(Clipe" or "(MP3"
    s = s.replace(/\s*[\(\[]\s*(?:mp3|clipe|video|v[ií]deo|audio|[aá]udio|official|oficial|kondzilla|lyric|letra|prod|ft\b)[^)\]]*$/i, '');
    s = s.replace(/\s+/g, ' ').trim();
  }

  // Strip trailing separators
  s = s.replace(/[\s\-–—_.,;|]+$/, '').replace(/^[\s\-–—_.,;|]+/, '').trim();
  return s;
}

export function cleanTrackMetadata(
  rawTitle: string,
  rawArtist: string
): { title: string; artist: string; changed: boolean } {
  const originalTitle = (rawTitle || '').trim();
  const originalArtist = (rawArtist || '').trim();

  let title = cleanMusicText(originalTitle);
  let artist = cleanMusicText(originalArtist);

  if (!artist || artist.toLowerCase() === 'arquivo local') {
    const split = title.split(/\s+[—–-]\s+/);
    if (split.length >= 2 && split[0].trim().length >= 2 && split[0].trim().length <= 55) {
      artist = split[0].trim();
      title = split.slice(1).join(' - ').trim();
    } else if (!artist) {
      artist = 'Arquivo Local';
    }
  }

  // Avoid empty values
  const finalTitle = title || originalTitle || 'Faixa Importada';
  const finalArtist = artist || originalArtist || 'Arquivo Local';
  const changed = finalTitle !== originalTitle || finalArtist !== originalArtist;

  return { title: finalTitle, artist: finalArtist, changed };
}

function parseFilenameToMeta(
  filename: string,
  parentFolderName?: string
): { artist: string; title: string } {
  const base = cleanMusicText(filename);

  const split = base.split(/\s+[—–-]\s+/);
  if (split.length >= 2 && split[0].trim().length >= 2 && split[0].trim().length <= 60) {
    return {
      artist: split[0].trim(),
      title: split.slice(1).join(' - ').trim(),
    };
  }

  const folderClean = (parentFolderName || '').trim();
  const useFolderAsArtist =
    Boolean(folderClean) &&
    !GENERIC_FOLDER_RE.test(folderClean) &&
    inferGenreFromFolderName(folderClean) === 'Importada' &&
    folderClean.length <= 50;

  return {
    artist: useFolderAsArtist ? folderClean : 'Arquivo Local',
    title: base || 'Faixa Importada',
  };
}

function getFolderInfo(relativePath: string): { root: string; dirKey: string; parent: string } {
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length <= 1) {
    return { root: 'Arquivos selecionados', dirKey: '', parent: 'Importados' };
  }
  const root = parts[0];
  const parent = parts[parts.length - 2];
  const dirKey = parts.slice(0, -1).join('/');
  return { root, dirKey, parent };
}

const MAX_LOCAL_FILE_BYTES = 80 * 1024 * 1024; // 80 MB safety cap
const MAX_COVER_FILE_BYTES = 4 * 1024 * 1024; // 4 MB cover cap

export function scanFilesFromEntries(entries: FileWithRelativePath[]): FolderScanResult {
  const coverByDir = new Map<string, File>();
  for (const entry of entries) {
    const { dirKey } = getFolderInfo(entry.relativePath || entry.file.name);
    if (
      COVER_IMAGE_RE.test(entry.file.name) &&
      entry.file.size > 0 &&
      entry.file.size <= MAX_COVER_FILE_BYTES &&
      !coverByDir.has(dirKey)
    ) {
      coverByDir.set(dirKey, entry.file);
    }
  }

  const tracks: DetectedFolderTrack[] = [];
  const ignoredSamples: string[] = [];
  let ignoredCount = 0;
  let oversizedCount = 0;
  let totalBytes = 0;
  const folderMap = new Map<string, { count: number; bytes: number }>();
  const rootSet = new Set<string>();

  entries.forEach((entry, idx) => {
    const rel = entry.relativePath || entry.file.name;
    const { root, dirKey, parent } = getFolderInfo(rel);
    if (root && root !== 'Arquivos selecionados') rootSet.add(root);

    if (!isSupportedAudioFile(entry.file)) {
      ignoredCount += 1;
      if (ignoredSamples.length < 6) ignoredSamples.push(entry.file.name);
      return;
    }

    if (entry.file.size === 0 || entry.file.size > MAX_LOCAL_FILE_BYTES) {
      oversizedCount += 1;
      return;
    }

    const { artist, title } = parseFilenameToMeta(entry.file.name, parent);
    const inferredGenre = inferGenreFromFolderName(parent);
    const coverFile = coverByDir.get(dirKey) || null;

    tracks.push({
      id: `scan_${idx}_${entry.file.name.slice(0, 24)}_${entry.file.size}`,
      file: entry.file,
      relativePath: rel,
      folderName: parent,
      artist,
      title,
      inferredGenre,
      sizeBytes: entry.file.size,
      coverFile,
    });

    totalBytes += entry.file.size;
    const prev = folderMap.get(parent) || { count: 0, bytes: 0 };
    folderMap.set(parent, { count: prev.count + 1, bytes: prev.bytes + entry.file.size });
  });

  // Sort tracks cleanly by folder then title
  tracks.sort((a, b) => {
    const fCmp = a.folderName.localeCompare(b.folderName, 'pt-BR');
    if (fCmp !== 0) return fCmp;
    return a.relativePath.localeCompare(b.relativePath, 'pt-BR');
  });

  const folderCounts = Array.from(folderMap.entries())
    .map(([folder, stats]) => ({ folder, count: stats.count, bytes: stats.bytes }))
    .sort((a, b) => b.count - a.count || a.folder.localeCompare(b.folder, 'pt-BR'));

  const rootFolderName =
    rootSet.size === 1
      ? Array.from(rootSet)[0]
      : rootSet.size > 1
        ? `${rootSet.size} pastas`
        : 'Arquivos selecionados';

  return {
    rootFolderName,
    tracks,
    ignoredCount,
    ignoredSamples,
    folderCounts,
    totalBytes,
    oversizedCount,
    coversFound: coverByDir.size,
  };
}

// Minimal FileSystemEntry typing for recursive drag-and-drop folders
interface WebkitEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (cb: (f: File) => void, err?: (e: unknown) => void) => void;
  createReader?: () => {
    readEntries: (cb: (entries: WebkitEntry[]) => void, err?: (e: unknown) => void) => void;
  };
}

async function readWebkitEntryRecursively(
  entry: WebkitEntry,
  parentPath: string,
  out: FileWithRelativePath[]
): Promise<void> {
  if (entry.isFile && entry.file) {
    const file = await new Promise<File | null>((resolve) => {
      entry.file!(
        (f) => resolve(f),
        () => resolve(null)
      );
    });
    if (file) {
      const rel = parentPath ? `${parentPath}/${file.name}` : file.name;
      out.push({ file, relativePath: rel });
    }
    return;
  }

  if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader();
    const currentPath = parentPath ? `${parentPath}/${entry.name}` : entry.name;
    // Loop until empty batch — Chromium returns up to 100 entries per call
    while (true) {
      const batch = await new Promise<WebkitEntry[]>((resolve) => {
        reader.readEntries(
          (entries) => resolve(entries || []),
          () => resolve([])
        );
      });
      if (batch.length === 0) break;
      for (const child of batch) {
        await readWebkitEntryRecursively(child, currentPath, out);
      }
    }
  }
}

export async function extractDroppedFilesWithPaths(
  dataTransfer: DataTransfer
): Promise<FileWithRelativePath[]> {
  const results: FileWithRelativePath[] = [];
  const items = Array.from(dataTransfer.items || []);
  const webkitEntries: WebkitEntry[] = [];
  for (const item of items) {
    if (typeof item.webkitGetAsEntry === 'function') {
      const entry = item.webkitGetAsEntry() as unknown as WebkitEntry | null;
      if (entry) webkitEntries.push(entry);
    }
  }

  if (webkitEntries.length > 0) {
    for (const entry of webkitEntries) {
      await readWebkitEntryRecursively(entry, '', results);
    }
    return results;
  }

  for (const file of Array.from(dataTransfer.files || [])) {
    const rel =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    results.push({ file, relativePath: rel });
  }
  return results;
}

export interface LocalAudioMetaOverride {
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  coverBlob?: Blob | null;
}

async function cloneToStableBlob(blob: Blob, fallbackMime: string): Promise<Blob> {
  const bytes = await blob.arrayBuffer();
  return new Blob([bytes], { type: blob.type || fallbackMime });
}

function deterministicLocalId(folderName: string, fileName: string, size: number): string {
  const raw = `${folderName.trim().toLowerCase()}|${fileName.trim().toLowerCase()}|${size}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `loc_${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}_${size.toString(36)}`;
}

export async function importLocalAudioFile(
  file: File,
  metaOverride?: LocalAudioMetaOverride
): Promise<StoredOfflineRecord> {
  if (!isSupportedAudioFile(file)) {
    throw new Error(`"${file.name}" não é um arquivo de áudio válido.`);
  }
  if (file.size === 0 || file.size > MAX_LOCAL_FILE_BYTES) {
    throw new Error(`"${file.name}" deve ter entre 1 byte e 80 MB.`);
  }

  // Copy real bytes into an immutable Blob so iOS/Android browsers never lose the file handle after closing the app
  const stableAudioBlob = await cloneToStableBlob(file, 'audio/mpeg');
  const duration = await readAudioDurationFromBlob(stableAudioBlob);

  const relPath =
    (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
  const parentFolder = relPath ? getFolderInfo(relPath).parent : undefined;
  const parsed = parseFilenameToMeta(file.name, parentFolder);

  const artist = (metaOverride?.artist || parsed.artist).trim() || 'Arquivo Local';
  const title = (metaOverride?.title || parsed.title).trim() || 'Faixa Importada';
  const album =
    (metaOverride?.album || (parentFolder && parentFolder !== 'Importados' ? parentFolder : 'Biblioteca Local')).trim();
  const genre =
    (metaOverride?.genre || (parentFolder ? inferGenreFromFolderName(parentFolder) : 'Importada')).trim();
  const stableArtworkBlob = metaOverride?.coverBlob
    ? await cloneToStableBlob(metaOverride.coverBlob, 'image/jpeg')
    : null;

  const id = deterministicLocalId(album, file.name, file.size);
  const extLabel = file.name.toLowerCase().split('.').pop()?.toUpperCase() || 'MP3';

  const track: MusicTrack = {
    id,
    source: 'local',
    title: title.slice(0, 140),
    artist: artist.slice(0, 100),
    album: album.slice(0, 120),
    genre: genre.slice(0, 60),
    year: new Date().getFullYear(),
    duration,
    bitrateLabel: `${extLabel} Local`,
    artworkUrl: null,
    streamUrl: '',
    downloadUrl: '',
    isOriginal: true,
  };

  const record: StoredOfflineRecord = {
    key: trackKey(track),
    track,
    audioBlob: stableAudioBlob,
    artworkBlob: stableArtworkBlob,
    sizeBytes: stableAudioBlob.size + (stableArtworkBlob ? stableArtworkBlob.size : 0),
    savedAt: new Date().toISOString(),
    isImported: true,
  };
  await saveOfflineTrack(record);
  return record;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 1) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (mb >= 1024) return `${(mb / 1024).toFixed(2).replace('.', ',')} GB`;
  return `${mb.toFixed(1).replace('.', ',')} MB`;
}
