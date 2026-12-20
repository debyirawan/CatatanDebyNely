import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Bell,
  Calendar,
  CheckSquare,
  FileSpreadsheet,
  LayoutDashboard,
  Link2,
  LogOut,
  Pencil,
  Percent,
  Plus,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  AiInputRule,
  BootstrapPayload,
  CategoryRule,
  DataLogEntry,
  DraftTransaction,
  FilterState,
  PeriodPreset,
  TransactionRecord,
  TransactionType,
} from './types/finance';
import {
  appendCategoryKeywordsInSheet,
  batchDeleteViaAppsScript,
  batchUpdateViaAppsScript,
  clearSheetCache,
  deleteAiRuleInSheet,
  EXPENSE_SHEET_TITLE,
  fetchSpreadsheetRevision,
  INCOME_SHEET_TITLE,
  loadBootstrapData,
  loadHistoryChunk,
  resetAiRulesInSheet,
  restoreFromLogEntry,
  saveAiRuleInSheet,
  saveCategoryIconInSheet,
  saveCategoryInSheet,
  writeViaAppsScript,
} from './lib/sheetsEngine';
import { AppsScriptConflictError } from './lib/appsScriptClient';
import { computeOverallSummary } from './lib/sheetParser';
import {
  applyPendingOpsToSummary,
  applyPendingOpsToTransactions,
  buildTransactionSignature,
  createOptimisticAppendRecords,
  PendingSyncOp,
  preserveClientKeys,
  ReconciledKeyEntry,
} from './lib/optimisticSync';
import {
  cleanAppsScriptUrl,
  isValidAppsScriptUrl,
} from './lib/appsScriptTemplate';
import { warmAiBackend } from './lib/aiParser';
import {
  checkSessionStatus,
  clearInMemorySessionToken,
  loginWithPassword,
  logoutSession,
  setSessionExpiredHandler,
} from './lib/authSession';
import {
  ACCENT_THEMES,
  AppearanceSettings,
  buildThemeRootStyle,
  formatSessionDurationLabel,
  getThemeRootDataAttrs,
  loadSavedAppearance,
  saveAppearanceSettings,
  SURFACE_THEMES,
} from './lib/appearance';
import {
  formatCompactIDR,
  formatIDR,
  formatMonthLabel,
  getMonthBounds,
  getTodayISO,
} from './lib/formatters';
import {
  EASE_OUT_EXPO,
  TRANSITION_VIEW,
} from './lib/motionPresets';
import { DashboardCharts } from './components/DashboardCharts';
import { TransactionTable } from './components/TransactionTable';
import { SettingsSubTab, SettingsView } from './components/SettingsView';
import {
  CategoryLearnUpdate,
  TransactionDrawer,
} from './components/TransactionDrawer';
import { EditTransactionModal } from './components/EditTransactionModal';
import {
  ConfirmMutationModal,
  PendingMutation,
} from './components/ConfirmMutationModal';
import {
  BatchActionMode,
  BatchMutationModal,
  BatchUpdateItemPayload,
} from './components/BatchMutationModal';
import { SimpleSelect } from './components/SimpleSelect';
import { SimpleDatePicker } from './components/SimpleDatePicker';
import { WriteSetupModal } from './components/WriteSetupModal';
import { LoginGate } from './components/LoginGate';
import { BrandAvatar } from './components/ThemeSettingsModal';
import { CategoryModal, CategoryModalState } from './components/CategoryModal';
import { AiRuleModal, AiRuleModalState } from './components/AiRuleModal';
import {
  CategoryIconKey,
  setCategoryIconOverride,
} from './components/CategoryIcon';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls';
import {
  ExternalChangeBanner,
  NotificationDrawer,
} from './components/NotificationCenter';
import {
  getDeviceDisplayLabel,
  getLastSeenLogSignature,
  isBrowserNotifEnabled,
  isMultiDeviceNotifEnabled,
  saveLastSeenLogSignature,
} from './lib/deviceIdentity';
import {
  buildExternalChangeNotifications,
  buildLogEntrySignature,
  ExternalChangeNotification,
  triggerBrowserNotificationIfAllowed,
} from './lib/changeNotifications';

type NavView = 'dashboard' | 'pengeluaran' | 'pemasukan' | 'struktur';
type AuthStatus = 'checking' | 'needs_setup' | 'locked' | 'authenticated';

const APPS_SCRIPT_STORAGE_KEY = 'bukukas_apps_script_url';

const INITIAL_FILTERS: FilterState = {
  period: 'this-month',
  customStart: '',
  customEnd: '',
  type: 'all',
  category: 'all',
  search: '',
  sortField: 'date',
  sortDir: 'desc',
};

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'error';
}

function scheduleIdleStep(fn: () => void): number {
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof win.requestIdleCallback === 'function') {
    return win.requestIdleCallback(fn, { timeout: 600 });
  }
  return window.setTimeout(fn, 80);
}

