import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  ListMusic,
  ListStart,
  Loader2,
  Maximize2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { MusicTrack, RepeatMode } from '../types.ts';
import { formatDuration, trackKey } from '../utils/format.ts';
import { getOfflineTrackRecord } from '../utils/offlineDb.ts';
import { isKnownStaticHost, resolveDirectTrackStreamUrl } from '../utils/clientCatalog.ts';
import { CoverArt } from './CoverArt.tsx';
import { ListFilterSortBar } from './ListFilterSortBar.tsx';
import {
  matchesTrackSearch,
  sortTracksByOption,
  type TrackListSort,
} from '../utils/trackFilterSort.ts';
import royalBlueVinylCover from '../assets/images/royal_blue_vinyl_cover_1797849204723.jpg';
import {
  EQ_BANDS,
  EQ_CUSTOM_STORAGE_KEY,
  EQ_PREAMP_STORAGE_KEY,
  EQ_PRESET_GAINS,
  EQ_PRESET_STORAGE_KEY,
  loadSavedCustomEq,
  loadSavedEqPreset,
  loadSavedPreampDb,
  type EqGains,
  type EqPreset,
} from '../utils/equalizer.ts';
import { NowPlayingModal } from './NowPlayingModal.tsx';
import type { AccentThemeId } from '../utils/accentTheme.ts';
import type { VisualizerStyle } from './CircularVisualizer.tsx';

export interface AudioPlayerHandle {
  seekBy: (seconds: number) => void;
}

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  loadVideoById: (videoId: string) => void;
  destroy: () => void;
}

