import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import {
  ACCENT_THEMES,
  AppearanceSettings,
  buildThemeRootStyle,
  formatSessionDurationLabel,
  getThemeRootDataAttrs,
  SURFACE_THEMES,
} from '../lib/appearance';
import { EASE_OUT_EXPO } from '../lib/motionPresets';
import { BrandAvatar } from './ThemeSettingsModal';

interface LoginGateProps {
  appsScriptUrl: string;
  appearance: AppearanceSettings;
  onLogin: (password: string, appsScriptUrl: string) => Promise<void>;
  onOpenWriteSetup?: () => void;
  externalNotice: string | null;
}

export const LoginGate: React.FC<LoginGateProps> = ({
  appsScriptUrl,
  appearance,
  onLogin,
  onOpenWriteSetup,
  externalNotice,
}) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const accent = ACCENT_THEMES[appearance.accentKey];
  const surface = SURFACE_THEMES[appearance.surfaceKey];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setErrorMsg('Masukkan sandi terlebih dahulu.');
      return;
    }

    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      await onLogin(password, appsScriptUrl);
      setPassword('');
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal memverifikasi sandi. Periksa kembali sandi Anda.';
      setErrorMsg(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      style={buildThemeRootStyle(appearance)}
      {...getThemeRootDataAttrs(appearance)}
      className={`bk-theme-root min-h-screen ${surface.pageBgClass} text-[#0F172A] flex flex-col items-center justify-center px-4 py-8 overflow-x-hidden`}
    >
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
        className="w-full max-w-md"
      >
        <div
          className={`${surface.cardBgClass} border rounded-2xl p-5 sm:p-7 shadow-xs space-y-5`}
        >
          <div className="flex items-center gap-3.5">
            <BrandAvatar
              brandIcon={appearance.brandIcon}
              accentBgClass={accent.swatchClass}
              sizeClass="w-11 h-11"
            />
            <div className="min-w-0">
              <h1 className="font-display text-lg font-bold tracking-tight text-slate-900 truncate">
                {appearance.appName}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                <ShieldCheck
                  className={`w-3.5 h-3.5 ${accent.textClass} shrink-0`}
                />
                <span>
                  Akses terlindungi · sesi aktif{' '}
                  {formatSessionDurationLabel(
                    appearance.sessionDurationMinutes,
                  )}
                </span>
              </p>
            </div>
          </div>

          {externalNotice && (
            <div
              role="status"
              className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 leading-relaxed"
            >
              {externalNotice}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="access-password"
                className="block text-xs font-semibold text-slate-700"
              >
                Sandi Masuk
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="access-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  autoComplete="current-password"
                  autoFocus
                  placeholder="Masukkan sandi masuk..."
                  className={`w-full rounded-xl border border-slate-300 bg-white pl-10 pr-12 py-3 min-h-[46px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 ${accent.ringFocusClass} focus:outline-none`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={
                    showPassword ? 'Sembunyikan sandi' : 'Tampilkan sandi'
                  }
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg transition-colors"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 leading-relaxed"
              >
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className={`w-full inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[46px] text-sm font-semibold rounded-xl transition-colors disabled:opacity-60 ${accent.primaryBtnClass}`}
            >
              <KeyRound className="w-4 h-4" />
              <span>
                {isSubmitting ? 'Memeriksa Sandi...' : 'Masuk ke Dashboard'}
              </span>
            </button>
          </form>

          {onOpenWriteSetup && (
            <div className="pt-2 border-t border-slate-100 text-center">
              <button
                type="button"
                onClick={onOpenWriteSetup}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 underline underline-offset-4"
              >
                Ganti URL Apps Script Web App
              </button>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
};
