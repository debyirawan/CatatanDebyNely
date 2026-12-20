import type React from 'react';

export type AccentThemeKey = 'navy' | 'emerald' | 'indigo' | 'amber' | 'slate';
export type SurfaceThemeKey = 'crisp' | 'warm' | 'mint';
export type DensityMode = 'comfortable' | 'compact';
export type CardRadiusMode = 'sharp' | 'rounded' | 'soft' | 'pill';
export type FontStyleMode = 'default' | 'modern' | 'mono' | 'serif';
export type BrandIconKey =
  | 'logo'
  | 'wallet'
  | 'piggy'
  | 'store'
  | 'trending'
  | 'landmark'
  | 'sheet';

export const MIN_SESSION_DURATION_MINUTES = 5;
export const MAX_SESSION_DURATION_MINUTES = 10080; // 7 hari
export const DEFAULT_SESSION_DURATION_MINUTES = 60; // 1 jam

export function clampSessionDurationMinutes(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return DEFAULT_SESSION_DURATION_MINUTES;
  const rounded = Math.round(num);
  return Math.min(
    MAX_SESSION_DURATION_MINUTES,
    Math.max(MIN_SESSION_DURATION_MINUTES, rounded),
  );
}

export function formatSessionDurationLabel(minutes: number): string {
  const safe = clampSessionDurationMinutes(minutes);
  if (safe < 60) {
    return `${safe} menit`;
  }
  if (safe % 1440 === 0) {
    return `${safe / 1440} hari`;
  }
  if (safe % 60 === 0) {
    return `${safe / 60} jam`;
  }
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return `${hours} jam ${mins} menit`;
}

