import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Folder,
  Loader2,
  Music,
  RotateCw,
  X,
} from 'lucide-react';
import type {
  BatchDownloadProgress,
  MusicTrack,
  ZipFolderLayout,
} from '../types.ts';
import {
  formatTotalDuration,
  groupTracksByLayout,
  sanitizeFolderPreview,
} from '../utils/format.ts';
import {
  exportClientZipBatch,
  isKnownStaticHost,
  markBackendAvailable,
} from '../utils/clientCatalog.ts';

interface DownloadModalProps {
  isOpen: boolean;
  defaultName: string;
  tracks: MusicTrack[];
  onClose: () => void;
  onBatchComplete?: (tracks: MusicTrack[]) => void;
}

const LAYOUT_OPTIONS: Array<{ id: ZipFolderLayout; label: string; example: string }> = [
  { id: 'genre', label: 'Por gênero', example: 'Rock/Artista - Música.mp3' },
  { id: 'genre_artist', label: 'Gênero / Artista', example: 'Rock/Artista/Música.mp3' },
  { id: 'artist_album', label: 'Artista / Álbum', example: 'Artista/Álbum/Música.mp3' },
  { id: 'year', label: 'Por ano', example: '2024/Artista - Música.mp3' },
];

export function DownloadModal({
  isOpen,
  defaultName,
  tracks,
  onClose,
  onBatchComplete,
}: DownloadModalProps) {
  const [archiveName, setArchiveName] = useState(defaultName);
  const [folderLayout, setFolderLayout] = useState<ZipFolderLayout>('genre');
  const [includeM3u, setIncludeM3u] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<BatchDownloadProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (isOpen) {
      setArchiveName(defaultName);
      setBusy(false);
      setProgress(null);
      setErrorMsg(null);
    }
    return () => {
      abortRef.current?.abort();
    };
  }, [isOpen, defaultName]);

  const activeTracks = useMemo(() => tracks.slice(0, 35), [tracks]);
  const folderGroups = useMemo(
    () => groupTracksByLayout(activeTracks, folderLayout),
    [activeTracks, folderLayout]
  );
  const rootFolder = sanitizeFolderPreview(archiveName);

  if (!isOpen) return null;

  const isTruncated = tracks.length > 35;

  const runBatchDownload = async (targetTracks: MusicTrack[]) => {
    if (targetTracks.length === 0) return;
    setBusy(true);
    setErrorMsg(null);
    const jobId = `dl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const controller = new AbortController();
    abortRef.current = controller;

    setProgress({
      jobId,
      status: 'preparing',
      total: targetTracks.length,
      completed: 0,
      currentTrack: 'Iniciando download em alta qualidade...',
      currentGenre: '',
      succeeded: 0,
      failed: 0,
      failedTracks: [],
      updatedAt: Date.now(),
    });

    const runClientZipFallback = async () => {
      const { blob, failedTracks, succeeded } = await exportClientZipBatch({
        tracks: targetTracks,
        archiveName: rootFolder,
        folderLayout,
        includeM3u,
        jobId,
        signal: controller.signal,
        onProgress: (p) => setProgress(p),
      });
      if (succeeded === 0) {
        throw new Error('Não foi possível baixar as faixas diretamente no navegador.');
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${rootFolder}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setProgress({
        jobId,
        status: 'done',
        total: targetTracks.length,
        completed: targetTracks.length,
        currentTrack: 'Arquivo ZIP salvo no seu dispositivo!',
        currentGenre: '',
        succeeded,
        failed: failedTracks.length,
        failedTracks,
        updatedAt: Date.now(),
      });
      if (onBatchComplete) onBatchComplete(targetTracks);
    };

    const useStaticOnly = isKnownStaticHost();
    const pollInterval = useStaticOnly
      ? 0
      : window.setInterval(async () => {
          try {
            const res = await fetch(`/api/download/progress/${encodeURIComponent(jobId)}`);
            if (res.ok) {
              const data = (await res.json()) as BatchDownloadProgress;
              setProgress(data);
            }
          } catch {
            // Ignore transient poll errors
          }
        }, 600);

    try {
      if (useStaticOnly) {
        await runClientZipFallback();
        return;
      }

      const payload = {
        archiveName: rootFolder,
        folderLayout,
        includeM3u,
        jobId,
        tracks: targetTracks.map((t) => ({
          id: t.id,
          source: t.source,
          title: t.title,
          artist: t.artist,
          album: t.album || rootFolder,
          genre: t.genre,
          year: t.year,
          archiveFile: t.archiveFile,
        })),
      };

      const res = await fetch('/api/download/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (res.status === 404 || res.status === 405) {
        markBackendAvailable(false);
        if (pollInterval) window.clearInterval(pollInterval);
        await runClientZipFallback();
        return;
      }

      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error || 'Falha ao gerar o pacote ZIP.');
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${rootFolder}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      // Final progress fetch to capture any failedTracks list
      try {
        const finalRes = await fetch(`/api/download/progress/${encodeURIComponent(jobId)}`);
        if (finalRes.ok) {
          const finalData = (await finalRes.json()) as BatchDownloadProgress;
          setProgress({
            ...finalData,
            status: 'done',
            completed: finalData.total,
            currentTrack: 'Arquivo ZIP salvo no seu dispositivo!',
          });
        } else {
          setProgress((prev) =>
            prev
              ? {
                  ...prev,
                  status: 'done',
                  completed: prev.total,
                  currentTrack: 'Arquivo ZIP salvo no seu dispositivo!',
                }
              : null
          );
        }
      } catch {
        setProgress((prev) =>
          prev
            ? {
                ...prev,
                status: 'done',
                completed: prev.total,
                currentTrack: 'Arquivo ZIP salvo no seu dispositivo!',
              }
            : null
        );
      }

      if (onBatchComplete) onBatchComplete(targetTracks);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setErrorMsg('Download cancelado.');
        setProgress(null);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Erro inesperado ao baixar o lote.');
      }
    } finally {
      window.clearInterval(pollInterval);
      abortRef.current = null;
      setBusy(false);
    }
  };

  const handleRetryFailed = () => {
    if (!progress?.failedTracks || progress.failedTracks.length === 0) return;
    const failedIds = new Set(progress.failedTracks.map((f) => `${f.source}:${f.id}`));
    const retryList = activeTracks.filter((t) => failedIds.has(`${t.source}:${t.id}`));
    if (retryList.length > 0) {
      runBatchDownload(retryList);
    }
  };

  const percent =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.completed / progress.total) * 100))
      : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div
        className="absolute inset-0 bg-black/75 backdrop-blur-xs"
        onClick={() => !busy && onClose()}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="download-modal-title"
        className="relative flex max-h-[92dvh] w-full max-w-xl flex-col rounded-t-2xl border border-white/[0.1] bg-[#11141C] shadow-2xl sm:max-h-[90vh] sm:rounded-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] px-4 py-3.5 sm:gap-4 sm:px-6 sm:py-5">
          <div>
            <h2 id="download-modal-title" className="font-display text-lg font-semibold text-[#FFFFFF]">
              Baixar lote em MP3 organizado
            </h2>
            <p className="mt-1 text-xs text-[#9CA3AF]">
              <span className="font-mono tabular-nums">{activeTracks.length}</span> faixa(s)
              <span aria-hidden="true"> · </span>
              <span className="font-mono tabular-nums">{folderGroups.length}</span> pasta(s)
              <span aria-hidden="true"> · </span>
              <span>{formatTotalDuration(activeTracks)}</span>
              <span aria-hidden="true"> · </span>
              <span>Capas ID3v2.3 embutidas</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Fechar"
            className="rounded-md p-1 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 sm:px-6 sm:py-5 sm:space-y-5">
          {isTruncated && (
            <p className="rounded-lg border border-[#3B82F6]/35 bg-[#2563EB]/15 px-3.5 py-2.5 text-xs text-[#BFDBFE]">
              Para manter a estabilidade do download, serão incluídas as primeiras 35 faixas neste arquivo ZIP.
            </p>
          )}

          <div>
            <label htmlFor="zip-name-input" className="block text-xs font-medium text-[#D1D5DB]">
              Nome do pacote e pasta principal
            </label>
            <input
              id="zip-name-input"
              type="text"
              value={archiveName}
              disabled={busy}
              onChange={(e) => setArchiveName(e.target.value)}
              maxLength={60}
              className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050505] px-3.5 py-2.5 text-sm text-[#FFFFFF] focus:border-[#3B82F6] focus:outline-none disabled:opacity-60"
            />
          </div>

          {/* Folder structure selector */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-[#D1D5DB]">Organização das pastas no ZIP</p>
            <div className="grid grid-cols-2 gap-2">
              {LAYOUT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={busy}
                  onClick={() => setFolderLayout(opt.id)}
                  className={`rounded-lg border px-3 py-2 text-left transition-colors disabled:opacity-60 ${
                    folderLayout === opt.id
                      ? 'border-[#3B82F6] bg-[#2563EB]/12 text-[#FFFFFF]'
                      : 'border-white/[0.08] bg-[#050505] text-[#D1D5DB] hover:border-white/20'
                  }`}
                >
                  <p className="text-xs font-semibold">{opt.label}</p>
                  <p className="mt-0.5 truncate font-mono text-[10px] text-[#9CA3AF]">
                    {opt.example}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-[#D1D5DB] cursor-pointer">
            <input
              type="checkbox"
              checked={includeM3u}
              disabled={busy}
              onChange={(e) => setIncludeM3u(e.target.checked)}
              className="h-4 w-4 rounded border-white/20 bg-[#050505] accent-[#2563EB]"
            />
            <span>Incluir playlist universal (.m3u8) compatível com VLC, AIMP e som automotivo</span>
          </label>

          {/* Folder tree preview */}
          <div>
            <p className="mb-2 text-xs font-medium text-[#9CA3AF]">Prévia das pastas no arquivo ZIP</p>
            <div className="max-h-48 overflow-y-auto rounded-lg border border-white/[0.08] bg-[#050505] p-3.5 font-mono text-xs text-[#D1D5DB] space-y-2">
              <div className="flex items-center gap-2 font-medium text-[#60A5FA]">
                <Folder className="h-4 w-4 shrink-0" />
                <span className="truncate">{rootFolder}/</span>
              </div>
              <div className="space-y-2 pl-5">
                {folderGroups.map((group) => (
                  <div key={group.folder} className="space-y-1">
                    <div className="flex items-center gap-2 text-[#FFFFFF]">
                      <Folder className="h-3.5 w-3.5 shrink-0 text-[#9CA3AF]" />
                      <span className="truncate">{group.folder}/</span>
                      <span className="text-[11px] text-[#6B7280] tabular-nums">({group.tracks.length})</span>
                    </div>
                    <div className="space-y-0.5 pl-5 text-[11px] text-[#9CA3AF]">
                      {group.tracks.slice(0, 2).map((t) => (
                        <div key={`${t.source}:${t.id}`} className="flex items-center gap-1.5 truncate">
                          <Music className="h-3 w-3 shrink-0 opacity-60" />
                          <span className="truncate">
                            {t.artist} - {t.title}.mp3
                          </span>
                        </div>
                      ))}
                      {group.tracks.length > 2 && (
                        <div className="pl-4 text-[#6B7280]">
                          + {group.tracks.length - 2} arquivo(s) MP3
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                {includeM3u && (
                  <div className="text-[11px] text-[#60A5FA]/90">
                    {sanitizeFolderPreview(archiveName)}.m3u8
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Progress & Retry */}
          {progress && (
            <div className="rounded-lg border border-white/[0.08] bg-[#0B0D12] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-2 font-medium text-[#FFFFFF] truncate">
                  {progress.status === 'done' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#60A5FA]" />
                  )}
                  <span className="truncate">{progress.currentTrack}</span>
                </span>
                <span className="font-mono text-[#60A5FA] tabular-nums shrink-0">{percent}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className={`h-full transition-all duration-300 ${
                    progress.status === 'done' ? 'bg-emerald-500' : 'bg-[#2563EB]'
                  }`}
                  style={{ width: `${percent}%` }}
                />
              </div>
              <p className="text-[11px] text-[#9CA3AF] tabular-nums">
                {progress.completed} de {progress.total} processadas
                {progress.failed > 0 ? ` · ${progress.failed} falha(s)` : ''}
              </p>

              {progress.status === 'done' && progress.failedTracks.length > 0 && (
                <div className="mt-2 rounded-md border border-[#3B82F6]/35 bg-[#2563EB]/15 p-3 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#BFDBFE]">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{progress.failedTracks.length} faixa(s) falharam</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleRetryFailed}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    Tentar novamente falhas
                  </button>
                </div>
              )}
            </div>
          )}

          {errorMsg && (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
              {errorMsg}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-white/[0.08] px-4 pt-3 pb-[max(0.9rem,env(safe-area-inset-bottom))] sm:gap-2.5 sm:px-6 sm:py-4">
          {busy ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2 text-xs font-medium text-red-300 hover:bg-red-500/20 whitespace-nowrap shrink-0"
            >
              Cancelar download
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-4 py-2 text-xs font-medium text-[#D1D5DB] hover:bg-white/[0.06] whitespace-nowrap shrink-0"
            >
              {progress?.status === 'done' ? 'Concluir' : 'Fechar'}
            </button>
          )}
          {!busy && progress?.status !== 'done' && (
            <button
              type="button"
              onClick={() => runBatchDownload(activeTracks)}
              disabled={activeTracks.length === 0}
              className="flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" />
              Baixar ZIP com capas
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
