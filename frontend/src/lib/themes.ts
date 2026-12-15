import type { FontId, ThemeId } from '../types.ts';

export interface ThemePreset {
  id: ThemeId;
  name: string;
  subtitle: string;
  category: 'Modern & Corporate' | 'Luxury & Boutique' | 'Heritage & Artisanal' | 'Minimalist & Tech';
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

export interface FontPreset {
  id: FontId;
  name: string;
  category: 'Geometric Sans' | 'Neo-Grotesque' | 'Humanist' | 'Contemporary Studio' | 'High-Density';
  designer: string;
  description: string;
  fontFamily: string;
  sampleHeadline: string;
  sampleBody: string;
  bestFor: string;
  weights: string;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'navy_retail',
    name: 'Modern Retail Blue',
    subtitle: 'Classic navy navigation with crisp action blue accents',
    category: 'Modern & Corporate',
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
    category: 'Luxury & Boutique',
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
    category: 'Minimalist & Tech',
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
    category: 'Modern & Corporate',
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
    category: 'Heritage & Artisanal',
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
  {
    id: 'slate_titanium',
    name: 'Titanium Slate & Cyan',
    subtitle: 'Tech-forward obsidian slate with luminous electric cyan highlights',
    category: 'Minimalist & Tech',
    primary: '#0F172A',
    primaryDark: '#020617',
    accent: '#0284C7',
    accentHover: '#0369A1',
    surfaceTint: '#E0F2FE',
    surfaceTintHover: '#BAE6FD',
    surfaceTintBorder: '#7DD3FC',
    bg: '#F8FAFC',
    border: '#E2E8F0',
    text: '#0F172A',
    muted: '#64748B',
  },
  {
    id: 'crimson_luxury',
    name: 'Burgundy Haute Couture',
    subtitle: 'Opulent wine burgundy with vibrant scarlet rose accents',
    category: 'Luxury & Boutique',
    primary: '#4A1525',
    primaryDark: '#330C18',
    accent: '#9F1239',
    accentHover: '#881337',
    surfaceTint: '#FFE4E6',
    surfaceTintHover: '#FECDD3',
    surfaceTintBorder: '#FDA4AF',
    bg: '#FFF1F2',
    border: '#FECDD3',
    text: '#4C0519',
    muted: '#881337',
  },
  {
    id: 'nordic_frost',
    name: 'Nordic Mist & Cobalt',
    subtitle: 'Arctic naval blue with high-contrast electric blue controls',
    category: 'Modern & Corporate',
    primary: '#1E293B',
    primaryDark: '#0F172A',
    accent: '#2563EB',
    accentHover: '#1D4ED8',
    surfaceTint: '#EFF6FF',
    surfaceTintHover: '#DBEAFE',
    surfaceTintBorder: '#BFDBFE',
    bg: '#F8FAFC',
    border: '#E2E8F0',
    text: '#1E293B',
    muted: '#64748B',
  },
  {
    id: 'olive_heritage',
    name: 'Tuscan Olive & Ochre',
    subtitle: 'Earthy Mediterranean olive with warm harvest gold accents',
    category: 'Heritage & Artisanal',
    primary: '#283618',
    primaryDark: '#1B240F',
    accent: '#B08900',
    accentHover: '#947300',
    surfaceTint: '#F5F3E7',
    surfaceTintHover: '#ECE8D4',
    surfaceTintBorder: '#DDD6B8',
    bg: '#FDFCF7',
    border: '#E7E3D2',
    text: '#283618',
    muted: '#606C38',
  },
  {
    id: 'violet_aurora',
    name: 'Amethyst & Iris Velvet',
    subtitle: 'Regal midnight violet paired with vivid purple iris controls',
    category: 'Luxury & Boutique',
    primary: '#2E1065',
    primaryDark: '#1E0A45',
    accent: '#7C3AED',
    accentHover: '#6D28D9',
    surfaceTint: '#F5F3FF',
    surfaceTintHover: '#EDE9FE',
    surfaceTintBorder: '#DDD6FE',
    bg: '#FAF5FF',
    border: '#E9D5FF',
    text: '#2E1065',
    muted: '#6B21A8',
  },
  {
    id: 'sable_bronze',
    name: 'Sable & Antique Bronze',
    subtitle: 'Bespoke tailoring dark umber with lustrous antique bronze',
    category: 'Heritage & Artisanal',
    primary: '#2A2118',
    primaryDark: '#1A140F',
    accent: '#B45309',
    accentHover: '#92400E',
    surfaceTint: '#FEF3C7',
    surfaceTintHover: '#FDE68A',
    surfaceTintBorder: '#FCD34D',
    bg: '#FFFBEB',
    border: '#FDE68A',
    text: '#451A03',
    muted: '#78350F',
  },
  {
    id: 'monochrome_pro',
    name: 'Monochrome Noir & Steel',
    subtitle: 'Precision black-and-white editorial aesthetic with architectural gray',
    category: 'Minimalist & Tech',
    primary: '#111827',
    primaryDark: '#030712',
    accent: '#374151',
    accentHover: '#1F2937',
    surfaceTint: '#F3F4F6',
    surfaceTintHover: '#E5E7EB',
    surfaceTintBorder: '#D1D5DB',
    bg: '#F9FAFB',
    border: '#E5E7EB',
    text: '#111827',
    muted: '#4B5563',
  },
];

export const FONT_PRESETS: FontPreset[] = [
  {
    id: 'plus_jakarta_sans',
    name: 'Plus Jakarta Sans',
    category: 'Geometric Sans',
    designer: 'Gumpita Rahayu / Tokotype',
    description: 'Modern corporate & retail geometric typography with clean open counters and authoritative business presence.',
    fontFamily: '"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif',
    sampleHeadline: 'Apparel Studio & POS Billing',
    sampleBody: 'Fast checkout with automated stock deduction, thermal receipts, and sales telemetry.',
    bestFor: 'Retail apparel, POS checkout counters, modern corporate management',
    weights: 'Regular 400 · Medium 500 · SemiBold 600 · Bold 700 · ExtraBold 800',
  },
  {
    id: 'inter',
    name: 'Inter',
    category: 'Neo-Grotesque',
    designer: 'Rasmus Andersson',
    description: 'Engineered specifically for computer screens with tall x-height, high contrast, and flawless micro-typography.',
    fontFamily: '"Inter", ui-sans-serif, system-ui, sans-serif',
    sampleHeadline: 'High-Density Ledger & Inventory',
    sampleBody: 'Optimized for dense tables, complex multi-column spreadsheets, and audit records.',
    bestFor: 'Data spreadsheets, stock audits, supplier invoice tables',
    weights: 'Regular 400 · Medium 500 · SemiBold 600 · Bold 700',
  },
  {
    id: 'dm_sans',
    name: 'DM Sans',
    category: 'Geometric Sans',
    designer: 'Colophon Foundry',
    description: 'Warm and balanced geometric sans design with humanist open counters for crisp legibility.',
    fontFamily: '"DM Sans", ui-sans-serif, system-ui, sans-serif',
    sampleHeadline: 'Executive Retail Operations',
    sampleBody: 'Balanced letterforms that keep numbers, item codes, and prices exceptionally crisp.',
    bestFor: 'Store dashboards, financial reports, daily registers',
    weights: 'Regular 400 · Medium 500 · SemiBold 600 · Bold 700',
  },
  {
    id: 'outfit',
    name: 'Outfit',
    category: 'Contemporary Studio',
    designer: 'Outfit.io',
    description: 'Delightful Scandinavian-inspired geometric sans combining luxury fashion appeal with digital clarity.',
    fontFamily: '"Outfit", ui-sans-serif, system-ui, sans-serif',
    sampleHeadline: 'Luxury Ready-to-Wear Atelier',
    sampleBody: 'Tailored garment catalogs, premium tags, and elegant customer-facing receipts.',
    bestFor: 'Designer boutiques, luxury fashion houses, modern garment branding',
    weights: 'Regular 400 · Medium 500 · SemiBold 600 · Bold 700',
  },
  {
    id: 'manrope',
    name: 'Manrope',
    category: 'Neo-Grotesque',
    designer: 'Mikhail Sharanda',
    description: 'Open-source crossover sans blending geometric precision with grotesque readability and semi-condensed proportions.',
    fontFamily: '"Manrope", ui-sans-serif, system-ui, sans-serif',
    sampleHeadline: 'Financial Ledgers & Tax Reports',
    sampleBody: 'Clean vertical alignment for multi-currency transactions, GST breakdowns, and margins.',
    bestFor: 'Financial ledgers, multi-cart billing, revenue metrics',
    weights: 'Regular 400 · Medium 500 · SemiBold 600 · Bold 700',
  },
  {
    id: 'public_sans',
    name: 'Public Sans',
    category: 'Neo-Grotesque',
    designer: 'USWDS',
    description: 'Neutral, robust utilitarian typeface designed for government and enterprise portals where clarity is critical.',
    fontFamily: '"Public Sans", ui-sans-serif, system-ui, sans-serif',
    sampleHeadline: 'Enterprise Store Administration',
    sampleBody: 'Dependable structure across dense user permissions, printer protocols, and hardware settings.',
    bestFor: 'Administrative consoles, staff management, hardware settings',
    weights: 'Regular 400 · Medium 500 · SemiBold 600 · Bold 700',
  },
  {
    id: 'urbanist',
    name: 'Urbanist',
    category: 'Geometric Sans',
    designer: 'Corey Hu',
    description: 'Low-contrast, architectural geometric typeface inspired by modernist typography and urban aesthetics.',
    fontFamily: '"Urbanist", ui-sans-serif, system-ui, sans-serif',
    sampleHeadline: 'Minimalist Apparel Brand',
    sampleBody: 'Sophisticated modern cuts, garment barcodes, and clean minimalist checkout registers.',
    bestFor: 'Streetwear studios, minimalist boutiques, contemporary showrooms',
    weights: 'Regular 400 · Medium 500 · SemiBold 600 · Bold 700',
  },
  {
    id: 'bricolage_grotesque',
    name: 'Bricolage Grotesque',
    category: 'Contemporary Studio',
    designer: 'Mathieu Triay',
    description: 'Expressive neo-grotesque featuring French historical roots with optical size scaling and bold personality.',
    fontFamily: '"Bricolage Grotesque", ui-sans-serif, system-ui, sans-serif',
    sampleHeadline: 'Bespoke Tailoring & Handcraft',
    sampleBody: 'Celebrates artisanal craftsmanship with high typographic charm for heritage collections.',
    bestFor: 'Bespoke tailors, artisan linen studios, boutique storefronts',
    weights: 'Regular 400 · Medium 500 · SemiBold 600 · Bold 700',
  },
  {
    id: 'archivo',
    name: 'Archivo',
    category: 'High-Density',
    designer: 'Omnibus-Type',
    description: 'Heavy-duty grotesque with strong horizontal rhythm designed for high-density scanning and swift POS workflows.',
    fontFamily: '"Archivo", ui-sans-serif, system-ui, sans-serif',
    sampleHeadline: 'Rapid Barcode Checkout',
    sampleBody: 'Engineered for high-volume retail, rapid barcode readers, and warehouse fulfillment.',
    bestFor: 'High-traffic retail counters, barcode studios, inventory stockrooms',
    weights: 'Regular 400 · Medium 500 · SemiBold 600 · Bold 700',
  },
  {
    id: 'cabin',
    name: 'Cabin',
    category: 'Humanist',
    designer: 'Pablo Impallari',
    description: 'Humanist sans serif with subtly softened terminals inspired by Edward Johnston and Eric Gill.',
    fontFamily: '"Cabin", ui-sans-serif, system-ui, sans-serif',
    sampleHeadline: 'Approachable Retail Storefront',
    sampleBody: 'Inviting warmth that makes customer-facing bills and product descriptions feel welcoming.',
    bestFor: 'Casual fashion, family apparel, customer-facing POS displays',
    weights: 'Regular 400 · Medium 500 · SemiBold 600 · Bold 700',
  },
  {
    id: 'albert_sans',
    name: 'Albert Sans',
    category: 'Geometric Sans',
    designer: 'Andreas Rasmussen',
    description: 'Nordic geometric sans inspired by Danish modernism, providing a serene and orderly typographic flow.',
    fontFamily: '"Albert Sans", ui-sans-serif, system-ui, sans-serif',
    sampleHeadline: 'Nordic Clean POS System',
    sampleBody: 'Calm and orderly layout flow that prevents visual fatigue during extended cashier shifts.',
    bestFor: 'Clean retail environments, modern apparel chains, touch registers',
    weights: 'Regular 400 · Medium 500 · SemiBold 600 · Bold 700',
  },
  {
    id: 'space_grotesk',
    name: 'Space Grotesk',
    category: 'Contemporary Studio',
    designer: 'Florian Karsten',
    description: 'Proportional monospace aesthetic that merges technical precision with fluid readability.',
    fontFamily: '"Space Grotesk", ui-sans-serif, system-ui, sans-serif',
    sampleHeadline: 'Tech-Forward Garment Studio',
    sampleBody: 'Combines technical SKU data with clean display typography for next-gen retail operations.',
    bestFor: 'Modern tech apparel, SKU-heavy catalogs, digital retail concepts',
    weights: 'Regular 400 · Medium 500 · SemiBold 600 · Bold 700',
  },
];

export function getThemePreset(themeId: ThemeId | string | undefined): ThemePreset {
  return THEME_PRESETS.find((t) => t.id === themeId) ?? THEME_PRESETS[0];
}

export function getFontPreset(fontId: FontId | string | undefined): FontPreset {
  return FONT_PRESETS.find((f) => f.id === fontId) ?? FONT_PRESETS[0];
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

export function applyFontToDocument(fontId: FontId | string | undefined): void {
  const preset = getFontPreset(fontId);
  const root = document.documentElement;
  root.setAttribute('data-font', preset.id);
  root.style.setProperty('--theme-font-sans', preset.fontFamily);
  root.style.setProperty('--theme-font-display', preset.fontFamily);
  if (typeof document !== 'undefined' && document.body) {
    document.body.style.fontFamily = preset.fontFamily;
  }
}
