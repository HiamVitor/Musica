import { useEffect, useRef, useState } from 'react';

export type VisualizerStyle = 'disc' | 'wave' | 'pulse' | 'bars';

export const VISUALIZER_STYLES: Array<{ id: VisualizerStyle; label: string }> = [
  { id: 'disc', label: 'Disco' },
  { id: 'wave', label: 'Onda' },
  { id: 'pulse', label: 'Pulso' },
  { id: 'bars', label: 'Espelhadas' },
];

export const VISUALIZER_STORAGE_KEY = 'acervo_visualizer_style_v1';

export function loadVisualizerStyle(): VisualizerStyle {
  try {
    const raw = localStorage.getItem(VISUALIZER_STORAGE_KEY);
    if (raw === 'disc' || raw === 'wave' || raw === 'pulse' || raw === 'bars') return raw;
  } catch {}
  return 'disc';
}

interface CircularVisualizerProps {
  isPlaying: boolean;
  progress: number; // 0..1
  artworkUrl?: string | null;
  alt: string;
  analyser?: AnalyserNode | null;
  styleMode?: VisualizerStyle;
  className?: string;
}

const BAR_COUNT = 72;
const INNER_WAVE_BARS = 9;
const HORIZ_BAR_COUNT = 34;

export function CircularVisualizer({
  isPlaying,
  progress,
  artworkUrl,
  alt,
  analyser = null,
  styleMode = 'disc',
  className = '',
}: CircularVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const barsRef = useRef<Float32Array>(new Float32Array(BAR_COUNT));
  const horizBarsRef = useRef<Float32Array>(new Float32Array(HORIZ_BAR_COUNT));
  const innerBarsRef = useRef<Float32Array>(new Float32Array(INNER_WAVE_BARS));
  const phaseRef = useRef<number>(0);
  const isPlayingRef = useRef(isPlaying);
  const progressRef = useRef(progress);
  const analyserRef = useRef(analyser);
  const styleRef = useRef<VisualizerStyle>(styleMode);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [artworkUrl]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    progressRef.current = Math.max(0, Math.min(1, progress || 0));
  }, [progress]);

  useEffect(() => {
    analyserRef.current = analyser;
  }, [analyser]);

  useEffect(() => {
    styleRef.current = styleMode;
  }, [styleMode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let lastTime = performance.now();
    let freqData: Uint8Array<ArrayBuffer> | null = null;
    let waveData: Uint8Array<ArrayBuffer> | null = null;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(120, Math.round(rect.width * dpr));
      const h = Math.max(120, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };

    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2;
      const minDim = Math.min(w, h);
      const baseRadius = minDim * 0.285;
      const maxBarOut = minDim * 0.165;
      const maxBarIn = minDim * 0.032;

      const mode = styleRef.current;
      const playing = isPlayingRef.current;
      const speed = prefersReducedMotion ? 0.2 : playing ? 1 : 0.18;
      phaseRef.current += dt * speed * 3.1;
      const t = phaseRef.current;

      // Read live FFT data when available & non-silent
      let hasLiveEnergy = false;
      const node = analyserRef.current;
      if (node && playing) {
        if (!freqData || freqData.length !== node.frequencyBinCount) {
          freqData = new Uint8Array(new ArrayBuffer(node.frequencyBinCount));
        }
        if (!waveData || waveData.length !== node.frequencyBinCount) {
          waveData = new Uint8Array(new ArrayBuffer(node.frequencyBinCount));
        }
        node.getByteFrequencyData(freqData);
        node.getByteTimeDomainData(waveData);
        let sum = 0;
        for (let i = 0; i < Math.min(64, freqData.length); i++) sum += freqData[i];
        hasLiveEnergy = sum > 25;
      }

      // Compute beat envelope directly from live sub-bass & mid bins when available
      let bassEnergy = 0.05;
      let midEnergy = 0.05;
      let highEnergy = 0.05;
      const kick = playing
        ? Math.pow(Math.max(0, Math.sin(t * 2.15)), 4) * 0.65 +
          Math.pow(Math.max(0, Math.sin(t * 4.3 + 0.8)), 6) * 0.35
        : 0;

      if (hasLiveEnergy && freqData) {
        const subBass =
          (freqData[0] + freqData[1] + freqData[2] + freqData[3] + freqData[4] + freqData[5]) /
          (6 * 255);
        const midBand =
          (freqData[12] + freqData[18] + freqData[24] + freqData[32] + freqData[42]) /
          (5 * 255);
        const highBand =
          (freqData[55] + freqData[70] + freqData[88] + freqData[110]) / (4 * 255);
        bassEnergy = Math.min(1, Math.pow(subBass, 1.15) * 1.18);
        midEnergy = Math.min(1, Math.pow(midBand, 1.05) * 1.25);
        highEnergy = Math.min(1, Math.pow(highBand, 1.0) * 1.35);
      } else if (playing) {
        bassEnergy = 0.25 + kick * 0.55;
        midEnergy = 0.22 + Math.abs(Math.sin(t * 2.2)) * 0.4;
        highEnergy = 0.18 + Math.abs(Math.cos(t * 3.8)) * 0.35;
      }

      // Update smoothed circular spectrum bars (shared by disc + wave)
      const bars = barsRef.current;
      for (let i = 0; i < BAR_COUNT; i++) {
        const half = BAR_COUNT / 2;
        const symIdx = i < half ? i : BAR_COUNT - 1 - i;
        const norm = symIdx / Math.max(1, half - 1);
        let target = 0.06;

        if (hasLiveEnergy && freqData) {
          const maxBin = Math.max(12, Math.floor(freqData.length * 0.62));
          const b0 = Math.floor(Math.pow(norm, 1.75) * maxBin);
          const b1 = Math.max(b0 + 1, Math.floor(Math.pow((symIdx + 1) / half, 1.75) * maxBin));
          let peak = 0;
          let avg = 0;
          let cnt = 0;
          for (let b = b0; b < Math.min(freqData.length, b1 + 1); b++) {
            const v = freqData[b] / 255;
            if (v > peak) peak = v;
            avg += v;
            cnt++;
          }
          const energy = cnt > 0 ? peak * 0.65 + (avg / cnt) * 0.35 : 0;
          const tilt = 0.92 + norm * 0.48;
          target = Math.min(1, Math.max(0.05, Math.pow(energy * tilt, 1.08)));
        } else if (playing) {
          const lowBand = Math.exp(-norm * 3.2) * (0.38 + kick * 0.62);
          const midWave =
            Math.abs(Math.sin(t * 2.6 + symIdx * 0.42)) *
            Math.abs(Math.cos(t * 1.4 - symIdx * 0.19)) *
            0.55;
          const highRipple =
            Math.max(0, Math.sin(t * 5.2 + symIdx * 0.95)) * (0.18 + norm * 0.3);
          const groove = 0.12 + 0.14 * Math.sin(t * 1.7 + norm * Math.PI * 3);
          target = Math.min(1, Math.max(0.09, lowBand + midWave * 0.65 + highRipple * 0.55 + groove));
        } else {
          target = 0.06 + 0.025 * Math.sin(t * 1.2 + i * 0.28);
        }

        const attack = hasLiveEnergy ? 30 : 18;
        const release = hasLiveEnergy ? 11 : 7.5;
        const lerp = target > bars[i] ? Math.min(1, dt * attack) : Math.min(1, dt * release);
        bars[i] += (target - bars[i]) * lerp;
      }

      // Read live accent theme CSS variables so canvas follows theme changes immediately
      const css = getComputedStyle(document.documentElement);
      const accentPrimary = css.getPropertyValue('--accent').trim() || '#2563EB';
      const accentHover = css.getPropertyValue('--accent-hover').trim() || '#1D4ED8';
      const accentBright = css.getPropertyValue('--accent-bright').trim() || '#60A5FA';
      const accentSoft = css.getPropertyValue('--accent-soft').trim() || '#93C5FD';
      const accentRgb = css.getPropertyValue('--accent-rgb').trim() || '37, 99, 235';
      const accentBrightRgb = css.getPropertyValue('--accent-bright-rgb').trim() || '96, 165, 250';

      // Clear canvas
      ctx.clearRect(0, 0, w, h);

      // Ambient glow behind any visualizer style
      const glowRadius = baseRadius + maxBarOut * (1.05 + bassEnergy * 0.55);
      const glow = ctx.createRadialGradient(cx, cy, baseRadius * 0.35, cx, cy, glowRadius);
      glow.addColorStop(0, `rgba(${accentRgb}, ${playing ? 0.22 + bassEnergy * 0.32 : 0.12})`);
      glow.addColorStop(0.55, `rgba(${accentBrightRgb}, ${playing ? 0.1 + bassEnergy * 0.16 : 0.05})`);
      glow.addColorStop(1, 'rgba(5, 5, 5, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      const discPulse = baseRadius * (playing ? 1 + bassEnergy * 0.06 : 1);

      if (mode === 'bars') {
        // Horizontal mirrored electronic spectrum bars
        const hBars = horizBarsRef.current;
        const usableW = w * 0.9;
        const startX = (w - usableW) / 2;
        const step = usableW / (HORIZ_BAR_COUNT - 1);
        const maxHalfH = h * 0.36;
        const barW = Math.max(2.5, step * 0.58);

        for (let i = 0; i < HORIZ_BAR_COUNT; i++) {
          const half = (HORIZ_BAR_COUNT - 1) / 2;
          const distFromCenter = Math.abs(i - half) / half; // 0 center .. 1 edges
          let target = 0.06;
          if (hasLiveEnergy && freqData) {
            const maxBin = Math.max(12, Math.floor(freqData.length * 0.58));
            const b0 = Math.floor(Math.pow(distFromCenter, 1.55) * maxBin);
            const b1 = Math.max(b0 + 1, b0 + Math.max(2, Math.floor(maxBin / HORIZ_BAR_COUNT)));
            let peak = 0;
            for (let b = b0; b < Math.min(freqData.length, b1); b++) {
              const v = freqData[b] / 255;
              if (v > peak) peak = v;
            }
            target = Math.min(1, Math.max(0.05, Math.pow(peak * (0.95 + distFromCenter * 0.35), 1.08)));
          } else if (playing) {
            const centerBeat = (1 - distFromCenter * 0.65) * (0.3 + kick * 0.65);
            const ripple = Math.abs(Math.sin(t * 3.2 + i * 0.48)) * 0.42;
            target = Math.min(1, Math.max(0.08, centerBeat * 0.72 + ripple * 0.58));
          } else {
            target = 0.07 + 0.04 * (1 - distFromCenter) * Math.abs(Math.sin(t * 1.1 + i * 0.3));
          }

          const rate = target > hBars[i] ? (hasLiveEnergy ? 28 : 16) : 10;
          hBars[i] += (target - hBars[i]) * Math.min(1, dt * rate);

          const x = startX + i * step;
          const halfH = Math.max(minDim * 0.014, hBars[i] * maxHalfH);
          const grad = ctx.createLinearGradient(x, cy - halfH, x, cy + halfH);
          grad.addColorStop(0, hBars[i] > 0.5 ? '#FFFFFF' : accentSoft);
          grad.addColorStop(0.28, accentBright);
          grad.addColorStop(0.5, accentPrimary);
          grad.addColorStop(0.72, accentBright);
          grad.addColorStop(1, hBars[i] > 0.5 ? '#FFFFFF' : accentSoft);

          ctx.strokeStyle = grad;
          ctx.lineWidth = barW;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x, cy - halfH);
          ctx.lineTo(x, cy + halfH);
          ctx.stroke();
        }

        // Subtle horizontal center baseline & progress bar
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.lineWidth = Math.max(1.5, minDim * 0.004);
        ctx.beginPath();
        ctx.moveTo(startX, cy);
        ctx.lineTo(startX + usableW, cy);
        ctx.stroke();

        const progW = usableW * progressRef.current;
        if (progW > 0) {
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = Math.max(2, minDim * 0.006);
          ctx.beginPath();
          ctx.moveTo(startX, cy);
          ctx.lineTo(startX + progW, cy);
          ctx.stroke();
        }
      } else if (mode === 'wave') {
        // Continuous dual glowing circular ribbon wave
        ctx.beginPath();
        ctx.arc(cx, cy, discPulse, 0, Math.PI * 2);
        ctx.fillStyle = '#05070D';
        ctx.fill();

        const drawWaveRing = (
          ampScale: number,
          offsetRadius: number,
          stroke: string,
          fill: string | null,
          lineW: number,
          invert: boolean
        ) => {
          ctx.beginPath();
          const pts: Array<{ x: number; y: number }> = [];
          for (let i = 0; i < BAR_COUNT; i++) {
            const angle = (i / BAR_COUNT) * Math.PI * 2 - Math.PI / 2;
            let amp = bars[i];
            if (hasLiveEnergy && waveData) {
              const wi = Math.floor((i / BAR_COUNT) * waveData.length);
              const td = Math.abs((waveData[wi] - 128) / 128);
              amp = amp * 0.72 + td * 0.65;
            }
            const dir = invert ? -0.35 : 1;
            const r = offsetRadius + dir * amp * maxBarOut * ampScale;
            pts.push({
              x: cx + Math.cos(angle) * r,
              y: cy + Math.sin(angle) * r,
            });
          }
          for (let i = 0; i < pts.length; i++) {
            const curr = pts[i];
            const next = pts[(i + 1) % pts.length];
            const mx = (curr.x + next.x) / 2;
            const my = (curr.y + next.y) / 2;
            if (i === 0) {
              const prev = pts[pts.length - 1];
              ctx.moveTo((prev.x + curr.x) / 2, (prev.y + curr.y) / 2);
            }
            ctx.quadraticCurveTo(curr.x, curr.y, mx, my);
          }
          ctx.closePath();
          if (fill) {
            ctx.fillStyle = fill;
            ctx.fill();
          }
          ctx.strokeStyle = stroke;
          ctx.lineWidth = lineW;
          ctx.stroke();
        };

        drawWaveRing(1.05, discPulse + minDim * 0.012, accentBright, `rgba(${accentRgb}, 0.2)`, Math.max(2.5, minDim * 0.008), false);
        drawWaveRing(0.68, discPulse + minDim * 0.006, '#FFFFFF', null, Math.max(1.8, minDim * 0.005), false);
        drawWaveRing(0.5, discPulse, `rgba(${accentBrightRgb}, 0.45)`, null, Math.max(1.2, minDim * 0.0035), true);
      } else if (mode === 'pulse') {
        // Concentric bass-reactive sonar / pulse rings
        const ringCount = 4;
        for (let rIdx = 0; rIdx < ringCount; rIdx++) {
          const cycle = (t * 0.35 + rIdx / ringCount) % 1;
          const radius = baseRadius * (0.96 + cycle * 0.72) + bassEnergy * minDim * 0.055 * (1 - cycle * 0.45);
          const alpha = (1 - cycle) * (playing ? 0.55 + bassEnergy * 0.35 : 0.2);
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.strokeStyle =
            rIdx % 2 === 0
              ? `rgba(${accentBrightRgb}, ${Math.min(0.95, alpha)})`
              : `rgba(255, 255, 255, ${Math.min(0.85, alpha * 0.7)})`;
          ctx.lineWidth = Math.max(1.8, minDim * (0.012 - cycle * 0.007));
          ctx.stroke();
        }

        // Solid inner core + thick reactive neon ring
        ctx.beginPath();
        ctx.arc(cx, cy, discPulse, 0, Math.PI * 2);
        ctx.fillStyle = '#05070D';
        ctx.fill();

        const haloWidth = Math.max(3, minDim * (0.014 + bassEnergy * 0.022));
        ctx.beginPath();
        ctx.arc(cx, cy, discPulse, 0, Math.PI * 2);
        ctx.strokeStyle = bassEnergy > 0.48 ? '#FFFFFF' : accentBright;
        ctx.lineWidth = haloWidth;
        ctx.stroke();

        // Orbiting treble & mid dots
        const dotCount = 12;
        for (let d = 0; d < dotCount; d++) {
          const a = (d / dotCount) * Math.PI * 2 + t * 0.45;
          const orbitR = discPulse + minDim * (0.065 + (d % 2) * 0.045) + highEnergy * minDim * 0.04;
          const dx = cx + Math.cos(a) * orbitR;
          const dy = cy + Math.sin(a) * orbitR;
          ctx.beginPath();
          ctx.arc(dx, dy, Math.max(2, minDim * (0.007 + (d % 2 ? highEnergy : midEnergy) * 0.01)), 0, Math.PI * 2);
          ctx.fillStyle = d % 2 === 0 ? '#FFFFFF' : accentBright;
          ctx.fill();
        }
      } else {
        // Default 'disc' mode: 72 radial electronic bars
        ctx.save();
        ctx.strokeStyle = `rgba(${accentBrightRgb}, ${playing ? 0.16 + bassEnergy * 0.18 : 0.1})`;
        ctx.lineWidth = Math.max(1, minDim * 0.003);
        ctx.setLineDash([minDim * 0.015, minDim * 0.018]);
        ctx.beginPath();
        ctx.arc(cx, cy, baseRadius + maxBarOut * (0.9 + bassEnergy * 0.08), t * 0.08, t * 0.08 + Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        ctx.beginPath();
        ctx.arc(cx, cy, discPulse, 0, Math.PI * 2);
        ctx.fillStyle = '#05070D';
        ctx.fill();

        const barWidth = Math.max(1.8, minDim * 0.0105);
        ctx.lineCap = 'round';
        for (let i = 0; i < BAR_COUNT; i++) {
          const angle = (i / BAR_COUNT) * Math.PI * 2 - Math.PI / 2;
          const amp = bars[i];
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          const rStart = discPulse - amp * maxBarIn;
          const rEnd = discPulse + minDim * 0.014 + amp * maxBarOut;
          const x1 = cx + cos * rStart;
          const y1 = cy + sin * rStart;
          const x2 = cx + cos * rEnd;
          const y2 = cy + sin * rEnd;

          const grad = ctx.createLinearGradient(x1, y1, x2, y2);
          grad.addColorStop(0, accentHover);
          grad.addColorStop(0.52, accentPrimary);
          grad.addColorStop(0.82, accentBright);
          grad.addColorStop(1, amp > 0.45 ? '#FFFFFF' : accentSoft);

          ctx.strokeStyle = grad;
          ctx.lineWidth = barWidth;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      }

      // Shared inner ring + progress arc + center bars for circular modes
      if (mode !== 'bars') {
        ctx.beginPath();
        ctx.arc(cx, cy, discPulse - maxBarIn * 1.15, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${accentBrightRgb}, ${playing ? 0.55 + bassEnergy * 0.4 : 0.35})`;
        ctx.lineWidth = Math.max(1.5, minDim * 0.0045);
        ctx.stroke();

        const prog = progressRef.current;
        if (prog > 0) {
          const progRadius = discPulse - maxBarIn * 1.15;
          const startA = -Math.PI / 2;
          const endA = startA + prog * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(cx, cy, progRadius, startA, endA);
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = Math.max(2, minDim * 0.007);
          ctx.stroke();

          const px = cx + Math.cos(endA) * progRadius;
          const py = cy + Math.sin(endA) * progRadius;
          ctx.beginPath();
          ctx.arc(px, py, Math.max(3, minDim * 0.011), 0, Math.PI * 2);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
        }

        const innerBars = innerBarsRef.current;
        const innerRadius = discPulse - maxBarIn * 1.6;
        const innerW = innerRadius * 1.05;
        const stepX = innerW / (INNER_WAVE_BARS - 1);
        const startX = cx - innerW / 2;
        const innerMaxH = innerRadius * 0.7;
        ctx.lineCap = 'round';
        for (let i = 0; i < INNER_WAVE_BARS; i++) {
          const centerDist = Math.abs(i - (INNER_WAVE_BARS - 1) / 2);
          const centerWeight = 1 - centerDist / ((INNER_WAVE_BARS - 1) / 2 + 0.6);
          let target = 0.1;

          if (hasLiveEnergy && freqData) {
            const bin = Math.min(freqData.length - 1, Math.floor(1 + centerDist * 9));
            const liveVal = freqData[bin] / 255;
            target = Math.min(1, Math.max(0.1, liveVal * (0.85 + centerWeight * 0.35)));
          } else if (playing) {
            target =
              0.18 +
              centerWeight *
                (0.32 + 0.45 * Math.abs(Math.sin(t * 3.1 + i * 0.65))) *
                (0.65 + midEnergy * 0.5);
          } else {
            target = 0.1 + centerWeight * 0.07;
          }

          innerBars[i] += (target - innerBars[i]) * Math.min(1, dt * (hasLiveEnergy ? 24 : 14));

          const barH = innerBars[i] * innerMaxH;
          const bx = startX + i * stepX;
          const ig = ctx.createLinearGradient(bx, cy - barH / 2, bx, cy + barH / 2);
          ig.addColorStop(0, '#FFFFFF');
          ig.addColorStop(0.5, accentBright);
          ig.addColorStop(1, accentPrimary);
          ctx.strokeStyle = ig;
          ctx.lineWidth = Math.max(2.5, minDim * 0.014);
          ctx.beginPath();
          ctx.moveTo(bx, cy - barH / 2);
          ctx.lineTo(bx, cy + barH / 2);
          ctx.stroke();
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, []);

  const showCustomCover = Boolean(artworkUrl && !imgFailed && styleMode !== 'bars');

  return (
    <div
      className={`relative aspect-square w-full select-none ${className}`}
      role="img"
      aria-label={`Visualizador eletrônico de ${alt}`}
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
      {showCustomCover && (
        <div
          className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-full border-2 border-[#3B82F6]/80 bg-[#050505] shadow-[0_0_24px_rgba(37,99,235,0.45)]"
          style={{ width: '44%', height: '44%' }}
        >
          <img
            src={artworkUrl!}
            alt={alt}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover"
          />
        </div>
      )}
    </div>
  );
}
