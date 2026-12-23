import { useMemo, useRef, useState, type DragEvent } from 'react';
import {
  Check,
  CheckSquare,
  Cloud,
  Download,
  Folder,
  FolderUp,
  HardDrive,
  Heart,
  Image as ImageIcon,
  ListMusic,
  Loader2,
  LogIn,
  Music,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { MusicTrack, Playlist } from '../types.ts';
import { formatDuration, trackKey } from '../utils/format.ts';
import {
  extractDroppedFilesWithPaths,
  formatBytes,
  scanFilesFromEntries,
  type DetectedFolderTrack,
  type FolderScanResult,
  type OfflineTrackSummary,
  type StoragePersistenceStatus,
} from '../utils/offlineDb.ts';
import { CoverArt } from './CoverArt.tsx';
import { ListFilterSortBar } from './ListFilterSortBar.tsx';
import { findDuplicateTracks } from '../utils/duplicates.ts';
import {
  matchesTrackSearch,
  sortTracksByOption,
  type TrackListSort,
} from '../utils/trackFilterSort.ts';

export const OFFLINE_TARGET_AUTO = '__offline__';
export const OFFLINE_TARGET_HIAM = '__hiam_2027__';

export interface ImportProgressInfo {
  current: number;
  total: number;
  currentName: string;
}

export interface OfflineCloudSyncState {
  active: boolean;
  done: number;
  total: number;
  currentTitle: string;
}

export interface RemoteOnlyLocalItem {
  key: string;
  title: string;
  artist: string;
  album: string;
  sizeBytes: number;
  duration: number;
}

interface OfflineLibrarySectionProps {
  items: OfflineTrackSummary[];
  playlists: Playlist[];
  uploadTarget: string;
  currentTrack: MusicTrack | null;
  isPlaying: boolean;
  favoriteKeys: Set<string>;
  importing: boolean;
  importProgress?: ImportProgressInfo | null;
  storageStatus?: StoragePersistenceStatus | null;
  onRequestPersistStorage?: () => void;
  onUploadTargetChange: (target: string) => void;
  onImportFiles: (files: FileList | File[]) => void;
  onImportDetectedTracks: (tracks: DetectedFolderTrack[], splitBySubfolder: boolean) => Promise<void>;
  onSyncAllToPlaylist: () => void;
  onPlayToggle: (track: MusicTrack, contextQueue: MusicTrack[]) => void;
  onPlayAll: (tracks: MusicTrack[]) => void;
  onToggleFavorite: (track: MusicTrack) => void;
  onAddToPlaylist: (track: MusicTrack) => void;
  onAddMultipleToPlaylist?: (tracks: MusicTrack[]) => void;
  onBatchUpdateMeta?: (
    keys: string[],
    updates: { genre?: string; artist?: string; album?: string }
  ) => Promise<void> | void;
  onBatchExportZip?: (keys: string[]) => Promise<void> | void;
  onBatchDeleteOffline?: (keys: string[]) => Promise<void> | void;
  onOpenDetails: (track: MusicTrack) => void;
  onRemoveOffline: (key: string) => void;
  onCleanNames?: () => Promise<void> | void;
  onRemoveDuplicates?: (keys: string[]) => Promise<void> | void;
  cleaningNames?: boolean;
  searchQuery?: string;
  onSearchQueryChange?: (q: string) => void;
  isSignedIn?: boolean;
  userEmail?: string | null;
  syncError?: string | null;
  onSignInGoogle?: () => void;
  offlineSyncState?: OfflineCloudSyncState | null;
  pendingCloudCount?: number;
  onDownloadPendingCloud?: () => void;
  onRefreshCloudSync?: () => void;
  onExportAllBackupZip?: () => Promise<void> | void;
  onImportBackupZip?: (file: File) => Promise<void> | void;
  remoteOnlyLocalItems?: RemoteOnlyLocalItem[];
  driveConnected?: boolean;
  driveConnecting?: boolean;
  driveError?: string | null;
  driveItemCount?: number;
  drivePendingUploadCount?: number;
  drivePendingDownloadCount?: number;
  driveAvailableKeys?: Set<string>;
  driveBusyKey?: string | null;
  driveSyncState?: {
    mode: 'upload' | 'download';
    done: number;
    total: number;
    currentTitle: string;
  } | null;
  onConnectDrive?: () => void;
  onDisconnectDrive?: () => void;
  onRefreshDrive?: () => void;
  onUploadAllToDrive?: () => void;
  onDownloadAllFromDrive?: () => void;
  onStopDriveSync?: () => void;
  onPlayOrDownloadDriveTrack?: (key: string, autoPlay: boolean) => void;
  onDeleteAllDriveFiles?: () => Promise<void> | void;
}

type OfflineTab = 'all' | 'cached' | 'imported';

export function OfflineLibrarySection({
  items,
  playlists,
  uploadTarget,
  currentTrack,
  isPlaying,
  favoriteKeys,
  importing,
  importProgress,
  storageStatus,
  onRequestPersistStorage,
  onUploadTargetChange,
  onImportFiles,
  onImportDetectedTracks,
  onSyncAllToPlaylist,
  onPlayToggle,
  onPlayAll,
  onToggleFavorite,
  onAddToPlaylist,
  onAddMultipleToPlaylist,
  onBatchUpdateMeta,
  onBatchExportZip,
  onBatchDeleteOffline,
  onOpenDetails,
  onRemoveOffline,
  onCleanNames,
  onRemoveDuplicates,
  cleaningNames = false,
  searchQuery: externalQuery,
  onSearchQueryChange,
  isSignedIn = false,
  userEmail = null,
  syncError = null,
  onSignInGoogle,
  offlineSyncState = null,
  pendingCloudCount = 0,
  onDownloadPendingCloud,
  onRefreshCloudSync,
  onExportAllBackupZip,
  onImportBackupZip,
  remoteOnlyLocalItems = [],
  driveConnected = false,
  driveConnecting = false,
  driveError = null,
  driveItemCount = 0,
  drivePendingUploadCount = 0,
  drivePendingDownloadCount = 0,
  driveAvailableKeys,
  driveBusyKey = null,
  driveSyncState = null,
  onConnectDrive,
  onDisconnectDrive,
  onRefreshDrive,
  onUploadAllToDrive,
  onDownloadAllFromDrive,
  onStopDriveSync,
  onPlayOrDownloadDriveTrack,
  onDeleteAllDriveFiles,
}: OfflineLibrarySectionProps) {
  const [tab, setTab] = useState<OfflineTab>('all');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [localQuery, setLocalQuery] = useState('');
  const [sortBy, setSortBy] = useState<TrackListSort>('date_desc');
  const [isDragging, setIsDragging] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<FolderScanResult | null>(null);
  const [selectedScanIds, setSelectedScanIds] = useState<Set<string>>(() => new Set());
  const [activeScanFolder, setActiveScanFolder] = useState<string>('all');
  const [splitBySubfolder, setSplitBySubfolder] = useState(false);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [showDuplicatesPanel, setShowDuplicatesPanel] = useState(false);
  const [removingDupes, setRemovingDupes] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [showBatchEdit, setShowBatchEdit] = useState(false);
  const [batchGenre, setBatchGenre] = useState('');
  const [batchArtist, setBatchArtist] = useState('');
  const [batchAlbum, setBatchAlbum] = useState('');
  const [batchBusy, setBatchBusy] = useState<'meta' | 'zip' | 'delete' | null>(null);
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
  const [confirmClearDrive, setConfirmClearDrive] = useState(false);
  const [clearingDrive, setClearingDrive] = useState(false);

  const searchQuery = externalQuery !== undefined ? externalQuery : localQuery;
  const setSearchQuery = (val: string) => {
    if (onSearchQueryChange) onSearchQueryChange(val);
    else setLocalQuery(val);
  };

  const fileRef = useRef<HTMLInputElement | null>(null);
  const folderRef = useRef<HTMLInputElement | null>(null);
  const backupZipRef = useRef<HTMLInputElement | null>(null);

  const totalBytes = items.reduce((acc, i) => acc + i.sizeBytes, 0);
  const cachedCount = items.filter((i) => !i.isImported).length;
  const importedCount = items.filter((i) => i.isImported).length;

  const availableFolders = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      if (!item.isImported) continue;
      const alb = (item.track.album || '').trim();
      if (!alb || alb === 'Biblioteca Local') continue;
      map.set(alb, (map.get(alb) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'));
  }, [items]);

  const tabScopedCount = useMemo(() => {
    return items.filter((i) => {
      if (tab === 'cached' && i.isImported) return false;
      if (tab === 'imported' && !i.isImported) return false;
      if (folderFilter !== 'all') {
        return i.isImported && (i.track.album || '').trim() === folderFilter;
      }
      return true;
    }).length;
  }, [items, tab, folderFilter]);

  const filtered = useMemo(() => {
    const base = items.filter((i) => {
      if (tab === 'cached' && i.isImported) return false;
      if (tab === 'imported' && !i.isImported) return false;
      if (folderFilter !== 'all' && !(i.isImported && (i.track.album || '').trim() === folderFilter)) {
        return false;
      }
      if (searchQuery.trim() && !matchesTrackSearch(i.track, searchQuery)) return false;
      return true;
    });
    return sortTracksByOption(base, sortBy, (i) => i.track, (i) => i.savedAt);
  }, [items, tab, folderFilter, searchQuery, sortBy]);

  const filteredTracks = useMemo(() => filtered.map((i) => i.track), [filtered]);

  const duplicateReport = useMemo(
    () =>
      findDuplicateTracks(
        items,
        (i) => i.track,
        (i) => i.key,
        (i) => (i.artworkObjectUrl ? 10000000 : 0) + i.sizeBytes
      ),
    [items]
  );

  const handleConfirmRemoveDuplicates = async () => {
    if (!onRemoveDuplicates || duplicateReport.duplicateKeys.size === 0) return;
    setRemovingDupes(true);
    try {
      await onRemoveDuplicates(Array.from(duplicateReport.duplicateKeys));
      setShowDuplicatesPanel(false);
    } finally {
      setRemovingDupes(false);
    }
  };

  const selectedItems = useMemo(
    () => items.filter((i) => selectedKeys.has(i.key)),
    [items, selectedKeys]
  );

  const toggleSelectKey = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    const visibleKeys = filtered.map((i) => i.key);
    const allSelected = visibleKeys.length > 0 && visibleKeys.every((k) => selectedKeys.has(k));
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        for (const k of visibleKeys) next.delete(k);
      } else {
        for (const k of visibleKeys) next.add(k);
      }
      return next;
    });
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedKeys(new Set());
    setShowBatchEdit(false);
    setConfirmBatchDelete(false);
  };

  const handleApplyBatchEdit = async () => {
    if (!onBatchUpdateMeta || selectedKeys.size === 0) return;
    if (!batchGenre.trim() && !batchArtist.trim() && !batchAlbum.trim()) return;
    setBatchBusy('meta');
    try {
      await onBatchUpdateMeta(Array.from(selectedKeys), {
        genre: batchGenre,
        artist: batchArtist,
        album: batchAlbum,
      });
      setBatchGenre('');
      setBatchArtist('');
      setBatchAlbum('');
      setShowBatchEdit(false);
    } finally {
      setBatchBusy(null);
    }
  };

  const handleBatchZip = async () => {
    if (!onBatchExportZip || selectedKeys.size === 0) return;
    setBatchBusy('zip');
    try {
      await onBatchExportZip(Array.from(selectedKeys));
    } finally {
      setBatchBusy(null);
    }
  };

  const handleBatchDelete = async () => {
    if (!onBatchDeleteOffline || selectedKeys.size === 0) return;
    setBatchBusy('delete');
    try {
      await onBatchDeleteOffline(Array.from(selectedKeys));
      exitSelectMode();
    } finally {
      setBatchBusy(null);
      setConfirmBatchDelete(false);
    }
  };

  const hasOfflineNamed = playlists.some(
    (p) => p.name.trim().toLowerCase() === 'offline'
  );
  const hasHiamNamed = playlists.some(
    (p) => p.name.trim().toLowerCase() === 'hiam 2027'
  );

  const openScanPreview = (result: FolderScanResult) => {
    setScanResult(result);
    setSelectedScanIds(new Set(result.tracks.map((t) => t.id)));
    setActiveScanFolder('all');
    setSplitBySubfolder(result.folderCounts.length > 1);
  };

  const handleFolderInputChange = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setScanning(true);
    try {
      const entries = Array.from(fileList).map((file) => ({
        file,
        relativePath:
          (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
      }));
      const result = scanFilesFromEntries(entries);
      openScanPreview(result);
    } finally {
      setScanning(false);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDragging(false);
  };

  const handleDrop = async (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (importing || scanning) return;
    setScanning(true);
    try {
      const entries = await extractDroppedFilesWithPaths(e.dataTransfer);
      if (entries.length === 0) return;
      const hasFolder = entries.some((en) => en.relativePath.includes('/'));
      if (hasFolder || entries.length > 5) {
        const result = scanFilesFromEntries(entries);
        openScanPreview(result);
      } else {
        onImportFiles(entries.map((en) => en.file));
      }
    } finally {
      setScanning(false);
    }
  };

  const visibleScanTracks = useMemo(() => {
    if (!scanResult) return [];
    if (activeScanFolder === 'all') return scanResult.tracks;
    return scanResult.tracks.filter((t) => t.folderName === activeScanFolder);
  }, [scanResult, activeScanFolder]);

  const selectedScanTracks = useMemo(() => {
    if (!scanResult) return [];
    return scanResult.tracks.filter((t) => selectedScanIds.has(t.id));
  }, [scanResult, selectedScanIds]);

  const toggleScanTrack = (id: string) => {
    setSelectedScanIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleScanFolderSelection = (folderName: string) => {
    if (!scanResult) return;
    const idsInFolder =
      folderName === 'all'
        ? scanResult.tracks.map((t) => t.id)
        : scanResult.tracks.filter((t) => t.folderName === folderName).map((t) => t.id);
    const allSelected = idsInFolder.every((id) => selectedScanIds.has(id));
    setSelectedScanIds((prev) => {
      const next = new Set(prev);
      for (const id of idsInFolder) {
        if (allSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  const handleConfirmFolderImport = async () => {
    if (selectedScanTracks.length === 0 || importing) return;
    await onImportDetectedTracks(selectedScanTracks, splitBySubfolder);
    setScanResult(null);
    setSelectedScanIds(new Set());
  };

  return (
    <section
      className="space-y-6"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Cloud Offline Sync Banner */}
      {!isSignedIn && onSignInGoogle ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-[#3B82F6]/30 bg-[#11141C] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3 min-w-0">
            <Cloud className="mt-0.5 h-5 w-5 shrink-0 text-[#60A5FA]" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#FFFFFF]">
                Sincronize suas músicas offline em todos os aparelhos
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-[#9CA3AF]">
                Entre com sua conta Google para baixar automaticamente suas músicas offline do catálogo no celular, tablet e computador.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onSignInGoogle}
            className="flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap"
          >
            <LogIn className="h-4 w-4" />
            Entrar com Google
          </button>
        </div>
      ) : isSignedIn && offlineSyncState?.active ? (
        <div className="rounded-2xl border border-[#3B82F6]/35 bg-[#11141C] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="flex min-w-0 items-center gap-2 font-medium text-[#FFFFFF]">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#60A5FA]" />
              <span className="truncate">
                Sincronizando offline: {offlineSyncState.currentTitle || 'preparando...'}
              </span>
            </span>
            <span className="shrink-0 font-mono text-[#60A5FA] tabular-nums">
              {offlineSyncState.done}/{offlineSyncState.total}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-[#2563EB] transition-all duration-200"
              style={{
                width: `${
                  offlineSyncState.total > 0
                    ? Math.min(100, Math.round((offlineSyncState.done / offlineSyncState.total) * 100))
                    : 0
                }%`,
              }}
            />
          </div>
        </div>
      ) : isSignedIn && pendingCloudCount > 0 ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-[#3B82F6]/30 bg-[#11141C] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <Cloud className="h-5 w-5 shrink-0 text-[#60A5FA]" />
            <p className="text-xs text-[#D1D5DB]">
              <span className="font-mono font-semibold text-[#60A5FA] tabular-nums">
                {pendingCloudCount}
              </span>{' '}
              {pendingCloudCount === 1
                ? 'música offline da sua conta ainda não está neste aparelho.'
                : 'músicas offline da sua conta ainda não estão neste aparelho.'}
            </p>
          </div>
          {onDownloadPendingCloud && (
            <button
              type="button"
              onClick={onDownloadPendingCloud}
              className="flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Baixar pendentes
            </button>
          )}
        </div>
      ) : isSignedIn && syncError ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-red-500/35 bg-red-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3 min-w-0">
            <Cloud className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-red-200">
                Sincronização interrompida{userEmail ? ` · ${userEmail}` : ''}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-red-200/85">
                {syncError}
              </p>
            </div>
          </div>
          {onRefreshCloudSync && (
            <button
              type="button"
              onClick={onRefreshCloudSync}
              className="flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-red-400/40 bg-red-500/20 px-3.5 py-2 text-xs font-semibold text-red-100 hover:bg-red-500/30 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Tentar novamente
            </button>
          )}
        </div>
      ) : isSignedIn ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#0B0D12] px-4 py-2.5 text-xs text-[#9CA3AF]">
          <span className="flex items-center gap-2 min-w-0">
            <Cloud className="h-4 w-4 shrink-0 text-emerald-400" />
            <span className="truncate">
              Sincronização offline ativa{userEmail ? ` · ${userEmail}` : ''}
            </span>
          </span>
          {(onRefreshCloudSync || onDownloadPendingCloud) && (
            <button
              type="button"
              onClick={onRefreshCloudSync || onDownloadPendingCloud}
              className="inline-flex items-center gap-1.5 font-medium text-[#60A5FA] hover:underline shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Verificar nuvem
            </button>
          )}
        </div>
      ) : null}

      {/* Google Drive Cross-Device MP3 Sync Card */}
      {isSignedIn && onConnectDrive && (
        <div className="rounded-2xl border border-[#3B82F6]/30 bg-[#11141C] p-4 space-y-3">
          {!driveConnected ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3 min-w-0">
                <Cloud className="mt-0.5 h-5 w-5 shrink-0 text-[#60A5FA]" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#FFFFFF]">
                    Sincronizar MP3s locais pelo Google Drive
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#9CA3AF]">
                    {userEmail
                      ? `Sua conta (${userEmail}) permanece conectada até você sair. Por segurança do navegador, ao recarregar a página confirme em 1 clique para reativar YouTube e Google Drive com o mesmo e-mail.`
                      : 'Salve seus MP3s e capas na pasta "Acervo Sonoro Offline" do seu Google Drive (15 GB grátis) para baixar e tocar automaticamente em qualquer aparelho.'}
                  </p>
                  {driveError && (
                    <p className="mt-1.5 text-xs font-medium text-red-300">{driveError}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={driveConnecting}
                onClick={onConnectDrive}
                className="flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 whitespace-nowrap"
              >
                {driveConnecting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Cloud className="h-4 w-4" />
                )}
                {driveConnecting
                  ? 'Conectando...'
                  : driveError
                    ? 'Reconectar (mesmo e-mail)'
                    : 'Reativar Drive e YouTube'}
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Cloud className="h-4 w-4 shrink-0 text-emerald-400" />
                    <p className="text-xs font-semibold text-[#FFFFFF]">
                      Google Drive conectado
                    </p>
                    <span className="font-mono text-[11px] text-[#60A5FA] tabular-nums">
                      · {driveItemCount} no Drive
                    </span>
                    {drivePendingUploadCount > 0 && (
                      <span className="font-mono text-[11px] text-[#D1D5DB] tabular-nums">
                        · {drivePendingUploadCount} para enviar
                      </span>
                    )}
                    {drivePendingDownloadCount > 0 && (
                      <span className="font-mono text-[11px] text-emerald-300 tabular-nums">
                        · {drivePendingDownloadCount} para baixar
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#9CA3AF]">
                    Pasta: <span className="text-[#D1D5DB]">Acervo Sonoro Offline</span> · Novos MP3s importados sobem automaticamente enquanto conectado.
                  </p>
                  {driveError && (
                    <p className="text-xs font-medium text-red-300">{driveError}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {drivePendingDownloadCount > 0 && onDownloadAllFromDrive && !driveSyncState && (
                    <button
                      type="button"
                      onClick={onDownloadAllFromDrive}
                      className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Baixar tudo ({drivePendingDownloadCount})
                    </button>
                  )}
                  {drivePendingUploadCount > 0 && onUploadAllToDrive && !driveSyncState && (
                    <button
                      type="button"
                      onClick={onUploadAllToDrive}
                      className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#3B82F6]/45 bg-[#2563EB]/15 px-3.5 py-2 text-xs font-semibold text-[#60A5FA] hover:bg-[#2563EB]/25 whitespace-nowrap"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Enviar para o Drive ({drivePendingUploadCount})
                    </button>
                  )}
                  {onRefreshDrive && !driveSyncState && (
                    <button
                      type="button"
                      onClick={onRefreshDrive}
                      className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 text-xs font-medium text-[#D1D5DB] hover:border-white/25 hover:text-white whitespace-nowrap"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Atualizar
                    </button>
                  )}
                  {onDeleteAllDriveFiles && driveItemCount > 0 && !driveSyncState && (
                    <button
                      type="button"
                      onClick={() => setConfirmClearDrive(true)}
                      title="Apagar músicas da pasta Acervo Sonoro Offline no Google Drive"
                      className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-300 hover:bg-red-500/20 whitespace-nowrap"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Limpar Drive
                    </button>
                  )}
                  {onDisconnectDrive && (
                    <button
                      type="button"
                      onClick={onDisconnectDrive}
                      className="rounded-lg px-2.5 py-2 text-[11px] font-medium text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white whitespace-nowrap"
                    >
                      Desconectar
                    </button>
                  )}
                </div>
              </div>

              {driveSyncState && (
                <div className="space-y-2 border-t border-white/[0.06] pt-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex min-w-0 items-center gap-2 font-medium text-[#FFFFFF]">
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#60A5FA]" />
                      <span className="truncate">
                        {driveSyncState.mode === 'upload' ? 'Enviando para o Drive:' : 'Baixando do Drive:'}{' '}
                        {driveSyncState.currentTitle || 'preparando...'}
                      </span>
                    </span>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="font-mono text-[#60A5FA] tabular-nums">
                        {driveSyncState.done}/{driveSyncState.total}
                      </span>
                      {onStopDriveSync && (
                        <button
                          type="button"
                          onClick={onStopDriveSync}
                          className="rounded-md border border-white/[0.15] px-2 py-0.5 text-[11px] font-medium text-[#D1D5DB] hover:bg-white/[0.08] hover:text-white"
                        >
                          Parar
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full rounded-full bg-[#2563EB] transition-all duration-200"
                      style={{
                        width: `${
                          driveSyncState.total > 0
                            ? Math.min(100, Math.round((driveSyncState.done / driveSyncState.total) * 100))
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      <div
        className={`flex flex-col gap-5 rounded-2xl border p-4 sm:p-6 transition-colors ${
          isDragging
            ? 'border-[#3B82F6] bg-[#2563EB]/10'
            : 'border-white/[0.08] bg-[#11141C]'
        }`}
      >
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <h1 className="flex items-center gap-2 font-display text-xl font-bold text-[#FFFFFF] sm:gap-2.5 sm:text-3xl">
              <HardDrive className="h-5 w-5 shrink-0 text-[#60A5FA] sm:h-7 sm:w-7" />
              Offline &amp; Meus MP3s
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-[#9CA3AF]">
              <span className="font-mono tabular-nums text-[#60A5FA]">{items.length}</span>{' '}
              {items.length === 1 ? 'faixa salva' : 'faixas salvas'} no dispositivo
              <span aria-hidden="true"> · </span>
              <span className="font-mono tabular-nums">{formatBytes(totalBytes)}</span> ocupados · Envie arquivos ou pastas inteiras e o app identifica automaticamente todas as músicas dentro delas.
            </p>
            {storageStatus && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                {storageStatus.persisted ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-emerald-400">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                    Armazenamento permanente ativo neste aparelho
                  </span>
                ) : (
                  <>
                    <span className="text-[#9CA3AF]">
                      Seus uploads ficam salvos neste aparelho mesmo após fechar o app.
                    </span>
                    {storageStatus.supported && onRequestPersistStorage && (
                      <button
                        type="button"
                        onClick={onRequestPersistStorage}
                        className="font-medium text-[#60A5FA] hover:underline"
                      >
                        Proteger contra limpeza automática
                      </button>
                    )}
                  </>
                )}
                {storageStatus.quotaBytes > 0 && (
                  <span className="text-[#6B7280] font-mono tabular-nums">
                    · Espaço disponível: {formatBytes(Math.max(0, storageStatus.quotaBytes - storageStatus.usageBytes))}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {filteredTracks.length > 0 && (
              <button
                type="button"
                onClick={() => onPlayAll(filteredTracks)}
                className="flex items-center gap-2 rounded-lg border border-white/[0.14] bg-[#050505] px-3.5 py-2.5 text-xs font-semibold text-[#FFFFFF] transition-colors hover:border-[#3B82F6]/60 hover:text-[#60A5FA] whitespace-nowrap shrink-0"
              >
                <Play className="h-4 w-4 fill-current" />
                Tocar tudo
              </button>
            )}
            {onCleanNames && importedCount > 0 && (
              <button
                type="button"
                disabled={cleaningNames}
                onClick={onCleanNames}
                title="Remover trechos como (MP3 320K), (kondzilla.com) e (Clipe Oficial) dos títulos salvos"
                className="flex items-center gap-1.5 rounded-lg border border-white/[0.14] bg-[#050505] px-3 py-2.5 text-xs font-medium text-[#FFFFFF] transition-colors hover:border-[#3B82F6]/60 hover:text-[#60A5FA] disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {cleaningNames ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4 text-[#60A5FA]" />
                )}
                Limpar nomes
              </button>
            )}

            {/* Hidden folder input */}
            <input
              ref={folderRef}
              type="file"
              multiple
              {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
              className="hidden"
              onChange={(e) => {
                handleFolderInputChange(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={importing || scanning}
              onClick={() => folderRef.current?.click()}
              className="flex items-center gap-2 rounded-lg border border-[#3B82F6]/50 bg-[#2563EB]/12 px-3.5 py-2.5 text-xs font-semibold text-[#60A5FA] transition-colors hover:bg-[#2563EB]/20 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {scanning ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FolderUp className="h-4 w-4" />
              )}
              {scanning ? 'Analisando pasta...' : 'Importar pasta'}
            </button>

            {/* Hidden audio files input */}
            <input
              ref={fileRef}
              type="file"
              multiple
              accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac,.aac,.opus"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onImportFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            {/* Hidden backup ZIP input */}
            {onImportBackupZip && (
              <input
                ref={backupZipRef}
                type="file"
                accept=".zip,application/zip"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onImportBackupZip(file);
                    e.target.value = '';
                  }
                }}
              />
            )}

            <button
              type="button"
              disabled={importing || scanning}
              onClick={() => fileRef.current?.click()}
              className="flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Upload className="h-4 w-4" />
              {importing ? 'Importando...' : 'Importar MP3'}
            </button>
          </div>
        </div>

        {(onExportAllBackupZip || onImportBackupZip) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3 text-xs">
            <span className="text-[#9CA3AF]">
              Transferir MP3s locais entre celular e notebook:
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {onExportAllBackupZip && items.length > 0 && (
                <button
                  type="button"
                  disabled={importing || scanning}
                  onClick={onExportAllBackupZip}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-1.5 text-[11px] font-medium text-[#D1D5DB] transition-colors hover:border-[#3B82F6]/60 hover:text-white disabled:opacity-50 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5 text-[#60A5FA]" />
                  Exportar backup (ZIP)
                </button>
              )}
              {onImportBackupZip && (
                <button
                  type="button"
                  disabled={importing || scanning}
                  onClick={() => backupZipRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-1.5 text-[11px] font-medium text-[#D1D5DB] transition-colors hover:border-[#3B82F6]/60 hover:text-white disabled:opacity-50 whitespace-nowrap"
                >
                  <FolderUp className="h-3.5 w-3.5 text-[#60A5FA]" />
                  Restaurar ZIP
                </button>
              )}
            </div>
          </div>
        )}

        {/* Drag cue when dragging a folder over */}
        {isDragging && (
          <div className="rounded-xl border border-dashed border-[#3B82F6] bg-[#050505]/60 px-4 py-5 text-center text-xs font-medium text-[#60A5FA]">
            Solte suas pastas ou arquivos MP3 aqui para detectar todas as músicas automaticamente
          </div>
        )}

        {/* Live import progress bar */}
        {importing && importProgress && importProgress.total > 0 && (
          <div className="rounded-xl border border-[#3B82F6]/30 bg-[#050505] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-medium text-[#FFFFFF]">
                Importando: {importProgress.currentName}
              </span>
              <span className="shrink-0 font-mono text-[#60A5FA] tabular-nums">
                {importProgress.current}/{importProgress.total}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="h-full rounded-full bg-[#2563EB] transition-all duration-200"
                style={{
                  width: `${Math.min(100, Math.round((importProgress.current / importProgress.total) * 100))}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Auto-destination playlist bar */}
        <div className="flex flex-col gap-3 border-t border-white/[0.06] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <label
              htmlFor="offline-upload-target"
              className="flex items-center gap-1.5 text-xs font-medium text-[#D1D5DB]"
            >
              <ListMusic className="h-3.5 w-3.5 text-[#60A5FA]" />
              Enviar uploads automaticamente para:
            </label>
            <select
              id="offline-upload-target"
              value={uploadTarget}
              onChange={(e) => onUploadTargetChange(e.target.value)}
              className="rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-1.5 text-xs font-medium text-[#FFFFFF] focus:border-[#3B82F6] focus:outline-none"
            >
              {!hasOfflineNamed && (
                <option value={OFFLINE_TARGET_AUTO}>Playlist &ldquo;Offline&rdquo; (automática)</option>
              )}
              {!hasHiamNamed && (
                <option value={OFFLINE_TARGET_HIAM}>Playlist &ldquo;Hiam 2027&rdquo; (criar)</option>
              )}
              {playlists.map((pl) => (
                <option key={pl.id} value={pl.id}>
                  {pl.name} ({pl.tracks.length})
                </option>
              ))}
            </select>
          </div>

          {items.length > 0 && (
            <button
              type="button"
              onClick={onSyncAllToPlaylist}
              className="text-left text-[11px] font-medium text-[#60A5FA] hover:underline whitespace-nowrap shrink-0 sm:text-right"
            >
              Adicionar todas as salvas nessa playlist
            </button>
          )}
        </div>
      </div>

      {/* Detected Folder Scan Preview Panel */}
      {scanResult && (
        <div className="rounded-2xl border border-[#3B82F6]/40 bg-[#0B0D12] p-5 shadow-xl space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 text-[#60A5FA]">
                <Folder className="h-4 w-4 shrink-0" />
                <h2 className="font-display text-base font-bold text-[#FFFFFF] truncate">
                  {scanResult.rootFolderName}
                </h2>
              </div>
              <p className="text-xs text-[#9CA3AF]">
                <span className="font-mono text-[#60A5FA] tabular-nums">
                  {scanResult.tracks.length}
                </span>{' '}
                {scanResult.tracks.length === 1 ? 'música encontrada' : 'músicas encontradas'} em{' '}
                <span className="font-mono tabular-nums">{scanResult.folderCounts.length}</span>{' '}
                {scanResult.folderCounts.length === 1 ? 'pasta' : 'pastas'}
                <span aria-hidden="true"> · </span>
                <span className="font-mono tabular-nums">{formatBytes(scanResult.totalBytes)}</span>
                {scanResult.coversFound > 0 && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="inline-flex items-center gap-1 text-emerald-400">
                      <ImageIcon className="h-3 w-3" />
                      {scanResult.coversFound} capa(s) detectada(s)
                    </span>
                  </>
                )}
                {scanResult.ignoredCount > 0 && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span>
                      {scanResult.ignoredCount} arquivo(s) não musical(is) ignorado(s)
                    </span>
                  </>
                )}
                {scanResult.oversizedCount > 0 && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="text-[#60A5FA]">
                      {scanResult.oversizedCount} acima de 80 MB ignorado(s)
                    </span>
                  </>
                )}
              </p>
            </div>
            <button
              type="button"
              disabled={importing}
              onClick={() => setScanResult(null)}
              aria-label="Fechar prévia da pasta"
              className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {scanResult.tracks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/[0.12] px-4 py-8 text-center space-y-1.5">
              <Music className="mx-auto h-7 w-7 text-[#6B7280]" />
              <p className="text-xs font-medium text-[#D1D5DB]">
                Nenhuma música encontrada dentro desta pasta.
              </p>
              <p className="text-[11px] text-[#9CA3AF]">
                Formatos aceitos: MP3, M4A, WAV, OGG, FLAC, AAC, WEBM e OPUS.
              </p>
            </div>
          ) : (
            <>
              {/* Subfolder filter chips */}
              {scanResult.folderCounts.length > 1 && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveScanFolder('all')}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      activeScanFolder === 'all'
                        ? 'border-[#3B82F6] bg-[#2563EB]/15 text-[#60A5FA]'
                        : 'border-white/[0.08] bg-[#11141C] text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    Todas as pastas ({scanResult.tracks.length})
                  </button>
                  {scanResult.folderCounts.map((fc) => (
                    <button
                      key={fc.folder}
                      type="button"
                      onClick={() => setActiveScanFolder(fc.folder)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        activeScanFolder === fc.folder
                          ? 'border-[#3B82F6] bg-[#2563EB]/15 text-[#60A5FA]'
                          : 'border-white/[0.08] bg-[#11141C] text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      <Folder className="h-3 w-3" />
                      {fc.folder} ({fc.count})
                    </button>
                  ))}
                </div>
              )}

              {/* Detected tracks list */}
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#9CA3AF]">
                <button
                  type="button"
                  onClick={() => toggleScanFolderSelection(activeScanFolder)}
                  className="font-medium text-[#60A5FA] hover:underline"
                >
                  Marcar / desmarcar {activeScanFolder === 'all' ? 'todas' : `"${activeScanFolder}"`}
                </button>
                <span className="font-mono tabular-nums">
                  {selectedScanTracks.length} selecionada(s)
                </span>
              </div>

              <div className="max-h-60 overflow-y-auto rounded-xl border border-white/[0.08] bg-[#050505] divide-y divide-white/[0.05]">
                {visibleScanTracks.map((t) => {
                  const checked = selectedScanIds.has(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleScanTrack(t.id)}
                      className="flex w-full items-center gap-3 px-3.5 py-2 text-left transition-colors hover:bg-white/[0.04]"
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          checked
                            ? 'border-[#3B82F6] bg-[#2563EB] text-white'
                            : 'border-white/25 bg-transparent'
                        }`}
                      >
                        {checked && <Check className="h-3 w-3 stroke-[3]" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-[#FFFFFF]">{t.title}</p>
                        <p className="truncate text-[11px] text-[#9CA3AF]">
                          {t.artist}
                          <span aria-hidden="true"> · </span>
                          <span>{t.folderName}</span>
                          {t.inferredGenre !== 'Importada' && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="text-[#60A5FA]/90">{t.inferredGenre}</span>
                            </>
                          )}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-[#6B7280] tabular-nums">
                        {formatBytes(t.sizeBytes)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Options & Confirm Import */}
              <div className="flex flex-col gap-3 border-t border-white/[0.08] pt-3 sm:flex-row sm:items-center sm:justify-between">
                {scanResult.folderCounts.length > 1 ? (
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-[#D1D5DB]">
                    <input
                      type="checkbox"
                      checked={splitBySubfolder}
                      onChange={(e) => setSplitBySubfolder(e.target.checked)}
                      className="h-4 w-4 rounded border-white/20 accent-[#2563EB]"
                    />
                    Criar uma playlist para cada subpasta encontrada
                  </label>
                ) : (
                  <span className="text-[11px] text-[#9CA3AF]">
                    As músicas serão adicionadas à playlist selecionada acima.
                  </span>
                )}

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={importing}
                    onClick={() => setScanResult(null)}
                    className="rounded-lg px-3.5 py-2 text-xs font-medium text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={importing || selectedScanTracks.length === 0}
                    onClick={handleConfirmFolderImport}
                    className="flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {importing ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <FolderUp className="h-4 w-4" />
                    )}
                    Importar {selectedScanTracks.length} música(s)
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Duplicate Tracks Banner */}
      {duplicateReport.totalDuplicates > 0 && onRemoveDuplicates && (
        <div className="rounded-xl border border-[#3B82F6]/40 bg-[#2563EB]/10 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white">
                {duplicateReport.totalDuplicates} música(s) repetida(s) encontrada(s) na biblioteca offline
              </p>
              <p className="text-[11px] text-[#BFDBFE]/85">
                O app mantém automaticamente a melhor cópia (com capa ou maior qualidade) e remove apenas as duplicadas.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowDuplicatesPanel((v) => !v)}
                className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/[0.08]"
              >
                {showDuplicatesPanel ? 'Ocultar lista' : 'Ver repetidas'}
              </button>
              <button
                type="button"
                disabled={removingDupes}
                onClick={handleConfirmRemoveDuplicates}
                className="flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
              >
                {removingDupes && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Remover {duplicateReport.totalDuplicates}
              </button>
            </div>
          </div>

          {showDuplicatesPanel && (
            <div className="max-h-48 overflow-y-auto rounded-lg border border-white/[0.08] bg-[#050505] divide-y divide-white/[0.05]">
              {duplicateReport.groups.map((g) => (
                <div key={g.signature} className="px-3 py-2 text-xs flex items-center justify-between gap-3">
                  <span className="truncate text-white">{g.label}</span>
                  <span className="shrink-0 font-mono text-[11px] text-[#60A5FA] tabular-nums">
                    {g.duplicates.length + 1}x (remover {g.duplicates.length})
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Filter Tabs + Folder filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'all' as OfflineTab, label: `Todas (${items.length})` },
            { id: 'cached' as OfflineTab, label: `Salvas do catálogo (${cachedCount})` },
            { id: 'imported' as OfflineTab, label: `Meus MP3 importados (${importedCount})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                if (t.id === 'cached') setFolderFilter('all');
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'bg-[#2563EB]/15 text-[#60A5FA]'
                  : 'text-[#9CA3AF] hover:bg-white/[0.05] hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {items.length > 0 && (
            <button
              type="button"
              onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                selectMode
                  ? 'border-[#3B82F6] bg-[#2563EB]/20 text-[#60A5FA]'
                  : 'border-white/[0.1] bg-[#050505] text-[#D1D5DB] hover:border-white/25 hover:text-white'
              }`}
            >
              <CheckSquare className="h-3.5 w-3.5" />
              {selectMode ? 'Sair da seleção' : 'Selecionar vários'}
            </button>
          )}

          {tab !== 'cached' && availableFolders.length > 0 && (
            <div className="flex items-center gap-2">
              <Folder className="h-3.5 w-3.5 text-[#9CA3AF]" />
              <select
                value={folderFilter}
                onChange={(e) => setFolderFilter(e.target.value)}
                aria-label="Filtrar por pasta"
                className="rounded-lg border border-white/[0.1] bg-[#050505] px-2.5 py-1 text-xs text-[#D1D5DB] focus:border-[#3B82F6] focus:outline-none"
              >
                <option value="all">Todas as pastas</option>
                {availableFolders.map(([name, count]) => (
                  <option key={name} value={name}>
                    {name} ({count})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Search & Sort Bar */}
      {items.length > 0 && (
        <ListFilterSortBar
          query={searchQuery}
          onQueryChange={setSearchQuery}
          sortBy={sortBy}
          onSortChange={setSortBy}
          placeholder="Pesquisar nas músicas offline por título, artista, gênero ou pasta..."
          totalCount={tabScopedCount}
          visibleCount={filtered.length}
        />
      )}

      {/* Batch Selection Toolbar */}
      {selectMode && filtered.length > 0 && (
        <div className="rounded-xl border border-[#3B82F6]/35 bg-[#11141C] p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleSelectAllVisible}
                className="flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#050505] px-2.5 py-1.5 text-xs font-medium text-[#D1D5DB] hover:border-[#3B82F6]/50 hover:text-white"
              >
                {filtered.every((i) => selectedKeys.has(i.key)) ? (
                  <CheckSquare className="h-3.5 w-3.5 text-[#60A5FA]" />
                ) : (
                  <Square className="h-3.5 w-3.5 text-[#9CA3AF]" />
                )}
                Marcar visíveis ({filtered.length})
              </button>
              <span className="font-mono text-xs text-[#60A5FA] tabular-nums">
                {selectedItems.length} selecionada(s)
              </span>
              {selectedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedKeys(new Set())}
                  className="text-xs text-[#9CA3AF] hover:text-white"
                >
                  Limpar
                </button>
              )}
            </div>

            {selectedItems.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {onAddMultipleToPlaylist && (
                  <button
                    type="button"
                    onClick={() => onAddMultipleToPlaylist(selectedItems.map((i) => i.track))}
                    className="flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/[0.1]"
                  >
                    <ListMusic className="h-3.5 w-3.5 text-[#60A5FA]" />
                    Playlist
                  </button>
                )}
                {onBatchUpdateMeta && (
                  <button
                    type="button"
                    onClick={() => setShowBatchEdit((v) => !v)}
                    className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      showBatchEdit
                        ? 'border-[#3B82F6] bg-[#2563EB]/20 text-[#60A5FA]'
                        : 'border-white/[0.12] bg-white/[0.04] text-white hover:bg-white/[0.1]'
                    }`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Editar tags
                  </button>
                )}
                {onBatchExportZip && (
                  <button
                    type="button"
                    disabled={batchBusy !== null}
                    onClick={handleBatchZip}
                    className="flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
                  >
                    {batchBusy === 'zip' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    ZIP
                  </button>
                )}
                {onBatchDeleteOffline &&
                  (confirmBatchDelete ? (
                    <div className="flex items-center gap-1 pl-1">
                      <button
                        type="button"
                        disabled={batchBusy !== null}
                        onClick={handleBatchDelete}
                        className="flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-60"
                      >
                        {batchBusy === 'delete' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Confirmar ({selectedItems.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmBatchDelete(false)}
                        className="rounded-lg px-2 py-1.5 text-xs text-[#9CA3AF] hover:text-white"
                      >
                        Não
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmBatchDelete(true)}
                      className="flex items-center gap-1.5 rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Excluir
                    </button>
                  ))}
              </div>
            )}
          </div>

          {showBatchEdit && selectedItems.length > 0 && (
            <div className="rounded-lg border border-white/[0.08] bg-[#050505] p-3 space-y-2.5">
              <p className="text-[11px] text-[#9CA3AF]">
                Preencha apenas os campos que deseja aplicar em todas as{' '}
                <strong className="text-white">{selectedItems.length}</strong> música(s) selecionadas. Campos em branco não serão alterados.
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={batchGenre}
                  onChange={(e) => setBatchGenre(e.target.value)}
                  placeholder="Novo gênero (ex.: Funk)"
                  className="rounded-lg border border-white/[0.1] bg-[#11141C] px-3 py-1.5 text-xs text-white placeholder:text-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
                />
                <input
                  type="text"
                  value={batchArtist}
                  onChange={(e) => setBatchArtist(e.target.value)}
                  placeholder="Novo artista"
                  className="rounded-lg border border-white/[0.1] bg-[#11141C] px-3 py-1.5 text-xs text-white placeholder:text-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
                />
                <input
                  type="text"
                  value={batchAlbum}
                  onChange={(e) => setBatchAlbum(e.target.value)}
                  placeholder="Nova pasta / álbum"
                  className="rounded-lg border border-white/[0.1] bg-[#11141C] px-3 py-1.5 text-xs text-white placeholder:text-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowBatchEdit(false)}
                  className="rounded-lg px-3 py-1.5 text-xs text-[#9CA3AF] hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={
                    batchBusy === 'meta' ||
                    (!batchGenre.trim() && !batchArtist.trim() && !batchAlbum.trim())
                  }
                  onClick={handleApplyBatchEdit}
                  className="flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
                >
                  {batchBusy === 'meta' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Aplicar nas {selectedItems.length}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/[0.12] px-6 py-14 text-center space-y-3">
          {pendingCloudCount > 0 || remoteOnlyLocalItems.length > 0 ? (
            <>
              <Cloud className="mx-auto h-9 w-9 text-[#60A5FA]" strokeWidth={1.5} />
              <h2 className="font-display text-lg font-semibold text-[#FFFFFF]">
                Suas músicas estão na sua conta
              </h2>
              <p className="mx-auto max-w-md text-xs leading-relaxed text-[#9CA3AF]">
                {pendingCloudCount > 0
                  ? `Encontramos ${pendingCloudCount} música(s) do catálogo prontas para baixar automaticamente neste aparelho.`
                  : `Encontramos ${remoteOnlyLocalItems.length} MP3(s) local(is) salvo(s) em outro aparelho. Exporte o backup ZIP no outro dispositivo e clique em "Restaurar ZIP" aqui para trazer os áudios com todas as capas e pastas.`}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {pendingCloudCount > 0 && onDownloadPendingCloud && (
                  <button
                    type="button"
                    onClick={onDownloadPendingCloud}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Baixar da nuvem ({pendingCloudCount})
                  </button>
                )}
                {remoteOnlyLocalItems.length > 0 && onImportBackupZip && (
                  <button
                    type="button"
                    onClick={() => backupZipRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#3B82F6]/45 bg-[#2563EB]/12 px-4 py-2 text-xs font-semibold text-[#60A5FA] hover:bg-[#2563EB]/20"
                  >
                    <FolderUp className="h-3.5 w-3.5" />
                    Restaurar backup ZIP
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <FolderUp className="mx-auto h-9 w-9 text-[#6B7280]" strokeWidth={1.5} />
              <h2 className="font-display text-lg font-semibold text-[#FFFFFF]">
                {tab === 'imported'
                  ? 'Nenhum MP3 importado ainda'
                  : tab === 'cached'
                    ? 'Nenhuma música do catálogo salva offline'
                    : 'Sua biblioteca offline está vazia'}
              </h2>
              <p className="mx-auto max-w-md text-xs leading-relaxed text-[#9CA3AF]">
                {isSignedIn
                  ? `Conectado como ${userEmail || 'sua conta'}. Use a mesma conta Google nos outros aparelhos para sincronizar Favoritos, Playlists e músicas offline do catálogo.`
                  : 'Entre com sua conta Google para sincronizar músicas offline do catálogo entre aparelhos, ou clique em "Importar pasta" / "Importar MP3" para adicionar arquivos deste dispositivo.'}
              </p>
            </>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-white/[0.08] bg-[#11141C] divide-y divide-white/[0.05]">
          {filtered.map((item) => {
            const k = item.key;
            const isCurrent = currentTrack ? trackKey(currentTrack) === k : false;
            const isFav = favoriteKeys.has(k);
            const showFolder =
              item.isImported &&
              item.track.album &&
              item.track.album !== 'Biblioteca Local' &&
              item.track.album !== 'Importados';
            const isSelected = selectedKeys.has(k);
            return (
              <div
                key={k}
                onClick={() =>
                  selectMode ? toggleSelectKey(k) : onPlayToggle(item.track, filteredTracks)
                }
                className={`group flex cursor-pointer items-center gap-3 px-3 py-2.5 transition-colors ${
                  isSelected
                    ? 'bg-[#2563EB]/16'
                    : isCurrent
                      ? 'bg-[#2563EB]/10'
                      : 'hover:bg-white/[0.04]'
                }`}
              >
                {selectMode && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSelectKey(k);
                    }}
                    aria-label={isSelected ? `Desmarcar ${item.track.title}` : `Selecionar ${item.track.title}`}
                    className={`shrink-0 rounded p-0.5 transition-colors ${
                      isSelected ? 'text-[#60A5FA]' : 'text-[#6B7280] hover:text-white'
                    }`}
                  >
                    {isSelected ? (
                      <CheckSquare className="h-4.5 w-4.5" />
                    ) : (
                      <Square className="h-4.5 w-4.5" />
                    )}
                  </button>
                )}
                <div
                  className={`relative h-10 w-10 shrink-0 overflow-hidden rounded-md bg-[#0B0D12] ${
                    isCurrent ? 'ring-1 ring-[#3B82F6]' : ''
                  }`}
                >
                  <CoverArt
                    src={item.artworkObjectUrl || item.track.artworkUrl}
                    alt={item.track.title}
                    className="h-full w-full object-cover"
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <p
                    className={`truncate text-sm font-medium ${
                      isCurrent ? 'text-[#60A5FA]' : 'text-[#FFFFFF]'
                    }`}
                  >
                    {item.track.title}
                  </p>
                  <p className="truncate text-xs text-[#9CA3AF]">
                    {item.track.artist}
                    {showFolder && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>{item.track.album}</span>
                      </>
                    )}
                    <span aria-hidden="true"> · </span>
                    <span>{item.isImported ? 'Importada' : 'Catálogo offline'}</span>
                  </p>
                </div>

                <div className="hidden w-16 shrink-0 text-right font-mono text-[11px] text-[#9CA3AF] tabular-nums sm:block">
                  {formatBytes(item.sizeBytes)}
                </div>

                <div className="hidden w-12 shrink-0 text-right font-mono text-xs text-[#9CA3AF] tabular-nums sm:block">
                  {formatDuration(item.track.duration)}
                </div>

                <div
                  className="flex shrink-0 items-center gap-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(item.track)}
                    title={isFav ? 'Remover dos favoritos' : 'Favoritar'}
                    className={`rounded-md p-1.5 transition-colors hover:bg-white/[0.08] ${
                      isFav ? 'text-[#60A5FA]' : 'text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    <Heart className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenDetails(item.track)}
                    title="Editar título, artista, gênero e capa"
                    className="rounded-md p-1.5 text-[#9CA3AF] hover:bg-white/[0.08] hover:text-white transition-colors"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddToPlaylist(item.track)}
                    title="Adicionar à playlist"
                    className="rounded-md p-1.5 text-[#9CA3AF] hover:bg-white/[0.08] hover:text-white transition-colors"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                  {confirmDeleteKey === item.key ? (
                    <div className="flex items-center gap-1 pl-1">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteKey(null);
                          onRemoveOffline(item.key);
                        }}
                        className="rounded-md bg-red-500/20 px-2 py-1 text-[11px] font-semibold text-red-300 hover:bg-red-500/35"
                      >
                        Remover
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteKey(null)}
                        className="rounded-md px-1.5 py-1 text-[11px] text-[#9CA3AF] hover:text-white"
                      >
                        Não
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteKey(item.key)}
                      title="Remover do armazenamento offline"
                      aria-label={`Remover ${item.track.title} do offline`}
                      className="rounded-md p-1.5 text-[#9CA3AF] hover:bg-red-500/15 hover:text-red-400 transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {isSignedIn && remoteOnlyLocalItems.length > 0 && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B0D12] p-4 sm:p-5 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-2.5">
              <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[#60A5FA]" />
              <div>
                <h2 className="text-sm font-semibold text-[#FFFFFF]">
                  Arquivos locais em outro aparelho ({remoteOnlyLocalItems.length})
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-[#9CA3AF]">
                  {driveConnected
                    ? drivePendingDownloadCount > 0
                      ? 'As faixas disponíveis no Google Drive podem ser tocadas e baixadas direto abaixo.'
                      : 'Conecte o Google Drive no outro aparelho e clique em "Enviar para o Drive" para liberar a reprodução aqui automaticamente.'
                    : 'Conecte o Google Drive acima para sincronizar e tocar automaticamente aqui, ou use "Restaurar ZIP" para importar manualmente.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!driveConnected && onConnectDrive && (
                <button
                  type="button"
                  disabled={driveConnecting}
                  onClick={onConnectDrive}
                  className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60 whitespace-nowrap"
                >
                  {driveConnecting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Cloud className="h-3.5 w-3.5" />
                  )}
                  Conectar Drive
                </button>
              )}
              {onImportBackupZip && (
                <button
                  type="button"
                  onClick={() => backupZipRef.current?.click()}
                  className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[#3B82F6]/45 bg-[#2563EB]/12 px-3.5 py-2 text-xs font-semibold text-[#60A5FA] hover:bg-[#2563EB]/20 whitespace-nowrap"
                >
                  <FolderUp className="h-3.5 w-3.5" />
                  Restaurar ZIP
                </button>
              )}
            </div>
          </div>
          <div className="divide-y divide-white/[0.06]">
            {remoteOnlyLocalItems.map((rem) => {
              const inDrive = Boolean(driveAvailableKeys?.has(rem.key));
              const busy = driveBusyKey === rem.key;
              return (
                <div
                  key={rem.key}
                  className="flex items-center justify-between gap-3 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-[#D1D5DB]">{rem.title}</p>
                    <p className="truncate text-[11px] text-[#6B7280]">
                      {rem.artist}
                      {rem.album ? ` · ${rem.album}` : ''}
                      <span>
                        {inDrive
                          ? ' · Disponível no Google Drive'
                          : ' · No outro aparelho (arquivo local)'}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="hidden font-mono text-[11px] text-[#6B7280] tabular-nums sm:inline">
                      {formatBytes(rem.sizeBytes)}
                    </span>
                    {inDrive && onPlayOrDownloadDriveTrack && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onPlayOrDownloadDriveTrack(rem.key, true)}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[#2563EB] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60 whitespace-nowrap"
                        >
                          {busy ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Play className="h-3 w-3 fill-current" />
                          )}
                          Tocar
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onPlayOrDownloadDriveTrack(rem.key, false)}
                          title="Baixar para ouvir offline"
                          aria-label={`Baixar ${rem.title} do Google Drive`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.12] bg-[#11141C] text-[#D1D5DB] hover:border-[#3B82F6]/60 hover:text-white disabled:opacity-60"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                    {!inDrive && (
                      <span className="font-mono text-[11px] text-[#6B7280] tabular-nums sm:hidden">
                        {formatBytes(rem.sizeBytes)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Mandatory Confirmation Modal before deleting files from Google Drive */}
      {confirmClearDrive && onDeleteAllDriveFiles && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-t-2xl border border-white/[0.12] bg-[#11141C] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-2xl sm:pb-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-[#FFFFFF]">
                  Apagar músicas do Google Drive?
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#9CA3AF]">
                  Isso vai remover permanentemente <strong className="text-white">{driveItemCount}</strong> música(s) e suas capas da pasta &ldquo;Acervo Sonoro Offline&rdquo; no seu Google Drive. Os arquivos que já estão salvos neste aparelho não serão apagados.
                </p>
              </div>
              <button
                type="button"
                disabled={clearingDrive}
                onClick={() => setConfirmClearDrive(false)}
                aria-label="Fechar confirmação"
                className="rounded-lg p-1 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={clearingDrive}
                onClick={() => setConfirmClearDrive(false)}
                className="rounded-lg border border-white/[0.12] px-4 py-2 text-xs font-medium text-[#D1D5DB] hover:bg-white/[0.06] hover:text-white disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={clearingDrive}
                onClick={async () => {
                  setClearingDrive(true);
                  try {
                    await onDeleteAllDriveFiles();
                    setConfirmClearDrive(false);
                  } finally {
                    setClearingDrive(false);
                  }
                }}
                className="flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-60"
              >
                {clearingDrive && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Confirmar exclusão
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
