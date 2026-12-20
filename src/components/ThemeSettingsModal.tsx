import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Landmark,
  Layers,
  LayoutGrid,
  Loader2,
  Lock,
  Palette,
  PiggyBank,
  RotateCcw,
  ShieldCheck,
  ShieldOff,
  Store,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  AuthSetupPasswordRequiredError,
  changePasswordInAppsScript,
  updateAuthModeInAppsScript,
  updateSessionDurationInAppsScript,
} from '../lib/authSession';
import {
  ACCENT_THEMES,
  AccentThemeKey,
  AppearanceSettings,
  BrandIconKey,
  clampSessionDurationMinutes,
  DEFAULT_APPEARANCE,
  formatSessionDurationLabel,
  MAX_SESSION_DURATION_MINUTES,
  MIN_SESSION_DURATION_MINUTES,
  SURFACE_THEMES,
  SurfaceThemeKey,
} from '../lib/appearance';

interface ThemeSettingsModalProps {
  isOpen: boolean;
  settings: AppearanceSettings;
  appsScriptUrl: string;
  loginEnabled: boolean;
  sessionExpiresAt?: number | null;
  onChange: (next: AppearanceSettings) => void;
  onAuthModeChanged?: (enabled: boolean, expiresAt: number | null) => void;
  onPasswordChanged?: (expiresAt: number) => void;
  onSessionDurationUpdated?: (minutes: number, expiresAt: number) => void;
  onOpenCategories?: () => void;
  onClose: () => void;
}

const SESSION_PRESETS: { minutes: number; label: string }[] = [
  { minutes: 15, label: '15 Menit' },
  { minutes: 30, label: '30 Menit' },
  { minutes: 60, label: '1 Jam' },
  { minutes: 180, label: '3 Jam' },
  { minutes: 720, label: '12 Jam' },
  { minutes: 1440, label: '24 Jam' },
];

const BRAND_ICON_OPTIONS: {
  key: BrandIconKey;
  label: string;
}[] = [
  { key: 'logo', label: 'Logo DN' },
  { key: 'wallet', label: 'Dompet' },
  { key: 'piggy', label: 'Celengan' },
  { key: 'store', label: 'Kas Toko' },
  { key: 'trending', label: 'Grafik' },
  { key: 'landmark', label: 'Bank' },
  { key: 'sheet', label: 'Sheet' },
];

