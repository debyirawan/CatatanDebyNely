import React, { useSyncExternalStore } from 'react';
import {
  AlertCircle,
  Baby,
  BookOpen,
  Briefcase,
  Car,
  Coffee,
  Cookie,
  Gamepad2,
  Gift,
  Hammer,
  HandHeart,
  HeartPulse,
  Home,
  Landmark,
  Package,
  PartyPopper,
  PiggyBank,
  Plane,
  Shirt,
  ShoppingBasket,
  Smartphone,
  Sprout,
  Store,
  Tag,
  Users,
  Utensils,
  Wallet,
  Zap,
} from 'lucide-react';

export type CategoryIconKey =
  | 'shopping-basket'
  | 'utensils'
  | 'cookie'
  | 'coffee'
  | 'package'
  | 'home'
  | 'smartphone'
  | 'baby'
  | 'shirt'
  | 'heart-pulse'
  | 'zap'
  | 'car'
  | 'sprout'
  | 'hammer'
  | 'party-popper'
  | 'hand-heart'
  | 'users'
  | 'store'
  | 'landmark'
  | 'piggy-bank'
  | 'wallet'
  | 'briefcase'
  | 'book-open'
  | 'gift'
  | 'gamepad'
  | 'plane'
  | 'alert-circle'
  | 'tag';

export interface CategoryIconPreset {
  key: CategoryIconKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  containerClass: string;
  iconClass: string;
}

export const CATEGORY_ICON_PRESETS: CategoryIconPreset[] = [
  {
    key: 'shopping-basket',
    label: 'Belanja & Dapur',
    icon: ShoppingBasket,
    containerClass: 'bg-emerald-50 border-emerald-200/80',
    iconClass: 'text-emerald-700',
  },
  {
    key: 'utensils',
    label: 'Makanan & Lauk',
    icon: Utensils,
    containerClass: 'bg-orange-50 border-orange-200/80',
    iconClass: 'text-orange-600',
  },
  {
    key: 'cookie',
    label: 'Jajan & Camilan',
    icon: Cookie,
    containerClass: 'bg-amber-50 border-amber-200/80',
    iconClass: 'text-amber-600',
  },
  {
    key: 'coffee',
    label: 'Kopi & Hiburan',
    icon: Coffee,
    containerClass: 'bg-amber-50 border-amber-200/80',
    iconClass: 'text-amber-700',
  },
  {
    key: 'package',
    label: 'Barang Habis Pakai',
    icon: Package,
    containerClass: 'bg-sky-50 border-sky-200/80',
    iconClass: 'text-sky-700',
  },
  {
    key: 'home',
    label: 'Rumah & Perabotan',
    icon: Home,
    containerClass: 'bg-slate-100 border-slate-200',
    iconClass: 'text-slate-700',
  },
  {
    key: 'smartphone',
    label: 'Gadget & Elektronik',
    icon: Smartphone,
    containerClass: 'bg-indigo-50 border-indigo-200/80',
    iconClass: 'text-indigo-700',
  },
  {
    key: 'baby',
    label: 'Anak & Bayi',
    icon: Baby,
    containerClass: 'bg-pink-50 border-pink-200/80',
    iconClass: 'text-pink-600',
  },
  {
    key: 'shirt',
    label: 'Pakaian & Gaya',
    icon: Shirt,
    containerClass: 'bg-violet-50 border-violet-200/80',
    iconClass: 'text-violet-700',
  },
  {
    key: 'heart-pulse',
    label: 'Kesehatan & Obat',
    icon: HeartPulse,
    containerClass: 'bg-rose-50 border-rose-200/80',
    iconClass: 'text-rose-600',
  },
  {
    key: 'zap',
    label: 'Listrik & Tagihan',
    icon: Zap,
    containerClass: 'bg-yellow-50 border-yellow-200/80',
    iconClass: 'text-amber-600',
  },
  {
    key: 'car',
    label: 'Kendaraan & Bensin',
    icon: Car,
    containerClass: 'bg-blue-50 border-blue-200/80',
    iconClass: 'text-blue-700',
  },
  {
    key: 'sprout',
    label: 'Ternak & Kebun',
    icon: Sprout,
    containerClass: 'bg-lime-50 border-lime-200/80',
    iconClass: 'text-lime-700',
  },
  {
    key: 'hammer',
    label: 'Renovasi & Perbaikan',
    icon: Hammer,
    containerClass: 'bg-stone-100 border-stone-200',
    iconClass: 'text-stone-700',
  },
  {
    key: 'party-popper',
    label: 'Acara & Perayaan',
    icon: PartyPopper,
    containerClass: 'bg-fuchsia-50 border-fuchsia-200/80',
    iconClass: 'text-fuchsia-700',
  },
  {
    key: 'hand-heart',
    label: 'Sosial & Sedekah',
    icon: HandHeart,
    containerClass: 'bg-teal-50 border-teal-200/80',
    iconClass: 'text-teal-700',
  },
  {
    key: 'users',
    label: 'Orang Tua & Keluarga',
    icon: Users,
    containerClass: 'bg-cyan-50 border-cyan-200/80',
    iconClass: 'text-cyan-700',
  },
  {
    key: 'store',
    label: 'Usaha & Modal',
    icon: Store,
    containerClass: 'bg-indigo-50 border-indigo-200/80',
    iconClass: 'text-indigo-700',
  },
  {
    key: 'landmark',
    label: 'Bank & Pajak',
    icon: Landmark,
    containerClass: 'bg-slate-100 border-slate-200',
    iconClass: 'text-slate-700',
  },
  {
    key: 'piggy-bank',
    label: 'Tabungan & Investasi',
    icon: PiggyBank,
    containerClass: 'bg-emerald-50 border-emerald-200/80',
    iconClass: 'text-emerald-700',
  },
  {
    key: 'wallet',
    label: 'Dompet & Pribadi',
    icon: Wallet,
    containerClass: 'bg-blue-50 border-blue-200/80',
    iconClass: 'text-blue-700',
  },
  {
    key: 'briefcase',
    label: 'Kerja & Bisnis',
    icon: Briefcase,
    containerClass: 'bg-slate-100 border-slate-200',
    iconClass: 'text-slate-700',
  },
  {
    key: 'book-open',
    label: 'Pendidikan & Buku',
    icon: BookOpen,
    containerClass: 'bg-sky-50 border-sky-200/80',
    iconClass: 'text-sky-700',
  },
  {
    key: 'gift',
    label: 'Hadiah & Kado',
    icon: Gift,
    containerClass: 'bg-rose-50 border-rose-200/80',
    iconClass: 'text-rose-600',
  },
  {
    key: 'gamepad',
    label: 'Hobi & Game',
    icon: Gamepad2,
    containerClass: 'bg-violet-50 border-violet-200/80',
    iconClass: 'text-violet-700',
  },
  {
    key: 'plane',
    label: 'Perjalanan & Liburan',
    icon: Plane,
    containerClass: 'bg-cyan-50 border-cyan-200/80',
    iconClass: 'text-cyan-700',
  },
  {
    key: 'alert-circle',
    label: 'Tak Terduga',
    icon: AlertCircle,
    containerClass: 'bg-slate-100 border-slate-200',
    iconClass: 'text-slate-600',
  },
  {
    key: 'tag',
    label: 'Lainnya / Umum',
    icon: Tag,
    containerClass: 'bg-slate-100 border-slate-200',
    iconClass: 'text-slate-600',
  },
];

