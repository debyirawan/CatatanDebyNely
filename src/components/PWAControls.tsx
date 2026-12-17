import React from 'react';
import { Download, WifiOff } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const PWAInstallButton: React.FC<{ className?: string }> = ({
  className = '',
}) => {
  const { canInstall, isInstalled, promptInstall } = usePWAInstall();

  if (isInstalled || !canInstall) return null;

  return (
    <button
      type="button"
      onClick={() => void promptInstall()}
      aria-label="Instal aplikasi ke layar utama"
      className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 text-xs font-semibold rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap ${className}`}
    >
      <Download className="w-3.5 h-3.5 shrink-0" />
      <span>Instal App</span>
    </button>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed top-safe-3 left-1/2 -translate-x-1/2 z-[70] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-900 text-amber-50 text-xs font-semibold shadow-lg border border-amber-700"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Mode Offline · Perubahan menunggu koneksi</span>
    </div>
  );
};
