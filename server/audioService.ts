import { ID3Writer } from 'browser-id3-writer';
import fs from 'fs';
import path from 'path';
import type {
  BatchDownloadProgress,
  DurationFilter,
  GenreCategory,
  MusicTrack,
  SortOption,
  TrackSource,
  ZipFolderLayout,
} from '../src/types.ts';

const AUDIUS_API_BASE = 'https://api.audius.co';
const AUDIUS_APP_NAME = 'acervosonoro';
const ARCHIVE_BASE = 'https://archive.org';

const SAFE_ID_REGEX = /^[a-zA-Z0-9._-]{1,120}$/;

const FALLBACK_ART_CANDIDATES = [
  'src/assets/images/playlist_default_cover_1797815320775.jpg',
  'dist/src/assets/images/playlist_default_cover_1797815320775.jpg',
];

// Strict filter to keep ONLY original full songs (exclude remixes, covers, edits, flips, DJ mixes, bootlegs, etc.)
const NON_ORIGINAL_PATTERNS: RegExp[] = [
  /\bremix(ed|es)?\b/i,
  /\brmx\b/i,
  /\bbootleg\b/i,
  /\bmash[\s-]?up\b/i,
  /\bflip\b/i,
  /\bcover\b/i,
  /\bkaraoke\b/i,
  /\btribute\b/i,
  /\brework\b/i,
  /\brefix\b/i,
  /\bre[\s-]?edit\b/i,
  /\b(dj\s*)?(mix|mixtape|megamix|set)\b/i,
  /\bpodcast\b/i,
  /\bsped[\s-]?up\b/i,
  /\bs\s*l\s*o\s*w\s*e\s*d(\s*(\+|and|&)\s*r\s*e\s*v\s*e\s*r\s*b)?\b/i,
  /\bnightcore\b/i,
  /\bdaycore\b/i,
  /\b[89]d\s*audio\b/i,
  /\bvip\s*mix\b/i,
  /\bextended\s*mix\b/i,
  /\bclub\s*mix\b/i,
  /\bradio\s*edit\b/i,
  /\btype\s*beat\b/i,
  /\bacapella\b/i,
  /\ba\s*cappella\b/i,
  /\bstems?\b/i,
  /\bmedley\b/i,
  /\bparody\b/i,
  /\bparódia\b/i,
  /\bversão\s*(acoustic|cover|remix|funk|forró|piseiro|trap|lofi|lo-fi)/i,
  /\b\(edit\)\b/i,
  /\b\[edit\]\b/i,
];

export function isOriginalSong(
  title?: string | null,
  remixOf?: unknown,
  tags?: string | null,
  genre?: string | null
): boolean {
  if (remixOf && typeof remixOf === 'object') {
    const tracks = (remixOf as { tracks?: unknown[] }).tracks;
    if (Array.isArray(tracks) && tracks.length > 0) return false;
  }
  const combinedTitle = (title || '').trim();
  if (!combinedTitle) return false;
  if (NON_ORIGINAL_PATTERNS.some((rx) => rx.test(combinedTitle))) return false;
  if (genre && /\b(podcast|audiobook|dj mix|spoken word)\b/i.test(genre)) return false;
  if (tags && /\b(remix|bootleg|mashup|cover|karaoke|podcast|dj mix)\b/i.test(tags)) return false;
  return true;
}

export const GENRE_CATEGORIES: GenreCategory[] = [
  { id: 'all', label: 'Todos os gêneros', audiusGenre: null },
  { id: 'Electronic', label: 'Eletrônica', audiusGenre: 'Electronic' },
  { id: 'Rock', label: 'Rock', audiusGenre: 'Rock' },
  { id: 'Hip-Hop/Rap', label: 'Hip-Hop & Rap', audiusGenre: 'Hip-Hop/Rap' },
  { id: 'Pop', label: 'Pop', audiusGenre: 'Pop' },
  { id: 'Jazz', label: 'Jazz', audiusGenre: 'Jazz' },
  { id: 'R&B/Soul', label: 'R&B & Soul', audiusGenre: 'R&B/Soul' },
  { id: 'Ambient', label: 'Ambient & Lo-Fi', audiusGenre: 'Ambient' },
  { id: 'House', label: 'House', audiusGenre: 'House' },
  { id: 'Techno', label: 'Techno', audiusGenre: 'Techno' },
  { id: 'Funk', label: 'Funk & Groove', audiusGenre: 'Funk' },
  { id: 'Reggae', label: 'Reggae', audiusGenre: 'Reggae' },
  { id: 'Latin', label: 'Latina', audiusGenre: 'Latin' },
  { id: 'Metal', label: 'Metal', audiusGenre: 'Metal' },
  { id: 'Folk', label: 'Folk & Acústico', audiusGenre: 'Folk' },
  { id: 'Classical', label: 'Clássica', audiusGenre: 'Classical' },
  { id: 'Alternative', label: 'Alternativo', audiusGenre: 'Alternative' },
  { id: 'Soundtrack', label: 'Trilha Sonora', audiusGenre: 'Soundtrack' },
  {
    id: 'World',
    label: 'World & Brasil',
    audiusGenre: 'World',
    archiveQuery: 'subject:"bossa nova" OR subject:"mpb" OR subject:"samba" OR subject:"choro"',
  },
  {
    id: 'BregaFunk',
    label: 'Brega Funk & Funk BR',
    audiusGenre: null,
    archiveQuery: 'title:("brega funk" OR "baile funk") OR subject:("brega funk" OR "baile funk" OR "funk carioca")',
  },
];

const GENRE_PT_MAP = new Map<string, string>(
  GENRE_CATEGORIES.filter((g) => g.id !== 'all').map((g) => [g.id.toLowerCase(), g.label])
);

export function normalizeGenreLabel(rawGenre?: string | null): string {
  if (!rawGenre || !rawGenre.trim()) return 'Geral';
  const cleaned = rawGenre.trim();
  const mapped = GENRE_PT_MAP.get(cleaned.toLowerCase());
  if (mapped) return mapped;
  return cleaned;
}