const PRESET_BY_KEY = new Map<CategoryIconKey, CategoryIconPreset>(
  CATEGORY_ICON_PRESETS.map((preset) => [preset.key, preset]),
);

const CATEGORY_ICONS_STORAGE_KEY = 'bukukas_category_icons_v1';

export function isValidCategoryIconKey(val: unknown): val is CategoryIconKey {
  return typeof val === 'string' && PRESET_BY_KEY.has(val as CategoryIconKey);
}

function normalizeCategoryKey(name: string): string {
  return String(name || '').trim().toLowerCase();
}

function loadCategoryIconMapFromStorage(): Record<string, CategoryIconKey> {
  try {
    const raw = localStorage.getItem(CATEGORY_ICONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: Record<string, CategoryIconKey> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const norm = normalizeCategoryKey(k);
      if (norm && isValidCategoryIconKey(v)) {
        clean[norm] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

let categoryIconStore: Record<string, CategoryIconKey> =
  typeof window !== 'undefined' ? loadCategoryIconMapFromStorage() : {};
const listeners = new Set<() => void>();

function emitIconChange() {
  try {
    localStorage.setItem(
      CATEGORY_ICONS_STORAGE_KEY,
      JSON.stringify(categoryIconStore),
    );
  } catch {
    // ignore storage quota errors
  }
  listeners.forEach((cb) => cb());
}

function subscribeCategoryIcons(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getCategoryIconsSnapshot(): Record<string, CategoryIconKey> {
  return categoryIconStore;
}

export function getSavedCategoryIconKey(
  categoryName: string,
): CategoryIconKey | null {
  const norm = normalizeCategoryKey(categoryName);
  if (!norm) return null;
  return categoryIconStore[norm] || null;
}

export function setCategoryIconOverride(
  categoryName: string,
  iconKey: CategoryIconKey | null,
  oldCategoryName?: string,
): void {
  const normNew = normalizeCategoryKey(categoryName);
  if (!normNew) return;
  const next = { ...categoryIconStore };
  const normOld = oldCategoryName ? normalizeCategoryKey(oldCategoryName) : '';
  if (normOld && normOld !== normNew) {
    delete next[normOld];
  }
  if (iconKey && isValidCategoryIconKey(iconKey)) {
    next[normNew] = iconKey;
  } else {
    delete next[normNew];
  }
  categoryIconStore = next;
  emitIconChange();
}

export function mergeCategoryIconsFromServer(
  serverMap: Record<string, string> | undefined,
): void {
  if (!serverMap || typeof serverMap !== 'object') return;
  let changed = false;
  const next = { ...categoryIconStore };
  for (const [rawName, rawKey] of Object.entries(serverMap)) {
    const norm = normalizeCategoryKey(rawName);
    if (!norm) continue;
    if (isValidCategoryIconKey(rawKey)) {
      if (next[norm] !== rawKey) {
        next[norm] = rawKey;
        changed = true;
      }
    } else if (rawKey === '' && norm in next) {
      delete next[norm];
      changed = true;
    }
  }
  if (changed) {
    categoryIconStore = next;
    emitIconChange();
  }
}

export function detectAutoCategoryIconKey(categoryName: string): CategoryIconKey {
  const c = normalizeCategoryKey(categoryName);

  if (c.includes('dapur') || c.includes('bahan pokok') || c.includes('belanja')) {
    return 'shopping-basket';
  }
  if (c.includes('siap saji') || c.includes('bungkus') || c.includes('lauk')) {
    return 'utensils';
  }
  if (c.includes('jajan') || c.includes('camilan')) {
    return 'cookie';
  }
  if (c.includes('habis pakai') || c.includes('rumah tangga')) {
    return 'package';
  }
  if (c.includes('peralatan') || c.includes('perabotan')) {
    return 'home';
  }
  if (c.includes('elektronik') || c.includes('gadget') || c.includes('hp')) {
    return 'smartphone';
  }
  if (c.includes('anak')) {
    return 'baby';
  }
  if (c.includes('pakaian') || c.includes('penampilan')) {
    return 'shirt';
  }
  if (c.includes('perawatan') || c.includes('kesehatan') || c.includes('obat')) {
    return 'heart-pulse';
  }
  if (
    c.includes('listrik') ||
    c.includes('tagihan') ||
    c.includes('komunikasi') ||
    c.includes('air')
  ) {
    return 'zap';
  }
  if (c.includes('kendaraan') || c.includes('transportasi') || c.includes('bensin')) {
    return 'car';
  }
  if (c.includes('pakan') || c.includes('ternak') || c.includes('ayam')) {
    return 'sprout';
  }
  if (c.includes('renovasi') || c.includes('pemeliharaan aset')) {
    return 'hammer';
  }
  if (c.includes('jamuan') || c.includes('acara') || c.includes('perayaan')) {
    return 'party-popper';
  }
  if (c.includes('sosial') || c.includes('amal') || c.includes('kondangan')) {
    return 'hand-heart';
  }
  if (c.includes('orang tua') || c.includes('keluarga')) {
    return 'users';
  }
  if (c.includes('usaha') || c.includes('modal') || c.includes('operasional')) {
    return 'store';
  }
  if (c.includes('pajak') || c.includes('perbankan') || c.includes('administrasi')) {
    return 'landmark';
  }
  if (c.includes('hiburan') || c.includes('rekreasi') || c.includes('makan di luar')) {
    return 'coffee';
  }
  if (c.includes('tabungan') || c.includes('investasi') || c.includes('darurat')) {
    return 'piggy-bank';
  }
  if (c.includes('tak terduga') || c.includes('lain')) {
    return 'alert-circle';
  }

  return 'tag';
}

export function getCategoryVisual(
  categoryName: string,
  overrideKey?: CategoryIconKey | null,
): CategoryIconPreset {
  if (overrideKey && PRESET_BY_KEY.has(overrideKey)) {
    return PRESET_BY_KEY.get(overrideKey)!;
  }
  if (overrideKey === undefined) {
    const saved = getSavedCategoryIconKey(categoryName);
    if (saved && PRESET_BY_KEY.has(saved)) {
      return PRESET_BY_KEY.get(saved)!;
    }
  }
  const autoKey = detectAutoCategoryIconKey(categoryName);
  return PRESET_BY_KEY.get(autoKey) || CATEGORY_ICON_PRESETS[CATEGORY_ICON_PRESETS.length - 1];
}

interface CategoryIconBadgeProps {
  category: string;
  size?: 'sm' | 'md';
  iconKeyOverride?: CategoryIconKey | null;
}

export const CategoryIconBadge: React.FC<CategoryIconBadgeProps> = ({
  category,
  size = 'sm',
  iconKeyOverride,
}) => {
  const iconMap = useSyncExternalStore(
    subscribeCategoryIcons,
    getCategoryIconsSnapshot,
    getCategoryIconsSnapshot,
  );
  const norm = normalizeCategoryKey(category);
  const resolvedKey =
    iconKeyOverride === undefined ? iconMap[norm] || null : iconKeyOverride;
  const { icon: Icon, containerClass, iconClass } = getCategoryVisual(
    category,
    resolvedKey,
  );
  const boxSize = size === 'md' ? 'w-8 h-8 rounded-xl' : 'w-6 h-6 rounded-lg';
  const iconSize = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';

  return (
    <span
      aria-hidden="true"
      className={`${boxSize} ${containerClass} border inline-flex items-center justify-center shrink-0`}
    >
      <Icon className={`${iconSize} ${iconClass}`} />
    </span>
  );
};
