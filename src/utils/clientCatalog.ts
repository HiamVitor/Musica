import JSZip from 'jszip';
import type {
  BatchDownloadProgress,
  DurationFilter,
  FailedTrackInfo,
  GenreCategory,
  MusicTrack,
  SortOption,
  ZipFolderLayout,
} from '../types.ts';

const AUDIUS_API_BASE = 'https://api.audius.co';
const AUDIUS_APP_NAME = 'acervosonoro';
const ARCHIVE_BASE = 'https://archive.org';
const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

export const CLIENT_GENRE_CATEGORIES: GenreCategory[] = [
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
    archiveQuery:
      'title:("brega funk" OR "baile funk") OR subject:("brega funk" OR "baile funk" OR "funk carioca")',
  },
];

const GENRE_PT_MAP = new Map<string, string>(
  CLIENT_GENRE_CATEGORIES.filter((g) => g.id !== 'all').map((g) => [g.id.toLowerCase(), g.label])
);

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
  /\b\(edit\)\b/i,
  /\b\[edit\]\b/i,
];

let detectedBackendAvailable: boolean | null = null;

export function isKnownStaticHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  if (
    host.endsWith('.github.io') ||
    host.endsWith('.netlify.app') ||
    host.endsWith('.pages.dev')
  ) {
    return true;
  }
  return detectedBackendAvailable === false;
}

export function markBackendAvailable(available: boolean): void {
  detectedBackendAvailable = available;
}

export function getBackendAvailableHint(): boolean | null {
  if (isKnownStaticHost()) return false;
  return detectedBackendAvailable;
}

function normalizeGenreLabel(rawGenre?: string | null): string {
  if (!rawGenre || !rawGenre.trim()) return 'Geral';
  const cleaned = rawGenre.trim();
  return GENRE_PT_MAP.get(cleaned.toLowerCase()) || cleaned;
}

function parseYear(dateStr?: string | number | null): number | null {
  if (typeof dateStr === 'number') {
    return dateStr >= 1900 && dateStr <= 2030 ? dateStr : null;
  }
  if (!dateStr || typeof dateStr !== 'string') return null;
  const match = dateStr.match(/\b(19[2-9]\d|20[0-2]\d|2030)\b/);
  return match ? parseInt(match[1], 10) : null;
}

