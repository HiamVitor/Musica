import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Heart,
  ListMusic,
  Loader2,
  Lock,
  Globe,
  EyeOff,
  X,
  Youtube,
} from 'lucide-react';
import {
  clearYouTubeToken,
  getCachedYouTubeToken,
  getFirebaseAuthErrorInfo,
  requestYouTubeAccessToken,
} from '../firebase/config.ts';
import type { MusicTrack } from '../types.ts';
import {
  YouTubeApiError,
  addVideoToYouTubePlaylist,
  findOrCreateYouTubePlaylist,
  likeYouTubeVideo,
  listExistingPlaylistVideoIds,
  parsePastedSongList,
  resolveItemToYouTubeVideo,
  tracksToExportItems,
  type YouTubeExportItemInput,
  type YouTubePlaylistSummary,
  type YouTubePrivacyStatus,
} from '../utils/youtubeApi.ts';

interface YouTubeExportModalProps {
  isOpen: boolean;
  defaultName?: string;
  sourceLabel?: string;
  tracks: MusicTrack[];
  initialTab?: 'tracks' | 'paste';
  onClose: () => void;
  onSuccessToast?: (message: string) => void;
}

type ExportStage = 'configure' | 'confirm' | 'running' | 'done';

type ItemStatus =
  | 'pending'
  | 'searching'
  | 'adding'
  | 'added'
  | 'skipped_duplicate'
  | 'not_found'
  | 'error';

interface ItemProgress {
  key: string;
  label: string;
  resolvedTitle?: string;
  videoId?: string;
  status: ItemStatus;
  liked?: boolean;
  message?: string;
}

function GoogleIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="h-4 w-4 shrink-0"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

const PRIVACY_OPTIONS: Array<{
  id: YouTubePrivacyStatus;
  label: string;
  icon: typeof Lock;
}> = [
  { id: 'private', label: 'Privada', icon: Lock },
  { id: 'unlisted', label: 'Não listada', icon: EyeOff },
  { id: 'public', label: 'Pública', icon: Globe },
];

