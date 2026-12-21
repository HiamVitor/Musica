export type EqPreset = 'normal' | 'bass' | 'vocal' | 'rock' | 'electronic' | 'custom';

export type EqGains = [number, number, number, number, number, number];

export interface EqBandDefinition {
  id: string;
  label: string;
  freqLabel: string;
  frequency: number;
  type: BiquadFilterType;
  q: number;
}

export const EQ_BANDS: EqBandDefinition[] = [
  { id: 'sub', label: 'Sub-grave', freqLabel: '60 Hz', frequency: 60, type: 'lowshelf', q: 0.7 },
  { id: 'bass', label: 'Grave', freqLabel: '180 Hz', frequency: 180, type: 'peaking', q: 1.0 },
  { id: 'mid', label: 'Médio', freqLabel: '600 Hz', frequency: 600, type: 'peaking', q: 1.1 },
  { id: 'vocal', label: 'Voz', freqLabel: '1.8 kHz', frequency: 1800, type: 'peaking', q: 1.1 },
  { id: 'treble', label: 'Agudo', freqLabel: '5 kHz', frequency: 5000, type: 'peaking', q: 1.2 },
  { id: 'air', label: 'Brilho', freqLabel: '12 kHz', frequency: 12000, type: 'highshelf', q: 0.7 },
];

export const EQ_PRESET_OPTIONS: Array<{ id: EqPreset; label: string }> = [
  { id: 'normal', label: 'Normal' },
  { id: 'bass', label: 'Grave' },
  { id: 'vocal', label: 'Vocal' },
  { id: 'rock', label: 'Rock' },
  { id: 'electronic', label: 'Eletrônica' },
  { id: 'custom', label: 'Personalizado' },
];

export const EQ_PRESET_GAINS: Record<Exclude<EqPreset, 'custom'>, EqGains> = {
  normal: [0, 0, 0, 0, 0, 0],
  bass: [10, 8, -2, -1, 2, 4],
  vocal: [-3, -2, 3, 8, 5, 2],
  rock: [6, 4, -3, 3, 6, 7],
  electronic: [9, 6, -2, 2, 7, 9],
};

export const DEFAULT_CUSTOM_EQ: EqGains = [6, 4, 0, 2, 4, 5];

export const EQ_MIN_DB = -12;
export const EQ_MAX_DB = 12;
export const PREAMP_MIN_DB = -6;
export const PREAMP_MAX_DB = 6;

export const EQ_PRESET_STORAGE_KEY = 'acervo_eq_preset_v1';
export const EQ_CUSTOM_STORAGE_KEY = 'acervo_eq_custom_v1';
export const EQ_PREAMP_STORAGE_KEY = 'acervo_eq_preamp_v1';

export function loadSavedEqPreset(): EqPreset {
  try {
    const raw = localStorage.getItem(EQ_PRESET_STORAGE_KEY);
    if (
      raw === 'normal' ||
      raw === 'bass' ||
      raw === 'vocal' ||
      raw === 'rock' ||
      raw === 'electronic' ||
      raw === 'custom'
    ) {
      return raw;
    }
  } catch {}
  return 'normal';
}

export function loadSavedCustomEq(): EqGains {
  try {
    const raw = localStorage.getItem(EQ_CUSTOM_STORAGE_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length === 6 && arr.every((n) => typeof n === 'number' && Number.isFinite(n))) {
        return arr.map((n) => Math.max(EQ_MIN_DB, Math.min(EQ_MAX_DB, n))) as EqGains;
      }
    }
  } catch {}
  return [...DEFAULT_CUSTOM_EQ] as EqGains;
}

export function loadSavedPreampDb(): number {
  try {
    const raw = Number(localStorage.getItem(EQ_PREAMP_STORAGE_KEY));
    if (Number.isFinite(raw)) {
      return Math.max(PREAMP_MIN_DB, Math.min(PREAMP_MAX_DB, raw));
    }
  } catch {}
  return 0;
}

export function formatDb(db: number): string {
  const rounded = Math.round(db * 2) / 2;
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded.toFixed(rounded % 1 === 0 ? 0 : 1)} dB`;
}