interface YTGlobal {
  Player: new (
    el: HTMLElement | string,
    opts: {
      videoId: string;
      playerVars?: Record<string, number | string>;
      events?: {
        onReady?: () => void;
        onStateChange?: (event: { data: number }) => void;
        onError?: () => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState?: { ENDED: number; PLAYING: number; PAUSED: number; BUFFERING: number };
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTGlobal> | null = null;
function loadYouTubeApi(): Promise<YTGlobal> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise<YTGlobal>((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (prev) prev();
      if (window.YT) resolve(window.YT);
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
  });
  return ytApiPromise;
}

interface AudioPlayerBarProps {
  ref?: Ref<AudioPlayerHandle>;
  track: MusicTrack | null;
  queue: MusicTrack[];
  isPlaying: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  isDownloading: boolean;
  onPlayStateChange: (playing: boolean) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onPrev: () => void;
  onNext: () => void;
  onJumpToTrack: (track: MusicTrack) => void;
  onPlayNext?: (track: MusicTrack) => void;
  onRemoveFromQueue: (key: string) => void;
  onDownload: (track: MusicTrack) => void;
  onFindMp3Alternative?: (track: MusicTrack) => void;
  isFavorite?: boolean;
  onToggleFavorite?: (track: MusicTrack) => void;
  autoExpandSignal?: number;
  initialResumeTime?: number;
  onPlaybackSnapshot?: (time: number) => void;
  accentTheme?: AccentThemeId;
  onChangeAccentTheme?: (id: AccentThemeId) => void;
  visualizerStyle?: VisualizerStyle;
  onChangeVisualizerStyle?: (style: VisualizerStyle) => void;
  externalAudioPrefs?: {
    eqPreset: EqPreset;
    customEqGains: EqGains;
    preampDb: number;
    eqBypass: boolean;
    skipSilence: boolean;
  } | null;
  onChangeAudioPrefs?: (patch: {
    eqPreset?: EqPreset;
    customEqGains?: EqGains;
    preampDb?: number;
    eqBypass?: boolean;
    skipSilence?: boolean;
  }) => void;
}

export function AudioPlayerBar({
  ref,
  track,
  queue,
  isPlaying,
  shuffle,
  repeatMode,
  isDownloading,
  onPlayStateChange,
  onToggleShuffle,
  onCycleRepeat,
  onPrev,
  onNext,
  onJumpToTrack,
  onPlayNext,
  onRemoveFromQueue,
  onDownload,
  onFindMp3Alternative,
  isFavorite = false,
  onToggleFavorite,
  autoExpandSignal = 0,
  initialResumeTime = 0,
  onPlaybackSnapshot,
  accentTheme,
  onChangeAccentTheme,
  visualizerStyle,
  onChangeVisualizerStyle,
  externalAudioPrefs = null,
  onChangeAudioPrefs,
}: AudioPlayerBarProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef(false);
  const repeatModeRef = useRef(repeatMode);
  const onNextRef = useRef(onNext);
  const onPlayStateRef = useRef(onPlayStateChange);

  useEffect(() => {
    repeatModeRef.current = repeatMode;
    onNextRef.current = onNext;
    onPlayStateRef.current = onPlayStateChange;
  });

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showQueue, setShowQueue] = useState(false);
  const [queueQuery, setQueueQuery] = useState('');
  const [queueSort, setQueueSort] = useState<TrackListSort>('default');
  const [showVideo, setShowVideo] = useState(true);
  const [showExpanded, setShowExpanded] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [eqPreset, setEqPreset] = useState<EqPreset>(() => loadSavedEqPreset());
  const [customEqGains, setCustomEqGains] = useState<EqGains>(() => loadSavedCustomEq());
  const [preampDb, setPreampDb] = useState<number>(() => loadSavedPreampDb());
  const [eqBypass, setEqBypass] = useState<boolean>(() => {
    try {
      return localStorage.getItem('acervo_eq_bypass_v1') === '1';
    } catch {
      return false;
    }
  });
  const [skipSilence, setSkipSilence] = useState<boolean>(() => {
    try {
      return localStorage.getItem('acervo_skip_silence_v1') === '1';
    } catch {
      return false;
    }
  });
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const preampRef = useRef<GainNode | null>(null);
  const eqFiltersRef = useRef<BiquadFilterNode[] | null>(null);
  const eqConnectedRef = useRef(false);
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);
  const localBlobUrlRef = useRef<string | null>(null);
  const lastExpandSignalRef = useRef(autoExpandSignal);
  const appliedResumeForKeyRef = useRef<string | null>(null);
  const lastSnapshotAtRef = useRef<number>(0);

  useEffect(() => {
    if (autoExpandSignal > lastExpandSignalRef.current) {
      lastExpandSignalRef.current = autoExpandSignal;
      setShowExpanded(true);
    }
  }, [autoExpandSignal]);

  useEffect(() => {
    return () => {
      if (localBlobUrlRef.current) {
        URL.revokeObjectURL(localBlobUrlRef.current);
        localBlobUrlRef.current = null;
      }
    };
  }, []);

  const isYouTube = track?.source === 'youtube';

  // Apply playback speed cleanly
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, track?.id]);

  const activeEqGains: EqGains =
    eqPreset === 'custom' ? customEqGains : EQ_PRESET_GAINS[eqPreset];

  useEffect(() => {
    try {
      localStorage.setItem(EQ_PRESET_STORAGE_KEY, eqPreset);
    } catch {}
  }, [eqPreset]);

  useEffect(() => {
    try {
      localStorage.setItem(EQ_CUSTOM_STORAGE_KEY, JSON.stringify(customEqGains));
    } catch {}
  }, [customEqGains]);

  useEffect(() => {
    try {
      localStorage.setItem(EQ_PREAMP_STORAGE_KEY, String(preampDb));
    } catch {}
  }, [preampDb]);

  useEffect(() => {
    try {
      localStorage.setItem('acervo_eq_bypass_v1', eqBypass ? '1' : '0');
    } catch {}
  }, [eqBypass]);

  useEffect(() => {
    try {
      localStorage.setItem('acervo_skip_silence_v1', skipSilence ? '1' : '0');
    } catch {}
  }, [skipSilence]);

  // Apply remote/synced audio preferences received from Firestore across devices
  useEffect(() => {
    if (!externalAudioPrefs) return;
    setEqPreset((prev) => (prev === externalAudioPrefs.eqPreset ? prev : externalAudioPrefs.eqPreset));
    setCustomEqGains((prev) =>
      prev.every((v, i) => v === externalAudioPrefs.customEqGains[i])
        ? prev
        : [...externalAudioPrefs.customEqGains] as EqGains
    );
    setPreampDb((prev) => (prev === externalAudioPrefs.preampDb ? prev : externalAudioPrefs.preampDb));
    setEqBypass((prev) => (prev === externalAudioPrefs.eqBypass ? prev : externalAudioPrefs.eqBypass));
    setSkipSilence((prev) =>
      prev === externalAudioPrefs.skipSilence ? prev : externalAudioPrefs.skipSilence
    );
  }, [externalAudioPrefs]);

  const applyEqValues = (gains: EqGains, preamp: number) => {
    const ctx = audioCtxRef.current;
    const filters = eqFiltersRef.current;
    const preampNode = preampRef.current;
    if (!ctx || !filters || !preampNode) return;
    const now = ctx.currentTime;
    filters.forEach((filter, idx) => {
      filter.gain.setTargetAtTime(gains[idx] ?? 0, now, 0.015);
    });
    const linearPreamp = Math.pow(10, preamp / 20);
    preampNode.gain.setTargetAtTime(linearPreamp, now, 0.015);
  };

  const ensureWebAudioConnected = () => {
    const el = audioRef.current;
    if (!el || isYouTube) return;
    // Only tap same-origin URLs (blob:, relative /api/stream/..., or same origin) to avoid CORS muting
    const src = el.currentSrc || el.src || '';
    const isSameOrigin =
      !src ||
      src.startsWith('blob:') ||
      src.startsWith('/') ||
      src.startsWith(window.location.origin);
    if (!isSameOrigin && !eqConnectedRef.current) return;

    try {
      if (!audioCtxRef.current) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const source = ctx.createMediaElementSource(el);
        const preampNode = ctx.createGain();
        preampNode.gain.value = Math.pow(10, preampDb / 20);

        const filters = EQ_BANDS.map((band) => {
          const filter = ctx.createBiquadFilter();
          filter.type = band.type;
          filter.frequency.value = band.frequency;
          filter.Q.value = band.q;
          filter.gain.value = 0;
          return filter;
        });

        // Subtle safety limiter prevents digital distortion when user boosts +12 dB
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -3;
        limiter.knee.value = 6;
        limiter.ratio.value = 12;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.15;

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.72;
        analyser.minDecibels = -85;
        analyser.maxDecibels = -12;

        source.connect(preampNode);
        let prevNode: AudioNode = preampNode;
        for (const f of filters) {
          prevNode.connect(f);
          prevNode = f;
        }
        prevNode.connect(limiter);
        limiter.connect(analyser);
        analyser.connect(ctx.destination);

        audioCtxRef.current = ctx;
        preampRef.current = preampNode;
        eqFiltersRef.current = filters;
        eqConnectedRef.current = true;
        setAnalyserNode(analyser);
      }
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      applyEqValues(eqBypass ? [0, 0, 0, 0, 0, 0] : activeEqGains, eqBypass ? 0 : preampDb);
    } catch {}
  };

  // Connect Web Audio 6-band EQ + real-time FFT Analyser automatically on play or EQ tweak
  useEffect(() => {
    if (isYouTube) return;
    if (isPlaying || eqPreset !== 'normal' || preampDb !== 0) {
      ensureWebAudioConnected();
    }
    applyEqValues(eqBypass ? [0, 0, 0, 0, 0, 0] : activeEqGains, eqBypass ? 0 : preampDb);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, eqPreset, customEqGains, preampDb, eqBypass, isYouTube, track?.id]);

  // Real-time Skip Silence (intro & outro) via live Web Audio Analyser RMS
  useEffect(() => {
    if (!skipSilence || !isPlaying || isYouTube || !analyserNode) return;
    const data = new Uint8Array(new ArrayBuffer(analyserNode.fftSize));
    let introSilentHits = 0;
    let outroSilentHits = 0;
    let introSkippedThisTrack = false;
    let lastJumpAt = 0;

    const timer = window.setInterval(() => {
      const el = audioRef.current;
      if (!el || el.paused || !Number.isFinite(el.duration) || el.duration < 18) return;

      analyserNode.getByteTimeDomainData(data);
      let sumSq = 0;
      for (let i = 0; i < data.length; i++) {
        const norm = (data[i] - 128) / 128;
        sumSq += norm * norm;
      }
      const rms = Math.sqrt(sumSq / data.length);
      const isQuiet = rms < 0.0085;
      const t = el.currentTime;
      const remaining = el.duration - t;

      // Intro silence skip (only within first 14s of a track)
      if (t < 14 && !introSkippedThisTrack) {
        if (isQuiet) {
          introSilentHits += 1;
          if (introSilentHits >= 2 && Date.now() - lastJumpAt > 350) {
            el.currentTime = Math.min(el.duration - 2, t + 1.25);
            lastJumpAt = Date.now();
            introSilentHits = 0;
          }
        } else {
          introSkippedThisTrack = true;
          introSilentHits = 0;
        }
        return;
      }

      // Outro silence skip (only inside last 10s of a track)
      if (remaining > 0.5 && remaining < 10 && t > 15) {
        if (isQuiet) {
          outroSilentHits += 1;
          if (outroSilentHits >= 4) {
            outroSilentHits = 0;
            onNext();
          }
        } else {
          outroSilentHits = 0;
        }
      } else {
        outroSilentHits = 0;
      }
    }, 180);

    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skipSilence, isPlaying, isYouTube, analyserNode, track?.id]);

  const handleChangeEqBand = (index: number, valueDb: number) => {
    const base = eqPreset === 'custom' ? customEqGains : EQ_PRESET_GAINS[eqPreset];
    const next = [...base] as EqGains;
    next[index] = valueDb;
    setCustomEqGains(next);
    setEqPreset('custom');
    setEqBypass(false);
    onChangeAudioPrefs?.({ customEqGains: next, eqPreset: 'custom', eqBypass: false });
    ensureWebAudioConnected();
  };

  const handleResetEq = () => {
    const flat: EqGains = [0, 0, 0, 0, 0, 0];
    setCustomEqGains(flat);
    setPreampDb(0);
    setEqPreset('normal');
    setEqBypass(false);
    onChangeAudioPrefs?.({ customEqGains: flat, preampDb: 0, eqPreset: 'normal', eqBypass: false });
  };

  // Sleep Timer countdown
  useEffect(() => {
    if (sleepRemainingSec === null) return;
    if (sleepRemainingSec <= 0) {
      setSleepRemainingSec(null);
      onPlayStateRef.current(false);
      return;
    }
    const timer = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          onPlayStateRef.current(false);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [sleepRemainingSec]);

  const seekAbsolute = (targetSeconds: number) => {
    const maxD = duration || track?.duration || 0;
    const clamped = Math.max(0, maxD > 0 ? Math.min(maxD, targetSeconds) : targetSeconds);
    setCurrentTime(clamped);
    if (isYouTube && ytPlayerRef.current && ytReadyRef.current) {
      ytPlayerRef.current.seekTo(clamped, true);
    } else if (audioRef.current) {
      audioRef.current.currentTime = clamped;
    }
  };

  const seekBy = (delta: number) => {
    if (isYouTube && ytPlayerRef.current && ytReadyRef.current) {
      const now = ytPlayerRef.current.getCurrentTime() || currentTime;
      seekAbsolute(now + delta);
    } else if (audioRef.current) {
      seekAbsolute((audioRef.current.currentTime || 0) + delta);
    }
  };

  useImperativeHandle(ref, () => ({
    seekBy,
  }));

  // Handle switching tracks (HTML5 Audio vs YouTube IFrame)
  useEffect(() => {
    if (!track) return;
    setCurrentTime(0);
    setDuration(track.duration || 0);
    setErrorMsg(null);
    setLoadingAudio(true);

    if (track.source === 'youtube') {
      // Pause HTML5 audio if active
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
        audioRef.current.load();
      }

      let cancelled = false;
      loadYouTubeApi().then((YT) => {
        if (cancelled || !ytContainerRef.current) return;
        if (ytPlayerRef.current && ytReadyRef.current) {
          ytPlayerRef.current.loadVideoById(track.id);
          if (isPlaying) ytPlayerRef.current.playVideo();
          return;
        }
        ytPlayerRef.current = new YT.Player(ytContainerRef.current, {
          videoId: track.id,
          playerVars: {
            autoplay: isPlaying ? 1 : 0,
            controls: 1,
            rel: 0,
            modestbranding: 1,
          },
          events: {
            onReady: () => {
              ytReadyRef.current = true;
              setLoadingAudio(false);
              if (ytPlayerRef.current) {
                ytPlayerRef.current.setVolume(Math.round((muted ? 0 : volume) * 100));
                const d = ytPlayerRef.current.getDuration();
                if (d > 0) setDuration(d);
                if (isPlaying) ytPlayerRef.current.playVideo();
              }
            },
            onStateChange: (ev) => {
              // 0 = ended, 1 = playing, 2 = paused, 3 = buffering
              if (ev.data === 1) {
                setLoadingAudio(false);
                setErrorMsg(null);
                onPlayStateRef.current(true);
                const d = ytPlayerRef.current?.getDuration() || 0;
                if (d > 0) setDuration(d);
              } else if (ev.data === 2) {
                setLoadingAudio(false);
                onPlayStateRef.current(false);
              } else if (ev.data === 3) {
                setLoadingAudio(true);
              } else if (ev.data === 0) {
                if (repeatModeRef.current === 'one') {
                  ytPlayerRef.current?.seekTo(0, true);
                  ytPlayerRef.current?.playVideo();
                } else {
                  onNextRef.current();
                }
              }
            },
            onError: () => {
              setLoadingAudio(false);
              setErrorMsg('Vídeo indisponível para reprodução incorporada');
              onPlayStateRef.current(false);
            },
          },
        });
      });

      return () => {
        cancelled = true;
      };
    } else {
      // Switching back to native MP3 audio (check IndexedDB offline Blob first!)
      if (ytPlayerRef.current && ytReadyRef.current) {
        try {
          ytPlayerRef.current.pauseVideo();
        } catch {}
      }
      const el = audioRef.current;
      if (!el) return;

      let cancelled = false;
      const key = trackKey(track);

      getOfflineTrackRecord(key)
        .then((rec) => {
          if (cancelled || !audioRef.current) return;
          if (localBlobUrlRef.current) {
            URL.revokeObjectURL(localBlobUrlRef.current);
            localBlobUrlRef.current = null;
          }

          if (rec?.audioBlob) {
            const objUrl = URL.createObjectURL(rec.audioBlob);
            localBlobUrlRef.current = objUrl;
            audioRef.current.src = objUrl;
            audioRef.current.load();
            if (isPlaying) {
              audioRef.current.play().catch(() => onPlayStateChange(false));
            }
          } else if (track.source === 'local') {
            setLoadingAudio(false);
            setErrorMsg('Arquivo local não encontrado neste dispositivo');
            onPlayStateChange(false);
          } else {
            audioRef.current.src = isKnownStaticHost()
              ? resolveDirectTrackStreamUrl(track)
              : track.streamUrl;
            audioRef.current.load();
            if (isPlaying) {
              audioRef.current.play().catch(() => onPlayStateChange(false));
            }
          }
        })
        .catch(() => {
          if (cancelled || !audioRef.current) return;
          if (track.source === 'local') {
            setLoadingAudio(false);
            setErrorMsg('Falha ao ler arquivo local');
            onPlayStateChange(false);
            return;
          }
          audioRef.current.src = isKnownStaticHost()
            ? resolveDirectTrackStreamUrl(track)
            : track.streamUrl;
          audioRef.current.load();
          if (isPlaying) {
            audioRef.current.play().catch(() => onPlayStateChange(false));
          }
        });

      return () => {
        cancelled = true;
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track?.source, track?.id, track?.archiveFile]);

  // Poll YouTube current time & duration smoothly
  useEffect(() => {
    if (!isYouTube) return;
    const interval = window.setInterval(() => {
      if (ytPlayerRef.current && ytReadyRef.current) {
        try {
          const t = ytPlayerRef.current.getCurrentTime();
          const d = ytPlayerRef.current.getDuration();
          if (Number.isFinite(t) && t >= 0) setCurrentTime(t);
          if (Number.isFinite(d) && d > 0) setDuration(d);
        } catch {}
      }
    }, 300);
    return () => window.clearInterval(interval);
  }, [isYouTube]);

  // Sync play/pause
  useEffect(() => {
    if (!track) return;
    if (isYouTube) {
      if (ytPlayerRef.current && ytReadyRef.current) {
        try {
          if (isPlaying) ytPlayerRef.current.playVideo();
          else ytPlayerRef.current.pauseVideo();
        } catch {}
      }
    } else {
      const el = audioRef.current;
      if (!el) return;
      if (isPlaying) el.play().catch(() => onPlayStateChange(false));
      else el.pause();
    }
  }, [isPlaying, isYouTube, track, onPlayStateChange]);

  // Sync volume & mute
  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = muted ? 0 : volume;
    if (ytPlayerRef.current && ytReadyRef.current) {
      try {
        if (muted || volume === 0) ytPlayerRef.current.mute();
        else {
          ytPlayerRef.current.unMute();
          ytPlayerRef.current.setVolume(Math.round(volume * 100));
        }
      } catch {}
    }
  }, [volume, muted]);

  // Web Media Session API: keeps controls & cover visible on mobile lock screen, notifications, and headset keys
  useEffect(() => {
    if (!track || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

    const absoluteArtwork = track.artworkUrl
      ? track.artworkUrl.startsWith('http') || track.artworkUrl.startsWith('blob:')
        ? track.artworkUrl
        : `${window.location.origin}${track.artworkUrl}`
      : royalBlueVinylCover.startsWith('http') || royalBlueVinylCover.startsWith('data:')
        ? royalBlueVinylCover
        : `${window.location.origin}${royalBlueVinylCover}`;

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album || track.genre || 'Acervo Sonoro',
        artwork: [
          { src: absoluteArtwork, sizes: '256x256', type: 'image/jpeg' },
          { src: absoluteArtwork, sizes: '512x512', type: 'image/jpeg' },
        ],
      });
    } catch {}

    const safeSetHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {}
    };

    safeSetHandler('play', () => onPlayStateRef.current(true));
    safeSetHandler('pause', () => onPlayStateRef.current(false));
    safeSetHandler('previoustrack', () => onPrev());
    safeSetHandler('nexttrack', () => onNextRef.current());
    safeSetHandler('seekbackward', (details) => seekBy(-(details.seekOffset || 10)));
    safeSetHandler('seekforward', (details) => seekBy(details.seekOffset || 10));
    safeSetHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        seekAbsolute(details.seekTime);
      }
    });

    return () => {
      safeSetHandler('play', null);
      safeSetHandler('pause', null);
      safeSetHandler('previoustrack', null);
      safeSetHandler('nexttrack', null);
      safeSetHandler('seekbackward', null);
      safeSetHandler('seekforward', null);
      safeSetHandler('seekto', null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track?.source, track?.id, track?.title, track?.artist, track?.artworkUrl]);

  // Keep lock-screen playback state & progress bar synced
  useEffect(() => {
    if (!track || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
      const dur = duration || track.duration || 0;
      if (dur > 0 && 'setPositionState' in navigator.mediaSession) {
        navigator.mediaSession.setPositionState({
          duration: dur,
          playbackRate: 1,
          position: Math.max(0, Math.min(dur, currentTime)),
        });
      }
    } catch {}
  }, [track, isPlaying, currentTime, duration]);

  if (!track) return null;

  const progressMax = duration || track.duration || 1;
  const currentKey = trackKey(track);

  return (
    <>
      {/* Compact Docked YouTube Player Preview (kept in DOM while YT active so audio continues smoothly) */}
      {isYouTube && (
        <div
          className={`fixed right-3 bottom-[calc(138px+env(safe-area-inset-bottom))] z-40 w-72 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-white/[0.12] bg-[#050505] shadow-2xl transition-all md:right-4 md:bottom-[84px] ${
            showVideo ? 'opacity-100' : 'h-0 opacity-0 pointer-events-none border-0'
          }`}
        >
          <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#11141C] px-3 py-1.5 text-[11px] text-[#D1D5DB]">
            <span className="truncate font-medium">YouTube · {track.artist}</span>
            <button
              type="button"
              onClick={() => setShowVideo(false)}
              title="Minimizar vídeo"
              className="rounded p-0.5 text-[#9CA3AF] hover:text-white"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="aspect-video w-full bg-black">
            <div ref={ytContainerRef} className="h-full w-full" />
          </div>
          <div className="border-t border-white/[0.08] bg-[#0B0D12] px-3 py-1.5 text-[10px] leading-snug text-[#9CA3AF]">
            Para ouvir com a tela apagada, use uma faixa do catálogo MP3. O player do YouTube pausa ao bloquear o celular.
          </div>
        </div>
      )}

      {/* Queue Drawer */}
      {showQueue && (
        <div className="fixed right-3 bottom-[calc(138px+env(safe-area-inset-bottom))] left-3 z-50 w-auto overflow-hidden rounded-xl border border-white/[0.12] bg-[#11141C] shadow-2xl sm:left-auto sm:right-4 sm:w-80 md:bottom-[84px]">
          <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
            <p className="text-xs font-semibold text-[#FFFFFF]">
              Fila de reprodução ({queue.length})
            </p>
            <button
              type="button"
              onClick={() => setShowQueue(false)}
              aria-label="Fechar fila"
              className="rounded p-1 text-[#9CA3AF] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {queue.length > 0 && (
            <div className="border-b border-white/[0.06] bg-[#0B0D12]/60 px-3 py-2">
              <ListFilterSortBar
                query={queueQuery}
                onQueryChange={setQueueQuery}
                sortBy={queueSort}
                onSortChange={setQueueSort}
                placeholder="Pesquisar na fila..."
                includeDefaultOption
                defaultLabel="Ordem da fila"
                compact
              />
            </div>
          )}
          <div className="max-h-72 overflow-y-auto divide-y divide-white/[0.05]">
            {queue.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-[#9CA3AF]">Fila vazia.</p>
            ) : (
              sortTracksByOption(
                queueQuery.trim() ? queue.filter((i) => matchesTrackSearch(i, queueQuery)) : queue,
                queueSort,
                (i) => i
              ).map((item) => {
                const k = trackKey(item);
                const active = k === currentKey;
                return (
                  <div
                    key={k}
                    className={`flex items-center gap-2.5 px-3 py-2 ${
                      active ? 'bg-[#2563EB]/10' : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onJumpToTrack(item)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <div className="h-8 w-8 shrink-0 overflow-hidden rounded bg-[#0B0D12]">
                        <CoverArt src={item.artworkUrl} alt={item.title} className="h-full w-full object-cover" />
                      </div>
                      <div className="min-w-0">
                        <p
                          className={`truncate text-xs font-medium ${
                            active ? 'text-[#60A5FA]' : 'text-[#FFFFFF]'
                          }`}
                        >
                          {item.title}
                        </p>
                        <p className="truncate text-[10px] text-[#9CA3AF]">
                          {item.artist} · {formatDuration(item.duration)}
                        </p>
                      </div>
                    </button>
                    {!active && onPlayNext && (
                      <button
                        type="button"
                        onClick={() => onPlayNext(item)}
                        title="Tocar a seguir"
                        aria-label={`Tocar ${item.title} a seguir`}
                        className="rounded p-1 text-[#60A5FA] hover:bg-[#2563EB]/20"
                      >
                        <ListStart className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {!active && (
                      <button
                        type="button"
                        onClick={() => onRemoveFromQueue(k)}
                        aria-label={`Remover ${item.title} da fila`}
                        className="rounded p-1 text-[#6B7280] hover:text-red-400"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      <div
        className="fixed right-2 bottom-[calc(70px+env(safe-area-inset-bottom))] left-2 z-40 overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0B0D12]/95 shadow-2xl shadow-black/50 backdrop-blur-xl md:right-0 md:bottom-0 md:left-[72px] md:rounded-none md:border-x-0 md:border-b-0 md:border-t md:border-white/[0.1] md:shadow-none lg:left-64"
        role="region"
        aria-label="Reprodutor de áudio"
      >
        <audio
          ref={audioRef}
          preload="metadata"
        onCanPlay={() => setLoadingAudio(false)}
        onWaiting={() => setLoadingAudio(true)}
        onPlaying={() => {
          setLoadingAudio(false);
          setErrorMsg(null);
          ensureWebAudioConnected();
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
          if (
            track &&
            initialResumeTime > 2 &&
            appliedResumeForKeyRef.current !== trackKey(track) &&
            Number.isFinite(d) &&
            initialResumeTime < d - 3
          ) {
            appliedResumeForKeyRef.current = trackKey(track);
            e.currentTarget.currentTime = initialResumeTime;
            setCurrentTime(initialResumeTime);
          }
        }}
        onTimeUpdate={(e) => {
          if (!isYouTube) {
            const t = e.currentTarget.currentTime;
            setCurrentTime(t);
            const now = Date.now();
            if (onPlaybackSnapshot && now - lastSnapshotAtRef.current > 4000) {
              lastSnapshotAtRef.current = now;
              onPlaybackSnapshot(t);
            }
          }
        }}
        onEnded={() => {
          if (repeatMode === 'one' && audioRef.current) {
            audioRef.current.currentTime = 0;
            audioRef.current.play().catch(() => {});
          } else {
            onNext();
          }
        }}
        onError={() => {
          if (!isYouTube) {
            setLoadingAudio(false);
            setErrorMsg('Áudio indisponível');
            onPlayStateChange(false);
          }
        }}
      />

        {/* Mobile top progress hairline */}
        <div className="h-[2px] w-full bg-white/[0.08] md:hidden">
          <div
            className="h-full bg-[#2563EB] transition-all duration-150"
            style={{
              width: `${progressMax > 0 ? Math.min(100, (currentTime / progressMax) * 100) : 0}%`,
            }}
          />
        </div>

        {/* Mobile compact mini-player (< md) */}
        <div className="flex h-[60px] items-center gap-2.5 px-2.5 md:hidden">
          <button
            type="button"
            onClick={() => setShowExpanded(true)}
            aria-label="Abrir modo tela cheia"
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left active:opacity-80"
          >
            <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-[#11141C]">
              <CoverArt src={track.artworkUrl} alt={track.title} className="h-full w-full object-cover" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold leading-tight text-[#FFFFFF]">
                {track.title}
              </p>
              <p className="mt-0.5 truncate text-[11px] leading-tight text-[#9CA3AF]">
                {errorMsg ? (
                  <span className="text-red-400">{errorMsg}</span>
                ) : (
                  <>
                    {track.artist}
                    {track.year ? ` · ${track.year}` : ''}
                  </>
                )}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onPlayStateChange(!isPlaying)}
            aria-label={isPlaying ? 'Pausar música' : 'Tocar música'}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#2563EB] text-white active:scale-95 transition-transform"
          >
            {loadingAudio && isPlaying ? (
              <Loader2 className="h-4.5 w-4.5 animate-spin" />
            ) : isPlaying ? (
              <Pause className="h-4.5 w-4.5 fill-current" />
            ) : (
              <Play className="h-4.5 w-4.5 fill-current translate-x-[1px]" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            aria-label="Próxima música"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#D1D5DB] active:bg-white/[0.1] active:text-white"
          >
            <SkipForward className="h-5 w-5" />
          </button>
        </div>

        {/* Tablet & Desktop full player bar (md:) */}
        <div className="mx-auto hidden h-[76px] max-w-[1440px] items-center justify-between gap-2.5 px-4 md:flex lg:gap-3 lg:px-6">
          {/* Track Info */}
          <button
            type="button"
            onClick={() => setShowExpanded(true)}
            title="Abrir modo tela cheia (Tocando agora)"
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left md:max-w-[190px] lg:max-w-[260px] lg:gap-3 hover:opacity-90 transition-opacity"
          >
            <div className="h-11 w-11 shrink-0 overflow-hidden rounded-md bg-[#11141C]">
              <CoverArt src={track.artworkUrl} alt={track.title} className="h-full w-full object-cover" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-[#FFFFFF]">{track.title}</p>
              <p className="truncate text-xs text-[#9CA3AF]">
                {errorMsg ? (
                  <span className="text-red-400">{errorMsg}</span>
                ) : (
                  <>
                    {track.artist}
                    {track.year ? ` · ${track.year}` : ''}
                  </>
                )}
              </p>
            </div>
          </button>

          {/* Center Full Playback Controls + Time Bar */}
          <div className="flex flex-1 max-w-xl flex-col items-center gap-1">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onToggleShuffle}
                title={shuffle ? 'Desativar aleatório' : 'Modo aleatório'}
                aria-label="Modo aleatório"
                className={`rounded-full p-1.5 transition-colors ${
                  shuffle ? 'text-[#60A5FA]' : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                <Shuffle className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={onPrev}
                title="Pular para música anterior"
                aria-label="Música anterior"
                className="rounded-full p-1.5 text-[#D1D5DB] hover:bg-white/[0.08] hover:text-white transition-colors"
              >
                <SkipBack className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => seekBy(-10)}
                title="Voltar 10 segundos"
                aria-label="Atrasar 10 segundos"
                className="hidden lg:flex items-center gap-0.5 rounded-full px-1.5 py-1 text-[11px] font-mono text-[#D1D5DB] hover:bg-white/[0.08] hover:text-white transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>10</span>
              </button>

              <button
                type="button"
                onClick={() => onPlayStateChange(!isPlaying)}
                aria-label={isPlaying ? 'Pausar música' : 'Tocar música'}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#2563EB] text-white transition-colors hover:bg-[#1D4ED8]"
              >
                {loadingAudio && isPlaying ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="h-4 w-4 fill-current" />
                ) : (
                  <Play className="h-4 w-4 fill-current translate-x-[1px]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => seekBy(10)}
                title="Avançar 10 segundos"
                aria-label="Avançar 10 segundos"
                className="hidden lg:flex items-center gap-0.5 rounded-full px-1.5 py-1 text-[11px] font-mono text-[#D1D5DB] hover:bg-white/[0.08] hover:text-white transition-colors"
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>10</span>
              </button>

              <button
                type="button"
                onClick={onNext}
                title="Pular para próxima música"
                aria-label="Próxima música"
                className="rounded-full p-1.5 text-[#D1D5DB] hover:bg-white/[0.08] hover:text-white transition-colors"
              >
                <SkipForward className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onCycleRepeat}
                title={`Repetir: ${repeatMode === 'off' ? 'Desligado' : repeatMode === 'all' ? 'Lista' : 'Faixa'}`}
                aria-label="Alternar repetição"
                className={`rounded-full p-1.5 transition-colors ${
                  repeatMode !== 'off' ? 'text-[#60A5FA]' : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                {repeatMode === 'one' ? (
                  <Repeat1 className="h-3.5 w-3.5" />
                ) : (
                  <Repeat className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            <div className="flex w-full items-center gap-2.5">
              <span className="w-11 text-right font-mono text-[11px] text-[#60A5FA] tabular-nums">
                {formatDuration(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={progressMax}
                step={0.5}
                value={Math.min(currentTime, progressMax)}
                onChange={(e) => seekAbsolute(Number(e.target.value))}
                aria-label="Tempo da música"
                className="studio-slider flex-1"
              />
              <span className="w-11 font-mono text-[11px] text-[#9CA3AF] tabular-nums">
                {formatDuration(progressMax)}
              </span>
            </div>
          </div>

          {/* Right Controls */}
          <div className="flex shrink-0 items-center gap-2">
            {isYouTube && !showVideo && (
              <button
                type="button"
                onClick={() => setShowVideo(true)}
                title="Mostrar vídeo do YouTube"
                className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] px-2 py-1.5 text-[11px] text-[#D1D5DB] hover:bg-white/[0.08]"
              >
                <ChevronUp className="h-3.5 w-3.5" />
                Vídeo
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowExpanded(true)}
              title="Abrir modo tela cheia (Tocando agora)"
              aria-label="Abrir modo tela cheia"
              className="rounded-md p-1.5 text-[#9CA3AF] hover:bg-white/[0.08] hover:text-white transition-colors"
            >
              <Maximize2 className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setShowQueue((v) => !v)}
              title="Fila de reprodução"
              aria-label="Abrir fila de reprodução"
              className={`rounded-md p-1.5 transition-colors ${
                showQueue ? 'bg-[#2563EB]/15 text-[#60A5FA]' : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              <ListMusic className="h-4 w-4" />
            </button>

            <div className="hidden lg:flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? 'Ativar som' : 'Silenciar'}
                className="rounded-md p-1.5 text-[#9CA3AF] hover:text-white transition-colors"
              >
                {muted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setVolume(v);
                  if (v > 0 && muted) setMuted(false);
                }}
                aria-label="Volume"
                className="studio-slider w-16 xl:w-20"
              />
            </div>

            {isYouTube ? (
              <div className="flex items-center gap-1.5">
                {onFindMp3Alternative && (
                  <button
                    type="button"
                    onClick={() => onFindMp3Alternative(track)}
                    title="Procurar versão MP3 licenciada no catálogo"
                    className="flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-2.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Buscar MP3</span>
                  </button>
                )}
                <a
                  href={track.externalUrl || `https://www.youtube.com/watch?v=${track.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Abrir no YouTube"
                  className="flex items-center gap-1.5 rounded-lg bg-white/[0.08] px-3 py-2 text-xs font-medium text-[#FFFFFF] transition-colors hover:bg-white/[0.16] whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>YouTube</span>
                </a>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onDownload(track)}
                disabled={isDownloading}
                title="Baixar MP3 com capa embutida"
                className="flex items-center gap-1.5 rounded-lg bg-white/[0.08] px-3 py-2 text-xs font-medium text-[#FFFFFF] transition-colors hover:bg-[#2563EB] hover:text-white disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {isDownloading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span className="hidden xl:inline">Baixar MP3</span>
                <span className="xl:hidden">MP3</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <NowPlayingModal
        isOpen={showExpanded}
        track={track}
        queue={queue}
        isPlaying={isPlaying}
        isFavorite={isFavorite}
        isDownloading={isDownloading}
        currentTime={currentTime}
        duration={progressMax}
        shuffle={shuffle}
        repeatMode={repeatMode}
        playbackRate={playbackRate}
        eqPreset={eqPreset}
        sleepRemainingSec={sleepRemainingSec}
        onClose={() => setShowExpanded(false)}
        onPlayStateChange={onPlayStateChange}
        onSeek={seekAbsolute}
        onSeekBy={seekBy}
        onPrev={onPrev}
        onNext={onNext}
        onJumpToTrack={onJumpToTrack}
        onPlayNext={onPlayNext}
        onRemoveFromQueue={onRemoveFromQueue}
        onToggleShuffle={onToggleShuffle}
        onCycleRepeat={onCycleRepeat}
        onToggleFavorite={(t) => onToggleFavorite?.(t)}
        onChangePlaybackRate={setPlaybackRate}
        onChangeEqPreset={(p) => {
          setEqPreset(p);
          setEqBypass(false);
          onChangeAudioPrefs?.({ eqPreset: p, eqBypass: false });
        }}
        eqGains={activeEqGains}
        preampDb={preampDb}
        eqBypass={eqBypass}
        onToggleEqBypass={() => {
          const next = !eqBypass;
          setEqBypass(next);
          onChangeAudioPrefs?.({ eqBypass: next });
        }}
        skipSilence={skipSilence}
        onToggleSkipSilence={() => {
          const next = !skipSilence;
          setSkipSilence(next);
          onChangeAudioPrefs?.({ skipSilence: next });
        }}
        onChangeEqBand={handleChangeEqBand}
        onChangePreampDb={(db) => {
          setPreampDb(db);
          if (eqBypass) setEqBypass(false);
          onChangeAudioPrefs?.({ preampDb: db, ...(eqBypass ? { eqBypass: false } : {}) });
        }}
        onResetEq={handleResetEq}
        onSetSleepMinutes={(mins) => setSleepRemainingSec(mins ? mins * 60 : null)}
        onDownload={onDownload}
        onFindMp3Alternative={onFindMp3Alternative}
        analyser={analyserNode}
        accentTheme={accentTheme}
        onChangeAccentTheme={onChangeAccentTheme}
        visualizerStyle={visualizerStyle}
        onChangeVisualizerStyle={onChangeVisualizerStyle}
      />
    </>
  );
}