export function normalizeHexColor(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const clean = raw.trim();
  if (!clean) return '';
  const match = clean.match(/^#([0-9a-fA-F]{6})$/);
  if (match) return `#${match[1].toUpperCase()}`;
  const shortMatch = clean.match(/^#([0-9a-fA-F]{3})$/);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return '';
}

export interface AppearanceSettings {
  appName: string;
  accentKey: AccentThemeKey;
  customAccentHex: string;
  surfaceKey: SurfaceThemeKey;
  customPageBgHex: string;
  customCardBgHex: string;
  customBorderHex: string;
  customTextHex: string;
  cardRadius: CardRadiusMode;
  fontStyle: FontStyleMode;
  density: DensityMode;
  brandIcon: BrandIconKey;
  showKpiCards: boolean;
  showCharts: boolean;
  sessionDurationMinutes: number;
  lockSettingsOnLeave: boolean;
}

export type AppearancePatch = Partial<
  Omit<AppearanceSettings, 'sessionDurationMinutes' | 'lockSettingsOnLeave'>
>;

export const APPEARANCE_STORAGE_KEY = 'bukukas_appearance_v1';

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  appName: 'BukuKas Sheets',
  accentKey: 'navy',
  customAccentHex: '',
  surfaceKey: 'crisp',
  customPageBgHex: '',
  customCardBgHex: '',
  customBorderHex: '',
  customTextHex: '',
  cardRadius: 'rounded',
  fontStyle: 'default',
  density: 'comfortable',
  brandIcon: 'logo',
  showKpiCards: true,
  showCharts: true,
  sessionDurationMinutes: DEFAULT_SESSION_DURATION_MINUTES,
  lockSettingsOnLeave: false,
};

export interface AccentThemeTokens {
  key: AccentThemeKey;
  label: string;
  hex: string;
  swatchClass: string;
  primaryBtnClass: string;
  softBadgeClass: string;
  textClass: string;
  barClass: string;
  ringFocusClass: string;
  heroGlowColor: string;
}

export const ACCENT_THEMES: Record<AccentThemeKey, AccentThemeTokens> = {
  navy: {
    key: 'navy',
    label: 'Biru Navy',
    hex: '#1E3A8A',
    swatchClass: 'bg-[#1E3A8A]',
    primaryBtnClass: 'bg-[#1E3A8A] hover:bg-blue-900 text-white bk-accent-btn',
    softBadgeClass: 'bg-blue-50 border-blue-200 text-[#1E3A8A] bk-accent-soft',
    textClass: 'text-[#1E3A8A] bk-accent-text',
    barClass: 'bg-[#1E3A8A] bk-accent-bg',
    ringFocusClass: 'focus:border-[#1E3A8A]',
    heroGlowColor: 'rgba(30, 58, 138, 0.34)',
  },
  emerald: {
    key: 'emerald',
    label: 'Hijau Zamrud',
    hex: '#047857',
    swatchClass: 'bg-emerald-700',
    primaryBtnClass: 'bg-emerald-700 hover:bg-emerald-800 text-white bk-accent-btn',
    softBadgeClass: 'bg-emerald-50 border-emerald-200 text-emerald-800 bk-accent-soft',
    textClass: 'text-emerald-700 bk-accent-text',
    barClass: 'bg-emerald-700 bk-accent-bg',
    ringFocusClass: 'focus:border-emerald-700',
    heroGlowColor: 'rgba(4, 120, 87, 0.34)',
  },
  indigo: {
    key: 'indigo',
    label: 'Indigo Modern',
    hex: '#4338CA',
    swatchClass: 'bg-indigo-700',
    primaryBtnClass: 'bg-indigo-700 hover:bg-indigo-800 text-white bk-accent-btn',
    softBadgeClass: 'bg-indigo-50 border-indigo-200 text-indigo-800 bk-accent-soft',
    textClass: 'text-indigo-700 bk-accent-text',
    barClass: 'bg-indigo-700 bk-accent-bg',
    ringFocusClass: 'focus:border-indigo-700',
    heroGlowColor: 'rgba(67, 56, 202, 0.34)',
  },
  amber: {
    key: 'amber',
    label: 'Amber Hangat',
    hex: '#B45309',
    swatchClass: 'bg-amber-700',
    primaryBtnClass: 'bg-amber-700 hover:bg-amber-800 text-white bk-accent-btn',
    softBadgeClass: 'bg-amber-50 border-amber-200 text-amber-800 bk-accent-soft',
    textClass: 'text-amber-700 bk-accent-text',
    barClass: 'bg-amber-700 bk-accent-bg',
    ringFocusClass: 'focus:border-amber-700',
    heroGlowColor: 'rgba(180, 83, 9, 0.32)',
  },
  slate: {
    key: 'slate',
    label: 'Arang Minimalis',
    hex: '#0F172A',
    swatchClass: 'bg-slate-900',
    primaryBtnClass: 'bg-slate-900 hover:bg-slate-800 text-white bk-accent-btn',
    softBadgeClass: 'bg-slate-100 border-slate-300 text-slate-900 bk-accent-soft',
    textClass: 'text-slate-900 bk-accent-text',
    barClass: 'bg-slate-900 bk-accent-bg',
    ringFocusClass: 'focus:border-slate-900',
    heroGlowColor: 'rgba(51, 65, 85, 0.42)',
  },
};

export interface SurfaceThemeTokens {
  key: SurfaceThemeKey;
  label: string;
  pageBgClass: string;
  cardBgClass: string;
  elevatedCardClass: string;
  previewSwatchClass: string;
}

export const SURFACE_THEMES: Record<SurfaceThemeKey, SurfaceThemeTokens> = {
  crisp: {
    key: 'crisp',
    label: 'Putih Bersih',
    pageBgClass: 'bg-[#F8FAFC]',
    cardBgClass: 'bg-white border-slate-200',
    elevatedCardClass:
      'bg-white/95 border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-14px_rgba(15,23,42,0.08)]',
    previewSwatchClass: 'bg-[#F8FAFC] border-slate-300',
  },
  warm: {
    key: 'warm',
    label: 'Kertas Hangat',
    pageBgClass: 'bg-[#FAF8F5]',
    cardBgClass: 'bg-[#FFFEFC] border-stone-200',
    elevatedCardClass:
      'bg-[#FFFEFC]/95 border-stone-200/85 shadow-[0_1px_2px_rgba(28,25,23,0.04),0_8px_24px_-14px_rgba(28,25,23,0.08)]',
    previewSwatchClass: 'bg-[#FAF8F5] border-stone-300',
  },
  mint: {
    key: 'mint',
    label: 'Sejuk Mint',
    pageBgClass: 'bg-[#F2F7F5]',
    cardBgClass: 'bg-white border-emerald-200/75',
    elevatedCardClass:
      'bg-white/95 border-emerald-200/75 shadow-[0_1px_2px_rgba(6,78,59,0.04),0_8px_24px_-14px_rgba(6,78,59,0.08)]',
    previewSwatchClass: 'bg-[#F2F7F5] border-emerald-300',
  },
};

export const CARD_RADIUS_OPTIONS: { key: CardRadiusMode; label: string }[] = [
  { key: 'sharp', label: 'Tegas' },
  { key: 'rounded', label: 'Standar' },
  { key: 'soft', label: 'Lembut' },
  { key: 'pill', label: 'Sangat Bulat' },
];

export const FONT_STYLE_OPTIONS: { key: FontStyleMode; label: string }[] = [
  { key: 'default', label: 'DM Sans (Bawaan)' },
  { key: 'modern', label: 'Plus Jakarta' },
  { key: 'mono', label: 'Monospace' },
  { key: 'serif', label: 'Klasik Serif' },
];

const VALID_BRAND_ICONS: BrandIconKey[] = [
  'logo',
  'wallet',
  'piggy',
  'store',
  'trending',
  'landmark',
  'sheet',
];

const VALID_CARD_RADIUS: CardRadiusMode[] = [
  'sharp',
  'rounded',
  'soft',
  'pill',
];

const VALID_FONT_STYLES: FontStyleMode[] = [
  'default',
  'modern',
  'mono',
  'serif',
];

export function applyAppearancePatch(
  current: AppearanceSettings,
  patch: AppearancePatch | null | undefined,
  resetToDefault = false,
): AppearanceSettings {
  const base: AppearanceSettings = resetToDefault
    ? {
        ...DEFAULT_APPEARANCE,
        sessionDurationMinutes: current.sessionDurationMinutes,
        lockSettingsOnLeave: current.lockSettingsOnLeave,
      }
    : { ...current };

  if (!patch || typeof patch !== 'object') {
    return base;
  }

  if (typeof patch.appName === 'string' && patch.appName.trim()) {
    base.appName = patch.appName.trim().slice(0, 40);
  }
  if (patch.brandIcon && VALID_BRAND_ICONS.includes(patch.brandIcon)) {
    base.brandIcon = patch.brandIcon;
  }
  if (patch.accentKey && patch.accentKey in ACCENT_THEMES) {
    base.accentKey = patch.accentKey;
  }
  if (patch.customAccentHex !== undefined) {
    base.customAccentHex = normalizeHexColor(patch.customAccentHex);
  }
  if (patch.surfaceKey && patch.surfaceKey in SURFACE_THEMES) {
    base.surfaceKey = patch.surfaceKey;
  }
  if (patch.customPageBgHex !== undefined) {
    base.customPageBgHex = normalizeHexColor(patch.customPageBgHex);
  }
  if (patch.customCardBgHex !== undefined) {
    base.customCardBgHex = normalizeHexColor(patch.customCardBgHex);
  }
  if (patch.customBorderHex !== undefined) {
    base.customBorderHex = normalizeHexColor(patch.customBorderHex);
  }
  if (patch.customTextHex !== undefined) {
    base.customTextHex = normalizeHexColor(patch.customTextHex);
  }
  if (patch.cardRadius && VALID_CARD_RADIUS.includes(patch.cardRadius)) {
    base.cardRadius = patch.cardRadius;
  }
  if (patch.fontStyle && VALID_FONT_STYLES.includes(patch.fontStyle)) {
    base.fontStyle = patch.fontStyle;
  }
  if (patch.density === 'comfortable' || patch.density === 'compact') {
    base.density = patch.density;
  }
  if (typeof patch.showKpiCards === 'boolean') {
    base.showKpiCards = patch.showKpiCards;
  }
  if (typeof patch.showCharts === 'boolean') {
    base.showCharts = patch.showCharts;
  }

  return base;
}

function getRelativeLuminance(hex: string): number {
  const clean = normalizeHexColor(hex);
  if (!clean) return 1;
  const r = parseInt(clean.slice(1, 3), 16) / 255;
  const g = parseInt(clean.slice(3, 5), 16) / 255;
  const b = parseInt(clean.slice(5, 7), 16) / 255;
  const toLinear = (v: number) =>
    v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function darkenHex(hex: string, factor = 0.84): string {
  const clean = normalizeHexColor(hex);
  if (!clean) return '#1E3A8A';
  const r = Math.max(
    0,
    Math.min(255, Math.round(parseInt(clean.slice(1, 3), 16) * factor)),
  );
  const g = Math.max(
    0,
    Math.min(255, Math.round(parseInt(clean.slice(3, 5), 16) * factor)),
  );
  const b = Math.max(
    0,
    Math.min(255, Math.round(parseInt(clean.slice(5, 7), 16) * factor)),
  );
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = normalizeHexColor(hex);
  if (!clean) return `rgba(30, 58, 138, ${alpha})`;
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function buildThemeRootStyle(
  settings: AppearanceSettings,
): React.CSSProperties {
  const customAccent = normalizeHexColor(settings.customAccentHex);
  const customPageBg = normalizeHexColor(settings.customPageBgHex);
  const customCardBg = normalizeHexColor(settings.customCardBgHex);
  const customBorder = normalizeHexColor(settings.customBorderHex);
  const customText = normalizeHexColor(settings.customTextHex);

  const vars: Record<string, string> = {};

  if (customAccent) {
    vars['--bk-accent'] = customAccent;
    vars['--bk-accent-hover'] = darkenHex(customAccent, 0.85);
    vars['--bk-accent-soft'] = hexToRgba(customAccent, 0.12);
    vars['--bk-accent-border'] = hexToRgba(customAccent, 0.32);
    vars['--bk-accent-contrast'] =
      getRelativeLuminance(customAccent) > 0.56 ? '#0F172A' : '#FFFFFF';
  }
  if (customPageBg) {
    vars['--bk-page-bg'] = customPageBg;
  }
  if (customCardBg) {
    vars['--bk-card-bg'] = customCardBg;
  }
  if (customBorder) {
    vars['--bk-border'] = customBorder;
  }
  if (customText) {
    vars['--bk-text'] = customText;
    vars['--bk-muted'] = hexToRgba(customText, 0.7);
  }

  return vars as React.CSSProperties;
}

export function getThemeRootDataAttrs(
  settings: AppearanceSettings,
): Record<string, string | undefined> {
  return {
    'data-bk-custom-accent': settings.customAccentHex ? 'true' : undefined,
    'data-bk-custom-page': settings.customPageBgHex ? 'true' : undefined,
    'data-bk-custom-card': settings.customCardBgHex ? 'true' : undefined,
    'data-bk-custom-border': settings.customBorderHex ? 'true' : undefined,
    'data-bk-custom-text': settings.customTextHex ? 'true' : undefined,
    'data-bk-radius':
      settings.cardRadius !== 'rounded' ? settings.cardRadius : undefined,
    'data-bk-font':
      settings.fontStyle !== 'default' ? settings.fontStyle : undefined,
  };
}

export function loadSavedAppearance(): AppearanceSettings {
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return DEFAULT_APPEARANCE;
    const parsed = JSON.parse(raw) as Partial<AppearanceSettings>;
    return {
      appName:
        typeof parsed.appName === 'string' && parsed.appName.trim()
          ? parsed.appName.trim().slice(0, 40)
          : DEFAULT_APPEARANCE.appName,
      accentKey:
        parsed.accentKey && parsed.accentKey in ACCENT_THEMES
          ? parsed.accentKey
          : DEFAULT_APPEARANCE.accentKey,
      customAccentHex: normalizeHexColor(parsed.customAccentHex),
      surfaceKey:
        parsed.surfaceKey && parsed.surfaceKey in SURFACE_THEMES
          ? parsed.surfaceKey
          : DEFAULT_APPEARANCE.surfaceKey,
      customPageBgHex: normalizeHexColor(parsed.customPageBgHex),
      customCardBgHex: normalizeHexColor(parsed.customCardBgHex),
      customBorderHex: normalizeHexColor(parsed.customBorderHex),
      customTextHex: normalizeHexColor(parsed.customTextHex),
      cardRadius:
        parsed.cardRadius && VALID_CARD_RADIUS.includes(parsed.cardRadius)
          ? parsed.cardRadius
          : DEFAULT_APPEARANCE.cardRadius,
      fontStyle:
        parsed.fontStyle && VALID_FONT_STYLES.includes(parsed.fontStyle)
          ? parsed.fontStyle
          : DEFAULT_APPEARANCE.fontStyle,
      density:
        parsed.density === 'compact' || parsed.density === 'comfortable'
          ? parsed.density
          : DEFAULT_APPEARANCE.density,
      brandIcon: (() => {
        const migratedKey = 'bukukas_custom_logo_migrated_v2';
        try {
          if (localStorage.getItem(migratedKey) !== '1') {
            localStorage.setItem(migratedKey, '1');
            const updated = { ...parsed, brandIcon: 'logo' };
            localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(updated));
            return 'logo' as BrandIconKey;
          }
        } catch {
          // ignore storage errors
        }
        return parsed.brandIcon && VALID_BRAND_ICONS.includes(parsed.brandIcon)
          ? parsed.brandIcon
          : DEFAULT_APPEARANCE.brandIcon;
      })(),
      showKpiCards:
        typeof parsed.showKpiCards === 'boolean'
          ? parsed.showKpiCards
          : DEFAULT_APPEARANCE.showKpiCards,
      showCharts:
        typeof parsed.showCharts === 'boolean'
          ? parsed.showCharts
          : DEFAULT_APPEARANCE.showCharts,
      sessionDurationMinutes: clampSessionDurationMinutes(
        parsed.sessionDurationMinutes,
      ),
      lockSettingsOnLeave:
        typeof parsed.lockSettingsOnLeave === 'boolean'
          ? parsed.lockSettingsOnLeave
          : DEFAULT_APPEARANCE.lockSettingsOnLeave,
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function saveAppearanceSettings(settings: AppearanceSettings): void {
  try {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage failures
  }
}
