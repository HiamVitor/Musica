import type { MusicTrack } from '../types.ts';
import { getCachedYouTubeToken } from '../firebase/config.ts';
import {
  isKnownStaticHost,
  markBackendAvailable,
  searchYouTubeViaOAuth,
} from './clientCatalog.ts';

export type YouTubePrivacyStatus = 'private' | 'unlisted' | 'public';

export interface YouTubePlaylistSummary {
  id: string;
  title: string;
  privacyStatus?: string;
}

export interface YouTubeExportItemInput {
  key: string;
  label: string;
  artist?: string;
  title?: string;
  knownVideoId?: string | null;
  searchQuery?: string;
}

export class YouTubeApiError extends Error {
  status: number;
  reason?: string;

  constructor(message: string, status: number, reason?: string) {
    super(message);
    this.name = 'YouTubeApiError';
    this.status = status;
    this.reason = reason;
  }
}

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export function extractYouTubeVideoId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (VIDEO_ID_RE.test(trimmed)) return trimmed;

  try {
    const url = new URL(trimmed);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const seg = url.pathname.split('/').filter(Boolean)[0] || '';
      return VIDEO_ID_RE.test(seg) ? seg : null;
    }
    if (host.endsWith('youtube.com')) {
      const v = url.searchParams.get('v') || '';
      if (VIDEO_ID_RE.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') {
        if (parts[1] && VIDEO_ID_RE.test(parts[1])) return parts[1];
      }
    }
  } catch {
    // Not a URL — treat as search text
  }
  return null;
}

export function tracksToExportItems(tracks: MusicTrack[]): YouTubeExportItemInput[] {
  return tracks.map((t, idx) => {
    const knownVideoId =
      t.source === 'youtube' && VIDEO_ID_RE.test(t.id)
        ? t.id
        : t.externalUrl
          ? extractYouTubeVideoId(t.externalUrl)
          : null;
    const cleanArtist = (t.artist || '').trim();
    const cleanTitle = (t.title || '').trim();
    const label = cleanArtist ? `${cleanArtist} — ${cleanTitle}` : cleanTitle || t.id;
    return {
      key: `track_${t.source}_${t.id}_${idx}`,
      label,
      artist: cleanArtist,
      title: cleanTitle,
      knownVideoId,
      searchQuery: `${cleanArtist} ${cleanTitle} official`.trim(),
    };
  });
}

export function parsePastedSongList(text: string): YouTubeExportItemInput[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:\d+[\.\)\-]\s*|[\-\*\•]\s*)/, '').trim())
    .filter((line) => line.length >= 2);

  const seen = new Set<string>();
  const items: YouTubeExportItemInput[] = [];

  lines.forEach((line, idx) => {
    const dedupKey = line.toLowerCase();
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);

    const videoId = extractYouTubeVideoId(line);
    items.push({
      key: `paste_${idx}_${line.slice(0, 20)}`,
      label: videoId ? `Vídeo YouTube (${videoId})` : line,
      knownVideoId: videoId,
      searchQuery: videoId ? undefined : line,
    });
  });

  return items;
}

async function parseYouTubeError(res: Response): Promise<YouTubeApiError> {
  let reason: string | undefined;
  let apiMessage = '';
  try {
    const body = await res.json();
    apiMessage = body?.error?.message || '';
    reason = body?.error?.errors?.[0]?.reason;
  } catch {
    // ignore JSON error
  }

  if (res.status === 401) {
    return new YouTubeApiError(
      'Sua sessão do YouTube expirou. Conecte sua conta Google novamente.',
      401,
      reason
    );
  }
  if (res.status === 403) {
    if (reason === 'quotaExceeded') {
      return new YouTubeApiError(
        'O limite diário gratuito de ações na API do YouTube foi atingido. Tente novamente amanhã.',
        403,
        reason
      );
    }
    if (reason === 'accessNotConfigured' || /has not been used in project|is disabled/i.test(apiMessage)) {
      return new YouTubeApiError(
        'A YouTube Data API v3 precisa estar ativada no projeto Google Cloud associado a este app.',
        403,
        'accessNotConfigured'
      );
    }
    if (reason === 'insufficientPermissions') {
      return new YouTubeApiError(
        'Permissão insuficiente para gerenciar playlists do YouTube. Reconecte e marque a permissão do YouTube.',
        403,
        reason
      );
    }
    return new YouTubeApiError(
      'Acesso negado pelo YouTube. Verifique se sua conta possui um canal ativo e se a permissão foi concedida.',
      403,
      reason
    );
  }
  if (res.status === 404 && reason === 'channelNotFound') {
    return new YouTubeApiError(
      'Nenhum canal do YouTube encontrado nesta conta Google. Crie um canal gratuito no YouTube primeiro.',
      404,
      reason
    );
  }

  return new YouTubeApiError(
    apiMessage || `Falha na comunicação com o YouTube (HTTP ${res.status}).`,
    res.status,
    reason
  );
}

