export type AccentThemeKey = 'navy' | 'emerald' | 'indigo' | 'amber' | 'slate';
export type SurfaceThemeKey = 'crisp' | 'warm' | 'mint';
export type DensityMode = 'comfortable' | 'compact';
export type BrandIconKey =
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

export interface AppearanceSettings {
  appName: string;
  accentKey: AccentThemeKey;
  surfaceKey: SurfaceThemeKey;
  density: DensityMode;
  brandIcon: BrandIconKey;
  showKpiCards: boolean;
  showCharts: boolean;
  sessionDurationMinutes: number;
  lockSettingsOnLeave: boolean;
}

export const APPEARANCE_STORAGE_KEY = 'bukukas_appearance_v1';

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  appName: 'BukuKas Sheets',
  accentKey: 'navy',
  surfaceKey: 'crisp',
  density: 'comfortable',
  brandIcon: 'wallet',
  showKpiCards: true,
  showCharts: true,
  sessionDurationMinutes: DEFAULT_SESSION_DURATION_MINUTES,
  lockSettingsOnLeave: false,
};

export interface AccentThemeTokens {
  key: AccentThemeKey;
  label: string;
  swatchClass: string;
  primaryBtnClass: string;
  softBadgeClass: string;
  textClass: string;
  barClass: string;
  ringFocusClass: string;
}

export const ACCENT_THEMES: Record<AccentThemeKey, AccentThemeTokens> = {
  navy: {
    key: 'navy',
    label: 'Biru Navy',
    swatchClass: 'bg-[#1E3A8A]',
    primaryBtnClass: 'bg-[#1E3A8A] hover:bg-blue-900 text-white',
    softBadgeClass: 'bg-blue-50 border-blue-200 text-[#1E3A8A]',
    textClass: 'text-[#1E3A8A]',
    barClass: 'bg-[#1E3A8A]',
    ringFocusClass: 'focus:border-[#1E3A8A]',
  },
  emerald: {
    key: 'emerald',
    label: 'Hijau Zamrud',
    swatchClass: 'bg-emerald-700',
    primaryBtnClass: 'bg-emerald-700 hover:bg-emerald-800 text-white',
    softBadgeClass: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    textClass: 'text-emerald-700',
    barClass: 'bg-emerald-700',
    ringFocusClass: 'focus:border-emerald-700',
  },
  indigo: {
    key: 'indigo',
    label: 'Indigo Modern',
    swatchClass: 'bg-indigo-700',
    primaryBtnClass: 'bg-indigo-700 hover:bg-indigo-800 text-white',
    softBadgeClass: 'bg-indigo-50 border-indigo-200 text-indigo-800',
    textClass: 'text-indigo-700',
    barClass: 'bg-indigo-700',
    ringFocusClass: 'focus:border-indigo-700',
  },
  amber: {
    key: 'amber',
    label: 'Amber Hangat',
    swatchClass: 'bg-amber-700',
    primaryBtnClass: 'bg-amber-700 hover:bg-amber-800 text-white',
    softBadgeClass: 'bg-amber-50 border-amber-200 text-amber-800',
    textClass: 'text-amber-700',
    barClass: 'bg-amber-700',
    ringFocusClass: 'focus:border-amber-700',
  },
  slate: {
    key: 'slate',
    label: 'Arang Minimalis',
    swatchClass: 'bg-slate-900',
    primaryBtnClass: 'bg-slate-900 hover:bg-slate-800 text-white',
    softBadgeClass: 'bg-slate-100 border-slate-300 text-slate-900',
    textClass: 'text-slate-900',
    barClass: 'bg-slate-900',
    ringFocusClass: 'focus:border-slate-900',
  },
};

export interface SurfaceThemeTokens {
  key: SurfaceThemeKey;
  label: string;
  pageBgClass: string;
  cardBgClass: string;
  previewSwatchClass: string;
}

export const SURFACE_THEMES: Record<SurfaceThemeKey, SurfaceThemeTokens> = {
  crisp: {
    key: 'crisp',
    label: 'Putih Bersih',
    pageBgClass: 'bg-[#F8FAFC]',
    cardBgClass: 'bg-white border-slate-200',
    previewSwatchClass: 'bg-[#F8FAFC] border-slate-300',
  },
  warm: {
    key: 'warm',
    label: 'Kertas Hangat',
    pageBgClass: 'bg-[#FAF8F5]',
    cardBgClass: 'bg-[#FFFEFC] border-stone-200',
    previewSwatchClass: 'bg-[#FAF8F5] border-stone-300',
  },
  mint: {
    key: 'mint',
    label: 'Sejuk Mint',
    pageBgClass: 'bg-[#F2F7F5]',
    cardBgClass: 'bg-white border-emerald-200/75',
    previewSwatchClass: 'bg-[#F2F7F5] border-emerald-300',
  },
};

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
      surfaceKey:
        parsed.surfaceKey && parsed.surfaceKey in SURFACE_THEMES
          ? parsed.surfaceKey
          : DEFAULT_APPEARANCE.surfaceKey,
      density:
        parsed.density === 'compact' || parsed.density === 'comfortable'
          ? parsed.density
          : DEFAULT_APPEARANCE.density,
      brandIcon:
        parsed.brandIcon &&
        ['wallet', 'piggy', 'store', 'trending', 'landmark', 'sheet'].includes(
          parsed.brandIcon,
        )
          ? parsed.brandIcon
          : DEFAULT_APPEARANCE.brandIcon,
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
