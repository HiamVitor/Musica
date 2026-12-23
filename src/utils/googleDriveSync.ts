import type { MusicTrack } from '../types.ts';
import { trackKey } from './format.ts';
import { saveOfflineTrack, type StoredOfflineRecord } from './offlineDb.ts';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const APP_TAG = 'acervo-sonoro';
const ROOT_FOLDER_NAME = 'Acervo Sonoro Offline';
const MAX_DRIVE_AUDIO_BYTES = 80 * 1024 * 1024;
const MAX_DRIVE_COVER_BYTES = 4 * 1024 * 1024;

interface DriveRawFile {
  id?: string;
  name?: string;
  size?: string;
  mimeType?: string;
  description?: string;
  modifiedTime?: string;
  appProperties?: Record<string, string>;
}

interface DriveAudioMetadataPayload {
  v: 1;
  key: string;
  isImported: boolean;
  track: {
    id: string;
    source: 'local' | 'audius' | 'archive';
    title: string;
    artist: string;
    album: string;
    genre: string;
    year: number | null;
    duration: number;
    bitrateLabel: string;
    archiveFile?: string;
  };
}

export interface DriveOfflineTrackItem {
  key: string;
  keyHash: string;
  audioFileId: string;
  artworkFileId: string | null;
  track: MusicTrack;
  isImported: boolean;
  sizeBytes: number;
  modifiedTime: string;
}

export class DriveApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code = '') {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
    this.code = code;
  }
}