export function YouTubeExportModal({
  isOpen,
  defaultName = 'Hiam 2027',
  sourceLabel,
  tracks,
  initialTab,
  onClose,
  onSuccessToast,
}: YouTubeExportModalProps) {
  const [tab, setTab] = useState<'tracks' | 'paste'>('tracks');
  const [playlistName, setPlaylistName] = useState(defaultName);
  const [privacyStatus, setPrivacyStatus] = useState<YouTubePrivacyStatus>('private');
  const [alsoLike, setAlsoLike] = useState(true);
  const [pastedText, setPastedText] = useState('');

  const [token, setToken] = useState<string | null>(() => getCachedYouTubeToken());
  const [accountEmail, setAccountEmail] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  const [stage, setStage] = useState<ExportStage>('configure');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [unauthorizedDomain, setUnauthorizedDomain] = useState<string | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [progress, setProgress] = useState<ItemProgress[]>([]);
  const [targetPlaylist, setTargetPlaylist] = useState<YouTubePlaylistSummary | null>(null);
  const [playlistCreated, setPlaylistCreated] = useState(false);

  const cancelRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    cancelRef.current = false;
    setStage('configure');
    setErrorMsg(null);
    setUnauthorizedDomain(null);
    setProgress([]);
    setTargetPlaylist(null);
    setPlaylistCreated(false);
    setPlaylistName(defaultName.trim() || 'Hiam 2027');
    setToken(getCachedYouTubeToken());
    if (initialTab) {
      setTab(initialTab);
    } else {
      setTab(tracks.length > 0 ? 'tracks' : 'paste');
    }
  }, [isOpen, defaultName, tracks.length, initialTab]);

  const trackItems = useMemo(() => tracksToExportItems(tracks), [tracks]);
  const pastedItems = useMemo(() => parsePastedSongList(pastedText), [pastedText]);
  const activeItems: YouTubeExportItemInput[] = tab === 'tracks' ? trackItems : pastedItems;

  const summaryCounts = useMemo(() => {
    let added = 0;
    let skipped = 0;
    let notFound = 0;
    let errors = 0;
    let liked = 0;
    for (const p of progress) {
      if (p.status === 'added') added++;
      else if (p.status === 'skipped_duplicate') skipped++;
      else if (p.status === 'not_found') notFound++;
      else if (p.status === 'error') errors++;
      if (p.liked) liked++;
    }
    return { added, skipped, notFound, errors, liked };
  }, [progress]);

  if (!isOpen) return null;

  const handleConnectGoogle = async (forceConsent = false) => {
    setConnecting(true);
    setErrorMsg(null);
    setUnauthorizedDomain(null);
    try {
      const { user, accessToken } = await requestYouTubeAccessToken(forceConsent);
      setToken(accessToken);
      setAccountEmail(user.email || user.displayName || null);
    } catch (err) {
      const info = getFirebaseAuthErrorInfo(err);
      console.error('YouTube OAuth error:', info.code, err);
      if (info.isUnauthorizedDomain) {
        setUnauthorizedDomain(info.domain || window.location.hostname || null);
      }
      setErrorMsg(
        info.code === 'unknown'
          ? 'Não foi possível conectar ao YouTube. Permita pop-ups no navegador e aceite a permissão solicitada.'
          : info.message
      );
    } finally {
      setConnecting(false);
    }
  };

  const handleProceedToConfirm = () => {
    setErrorMsg(null);
    const cleanName = playlistName.trim();
    if (!cleanName) {
      setErrorMsg('Informe o nome da playlist (por exemplo: Hiam 2027).');
      return;
    }
    if (activeItems.length === 0) {
      setErrorMsg(
        tab === 'paste'
          ? 'Cole pelo menos um nome de música ou link do YouTube (um por linha).'
          : 'Nenhuma música selecionada para enviar.'
      );
      return;
    }
    if (activeItems.length > 50) {
      setErrorMsg('Envie até 50 músicas por vez para respeitar o limite diário do YouTube.');
      return;
    }
    setStage('confirm');
  };

  const executeExport = async () => {
    setErrorMsg(null);
    let activeToken = token || getCachedYouTubeToken();
    if (!activeToken) {
      setStage('configure');
      setErrorMsg('Conecte sua conta Google para enviar a lista ao YouTube.');
      return;
    }

    cancelRef.current = false;
    setStage('running');
    const initialProgress: ItemProgress[] = activeItems.map((it) => ({
      key: it.key,
      label: it.label,
      status: 'pending',
    }));
    setProgress(initialProgress);

    const updateItem = (idx: number, patch: Partial<ItemProgress>) => {
      setProgress((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
    };

    try {
      const { playlist, created } = await findOrCreateYouTubePlaylist(
        activeToken,
        playlistName.trim(),
        privacyStatus,
        'Playlist criada pelo Acervo Sonoro'
      );
      setTargetPlaylist(playlist);
      setPlaylistCreated(created);

      const existingIds = created
        ? new Set<string>()
        : await listExistingPlaylistVideoIds(activeToken, playlist.id);

      let addedCount = 0;

      for (let i = 0; i < activeItems.length; i++) {
        if (cancelRef.current) break;
        const item = activeItems[i];
        updateItem(i, { status: 'searching' });

        const resolved = await resolveItemToYouTubeVideo(item);
        if (!resolved) {
          updateItem(i, {
            status: 'not_found',
            message: 'Não encontrado no YouTube',
          });
          continue;
        }

        const displayTitle = resolved.artist
          ? `${resolved.artist} — ${resolved.title}`
          : resolved.title;

        if (existingIds.has(resolved.videoId)) {
          let didLike = false;
          if (alsoLike) {
            try {
              await likeYouTubeVideo(activeToken, resolved.videoId);
              didLike = true;
            } catch {
              // Ignore individual like failure on duplicate
            }
          }
          updateItem(i, {
            status: 'skipped_duplicate',
            videoId: resolved.videoId,
            resolvedTitle: displayTitle,
            liked: didLike,
            message: 'Já estava na playlist',
          });
          continue;
        }

        updateItem(i, {
          status: 'adding',
          videoId: resolved.videoId,
          resolvedTitle: displayTitle,
        });

        try {
          await addVideoToYouTubePlaylist(activeToken, playlist.id, resolved.videoId);
          existingIds.add(resolved.videoId);
          addedCount += 1;

          let didLike = false;
          if (alsoLike) {
            try {
              await likeYouTubeVideo(activeToken, resolved.videoId);
              didLike = true;
            } catch {
              // Like error shouldn't abort playlist addition
            }
          }

          updateItem(i, {
            status: 'added',
            videoId: resolved.videoId,
            resolvedTitle: displayTitle,
            liked: didLike,
          });
        } catch (err) {
          if (err instanceof YouTubeApiError && (err.status === 401 || err.status === 403)) {
            throw err;
          }
          updateItem(i, {
            status: 'error',
            videoId: resolved.videoId,
            resolvedTitle: displayTitle,
            message: err instanceof Error ? err.message : 'Erro ao adicionar vídeo',
          });
        }
      }

      setStage('done');
      if (onSuccessToast) {
        onSuccessToast(
          `Playlist "${playlist.title}" atualizada no YouTube (${addedCount} adicionada(s)).`
        );
      }
    } catch (err) {
      if (err instanceof YouTubeApiError && err.status === 401) {
        clearYouTubeToken();
        setToken(null);
        setStage('configure');
        setErrorMsg(err.message);
        return;
      }
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível atualizar a playlist no YouTube.'
      );
      setStage('done');
    }
  };

  const privacyLabel =
    PRIVACY_OPTIONS.find((o) => o.id === privacyStatus)?.label || 'Privada';

  const canClose = stage !== 'running';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="yt-export-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && canClose) onClose();
      }}
    >
      <div className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-white/[0.1] bg-[#0B0D12] shadow-2xl sm:max-h-[90vh] sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] px-4 py-3.5 sm:gap-4 sm:px-6 sm:py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-500/15 text-red-400">
              <Youtube className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="yt-export-title"
                className="font-display text-lg font-bold text-[#FFFFFF] truncate"
              >
                Enviar lista para o YouTube
              </h2>
              <p className="text-xs text-[#9CA3AF] truncate">
                {sourceLabel || 'Cria a playlist e adiciona os vídeos direto na sua conta'}
              </p>
            </div>
          </div>
          {canClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4 sm:px-6 sm:py-5 sm:space-y-5">
          {errorMsg && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <div className="min-w-0 flex-1 space-y-2">
                <p>{errorMsg}</p>
                {unauthorizedDomain && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.12] bg-[#050505] px-2.5 py-1.5">
                    <span className="truncate font-mono text-[11px] text-[#60A5FA]">
                      {unauthorizedDomain}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard
                          ?.writeText(unauthorizedDomain)
                          .then(() => {
                            setCopiedDomain(true);
                            setTimeout(() => setCopiedDomain(false), 2000);
                          })
                          .catch(() => {});
                      }}
                      className="flex shrink-0 items-center gap-1 rounded bg-white/[0.1] px-2 py-1 text-[10px] font-medium text-white hover:bg-[#2563EB]"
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
                )}
                {token && stage === 'configure' && (
                  <button
                    type="button"
                    onClick={() => handleConnectGoogle(true)}
                    className="font-semibold text-[#60A5FA] hover:underline"
                  >
                    Reconectar com o Google
                  </button>
                )}
              </div>
            </div>
          )}

          {stage === 'configure' && (
            <>
              {/* Account Connection Card */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#11141C] px-4 py-3">
                {token ? (
                  <>
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#FFFFFF]">YouTube conectado</p>
                        {accountEmail && (
                          <p className="truncate text-[11px] text-[#9CA3AF]">{accountEmail}</p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleConnectGoogle(true)}
                      disabled={connecting}
                      className="text-[11px] font-medium text-[#9CA3AF] hover:text-white"
                    >
                      Trocar conta
                    </button>
                  </>
                ) : (
                  <>
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-medium text-[#FFFFFF]">
                        Conecte sua conta do YouTube
                      </p>
                      <p className="text-[11px] text-[#9CA3AF]">
                        Necessário apenas para criar a playlist e curtir os vídeos.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleConnectGoogle(false)}
                      disabled={connecting}
                      className="inline-flex items-center gap-2 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-[#1F2937] shadow-sm transition-colors hover:bg-gray-100 disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      {connecting ? (
                        <Loader2 className="h-4 w-4 animate-spin text-[#1F2937]" />
                      ) : (
                        <GoogleIcon />
                      )}
                      Entrar com o Google
                    </button>
                  </>
                )}
              </div>

              {/* Playlist Name */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="yt-playlist-name"
                    className="text-xs font-medium text-[#D1D5DB]"
                  >
                    Nome da playlist no YouTube
                  </label>
                  {playlistName.trim() !== 'Hiam 2027' && (
                    <button
                      type="button"
                      onClick={() => setPlaylistName('Hiam 2027')}
                      className="text-[11px] font-medium text-[#60A5FA] hover:underline"
                    >
                      Usar &ldquo;Hiam 2027&rdquo;
                    </button>
                  )}
                </div>
                <input
                  id="yt-playlist-name"
                  type="text"
                  value={playlistName}
                  onChange={(e) => setPlaylistName(e.target.value)}
                  maxLength={150}
                  placeholder="Ex: Hiam 2027"
                  className="w-full rounded-lg border border-white/[0.12] bg-[#050505] px-3.5 py-2.5 text-sm text-[#FFFFFF] placeholder-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
                />
                <p className="text-[11px] text-[#9CA3AF]">
                  Se uma playlist com esse nome já existir na sua conta, os vídeos serão adicionados nela sem duplicar.
                </p>
              </div>

              {/* Privacy Selector */}
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#D1D5DB]">Visibilidade da playlist</p>
                <div className="grid grid-cols-3 gap-2">
                  {PRIVACY_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = privacyStatus === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPrivacyStatus(opt.id)}
                        className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                          active
                            ? 'border-[#3B82F6] bg-[#2563EB]/12 text-[#60A5FA]'
                            : 'border-white/[0.08] bg-[#11141C] text-[#9CA3AF] hover:text-[#FFFFFF]'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Like / Favorites option */}
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/[0.08] bg-[#11141C] px-4 py-3">
                <input
                  type="checkbox"
                  checked={alsoLike}
                  onChange={(e) => setAlsoLike(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-white/20 accent-[#2563EB]"
                />
                <div className="space-y-0.5">
                  <p className="flex items-center gap-1.5 text-xs font-medium text-[#FFFFFF]">
                    <Heart className="h-3.5 w-3.5 text-[#60A5FA]" />
                    Também curtir (favoritar) cada vídeo no YouTube
                  </p>
                  <p className="text-[11px] text-[#9CA3AF]">
                    Os vídeos também aparecerão em &ldquo;Vídeos marcados com Gostei&rdquo;.
                  </p>
                </div>
              </label>

              {/* Source Tabs */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 border-b border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setTab('tracks')}
                    className={`border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
                      tab === 'tracks'
                        ? 'border-[#3B82F6] text-[#60A5FA]'
                        : 'border-transparent text-[#9CA3AF] hover:text-[#FFFFFF]'
                    }`}
                  >
                    Da lista atual ({trackItems.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('paste')}
                    className={`border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
                      tab === 'paste'
                        ? 'border-[#3B82F6] text-[#60A5FA]'
                        : 'border-transparent text-[#9CA3AF] hover:text-[#FFFFFF]'
                    }`}
                  >
                    Colar lista ou links ({pastedItems.length})
                  </button>
                </div>

                {tab === 'tracks' ? (
                  trackItems.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-white/[0.12] px-4 py-6 text-center text-xs text-[#9CA3AF]">
                      Nenhuma música selecionada. Use a aba{' '}
                      <button
                        type="button"
                        onClick={() => setTab('paste')}
                        className="font-medium text-[#60A5FA] hover:underline"
                      >
                        Colar lista ou links
                      </button>{' '}
                      para digitar ou colar nomes de músicas.
                    </div>
                  ) : (
                    <div className="max-h-44 overflow-y-auto rounded-xl border border-white/[0.08] bg-[#050505] divide-y divide-white/[0.05]">
                      {trackItems.map((item) => (
                        <div
                          key={item.key}
                          className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs"
                        >
                          <span className="truncate text-[#E5E7EB]">{item.label}</span>
                          {item.knownVideoId ? (
                            <span className="shrink-0 text-[10px] font-medium text-emerald-400">
                              Link direto
                            </span>
                          ) : (
                            <span className="shrink-0 text-[10px] text-[#9CA3AF]">
                              Busca automática
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )
                ) : (
                  <div className="space-y-1.5">
                    <textarea
                      value={pastedText}
                      onChange={(e) => setPastedText(e.target.value)}
                      rows={5}
                      placeholder={
                        'Cole uma música ou link do YouTube por linha. Exemplo:\nLegião Urbana - Tempo Perdido\nDada Boladão - Surtada\nhttps://www.youtube.com/watch?v=...'
                      }
                      className="w-full resize-none rounded-xl border border-white/[0.12] bg-[#050505] px-3.5 py-2.5 text-xs text-[#FFFFFF] placeholder-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
                    />
                    <p className="text-[11px] text-[#9CA3AF]">
                      Aceita até 50 músicas por envio. Links diretos do YouTube entram sem precisar buscar.
                    </p>
                  </div>
                )}
              </div>
            </>
          )}

          {stage === 'confirm' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#3B82F6]/35 bg-[#2563EB]/10 p-4 space-y-2">
                <p className="text-sm font-semibold text-[#FFFFFF]">
                  Confirmar envio para o seu YouTube?
                </p>
                <ul className="space-y-1 text-xs text-[#D1D5DB]">
                  <li>
                    <span className="text-[#9CA3AF]">Playlist:</span>{' '}
                    <strong className="text-white">{playlistName.trim()}</strong> ({privacyLabel})
                  </li>
                  <li>
                    <span className="text-[#9CA3AF]">Total de itens:</span>{' '}
                    <strong className="font-mono text-white">{activeItems.length}</strong>
                  </li>
                  <li>
                    <span className="text-[#9CA3AF]">Curtir (favoritar) vídeos:</span>{' '}
                    <strong className="text-white">{alsoLike ? 'Sim' : 'Não'}</strong>
                  </li>
                </ul>
              </div>

              <div className="max-h-52 overflow-y-auto rounded-xl border border-white/[0.08] bg-[#050505] divide-y divide-white/[0.05]">
                {activeItems.map((item, idx) => (
                  <div key={item.key} className="flex items-center gap-2.5 px-3.5 py-2 text-xs">
                    <span className="w-5 shrink-0 font-mono text-[11px] text-[#6B7280] tabular-nums">
                      {idx + 1}.
                    </span>
                    <span className="truncate text-[#E5E7EB]">{item.label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(stage === 'running' || stage === 'done') && (
            <div className="space-y-4">
              {stage === 'done' && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#11141C] px-4 py-3">
                  <div className="space-y-0.5 text-xs">
                    <p className="font-semibold text-[#FFFFFF]">
                      {targetPlaylist
                        ? playlistCreated
                          ? `Playlist "${targetPlaylist.title}" criada!`
                          : `Playlist "${targetPlaylist.title}" atualizada!`
                        : 'Processamento finalizado'}
                    </p>
                    <p className="text-[#9CA3AF]">
                      {summaryCounts.added} adicionada(s)
                      {summaryCounts.skipped > 0 ? ` · ${summaryCounts.skipped} já existente(s)` : ''}
                      {alsoLike && summaryCounts.liked > 0
                        ? ` · ${summaryCounts.liked} curtida(s)`
                        : ''}
                      {summaryCounts.notFound > 0
                        ? ` · ${summaryCounts.notFound} não encontrada(s)`
                        : ''}
                    </p>
                  </div>
                  {targetPlaylist && (
                    <a
                      href={`https://www.youtube.com/playlist?list=${encodeURIComponent(targetPlaylist.id)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] whitespace-nowrap shrink-0"
                    >
                      Abrir no YouTube
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              )}

              <div className="max-h-64 overflow-y-auto rounded-xl border border-white/[0.08] bg-[#050505] divide-y divide-white/[0.05]">
                {progress.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[#E5E7EB]">
                        {item.resolvedTitle || item.label}
                      </p>
                      {item.message && (
                        <p className="text-[11px] text-[#9CA3AF]">{item.message}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {item.liked && (
                        <Heart className="h-3.5 w-3.5 fill-[#2563EB] text-[#60A5FA]" aria-label="Curtida" />
                      )}
                      {(item.status === 'searching' || item.status === 'adding') && (
                        <Loader2 className="h-4 w-4 animate-spin text-[#60A5FA]" />
                      )}
                      {item.status === 'added' && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
                          <Check className="h-3.5 w-3.5" />
                          Adicionada
                        </span>
                      )}
                      {item.status === 'skipped_duplicate' && (
                        <span className="text-[11px] text-[#9CA3AF]">Duplicada</span>
                      )}
                      {item.status === 'not_found' && (
                        <span className="text-[11px] text-[#60A5FA]">Não achou</span>
                      )}
                      {item.status === 'error' && (
                        <span className="text-[11px] text-red-400">Erro</span>
                      )}
                      {item.status === 'pending' && (
                        <span className="text-[11px] text-[#6B7280]">Na fila</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-white/[0.08] px-6 py-4">
          {stage === 'configure' && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg px-4 py-2 text-xs font-medium text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleProceedToConfirm}
                disabled={!token || activeItems.length === 0 || !playlistName.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-40"
              >
                <ListMusic className="h-4 w-4" />
                Revisar envio ({activeItems.length})
              </button>
            </>
          )}

          {stage === 'confirm' && (
            <>
              <button
                type="button"
                onClick={() => setStage('configure')}
                className="rounded-lg px-4 py-2 text-xs font-medium text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={executeExport}
                className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
              >
                <Youtube className="h-4 w-4" />
                Confirmar e enviar
              </button>
            </>
          )}

          {stage === 'running' && (
            <>
              <span className="text-xs text-[#9CA3AF]">Enviando vídeos para o YouTube...</span>
              <button
                type="button"
                onClick={() => {
                  cancelRef.current = true;
                }}
                className="rounded-lg border border-white/[0.12] px-4 py-2 text-xs font-medium text-[#D1D5DB] hover:bg-white/[0.06]"
              >
                Interromper
              </button>
            </>
          )}

          {stage === 'done' && (
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStage('configure')}
                className="rounded-lg border border-white/[0.12] px-4 py-2 text-xs font-medium text-[#D1D5DB] hover:bg-white/[0.06]"
              >
                Enviar mais
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
              >
                Concluir
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
