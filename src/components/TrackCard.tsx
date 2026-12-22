import {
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
} from 'lucide-react';
import type { MusicTrack } from '../types.ts';
import { formatDuration } from '../utils/format.ts';
import { CoverArt } from './CoverArt.tsx';

interface TrackCardProps {
  track: MusicTrack;
  selected: boolean;
  isFavorite: boolean;
  wasDownloaded: boolean;
  isCurrent: boolean;
  isPlaying: boolean;
  isDownloading: boolean;
  onToggleSelect: (track: MusicTrack) => void;
  onToggleFavorite: (track: MusicTrack) => void;
  onPlayToggle: (track: MusicTrack) => void;
  onAddToPlaylist: (track: MusicTrack) => void;
  onOpenDetails: (track: MusicTrack) => void;
  onDownloadSingle: (track: MusicTrack) => void;
  onFindMp3?: (track: MusicTrack) => void;
  isSavedOffline?: boolean;
  isSavingOffline?: boolean;
  onToggleOffline?: (track: MusicTrack) => void;
}

export function TrackCard({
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
}: TrackCardProps) {
  return (
    <article
      className={`group flex flex-col rounded-xl bg-[#11141C] transition-colors duration-150 ${
        selected
          ? 'ring-1 ring-[#3B82F6] bg-[#1B1F2A]'
          : isCurrent
            ? 'ring-1 ring-[#3B82F6]/80 bg-[#131C30]'
            : 'ring-1 ring-white/[0.06] hover:bg-[#1B202B] hover:ring-white/[0.12]'
      }`}
    >
      <div className="relative aspect-square w-full overflow-hidden rounded-t-xl bg-[#0B0D12]">
        <button
          type="button"
          onClick={() => onPlayToggle(track)}
          aria-label={isCurrent && isPlaying ? `Pausar ${track.title}` : `Tocar ${track.title}`}
          className="block h-full w-full text-left cursor-pointer"
        >
          <CoverArt
            src={track.artworkUrl}
            alt={`Capa de ${track.title} por ${track.artist}`}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        </button>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-black/30 opacity-85 transition-opacity duration-150 group-hover:opacity-100" />

        {/* Selection checkbox */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect(track);
          }}
          aria-label={selected ? `Desmarcar ${track.title}` : `Selecionar ${track.title}`}
          className={`absolute top-2.5 left-2.5 flex h-7 w-7 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
            selected
              ? 'border-[#3B82F6] bg-[#2563EB] text-white'
              : 'border-white/40 bg-black/50 text-transparent hover:border-white/80 hover:bg-black/70'
          }`}
        >
          <Check className="h-4 w-4" strokeWidth={2.5} />
        </button>

        {/* Favorite button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(track);
          }}
          aria-label={isFavorite ? `Remover ${track.title} dos favoritos` : `Favoritar ${track.title}`}
          className={`absolute top-2.5 right-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/50 transition-colors hover:bg-black/75 ${
            isFavorite ? 'text-[#60A5FA]' : 'text-white/75 hover:text-white'
          }`}
        >
          <Heart className={`h-3.5 w-3.5 ${isFavorite ? 'fill-current' : ''}`} />
        </button>

        {/* Duration label at bottom-left over scrim */}
        <span className="pointer-events-none absolute bottom-2 left-2.5 font-mono text-[11px] font-medium text-white/95 tabular-nums sm:bottom-3 sm:left-3 sm:text-xs">
          {formatDuration(track.duration)}
        </span>
      </div>

      <div className="flex flex-1 flex-col gap-1.5 p-2.5 sm:gap-2 sm:p-3.5">
        <button
          type="button"
          onClick={() => onPlayToggle(track)}
          className="min-w-0 text-left cursor-pointer"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <h3
              title={track.title}
              className={`truncate text-sm font-semibold leading-snug ${
                isCurrent ? 'text-[#60A5FA]' : 'text-[#FFFFFF]'
              }`}
            >
              {track.title}
            </h3>
            {wasDownloaded && (
              <span title="Já baixada" aria-label="Já baixada" className="shrink-0 text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
              </span>
            )}
          </div>
          <p title={track.artist} className="mt-0.5 truncate text-xs text-[#9CA3AF]">
            {track.artist}
          </p>
        </button>

        {/* Clean unboxed metadata separated by dot */}
        <div className="flex items-center gap-1.5 text-[11px] text-[#9CA3AF] truncate">
          <span className="truncate">{track.genre}</span>
          {track.year && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums shrink-0">{track.year}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="shrink-0 text-[#9CA3AF]/80">
            {track.source === 'archive'
              ? 'Archive'
              : track.source === 'audius'
                ? 'Audius'
                : track.source === 'local'
                  ? 'Local'
                  : 'YouTube'}
          </span>
        </div>

        <div className="mt-auto flex items-center justify-between gap-1 pt-1.5 border-t border-white/[0.06] sm:gap-1.5 sm:pt-2">
          <div className="flex items-center gap-0 sm:gap-0.5">
            <button
              type="button"
              onClick={() => onAddToPlaylist(track)}
              title="Adicionar à playlist"
              aria-label={`Adicionar ${track.title} à playlist`}
              className="rounded-md p-1.5 text-[#D1D5DB] transition-colors hover:bg-white/[0.06] hover:text-white"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            {track.source !== 'youtube' && (
              <button
                type="button"
                onClick={() => onOpenDetails(track)}
                title="Editar tags e capa"
                aria-label={`Editar tags de ${track.title}`}
                className="rounded-md p-1.5 text-[#9CA3AF] transition-colors hover:bg-white/[0.06] hover:text-white"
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
                className={`rounded-md p-1.5 transition-colors hover:bg-white/[0.06] disabled:opacity-60 ${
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
          </div>

          {track.source === 'youtube' ? (
            <div className="flex items-center gap-1 shrink-0">
              {onFindMp3 && (
                <button
                  type="button"
                  onClick={() => onFindMp3(track)}
                  title="Buscar músicas em MP3 deste artista no catálogo aberto"
                  className="flex items-center gap-1 rounded-md bg-[#2563EB]/15 px-2 py-1.5 text-[11px] font-medium text-[#60A5FA] transition-colors hover:bg-[#2563EB] hover:text-white whitespace-nowrap shrink-0"
                >
                  <Search className="h-3 w-3" />
                  MP3
                </button>
              )}
              <a
                href={track.externalUrl || `https://www.youtube.com/watch?v=${track.id}`}
                target="_blank"
                rel="noopener noreferrer"
                title="Abrir no YouTube"
                aria-label="Abrir no YouTube"
                className="flex items-center justify-center rounded-md bg-white/[0.06] p-1.5 text-[#FFFFFF] transition-colors hover:bg-white/[0.15] shrink-0"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onDownloadSingle(track)}
              disabled={isDownloading}
              title="Baixar MP3 com capa de álbum embutida"
              className="flex items-center gap-1 rounded-md bg-white/[0.06] px-2 py-1 text-[11px] font-medium text-[#FFFFFF] transition-colors hover:bg-[#2563EB] hover:text-white disabled:opacity-60 whitespace-nowrap shrink-0 sm:gap-1.5 sm:px-2.5 sm:py-1.5 sm:text-xs"
            >
              {isDownloading ? (
                <Loader2 className="h-3 w-3 animate-spin sm:h-3.5 sm:w-3.5" />
              ) : (
                <Download className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              )}
              MP3
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