export function sanitizeId(value: string): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!SAFE_ID_REGEX.test(trimmed)) return null;
  return trimmed;
}

export function sanitizePathSegment(input: string, fallback = 'Geral'): string {
  if (!input || typeof input !== 'string') return fallback;
  const sanitized = input
    .normalize('NFC')
    .replace(/\.\./g, '')
    .replace(/[/\\<>:"|?*\x00-\x1F\x7F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return sanitized || fallback;
}

export function sanitizeDownloadFilename(name: string): string {
  return (
    sanitizePathSegment(name, 'musica')
      .replace(/[^\p{L}\p{N}\s\-_().,&]/gu, '')
      .trim() || 'musica'
  );
}

export function buildFolderRelativePath(
  layout: ZipFolderLayout,
  meta: { genre: string; artist: string; album: string; year: number | null }
): string {
  const safeGenre = sanitizePathSegment(meta.genre, 'Geral');
  const safeArtist = sanitizePathSegment(meta.artist, 'Artista Independente');
  const safeAlbum = sanitizePathSegment(meta.album, 'Single');
  const safeYear = meta.year && meta.year >= 1900 && meta.year <= 2030 ? String(meta.year) : 'Sem ano';

  if (layout === 'artist_album') return `${safeArtist}/${safeAlbum}`;
  if (layout === 'year') return safeYear;
  if (layout === 'genre_artist') return `${safeGenre}/${safeArtist}`;
  return safeGenre;
}

export function isValidHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '::1' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

interface CachedTrackEntry {
  track: MusicTrack;
  streamUrl: string;
  artworkHighUrl: string | null;
  artworkThumbUrl: string | null;
  cachedAt: number;
}

const trackCache = new Map<string, CachedTrackEntry>();
const MAX_CACHE_ENTRIES = 1600;

function cacheKey(source: TrackSource, id: string): string {
  return `${source}:${id}`;
}

function setCachedTrack(entry: CachedTrackEntry): void {
  if (trackCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = trackCache.keys().next().value;
    if (oldestKey) trackCache.delete(oldestKey);
  }
  trackCache.set(cacheKey(entry.track.source, entry.track.id), entry);
}

export function getCachedTrack(source: TrackSource, id: string): CachedTrackEntry | undefined {
  return trackCache.get(cacheKey(source, id));
}

export const downloadJobs = new Map<string, BatchDownloadProgress>();

export function updateJobProgress(job: BatchDownloadProgress): void {
  job.updatedAt = Date.now();
  downloadJobs.set(job.jobId, { ...job, failedTracks: [...job.failedTracks] });
  const cutoff = Date.now() - 15 * 60 * 1000;
  for (const [k, v] of downloadJobs.entries()) {
    if (v.updatedAt < cutoff) downloadJobs.delete(k);
  }
}

let cachedFallbackArt: Buffer | null = null;
export function getFallbackArtwork(): Buffer | null {
  if (cachedFallbackArt) return cachedFallbackArt;
  for (const rel of FALLBACK_ART_CANDIDATES) {
    const resolved = path.resolve(process.cwd(), rel);
    if (fs.existsSync(resolved)) {
      cachedFallbackArt = fs.readFileSync(resolved);
      return cachedFallbackArt;
    }
  }
  return null;
}

export function detectImageMime(buf: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export function parseCustomCoverDataUrl(dataUrl?: string | null): Buffer | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  try {
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length < 256 || buf.length > 4 * 1024 * 1024) return null;
    const mime = detectImageMime(buf);
    if (mime !== 'image/jpeg' && mime !== 'image/png') return null;
    return buf;
  } catch {
    return null;
  }
}

export function stripExistingId3v2(buffer: Buffer): Buffer {
  if (buffer.length < 10) return buffer;
  if (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) {
    const size =
      ((buffer[6] & 0x7f) << 21) |
      ((buffer[7] & 0x7f) << 14) |
      ((buffer[8] & 0x7f) << 7) |
      (buffer[9] & 0x7f);
    const hasFooter = (buffer[5] & 0x10) !== 0;
    const totalHeader = 10 + size + (hasFooter ? 10 : 0);
    if (totalHeader > 0 && totalHeader < buffer.length) {
      return buffer.subarray(totalHeader);
    }
  }
  return buffer;
}

export interface TagPayload {
  title: string;
  artist: string;
  album: string;
  genre: string;
  year: number | null;
  artworkBuffer?: Buffer | null;
}

export function embedId3Metadata(rawMp3: Buffer, meta: TagPayload): Buffer {
  const cleanAudio = stripExistingId3v2(rawMp3);
  const arrayBuffer = cleanAudio.buffer.slice(
    cleanAudio.byteOffset,
    cleanAudio.byteOffset + cleanAudio.byteLength
  ) as ArrayBuffer;

  const writer = new ID3Writer(arrayBuffer);
  writer.setFrame('TIT2', meta.title.slice(0, 180));
  writer.setFrame('TPE1', [meta.artist.slice(0, 120)]);
  writer.setFrame('TALB', (meta.album || meta.title).slice(0, 180));
  writer.setFrame('TCON', [meta.genre.slice(0, 80)]);

  if (meta.year && meta.year >= 1900 && meta.year <= 2030) {
    writer.setFrame('TYER', meta.year);
  }

  let artBuf = meta.artworkBuffer || null;
  let mime = artBuf ? detectImageMime(artBuf) : null;

  if (!artBuf || (mime !== 'image/jpeg' && mime !== 'image/png')) {
    const fallback = getFallbackArtwork();
    if (fallback) {
      artBuf = fallback;
      mime = 'image/jpeg';
    }
  }

  if (artBuf && (mime === 'image/jpeg' || mime === 'image/png')) {
    const artArrayBuffer = artBuf.buffer.slice(
      artBuf.byteOffset,
      artBuf.byteOffset + artBuf.byteLength
    ) as ArrayBuffer;
    writer.setFrame('APIC', {
      type: 3,
      data: artArrayBuffer,
      description: 'Capa do álbum',
      useUnicodeEncoding: true,
    });
  }

  const tagged = writer.addTag();
  return Buffer.from(tagged);
}

interface AudiusRawTrack {
  id?: string;
  title?: string;
  genre?: string;
  tags?: string | null;
  release_date?: string;
  duration?: number;
  play_count?: number;
  is_streamable?: boolean;
  remix_of?: { tracks?: unknown[] } | null;
  user?: { name?: string; handle?: string };
  artwork?: {
    '150x150'?: string;
    '480x480'?: string;
    '1000x1000'?: string;
  } | null;
}

function parseYear(dateStr?: string | number | null): number | null {
  if (typeof dateStr === 'number') {
    return dateStr >= 1900 && dateStr <= 2030 ? dateStr : null;
  }
  if (!dateStr || typeof dateStr !== 'string') return null;
  const match = dateStr.match(/\b(19[2-9]\d|20[0-2]\d|2030)\b/);
  return match ? parseInt(match[1], 10) : null;
}

function mapAudiusTrack(raw: AudiusRawTrack): MusicTrack | null {
  const id = raw.id ? sanitizeId(String(raw.id)) : null;
  if (!id || !raw.title) return null;
  if (raw.is_streamable === false) return null;
  const duration = Number(raw.duration || 0);
  // Keep complete original songs (60s to 10 minutes — excludes short snippets & long DJ sets)
  if (duration < 60 || duration > 600) return null;
  if (!isOriginalSong(raw.title, raw.remix_of, raw.tags, raw.genre)) return null;

  const artist = (raw.user?.name || raw.user?.handle || 'Artista Independente').trim();
  const rawGenre = (raw.genre || 'Electronic').trim();
  const year = parseYear(raw.release_date);
  const artHigh =
    raw.artwork?.['1000x1000'] || raw.artwork?.['480x480'] || raw.artwork?.['150x150'] || null;
  const artThumb =
    raw.artwork?.['480x480'] || raw.artwork?.['150x150'] || raw.artwork?.['1000x1000'] || null;
  const streamUpstream = `${AUDIUS_API_BASE}/v1/tracks/${encodeURIComponent(id)}/stream?app_name=${AUDIUS_APP_NAME}`;

  const track: MusicTrack = {
    id,
    source: 'audius',
    title: raw.title.trim(),
    artist,
    album: year ? `${artist} (${year})` : `${artist} — Single`,
    genre: normalizeGenreLabel(rawGenre),
    year,
    duration,
    bitrateLabel: 'MP3 320 kbps',
    artworkUrl: artThumb ? `/api/artwork/audius/${encodeURIComponent(id)}` : null,
    streamUrl: `/api/stream/audius/${encodeURIComponent(id)}`,
    downloadUrl: `/api/download/track/audius/${encodeURIComponent(id)}`,
    playCount: raw.play_count || 0,
    isOriginal: true,
  };

  setCachedTrack({
    track,
    streamUrl: streamUpstream,
    artworkHighUrl: artHigh && isValidHttpUrl(artHigh) ? artHigh : null,
    artworkThumbUrl: artThumb && isValidHttpUrl(artThumb) ? artThumb : null,
    cachedAt: Date.now(),
  });

  return track;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 8000): Promise<T | null> {
  if (!isValidHttpUrl(url)) return null;
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function fetchAudiusTrending(
  genre?: string | null,
  limit = 20,
  offset = 0,
  time: 'week' | 'month' | 'year' | 'allTime' = 'month'
): Promise<MusicTrack[]> {
  const params = new URLSearchParams({
    app_name: AUDIUS_APP_NAME,
    limit: String(Math.min(limit, 50)),
    offset: String(Math.max(0, offset)),
    time,
  });
  if (genre && genre !== 'all') {
    params.set('genre', genre);
  }
  const url = `${AUDIUS_API_BASE}/v1/tracks/trending?${params.toString()}`;
  const data = await fetchJsonWithTimeout<{ data?: AudiusRawTrack[] }>(url, 9000);
  if (!data?.data || !Array.isArray(data.data)) return [];
  return data.data.map(mapAudiusTrack).filter((t): t is MusicTrack => t !== null);
}

async function fetchAudiusSearch(
  query: string,
  genre?: string | null,
  limit = 28,
  offset = 0
): Promise<MusicTrack[]> {
  const params = new URLSearchParams({
    app_name: AUDIUS_APP_NAME,
    query: query.trim(),
    limit: String(Math.min(limit, 50)),
    offset: String(Math.max(0, offset)),
  });
  if (genre && genre !== 'all') {
    params.set('genre', genre);
  }
  const url = `${AUDIUS_API_BASE}/v1/tracks/search?${params.toString()}`;
  const data = await fetchJsonWithTimeout<{ data?: AudiusRawTrack[] }>(url, 9000);
  if (!data?.data || !Array.isArray(data.data)) return [];
  return data.data.map(mapAudiusTrack).filter((t): t is MusicTrack => t !== null);
}

interface ArchiveSearchDoc {
  identifier?: string;
  title?: string;
  creator?: string | string[];
  year?: number | string;
  subject?: string | string[];
  downloads?: number;
}

interface ArchiveFileMeta {
  name?: string;
  format?: string;
  title?: string;
  artist?: string;
  album?: string;
  length?: string;
  bitrate?: string;
}

function parseArchiveLength(len?: string): number {
  if (!len) return 0;
  if (/^\d+(\.\d+)?$/.test(len)) return Math.round(parseFloat(len));
  const parts = len.split(':').map((p) => parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

async function fetchArchiveTracks(
  searchQuery: string,
  limit = 10,
  preferredGenre?: string,
  page = 1,
  maxPerAlbum = 2,
  preferNetlabels = false
): Promise<MusicTrack[]> {
  const collectionClause = preferNetlabels
    ? ' AND (collection:netlabels OR collection:freemusicarchive OR collection:opensource_audio)'
    : '';
  const q = `(${searchQuery})${collectionClause} AND mediatype:audio AND format:MP3 AND NOT subject:(podcast OR audiobook OR sermon OR radio OR game OR nintendo OR remix OR cover OR karaoke)`;
  const searchUrl =
    `${ARCHIVE_BASE}/advancedsearch.php?q=${encodeURIComponent(q)}` +
    `&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=year&fl[]=subject&fl[]=downloads` +
    `&sort[]=downloads+desc&rows=${Math.min(Math.max(limit * 2, 10), 20)}&page=${Math.max(1, page)}&output=json`;

  const data = await fetchJsonWithTimeout<{ response?: { docs?: ArchiveSearchDoc[] } }>(searchUrl, 8500);
  const docs = data?.response?.docs || [];
  const results: MusicTrack[] = [];

  await Promise.all(
    docs.slice(0, Math.min(limit + 4, 10)).map(async (doc) => {
      if (results.length >= limit) return;
      const id = doc.identifier ? sanitizeId(doc.identifier) : null;
      if (!id) return;
      const meta = await fetchJsonWithTimeout<{ files?: ArchiveFileMeta[] }>(
        `${ARCHIVE_BASE}/metadata/${encodeURIComponent(id)}`,
        6500
      );
      const files = meta?.files || [];
      const rawCreator = Array.isArray(doc.creator) ? doc.creator[0] : doc.creator;
      const year = parseYear(doc.year);
      const subjectStr = Array.isArray(doc.subject) ? doc.subject[0] : doc.subject;
      const subjectAll = Array.isArray(doc.subject) ? doc.subject.join(' ') : doc.subject;
      const genreLabel = preferredGenre
        ? normalizeGenreLabel(preferredGenre)
        : normalizeGenreLabel(subjectStr || 'Clássicos');
      const artUpstream = `${ARCHIVE_BASE}/services/img/${encodeURIComponent(id)}`;

      let addedFromDoc = 0;
      for (const mp3File of files) {
        if (results.length >= limit || addedFromDoc >= maxPerAlbum) break;
        if (!mp3File.name || !mp3File.name.toLowerCase().endsWith('.mp3')) continue;
        const dur = parseArchiveLength(mp3File.length);
        if (dur < 60 || dur > 540) continue;
        const candidateTitle = (mp3File.title || doc.title || mp3File.name.replace(/\.mp3$/i, '')).trim();
        if (!isOriginalSong(candidateTitle, null, subjectAll)) continue;

        const artist = (mp3File.artist || rawCreator || 'Acervo Histórico').trim();
        const bitrate = mp3File.bitrate ? `MP3 ${mp3File.bitrate} kbps` : 'MP3 Alta Qualidade';
        const fileParam = encodeURIComponent(mp3File.name);
        const streamUpstream = `${ARCHIVE_BASE}/download/${encodeURIComponent(id)}/${mp3File.name
          .split('/')
          .map(encodeURIComponent)
          .join('/')}`;

        const track: MusicTrack = {
          id,
          source: 'archive',
          title: candidateTitle.slice(0, 120),
          artist: artist.slice(0, 80),
          album: (mp3File.album || doc.title || `${artist} — Acervo`).slice(0, 120),
          genre: genreLabel,
          year,
          duration: dur,
          bitrateLabel: bitrate,
          artworkUrl: `/api/artwork/archive/${encodeURIComponent(id)}`,
          streamUrl: `/api/stream/archive/${encodeURIComponent(id)}?file=${fileParam}`,
          downloadUrl: `/api/download/track/archive/${encodeURIComponent(id)}?file=${fileParam}`,
          playCount: doc.downloads || 0,
          archiveFile: mp3File.name,
          isOriginal: true,
        };

        if (addedFromDoc === 0) {
          setCachedTrack({
            track,
            streamUrl: streamUpstream,
            artworkHighUrl: artUpstream,
            artworkThumbUrl: artUpstream,
            cachedAt: Date.now(),
          });
        }

        results.push(track);
        addedFromDoc += 1;
      }
    })
  );

  return results.slice(0, limit);
}

export async function ensureTrackResolved(
  source: TrackSource,
  id: string,
  archiveFileHint?: string
): Promise<CachedTrackEntry | null> {
  const safeId = sanitizeId(id);
  if (!safeId) return null;

  const existing = getCachedTrack(source, safeId);
  if (existing && (!archiveFileHint || existing.track.archiveFile === archiveFileHint)) {
    return existing;
  }

  if (source === 'audius') {
    const res = await fetchJsonWithTimeout<{ data?: AudiusRawTrack }>(
      `${AUDIUS_API_BASE}/v1/tracks/${encodeURIComponent(safeId)}?app_name=${AUDIUS_APP_NAME}`,
      8000
    );
    if (res?.data) {
      mapAudiusTrack(res.data);
      return getCachedTrack('audius', safeId) || null;
    }
    return null;
  }

  if (source === 'archive') {
    const meta = await fetchJsonWithTimeout<{
      metadata?: {
        title?: string;
        creator?: string | string[];
        year?: string | number;
        subject?: string | string[];
      };
      files?: ArchiveFileMeta[];
    }>(`${ARCHIVE_BASE}/metadata/${encodeURIComponent(safeId)}`, 8000);
    const files = meta?.files || [];
    const chosen =
      (archiveFileHint && files.find((f) => f.name === archiveFileHint)) ||
      files.find((f) => f.name && f.name.toLowerCase().endsWith('.mp3'));
    if (!chosen || !chosen.name) return null;

    const rawCreator = Array.isArray(meta?.metadata?.creator)
      ? meta?.metadata?.creator[0]
      : meta?.metadata?.creator;
    const artist = (chosen.artist || rawCreator || 'Acervo Histórico').trim();
    const title = (chosen.title || meta?.metadata?.title || chosen.name.replace(/\.mp3$/i, '')).trim();
    const year = parseYear(meta?.metadata?.year);
    const rawSubject = Array.isArray(meta?.metadata?.subject)
      ? meta?.metadata?.subject[0]
      : meta?.metadata?.subject;

    const streamUpstream = `${ARCHIVE_BASE}/download/${encodeURIComponent(safeId)}/${chosen.name
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`;
    const artUpstream = `${ARCHIVE_BASE}/services/img/${encodeURIComponent(safeId)}`;

    const entry: CachedTrackEntry = {
      track: {
        id: safeId,
        source: 'archive',
        title,
        artist,
        album: chosen.album || meta?.metadata?.title || artist,
        genre: normalizeGenreLabel(rawSubject || 'Clássicos'),
        year,
        duration: parseArchiveLength(chosen.length),
        bitrateLabel: chosen.bitrate ? `MP3 ${chosen.bitrate} kbps` : 'MP3 Alta Qualidade',
        artworkUrl: `/api/artwork/archive/${encodeURIComponent(safeId)}`,
        streamUrl: `/api/stream/archive/${encodeURIComponent(safeId)}`,
        downloadUrl: `/api/download/track/archive/${encodeURIComponent(safeId)}`,
        archiveFile: chosen.name,
        isOriginal: true,
      },
      streamUrl: streamUpstream,
      artworkHighUrl: artUpstream,
      artworkThumbUrl: artUpstream,
      cachedAt: Date.now(),
    };
    setCachedTrack(entry);
    return entry;
  }

  return null;
}

export interface CatalogQueryParams {
  genre?: string;
  query?: string;
  year?: string;
  decade?: string;
  artist?: string;
  source?: 'all' | 'audius' | 'archive';
  duration?: DurationFilter;
  sort?: SortOption;
  offset?: number;
}

export async function queryCatalog(
  params: CatalogQueryParams
): Promise<{ tracks: MusicTrack[]; hasMore: boolean }> {
  const genre = params.genre && params.genre !== 'all' ? params.genre : null;
  const query = (params.query || '').trim();
  const yearFilter = params.year && params.year !== 'all' ? parseInt(params.year, 10) : null;
  const decadeFilter = params.decade && params.decade !== 'all' ? params.decade : null;
  const artistFilter = (params.artist || '').trim().toLowerCase();
  const sourceFilter: 'all' | 'audius' | 'archive' =
    params.source === 'audius' || params.source === 'archive' ? params.source : 'all';
  const durationFilter: DurationFilter = params.duration || 'all';
  const offset = Math.max(0, Math.min(200, Number(params.offset || 0)));
  const page = Math.floor(offset / 24) + 1;

  const includeAudius = sourceFilter === 'all' || sourceFilter === 'audius';
  const includeArchive = sourceFilter === 'all' || sourceFilter === 'archive';

  let tracks: MusicTrack[] = [];

  if (query) {
    const safePhrase = escapeArchiveLucene(query);
    const tasks: Promise<MusicTrack[]>[] = [];
    if (includeAudius) tasks.push(fetchAudiusSearch(query, genre, 36, offset));
    if (includeArchive && safePhrase) {
      tasks.push(fetchArchiveTracks(safePhrase, 12, genre || undefined, page, 3, false));
      tasks.push(fetchArchiveTracks(safePhrase, 8, genre || undefined, page, 3, true));
    }
    tracks = (await Promise.all(tasks)).flat();
  } else if (genre) {
    const category = GENRE_CATEGORIES.find((g) => g.id === genre);
    const promises: Promise<MusicTrack[]>[] = [];
    if (includeAudius) {
      if (category?.audiusGenre) {
        promises.push(fetchAudiusTrending(category.audiusGenre, 30, offset, offset > 0 ? 'allTime' : 'month'));
        if (offset === 0) promises.push(fetchAudiusSearch(category.audiusGenre, category.audiusGenre, 16, 0));
      } else if (genre === 'BregaFunk') {
        promises.push(fetchAudiusSearch('baile funk', null, 28, offset));
        promises.push(fetchAudiusSearch('brega funk', null, 20, offset));
      } else {
        promises.push(fetchAudiusSearch(genre, null, 28, offset));
      }
    }
    if (includeArchive) {
      if (category?.archiveQuery) {
        promises.push(
          fetchArchiveTracks(category.archiveQuery, sourceFilter === 'archive' ? 20 : 12, category.label, page, 2, false)
        );
      } else {
        promises.push(fetchArchiveTracks(genre, sourceFilter === 'archive' ? 20 : 8, genre, page, 2, true));
      }
    }
    tracks = (await Promise.all(promises)).flat();
  } else {
    const curatedGenres = [
      'Electronic',
      'Rock',
      'Hip-Hop/Rap',
      'Pop',
      'Jazz',
      'R&B/Soul',
      'Ambient',
      'Funk',
    ];
    const tasks: Promise<MusicTrack[]>[] = [];
    if (includeAudius) {
      tasks.push(
        Promise.all(
          curatedGenres.map((g) =>
            fetchAudiusTrending(g, 8, Math.floor(offset / 4), offset > 0 ? 'year' : 'month')
          )
        ).then((groups) => groups.flat())
      );
    }
    if (includeArchive) {
      tasks.push(
        fetchArchiveTracks('subject:"bossa nova" OR subject:"samba" OR subject:"mpb"', 8, 'World', page, 2, false)
      );
      tasks.push(
        fetchArchiveTracks('rock OR jazz OR electronic OR funk', sourceFilter === 'archive' ? 24 : 8, undefined, page, 2, true)
      );
    }
    tracks = (await Promise.all(tasks)).flat();
  }

  // Deduplicate by source:id:archiveFile and skip numbered duplicates like "( 1)"
  const seen = new Set<string>();
  const seenTitleArtist = new Set<string>();
  let unique = tracks.filter((t) => {
    const key = `${t.source}:${t.id}:${t.archiveFile || ''}`;
    if (seen.has(key)) return false;
    const normTitle = t.title.toLowerCase().replace(/\s*\(\s*\d+\s*\)\s*$/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const normKey = `${t.artist.toLowerCase().trim()}::${normTitle}`;
    if (normTitle && seenTitleArtist.has(normKey)) return false;
    seen.add(key);
    if (normTitle) seenTitleArtist.add(normKey);
    return true;
  });

  if (yearFilter && !Number.isNaN(yearFilter)) {
    unique = unique.filter((t) => t.year === yearFilter);
  }

  if (decadeFilter) {
    unique = unique.filter((t) => {
      if (!t.year) return false;
      if (decadeFilter === '2020s') return t.year >= 2020;
      if (decadeFilter === '2010s') return t.year >= 2010 && t.year <= 2019;
      if (decadeFilter === '2000s') return t.year >= 2000 && t.year <= 2009;
      if (decadeFilter === '1990s') return t.year >= 1990 && t.year <= 1999;
      if (decadeFilter === 'classic') return t.year < 1990;
      return true;
    });
  }

  if (artistFilter && artistFilter !== 'all') {
    unique = unique.filter((t) => t.artist.toLowerCase() === artistFilter);
  }

  if (durationFilter === 'short') {
    unique = unique.filter((t) => t.duration > 0 && t.duration < 180);
  } else if (durationFilter === 'medium') {
    unique = unique.filter((t) => t.duration >= 180 && t.duration <= 300);
  } else if (durationFilter === 'long') {
    unique = unique.filter((t) => t.duration > 300);
  }

  const normalizedQ = query.toLowerCase();
  const sort: SortOption = params.sort || 'relevance';
  if (sort === 'year_desc') {
    unique.sort((a, b) => (b.year || 0) - (a.year || 0));
  } else if (sort === 'year_asc') {
    unique.sort((a, b) => (a.year || 9999) - (b.year || 9999));
  } else if (sort === 'duration_desc') {
    unique.sort((a, b) => b.duration - a.duration);
  } else if (sort === 'artist_asc') {
    unique.sort((a, b) => a.artist.localeCompare(b.artist, 'pt-BR'));
  } else if (normalizedQ) {
    unique.sort((a, b) => {
      const score = (t: MusicTrack) => {
        const ti = t.title.toLowerCase();
        const ar = t.artist.toLowerCase();
        if (ti === normalizedQ || ar === normalizedQ) return 4;
        if (ti.includes(normalizedQ) && ar.includes(normalizedQ)) return 3;
        if (ti.includes(normalizedQ) || ar.includes(normalizedQ)) return 2;
        return 0;
      };
      const diff = score(b) - score(a);
      if (diff !== 0) return diff;
      return (b.playCount || 0) - (a.playCount || 0);
    });
  } else {
    unique.sort((a, b) => (b.playCount || 0) - (a.playCount || 0));
  }

  const hasMore = unique.length >= 6 && offset < 160;
  return { tracks: unique, hasMore };
}

export async function fetchArtworkBytes(url: string | null): Promise<Buffer | null> {
  if (!url || !isValidHttpUrl(url)) return null;
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/')) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 512 || buf.length > 8 * 1024 * 1024) return null;
    return buf;
  } catch {
    return null;
  }
}

export async function fetchTaggedMp3Buffer(
  source: TrackSource,
  id: string,
  overrides?: {
    title?: string;
    artist?: string;
    album?: string;
    genre?: string;
    year?: number | null;
    archiveFile?: string;
    customCoverBuffer?: Buffer | null;
  }
): Promise<{
  filename: string;
  genreFolder: string;
  buffer: Buffer;
  title: string;
  artist: string;
  album: string;
  genre: string;
  year: number | null;
  duration: number;
} | null> {
  const entry = await ensureTrackResolved(source, id, overrides?.archiveFile);
  if (!entry || !isValidHttpUrl(entry.streamUrl)) return null;

  const customCover = overrides?.customCoverBuffer || null;
  const [audioRes, artworkBuf] = await Promise.all([
    fetch(entry.streamUrl, {
      redirect: 'follow',
      signal: AbortSignal.timeout(45000),
    }),
    customCover ? Promise.resolve(customCover) : fetchArtworkBytes(entry.artworkHighUrl || entry.artworkThumbUrl),
  ]);

  if (!audioRes.ok) return null;

  const rawMp3 = Buffer.from(await audioRes.arrayBuffer());
  if (rawMp3.length < 16384) return null;

  const title = (overrides?.title || entry.track.title).trim();
  const artist = (overrides?.artist || entry.track.artist).trim();
  const genre = normalizeGenreLabel(overrides?.genre || entry.track.genre);
  const album = (overrides?.album || entry.track.album || `${artist} — ${genre}`).trim();
  const year = overrides?.year ?? entry.track.year;

  const taggedBuffer = embedId3Metadata(rawMp3, {
    title,
    artist,
    album,
    genre,
    year,
    artworkBuffer: artworkBuf,
  });

  const safeArtist = sanitizeDownloadFilename(artist);
  const safeTitle = sanitizeDownloadFilename(title);
  const genreFolder = sanitizePathSegment(genre, 'Geral');

  return {
    filename: `${safeArtist} - ${safeTitle}.mp3`,
    genreFolder,
    buffer: taggedBuffer,
    title,
    artist,
    album,
    genre,
    year,
    duration: entry.track.duration || 0,
  };
}

const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

function parseYouTubeDuration(lengthText?: string): number {
  if (!lengthText) return 0;
  const parts = lengthText
    .trim()
    .split(':')
    .map((p) => parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

export async function searchYouTubeTracks(query: string, limit = 20): Promise<MusicTrack[]> {
  const cleanedQuery = query.trim().slice(0, 120);
  if (!cleanedQuery) return [];

  try {
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
      `${cleanedQuery} audio`
    )}&hl=pt-BR`;

    const res = await fetch(searchUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
      },
      signal: AbortSignal.timeout(9000),
    });

    if (!res.ok) return [];
    const html = await res.text();
    const match = html.match(/var ytInitialData = (\{.*?\});<\/script>/);
    if (!match) return [];

    const data = JSON.parse(match[1]) as Record<string, unknown>;
    const contents =
      ((data.contents as Record<string, unknown>)?.twoColumnSearchResultsRenderer as Record<string, unknown>)
        ?.primaryContents as Record<string, unknown>;
    const sections = ((contents?.sectionListRenderer as Record<string, unknown>)?.contents as Array<
      Record<string, unknown>
    >) || [];

    const tracks: MusicTrack[] = [];
    const seen = new Set<string>();

    for (const sec of sections) {
      const itemSec = sec?.itemSectionRenderer as Record<string, unknown> | undefined;
      const items = (itemSec?.contents as Array<Record<string, unknown>>) || [];
      for (const item of items) {
        if (tracks.length >= limit) break;
        const v = item?.videoRenderer as Record<string, unknown> | undefined;
        if (!v) continue;

        const videoId = typeof v.videoId === 'string' ? v.videoId : '';
        if (!YOUTUBE_ID_REGEX.test(videoId) || seen.has(videoId)) continue;

        const titleRuns = ((v.title as Record<string, unknown>)?.runs as Array<{ text?: string }>) || [];
        const rawTitle = (titleRuns[0]?.text || '').trim();
        if (!rawTitle) continue;

        const ownerRuns = ((v.ownerText as Record<string, unknown>)?.runs as Array<{ text?: string }>) || [];
        const channel = (ownerRuns[0]?.text || 'YouTube Music').trim();

        const lengthText = ((v.lengthText as Record<string, unknown>)?.simpleText as string) || '';
        const duration = parseYouTubeDuration(lengthText);
        // Only full individual songs (60s–10 min); excludes shorts and multi-hour albums/lives
        if (duration < 60 || duration > 600) continue;

        // Filter to original tracks only
        if (!isOriginalSong(rawTitle, null, null, null)) continue;

        const publishedText =
          ((v.publishedTimeText as Record<string, unknown>)?.simpleText as string) || '';
        let year: number | null = parseYear(rawTitle);
        if (!year && publishedText) {
          const yearsAgoMatch = publishedText.match(/há\s+(\d+)\s+ano/i);
          if (yearsAgoMatch) {
            const diff = parseInt(yearsAgoMatch[1], 10);
            if (!Number.isNaN(diff)) year = new Date().getFullYear() - diff;
          }
        }

        // Split "Artist - Title" when formatted nicely; clean generic "Release - Topic" channel names
        const cleanedChannel = channel.replace(/\s*-\s*Topic$/i, '').trim();
        let artist = /^release$/i.test(cleanedChannel) ? cleanedQuery.replace(/\s+(oficial|official)$/i, '').trim() : cleanedChannel;
        let title = rawTitle;
        const dashSplit = rawTitle.split(/\s+[-–]\s+/);
        if (dashSplit.length >= 2 && dashSplit[0].length <= 45) {
          artist = dashSplit[0].trim();
          title = dashSplit.slice(1).join(' - ').trim();
        }

        seen.add(videoId);
        tracks.push({
          id: videoId,
          source: 'youtube',
          title: title.slice(0, 150),
          artist: artist.slice(0, 100),
          album: channel,
          genre: 'YouTube',
          year,
          duration,
          bitrateLabel: 'Streaming YouTube',
          artworkUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          streamUrl: '',
          downloadUrl: '',
          externalUrl: `https://www.youtube.com/watch?v=${videoId}`,
          isOriginal: true,
        });
      }
      if (tracks.length >= limit) break;
    }

    return tracks;
  } catch (err) {
    console.error('YouTube search error:', err);
    return [];
  }
}

