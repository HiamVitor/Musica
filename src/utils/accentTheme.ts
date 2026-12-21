export type AccentThemeId = 'royal' | 'ruby' | 'emerald' | 'purple' | 'white';

export interface AccentThemeDef {
  id: AccentThemeId;
  label: string;
  primary: string;
  hover: string;
  bright: string;
  soft: string;
  rgb: string; // "r, g, b"
  brightRgb: string;
  contrastText: string;
}

export const ACCENT_STORAGE_KEY = 'acervo_accent_theme_v1';

export const ACCENT_THEMES: AccentThemeDef[] = [
  {
    id: 'royal',
    label: 'Azul Royal',
    primary: '#2563EB',
    hover: '#1D4ED8',
    bright: '#60A5FA',
    soft: '#93C5FD',
    rgb: '37, 99, 235',
    brightRgb: '96, 165, 250',
    contrastText: '#FFFFFF',
  },
  {
    id: 'ruby',
    label: 'Vermelho Rubi',
    primary: '#DC2626',
    hover: '#B91C1C',
    bright: '#F87171',
    soft: '#FCA5A5',
    rgb: '220, 38, 38',
    brightRgb: '248, 113, 113',
    contrastText: '#FFFFFF',
  },
  {
    id: 'emerald',
    label: 'Verde Esmeralda',
    primary: '#059669',
    hover: '#047857',
    bright: '#34D399',
    soft: '#6EE7B7',
    rgb: '5, 150, 105',
    brightRgb: '52, 211, 153',
    contrastText: '#FFFFFF',
  },
  {
    id: 'purple',
    label: 'Roxo Neon',
    primary: '#7C3AED',
    hover: '#6D28D9',
    bright: '#A78BFA',
    soft: '#C4B5FD',
    rgb: '124, 58, 237',
    brightRgb: '167, 139, 250',
    contrastText: '#FFFFFF',
  },
  {
    id: 'white',
    label: 'Branco Puro',
    primary: '#FFFFFF',
    hover: '#E5E7EB',
    bright: '#FFFFFF',
    soft: '#E5E7EB',
    rgb: '255, 255, 255',
    brightRgb: '255, 255, 255',
    contrastText: '#050505',
  },
];

export function getAccentTheme(id: AccentThemeId): AccentThemeDef {
  return ACCENT_THEMES.find((t) => t.id === id) || ACCENT_THEMES[0];
}

export function loadAccentTheme(): AccentThemeId {
  try {
    const raw = localStorage.getItem(ACCENT_STORAGE_KEY);
    if (
      raw === 'royal' ||
      raw === 'ruby' ||
      raw === 'emerald' ||
      raw === 'purple' ||
      raw === 'white'
    ) {
      return raw;
    }
  } catch {}
  return 'royal';
}

export function applyAccentTheme(id: AccentThemeId): void {
  const def = getAccentTheme(id);
  const root = document.documentElement;
  root.dataset.accent = def.id;
  root.style.setProperty('--accent', def.primary);
  root.style.setProperty('--accent-hover', def.hover);
  root.style.setProperty('--accent-bright', def.bright);
  root.style.setProperty('--accent-soft', def.soft);
  root.style.setProperty('--accent-rgb', def.rgb);
  root.style.setProperty('--accent-bright-rgb', def.brightRgb);
  root.style.setProperty('--accent-contrast', def.contrastText);
  try {
    localStorage.setItem(ACCENT_STORAGE_KEY, def.id);
  } catch {}
}
