export type TrackSource = 'audius' | 'archive' | 'youtube' | 'local';

export interface MusicTrack {
  id: string;
  source: TrackSource;
  title: string;
  artist: string;
  album: string;
  genre: string;
  year: number | null;
  duration: number; // seconds
  bitrateLabel: string;
  artworkUrl: string | null;
  streamUrl: string;
  downloadUrl: string;
  externalUrl?: string;
  playCount?: number;
  archiveFile?: string;
  isOriginal?: boolean;
}

export interface Playlist {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  coverDataUrl?: string | null;
  tracks: MusicTrack[];
}

export interface DownloadHistoryEntry {
  id: string;
  trackId: string;
  source: TrackSource;
  title: string;
  artist: string;
  genre: string;
  format: 'MP3' | 'ZIP';
  downloadedAt: string;
}

export type ZipFolderLayout = 'genre' | 'artist_album' | 'year' | 'genre_artist';
export type RepeatMode = 'off' | 'all' | 'one';
export type DurationFilter = 'all' | 'short' | 'medium' | 'long';

export interface TrackMetadataOverride {
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  year?: number | null;
  customCoverDataUrl?: string | null;
}

export interface BatchDownloadRequestTrack {
  id: string;
  source: TrackSource;
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  year?: number | null;
  archiveFile?: string;
}

export interface FailedTrackInfo {
  id: string;
  source: TrackSource;
  title: string;
  artist: string;
  genre: string;
}

export interface BatchDownloadProgress {
  jobId: string;
  status: 'preparing' | 'processing' | 'packaging' | 'done' | 'error';
  total: number;
  completed: number;
  currentTrack: string;
  currentGenre: string;
  succeeded: number;
  failed: number;
  failedTracks: FailedTrackInfo[];
  error?: string;
  updatedAt: number;
}

export type ActiveSection =
  | 'catalogo'
  | 'generos'
  | 'anos'
  | 'artistas'
  | 'youtube'
  | 'offline'
  | 'favoritos'
  | 'recentes'
  | 'historico'
  | 'playlist'
  | 'smart';

export type SortOption =
  | 'relevance'
  | 'year_desc'
  | 'year_asc'
  | 'duration_desc'
  | 'artist_asc'
  | 'title_asc'
  | 'title_desc'
  | 'genre_asc';
export type ViewMode = 'grid' | 'list';

export interface GenreCategory {
  id: string;
  label: string;
  audiusGenre: string | null;
  archiveQuery?: string;
}
