import { useEffect, useMemo, useRef, useState, type TouchEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  Heart,
  ListMusic,
  ListStart,
  Loader2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { MusicTrack, RepeatMode } from '../types.ts';
import { formatDuration, trackKey } from '../utils/format.ts';
import {
  CircularVisualizer,
  VISUALIZER_STORAGE_KEY,
  VISUALIZER_STYLES,
  loadVisualizerStyle,
  type VisualizerStyle,
} from './CircularVisualizer.tsx';
import {
  ACCENT_THEMES,
  applyAccentTheme,
  loadAccentTheme,
  type AccentThemeId,
} from '../utils/accentTheme.ts';
import { CoverArt } from './CoverArt.tsx';
import { ListFilterSortBar } from './ListFilterSortBar.tsx';
import {
  matchesTrackSearch,
  sortTracksByOption,
  type TrackListSort,
} from '../utils/trackFilterSort.ts';

import {
  EQ_BANDS,
  EQ_MAX_DB,
  EQ_MIN_DB,
  EQ_PRESET_OPTIONS,
  PREAMP_MAX_DB,
  PREAMP_MIN_DB,
  formatDb,
  type EqGains,
  type EqPreset,
} from '../utils/equalizer.ts';
export type { EqPreset };

interface NowPlayingModalProps {
  isOpen: boolean;
  track: MusicTrack | null;
  queue: MusicTrack[];
  isPlaying: boolean;
  isFavorite: boolean;
  isDownloading: boolean;
  currentTime: number;
  duration: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  playbackRate: number;
  eqPreset: EqPreset;
  eqGains: EqGains;
  preampDb: number;
  eqBypass: boolean;
  onToggleEqBypass: () => void;
  skipSilence: boolean;
  onToggleSkipSilence: () => void;
  sleepRemainingSec: number | null;
  onClose: () => void;
  onPlayStateChange: (playing: boolean) => void;
  onSeek: (seconds: number) => void;
  onSeekBy: (delta: number) => void;
  onPrev: () => void;
  onNext: () => void;
  onJumpToTrack: (track: MusicTrack) => void;
  onPlayNext?: (track: MusicTrack) => void;
  onRemoveFromQueue?: (key: string) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleFavorite: (track: MusicTrack) => void;
  onChangePlaybackRate: (rate: number) => void;
  onChangeEqPreset: (preset: EqPreset) => void;
  onChangeEqBand: (index: number, valueDb: number) => void;
  onChangePreampDb: (valueDb: number) => void;
  onResetEq: () => void;
  onSetSleepMinutes: (minutes: number | null) => void;
  onDownload: (track: MusicTrack) => void;
  onFindMp3Alternative?: (track: MusicTrack) => void;
  analyser?: AnalyserNode | null;
  accentTheme?: AccentThemeId;
  onChangeAccentTheme?: (id: AccentThemeId) => void;
  visualizerStyle?: VisualizerStyle;
  onChangeVisualizerStyle?: (style: VisualizerStyle) => void;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5];
const SLEEP_OPTIONS: Array<{ minutes: number | null; label: string }> = [
  { minutes: null, label: 'Desligado' },
  { minutes: 15, label: '15 min' },
  { minutes: 30, label: '30 min' },
  { minutes: 45, label: '45 min' },
  { minutes: 60, label: '60 min' },
];

export function NowPlayingModal({
  isOpen,
  track,
  queue,
  isPlaying,
  isFavorite,
  isDownloading,
  currentTime,
  duration,
  shuffle,
  repeatMode,
  playbackRate,
  eqPreset,
  eqGains,
  preampDb,
  eqBypass,
  onToggleEqBypass,
  skipSilence,
  onToggleSkipSilence,
  sleepRemainingSec,
  onClose,
  onPlayStateChange,
  onSeek,
  onSeekBy,
  onPrev,
  onNext,
  onJumpToTrack,
  onPlayNext,
  onRemoveFromQueue,
  onToggleShuffle,
  onCycleRepeat,
  onToggleFavorite,
  onChangePlaybackRate,
  onChangeEqPreset,
  onChangeEqBand,
  onChangePreampDb,
  onResetEq,
  onSetSleepMinutes,
  onDownload,
  onFindMp3Alternative,
  analyser = null,
  accentTheme: controlledAccentTheme,
  onChangeAccentTheme,
  visualizerStyle: controlledVisualizerStyle,
  onChangeVisualizerStyle,
}: NowPlayingModalProps) {
  const [showUpcoming, setShowUpcoming] = useState(false);
  const [showCustomEq, setShowCustomEq] = useState(eqPreset === 'custom');
  const [queueQuery, setQueueQuery] = useState('');
  const [queueSort, setQueueSort] = useState<TrackListSort>('default');
  const [dragY, setDragY] = useState(0);
  const [coverDragX, setCoverDragX] = useState(0);
  const [localVisualizerStyle, setLocalVisualizerStyle] = useState<VisualizerStyle>(loadVisualizerStyle);
  const [localAccentTheme, setLocalAccentTheme] = useState<AccentThemeId>(loadAccentTheme);

  const visualizerStyle = controlledVisualizerStyle ?? localVisualizerStyle;
  const accentTheme = controlledAccentTheme ?? localAccentTheme;

  const handleSelectAccent = (id: AccentThemeId) => {
    setLocalAccentTheme(id);
    applyAccentTheme(id);
    onChangeAccentTheme?.(id);
  };

  const handleSelectVisualizerStyle = (next: VisualizerStyle) => {
    setLocalVisualizerStyle(next);
    try {
      localStorage.setItem(VISUALIZER_STORAGE_KEY, next);
    } catch {}
    onChangeVisualizerStyle?.(next);
  };
  const headerTouchStartY = useRef<number | null>(null);
  const coverTouchStartX = useRef<number | null>(null);
  const coverTouchStartY = useRef<number | null>(null);

  const upcomingTracks = useMemo(() => {
    if (!track || queue.length <= 1) return [];
    const curKey = trackKey(track);
    const idx = queue.findIndex((t) => trackKey(t) === curKey);
    if (idx === -1) return queue.filter((t) => trackKey(t) !== curKey);
    return [...queue.slice(idx + 1), ...queue.slice(0, idx)];
  }, [track, queue]);

  const filteredUpcomingTracks = useMemo(() => {
    const matched = queueQuery.trim()
      ? upcomingTracks.filter((t) => matchesTrackSearch(t, queueQuery))
      : upcomingTracks;
    return sortTracksByOption(matched, queueSort, (t) => t);
  }, [upcomingTracks, queueQuery, queueSort]);

  useEffect(() => {
    if (!isOpen || !track) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [isOpen, track]);

  if (!isOpen || !track) return null;

  const nextTrack = upcomingTracks[0] || null;
  const isYouTube = track.source === 'youtube';
  const progressMax = duration || track.duration || 1;
  const sleepMinsLabel =
    sleepRemainingSec !== null ? `${Math.ceil(sleepRemainingSec / 60)} min restantes` : 'Desligado';

  const handleHeaderTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    headerTouchStartY.current = e.touches[0]?.clientY ?? null;
  };
  const handleHeaderTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (headerTouchStartY.current === null) return;
    const dy = (e.touches[0]?.clientY ?? 0) - headerTouchStartY.current;
    if (dy > 0) setDragY(Math.min(dy, 180));
  };
  const handleHeaderTouchEnd = () => {
    if (dragY > 80) {
      setDragY(0);
      headerTouchStartY.current = null;
      onClose();
      return;
    }
    setDragY(0);
    headerTouchStartY.current = null;
  };

  const handleCoverTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    coverTouchStartX.current = e.touches[0]?.clientX ?? null;
    coverTouchStartY.current = e.touches[0]?.clientY ?? null;
  };
  const handleCoverTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (coverTouchStartX.current === null || coverTouchStartY.current === null) return;
    const dx = (e.touches[0]?.clientX ?? 0) - coverTouchStartX.current;
    const dy = (e.touches[0]?.clientY ?? 0) - coverTouchStartY.current;
    if (Math.abs(dx) > Math.abs(dy) + 8) {
      setCoverDragX(Math.max(-110, Math.min(110, dx)));
    }
  };
  const handleCoverTouchEnd = () => {
    if (coverDragX <= -55) onNext();
    else if (coverDragX >= 55) onPrev();
    setCoverDragX(0);
    coverTouchStartX.current = null;
    coverTouchStartY.current = null;
  };

  const modal = (
    <div
      className="fixed inset-0 z-[9999] flex h-full w-full flex-col overflow-hidden bg-[#050505] transition-transform duration-150 ease-out"
      style={dragY > 0 ? { transform: `translateY(${dragY}px)` } : undefined}
      role="dialog"
      aria-modal="true"
      aria-label="Tocando agora"
    >
      {/* Header (swipe down to minimize on touch screens) */}
      <div
        onTouchStart={handleHeaderTouchStart}
        onTouchMove={handleHeaderTouchMove}
        onTouchEnd={handleHeaderTouchEnd}
        className="relative flex shrink-0 touch-none items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-3.5 border-b border-white/[0.06] sm:px-6 sm:py-4"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1.5 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full bg-white/20 sm:hidden"
        />
        <div>
          <p className="text-[11px] font-medium text-[#60A5FA]">Tocando agora</p>
          <p className="text-xs text-[#9CA3AF]">
            {isYouTube ? 'Streaming YouTube' : `${track.genre} · ${track.bitrateLabel}`}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Minimizar tela cheia"
          className="flex items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 py-1.5 text-xs font-medium text-[#D1D5DB] hover:bg-white/[0.08] hover:text-white"
        >
          <Minimize2 className="h-4 w-4" />
          Minimizar
        </button>
      </div>

      {/* Scrollable Center Stage */}
      <div className="flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto flex w-full max-w-4xl min-h-full flex-col items-center justify-start gap-6 px-5 py-6 sm:px-6 md:flex-row md:justify-center md:gap-12 md:py-8">
          <div className="w-64 max-w-[78vw] shrink-0 sm:w-80 md:w-[340px] space-y-2">
            <div
              onTouchStart={handleCoverTouchStart}
              onTouchMove={handleCoverTouchMove}
              onTouchEnd={handleCoverTouchEnd}
              style={
                coverDragX !== 0
                  ? { transform: `translateX(${coverDragX}px) rotate(${coverDragX * 0.04}deg)` }
                  : undefined
              }
              className="aspect-square w-full transition-transform duration-150 ease-out select-none"
            >
              <CircularVisualizer
                isPlaying={isPlaying}
                progress={progressMax > 0 ? currentTime / progressMax : 0}
                artworkUrl={track.artworkUrl}
                alt={track.title}
                analyser={analyser}
                styleMode={visualizerStyle}
              />
            </div>
            <div
              className="flex items-center justify-center gap-1 rounded-xl border border-white/[0.08] bg-[#11141C] p-1"
              role="group"
              aria-label="Estilo do visualizador"
            >
              {VISUALIZER_STYLES.map((opt) => {
                const active = visualizerStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectVisualizerStyle(opt.id)}
                    className={`flex-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#2563EB] text-white shadow-xs'
                        : 'text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="text-center text-[10px] text-[#6B7280] sm:hidden">
              Deslize o visualizador para trocar · Deslize o topo p/ minimizar
            </p>
          </div>

          <div className="flex w-full max-w-md flex-col gap-5">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="font-display text-2xl font-bold text-[#FFFFFF] sm:text-3xl leading-tight">
                  {track.title}
                </h2>
                <p className="mt-1 text-sm text-[#9CA3AF]">
                  {track.artist}
                  {track.year ? ` · ${track.year}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onToggleFavorite(track)}
                aria-label={isFavorite ? 'Remover dos favoritos' : 'Favoritar'}
                className={`rounded-full p-2 transition-colors ${
                  isFavorite ? 'bg-[#2563EB]/15 text-[#60A5FA]' : 'text-[#9CA3AF] hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                <Heart className={`h-5 w-5 ${isFavorite ? 'fill-current' : ''}`} />
              </button>
            </div>

            {/* Progress Bar */}
            <div className="space-y-1.5">
              <input
                type="range"
                min={0}
                max={progressMax}
                step={0.5}
                value={Math.min(currentTime, progressMax)}
                onChange={(e) => onSeek(Number(e.target.value))}
                aria-label="Posição da música"
                className="studio-slider w-full"
              />
              <div className="flex items-center justify-between font-mono text-xs text-[#9CA3AF] tabular-nums">
                <span className="text-[#60A5FA]">{formatDuration(currentTime)}</span>
                <span>{formatDuration(progressMax)}</span>
              </div>
            </div>

            {/* Main Transport Controls */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onToggleShuffle}
                aria-label="Modo aleatório"
                className={`rounded-full p-2 transition-colors ${
                  shuffle ? 'text-[#60A5FA]' : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                <Shuffle className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onPrev}
                aria-label="Anterior"
                className="rounded-full p-2 text-[#D1D5DB] hover:bg-white/[0.08] hover:text-white"
              >
                <SkipBack className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => onSeekBy(-10)}
                aria-label="Atrasar 10 segundos"
                className="flex items-center gap-0.5 rounded-full px-2 py-1.5 font-mono text-xs text-[#D1D5DB] hover:bg-white/[0.08] hover:text-white"
              >
                <RotateCcw className="h-4 w-4" />
                10
              </button>
              <button
                type="button"
                onClick={() => onPlayStateChange(!isPlaying)}
                aria-label={isPlaying ? 'Pausar' : 'Tocar'}
                className="flex h-14 w-14 items-center justify-center rounded-full bg-[#2563EB] text-white shadow-lg transition-transform hover:scale-105 hover:bg-[#1D4ED8]"
              >
                {isPlaying ? (
                  <Pause className="h-6 w-6 fill-current" />
                ) : (
                  <Play className="h-6 w-6 fill-current translate-x-[1px]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onSeekBy(10)}
                aria-label="Avançar 10 segundos"
                className="flex items-center gap-0.5 rounded-full px-2 py-1.5 font-mono text-xs text-[#D1D5DB] hover:bg-white/[0.08] hover:text-white"
              >
                <RotateCw className="h-4 w-4" />
                10
              </button>
              <button
                type="button"
                onClick={onNext}
                aria-label="Próxima"
                className="rounded-full p-2 text-[#D1D5DB] hover:bg-white/[0.08] hover:text-white"
              >
                <SkipForward className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={onCycleRepeat}
                aria-label="Repetir"
                className={`rounded-full p-2 transition-colors ${
                  repeatMode !== 'off' ? 'text-[#60A5FA]' : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                {repeatMode === 'one' ? (
                  <Repeat1 className="h-4 w-4" />
                ) : (
                  <Repeat className="h-4 w-4" />
                )}
              </button>
            </div>

            {/* Equalizer & Speed (native MP3 audio) */}
            {!isYouTube && (
              <div className="space-y-3 rounded-xl border border-white/[0.08] bg-[#11141C] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-[#D1D5DB]">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-[#60A5FA]" />
                    Equalizador (6 bandas)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onToggleEqBypass}
                      title="Alternar entre o som original e o seu equalizador para comparar"
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        eqBypass
                          ? 'border-white/25 bg-white/[0.12] text-white'
                          : 'border-[#3B82F6]/45 bg-[#2563EB] text-white'
                      }`}
                    >
                      {eqBypass ? 'Original' : 'EQ Ativo'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCustomEq((v) => !v)}
                      className="rounded-md border border-[#3B82F6]/35 bg-[#2563EB]/12 px-2.5 py-1 text-[11px] font-medium text-[#60A5FA] hover:bg-[#2563EB]/20 whitespace-nowrap"
                    >
                      {showCustomEq ? 'Ocultar' : 'Ajustar bandas'}
                    </button>
                  </div>
                </div>

                <div className={`flex flex-wrap gap-1.5 transition-opacity ${eqBypass ? 'opacity-45' : ''}`}>
                  {EQ_PRESET_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onChangeEqPreset(opt.id);
                        if (opt.id === 'custom') setShowCustomEq(true);
                      }}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        eqPreset === opt.id
                          ? 'bg-[#2563EB] text-white'
                          : 'bg-[#050505] text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {(showCustomEq || eqPreset === 'custom') && (
                  <div className="space-y-3 rounded-lg border border-white/[0.08] bg-[#050505] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-white">
                        {eqPreset === 'custom'
                          ? 'Ajuste personalizado salvo automaticamente'
                          : 'Arraste qualquer faixa para personalizar'}
                      </span>
                      <button
                        type="button"
                        onClick={onResetEq}
                        className="text-[11px] font-medium text-[#60A5FA] hover:text-white"
                      >
                        Zerar
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {EQ_BANDS.map((band, idx) => (
                        <div key={band.id} className="grid grid-cols-[76px_1fr_54px] items-center gap-2.5">
                          <div className="min-w-0">
                            <p className="truncate text-[11px] font-medium text-white leading-tight">
                              {band.label}
                            </p>
                            <p className="font-mono text-[10px] text-[#6B7280] leading-tight">
                              {band.freqLabel}
                            </p>
                          </div>
                          <input
                            type="range"
                            min={EQ_MIN_DB}
                            max={EQ_MAX_DB}
                            step={0.5}
                            value={eqGains[idx]}
                            onChange={(e) => onChangeEqBand(idx, Number(e.target.value))}
                            aria-label={`${band.label} (${band.freqLabel})`}
                            className="studio-slider w-full"
                          />
                          <span
                            className={`text-right font-mono text-[11px] tabular-nums ${
                              eqGains[idx] === 0 ? 'text-[#9CA3AF]' : 'text-[#60A5FA] font-medium'
                            }`}
                          >
                            {formatDb(eqGains[idx])}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-[76px_1fr_54px] items-center gap-2.5 border-t border-white/[0.08] pt-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-medium text-[#60A5FA] leading-tight">
                          Reforço
                        </p>
                        <p className="font-mono text-[10px] text-[#6B7280] leading-tight">
                          Pré-ganho
                        </p>
                      </div>
                      <input
                        type="range"
                        min={PREAMP_MIN_DB}
                        max={PREAMP_MAX_DB}
                        step={0.5}
                        value={preampDb}
                        onChange={(e) => onChangePreampDb(Number(e.target.value))}
                        aria-label="Reforço de pré-ganho"
                        className="studio-slider w-full"
                      />
                      <span
                        className={`text-right font-mono text-[11px] tabular-nums ${
                          preampDb === 0 ? 'text-[#9CA3AF]' : 'text-white font-semibold'
                        }`}
                      >
                        {formatDb(preampDb)}
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                  <span className="text-xs font-medium text-[#D1D5DB]">Velocidade</span>
                  <div className="flex gap-1">
                    {SPEED_OPTIONS.map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => onChangePlaybackRate(rate)}
                        className={`rounded-md px-2 py-1 font-mono text-[11px] transition-colors ${
                          playbackRate === rate
                            ? 'bg-[#2563EB] text-white font-semibold'
                            : 'bg-[#050505] text-[#9CA3AF] hover:text-white'
                        }`}
                      >
                        {rate}x
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Sleep Timer, Skip Silence & Accent Color */}
            <div className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#11141C] px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-medium text-[#D1D5DB]">
                  <Clock className="h-3.5 w-3.5 text-[#60A5FA]" />
                  Sleep Timer · <span className="font-mono text-[#9CA3AF]">{sleepMinsLabel}</span>
                </span>
                <div className="flex flex-wrap gap-1">
                  {SLEEP_OPTIONS.map((opt) => (
                    <button
                      key={String(opt.minutes)}
                      type="button"
                      onClick={() => onSetSleepMinutes(opt.minutes)}
                      className={`rounded-md px-2 py-1 text-[11px] transition-colors ${
                        opt.minutes === null && sleepRemainingSec === null
                          ? 'bg-white/[0.12] text-white'
                          : 'bg-[#050505] text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
                {!isYouTube && (
                  <button
                    type="button"
                    onClick={onToggleSkipSilence}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      skipSilence
                        ? 'border-[#3B82F6]/60 bg-[#2563EB]/20 text-[#60A5FA]'
                        : 'border-white/[0.1] bg-[#050505] text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    Pular silêncio: {skipSilence ? 'Ativo' : 'Off'}
                  </button>
                )}

                <div className="flex items-center gap-1.5 ml-auto">
                  <span className="text-[11px] text-[#9CA3AF] mr-0.5">Cor:</span>
                  {ACCENT_THEMES.map((t) => {
                    const active = accentTheme === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        title={t.label}
                        aria-label={`Usar cor ${t.label}`}
                        onClick={() => handleSelectAccent(t.id)}
                        className={`h-5 w-5 rounded-full border-2 transition-transform ${
                          active ? 'scale-115 border-white' : 'border-white/20 hover:scale-105'
                        }`}
                        style={{ backgroundColor: t.primary }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Primary Download / Source Action */}
            <div className="flex items-center gap-2.5">
              {isYouTube ? (
                <>
                  {onFindMp3Alternative && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onFindMp3Alternative(track);
                      }}
                      className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                    >
                      <Download className="h-4 w-4" />
                      Buscar versão MP3 aberta
                    </button>
                  )}
                  <a
                    href={track.externalUrl || `https://www.youtube.com/watch?v=${track.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 rounded-lg border border-white/[0.12] px-4 py-2.5 text-xs font-medium text-white hover:bg-white/[0.08]"
                  >
                    <ExternalLink className="h-4 w-4" />
                    Abrir no YouTube
                  </a>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => onDownload(track)}
                  disabled={isDownloading}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
                >
                  {isDownloading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  Baixar MP3 com capa embutida
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Expandable Upcoming Queue Drawer */}
      {showUpcoming && upcomingTracks.length > 0 && (
        <div className="shrink-0 border-t border-white/[0.1] bg-[#0B0D12] px-4 py-3 sm:px-6">
          <div className="mx-auto max-w-4xl space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#FFFFFF]">
                Próximas músicas ({upcomingTracks.length}) — toque em qualquer uma para ouvir agora
              </p>
              <button
                type="button"
                onClick={() => setShowUpcoming(false)}
                aria-label="Fechar lista de próximas músicas"
                className="rounded-md p-1 text-[#9CA3AF] hover:bg-white/[0.08] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ListFilterSortBar
              query={queueQuery}
              onQueryChange={setQueueQuery}
              sortBy={queueSort}
              onSortChange={setQueueSort}
              placeholder="Pesquisar nas próximas músicas..."
              totalCount={upcomingTracks.length}
              visibleCount={filteredUpcomingTracks.length}
              includeDefaultOption
              defaultLabel="Ordem da fila"
              compact
            />
            <div className="max-h-56 overflow-y-auto rounded-xl border border-white/[0.08] bg-[#050505] divide-y divide-white/[0.05]">
              {filteredUpcomingTracks.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-[#9CA3AF]">
                  Nenhuma música encontrada na fila para esta busca.
                </p>
              ) : (
                filteredUpcomingTracks.map((item, idx) => (
                  <div
                    key={`${trackKey(item)}_${idx}`}
                    onClick={() => onJumpToTrack(item)}
                    className="group flex cursor-pointer items-center gap-3 px-3 py-2 transition-colors hover:bg-white/[0.06]"
                  >
                    <div className="h-9 w-9 shrink-0 overflow-hidden rounded-md bg-[#11141C]">
                      <CoverArt
                        src={item.artworkUrl}
                        alt={item.title}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-[#FFFFFF] group-hover:text-[#60A5FA] transition-colors">
                        {item.title}
                      </p>
                      <p className="truncate text-[11px] text-[#9CA3AF]">
                        {item.artist}
                        {item.genre ? ` · ${item.genre}` : ''}
                      </p>
                    </div>
                    <span className="hidden shrink-0 font-mono text-[11px] text-[#6B7280] tabular-nums sm:inline">
                      {formatDuration(item.duration)}
                    </span>
                    {onPlayNext && nextTrack && trackKey(item) !== trackKey(nextTrack) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlayNext(item);
                        }}
                        title="Tocar a seguir"
                        aria-label={`Tocar ${item.title} a seguir`}
                        className="rounded-md p-1.5 text-[#60A5FA] hover:bg-[#2563EB]/20 transition-colors"
                      >
                        <ListStart className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {onRemoveFromQueue && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveFromQueue(trackKey(item));
                        }}
                        title="Remover da fila"
                        aria-label={`Remover ${item.title} da fila`}
                        className="rounded-md p-1 text-[#6B7280] hover:bg-red-500/15 hover:text-red-400"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Persistent Bottom Next Track Bar */}
      <div className="shrink-0 border-t border-white/[0.08] bg-[#11141C] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
          {nextTrack ? (
            <button
              type="button"
              onClick={() => onJumpToTrack(nextTrack)}
              className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-1.5 py-1 text-left transition-colors hover:bg-white/[0.06]"
            >
              <div className="h-10 w-10 shrink-0 overflow-hidden rounded-md bg-[#050505] ring-1 ring-[#3B82F6]/40">
                <CoverArt
                  src={nextTrack.artworkUrl}
                  alt={nextTrack.title}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[#60A5FA]">
                  Próxima música
                </p>
                <p className="truncate text-xs font-medium text-[#FFFFFF]">
                  {nextTrack.title}
                  <span className="font-normal text-[#9CA3AF]"> · {nextTrack.artist}</span>
                </p>
              </div>
            </button>
          ) : (
            <p className="text-xs text-[#9CA3AF]">
              Nenhuma próxima música na fila atual.
            </p>
          )}

          {upcomingTracks.length > 0 && (
            <button
              type="button"
              onClick={() => setShowUpcoming((v) => !v)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#3B82F6]/45 bg-[#2563EB]/12 px-3 py-2 text-xs font-semibold text-[#60A5FA] transition-colors hover:bg-[#2563EB]/20 whitespace-nowrap"
            >
              <ListMusic className="h-4 w-4" />
              <span className="hidden sm:inline">Próximas músicas</span>
              <span className="font-mono tabular-nums">({upcomingTracks.length})</span>
              {showUpcoming ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronUp className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