export function hashTrackKey(key: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}`;
}

function sanitizeFileSegment(raw: string): string {
  return (
    (raw || 'audio')
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || 'audio'
  );
}

function audioExtensionFromMime(mime: string): string {
  const m = (mime || '').toLowerCase();
  if (m.includes('mp4') || m.includes('m4a')) return 'm4a';
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('wav')) return 'wav';
  if (m.includes('flac')) return 'flac';
  if (m.includes('webm')) return 'webm';
  return 'mp3';
}

function imageExtensionFromMime(mime: string): string {
  const m = (mime || '').toLowerCase();
  if (m.includes('png')) return 'png';
  if (m.includes('webp')) return 'webp';
  return 'jpg';
}

async function parseDriveError(res: Response): Promise<DriveApiError> {
  let reason = '';
  let apiMessage = '';
  try {
    const body = (await res.json()) as {
      error?: {
        message?: string;
        errors?: Array<{ reason?: string; message?: string }>;
        details?: Array<{ reason?: string }>;
      };
    };
    reason =
      body?.error?.errors?.[0]?.reason ||
      body?.error?.details?.[0]?.reason ||
      '';
    apiMessage = body?.error?.errors?.[0]?.message || body?.error?.message || '';
  } catch {
    // ignore non-json error response
  }

  if (res.status === 401) {
    return new DriveApiError(
      'A sessão do Google Drive expirou. Clique em "Reconectar Google Drive" para continuar.',
      401,
      'auth_expired'
    );
  }
  if (
    reason === 'accessNotConfigured' ||
    reason === 'SERVICE_DISABLED' ||
    /has not been used in project|is disabled/i.test(apiMessage)
  ) {
    return new DriveApiError(
      'A Google Drive API está desativada no projeto do Google Cloud. Ative "Google Drive API" na Biblioteca de APIs do projeto.',
      res.status,
      'api_disabled'
    );
  }
  if (
    reason === 'insufficientPermissions' ||
    /insufficient authentication scopes/i.test(apiMessage)
  ) {
    return new DriveApiError(
      'Permissão do Google Drive não concedida. Reconecte e marque a caixa de acesso ao Google Drive.',
      res.status,
      'insufficient_permissions'
    );
  }
  if (reason === 'storageQuotaExceeded' || /storage quota/i.test(apiMessage)) {
    return new DriveApiError(
      'Seu Google Drive está sem espaço disponível para salvar novas músicas.',
      res.status,
      'quota_exceeded'
    );
  }
  if (res.status === 429 || reason === 'rateLimitExceeded' || reason === 'userRateLimitExceeded') {
    return new DriveApiError(
      'Muitas requisições ao Google Drive agora. Aguarde alguns segundos e tente novamente.',
      res.status,
      'rate_limited'
    );
  }
  const suffix = reason ? ` (${res.status}: ${reason})` : ` (${res.status})`;
  return new DriveApiError(`Não foi possível acessar o Google Drive${suffix}.`, res.status, reason);
}

async function driveJsonFetch<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers || {});
  headers.set('Authorization', `Bearer ${accessToken}`);
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) throw await parseDriveError(res);
  return (await res.json()) as T;
}

export async function ensureDriveRootFolder(accessToken: string): Promise<string> {
  const q = encodeURIComponent(
    `mimeType = 'application/vnd.google-apps.folder' and trashed = false and appProperties has { key='acervoApp' and value='${APP_TAG}' } and appProperties has { key='kind' and value='root-folder' }`
  );
  const search = await driveJsonFetch<{ files?: DriveRawFile[] }>(
    `${DRIVE_API_BASE}/files?q=${q}&fields=files(id,name)&pageSize=5`,
    accessToken
  );
  const existing = search.files?.find((f) => Boolean(f.id));
  if (existing?.id) return existing.id;

  const created = await driveJsonFetch<{ id?: string }>(
    `${DRIVE_API_BASE}/files?fields=id,name`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: ROOT_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
        appProperties: {
          acervoApp: APP_TAG,
          kind: 'root-folder',
        },
      }),
    }
  );
  if (!created?.id) {
    throw new DriveApiError('Não foi possível criar a pasta no Google Drive.', 500, 'folder_error');
  }
  return created.id;
}

function parseTrackDescription(raw?: string): DriveAudioMetadataPayload | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as DriveAudioMetadataPayload;
    if (parsed?.v !== 1 || !parsed?.key || !parsed?.track?.id) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function listDriveOfflineTracks(accessToken: string): Promise<DriveOfflineTrackItem[]> {
  const allFiles: DriveRawFile[] = [];
  let pageToken = '';

  const q = encodeURIComponent(
    `trashed = false and appProperties has { key='acervoApp' and value='${APP_TAG}' }`
  );

  for (let page = 0; page < 15; page++) {
    const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const res = await driveJsonFetch<{ files?: DriveRawFile[]; nextPageToken?: string }>(
      `${DRIVE_API_BASE}/files?q=${q}&fields=nextPageToken,files(id,name,size,mimeType,description,modifiedTime,appProperties)&pageSize=200${tokenParam}`,
      accessToken
    );
    if (Array.isArray(res.files)) allFiles.push(...res.files);
    if (!res.nextPageToken) break;
    pageToken = res.nextPageToken;
  }

  const artworkByHash = new Map<string, string>();
  for (const f of allFiles) {
    if (f.id && f.appProperties?.kind === 'artwork' && f.appProperties?.keyHash) {
      artworkByHash.set(f.appProperties.keyHash, f.id);
    }
  }

  const items: DriveOfflineTrackItem[] = [];
  const seenKeys = new Set<string>();
  for (const f of allFiles) {
    if (!f.id || f.appProperties?.kind !== 'audio') continue;
    const meta = parseTrackDescription(f.description);
    if (!meta) continue;
    if (seenKeys.has(meta.key)) continue;
    seenKeys.add(meta.key);
    const keyHash = f.appProperties?.keyHash || hashTrackKey(meta.key);
    const t = meta.track;
    const track: MusicTrack = {
      id: String(t.id).slice(0, 120),
      source: t.source === 'audius' || t.source === 'archive' ? t.source : 'local',
      title: String(t.title || f.name || 'Faixa').slice(0, 180),
      artist: String(t.artist || 'Arquivo Local').slice(0, 120),
      album: String(t.album || 'Biblioteca Local').slice(0, 180),
      genre: String(t.genre || 'Importada').slice(0, 80),
      year: typeof t.year === 'number' ? t.year : null,
      duration: Math.max(0, Math.round(Number(t.duration || 0))),
      bitrateLabel: String(t.bitrateLabel || 'MP3 Local').slice(0, 40),
      artworkUrl: null,
      streamUrl: '',
      downloadUrl: '',
      archiveFile: t.archiveFile,
      isOriginal: true,
    };
    items.push({
      key: meta.key,
      keyHash,
      audioFileId: f.id,
      artworkFileId: artworkByHash.get(keyHash) || null,
      track,
      isImported: Boolean(meta.isImported || track.source === 'local'),
      sizeBytes: Math.max(0, Number(f.size || 0)),
      modifiedTime: f.modifiedTime || new Date().toISOString(),
    });
  }

  return items.sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime));
}

async function uploadMultipartFile(
  accessToken: string,
  metadata: Record<string, unknown>,
  blob: Blob,
  contentType: string
): Promise<DriveRawFile> {
  const boundary = `acervo_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const metaPart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${contentType}\r\n\r\n`;
  const closing = `\r\n--${boundary}--`;
  const body = new Blob([metaPart, blob, closing], {
    type: `multipart/related; boundary=${boundary}`,
  });

  const res = await fetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,size,description,appProperties,modifiedTime`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body,
    }
  );
  if (!res.ok) throw await parseDriveError(res);
  return (await res.json()) as DriveRawFile;
}