function isOriginalSong(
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

function parseArchiveLength(len?: string): number {
  if (!len) return 0;
  if (/^\d+(\.\d+)?$/.test(len)) return Math.round(parseFloat(len));
  const parts = len.split(':').map((p) => parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

function escapeArchiveLucene(input: string): string {
  return input.replace(/[\\"'():^~*?!\[\]{}]/g, ' ').replace(/\s+/g, ' ').trim();
}

function sanitizeSegment(input: string, fallback = 'Geral'): string {
  return (
    (input || '')
      .normalize('NFC')
      .replace(/\.\./g, '')
      .replace(/[/\\<>:"|?*\x00-\x1F\x7F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || fallback
  );
}

export function resolveDirectTrackStreamUrl(track: MusicTrack): string {
  const url = track.streamUrl || '';
  if (url && /^https?:\/\//i.test(url)) return url;
  if (track.source === 'audius' && track.id) {
    return `${AUDIUS_API_BASE}/v1/tracks/${encodeURIComponent(track.id)}/stream?app_name=${AUDIUS_APP_NAME}`;
  }
  if (track.source === 'archive' && track.id && track.archiveFile) {
    return `${ARCHIVE_BASE}/download/${encodeURIComponent(track.id)}/${track.archiveFile
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`;
  }
  return url;
}

export async function resolveArchiveDirectStreamUrl(
  trackId: string
): Promise<{ url: string; archiveFile: string } | null> {
  if (!trackId) return null;
  const meta = await fetchJson<{ files?: ArchiveFileMeta[] }>(
    `${ARCHIVE_BASE}/metadata/${encodeURIComponent(trackId)}`,
    9000
  );
  const files = meta?.files || [];
  const mp3 = files.find(
    (f) =>
      f.name &&
      f.name.toLowerCase().endsWith('.mp3') &&
      parseArchiveLength(f.length) >= 30
  ) || files.find((f) => f.name && f.name.toLowerCase().endsWith('.mp3'));
  if (!mp3?.name) return null;
  return {
    archiveFile: mp3.name,
    url: `${ARCHIVE_BASE}/download/${encodeURIComponent(trackId)}/${mp3.name
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`,
  };
}

export function resolveDirectTrackArtworkUrl(track: MusicTrack): string | null {
  const art = track.artworkUrl || null;
  if (art && /^https?:\/\//i.test(art)) return art;
  if (art && !art.startsWith('/api/artwork/')) return art;
  if (track.source === 'archive' && track.id) {
    return `${ARCHIVE_BASE}/services/img/${encodeURIComponent(track.id)}`;
  }
  if (track.source === 'youtube' && track.id) {
    return `https://i.ytimg.com/vi/${track.id}/hqdefault.jpg`;
  }
  return art;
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
  title?: string;
  artist?: string;
  album?: string;
  length?: string;
  bitrate?: string;
}

async function fetchJson<T>(url: string, timeoutMs = 9000): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

function mapAudiusDirect(raw: AudiusRawTrack): MusicTrack | null {
  const id = raw.id ? String(raw.id).trim() : '';
  if (!id || !raw.title) return null;
  if (raw.is_streamable === false) return null;
  const duration = Number(raw.duration || 0);
  if (duration < 60 || duration > 600) return null;
  if (!isOriginalSong(raw.title, raw.remix_of, raw.tags, raw.genre)) return null;

  const artist = (raw.user?.name || raw.user?.handle || 'Artista Independente').trim();
  const year = parseYear(raw.release_date);
  const artThumb =
    raw.artwork?.['480x480'] || raw.artwork?.['150x150'] || raw.artwork?.['1000x1000'] || null;
  const directStream = `${AUDIUS_API_BASE}/v1/tracks/${encodeURIComponent(id)}/stream?app_name=${AUDIUS_APP_NAME}`;

  return {
    id,
    source: 'audius',
    title: raw.title.trim(),
    artist,
    album: year ? `${artist} (${year})` : `${artist} — Single`,
    genre: normalizeGenreLabel(raw.genre || 'Electronic'),
    year,
    duration,
    bitrateLabel: 'MP3 320 kbps',
    artworkUrl: artThumb,
    streamUrl: directStream,
    downloadUrl: directStream,
    playCount: raw.play_count || 0,
    isOriginal: true,
  };
}

async function fetchAudiusDirectList(params: {
  query?: string;
  genre?: string | null;
  limit: number;
  offset: number;
}): Promise<MusicTrack[]> {
  const qs = new URLSearchParams({
    app_name: AUDIUS_APP_NAME,
    limit: String(Math.min(params.limit, 50)),
    offset: String(Math.max(0, params.offset)),
  });
  let endpoint = 'trending';
  if (params.query?.trim()) {
    endpoint = 'search';
    qs.set('query', params.query.trim());
  } else {
    qs.set('time', 'month');
  }
  if (params.genre && params.genre !== 'all') {
    qs.set('genre', params.genre);
  }
  const data = await fetchJson<{ data?: AudiusRawTrack[] }>(
    `${AUDIUS_API_BASE}/v1/tracks/${endpoint}?${qs.toString()}`,
    10000
  );
  if (!data?.data || !Array.isArray(data.data)) return [];
  return data.data.map(mapAudiusDirect).filter((t): t is MusicTrack => t !== null);
}

async function fetchArchiveDirectList(params: {
  searchQuery: string;
  limit: number;
  preferredGenre?: string;
  page?: number;
  maxPerAlbum?: number;
}): Promise<MusicTrack[]> {
  const q = `(${params.searchQuery}) AND mediatype:audio AND format:MP3 AND NOT subject:(podcast OR audiobook OR sermon OR radio OR game OR nintendo OR remix OR cover OR karaoke)`;
  const searchUrl =
    `${ARCHIVE_BASE}/advancedsearch.php?q=${encodeURIComponent(q)}` +
    `&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=year&fl[]=subject&fl[]=downloads` +
    `&sort[]=downloads+desc&rows=${Math.min(Math.max(params.limit * 2, 10), 18)}&page=${Math.max(1, params.page || 1)}&output=json`;

  const data = await fetchJson<{ response?: { docs?: ArchiveSearchDoc[] } }>(searchUrl, 9000);
  const docs = data?.response?.docs || [];
  const results: MusicTrack[] = [];

  await Promise.all(
    docs.slice(0, Math.min(params.limit + 2, 8)).map(async (doc) => {
      if (results.length >= params.limit) return;
      const id = doc.identifier ? String(doc.identifier).trim() : '';
      if (!id) return;
      const meta = await fetchJson<{ files?: ArchiveFileMeta[] }>(
        `${ARCHIVE_BASE}/metadata/${encodeURIComponent(id)}`,
        7000
      );
      const files = meta?.files || [];
      const rawCreator = Array.isArray(doc.creator) ? doc.creator[0] : doc.creator;
      const year = parseYear(doc.year);
      const subjectStr = Array.isArray(doc.subject) ? doc.subject[0] : doc.subject;
      const subjectAll = Array.isArray(doc.subject) ? doc.subject.join(' ') : doc.subject;
      const genreLabel = params.preferredGenre
        ? normalizeGenreLabel(params.preferredGenre)
        : normalizeGenreLabel(subjectStr || 'Clássicos');
      const artUpstream = `${ARCHIVE_BASE}/services/img/${encodeURIComponent(id)}`;

      let addedFromDoc = 0;
      const maxPer = params.maxPerAlbum ?? 2;
      for (const mp3 of files) {
        if (results.length >= params.limit || addedFromDoc >= maxPer) break;
        if (!mp3.name || !mp3.name.toLowerCase().endsWith('.mp3')) continue;
        const dur = parseArchiveLength(mp3.length);
        if (dur < 60 || dur > 540) continue;
        const title = (mp3.title || doc.title || mp3.name.replace(/\.mp3$/i, '')).trim();
        if (!isOriginalSong(title, null, subjectAll)) continue;

        const artist = (mp3.artist || rawCreator || 'Acervo Histórico').trim();
        const directStream = `${ARCHIVE_BASE}/download/${encodeURIComponent(id)}/${mp3.name
          .split('/')
          .map(encodeURIComponent)
          .join('/')}`;
        const bitrate = mp3.bitrate ? `MP3 ${mp3.bitrate} kbps` : 'MP3 Alta Qualidade';

        results.push({
          id,
          source: 'archive',
          title: title.slice(0, 120),
          artist: artist.slice(0, 80),
          album: (mp3.album || doc.title || `${artist} — Acervo`).slice(0, 120),
          genre: genreLabel,
          year,
          duration: dur,
          bitrateLabel: bitrate,
          artworkUrl: artUpstream,
          streamUrl: directStream,
          downloadUrl: directStream,
          playCount: doc.downloads || 0,
          archiveFile: mp3.name,
          isOriginal: true,
        });
        addedFromDoc += 1;
      }
    })
  );

  return results.slice(0, params.limit);
}

export interface ClientCatalogParams {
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

export async function queryClientCatalog(params: ClientCatalogParams): Promise<{
  tracks: MusicTrack[];
  facets: { artists: string[]; years: number[]; genres: string[] };
  hasMore: boolean;
}> {
  const offset = Math.max(0, params.offset || 0);
  const genreDef = CLIENT_GENRE_CATEGORIES.find((g) => g.id === params.genre) || CLIENT_GENRE_CATEGORIES[0];
  const source = params.source || 'all';
  const cleanQuery = (params.query || '').trim();
  const page = Math.floor(offset / 24) + 1;

  const jobs: Promise<MusicTrack[]>[] = [];
  if (source !== 'archive' && genreDef.id !== 'BregaFunk') {
    jobs.push(
      fetchAudiusDirectList({
        query: cleanQuery || undefined,
        genre: genreDef.audiusGenre,
        limit: 28,
        offset,
      })
    );
  }
  if (source !== 'audius') {
    const archiveBase = cleanQuery
      ? `(title:"${escapeArchiveLucene(cleanQuery)}" OR creator:"${escapeArchiveLucene(cleanQuery)}")`
      : genreDef.archiveQuery
        ? `(${genreDef.archiveQuery})`
        : genreDef.id !== 'all'
          ? `subject:"${escapeArchiveLucene(genreDef.id)}"`
          : '(collection:netlabels OR collection:freemusicarchive OR collection:opensource_audio)';
    jobs.push(
      fetchArchiveDirectList({
        searchQuery: archiveBase,
        limit: genreDef.id === 'BregaFunk' ? 20 : 10,
        preferredGenre: genreDef.id !== 'all' ? genreDef.label : undefined,
        page,
      })
    );
  }

  const lists = await Promise.all(jobs);
  const seen = new Set<string>();
  let combined: MusicTrack[] = [];
  for (const t of lists.flat()) {
    const k = `${t.source}:${t.id}:${t.archiveFile || ''}`;
    if (seen.has(k)) continue;
    seen.add(k);
    combined.push(t);
  }

  if (params.year && params.year !== 'all') {
    const yr = parseInt(params.year, 10);
    if (!Number.isNaN(yr)) combined = combined.filter((t) => t.year === yr);
  }
  if (params.decade && params.decade !== 'all') {
    const start = parseInt(params.decade, 10);
    if (!Number.isNaN(start)) {
      combined = combined.filter((t) => t.year !== null && t.year >= start && t.year < start + 10);
    }
  }
  if (params.artist && params.artist !== 'all') {
    const target = params.artist.toLowerCase();
    combined = combined.filter((t) => t.artist.toLowerCase().includes(target));
  }
  if (params.duration === 'short') combined = combined.filter((t) => t.duration < 180);
  else if (params.duration === 'medium')
    combined = combined.filter((t) => t.duration >= 180 && t.duration <= 300);
  else if (params.duration === 'long') combined = combined.filter((t) => t.duration > 300);

  if (params.sort === 'year_desc') combined.sort((a, b) => (b.year || 0) - (a.year || 0));
  else if (params.sort === 'year_asc') combined.sort((a, b) => (a.year || 9999) - (b.year || 9999));
  else if (params.sort === 'duration_desc') combined.sort((a, b) => b.duration - a.duration);
  else if (params.sort === 'artist_asc')
    combined.sort((a, b) => a.artist.localeCompare(b.artist, 'pt-BR'));

  return {
    tracks: combined,
    facets: {
      artists: Array.from(new Set(combined.map((t) => t.artist))).sort((a, b) =>
        a.localeCompare(b, 'pt-BR')
      ),
      years: Array.from(
        new Set(combined.map((t) => t.year).filter((y): y is number => typeof y === 'number'))
      ).sort((a, b) => b - a),
      genres: Array.from(new Set(combined.map((t) => t.genre))).sort((a, b) =>
        a.localeCompare(b, 'pt-BR')
      ),
    },
    hasMore: combined.length >= 16,
  };
}

export async function searchClientArtistMp3Tracks(rawQuery: string): Promise<MusicTrack[]> {
  const cleaned = rawQuery.trim().slice(0, 100);
  if (!cleaned) return [];
  const safePhrase = escapeArchiveLucene(cleaned);
  const norm = cleaned.toLowerCase();

  const usersPromise = (async (): Promise<MusicTrack[]> => {
    const res = await fetchJson<{ data?: Array<{ id?: string; track_count?: number }> }>(
      `${AUDIUS_API_BASE}/v1/users/search?query=${encodeURIComponent(cleaned)}&app_name=${AUDIUS_APP_NAME}&limit=4`,
      8000
    );
    const users = (res?.data || []).filter((u) => u.id && (u.track_count || 0) > 0).slice(0, 3);
    const nested = await Promise.all(
      users.map(async (u) => {
        const d = await fetchJson<{ data?: AudiusRawTrack[] }>(
          `${AUDIUS_API_BASE}/v1/users/${encodeURIComponent(String(u.id))}/tracks?app_name=${AUDIUS_APP_NAME}&limit=16&sort=plays`,
          8000
        );
        return (d?.data || []).map(mapAudiusDirect).filter((t): t is MusicTrack => t !== null);
      })
    );
    return nested.flat();
  })();

  const searchPromise = fetchAudiusDirectList({ query: cleaned, limit: 24, offset: 0 });
  const archivePromise = safePhrase
    ? fetchArchiveDirectList({
        searchQuery: `creator:"${safePhrase}" OR title:"${safePhrase}"`,
        limit: 16,
        maxPerAlbum: 6,
      })
    : Promise.resolve([]);

  const [uTracks, sTracks, aTracks] = await Promise.all([
    usersPromise,
    searchPromise,
    archivePromise,
  ]);
  const seen = new Set<string>();
  const unique: MusicTrack[] = [];
  for (const t of [...uTracks, ...aTracks, ...sTracks]) {
    const k = `${t.source}:${t.id}:${t.archiveFile || ''}`;
    if (seen.has(k)) continue;
    seen.add(k);
    unique.push(t);
  }
  unique.sort((a, b) => {
    const aScore = a.artist.toLowerCase() === norm ? 2 : a.artist.toLowerCase().includes(norm) ? 1 : 0;
    const bScore = b.artist.toLowerCase() === norm ? 2 : b.artist.toLowerCase().includes(norm) ? 1 : 0;
    if (bScore !== aScore) return bScore - aScore;
    return (b.playCount || 0) - (a.playCount || 0);
  });
  return unique.slice(0, 48);
}

export function extractYouTubeVideoId(rawInput: string): string | null {
  const input = rawInput.trim();
  if (YOUTUBE_ID_RE.test(input)) return input;
  try {
    const url = new URL(input);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const seg = url.pathname.split('/').filter(Boolean)[0] || '';
      return YOUTUBE_ID_RE.test(seg) ? seg : null;
    }
    if (host === 'youtube.com' || host === 'music.youtube.com' || host === 'm.youtube.com') {
      const v = url.searchParams.get('v') || '';
      if (YOUTUBE_ID_RE.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      const embedIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live');
      if (embedIdx !== -1 && parts[embedIdx + 1] && YOUTUBE_ID_RE.test(parts[embedIdx + 1])) {
        return parts[embedIdx + 1];
      }
    }
  } catch {}
  return null;
}

export function buildDirectYouTubeTrack(videoId: string, label?: string): MusicTrack {
  return {
    id: videoId,
    source: 'youtube',
    title: label?.trim() || `Vídeo do YouTube (${videoId})`,
    artist: 'YouTube',
    album: 'Reprodução direta',
    genre: 'YouTube',
    year: null,
    duration: 210,
    bitrateLabel: 'Streaming YouTube',
    artworkUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    streamUrl: '',
    downloadUrl: '',
    externalUrl: `https://www.youtube.com/watch?v=${videoId}`,
    isOriginal: true,
  };
}

function parseIsoDuration(iso?: string): number {
  if (!iso) return 0;
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
}

export async function searchYouTubeViaOAuth(
  query: string,
  accessToken: string,
  limit = 20
): Promise<MusicTrack[]> {
  const searchRes = await fetch(
    `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoCategoryId=10&maxResults=${Math.min(limit, 25)}&q=${encodeURIComponent(query)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!searchRes.ok) {
    let reason = '';
    let apiMessage = '';
    try {
      const errBody = (await searchRes.json()) as {
        error?: {
          message?: string;
          errors?: Array<{ reason?: string; message?: string }>;
          details?: Array<{ reason?: string }>;
        };
      };
      reason =
        errBody?.error?.errors?.[0]?.reason ||
        errBody?.error?.details?.[0]?.reason ||
        '';
      apiMessage =
        errBody?.error?.errors?.[0]?.message || errBody?.error?.message || '';
    } catch {
      // ignore non-JSON body
    }

    if (searchRes.status === 401) {
      throw new Error('Autorização do YouTube expirada. Conecte novamente.');
    }
    if (
      reason === 'accessNotConfigured' ||
      reason === 'SERVICE_DISABLED' ||
      /has not been used in project|is disabled/i.test(apiMessage)
    ) {
      throw new Error(
        'A YouTube Data API v3 está desativada no projeto do Google Cloud. Ative-a em Biblioteca de APIs para liberar a busca.'
      );
    }
    if (
      reason === 'insufficientPermissions' ||
      reason === 'forbidden' ||
      /insufficient authentication scopes/i.test(apiMessage)
    ) {
      throw new Error(
        'Permissão do YouTube não concedida. Conecte novamente e marque a caixa de permissão do YouTube.'
      );
    }
    if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') {
      throw new Error(
        'Limite diário da API do YouTube atingido. Cole o link do vídeo diretamente acima ou tente amanhã.'
      );
    }
    if (reason === 'youtubeSignupRequired') {
      throw new Error(
        'Essa conta Google ainda não tem um canal no YouTube configurado.'
      );
    }

    const detail = reason ? ` (${searchRes.status}: ${reason})` : ` (${searchRes.status})`;
    throw new Error(`Não foi possível pesquisar na API oficial do YouTube${detail}.`);
  }
  const searchData = (await searchRes.json()) as {
    items?: Array<{
      id?: { videoId?: string };
      snippet?: {
        title?: string;
        channelTitle?: string;
        publishedAt?: string;
        thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
      };
    }>;
  };
  const items = searchData.items || [];
  const ids = items
    .map((it) => it.id?.videoId)
    .filter((id): id is string => Boolean(id && YOUTUBE_ID_RE.test(id)));

  const durations = new Map<string, number>();
  if (ids.length > 0) {
    const detailsRes = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${ids.join(',')}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (detailsRes.ok) {
      const detailsData = (await detailsRes.json()) as {
        items?: Array<{ id?: string; contentDetails?: { duration?: string } }>;
      };
      for (const d of detailsData.items || []) {
        if (d.id) durations.set(d.id, parseIsoDuration(d.contentDetails?.duration));
      }
    }
  }

  return items
    .map((it): MusicTrack | null => {
      const id = it.id?.videoId;
      const rawTitle = it.snippet?.title?.trim() || '';
      if (!id || !rawTitle || !YOUTUBE_ID_RE.test(id)) return null;
      const cleanTitle = rawTitle
        .replace(/&amp;/g, '&')
        .replace(/&#39;/g, "'")
        .replace(/&quot;/g, '"');
      const channel = (it.snippet?.channelTitle || 'YouTube').replace(/\s*-\s*Topic$/i, '').trim();
      let artist = channel;
      let title = cleanTitle;
      const split = cleanTitle.split(/\s+[-–]\s+/);
      if (split.length >= 2 && split[0].length <= 45) {
        artist = split[0].trim();
        title = split.slice(1).join(' - ').trim();
      }
      return {
        id,
        source: 'youtube',
        title,
        artist,
        album: channel,
        genre: 'YouTube',
        year: parseYear(it.snippet?.publishedAt),
        duration: durations.get(id) || 210,
        bitrateLabel: 'Streaming YouTube',
        artworkUrl:
          it.snippet?.thumbnails?.high?.url ||
          it.snippet?.thumbnails?.medium?.url ||
          `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        streamUrl: '',
        downloadUrl: '',
        externalUrl: `https://www.youtube.com/watch?v=${id}`,
        isOriginal: true,
      };
    })
    .filter((t): t is MusicTrack => t !== null);
}

export async function exportClientZipBatch(params: {
  tracks: MusicTrack[];
  archiveName: string;
  folderLayout: ZipFolderLayout;
  includeM3u: boolean;
  jobId: string;
  signal: AbortSignal;
  onProgress: (progress: BatchDownloadProgress) => void;
}): Promise<{ blob: Blob; failedTracks: FailedTrackInfo[]; succeeded: number }> {
  const zip = new JSZip();
  const rootFolder = sanitizeSegment(params.archiveName, 'Playlist');
  const failedTracks: FailedTrackInfo[] = [];
  const usedPaths = new Set<string>();
  const m3uLines: string[] = ['#EXTM3U'];
  let completed = 0;
  let succeeded = 0;

  for (const track of params.tracks.slice(0, 35)) {
    if (params.signal.aborted) break;
    params.onProgress({
      jobId: params.jobId,
      status: 'processing',
      total: params.tracks.length,
      completed,
      currentTrack: `${track.artist} — ${track.title}`,
      currentGenre: track.genre,
      succeeded,
      failed: failedTracks.length,
      failedTracks: [...failedTracks],
      updatedAt: Date.now(),
    });

    try {
      const url = resolveDirectTrackStreamUrl(track);
      const res = await fetch(url, { signal: params.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const blob = await res.blob();
      const folder =
        params.folderLayout === 'artist_album'
          ? `${sanitizeSegment(track.artist, 'Artista')}/${sanitizeSegment(track.album, 'Single')}`
          : params.folderLayout === 'year'
            ? track.year
              ? String(track.year)
              : 'Sem ano'
            : params.folderLayout === 'genre_artist'
              ? `${sanitizeSegment(track.genre, 'Geral')}/${sanitizeSegment(track.artist, 'Artista')}`
              : sanitizeSegment(track.genre, 'Geral');

      const baseName = sanitizeSegment(`${track.artist} - ${track.title}`, track.id);
      let relPath = `${folder}/${baseName}.mp3`;
      let suffix = 2;
      while (usedPaths.has(relPath.toLowerCase())) {
        relPath = `${folder}/${baseName} (${suffix}).mp3`;
        suffix += 1;
      }
      usedPaths.add(relPath.toLowerCase());
      zip.file(`${rootFolder}/${relPath}`, blob);
      m3uLines.push(`#EXTINF:${Math.round(track.duration || 0)},${track.artist} - ${track.title}`);
      m3uLines.push(relPath);
      succeeded += 1;
    } catch {
      failedTracks.push({
        id: track.id,
        source: track.source,
        title: track.title,
        artist: track.artist,
        genre: track.genre,
      });
    }
    completed += 1;
  }

  if (params.includeM3u && m3uLines.length > 1) {
    zip.file(`${rootFolder}/playlist.m3u`, m3uLines.join('\n'));
  }

  params.onProgress({
    jobId: params.jobId,
    status: 'packaging',
    total: params.tracks.length,
    completed,
    currentTrack: 'Empacotando arquivo ZIP no navegador...',
    currentGenre: '',
    succeeded,
    failed: failedTracks.length,
    failedTracks: [...failedTracks],
    updatedAt: Date.now(),
  });

  const blob = await zip.generateAsync({ type: 'blob' });
  return { blob, failedTracks, succeeded };
}