interface AudiusUser {
  id?: string;
  name?: string;
  handle?: string;
  track_count?: number;
}

export interface ArtistMp3Group {
  artist: string;
  source: 'audius' | 'archive' | 'mixed';
  trackCount: number;
  coverUrl: string | null;
  years: string;
  tracks: MusicTrack[];
}

function escapeArchiveLucene(input: string): string {
  return input.replace(/[\\"'():^~*?!\[\]{}]/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function searchArtistMp3Tracks(
  rawQuery: string,
  limit = 40
): Promise<{ tracks: MusicTrack[]; artists: ArtistMp3Group[] }> {
  const cleaned = rawQuery.trim().slice(0, 100);
  if (!cleaned) return { tracks: [], artists: [] };

  const normalizedQuery = cleaned.toLowerCase();
  const safeArchivePhrase = escapeArchiveLucene(cleaned);

  const audiusUsersPromise = (async (): Promise<MusicTrack[]> => {
    const usersUrl = `${AUDIUS_API_BASE}/v1/users/search?query=${encodeURIComponent(
      cleaned
    )}&app_name=${AUDIUS_APP_NAME}&limit=5`;
    const usersRes = await fetchJsonWithTimeout<{ data?: AudiusUser[] }>(usersUrl, 8000);
    const users = (usersRes?.data || [])
      .filter((u) => u.id && (u.track_count || 0) > 0)
      .slice(0, 3);

    const trackLists = await Promise.all(
      users.map(async (u) => {
        const uid = sanitizeId(String(u.id));
        if (!uid) return [];
        const url = `${AUDIUS_API_BASE}/v1/users/${encodeURIComponent(
          uid
        )}/tracks?app_name=${AUDIUS_APP_NAME}&limit=16&sort=plays`;
        const data = await fetchJsonWithTimeout<{ data?: AudiusRawTrack[] }>(url, 8000);
        if (!data?.data || !Array.isArray(data.data)) return [];
        return data.data.map(mapAudiusTrack).filter((t): t is MusicTrack => t !== null);
      })
    );
    return trackLists.flat();
  })();

  const audiusTrackSearchPromise = fetchAudiusSearch(cleaned, null, 24, 0);

  const archiveArtistPromise = (async (): Promise<MusicTrack[]> => {
    if (!safeArchivePhrase) return [];
    const q =
      `(creator:"${safeArchivePhrase}" OR title:"${safeArchivePhrase}") ` +
      `AND mediatype:audio AND format:MP3 ` +
      `AND NOT subject:(podcast OR audiobook OR sermon OR radio OR game OR nintendo OR remix OR cover OR karaoke)`;
    const searchUrl =
      `${ARCHIVE_BASE}/advancedsearch.php?q=${encodeURIComponent(q)}` +
      `&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=year&fl[]=subject&fl[]=downloads` +
      `&sort[]=downloads+desc&rows=8&page=1&output=json`;
    const data = await fetchJsonWithTimeout<{ response?: { docs?: ArchiveSearchDoc[] } }>(
      searchUrl,
      8000
    );
    const docs = data?.response?.docs || [];
    const found: MusicTrack[] = [];

    await Promise.all(
      docs.slice(0, 5).map(async (doc) => {
        const id = doc.identifier ? sanitizeId(doc.identifier) : null;
        if (!id) return;
        const meta = await fetchJsonWithTimeout<{ files?: ArchiveFileMeta[] }>(
          `${ARCHIVE_BASE}/metadata/${encodeURIComponent(id)}`,
          7000
        );
        const files = meta?.files || [];
        const rawCreator = Array.isArray(doc.creator) ? doc.creator[0] : doc.creator;
        const docCreatorLower = (rawCreator || '').toLowerCase();
        const year = parseYear(doc.year);
        const subjectStr = Array.isArray(doc.subject) ? doc.subject[0] : doc.subject;
        const genreLabel = normalizeGenreLabel(subjectStr || 'Clássicos');
        const artUpstream = `${ARCHIVE_BASE}/services/img/${encodeURIComponent(id)}`;

        let addedFromDoc = 0;
        for (const f of files) {
          if (addedFromDoc >= 8) break;
          if (!f.name || !f.name.toLowerCase().endsWith('.mp3')) continue;
          const dur = parseArchiveLength(f.length);
          if (dur < 60 || dur > 540) continue;
          const candidateTitle = (f.title || f.name.replace(/\.mp3$/i, '')).trim();
          const candidateArtist = (f.artist || rawCreator || 'Acervo Histórico').trim();
          const matchesArtist =
            candidateArtist.toLowerCase().includes(normalizedQuery) ||
            docCreatorLower.includes(normalizedQuery) ||
            (doc.title || '').toLowerCase().includes(normalizedQuery);
          if (!matchesArtist) continue;
          if (
            !isOriginalSong(
              candidateTitle,
              null,
              Array.isArray(doc.subject) ? doc.subject.join(' ') : doc.subject
            )
          ) {
            continue;
          }

          const fileParam = encodeURIComponent(f.name);
          const streamUpstream = `${ARCHIVE_BASE}/download/${encodeURIComponent(id)}/${f.name
            .split('/')
            .map(encodeURIComponent)
            .join('/')}`;
          const bitrate = f.bitrate ? `MP3 ${f.bitrate} kbps` : 'MP3 Alta Qualidade';

          const track: MusicTrack = {
            id,
            source: 'archive',
            title: candidateTitle.slice(0, 120),
            artist: candidateArtist.slice(0, 80),
            album: (f.album || doc.title || `${candidateArtist} — Acervo`).slice(0, 120),
            genre: genreLabel,
            year,
            duration: dur,
            bitrateLabel: bitrate,
            artworkUrl: `/api/artwork/archive/${encodeURIComponent(id)}`,
            streamUrl: `/api/stream/archive/${encodeURIComponent(id)}?file=${fileParam}`,
            downloadUrl: `/api/download/track/archive/${encodeURIComponent(id)}?file=${fileParam}`,
            playCount: doc.downloads || 0,
            archiveFile: f.name,
            isOriginal: true,
          };

          // Cache first file for quick artwork/fallback lookups
          if (addedFromDoc === 0) {
            setCachedTrack({
              track,
              streamUrl: streamUpstream,
              artworkHighUrl: artUpstream,
              artworkThumbUrl: artUpstream,
              cachedAt: Date.now(),
            });
          }

          found.push(track);
          addedFromDoc += 1;
        }
      })
    );

    return found;
  })();

  const [userTracks, searchTracks, archiveTracks] = await Promise.all([
    audiusUsersPromise,
    audiusTrackSearchPromise,
    archiveArtistPromise,
  ]);

  const combined = [...userTracks, ...archiveTracks, ...searchTracks];
  const seen = new Set<string>();
  const unique: MusicTrack[] = [];
  for (const t of combined) {
    const key = `${t.source}:${t.id}:${t.archiveFile || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(t);
  }

  // Prioritize tracks whose artist actually matches the query
  unique.sort((a, b) => {
    const aExact = a.artist.toLowerCase() === normalizedQuery ? 2 : a.artist.toLowerCase().includes(normalizedQuery) ? 1 : 0;
    const bExact = b.artist.toLowerCase() === normalizedQuery ? 2 : b.artist.toLowerCase().includes(normalizedQuery) ? 1 : 0;
    if (bExact !== aExact) return bExact - aExact;
    return (b.playCount || 0) - (a.playCount || 0);
  });

  const sliced = unique.slice(0, limit);

  const grouped = new Map<string, MusicTrack[]>();
  for (const t of sliced) {
    const list = grouped.get(t.artist) || [];
    list.push(t);
    grouped.set(t.artist, list);
  }

  const artists: ArtistMp3Group[] = Array.from(grouped.entries()).map(([artist, list]) => {
    const sources = new Set(list.map((x) => x.source));
    const source: 'audius' | 'archive' | 'mixed' =
      sources.size > 1 ? 'mixed' : list[0]?.source === 'archive' ? 'archive' : 'audius';
    const yrs = list.map((x) => x.year).filter((y): y is number => typeof y === 'number');
    const minYr = yrs.length ? Math.min(...yrs) : null;
    const maxYr = yrs.length ? Math.max(...yrs) : null;
    const years = minYr && maxYr ? (minYr === maxYr ? String(minYr) : `${minYr}–${maxYr}`) : '—';
    return {
      artist,
      source,
      trackCount: list.length,
      coverUrl: list.find((x) => x.artworkUrl)?.artworkUrl || null,
      years,
      tracks: list,
    };
  });

  artists.sort((a, b) => {
    const aMatch = a.artist.toLowerCase() === normalizedQuery ? 2 : a.artist.toLowerCase().includes(normalizedQuery) ? 1 : 0;
    const bMatch = b.artist.toLowerCase() === normalizedQuery ? 2 : b.artist.toLowerCase().includes(normalizedQuery) ? 1 : 0;
    if (bMatch !== aMatch) return bMatch - aMatch;
    return b.trackCount - a.trackCount;
  });

  return { tracks: sliced, artists };
}