export async function uploadOfflineRecordToDrive(
  accessToken: string,
  folderId: string,
  record: StoredOfflineRecord
): Promise<DriveOfflineTrackItem> {
  if (!record.audioBlob || record.audioBlob.size === 0 || record.audioBlob.size > MAX_DRIVE_AUDIO_BYTES) {
    throw new Error('Arquivo de áudio inválido ou maior que 80 MB.');
  }

  const key = record.key || trackKey(record.track);
  const keyHash = hashTrackKey(key);
  const audioMime = record.audioBlob.type || 'audio/mpeg';
  const ext = audioExtensionFromMime(audioMime);
  const fileName = `${sanitizeFileSegment(`${record.track.artist} - ${record.track.title}`)}.${ext}`;

  const descPayload: DriveAudioMetadataPayload = {
    v: 1,
    key,
    isImported: Boolean(record.isImported || record.track.source === 'local'),
    track: {
      id: String(record.track.id).slice(0, 120),
      source:
        record.track.source === 'audius' || record.track.source === 'archive'
          ? record.track.source
          : 'local',
      title: String(record.track.title || 'Faixa').slice(0, 180),
      artist: String(record.track.artist || 'Arquivo Local').slice(0, 120),
      album: String(record.track.album || 'Biblioteca Local').slice(0, 180),
      genre: String(record.track.genre || 'Importada').slice(0, 80),
      year: typeof record.track.year === 'number' ? record.track.year : null,
      duration: Math.max(0, Math.round(record.track.duration || 0)),
      bitrateLabel: String(record.track.bitrateLabel || 'MP3 Local').slice(0, 40),
      archiveFile: record.track.archiveFile,
    },
  };

  let artworkFileId: string | null = null;
  if (
    record.artworkBlob &&
    record.artworkBlob.size > 0 &&
    record.artworkBlob.size <= MAX_DRIVE_COVER_BYTES
  ) {
    const artMime = record.artworkBlob.type || 'image/jpeg';
    const artExt = imageExtensionFromMime(artMime);
    const artRes = await uploadMultipartFile(
      accessToken,
      {
        name: `cover_${keyHash}.${artExt}`,
        parents: [folderId],
        mimeType: artMime,
        appProperties: {
          acervoApp: APP_TAG,
          kind: 'artwork',
          keyHash,
        },
      },
      record.artworkBlob,
      artMime
    );
    artworkFileId = artRes.id || null;
  }

  const audioRes = await uploadMultipartFile(
    accessToken,
    {
      name: fileName,
      parents: [folderId],
      mimeType: audioMime,
      description: JSON.stringify(descPayload),
      appProperties: {
        acervoApp: APP_TAG,
        kind: 'audio',
        keyHash,
      },
    },
    record.audioBlob,
    audioMime
  );

  if (!audioRes.id) {
    throw new DriveApiError('Falha ao confirmar envio do arquivo no Google Drive.', 500, 'upload_error');
  }

  return {
    key,
    keyHash,
    audioFileId: audioRes.id,
    artworkFileId,
    track: {
      ...record.track,
      artworkUrl:
        record.track.artworkUrl && !record.track.artworkUrl.startsWith('blob:')
          ? record.track.artworkUrl
          : null,
    },
    isImported: descPayload.isImported,
    sizeBytes: record.audioBlob.size,
    modifiedTime: audioRes.modifiedTime || new Date().toISOString(),
  };
}

export async function downloadDriveTrackToOffline(
  accessToken: string,
  item: DriveOfflineTrackItem
): Promise<StoredOfflineRecord> {
  const audioRes = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(item.audioFileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!audioRes.ok) throw await parseDriveError(audioRes);
  const rawBlob = await audioRes.blob();
  if (!rawBlob || rawBlob.size < 1024) {
    throw new Error('Arquivo baixado do Google Drive está vazio ou inválido.');
  }
  const audioBlob = rawBlob.type ? rawBlob : new Blob([rawBlob], { type: 'audio/mpeg' });

  let artworkBlob: Blob | null = null;
  if (item.artworkFileId) {
    try {
      const artRes = await fetch(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(item.artworkFileId)}?alt=media`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (artRes.ok) {
        const ab = await artRes.blob();
        if (ab.size > 0 && ab.size <= MAX_DRIVE_COVER_BYTES) {
          artworkBlob = ab;
        }
      }
    } catch {
      artworkBlob = null;
    }
  }

  const record: StoredOfflineRecord = {
    key: item.key,
    track: {
      ...item.track,
      artworkUrl: null,
    },
    audioBlob,
    artworkBlob,
    sizeBytes: audioBlob.size + (artworkBlob ? artworkBlob.size : 0),
    savedAt: new Date().toISOString(),
    isImported: item.isImported,
  };
  await saveOfflineTrack(record);
  return record;
}

export async function deleteDriveOfflineItems(
  accessToken: string,
  items: DriveOfflineTrackItem[]
): Promise<number> {
  let deleted = 0;
  for (const item of items) {
    const fileIds = [item.audioFileId, item.artworkFileId].filter(
      (id): id is string => Boolean(id)
    );
    for (const fileId of fileIds) {
      const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok && res.status !== 404) {
        throw await parseDriveError(res);
      }
    }
    deleted++;
  }
  return deleted;
}
