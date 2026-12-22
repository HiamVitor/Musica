import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  HardDrive,
  HardDriveDownload,
  Heart,
  Loader2,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type { MusicTrack } from '../types.ts';
import { formatDuration } from '../utils/format.ts';
import { CoverArt } from './CoverArt.tsx';

interface TrackRowProps {
  track: MusicTrack;
  index?: number;
  selected: boolean;
  isFavorite: boolean;
  wasDownloaded: boolean;
  isCurrent: boolean;
  isPlaying: boolean;
  isDownloading: boolean;
  onToggleSelect: (track: MusicTrack) => void;
  onToggleFavorite: (track: MusicTrack) => void;
  onPlayToggle: (track: MusicTrack) => void;
  onAddToPlaylist?: (track: MusicTrack) => void;
  onOpenDetails: (track: MusicTrack) => void;
  onDownloadSingle: (track: MusicTrack) => void;
  onFindMp3?: (track: MusicTrack) => void;
  isSavedOffline?: boolean;
  isSavingOffline?: boolean;
  onToggleOffline?: (track: MusicTrack) => void;
  onRemoveFromPlaylist?: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}

export function TrackRow({
  track,
  selected,
  isFavorite,
  wasDownloaded,
  isCurrent,
  isPlaying,
  isDownloading,
  onToggleSelect,
  onToggleFavorite,
  onPlayToggle,
  onAddToPlaylist,
  onOpenDetails,
  onDownloadSingle,
  onFindMp3,
  isSavedOffline = false,
  isSavingOffline = false,
  onToggleOffline,
  onRemoveFromPlaylist,
  onMoveUp,
  onMoveDown,
}: TrackRowProps) {
  return (
    <div
      onClick={() => onPlayToggle(track)}
      className={`group flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 transition-colors duration-150 sm:gap-3 sm:px-3 sm:py-2.5 ${
        selected
          ? 'bg-[#2563EB]/15 ring-1 ring-[#3B82F6]/45'
          : isCurrent
            ? 'bg-[#2563EB]/10'
            : 'hover:bg-white/[0.04]'
      }`}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleSelect(track);
        }}
        aria-label={selected ? `Desmarcar ${track.title}` : `Selecionar ${track.title}`}
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
          selected
            ? 'border-[#3B82F6] bg-[#2563EB] text-white'
            : 'border-white/25 bg-transparent text-transparent hover:border-white/60'
        }`}
      >
        <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
      </button>

      <div
        className={`relative h-10 w-10 shrink-0 overflow-hidden rounded-md bg-[#0B0D12] ${
          isCurrent ? 'ring-1 ring-[#3B82F6]' : ''
        }`}
      >
        <CoverArt src={track.artworkUrl} alt={track.title} className="h-full w-full object-cover" />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <p
            title={track.title}
            className={`truncate text-sm font-medium ${isCurrent ? 'text-[#60A5FA]' : 'text-[#FFFFFF]'}`}
          >
            {track.title}
          </p>
          {wasDownloaded && (
            <span title="Já baixada" className="shrink-0 text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
            </span>
          )}
        </div>
        <p title={track.artist} className="truncate text-xs text-[#9CA3AF]">
          {track.artist}
        </p>
      </div>

      <div className="hidden w-36 shrink-0 truncate text-xs text-[#9CA3AF] md:block">
        <span>{track.genre}</span>
        <span aria-hidden="true"> · </span>
        <span className="text-[11px] opacity-75">
          {track.source === 'archive'
            ? 'Archive'
            : track.source === 'audius'
              ? 'Audius'
              : track.source === 'local'
                ? 'Local'
                : 'YouTube'}
        </span>
      </div>

      <div className="hidden w-12 shrink-0 text-right font-mono text-xs text-[#9CA3AF] tabular-nums sm:block">
        {track.year || '—'}
      </div>

      <div className="hidden w-12 shrink-0 text-right font-mono text-xs text-[#9CA3AF] tabular-nums sm:block">
        {formatDuration(track.duration)}
      </div>

      <div
        className="flex shrink-0 items-center gap-0.5"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => onToggleFavorite(track)}
          title={isFavorite ? 'Remover dos favoritos' : 'Favoritar'}
          aria-label={isFavorite ? `Remover ${track.title} dos favoritos` : `Favoritar ${track.title}`}
          className={`rounded-md p-1.5 transition-colors hover:bg-white/[0.08] ${
            isFavorite ? 'text-[#60A5FA]' : 'text-[#9CA3AF] hover:text-white'
          }`}
        >
          <Heart className={`h-3.5 w-3.5 ${isFavorite ? 'fill-current' : ''}`} />
        </button>
        {track.source !== 'youtube' && (
          <button
            type="button"
            onClick={() => onOpenDetails(track)}
            title="Detalhes e editar tags ID3"
            aria-label={`Editar tags de ${track.title}`}
            className="hidden sm:inline-flex rounded-md p-1.5 text-[#9CA3AF] hover:bg-white/[0.08] hover:text-white transition-colors"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>
        )}
        {onToggleOffline && (track.source === 'audius' || track.source === 'archive') && (
          <button
            type="button"
            onClick={() => onToggleOffline(track)}
            disabled={isSavingOffline}
            title={isSavedOffline ? 'Salva offline (clique para remover)' : 'Salvar no app para ouvir offline'}
            aria-label={isSavedOffline ? `Remover ${track.title} do offline` : `Salvar ${track.title} offline`}
            className={`rounded-md p-1.5 transition-colors hover:bg-white/[0.08] disabled:opacity-60 ${
              isSavedOffline ? 'text-emerald-400' : 'text-[#9CA3AF] hover:text-[#60A5FA]'
            }`}
          >
            {isSavingOffline ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : isSavedOffline ? (
              <HardDrive className="h-3.5 w-3.5" />
            ) : (
              <HardDriveDownload className="h-3.5 w-3.5" />
            )}
          </button>
        )}
        {onMoveUp && (
          <button
            type="button"
            onClick={onMoveUp}
            title="Mover para cima"
            aria-label="Mover para cima"
            className="rounded-md p-1.5 text-[#9CA3AF] hover:bg-white/[0.08] hover:text-white transition-colors"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
        )}
        {onMoveDown && (
          <button
            type="button"
            onClick={onMoveDown}
            title="Mover para baixo"
            aria-label="Mover para baixo"
            className="rounded-md p-1.5 text-[#9CA3AF] hover:bg-white/[0.08] hover:text-white transition-colors"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
        )}
        {onAddToPlaylist && (
          <button
            type="button"
            onClick={() => onAddToPlaylist(track)}
            title="Adicionar à playlist"
            aria-label={`Adicionar ${track.title} à playlist`}
            className="rounded-md p-1.5 text-[#9CA3AF] hover:bg-white/[0.08] hover:text-white transition-colors"
          >
            <Plus className="h-4 w-4" />
          </button>
        )}
        {onRemoveFromPlaylist && (
          <button
            type="button"
            onClick={onRemoveFromPlaylist}
            title="Remover da playlist"
            aria-label={`Remover ${track.title} da playlist`}
            className="rounded-md p-1.5 text-[#9CA3AF] hover:bg-red-500/15 hover:text-red-400 transition-colors"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
        {track.source === 'youtube' ? (
          <div className="ml-1 flex items-center gap-1 shrink-0">
            {onFindMp3 && (
              <button
                type="button"
                onClick={() => onFindMp3(track)}
                title="Buscar músicas em MP3 deste artista no catálogo aberto"
                className="flex items-center gap-1 rounded-md bg-[#2563EB]/15 px-2.5 py-1.5 text-xs font-medium text-[#60A5FA] transition-colors hover:bg-[#2563EB] hover:text-white whitespace-nowrap shrink-0"
              >
                <Search className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Buscar MP3</span>
              </button>
            )}
            <a
              href={track.externalUrl || `https://www.youtube.com/watch?v=${track.id}`}
              target="_blank"
              rel="noopener noreferrer"
              title="Abrir no YouTube"
              aria-label="Abrir no YouTube"
              className="flex items-center justify-center rounded-md bg-white/[0.06] p-1.5 text-[#FFFFFF] transition-colors hover:bg-white/[0.16] shrink-0"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onDownloadSingle(track)}
            disabled={isDownloading}
            title="Baixar MP3 em alta qualidade com capa embutida"
            className="ml-1 flex items-center gap-1.5 rounded-md bg-white/[0.06] px-2.5 py-1.5 text-xs font-medium text-[#FFFFFF] transition-colors hover:bg-[#2563EB] hover:text-white disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {isDownloading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">MP3</span>
          </button>
        )}
      </div>
    </div>
  );
}