export default function App() {
  const [appsScriptUrl, setAppsScriptUrl] = useState<string>(() => {
    try {
      const saved = cleanAppsScriptUrl(
        localStorage.getItem(APPS_SCRIPT_STORAGE_KEY) || '',
      );
      if (saved && isValidAppsScriptUrl(saved)) {
        return saved;
      }
      return '';
    } catch {
      return '';
    }
  });

  const [authStatus, setAuthStatus] = useState<AuthStatus>('checking');
  const [loginEnabled, setLoginEnabled] = useState(true);
  const [settingsLockEnabled, setSettingsLockEnabled] = useState(true);
  const [sessionExpiresAt, setSessionExpiresAt] = useState<number | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [bootstrap, setBootstrap] = useState<BootstrapPayload | null>(null);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [isLoadingInitial, setIsLoadingInitial] = useState(true);
  const [isRefreshingBackground, setIsRefreshingBackground] = useState(false);
  const [isSyncingHistory, setIsSyncingHistory] = useState(false);
  const [hasFullHistory, setHasFullHistory] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [pendingOps, setPendingOps] = useState<PendingSyncOp[]>([]);

  const [activeView, setActiveView] = useState<NavView>('dashboard');
  const [dashboardSubTab, setDashboardSubTab] = useState<'summary' | 'trends'>(
    'summary',
  );
  const [filters, setFilters] = useState<FilterState>(INITIAL_FILTERS);
  const [mobileFilterExpanded, setMobileFilterExpanded] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isSavingBatch, setIsSavingBatch] = useState(false);

  const [editingRecord, setEditingRecord] = useState<TransactionRecord | null>(
    null,
  );
  const [pendingMutation, setPendingMutation] =
    useState<PendingMutation | null>(null);
  const [isMutating, setIsMutating] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const [writeSetupOpen, setWriteSetupOpen] = useState(false);
  const [writeSetupError, setWriteSetupError] = useState<string | null>(null);
  const [deferredDrafts, setDeferredDrafts] = useState<{
    drafts: DraftTransaction[];
    categoryUpdates?: CategoryLearnUpdate[];
  } | null>(null);

  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [batchModalMode, setBatchModalMode] = useState<BatchActionMode | null>(
    null,
  );
  const [isSubmittingBatch, setIsSubmittingBatch] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);

  const [appearance, setAppearance] = useState<AppearanceSettings>(() =>
    loadSavedAppearance(),
  );
  const [isSettingsUnlocked, setIsSettingsUnlocked] = useState(false);
  const [categoryModal, setCategoryModal] =
    useState<CategoryModalState | null>(null);
  const [aiRuleModal, setAiRuleModal] =
    useState<AiRuleModalState | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);

  const [deviceLabel, setDeviceLabel] = useState<string>(() =>
    getDeviceDisplayLabel(),
  );
  const [multiNotifEnabled, setMultiNotifEnabled] = useState<boolean>(() =>
    isMultiDeviceNotifEnabled(),
  );
  const [browserNotifEnabled, setBrowserNotifEnabled] = useState<boolean>(() =>
    isBrowserNotifEnabled(),
  );
  const [lastSeenLogSig, setLastSeenLogSig] = useState<string | null>(() =>
    getLastSeenLogSignature(),
  );
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const [requestedSettingsSubTab, setRequestedSettingsSubTab] =
    useState<SettingsSubTab | null>(null);
  const [externalBanner, setExternalBanner] = useState<{
    id: number;
    notification: ExternalChangeNotification;
    extraCount: number;
  } | null>(null);

  const syncGenRef = useRef(0);
  const pendingOpsRef = useRef<PendingSyncOp[]>([]);
  const transactionsRef = useRef<TransactionRecord[]>([]);
  const bootstrapRef = useRef<BootstrapPayload | null>(null);
  const authStatusRef = useRef<AuthStatus>(authStatus);
  const isLoadingInitialRef = useRef(isLoadingInitial);
  const isRefreshingBackgroundRef = useRef(isRefreshingBackground);
  const isSyncingHistoryRef = useRef(isSyncingHistory);
  const lastKnownRevisionRef = useRef<string | null>(null);
  const revisionSupportedRef = useRef<boolean | null>(null);
  const lastAutoCheckAtRef = useRef(0);
  const autoCheckInFlightRef = useRef(false);
  const reconciledKeysRef = useRef<ReconciledKeyEntry[]>([]);
  const succeededDeletesSinceReconcileRef = useRef<
    Array<{ sheetTitle: string; originalRowIndex: number }>
  >([]);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const inFlightWritesRef = useRef(0);
  const hasSucceededWriteRef = useRef(false);
  const lastLocalWriteAtRef = useRef(0);
  const hasInitialNotificationBootRef = useRef(false);
  const externalBannerTimerRef = useRef<number | null>(null);
  const deviceLabelRef = useRef(deviceLabel);
  const multiNotifEnabledRef = useRef(multiNotifEnabled);
  const browserNotifEnabledRef = useRef(browserNotifEnabled);

  transactionsRef.current = transactions;
  bootstrapRef.current = bootstrap;
  authStatusRef.current = authStatus;
  isLoadingInitialRef.current = isLoadingInitial;
  isRefreshingBackgroundRef.current = isRefreshingBackground;
  isSyncingHistoryRef.current = isSyncingHistory;
  deviceLabelRef.current = deviceLabel;
  multiNotifEnabledRef.current = multiNotifEnabled;
  browserNotifEnabledRef.current = browserNotifEnabled;

  const updatePendingOps = useCallback(
    (updater: (prev: PendingSyncOp[]) => PendingSyncOp[]) => {
      const next = updater(pendingOpsRef.current);
      pendingOpsRef.current = next;
      setPendingOps(next);
      return next;
    },
    [],
  );

  const showToast = useCallback(
    (message: string, tone: 'success' | 'error' = 'success') => {
      const id = Date.now();
      setToast({ id, message, tone });
      window.setTimeout(() => {
        setToast((prev) => (prev?.id === id ? null : prev));
      }, 4500);
    },
    [],
  );

  const showExternalChangeBanner = useCallback(
    (notification: ExternalChangeNotification, extraCount = 0) => {
      if (externalBannerTimerRef.current !== null) {
        window.clearTimeout(externalBannerTimerRef.current);
        externalBannerTimerRef.current = null;
      }
      const bannerId = Date.now();
      setExternalBanner({ id: bannerId, notification, extraCount });
      externalBannerTimerRef.current = window.setTimeout(() => {
        setExternalBanner((prev) => (prev?.id === bannerId ? null : prev));
        externalBannerTimerRef.current = null;
      }, 7500);
    },
    [],
  );

  const parsedNotifications = useMemo(
    () =>
      buildExternalChangeNotifications(
        bootstrap?.logEntries || [],
        deviceLabel,
        lastSeenLogSig,
      ),
    [bootstrap?.logEntries, deviceLabel, lastSeenLogSig],
  );

  const handleMarkAllNotificationsRead = useCallback(() => {
    if (!parsedNotifications.latestAnySignature) return;
    saveLastSeenLogSignature(parsedNotifications.latestAnySignature);
    setLastSeenLogSig(parsedNotifications.latestAnySignature);
  }, [parsedNotifications.latestAnySignature]);

  const startBackgroundHistoryLoad = useCallback(
    (initialOffset: number, generation: number) => {
      let currentOffset = initialOffset;
      setIsSyncingHistory(true);

      const loadNextChunk = async () => {
        if (syncGenRef.current !== generation) return;
        try {
          const chunk = await loadHistoryChunk(currentOffset, 800);
          if (syncGenRef.current !== generation) return;

          if (chunk.items.length > 0) {
            setTransactions((prev) => {
              const seen = new Set(prev.map((p) => p.id));
              const appended = chunk.items.filter((item) => !seen.has(item.id));
              if (appended.length === 0) return prev;
              const mergedAppended = applyPendingOpsToTransactions(
                appended,
                pendingOpsRef.current.filter((op) => op.kind !== 'append'),
              );
              return [...prev, ...mergedAppended];
            });
          }

          currentOffset += chunk.items.length;
          if (chunk.hasMore && chunk.items.length > 0) {
            scheduleIdleStep(() => {
              void loadNextChunk();
            });
          } else {
            setIsSyncingHistory(false);
            setHasFullHistory(true);
          }
        } catch {
          if (syncGenRef.current === generation) {
            setIsSyncingHistory(false);
          }
        }
      };

      scheduleIdleStep(() => {
        void loadNextChunk();
      });
    },
    [],
  );

  const fetchSheetData = useCallback(
    async (
      forceRefresh = false,
      overrideScriptUrl?: string,
      opts?: {
        silent?: boolean;
        suppressErrorToast?: boolean;
        notifyOnExternalUpdate?: boolean;
      },
    ) => {
      const generation = ++syncGenRef.current;
      const shouldRunSilent = Boolean(opts?.silent || bootstrapRef.current);
      const prevSnapshotCount =
        bootstrapRef.current?.totalTransactionsCount ?? null;
      const prevTopLogEntry = bootstrapRef.current?.logEntries?.[0] ?? null;
      const prevTopLogSig = prevTopLogEntry
        ? buildLogEntrySignature(prevTopLogEntry)
        : null;
      const prevTopLogStamp = prevTopLogEntry?.timestamp ?? '';
      const prevTopLogSummary = prevTopLogEntry?.summary ?? '';

      if (shouldRunSilent) {
        setIsRefreshingBackground(true);
      } else {
        setIsLoadingInitial(true);
        setIsSyncingHistory(false);
        setHasFullHistory(false);
      }
      setDataError(null);

      try {
        const effectiveUrl =
          overrideScriptUrl !== undefined ? overrideScriptUrl : appsScriptUrl;
        const data = await loadBootstrapData(forceRefresh, effectiveUrl);
        if (syncGenRef.current !== generation) return;

        if (typeof data.revision === 'string' && data.revision) {
          lastKnownRevisionRef.current = data.revision;
          revisionSupportedRef.current = true;
        }

        let allServerRows = data.initialTransactions;
        let fullLoadedNow = !data.hasMoreHistory;

        if (shouldRunSilent && data.hasMoreHistory) {
          const collected = [...data.initialTransactions];
          let offset = collected.length;
          let more = true;
          while (more) {
            const chunk = await loadHistoryChunk(offset, 1500);
            if (syncGenRef.current !== generation) return;
            if (chunk.items.length === 0) break;
            collected.push(...chunk.items);
            offset += chunk.items.length;
            more = chunk.hasMore;
          }
          allServerRows = collected;
          fullLoadedNow = true;
        }

        const now = Date.now();
        reconciledKeysRef.current = reconciledKeysRef.current.filter(
          (entry) => entry.expiresAt > now,
        );
        succeededDeletesSinceReconcileRef.current = [];

        const remainingOps = updatePendingOps((prev) =>
          prev.filter((op) => op.status !== 'reconciled'),
        );
        const keyedServerRows = preserveClientKeys(
          allServerRows,
          transactionsRef.current,
          reconciledKeysRef.current,
        );
        const mergedRows = applyPendingOpsToTransactions(
          keyedServerRows,
          remainingOps,
        );

        setBootstrap(data);
        setTransactions(mergedRows);
        setIsLoadingInitial(false);
        setIsRefreshingBackground(false);

        const currentSavedSig = getLastSeenLogSignature();
        const logEval = buildExternalChangeNotifications(
          data.logEntries || [],
          deviceLabelRef.current,
          currentSavedSig,
          prevTopLogSig,
        );
        const withinLocalGrace =
          Date.now() - lastLocalWriteAtRef.current < 20_000;

        if (currentSavedSig === null && logEval.latestAnySignature) {
          saveLastSeenLogSignature(logEval.latestAnySignature);
          setLastSeenLogSig(logEval.latestAnySignature);
        }

        if (opts?.notifyOnExternalUpdate && prevSnapshotCount !== null) {
          const arrived = logEval.newlyArrived.filter(
            (item) => !(withinLocalGrace && item.actorKind === 'web'),
          );
          if (arrived.length > 0) {
            if (multiNotifEnabledRef.current) {
              showExternalChangeBanner(arrived[0], arrived.length - 1);
            }
            if (browserNotifEnabledRef.current) {
              triggerBrowserNotificationIfAllowed(arrived[0]);
            }
          } else {
            const newCount = data.totalTransactionsCount;
            const newTopLogStamp = data.logEntries?.[0]?.timestamp ?? '';
            const newTopLogSummary = data.logEntries?.[0]?.summary ?? '';
            const hasChanged =
              newCount !== prevSnapshotCount ||
              newTopLogStamp !== prevTopLogStamp ||
              newTopLogSummary !== prevTopLogSummary;
            if (hasChanged && !withinLocalGrace && multiNotifEnabledRef.current) {
              if (newCount > prevSnapshotCount) {
                const diff = newCount - prevSnapshotCount;
                showToast(
                  `${diff} transaksi baru diselaraskan dari Google Sheets.`,
                );
              } else {
                showToast('Data terbaru diselaraskan dari Google Sheets.');
              }
            }
          }
        } else if (!hasInitialNotificationBootRef.current) {
          hasInitialNotificationBootRef.current = true;
          if (currentSavedSig !== null && logEval.unreadCount > 0) {
            const firstUnread = logEval.items.find((item) => item.unread);
            if (firstUnread && multiNotifEnabledRef.current) {
              showExternalChangeBanner(
                firstUnread,
                Math.max(0, logEval.unreadCount - 1),
              );
            }
          }
        }

        if (fullLoadedNow) {
          setIsSyncingHistory(false);
          setHasFullHistory(true);
        } else {
          setHasFullHistory(false);
          startBackgroundHistoryLoad(data.initialTransactions.length, generation);
        }
      } catch (err: unknown) {
        if (syncGenRef.current !== generation) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal memuat data dari Google Sheets.';

        if (shouldRunSilent) {
          if (!opts?.suppressErrorToast) {
            const remainingOps = updatePendingOps((prev) =>
              prev.filter((op) => op.status !== 'reconciled'),
            );
            setTransactions((prev) =>
              applyPendingOpsToTransactions(
                prev.map((row) =>
                  row.syncState
                    ? {
                        ...row,
                        syncState: undefined,
                        syncError: undefined,
                        retryKind: undefined,
                      }
                    : row,
                ),
                remainingOps,
              ),
            );
            showToast(msg, 'error');
          }
          setIsRefreshingBackground(false);
          setIsLoadingInitial(false);
        } else {
          setDataError(msg);
          setIsLoadingInitial(false);
          setIsRefreshingBackground(false);
        }
      }
    },
    [
      appsScriptUrl,
      showExternalChangeBanner,
      showToast,
      startBackgroundHistoryLoad,
      updatePendingOps,
    ],
  );

  const checkForExternalUpdates = useCallback(
    async (minGapMs = 7000) => {
      if (authStatusRef.current !== 'authenticated') return;
      if (!bootstrapRef.current) return;
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden'
      ) {
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return;
      }
      if (
        isLoadingInitialRef.current ||
        isRefreshingBackgroundRef.current ||
        isSyncingHistoryRef.current ||
        autoCheckInFlightRef.current
      ) {
        return;
      }
      if (
        inFlightWritesRef.current > 0 ||
        pendingOpsRef.current.some((op) => op.status === 'syncing')
      ) {
        return;
      }

      const now = Date.now();
      if (now - lastAutoCheckAtRef.current < minGapMs) return;
      lastAutoCheckAtRef.current = now;

      autoCheckInFlightRef.current = true;
      try {
        const activeUrl = appsScriptUrl;
        if (revisionSupportedRef.current !== false) {
          const revRes = await fetchSpreadsheetRevision(activeUrl);
          if (authStatusRef.current !== 'authenticated') return;
          if (revRes.supported && revRes.revision) {
            revisionSupportedRef.current = true;
            if (lastKnownRevisionRef.current === revRes.revision) {
              return;
            }
            await fetchSheetData(true, activeUrl, {
              silent: true,
              suppressErrorToast: true,
              notifyOnExternalUpdate: true,
            });
            return;
          }
          revisionSupportedRef.current = false;
        }

        await fetchSheetData(true, activeUrl, {
          silent: true,
          suppressErrorToast: true,
          notifyOnExternalUpdate: true,
        });
      } catch {
        // Silent background check skips transient network errors; expired sessions are still caught via notifySessionExpired.
      } finally {
        autoCheckInFlightRef.current = false;
      }
    },
    [appsScriptUrl, fetchSheetData],
  );

  const lockAppSession = useCallback(
    (notice: string | null = null) => {
      syncGenRef.current += 1;
      clearInMemorySessionToken();
      pendingOpsRef.current = [];
      setPendingOps([]);
      reconciledKeysRef.current = [];
      succeededDeletesSinceReconcileRef.current = [];
      hasSucceededWriteRef.current = false;
      lastLocalWriteAtRef.current = 0;
      hasInitialNotificationBootRef.current = false;
      lastKnownRevisionRef.current = null;
      revisionSupportedRef.current = null;
      autoCheckInFlightRef.current = false;
      setAuthStatus('locked');
      setLoginEnabled(true);
      setSessionExpiresAt(null);
      setBootstrap(null);
      setTransactions([]);
      setIsSyncingHistory(false);
      setHasFullHistory(false);
      setIsLoadingInitial(false);
      setIsRefreshingBackground(false);
      setDrawerOpen(false);
      setNotifDrawerOpen(false);
      setExternalBanner(null);
      setEditingRecord(null);
      setPendingMutation(null);
      setCategoryModal(null);
      setAiRuleModal(null);
      setDeferredDrafts(null);
      setIsSelectionMode(false);
      setSelectedIds(new Set());
      setBatchModalMode(null);
      setIsSubmittingBatch(false);
      setBatchError(null);
      setIsSettingsUnlocked(false);
      setActiveView('dashboard');
      setFilters(INITIAL_FILTERS);
      setAuthNotice(notice);
    },
    [],
  );

  useEffect(() => {
    setSessionExpiredHandler(() => {
      lockAppSession(
        `Sesi Anda telah berakhir (${formatSessionDurationLabel(
          appearance.sessionDurationMinutes,
        )}). Silakan masukkan sandi kembali.`,
      );
    });
    return () => setSessionExpiredHandler(null);
  }, [lockAppSession, appearance.sessionDurationMinutes]);

  useEffect(() => {
    if (!loginEnabled || authStatus !== 'authenticated' || !sessionExpiresAt) {
      return;
    }
    const remainingMs = sessionExpiresAt - Date.now();
    if (remainingMs <= 0) {
      lockAppSession(
        'Sesi aktif Anda telah habis. Silakan masukkan sandi kembali.',
      );
      return;
    }
    const timer = window.setTimeout(() => {
      lockAppSession(
        'Sesi aktif Anda telah habis. Silakan masukkan sandi kembali.',
      );
    }, remainingMs);
    return () => window.clearTimeout(timer);
  }, [loginEnabled, authStatus, sessionExpiresAt, lockAppSession]);

  useEffect(() => {
    let cancelled = false;

    if (!isValidAppsScriptUrl(appsScriptUrl)) {
      setLoginEnabled(true);
      setAuthStatus('needs_setup');
      setIsLoadingInitial(false);
      return () => {
        cancelled = true;
        syncGenRef.current += 1;
      };
    }

    (async () => {
      try {
        const status = await checkSessionStatus(appsScriptUrl);
        if (cancelled) return;
        setLoginEnabled(status.loginEnabled);
        const lockActive = status.settingsLockEnabled !== false;
        setSettingsLockEnabled(lockActive);
        if (!lockActive) {
          setIsSettingsUnlocked(true);
        }
        if (status.authenticated) {
          setAuthStatus('authenticated');
          setSessionExpiresAt(
            status.loginEnabled
              ? status.expiresAt || Date.now() + 3600_000
              : null,
          );
          void fetchSheetData(false);
        } else {
          setAuthStatus('locked');
          setIsLoadingInitial(false);
        }
      } catch {
        if (!cancelled) {
          setLoginEnabled(true);
          setAuthStatus('locked');
          setIsLoadingInitial(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      syncGenRef.current += 1;
    };
  }, [appsScriptUrl, fetchSheetData]);

  useEffect(() => {
    if (authStatus !== 'authenticated') return;

    const handleVisibilityOrFocus = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden'
      ) {
        return;
      }
      void checkForExternalUpdates(2500);
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('online', handleVisibilityOrFocus);

    const intervalId = window.setInterval(() => {
      const pollGapMs =
        revisionSupportedRef.current === false ? 20_000 : 7_500;
      void checkForExternalUpdates(pollGapMs);
    }, 8_000);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('online', handleVisibilityOrFocus);
      window.clearInterval(intervalId);
    };
  }, [authStatus, checkForExternalUpdates]);

  const handleLogin = useCallback(
    async (password: string, scriptUrl: string) => {
      const { expiresAt } = await loginWithPassword(
        password,
        scriptUrl,
        appearance.sessionDurationMinutes,
      );
      setAuthNotice(null);
      setLoginEnabled(true);
      setSessionExpiresAt(expiresAt);
      setAuthStatus('authenticated');
      void fetchSheetData(false);
    },
    [fetchSheetData, appearance.sessionDurationMinutes],
  );

  const handleLogout = useCallback(async () => {
    await logoutSession();
    lockAppSession('Anda telah keluar. Masukkan sandi untuk masuk kembali.');
  }, [lockAppSession]);

  const handleChangeAppearance = useCallback((next: AppearanceSettings) => {
    setAppearance(next);
    saveAppearanceSettings(next);
  }, []);

  const canWriteDirectly = Boolean(
    bootstrap?.serverAppsScriptConfigured || appsScriptUrl.trim(),
  );

  const getAdjustedRowIndex = useCallback(
    (sheetTitle: string, rowIndex: number) => {
      const lower = sheetTitle.toLowerCase();
      const shift = succeededDeletesSinceReconcileRef.current.filter(
        (d) =>
          d.sheetTitle.toLowerCase() === lower && d.originalRowIndex < rowIndex,
      ).length;
      return Math.max(2, rowIndex - shift);
    },
    [],
  );

  const isConflictError = (err: unknown): boolean =>
    err instanceof AppsScriptConflictError ||
    (typeof err === 'object' &&
      err !== null &&
      (err as { isConflict?: boolean }).isConflict === true);

  const enqueueBackgroundWrite = useCallback(
    (
      effectiveScriptUrl: string,
      task: () => Promise<void>,
      onSucceeded: () => void,
      onFailed: (msg: string, err?: unknown) => void,
    ) => {
      inFlightWritesRef.current += 1;
      writeQueueRef.current = writeQueueRef.current
        .catch(() => undefined)
        .then(async () => {
          if (authStatusRef.current !== 'authenticated') return;
          try {
            await task();
            if (authStatusRef.current !== 'authenticated') return;
            hasSucceededWriteRef.current = true;
            lastLocalWriteAtRef.current = Date.now();
            onSucceeded();
          } catch (err: unknown) {
            if (authStatusRef.current !== 'authenticated') return;
            const msg =
              err instanceof Error
                ? err.message
                : 'Gagal menyelaraskan ke Google Sheets.';
            onFailed(msg, err);
          } finally {
            inFlightWritesRef.current = Math.max(
              0,
              inFlightWritesRef.current - 1,
            );
            if (
              inFlightWritesRef.current === 0 &&
              hasSucceededWriteRef.current &&
              authStatusRef.current === 'authenticated'
            ) {
              hasSucceededWriteRef.current = false;
              void fetchSheetData(true, effectiveScriptUrl, { silent: true });
            }
          }
        });
    },
    [fetchSheetData],
  );

  const runAppendOp = useCallback(
    (op: Extract<PendingSyncOp, { kind: 'append' }>, effectiveScriptUrl: string) => {
      enqueueBackgroundWrite(
        effectiveScriptUrl,
        () =>
          writeViaAppsScript(effectiveScriptUrl, {
            action: 'append',
            sheetTitle: op.sheetTitle,
            drafts: op.drafts,
            sourceApi: op.sourceApi ?? '',
          }),
        () => {
          const expiresAt = Date.now() + 45_000;
          const entries: ReconciledKeyEntry[] = op.optimisticRecords.map((rec) => ({
            signature: buildTransactionSignature(rec),
            clientKey: rec.clientKey || rec.id,
            expiresAt,
          }));
          reconciledKeysRef.current = [...reconciledKeysRef.current, ...entries];
          updatePendingOps((prev) =>
            prev.map((item) =>
              item.opId === op.opId ? { ...item, status: 'reconciled' } : item,
            ),
          );
          showToast(
            `${op.drafts.length} transaksi tersimpan ke ${op.sheetTitle}.`,
          );
        },
        (msg) => {
          updatePendingOps((prev) =>
            prev.map((item) =>
              item.opId === op.opId
                ? { ...item, status: 'failed', error: msg }
                : item,
            ),
          );
          setTransactions((prev) =>
            applyPendingOpsToTransactions(prev, pendingOpsRef.current),
          );
          showToast(`Gagal menyimpan ke ${op.sheetTitle}: ${msg}`, 'error');
        },
      );
    },
    [enqueueBackgroundWrite, showToast, updatePendingOps],
  );

  const runUpdateOp = useCallback(
    (op: Extract<PendingSyncOp, { kind: 'update' }>, effectiveScriptUrl: string) => {
      enqueueBackgroundWrite(
        effectiveScriptUrl,
        () => {
          const adjustedRowIndex = getAdjustedRowIndex(
            op.originalRecord.sheetTitle,
            op.originalRecord.rowIndex,
          );
          return writeViaAppsScript(effectiveScriptUrl, {
            action: 'update',
            sheetTitle: op.originalRecord.sheetTitle,
            record: { ...op.originalRecord, rowIndex: adjustedRowIndex },
            updated: op.updatedPayload,
          });
        },
        () => {
          updatePendingOps((prev) =>
            prev.map((item) =>
              item.opId === op.opId ? { ...item, status: 'reconciled' } : item,
            ),
          );
          showToast(
            `Baris ${op.originalRecord.rowIndex} di ${op.originalRecord.sheetTitle} berhasil diperbarui.`,
          );
        },
        (msg, err) => {
          if (isConflictError(err)) {
            const nextOps = updatePendingOps((prev) =>
              prev.filter((item) => item.opId !== op.opId),
            );
            setTransactions((prev) =>
              applyPendingOpsToTransactions(
                prev.map((r) =>
                  r.id === op.recordId
                    ? {
                        ...op.originalRecord,
                        clientKey: r.clientKey || op.originalRecord.clientKey,
                        syncState: undefined,
                        syncError: undefined,
                        retryKind: undefined,
                      }
                    : r,
                ),
                nextOps,
              ),
            );
            showToast(msg, 'error');
            void fetchSheetData(true, effectiveScriptUrl, { silent: true });
            return;
          }
          updatePendingOps((prev) =>
            prev.map((item) =>
              item.opId === op.opId
                ? { ...item, status: 'failed', error: msg }
                : item,
            ),
          );
          setTransactions((prev) =>
            applyPendingOpsToTransactions(prev, pendingOpsRef.current),
          );
          showToast(`Gagal memperbarui baris: ${msg}`, 'error');
        },
      );
    },
    [
      enqueueBackgroundWrite,
      fetchSheetData,
      getAdjustedRowIndex,
      showToast,
      updatePendingOps,
    ],
  );

  const runDeleteOp = useCallback(
    (op: Extract<PendingSyncOp, { kind: 'delete' }>, effectiveScriptUrl: string) => {
      enqueueBackgroundWrite(
        effectiveScriptUrl,
        () => {
          const adjustedRowIndex = getAdjustedRowIndex(
            op.record.sheetTitle,
            op.record.rowIndex,
          );
          return writeViaAppsScript(effectiveScriptUrl, {
            action: 'delete',
            sheetTitle: op.record.sheetTitle,
            rowIndex: adjustedRowIndex,
            record: { ...op.record, rowIndex: adjustedRowIndex },
          });
        },
        () => {
          succeededDeletesSinceReconcileRef.current.push({
            sheetTitle: op.record.sheetTitle,
            originalRowIndex: op.record.rowIndex,
          });
          updatePendingOps((prev) =>
            prev.map((item) =>
              item.opId === op.opId ? { ...item, status: 'reconciled' } : item,
            ),
          );
          showToast(
            `Baris ${op.record.rowIndex} dari ${op.record.sheetTitle} berhasil dihapus.`,
          );
        },
        (msg, err) => {
          if (isConflictError(err)) {
            const nextOps = updatePendingOps((prev) =>
              prev.filter((item) => item.opId !== op.opId),
            );
            setTransactions((prev) => {
              const exists = prev.some((r) => r.id === op.recordId);
              const base = exists ? prev : [op.record, ...prev];
              return applyPendingOpsToTransactions(base, nextOps);
            });
            showToast(msg, 'error');
            void fetchSheetData(true, effectiveScriptUrl, { silent: true });
            return;
          }
          updatePendingOps((prev) =>
            prev.map((item) =>
              item.opId === op.opId
                ? { ...item, status: 'failed', error: msg }
                : item,
            ),
          );
          setTransactions((prev) =>
            applyPendingOpsToTransactions(prev, pendingOpsRef.current),
          );
          showToast(`Gagal menghapus baris: ${msg}`, 'error');
        },
      );
    },
    [
      enqueueBackgroundWrite,
      fetchSheetData,
      getAdjustedRowIndex,
      showToast,
      updatePendingOps,
    ],
  );

  const executeBatchSave = useCallback(
    async (
      drafts: DraftTransaction[],
      overrideScriptUrl?: string,
      categoryUpdates?: CategoryLearnUpdate[],
    ) => {
      if (!bootstrap) return;
      const effectiveScriptUrl =
        overrideScriptUrl !== undefined ? overrideScriptUrl : appsScriptUrl;

      const expenseDrafts = drafts.filter((d) => d.type === 'pengeluaran');
      const incomeDrafts = drafts.filter((d) => d.type === 'pemasukan');

      setDrawerOpen(false);
      setDeferredDrafts(null);
      setIsSavingBatch(false);

      const resolveBatchSourceApi = (items: DraftTransaction[]): string => {
        const models = Array.from(
          new Set(items.map((d) => (d.aiModel || '').trim()).filter(Boolean)),
        );
        return models.join(', ');
      };

      const batchStamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newOps: Array<Extract<PendingSyncOp, { kind: 'append' }>> = [];

      if (expenseDrafts.length > 0) {
        const sheetTitle = bootstrap.expenseTabTitle || EXPENSE_SHEET_TITLE;
        const opId = `exp-${batchStamp}`;
        newOps.push({
          opId,
          kind: 'append',
          sheetTitle,
          txType: 'pengeluaran',
          drafts: expenseDrafts,
          optimisticRecords: createOptimisticAppendRecords(
            opId,
            sheetTitle,
            expenseDrafts,
          ),
          sourceApi: resolveBatchSourceApi(expenseDrafts),
          status: 'syncing',
        });
      }

      if (incomeDrafts.length > 0) {
        const sheetTitle = bootstrap.incomeTabTitle || INCOME_SHEET_TITLE;
        const opId = `inc-${batchStamp}`;
        newOps.push({
          opId,
          kind: 'append',
          sheetTitle,
          txType: 'pemasukan',
          drafts: incomeDrafts,
          optimisticRecords: createOptimisticAppendRecords(
            opId,
            sheetTitle,
            incomeDrafts,
          ),
          sourceApi: resolveBatchSourceApi(incomeDrafts),
          status: 'syncing',
        });
      }

      if (newOps.length === 0) return;

      updatePendingOps((prev) => [...prev, ...newOps]);
      const insertedRecords = newOps.flatMap((op) => op.optimisticRecords);
      setTransactions((prev) => [...insertedRecords, ...prev]);

      for (const op of newOps) {
        runAppendOp(op, effectiveScriptUrl);
      }

      if (categoryUpdates && categoryUpdates.length > 0) {
        const categorySheetTitle = bootstrap.categoryTabTitle || 'KATEGORI';
        for (const catUpdate of categoryUpdates) {
          if (!catUpdate.categoryName || catUpdate.keywords.length === 0) {
            continue;
          }
          enqueueBackgroundWrite(
            effectiveScriptUrl,
            async () => {
              const res = await appendCategoryKeywordsInSheet(
                effectiveScriptUrl,
                {
                  sheetTitle: categorySheetTitle,
                  categoryName: catUpdate.categoryName,
                  keywords: catUpdate.keywords,
                },
              );
              if (res.updatedGuide !== undefined) {
                const targetLower = catUpdate.categoryName.trim().toLowerCase();
                setBootstrap((prev) => {
                  if (!prev) return prev;
                  const nextRules = prev.categories.rules.map((rule) =>
                    rule.name.trim().toLowerCase() === targetLower
                      ? {
                          ...rule,
                          guide: res.updatedGuide || rule.guide,
                          rowIndex: res.rowIndex ?? rule.rowIndex,
                        }
                      : rule,
                  );
                  return {
                    ...prev,
                    categories: {
                      ...prev.categories,
                      rules: nextRules,
                    },
                  };
                });
              }
              if (res.addedKeywords.length > 0) {
                showToast(
                  `Transaksi tersimpan · Keterangan "${catUpdate.categoryName}" ditambah: ${res.addedKeywords.join(', ')}.`,
                );
              }
            },
            () => {
              // Toast already handled when new keywords are added
            },
            (msg) => {
              showToast(
                `Transaksi tersimpan, namun gagal menambah keterangan "${catUpdate.categoryName}": ${msg}`,
                'error',
              );
            },
          );
        }
      }
    },
    [
      appsScriptUrl,
      bootstrap,
      enqueueBackgroundWrite,
      runAppendOp,
      showToast,
      updatePendingOps,
    ],
  );

  const executePendingMutation = useCallback(
    async (mutation: PendingMutation, overrideScriptUrl?: string) => {
      if (!bootstrap) return;
      const effectiveScriptUrl =
        overrideScriptUrl !== undefined ? overrideScriptUrl : appsScriptUrl;

      setPendingMutation(null);
      setEditingRecord(null);
      setMutationError(null);
      setIsMutating(false);

      if (mutation.kind === 'delete') {
        const { record } = mutation;
        if (record.rowIndex <= 0) return;
        const opId = `del-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const op: Extract<PendingSyncOp, { kind: 'delete' }> = {
          opId,
          kind: 'delete',
          recordId: record.id,
          record: {
            ...record,
            syncState: undefined,
            syncError: undefined,
            retryKind: undefined,
          },
          status: 'syncing',
        };
        updatePendingOps((prev) => [
          ...prev.filter((item) => !('recordId' in item && item.recordId === record.id)),
          op,
        ]);
        setTransactions((prev) => prev.filter((r) => r.id !== record.id));
        runDeleteOp(op, effectiveScriptUrl);
      } else {
        const { record, updated } = mutation;
        if (record.rowIndex <= 0) return;
        const existingOp = pendingOpsRef.current.find(
          (item): item is Extract<PendingSyncOp, { kind: 'update' }> =>
            item.kind === 'update' && item.recordId === record.id,
        );
        const baseOriginal = existingOp ? existingOp.originalRecord : record;
        const opId = `upd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const updatedRecord: TransactionRecord = {
          ...record,
          date: updated.date,
          rawDate: updated.date,
          category: record.type === 'pemasukan' ? '' : updated.category,
          amount: updated.amount,
          description: updated.description,
          syncState: 'syncing',
          syncError: undefined,
          retryKind: 'update',
        };
        const op: Extract<PendingSyncOp, { kind: 'update' }> = {
          opId,
          kind: 'update',
          recordId: record.id,
          originalRecord: {
            ...baseOriginal,
            syncState: undefined,
            syncError: undefined,
            retryKind: undefined,
          },
          updatedRecord,
          updatedPayload: updated,
          status: 'syncing',
        };
        updatePendingOps((prev) => [
          ...prev.filter((item) => !('recordId' in item && item.recordId === record.id)),
          op,
        ]);
        setTransactions((prev) =>
          applyPendingOpsToTransactions(prev, pendingOpsRef.current),
        );
        runUpdateOp(op, effectiveScriptUrl);
      }
    },
    [appsScriptUrl, bootstrap, runDeleteOp, runUpdateOp, updatePendingOps],
  );

  const handleRetrySync = useCallback(
    (record: TransactionRecord) => {
      const targetOp = pendingOpsRef.current.find((op) => {
        if (op.kind === 'append') {
          return op.optimisticRecords.some((r) => r.id === record.id);
        }
        return op.recordId === record.id;
      });
      if (!targetOp || targetOp.status !== 'failed') return;

      const resetOp: PendingSyncOp = {
        ...targetOp,
        status: 'syncing',
        error: undefined,
      };
      updatePendingOps((prev) =>
        prev.map((item) => (item.opId === targetOp.opId ? resetOp : item)),
      );
      setTransactions((prev) =>
        applyPendingOpsToTransactions(prev, pendingOpsRef.current),
      );

      if (resetOp.kind === 'append') {
        runAppendOp(resetOp, appsScriptUrl);
      } else if (resetOp.kind === 'update') {
        runUpdateOp(resetOp, appsScriptUrl);
      } else {
        runDeleteOp(resetOp, appsScriptUrl);
      }
    },
    [appsScriptUrl, runAppendOp, runDeleteOp, runUpdateOp, updatePendingOps],
  );

  const handleDismissFailedSync = useCallback(
    (record: TransactionRecord) => {
      const targetOp = pendingOpsRef.current.find((op) => {
        if (op.kind === 'append') {
          return op.optimisticRecords.some((r) => r.id === record.id);
        }
        return op.recordId === record.id;
      });

      if (!targetOp) {
        setTransactions((prev) =>
          prev.map((r) =>
            r.id === record.id
              ? {
                  ...r,
                  syncState: undefined,
                  syncError: undefined,
                  retryKind: undefined,
                }
              : r,
          ),
        );
        return;
      }

      updatePendingOps((prev) =>
        prev.filter((item) => item.opId !== targetOp.opId),
      );

      if (targetOp.kind === 'append') {
        const dropIds = new Set(targetOp.optimisticRecords.map((r) => r.id));
        setTransactions((prev) => prev.filter((r) => !dropIds.has(r.id)));
      } else if (targetOp.kind === 'update') {
        setTransactions((prev) =>
          prev.map((r) =>
            r.id === targetOp.recordId
              ? {
                  ...targetOp.originalRecord,
                  clientKey: r.clientKey || targetOp.originalRecord.clientKey,
                  syncState: undefined,
                  syncError: undefined,
                  retryKind: undefined,
                }
              : r,
          ),
        );
      } else {
        setTransactions((prev) =>
          prev.map((r) =>
            r.id === targetOp.recordId
              ? {
                  ...r,
                  syncState: undefined,
                  syncError: undefined,
                  retryKind: undefined,
                }
              : r,
          ),
        );
      }
    },
    [updatePendingOps],
  );

  const handleSaveBatch = async (
    drafts: DraftTransaction[],
    categoryUpdates?: CategoryLearnUpdate[],
  ) => {
    if (!canWriteDirectly) {
      setDeferredDrafts({ drafts, categoryUpdates });
      setWriteSetupError(null);
      setWriteSetupOpen(true);
      return;
    }
    await executeBatchSave(drafts, undefined, categoryUpdates);
  };

  const handleConfirmMutation = async () => {
    if (!pendingMutation) return;
    if (!canWriteDirectly) {
      setWriteSetupError(null);
      setWriteSetupOpen(true);
      return;
    }
    await executePendingMutation(pendingMutation);
  };

  const handleSaveCategory = async (payload: {
    mode: 'add' | 'update';
    rowIndex?: number;
    oldName?: string;
    oldGuide?: string;
    name: string;
    guide: string;
    syncExpenseRows: boolean;
    iconKey: CategoryIconKey | null;
    iconChanged: boolean;
  }) => {
    const isIconOnlyEdit =
      payload.mode === 'update' &&
      payload.name === (payload.oldName || '') &&
      payload.guide === (payload.oldGuide || '').trim();

    if (isIconOnlyEdit) {
      if (!payload.iconChanged) {
        setCategoryModal(null);
        return;
      }
      setCategoryIconOverride(payload.name, payload.iconKey, payload.oldName);
      if (canWriteDirectly) {
        const iconSync = await saveCategoryIconInSheet(appsScriptUrl, {
          name: payload.name,
          iconKey: payload.iconKey,
        });
        if (iconSync.syncedToServer) {
          lastLocalWriteAtRef.current = Date.now();
          void fetchSheetData(true, undefined, { silent: true });
        }
      }
      setCategoryModal(null);
      showToast(`Icon kategori "${payload.name}" berhasil diperbarui.`);
      return;
    }

    if (!canWriteDirectly) {
      setWriteSetupError(null);
      setWriteSetupOpen(true);
      throw new Error(
        'URL Apps Script belum dikonfigurasi. Atur terlebih dahulu melalui Setup Apps Script.',
      );
    }

    const sheetTitle = bootstrapRef.current?.categoryTabTitle || 'KATEGORI';
    const result = await saveCategoryInSheet(appsScriptUrl, {
      ...payload,
      sheetTitle,
    });
    lastLocalWriteAtRef.current = Date.now();

    setCategoryIconOverride(payload.name, payload.iconKey, payload.oldName);

    setBootstrap((prev) => {
      if (!prev) return prev;
      let nextRules: CategoryRule[];
      if (payload.mode === 'add') {
        const exists = prev.categories.rules.some(
          (r) => r.name.trim().toLowerCase() === payload.name.toLowerCase(),
        );
        nextRules = exists
          ? prev.categories.rules
          : [
              ...prev.categories.rules,
              {
                name: payload.name,
                guide: payload.guide,
                rowIndex: result.rowIndex,
              },
            ];
      } else {
        const targetLower = (payload.oldName || payload.name).toLowerCase();
        nextRules = prev.categories.rules.map((rule) => {
          const matchesRow =
            typeof payload.rowIndex === 'number' &&
            rule.rowIndex === payload.rowIndex;
          const matchesName = rule.name.trim().toLowerCase() === targetLower;
          if (!matchesRow && !matchesName) return rule;
          return {
            ...rule,
            name: payload.name,
            guide: payload.guide,
            rowIndex: result.rowIndex ?? rule.rowIndex,
          };
        });
      }

      return {
        ...prev,
        categories: {
          ...prev.categories,
          rules: nextRules,
          categories: nextRules.map((r) => r.name),
        },
      };
    });

    if (
      payload.mode === 'update' &&
      payload.syncExpenseRows &&
      payload.oldName &&
      payload.oldName !== payload.name
    ) {
      const oldLower = payload.oldName.trim().toLowerCase();
      setTransactions((prev) =>
        prev.map((tx) =>
          tx.type === 'pengeluaran' &&
          tx.category.trim().toLowerCase() === oldLower
            ? { ...tx, category: payload.name }
            : tx,
        ),
      );
      setFilters((prev) =>
        prev.category.trim().toLowerCase() === oldLower
          ? { ...prev, category: payload.name }
          : prev,
      );
    }

    setCategoryModal(null);

    if (payload.mode === 'add') {
      showToast(`Kategori "${payload.name}" berhasil ditambahkan.`);
    } else if (
      typeof result.updatedTransactionsCount === 'number' &&
      result.updatedTransactionsCount > 0
    ) {
      showToast(
        `Kategori "${payload.name}" diperbarui (${result.updatedTransactionsCount} transaksi disesuaikan).`,
      );
    } else {
      showToast(`Kategori "${payload.name}" berhasil diperbarui.`);
    }

    void fetchSheetData(true, undefined, { silent: true });
  };

  const handleSaveAiRule = async (payload: {
    mode: 'add' | 'update';
    rowIndex?: number;
    oldTitle?: string;
    title: string;
    instruction: string;
    enabled: boolean;
  }) => {
    if (!canWriteDirectly) {
      setWriteSetupError(null);
      setWriteSetupOpen(true);
      throw new Error(
        'URL Apps Script belum dikonfigurasi. Atur terlebih dahulu melalui Setup Apps Script.',
      );
    }

    const sheetTitle = bootstrapRef.current?.aiRuleTabTitle || 'ATURAN_AI';
    await saveAiRuleInSheet(appsScriptUrl, {
      ...payload,
      sheetTitle,
    });
    lastLocalWriteAtRef.current = Date.now();
    setAiRuleModal(null);
    showToast(
      payload.mode === 'add'
        ? `Aturan AI "${payload.title}" berhasil ditambahkan.`
        : `Aturan AI "${payload.title}" berhasil diperbarui.`,
    );
    void fetchSheetData(true, undefined, { silent: true });
  };

  const handleToggleAiRule = async (rule: AiInputRule, enabled: boolean) => {
    if (!canWriteDirectly) {
      setWriteSetupError(null);
      setWriteSetupOpen(true);
      throw new Error(
        'URL Apps Script belum dikonfigurasi. Atur terlebih dahulu melalui Setup Apps Script.',
      );
    }

    const sheetTitle = bootstrapRef.current?.aiRuleTabTitle || 'ATURAN_AI';
    await saveAiRuleInSheet(appsScriptUrl, {
      mode: 'update',
      sheetTitle,
      rowIndex: rule.rowIndex,
      oldTitle: rule.title,
      title: rule.title,
      instruction: rule.instruction,
      enabled,
    });
    lastLocalWriteAtRef.current = Date.now();
    showToast(
      `Aturan "${rule.title}" ${enabled ? 'diaktifkan' : 'dinonaktifkan'}.`,
    );
    void fetchSheetData(true, undefined, { silent: true });
  };

  const handleDeleteAiRule = async (rule: AiInputRule) => {
    if (!canWriteDirectly) {
      setWriteSetupError(null);
      setWriteSetupOpen(true);
      throw new Error(
        'URL Apps Script belum dikonfigurasi. Atur terlebih dahulu melalui Setup Apps Script.',
      );
    }

    const sheetTitle = bootstrapRef.current?.aiRuleTabTitle || 'ATURAN_AI';
    await deleteAiRuleInSheet(appsScriptUrl, {
      sheetTitle,
      rowIndex: rule.rowIndex,
      title: rule.title,
    });
    lastLocalWriteAtRef.current = Date.now();
    showToast(`Aturan AI "${rule.title}" berhasil dihapus.`);
    void fetchSheetData(true, undefined, { silent: true });
  };

  const handleResetAiRules = async () => {
    if (!canWriteDirectly) {
      setWriteSetupError(null);
      setWriteSetupOpen(true);
      throw new Error(
        'URL Apps Script belum dikonfigurasi. Atur terlebih dahulu melalui Setup Apps Script.',
      );
    }

    const sheetTitle = bootstrapRef.current?.aiRuleTabTitle || 'ATURAN_AI';
    const res = await resetAiRulesInSheet(appsScriptUrl, sheetTitle);
    lastLocalWriteAtRef.current = Date.now();
    showToast(`${res.count} aturan AI bawaan berhasil dikembalikan.`);
    void fetchSheetData(true, undefined, { silent: true });
  };

  const handleRestoreFromLog = async (entry: DataLogEntry) => {
    if (!canWriteDirectly) {
      setWriteSetupError(null);
      setWriteSetupOpen(true);
      throw new Error(
        'URL Apps Script belum dikonfigurasi. Atur terlebih dahulu melalui Setup Apps Script.',
      );
    }
    const res = await restoreFromLogEntry(appsScriptUrl, {
      actionType: entry.action,
      sheetTarget: entry.sheetTarget,
      rowTarget: entry.rowTarget,
      previousData: entry.previousData,
      newData: entry.newData,
    });
    lastLocalWriteAtRef.current = Date.now();
    showToast(res.message);
    await fetchSheetData(true, undefined, { silent: true });
  };

  const handleSaveAppsScriptUrl = async (newUrl: string) => {
    try {
      localStorage.setItem(APPS_SCRIPT_STORAGE_KEY, newUrl);
    } catch {
      // ignore storage failure
    }
    clearSheetCache();
    lastKnownRevisionRef.current = null;
    revisionSupportedRef.current = null;
    lastAutoCheckAtRef.current = 0;
    setAppsScriptUrl(newUrl);
    setWriteSetupOpen(false);
    setWriteSetupError(null);

    if (authStatus !== 'authenticated') {
      try {
        const status = await checkSessionStatus(newUrl);
        setLoginEnabled(status.loginEnabled);
        const lockActive = status.settingsLockEnabled !== false;
        setSettingsLockEnabled(lockActive);
        if (!lockActive) {
          setIsSettingsUnlocked(true);
        }
        if (status.authenticated) {
          setAuthStatus('authenticated');
          setSessionExpiresAt(null);
          showToast('Koneksi Google Sheets berhasil dihubungkan.');
          await fetchSheetData(true, newUrl);
          return;
        }
        setAuthStatus('locked');
      } catch {
        setAuthStatus('locked');
      }
      showToast('URL Apps Script disimpan. Silakan masukkan sandi Anda.');
      return;
    }

    showToast('URL Apps Script berhasil diperbarui.');

    if (deferredDrafts) {
      await executeBatchSave(
        deferredDrafts.drafts,
        newUrl,
        deferredDrafts.categoryUpdates,
      );
    } else if (pendingMutation) {
      await executePendingMutation(pendingMutation, newUrl);
    } else {
      await fetchSheetData(true, newUrl, { silent: Boolean(bootstrapRef.current) });
    }
  };

  const periodRange = useMemo(() => {
    if (filters.period === 'this-month') return getMonthBounds(0);
    if (filters.period === 'last-month') return getMonthBounds(-1);
    if (filters.period === 'last-3-months') {
      const threeBack = getMonthBounds(-2);
      return { start: threeBack.start, end: getTodayISO() };
    }
    if (filters.period === 'this-year') {
      const y = new Date().getFullYear();
      return { start: `${y}-01-01`, end: `${y}-12-31` };
    }
    if (filters.period === 'custom') {
      return { start: filters.customStart, end: filters.customEnd };
    }
    return { start: '', end: '' };
  }, [filters.period, filters.customStart, filters.customEnd]);

  const filteredTransactions = useMemo(() => {
    const searchLower = filters.search.trim().toLowerCase();

    const effectiveType: 'all' | TransactionType =
      activeView === 'pengeluaran'
        ? 'pengeluaran'
        : activeView === 'pemasukan'
          ? 'pemasukan'
          : filters.type;

    const list = transactions.filter((tx) => {
      if (effectiveType !== 'all' && tx.type !== effectiveType) return false;
      if (filters.category !== 'all' && tx.category !== filters.category) {
        return false;
      }

      if (periodRange.start && (!tx.date || tx.date < periodRange.start)) {
        return false;
      }
      if (periodRange.end && (!tx.date || tx.date > periodRange.end)) {
        return false;
      }

      if (searchLower) {
        const hay = `${tx.category} ${tx.description} ${tx.rawDate} ${tx.date}`.toLowerCase();
        if (!hay.includes(searchLower)) return false;
      }

      return true;
    });

    return [...list].sort((a, b) => {
      const dir = filters.sortDir === 'asc' ? 1 : -1;
      if (filters.sortField === 'amount') {
        return (a.amount - b.amount) * dir;
      }
      if (filters.sortField === 'category') {
        return a.category.localeCompare(b.category) * dir;
      }
      const dateCmp = (a.date || '').localeCompare(b.date || '');
      if (dateCmp !== 0) return dateCmp * dir;
      const aIdx = a.rowIndex > 0 ? a.rowIndex : Number.MAX_SAFE_INTEGER;
      const bIdx = b.rowIndex > 0 ? b.rowIndex : Number.MAX_SAFE_INTEGER;
      return (aIdx - bIdx) * dir;
    });
  }, [transactions, filters, activeView, periodRange]);

  const hasActiveFilters =
    filters.period !== 'all' ||
    filters.type !== 'all' ||
    filters.category !== 'all' ||
    filters.search.trim() !== '';

  const hasSecondaryFilters =
    filters.type !== 'all' || filters.category !== 'all';

  const hasNonDefaultFilters =
    filters.period !== INITIAL_FILTERS.period ||
    filters.type !== INITIAL_FILTERS.type ||
    filters.category !== INITIAL_FILTERS.category ||
    filters.search.trim() !== '';

  const liveOverallSummary = useMemo(() => {
    if (!bootstrap) return null;
    if (hasFullHistory) {
      return computeOverallSummary(transactions);
    }
    if (pendingOps.length > 0) {
      return applyPendingOpsToSummary(bootstrap.overallSummary, pendingOps);
    }
    return bootstrap.overallSummary;
  }, [bootstrap, hasFullHistory, transactions, pendingOps]);

  const useOverallForSummary =
    activeView === 'dashboard' &&
    !hasActiveFilters &&
    Boolean(liveOverallSummary);

  const summaryMetrics = useMemo(() => {
    if (useOverallForSummary && liveOverallSummary) {
      return liveOverallSummary;
    }

    let totalIncome = 0;
    let totalExpense = 0;
    let incomeCount = 0;
    let expenseCount = 0;

    for (const tx of filteredTransactions) {
      if (tx.type === 'pemasukan') {
        totalIncome += tx.amount;
        incomeCount += 1;
      } else {
        totalExpense += tx.amount;
        expenseCount += 1;
      }
    }

    const netBalance = totalIncome - totalExpense;
    const expenseRatio =
      totalIncome > 0 ? Math.min(999, (totalExpense / totalIncome) * 100) : 0;

    return {
      totalIncome,
      totalExpense,
      netBalance,
      incomeCount,
      expenseCount,
      totalCount: filteredTransactions.length,
      expenseRatio,
    };
  }, [useOverallForSummary, liveOverallSummary, filteredTransactions]);

  const kpiMonthComparison = useMemo(() => {
    if (
      activeView !== 'dashboard' ||
      (filters.period !== 'this-month' && filters.period !== 'last-month') ||
      filters.type !== 'all' ||
      filters.category !== 'all' ||
      filters.search.trim() !== '' ||
      !liveOverallSummary?.monthly?.length
    ) {
      return null;
    }

    const prevOffset = filters.period === 'this-month' ? -1 : -2;
    const prevMonthKey = getMonthBounds(prevOffset).start.slice(0, 7);
    const prevMonth = liveOverallSummary.monthly.find(
      (item) => item.monthKey === prevMonthKey,
    );
    if (!prevMonth) return null;

    const prevLabel = formatMonthLabel(prevMonthKey);
    const incomePct =
      prevMonth.income > 0
        ? ((summaryMetrics.totalIncome - prevMonth.income) / prevMonth.income) * 100
        : null;
    const expensePct =
      prevMonth.expense > 0
        ? ((summaryMetrics.totalExpense - prevMonth.expense) / prevMonth.expense) * 100
        : null;
    const prevNet = prevMonth.income - prevMonth.expense;
    const netDiff = summaryMetrics.netBalance - prevNet;
    const prevRatio =
      prevMonth.income > 0
        ? Math.min(999, (prevMonth.expense / prevMonth.income) * 100)
        : null;
    const ratioDiff =
      prevRatio !== null && summaryMetrics.totalIncome > 0
        ? summaryMetrics.expenseRatio - prevRatio
        : null;

    return {
      prevLabel,
      incomePct,
      expensePct,
      netDiff,
      ratioDiff,
    };
  }, [
    activeView,
    filters.period,
    filters.type,
    filters.category,
    filters.search,
    liveOverallSummary,
    summaryMetrics,
  ]);

  const filterResetKey = `${activeView}|${filters.period}|${filters.customStart}|${filters.customEnd}|${filters.type}|${filters.category}|${filters.search}`;

  const handleToggleSort = (field: 'date' | 'amount' | 'category') => {
    setFilters((prev) => {
      if (prev.sortField === field) {
        return {
          ...prev,
          sortDir: prev.sortDir === 'desc' ? 'asc' : 'desc',
        };
      }
      return {
        ...prev,
        sortField: field,
        sortDir: field === 'category' ? 'asc' : 'desc',
      };
    });
  };

  const navItems: {
    id: NavView;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'dashboard',
      label: 'Ringkasan Dashboard',
      shortLabel: 'Ringkasan',
      icon: <LayoutDashboard className="w-5 h-5 lg:w-4 lg:h-4" />,
    },
    {
      id: 'pengeluaran',
      label: 'Pengeluaran',
      shortLabel: 'Keluar',
      icon: <ArrowUpRight className="w-5 h-5 lg:w-4 lg:h-4" />,
    },
    {
      id: 'pemasukan',
      label: 'Pemasukan',
      shortLabel: 'Masuk',
      icon: <ArrowDownLeft className="w-5 h-5 lg:w-4 lg:h-4" />,
    },
    {
      id: 'struktur',
      label: 'Pengaturan',
      shortLabel: 'Pengaturan',
      icon: <Settings className="w-5 h-5 lg:w-4 lg:h-4" />,
    },
  ];

  const pageTitleMap: Record<NavView, string> = {
    dashboard: 'Ringkasan Keuangan',
    pengeluaran: 'Catatan Pengeluaran',
    pemasukan: 'Catatan Pemasukan',
    struktur: 'Pengaturan',
  };

  const allowSelection =
    activeView === 'pengeluaran' || activeView === 'pemasukan';

  const selectedRecords = useMemo(() => {
    if (!allowSelection || selectedIds.size === 0) return [];
    return filteredTransactions.filter(
      (tx) => !tx.syncState && tx.rowIndex >= 2 && selectedIds.has(tx.id),
    );
  }, [allowSelection, filteredTransactions, selectedIds]);

  useEffect(() => {
    if (selectedIds.size === 0) return;
    const validSet = new Set(
      transactions
        .filter((tx) => !tx.syncState && tx.rowIndex >= 2)
        .map((tx) => tx.id),
    );
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validSet.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [transactions, selectedIds.size]);

  const handleToggleSelectionMode = useCallback(() => {
    setIsSelectionMode((prev) => {
      if (prev) {
        setSelectedIds(new Set());
        setBatchModalMode(null);
        setBatchError(null);
      }
      return !prev;
    });
  }, []);

  const handleToggleSelectRow = useCallback((record: TransactionRecord) => {
    if (record.syncState || record.rowIndex < 2) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(record.id)) {
        next.delete(record.id);
      } else {
        next.add(record.id);
      }
      return next;
    });
  }, []);

  const handleToggleSelectAllVisible = useCallback(
    (rows: TransactionRecord[]) => {
      const selectable = rows.filter((r) => !r.syncState && r.rowIndex >= 2);
      if (selectable.length === 0) return;
      setSelectedIds((prev) => {
        const allSelected = selectable.every((r) => prev.has(r.id));
        const next = new Set(prev);
        if (allSelected) {
          selectable.forEach((r) => next.delete(r.id));
        } else {
          selectable.forEach((r) => next.add(r.id));
        }
        return next;
      });
    },
    [],
  );

  const handleConfirmBatchDelete = useCallback(
    async (recordsToDelete: TransactionRecord[]) => {
      if (recordsToDelete.length === 0) return;
      if (!canWriteDirectly) {
        setWriteSetupError(null);
        setWriteSetupOpen(true);
        return;
      }
      if (inFlightWritesRef.current > 0) {
        setBatchError(
          'Mohon tunggu sebentar hingga sinkronisasi transaksi sebelumnya selesai.',
        );
        return;
      }

      const sheetTitle =
        recordsToDelete[0]?.sheetTitle ||
        (activeView === 'pemasukan'
          ? bootstrap?.incomeTabTitle || INCOME_SHEET_TITLE
          : bootstrap?.expenseTabTitle || EXPENSE_SHEET_TITLE);

      setIsSubmittingBatch(true);
      setBatchError(null);

      try {
        await batchDeleteViaAppsScript(appsScriptUrl, {
          sheetTitle,
          records: recordsToDelete,
        });
        lastLocalWriteAtRef.current = Date.now();
        const deletedIdSet = new Set(recordsToDelete.map((r) => r.id));
        setTransactions((prev) => prev.filter((r) => !deletedIdSet.has(r.id)));
        setBatchModalMode(null);
        setIsSelectionMode(false);
        setSelectedIds(new Set());
        showToast(
          `${recordsToDelete.length} transaksi berhasil dihapus dari ${sheetTitle}.`,
        );
        void fetchSheetData(true, appsScriptUrl, { silent: true });
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal menghapus transaksi secara masal.';
        if (isConflictError(err)) {
          setBatchModalMode(null);
          setIsSelectionMode(false);
          setSelectedIds(new Set());
          showToast(msg, 'error');
          void fetchSheetData(true, appsScriptUrl, { silent: false });
        } else {
          setBatchError(msg);
        }
      } finally {
        setIsSubmittingBatch(false);
      }
    },
    [
      activeView,
      appsScriptUrl,
      bootstrap?.expenseTabTitle,
      bootstrap?.incomeTabTitle,
      canWriteDirectly,
      fetchSheetData,
      showToast,
    ],
  );

  const handleConfirmBatchUpdate = useCallback(
    async (items: BatchUpdateItemPayload[]) => {
      if (items.length === 0) return;
      if (!canWriteDirectly) {
        setWriteSetupError(null);
        setWriteSetupOpen(true);
        return;
      }
      if (inFlightWritesRef.current > 0) {
        setBatchError(
          'Mohon tunggu sebentar hingga sinkronisasi transaksi sebelumnya selesai.',
        );
        return;
      }

      const sheetTitle =
        items[0]?.record.sheetTitle ||
        (activeView === 'pemasukan'
          ? bootstrap?.incomeTabTitle || INCOME_SHEET_TITLE
          : bootstrap?.expenseTabTitle || EXPENSE_SHEET_TITLE);

      setIsSubmittingBatch(true);
      setBatchError(null);

      try {
        await batchUpdateViaAppsScript(appsScriptUrl, {
          sheetTitle,
          items,
        });
        lastLocalWriteAtRef.current = Date.now();

        const updatedMap = new Map<string, BatchUpdateItemPayload['updated']>();
        for (const item of items) {
          updatedMap.set(item.record.id, item.updated);
        }
        setTransactions((prev) =>
          prev.map((row) => {
            const next = updatedMap.get(row.id);
            if (!next) return row;
            return {
              ...row,
              date: next.date,
              rawDate: next.date,
              category: row.type === 'pemasukan' ? '' : next.category,
              amount: next.amount,
              description: next.description,
            };
          }),
        );

        setBatchModalMode(null);
        setIsSelectionMode(false);
        setSelectedIds(new Set());
        showToast(
          `${items.length} transaksi berhasil diperbarui di ${sheetTitle}.`,
        );
        void fetchSheetData(true, appsScriptUrl, { silent: true });
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal memperbarui transaksi secara masal.';
        if (isConflictError(err)) {
          setBatchModalMode(null);
          setIsSelectionMode(false);
          setSelectedIds(new Set());
          showToast(msg, 'error');
          void fetchSheetData(true, appsScriptUrl, { silent: false });
        } else {
          setBatchError(msg);
        }
      } finally {
        setIsSubmittingBatch(false);
      }
    },
    [
      activeView,
      appsScriptUrl,
      bootstrap?.expenseTabTitle,
      bootstrap?.incomeTabTitle,
      canWriteDirectly,
      fetchSheetData,
      showToast,
    ],
  );

  const handleSelectView = (nextView: NavView) => {
    if (nextView !== activeView) {
      setIsSelectionMode(false);
      setSelectedIds(new Set());
      setBatchModalMode(null);
      setBatchError(null);
    }
    if (
      activeView === 'struktur' &&
      nextView !== 'struktur' &&
      settingsLockEnabled &&
      appearance.lockSettingsOnLeave
    ) {
      setIsSettingsUnlocked(false);
    }
    if (nextView === 'struktur' && !settingsLockEnabled) {
      setIsSettingsUnlocked(true);
    }
    setActiveView(nextView);
  };

  const defaultDrawerType: TransactionType =
    activeView === 'pemasukan' ? 'pemasukan' : 'pengeluaran';

  const writeStatusLabel = appsScriptUrl.trim()
    ? 'Apps Script Web Aktif'
    : 'Atur URL Apps Script saat simpan';

  const totalRowsInSheet = hasFullHistory
    ? transactions.length
    : (bootstrap?.totalTransactionsCount ?? transactions.length);

  const sessionExpiryLabel = useMemo(() => {
    if (!loginEnabled) {
      return 'Login nonaktif · Akses langsung';
    }
    if (!sessionExpiresAt) {
      return `Sesi aktif ${formatSessionDurationLabel(
        appearance.sessionDurationMinutes,
      )}`;
    }
    const d = new Date(sessionExpiresAt);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `Sesi aktif s.d. ${hh}:${mm}`;
  }, [loginEnabled, sessionExpiresAt, appearance.sessionDurationMinutes]);

  const accent = ACCENT_THEMES[appearance.accentKey];
  const surface = SURFACE_THEMES[appearance.surfaceKey];
  const isCompact = appearance.density === 'compact';
  const activeCardClass = surface.cardBgClass;
  const themeRootStyle = useMemo(
    () => buildThemeRootStyle(appearance),
    [appearance],
  );
  const themeRootDataAttrs = useMemo(
    () => getThemeRootDataAttrs(appearance),
    [appearance],
  );

  const toastBanner = (
    <AnimatePresence>
      {toast && (
        <motion.div
          key={toast.id}
          initial={{ opacity: 0, y: 14, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.98 }}
          transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
          role="status"
          className={`fixed bottom-18 lg:bottom-5 left-4 right-4 sm:left-auto sm:right-5 sm:max-w-sm z-50 px-4 py-3 rounded-2xl border shadow-xl text-sm font-medium flex items-center justify-between gap-3 ${
            toast.tone === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-slate-900 border-slate-800 text-white'
          }`}
        >
          <span className="break-words">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Tutup notifikasi"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center opacity-80 hover:opacity-100 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (authStatus === 'checking') {
    return (
      <MotionConfig reducedMotion="user">
        <div
          style={themeRootStyle}
          {...themeRootDataAttrs}
          className={`bk-theme-root min-h-screen ${surface.pageBgClass} flex items-center justify-center px-4`}
        >
          <OfflineIndicator />
          <div
            className={`${activeCardClass} border rounded-2xl px-6 py-5 flex items-center gap-3 text-sm text-slate-600 shadow-xs`}
          >
            <BrandAvatar
              brandIcon={appearance.brandIcon}
              accentBgClass={accent.swatchClass}
              sizeClass="w-8 h-8"
            />
            <span>Memeriksa sesi masuk...</span>
          </div>
        </div>
      </MotionConfig>
    );
  }

  if (authStatus === 'needs_setup') {
    return (
      <MotionConfig reducedMotion="user">
        <div
          style={themeRootStyle}
          {...themeRootDataAttrs}
          className={`bk-theme-root min-h-screen ${surface.pageBgClass} flex items-center justify-center px-4 py-8`}
        >
          <OfflineIndicator />
          <div
            className={`w-full max-w-lg ${activeCardClass} border rounded-3xl p-6 sm:p-8 shadow-sm space-y-5`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <BrandAvatar
                  brandIcon={appearance.brandIcon}
                  accentBgClass={accent.swatchClass}
                  sizeClass="w-11 h-11"
                />
                <div className="min-w-0">
                  <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 tracking-tight truncate">
                    {appearance.appName}
                  </h1>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Siap dihubungkan ke Google Spreadsheet Anda
                  </p>
                </div>
              </div>
              <PWAInstallButton />
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-2.5 text-xs text-slate-700 leading-relaxed">
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <FileSpreadsheet className={`w-4 h-4 ${accent.textClass} shrink-0`} />
                <span>Mulai Cepat untuk Spreadsheet Baru</span>
              </div>
              <p>
                Aplikasi ini tidak menyimpan ID Spreadsheet atau tautan pribadi
                di repositori. Untuk menghubungkan pembukuan Anda sendiri:
              </p>
              <ol className="list-decimal list-inside space-y-1 text-slate-600">
                <li>
                  Buat Google Spreadsheet baru (atau gunakan yang sudah ada).
                </li>
                <li>
                  Pasang kode Apps Script bawaan dan deploy sebagai Web App.
                </li>
                <li>
                  Tempel URL <span className="font-mono">/exec</span> di bawah —
                  sheet <span className="font-mono">KATEGORI</span>,{' '}
                  <span className="font-mono">input PENGELUARAN</span>,{' '}
                  <span className="font-mono">input PEMASUKAN</span>, dan{' '}
                  <span className="font-mono">LogData</span> otomatis dibuat
                  oleh sistem.
                </li>
              </ol>
            </div>

            <button
              type="button"
              onClick={() => {
                setWriteSetupError(null);
                setWriteSetupOpen(true);
              }}
              className={`w-full inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[48px] text-sm font-semibold rounded-xl transition-colors ${accent.primaryBtnClass}`}
            >
              <Link2 className="w-4 h-4 shrink-0" />
              <span>Hubungkan Google Apps Script</span>
            </button>

            <p className="text-[11px] text-slate-500 flex items-center justify-center gap-1.5 text-center">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>
                Termasuk Input Teks Gemini AI, Asisten Tampilan AI, &amp; Bot
                Telegram
              </span>
            </p>
          </div>
        </div>

        <WriteSetupModal
          isOpen={writeSetupOpen}
          currentUrl={appsScriptUrl}
          errorMessage={writeSetupError}
          onClose={() => {
            setWriteSetupOpen(false);
            setDeferredDrafts(null);
          }}
          onSaveAppsScriptUrl={(url) => void handleSaveAppsScriptUrl(url)}
        />
        {toastBanner}
      </MotionConfig>
    );
  }

  if (authStatus === 'locked') {
    return (
      <MotionConfig reducedMotion="user">
        <OfflineIndicator />
        <LoginGate
          appsScriptUrl={appsScriptUrl}
          appearance={appearance}
          onLogin={handleLogin}
          onOpenWriteSetup={() => {
            setWriteSetupError(null);
            setWriteSetupOpen(true);
          }}
          externalNotice={authNotice}
        />
        <WriteSetupModal
          isOpen={writeSetupOpen}
          currentUrl={appsScriptUrl}
          errorMessage={writeSetupError}
          onClose={() => {
            setWriteSetupOpen(false);
            setDeferredDrafts(null);
          }}
          onSaveAppsScriptUrl={(url) => void handleSaveAppsScriptUrl(url)}
        />
        {toastBanner}
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <OfflineIndicator />
      <div
        style={themeRootStyle}
        {...themeRootDataAttrs}
        className={`bk-theme-root relative min-h-screen ${surface.pageBgClass} text-[#0F172A] flex overflow-x-hidden w-full`}
      >
        {/* Tampilan 1: Desktop Left Sidebar */}
        <aside className="hidden lg:flex w-60 shrink-0 flex-col bg-white border-r border-slate-200 sticky top-0 h-screen">
          <div className="px-5 py-5 border-b border-slate-200 flex items-center gap-2.5">
            <BrandAvatar
              brandIcon={appearance.brandIcon}
              accentBgClass={accent.swatchClass}
              sizeClass="w-8 h-8"
            />
            <span className="font-display text-base font-bold tracking-tight text-slate-900 truncate">
              {appearance.appName}
            </span>
          </div>

          <nav className="flex-1 px-3 py-4 space-y-1">
            {navItems.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectView(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-slate-100 text-slate-900 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span className={isActive ? accent.textClass : 'text-slate-400'}>
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-slate-200 space-y-2.5">
            <div className="text-xs text-slate-500">
              <div className="font-semibold text-slate-800">
                {sessionExpiryLabel}
              </div>
              <div className="truncate mt-0.5">{writeStatusLabel}</div>
            </div>

            <PWAInstallButton className="w-full" />

            {loginEnabled && (
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Kunci / Keluar</span>
              </button>
            )}
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="relative z-10 flex-1 min-w-0 flex flex-col pb-24 lg:pb-10">
          {/* Tampilan 1: Compact Mobile Top Bar + Classic Desktop Top Bar */}
          <header className="bg-white/95 backdrop-blur-md border-b border-slate-200 pt-safe pl-safe pr-safe sticky top-0 z-30">
            <div className="px-4 sm:px-6 lg:px-8 h-13 lg:h-16 flex items-center justify-between gap-3">
              <div className="min-w-0 flex items-center gap-2.5">
                <div className="lg:hidden">
                  <BrandAvatar
                    brandIcon={appearance.brandIcon}
                    accentBgClass={accent.swatchClass}
                    sizeClass="w-8 h-8"
                  />
                </div>
                <div className="min-w-0">
                  <h1 className="text-base lg:text-lg font-bold text-slate-900 truncate">
                    {activeView === 'dashboard'
                      ? appearance.appName
                      : pageTitleMap[activeView]}
                  </h1>
                  {bootstrap && (
                    <p className="text-xs text-slate-500 truncate hidden lg:block">
                      {bootstrap.spreadsheetTitle} · {totalRowsInSheet} transaksi tercatat
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <PWAInstallButton className="lg:hidden" />

                {bootstrap && (
                  <button
                    type="button"
                    onClick={() => setNotifDrawerOpen(true)}
                    aria-label={
                      multiNotifEnabled && parsedNotifications.unreadCount > 0
                        ? `Notifikasi perubahan (${parsedNotifications.unreadCount} belum dibaca)`
                        : 'Notifikasi aktivitas perangkat lain'
                    }
                    className="relative min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
                  >
                    <Bell className="w-4 h-4" />
                    {multiNotifEnabled && parsedNotifications.unreadCount > 0 && (
                      <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow-sm tabular-nums">
                        {parsedNotifications.unreadCount > 99
                          ? '99+'
                          : parsedNotifications.unreadCount}
                      </span>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    void fetchSheetData(true, undefined, {
                      silent: Boolean(bootstrap),
                    })
                  }
                  disabled={isLoadingInitial || isRefreshingBackground}
                  aria-label="Muat ulang data spreadsheet"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] min-w-[40px] sm:px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${
                      isLoadingInitial || isRefreshingBackground ? 'animate-spin' : ''
                    }`}
                  />
                  <span className="hidden sm:inline">Muat Ulang</span>
                </button>

                {loginEnabled && (
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    aria-label="Kunci dan keluar sesi"
                    className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onMouseEnter={() => warmAiBackend(appsScriptUrl)}
                  onFocus={() => warmAiBackend(appsScriptUrl)}
                  onClick={() => setDrawerOpen(true)}
                  disabled={!bootstrap}
                  className={`hidden lg:inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold rounded-xl transition-colors disabled:opacity-50 whitespace-nowrap ${accent.primaryBtnClass}`}
                >
                  <Plus className="w-4 h-4" />
                  <span>Catat Transaksi</span>
                </button>
              </div>
            </div>
          </header>

        <main
          className={`flex-1 px-4 sm:px-6 lg:px-8 max-w-[1320px] w-full mx-auto ${
            isCompact ? 'py-3 sm:py-4 space-y-3 sm:space-y-4' : 'py-4 sm:py-6 space-y-4 sm:space-y-6'
          }`}
        >

          {/* Background Sync Progress Notice (non-blocking) */}
          {isSyncingHistory && (
            <div className={`text-xs text-slate-600 ${activeCardClass} border rounded-xl px-4 py-2.5 flex items-center justify-between gap-3`}>
              <span className="truncate">
                Menyelaraskan riwayat lama di background ({transactions.length} /{' '}
                {totalRowsInSheet} baris)
              </span>
              <span className={`font-mono tabular-nums font-semibold ${accent.textClass} shrink-0`}>
                {totalRowsInSheet > 0
                  ? `${Math.min(
                      99,
                      Math.round((transactions.length / totalRowsInSheet) * 100),
                    )}%`
                  : '...'}
              </span>
            </div>
          )}

          {dataError && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-2xl px-4 py-3.5 text-sm text-red-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <span className="leading-relaxed">{dataError}</span>
              <button
                type="button"
                onClick={() => void fetchSheetData(true)}
                className="px-4 py-2 min-h-[44px] text-xs font-semibold bg-white border border-red-200 rounded-xl hover:bg-red-100 transition-colors shrink-0"
              >
                Coba Lagi
              </button>
            </div>
          )}

          {(() => {
            const viewContent =
              activeView === 'struktur' ? (
                <SettingsView
                  bootstrap={bootstrap}
                  isUnlocked={isSettingsUnlocked}
                  onUnlock={() => setIsSettingsUnlocked(true)}
                  onLock={() => {
                    setIsSettingsUnlocked(false);
                    showToast('Pengaturan dikunci.');
                  }}
                  writeStatusLabel={writeStatusLabel}
                  appsScriptUrl={appsScriptUrl}
                  settings={appearance}
                  loginEnabled={loginEnabled}
                  sessionExpiresAt={sessionExpiresAt}
                  onChangeAppearance={handleChangeAppearance}
                  onAuthModeChanged={(enabled, expiresAt) => {
                    setLoginEnabled(enabled);
                    setSessionExpiresAt(expiresAt);
                    showToast(
                      enabled
                        ? 'Fitur login sandi telah diaktifkan kembali.'
                        : 'Fitur login dinonaktifkan. Dashboard kini dapat dibuka langsung tanpa sandi.',
                    );
                    void fetchSheetData(true, undefined, { silent: true });
                  }}
                  onSettingsLockModeChanged={(enabled) => {
                    setSettingsLockEnabled(enabled);
                    if (!enabled) {
                      setIsSettingsUnlocked(true);
                    }
                  }}
                  onPasswordChanged={(expiresAt) => {
                    setSessionExpiresAt(expiresAt);
                    showToast('Sandi masuk berhasil diperbarui.');
                    void fetchSheetData(true, undefined, { silent: true });
                  }}
                  onSessionDurationUpdated={(minutes, expiresAt) => {
                    setSessionExpiresAt(expiresAt);
                    showToast(
                      `Waktu sesi logout diatur ke ${formatSessionDurationLabel(minutes)}.`,
                    );
                    void fetchSheetData(true, undefined, { silent: true });
                  }}
                  onSettingsPasswordSaved={(message) => {
                    showToast(message);
                  }}
                  onOpenWriteSetup={() => {
                    setWriteSetupError(null);
                    setWriteSetupOpen(true);
                  }}
                  onSpreadsheetReconfigured={async () => {
                    await fetchSheetData(true, undefined, {
                      silent: Boolean(bootstrapRef.current),
                    });
                  }}
                  onAddCategory={() =>
                    setCategoryModal({ mode: 'add', rule: null })
                  }
                  onEditCategory={(rule) =>
                    setCategoryModal({ mode: 'edit', rule })
                  }
                  onAddAiRule={() =>
                    setAiRuleModal({ mode: 'add', rule: null })
                  }
                  onEditAiRule={(rule) =>
                    setAiRuleModal({ mode: 'edit', rule })
                  }
                  onToggleAiRule={handleToggleAiRule}
                  onDeleteAiRule={handleDeleteAiRule}
                  onResetAiRules={handleResetAiRules}
                  onRestoreLog={handleRestoreFromLog}
                  requestedSubTab={requestedSettingsSubTab}
                  onRequestedSubTabHandled={() =>
                    setRequestedSettingsSubTab(null)
                  }
                  multiNotifEnabled={multiNotifEnabled}
                  browserNotifEnabled={browserNotifEnabled}
                  onDevicePrefsChanged={(prefs) => {
                    setDeviceLabel(prefs.deviceLabel);
                    setMultiNotifEnabled(prefs.multiNotifEnabled);
                    setBrowserNotifEnabled(prefs.browserNotifEnabled);
                  }}
                />
              ) : (
                <>
                  {activeView === 'dashboard' && (
                    <div className="flex items-center justify-between gap-2">
                      <div
                        role="tablist"
                        aria-label="Sub-halaman Ringkasan Dashboard"
                        className="inline-flex w-full sm:w-auto items-center gap-1 p-1 bg-slate-200/75 border border-slate-200/80 rounded-xl"
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={dashboardSubTab === 'summary'}
                          onClick={() => setDashboardSubTab('summary')}
                          className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs sm:text-sm font-semibold rounded-lg transition-all whitespace-nowrap ${
                            dashboardSubTab === 'summary'
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <LayoutDashboard className="w-3.5 h-3.5" />
                          <span>Ringkasan</span>
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={dashboardSubTab === 'trends'}
                          onClick={() => setDashboardSubTab('trends')}
                          className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs sm:text-sm font-semibold rounded-lg transition-all whitespace-nowrap ${
                            dashboardSubTab === 'trends'
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <BarChart3 className="w-3.5 h-3.5" />
                          <span>Tren &amp; Perbandingan</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {activeView === 'dashboard' && dashboardSubTab === 'trends' ? (
                    <DashboardCharts
                      sectionMode="trends"
                      transactions={filteredTransactions}
                      allTransactions={transactions}
                      overallSummary={liveOverallSummary}
                      useOverallSummary={useOverallForSummary}
                      isLoading={isLoadingInitial}
                      selectedCategory={filters.category}
                      accentBarClass={accent.barClass}
                      cardBgClass={activeCardClass}
                      onSelectCategory={(category) => {
                        setFilters((prev) => ({
                          ...prev,
                          type: prev.category === category ? 'all' : 'pengeluaran',
                          category: prev.category === category ? 'all' : category,
                        }));
                      }}
                      onSelectMonth={(monthKey) => {
                        const thisMonthKey = getMonthBounds(0).start.slice(0, 7);
                        const lastMonthKey = getMonthBounds(-1).start.slice(0, 7);
                        if (monthKey === thisMonthKey) {
                          setFilters((prev) => ({
                            ...prev,
                            period: 'this-month',
                            customStart: '',
                            customEnd: '',
                          }));
                        } else if (monthKey === lastMonthKey) {
                          setFilters((prev) => ({
                            ...prev,
                            period: 'last-month',
                            customStart: '',
                            customEnd: '',
                          }));
                        } else if (/^\d{4}-\d{2}$/.test(monthKey)) {
                          const [y, m] = monthKey.split('-').map(Number);
                          const lastDay = new Date(y, m, 0).getDate();
                          setFilters((prev) => ({
                            ...prev,
                            period: 'custom',
                            customStart: `${monthKey}-01`,
                            customEnd: `${monthKey}-${String(lastDay).padStart(2, '0')}`,
                          }));
                        }
                        setDashboardSubTab('summary');
                      }}
                    />
                  ) : (
                  <>
                  {/* Search & Filter Panel (Zero horizontal overflow on 360px phones) */}
                  <section className={`${activeCardClass} border rounded-2xl p-3.5 sm:p-4 space-y-2.5 sm:space-y-3`}>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <div className="relative flex-1 min-w-0">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={filters.search}
                          onChange={(e) =>
                            setFilters((prev) => ({
                              ...prev,
                              search: e.target.value,
                            }))
                          }
                          placeholder="Cari keterangan atau kategori..."
                          className={`w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3 py-2.5 min-h-[44px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 ${accent.ringFocusClass} focus:outline-none`}
                        />
                      </div>

                      <div className="flex items-center gap-2 lg:hidden">
                        <SimpleSelect
                          ariaLabel="Filter periode"
                          searchable={false}
                          value={filters.period}
                          onChange={(val) =>
                            setFilters((prev) => ({
                              ...prev,
                              period: val as PeriodPreset,
                            }))
                          }
                          options={[
                            { value: 'this-month', label: 'Bulan Ini' },
                            { value: 'last-month', label: 'Bulan Lalu' },
                            { value: 'last-3-months', label: '3 Bulan Terakhir' },
                            { value: 'this-year', label: 'Tahun Ini' },
                            { value: 'all', label: 'Semua Periode' },
                            { value: 'custom', label: 'Rentang Tanggal Kustom' },
                          ]}
                          className={`flex-1 min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2.5 min-h-[44px] text-sm text-slate-800 hover:border-slate-400 ${accent.ringFocusClass} focus:outline-none`}
                        />

                        <button
                          type="button"
                          onClick={() => setMobileFilterExpanded((v) => !v)}
                          aria-expanded={mobileFilterExpanded}
                          className={`inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] rounded-xl border text-xs font-semibold shrink-0 transition-colors ${
                            mobileFilterExpanded || hasSecondaryFilters
                              ? accent.softBadgeClass
                              : 'bg-white border-slate-300 text-slate-700'
                          }`}
                        >
                          <SlidersHorizontal className="w-4 h-4" />
                          <span>Filter</span>
                        </button>
                      </div>
                    </div>

                    {/* Desktop always-visible filter row */}
                    <div className="hidden lg:grid grid-cols-4 gap-2.5">
                      <SimpleSelect
                        ariaLabel="Filter periode desktop"
                        searchable={false}
                        value={filters.period}
                        onChange={(val) =>
                          setFilters((prev) => ({
                            ...prev,
                            period: val as PeriodPreset,
                          }))
                        }
                        options={[
                          { value: 'this-month', label: 'Bulan Ini' },
                          { value: 'last-month', label: 'Bulan Lalu' },
                          { value: 'last-3-months', label: '3 Bulan Terakhir' },
                          { value: 'this-year', label: 'Tahun Ini' },
                          { value: 'all', label: 'Semua Periode' },
                          { value: 'custom', label: 'Rentang Tanggal Kustom' },
                        ]}
                        className={`w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 min-h-[44px] text-sm text-slate-800 hover:border-slate-400 ${accent.ringFocusClass} focus:outline-none`}
                      />

                      {activeView === 'dashboard' && (
                        <SimpleSelect
                          ariaLabel="Filter jenis transaksi desktop"
                          searchable={false}
                          value={filters.type}
                          onChange={(val) =>
                            setFilters((prev) => ({
                              ...prev,
                              type: val as 'all' | TransactionType,
                            }))
                          }
                          options={[
                            { value: 'all', label: 'Semua Jenis' },
                            { value: 'pengeluaran', label: 'Pengeluaran' },
                            { value: 'pemasukan', label: 'Pemasukan' },
                          ]}
                          className={`w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 min-h-[44px] text-sm text-slate-800 hover:border-slate-400 ${accent.ringFocusClass} focus:outline-none`}
                        />
                      )}

                      {activeView !== 'pemasukan' && (
                        <SimpleSelect
                          ariaLabel="Filter kategori desktop"
                          searchable
                          searchPlaceholder="Cari kategori..."
                          value={filters.category}
                          onChange={(val) =>
                            setFilters((prev) => ({
                              ...prev,
                              category: val,
                            }))
                          }
                          options={[
                            { value: 'all', label: 'Semua Kategori' },
                            ...(bootstrap?.categories.categories || []).map(
                              (cat) => ({ value: cat, label: cat }),
                            ),
                          ]}
                          className={`w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 min-h-[44px] text-sm text-slate-800 hover:border-slate-400 ${accent.ringFocusClass} focus:outline-none`}
                        />
                      )}

                      {hasNonDefaultFilters && (
                        <button
                          type="button"
                          onClick={() => setFilters(INITIAL_FILTERS)}
                          className="w-full px-3.5 py-2.5 min-h-[44px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                        >
                          Reset Filter
                        </button>
                      )}
                    </div>

                    {/* Mobile expandable secondary filters */}
                    <AnimatePresence initial={false}>
                      {mobileFilterExpanded && (
                        <motion.div
                          key="mobile-filters"
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                          className="lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                        >
                          {activeView === 'dashboard' && (
                            <SimpleSelect
                              ariaLabel="Filter jenis transaksi"
                              searchable={false}
                              value={filters.type}
                              onChange={(val) =>
                                setFilters((prev) => ({
                                  ...prev,
                                  type: val as 'all' | TransactionType,
                                }))
                              }
                              options={[
                                { value: 'all', label: 'Semua Jenis' },
                                { value: 'pengeluaran', label: 'Pengeluaran' },
                                { value: 'pemasukan', label: 'Pemasukan' },
                              ]}
                              className={`w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 min-h-[44px] text-sm text-slate-800 hover:border-slate-400 ${accent.ringFocusClass} focus:outline-none`}
                            />
                          )}

                          {activeView !== 'pemasukan' && (
                            <SimpleSelect
                              ariaLabel="Filter kategori"
                              searchable
                              searchPlaceholder="Cari kategori..."
                              value={filters.category}
                              onChange={(val) =>
                                setFilters((prev) => ({
                                  ...prev,
                                  category: val,
                                }))
                              }
                              options={[
                                { value: 'all', label: 'Semua Kategori' },
                                ...(bootstrap?.categories.categories || []).map(
                                  (cat) => ({ value: cat, label: cat }),
                                ),
                              ]}
                              className={`w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 min-h-[44px] text-sm text-slate-800 hover:border-slate-400 ${accent.ringFocusClass} focus:outline-none`}
                            />
                          )}

                          {hasNonDefaultFilters && (
                            <button
                              type="button"
                              onClick={() => setFilters(INITIAL_FILTERS)}
                              className="w-full px-3.5 py-2.5 min-h-[44px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                            >
                              Reset Filter
                            </button>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {filters.period === 'custom' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <SimpleDatePicker
                          ariaLabel="Tanggal mulai"
                          placeholder="Dari tanggal"
                          allowClear
                          value={filters.customStart}
                          onChange={(val) =>
                            setFilters((prev) => ({
                              ...prev,
                              customStart: val,
                            }))
                          }
                          className={`w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 min-h-[44px] text-sm font-mono text-slate-800 hover:border-slate-400 ${accent.ringFocusClass} focus:outline-none`}
                        />
                        <SimpleDatePicker
                          ariaLabel="Tanggal selesai"
                          placeholder="Sampai tanggal"
                          allowClear
                          value={filters.customEnd}
                          onChange={(val) =>
                            setFilters((prev) => ({
                              ...prev,
                              customEnd: val,
                            }))
                          }
                          className={`w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 min-h-[44px] text-sm font-mono text-slate-800 hover:border-slate-400 ${accent.ringFocusClass} focus:outline-none`}
                        />
                      </div>
                    )}
                  </section>

                  {/* KPI Summary Cards (Tampilan 1: 4 Equal Summary Cards in 2x2 Grid) */}
                  {appearance.showKpiCards && (
                    <section className="grid grid-cols-2 gap-2.5 sm:gap-4">
                      <div className={`min-w-0 ${surface.cardBgClass} border rounded-2xl ${isCompact ? 'p-2.5 sm:p-4' : 'p-3 sm:p-5'}`}>
                        <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-medium text-slate-500 mb-1.5">
                          <span className="leading-snug min-w-0">Total Pemasukan</span>
                          <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center shrink-0">
                            <ArrowDownLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600" />
                          </span>
                        </div>
                        {isLoadingInitial ? (
                          <div className="h-5 sm:h-7 w-24 sm:w-36 bg-slate-100 rounded animate-pulse" />
                        ) : (
                          <>
                            <div className="font-mono tabular-nums text-[13px] min-[390px]:text-[15px] sm:text-2xl font-bold tracking-tight text-emerald-700 break-words">
                              {formatIDR(summaryMetrics.totalIncome)}
                            </div>
                            <div className="text-[11px] sm:text-xs text-slate-500 mt-1 font-mono tabular-nums">
                              {summaryMetrics.incomeCount} transaksi masuk
                            </div>
                            {kpiMonthComparison?.incomePct !== null &&
                              kpiMonthComparison && (
                                <div
                                  className={`text-[10px] sm:text-[11px] font-medium mt-0.5 tabular-nums ${
                                    kpiMonthComparison.incomePct >= 0
                                      ? 'text-emerald-600'
                                      : 'text-amber-600'
                                  }`}
                                >
                                  {kpiMonthComparison.incomePct >= 0 ? '▲ +' : '▼ '}
                                  {kpiMonthComparison.incomePct.toFixed(1)}% vs{' '}
                                  {kpiMonthComparison.prevLabel}
                                </div>
                              )}
                          </>
                        )}
                      </div>

                      <div className={`min-w-0 ${surface.cardBgClass} border rounded-2xl ${isCompact ? 'p-2.5 sm:p-4' : 'p-3 sm:p-5'}`}>
                        <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-medium text-slate-500 mb-1.5">
                          <span className="leading-snug min-w-0">Total Pengeluaran</span>
                          <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-red-50 border border-red-100 flex items-center justify-center shrink-0">
                            <ArrowUpRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-red-600" />
                          </span>
                        </div>
                        {isLoadingInitial ? (
                          <div className="h-5 sm:h-7 w-24 sm:w-36 bg-slate-100 rounded animate-pulse" />
                        ) : (
                          <>
                            <div className="font-mono tabular-nums text-[13px] min-[390px]:text-[15px] sm:text-2xl font-bold tracking-tight text-red-700 break-words">
                              {formatIDR(summaryMetrics.totalExpense)}
                            </div>
                            <div className="text-[11px] sm:text-xs text-slate-500 mt-1 font-mono tabular-nums">
                              {summaryMetrics.expenseCount} transaksi keluar
                            </div>
                            {kpiMonthComparison?.expensePct !== null &&
                              kpiMonthComparison && (
                                <div
                                  className={`text-[10px] sm:text-[11px] font-medium mt-0.5 tabular-nums ${
                                    kpiMonthComparison.expensePct <= 0
                                      ? 'text-emerald-600'
                                      : 'text-red-600'
                                  }`}
                                >
                                  {kpiMonthComparison.expensePct <= 0 ? '▼ ' : '▲ +'}
                                  {kpiMonthComparison.expensePct.toFixed(1)}% vs{' '}
                                  {kpiMonthComparison.prevLabel}
                                </div>
                              )}
                          </>
                        )}
                      </div>

                      <div className={`min-w-0 ${surface.cardBgClass} border rounded-2xl ${isCompact ? 'p-2.5 sm:p-4' : 'p-3 sm:p-5'}`}>
                        <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-medium text-slate-500 mb-1.5">
                          <span className="leading-snug min-w-0">Selisih Saldo Bersih</span>
                          <span className={`w-6 h-6 sm:w-7 sm:h-7 rounded-lg border flex items-center justify-center shrink-0 ${accent.softBadgeClass}`}>
                            <Wallet className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${accent.textClass}`} />
                          </span>
                        </div>
                        {isLoadingInitial ? (
                          <div className="h-5 sm:h-7 w-24 sm:w-36 bg-slate-100 rounded animate-pulse" />
                        ) : (
                          <>
                            <div
                              className={`font-mono tabular-nums text-[13px] min-[390px]:text-[15px] sm:text-2xl font-bold tracking-tight break-words ${
                                summaryMetrics.netBalance >= 0
                                  ? 'text-slate-900'
                                  : 'text-red-700'
                              }`}
                            >
                              {formatIDR(summaryMetrics.netBalance)}
                            </div>
                            <div className="text-[11px] sm:text-xs text-slate-500 mt-1">
                              {summaryMetrics.netBalance >= 0
                                ? 'Surplus kas bersih'
                                : 'Defisit kas bersih'}
                            </div>
                            {kpiMonthComparison && (
                              <div
                                className={`text-[10px] sm:text-[11px] font-medium mt-0.5 tabular-nums ${
                                  kpiMonthComparison.netDiff >= 0
                                    ? 'text-emerald-600'
                                    : 'text-red-600'
                                }`}
                              >
                                {kpiMonthComparison.netDiff >= 0 ? '▲ +' : '▼ -'}
                                {formatCompactIDR(Math.abs(kpiMonthComparison.netDiff))}{' '}
                                vs {kpiMonthComparison.prevLabel}
                              </div>
                            )}
                          </>
                        )}
                      </div>

                      <div className={`min-w-0 ${surface.cardBgClass} border rounded-2xl ${isCompact ? 'p-2.5 sm:p-4' : 'p-3 sm:p-5'}`}>
                        <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs font-medium text-slate-500 mb-1.5">
                          <span className="leading-snug min-w-0">Rasio Keluar / Masuk</span>
                          <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                            <Percent className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-600" />
                          </span>
                        </div>
                        {isLoadingInitial ? (
                          <div className="h-5 sm:h-7 w-20 sm:w-28 bg-slate-100 rounded animate-pulse" />
                        ) : (
                          <>
                            <div className="font-mono tabular-nums text-[13px] min-[390px]:text-[15px] sm:text-2xl font-bold tracking-tight text-slate-900">
                              {summaryMetrics.totalIncome > 0
                                ? `${summaryMetrics.expenseRatio.toFixed(1)}%`
                                : '—'}
                            </div>
                            <div className="text-[11px] sm:text-xs text-slate-500 mt-1 font-mono tabular-nums">
                              {summaryMetrics.totalCount} total catatan
                            </div>
                            {kpiMonthComparison?.ratioDiff !== null &&
                              kpiMonthComparison && (
                                <div
                                  className={`text-[10px] sm:text-[11px] font-medium mt-0.5 tabular-nums ${
                                    kpiMonthComparison.ratioDiff <= 0
                                      ? 'text-emerald-600'
                                      : 'text-red-600'
                                  }`}
                                >
                                  {kpiMonthComparison.ratioDiff <= 0 ? '▼ ' : '▲ +'}
                                  {kpiMonthComparison.ratioDiff.toFixed(1)} poin vs{' '}
                                  {kpiMonthComparison.prevLabel}
                                </div>
                              )}
                          </>
                        )}
                      </div>
                    </section>
                  )}

                  {/* Charts on Dashboard view (Ringkasan sub-tab) */}
                  {activeView === 'dashboard' && appearance.showCharts && (
                    <DashboardCharts
                      sectionMode="summary"
                      transactions={filteredTransactions}
                      allTransactions={transactions}
                      overallSummary={liveOverallSummary}
                      useOverallSummary={useOverallForSummary}
                      isLoading={isLoadingInitial}
                      selectedCategory={filters.category}
                      accentBarClass={accent.barClass}
                      cardBgClass={activeCardClass}
                      onSelectCategory={(category) => {
                        setFilters((prev) => ({
                          ...prev,
                          type: prev.category === category ? 'all' : 'pengeluaran',
                          category: prev.category === category ? 'all' : category,
                        }));
                      }}
                    />
                  )}

                  {/* Ledger (Stacked Cards on Mobile, Table on Desktop) */}
                  <TransactionTable
                    transactions={filteredTransactions}
                    totalAvailableCount={totalRowsInSheet}
                    isSyncingHistory={isSyncingHistory}
                    isLoading={isLoadingInitial}
                    sortField={filters.sortField}
                    sortDir={filters.sortDir}
                    filterResetKey={filterResetKey}
                    cardBgClass={activeCardClass}
                    allowSelection={allowSelection}
                    isSelectionMode={allowSelection && isSelectionMode}
                    selectedIds={selectedIds}
                    onToggleSelectionMode={handleToggleSelectionMode}
                    onToggleSelectRow={handleToggleSelectRow}
                    onToggleSelectAllVisible={handleToggleSelectAllVisible}
                    onToggleSort={handleToggleSort}
                    onEdit={(record) => setEditingRecord(record)}
                    onDelete={(record) => {
                      setMutationError(null);
                      setPendingMutation({ kind: 'delete', record });
                    }}
                    onRetrySync={handleRetrySync}
                    onDismissFailedSync={handleDismissFailedSync}
                    onAddNew={() => setDrawerOpen(true)}
                    onResetFilters={() =>
                      setFilters({ ...INITIAL_FILTERS, period: 'all' })
                    }
                    hasActiveFilters={hasActiveFilters}
                  />
                  </>
                  )}
                </>
              );

            return (
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeView}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={TRANSITION_VIEW}
                  className={
                    isCompact
                      ? 'space-y-3 sm:space-y-4'
                      : 'space-y-4 sm:space-y-6'
                  }
                >
                  {viewContent}
                </motion.div>
              </AnimatePresence>
            );
          })()}
        </main>
      </div>

      {/* Fixed Mobile Bottom Navigation + Thumb-Reach "+ Catat" CTA (<= 56px height) */}
      <nav
        aria-label="Navigasi utama mobile"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 pb-safe bg-white/95 backdrop-blur-md border-t border-slate-200"
      >
        <div className="grid grid-cols-5 items-center h-14 px-1">
          {navItems.slice(0, 2).map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectView(item.id)}
                className={`relative flex flex-col items-center justify-center min-h-[44px] rounded-xl transition-colors ${
                  isActive ? `${accent.textClass} font-semibold` : 'text-slate-500'
                }`}
              >
                {item.icon}
                <span className="text-[11px] leading-tight mt-0.5 truncate max-w-full px-0.5">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}

          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              disabled={!bootstrap}
              aria-label="Catat transaksi baru"
              className={`inline-flex items-center justify-center gap-1 px-3 min-h-[44px] min-w-[56px] rounded-xl text-xs font-semibold shadow-sm active:scale-[0.97] transition-transform disabled:opacity-50 ${accent.primaryBtnClass}`}
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Catat</span>
            </button>
          </div>

          {navItems.slice(2, 4).map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectView(item.id)}
                className={`relative flex flex-col items-center justify-center min-h-[44px] rounded-xl transition-colors ${
                  isActive ? `${accent.textClass} font-semibold` : 'text-slate-500'
                }`}
              >
                {item.icon}
                <span className="text-[11px] leading-tight mt-0.5 truncate max-w-full px-0.5">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Floating Bulk Selection Action Bar (Tabs Keluar & Masuk) */}
      <AnimatePresence>
        {allowSelection &&
          isSelectionMode &&
          selectedRecords.length > 0 &&
          !batchModalMode && (
            <motion.div
              initial={{ opacity: 0, y: 18, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.97 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              role="region"
              aria-label="Aksi transaksi terpilih"
              className="fixed bottom-16 lg:bottom-6 left-3 right-3 sm:left-1/2 sm:-translate-x-1/2 sm:right-auto sm:w-auto sm:max-w-[92vw] z-40"
            >
              <div className="bg-slate-900 text-white border border-slate-700/80 rounded-2xl shadow-xl px-2.5 py-2 flex items-center gap-2 overflow-x-auto">
                <div className="flex items-center gap-1.5 pl-1 pr-2 border-r border-slate-700/80 shrink-0">
                  <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-xs font-semibold font-mono tabular-nums whitespace-nowrap">
                    {selectedRecords.length} dipilih
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    aria-label="Kosongkan pilihan"
                    className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setBatchError(null);
                      setBatchModalMode('edit-details');
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <Pencil className="w-3.5 h-3.5 shrink-0" />
                    <span>Edit Keterangan</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setBatchError(null);
                      setBatchModalMode('edit-date');
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                    <span>Edit Tanggal</span>
                  </button>

                  {activeView === 'pengeluaran' && (
                    <button
                      type="button"
                      onClick={() => {
                        setBatchError(null);
                        setBatchModalMode('edit-category');
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      <Tag className="w-3.5 h-3.5 shrink-0" />
                      <span>Edit Kategori</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setBatchError(null);
                      setBatchModalMode('delete');
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Hapus</span>
                  </button>
                </div>
              </div>
            </motion.div>
          )}
      </AnimatePresence>

      {/* Drawers & Modals */}
      {bootstrap && (
        <TransactionDrawer
          isOpen={drawerOpen}
          defaultType={defaultDrawerType}
          categories={bootstrap.categories}
          aiRules={bootstrap.aiRules?.rules}
          existingTransactions={transactions}
          appsScriptUrl={appsScriptUrl}
          isSaving={isSavingBatch}
          onClose={() => setDrawerOpen(false)}
          onSaveBatch={handleSaveBatch}
        />
      )}

      {bootstrap && (
        <EditTransactionModal
          record={editingRecord}
          categories={bootstrap.categories}
          onClose={() => setEditingRecord(null)}
          onRequestConfirm={(record, updated) => {
            setMutationError(null);
            setPendingMutation({ kind: 'edit', record, updated });
          }}
        />
      )}

      <ConfirmMutationModal
        mutation={pendingMutation}
        isSubmitting={isMutating}
        errorMessage={mutationError}
        onCancel={() => {
          setPendingMutation(null);
          setMutationError(null);
        }}
        onConfirm={() => void handleConfirmMutation()}
      />

      {bootstrap && (
        <BatchMutationModal
          mode={batchModalMode}
          records={selectedRecords}
          categories={bootstrap.categories}
          isSubmitting={isSubmittingBatch}
          errorMessage={batchError}
          onClose={() => {
            setBatchModalMode(null);
            setBatchError(null);
          }}
          onConfirmDelete={handleConfirmBatchDelete}
          onConfirmUpdate={handleConfirmBatchUpdate}
        />
      )}

      <WriteSetupModal
        isOpen={writeSetupOpen}
        currentUrl={appsScriptUrl}
        errorMessage={writeSetupError}
        onClose={() => {
          setWriteSetupOpen(false);
          setDeferredDrafts(null);
        }}
        onSaveAppsScriptUrl={(url) => void handleSaveAppsScriptUrl(url)}
      />

      <CategoryModal
        state={categoryModal}
        existingRules={bootstrap?.categories.rules || []}
        onClose={() => setCategoryModal(null)}
        onSubmit={handleSaveCategory}
      />

      <AiRuleModal
        state={aiRuleModal}
        existingRules={bootstrap?.aiRules?.rules || []}
        onClose={() => setAiRuleModal(null)}
        onSubmit={handleSaveAiRule}
      />

      <NotificationDrawer
        isOpen={notifDrawerOpen}
        notifications={parsedNotifications.items}
        unreadCount={parsedNotifications.unreadCount}
        currentDeviceLabel={deviceLabel}
        multiNotifEnabled={multiNotifEnabled}
        accentPrimaryBtnClass={accent.primaryBtnClass}
        onClose={() => setNotifDrawerOpen(false)}
        onMarkAllRead={handleMarkAllNotificationsRead}
        onOpenDeviceSettings={() => {
          setRequestedSettingsSubTab('notifikasi');
          handleSelectView('struktur');
        }}
      />

      <ExternalChangeBanner
        banner={externalBanner}
        onDismiss={() => {
          if (externalBannerTimerRef.current !== null) {
            window.clearTimeout(externalBannerTimerRef.current);
            externalBannerTimerRef.current = null;
          }
          setExternalBanner(null);
        }}
        onOpenHistory={() => setNotifDrawerOpen(true)}
      />

      {/* Toast Notification */}
      {toastBanner}
    </div>
    </MotionConfig>
  );
}
