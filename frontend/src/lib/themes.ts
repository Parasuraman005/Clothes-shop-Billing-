import type { ThemeId } from '../types.ts';

export interface ThemePreset {
  id: ThemeId;
  name: string;
  subtitle: string;
  primary: string;
  primaryDark: string;
  accent: string;
  accentHover: string;
  surfaceTint: string;
  surfaceTintHover: string;
  surfaceTintBorder: string;
  bg: string;
  border: string;
  text: string;
  muted: string;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'navy_retail',
    name: 'Modern Retail Blue',
    subtitle: 'Classic navy navigation with crisp action blue accents',
    primary: '#173B57',
    primaryDark: '#123047',
    accent: '#2878B5',
    accentHover: '#1f6397',
    surfaceTint: '#EAF3FA',
    surfaceTintHover: '#d8eaf8',
    surfaceTintBorder: '#C7DFF2',
    bg: '#F5F7FA',
    border: '#DCE3EC',
    text: '#263445',
    muted: '#5A6B7F',
  },
  {
    id: 'emerald_atelier',
    name: 'Emerald Atelier',
    subtitle: 'Deep forest emerald header with fresh mint surfaces',
    primary: '#123E35',
    primaryDark: '#0D2E27',
    accent: '#1D7A63',
    accentHover: '#155F4D',
    surfaceTint: '#E6F4EF',
    surfaceTintHover: '#D2ECE3',
    surfaceTintBorder: '#B7DFD1',
    bg: '#F4F8F6',
    border: '#D6E2DD',
    text: '#1E322D',
    muted: '#526B64',
  },
  {
    id: 'charcoal_noir',
    name: 'Charcoal & Amber',
    subtitle: 'Editorial graphite slate paired with warm boutique gold',
    primary: '#1F242D',
    primaryDark: '#14181F',
    accent: '#B96F1F',
    accentHover: '#995A16',
    surfaceTint: '#EFECE7',
    surfaceTintHover: '#E5DFD6',
    surfaceTintBorder: '#D8CFC2',
    bg: '#F6F6F7',
    border: '#DDDDE2',
    text: '#232730',
    muted: '#5E6470',
  },
  {
    id: 'royal_indigo',
    name: 'Royal Indigo',
    subtitle: 'Structured indigo navy with vibrant cobalt controls',
    primary: '#23255B',
    primaryDark: '#191B45',
    accent: '#4B52C6',
    accentHover: '#3A40A8',
    surfaceTint: '#ECEEFB',
    surfaceTintHover: '#DCE0F8',
    surfaceTintBorder: '#C4CAF1',
    bg: '#F5F6FA',
    border: '#DCDEEC',
    text: '#242640',
    muted: '#5D6180',
  },
  {
    id: 'terracotta_boutique',
    name: 'Espresso & Terracotta',
    subtitle: 'Warm artisanal espresso with burnt terracotta accents',
    primary: '#422723',
    primaryDark: '#2F1B18',
    accent: '#B95439',
    accentHover: '#99432C',
    surfaceTint: '#F6ECE8',
    surfaceTintHover: '#EEDCD5',
    surfaceTintBorder: '#DFC4BA',
    bg: '#FAF6F4',
    border: '#E6DCD8',
    text: '#332421',
    muted: '#735E59',
  },
];

function getThemePreset(themeId: ThemeId | string | undefined): ThemePreset {
  return THEME_PRESETS.find((t) => t.id === themeId) ?? THEME_PRESETS[0];
}

export function applyThemeToDocument(themeId: ThemeId | string | undefined): void {
  const preset = getThemePreset(themeId);
  const root = document.documentElement;
  root.setAttribute('data-theme', preset.id);
  root.style.setProperty('--theme-primary', preset.primary);
  root.style.setProperty('--theme-primary-dark', preset.primaryDark);
  root.style.setProperty('--theme-accent', preset.accent);
  root.style.setProperty('--theme-accent-hover', preset.accentHover);
  root.style.setProperty('--theme-surface-tint', preset.surfaceTint);
  root.style.setProperty('--theme-surface-tint-hover', preset.surfaceTintHover);
  root.style.setProperty('--theme-surface-tint-border', preset.surfaceTintBorder);
  root.style.setProperty('--theme-bg', preset.bg);
  root.style.setProperty('--theme-border', preset.border);
  root.style.setProperty('--theme-text', preset.text);
  root.style.setProperty('--theme-muted', preset.muted);
}
