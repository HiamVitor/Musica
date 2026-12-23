import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import heroStudioVinylImg from './assets/images/hero_studio_vinyl_1797815321481.jpg';
import { useDeviceLayout } from './hooks/useDeviceLayout.ts';
import {
  Check,
  CheckSquare,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  Folder,
  Grid2x2,
  Heart,
  History,
  Image as ImageIcon,
  List,
  ListMusic,
  Loader2,
  LogIn,
  Menu,
  Mic,
  MicOff,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Share2,
  ShieldAlert,
  Shuffle,
  Sparkles,
  Square,
  Trash2,
  X,
  Youtube,
} from 'lucide-react';
import { AudioPlayerBar, type AudioPlayerHandle } from './components/AudioPlayerBar.tsx';
import { CoverArt } from './components/CoverArt.tsx';
import { DownloadModal } from './components/DownloadModal.tsx';
import { ListFilterSortBar } from './components/ListFilterSortBar.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { MobileBottomNav } from './components/MobileBottomNav.tsx';
import {
  OFFLINE_TARGET_AUTO,
  OFFLINE_TARGET_HIAM,
  OfflineLibrarySection,
  type ImportProgressInfo,
  type OfflineCloudSyncState,
  type RemoteOnlyLocalItem,
} from './components/OfflineLibrarySection.tsx';
import { PlaylistCover, resizeImageFileToDataUrl } from './components/PlaylistCover.tsx';
import { PlaylistModal } from './components/PlaylistModal.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { SharePlaylistModal } from './components/SharePlaylistModal.tsx';
import { Sidebar, type CloudSyncStatus } from './components/Sidebar.tsx';
import {
  VISUALIZER_STORAGE_KEY,
  loadVisualizerStyle,
  type VisualizerStyle,
} from './components/CircularVisualizer.tsx';
import { TrackCard } from './components/TrackCard.tsx';
import { TrackDetailModal } from './components/TrackDetailModal.tsx';
import { TrackRow } from './components/TrackRow.tsx';
import { YouTubeExportModal } from './components/YouTubeExportModal.tsx';
import {
  matchesSearchFields,
  matchesTrackSearch,
  sortTracksByOption,
  type TrackListSort,
} from './utils/trackFilterSort.ts';
import {
  auth,
  clearAllGoogleTokens,
  clearDriveToken,
  clearYouTubeToken,
  extractGoogleAccessTokenFromResult,
  flushCloudSync,
  getCachedDriveToken,
  getCachedYouTubeToken,
  getFirebaseAuthErrorInfo,
  googleProvider,
  prepareGoogleProvider,
  requestGoogleDriveAccessToken,
  requestYouTubeAccessToken,
  setUnifiedGoogleToken,
} from './firebase/config.ts';
import {
  DriveApiError,
  deleteDriveOfflineItems,
  downloadDriveTrackToOffline,
  ensureDriveRootFolder,
  listDriveOfflineTracks,
  uploadOfflineRecordToDrive,
  type DriveOfflineTrackItem,
} from './utils/googleDriveSync.ts';
import {
  CLIENT_GENRE_CATEGORIES,
  buildDirectYouTubeTrack,
  extractYouTubeVideoId,
  isKnownStaticHost,
  markBackendAvailable,
  queryClientCatalog,
  searchClientArtistMp3Tracks,
  searchYouTubeViaOAuth,
} from './utils/clientCatalog.ts';
import {
  addCloudDownload,
  addCloudFavorite,
  clearCloudRecentPlays,
  deleteCloudOfflineEntriesBatch,
  deleteCloudOfflineEntry,
  deleteCloudPlaylist,
  getFriendlyCloudError,
  loadCloudOfflineIndex,
  removeCloudFavorite,
  saveCloudPlaylist,
  saveCloudPreferences,
  subscribeCloudDownloads,
  subscribeCloudFavorites,
  subscribeCloudOfflineIndex,
  subscribeCloudPlaylists,
  subscribeCloudPreferences,
  subscribeCloudRecentPlays,
  upsertCloudOfflineEntry,
  upsertCloudRecentPlay,
  type CloudOfflineIndexItem,
  type CloudSyncMeta,
  type CloudUserPreferences,
} from './firebase/syncService.ts';
import {
  loadSavedCustomEq,
  loadSavedEqPreset,
  loadSavedPreampDb,
  type EqGains,
  type EqPreset,
} from './utils/equalizer.ts';
import type {
  ActiveSection,
  DownloadHistoryEntry,
  DurationFilter,
  GenreCategory,
  MusicTrack,
  Playlist,
  RepeatMode,
  SortOption,
  ViewMode,
} from './types.ts';
import {
  exportPlaylistAsJson,
  exportPlaylistAsM3u,
  formatTotalDuration,
  groupTracksByArtist,
  groupTracksByGenre,
  groupTracksByYear,
  parseImportedPlaylistJson,
  trackKey,
  triggerSingleDownloadUrl,
} from './utils/format.ts';
import {
  batchUpdateOfflineTracksMeta,
  cacheCatalogTrackOffline,
  cleanAllOfflineTrackNames,
  deleteOfflineTrack,
  ensurePersistentStorage,
  exportOfflineTracksAsZip,
  getOfflineTrackRecord,
  getStorageStatus,
  importLocalAudioFile,
  importOfflineBackupFromZip,
  listOfflineTracks,
  type DetectedFolderTrack,
  type OfflineTrackSummary,
  type StoragePersistenceStatus,
} from './utils/offlineDb.ts';
import { findDuplicateTracks } from './utils/duplicates.ts';
import {
  buildSmartPlaylists,
  incrementPlayCount,
  loadPlayCounts,
} from './utils/smartPlaylists.ts';
import {
  applyAccentTheme,
  loadAccentTheme,
  type AccentThemeId,
} from './utils/accentTheme.ts';
import {
  RECENT_PLAYS_KEY,
  clearRecentPlaysStorage,
  loadRecentPlays,
  recordRecentPlay,
  type RecentPlayEntry,
} from './utils/recentPlays.ts';

const PLAYLISTS_STORAGE_KEY = 'acervo_sonoro_playlists_v1';
const FAVORITES_STORAGE_KEY = 'acervo_sonoro_favorites_v1';
const HISTORY_STORAGE_KEY = 'acervo_sonoro_history_v1';
const HERO_IMAGE = heroStudioVinylImg;

const DECADE_OPTIONS = [
  { id: 'all', label: 'Todos os períodos' },
  { id: '2020s', label: 'Anos 2020' },
  { id: '2010s', label: 'Anos 2010' },
  { id: '2000s', label: 'Anos 2000' },
  { id: '1990s', label: 'Anos 1990' },
  { id: 'classic', label: 'Antes de 1990' },
];

const DURATION_OPTIONS: Array<{ id: DurationFilter; label: string }> = [
  { id: 'all', label: 'Qualquer duração' },
  { id: 'short', label: 'Curta (< 3 min)' },
  { id: 'medium', label: 'Média (3–5 min)' },
  { id: 'long', label: 'Longa (> 5 min)' },
];

function loadJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  useDeviceLayout();
  const [activeSection, setActiveSection] = useState<ActiveSection>('catalogo');
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [activeSmartId, setActiveSmartId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Firebase Auth & Cloud Sync state
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [authErrorModal, setAuthErrorModal] = useState<{
    code: string;
    title: string;
    message: string;
    domain?: string;
    canRetryRedirect?: boolean;
  } | null>(null);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [initialCloudReadyForUid, setInitialCloudReadyForUid] = useState<string | null>(null);
  const knownCloudPlaylistIdsRef = useRef<Set<string>>(new Set());
  const prefsExistInCloudRef = useRef(false);
  const lastSyncedPrefsJsonRef = useRef<string>('');
  const seededLocalForUidRef = useRef<string | null>(null);
  const favoritesSeededForUidRef = useRef<string | null>(null);
  const preLoginFavoritesRef = useRef<MusicTrack[]>([]);
  const preLoginPlaylistsRef = useRef<Playlist[]>([]);
  const offlineSeededForUidRef = useRef<string | null>(null);
  const offlineAttemptedKeysRef = useRef<Set<string>>(new Set());
  const offlineSyncRunningRef = useRef(false);
  const [offlineLoaded, setOfflineLoaded] = useState(false);
  const [cloudOfflineIndex, setCloudOfflineIndex] = useState<CloudOfflineIndexItem[]>([]);
  const [offlineSyncState, setOfflineSyncState] = useState<OfflineCloudSyncState | null>(null);
  const [driveConnected, setDriveConnected] = useState(false);
  const [driveConnecting, setDriveConnecting] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [driveItems, setDriveItems] = useState<DriveOfflineTrackItem[]>([]);
  const [driveBusyKey, setDriveBusyKey] = useState<string | null>(null);
  const [driveSyncState, setDriveSyncState] = useState<{
    mode: 'upload' | 'download';
    done: number;
    total: number;
    currentTitle: string;
  } | null>(null);
  const driveFolderIdRef = useRef<string | null>(null);
  const driveAbortRef = useRef(false);
  const driveSyncRunningRef = useRef(false);
  const driveNeedsConsentRef = useRef(false);
  const [pendingUnifiedToken, setPendingUnifiedToken] = useState<string | null>(null);
  const offlineKeysRef = useRef<Set<string>>(new Set());
  const syncMetaRef = useRef<
    Record<
      'playlists' | 'favorites' | 'downloads' | 'recent' | 'prefs' | 'offlineIndex',
      CloudSyncMeta & { ready: boolean }
    >
  >({
    playlists: { fromCache: true, hasPendingWrites: false, ready: false },
    favorites: { fromCache: true, hasPendingWrites: false, ready: false },
    downloads: { fromCache: true, hasPendingWrites: false, ready: false },
    recent: { fromCache: true, hasPendingWrites: false, ready: false },
    prefs: { fromCache: true, hasPendingWrites: false, ready: false },
    offlineIndex: { fromCache: true, hasPendingWrites: false, ready: false },
  });

  // Catalog state
  const [genres, setGenres] = useState<GenreCategory[]>([
    { id: 'all', label: 'Todos os gêneros', audiusGenre: null },
  ]);
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [availableArtists, setAvailableArtists] = useState<string[]>([]);
  const [availableYears, setAvailableYears] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // YouTube search state
  const [ytQuery, setYtQuery] = useState('');
  const [ytResults, setYtResults] = useState<MusicTrack[]>([]);
  const [ytLoading, setYtLoading] = useState(false);
  const [ytError, setYtError] = useState<string | null>(null);
  const [ytUnauthorizedDomain, setYtUnauthorizedDomain] = useState<string | null>(null);
  const [ytNeedsAuth, setYtNeedsAuth] = useState(false);

  // Dedicated Artist MP3 search state (Audius profiles + Internet Archive multi-track albums)
  const [artistQuery, setArtistQuery] = useState('');
  const [artistSearched, setArtistSearched] = useState('');
  const [artistResults, setArtistResults] = useState<MusicTrack[]>([]);
  const [artistLoading, setArtistLoading] = useState(false);
  const [artistError, setArtistError] = useState<string | null>(null);

  // Filters
  const [searchInput, setSearchInput] = useState('');
  const [committedQuery, setCommittedQuery] = useState('');
  const [selectedGenre, setSelectedGenre] = useState('all');
  const [selectedDecade, setSelectedDecade] = useState('all');
  const [selectedYear, setSelectedYear] = useState('all');
  const [selectedArtist, setSelectedArtist] = useState('all');
  const [selectedSource, setSelectedSource] = useState<'all' | 'audius' | 'archive'>('all');
  const [selectedDuration, setSelectedDuration] = useState<DurationFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('relevance');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');

  // Per-section search & sort states
  const [offlineQuery, setOfflineQuery] = useState('');
  const [favoritesQuery, setFavoritesQuery] = useState('');
  const [favoritesSort, setFavoritesSort] = useState<TrackListSort>('default');
  const [playlistQuery, setPlaylistQuery] = useState('');
  const [playlistSort, setPlaylistSort] = useState<TrackListSort>('default');
  const [smartQuery, setSmartQuery] = useState('');
  const [smartSort, setSmartSort] = useState<TrackListSort>('default');
  const [recentQuery, setRecentQuery] = useState('');
  const [recentSort, setRecentSort] = useState<TrackListSort>('date_desc');
  const [historyQuery, setHistoryQuery] = useState('');
  const [historySort, setHistorySort] = useState<TrackListSort>('date_desc');
  const [ytFilterQuery, setYtFilterQuery] = useState('');
  const [ytSort, setYtSort] = useState<TrackListSort>('default');
  const [playCounts, setPlayCounts] = useState<Record<string, number>>(loadPlayCounts);
  const [recentPlays, setRecentPlays] = useState<RecentPlayEntry[]>(loadRecentPlays);
  const [accentTheme, setAccentTheme] = useState<AccentThemeId>(loadAccentTheme);
  const [visualizerStyle, setVisualizerStyle] = useState<VisualizerStyle>(loadVisualizerStyle);
  const [audioPrefs, setAudioPrefs] = useState<{
    eqPreset: EqPreset;
    customEqGains: EqGains;
    preampDb: number;
    eqBypass: boolean;
    skipSilence: boolean;
  }>(() => ({
    eqPreset: loadSavedEqPreset(),
    customEqGains: loadSavedCustomEq(),
    preampDb: loadSavedPreampDb(),
    eqBypass: (() => {
      try {
        return localStorage.getItem('acervo_eq_bypass_v1') === '1';
      } catch {
        return false;
      }
    })(),
    skipSilence: (() => {
      try {
        return localStorage.getItem('acervo_skip_silence_v1') === '1';
      } catch {
        return false;
      }
    })(),
  }));
  const [externalAudioPrefs, setExternalAudioPrefs] = useState<{
    eqPreset: EqPreset;
    customEqGains: EqGains;
    preampDb: number;
    eqBypass: boolean;
    skipSilence: boolean;
  } | null>(null);
  const [sharePlaylist, setSharePlaylist] = useState<Playlist | null>(null);
  const [voiceListening, setVoiceListening] = useState(false);
  const playlistCoverInputRef = useRef<HTMLInputElement | null>(null);

  // Selection map
  const [selectedMap, setSelectedMap] = useState<Map<string, MusicTrack>>(() => new Map());

  // Library state (local + cloud sync)
  const [playlists, setPlaylists] = useState<Playlist[]>(() =>
    loadJsonStorage<Playlist[]>(PLAYLISTS_STORAGE_KEY, [])
  );
  const [favorites, setFavorites] = useState<MusicTrack[]>(() =>
    loadJsonStorage<MusicTrack[]>(FAVORITES_STORAGE_KEY, [])
  );
  const [downloadHistory, setDownloadHistory] = useState<DownloadHistoryEntry[]>(() =>
    loadJsonStorage<DownloadHistoryEntry[]>(HISTORY_STORAGE_KEY, [])
  );

  const [editingPlaylistName, setEditingPlaylistName] = useState(false);
  const [draftPlaylistName, setDraftPlaylistName] = useState('');

  // Audio player state (restored from last session, paused)
  const playerRef = useRef<AudioPlayerHandle | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const savedPlaybackInit = useMemo(() => {
    try {
      const raw = localStorage.getItem('acervo_last_playback_v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as {
        track?: MusicTrack;
        queue?: MusicTrack[];
        time?: number;
      };
      if (parsed && parsed.track && parsed.track.id && parsed.track.source) {
        return {
          track: parsed.track,
          queue: Array.isArray(parsed.queue) ? parsed.queue : [parsed.track],
          time: typeof parsed.time === 'number' && Number.isFinite(parsed.time) ? parsed.time : 0,
        };
      }
      return null;
    } catch {
      return null;
    }
  }, []);
  const [currentTrack, setCurrentTrack] = useState<MusicTrack | null>(() => savedPlaybackInit?.track ?? null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playQueue, setPlayQueue] = useState<MusicTrack[]>(() => savedPlaybackInit?.queue ?? []);
  const [resumeTime, setResumeTime] = useState<number>(() => savedPlaybackInit?.time ?? 0);
  const lastSavedPlaybackTimeRef = useRef<number>(savedPlaybackInit?.time ?? 0);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('all');
  const [expandPlayerTick, setExpandPlayerTick] = useState(0);

  // Modals & downloads
  const [downloadingKeys, setDownloadingKeys] = useState<Set<string>>(() => new Set());
  const [detailTrack, setDetailTrack] = useState<MusicTrack | null>(null);
  const [downloadModal, setDownloadModal] = useState<{
    open: boolean;
    defaultName: string;
    tracks: MusicTrack[];
  }>({ open: false, defaultName: 'Acervo_Sonoro', tracks: [] });
  const [playlistModal, setPlaylistModal] = useState<{
    open: boolean;
    mode: 'create' | 'add';
    pendingTracks: MusicTrack[];
  }>({ open: false, mode: 'create', pendingTracks: [] });
  const [ytExportModal, setYtExportModal] = useState<{
    open: boolean;
    defaultName: string;
    sourceLabel?: string;
    tracks: MusicTrack[];
    initialTab?: 'tracks' | 'paste';
  }>({ open: false, defaultName: 'Hiam 2027', tracks: [] });

  // Offline / Local MP3 library (IndexedDB)
  const [offlineItems, setOfflineItems] = useState<OfflineTrackSummary[]>([]);
  const [savingOfflineKeys, setSavingOfflineKeys] = useState<Set<string>>(() => new Set());
  const [importingLocal, setImportingLocal] = useState(false);
  const [cleaningNames, setCleaningNames] = useState(false);
  const [importProgress, setImportProgress] = useState<ImportProgressInfo | null>(null);
  const [storageStatus, setStorageStatus] = useState<StoragePersistenceStatus | null>(null);
  const [offlineUploadTarget, setOfflineUploadTarget] = useState<string>(() => {
    try {
      return localStorage.getItem('acervo_offline_upload_target_v1') || OFFLINE_TARGET_AUTO;
    } catch {
      return OFFLINE_TARGET_AUTO;
    }
  });

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Persist local cache
  useEffect(() => {
    try {
      localStorage.setItem(PLAYLISTS_STORAGE_KEY, JSON.stringify(playlists));
    } catch {}
  }, [playlists]);

  // Persist last playing track + queue so reopening resumes right where you left off
  useEffect(() => {
    if (!currentTrack) return;
    try {
      const cappedQueue = playQueue.slice(0, 250).map((t) => ({
        ...t,
        // Never persist ephemeral blob: URLs; CoverArt/AudioPlayerBar refreshes from IndexedDB
        artworkUrl: t.artworkUrl?.startsWith('blob:') ? null : t.artworkUrl,
      }));
      const cleanTrack = {
        ...currentTrack,
        artworkUrl: currentTrack.artworkUrl?.startsWith('blob:') ? null : currentTrack.artworkUrl,
      };
      localStorage.setItem(
        'acervo_last_playback_v1',
        JSON.stringify({
          track: cleanTrack,
          queue: cappedQueue,
          time: lastSavedPlaybackTimeRef.current || 0,
        })
      );
    } catch {}
  }, [currentTrack, playQueue]);

  const handlePlaybackSnapshot = useCallback(
    (time: number) => {
      lastSavedPlaybackTimeRef.current = time;
      if (!currentTrack) return;
      try {
        const raw = localStorage.getItem('acervo_last_playback_v1');
        const parsed = raw ? JSON.parse(raw) : {};
        localStorage.setItem(
          'acervo_last_playback_v1',
          JSON.stringify({ ...parsed, time })
        );
      } catch {}
    },
    [currentTrack]
  );

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favorites));
    } catch {}
  }, [favorites]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(downloadHistory.slice(0, 120)));
    } catch {}
  }, [downloadHistory]);

  const recomputeSyncStatus = useCallback(() => {
    const entries = Object.values(syncMetaRef.current);
    const anyPending = entries.some((e) => e.hasPendingWrites);
    const anyReady = entries.some((e) => e.ready);
    const allFromCache = entries.every((e) => e.fromCache);
    const online = typeof navigator === 'undefined' ? true : navigator.onLine;
    if (!online) {
      setSyncStatus(anyPending ? 'pending' : 'offline');
    } else if (anyPending) {
      setSyncStatus('syncing');
    } else if (!anyReady) {
      setSyncStatus('syncing');
    } else if (allFromCache) {
      setSyncStatus('offline');
    } else {
      setSyncStatus('synced');
    }
  }, []);

  const serializePrefs = useCallback(
    (p: Omit<CloudUserPreferences, 'updatedAt'>) =>
      JSON.stringify({
        accentTheme: p.accentTheme,
        visualizerStyle: p.visualizerStyle,
        eqPreset: p.eqPreset,
        customEqGains: p.customEqGains,
        preampDb: p.preampDb,
        eqBypass: p.eqBypass,
        skipSilence: p.skipSilence,
      }),
    []
  );

  // Listen to Firebase Auth state (gates all real-time Firestore subscriptions)
  useEffect(() => {
    getRedirectResult(auth)
      .then((res) => {
        if (res?.user) {
          const accessToken = extractGoogleAccessTokenFromResult(res);
          if (accessToken) {
            setUnifiedGoogleToken(accessToken);
            setYtNeedsAuth(false);
            setYtError(null);
            setPendingUnifiedToken(accessToken);
          }
          showToast(
            accessToken
              ? 'Conta, YouTube e Google Drive conectados! Sincronizando...'
              : 'Conta conectada! Sincronizando com seus outros dispositivos...'
          );
        }
      })
      .catch((err) => {
        const info = getFirebaseAuthErrorInfo(err);
        if (info.code && info.code !== 'auth/no-auth-event') {
          console.error('Firebase redirect sign-in error:', info.code, err);
          if (info.isUnauthorizedDomain) {
            setAuthErrorModal({
              code: info.code,
              title: info.title,
              message: info.message,
              domain: info.domain,
            });
          }
        }
      });

    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (!user) {
        knownCloudPlaylistIdsRef.current = new Set();
        prefsExistInCloudRef.current = false;
        lastSyncedPrefsJsonRef.current = '';
        seededLocalForUidRef.current = null;
        setInitialCloudReadyForUid(null);
        setSyncStatus('idle');
      }
    });
    return unsub;
  }, []);

  // Real-time + offline-persistent Firestore subscriptions for signed-in user
  useEffect(() => {
    if (!authReady || !authUser) return;
    const uid = authUser.uid;

    syncMetaRef.current = {
      playlists: { fromCache: true, hasPendingWrites: false, ready: false },
      favorites: { fromCache: true, hasPendingWrites: false, ready: false },
      downloads: { fromCache: true, hasPendingWrites: false, ready: false },
      recent: { fromCache: true, hasPendingWrites: false, ready: false },
      prefs: { fromCache: true, hasPendingWrites: false, ready: false },
      offlineIndex: { fromCache: true, hasPendingWrites: false, ready: false },
    };
    preLoginFavoritesRef.current = loadJsonStorage<MusicTrack[]>(FAVORITES_STORAGE_KEY, []);
    preLoginPlaylistsRef.current = loadJsonStorage<Playlist[]>(PLAYLISTS_STORAGE_KEY, []);
    favoritesSeededForUidRef.current = null;
    offlineSeededForUidRef.current = null;
    offlineAttemptedKeysRef.current.clear();
    setSyncError(null);
    setSyncStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'syncing');

    const markReadyAndUpdate = (
      key: keyof typeof syncMetaRef.current,
      meta: CloudSyncMeta
    ) => {
      syncMetaRef.current[key] = { ...meta, ready: true };
      if (!meta.fromCache) {
        setSyncError(null);
      }
      recomputeSyncStatus();
      const allReady = Object.values(syncMetaRef.current).every((m) => m.ready);
      if (allReady) {
        setInitialCloudReadyForUid(uid);
      }
    };

    const handleSubError = (err: unknown) => {
      console.error('Cloud listener error:', err);
      const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
      if (isOffline) {
        setSyncStatus('offline');
      } else {
        setSyncError(getFriendlyCloudError(err));
        setSyncStatus('error');
      }
    };

    const unsubPlaylists = subscribeCloudPlaylists(
      uid,
      ({ data: cloudPls, meta }) => {
        knownCloudPlaylistIdsRef.current = new Set(cloudPls.map((p) => p.id));
        if (cloudPls.length > 0 || !meta.fromCache) {
          setPlaylists((prev) => {
            const prevById = new Map(prev.map((p) => [p.id, p]));
            const merged = new Map<string, Playlist>();
            for (const cpl of cloudPls) {
              const localMatch = prevById.get(cpl.id);
              const localTracks = localMatch
                ? localMatch.tracks.filter((t) => t.source === 'local')
                : [];
              const existingKeys = new Set(cpl.tracks.map(trackKey));
              const missingLocal = localTracks.filter((t) => !existingKeys.has(trackKey(t)));
              merged.set(cpl.id, {
                ...cpl,
                coverDataUrl: localMatch?.coverDataUrl ?? cpl.coverDataUrl ?? null,
                tracks: missingLocal.length > 0 ? [...cpl.tracks, ...missingLocal] : cpl.tracks,
              });
            }
            for (const lpl of prev) {
              if (merged.has(lpl.id)) continue;
              const hasLocalTracks = lpl.tracks.some((t) => t.source === 'local');
              if (hasLocalTracks || lpl.name.trim().toLowerCase() === 'offline') {
                merged.set(lpl.id, lpl);
              }
            }
            return Array.from(merged.values());
          });
        }
        markReadyAndUpdate('playlists', meta);
      },
      handleSubError
    );

    const unsubFavorites = subscribeCloudFavorites(
      uid,
      ({ data: cloudFavs, meta }) => {
        if (cloudFavs.length > 0) {
          favoritesSeededForUidRef.current = uid;
          setFavorites((prev) => {
            const cloudKeys = new Set(cloudFavs.map(trackKey));
            const localOnly = prev.filter((f) => f.source === 'local' && !cloudKeys.has(trackKey(f)));
            return localOnly.length > 0 ? [...cloudFavs, ...localOnly] : cloudFavs;
          });
        } else if (!meta.fromCache) {
          // If the cloud account has 0 favorites on first server snapshot, preserve pre-login
          // local favorites so the one-time seed uploads them instead of wiping them.
          const hasPreLoginCatalogFavs = preLoginFavoritesRef.current.some(
            (f) => f.source !== 'local'
          );
          if (favoritesSeededForUidRef.current !== uid && hasPreLoginCatalogFavs) {
            setFavorites((prev) => (prev.length > 0 ? prev : preLoginFavoritesRef.current));
          } else {
            setFavorites((prev) => prev.filter((f) => f.source === 'local'));
          }
        }
        markReadyAndUpdate('favorites', meta);
      },
      handleSubError
    );

    const unsubDownloads = subscribeCloudDownloads(
      uid,
      ({ data: cloudHist, meta }) => {
        if (cloudHist.length > 0) {
          setDownloadHistory(cloudHist);
        }
        markReadyAndUpdate('downloads', meta);
      },
      handleSubError
    );

    const unsubRecent = subscribeCloudRecentPlays(
      uid,
      ({ data: cloudRecent, meta }) => {
        if (cloudRecent.length > 0 || !meta.fromCache) {
          setRecentPlays((prev) => {
            const cloudKeys = new Set(cloudRecent.map((e) => trackKey(e.track)));
            const localOnly = prev.filter(
              (e) => e.track.source === 'local' && !cloudKeys.has(trackKey(e.track))
            );
            const combined = [...cloudRecent, ...localOnly]
              .sort((a, b) => b.playedAt.localeCompare(a.playedAt))
              .slice(0, 100);
            try {
              localStorage.setItem(RECENT_PLAYS_KEY, JSON.stringify(combined));
            } catch {}
            return combined;
          });
        }
        markReadyAndUpdate('recent', meta);
      },
      handleSubError
    );

    const unsubPrefs = subscribeCloudPreferences(
      uid,
      ({ data: cloudPrefs, meta }) => {
        if (cloudPrefs) {
          prefsExistInCloudRef.current = true;
          const nextJson = serializePrefs(cloudPrefs);
          if (nextJson !== lastSyncedPrefsJsonRef.current) {
            lastSyncedPrefsJsonRef.current = nextJson;
            setAccentTheme(cloudPrefs.accentTheme);
            applyAccentTheme(cloudPrefs.accentTheme);
            setVisualizerStyle(cloudPrefs.visualizerStyle);
            try {
              localStorage.setItem(VISUALIZER_STORAGE_KEY, cloudPrefs.visualizerStyle);
            } catch {}
            const nextAudio = {
              eqPreset: cloudPrefs.eqPreset,
              customEqGains: cloudPrefs.customEqGains,
              preampDb: cloudPrefs.preampDb,
              eqBypass: cloudPrefs.eqBypass,
              skipSilence: cloudPrefs.skipSilence,
            };
            setAudioPrefs(nextAudio);
            setExternalAudioPrefs(nextAudio);
          }
        }
        markReadyAndUpdate('prefs', meta);
      },
      handleSubError
    );

    const unsubOfflineIndex = subscribeCloudOfflineIndex(
      uid,
      ({ data: cloudOffline, meta }) => {
        if (cloudOffline.length > 0 || !meta.fromCache) {
          setCloudOfflineIndex(cloudOffline);
        }
        markReadyAndUpdate('offlineIndex', meta);
      },
      handleSubError
    );

    const handleOnline = () => {
      setSyncStatus('syncing');
      flushCloudSync().then((res) => {
        if (res === 'synced') recomputeSyncStatus();
        else setSyncStatus('pending');
      });
    };
    const handleOffline = () => {
      recomputeSyncStatus();
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      unsubPlaylists();
      unsubFavorites();
      unsubDownloads();
      unsubRecent();
      unsubPrefs();
      unsubOfflineIndex();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [authReady, authUser, recomputeSyncStatus, serializePrefs]);

  // One-time initial seed if a signed-in account has empty cloud collections
  useEffect(() => {
    if (!authUser || initialCloudReadyForUid !== authUser.uid) return;
    if (seededLocalForUidRef.current === authUser.uid) return;
    seededLocalForUidRef.current = authUser.uid;
    const uid = authUser.uid;

    const seedIfEmpty = async () => {
      try {
        if (knownCloudPlaylistIdsRef.current.size === 0 && !syncMetaRef.current.playlists.fromCache) {
          const localPls =
            preLoginPlaylistsRef.current.length > 0
              ? preLoginPlaylistsRef.current
              : loadJsonStorage<Playlist[]>(PLAYLISTS_STORAGE_KEY, []);
          for (const pl of localPls.slice(0, 20)) {
            if (pl.tracks.some((t) => t.source !== 'local') || pl.name.trim().toLowerCase() !== 'offline') {
              await saveCloudPlaylist(uid, pl, false);
              knownCloudPlaylistIdsRef.current.add(pl.id);
            }
          }
        }
        if (
          syncMetaRef.current.favorites.ready &&
          !syncMetaRef.current.favorites.fromCache &&
          favoritesSeededForUidRef.current !== uid
        ) {
          favoritesSeededForUidRef.current = uid;
          const localFavs = preLoginFavoritesRef.current.filter((f) => f.source !== 'local');
          for (const fav of localFavs.slice(0, 60)) {
            await addCloudFavorite(uid, fav);
          }
        }
        if (!prefsExistInCloudRef.current && !syncMetaRef.current.prefs.fromCache) {
          const currentPrefs: Omit<CloudUserPreferences, 'updatedAt'> = {
            accentTheme,
            visualizerStyle,
            ...audioPrefs,
          };
          lastSyncedPrefsJsonRef.current = serializePrefs(currentPrefs);
          await saveCloudPreferences(uid, currentPrefs, false);
          prefsExistInCloudRef.current = true;
        }
      } catch (err) {
        console.warn('Initial cloud seed error:', err);
        setSyncError(getFriendlyCloudError(err));
        setSyncStatus('error');
      }
    };
    void seedIfEmpty();
  }, [authUser, initialCloudReadyForUid, accentTheme, visualizerStyle, audioPrefs, serializePrefs]);

  // Debounced preference sync to Firestore (works offline via IndexedDB queue)
  useEffect(() => {
    if (!authUser || initialCloudReadyForUid !== authUser.uid) return;
    const currentPrefs: Omit<CloudUserPreferences, 'updatedAt'> = {
      accentTheme,
      visualizerStyle,
      ...audioPrefs,
    };
    const nextJson = serializePrefs(currentPrefs);
    if (nextJson === lastSyncedPrefsJsonRef.current) return;

    const timer = window.setTimeout(() => {
      lastSyncedPrefsJsonRef.current = nextJson;
      saveCloudPreferences(authUser.uid, currentPrefs, prefsExistInCloudRef.current)
        .then(() => {
          prefsExistInCloudRef.current = true;
        })
        .catch(() => {});
    }, 450);
    return () => window.clearTimeout(timer);
  }, [authUser, initialCloudReadyForUid, accentTheme, visualizerStyle, audioPrefs, serializePrefs]);

  const handleManualSync = useCallback(async () => {
    if (!authUser) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncStatus('pending');
      showToast('Você está offline. Suas alterações serão enviadas quando a internet voltar.');
      return;
    }
    setSyncStatus('syncing');
    const res = await flushCloudSync();
    if (res === 'synced') {
      setSyncStatus('synced');
      showToast('Todos os dispositivos sincronizados!');
    } else {
      recomputeSyncStatus();
      showToast('Sem conexão com o servidor. Dados salvos localmente neste aparelho.');
    }
  }, [authUser, recomputeSyncStatus, showToast]);

  const handleSignInGoogle = async () => {
    if (signingIn) return;
    setSigningIn(true);
    setAuthErrorModal(null);

    const isInsideIframe = (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();

    const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';

    try {
      prepareGoogleProvider(false, auth.currentUser?.email ?? null);
      const result = await signInWithPopup(auth, googleProvider);
      const accessToken = extractGoogleAccessTokenFromResult(result);
      if (accessToken) {
        setUnifiedGoogleToken(accessToken);
        setYtNeedsAuth(false);
        setYtError(null);
        setPendingUnifiedToken(accessToken);
        showToast('Conta, YouTube e Google Drive conectados! Sincronizando...');
      } else {
        showToast('Conta conectada! Sincronizando com seus outros dispositivos...');
      }
    } catch (err) {
      const info = getFirebaseAuthErrorInfo(err);
      console.error('Google Sign-In error:', info.code, err);

      if (info.isPopupBlocked) {
        if (!isInsideIframe) {
          showToast('Abrindo login em tela cheia...');
          try {
            prepareGoogleProvider(false, auth.currentUser?.email ?? null);
            await signInWithRedirect(auth, googleProvider);
            return;
          } catch (redirectErr) {
            const rInfo = getFirebaseAuthErrorInfo(redirectErr);
            console.error('Redirect Sign-In fallback error:', rInfo.code, redirectErr);
            setAuthErrorModal({
              code: rInfo.code,
              title: rInfo.isUnauthorizedDomain
                ? rInfo.title
                : 'Não foi possível concluir o login',
              message: rInfo.message,
              domain: rInfo.domain,
            });
          }
        } else {
          setAuthErrorModal({
            code: info.code,
            title: info.title,
            message: info.message,
          });
        }
      } else if (info.isNetworkError || info.isPopupClosed) {
        showToast(info.message);
      } else {
        setAuthErrorModal({
          code: info.code,
          title: info.title,
          message: info.message,
          domain: info.domain,
          canRetryRedirect: !info.isUnauthorizedDomain && !isInsideIframe && info.code === 'unknown',
        });
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleRetrySignInRedirect = async () => {
    setAuthErrorModal(null);
    setSigningIn(true);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch {
      setSigningIn(false);
      showToast('Não foi possível iniciar o login por redirecionamento.');
    }
  };

  const handleSignOut = async () => {
    try {
      driveAbortRef.current = true;
      driveFolderIdRef.current = null;
      driveNeedsConsentRef.current = false;
      clearAllGoogleTokens();
      setPendingUnifiedToken(null);
      setDriveConnected(false);
      setDriveConnecting(false);
      setDriveError(null);
      setDriveItems([]);
      setDriveBusyKey(null);
      setDriveSyncState(null);
      setYtNeedsAuth(isKnownStaticHost());
      setCloudOfflineIndex([]);
      setOfflineSyncState(null);
      setSyncError(null);
      favoritesSeededForUidRef.current = null;
      offlineSeededForUidRef.current = null;
      offlineAttemptedKeysRef.current.clear();
      await signOut(auth);
      showToast('Você saiu da conta. Seus dados continuam salvos localmente.');
    } catch {}
  };

  // Load genres (uses direct static fallback on GitHub Pages where /api/* does not exist)
  useEffect(() => {
    if (isKnownStaticHost()) {
      setGenres(CLIENT_GENRE_CATEGORIES);
      return;
    }
    fetch('/api/genres')
      .then(async (r) => {
        const ctype = r.headers.get('content-type') || '';
        if (!r.ok || !ctype.includes('application/json')) {
          markBackendAvailable(false);
          setGenres(CLIENT_GENRE_CATEGORIES);
          return null;
        }
        markBackendAvailable(true);
        return r.json();
      })
      .then((data) => {
        if (data?.genres && Array.isArray(data.genres)) setGenres(data.genres);
      })
      .catch(() => {
        markBackendAvailable(false);
        setGenres(CLIENT_GENRE_CATEGORIES);
      });
  }, []);

  // Fetch catalog (initial or paginated, with automatic direct browser fallback for static hosts)
  const fetchCatalog = useCallback(
    async (nextOffset = 0, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      const applyResult = (
        loaded: MusicTrack[],
        nextHasMore: boolean,
        artistsFacet: string[],
        yearsFacet: number[]
      ) => {
        setHasMore(nextHasMore);
        setOffset(nextOffset);
        if (append) {
          setTracks((prev) => {
            const seen = new Set(prev.map(trackKey));
            const fresh = loaded.filter((t) => !seen.has(trackKey(t)));
            const merged = [...prev, ...fresh];
            setAvailableArtists(
              Array.from(new Set(merged.map((t) => t.artist))).sort((a, b) =>
                a.localeCompare(b, 'pt-BR')
              )
            );
            setAvailableYears(
              Array.from(
                new Set(merged.map((t) => t.year).filter((y): y is number => typeof y === 'number'))
              ).sort((a, b) => b - a)
            );
            return merged;
          });
        } else {
          setTracks(loaded);
          setAvailableArtists(artistsFacet);
          setAvailableYears(yearsFacet);
        }
      };

      const serverSort =
        sortBy === 'title_asc' || sortBy === 'title_desc' || sortBy === 'genre_asc'
          ? 'relevance'
          : sortBy;

      const runDirectCatalog = async () => {
        const direct = await queryClientCatalog({
          genre: selectedGenre,
          query: committedQuery.trim(),
          year: selectedYear,
          decade: selectedDecade,
          artist: selectedArtist,
          source: selectedSource,
          duration: selectedDuration,
          sort: serverSort,
          offset: nextOffset,
        });
        applyResult(direct.tracks, direct.hasMore, direct.facets.artists, direct.facets.years);
      };

      try {
        if (isKnownStaticHost()) {
          await runDirectCatalog();
          return;
        }

        const params = new URLSearchParams();
        if (selectedGenre !== 'all') params.set('genre', selectedGenre);
        if (committedQuery.trim()) params.set('query', committedQuery.trim());
        if (selectedYear !== 'all') params.set('year', selectedYear);
        if (selectedDecade !== 'all') params.set('decade', selectedDecade);
        if (selectedArtist !== 'all') params.set('artist', selectedArtist);
        if (selectedSource !== 'all') params.set('source', selectedSource);
        if (selectedDuration !== 'all') params.set('duration', selectedDuration);
        params.set('sort', serverSort);
        params.set('offset', String(nextOffset));

        const res = await fetch(`/api/catalog?${params.toString()}`);
        const ctype = res.headers.get('content-type') || '';
        if (res.status === 404 || !ctype.includes('application/json')) {
          markBackendAvailable(false);
          await runDirectCatalog();
          return;
        }
        if (!res.ok) {
          const errBody = await res.json().catch(() => null);
          throw new Error(errBody?.error || 'Falha ao carregar o catálogo.');
        }
        markBackendAvailable(true);
        const data = await res.json();
        const loaded: MusicTrack[] = Array.isArray(data?.tracks) ? data.tracks : [];
        applyResult(
          loaded,
          Boolean(data?.hasMore),
          Array.isArray(data?.facets?.artists) ? data.facets.artists : [],
          Array.isArray(data?.facets?.years) ? data.facets.years : []
        );
      } catch (err) {
        try {
          await runDirectCatalog();
        } catch {
          setError(err instanceof Error ? err.message : 'Erro ao conectar ao servidor de músicas.');
        }
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [selectedGenre, committedQuery, selectedYear, selectedDecade, selectedArtist, selectedSource, selectedDuration, sortBy]
  );

  useEffect(() => {
    fetchCatalog(0, false);
  }, [fetchCatalog]);

  useEffect(() => {
    const timer = window.setTimeout(() => setCommittedQuery(searchInput), 380);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const runYouTubeSearch = useCallback(async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setYtLoading(true);
    setYtError(null);
    setYtUnauthorizedDomain(null);
    setYtNeedsAuth(false);
    setYtQuery(trimmed);

    // Allow pasting any YouTube URL or 11-char video ID directly (works 100% offline from backend!)
    const directVideoId = extractYouTubeVideoId(trimmed);
    if (directVideoId) {
      const directTrack = buildDirectYouTubeTrack(directVideoId);
      setYtResults([directTrack]);
      setYtLoading(false);
      return;
    }

    const tryOAuthFallback = async (): Promise<boolean> => {
      const token = getCachedYouTubeToken();
      if (!token) {
        setYtNeedsAuth(true);
        return false;
      }
      const oauthTracks = await searchYouTubeViaOAuth(trimmed, token, 20);
      setYtResults(oauthTracks);
      return true;
    };

    try {
      if (isKnownStaticHost()) {
        await tryOAuthFallback();
        return;
      }

      const res = await fetch(`/api/youtube/search?query=${encodeURIComponent(trimmed)}`);
      const ctype = res.headers.get('content-type') || '';
      if (res.status === 404 || !ctype.includes('application/json')) {
        markBackendAvailable(false);
        await tryOAuthFallback();
        return;
      }
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || 'Falha ao pesquisar no YouTube.');
      }
      markBackendAvailable(true);
      const data = await res.json();
      setYtResults(Array.isArray(data?.tracks) ? data.tracks : []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao conectar ao YouTube.';
      if (/expirada|não concedida/i.test(msg)) {
        clearYouTubeToken();
        setYtNeedsAuth(true);
      }
      setYtError(msg);
    } finally {
      setYtLoading(false);
    }
  }, []);

  const handleConnectYouTubeSearch = useCallback(async (forceConsent = false) => {
    setYtLoading(true);
    setYtError(null);
    setYtUnauthorizedDomain(null);
    try {
      const { accessToken } = await requestYouTubeAccessToken(forceConsent);
      const queryToRun = (ytQuery || 'Djavan oficial').trim();
      setYtNeedsAuth(false);
      if (!driveConnected) {
        setPendingUnifiedToken(accessToken);
      }
      const tracksFound = await searchYouTubeViaOAuth(queryToRun, accessToken, 20);
      setYtResults(tracksFound);
    } catch (err) {
      const info = getFirebaseAuthErrorInfo(err);
      if (info.isPopupClosed) {
        setYtNeedsAuth(true);
        showToast(info.message);
        return;
      }
      if (info.isUnauthorizedDomain) {
        setYtNeedsAuth(true);
        setYtUnauthorizedDomain(info.domain || window.location.hostname || null);
        setYtError(info.message);
        setAuthErrorModal({
          code: info.code,
          title: info.title,
          message: info.message,
          domain: info.domain,
        });
        return;
      }
      if (info.code !== 'unknown') {
        setYtNeedsAuth(true);
        setYtError(info.message);
        return;
      }
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível autorizar a busca no YouTube.';
      if (/expirada|não concedida/i.test(msg)) {
        clearYouTubeToken();
        setYtNeedsAuth(true);
      }
      setYtError(msg);
    } finally {
      setYtLoading(false);
    }
  }, [ytQuery, driveConnected, showToast]);

  // Load initial curated original YouTube tracks when opening the YouTube tab for the first time
  useEffect(() => {
    if (activeSection === 'youtube' && ytResults.length === 0 && !ytLoading && !ytQuery) {
      if (isKnownStaticHost() && !getCachedYouTubeToken()) {
        setYtNeedsAuth(true);
      } else {
        runYouTubeSearch('Djavan oficial');
      }
    }
  }, [activeSection, ytResults.length, ytLoading, ytQuery, runYouTubeSearch]);

  const runArtistMp3Search = useCallback(async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) {
      setArtistSearched('');
      setArtistResults([]);
      setArtistError(null);
      return;
    }
    setArtistLoading(true);
    setArtistError(null);
    setArtistQuery(trimmed);
    setArtistSearched(trimmed);
    try {
      if (isKnownStaticHost()) {
        const direct = await searchClientArtistMp3Tracks(trimmed);
        setArtistResults(direct);
        return;
      }
      const res = await fetch(`/api/artists/search?query=${encodeURIComponent(trimmed)}`);
      const ctype = res.headers.get('content-type') || '';
      if (res.status === 404 || !ctype.includes('application/json')) {
        markBackendAvailable(false);
        const direct = await searchClientArtistMp3Tracks(trimmed);
        setArtistResults(direct);
        return;
      }
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || 'Falha ao buscar MP3s deste artista.');
      }
      markBackendAvailable(true);
      const data = await res.json();
      setArtistResults(Array.isArray(data?.tracks) ? data.tracks : []);
    } catch (err) {
      try {
        const direct = await searchClientArtistMp3Tracks(trimmed);
        setArtistResults(direct);
      } catch {
        setArtistError(err instanceof Error ? err.message : 'Erro ao consultar o acervo de MP3.');
      }
    } finally {
      setArtistLoading(false);
    }
  }, []);

  const handleFindArtistMp3FromYoutube = useCallback(
    (ytTrack: MusicTrack) => {
      const cleanArtist = ytTrack.artist
        .replace(/\s*-\s*Topic$/i, '')
        .replace(/\s*\(oficial|official\)$/i, '')
        .trim();
      setActiveSection('artistas');
      setActivePlaylistId(null);
      if (cleanArtist) {
        runArtistMp3Search(cleanArtist);
        showToast(`Buscando músicas MP3 de "${cleanArtist}" no acervo aberto...`);
      }
    },
    [runArtistMp3Search, showToast]
  );

  // Load offline library from IndexedDB & keep persistent storage active
  const offlineObjectUrlsRef = useRef<string[]>([]);
  const refreshOfflineList = useCallback(async (reconcilePlaylists = true): Promise<OfflineTrackSummary[]> => {
    const items = await listOfflineTracks();
    for (const oldUrl of offlineObjectUrlsRef.current) {
      URL.revokeObjectURL(oldUrl);
    }
    offlineObjectUrlsRef.current = items
      .map((i) => i.artworkObjectUrl)
      .filter((u): u is string => Boolean(u));
    setOfflineItems(items);
    setOfflineLoaded(true);

    if (reconcilePlaylists && items.length > 0) {
      const byKey = new Map(items.map((i) => [i.key, i.track]));
      // Keep local artwork URLs fresh across reloads and guarantee imported tracks remain in Offline playlist
      setPlaylists((prev) => {
        const referencedKeys = new Set<string>();
        let changed = false;

        const updated = prev.map((pl) => {
          let plChanged = false;
          const nextTracks = pl.tracks.map((t) => {
            const k = trackKey(t);
            referencedKeys.add(k);
            const stored = t.source === 'local' ? byKey.get(k) : undefined;
            if (stored && stored.artworkUrl !== t.artworkUrl) {
              plChanged = true;
              changed = true;
              return { ...t, artworkUrl: stored.artworkUrl };
            }
            return t;
          });
          return plChanged ? { ...pl, tracks: nextTracks } : pl;
        });

        const orphanImported = items
          .filter((i) => i.isImported && !referencedKeys.has(i.key))
          .map((i) => i.track);

        if (orphanImported.length === 0) {
          return changed ? updated : prev;
        }

        const offlineIdx = updated.findIndex(
          (p) => p.name.trim().toLowerCase() === 'offline'
        );
        const nowIso = new Date().toISOString();
        if (offlineIdx !== -1) {
          const ex = updated[offlineIdx];
          updated[offlineIdx] = {
            ...ex,
            tracks: [...ex.tracks, ...orphanImported],
            updatedAt: nowIso,
          };
          return updated;
        }
        return [
          {
            id: `pl_offline_${Date.now()}`,
            name: 'Offline',
            description: 'Todas as suas músicas salvas e MP3s enviados para ouvir offline',
            createdAt: nowIso,
            updatedAt: nowIso,
            tracks: orphanImported,
          },
          ...updated,
        ];
      });
    }

    getStorageStatus().then(setStorageStatus).catch(() => {});
    return items;
  }, []);

  const handleRequestPersistStorage = useCallback(async () => {
    const granted = await ensurePersistentStorage();
    const status = await getStorageStatus();
    setStorageStatus(status);
    showToast(
      granted
        ? 'Armazenamento permanente ativado! Seus MP3s estão protegidos neste aparelho.'
        : 'O navegador já mantém seus arquivos no aparelho. Instale o app para proteção extra.'
    );
  }, [showToast]);

  useEffect(() => {
    ensurePersistentStorage()
      .then(() => getStorageStatus())
      .then(setStorageStatus)
      .catch(() => {});
    refreshOfflineList();
    return () => {
      for (const oldUrl of offlineObjectUrlsRef.current) {
        URL.revokeObjectURL(oldUrl);
      }
      offlineObjectUrlsRef.current = [];
    };
  }, [refreshOfflineList]);

  const offlineKeys = useMemo(() => new Set(offlineItems.map((i) => i.key)), [offlineItems]);
  useEffect(() => {
    offlineKeysRef.current = offlineKeys;
  }, [offlineKeys]);

  const pendingCloudCatalogItems = useMemo(
    () =>
      cloudOfflineIndex.filter(
        (entry) =>
          (entry.track.source === 'audius' || entry.track.source === 'archive') &&
          !offlineKeys.has(entry.key)
      ),
    [cloudOfflineIndex, offlineKeys]
  );

  const remoteOnlyLocalItems: RemoteOnlyLocalItem[] = useMemo(
    () =>
      cloudOfflineIndex
        .filter((entry) => entry.track.source === 'local' && !offlineKeys.has(entry.key))
        .map((entry) => ({
          key: entry.key,
          title: entry.track.title,
          artist: entry.track.artist,
          album: entry.track.album,
          sizeBytes: entry.sizeBytes,
          duration: entry.track.duration,
        })),
    [cloudOfflineIndex, offlineKeys]
  );

  const runCloudOfflineAutoDownload = useCallback(
    async (entries: CloudOfflineIndexItem[], manual = false) => {
      if (offlineSyncRunningRef.current || entries.length === 0) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (manual) showToast('Sem internet agora. Conecte-se para baixar as faixas pendentes.');
        return;
      }
      offlineSyncRunningRef.current = true;
      setOfflineSyncState({
        active: true,
        done: 0,
        total: entries.length,
        currentTitle: entries[0]?.track.title || '',
      });
      let downloaded = 0;
      let failed = 0;
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        offlineAttemptedKeysRef.current.add(entry.key);
        setOfflineSyncState({
          active: true,
          done: i,
          total: entries.length,
          currentTitle: entry.track.title,
        });
        try {
          const directUrl = triggerSingleDownloadUrl(entry.track);
          await cacheCatalogTrackOffline(entry.track, directUrl);
          downloaded++;
        } catch {
          failed++;
        }
      }
      await refreshOfflineList(false);
      setOfflineSyncState(null);
      offlineSyncRunningRef.current = false;
      if (downloaded > 0) {
        showToast(
          failed > 0
            ? `${downloaded} música(s) offline sincronizada(s) neste aparelho (${failed} falhou).`
            : `${downloaded} música(s) offline sincronizada(s) automaticamente neste aparelho!`
        );
      } else if (manual && failed > 0) {
        showToast('Não foi possível baixar as faixas pendentes agora.');
      }
    },
    [refreshOfflineList, showToast]
  );

  // Google Drive cross-device offline MP3 sync
  const driveAvailableKeys = useMemo(
    () => new Set(driveItems.map((item) => item.key)),
    [driveItems]
  );

  const drivePendingUploadItems = useMemo(
    () => offlineItems.filter((item) => item.isImported && !driveAvailableKeys.has(item.key)),
    [offlineItems, driveAvailableKeys]
  );

  const drivePendingDownloadItems = useMemo(
    () => driveItems.filter((item) => !offlineKeys.has(item.key)),
    [driveItems, offlineKeys]
  );

  const handleDriveError = useCallback((err: unknown) => {
    if (err instanceof DriveApiError) {
      if (err.status === 401) {
        clearDriveToken();
        driveFolderIdRef.current = null;
        setDriveConnected(false);
      } else if (err.code === 'insufficient_permissions') {
        driveNeedsConsentRef.current = true;
      }
      setDriveError(err.message);
      return err.message;
    }
    const msg =
      err instanceof Error ? err.message : 'Erro ao comunicar com o Google Drive.';
    setDriveError(msg);
    return msg;
  }, []);

  const uploadRecordToDriveInBackground = useCallback(
    async (record: Awaited<ReturnType<typeof getOfflineTrackRecord>>) => {
      if (!record) return;
      const token = getCachedDriveToken();
      if (!token) return;
      const key = record.key || trackKey(record.track);
      if (driveAvailableKeys.has(key)) return;
      try {
        const folderId = driveFolderIdRef.current || (await ensureDriveRootFolder(token));
        driveFolderIdRef.current = folderId;
        const uploaded = await uploadOfflineRecordToDrive(token, folderId, record);
        setDriveItems((prev) =>
          prev.some((i) => i.key === uploaded.key) ? prev : [uploaded, ...prev]
        );
      } catch (err) {
        handleDriveError(err);
      }
    },
    [driveAvailableKeys, handleDriveError]
  );

  const handleDownloadAllFromDrive = useCallback(
    async (
      itemsOverride?: DriveOfflineTrackItem[],
      accessTokenOverride?: string,
      auto = false
    ) => {
      if (driveSyncRunningRef.current) return;
      const token = accessTokenOverride || getCachedDriveToken();
      if (!token) {
        setDriveConnected(false);
        setDriveError('Conecte seu Google Drive para baixar suas músicas.');
        return;
      }
      const queue = itemsOverride ?? drivePendingDownloadItems;
      if (queue.length === 0) {
        if (!auto) showToast('Todas as músicas do Drive já estão neste aparelho!');
        return;
      }

      driveAbortRef.current = false;
      driveSyncRunningRef.current = true;
      setDriveError(null);
      setDriveSyncState({
        mode: 'download',
        done: 0,
        total: queue.length,
        currentTitle: queue[0]?.track.title || '',
      });

      let downloaded = 0;
      let failed = 0;
      let stopped = false;

      try {
        for (let i = 0; i < queue.length; i++) {
          if (driveAbortRef.current) {
            stopped = true;
            break;
          }
          const item = queue[i];
          setDriveSyncState({
            mode: 'download',
            done: i,
            total: queue.length,
            currentTitle: item.track.title,
          });
          try {
            await downloadDriveTrackToOffline(token, item);
            downloaded++;
            if (downloaded % 5 === 0) {
              await refreshOfflineList(false);
            }
          } catch (err) {
            if (err instanceof DriveApiError && err.status === 401) {
              handleDriveError(err);
              stopped = true;
              break;
            }
            failed++;
          }
        }
      } finally {
        await refreshOfflineList(false);
        setDriveSyncState(null);
        driveSyncRunningRef.current = false;
      }

      if (stopped && driveAbortRef.current) {
        showToast(
          downloaded > 0
            ? `Download pausado (${downloaded} música(s) já salva(s) neste aparelho).`
            : 'Download do Google Drive pausado.'
        );
      } else if (downloaded > 0) {
        showToast(
          failed > 0
            ? `${downloaded} música(s) baixada(s) do Google Drive (${failed} falhou).`
            : `${downloaded} música(s) sincronizada(s) do Google Drive para tocar offline!`
        );
      } else if (!auto && failed > 0) {
        showToast('Não foi possível baixar as músicas do Google Drive agora.');
      }
    },
    [drivePendingDownloadItems, handleDriveError, refreshOfflineList, showToast]
  );

  const activateDriveWithToken = useCallback(
    async (accessToken: string, options?: { quietIfEmpty?: boolean }) => {
      setDriveConnecting(true);
      setDriveError(null);
      try {
        const folderId = await ensureDriveRootFolder(accessToken);
        driveFolderIdRef.current = folderId;
        const items = await listDriveOfflineTracks(accessToken);
        setDriveItems(items);
        setDriveConnected(true);
        setYtNeedsAuth(false);
        setYtError(null);

        const missing = items.filter((item) => !offlineKeysRef.current.has(item.key));
        if (missing.length > 0) {
          showToast(
            `Google Drive conectado! Baixando ${missing.length} música(s) automaticamente para este aparelho...`
          );
          void handleDownloadAllFromDrive(missing, accessToken, true);
        } else if (!options?.quietIfEmpty) {
          if (items.length > 0) {
            showToast(`Google Drive conectado! ${items.length} música(s) já sincronizada(s).`);
          } else {
            showToast('Google Drive conectado! Agora você pode enviar seus MP3s para a nuvem.');
          }
        }
      } catch (err) {
        handleDriveError(err);
      } finally {
        setDriveConnecting(false);
      }
    },
    [handleDownloadAllFromDrive, handleDriveError, showToast]
  );

  useEffect(() => {
    if (!pendingUnifiedToken) return;
    const token = pendingUnifiedToken;
    setPendingUnifiedToken(null);
    void activateDriveWithToken(token, { quietIfEmpty: true });
  }, [pendingUnifiedToken, activateDriveWithToken]);

  const handleConnectDrive = useCallback(async () => {
    setDriveConnecting(true);
    setDriveError(null);
    let handedOff = false;
    try {
      const { accessToken } = await requestGoogleDriveAccessToken(driveNeedsConsentRef.current);
      driveNeedsConsentRef.current = false;
      setYtNeedsAuth(false);
      setYtError(null);
      handedOff = true;
      await activateDriveWithToken(accessToken);
    } catch (err) {
      if (err instanceof DriveApiError) {
        handleDriveError(err);
        return;
      }
      const info = getFirebaseAuthErrorInfo(err);
      if (info.isPopupClosed) {
        showToast(info.message);
        return;
      }
      if (info.isUnauthorizedDomain) {
        setDriveError(info.message);
        setAuthErrorModal({
          code: info.code,
          title: info.title,
          message: info.message,
          domain: info.domain,
        });
        return;
      }
      setDriveError(
        info.code !== 'unknown'
          ? info.message
          : err instanceof Error
            ? err.message
            : 'Não foi possível conectar ao Google Drive.'
      );
    } finally {
      if (!handedOff) {
        setDriveConnecting(false);
      }
    }
  }, [activateDriveWithToken, handleDriveError, showToast]);

  const handleDisconnectDrive = useCallback(() => {
    driveAbortRef.current = true;
    driveFolderIdRef.current = null;
    clearDriveToken();
    setDriveConnected(false);
    setDriveError(null);
    setDriveItems([]);
    setDriveBusyKey(null);
    setDriveSyncState(null);
    showToast('Google Drive desconectado neste aparelho.');
  }, [showToast]);

  const handleRefreshDrive = useCallback(async () => {
    const token = getCachedDriveToken();
    if (!token) {
      setDriveConnected(false);
      setDriveError('Sessão expirada. Conecte o Google Drive novamente.');
      return;
    }
    setDriveConnecting(true);
    setDriveError(null);
    try {
      const items = await listDriveOfflineTracks(token);
      setDriveItems(items);
      showToast(`Google Drive atualizado (${items.length} música(s) encontrada(s)).`);
    } catch (err) {
      handleDriveError(err);
    } finally {
      setDriveConnecting(false);
    }
  }, [handleDriveError, showToast]);

  const handleUploadAllToDrive = useCallback(async () => {
    if (driveSyncRunningRef.current) return;
    const token = getCachedDriveToken();
    if (!token) {
      setDriveConnected(false);
      setDriveError('Conecte seu Google Drive para enviar suas músicas.');
      return;
    }
    const queue = drivePendingUploadItems;
    if (queue.length === 0) {
      showToast('Todas as suas músicas locais já estão no Google Drive!');
      return;
    }

    driveAbortRef.current = false;
    driveSyncRunningRef.current = true;
    setDriveError(null);
    setDriveSyncState({
      mode: 'upload',
      done: 0,
      total: queue.length,
      currentTitle: queue[0]?.track.title || '',
    });

    let uploadedCount = 0;
    let failed = 0;
    let stopped = false;

    try {
      const folderId = driveFolderIdRef.current || (await ensureDriveRootFolder(token));
      driveFolderIdRef.current = folderId;

      for (let i = 0; i < queue.length; i++) {
        if (driveAbortRef.current) {
          stopped = true;
          break;
        }
        const summary = queue[i];
        setDriveSyncState({
          mode: 'upload',
          done: i,
          total: queue.length,
          currentTitle: summary.track.title,
        });
        try {
          const rec = await getOfflineTrackRecord(summary.key);
          if (!rec) {
            failed++;
            continue;
          }
          const uploaded = await uploadOfflineRecordToDrive(token, folderId, rec);
          setDriveItems((prev) =>
            prev.some((item) => item.key === uploaded.key) ? prev : [uploaded, ...prev]
          );
          uploadedCount++;
        } catch (err) {
          if (err instanceof DriveApiError) {
            if (err.status === 401 || err.code === 'quota_exceeded' || err.code === 'api_disabled') {
              handleDriveError(err);
              stopped = true;
              break;
            }
          }
          failed++;
        }
      }
    } catch (err) {
      handleDriveError(err);
      stopped = true;
    } finally {
      setDriveSyncState(null);
      driveSyncRunningRef.current = false;
    }

    if (stopped && driveAbortRef.current) {
      showToast(
        uploadedCount > 0
          ? `Envio pausado (${uploadedCount} música(s) enviada(s) ao Drive).`
          : 'Envio para o Google Drive pausado.'
      );
    } else if (uploadedCount > 0) {
      showToast(
        failed > 0
          ? `${uploadedCount} música(s) enviada(s) ao Google Drive (${failed} falhou).`
          : `${uploadedCount} música(s) enviada(s) ao Google Drive! Abra no outro aparelho para baixar.`
      );
    } else if (failed > 0) {
      showToast('Não foi possível enviar as músicas ao Google Drive agora.');
    }
  }, [drivePendingUploadItems, handleDriveError, showToast]);

  const handleStopDriveSync = useCallback(() => {
    driveAbortRef.current = true;
  }, []);

  const handleDeleteAllDriveFiles = useCallback(async () => {
    const token = getCachedDriveToken();
    if (!token) {
      setDriveConnected(false);
      setDriveError('Conecte o Google Drive para gerenciar os arquivos.');
      return;
    }
    if (driveItems.length === 0) return;
    setDriveConnecting(true);
    setDriveError(null);
    try {
      const count = await deleteDriveOfflineItems(token, driveItems);
      setDriveItems([]);
      showToast(`${count} música(s) removida(s) do Google Drive. Seus arquivos locais continuam intactos.`);
    } catch (err) {
      handleDriveError(err);
    } finally {
      setDriveConnecting(false);
    }
  }, [driveItems, handleDriveError, showToast]);

  // Seed existing local offline tracks into cloud offlineIndex once per signed-in user
  useEffect(() => {
    if (!authUser || !offlineLoaded || initialCloudReadyForUid !== authUser.uid) return;
    if (syncMetaRef.current.offlineIndex.fromCache) return;
    if (offlineSeededForUidRef.current === authUser.uid) return;
    if (offlineItems.length === 0) {
      offlineSeededForUidRef.current = authUser.uid;
      return;
    }
    offlineSeededForUidRef.current = authUser.uid;
    const uid = authUser.uid;
    const cloudKeys = new Set(cloudOfflineIndex.map((e) => e.key));
    const missingInCloud = offlineItems.filter((item) => !cloudKeys.has(item.key));
    if (missingInCloud.length === 0) return;
    const seed = async () => {
      let firstError: unknown = null;
      for (const item of missingInCloud.slice(0, 120)) {
        try {
          await upsertCloudOfflineEntry(uid, item.track, item.sizeBytes, item.isImported);
        } catch (err) {
          if (!firstError) firstError = err;
        }
      }
      if (firstError) {
        console.error('Offline index seed error:', firstError);
        setSyncError(getFriendlyCloudError(firstError));
        setSyncStatus('error');
      }
    };
    void seed();
  }, [authUser, offlineLoaded, initialCloudReadyForUid, offlineItems, cloudOfflineIndex]);

  // Automatically background-download missing catalog offline tracks from user's account
  useEffect(() => {
    if (!authUser || !offlineLoaded || initialCloudReadyForUid !== authUser.uid) return;
    if (offlineSyncRunningRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const toDownload = pendingCloudCatalogItems.filter(
      (entry) => !offlineAttemptedKeysRef.current.has(entry.key)
    );
    if (toDownload.length === 0) return;
    void runCloudOfflineAutoDownload(toDownload, false);
  }, [authUser, offlineLoaded, initialCloudReadyForUid, pendingCloudCatalogItems, runCloudOfflineAutoDownload]);

  const handleDownloadPendingCloud = useCallback(() => {
    if (pendingCloudCatalogItems.length === 0) {
      showToast('Todas as músicas offline da sua conta já estão neste aparelho.');
      return;
    }
    for (const entry of pendingCloudCatalogItems) {
      offlineAttemptedKeysRef.current.delete(entry.key);
    }
    void runCloudOfflineAutoDownload(pendingCloudCatalogItems, true);
  }, [pendingCloudCatalogItems, runCloudOfflineAutoDownload, showToast]);

  const handleRefreshCloudOffline = useCallback(async () => {
    if (!authUser) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncStatus('offline');
      showToast('Sem internet agora. Conecte-se para sincronizar com a nuvem.');
      return;
    }
    setSyncStatus('syncing');
    setSyncError(null);
    try {
      await flushCloudSync();
      const cloudList = await loadCloudOfflineIndex(authUser.uid);
      setCloudOfflineIndex(cloudList);
      const cloudKeys = new Set(cloudList.map((e) => e.key));
      const missingInCloud = offlineItems.filter((item) => !cloudKeys.has(item.key));
      let pushed = 0;
      for (const item of missingInCloud.slice(0, 120)) {
        await upsertCloudOfflineEntry(authUser.uid, item.track, item.sizeBytes, item.isImported);
        pushed++;
      }
      setSyncStatus('synced');
      const pendingCatalog = cloudList.filter(
        (entry) =>
          (entry.track.source === 'audius' || entry.track.source === 'archive') &&
          !offlineKeys.has(entry.key)
      );
      if (pendingCatalog.length > 0) {
        for (const entry of pendingCatalog) {
          offlineAttemptedKeysRef.current.delete(entry.key);
        }
        void runCloudOfflineAutoDownload(pendingCatalog, true);
      } else if (pushed > 0) {
        showToast(`${pushed} música(s) enviada(s) para sincronizar com seus outros aparelhos!`);
      } else {
        showToast('Nuvem verificada: tudo sincronizado com esta conta.');
      }
    } catch (err) {
      const msg = getFriendlyCloudError(err);
      setSyncError(msg);
      setSyncStatus('error');
      showToast(msg);
    }
  }, [authUser, offlineItems, offlineKeys, runCloudOfflineAutoDownload, showToast]);

  // Derived sets for fast lookup
  const favoriteKeys = useMemo(() => new Set(favorites.map(trackKey)), [favorites]);
  const downloadedKeys = useMemo(
    () => new Set(downloadHistory.map((h) => `${h.source}:${h.trackId}`)),
    [downloadHistory]
  );

  const activePlaylist = useMemo(
    () => playlists.find((p) => p.id === activePlaylistId) || null,
    [playlists, activePlaylistId]
  );

  const selectedTracks = useMemo(() => Array.from(selectedMap.values()), [selectedMap]);
  const displayTracks = useMemo(() => {
    if (sortBy === 'title_asc') return sortTracksByOption(tracks, 'title_asc', (t) => t);
    if (sortBy === 'title_desc') return sortTracksByOption(tracks, 'title_desc', (t) => t);
    if (sortBy === 'genre_asc') return sortTracksByOption(tracks, 'genre_asc', (t) => t);
    if (sortBy === 'artist_asc') return sortTracksByOption(tracks, 'artist_asc', (t) => t);
    if (sortBy === 'year_desc') return sortTracksByOption(tracks, 'date_desc', (t) => t);
    if (sortBy === 'year_asc') return sortTracksByOption(tracks, 'date_asc', (t) => t);
    return tracks;
  }, [tracks, sortBy]);
  const filteredFavorites = useMemo(() => {
    const matched = favoritesQuery.trim()
      ? favorites.filter((t) => matchesTrackSearch(t, favoritesQuery))
      : favorites;
    return sortTracksByOption(matched, favoritesSort, (t) => t);
  }, [favorites, favoritesQuery, favoritesSort]);
  const filteredPlaylistTracks = useMemo(() => {
    const base = activePlaylist?.tracks || [];
    const matched = playlistQuery.trim()
      ? base.filter((t) => matchesTrackSearch(t, playlistQuery))
      : base;
    return sortTracksByOption(matched, playlistSort, (t) => t);
  }, [activePlaylist, playlistQuery, playlistSort]);
  const filteredHistory = useMemo(() => {
    const matched = historyQuery.trim()
      ? downloadHistory.filter((h) =>
          matchesSearchFields(historyQuery, [h.title, h.artist, h.genre, h.format])
        )
      : downloadHistory;
    return sortTracksByOption(
      matched,
      historySort,
      (h) => ({
        id: h.id,
        source: h.source,
        title: h.title,
        artist: h.artist,
        album: '',
        genre: h.genre,
        year: null,
        duration: 0,
        bitrateLabel: '',
        artworkUrl: null,
        streamUrl: '',
        downloadUrl: '',
      }),
      (h) => h.downloadedAt
    );
  }, [downloadHistory, historyQuery, historySort]);
  const filteredYtResults = useMemo(() => {
    const matched = ytFilterQuery.trim()
      ? ytResults.filter((t) => matchesTrackSearch(t, ytFilterQuery))
      : ytResults;
    return sortTracksByOption(matched, ytSort, (t) => t);
  }, [ytResults, ytFilterQuery, ytSort]);
  const isPlaylistOrderModified = playlistQuery.trim().length > 0 || playlistSort !== 'default';
  const genreGroups = useMemo(() => groupTracksByGenre(displayTracks), [displayTracks]);
  const yearGroups = useMemo(() => groupTracksByYear(displayTracks), [displayTracks]);
  const artistGroups = useMemo(
    () => groupTracksByArtist(artistSearched ? artistResults : displayTracks),
    [artistSearched, artistResults, displayTracks]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() || '';
      const isEditable = tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable;

      if (e.key === 'Escape') {
        setDetailTrack(null);
        setPlaylistModal((p) => ({ ...p, open: false }));
        setDownloadModal((d) => ({ ...d, open: false }));
        return;
      }

      if (e.key === '/' && !isEditable) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (isEditable) return;

      if (e.code === 'Space' && currentTrack) {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key === 'ArrowRight' && currentTrack) {
        if (e.shiftKey) handlePlayStep(1);
        else playerRef.current?.seekBy(10);
      } else if (e.key === 'ArrowLeft' && currentTrack) {
        if (e.shiftKey) handlePlayStep(-1);
        else playerRef.current?.seekBy(-10);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Download History logger
  const recordDownload = useCallback(
    (track: MusicTrack, format: 'MP3' | 'ZIP', overrideTitle?: string, overrideArtist?: string) => {
      const entry: DownloadHistoryEntry = {
        id: `dl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        trackId: track.id,
        source: track.source,
        title: overrideTitle || track.title,
        artist: overrideArtist || track.artist,
        genre: track.genre,
        format,
        downloadedAt: new Date().toISOString(),
      };
      setDownloadHistory((prev) => [entry, ...prev].slice(0, 120));
      if (authUser) {
        addCloudDownload(authUser.uid, entry).catch(() => {});
      }
    },
    [authUser]
  );

  // Favorites toggle
  const toggleFavorite = useCallback(
    (track: MusicTrack) => {
      const key = trackKey(track);
      const exists = favorites.some((f) => trackKey(f) === key);
      if (exists) {
        setFavorites((prev) => prev.filter((f) => trackKey(f) !== key));
        if (authUser) {
          removeCloudFavorite(authUser.uid, track).catch((err) => {
            setSyncError(getFriendlyCloudError(err));
            setSyncStatus('error');
          });
        }
        showToast(`"${track.title}" removida dos favoritos.`);
      } else {
        setFavorites((prev) => [track, ...prev]);
        if (authUser) {
          addCloudFavorite(authUser.uid, track).catch((err) => {
            setSyncError(getFriendlyCloudError(err));
            setSyncStatus('error');
          });
        }
        showToast(`"${track.title}" adicionada aos favoritos.`);
      }
    },
    [favorites, authUser, showToast]
  );

  // Selection helpers
  const toggleSelectTrack = useCallback((track: MusicTrack) => {
    const key = trackKey(track);
    setSelectedMap((prev) => {
      const next = new Map(prev);
      if (next.has(key)) next.delete(key);
      else next.set(key, track);
      return next;
    });
  }, []);

  const selectMultipleTracks = useCallback((items: MusicTrack[]) => {
    setSelectedMap((prev) => {
      const next = new Map(prev);
      const allSelected = items.length > 0 && items.every((t) => next.has(trackKey(t)));
      if (allSelected) {
        for (const t of items) next.delete(trackKey(t));
      } else {
        for (const t of items) next.set(trackKey(t), t);
      }
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => setSelectedMap(new Map()), []);

  // Playback helpers
  const handlePlayToggle = useCallback(
    (track: MusicTrack, contextQueue?: MusicTrack[]) => {
      if (contextQueue && contextQueue.length > 0) {
        setPlayQueue(contextQueue);
      } else if (playQueue.length === 0) {
        setPlayQueue(
          activeSection === 'playlist' && activePlaylist
            ? activePlaylist.tracks
            : activeSection === 'favoritos'
              ? favorites
              : tracks
        );
      }
      if (currentTrack && trackKey(currentTrack) === trackKey(track)) {
        if (!isPlaying) {
          setIsPlaying(true);
          setExpandPlayerTick((n) => n + 1);
        } else {
          setIsPlaying(false);
        }
      } else {
        setCurrentTrack(track);
        setIsPlaying(true);
        setExpandPlayerTick((n) => n + 1);
        setPlayCounts((prev) => incrementPlayCount(trackKey(track), prev));
        setRecentPlays((prev) => recordRecentPlay(track, prev));
        if (authUser && track.source !== 'local') {
          upsertCloudRecentPlay(authUser.uid, track).catch(() => {});
        }
      }
    },
    [currentTrack, isPlaying, playQueue.length, activeSection, activePlaylist, favorites, tracks, authUser]
  );

  const handlePlayOrDownloadDriveTrack = useCallback(
    async (key: string, autoPlay: boolean) => {
      const item = driveItems.find((d) => d.key === key);
      if (!item) {
        showToast('Conecte o Google Drive e envie este arquivo do outro aparelho primeiro.');
        return;
      }
      const token = getCachedDriveToken();
      if (!token) {
        setDriveConnected(false);
        setDriveError('Sessão do Google Drive expirada. Reconecte para baixar esta música.');
        return;
      }
      setDriveBusyKey(key);
      setDriveError(null);
      try {
        const record = await downloadDriveTrackToOffline(token, item);
        const freshList = await refreshOfflineList(false);
        const freshSummary = freshList.find((s) => s.key === key);
        const trackToPlay = freshSummary?.track || record.track;
        if (autoPlay) {
          handlePlayToggle(trackToPlay, [trackToPlay]);
          showToast(`Tocando "${trackToPlay.title}" (salva offline neste aparelho).`);
        } else {
          showToast(`"${trackToPlay.title}" salva offline neste aparelho!`);
        }
      } catch (err) {
        const msg = handleDriveError(err);
        showToast(msg);
      } finally {
        setDriveBusyKey(null);
      }
    },
    [driveItems, handleDriveError, handlePlayToggle, refreshOfflineList, showToast]
  );

  const handlePlayStep = useCallback(
    (delta: number) => {
      const queue = playQueue.length > 0 ? playQueue : tracks;
      if (!currentTrack || queue.length === 0) return;

      if (shuffle && queue.length > 1 && delta > 0) {
        const candidates = queue.filter((t) => trackKey(t) !== trackKey(currentTrack));
        const pick = candidates[Math.floor(Math.random() * candidates.length)];
        setCurrentTrack(pick);
        setIsPlaying(true);
        return;
      }

      const idx = queue.findIndex((t) => trackKey(t) === trackKey(currentTrack));
      if (idx === -1) return;
      const rawNext = idx + delta;
      if (repeatMode === 'off' && (rawNext >= queue.length || rawNext < 0)) {
        setIsPlaying(false);
        return;
      }
      const nextIdx = (rawNext + queue.length) % queue.length;
      setCurrentTrack(queue[nextIdx]);
      setIsPlaying(true);
    },
    [playQueue, tracks, currentTrack, shuffle, repeatMode]
  );

  const handleRemoveFromQueue = useCallback((key: string) => {
    setPlayQueue((prev) => prev.filter((t) => trackKey(t) !== key));
  }, []);

  const handlePlayNextInQueue = useCallback(
    (track: MusicTrack) => {
      const targetKey = trackKey(track);
      setPlayQueue((prev) => {
        if (!currentTrack) return [track, ...prev.filter((t) => trackKey(t) !== targetKey)];
        const curKey = trackKey(currentTrack);
        if (targetKey === curKey) return prev;
        const without = prev.filter((t) => trackKey(t) !== targetKey);
        const curIdx = without.findIndex((t) => trackKey(t) === curKey);
        if (curIdx === -1) return [currentTrack, track, ...without];
        return [...without.slice(0, curIdx + 1), track, ...without.slice(curIdx + 1)];
      });
      showToast(`A seguir: ${track.title}`);
    },
    [currentTrack, showToast]
  );

  const handleUploadTargetChange = useCallback((target: string) => {
    setOfflineUploadTarget(target);
    try {
      localStorage.setItem('acervo_offline_upload_target_v1', target);
    } catch {}
  }, []);

  const appendTracksToOfflineTarget = useCallback(
    (tracksToAdd: MusicTrack[], targetOverride?: string): { playlistName: string; added: number } => {
      if (tracksToAdd.length === 0) {
        return { playlistName: 'Offline', added: 0 };
      }
      const target = targetOverride ?? offlineUploadTarget;

      const findTargetIndex = (list: Playlist[]): number => {
        if (target === OFFLINE_TARGET_AUTO) {
          return list.findIndex((p) => p.name.trim().toLowerCase() === 'offline');
        }
        if (target === OFFLINE_TARGET_HIAM) {
          return list.findIndex((p) => p.name.trim().toLowerCase() === 'hiam 2027');
        }
        const byId = list.findIndex((p) => p.id === target);
        if (byId !== -1) return byId;
        return list.findIndex((p) => p.name.trim().toLowerCase() === 'offline');
      };

      const idx = findTargetIndex(playlists);
      let resolvedName = 'Offline';
      let addedCount = 0;
      let savedPlaylist: Playlist;
      let isNewPlaylist = false;
      let nextPlaylists: Playlist[];

      if (idx !== -1) {
        const existing = playlists[idx];
        resolvedName = existing.name;
        const existingKeys = new Set(existing.tracks.map(trackKey));
        const uniqueNew = tracksToAdd.filter((t) => !existingKeys.has(trackKey(t)));
        if (uniqueNew.length === 0) {
          return { playlistName: resolvedName, added: 0 };
        }
        addedCount = uniqueNew.length;
        savedPlaylist = {
          ...existing,
          tracks: [...existing.tracks, ...uniqueNew],
          updatedAt: new Date().toISOString(),
        };
        nextPlaylists = [...playlists];
        nextPlaylists[idx] = savedPlaylist;
      } else {
        const isHiam = target === OFFLINE_TARGET_HIAM;
        resolvedName = isHiam ? 'Hiam 2027' : 'Offline';
        const seen = new Set<string>();
        const uniqueInitial = tracksToAdd.filter((t) => {
          const k = trackKey(t);
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
        addedCount = uniqueInitial.length;
        const nowIso = new Date().toISOString();
        savedPlaylist = {
          id: `pl_${isHiam ? 'hiam2027' : 'offline'}_${Date.now()}`,
          name: resolvedName,
          description: isHiam
            ? 'Playlist criada para suas músicas offline e uploads'
            : 'Todas as suas músicas salvas e MP3s enviados para ouvir offline',
          createdAt: nowIso,
          updatedAt: nowIso,
          tracks: uniqueInitial,
        };
        isNewPlaylist = true;
        nextPlaylists = [savedPlaylist, ...playlists];
      }

      setPlaylists(nextPlaylists);

      if (target === OFFLINE_TARGET_AUTO || target === OFFLINE_TARGET_HIAM) {
        handleUploadTargetChange(savedPlaylist.id);
      }

      if (authUser && addedCount > 0) {
        const existsInCloud = !isNewPlaylist && knownCloudPlaylistIdsRef.current.has(savedPlaylist.id);
        saveCloudPlaylist(authUser.uid, savedPlaylist, existsInCloud)
          .then(() => {
            knownCloudPlaylistIdsRef.current.add(savedPlaylist.id);
          })
          .catch(() => {});
      }

      return { playlistName: resolvedName, added: addedCount };
    },
    [playlists, offlineUploadTarget, authUser, handleUploadTargetChange]
  );

  const handleToggleOffline = useCallback(
    async (track: MusicTrack) => {
      if (track.source !== 'audius' && track.source !== 'archive') return;
      const key = trackKey(track);
      if (offlineKeys.has(key)) {
        try {
          await deleteOfflineTrack(key);
          if (authUser) {
            deleteCloudOfflineEntry(authUser.uid, key).catch(() => {});
          }
          await refreshOfflineList();
          showToast(`"${track.title}" removida do armazenamento offline.`);
        } catch {
          showToast(`Erro ao remover "${track.title}".`);
        }
        return;
      }
      setSavingOfflineKeys((prev) => new Set(prev).add(key));
      showToast(`Salvando "${track.title}" para ouvir offline...`);
      try {
        const record = await cacheCatalogTrackOffline(track, triggerSingleDownloadUrl(track));
        if (authUser) {
          upsertCloudOfflineEntry(authUser.uid, record.track, record.sizeBytes, false).catch((err) => {
            setSyncError(getFriendlyCloudError(err));
            setSyncStatus('error');
          });
        }
        await refreshOfflineList();
        const { playlistName } = appendTracksToOfflineTarget([track]);
        showToast(`"${track.title}" salva offline e adicionada à playlist "${playlistName}"!`);
      } catch {
        showToast(`Não foi possível salvar "${track.title}" offline.`);
      } finally {
        setSavingOfflineKeys((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
    },
    [offlineKeys, authUser, refreshOfflineList, appendTracksToOfflineTarget, showToast]
  );

  const handleRemoveOffline = useCallback(
    async (key: string) => {
      try {
        await deleteOfflineTrack(key);
        if (authUser) {
          deleteCloudOfflineEntry(authUser.uid, key).catch(() => {});
        }
        await refreshOfflineList();
        if (key.startsWith('local:')) {
          setPlaylists((prev) =>
            prev.map((pl) => {
              const filtered = pl.tracks.filter((t) => trackKey(t) !== key);
              if (filtered.length === pl.tracks.length) return pl;
              return { ...pl, tracks: filtered, updatedAt: new Date().toISOString() };
            })
          );
          setPlayQueue((prev) => prev.filter((t) => trackKey(t) !== key));
        }
        showToast('Faixa removida do dispositivo.');
      } catch {
        showToast('Não foi possível remover a faixa.');
      }
    },
    [authUser, refreshOfflineList, showToast]
  );

  const handleCleanOfflineNames = useCallback(async () => {
    setCleaningNames(true);
    try {
      const { updatedCount, updatedMap } = await cleanAllOfflineTrackNames();
      await refreshOfflineList(false);
      if (updatedCount > 0) {
        setPlaylists((prev) =>
          prev.map((pl) => {
            let changed = false;
            const nextTracks = pl.tracks.map((t) => {
              const updated = updatedMap.get(trackKey(t));
              if (updated) {
                changed = true;
                return { ...t, title: updated.title, artist: updated.artist };
              }
              return t;
            });
            return changed ? { ...pl, tracks: nextTracks, updatedAt: new Date().toISOString() } : pl;
          })
        );
        setFavorites((prev) =>
          prev.map((t) => {
            const updated = updatedMap.get(trackKey(t));
            return updated ? { ...t, title: updated.title, artist: updated.artist } : t;
          })
        );
        setPlayQueue((prev) =>
          prev.map((t) => {
            const updated = updatedMap.get(trackKey(t));
            return updated ? { ...t, title: updated.title, artist: updated.artist } : t;
          })
        );
        setCurrentTrack((cur) => {
          if (!cur) return cur;
          const updated = updatedMap.get(trackKey(cur));
          return updated ? { ...cur, title: updated.title, artist: updated.artist } : cur;
        });
        showToast(`${updatedCount} nome(s) de música limpo(s) com sucesso!`);
      } else {
        showToast('Todos os nomes já estão limpos!');
      }
    } catch {
      showToast('Não foi possível limpar os nomes agora.');
    } finally {
      setCleaningNames(false);
    }
  }, [refreshOfflineList, showToast]);

  const handleRemoveOfflineDuplicates = useCallback(
    async (keys: string[]) => {
      if (keys.length === 0) return;
      const keySet = new Set(keys);
      let removed = 0;
      for (const k of keys) {
        try {
          await deleteOfflineTrack(k);
          removed++;
        } catch {}
      }
      if (authUser && removed > 0) {
        deleteCloudOfflineEntriesBatch(authUser.uid, keys).catch(() => {});
      }
      await refreshOfflineList(false);
      setPlaylists((prev) =>
        prev.map((pl) => {
          const filtered = pl.tracks.filter((t) => !keySet.has(trackKey(t)));
          if (filtered.length === pl.tracks.length) return pl;
          return { ...pl, tracks: filtered, updatedAt: new Date().toISOString() };
        })
      );
      setFavorites((prev) => prev.filter((t) => !keySet.has(trackKey(t))));
      setPlayQueue((prev) => prev.filter((t) => !keySet.has(trackKey(t))));
      showToast(`${removed} música(s) repetida(s) removida(s)!`);
    },
    [authUser, refreshOfflineList, showToast]
  );

  const handleRemovePlaylistDuplicates = useCallback(
    (playlistId: string) => {
      setPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          const { duplicateKeys } = findDuplicateTracks(
            pl.tracks,
            (t) => t,
            (t) => trackKey(t)
          );
          const seen = new Set<string>();
          const deduped = pl.tracks.filter((t) => {
            const k = trackKey(t);
            if (duplicateKeys.has(k) || seen.has(k)) return false;
            seen.add(k);
            return true;
          });
          if (deduped.length === pl.tracks.length) return pl;
          showToast(`${pl.tracks.length - deduped.length} repetida(s) removida(s) da playlist!`);
          return { ...pl, tracks: deduped, updatedAt: new Date().toISOString() };
        })
      );
    },
    [showToast]
  );

  const handleBatchUpdateOfflineMeta = useCallback(
    async (
      keys: string[],
      updates: { genre?: string; artist?: string; album?: string }
    ) => {
      try {
        const { updatedCount, updatedMap } = await batchUpdateOfflineTracksMeta(keys, updates);
        await refreshOfflineList(false);
        if (updatedCount > 0) {
          const patchTrack = (t: MusicTrack): MusicTrack => {
            const u = updatedMap.get(trackKey(t));
            return u ? { ...t, genre: u.genre, artist: u.artist, album: u.album } : t;
          };
          setPlaylists((prev) =>
            prev.map((pl) => {
              let changed = false;
              const nextTracks = pl.tracks.map((t) => {
                if (updatedMap.has(trackKey(t))) {
                  changed = true;
                  return patchTrack(t);
                }
                return t;
              });
              return changed
                ? { ...pl, tracks: nextTracks, updatedAt: new Date().toISOString() }
                : pl;
            })
          );
          setFavorites((prev) => prev.map(patchTrack));
          setPlayQueue((prev) => prev.map(patchTrack));
          setCurrentTrack((cur) => (cur ? patchTrack(cur) : cur));
          showToast(`${updatedCount} música(s) atualizada(s) em lote!`);
        }
      } catch {
        showToast('Não foi possível atualizar as tags selecionadas.');
      }
    },
    [refreshOfflineList, showToast]
  );

  const handleBatchExportOfflineZip = useCallback(
    async (keys: string[]) => {
      try {
        const count = await exportOfflineTracksAsZip(keys, 'Acervo_Offline');
        if (count > 0) {
          showToast(`ZIP gerado com ${count} música(s) offline!`);
        } else {
          showToast('Nenhum arquivo de áudio encontrado para exportar.');
        }
      } catch {
        showToast('Não foi possível gerar o arquivo ZIP.');
      }
    },
    [showToast]
  );

  const handleExportAllOfflineBackupZip = useCallback(async () => {
    if (offlineItems.length === 0) {
      showToast('Nenhuma música offline para exportar.');
      return;
    }
    try {
      const keys = offlineItems.map((i) => i.key);
      const count = await exportOfflineTracksAsZip(keys, 'Acervo_Backup_Offline');
      if (count > 0) {
        showToast(`Backup ZIP pronto com ${count} música(s) e capas! Envie para outro aparelho e use "Restaurar ZIP".`);
      } else {
        showToast('Nenhum arquivo de áudio encontrado para exportar.');
      }
    } catch {
      showToast('Não foi possível gerar o backup ZIP.');
    }
  }, [offlineItems, showToast]);

  const handleImportOfflineBackupZip = useCallback(
    async (file: File) => {
      setImportingLocal(true);
      setImportProgress({ current: 0, total: 1, currentName: file.name });
      try {
        const { records, failed } = await importOfflineBackupFromZip(
          file,
          (current, total, name) => {
            setImportProgress({ current, total, currentName: name });
          }
        );
        if (authUser && records.length > 0) {
          for (const rec of records) {
            upsertCloudOfflineEntry(authUser.uid, rec.track, rec.sizeBytes, rec.isImported).catch(
              (err) => {
                setSyncError(getFriendlyCloudError(err));
                setSyncStatus('error');
              }
            );
          }
        }
        await refreshOfflineList(false);
        if (getCachedDriveToken() && records.length > 0) {
          void (async () => {
            for (const rec of records) {
              if (!rec.isImported) continue;
              await uploadRecordToDriveInBackground(rec);
            }
          })();
        }
        if (records.length > 0) {
          const { playlistName } = appendTracksToOfflineTarget(records.map((r) => r.track));
          showToast(
            failed > 0
              ? `${records.length} música(s) restaurada(s) em "${playlistName}" (${failed} falhou).`
              : `${records.length} música(s) restaurada(s) do backup com capas e pastas!`
          );
        } else {
          showToast('Nenhum arquivo de áudio válido encontrado neste ZIP.');
        }
      } catch {
        showToast('Não foi possível ler o arquivo ZIP selecionado.');
      } finally {
        setImportingLocal(false);
        setImportProgress(null);
      }
    },
    [authUser, refreshOfflineList, appendTracksToOfflineTarget, showToast, uploadRecordToDriveInBackground]
  );

  const handleBatchDeleteOffline = useCallback(
    async (keys: string[]) => {
      if (keys.length === 0) return;
      const keySet = new Set(keys);
      let removed = 0;
      for (const k of keys) {
        try {
          await deleteOfflineTrack(k);
          removed++;
        } catch {}
      }
      if (authUser && removed > 0) {
        deleteCloudOfflineEntriesBatch(authUser.uid, keys).catch(() => {});
      }
      await refreshOfflineList(false);
      setPlaylists((prev) =>
        prev.map((pl) => {
          const filtered = pl.tracks.filter((t) => !keySet.has(trackKey(t)));
          if (filtered.length === pl.tracks.length) return pl;
          return { ...pl, tracks: filtered, updatedAt: new Date().toISOString() };
        })
      );
      setFavorites((prev) => prev.filter((t) => !keySet.has(trackKey(t))));
      setPlayQueue((prev) => prev.filter((t) => !keySet.has(trackKey(t))));
      showToast(`${removed} música(s) removida(s) do dispositivo.`);
    },
    [authUser, refreshOfflineList, showToast]
  );

  const smartPlaylists = useMemo(
    () =>
      buildSmartPlaylists({
        offlineItems,
        playlists,
        favorites,
        playCounts,
      }),
    [offlineItems, playlists, favorites, playCounts]
  );

  const activeSmartPlaylist = useMemo(
    () =>
      activeSmartId
        ? smartPlaylists.find((sp) => sp.id === activeSmartId) || null
        : null,
    [smartPlaylists, activeSmartId]
  );

  const filteredSmartTracks = useMemo(() => {
    if (!activeSmartPlaylist) return [];
    const base = smartQuery.trim()
      ? activeSmartPlaylist.tracks.filter((t) => matchesTrackSearch(t, smartQuery))
      : activeSmartPlaylist.tracks;
    return sortTracksByOption(base, smartSort, (t) => t);
  }, [activeSmartPlaylist, smartQuery, smartSort]);

  const handleSaveSmartAsPlaylist = useCallback(
    (name: string, description: string, list: MusicTrack[]) => {
      if (list.length === 0) return;
      const now = new Date().toISOString();
      const newPl: Playlist = {
        id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name,
        description,
        createdAt: now,
        updatedAt: now,
        tracks: list,
      };
      setPlaylists((prev) => [newPl, ...prev]);
      if (authUser) {
        saveCloudPlaylist(authUser.uid, newPl, false)
          .then(() => {
            knownCloudPlaylistIdsRef.current.add(newPl.id);
          })
          .catch(() => {});
      }
      setActivePlaylistId(newPl.id);
      setActiveSection('playlist');
      setActiveSmartId(null);
      showToast(`Playlist "${name}" salva com ${list.length} músicas!`);
    },
    [authUser, showToast]
  );

  const filteredRecentPlays = useMemo(() => {
    const base = recentQuery.trim()
      ? recentPlays.filter((e) => matchesTrackSearch(e.track, recentQuery))
      : recentPlays;
    return sortTracksByOption(base, recentSort, (e) => e.track, (e) => e.playedAt);
  }, [recentPlays, recentQuery, recentSort]);

  const handleClearRecentPlays = useCallback(() => {
    if (authUser && recentPlays.length > 0) {
      clearCloudRecentPlays(authUser.uid, recentPlays).catch(() => {});
    }
    clearRecentPlaysStorage();
    setRecentPlays([]);
    showToast('Histórico de reprodução limpo.');
  }, [authUser, recentPlays, showToast]);

  const handleUpdatePlaylistCover = useCallback(
    async (playlistId: string, file: File) => {
      try {
        const dataUrl = await resizeImageFileToDataUrl(file, 512);
        setPlaylists((prev) =>
          prev.map((pl) =>
            pl.id === playlistId
              ? { ...pl, coverDataUrl: dataUrl, updatedAt: new Date().toISOString() }
              : pl
          )
        );
        showToast('Capa da playlist atualizada!');
      } catch {
        showToast('Não foi possível carregar esta imagem.');
      }
    },
    [showToast]
  );

  const handleClearPlaylistCover = useCallback(
    (playlistId: string) => {
      setPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId
            ? { ...pl, coverDataUrl: null, updatedAt: new Date().toISOString() }
            : pl
        )
      );
      showToast('Capa voltou ao mosaico automático.');
    },
    [showToast]
  );

  const handleVoiceSearch = useCallback(
    (applyText: (val: string) => void) => {
      const win = window as unknown as {
        SpeechRecognition?: new () => {
          lang: string;
          interimResults: boolean;
          maxAlternatives: number;
          onstart: (() => void) | null;
          onend: (() => void) | null;
          onerror: (() => void) | null;
          onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
          start: () => void;
        };
        webkitSpeechRecognition?: new () => {
          lang: string;
          interimResults: boolean;
          maxAlternatives: number;
          onstart: (() => void) | null;
          onend: (() => void) | null;
          onerror: (() => void) | null;
          onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
          start: () => void;
        };
      };
      const Recognition = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (!Recognition) {
        showToast('Busca por voz não está disponível neste navegador.');
        return;
      }
      try {
        const rec = new Recognition();
        rec.lang = 'pt-BR';
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        rec.onstart = () => setVoiceListening(true);
        rec.onend = () => setVoiceListening(false);
        rec.onerror = () => {
          setVoiceListening(false);
          showToast('Não foi possível ouvir sua voz. Verifique a permissão do microfone.');
        };
        rec.onresult = (event) => {
          const transcript = event.results?.[0]?.[0]?.transcript?.trim() || '';
          if (transcript) {
            applyText(transcript);
            if (activeSection === 'youtube') {
              runYouTubeSearch(transcript);
            } else if (!['offline', 'favoritos', 'playlist', 'smart', 'recentes', 'historico'].includes(activeSection)) {
              setCommittedQuery(transcript);
            }
          }
        };
        rec.start();
      } catch {
        setVoiceListening(false);
        showToast('Não foi possível iniciar o microfone.');
      }
    },
    [activeSection, runYouTubeSearch, showToast]
  );

  const handleImportLocalFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;
      setImportingLocal(true);
      const importedTracks: MusicTrack[] = [];
      let failed = 0;
      for (let i = 0; i < list.length; i++) {
        const file = list[i];
        setImportProgress({ current: i + 1, total: list.length, currentName: file.name });
        try {
          const record = await importLocalAudioFile(file);
          importedTracks.push(record.track);
          if (authUser) {
            upsertCloudOfflineEntry(authUser.uid, record.track, record.sizeBytes, true).catch((err) => {
              setSyncError(getFriendlyCloudError(err));
              setSyncStatus('error');
            });
          }
          if (getCachedDriveToken()) {
            void uploadRecordToDriveInBackground(record);
          }
        } catch {
          failed += 1;
        }
      }
      await refreshOfflineList(false);
      setImportingLocal(false);
      setImportProgress(null);
      if (importedTracks.length > 0) {
        const { playlistName } = appendTracksToOfflineTarget(importedTracks);
        showToast(
          failed > 0
            ? `${importedTracks.length} música(s) enviada(s) para "${playlistName}" (${failed} ignorada(s)).`
            : `${importedTracks.length} música(s) adicionada(s) à playlist "${playlistName}" para tocar offline!`
        );
      } else {
        showToast('Nenhum arquivo de áudio válido selecionado.');
      }
    },
    [authUser, refreshOfflineList, appendTracksToOfflineTarget, showToast, uploadRecordToDriveInBackground]
  );

  const handleImportDetectedTracks = useCallback(
    async (detected: DetectedFolderTrack[], splitBySubfolder: boolean) => {
      if (detected.length === 0) return;
      setImportingLocal(true);
      const importedTracks: MusicTrack[] = [];
      const byFolder = new Map<string, MusicTrack[]>();
      let failed = 0;

      for (let i = 0; i < detected.length; i++) {
        const item = detected[i];
        setImportProgress({
          current: i + 1,
          total: detected.length,
          currentName: `${item.folderName} / ${item.title}`,
        });
        try {
          const record = await importLocalAudioFile(item.file, {
            title: item.title,
            artist: item.artist,
            album: item.folderName,
            genre: item.inferredGenre,
            coverBlob: item.coverFile || null,
          });
          importedTracks.push(record.track);
          if (authUser) {
            upsertCloudOfflineEntry(authUser.uid, record.track, record.sizeBytes, true).catch((err) => {
              setSyncError(getFriendlyCloudError(err));
              setSyncStatus('error');
            });
          }
          if (getCachedDriveToken()) {
            void uploadRecordToDriveInBackground(record);
          }
          const list = byFolder.get(item.folderName) || [];
          list.push(record.track);
          byFolder.set(item.folderName, list);
        } catch {
          failed += 1;
        }
      }

      await refreshOfflineList(false);
      setImportingLocal(false);
      setImportProgress(null);

      if (importedTracks.length === 0) {
        showToast('Não foi possível importar as músicas desta pasta.');
        return;
      }

      // Compute combined update once so Offline target AND optional subfolder playlists both persist cleanly
      const target = offlineUploadTarget;
      const nowIso = new Date().toISOString();
      let nextPlaylists = [...playlists];
      let mainTargetName = 'Offline';

      const findTargetIdx = (list: Playlist[]): number => {
        if (target === OFFLINE_TARGET_AUTO) {
          return list.findIndex((p) => p.name.trim().toLowerCase() === 'offline');
        }
        if (target === OFFLINE_TARGET_HIAM) {
          return list.findIndex((p) => p.name.trim().toLowerCase() === 'hiam 2027');
        }
        const byId = list.findIndex((p) => p.id === target);
        if (byId !== -1) return byId;
        return list.findIndex((p) => p.name.trim().toLowerCase() === 'offline');
      };

      // 1. Add all imported tracks to the chosen destination playlist
      const targetIdx = findTargetIdx(nextPlaylists);
      let resolvedTargetId: string;
      if (targetIdx !== -1) {
        const existing = nextPlaylists[targetIdx];
        mainTargetName = existing.name;
        resolvedTargetId = existing.id;
        const keys = new Set(existing.tracks.map(trackKey));
        const uniqueNew = importedTracks.filter((t) => !keys.has(trackKey(t)));
        if (uniqueNew.length > 0) {
          nextPlaylists[targetIdx] = {
            ...existing,
            tracks: [...existing.tracks, ...uniqueNew],
            updatedAt: nowIso,
          };
        }
      } else {
        const isHiam = target === OFFLINE_TARGET_HIAM;
        mainTargetName = isHiam ? 'Hiam 2027' : 'Offline';
        resolvedTargetId = `pl_${isHiam ? 'hiam2027' : 'offline'}_${Date.now()}`;
        const createdMain: Playlist = {
          id: resolvedTargetId,
          name: mainTargetName,
          description: isHiam
            ? 'Playlist criada para suas músicas offline e uploads'
            : 'Todas as suas músicas salvas e MP3s enviados para ouvir offline',
          createdAt: nowIso,
          updatedAt: nowIso,
          tracks: importedTracks,
        };
        nextPlaylists = [createdMain, ...nextPlaylists];
      }

      // 2. Optionally create/update one playlist per subfolder
      let subfoldersCreated = 0;
      if (splitBySubfolder && byFolder.size > 1) {
        for (const [folderName, folderTracks] of byFolder.entries()) {
          const cleanName = folderName.trim().slice(0, 80);
          if (!cleanName || cleanName === 'Importados') continue;
          const existingIdx = nextPlaylists.findIndex(
            (p) => p.name.trim().toLowerCase() === cleanName.toLowerCase()
          );
          if (existingIdx !== -1) {
            const existing = nextPlaylists[existingIdx];
            const keys = new Set(existing.tracks.map(trackKey));
            const uniqueNew = folderTracks.filter((t) => !keys.has(trackKey(t)));
            if (uniqueNew.length > 0) {
              nextPlaylists[existingIdx] = {
                ...existing,
                tracks: [...existing.tracks, ...uniqueNew],
                updatedAt: nowIso,
              };
            }
          } else {
            nextPlaylists.push({
              id: `pl_dir_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              name: cleanName,
              description: `Playlist criada automaticamente da pasta "${cleanName}"`,
              createdAt: nowIso,
              updatedAt: nowIso,
              tracks: folderTracks,
            });
            subfoldersCreated += 1;
          }
        }
      }

      setPlaylists(nextPlaylists);
      if (target === OFFLINE_TARGET_AUTO || target === OFFLINE_TARGET_HIAM) {
        handleUploadTargetChange(resolvedTargetId);
      }

      const failNote = failed > 0 ? ` (${failed} falha(s))` : '';
      if (splitBySubfolder && subfoldersCreated > 0) {
        showToast(
          `${importedTracks.length} música(s) importada(s) em "${mainTargetName}" e ${subfoldersCreated} playlist(s) criada(s) por subpasta${failNote}!`
        );
      } else {
        showToast(
          `${importedTracks.length} música(s) importada(s) da pasta para "${mainTargetName}"${failNote}!`
        );
      }
    },
    [
      authUser,
      offlineUploadTarget,
      playlists,
      refreshOfflineList,
      handleUploadTargetChange,
      showToast,
      uploadRecordToDriveInBackground,
    ]
  );

  const handleSyncAllOfflineToPlaylist = useCallback(() => {
    const allTracks = offlineItems.map((i) => i.track);
    if (allTracks.length === 0) return;
    const { playlistName, added } = appendTracksToOfflineTarget(allTracks);
    if (added > 0) {
      showToast(`${added} música(s) offline adicionada(s) à playlist "${playlistName}".`);
    } else {
      showToast(`Todas as músicas offline já estão na playlist "${playlistName}".`);
    }
  }, [offlineItems, appendTracksToOfflineTarget, showToast]);

  const handlePlayAllTracks = useCallback((queue: MusicTrack[]) => {
    if (queue.length === 0) return;
    setPlayQueue(queue);
    setCurrentTrack(queue[0]);
    setIsPlaying(true);
    setExpandPlayerTick((n) => n + 1);
  }, []);

  const handleDownloadSingle = useCallback(
    async (track: MusicTrack) => {
      const key = trackKey(track);
      setDownloadingKeys((prev) => new Set(prev).add(key));
      showToast(
        track.source === 'local'
          ? `Exportando "${track.title}"...`
          : `Preparando "${track.title}" em MP3 com capa embutida...`
      );
      try {
        let blob: Blob;
        if (track.source === 'local') {
          const rec = await getOfflineTrackRecord(key);
          if (!rec) throw new Error('Arquivo local não encontrado.');
          blob = rec.audioBlob;
        } else {
          const res = await fetch(triggerSingleDownloadUrl(track));
          if (!res.ok) throw new Error('Falha no download desta faixa.');
          blob = await res.blob();
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const safeName = `${track.artist} - ${track.title}`.replace(/[/\\<>:"|?*]/g, ' ').trim();
        a.download = `${safeName}.mp3`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        recordDownload(track, 'MP3');
        showToast(`Download concluído: ${safeName}.mp3`);
      } catch {
        showToast(`Não foi possível baixar "${track.title}".`);
      } finally {
        setDownloadingKeys((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
    },
    [showToast, recordDownload]
  );

  const openBatchDownload = useCallback(
    (items: MusicTrack[], defaultName: string) => {
      if (items.length === 0) return;
      const downloadable = items.filter((t) => t.source === 'audius' || t.source === 'archive');
      const skippedCount = items.length - downloadable.length;
      if (downloadable.length === 0) {
        showToast('Selecione faixas do catálogo aberto (Audius/Archive) para baixar em pacote ZIP.');
        return;
      }
      if (skippedCount > 0) {
        showToast(`${skippedCount} faixa(s) do YouTube/local ignorada(s) no ZIP. Baixando ${downloadable.length} MP3.`);
      }
      setDownloadModal({ open: true, defaultName, tracks: downloadable });
    },
    [showToast]
  );

  // Playlist CRUD (with cloud sync when logged in)
  const handleCreatePlaylist = useCallback(
    (name: string, description: string, initialTracks: MusicTrack[]) => {
      const now = new Date().toISOString();
      const newPl: Playlist = {
        id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name,
        description,
        createdAt: now,
        updatedAt: now,
        tracks: initialTracks,
      };
      setPlaylists((prev) => [newPl, ...prev]);
      if (authUser) {
        saveCloudPlaylist(authUser.uid, newPl, false)
          .then(() => {
            knownCloudPlaylistIdsRef.current.add(newPl.id);
          })
          .catch(() => {});
      }
      showToast(
        initialTracks.length > 0
          ? `Playlist "${name}" criada com ${initialTracks.length} faixa(s).`
          : `Playlist "${name}" criada.`
      );
      if (initialTracks.length === 0) {
        setActivePlaylistId(newPl.id);
        setActiveSection('playlist');
      }
    },
    [authUser, showToast]
  );

  const handleImportPlaylistJson = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const imported = parseImportedPlaylistJson(text);
        if (!imported) {
          showToast('Arquivo JSON inválido ou incompatível.');
          return;
        }
        setPlaylists((prev) => [imported, ...prev]);
        if (authUser) {
          saveCloudPlaylist(authUser.uid, imported, false)
            .then(() => {
              knownCloudPlaylistIdsRef.current.add(imported.id);
            })
            .catch(() => {});
        }
        setActivePlaylistId(imported.id);
        setActiveSection('playlist');
        showToast(`Playlist "${imported.name}" importada (${imported.tracks.length} faixas).`);
      } catch {
        showToast('Erro ao ler o arquivo JSON.');
      }
    },
    [authUser, showToast]
  );

  const handleAddToPlaylist = useCallback(
    (playlistId: string, incoming: MusicTrack[]) => {
      let addedCount = 0;
      let plName = '';
      let updatedPl: Playlist | null = null;
      setPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          plName = pl.name;
          const existingKeys = new Set(pl.tracks.map(trackKey));
          const uniqueIncoming = incoming.filter((t) => !existingKeys.has(trackKey(t)));
          addedCount = uniqueIncoming.length;
          updatedPl = {
            ...pl,
            updatedAt: new Date().toISOString(),
            tracks: [...pl.tracks, ...uniqueIncoming],
          };
          return updatedPl;
        })
      );
      if (updatedPl && authUser && addedCount > 0) {
        const target = updatedPl as Playlist;
        const existsInCloud = knownCloudPlaylistIdsRef.current.has(target.id);
        saveCloudPlaylist(authUser.uid, target, existsInCloud)
          .then(() => {
            knownCloudPlaylistIdsRef.current.add(target.id);
          })
          .catch(() => {});
      }
      if (addedCount > 0) {
        showToast(`${addedCount} música(s) adicionada(s) em "${plName}".`);
      } else {
        showToast('Essas músicas já estão na playlist selecionada.');
      }
    },
    [authUser, showToast]
  );

  const handleRemoveTrackFromPlaylist = useCallback(
    (playlistId: string, keyToRemove: string) => {
      let updatedPl: Playlist | null = null;
      setPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          updatedPl = {
            ...pl,
            updatedAt: new Date().toISOString(),
            tracks: pl.tracks.filter((t) => trackKey(t) !== keyToRemove),
          };
          return updatedPl;
        })
      );
      if (updatedPl && authUser) {
        const target = updatedPl as Playlist;
        const existsInCloud = knownCloudPlaylistIdsRef.current.has(target.id);
        saveCloudPlaylist(authUser.uid, target, existsInCloud).catch(() => {});
      }
    },
    [authUser]
  );

  const handleMovePlaylistTrack = useCallback(
    (playlistId: string, idx: number, dir: -1 | 1) => {
      let updatedPl: Playlist | null = null;
      setPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          const target = idx + dir;
          if (target < 0 || target >= pl.tracks.length) return pl;
          const copy = [...pl.tracks];
          const [moved] = copy.splice(idx, 1);
          copy.splice(target, 0, moved);
          updatedPl = { ...pl, updatedAt: new Date().toISOString(), tracks: copy };
          return updatedPl;
        })
      );
      if (updatedPl && authUser) {
        const target = updatedPl as Playlist;
        const existsInCloud = knownCloudPlaylistIdsRef.current.has(target.id);
        saveCloudPlaylist(authUser.uid, target, existsInCloud).catch(() => {});
      }
    },
    [authUser]
  );

  const handleDeletePlaylist = useCallback(
    (playlistId: string) => {
      const target = playlists.find((p) => p.id === playlistId);
      setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
      knownCloudPlaylistIdsRef.current.delete(playlistId);
      if (authUser) deleteCloudPlaylist(authUser.uid, playlistId).catch(() => {});
      if (activePlaylistId === playlistId) {
        setActivePlaylistId(null);
        setActiveSection('catalogo');
      }
      if (target) showToast(`Playlist "${target.name}" excluída.`);
    },
    [playlists, activePlaylistId, authUser, showToast]
  );

  const handleRenamePlaylist = useCallback(
    (playlistId: string, nextName: string) => {
      const clean = nextName.trim();
      if (!clean) return;
      let updatedPl: Playlist | null = null;
      setPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          updatedPl = { ...pl, name: clean, updatedAt: new Date().toISOString() };
          return updatedPl;
        })
      );
      if (updatedPl && authUser) {
        const target = updatedPl as Playlist;
        const existsInCloud = knownCloudPlaylistIdsRef.current.has(target.id);
        saveCloudPlaylist(authUser.uid, target, existsInCloud).catch(() => {});
      }
      setEditingPlaylistName(false);
    },
    [authUser]
  );

  const clearAllFilters = () => {
    setSearchInput('');
    setCommittedQuery('');
    setSelectedGenre('all');
    setSelectedDecade('all');
    setSelectedYear('all');
    setSelectedArtist('all');
    setSelectedSource('all');
    setSelectedDuration('all');
    setSortBy('relevance');
  };

  const hasActiveFilters =
    committedQuery.trim().length > 0 ||
    selectedGenre !== 'all' ||
    selectedDecade !== 'all' ||
    selectedYear !== 'all' ||
    selectedArtist !== 'all' ||
    selectedSource !== 'all' ||
    selectedDuration !== 'all';

  const allVisibleSelected =
    tracks.length > 0 && tracks.every((t) => selectedMap.has(trackKey(t)));

  return (
    <div className="min-h-[100dvh] bg-[#050505] text-[#FFFFFF]">
      <Sidebar
        activeSection={activeSection}
        activePlaylistId={activePlaylistId}
        activeSmartId={activeSmartId}
        smartPlaylists={smartPlaylists}
        playlists={playlists}
        favoritesCount={favorites.length}
        recentCount={recentPlays.length}
        historyCount={downloadHistory.length}
        offlineCount={offlineItems.length}
        offlineCloudExtraCount={pendingCloudCatalogItems.length + remoteOnlyLocalItems.length}
        accentTheme={accentTheme}
        onChangeAccentTheme={(id) => {
          setAccentTheme(id);
          applyAccentTheme(id);
        }}
        isOpenMobile={mobileMenuOpen}
        user={authUser}
        syncStatus={syncStatus}
        onManualSync={handleManualSync}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onNavigate={(sec) => {
          setActiveSection(sec);
          if (sec !== 'playlist') setActivePlaylistId(null);
          if (sec !== 'smart') setActiveSmartId(null);
        }}
        onSelectPlaylist={(id) => {
          setActivePlaylistId(id);
          setActiveSmartId(null);
          setActiveSection('playlist');
          setEditingPlaylistName(false);
        }}
        onSelectSmartPlaylist={(smartId) => {
          setActiveSmartId(smartId);
          setActivePlaylistId(null);
          setSmartQuery('');
          setActiveSection('smart');
        }}
        onOpenCreatePlaylist={() =>
          setPlaylistModal({ open: true, mode: 'create', pendingTracks: [] })
        }
        onImportPlaylistJson={handleImportPlaylistJson}
        onOpenMobile={() => setMobileMenuOpen(true)}
        onSignInGoogle={handleSignInGoogle}
        onSignOut={handleSignOut}
      />

      <div className="flex min-h-[100dvh] flex-col md:pl-[72px] lg:pl-64">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2.5 border-b border-white/[0.08] bg-[#050505]/92 px-3 pt-[env(safe-area-inset-top)] backdrop-blur-lg sm:px-5 md:px-6 lg:h-16 lg:gap-4 xl:px-8">
          <div className="flex flex-1 items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu"
              className="hidden sm:inline-flex md:hidden rounded-lg p-2 text-[#D1D5DB] hover:bg-white/[0.06] shrink-0"
            >
              <Menu className="h-5 w-5" />
            </button>

            {(() => {
              const headerSearchVal =
                activeSection === 'offline'
                  ? offlineQuery
                  : activeSection === 'favoritos'
                    ? favoritesQuery
                    : activeSection === 'playlist'
                      ? playlistQuery
                      : activeSection === 'smart'
                        ? smartQuery
                        : activeSection === 'recentes'
                          ? recentQuery
                          : activeSection === 'historico'
                            ? historyQuery
                            : searchInput;

              const setHeaderSearchVal = (val: string) => {
                if (activeSection === 'offline') setOfflineQuery(val);
                else if (activeSection === 'favoritos') setFavoritesQuery(val);
                else if (activeSection === 'playlist') setPlaylistQuery(val);
                else if (activeSection === 'smart') setSmartQuery(val);
                else if (activeSection === 'recentes') setRecentQuery(val);
                else if (activeSection === 'historico') setHistoryQuery(val);
                else setSearchInput(val);
              };

              const headerPlaceholder =
                activeSection === 'offline'
                  ? 'Pesquisar nas músicas offline...'
                  : activeSection === 'favoritos'
                    ? 'Pesquisar nos favoritos...'
                    : activeSection === 'playlist'
                      ? 'Pesquisar nesta playlist...'
                      : activeSection === 'smart'
                        ? 'Pesquisar nesta lista inteligente...'
                        : activeSection === 'recentes'
                          ? 'Pesquisar nas ouvidas recentemente...'
                          : activeSection === 'historico'
                            ? 'Pesquisar nos downloads...'
                            : activeSection === 'youtube'
                              ? 'Buscar músicas originais no YouTube...'
                              : 'Buscar músicas originais, artistas... (/)';

              return (
                <div className="relative flex-1 max-w-md">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={headerSearchVal}
                    onChange={(e) => setHeaderSearchVal(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && activeSection === 'youtube') {
                        e.preventDefault();
                        runYouTubeSearch(searchInput);
                      }
                    }}
                    placeholder={headerPlaceholder}
                    aria-label={headerPlaceholder}
                    className="w-full rounded-xl border border-white/[0.08] bg-[#11141C] py-2 pr-16 pl-9 text-[15px] text-[#FFFFFF] placeholder-[#6B7280] transition-colors focus:border-[#3B82F6] focus:outline-none sm:rounded-lg sm:pl-10 sm:text-sm"
                  />
                  <div className="absolute top-1/2 right-2 -translate-y-1/2 flex items-center gap-0.5">
                    {headerSearchVal && (
                      <button
                        type="button"
                        onClick={() => {
                          setHeaderSearchVal('');
                          if (!['offline', 'favoritos', 'playlist', 'smart', 'recentes', 'historico'].includes(activeSection)) {
                            setCommittedQuery('');
                          }
                        }}
                        aria-label="Limpar busca"
                        className="rounded p-1 text-[#6B7280] hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleVoiceSearch(setHeaderSearchVal)}
                      title={voiceListening ? 'Ouvindo...' : 'Buscar por voz'}
                      aria-label="Buscar por voz"
                      className={`rounded p-1 transition-colors ${
                        voiceListening
                          ? 'animate-pulse bg-red-500/20 text-red-400'
                          : 'text-[#9CA3AF] hover:bg-white/[0.08] hover:text-[#60A5FA]'
                      }`}
                    >
                      {voiceListening ? (
                        <MicOff className="h-3.5 w-3.5" />
                      ) : (
                        <Mic className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="hidden sm:flex">
              <PWAInstallButton variant="header" />
            </div>

            {authUser ? (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                title={`Conta: ${authUser.email || 'Conectado'}`}
                aria-label="Conta conectada"
                className="relative flex h-9 w-9 items-center justify-center rounded-full border border-white/[0.12] bg-[#11141C] transition-colors hover:border-[#3B82F6]/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/70 lg:hidden"
              >
                {authUser.photoURL ? (
                  <img
                    src={authUser.photoURL}
                    alt=""
                    className="h-full w-full rounded-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="text-xs font-bold text-[#60A5FA]">
                    {(authUser.email || 'U').charAt(0).toUpperCase()}
                  </span>
                )}
                <span
                  className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[#050505] ${
                    syncStatus === 'synced'
                      ? 'bg-emerald-400'
                      : syncStatus === 'syncing'
                        ? 'animate-pulse bg-[#60A5FA]'
                        : syncStatus === 'error'
                          ? 'bg-red-400'
                          : 'bg-amber-400'
                  }`}
                />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignInGoogle}
                disabled={signingIn}
                title="Entrar com Google para sincronizar músicas offline"
                className="flex h-9 items-center gap-1.5 rounded-lg border border-[#3B82F6]/45 bg-[#2563EB]/12 px-2.5 text-xs font-semibold text-[#60A5FA] transition-colors hover:bg-[#2563EB]/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/70 disabled:opacity-60 whitespace-nowrap shrink-0 sm:px-3"
              >
                {signingIn ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                ) : (
                  <LogIn className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>{signingIn ? 'Entrando...' : 'Entrar'}</span>
              </button>
            )}

            {selectedTracks.length > 0 ? (
              <button
                type="button"
                onClick={() =>
                  openBatchDownload(selectedTracks, `Selecao_${selectedTracks.length}_faixas`)
                }
                className="flex h-9 items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/70 whitespace-nowrap shrink-0 sm:px-3.5"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                <span>({selectedTracks.length})</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setPlaylistModal({ open: true, mode: 'create', pendingTracks: [] })
                }
                aria-label="Nova Playlist"
                className="flex h-9 w-9 items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/70 whitespace-nowrap shrink-0 sm:w-auto sm:px-3.5"
              >
                <Plus className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">Nova Playlist</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main
          className={`flex-1 px-3 py-4 sm:px-5 sm:py-5 md:px-6 md:py-6 xl:px-8 ${
            currentTrack
              ? 'pb-[calc(152px+env(safe-area-inset-bottom))] md:pb-28 lg:pb-32'
              : selectedTracks.length > 0
                ? 'pb-[calc(140px+env(safe-area-inset-bottom))] md:pb-24'
                : 'pb-[calc(88px+env(safe-area-inset-bottom))] md:pb-12'
          }`}
        >
          <div className="mx-auto max-w-[1440px] space-y-5 sm:space-y-6">
            {/* YOUTUBE SEARCH VIEW */}
            {activeSection === 'youtube' && (
              <section className="space-y-6">
                <div className="flex flex-col gap-3.5 rounded-2xl border border-white/[0.08] bg-[#11141C] p-4 sm:gap-4 sm:p-6">
                  <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <h1 className="flex items-center gap-2 font-display text-xl font-bold text-[#FFFFFF] sm:gap-2.5 sm:text-3xl">
                        <Youtube className="h-5 w-5 shrink-0 text-[#60A5FA] sm:h-7 sm:w-7" />
                        Buscar no YouTube
                      </h1>
                      <p className="mt-1 text-xs leading-relaxed text-[#9CA3AF]">
                        Ouça músicas originais completas com controle de tempo, avançar/atrasar 10s, pausa/play e pular faixa. Para baixar em MP3 ou ouvir com a tela do celular apagada (segundo plano), use o botão <span className="text-[#60A5FA] font-medium">Buscar MP3</span> no player para localizar versões abertas equivalentes no catálogo.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setYtExportModal({
                          open: true,
                          defaultName: 'Hiam 2027',
                          sourceLabel:
                            ytResults.length > 0
                              ? 'Envie os vídeos desta busca ou cole uma lista personalizada'
                              : 'Cole uma lista de músicas ou links para criar sua playlist',
                          tracks: ytResults,
                          initialTab: ytResults.length > 0 ? 'tracks' : 'paste',
                        })
                      }
                      className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#3B82F6]/40 bg-[#2563EB]/12 px-4 py-2 text-xs font-semibold text-[#60A5FA] hover:bg-[#2563EB]/20 whitespace-nowrap shrink-0 sm:w-auto"
                    >
                      <Youtube className="h-4 w-4" />
                      Salvar em playlist no YouTube
                    </button>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      runYouTubeSearch(ytQuery);
                    }}
                    className="flex flex-col gap-2.5 sm:flex-row"
                  >
                    <input
                      type="search"
                      value={ytQuery}
                      onChange={(e) => setYtQuery(e.target.value)}
                      placeholder="Digite artista ou música (ex: Legião Urbana, Djavan, Coldplay...)"
                      className="flex-1 rounded-lg border border-white/[0.1] bg-[#050505] px-3.5 py-2.5 text-[15px] text-[#FFFFFF] placeholder-[#6B7280] focus:border-[#3B82F6] focus:outline-none sm:px-4 sm:text-sm"
                    />
                    <button
                      type="submit"
                      disabled={ytLoading || !ytQuery.trim()}
                      className="flex items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {ytLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                      Buscar
                    </button>
                  </form>

                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap sm:overflow-visible">
                    {[
                      'Dadá Boladão oficial',
                      'Djavan oficial',
                      'Legião Urbana oficial',
                      'Tim Maia oficial',
                      'Chico Buarque oficial',
                      'Coldplay official',
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => runYouTubeSearch(preset)}
                        className="rounded-md border border-white/[0.08] bg-[#050505] px-2.5 py-1 text-xs text-[#D1D5DB] transition-colors hover:border-[#3B82F6]/50 hover:text-[#60A5FA]"
                      >
                        {preset.replace(/\s+(oficial|official)$/i, '')}
                      </button>
                    ))}
                  </div>

                  {/* Legal download options directory */}
                  <div className="border-t border-white/[0.06] pt-3.5 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-[11px] text-[#9CA3AF]">
                      Onde baixar oficialmente ou encontrar MP3 direto do artista:
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={`https://bandcamp.com/search?q=${encodeURIComponent(
                          (ytQuery || 'brasil').replace(/\s+(oficial|official)$/i, '').trim()
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-[#050505] px-2.5 py-1 text-[11px] font-medium text-[#D1D5DB] hover:border-[#3B82F6]/50 hover:text-[#60A5FA]"
                      >
                        Bandcamp
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      <a
                        href={`https://www.jamendo.com/search?qs=q%3D${encodeURIComponent(
                          (ytQuery || 'brasil').replace(/\s+(oficial|official)$/i, '').trim()
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-[#050505] px-2.5 py-1 text-[11px] font-medium text-[#D1D5DB] hover:border-[#3B82F6]/50 hover:text-[#60A5FA]"
                      >
                        Jamendo (MP3)
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      <a
                        href="https://studio.youtube.com/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-[#050505] px-2.5 py-1 text-[11px] font-medium text-[#D1D5DB] hover:border-[#3B82F6]/50 hover:text-[#60A5FA]"
                      >
                        YouTube Audio Library
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      <a
                        href={`https://music.youtube.com/search?q=${encodeURIComponent(
                          (ytQuery || '').replace(/\s+(oficial|official)$/i, '').trim()
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-[#050505] px-2.5 py-1 text-[11px] font-medium text-[#D1D5DB] hover:border-[#3B82F6]/50 hover:text-[#60A5FA]"
                      >
                        YouTube Music (offline)
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                </div>

                {ytLoading && (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 2xl:gap-5">
                    {Array.from({ length: 10 }).map((_, i) => (
                      <div
                        key={i}
                        className="animate-pulse rounded-xl border border-white/[0.06] bg-[#11141C] overflow-hidden"
                      >
                        <div className="aspect-square bg-white/[0.05]" />
                        <div className="p-3.5 space-y-2">
                          <div className="h-3.5 w-3/4 rounded bg-white/[0.07]" />
                          <div className="h-3 w-1/2 rounded bg-white/[0.05]" />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {!ytLoading && ytNeedsAuth && !ytError && (
                  <div className="rounded-xl border border-white/[0.12] bg-[#0B0D12] px-6 py-10 text-center space-y-3">
                    <p className="text-sm font-semibold text-white">
                      {authUser
                        ? 'Reative sua sessão Google para buscar no YouTube'
                        : 'Conecte sua conta Google para liberar YouTube e Google Drive'}
                    </p>
                    <p className="mx-auto max-w-md text-xs text-[#9CA3AF]">
                      {authUser
                        ? `Sua conta (${authUser.email}) continua conectada. Clique abaixo para renovar YouTube e Google Drive em 1 clique com o mesmo e-mail — ou cole qualquer link/ID de vídeo na barra acima.`
                        : 'Ao entrar com Google uma única vez, o mesmo e-mail já conecta o site, a busca no YouTube e a sincronização do Google Drive.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => handleConnectYouTubeSearch(false)}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                    >
                      <Youtube className="h-4 w-4" />
                      {authUser ? 'Reativar YouTube e Drive' : 'Entrar com Google'}
                    </button>
                  </div>
                )}

                {!ytLoading && ytError && (
                  <div className="rounded-xl border border-red-500/25 bg-red-500/10 px-6 py-8 text-center space-y-3">
                    <p className="mx-auto max-w-lg text-sm font-medium text-red-200">{ytError}</p>
                    {ytUnauthorizedDomain && (
                      <div className="mx-auto flex max-w-sm items-center justify-between gap-2 rounded-xl border border-white/[0.12] bg-[#050505] px-3 py-2">
                        <span className="truncate font-mono text-xs text-[#60A5FA]">
                          {ytUnauthorizedDomain}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard
                              ?.writeText(ytUnauthorizedDomain)
                              .then(() => {
                                setCopiedDomain(true);
                                setTimeout(() => setCopiedDomain(false), 2000);
                              })
                              .catch(() => {});
                          }}
                          className="flex shrink-0 items-center gap-1 rounded-md bg-white/[0.1] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#2563EB]"
                        >
                          {copiedDomain ? (
                            <>
                              <Check className="h-3 w-3" />
                              Copiado
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copiar domínio
                            </>
                          )}
                        </button>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          ytNeedsAuth
                            ? handleConnectYouTubeSearch(
                                Boolean(ytError && /expirada|não concedida/i.test(ytError))
                              )
                            : runYouTubeSearch(ytQuery || 'Djavan oficial')
                        }
                        className="rounded-lg bg-white/[0.1] px-4 py-2 text-xs font-medium text-white hover:bg-white/[0.18]"
                      >
                        Tentar novamente
                      </button>
                    </div>
                  </div>
                )}

                {!ytLoading && !ytError && !ytNeedsAuth && ytResults.length === 0 && (
                  <div className="rounded-xl border border-dashed border-white/[0.12] px-6 py-14 text-center">
                    <p className="text-sm text-[#9CA3AF]">
                      Nenhum resultado original encontrado. Tente outro nome de artista ou música.
                    </p>
                  </div>
                )}

                {!ytLoading && !ytError && ytResults.length > 0 && (
                  <div className="space-y-4">
                    <ListFilterSortBar
                      query={ytFilterQuery}
                      onQueryChange={setYtFilterQuery}
                      sortBy={ytSort}
                      onSortChange={setYtSort}
                      placeholder="Filtrar resultados do YouTube por título, artista ou gênero..."
                      totalCount={ytResults.length}
                      visibleCount={filteredYtResults.length}
                      includeDefaultOption
                      defaultLabel="Relevância"
                    />
                    {filteredYtResults.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-white/[0.12] px-6 py-10 text-center">
                        <p className="text-sm text-[#9CA3AF]">
                          Nenhum vídeo encontrado para &ldquo;{ytFilterQuery}&rdquo;.
                        </p>
                      </div>
                    ) : (
                      <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 2xl:gap-5">
                        {filteredYtResults.map((track) => (
                          <TrackCard
                            key={trackKey(track)}
                            track={track}
                            selected={selectedMap.has(trackKey(track))}
                            isFavorite={favoriteKeys.has(trackKey(track))}
                            wasDownloaded={false}
                            isCurrent={currentTrack ? trackKey(currentTrack) === trackKey(track) : false}
                            isPlaying={isPlaying}
                            isDownloading={false}
                            onToggleSelect={toggleSelectTrack}
                            onToggleFavorite={toggleFavorite}
                            onPlayToggle={(t) => handlePlayToggle(t, filteredYtResults)}
                            onAddToPlaylist={(t) =>
                              setPlaylistModal({ open: true, mode: 'add', pendingTracks: [t] })
                            }
                            onOpenDetails={() => {}}
                            onDownloadSingle={() => {}}
                            onFindMp3={handleFindArtistMp3FromYoutube}
                          />
                        ))}
                      </section>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* FAVORITES VIEW */}
            {activeSection === 'favoritos' && (
              <section className="space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-[#FFFFFF] sm:text-3xl">
                      Músicas Favoritas
                    </h1>
                    <p className="mt-1 text-xs text-[#9CA3AF]">
                      <span className="font-mono tabular-nums">{favorites.length}</span> música(s) original(is) curtida(s)
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {favorites.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handlePlayAllTracks(favorites)}
                        className="flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] whitespace-nowrap shrink-0"
                      >
                        <Play className="h-4 w-4 fill-current" />
                        Tocar tudo
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setYtExportModal({
                          open: true,
                          defaultName: 'Hiam 2027',
                          sourceLabel:
                            favorites.length > 0
                              ? `Enviando ${favorites.length} favorito(s) para o seu YouTube`
                              : 'Cole uma lista de músicas para criar a playlist Hiam 2027',
                          tracks: favorites,
                          initialTab: favorites.length > 0 ? 'tracks' : 'paste',
                        })
                      }
                      className="flex items-center gap-2 rounded-lg border border-white/[0.14] bg-[#11141C] px-3.5 py-2 text-xs font-medium text-[#FFFFFF] hover:border-[#3B82F6]/50 hover:text-[#60A5FA] whitespace-nowrap shrink-0"
                    >
                      <Youtube className="h-4 w-4 text-red-400" />
                      Enviar p/ YouTube
                    </button>
                    {favorites.length > 0 && (
                      <button
                        type="button"
                        onClick={() => openBatchDownload(favorites, 'Meus_Favoritos')}
                        className="flex items-center gap-2 rounded-lg border border-white/[0.14] bg-[#11141C] px-3.5 py-2 text-xs font-medium text-[#FFFFFF] hover:border-[#3B82F6]/50 hover:text-[#60A5FA] whitespace-nowrap shrink-0"
                      >
                        <Download className="h-4 w-4" />
                        Baixar ZIP
                      </button>
                    )}
                  </div>
                </div>

                {favorites.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/[0.12] px-6 py-16 text-center space-y-3">
                    <Heart className="mx-auto h-9 w-9 text-[#6B7280]" strokeWidth={1.5} />
                    <h2 className="font-display text-lg font-semibold text-[#FFFFFF]">
                      Nenhum favorito ainda
                    </h2>
                    <p className="text-sm text-[#9CA3AF]">
                      Clique no coração em qualquer música do catálogo para salvá-la aqui.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <ListFilterSortBar
                      query={favoritesQuery}
                      onQueryChange={setFavoritesQuery}
                      sortBy={favoritesSort}
                      onSortChange={setFavoritesSort}
                      placeholder="Pesquisar nos favoritos por título, artista ou gênero..."
                      totalCount={favorites.length}
                      visibleCount={filteredFavorites.length}
                      includeDefaultOption
                      defaultLabel="Ordem salva"
                    />
                    {filteredFavorites.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-white/[0.12] px-6 py-10 text-center">
                        <p className="text-sm text-[#9CA3AF]">
                          Nenhuma música favorita encontrada para &ldquo;{favoritesQuery}&rdquo;.
                        </p>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-white/[0.08] bg-[#11141C] divide-y divide-white/[0.05]">
                        {filteredFavorites.map((track) => (
                          <TrackRow
                            key={trackKey(track)}
                            track={track}
                            selected={selectedMap.has(trackKey(track))}
                            isFavorite={true}
                            wasDownloaded={downloadedKeys.has(trackKey(track))}
                            isCurrent={currentTrack ? trackKey(currentTrack) === trackKey(track) : false}
                            isPlaying={isPlaying}
                            isDownloading={downloadingKeys.has(trackKey(track))}
                            onToggleSelect={toggleSelectTrack}
                            onToggleFavorite={toggleFavorite}
                            onPlayToggle={(t) => handlePlayToggle(t, filteredFavorites)}
                            onAddToPlaylist={(t) =>
                              setPlaylistModal({ open: true, mode: 'add', pendingTracks: [t] })
                            }
                            onOpenDetails={(t) => setDetailTrack(t)}
                            onDownloadSingle={handleDownloadSingle}
                            isSavedOffline={offlineKeys.has(trackKey(track))}
                            isSavingOffline={savingOfflineKeys.has(trackKey(track))}
                            onToggleOffline={handleToggleOffline}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* OFFLINE & LOCAL MP3s VIEW */}
            {activeSection === 'offline' && (
              <OfflineLibrarySection
                items={offlineItems}
                playlists={playlists}
                uploadTarget={offlineUploadTarget}
                currentTrack={currentTrack}
                isPlaying={isPlaying}
                favoriteKeys={favoriteKeys}
                importing={importingLocal}
                importProgress={importProgress}
                storageStatus={storageStatus}
                onRequestPersistStorage={handleRequestPersistStorage}
                onUploadTargetChange={handleUploadTargetChange}
                onImportFiles={handleImportLocalFiles}
                onImportDetectedTracks={handleImportDetectedTracks}
                onSyncAllToPlaylist={handleSyncAllOfflineToPlaylist}
                onPlayToggle={handlePlayToggle}
                onPlayAll={handlePlayAllTracks}
                onToggleFavorite={toggleFavorite}
                onAddToPlaylist={(t) =>
                  setPlaylistModal({ open: true, mode: 'add', pendingTracks: [t] })
                }
                onAddMultipleToPlaylist={(list) =>
                  setPlaylistModal({ open: true, mode: 'add', pendingTracks: list })
                }
                onBatchUpdateMeta={handleBatchUpdateOfflineMeta}
                onBatchExportZip={handleBatchExportOfflineZip}
                onBatchDeleteOffline={handleBatchDeleteOffline}
                onOpenDetails={(t) => setDetailTrack(t)}
                onRemoveOffline={handleRemoveOffline}
                onCleanNames={handleCleanOfflineNames}
                onRemoveDuplicates={handleRemoveOfflineDuplicates}
                cleaningNames={cleaningNames}
                searchQuery={offlineQuery}
                onSearchQueryChange={setOfflineQuery}
                isSignedIn={Boolean(authUser)}
                userEmail={authUser?.email ?? null}
                syncError={syncError}
                onSignInGoogle={handleSignInGoogle}
                offlineSyncState={offlineSyncState}
                pendingCloudCount={pendingCloudCatalogItems.length}
                onDownloadPendingCloud={handleDownloadPendingCloud}
                onRefreshCloudSync={handleRefreshCloudOffline}
                onExportAllBackupZip={handleExportAllOfflineBackupZip}
                onImportBackupZip={handleImportOfflineBackupZip}
                remoteOnlyLocalItems={remoteOnlyLocalItems}
                driveConnected={driveConnected}
                driveConnecting={driveConnecting}
                driveError={driveError}
                driveItemCount={driveItems.length}
                drivePendingUploadCount={drivePendingUploadItems.length}
                drivePendingDownloadCount={drivePendingDownloadItems.length}
                driveAvailableKeys={driveAvailableKeys}
                driveBusyKey={driveBusyKey}
                driveSyncState={driveSyncState}
                onConnectDrive={handleConnectDrive}
                onDisconnectDrive={handleDisconnectDrive}
                onRefreshDrive={handleRefreshDrive}
                onUploadAllToDrive={handleUploadAllToDrive}
                onDownloadAllFromDrive={() => void handleDownloadAllFromDrive()}
                onStopDriveSync={handleStopDriveSync}
                onPlayOrDownloadDriveTrack={handlePlayOrDownloadDriveTrack}
                onDeleteAllDriveFiles={handleDeleteAllDriveFiles}
              />
            )}

            {/* RECENT PLAYS VIEW (Ouvidas recentemente) */}
            {activeSection === 'recentes' && (
              <section className="space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-[#FFFFFF] sm:text-3xl">
                      Ouvidas recentemente
                    </h1>
                    <p className="mt-1 text-xs text-[#9CA3AF]">
                      <span className="font-mono tabular-nums">{recentPlays.length}</span> música(s) tocada(s) por último{authUser ? ' · sincronizado na sua conta' : ' neste aparelho'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {filteredRecentPlays.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const list = filteredRecentPlays.map((e) => e.track);
                          const shuffled = [...list].sort(() => Math.random() - 0.5);
                          handlePlayToggle(shuffled[0], shuffled);
                        }}
                        className="flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                      >
                        <Shuffle className="h-3.5 w-3.5" />
                        Aleatório
                      </button>
                    )}
                    {recentPlays.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearRecentPlays}
                        className="flex items-center gap-1.5 rounded-lg border border-white/[0.12] px-3 py-2 text-xs font-medium text-[#D1D5DB] hover:bg-white/[0.06] hover:text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Limpar
                      </button>
                    )}
                  </div>
                </div>

                {recentPlays.length > 0 && (
                  <ListFilterSortBar
                    query={recentQuery}
                    onQueryChange={setRecentQuery}
                    sortBy={recentSort}
                    onSortChange={setRecentSort}
                    placeholder="Pesquisar nas músicas ouvidas recentemente..."
                    totalCount={recentPlays.length}
                    visibleCount={filteredRecentPlays.length}
                  />
                )}

                {recentPlays.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/[0.12] px-6 py-16 text-center space-y-2">
                    <Clock className="mx-auto h-9 w-9 text-[#6B7280]" strokeWidth={1.5} />
                    <h2 className="font-display text-lg font-semibold text-white">
                      Nenhuma música tocada ainda
                    </h2>
                    <p className="text-xs text-[#9CA3AF]">
                      Clique em qualquer faixa para ouvir — ela aparecerá automaticamente aqui.
                    </p>
                  </div>
                ) : filteredRecentPlays.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/[0.12] px-6 py-14 text-center text-sm text-[#9CA3AF]">
                    Nenhuma faixa recente encontrada para esta busca.
                  </div>
                ) : (
                  <div className="rounded-xl border border-white/[0.08] bg-[#11141C] divide-y divide-white/[0.05]">
                    {filteredRecentPlays.map((entry, idx) => (
                      <TrackRow
                        key={`${trackKey(entry.track)}_recent_${idx}`}
                        track={entry.track}
                        index={idx}
                        selected={selectedMap.has(trackKey(entry.track))}
                        isFavorite={favoriteKeys.has(trackKey(entry.track))}
                        wasDownloaded={downloadedKeys.has(trackKey(entry.track))}
                        isCurrent={currentTrack ? trackKey(currentTrack) === trackKey(entry.track) : false}
                        isPlaying={isPlaying}
                        isDownloading={downloadingKeys.has(trackKey(entry.track))}
                        onToggleSelect={toggleSelectTrack}
                        onToggleFavorite={toggleFavorite}
                        onPlayToggle={(t) =>
                          handlePlayToggle(
                            t,
                            filteredRecentPlays.map((e) => e.track)
                          )
                        }
                        onOpenDetails={(t) => setDetailTrack(t)}
                        onDownloadSingle={handleDownloadSingle}
                        isSavedOffline={offlineKeys.has(trackKey(entry.track))}
                        isSavingOffline={savingOfflineKeys.has(trackKey(entry.track))}
                        onToggleOffline={handleToggleOffline}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* DOWNLOAD HISTORY VIEW */}
            {activeSection === 'historico' && (
              <section className="space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-[#FFFFFF] sm:text-3xl">
                      Histórico de Downloads
                    </h1>
                    <p className="mt-1 text-xs text-[#9CA3AF]">
                      <span className="font-mono tabular-nums">{downloadHistory.length}</span> registro(s) recentes
                    </p>
                  </div>
                  {downloadHistory.length > 0 && !authUser && (
                    <button
                      type="button"
                      onClick={() => setDownloadHistory([])}
                      className="text-xs font-medium text-[#9CA3AF] hover:text-red-300"
                    >
                      Limpar histórico local
                    </button>
                  )}
                </div>

                {downloadHistory.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/[0.12] px-6 py-16 text-center space-y-3">
                    <History className="mx-auto h-9 w-9 text-[#6B7280]" strokeWidth={1.5} />
                    <h2 className="font-display text-lg font-semibold text-[#FFFFFF]">
                      Nenhum download registrado
                    </h2>
                    <p className="text-sm text-[#9CA3AF]">
                      Todas as músicas e lotes baixados aparecerão aqui para evitar duplicidades.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <ListFilterSortBar
                      query={historyQuery}
                      onQueryChange={setHistoryQuery}
                      sortBy={historySort}
                      onSortChange={setHistorySort}
                      placeholder="Pesquisar no histórico por título, artista ou gênero..."
                      totalCount={downloadHistory.length}
                      visibleCount={filteredHistory.length}
                    />
                    {filteredHistory.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-white/[0.12] px-6 py-10 text-center">
                        <p className="text-sm text-[#9CA3AF]">
                          Nenhum registro encontrado para &ldquo;{historyQuery}&rdquo;.
                        </p>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-white/[0.08] bg-[#11141C] divide-y divide-white/[0.05]">
                        {filteredHistory.map((item) => (
                          <div key={item.id} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
                            <div className="min-w-0">
                              <p className="truncate font-medium text-[#FFFFFF]">{item.title}</p>
                              <p className="truncate text-xs text-[#9CA3AF]">
                                {item.artist}
                                <span aria-hidden="true"> · </span>
                                {item.genre}
                              </p>
                            </div>
                            <div className="flex items-center gap-3 shrink-0 text-xs text-[#9CA3AF]">
                              <span className="font-mono text-[#60A5FA]">{item.format}</span>
                              <span className="hidden sm:inline font-mono tabular-nums">
                                {new Date(item.downloadedAt).toLocaleDateString('pt-BR')}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* PLAYLIST DETAIL VIEW */}
            {activeSection === 'playlist' && activePlaylist && (
              <section className="space-y-6">
                <div className="flex flex-col gap-4 rounded-2xl border border-white/[0.08] bg-[#11141C] p-4 sm:gap-5 sm:p-6 md:flex-row md:items-end md:justify-between">
                  <div className="flex items-start gap-3.5 sm:gap-5 min-w-0">
                    <div className="group relative shrink-0 space-y-1.5">
                      <PlaylistCover
                        tracks={activePlaylist.tracks}
                        customCoverDataUrl={activePlaylist.coverDataUrl}
                        alt={activePlaylist.name}
                        className="h-20 w-20 sm:h-28 sm:w-28"
                      />
                      <input
                        ref={playlistCoverInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            void handleUpdatePlaylistCover(activePlaylist.id, file);
                            e.target.value = '';
                          }
                        }}
                      />
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => playlistCoverInputRef.current?.click()}
                          title="Escolher capa da galeria"
                          className="flex items-center gap-1 rounded-md border border-white/[0.1] bg-[#050505] px-2 py-0.5 text-[10px] font-medium text-[#D1D5DB] hover:border-[#3B82F6]/50 hover:text-white"
                        >
                          <ImageIcon className="h-3 w-3 text-[#60A5FA]" />
                          Capa
                        </button>
                        {activePlaylist.coverDataUrl && (
                          <button
                            type="button"
                            onClick={() => handleClearPlaylistCover(activePlaylist.id)}
                            title="Voltar ao mosaico automático 2x2"
                            aria-label="Remover capa personalizada"
                            className="rounded-md border border-white/[0.1] bg-[#050505] p-0.5 text-[#9CA3AF] hover:text-white"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="text-xs font-medium text-[#60A5FA]">Playlist personalizada</p>
                      {editingPlaylistName ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleRenamePlaylist(activePlaylist.id, draftPlaylistName);
                          }}
                          className="flex flex-wrap items-center gap-2"
                        >
                          <input
                            type="text"
                            value={draftPlaylistName}
                            onChange={(e) => setDraftPlaylistName(e.target.value)}
                            autoFocus
                            className="w-full min-w-0 flex-1 rounded-md border border-[#3B82F6] bg-[#050505] px-2.5 py-1 font-display text-lg font-bold text-[#FFFFFF] focus:outline-none sm:text-2xl"
                          />
                          <button
                            type="submit"
                            className="rounded-md bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white shrink-0"
                          >
                            Salvar
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-center gap-2 min-w-0">
                          <h1 className="font-display text-xl font-bold text-[#FFFFFF] sm:text-3xl truncate">
                            {activePlaylist.name}
                          </h1>
                          <button
                            type="button"
                            onClick={() => {
                              setDraftPlaylistName(activePlaylist.name);
                              setEditingPlaylistName(true);
                            }}
                            title="Renomear playlist"
                            className="rounded-md p-1.5 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                      {activePlaylist.description && (
                        <p className="text-sm text-[#9CA3AF]">{activePlaylist.description}</p>
                      )}
                      <p className="text-xs text-[#9CA3AF]">
                        <span className="font-mono tabular-nums">{activePlaylist.tracks.length}</span>{' '}
                        {activePlaylist.tracks.length === 1 ? 'faixa' : 'faixas'}
                        <span aria-hidden="true"> · </span>
                        <span>{formatTotalDuration(activePlaylist.tracks)}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {activePlaylist.tracks.length > 0 && (() => {
                      const playlistKeys = new Set(activePlaylist.tracks.map(trackKey));
                      const isPlaylistActive =
                        Boolean(currentTrack) && playlistKeys.has(trackKey(currentTrack!));
                      return (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              if (isPlaylistActive) {
                                setIsPlaying((p) => !p);
                              } else {
                                handlePlayAllTracks(activePlaylist.tracks);
                              }
                            }}
                            className="flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] whitespace-nowrap shrink-0"
                          >
                            {isPlaylistActive && isPlaying ? (
                              <>
                                <Pause className="h-4 w-4 fill-current" />
                                Pausar
                              </>
                            ) : (
                              <>
                                <Play className="h-4 w-4 fill-current" />
                                Tocar playlist
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShuffle(true);
                              const randomIdx = Math.floor(Math.random() * activePlaylist.tracks.length);
                              setPlayQueue(activePlaylist.tracks);
                              setCurrentTrack(activePlaylist.tracks[randomIdx]);
                              setIsPlaying(true);
                              setExpandPlayerTick((n) => n + 1);
                            }}
                            title="Tocar playlist em ordem aleatória"
                            className="flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#0B0D12] px-3 py-2 text-xs font-medium text-[#FFFFFF] hover:border-[#3B82F6]/50 hover:text-[#60A5FA] whitespace-nowrap shrink-0"
                          >
                            <Shuffle className="h-3.5 w-3.5" />
                            Aleatório
                          </button>
                        </>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => exportPlaylistAsJson(activePlaylist)}
                      disabled={activePlaylist.tracks.length === 0}
                      title="Exportar backup JSON"
                      className="flex items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 py-2 text-xs font-medium text-[#D1D5DB] hover:bg-white/[0.06] disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      <FileJson className="h-3.5 w-3.5" />
                      JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => exportPlaylistAsM3u(activePlaylist)}
                      disabled={activePlaylist.tracks.length === 0}
                      title="Exportar playlist M3U8"
                      className="flex items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 py-2 text-xs font-medium text-[#D1D5DB] hover:bg-white/[0.06] disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      <ListMusic className="h-3.5 w-3.5" />
                      M3U8
                    </button>
                    <button
                      type="button"
                      onClick={() => setSharePlaylist(activePlaylist)}
                      disabled={activePlaylist.tracks.length === 0}
                      title="Compartilhar por texto (WhatsApp) ou QR Code"
                      className="flex items-center gap-1.5 rounded-lg border border-[#3B82F6]/40 bg-[#2563EB]/12 px-3 py-2 text-xs font-medium text-[#60A5FA] hover:bg-[#2563EB] hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      Compartilhar
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setYtExportModal({
                          open: true,
                          defaultName: 'Hiam 2027',
                          sourceLabel: `Playlist "${activePlaylist.name}" (${activePlaylist.tracks.length} faixa(s))`,
                          tracks: activePlaylist.tracks,
                          initialTab: activePlaylist.tracks.length > 0 ? 'tracks' : 'paste',
                        })
                      }
                      title="Criar playlist e adicionar vídeos no YouTube"
                      className="flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#0B0D12] px-3 py-2 text-xs font-medium text-[#FFFFFF] hover:border-[#3B82F6]/50 hover:text-[#60A5FA] whitespace-nowrap shrink-0"
                    >
                      <Youtube className="h-3.5 w-3.5 text-red-400" />
                      YouTube
                    </button>
                    <button
                      type="button"
                      onClick={() => openBatchDownload(activePlaylist.tracks, activePlaylist.name)}
                      disabled={activePlaylist.tracks.length === 0}
                      className="flex items-center gap-2 rounded-lg border border-white/[0.12] bg-[#0B0D12] px-3.5 py-2 text-xs font-medium text-[#FFFFFF] hover:border-[#3B82F6]/50 hover:text-[#60A5FA] disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Download className="h-4 w-4" />
                      Baixar ZIP
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeletePlaylist(activePlaylist.id)}
                      className="rounded-lg border border-white/[0.1] p-2 text-[#D1D5DB] hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300"
                      title="Excluir playlist"
                      aria-label="Excluir playlist"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {activePlaylist.tracks.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/[0.12] px-6 py-16 text-center space-y-3">
                    <ListMusic className="mx-auto h-9 w-9 text-[#6B7280]" strokeWidth={1.5} />
                    <h2 className="font-display text-lg font-semibold text-[#FFFFFF]">Playlist vazia</h2>
                    <p className="mx-auto max-w-md text-sm text-[#9CA3AF]">
                      Explore o catálogo e clique no ícone + para adicionar músicas originais completas.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {(() => {
                      const plDupes = findDuplicateTracks(
                        activePlaylist.tracks,
                        (t) => t,
                        (t) => trackKey(t)
                      );
                      if (plDupes.totalDuplicates === 0) return null;
                      return (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#3B82F6]/40 bg-[#2563EB]/10 px-4 py-3">
                          <p className="text-xs font-medium text-white">
                            {plDupes.totalDuplicates} música(s) repetida(s) nesta playlist
                          </p>
                          <button
                            type="button"
                            onClick={() => handleRemovePlaylistDuplicates(activePlaylist.id)}
                            className="rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] whitespace-nowrap shrink-0"
                          >
                            Remover repetidas
                          </button>
                        </div>
                      );
                    })()}
                    <ListFilterSortBar
                      query={playlistQuery}
                      onQueryChange={setPlaylistQuery}
                      sortBy={playlistSort}
                      onSortChange={setPlaylistSort}
                      placeholder="Pesquisar nesta playlist por título, artista ou gênero..."
                      totalCount={activePlaylist.tracks.length}
                      visibleCount={filteredPlaylistTracks.length}
                      includeDefaultOption
                      defaultLabel="Ordem da playlist"
                    />
                    {filteredPlaylistTracks.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-white/[0.12] px-6 py-10 text-center">
                        <p className="text-sm text-[#9CA3AF]">
                          Nenhuma música encontrada nesta playlist para &ldquo;{playlistQuery}&rdquo;.
                        </p>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-white/[0.08] bg-[#11141C] divide-y divide-white/[0.05]">
                        {filteredPlaylistTracks.map((track, idx) => (
                          <TrackRow
                            key={trackKey(track)}
                            track={track}
                            index={idx}
                            selected={selectedMap.has(trackKey(track))}
                            isFavorite={favoriteKeys.has(trackKey(track))}
                            wasDownloaded={downloadedKeys.has(trackKey(track))}
                            isCurrent={currentTrack ? trackKey(currentTrack) === trackKey(track) : false}
                            isPlaying={isPlaying}
                            isDownloading={downloadingKeys.has(trackKey(track))}
                            onToggleSelect={toggleSelectTrack}
                            onToggleFavorite={toggleFavorite}
                            onPlayToggle={(t) => handlePlayToggle(t, filteredPlaylistTracks)}
                            onOpenDetails={(t) => setDetailTrack(t)}
                            onDownloadSingle={handleDownloadSingle}
                            isSavedOffline={offlineKeys.has(trackKey(track))}
                            isSavingOffline={savingOfflineKeys.has(trackKey(track))}
                            onToggleOffline={handleToggleOffline}
                            onRemoveFromPlaylist={() =>
                              handleRemoveTrackFromPlaylist(activePlaylist.id, trackKey(track))
                            }
                            onMoveUp={
                              !isPlaylistOrderModified && idx > 0
                                ? () => handleMovePlaylistTrack(activePlaylist.id, idx, -1)
                                : undefined
                            }
                            onMoveDown={
                              !isPlaylistOrderModified && idx < activePlaylist.tracks.length - 1
                                ? () => handleMovePlaylistTrack(activePlaylist.id, idx, 1)
                                : undefined
                            }
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* AUTOMATIC SMART PLAYLIST VIEW */}
            {activeSection === 'smart' && activeSmartPlaylist && (
              <section className="space-y-6">
                <div className="flex flex-col gap-4 rounded-2xl border border-white/[0.08] bg-[#11141C] p-4 sm:gap-5 sm:p-6 sm:flex-row sm:items-end sm:justify-between">
                  <div className="flex items-start gap-3 sm:gap-4 min-w-0">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-[#3B82F6]/40 bg-[#2563EB]/15 text-[#60A5FA] sm:h-20 sm:w-20">
                      <Sparkles className="h-6 w-6 sm:h-9 sm:w-9" strokeWidth={1.6} />
                    </div>
                    <div className="min-w-0 space-y-1.5">
                      <span className="inline-flex items-center gap-1.5 rounded-md bg-[#2563EB]/15 px-2 py-0.5 text-[11px] font-medium text-[#60A5FA]">
                        Automática · {activeSmartPlaylist.badge}
                      </span>
                      <h1 className="font-display text-xl font-bold text-white sm:text-3xl truncate">
                        {activeSmartPlaylist.name}
                      </h1>
                      <p className="text-xs text-[#9CA3AF]">
                        {activeSmartPlaylist.description} ·{' '}
                        <span className="font-mono tabular-nums text-[#D1D5DB]">
                          {activeSmartPlaylist.tracks.length} música(s)
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {activeSmartPlaylist.tracks.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const shuffled = [...filteredSmartTracks].sort(() => Math.random() - 0.5);
                          if (shuffled.length > 0) handlePlayToggle(shuffled[0], shuffled);
                        }}
                        className="flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
                      >
                        <Shuffle className="h-3.5 w-3.5" />
                        Aleatório
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        handleSaveSmartAsPlaylist(
                          activeSmartPlaylist.name,
                          activeSmartPlaylist.description,
                          activeSmartPlaylist.tracks
                        )
                      }
                      className="flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-white/[0.1]"
                    >
                      <Plus className="h-3.5 w-3.5 text-[#60A5FA]" />
                      Salvar como playlist
                    </button>
                  </div>
                </div>

                {activeSmartPlaylist.tracks.length > 0 && (
                  <ListFilterSortBar
                    query={smartQuery}
                    onQueryChange={setSmartQuery}
                    sortBy={smartSort}
                    onSortChange={setSmartSort}
                    placeholder="Pesquisar nesta playlist inteligente..."
                    totalCount={activeSmartPlaylist.tracks.length}
                    visibleCount={filteredSmartTracks.length}
                  />
                )}

                {filteredSmartTracks.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/[0.12] px-6 py-14 text-center text-sm text-[#9CA3AF]">
                    Nenhuma faixa encontrada com esse filtro.
                  </div>
                ) : (
                  <div className="rounded-xl border border-white/[0.08] bg-[#11141C] divide-y divide-white/[0.05]">
                    {filteredSmartTracks.map((track, idx) => (
                      <TrackRow
                        key={trackKey(track)}
                        track={track}
                        index={idx}
                        selected={selectedMap.has(trackKey(track))}
                        isFavorite={favoriteKeys.has(trackKey(track))}
                        wasDownloaded={downloadedKeys.has(trackKey(track))}
                        isCurrent={currentTrack ? trackKey(currentTrack) === trackKey(track) : false}
                        isPlaying={isPlaying}
                        isDownloading={downloadingKeys.has(trackKey(track))}
                        onToggleSelect={toggleSelectTrack}
                        onToggleFavorite={toggleFavorite}
                        onPlayToggle={(t) => handlePlayToggle(t, filteredSmartTracks)}
                        onOpenDetails={(t) => setDetailTrack(t)}
                        onDownloadSingle={handleDownloadSingle}
                        isSavedOffline={offlineKeys.has(trackKey(track))}
                        isSavingOffline={savingOfflineKeys.has(trackKey(track))}
                        onToggleOffline={handleToggleOffline}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* EXPLORE VIEWS (Catálogo, Gênero, Ano, Artista) */}
            {['catalogo', 'generos', 'anos', 'artistas'].includes(activeSection) && (
              <>
                {activeSection === 'catalogo' && !hasActiveFilters && (
                  <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0B0D12]">
                    <img
                      src={HERO_IMAGE}
                      alt="Estúdio de masterização analógica com acervo de vinis"
                      className="absolute inset-0 h-full w-full object-cover object-center"
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-[#050505]/95 via-[#050505]/82 to-[#050505]/40" />
                    <div className="relative flex min-h-[212px] flex-col justify-center px-4 py-5 sm:min-h-[256px] sm:px-10 sm:py-6">
                      <h1 className="max-w-xl font-display text-xl font-bold tracking-tight text-[#FFFFFF] sm:text-4xl leading-tight">
                        Apenas músicas originais em MP3 com capas embutidas
                      </h1>
                      <p className="mt-2 max-w-lg text-xs leading-relaxed text-[#D1D5DB] sm:mt-2.5 sm:text-sm">
                        Todas as faixas aqui são gratuitas, completas e prontas para tocar, adicionar em playlists e baixar em MP3 ou ZIP — sem remixes nem covers.
                      </p>
                      <div className="mt-4 flex flex-wrap items-center gap-2 sm:mt-5 sm:gap-3">
                        <button
                          type="button"
                          onClick={() => setActiveSection('artistas')}
                          className="min-h-[38px] rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap shrink-0 sm:px-4"
                        >
                          Buscar MP3 por artista
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveSection('generos')}
                          className="min-h-[38px] rounded-lg border border-white/20 bg-black/30 px-3.5 py-2 text-xs font-medium text-white backdrop-blur-xs transition-colors hover:bg-white/10 whitespace-nowrap shrink-0 sm:px-4"
                        >
                          Explorar por gênero
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveSection('anos')}
                          className="hidden sm:inline-flex min-h-[38px] rounded-lg border border-white/20 bg-black/30 px-4 py-2 text-xs font-medium text-white backdrop-blur-xs transition-colors hover:bg-white/10 whitespace-nowrap shrink-0"
                        >
                          Filtrar por ano
                        </button>
                      </div>
                      <div className="no-scrollbar mt-4 flex flex-nowrap items-center gap-2 overflow-x-auto pb-0.5 text-xs text-[#D1D5DB] sm:flex-wrap sm:overflow-visible sm:pb-0">
                        <span className="shrink-0 text-[#9CA3AF]">Sugestões grátis:</span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedGenre('BregaFunk');
                            setSearchInput('');
                            setCommittedQuery('');
                          }}
                          className="rounded-md bg-[#2563EB]/20 px-2 py-0.5 text-[11px] font-medium text-[#60A5FA] border border-[#3B82F6]/40 hover:bg-[#2563EB] hover:text-white transition-colors"
                        >
                          Brega Funk &amp; Funk BR
                        </button>
                        {['Bossa Nova', 'ProleteR', 'Jazz', 'Rock', 'Lo-Fi'].map((term) => (
                          <button
                            key={term}
                            type="button"
                            onClick={() => {
                              setSearchInput(term);
                              setCommittedQuery(term);
                            }}
                            className="rounded-md bg-black/40 px-2 py-0.5 text-[11px] text-[#FFFFFF] border border-white/15 hover:border-[#3B82F6]/70 hover:text-[#60A5FA] transition-colors"
                          >
                            {term}
                          </button>
                        ))}
                      </div>
                    </div>
                  </section>
                )}

                {(activeSection !== 'catalogo' || hasActiveFilters) && (
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <h1 className="font-display text-2xl font-bold text-[#FFFFFF] sm:text-3xl">
                        {activeSection === 'generos' && 'Separado por Gênero'}
                        {activeSection === 'anos' && 'Separado por Ano'}
                        {activeSection === 'artistas' && 'Separado por Artista'}
                        {activeSection === 'catalogo' &&
                          (committedQuery ? `Resultados para "${committedQuery}"` : 'Catálogo filtrado')}
                      </h1>
                      <p className="mt-1 text-xs text-[#9CA3AF]">
                        <span className="font-mono tabular-nums">
                          {activeSection === 'artistas' && artistSearched
                            ? artistResults.length
                            : tracks.length}
                        </span>{' '}
                        música(s) original(is)
                        <span aria-hidden="true"> · </span>
                        <span>Remixes e covers filtrados automaticamente</span>
                      </p>
                    </div>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={clearAllFilters}
                        className="text-xs font-medium text-[#60A5FA] hover:underline whitespace-nowrap shrink-0"
                      >
                        Limpar filtros
                      </button>
                    )}
                  </div>
                )}

                {/* Dedicated Artist MP3 Search Panel */}
                {activeSection === 'artistas' && (
                  <section className="rounded-2xl border border-white/[0.08] bg-[#11141C] p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="font-display text-lg font-semibold text-[#FFFFFF]">
                          Buscar músicas para download em MP3 por artista
                        </h2>
                        <p className="mt-0.5 text-xs text-[#9CA3AF]">
                          Consulta perfis originais no Audius e álbuns completos no Internet Archive prontos para baixar em MP3 ou ZIP com capa embutida.
                        </p>
                      </div>
                      {artistSearched && (
                        <button
                          type="button"
                          onClick={() => {
                            setArtistQuery('');
                            setArtistSearched('');
                            setArtistResults([]);
                            setArtistError(null);
                          }}
                          className="text-xs font-medium text-[#60A5FA] hover:underline whitespace-nowrap shrink-0"
                        >
                          Voltar aos artistas em destaque
                        </button>
                      )}
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        runArtistMp3Search(artistQuery);
                      }}
                      className="flex flex-col gap-2.5 sm:flex-row"
                    >
                      <input
                        type="search"
                        value={artistQuery}
                        onChange={(e) => setArtistQuery(e.target.value)}
                        placeholder="Digite o nome do artista (ex: Elis Regina, Tom Jobim, RAC, Nina Simone...)"
                        className="flex-1 rounded-lg border border-white/[0.1] bg-[#050505] px-4 py-2.5 text-sm text-[#FFFFFF] placeholder-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={artistLoading || !artistQuery.trim()}
                        className="flex items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        {artistLoading ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Search className="h-4 w-4" />
                        )}
                        Buscar MP3
                      </button>
                    </form>

                    <div className="flex flex-wrap items-center gap-2">
                      {['Tom Jobim', 'Elis Regina', 'João Gilberto', 'RAC', 'Nina Simone', 'Kevin MacLeod'].map(
                        (preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => runArtistMp3Search(preset)}
                            className="rounded-md border border-white/[0.08] bg-[#050505] px-2.5 py-1 text-xs text-[#D1D5DB] transition-colors hover:border-[#3B82F6]/50 hover:text-[#60A5FA]"
                          >
                            {preset}
                          </button>
                        )
                      )}
                    </div>
                  </section>
                )}

                {/* Filter Toolbar */}
                {!(activeSection === 'artistas' && artistSearched) && (
                <section
                  aria-label="Filtros do catálogo"
                  className="flex flex-col gap-2.5 rounded-xl border border-white/[0.08] bg-[#11141C] p-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 sm:p-3"
                >
                  <div className="no-scrollbar flex flex-nowrap items-center gap-2 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0 flex-1 min-w-0">
                    <select
                      value={selectedGenre}
                      onChange={(e) => setSelectedGenre(e.target.value)}
                      aria-label="Filtrar por gênero"
                      className="rounded-lg border border-white/[0.1] bg-[#050505] px-2.5 py-2 text-xs font-medium text-[#FFFFFF] focus:border-[#3B82F6] focus:outline-none"
                    >
                      {genres.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.label}
                        </option>
                      ))}
                    </select>

                    <select
                      value={selectedDecade}
                      onChange={(e) => {
                        setSelectedDecade(e.target.value);
                        setSelectedYear('all');
                      }}
                      aria-label="Filtrar por década"
                      className="rounded-lg border border-white/[0.1] bg-[#050505] px-2.5 py-2 text-xs font-medium text-[#FFFFFF] focus:border-[#3B82F6] focus:outline-none"
                    >
                      {DECADE_OPTIONS.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.label}
                        </option>
                      ))}
                    </select>

                    {availableYears.length > 0 && (
                      <select
                        value={selectedYear}
                        onChange={(e) => setSelectedYear(e.target.value)}
                        aria-label="Filtrar por ano"
                        className="rounded-lg border border-white/[0.1] bg-[#050505] px-2.5 py-2 text-xs font-medium text-[#FFFFFF] focus:border-[#3B82F6] focus:outline-none"
                      >
                        <option value="all">Qualquer ano</option>
                        {availableYears.map((yr) => (
                          <option key={yr} value={String(yr)}>
                            {yr}
                          </option>
                        ))}
                      </select>
                    )}

                    <select
                      value={selectedDuration}
                      onChange={(e) => setSelectedDuration(e.target.value as DurationFilter)}
                      aria-label="Filtrar por duração"
                      className="rounded-lg border border-white/[0.1] bg-[#050505] px-2.5 py-2 text-xs font-medium text-[#FFFFFF] focus:border-[#3B82F6] focus:outline-none"
                    >
                      {DURATION_OPTIONS.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.label}
                        </option>
                      ))}
                    </select>

                    <select
                      value={selectedArtist}
                      onChange={(e) => setSelectedArtist(e.target.value)}
                      aria-label="Filtrar por artista"
                      className="max-w-[180px] rounded-lg border border-white/[0.1] bg-[#050505] px-2.5 py-2 text-xs font-medium text-[#FFFFFF] focus:border-[#3B82F6] focus:outline-none"
                    >
                      <option value="all">Todos os artistas</option>
                      {availableArtists.map((art) => (
                        <option key={art} value={art}>
                          {art}
                        </option>
                      ))}
                    </select>

                    <select
                      value={selectedSource}
                      onChange={(e) => setSelectedSource(e.target.value as 'all' | 'audius' | 'archive')}
                      aria-label="Filtrar por fonte gratuita"
                      className="rounded-lg border border-white/[0.1] bg-[#050505] px-2.5 py-2 text-xs font-medium text-[#FFFFFF] focus:border-[#3B82F6] focus:outline-none"
                    >
                      <option value="all">Todas as fontes grátis</option>
                      <option value="audius">Audius (MP3)</option>
                      <option value="archive">Archive &amp; Netlabels</option>
                    </select>

                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortOption)}
                      aria-label="Ordenar faixas"
                      className="rounded-lg border border-white/[0.1] bg-[#050505] px-2.5 py-2 text-xs font-medium text-[#FFFFFF] focus:border-[#3B82F6] focus:outline-none"
                    >
                      <option value="relevance">Relevância</option>
                      <option value="title_asc">A–Z (título)</option>
                      <option value="title_desc">Z–A (título)</option>
                      <option value="artist_asc">Artista (A–Z)</option>
                      <option value="genre_asc">Gênero (A–Z)</option>
                      <option value="year_desc">Data (mais recentes)</option>
                      <option value="year_asc">Data (mais antigas)</option>
                      <option value="duration_desc">Maior duração</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => selectMultipleTracks(tracks)}
                      disabled={tracks.length === 0}
                      className="flex items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 py-2 text-xs font-medium text-[#D1D5DB] hover:bg-white/[0.06] hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      {allVisibleSelected ? (
                        <CheckSquare className="h-3.5 w-3.5 text-[#60A5FA]" />
                      ) : (
                        <Square className="h-3.5 w-3.5" />
                      )}
                      {allVisibleSelected ? 'Desmarcar' : 'Selecionar tudo'}
                    </button>

                    {activeSection === 'catalogo' && (
                      <div className="flex items-center rounded-lg bg-[#050505] p-1 border border-white/[0.08]">
                        <button
                          type="button"
                          onClick={() => setViewMode('grid')}
                          aria-label="Grade"
                          className={`rounded-md p-1.5 transition-colors ${
                            viewMode === 'grid'
                              ? 'bg-[#191F2C] text-[#60A5FA]'
                              : 'text-[#6B7280] hover:text-white'
                          }`}
                        >
                          <Grid2x2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setViewMode('list')}
                          aria-label="Lista"
                          className={`rounded-md p-1.5 transition-colors ${
                            viewMode === 'list'
                              ? 'bg-[#191F2C] text-[#60A5FA]'
                              : 'text-[#6B7280] hover:text-white'
                          }`}
                        >
                          <List className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </section>
                )}

                {/* Loading Skeleton */}
                {!(activeSection === 'artistas' && artistSearched) && loading && (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 2xl:gap-5">
                    {Array.from({ length: 10 }).map((_, i) => (
                      <div
                        key={i}
                        className="animate-pulse rounded-xl border border-white/[0.06] bg-[#11141C] overflow-hidden"
                      >
                        <div className="aspect-square bg-white/[0.05]" />
                        <div className="p-3.5 space-y-2">
                          <div className="h-3.5 w-3/4 rounded bg-white/[0.07]" />
                          <div className="h-3 w-1/2 rounded bg-white/[0.05]" />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {!(activeSection === 'artistas' && artistSearched) && !loading && error && (
                  <div className="rounded-xl border border-red-500/25 bg-red-500/10 px-6 py-10 text-center space-y-3">
                    <p className="text-sm font-medium text-red-200">{error}</p>
                    <button
                      type="button"
                      onClick={() => fetchCatalog(0, false)}
                      className="inline-flex items-center gap-2 rounded-lg bg-white/[0.1] px-4 py-2 text-xs font-medium text-white hover:bg-white/[0.18]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Tentar novamente
                    </button>
                  </div>
                )}

                {!(activeSection === 'artistas' && artistSearched) && !loading && !error && tracks.length === 0 && (
                  <div className="rounded-xl border border-dashed border-white/[0.12] px-6 py-14 text-center space-y-3">
                    <h2 className="font-display text-lg font-semibold text-[#FFFFFF]">
                      Nenhuma música original encontrada
                    </h2>
                    <p className="text-sm text-[#9CA3AF]">
                      Ajuste o gênero, ano, duração ou artista para exibir mais faixas.
                    </p>
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                    >
                      Mostrar catálogo completo
                    </button>
                  </div>
                )}

                {!loading && !error && tracks.length > 0 && activeSection === 'catalogo' && (
                  viewMode === 'grid' ? (
                    <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 2xl:gap-5">
                      {displayTracks.map((track) => (
                        <TrackCard
                          key={trackKey(track)}
                          track={track}
                          selected={selectedMap.has(trackKey(track))}
                          isFavorite={favoriteKeys.has(trackKey(track))}
                          wasDownloaded={downloadedKeys.has(trackKey(track))}
                          isCurrent={currentTrack ? trackKey(currentTrack) === trackKey(track) : false}
                          isPlaying={isPlaying}
                          isDownloading={downloadingKeys.has(trackKey(track))}
                          onToggleSelect={toggleSelectTrack}
                          onToggleFavorite={toggleFavorite}
                          onPlayToggle={(t) => handlePlayToggle(t, displayTracks)}
                          onAddToPlaylist={(t) =>
                            setPlaylistModal({ open: true, mode: 'add', pendingTracks: [t] })
                          }
                          onOpenDetails={(t) => setDetailTrack(t)}
                          onDownloadSingle={handleDownloadSingle}
                          isSavedOffline={offlineKeys.has(trackKey(track))}
                          isSavingOffline={savingOfflineKeys.has(trackKey(track))}
                          onToggleOffline={handleToggleOffline}
                        />
                      ))}
                    </section>
                  ) : (
                    <section className="rounded-xl border border-white/[0.08] bg-[#11141C] divide-y divide-white/[0.05]">
                      {displayTracks.map((track) => (
                        <TrackRow
                          key={trackKey(track)}
                          track={track}
                          selected={selectedMap.has(trackKey(track))}
                          isFavorite={favoriteKeys.has(trackKey(track))}
                          wasDownloaded={downloadedKeys.has(trackKey(track))}
                          isCurrent={currentTrack ? trackKey(currentTrack) === trackKey(track) : false}
                          isPlaying={isPlaying}
                          isDownloading={downloadingKeys.has(trackKey(track))}
                          onToggleSelect={toggleSelectTrack}
                          onToggleFavorite={toggleFavorite}
                          onPlayToggle={(t) => handlePlayToggle(t, displayTracks)}
                          onAddToPlaylist={(t) =>
                            setPlaylistModal({ open: true, mode: 'add', pendingTracks: [t] })
                          }
                          onOpenDetails={(t) => setDetailTrack(t)}
                          onDownloadSingle={handleDownloadSingle}
                          isSavedOffline={offlineKeys.has(trackKey(track))}
                          isSavingOffline={savingOfflineKeys.has(trackKey(track))}
                          onToggleOffline={handleToggleOffline}
                        />
                      ))}
                    </section>
                  )
                )}

                {!loading && !error && tracks.length > 0 && activeSection === 'generos' && (
                  <div className="space-y-8">
                    {genreGroups.map((group) => (
                      <section
                        key={group.genre}
                        className="rounded-xl border border-white/[0.08] bg-[#11141C] overflow-hidden"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] bg-[#0B0D12]/60 px-5 py-3.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Folder className="h-4 w-4 shrink-0 text-[#60A5FA]" />
                            <h2 className="font-display text-base font-semibold text-[#FFFFFF] truncate">
                              {group.genre}
                            </h2>
                            <span className="font-mono text-xs text-[#9CA3AF] tabular-nums shrink-0">
                              {group.tracks.length} faixa(s)
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => selectMultipleTracks(group.tracks)}
                              className="rounded-md px-3 py-1.5 text-xs font-medium text-[#D1D5DB] hover:bg-white/[0.06] hover:text-white"
                            >
                              Selecionar
                            </button>
                            <button
                              type="button"
                              onClick={() => openBatchDownload(group.tracks, `Genero_${group.genre}`)}
                              className="flex items-center gap-1.5 rounded-md bg-white/[0.08] px-3 py-1.5 text-xs font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:text-white"
                            >
                              <Download className="h-3.5 w-3.5" />
                              Baixar pasta
                            </button>
                          </div>
                        </div>
                        <div className="divide-y divide-white/[0.05]">
                          {group.tracks.map((track) => (
                            <TrackRow
                              key={trackKey(track)}
                              track={track}
                              selected={selectedMap.has(trackKey(track))}
                              isFavorite={favoriteKeys.has(trackKey(track))}
                              wasDownloaded={downloadedKeys.has(trackKey(track))}
                              isCurrent={currentTrack ? trackKey(currentTrack) === trackKey(track) : false}
                              isPlaying={isPlaying}
                              isDownloading={downloadingKeys.has(trackKey(track))}
                              onToggleSelect={toggleSelectTrack}
                              onToggleFavorite={toggleFavorite}
                              onPlayToggle={(t) => handlePlayToggle(t, group.tracks)}
                              onAddToPlaylist={(t) =>
                                setPlaylistModal({ open: true, mode: 'add', pendingTracks: [t] })
                              }
                              onOpenDetails={(t) => setDetailTrack(t)}
                              onDownloadSingle={handleDownloadSingle}
                              isSavedOffline={offlineKeys.has(trackKey(track))}
                              isSavingOffline={savingOfflineKeys.has(trackKey(track))}
                              onToggleOffline={handleToggleOffline}
                            />
                          ))}
                        </div>
                      </section>
                    ))}
                  </div>
                )}

                {!loading && !error && tracks.length > 0 && activeSection === 'anos' && (
                  <div className="space-y-8">
                    {yearGroups.map((group) => (
                      <section
                        key={group.label}
                        className="rounded-xl border border-white/[0.08] bg-[#11141C] overflow-hidden"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] bg-[#0B0D12]/60 px-5 py-3.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <h2 className="font-mono text-lg font-semibold text-[#60A5FA] tabular-nums">
                              {group.label}
                            </h2>
                            <span className="text-xs text-[#9CA3AF] tabular-nums">
                              {group.tracks.length} música(s)
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => selectMultipleTracks(group.tracks)}
                              className="rounded-md px-3 py-1.5 text-xs font-medium text-[#D1D5DB] hover:bg-white/[0.06] hover:text-white"
                            >
                              Selecionar
                            </button>
                            <button
                              type="button"
                              onClick={() => openBatchDownload(group.tracks, `Ano_${group.label}`)}
                              className="flex items-center gap-1.5 rounded-md bg-white/[0.08] px-3 py-1.5 text-xs font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:text-white"
                            >
                              <Download className="h-3.5 w-3.5" />
                              Baixar ano
                            </button>
                          </div>
                        </div>
                        <div className="divide-y divide-white/[0.05]">
                          {group.tracks.map((track) => (
                            <TrackRow
                              key={trackKey(track)}
                              track={track}
                              selected={selectedMap.has(trackKey(track))}
                              isFavorite={favoriteKeys.has(trackKey(track))}
                              wasDownloaded={downloadedKeys.has(trackKey(track))}
                              isCurrent={currentTrack ? trackKey(currentTrack) === trackKey(track) : false}
                              isPlaying={isPlaying}
                              isDownloading={downloadingKeys.has(trackKey(track))}
                              onToggleSelect={toggleSelectTrack}
                              onToggleFavorite={toggleFavorite}
                              onPlayToggle={(t) => handlePlayToggle(t, group.tracks)}
                              onAddToPlaylist={(t) =>
                                setPlaylistModal({ open: true, mode: 'add', pendingTracks: [t] })
                              }
                              onOpenDetails={(t) => setDetailTrack(t)}
                              onDownloadSingle={handleDownloadSingle}
                              isSavedOffline={offlineKeys.has(trackKey(track))}
                              isSavingOffline={savingOfflineKeys.has(trackKey(track))}
                              onToggleOffline={handleToggleOffline}
                            />
                          ))}
                        </div>
                      </section>
                    ))}
                  </div>
                )}

                {activeSection === 'artistas' && artistLoading && (
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div
                        key={i}
                        className="animate-pulse rounded-xl border border-white/[0.06] bg-[#11141C] p-5 space-y-3"
                      >
                        <div className="flex items-center gap-3">
                          <div className="h-12 w-12 rounded-full bg-white/[0.06]" />
                          <div className="space-y-2 flex-1">
                            <div className="h-4 w-1/2 rounded bg-white/[0.08]" />
                            <div className="h-3 w-1/3 rounded bg-white/[0.05]" />
                          </div>
                        </div>
                        <div className="h-10 rounded bg-white/[0.04]" />
                        <div className="h-10 rounded bg-white/[0.04]" />
                      </div>
                    ))}
                  </div>
                )}

                {activeSection === 'artistas' && artistSearched && !artistLoading && artistError && (
                  <div className="rounded-xl border border-red-500/25 bg-red-500/10 px-6 py-10 text-center space-y-3">
                    <p className="text-sm font-medium text-red-200">{artistError}</p>
                    <button
                      type="button"
                      onClick={() => runArtistMp3Search(artistSearched)}
                      className="rounded-lg bg-white/[0.1] px-4 py-2 text-xs font-medium text-white hover:bg-white/[0.18]"
                    >
                      Tentar novamente
                    </button>
                  </div>
                )}

                {activeSection === 'artistas' &&
                  artistSearched &&
                  !artistLoading &&
                  !artistError &&
                  artistResults.length === 0 && (
                    <div className="rounded-xl border border-dashed border-white/[0.12] px-6 py-12 text-center space-y-4">
                      <p className="text-sm text-[#9CA3AF]">
                        Nenhuma música MP3 aberta encontrada para{' '}
                        <span className="font-medium text-[#FFFFFF]">“{artistSearched}”</span> no Audius ou Internet Archive.
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <a
                          href={`https://bandcamp.com/search?q=${encodeURIComponent(artistSearched)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#11141C] px-3.5 py-2 text-xs font-medium text-[#FFFFFF] hover:border-[#3B82F6]/60 hover:text-[#60A5FA]"
                        >
                          Buscar no Bandcamp
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                        <a
                          href={`https://www.jamendo.com/search?qs=q%3D${encodeURIComponent(artistSearched)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#11141C] px-3.5 py-2 text-xs font-medium text-[#FFFFFF] hover:border-[#3B82F6]/60 hover:text-[#60A5FA]"
                        >
                          Buscar no Jamendo
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSection('youtube');
                            runYouTubeSearch(`${artistSearched} oficial`);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                        >
                          <Youtube className="h-3.5 w-3.5" />
                          Ouvir no YouTube
                        </button>
                      </div>
                    </div>
                  )}

                {activeSection === 'artistas' &&
                  ((artistSearched && !artistLoading && !artistError && artistResults.length > 0) ||
                    (!artistSearched && !loading && !error && tracks.length > 0)) && (
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    {artistGroups.map((group) => (
                      <section
                        key={group.artist}
                        className="flex flex-col rounded-xl border border-white/[0.08] bg-[#11141C] overflow-hidden"
                      >
                        <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] bg-[#0B0D12]/60 p-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-[#11141C]">
                              <CoverArt
                                src={group.coverUrl}
                                alt={group.artist}
                                fallbackVariant="mic"
                                className="h-full w-full object-cover"
                              />
                            </div>
                            <div className="min-w-0">
                              <h2 className="truncate font-display text-base font-semibold text-[#FFFFFF]">
                                {group.artist}
                              </h2>
                              <p className="text-xs text-[#9CA3AF]">
                                <span className="font-mono tabular-nums">{group.tracks.length}</span>{' '}
                                faixa(s)
                                <span aria-hidden="true"> · </span>
                                <span className="font-mono tabular-nums">{group.years}</span>
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => openBatchDownload(group.tracks, group.artist)}
                            className="flex items-center gap-1.5 rounded-md bg-white/[0.08] px-3 py-1.5 text-xs font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:text-white"
                          >
                            <Download className="h-3.5 w-3.5" />
                            ZIP
                          </button>
                        </div>
                        <div className="divide-y divide-white/[0.05] flex-1">
                          {group.tracks.map((track) => (
                            <TrackRow
                              key={trackKey(track)}
                              track={track}
                              selected={selectedMap.has(trackKey(track))}
                              isFavorite={favoriteKeys.has(trackKey(track))}
                              wasDownloaded={downloadedKeys.has(trackKey(track))}
                              isCurrent={currentTrack ? trackKey(currentTrack) === trackKey(track) : false}
                              isPlaying={isPlaying}
                              isDownloading={downloadingKeys.has(trackKey(track))}
                              onToggleSelect={toggleSelectTrack}
                              onToggleFavorite={toggleFavorite}
                              onPlayToggle={(t) => handlePlayToggle(t, group.tracks)}
                              onAddToPlaylist={(t) =>
                                setPlaylistModal({ open: true, mode: 'add', pendingTracks: [t] })
                              }
                              onOpenDetails={(t) => setDetailTrack(t)}
                              onDownloadSingle={handleDownloadSingle}
                              isSavedOffline={offlineKeys.has(trackKey(track))}
                              isSavingOffline={savingOfflineKeys.has(trackKey(track))}
                              onToggleOffline={handleToggleOffline}
                            />
                          ))}
                        </div>
                      </section>
                    ))}
                  </div>
                )}

                {/* Pagination: Load More */}
                {!(activeSection === 'artistas' && artistSearched) &&
                  !loading &&
                  !error &&
                  hasMore &&
                  tracks.length > 0 && (
                  <div className="flex justify-center pt-4">
                    <button
                      type="button"
                      onClick={() => fetchCatalog(offset + 24, true)}
                      disabled={loadingMore}
                      className="flex items-center gap-2 rounded-lg border border-white/[0.12] bg-[#11141C] px-5 py-2.5 text-xs font-semibold text-[#FFFFFF] transition-colors hover:border-[#3B82F6]/60 hover:text-[#60A5FA] disabled:opacity-60"
                    >
                      {loadingMore ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      {loadingMore ? 'Carregando mais músicas...' : 'Carregar mais músicas originais'}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </main>
      </div>

      {/* Floating Multi-Select Bar */}
      {selectedTracks.length > 0 && (
        <div
          className={`fixed left-3 right-3 z-30 mx-auto max-w-2xl rounded-xl border border-[#3B82F6]/40 bg-[#11141C]/95 px-3.5 py-3 shadow-2xl backdrop-blur-md md:left-[calc(72px+1rem)] md:right-4 lg:left-[calc(16rem+1rem)] ${
            currentTrack
              ? 'bottom-[calc(142px+env(safe-area-inset-bottom))] md:bottom-[88px]'
              : 'bottom-[calc(74px+env(safe-area-inset-bottom))] md:bottom-4'
          }`}
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-[#FFFFFF] sm:text-sm">
                <span className="font-mono text-[#60A5FA] tabular-nums">{selectedTracks.length}</span>{' '}
                {selectedTracks.length === 1 ? 'selecionada' : 'selecionadas'}
              </p>
              <button
                type="button"
                onClick={clearSelection}
                className="rounded-lg px-2.5 py-1 text-xs font-medium text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white sm:hidden"
              >
                Limpar
              </button>
            </div>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar sm:flex-wrap sm:overflow-visible">
              <button
                type="button"
                onClick={clearSelection}
                className="hidden sm:inline-flex rounded-lg px-3 py-1.5 text-xs font-medium text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white"
              >
                Limpar
              </button>
              <button
                type="button"
                onClick={() =>
                  setPlaylistModal({ open: true, mode: 'add', pendingTracks: selectedTracks })
                }
                className="flex items-center gap-1.5 rounded-lg border border-white/[0.15] bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/[0.12] whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Adicionar à Playlist
              </button>
              <button
                type="button"
                onClick={() =>
                  setYtExportModal({
                    open: true,
                    defaultName: 'Hiam 2027',
                    sourceLabel: `${selectedTracks.length} música(s) selecionada(s)`,
                    tracks: selectedTracks,
                    initialTab: 'tracks',
                  })
                }
                className="flex items-center gap-1.5 rounded-lg border border-white/[0.15] bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white hover:border-[#3B82F6]/50 hover:text-[#60A5FA] whitespace-nowrap shrink-0"
              >
                <Youtube className="h-3.5 w-3.5 text-red-400" />
                Enviar p/ YouTube
              </button>
              <button
                type="button"
                onClick={() =>
                  openBatchDownload(selectedTracks, `Acervo_${selectedTracks.length}_musicas`)
                }
                className="flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                Baixar em pastas
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Audio Player */}
      <AudioPlayerBar
        ref={playerRef}
        track={currentTrack}
        queue={playQueue}
        isPlaying={isPlaying}
        shuffle={shuffle}
        repeatMode={repeatMode}
        isDownloading={currentTrack ? downloadingKeys.has(trackKey(currentTrack)) : false}
        onPlayStateChange={setIsPlaying}
        onToggleShuffle={() => setShuffle((s) => !s)}
        onCycleRepeat={() =>
          setRepeatMode((m) => (m === 'off' ? 'all' : m === 'all' ? 'one' : 'off'))
        }
        onPrev={() => handlePlayStep(-1)}
        onNext={() => handlePlayStep(1)}
        onJumpToTrack={(t) => {
          setResumeTime(0);
          lastSavedPlaybackTimeRef.current = 0;
          setCurrentTrack(t);
          setIsPlaying(true);
          setPlayCounts((prev) => incrementPlayCount(trackKey(t), prev));
          setRecentPlays((prev) => recordRecentPlay(t, prev));
          if (authUser && t.source !== 'local') {
            upsertCloudRecentPlay(authUser.uid, t).catch(() => {});
          }
        }}
        onPlayNext={handlePlayNextInQueue}
        onRemoveFromQueue={handleRemoveFromQueue}
        onDownload={handleDownloadSingle}
        isFavorite={currentTrack ? favoriteKeys.has(trackKey(currentTrack)) : false}
        onToggleFavorite={toggleFavorite}
        onFindMp3Alternative={handleFindArtistMp3FromYoutube}
        autoExpandSignal={expandPlayerTick}
        initialResumeTime={resumeTime}
        onPlaybackSnapshot={handlePlaybackSnapshot}
        accentTheme={accentTheme}
        onChangeAccentTheme={(id) => {
          setAccentTheme(id);
          applyAccentTheme(id);
        }}
        visualizerStyle={visualizerStyle}
        onChangeVisualizerStyle={(style) => {
          setVisualizerStyle(style);
          try {
            localStorage.setItem(VISUALIZER_STORAGE_KEY, style);
          } catch {}
        }}
        externalAudioPrefs={externalAudioPrefs}
        onChangeAudioPrefs={(patch) => {
          setAudioPrefs((prev) => ({ ...prev, ...patch }));
        }}
      />

      {/* Modals */}
      <TrackDetailModal
        track={detailTrack}
        onClose={() => setDetailTrack(null)}
        onLocalUpdated={async () => {
          const fresh = await refreshOfflineList();
          const map = new Map(fresh.map((i) => [i.key, i.track]));
          setPlaylists((prev) =>
            prev.map((pl) => {
              let changed = false;
              const nextTracks = pl.tracks.map((t) => {
                const updated = t.source === 'local' ? map.get(trackKey(t)) : undefined;
                if (updated) {
                  changed = true;
                  return { ...t, ...updated };
                }
                return t;
              });
              return changed ? { ...pl, tracks: nextTracks } : pl;
            })
          );
          setCurrentTrack((cur) => {
            if (!cur || cur.source !== 'local') return cur;
            const updated = map.get(trackKey(cur));
            return updated ? { ...cur, ...updated } : cur;
          });
          showToast('Metadados e capa atualizados no dispositivo!');
        }}
        onDownloaded={(track, title, artist) => {
          recordDownload(track, 'MP3', title, artist);
          showToast(`Download concluído: ${artist} - ${title}.mp3`);
        }}
      />

      <PlaylistModal
        isOpen={playlistModal.open}
        mode={playlistModal.mode}
        pendingTracks={playlistModal.pendingTracks}
        playlists={playlists}
        onClose={() => setPlaylistModal((p) => ({ ...p, open: false }))}
        onCreatePlaylist={handleCreatePlaylist}
        onAddToExisting={handleAddToPlaylist}
      />

      <DownloadModal
        isOpen={downloadModal.open}
        defaultName={downloadModal.defaultName}
        tracks={downloadModal.tracks}
        onClose={() => setDownloadModal((d) => ({ ...d, open: false }))}
        onBatchComplete={(batch) => {
          for (const t of batch) recordDownload(t, 'ZIP');
        }}
      />

      <YouTubeExportModal
        isOpen={ytExportModal.open}
        defaultName={ytExportModal.defaultName}
        sourceLabel={ytExportModal.sourceLabel}
        tracks={ytExportModal.tracks}
        initialTab={ytExportModal.initialTab}
        onClose={() => setYtExportModal((y) => ({ ...y, open: false }))}
        onSuccessToast={showToast}
      />

      <SharePlaylistModal
        playlist={sharePlaylist}
        onClose={() => setSharePlaylist(null)}
      />

      {authErrorModal && (
        <div
          className="fixed inset-0 z-[9999] flex items-end justify-center bg-black/80 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => setAuthErrorModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={authErrorModal.title}
            className="w-full max-w-sm rounded-t-2xl border border-white/[0.12] bg-[#11141C] p-4 pb-[max(1.1rem,env(safe-area-inset-bottom))] shadow-2xl space-y-4 sm:rounded-2xl sm:p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display text-base font-semibold text-white">
                    {authErrorModal.title}
                  </h3>
                  <p className="font-mono text-[10px] text-[#9CA3AF]">{authErrorModal.code}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAuthErrorModal(null)}
                aria-label="Fechar"
                className="rounded-md p-1 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-[#D1D5DB]">{authErrorModal.message}</p>

            {authErrorModal.domain && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.1] bg-[#050505] px-3 py-2.5">
                  <span className="truncate font-mono text-xs text-[#60A5FA]">
                    {authErrorModal.domain}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(authErrorModal.domain || '').then(() => {
                        setCopiedDomain(true);
                        setTimeout(() => setCopiedDomain(false), 2000);
                      }).catch(() => {});
                    }}
                    className="flex shrink-0 items-center gap-1 rounded-md bg-white/[0.08] px-2 py-1 text-[11px] font-medium text-white hover:bg-[#2563EB]"
                  >
                    {copiedDomain ? (
                      <>
                        <Check className="h-3 w-3" />
                        Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copiar
                      </>
                    )}
                  </button>
                </div>
                <ol className="list-decimal list-inside space-y-1 text-[11px] leading-relaxed text-[#9CA3AF]">
                  <li>Abra o Firebase Console do projeto.</li>
                  <li>Vá em Authentication → Settings → Authorized domains.</li>
                  <li>Clique em Add domain, cole o endereço acima e salve.</li>
                </ol>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              {authErrorModal.canRetryRedirect && (
                <button
                  type="button"
                  onClick={handleRetrySignInRedirect}
                  className="flex-1 rounded-lg border border-[#3B82F6]/45 bg-[#2563EB]/15 py-2.5 text-xs font-semibold text-[#60A5FA] hover:bg-[#2563EB] hover:text-white transition-colors"
                >
                  Entrar por redirecionamento
                </button>
              )}
              <button
                type="button"
                onClick={() => setAuthErrorModal(null)}
                className="flex-1 rounded-lg bg-[#2563EB] py-2.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors"
              >
                Entendi
              </button>
            </div>
          </div>
        </div>
      )}

      <MobileBottomNav
        activeSection={activeSection}
        offlineCount={offlineItems.length}
        offlineDownloading={Boolean(offlineSyncState?.active)}
        user={authUser}
        syncStatus={syncStatus}
        onSelectSection={(sec) => {
          setActivePlaylistId(null);
          setActiveSmartId(null);
          setActiveSection(sec);
        }}
        onOpenMenu={() => setMobileMenuOpen(true)}
      />

      <OfflineIndicator />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-[68px] right-3 left-3 z-50 mx-auto max-w-sm rounded-xl border border-white/[0.12] bg-[#191F2C] px-4 py-3 text-xs font-medium text-[#FFFFFF] shadow-xl sm:top-[76px] sm:left-auto sm:right-6"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
