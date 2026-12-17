import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  Bot,
  CheckCheck,
  Pencil,
  PlusCircle,
  SlidersHorizontal,
  Smartphone,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  ChangeNotificationTone,
  ExternalChangeNotification,
} from '../lib/changeNotifications';
import { EASE_OUT_EXPO } from '../lib/motionPresets';

interface ExternalChangeBannerProps {
  banner: {
    id: number;
    notification: ExternalChangeNotification;
    extraCount: number;
  } | null;
  onDismiss: () => void;
  onOpenHistory: () => void;
}

function ToneIcon({ tone }: { tone: ChangeNotificationTone }) {
  if (tone === 'add') {
    return <PlusCircle className="w-4 h-4 text-emerald-600 shrink-0" />;
  }
  if (tone === 'delete') {
    return <Trash2 className="w-4 h-4 text-rose-600 shrink-0" />;
  }
  if (tone === 'category') {
    return <Tag className="w-4 h-4 text-amber-600 shrink-0" />;
  }
  return <Pencil className="w-4 h-4 text-blue-600 shrink-0" />;
}

export const ExternalChangeBanner: React.FC<ExternalChangeBannerProps> = ({
  banner,
  onDismiss,
  onOpenHistory,
}) => {
  return (
    <AnimatePresence>
      {banner && (
        <motion.div
          key={banner.id}
          initial={{ opacity: 0, y: -14, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -10, scale: 0.98 }}
          transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
          role="status"
          aria-live="polite"
          className="fixed top-safe-header lg:top-20 left-3 right-3 sm:left-auto sm:right-5 sm:w-[390px] z-50 rounded-2xl border border-slate-200 bg-white/95 backdrop-blur-md shadow-xl p-3.5 text-slate-900"
        >
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 p-2 rounded-xl bg-slate-100 shrink-0">
              <ToneIcon tone={banner.notification.tone} />
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs font-bold text-slate-900 truncate">
                    {banner.notification.title}
                  </span>
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-100 text-[10px] font-semibold text-slate-700 shrink-0">
                    {banner.notification.actorKind === 'telegram' ? (
                      <Bot className="w-3 h-3 text-sky-600" />
                    ) : (
                      <Smartphone className="w-3 h-3 text-slate-500" />
                    )}
                    <span className="max-w-[110px] truncate">
                      {banner.notification.actorLabel}
                    </span>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={onDismiss}
                  aria-label="Tutup notifikasi perubahan"
                  className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <p className="text-xs font-medium text-slate-800 leading-snug break-words">
                {banner.notification.subtitle}
              </p>

              {banner.notification.details.length > 1 && (
                <p className="text-[11px] text-slate-500 leading-snug truncate">
                  {banner.notification.details.slice(0, 2).join(' · ')}
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[10px] font-mono text-slate-400 truncate">
                  {banner.notification.timestamp || 'Baru saja'}
                  {banner.extraCount > 0
                    ? ` · +${banner.extraCount} pembaruan lain`
                    : ''}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onDismiss();
                    onOpenHistory();
                  }}
                  className="text-[11px] font-semibold text-[#1E3A8A] hover:underline whitespace-nowrap shrink-0"
                >
                  Lihat Riwayat
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

interface NotificationDrawerProps {
  isOpen: boolean;
  notifications: ExternalChangeNotification[];
  unreadCount: number;
  currentDeviceLabel: string;
  multiNotifEnabled?: boolean;
  accentPrimaryBtnClass: string;
  onClose: () => void;
  onMarkAllRead: () => void;
  onOpenDeviceSettings: () => void;
}

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  isOpen,
  notifications,
  unreadCount,
  currentDeviceLabel,
  multiNotifEnabled = true,
  accentPrimaryBtnClass,
  onClose,
  onMarkAllRead,
  onOpenDeviceSettings,
}) => {
  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="notif-drawer-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
          />

          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
            className="relative z-10 w-full max-w-md bg-white h-full pt-safe pb-safe shadow-2xl border-l border-slate-200 flex flex-col"
          >
            {/* Header */}
            <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0 flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center shrink-0">
                  <Bell className="w-4 h-4 text-slate-700" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="notif-drawer-title"
                    className="text-sm font-bold text-slate-900 truncate"
                  >
                    Aktivitas Perangkat Lain
                  </h2>
                  <p className="text-[11px] text-slate-500 truncate">
                    Perubahan dari HP lain &amp; Bot Telegram
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup panel notifikasi"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Device Bar & Actions */}
            <div className="px-4 sm:px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 min-w-0">
                <Smartphone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate">
                  Perangkat ini:{' '}
                  <strong className="text-slate-900">
                    {currentDeviceLabel}
                  </strong>
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDeviceSettings();
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>Atur</span>
                </button>
                {multiNotifEnabled && unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] text-[11px] font-semibold rounded-lg transition-colors ${accentPrimaryBtnClass}`}
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Tandai Dibaca ({unreadCount})</span>
                  </button>
                )}
              </div>
            </div>

            {!multiNotifEnabled && (
              <div className="px-4 sm:px-5 py-2.5 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-2 text-[11px] text-amber-900">
                <span>
                  Notifikasi pop-up &amp; lencana sedang <strong>OFF</strong>.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDeviceSettings();
                  }}
                  className="font-semibold underline whitespace-nowrap shrink-0"
                >
                  Aktifkan
                </button>
              </div>
            )}

            {/* Notification Feed */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {notifications.length === 0 ? (
                <div className="px-6 py-16 text-center space-y-2.5">
                  <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                    <Bell className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-semibold text-slate-800">
                    Belum ada aktivitas dari perangkat lain
                  </p>
                  <p className="text-xs text-slate-500 leading-relaxed max-w-xs mx-auto">
                    Saat HP lain atau Bot Telegram menambah, mengedit, atau
                    menghapus transaksi, rinciannya akan otomatis tampil di sini.
                  </p>
                </div>
              ) : (
                notifications.map((item) => (
                  <div
                    key={item.id}
                    className={`px-4 sm:px-5 py-3.5 transition-colors ${
                      item.unread ? 'bg-blue-50/45' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="mt-0.5 p-2 rounded-xl bg-slate-100 shrink-0">
                        <ToneIcon tone={item.tone} />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {item.unread && (
                              <span
                                aria-label="Belum dibaca"
                                className="w-2 h-2 rounded-full bg-blue-600 shrink-0"
                              />
                            )}
                            <span className="text-xs font-bold text-slate-900 truncate">
                              {item.title}
                            </span>
                          </div>
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-100 text-[10px] font-semibold text-slate-700 shrink-0">
                            {item.actorKind === 'telegram' ? (
                              <Bot className="w-3 h-3 text-sky-600" />
                            ) : (
                              <Smartphone className="w-3 h-3 text-slate-500" />
                            )}
                            <span className="max-w-[115px] truncate">
                              {item.actorLabel}
                            </span>
                          </span>
                        </div>

                        <p className="text-xs font-medium text-slate-800 leading-snug break-words">
                          {item.subtitle}
                        </p>

                        {item.details.length > 1 && (
                          <ul className="space-y-0.5 pt-0.5 text-[11px] text-slate-600">
                            {item.details.map((line, dIdx) => (
                              <li key={dIdx} className="leading-snug break-words">
                                • {line}
                              </li>
                            ))}
                          </ul>
                        )}

                        <div className="flex items-center justify-between gap-2 pt-0.5 text-[10px] text-slate-400">
                          <span className="font-mono">{item.timestamp}</span>
                          {item.sheetTarget && (
                            <span className="truncate">{item.sheetTarget}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