export const BrandAvatar: React.FC<{
  brandIcon: BrandIconKey;
  accentBgClass?: string;
  sizeClass?: string;
}> = ({
  brandIcon,
  accentBgClass = 'bg-[#1E3A8A]',
  sizeClass = 'w-9 h-9',
}) => {
  if (brandIcon === 'logo') {
    return (
      <div
        className={`${sizeClass} rounded-xl shrink-0 flex items-center justify-center overflow-hidden`}
      >
        <img
          src="/brand-logo.png?v=2"
          alt="Logo aplikasi"
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  const iconMap: Record<Exclude<BrandIconKey, 'logo'>, React.ReactNode> = {
    wallet: <Wallet className="w-4 h-4 text-white" />,
    piggy: <PiggyBank className="w-4 h-4 text-white" />,
    store: <Store className="w-4 h-4 text-white" />,
    trending: <TrendingUp className="w-4 h-4 text-white" />,
    landmark: <Landmark className="w-4 h-4 text-white" />,
    sheet: <FileSpreadsheet className="w-4 h-4 text-white" />,
  };

  return (
    <div
      className={`${sizeClass} rounded-xl ${accentBgClass} bk-accent-bg shrink-0 flex items-center justify-center`}
    >
      {iconMap[brandIcon] || iconMap.wallet}
    </div>
  );
};

export const ThemeSettingsModal: React.FC<ThemeSettingsModalProps> = ({
  isOpen,
  settings,
  appsScriptUrl,
  loginEnabled,
  sessionExpiresAt,
  onChange,
  onAuthModeChanged,
  onPasswordChanged,
  onSessionDurationUpdated,
  onOpenCategories,
  onClose,
}) => {
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [isSavingPassword, setIsSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  const [showDisableLoginForm, setShowDisableLoginForm] = useState(false);
  const [disableConfirmPassword, setDisableConfirmPassword] = useState('');
  const [showDisablePassword, setShowDisablePassword] = useState(false);
  const [showEnableSetupForm, setShowEnableSetupForm] = useState(false);
  const [enableNewPassword, setEnableNewPassword] = useState('');
  const [enableConfirmPassword, setEnableConfirmPassword] = useState('');
  const [isSavingAuthMode, setIsSavingAuthMode] = useState(false);
  const [authModeFeedback, setAuthModeFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const [customMinutesInput, setCustomMinutesInput] = useState(() =>
    String(settings.sessionDurationMinutes),
  );
  const [isSavingSession, setIsSavingSession] = useState(false);
  const [sessionFeedback, setSessionFeedback] = useState<{
    tone: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCustomMinutesInput(String(settings.sessionDurationMinutes));
    } else {
      setShowPasswordForm(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowPasswords(false);
      setPasswordError(null);
      setPasswordSuccess(null);
      setShowDisableLoginForm(false);
      setDisableConfirmPassword('');
      setShowDisablePassword(false);
      setShowEnableSetupForm(false);
      setEnableNewPassword('');
      setEnableConfirmPassword('');
      setAuthModeFeedback(null);
      setSessionFeedback(null);
    }
  }, [isOpen, settings.sessionDurationMinutes]);

  if (!isOpen) return null;

  const accent = ACCENT_THEMES[settings.accentKey];

  const updateField = <K extends keyof AppearanceSettings>(
    key: K,
    value: AppearanceSettings[K],
  ) => {
    onChange({ ...settings, [key]: value });
  };

  const handleApplySessionDuration = async (rawMinutes: number) => {
    const minutes = clampSessionDurationMinutes(rawMinutes);
    setCustomMinutesInput(String(minutes));
    setSessionFeedback(null);
    setIsSavingSession(true);

    onChange({ ...settings, sessionDurationMinutes: minutes });

    try {
      const res = await updateSessionDurationInAppsScript(
        minutes,
        appsScriptUrl,
      );
      onSessionDurationUpdated?.(minutes, res.expiresAt);
      if (res.requiresAppsScriptUpdate) {
        setSessionFeedback({
          tone: 'warning',
          text: `Disimpan (${formatSessionDurationLabel(minutes)}). Catatan: durasi di atas 1 jam butuh perbarui kode di Setup Apps Script agar token server ikut diperpanjang.`,
        });
      } else {
        setSessionFeedback({
          tone: 'success',
          text: `Waktu sesi logout diatur ke ${formatSessionDurationLabel(minutes)}.`,
        });
      }
    } catch (err: unknown) {
      setSessionFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan durasi sesi ke server.',
      });
    } finally {
      setIsSavingSession(false);
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (!currentPassword.trim()) {
      setPasswordError('Masukkan sandi saat ini terlebih dahulu.');
      return;
    }
    const trimmedNew = newPassword.trim();
    if (trimmedNew.length < 4) {
      setPasswordError('Sandi baru minimal 4 karakter.');
      return;
    }
    if (trimmedNew !== confirmPassword.trim()) {
      setPasswordError('Konfirmasi sandi baru tidak cocok.');
      return;
    }

    setIsSavingPassword(true);
    try {
      const { expiresAt } = await changePasswordInAppsScript(
        currentPassword,
        trimmedNew,
        appsScriptUrl,
        settings.sessionDurationMinutes,
      );
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSuccess('Sandi masuk baru berhasil disimpan.');
      onPasswordChanged?.(expiresAt);
    } catch (err: unknown) {
      setPasswordError(
        err instanceof Error ? err.message : 'Gagal mengubah sandi masuk.',
      );
    } finally {
      setIsSavingPassword(false);
    }
  };

  const handleDisableLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthModeFeedback(null);
    if (!disableConfirmPassword.trim()) {
      setAuthModeFeedback({
        tone: 'error',
        text: 'Masukkan sandi saat ini terlebih dahulu untuk menonaktifkan fitur login.',
      });
      return;
    }

    setIsSavingAuthMode(true);
    try {
      const res = await updateAuthModeInAppsScript(
        {
          enabled: false,
          currentPassword: disableConfirmPassword,
          sessionDurationMinutes: settings.sessionDurationMinutes,
        },
        appsScriptUrl,
      );
      setDisableConfirmPassword('');
      setShowDisablePassword(false);
      setShowDisableLoginForm(false);
      setShowPasswordForm(false);
      setAuthModeFeedback({
        tone: 'success',
        text: 'Fitur login berhasil dinonaktifkan. Dashboard kini langsung terbuka tanpa sandi.',
      });
      onAuthModeChanged?.(res.loginEnabled, res.expiresAt);
    } catch (err: unknown) {
      setAuthModeFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menonaktifkan fitur login.',
      });
    } finally {
      setIsSavingAuthMode(false);
    }
  };

  const handleEnableLogin = async (withNewPassword = false) => {
    setAuthModeFeedback(null);

    if (withNewPassword) {
      const trimmed = enableNewPassword.trim();
      if (trimmed.length < 4) {
        setAuthModeFeedback({
          tone: 'error',
          text: 'Sandi baru minimal 4 karakter.',
        });
        return;
      }
      if (trimmed !== enableConfirmPassword.trim()) {
        setAuthModeFeedback({
          tone: 'error',
          text: 'Konfirmasi sandi baru tidak cocok.',
        });
        return;
      }
    }

    setIsSavingAuthMode(true);
    try {
      const res = await updateAuthModeInAppsScript(
        {
          enabled: true,
          newPassword: withNewPassword ? enableNewPassword.trim() : undefined,
          sessionDurationMinutes: settings.sessionDurationMinutes,
        },
        appsScriptUrl,
      );
      setShowEnableSetupForm(false);
      setEnableNewPassword('');
      setEnableConfirmPassword('');
      setAuthModeFeedback({
        tone: 'success',
        text: 'Fitur login diaktifkan kembali. Akses dashboard kini dilindungi sandi.',
      });
      onAuthModeChanged?.(res.loginEnabled, res.expiresAt);
    } catch (err: unknown) {
      if (err instanceof AuthSetupPasswordRequiredError) {
        setShowEnableSetupForm(true);
      }
      setAuthModeFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal mengaktifkan kembali fitur login.',
      });
    } finally {
      setIsSavingAuthMode(false);
    }
  };

  const expiryTimeText = sessionExpiresAt
    ? (() => {
        const d = new Date(sessionExpiresAt);
        const hh = String(d.getHours()).padStart(2, '0');
        const mm = String(d.getMinutes()).padStart(2, '0');
        return `berakhir pukul ${hh}:${mm}`;
      })()
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 backdrop-blur-[1px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="appearance-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-t-3xl sm:rounded-2xl max-w-lg w-full overflow-hidden shadow-xl max-h-[92dvh] flex flex-col">
        <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-2.5 mb-0.5 sm:hidden shrink-0" />

        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Palette className={`w-5 h-5 ${accent.textClass} shrink-0`} />
            <h2
              id="appearance-modal-title"
              className="text-base font-semibold text-slate-900 truncate"
            >
              Pengaturan Aplikasi &amp; Tampilan
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan tampilan"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 pb-safe overflow-y-auto space-y-5 text-sm">
          {/* Identity: Name & Icon */}
          <div className="space-y-3">
            <div className="space-y-1.5">
              <label
                htmlFor="appearance-app-name"
                className="block text-xs font-semibold text-slate-700"
              >
                Judul Buku Kas
              </label>
              <input
                id="appearance-app-name"
                type="text"
                maxLength={40}
                value={settings.appName}
                onChange={(e) => updateField('appName', e.target.value)}
                placeholder="BukuKas Sheets"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[44px] text-base sm:text-sm text-slate-900 focus:border-[#1E3A8A] focus:outline-none"
              />
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-700">
                Ikon Utama
              </span>
              <div className="grid grid-cols-3 gap-2">
                {BRAND_ICON_OPTIONS.map((opt) => {
                  const selected = settings.brandIcon === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => updateField('brandIcon', opt.key)}
                      className={`flex items-center gap-2 p-2 min-h-[44px] rounded-xl border text-left transition-colors ${
                        selected
                          ? `${accent.softBadgeClass} font-semibold`
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <BrandAvatar
                        brandIcon={opt.key}
                        accentBgClass={accent.swatchClass}
                        sizeClass="w-7 h-7"
                      />
                      <span className="text-xs truncate">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Accent Color */}
          <div className="space-y-2 pt-3 border-t border-slate-100">
            <span className="block text-xs font-semibold text-slate-700">
              Warna Aksen Utama
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(Object.keys(ACCENT_THEMES) as AccentThemeKey[]).map((key) => {
                const item = ACCENT_THEMES[key];
                const active = settings.accentKey === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => updateField('accentKey', key)}
                    className={`flex items-center gap-2.5 px-3 py-2.5 min-h-[44px] rounded-xl border text-xs transition-colors ${
                      active
                        ? `${item.softBadgeClass} font-semibold`
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full ${item.swatchClass} shrink-0`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Background Surface */}
          <div className="space-y-2 pt-3 border-t border-slate-100">
            <span className="block text-xs font-semibold text-slate-700">
              Nuansa Latar Belakang
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(SURFACE_THEMES) as SurfaceThemeKey[]).map((key) => {
                const item = SURFACE_THEMES[key];
                const active = settings.surfaceKey === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => updateField('surfaceKey', key)}
                    className={`flex items-center gap-2 px-2.5 py-2.5 min-h-[44px] rounded-xl border text-xs transition-colors ${
                      active
                        ? `${accent.softBadgeClass} font-semibold`
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-md border ${item.previewSwatchClass} shrink-0`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Density & Section Toggles */}
          <div className="space-y-3 pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <LayoutGrid className="w-4 h-4 text-slate-400" />
                <span>Kepadatan Tata Letak</span>
              </div>
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => updateField('density', 'comfortable')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors min-h-[34px] ${
                    settings.density === 'comfortable'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Nyaman
                </button>
                <button
                  type="button"
                  onClick={() => updateField('density', 'compact')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors min-h-[34px] ${
                    settings.density === 'compact'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Ringkas
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-700">
                Elemen Dashboard yang Ditampilkan
              </span>
              <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
                <span className="text-xs font-medium text-slate-700">
                  4 Kotak Ringkasan (Pemasukan, Pengeluaran, Saldo, Rasio)
                </span>
                <input
                  type="checkbox"
                  checked={settings.showKpiCards}
                  onChange={(e) =>
                    updateField('showKpiCards', e.target.checked)
                  }
                  className="w-4 h-4 rounded border-slate-300 text-[#1E3A8A]"
                />
              </label>

              <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
                <span className="text-xs font-medium text-slate-700">
                  Grafik Arus Kas &amp; Pengeluaran per Kategori
                </span>
                <input
                  type="checkbox"
                  checked={settings.showCharts}
                  onChange={(e) => updateField('showCharts', e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-[#1E3A8A]"
                />
              </label>
            </div>
          </div>

          {onOpenCategories && (
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <Layers className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>Kategori &amp; Keterangan AI</span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tambah atau edit daftar kategori pengeluaran dan acuan Gemini AI.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCategories();
                }}
                className="px-3.5 py-2 min-h-[40px] text-xs font-semibold text-[#1E3A8A] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                Kelola Kategori
              </button>
            </div>
          )}

          {/* Login Protection Toggle */}
          <div className="space-y-3 pt-3 border-t border-slate-100">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  {loginEnabled ? (
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <ShieldOff className="w-4 h-4 text-amber-600 shrink-0" />
                  )}
                  <span>Fitur Login Dashboard</span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {loginEnabled
                    ? 'Aktif · Halaman meminta sandi masuk sebelum membuka data.'
                    : 'Nonaktif · Dashboard terbuka langsung tanpa meminta sandi.'}
                </p>
              </div>

              {loginEnabled ? (
                <button
                  type="button"
                  disabled={isSavingAuthMode}
                  onClick={() => {
                    setShowDisableLoginForm((v) => !v);
                    setDisableConfirmPassword('');
                    setAuthModeFeedback(null);
                  }}
                  className="px-3 py-1.5 min-h-[36px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  {showDisableLoginForm ? 'Batal' : 'Nonaktifkan'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isSavingAuthMode}
                  onClick={() => void handleEnableLogin(false)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${accent.primaryBtnClass}`}
                >
                  {isSavingAuthMode && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>Aktifkan Login</span>
                </button>
              )}
            </div>

            {showDisableLoginForm && loginEnabled && (
              <form
                onSubmit={(e) => void handleDisableLoginSubmit(e)}
                className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-3"
              >
                <p className="text-xs text-slate-600 leading-relaxed">
                  Jika dinonaktifkan, siapa saja yang membuka link aplikasi ini
                  dapat langsung melihat dan mengubah data tanpa sandi. Masukkan
                  sandi saat ini untuk konfirmasi:
                </p>
                <div className="relative">
                  <input
                    type={showDisablePassword ? 'text' : 'password'}
                    value={disableConfirmPassword}
                    onChange={(e) => setDisableConfirmPassword(e.target.value)}
                    placeholder="Masukkan sandi saat ini..."
                    autoComplete="current-password"
                    className="w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-12 py-2.5 min-h-[42px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowDisablePassword((v) => !v)}
                    aria-label={
                      showDisablePassword
                        ? 'Sembunyikan sandi'
                        : 'Tampilkan sandi'
                    }
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg"
                  >
                    {showDisablePassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={isSavingAuthMode}
                    onClick={() => {
                      setShowDisableLoginForm(false);
                      setDisableConfirmPassword('');
                      setAuthModeFeedback(null);
                    }}
                    className="px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl transition-colors"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingAuthMode}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl transition-colors disabled:opacity-60"
                  >
                    {isSavingAuthMode && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    )}
                    <span>Ya, Nonaktifkan Login</span>
                  </button>
                </div>
              </form>
            )}

            {showEnableSetupForm && !loginEnabled && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleEnableLogin(true);
                }}
                className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2.5"
              >
                <p className="text-xs text-slate-600 leading-relaxed">
                  Buat sandi masuk baru (minimal 4 karakter) sebelum mengaktifkan
                  fitur login:
                </p>
                <input
                  type="password"
                  value={enableNewPassword}
                  onChange={(e) => setEnableNewPassword(e.target.value)}
                  placeholder="Sandi baru (min. 4 karakter)"
                  autoComplete="new-password"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[42px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                />
                <input
                  type="password"
                  value={enableConfirmPassword}
                  onChange={(e) => setEnableConfirmPassword(e.target.value)}
                  placeholder="Ulangi sandi baru"
                  autoComplete="new-password"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[42px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={isSavingAuthMode}
                    onClick={() => {
                      setShowEnableSetupForm(false);
                      setEnableNewPassword('');
                      setEnableConfirmPassword('');
                      setAuthModeFeedback(null);
                    }}
                    className="px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl transition-colors"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingAuthMode}
                    className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-semibold rounded-xl transition-colors disabled:opacity-60 ${accent.primaryBtnClass}`}
                  >
                    {isSavingAuthMode && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    )}
                    <span>Simpan &amp; Aktifkan Login</span>
                  </button>
                </div>
              </form>
            )}

            {authModeFeedback && (
              <div
                role={authModeFeedback.tone === 'error' ? 'alert' : 'status'}
                className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed flex items-center gap-2 ${
                  authModeFeedback.tone === 'error'
                    ? 'border-red-200 bg-red-50 text-red-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {authModeFeedback.tone === 'success' && (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                )}
                <span>{authModeFeedback.text}</span>
              </div>
            )}
          </div>

          {loginEnabled && (
            <>
              {/* Session Timeout Setting */}
              <div className="space-y-3 pt-3 border-t border-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                    <Clock className="w-4 h-4 text-slate-400" />
                    <span>Waktu Sesi Logout Otomatis</span>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {formatSessionDurationLabel(
                      settings.sessionDurationMinutes,
                    )}
                    {expiryTimeText ? ` · ${expiryTimeText}` : ''}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {SESSION_PRESETS.map((preset) => {
                    const isSelected =
                      settings.sessionDurationMinutes === preset.minutes;
                    return (
                      <button
                        key={preset.minutes}
                        type="button"
                        disabled={isSavingSession}
                        onClick={() =>
                          void handleApplySessionDuration(preset.minutes)
                        }
                        className={`px-2.5 py-2 min-h-[40px] rounded-xl border text-xs transition-colors whitespace-nowrap disabled:opacity-50 ${
                          isSelected
                            ? `${accent.softBadgeClass} font-semibold`
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={MIN_SESSION_DURATION_MINUTES}
                      max={MAX_SESSION_DURATION_MINUTES}
                      value={customMinutesInput}
                      onChange={(e) => setCustomMinutesInput(e.target.value)}
                      aria-label="Durasi sesi logout dalam menit"
                      placeholder="Durasi (menit)"
                      className="w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-14 py-2 min-h-[42px] text-base sm:text-sm font-mono tabular-nums text-slate-900 focus:border-[#1E3A8A] focus:outline-none"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">
                      menit
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={isSavingSession}
                    onClick={() =>
                      void handleApplySessionDuration(
                        Number(customMinutesInput),
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[42px] text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    {isSavingSession && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    )}
                    <span>Terapkan</span>
                  </button>
                </div>

                {sessionFeedback && (
                  <div
                    role="status"
                    className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
                      sessionFeedback.tone === 'error'
                        ? 'border-red-200 bg-red-50 text-red-800'
                        : sessionFeedback.tone === 'warning'
                          ? 'border-amber-200 bg-amber-50 text-amber-900'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    }`}
                  >
                    {sessionFeedback.text}
                  </div>
                )}
              </div>

              {/* Change Password Section */}
              <div className="space-y-3 pt-3 border-t border-slate-100">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                    <Lock className="w-4 h-4 text-slate-400" />
                    <span>Sandi Masuk Dashboard</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPasswordForm((v) => !v);
                      setPasswordError(null);
                      setPasswordSuccess(null);
                    }}
                    className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                  >
                    {showPasswordForm ? 'Tutup' : 'Ubah Sandi'}
                  </button>
                </div>

                {passwordSuccess && !showPasswordForm && (
                  <div
                    role="status"
                    className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 flex items-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                    <span>{passwordSuccess}</span>
                  </div>
                )}

                {showPasswordForm && (
                  <form
                    onSubmit={(e) => void handleSavePassword(e)}
                    className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-600">
                        Sandi baru langsung disimpan di Apps Script Anda.
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowPasswords((v) => !v)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                      >
                        {showPasswords ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                        <span>{showPasswords ? 'Sembunyikan' : 'Lihat'}</span>
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      <input
                        type={showPasswords ? 'text' : 'password'}
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="Sandi saat ini"
                        autoComplete="current-password"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[42px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                      />
                      <input
                        type={showPasswords ? 'text' : 'password'}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Sandi baru (min. 4 karakter)"
                        autoComplete="new-password"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[42px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                      />
                      <input
                        type={showPasswords ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Ulangi sandi baru"
                        autoComplete="new-password"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[42px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                      />
                    </div>

                    {passwordError && (
                      <div
                        role="alert"
                        className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                      >
                        {passwordError}
                      </div>
                    )}

                    {passwordSuccess && (
                      <div
                        role="status"
                        className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 flex items-center gap-2"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                        <span>{passwordSuccess}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isSavingPassword}
                      className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] text-xs font-semibold rounded-xl transition-colors disabled:opacity-60 ${accent.primaryBtnClass}`}
                    >
                      {isSavingPassword ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <KeyRound className="w-4 h-4" />
                      )}
                      <span>
                        {isSavingPassword
                          ? 'Menyimpan Sandi...'
                          : 'Simpan Sandi Baru'}
                      </span>
                    </button>
                  </form>
                )}
              </div>
            </>
          )}

          {/* Actions */}
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => onChange(DEFAULT_APPEARANCE)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Bawaan</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className={`px-5 py-2.5 min-h-[44px] text-sm font-semibold rounded-xl transition-colors ${accent.primaryBtnClass}`}
            >
              Selesai
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