export async function findOrCreateYouTubePlaylist(
  accessToken: string,
  playlistTitle: string,
  privacyStatus: YouTubePrivacyStatus,
  description = 'Playlist criada pelo Acervo Sonoro'
): Promise<{ playlist: YouTubePlaylistSummary; created: boolean }> {
  const normalizedTarget = playlistTitle.trim().toLowerCase();

  // Check existing user playlists (up to 50)
  const listRes = await fetch(
    `${YOUTUBE_API_BASE}/playlists?part=snippet,status&mine=true&maxResults=50`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!listRes.ok) {
    throw await parseYouTubeError(listRes);
  }

  const listData = await listRes.json();
  const existingItems: Array<{
    id?: string;
    snippet?: { title?: string };
    status?: { privacyStatus?: string };
  }> = Array.isArray(listData?.items) ? listData.items : [];

  const matched = existingItems.find(
    (item) => (item.snippet?.title || '').trim().toLowerCase() === normalizedTarget && item.id
  );

  if (matched?.id) {
    return {
      playlist: {
        id: matched.id,
        title: matched.snippet?.title || playlistTitle.trim(),
        privacyStatus: matched.status?.privacyStatus,
      },
      created: false,
    };
  }

  const createRes = await fetch(`${YOUTUBE_API_BASE}/playlists?part=snippet,status`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      snippet: {
        title: playlistTitle.trim(),
        description,
      },
      status: {
        privacyStatus,
      },
    }),
  });

  if (!createRes.ok) {
    throw await parseYouTubeError(createRes);
  }

  const created = await createRes.json();
  if (!created?.id) {
    throw new YouTubeApiError('O YouTube não retornou o identificador da playlist criada.', 500);
  }

  return {
    playlist: {
      id: String(created.id),
      title: String(created.snippet?.title || playlistTitle.trim()),
      privacyStatus: created.status?.privacyStatus,
    },
    created: true,
  };
}

export async function listExistingPlaylistVideoIds(
  accessToken: string,
  playlistId: string
): Promise<Set<string>> {
  const existing = new Set<string>();
  let pageToken = '';
  for (let page = 0; page < 4; page++) {
    const url = new URL(`${YOUTUBE_API_BASE}/playlistItems`);
    url.searchParams.set('part', 'contentDetails');
    url.searchParams.set('playlistId', playlistId);
    url.searchParams.set('maxResults', '50');
    if (pageToken) url.searchParams.set('pageToken', pageToken);

    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) break;
    const data = await res.json();
    const items: Array<{ contentDetails?: { videoId?: string } }> = Array.isArray(data?.items)
      ? data.items
      : [];
    for (const item of items) {
      if (item.contentDetails?.videoId) existing.add(item.contentDetails.videoId);
    }
    if (!data?.nextPageToken) break;
    pageToken = String(data.nextPageToken);
  }
  return existing;
}

export async function addVideoToYouTubePlaylist(
  accessToken: string,
  playlistId: string,
  videoId: string
): Promise<void> {
  const res = await fetch(`${YOUTUBE_API_BASE}/playlistItems?part=snippet`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      snippet: {
        playlistId,
        resourceId: {
          kind: 'youtube#video',
          videoId,
        },
      },
    }),
  });
  if (!res.ok) {
    throw await parseYouTubeError(res);
  }
}

export async function likeYouTubeVideo(accessToken: string, videoId: string): Promise<void> {
  const res = await fetch(
    `${YOUTUBE_API_BASE}/videos/rate?id=${encodeURIComponent(videoId)}&rating=like`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw await parseYouTubeError(res);
  }
}

export async function resolveItemToYouTubeVideo(
  item: YouTubeExportItemInput
): Promise<{ videoId: string; title: string; artist: string } | null> {
  if (item.knownVideoId && VIDEO_ID_RE.test(item.knownVideoId)) {
    return {
      videoId: item.knownVideoId,
      title: item.title || item.label,
      artist: item.artist || '',
    };
  }

  const query = (item.searchQuery || item.label || '').trim();
  if (!query) return null;

  let tracks: MusicTrack[] = [];
  if (!isKnownStaticHost()) {
    try {
      const res = await fetch(`/api/youtube/search?query=${encodeURIComponent(query)}`);
      const ctype = res.headers.get('content-type') || '';
      if (res.ok && ctype.includes('application/json')) {
        const data = await res.json();
        tracks = Array.isArray(data?.tracks) ? data.tracks : [];
      } else if (res.status === 404 || !ctype.includes('application/json')) {
        markBackendAvailable(false);
      }
    } catch {
      markBackendAvailable(false);
    }
  }

  if (tracks.length === 0) {
    const token = getCachedYouTubeToken();
    if (token) {
      tracks = await searchYouTubeViaOAuth(query, token, 5).catch(() => []);
    }
  }

  const first = tracks.find((t) => VIDEO_ID_RE.test(t.id));
  if (!first) return null;

  return {
    videoId: first.id,
    title: first.title,
    artist: first.artist,
  };
}
