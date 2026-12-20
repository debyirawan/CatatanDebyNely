import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  Bot,
  Brush,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FolderSync,
  History,
  KeyRound,
  LayoutGrid,
  Link2,
  Loader2,
  Lock,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Sparkles,
  Table2,
  Tag,
  Trash2,
  Type,
  Unlock,
  X,
} from 'lucide-react';
import {
  AiInputRule,
  BootstrapPayload,
  CategoryRule,
  DataLogEntry,
} from '../types/finance';
import {
  AiProviderSettings,
  AuthSetupPasswordRequiredError,
  changePasswordInAppsScript,
  checkSettingsLockStatus,
  fetchAiProviderSettings,
  fetchNotificationSettings,
  fetchTelegramSettings,
  NotificationSettings,
  saveSettingsPassword,
  SettingsLockSetupPasswordRequiredError,
  SettingsLockStatus,
  TelegramSettings,
  updateAiApiKeys,
  updateAiProviderSettings,
  updateAuthModeInAppsScript,
  updateNotificationSettings,
  updateSessionDurationInAppsScript,
  updateSettingsLockModeInAppsScript,
  updateTelegramSettings,
  verifySettingsEntryPassword,
} from '../lib/authSession';
import {
  ACCENT_THEMES,
  AccentThemeKey,
  AppearancePatch,
  AppearanceSettings,
  applyAppearancePatch,
  BrandIconKey,
  CARD_RADIUS_OPTIONS,
  CardRadiusMode,
  clampSessionDurationMinutes,
  DEFAULT_APPEARANCE,
  FONT_STYLE_OPTIONS,
  FontStyleMode,
  formatSessionDurationLabel,
  MAX_SESSION_DURATION_MINUTES,
  MIN_SESSION_DURATION_MINUTES,
  normalizeHexColor,
  SURFACE_THEMES,
  SurfaceThemeKey,
} from '../lib/appearance';
import {
  customizeAppearanceWithAI,
  CustomizeAppearanceChatItem,
} from '../lib/aiParser';
import {
  initializeSheetsInAppsScript,
  setSpreadsheetConfigInAppsScript,
} from '../lib/sheetsEngine';
import {
  EASE_OUT_EXPO,
  SPRING_PILL,
  SPRING_SHEET,
  TRANSITION_VIEW,
} from '../lib/motionPresets';
import { CategoryIconBadge } from './CategoryIcon';
import { BrandAvatar } from './ThemeSettingsModal';
import {
  getDeviceDisplayLabel,
  getOrCreateDeviceId,
  getSavedCustomDeviceName,
  isBrowserNotifEnabled,
  isMultiDeviceNotifEnabled,
  saveCustomDeviceName,
  setBrowserNotifEnabled,
  setMultiDeviceNotifEnabled,
} from '../lib/deviceIdentity';

export type SettingsSubTab =
  | 'kategori'
  | 'aturan_ai'
  | 'mesin_ai'
  | 'telegram'
  | 'tampilan'
  | 'notifikasi'
  | 'keamanan'
  | 'sheet'
  | 'log';

type LogFilterKey =
  | 'all'
  | 'tambah'
  | 'edit'
  | 'hapus'
  | 'pulihkan'
  | 'kategori'
  | 'pengaturan';

const LOG_FILTER_TABS: { key: LogFilterKey; label: string }[] = [
  { key: 'all', label: 'Semua' },
  { key: 'tambah', label: 'Tambah' },
  { key: 'edit', label: 'Edit' },
  { key: 'hapus', label: 'Hapus' },
  { key: 'pulihkan', label: 'Pulihkan' },
  { key: 'kategori', label: 'Kategori' },
  { key: 'pengaturan', label: 'Pengaturan' },
];

const SESSION_PRESETS: { minutes: number; label: string }[] = [
  { minutes: 15, label: '15 Menit' },
  { minutes: 30, label: '30 Menit' },
  { minutes: 60, label: '1 Jam' },
  { minutes: 180, label: '3 Jam' },
  { minutes: 720, label: '12 Jam' },
  { minutes: 1440, label: '24 Jam' },
];

const BRAND_ICON_OPTIONS: { key: BrandIconKey; label: string }[] = [
  { key: 'wallet', label: 'Dompet' },
  { key: 'piggy', label: 'Celengan' },
  { key: 'store', label: 'Kas Toko' },
  { key: 'trending', label: 'Grafik' },
  { key: 'landmark', label: 'Bank' },
  { key: 'sheet', label: 'Sheet' },
];

function isRestorableLogEntry(entry: DataLogEntry): boolean {
  const act = (entry.action || '').trim();
  const prev = (entry.previousData || '').replace(/^'/, '').trim();
  if (
    !prev ||
    prev === '(tidak ada)' ||
    prev === '(data baru)' ||
    prev === '(dihapus)' ||
    prev === '(data terhapus)'
  ) {
    return false;
  }
  const targetLower = (entry.sheetTarget || '').toLowerCase();
  if (
    act === 'Hapus Transaksi' ||
    act === 'Edit Transaksi' ||
    act === 'Pulihkan Data'
  ) {
    return (
      (targetLower.includes('pengeluaran') ||
        targetLower.includes('pemasukan')) &&
      /^Tanggal:\s*.+\|\s*Keterangan:/i.test(prev)
    );
  }
  if (act === 'Edit Kategori') {
    return (
      targetLower.includes('kategori') &&
      (/^Kategori:\s*.+\|\s*Keterangan AI:/i.test(prev) ||
        /^Icon:\s*.+/i.test(prev))
    );
  }
  return false;
}

const AI_APPEARANCE_SUGGESTIONS: string[] = [
  'Buat tema hijau sage lembut dengan sudut kartu membulat',
  'Gunakan nuansa gelap hangat yang nyaman di mata',
  'Pakai huruf monospace dengan warna aksen biru laut',
  'Kembalikan semua tampilan ke setelan awal',
];

interface SettingsViewProps {
  bootstrap: BootstrapPayload | null;
  isUnlocked: boolean;
  onUnlock: () => void;
  onLock: () => void;
  writeStatusLabel: string;
  appsScriptUrl: string;
  settings: AppearanceSettings;
  loginEnabled: boolean;
  sessionExpiresAt: number | null;
  onChangeAppearance: (next: AppearanceSettings) => void;
  onAuthModeChanged: (enabled: boolean, expiresAt: number | null) => void;
  onSettingsLockModeChanged?: (enabled: boolean) => void;
  onPasswordChanged: (expiresAt: number) => void;
  onSessionDurationUpdated: (minutes: number, expiresAt: number) => void;
  onSettingsPasswordSaved: (message: string) => void;
  onOpenWriteSetup: () => void;
  onSpreadsheetReconfigured?: () => Promise<void> | void;
  onAddCategory: () => void;
  onEditCategory: (rule: CategoryRule) => void;
  onAddAiRule: () => void;
  onEditAiRule: (rule: AiInputRule) => void;
  onToggleAiRule: (rule: AiInputRule, enabled: boolean) => Promise<void>;
  onDeleteAiRule: (rule: AiInputRule) => Promise<void>;
  onResetAiRules: () => Promise<void>;
  onRestoreLog: (entry: DataLogEntry) => Promise<void>;
  requestedSubTab?: SettingsSubTab | null;
  onRequestedSubTabHandled?: () => void;
  multiNotifEnabled?: boolean;
  browserNotifEnabled?: boolean;
  onDevicePrefsChanged?: (prefs: {
    deviceLabel: string;
    multiNotifEnabled: boolean;
    browserNotifEnabled: boolean;
  }) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  bootstrap,
  isUnlocked,
  onUnlock,
  onLock,
  writeStatusLabel,
  appsScriptUrl,
  settings,
  loginEnabled,
  sessionExpiresAt,
  onChangeAppearance,
  onAuthModeChanged,
  onSettingsLockModeChanged,
  onPasswordChanged,
  onSessionDurationUpdated,
  onSettingsPasswordSaved,
  onOpenWriteSetup,
  onSpreadsheetReconfigured,
  onAddCategory,
  onEditCategory,
  onAddAiRule,
  onEditAiRule,
  onToggleAiRule,
  onDeleteAiRule,
  onResetAiRules,
  onRestoreLog,
  requestedSubTab,
  onRequestedSubTabHandled,
  multiNotifEnabled,
  browserNotifEnabled,
  onDevicePrefsChanged,
}) => {
  const accent = ACCENT_THEMES[settings.accentKey];
  const surface = SURFACE_THEMES[settings.surfaceKey];
  const cardClass = surface.cardBgClass;

  const [activeTab, setActiveTab] = useState<SettingsSubTab>(
    requestedSubTab || 'kategori',
  );
  const [lockStatus, setLockStatus] = useState<SettingsLockStatus | null>(null);
  const [isCheckingLock, setIsCheckingLock] = useState(true);

  // Lock screen states
  const [unlockPassword, setUnlockPassword] = useState('');
  const [showUnlockPassword, setShowUnlockPassword] = useState(false);
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [isSubmittingUnlock, setIsSubmittingUnlock] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  // Category & AI rule search/management
  const [categorySearch, setCategorySearch] = useState('');
  const [aiRuleSearch, setAiRuleSearch] = useState('');
  const [togglingAiRuleKey, setTogglingAiRuleKey] = useState<string | null>(
    null,
  );
  const [deleteAiRuleTarget, setDeleteAiRuleTarget] =
    useState<AiInputRule | null>(null);
  const [confirmResetAiRules, setConfirmResetAiRules] = useState(false);
  const [isProcessingAiRuleModal, setIsProcessingAiRuleModal] = useState(false);
  const [aiRuleFeedback, setAiRuleFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  // AI Appearance Assistant chat states
  const [aiChatMessages, setAiChatMessages] = useState<
    CustomizeAppearanceChatItem[]
  >([
    {
      role: 'model',
      text: 'Halo! Ceritakan tampilan yang Anda inginkan (misalnya warna tema, warna latar/kartu, jenis huruf, gaya sudut, kepadatan, atau nama buku kas), nanti langsung saya terapkan.',
    },
  ]);
  const [aiChatInput, setAiChatInput] = useState('');
  const [isApplyingAiTheme, setIsApplyingAiTheme] = useState(false);
  const [aiChatError, setAiChatError] = useState<string | null>(null);

  // Settings password & lock toggle management states
  const [showSettingsPassForm, setShowSettingsPassForm] = useState(false);
  const [currSettingsPass, setCurrSettingsPass] = useState('');
  const [newSettingsPass, setNewSettingsPass] = useState('');
  const [confirmSettingsPass, setConfirmSettingsPass] = useState('');
  const [showSettingsPassInputs, setShowSettingsPassInputs] = useState(false);
  const [isSavingSettingsPass, setIsSavingSettingsPass] = useState(false);
  const [settingsPassFeedback, setSettingsPassFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const [showFollowDashForm, setShowFollowDashForm] = useState(false);
  const [followDashConfirmPass, setFollowDashConfirmPass] = useState('');

  const [showDisableSettingsLockForm, setShowDisableSettingsLockForm] =
    useState(false);
  const [disableSettingsLockPass, setDisableSettingsLockPass] = useState('');
  const [showDisableSettingsLockPwd, setShowDisableSettingsLockPwd] =
    useState(false);
  const [showEnableSettingsLockSetupForm, setShowEnableSettingsLockSetupForm] =
    useState(false);
  const [enableSettingsLockNewPass, setEnableSettingsLockNewPass] =
    useState('');
  const [enableSettingsLockConfirmPass, setEnableSettingsLockConfirmPass] =
    useState('');
  const [isSavingSettingsLockMode, setIsSavingSettingsLockMode] =
    useState(false);
  const [settingsLockModeFeedback, setSettingsLockModeFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  // Dashboard login & password states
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

  // Session timeout states
  const [customMinutesInput, setCustomMinutesInput] = useState(() =>
    String(settings.sessionDurationMinutes),
  );
  const [isSavingSession, setIsSavingSession] = useState(false);
  const [sessionFeedback, setSessionFeedback] = useState<{
    tone: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  // Spreadsheet target & auto-sheet setup states
  const [spreadsheetIdInput, setSpreadsheetIdInput] = useState('');
  const [isSavingSpreadsheet, setIsSavingSpreadsheet] = useState(false);
  const [isInitializingSheets, setIsInitializingSheets] = useState(false);
  const [spreadsheetFeedback, setSpreadsheetFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  // Log viewer states
  const [logFilter, setLogFilter] = useState<LogFilterKey>('all');
  const [showAllLogs, setShowAllLogs] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<DataLogEntry | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  // Per-device identity & multi-device notification settings
  const [deviceIdLabel] = useState<string>(() => getOrCreateDeviceId());
  const [deviceNameInput, setDeviceNameInput] = useState<string>(() =>
    getSavedCustomDeviceName(),
  );
  const [localMultiNotif, setLocalMultiNotif] = useState<boolean>(
    () => multiNotifEnabled ?? isMultiDeviceNotifEnabled(),
  );
  const [localBrowserNotif, setLocalBrowserNotif] = useState<boolean>(
    () => browserNotifEnabled ?? isBrowserNotifEnabled(),
  );
  const [deviceFeedback, setDeviceFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  // AI provider (Gemini & Groq) ON/OFF toggles
  const [aiProviderSettings, setAiProviderSettings] =
    useState<AiProviderSettings | null>(null);
  const [isLoadingAiSettings, setIsLoadingAiSettings] = useState(false);
  const [isSavingAiSettings, setIsSavingAiSettings] = useState(false);
  const [aiProviderFeedback, setAiProviderFeedback] = useState<{
    tone: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  // Telegram Bot notification ON/OFF toggle
  const [notificationSettings, setNotificationSettings] =
    useState<NotificationSettings | null>(null);
  const [isLoadingNotifSettings, setIsLoadingNotifSettings] = useState(false);
  const [isSavingNotifSettings, setIsSavingNotifSettings] = useState(false);
  const [tgNotifFeedback, setTgNotifFeedback] = useState<{
    tone: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  // Gemini & Groq API Key inputs
  const [geminiKeyInput, setGeminiKeyInput] = useState('');
  const [showGeminiKeyInput, setShowGeminiKeyInput] = useState(false);
  const [groqKeyInput, setGroqKeyInput] = useState('');
  const [showGroqKeyInput, setShowGroqKeyInput] = useState(false);
  const [isSavingAiKey, setIsSavingAiKey] = useState<'gemini' | 'groq' | null>(
    null,
  );
  const [aiKeyFeedback, setAiKeyFeedback] = useState<{
    tone: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  // Telegram Bot Token & Allowed Chat ID settings
  const [telegramSettings, setTelegramSettings] =
    useState<TelegramSettings | null>(null);
  const [isLoadingTelegramSettings, setIsLoadingTelegramSettings] =
    useState(false);
  const [telegramTokenInput, setTelegramTokenInput] = useState('');
  const [showTelegramTokenInput, setShowTelegramTokenInput] = useState(false);
  const [telegramChatIdsInput, setTelegramChatIdsInput] = useState('');
  const [isSavingTelegram, setIsSavingTelegram] = useState<
    'token' | 'chatIds' | null
  >(null);
  const [telegramFeedback, setTelegramFeedback] = useState<{
    tone: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (requestedSubTab) {
      setActiveTab(requestedSubTab);
      onRequestedSubTabHandled?.();
    }
  }, [requestedSubTab, onRequestedSubTabHandled]);

  useEffect(() => {
    if (typeof multiNotifEnabled === 'boolean') {
      setLocalMultiNotif(multiNotifEnabled);
    }
  }, [multiNotifEnabled]);

  useEffect(() => {
    if (typeof browserNotifEnabled === 'boolean') {
      setLocalBrowserNotif(browserNotifEnabled);
    }
  }, [browserNotifEnabled]);

  const emitDevicePrefs = useCallback(
    (nextMulti: boolean, nextBrowser: boolean) => {
      onDevicePrefsChanged?.({
        deviceLabel: getDeviceDisplayLabel(),
        multiNotifEnabled: nextMulti,
        browserNotifEnabled: nextBrowser,
      });
    },
    [onDevicePrefsChanged],
  );

  const handleSaveDeviceName = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = saveCustomDeviceName(deviceNameInput);
    setDeviceNameInput(saved);
    emitDevicePrefs(localMultiNotif, localBrowserNotif);
    setDeviceFeedback({
      tone: 'success',
      text: saved
        ? `Nama perangkat disimpan sebagai "${saved}".`
        : `Nama kustom dihapus. Perangkat memakai ID bawaan (${deviceIdLabel}).`,
    });
  };

  const handleToggleMultiNotif = (next: boolean) => {
    setMultiDeviceNotifEnabled(next);
    setLocalMultiNotif(next);
    emitDevicePrefs(next, localBrowserNotif);
  };

  const handleToggleBrowserNotif = async (next: boolean) => {
    setDeviceFeedback(null);
    if (!next) {
      setBrowserNotifEnabled(false);
      setLocalBrowserNotif(false);
      emitDevicePrefs(localMultiNotif, false);
      return;
    }
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      setBrowserNotifEnabled(false);
      setLocalBrowserNotif(false);
      setDeviceFeedback({
        tone: 'error',
        text: 'Browser ini belum mendukung notifikasi sistem. Jika memakai iPhone, pasang dulu ke Layar Utama (PWA).',
      });
      return;
    }
    let perm = Notification.permission;
    if (perm === 'default') {
      try {
        perm = await Notification.requestPermission();
      } catch {
        perm = 'denied';
      }
    }
    if (perm !== 'granted') {
      setBrowserNotifEnabled(false);
      setLocalBrowserNotif(false);
      emitDevicePrefs(localMultiNotif, false);
      setDeviceFeedback({
        tone: 'error',
        text: 'Izin notifikasi ditolak di browser. Aktifkan izin notifikasi di pengaturan situs browser Anda.',
      });
      return;
    }
    setBrowserNotifEnabled(true);
    setLocalBrowserNotif(true);
    emitDevicePrefs(localMultiNotif, true);
    setDeviceFeedback({
      tone: 'success',
      text: 'Notifikasi sistem browser aktif untuk perubahan dari HP lain & Bot Telegram.',
    });
  };

  const refreshLockStatus = useCallback(async () => {
    setIsCheckingLock(true);
    try {
      const status = await checkSettingsLockStatus(appsScriptUrl);
      setLockStatus(status);
      onSettingsLockModeChanged?.(status.settingsLockEnabled);
      if (!status.settingsLockEnabled && !isUnlocked) {
        onUnlock();
      }
    } finally {
      setIsCheckingLock(false);
    }
  }, [appsScriptUrl, isUnlocked, onSettingsLockModeChanged, onUnlock]);

  useEffect(() => {
    void refreshLockStatus();
  }, [refreshLockStatus, isUnlocked]);

  useEffect(() => {
    setCustomMinutesInput(String(settings.sessionDurationMinutes));
  }, [settings.sessionDurationMinutes]);

  useEffect(() => {
    if (!isUnlocked) {
      setUnlockPassword('');
      setUnlockError(null);
      setShowUnlockPassword(false);
    }
  }, [isUnlocked]);

  const loadAiProviderSettings = useCallback(async () => {
    if (!appsScriptUrl.trim()) return;
    setIsLoadingAiSettings(true);
    try {
      const cfg = await fetchAiProviderSettings(appsScriptUrl);
      setAiProviderSettings(cfg);
    } catch (err: unknown) {
      setAiProviderFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal memuat status mesin AI dari Apps Script.',
      });
    } finally {
      setIsLoadingAiSettings(false);
    }
  }, [appsScriptUrl]);

  useEffect(() => {
    if (isUnlocked && activeTab === 'mesin_ai' && appsScriptUrl.trim()) {
      void loadAiProviderSettings();
    }
  }, [isUnlocked, activeTab, appsScriptUrl, loadAiProviderSettings]);

  const loadNotificationSettings = useCallback(async () => {
    if (!appsScriptUrl.trim()) return;
    setIsLoadingNotifSettings(true);
    try {
      const cfg = await fetchNotificationSettings(appsScriptUrl);
      setNotificationSettings(cfg);
    } catch (err: unknown) {
      setTgNotifFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal memuat status notifikasi Telegram dari Apps Script.',
      });
    } finally {
      setIsLoadingNotifSettings(false);
    }
  }, [appsScriptUrl]);

  useEffect(() => {
    if (isUnlocked && activeTab === 'notifikasi' && appsScriptUrl.trim()) {
      void loadNotificationSettings();
    }
  }, [isUnlocked, activeTab, appsScriptUrl, loadNotificationSettings]);

  const handleToggleTelegramNotif = async (nextEnabled: boolean) => {
    if (!appsScriptUrl.trim() || isSavingNotifSettings) return;
    setTgNotifFeedback(null);
    setIsSavingNotifSettings(true);
    try {
      const updated = await updateNotificationSettings(
        { telegramWebNotifEnabled: nextEnabled },
        appsScriptUrl,
      );
      setNotificationSettings(updated);
      setTgNotifFeedback({
        tone: updated.telegramWebNotifEnabled ? 'success' : 'warning',
        text: updated.telegramWebNotifEnabled
          ? 'Notifikasi ke Bot Telegram saat Web App mengubah data diaktifkan.'
          : 'Notifikasi ke Bot Telegram saat Web App mengubah data dinonaktifkan.',
      });
    } catch (err: unknown) {
      setTgNotifFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan pengaturan notifikasi Telegram.',
      });
    } finally {
      setIsSavingNotifSettings(false);
    }
  };

  const loadTelegramSettings = useCallback(async () => {
    if (!appsScriptUrl.trim()) return;
    setIsLoadingTelegramSettings(true);
    try {
      const cfg = await fetchTelegramSettings(appsScriptUrl);
      setTelegramSettings(cfg);
      if (cfg.supported) {
        setTelegramChatIdsInput(cfg.telegramAllowedChatIds || '');
      }
    } catch (err: unknown) {
      setTelegramFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal memuat pengaturan Bot Telegram dari Apps Script.',
      });
    } finally {
      setIsLoadingTelegramSettings(false);
    }
  }, [appsScriptUrl]);

  useEffect(() => {
    if (isUnlocked && activeTab === 'telegram' && appsScriptUrl.trim()) {
      void loadTelegramSettings();
    }
  }, [isUnlocked, activeTab, appsScriptUrl, loadTelegramSettings]);

  const handleSaveGeminiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appsScriptUrl.trim() || isSavingAiKey) return;
    const trimmed = geminiKeyInput.trim();
    if (trimmed.length < 10) {
      setAiKeyFeedback({
        tone: 'error',
        text: 'Masukkan GEMINI_API_KEY yang valid (minimal 10 karakter).',
      });
      return;
    }
    setAiKeyFeedback(null);
    setIsSavingAiKey('gemini');
    try {
      const updated = await updateAiApiKeys(
        { geminiApiKey: trimmed },
        appsScriptUrl,
      );
      setAiProviderSettings(updated);
      setGeminiKeyInput('');
      setShowGeminiKeyInput(false);
      setAiKeyFeedback({
        tone: 'success',
        text: `GEMINI_API_KEY berhasil disimpan (${updated.geminiKeyHint || 'terpasang'}). Langsung aktif di Web App & Bot Telegram.`,
      });
    } catch (err: unknown) {
      setAiKeyFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan GEMINI_API_KEY.',
      });
    } finally {
      setIsSavingAiKey(null);
    }
  };

  const handleClearGeminiKey = async () => {
    if (!appsScriptUrl.trim() || isSavingAiKey) return;
    setAiKeyFeedback(null);
    setIsSavingAiKey('gemini');
    try {
      const updated = await updateAiApiKeys(
        { clearGeminiKey: true },
        appsScriptUrl,
      );
      setAiProviderSettings(updated);
      setGeminiKeyInput('');
      setAiKeyFeedback({
        tone: 'warning',
        text: 'GEMINI_API_KEY telah dihapus dari Script Properties.',
      });
    } catch (err: unknown) {
      setAiKeyFeedback({
        tone: 'error',
        text:
          err instanceof Error ? err.message : 'Gagal menghapus GEMINI_API_KEY.',
      });
    } finally {
      setIsSavingAiKey(null);
    }
  };

  const handleSaveGroqKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appsScriptUrl.trim() || isSavingAiKey) return;
    const trimmed = groqKeyInput.trim();
    if (trimmed.length < 10) {
      setAiKeyFeedback({
        tone: 'error',
        text: 'Masukkan GROQ_API_KEY yang valid (minimal 10 karakter).',
      });
      return;
    }
    setAiKeyFeedback(null);
    setIsSavingAiKey('groq');
    try {
      const updated = await updateAiApiKeys(
        { groqApiKey: trimmed },
        appsScriptUrl,
      );
      setAiProviderSettings(updated);
      setGroqKeyInput('');
      setShowGroqKeyInput(false);
      setAiKeyFeedback({
        tone: 'success',
        text: `GROQ_API_KEY berhasil disimpan (${updated.groqKeyCount} key terpasang). Langsung aktif di Web App & Bot Telegram.`,
      });
    } catch (err: unknown) {
      setAiKeyFeedback({
        tone: 'error',
        text:
          err instanceof Error ? err.message : 'Gagal menyimpan GROQ_API_KEY.',
      });
    } finally {
      setIsSavingAiKey(null);
    }
  };

  const handleClearGroqKey = async () => {
    if (!appsScriptUrl.trim() || isSavingAiKey) return;
    setAiKeyFeedback(null);
    setIsSavingAiKey('groq');
    try {
      const updated = await updateAiApiKeys(
        { clearGroqKey: true },
        appsScriptUrl,
      );
      setAiProviderSettings(updated);
      setGroqKeyInput('');
      setAiKeyFeedback({
        tone: 'warning',
        text: 'GROQ_API_KEY telah dihapus dari Script Properties.',
      });
    } catch (err: unknown) {
      setAiKeyFeedback({
        tone: 'error',
        text:
          err instanceof Error ? err.message : 'Gagal menghapus GROQ_API_KEY.',
      });
    } finally {
      setIsSavingAiKey(null);
    }
  };

  const handleSaveTelegramToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appsScriptUrl.trim() || isSavingTelegram) return;
    const trimmed = telegramTokenInput.trim();
    if (!trimmed) {
      setTelegramFeedback({
        tone: 'error',
        text: 'Masukkan Token Bot Telegram dari @BotFather terlebih dahulu.',
      });
      return;
    }
    setTelegramFeedback(null);
    setIsSavingTelegram('token');
    try {
      const updated = await updateTelegramSettings(
        { telegramBotToken: trimmed },
        appsScriptUrl,
      );
      setTelegramSettings(updated);
      setTelegramTokenInput('');
      setShowTelegramTokenInput(false);
      setTelegramFeedback({
        tone: 'success',
        text: updated.botUsername
          ? `Token Bot Telegram terverifikasi & disimpan (${updated.botUsername}).`
          : 'Token Bot Telegram berhasil diverifikasi & disimpan.',
      });
    } catch (err: unknown) {
      setTelegramFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan Token Bot Telegram.',
      });
    } finally {
      setIsSavingTelegram(null);
    }
  };

  const handleClearTelegramToken = async () => {
    if (!appsScriptUrl.trim() || isSavingTelegram) return;
    setTelegramFeedback(null);
    setIsSavingTelegram('token');
    try {
      const updated = await updateTelegramSettings(
        { clearTelegramBotToken: true },
        appsScriptUrl,
      );
      setTelegramSettings(updated);
      setTelegramTokenInput('');
      setTelegramFeedback({
        tone: 'warning',
        text: 'Token Bot Telegram telah dihapus dari Script Properties.',
      });
    } catch (err: unknown) {
      setTelegramFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menghapus Token Bot Telegram.',
      });
    } finally {
      setIsSavingTelegram(null);
    }
  };

  const handleSaveTelegramChatIds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appsScriptUrl.trim() || isSavingTelegram) return;
    setTelegramFeedback(null);
    setIsSavingTelegram('chatIds');
    try {
      const updated = await updateTelegramSettings(
        { telegramAllowedChatIds: telegramChatIdsInput },
        appsScriptUrl,
      );
      setTelegramSettings(updated);
      setTelegramChatIdsInput(updated.telegramAllowedChatIds);
      setTelegramFeedback({
        tone: updated.telegramChatCount > 0 ? 'success' : 'warning',
        text:
          updated.telegramChatCount > 0
            ? `Chat ID Telegram berhasil disimpan (${updated.telegramChatCount} chat diizinkan).`
            : 'Daftar Chat ID Telegram dikosongkan.',
      });
    } catch (err: unknown) {
      setTelegramFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan Chat ID Telegram.',
      });
    } finally {
      setIsSavingTelegram(null);
    }
  };

  const handleToggleAiProvider = async (
    provider: 'gemini' | 'groq',
    nextEnabled: boolean,
  ) => {
    if (!appsScriptUrl.trim() || isSavingAiSettings) return;
    const current = aiProviderSettings || {
      supported: true,
      geminiEnabled: true,
      groqEnabled: true,
      geminiConfigured: false,
      groqConfigured: false,
      geminiKeyCount: 0,
      groqKeyCount: 0,
    };

    const nextGemini =
      provider === 'gemini' ? nextEnabled : current.geminiEnabled;
    const nextGroq = provider === 'groq' ? nextEnabled : current.groqEnabled;

    setAiProviderFeedback(null);
    setIsSavingAiSettings(true);
    try {
      const updated = await updateAiProviderSettings(
        { geminiEnabled: nextGemini, groqEnabled: nextGroq },
        appsScriptUrl,
      );
      setAiProviderSettings(updated);

      if (!updated.geminiEnabled && !updated.groqEnabled) {
        setAiProviderFeedback({
          tone: 'warning',
          text: 'Gemini AI dan Groq AI keduanya OFF. Aktifkan minimal salah satu agar parsing teks otomatis tetap berjalan.',
        });
      } else if (!updated.geminiEnabled && updated.groqEnabled) {
        setAiProviderFeedback({
          tone: 'success',
          text: 'Mode khusus Groq AI aktif (Gemini OFF). Berlaku di Web App maupun Bot Telegram.',
        });
      } else if (updated.geminiEnabled && !updated.groqEnabled) {
        setAiProviderFeedback({
          tone: 'success',
          text: 'Mode khusus Gemini AI aktif (Groq OFF). Berlaku di Web App maupun Bot Telegram.',
        });
      } else {
        setAiProviderFeedback({
          tone: 'success',
          text: 'Gemini AI dan Groq AI keduanya aktif (Gemini utama, Groq cadangan otomatis).',
        });
      }
      await onSpreadsheetReconfigured?.();
    } catch (err: unknown) {
      setAiProviderFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan pengaturan mesin AI.',
      });
    } finally {
      setIsSavingAiSettings(false);
    }
  };

  const updateAppearanceField = <K extends keyof AppearanceSettings>(
    key: K,
    value: AppearanceSettings[K],
  ) => {
    onChangeAppearance({ ...settings, [key]: value });
  };

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError(null);

    if (lockStatus?.requiresSetup) {
      const trimmed = setupPassword.trim();
      if (trimmed.length < 4) {
        setUnlockError('Sandi pengaturan minimal 4 karakter.');
        return;
      }
      if (trimmed !== setupConfirmPassword.trim()) {
        setUnlockError('Konfirmasi sandi tidak cocok.');
        return;
      }
      setIsSubmittingUnlock(true);
      try {
        const res = await saveSettingsPassword(
          { mode: 'custom', newPassword: trimmed },
          appsScriptUrl,
        );
        setSetupPassword('');
        setSetupConfirmPassword('');
        await refreshLockStatus();
        onSettingsPasswordSaved(
          res.syncedToServer
            ? 'Sandi pengaturan berhasil dibuat dan disimpan.'
            : 'Sandi pengaturan berhasil dibuat.',
        );
        onUnlock();
      } catch (err: unknown) {
        setUnlockError(
          err instanceof Error
            ? err.message
            : 'Gagal membuat sandi pengaturan.',
        );
      } finally {
        setIsSubmittingUnlock(false);
      }
      return;
    }

    if (!unlockPassword.trim()) {
      setUnlockError('Masukkan sandi pengaturan terlebih dahulu.');
      return;
    }

    setIsSubmittingUnlock(true);
    try {
      await verifySettingsEntryPassword(unlockPassword, appsScriptUrl);
      setUnlockPassword('');
      setShowUnlockPassword(false);
      onUnlock();
    } catch (err: unknown) {
      setUnlockError(
        err instanceof Error
          ? err.message
          : 'Sandi pengaturan tidak sesuai.',
      );
    } finally {
      setIsSubmittingUnlock(false);
    }
  };

  const handleSaveCustomSettingsPass = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsPassFeedback(null);

    const needsCurrent = !lockStatus?.requiresSetup;
    if (needsCurrent && !currSettingsPass.trim()) {
      setSettingsPassFeedback({
        tone: 'error',
        text: 'Masukkan sandi pengaturan saat ini terlebih dahulu.',
      });
      return;
    }

    const trimmedNew = newSettingsPass.trim();
    if (trimmedNew.length < 4) {
      setSettingsPassFeedback({
        tone: 'error',
        text: 'Sandi pengaturan baru minimal 4 karakter.',
      });
      return;
    }
    if (trimmedNew !== confirmSettingsPass.trim()) {
      setSettingsPassFeedback({
        tone: 'error',
        text: 'Konfirmasi sandi pengaturan baru tidak cocok.',
      });
      return;
    }

    setIsSavingSettingsPass(true);
    try {
      const res = await saveSettingsPassword(
        {
          mode: 'custom',
          currentPassword: currSettingsPass,
          newPassword: trimmedNew,
        },
        appsScriptUrl,
      );
      setCurrSettingsPass('');
      setNewSettingsPass('');
      setConfirmSettingsPass('');
      setShowSettingsPassForm(false);
      await refreshLockStatus();
      const msg = res.syncedToServer
        ? 'Sandi khusus pengaturan berhasil disimpan ke Apps Script.'
        : 'Sandi khusus pengaturan disimpan di perangkat ini. Perbarui kode Apps Script di tab Sheet agar ikut tersinkron lintas perangkat.';
      setSettingsPassFeedback({ tone: 'success', text: msg });
      onSettingsPasswordSaved('Sandi masuk Pengaturan berhasil diperbarui.');
    } catch (err: unknown) {
      setSettingsPassFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan sandi pengaturan.',
      });
    } finally {
      setIsSavingSettingsPass(false);
    }
  };

  const handleFollowDashboardPass = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsPassFeedback(null);

    if (!followDashConfirmPass.trim()) {
      setSettingsPassFeedback({
        tone: 'error',
        text: 'Masukkan sandi pengaturan saat ini untuk konfirmasi.',
      });
      return;
    }

    setIsSavingSettingsPass(true);
    try {
      await saveSettingsPassword(
        {
          mode: 'followDashboard',
          currentPassword: followDashConfirmPass,
        },
        appsScriptUrl,
      );
      setFollowDashConfirmPass('');
      setShowFollowDashForm(false);
      await refreshLockStatus();
      setSettingsPassFeedback({
        tone: 'success',
        text: 'Sandi Pengaturan kini mengikuti sandi masuk dashboard.',
      });
      onSettingsPasswordSaved(
        'Sandi Pengaturan dikembalikan mengikuti sandi dashboard.',
      );
    } catch (err: unknown) {
      setSettingsPassFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal mengubah mode sandi pengaturan.',
      });
    } finally {
      setIsSavingSettingsPass(false);
    }
  };

  const handleApplySessionDuration = async (rawMinutes: number) => {
    const minutes = clampSessionDurationMinutes(rawMinutes);
    setCustomMinutesInput(String(minutes));
    setSessionFeedback(null);
    setIsSavingSession(true);

    onChangeAppearance({ ...settings, sessionDurationMinutes: minutes });

    try {
      const res = await updateSessionDurationInAppsScript(
        minutes,
        appsScriptUrl,
      );
      onSessionDurationUpdated(minutes, res.expiresAt);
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

  const handleSaveDashboardPassword = async (e: React.FormEvent) => {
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
      setShowPasswordForm(false);
      setPasswordSuccess('Sandi masuk dashboard berhasil diperbarui.');
      onPasswordChanged(expiresAt);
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
        text: 'Fitur login dashboard dinonaktifkan. Tab Pengaturan tetap terlindungi sandi.',
      });
      onAuthModeChanged(res.loginEnabled, res.expiresAt);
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
      await refreshLockStatus();
      setAuthModeFeedback({
        tone: 'success',
        text: 'Fitur login diaktifkan kembali. Akses dashboard kini dilindungi sandi.',
      });
      onAuthModeChanged(res.loginEnabled, res.expiresAt);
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

  const handleSendAiAppearancePrompt = async (overridePrompt?: string) => {
    const promptText = (
      overridePrompt !== undefined ? overridePrompt : aiChatInput
    ).trim();
    if (!promptText || isApplyingAiTheme) return;

    const userMsg: CustomizeAppearanceChatItem = {
      role: 'user',
      text: promptText,
    };
    const nextHistory = [...aiChatMessages, userMsg];
    setAiChatMessages(nextHistory);
    if (overridePrompt === undefined) {
      setAiChatInput('');
    }
    setAiChatError(null);
    setIsApplyingAiTheme(true);

    try {
      const result = await customizeAppearanceWithAI<
        Record<string, unknown>,
        AppearancePatch
      >({
        prompt: promptText,
        currentSettings: settings as unknown as Record<string, unknown>,
        history: nextHistory.slice(-5),
        appsScriptUrl,
      });

      const updated = applyAppearancePatch(
        settings,
        result.patch,
        result.resetToDefault,
      );
      onChangeAppearance(updated);
      setAiChatMessages((prev) => [
        ...prev,
        {
          role: 'model',
          text: result.reply,
        },
      ]);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal memproses permintaan tampilan melalui AI.';
      setAiChatError(msg);
      setAiChatMessages((prev) => [
        ...prev,
        {
          role: 'model',
          text: `Maaf, permintaan belum bisa diterapkan: ${msg}`,
        },
      ]);
    } finally {
      setIsApplyingAiTheme(false);
    }
  };

  const handleDisableSettingsLockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsLockModeFeedback(null);

    if (!disableSettingsLockPass.trim()) {
      setSettingsLockModeFeedback({
        tone: 'error',
        text: 'Masukkan sandi pengaturan saat ini untuk menonaktifkan kunci.',
      });
      return;
    }

    setIsSavingSettingsLockMode(true);
    try {
      const res = await updateSettingsLockModeInAppsScript(
        {
          enabled: false,
          currentPassword: disableSettingsLockPass,
        },
        appsScriptUrl,
      );
      setDisableSettingsLockPass('');
      setShowDisableSettingsLockPwd(false);
      setShowDisableSettingsLockForm(false);
      setShowSettingsPassForm(false);
      setShowFollowDashForm(false);
      await refreshLockStatus();
      onSettingsLockModeChanged?.(res.settingsLockEnabled);
      setSettingsLockModeFeedback({
        tone: 'success',
        text: 'Kunci sandi tab Pengaturan dinonaktifkan. Pengaturan dapat dibuka langsung tanpa sandi.',
      });
      onSettingsPasswordSaved('Kunci sandi Pengaturan dinonaktifkan.');
    } catch (err: unknown) {
      setSettingsLockModeFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menonaktifkan kunci sandi Pengaturan.',
      });
    } finally {
      setIsSavingSettingsLockMode(false);
    }
  };

  const handleEnableSettingsLock = async (withNewPassword = false) => {
    setSettingsLockModeFeedback(null);

    if (withNewPassword) {
      const trimmed = enableSettingsLockNewPass.trim();
      if (trimmed.length < 4) {
        setSettingsLockModeFeedback({
          tone: 'error',
          text: 'Sandi pengaturan baru minimal 4 karakter.',
        });
        return;
      }
      if (trimmed !== enableSettingsLockConfirmPass.trim()) {
        setSettingsLockModeFeedback({
          tone: 'error',
          text: 'Konfirmasi sandi pengaturan tidak cocok.',
        });
        return;
      }
    }

    setIsSavingSettingsLockMode(true);
    try {
      const res = await updateSettingsLockModeInAppsScript(
        {
          enabled: true,
          newPassword: withNewPassword
            ? enableSettingsLockNewPass.trim()
            : undefined,
        },
        appsScriptUrl,
      );
      setShowEnableSettingsLockSetupForm(false);
      setEnableSettingsLockNewPass('');
      setEnableSettingsLockConfirmPass('');
      await refreshLockStatus();
      onSettingsLockModeChanged?.(res.settingsLockEnabled);
      setSettingsLockModeFeedback({
        tone: 'success',
        text: 'Kunci sandi tab Pengaturan berhasil diaktifkan kembali.',
      });
      onSettingsPasswordSaved('Kunci sandi Pengaturan diaktifkan kembali.');
    } catch (err: unknown) {
      if (err instanceof SettingsLockSetupPasswordRequiredError) {
        setShowEnableSettingsLockSetupForm(true);
      }
      setSettingsLockModeFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal mengaktifkan kunci sandi Pengaturan.',
      });
    } finally {
      setIsSavingSettingsLockMode(false);
    }
  };

  const handleSaveSpreadsheetTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = spreadsheetIdInput.trim();
    if (!trimmed) {
      setSpreadsheetFeedback({
        tone: 'error',
        text: 'Masukkan ID atau link Google Spreadsheet baru terlebih dahulu.',
      });
      return;
    }

    setSpreadsheetFeedback(null);
    setIsSavingSpreadsheet(true);
    try {
      const res = await setSpreadsheetConfigInAppsScript(
        appsScriptUrl,
        trimmed,
      );
      setSpreadsheetIdInput('');
      const createdNote =
        res.createdSheets.length > 0
          ? ` Sheet otomatis dibuat: ${res.createdSheets.join(', ')}.`
          : ' Semua sheet yang dibutuhkan sudah tersedia.';
      setSpreadsheetFeedback({
        tone: 'success',
        text: `Berhasil terhubung ke "${res.spreadsheetTitle}".${createdNote}`,
      });
      await onSpreadsheetReconfigured?.();
    } catch (err: unknown) {
      setSpreadsheetFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menghubungkan Google Spreadsheet.',
      });
    } finally {
      setIsSavingSpreadsheet(false);
    }
  };

  const handleInitializeSheets = async () => {
    setSpreadsheetFeedback(null);
    setIsInitializingSheets(true);
    try {
      const res = await initializeSheetsInAppsScript(appsScriptUrl);
      const createdNote =
        res.createdSheets.length > 0
          ? `Sheet & kolom baru dibuat: ${res.createdSheets.join(', ')}.`
          : 'Semua sheet (KATEGORI, input PENGELUARAN, input PEMASUKAN, LogData) dan kolomnya sudah lengkap.';
      setSpreadsheetFeedback({
        tone: 'success',
        text: createdNote,
      });
      await onSpreadsheetReconfigured?.();
    } catch (err: unknown) {
      setSpreadsheetFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal memeriksa atau membuat sheet otomatis.',
      });
    } finally {
      setIsInitializingSheets(false);
    }
  };

  const categoriesRules = bootstrap?.categories.rules || [];
  const filteredCategoryRules = useMemo(() => {
    const q = categorySearch.trim().toLowerCase();
    if (!q) return categoriesRules;
    return categoriesRules.filter(
      (rule) =>
        rule.name.toLowerCase().includes(q) ||
        (rule.guide || '').toLowerCase().includes(q),
    );
  }, [categoriesRules, categorySearch]);

  const aiInputRules = bootstrap?.aiRules?.rules || [];
  const filteredAiInputRules = useMemo(() => {
    const q = aiRuleSearch.trim().toLowerCase();
    if (!q) return aiInputRules;
    return aiInputRules.filter(
      (rule) =>
        rule.title.toLowerCase().includes(q) ||
        rule.instruction.toLowerCase().includes(q),
    );
  }, [aiInputRules, aiRuleSearch]);

  const handleToggleRuleItem = async (rule: AiInputRule, next: boolean) => {
    const key = `${rule.rowIndex ?? 'x'}-${rule.title}`;
    if (togglingAiRuleKey) return;
    setTogglingAiRuleKey(key);
    setAiRuleFeedback(null);
    try {
      await onToggleAiRule(rule, next);
    } catch (err: unknown) {
      setAiRuleFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal mengubah status aturan AI.',
      });
    } finally {
      setTogglingAiRuleKey(null);
    }
  };

  const handleConfirmDeleteAiRule = async () => {
    if (!deleteAiRuleTarget || isProcessingAiRuleModal) return;
    setIsProcessingAiRuleModal(true);
    setAiRuleFeedback(null);
    try {
      await onDeleteAiRule(deleteAiRuleTarget);
      setDeleteAiRuleTarget(null);
    } catch (err: unknown) {
      setAiRuleFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menghapus aturan AI.',
      });
      setDeleteAiRuleTarget(null);
    } finally {
      setIsProcessingAiRuleModal(false);
    }
  };

  const handleConfirmResetAiRules = async () => {
    if (!confirmResetAiRules || isProcessingAiRuleModal) return;
    setIsProcessingAiRuleModal(true);
    setAiRuleFeedback(null);
    try {
      await onResetAiRules();
      setConfirmResetAiRules(false);
    } catch (err: unknown) {
      setAiRuleFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal mengembalikan aturan AI bawaan.',
      });
      setConfirmResetAiRules(false);
    } finally {
      setIsProcessingAiRuleModal(false);
    }
  };

  const logEntries = bootstrap?.logEntries || [];
  const filteredLogs = useMemo(() => {
    if (logFilter === 'all') return logEntries;
    return logEntries.filter((entry) => {
      const a = entry.action.toLowerCase();
      if (logFilter === 'tambah')
        return a.includes('tambah') && !a.includes('kategori');
      if (logFilter === 'edit')
        return a.includes('edit') && !a.includes('kategori');
      if (logFilter === 'hapus') return a.includes('hapus');
      if (logFilter === 'pulihkan') return a.includes('pulihkan');
      if (logFilter === 'kategori') return a.includes('kategori');
      if (logFilter === 'pengaturan') {
        return (
          a.includes('sesi') ||
          a.includes('sandi') ||
          a.includes('login') ||
          entry.sheetTarget.toLowerCase().includes('sistem')
        );
      }
      return true;
    });
  }, [logEntries, logFilter]);

  const visibleLogs = showAllLogs ? filteredLogs : filteredLogs.slice(0, 12);

  const handleConfirmRestore = async () => {
    if (!restoreTarget || isRestoring) return;
    setIsRestoring(true);
    setRestoreError(null);
    try {
      await onRestoreLog(restoreTarget);
      setRestoreTarget(null);
    } catch (err: unknown) {
      setRestoreError(
        err instanceof Error
          ? err.message
          : 'Gagal memulihkan data dari log.',
      );
    } finally {
      setIsRestoring(false);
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

  // ==================== LOCKED GATE ====================
  if (!isUnlocked) {
    const isInitialSetup = Boolean(lockStatus?.requiresSetup);

    const lockedCard = (
      <div className="py-4 sm:py-10 flex items-center justify-center">
        <div
          className={`w-full max-w-md border rounded-2xl p-5 sm:p-7 space-y-5 shadow-xs ${cardClass}`}
        >
          <div className="flex items-start gap-3.5">
            <div
              className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${accent.softBadgeClass}`}
            >
              <Lock className={`w-5 h-5 ${accent.textClass}`} />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                {isInitialSetup
                  ? 'Buat Sandi Pengaturan'
                  : 'Pengaturan Terkunci'}
              </h2>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                {isInitialSetup
                  ? 'Atur sandi terlebih dahulu untuk melindungi kategori, tampilan, keamanan, dan koneksi Google Sheets.'
                  : 'Masukkan sandi untuk membuka pengaturan kategori, tampilan, keamanan, dan integrasi Google Sheets.'}
              </p>
            </div>
          </div>

          {isCheckingLock ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Memeriksa status keamanan pengaturan...</span>
            </div>
          ) : (
            <form
              onSubmit={(e) => void handleUnlockSubmit(e)}
              className="space-y-4"
            >
              {isInitialSetup ? (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="settings-setup-pass"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Sandi Pengaturan Baru
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="settings-setup-pass"
                        type={showUnlockPassword ? 'text' : 'password'}
                        value={setupPassword}
                        onChange={(e) => {
                          setSetupPassword(e.target.value);
                          if (unlockError) setUnlockError(null);
                        }}
                        autoComplete="new-password"
                        autoFocus
                        placeholder="Minimal 4 karakter..."
                        className={`w-full rounded-xl border border-slate-300 bg-white pl-10 pr-12 py-2.5 min-h-[46px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 ${accent.ringFocusClass} focus:outline-none`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowUnlockPassword((v) => !v)}
                        aria-label={
                          showUnlockPassword
                            ? 'Sembunyikan sandi'
                            : 'Tampilkan sandi'
                        }
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg transition-colors"
                      >
                        {showUnlockPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="settings-setup-confirm"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Ulangi Sandi Pengaturan
                    </label>
                    <input
                      id="settings-setup-confirm"
                      type={showUnlockPassword ? 'text' : 'password'}
                      value={setupConfirmPassword}
                      onChange={(e) => {
                        setSetupConfirmPassword(e.target.value);
                        if (unlockError) setUnlockError(null);
                      }}
                      autoComplete="new-password"
                      placeholder="Masukkan ulang sandi baru..."
                      className={`w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[46px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 ${accent.ringFocusClass} focus:outline-none`}
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="settings-unlock-pass"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Sandi Pengaturan
                    </label>
                    <span className="text-[11px] text-slate-500">
                      {lockStatus?.hasCustomSettingsPassword
                        ? 'Sandi khusus aktif'
                        : 'Sesuai sandi dashboard'}
                    </span>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="settings-unlock-pass"
                      type={showUnlockPassword ? 'text' : 'password'}
                      value={unlockPassword}
                      onChange={(e) => {
                        setUnlockPassword(e.target.value);
                        if (unlockError) setUnlockError(null);
                      }}
                      autoComplete="current-password"
                      autoFocus
                      placeholder="Masukkan sandi..."
                      className={`w-full rounded-xl border border-slate-300 bg-white pl-10 pr-12 py-2.5 min-h-[46px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 ${accent.ringFocusClass} focus:outline-none`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowUnlockPassword((v) => !v)}
                      aria-label={
                        showUnlockPassword
                          ? 'Sembunyikan sandi'
                          : 'Tampilkan sandi'
                      }
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg transition-colors"
                    >
                      {showUnlockPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              {unlockError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 leading-relaxed"
                >
                  {unlockError}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmittingUnlock}
                className={`w-full inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[46px] text-sm font-semibold rounded-xl transition-colors disabled:opacity-60 ${accent.primaryBtnClass}`}
              >
                {isSubmittingUnlock ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Unlock className="w-4 h-4" />
                )}
                <span>
                  {isSubmittingUnlock
                    ? 'Memverifikasi...'
                    : isInitialSetup
                      ? 'Simpan & Buka Pengaturan'
                      : 'Buka Pengaturan'}
                </span>
              </button>
            </form>
          )}
        </div>
      </div>
    );

    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={TRANSITION_VIEW}
      >
        {lockedCard}
      </motion.div>
    );
  }

  // ==================== UNLOCKED WORKSPACE ====================
  const subTabs: {
    id: SettingsSubTab;
    label: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'kategori',
      label: 'Kategori',
      icon: <Tag className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'aturan_ai',
      label: 'Aturan AI',
      icon: <Bot className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'mesin_ai',
      label: 'Mesin AI',
      icon: <Cpu className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'telegram',
      label: 'Telegram',
      icon: <Send className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'tampilan',
      label: 'Tampilan',
      icon: <Palette className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'notifikasi',
      label: 'Notifikasi',
      icon: <Bell className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'keamanan',
      label: 'Keamanan',
      icon: <ShieldCheck className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'sheet',
      label: 'Sheet',
      icon: <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'log',
      label: 'Log',
      icon: <History className="w-3.5 h-3.5 shrink-0" />,
    },
  ];

  const tabPanels = (
    <>
      {/* ==================== TAB 1: KATEGORI & ACUAN AI ==================== */}
      {activeTab === 'kategori' && (
        <section className={`border rounded-2xl p-4 sm:p-6 space-y-4 ${cardClass}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-slate-900">
                Daftar Kategori &amp; Acuan Gemini AI ({categoriesRules.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Kolom A digunakan untuk pilihan input dan filter; Kolom B menjadi
                acuan Gemini AI saat membaca catatan teks bebas.
              </p>
            </div>
            <button
              type="button"
              onClick={onAddCategory}
              disabled={!bootstrap}
              className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${accent.primaryBtnClass}`}
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Tambah Kategori</span>
            </button>
          </div>

          {categoriesRules.length > 6 && (
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={categorySearch}
                onChange={(e) => setCategorySearch(e.target.value)}
                placeholder="Cari nama kategori atau kata kunci AI..."
                className={`w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 py-2.5 min-h-[42px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 ${accent.ringFocusClass} focus:outline-none`}
              />
            </div>
          )}

          {!bootstrap ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Memuat daftar kategori dari Google Sheets...
            </div>
          ) : categoriesRules.length === 0 ? (
            <div className="border border-dashed border-slate-200 rounded-xl px-4 py-8 text-center space-y-3">
              <p className="text-sm text-slate-500">
                Kolom A dan B pada sheet kategori belum memiliki data.
              </p>
              <button
                type="button"
                onClick={onAddCategory}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-[#1E3A8A] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-xl transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Tambah Kategori Pertama</span>
              </button>
            </div>
          ) : filteredCategoryRules.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              Tidak ada kategori yang cocok dengan "{categorySearch}".
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {filteredCategoryRules.map((rule, idx) => (
                <div
                  key={`${rule.rowIndex ?? idx}-${rule.name}`}
                  className="py-3.5 space-y-2 sm:grid sm:grid-cols-12 sm:items-center sm:gap-4 sm:space-y-0"
                >
                  <div className="sm:col-span-4 flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => onEditCategory(rule)}
                      title={`Ganti icon atau edit ${rule.name}`}
                      aria-label={`Ganti icon kategori ${rule.name}`}
                      className="rounded-xl transition-transform hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] shrink-0"
                    >
                      <CategoryIconBadge category={rule.name} size="md" />
                    </button>
                    <div className="min-w-0 flex items-baseline gap-2">
                      <span className="font-mono text-xs text-slate-400 shrink-0 tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="text-sm font-semibold text-slate-900 break-words">
                        {rule.name}
                      </span>
                    </div>
                  </div>
                  <div className="sm:col-span-6 text-xs sm:text-sm text-slate-600 leading-relaxed pl-10 sm:pl-0 break-words">
                    {rule.guide || 'Belum ada keterangan acuan di Kolom B.'}
                  </div>
                  <div className="sm:col-span-2 flex justify-end pl-10 sm:pl-0">
                    <button
                      type="button"
                      onClick={() => onEditCategory(rule)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 hover:bg-blue-50 hover:text-[#1E3A8A] hover:border-blue-200 rounded-xl transition-colors whitespace-nowrap"
                    >
                      <Pencil className="w-3.5 h-3.5 shrink-0" />
                      <span>Edit</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ==================== TAB 1B: ATURAN INPUT AI ==================== */}
      {activeTab === 'aturan_ai' && (
        <section className={`border rounded-2xl p-4 sm:p-6 space-y-4 ${cardClass}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-slate-900">
                Daftar Aturan Input AI ({aiInputRules.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Atur cara AI memecah transaksi, menghitung perkalian, atau
                memilih kategori. Tersimpan di sheet{' '}
                <span className="font-mono font-medium text-slate-700">
                  {bootstrap?.aiRuleTabTitle || 'ATURAN_AI'}
                </span>{' '}
                dan otomatis berlaku di semua HP serta Bot Telegram.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmResetAiRules(true)}
                disabled={!bootstrap || bootstrap.aiRulesSupported === false}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[44px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-xl transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Reset Bawaan</span>
              </button>
              <button
                type="button"
                onClick={onAddAiRule}
                disabled={!bootstrap || bootstrap.aiRulesSupported === false}
                className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold rounded-xl transition-colors whitespace-nowrap disabled:opacity-50 ${accent.primaryBtnClass}`}
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Tambah Aturan</span>
              </button>
            </div>
          </div>

          {bootstrap && bootstrap.aiRulesSupported === false && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900 space-y-2">
              <p className="leading-relaxed">
                Apps Script yang terpasang belum mendukung penyimpanan sheet{' '}
                <span className="font-mono font-semibold">ATURAN_AI</span>.
                Salin kode terbaru lalu klik{' '}
                <strong>Deploy New Version</strong> agar aturan AI bisa
                diedit dan tersinkron ke semua HP serta Bot Telegram.
              </p>
              <button
                type="button"
                onClick={onOpenWriteSetup}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-900 text-white text-xs font-semibold hover:bg-amber-800 transition-colors"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Buka Setup Apps Script</span>
              </button>
            </div>
          )}

          {aiRuleFeedback && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
            >
              {aiRuleFeedback.text}
            </div>
          )}

          {aiInputRules.length > 6 && (
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={aiRuleSearch}
                onChange={(e) => setAiRuleSearch(e.target.value)}
                placeholder="Cari judul atau isi aturan AI..."
                className={`w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 py-2.5 min-h-[42px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 ${accent.ringFocusClass} focus:outline-none`}
              />
            </div>
          )}

          {!bootstrap ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Memuat daftar aturan AI dari Google Sheets...
            </div>
          ) : aiInputRules.length === 0 ? (
            <div className="border border-dashed border-slate-200 rounded-xl px-4 py-8 text-center space-y-3">
              <p className="text-sm text-slate-500">
                Belum ada aturan AI kustom yang tersimpan.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={onAddAiRule}
                  disabled={bootstrap.aiRulesSupported === false}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-[#1E3A8A] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-xl transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Tambah Aturan Baru</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetAiRules(true)}
                  disabled={bootstrap.aiRulesSupported === false}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-200 hover:bg-slate-200 rounded-xl transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>Muat Aturan Bawaan</span>
                </button>
              </div>
            </div>
          ) : filteredAiInputRules.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              Tidak ada aturan yang cocok dengan "{aiRuleSearch}".
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {filteredAiInputRules.map((rule, idx) => {
                const ruleKey = `${rule.rowIndex ?? idx}-${rule.title}`;
                const isToggling = togglingAiRuleKey === ruleKey;
                return (
                  <div
                    key={ruleKey}
                    className="py-3.5 space-y-2.5 sm:grid sm:grid-cols-12 sm:items-center sm:gap-4 sm:space-y-0"
                  >
                    <div className="sm:col-span-4 space-y-1 min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-xs text-slate-400 shrink-0 tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span
                          className={`text-sm font-semibold break-words ${
                            rule.enabled ? 'text-slate-900' : 'text-slate-400'
                          }`}
                        >
                          {rule.title}
                        </span>
                      </div>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                          rule.enabled
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {rule.enabled ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </div>

                    <div
                      className={`sm:col-span-5 text-xs sm:text-sm leading-relaxed break-words ${
                        rule.enabled ? 'text-slate-600' : 'text-slate-400'
                      }`}
                    >
                      {rule.instruction || 'Belum ada isi instruksi.'}
                    </div>

                    <div className="sm:col-span-3 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={rule.enabled}
                        aria-label={`${rule.enabled ? 'Nonaktifkan' : 'Aktifkan'} aturan ${rule.title}`}
                        disabled={isToggling || bootstrap.aiRulesSupported === false}
                        onClick={() =>
                          void handleToggleRuleItem(rule, !rule.enabled)
                        }
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none disabled:opacity-50 ${
                          rule.enabled ? 'bg-emerald-600' : 'bg-slate-300'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                            rule.enabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => onEditAiRule(rule)}
                        disabled={bootstrap.aiRulesSupported === false}
                        aria-label={`Edit aturan ${rule.title}`}
                        className="inline-flex items-center justify-center gap-1 px-2.5 py-2 min-h-[38px] text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 hover:bg-blue-50 hover:text-[#1E3A8A] hover:border-blue-200 rounded-xl transition-colors whitespace-nowrap disabled:opacity-50"
                      >
                        <Pencil className="w-3.5 h-3.5 shrink-0" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeleteAiRuleTarget(rule)}
                        disabled={bootstrap.aiRulesSupported === false}
                        aria-label={`Hapus aturan ${rule.title}`}
                        title={`Hapus aturan ${rule.title}`}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-500 hover:text-red-700 hover:bg-red-50 border border-slate-200 rounded-xl transition-colors disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ==================== TAB 2: TAMPILAN & ASISTEN AI ==================== */}
      {activeTab === 'tampilan' && (
        <section className={`border rounded-2xl divide-y divide-slate-100 ${cardClass}`}>
          {/* Asisten AI Pengubah Tampilan */}
          <div className="p-4 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
                  <span
                    className={`w-7 h-7 rounded-xl border flex items-center justify-center shrink-0 ${accent.softBadgeClass}`}
                  >
                    <Sparkles className={`w-3.5 h-3.5 ${accent.textClass}`} />
                  </span>
                  <span>Asisten AI Pengubah Tampilan</span>
                </div>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Minta AI mengganti warna, nuansa gelap/terang, gaya sudut,
                  jenis huruf, kepadatan, atau nama buku kas lewat chat interaktif.
                </p>
              </div>
              {aiChatMessages.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setAiChatMessages((prev) => prev.slice(0, 1));
                    setAiChatError(null);
                  }}
                  className="px-3 py-1.5 min-h-[34px] text-[11px] font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors whitespace-nowrap shrink-0"
                >
                  Bersihkan Chat
                </button>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50/75 overflow-hidden">
              <div className="max-h-64 overflow-y-auto p-3.5 space-y-2.5">
                {aiChatMessages.map((msg, idx) => {
                  const isUser = msg.role === 'user';
                  return (
                    <div
                      key={`${msg.role}-${idx}`}
                      className={`flex items-start gap-2 ${
                        isUser ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      {!isUser && (
                        <span
                          className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${accent.softBadgeClass}`}
                        >
                          <Bot className={`w-3.5 h-3.5 ${accent.textClass}`} />
                        </span>
                      )}
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed break-words ${
                          isUser
                            ? `${accent.primaryBtnClass} shadow-xs`
                            : 'bg-white border border-slate-200 text-slate-800 shadow-2xs'
                        }`}
                      >
                        {msg.text}
                      </div>
                    </div>
                  );
                })}
                {isApplyingAiTheme && (
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span
                      className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${accent.softBadgeClass}`}
                    >
                      <Loader2 className={`w-3.5 h-3.5 animate-spin ${accent.textClass}`} />
                    </span>
                    <span className="bg-white border border-slate-200 rounded-2xl px-3.5 py-2">
                      Meracik dan menerapkan perubahan tampilan...
                    </span>
                  </div>
                )}
              </div>

              <div className="px-3.5 py-2 border-t border-slate-200/80 bg-white/70 flex flex-wrap gap-1.5">
                {AI_APPEARANCE_SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    disabled={isApplyingAiTheme}
                    onClick={() => void handleSendAiAppearancePrompt(suggestion)}
                    className="px-2.5 py-1 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 hover:text-slate-900 rounded-lg transition-colors disabled:opacity-50 text-left"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendAiAppearancePrompt();
                }}
                className="p-2.5 border-t border-slate-200 bg-white flex items-center gap-2"
              >
                <input
                  type="text"
                  value={aiChatInput}
                  onChange={(e) => {
                    setAiChatInput(e.target.value);
                    if (aiChatError) setAiChatError(null);
                  }}
                  disabled={isApplyingAiTheme}
                  placeholder="Contoh: buat tema hijau emerald, font monospace, sudut lebih bulat..."
                  className={`flex-1 min-w-0 rounded-xl border border-slate-300 bg-white px-3.5 py-2 min-h-[42px] text-base sm:text-xs text-slate-900 placeholder:text-slate-400 ${accent.ringFocusClass} focus:outline-none disabled:opacity-60`}
                />
                <button
                  type="submit"
                  disabled={isApplyingAiTheme || !aiChatInput.trim()}
                  aria-label="Kirim permintaan tampilan ke AI"
                  className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-all active:scale-95 disabled:opacity-50 ${accent.primaryBtnClass}`}
                >
                  {isApplyingAiTheme ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              </form>
            </div>

            {aiChatError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-800"
              >
                {aiChatError}
              </div>
            )}
          </div>

          {/* Identitas Buku Kas */}
          <div className="p-4 sm:p-6 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Identitas Buku Kas
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Sesuaikan nama aplikasi dan ikon utama yang tampil di header dan
                layar masuk.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="settings-app-name"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Judul Buku Kas
                </label>
                <input
                  id="settings-app-name"
                  type="text"
                  maxLength={40}
                  value={settings.appName}
                  onChange={(e) =>
                    updateAppearanceField('appName', e.target.value)
                  }
                  placeholder="BukuKas Sheets"
                  className={`w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[44px] text-base sm:text-sm text-slate-900 ${accent.ringFocusClass} focus:outline-none`}
                />
              </div>

              <div className="space-y-1.5">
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
                        onClick={() =>
                          updateAppearanceField('brandIcon', opt.key)
                        }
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
          </div>

          {/* Warna Aksen, Warna Kustom & Nuansa Latar */}
          <div className="p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Tema Warna &amp; Latar Belakang
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pilih preset atau tentukan warna kustom sesuka hati.
                </p>
              </div>
              {(settings.customAccentHex ||
                settings.customPageBgHex ||
                settings.customCardBgHex ||
                settings.customBorderHex ||
                settings.customTextHex) && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeAppearance({
                      ...settings,
                      customAccentHex: '',
                      customPageBgHex: '',
                      customCardBgHex: '',
                      customBorderHex: '',
                      customTextHex: '',
                    })
                  }
                  className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors whitespace-nowrap"
                >
                  Hapus Warna Kustom
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-2.5">
                <span className="block text-xs font-semibold text-slate-700">
                  Warna Aksen Utama
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(Object.keys(ACCENT_THEMES) as AccentThemeKey[]).map(
                    (key) => {
                      const item = ACCENT_THEMES[key];
                      const active =
                        !settings.customAccentHex && settings.accentKey === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() =>
                            onChangeAppearance({
                              ...settings,
                              accentKey: key,
                              customAccentHex: '',
                            })
                          }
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
                    },
                  )}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <label
                    htmlFor="custom-accent-picker"
                    className="text-xs font-medium text-slate-600 shrink-0"
                  >
                    Aksen Kustom:
                  </label>
                  <input
                    id="custom-accent-picker"
                    type="color"
                    value={
                      normalizeHexColor(settings.customAccentHex) || accent.hex
                    }
                    onChange={(e) =>
                      updateAppearanceField(
                        'customAccentHex',
                        normalizeHexColor(e.target.value),
                      )
                    }
                    className="w-9 h-9 rounded-lg border border-slate-300 bg-white p-0.5 cursor-pointer shrink-0"
                  />
                  <span className="font-mono text-xs text-slate-600">
                    {settings.customAccentHex || 'Mengikuti preset'}
                  </span>
                </div>
              </div>

              <div className="space-y-2.5">
                <span className="block text-xs font-semibold text-slate-700">
                  Nuansa Latar Belakang
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(Object.keys(SURFACE_THEMES) as SurfaceThemeKey[]).map(
                    (key) => {
                      const item = SURFACE_THEMES[key];
                      const active =
                        !settings.customPageBgHex && settings.surfaceKey === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() =>
                            onChangeAppearance({
                              ...settings,
                              surfaceKey: key,
                              customPageBgHex: '',
                              customCardBgHex: '',
                              customBorderHex: '',
                              customTextHex: '',
                            })
                          }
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
                    },
                  )}
                </div>

                {(settings.customPageBgHex ||
                  settings.customCardBgHex ||
                  settings.customTextHex) && (
                  <p className="text-[11px] text-slate-500">
                    Latar / kartu kustom sedang aktif dari Asisten AI.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Gaya Sudut & Huruf */}
          <div className="p-4 sm:p-6 space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Brush className="w-3.5 h-3.5 text-slate-400" />
                  <span>Gaya Sudut Kartu &amp; Tombol</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {CARD_RADIUS_OPTIONS.map((opt) => {
                    const active = settings.cardRadius === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() =>
                          updateAppearanceField(
                            'cardRadius',
                            opt.key as CardRadiusMode,
                          )
                        }
                        className={`px-3 py-2 min-h-[40px] rounded-xl border text-xs transition-colors ${
                          active
                            ? `${accent.softBadgeClass} font-semibold`
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Type className="w-3.5 h-3.5 text-slate-400" />
                  <span>Jenis Huruf Utama</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {FONT_STYLE_OPTIONS.map((opt) => {
                    const active = settings.fontStyle === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() =>
                          updateAppearanceField(
                            'fontStyle',
                            opt.key as FontStyleMode,
                          )
                        }
                        className={`px-3 py-2 min-h-[40px] rounded-xl border text-xs transition-colors truncate ${
                          active
                            ? `${accent.softBadgeClass} font-semibold`
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Tata Letak & Elemen Dashboard */}
          <div className="p-4 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <LayoutGrid className="w-4 h-4 text-slate-400" />
                  <span>Kepadatan Tata Letak</span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Atur jarak antar kartu dan elemen pada halaman ringkasan.
                </p>
              </div>
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() =>
                    updateAppearanceField('density', 'comfortable')
                  }
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors min-h-[36px] ${
                    settings.density === 'comfortable'
                      ? 'bg-white text-slate-900 font-semibold shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Nyaman
                </button>
                <button
                  type="button"
                  onClick={() => updateAppearanceField('density', 'compact')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors min-h-[36px] ${
                    settings.density === 'compact'
                      ? 'bg-white text-slate-900 font-semibold shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Ringkas
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
                <span className="text-xs font-medium text-slate-700">
                  4 Kotak Ringkasan (Pemasukan, Pengeluaran, Saldo, Rasio)
                </span>
                <input
                  type="checkbox"
                  checked={settings.showKpiCards}
                  onChange={(e) =>
                    updateAppearanceField('showKpiCards', e.target.checked)
                  }
                  className="w-4 h-4 rounded border-slate-300 text-[#1E3A8A] shrink-0"
                />
              </label>

              <label className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
                <span className="text-xs font-medium text-slate-700">
                  Grafik Arus Kas &amp; Pengeluaran per Kategori
                </span>
                <input
                  type="checkbox"
                  checked={settings.showCharts}
                  onChange={(e) =>
                    updateAppearanceField('showCharts', e.target.checked)
                  }
                  className="w-4 h-4 rounded border-slate-300 text-[#1E3A8A] shrink-0"
                />
              </label>
            </div>
          </div>

          <div className="px-4 sm:px-6 py-4 bg-slate-50/70 rounded-b-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              Perubahan tampilan diterapkan dan disimpan otomatis di perangkat
              ini.
            </span>
            <button
              type="button"
              onClick={() => onChangeAppearance(DEFAULT_APPEARANCE)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Tampilan Bawaan</span>
            </button>
          </div>
        </section>
      )}

      {/* ==================== TAB 2B: NOTIFIKASI ON / OFF ==================== */}
      {activeTab === 'notifikasi' && (
        <div className="space-y-4 sm:space-y-5">
          {/* Sakelar ON / OFF Notifikasi */}
          <section className={`border rounded-2xl p-4 sm:p-6 space-y-4 ${cardClass}`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-slate-600 shrink-0" />
                  <h3 className="text-base font-semibold text-slate-900">
                    Pengaturan Notifikasi (ON / OFF)
                  </h3>
                </div>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Aktifkan atau nonaktifkan notifikasi perubahan data di perangkat
                  ini maupun pengiriman notifikasi ke Bot Telegram.
                </p>
              </div>
              {appsScriptUrl.trim() && (
                <button
                  type="button"
                  onClick={() => void loadNotificationSettings()}
                  disabled={isLoadingNotifSettings || isSavingNotifSettings}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 transition-colors self-start sm:self-center shrink-0 disabled:opacity-50"
                >
                  {isLoadingNotifSettings ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="w-3.5 h-3.5" />
                  )}
                  <span>Muat Ulang</span>
                </button>
              )}
            </div>

            <div className="space-y-3 pt-1">
              {/* 1. Notifikasi Multi-Perangkat di Aplikasi Web */}
              <div className="flex items-start justify-between gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-900">
                      Notifikasi Perubahan Antar-HP (Aplikasi Web)
                    </span>
                    <span
                      className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${
                        localMultiNotif
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {localMultiNotif ? 'ON' : 'OFF'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Menampilkan banner pop-up dan lencana angka pada ikon lonceng
                    saat HP lain atau Bot Telegram menambah, mengedit, atau
                    menghapus data. (Berlaku khusus di perangkat ini)
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={localMultiNotif}
                  aria-label="Aktifkan atau nonaktifkan notifikasi perubahan antar-HP"
                  onClick={() => {
                    const next = !localMultiNotif;
                    handleToggleMultiNotif(next);
                    setDeviceFeedback({
                      tone: 'success',
                      text: next
                        ? 'Notifikasi perubahan antar-HP di perangkat ini diaktifkan.'
                        : 'Notifikasi perubahan antar-HP di perangkat ini dinonaktifkan.',
                    });
                  }}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none ${
                    localMultiNotif ? 'bg-emerald-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                      localMultiNotif ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* 2. Notifikasi Sistem Browser / Layar */}
              <div className="flex items-start justify-between gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-900">
                      Notifikasi Sistem Browser / Layar
                    </span>
                    <span
                      className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${
                        localBrowserNotif
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {localBrowserNotif ? 'ON' : 'OFF'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Memicu notifikasi sistem HP/browser saat pembaruan masuk
                    sementara tab aplikasi sedang tidak aktif atau diminimize.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={localBrowserNotif}
                  aria-label="Aktifkan atau nonaktifkan notifikasi sistem browser"
                  onClick={() => void handleToggleBrowserNotif(!localBrowserNotif)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none ${
                    localBrowserNotif ? 'bg-emerald-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                      localBrowserNotif ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* 3. Notifikasi ke Bot Telegram saat Web App mengubah data */}
              <div className="flex items-start justify-between gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-900">
                      Notifikasi ke Bot Telegram (Dari Web App)
                    </span>
                    <span
                      className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${
                        (notificationSettings?.telegramWebNotifEnabled ?? true)
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {(notificationSettings?.telegramWebNotifEnabled ?? true)
                        ? 'ON'
                        : 'OFF'}
                    </span>
                    {notificationSettings?.supported && (
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${
                          notificationSettings.telegramConfigured
                            ? 'bg-sky-100 text-sky-800'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {notificationSettings.telegramConfigured
                          ? `Bot terhubung (${notificationSettings.telegramChatCount} chat)`
                          : 'Bot belum dipasang'}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Mengirim ringkasan ke Bot Telegram secara otomatis setiap kali
                    ada input, edit, atau hapus dari aplikasi web. (Tersinkron
                    untuk semua HP)
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={
                    notificationSettings?.telegramWebNotifEnabled ?? true
                  }
                  aria-label="Aktifkan atau nonaktifkan notifikasi ke Bot Telegram"
                  disabled={
                    !appsScriptUrl.trim() ||
                    isLoadingNotifSettings ||
                    isSavingNotifSettings ||
                    notificationSettings?.supported === false
                  }
                  onClick={() =>
                    void handleToggleTelegramNotif(
                      !(notificationSettings?.telegramWebNotifEnabled ?? true),
                    )
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none disabled:opacity-50 ${
                    (notificationSettings?.telegramWebNotifEnabled ?? true)
                      ? 'bg-emerald-600'
                      : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                      (notificationSettings?.telegramWebNotifEnabled ?? true)
                        ? 'translate-x-5'
                        : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            {notificationSettings && !notificationSettings.supported && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900 space-y-2">
                <p className="leading-relaxed">
                  Sakelar ON/OFF notifikasi ke Bot Telegram memerlukan kode Apps
                  Script terbaru. Salin kode terbaru lalu klik{' '}
                  <strong>Deploy New Version</strong>.
                </p>
                <button
                  type="button"
                  onClick={onOpenWriteSetup}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-900 text-white text-xs font-semibold hover:bg-amber-800 transition-colors"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Buka Setup Apps Script</span>
                </button>
              </div>
            )}

            {tgNotifFeedback && (
              <div
                role={tgNotifFeedback.tone === 'error' ? 'alert' : 'status'}
                className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed flex items-center gap-2 ${
                  tgNotifFeedback.tone === 'error'
                    ? 'border-red-200 bg-red-50 text-red-800'
                    : tgNotifFeedback.tone === 'warning'
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {tgNotifFeedback.tone === 'success' && (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                )}
                <span>{tgNotifFeedback.text}</span>
              </div>
            )}
          </section>

          {/* Identitas Perangkat Ini */}
          <section className={`border rounded-2xl p-4 sm:p-6 space-y-4 ${cardClass}`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-slate-600 shrink-0" />
                  <h3 className="text-base font-semibold text-slate-900">
                    Identitas Perangkat Ini
                  </h3>
                </div>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Jika aplikasi dipakai di beberapa HP dengan Sheet yang sama,
                  nama ini menandai siapa yang mengubah data dan mencegah HP
                  Anda menerima notifikasi untuk input Anda sendiri.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-[11px] font-mono font-semibold text-slate-700 shrink-0 self-start sm:self-center">
                ID: {deviceIdLabel}
              </span>
            </div>

            <form
              onSubmit={handleSaveDeviceName}
              className="pt-3 border-t border-slate-100 space-y-2.5"
            >
              <label
                htmlFor="device-custom-name"
                className="block text-xs font-semibold text-slate-700"
              >
                Nama Perangkat Ini (Opsional)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="device-custom-name"
                  type="text"
                  maxLength={32}
                  value={deviceNameInput}
                  onChange={(e) => {
                    setDeviceNameInput(e.target.value);
                    if (deviceFeedback) setDeviceFeedback(null);
                  }}
                  placeholder={`Contoh: HP Utama, HP Istri, HP Kasir (kosong = ${deviceIdLabel})`}
                  className={`flex-1 min-w-0 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[42px] text-base sm:text-xs text-slate-900 placeholder:text-slate-400 ${accent.ringFocusClass} focus:outline-none`}
                />
                <button
                  type="submit"
                  className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 ${accent.primaryBtnClass}`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Simpan Nama</span>
                </button>
              </div>
            </form>

            {deviceFeedback && (
              <div
                role={deviceFeedback.tone === 'error' ? 'alert' : 'status'}
                className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed flex items-center gap-2 ${
                  deviceFeedback.tone === 'error'
                    ? 'border-red-200 bg-red-50 text-red-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {deviceFeedback.tone === 'success' && (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                )}
                <span>{deviceFeedback.text}</span>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== TAB 3: KEAMANAN & SANDI ==================== */}
      {activeTab === 'keamanan' && (
        <section className={`border rounded-2xl divide-y divide-slate-100 ${cardClass}`}>
          {/* 1. Kunci & Sandi Masuk Pengaturan */}
          <div className="p-4 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  {lockStatus?.settingsLockEnabled !== false ? (
                    <Lock className={`w-4 h-4 ${accent.textClass} shrink-0`} />
                  ) : (
                    <Unlock className="w-4 h-4 text-amber-600 shrink-0" />
                  )}
                  <span>Kunci Sandi Tab Pengaturan</span>
                </div>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  {lockStatus?.settingsLockEnabled === false
                    ? 'Nonaktif · Tab Pengaturan dapat dibuka langsung tanpa meminta sandi.'
                    : lockStatus?.hasCustomSettingsPassword
                      ? 'Aktif dengan sandi khusus Pengaturan. Tab Pengaturan selalu meminta sandi ini sebelum dibuka.'
                      : 'Aktif mengikuti sandi masuk dashboard (ACCESS_PASSWORD). Anda dapat membuat sandi terpisah atau menonaktifkannya.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {lockStatus?.settingsLockEnabled !== false ? (
                  <>
                    <button
                      type="button"
                      disabled={isSavingSettingsLockMode}
                      onClick={() => {
                        setShowDisableSettingsLockForm((v) => !v);
                        setShowSettingsPassForm(false);
                        setShowFollowDashForm(false);
                        setDisableSettingsLockPass('');
                        setSettingsLockModeFeedback(null);
                      }}
                      className="px-3.5 py-2 min-h-[38px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors whitespace-nowrap disabled:opacity-50"
                    >
                      {showDisableSettingsLockForm
                        ? 'Batal'
                        : 'Nonaktifkan Kunci'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowSettingsPassForm((v) => !v);
                        setShowFollowDashForm(false);
                        setShowDisableSettingsLockForm(false);
                        setSettingsPassFeedback(null);
                      }}
                      className="px-3.5 py-2 min-h-[38px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors whitespace-nowrap"
                    >
                      {showSettingsPassForm
                        ? 'Tutup Form'
                        : lockStatus?.hasCustomSettingsPassword
                          ? 'Ubah Sandi Khusus'
                          : 'Atur Sandi Khusus'}
                    </button>

                    {lockStatus?.hasCustomSettingsPassword &&
                      lockStatus.hasDashboardPassword && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowFollowDashForm((v) => !v);
                            setShowSettingsPassForm(false);
                            setShowDisableSettingsLockForm(false);
                            setSettingsPassFeedback(null);
                          }}
                          className="px-3.5 py-2 min-h-[38px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl transition-colors whitespace-nowrap"
                        >
                          {showFollowDashForm
                            ? 'Batal'
                            : 'Ikuti Sandi Dashboard'}
                        </button>
                      )}
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={isSavingSettingsLockMode}
                    onClick={() => void handleEnableSettingsLock(false)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-xl transition-colors whitespace-nowrap disabled:opacity-60 ${accent.primaryBtnClass}`}
                  >
                    {isSavingSettingsLockMode && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    )}
                    <span>Aktifkan Kunci Pengaturan</span>
                  </button>
                )}
              </div>
            </div>

            {showDisableSettingsLockForm &&
              lockStatus?.settingsLockEnabled !== false && (
                <form
                  onSubmit={(e) => void handleDisableSettingsLockSubmit(e)}
                  className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3"
                >
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Jika dinonaktifkan, tab Pengaturan (kategori, tampilan,
                    keamanan, dan koneksi sheet) dapat langsung diakses tanpa
                    sandi tambahan. Masukkan sandi pengaturan saat ini untuk
                    konfirmasi:
                  </p>
                  <div className="relative">
                    <input
                      type={showDisableSettingsLockPwd ? 'text' : 'password'}
                      value={disableSettingsLockPass}
                      onChange={(e) =>
                        setDisableSettingsLockPass(e.target.value)
                      }
                      placeholder="Masukkan sandi pengaturan saat ini..."
                      autoComplete="current-password"
                      className={`w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-12 py-2.5 min-h-[42px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 ${accent.ringFocusClass} focus:outline-none`}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setShowDisableSettingsLockPwd((v) => !v)
                      }
                      aria-label={
                        showDisableSettingsLockPwd
                          ? 'Sembunyikan sandi'
                          : 'Tampilkan sandi'
                      }
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg"
                    >
                      {showDisableSettingsLockPwd ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={isSavingSettingsLockMode}
                      onClick={() => {
                        setShowDisableSettingsLockForm(false);
                        setDisableSettingsLockPass('');
                        setSettingsLockModeFeedback(null);
                      }}
                      className="px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl transition-colors"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingSettingsLockMode}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl transition-colors disabled:opacity-60"
                    >
                      {isSavingSettingsLockMode && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      )}
                      <span>Ya, Nonaktifkan Kunci</span>
                    </button>
                  </div>
                </form>
              )}

            {showEnableSettingsLockSetupForm &&
              lockStatus?.settingsLockEnabled === false && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleEnableSettingsLock(true);
                  }}
                  className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5"
                >
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Buat sandi pengaturan baru (minimal 4 karakter) sebelum
                    mengaktifkan kunci tab Pengaturan:
                  </p>
                  <input
                    type="password"
                    value={enableSettingsLockNewPass}
                    onChange={(e) =>
                      setEnableSettingsLockNewPass(e.target.value)
                    }
                    placeholder="Sandi pengaturan baru (min. 4 karakter)"
                    autoComplete="new-password"
                    className={`w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[42px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 ${accent.ringFocusClass} focus:outline-none`}
                  />
                  <input
                    type="password"
                    value={enableSettingsLockConfirmPass}
                    onChange={(e) =>
                      setEnableSettingsLockConfirmPass(e.target.value)
                    }
                    placeholder="Ulangi sandi pengaturan baru"
                    autoComplete="new-password"
                    className={`w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[42px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 ${accent.ringFocusClass} focus:outline-none`}
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={isSavingSettingsLockMode}
                      onClick={() => {
                        setShowEnableSettingsLockSetupForm(false);
                        setEnableSettingsLockNewPass('');
                        setEnableSettingsLockConfirmPass('');
                        setSettingsLockModeFeedback(null);
                      }}
                      className="px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl transition-colors"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingSettingsLockMode}
                      className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-semibold rounded-xl transition-colors disabled:opacity-60 ${accent.primaryBtnClass}`}
                    >
                      {isSavingSettingsLockMode && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      )}
                      <span>Simpan &amp; Aktifkan Kunci</span>
                    </button>
                  </div>
                </form>
              )}

            {settingsLockModeFeedback && (
              <div
                role={
                  settingsLockModeFeedback.tone === 'error' ? 'alert' : 'status'
                }
                className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed flex items-center gap-2 ${
                  settingsLockModeFeedback.tone === 'error'
                    ? 'border-red-200 bg-red-50 text-red-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {settingsLockModeFeedback.tone === 'success' && (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                )}
                <span>{settingsLockModeFeedback.text}</span>
              </div>
            )}

            {lockStatus?.settingsLockEnabled !== false && (
              <label className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
                <div className="min-w-0">
                  <span className="block text-xs font-semibold text-slate-700">
                    Kunci otomatis saat berpindah dari menu Pengaturan
                  </span>
                  <span className="block text-[11px] text-slate-500 mt-0.5">
                    Jika aktif, membuka menu lain akan langsung mengunci ulang
                    halaman Pengaturan.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.lockSettingsOnLeave}
                  onChange={(e) =>
                    updateAppearanceField(
                      'lockSettingsOnLeave',
                      e.target.checked,
                    )
                  }
                  className="w-4 h-4 rounded border-slate-300 text-[#1E3A8A] shrink-0"
                />
              </label>
            )}

            {showSettingsPassForm && lockStatus?.settingsLockEnabled !== false && (
              <form
                onSubmit={(e) => void handleSaveCustomSettingsPass(e)}
                className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700">
                    Buat atau ubah sandi khusus untuk membuka tab Pengaturan
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSettingsPassInputs((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    {showSettingsPassInputs ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {showSettingsPassInputs ? 'Sembunyikan' : 'Lihat'}
                    </span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {!lockStatus?.requiresSetup && (
                    <input
                      type={showSettingsPassInputs ? 'text' : 'password'}
                      value={currSettingsPass}
                      onChange={(e) => setCurrSettingsPass(e.target.value)}
                      placeholder="Sandi pengaturan saat ini"
                      autoComplete="current-password"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[42px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                    />
                  )}
                  <input
                    type={showSettingsPassInputs ? 'text' : 'password'}
                    value={newSettingsPass}
                    onChange={(e) => setNewSettingsPass(e.target.value)}
                    placeholder="Sandi pengaturan baru (min. 4 karakter)"
                    autoComplete="new-password"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[42px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                  />
                  <input
                    type={showSettingsPassInputs ? 'text' : 'password'}
                    value={confirmSettingsPass}
                    onChange={(e) => setConfirmSettingsPass(e.target.value)}
                    placeholder="Ulangi sandi pengaturan baru"
                    autoComplete="new-password"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[42px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={isSavingSettingsPass}
                    onClick={() => {
                      setShowSettingsPassForm(false);
                      setCurrSettingsPass('');
                      setNewSettingsPass('');
                      setConfirmSettingsPass('');
                      setSettingsPassFeedback(null);
                    }}
                    className="px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl transition-colors"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingSettingsPass}
                    className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-semibold rounded-xl transition-colors disabled:opacity-60 ${accent.primaryBtnClass}`}
                  >
                    {isSavingSettingsPass ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <KeyRound className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isSavingSettingsPass
                        ? 'Menyimpan...'
                        : 'Simpan Sandi Pengaturan'}
                    </span>
                  </button>
                </div>
              </form>
            )}

            {showFollowDashForm && lockStatus?.settingsLockEnabled !== false && (
              <form
                onSubmit={(e) => void handleFollowDashboardPass(e)}
                className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3"
              >
                <p className="text-xs text-slate-600 leading-relaxed">
                  Masukkan sandi pengaturan khusus saat ini untuk mengembalikan
                  verifikasi agar mengikuti sandi masuk dashboard:
                </p>
                <input
                  type="password"
                  value={followDashConfirmPass}
                  onChange={(e) => setFollowDashConfirmPass(e.target.value)}
                  placeholder="Sandi pengaturan saat ini..."
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[42px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={isSavingSettingsPass}
                    onClick={() => {
                      setShowFollowDashForm(false);
                      setFollowDashConfirmPass('');
                      setSettingsPassFeedback(null);
                    }}
                    className="px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl transition-colors"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingSettingsPass}
                    className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-semibold rounded-xl transition-colors disabled:opacity-60 ${accent.primaryBtnClass}`}
                  >
                    {isSavingSettingsPass && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    )}
                    <span>Terapkan</span>
                  </button>
                </div>
              </form>
            )}

            {settingsPassFeedback && (
              <div
                role={settingsPassFeedback.tone === 'error' ? 'alert' : 'status'}
                className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed flex items-center gap-2 ${
                  settingsPassFeedback.tone === 'error'
                    ? 'border-red-200 bg-red-50 text-red-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {settingsPassFeedback.tone === 'success' && (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                )}
                <span>{settingsPassFeedback.text}</span>
              </div>
            )}
          </div>

          {/* 2. Perlindungan Login Dashboard */}
          <div className="p-4 sm:p-6 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  {loginEnabled ? (
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <ShieldOff className="w-4 h-4 text-amber-600 shrink-0" />
                  )}
                  <span>Fitur Login Dashboard</span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {loginEnabled
                    ? 'Aktif · Halaman utama meminta sandi masuk sebelum menampilkan data transaksi.'
                    : 'Nonaktif · Halaman utama terbuka langsung tanpa sandi (tab Pengaturan tetap terkunci).'}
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
                  className="px-3.5 py-2 min-h-[38px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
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
                className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3"
              >
                <p className="text-xs text-slate-600 leading-relaxed">
                  Jika dinonaktifkan, siapa saja yang membuka link aplikasi ini
                  dapat melihat dan mencatat transaksi tanpa sandi. Masukkan
                  sandi masuk dashboard saat ini untuk konfirmasi:
                </p>
                <div className="relative">
                  <input
                    type={showDisablePassword ? 'text' : 'password'}
                    value={disableConfirmPassword}
                    onChange={(e) => setDisableConfirmPassword(e.target.value)}
                    placeholder="Masukkan sandi dashboard saat ini..."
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
                className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5"
              >
                <p className="text-xs text-slate-600 leading-relaxed">
                  Buat sandi masuk dashboard baru (minimal 4 karakter) sebelum
                  mengaktifkan fitur login:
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
              {/* 3. Durasi Sesi Logout */}
              <div className="p-4 sm:p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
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

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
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

                <div className="flex items-center gap-2 max-w-md">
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

              {/* 4. Sandi Masuk Dashboard */}
              <div className="p-4 sm:p-6 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <KeyRound className="w-4 h-4 text-slate-400" />
                      <span>Sandi Masuk Dashboard (ACCESS_PASSWORD)</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Digunakan saat membuka halaman utama aplikasi.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPasswordForm((v) => !v);
                      setPasswordError(null);
                      setPasswordSuccess(null);
                    }}
                    className="px-3.5 py-2 min-h-[38px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors whitespace-nowrap shrink-0"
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
                    onSubmit={(e) => void handleSaveDashboardPassword(e)}
                    className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3"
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
                        placeholder="Sandi dashboard saat ini"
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
        </section>
      )}

      {/* ==================== TAB 4: KONEKSI & STRUKTUR SHEET ==================== */}
      {activeTab === 'sheet' && (
        <div className="space-y-4 sm:space-y-5">
          {/* Spreadsheet & Apps Script Connection (Privacy-Safe, No Raw ID Exposed) */}
          <section className={`border rounded-2xl p-4 sm:p-6 space-y-4 ${cardClass}`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-slate-900 break-words">
                  {bootstrap?.spreadsheetTitle || 'Koneksi Google Sheets'}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {bootstrap
                    ? `Terhubung${
                        bootstrap.hasCustomSpreadsheetTarget
                          ? ' · Spreadsheet Kustom'
                          : ' · Spreadsheet Terpasang'
                      } · ${writeStatusLabel}`
                    : writeStatusLabel}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2 shrink-0">
                {bootstrap?.spreadsheetUrl ? (
                  <a
                    href={bootstrap.spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold rounded-xl transition-colors whitespace-nowrap ${accent.primaryBtnClass}`}
                  >
                    <ExternalLink className="w-4 h-4 shrink-0" />
                    <span>Buka Spreadsheet</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    title="Salin kode terbaru & deploy ulang Apps Script (New version) untuk mengaktifkan tautan Buka Spreadsheet."
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-slate-400 bg-slate-100 border border-slate-200 rounded-xl whitespace-nowrap cursor-not-allowed"
                  >
                    <ExternalLink className="w-4 h-4 shrink-0" />
                    <span>Buka Spreadsheet</span>
                  </button>
                )}
                {bootstrap?.scriptEditorUrl ? (
                  <a
                    href={bootstrap.scriptEditorUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap"
                  >
                    <Code2 className="w-4 h-4 shrink-0" />
                    <span>Buka Apps Script</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    title="Salin kode terbaru & deploy ulang Apps Script (New version) untuk mengaktifkan tautan Buka Apps Script."
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-slate-400 bg-slate-100 border border-slate-200 rounded-xl whitespace-nowrap cursor-not-allowed"
                  >
                    <Code2 className="w-4 h-4 shrink-0" />
                    <span>Buka Apps Script</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleInitializeSheets()}
                  disabled={isInitializingSheets || !appsScriptUrl.trim()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  {isInitializingSheets ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <FolderSync className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {isInitializingSheets
                      ? 'Memeriksa Sheet...'
                      : 'Cek & Buat Sheet Otomatis'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onOpenWriteSetup}
                  className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold border rounded-xl transition-colors whitespace-nowrap ${accent.softBadgeClass}`}
                >
                  <Link2 className="w-4 h-4 shrink-0" />
                  <span>Setup Apps Script &amp; Bot</span>
                </button>
              </div>
            </div>

            {(!bootstrap?.spreadsheetUrl || !bootstrap?.scriptEditorUrl) &&
              bootstrap && (
                <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  Tautan <strong>Buka Spreadsheet</strong> dan{' '}
                  <strong>Buka Apps Script</strong> akan aktif otomatis
                  setelah Anda menyalin kode terbaru dari{' '}
                  <strong>Setup Apps Script &amp; Bot</strong> dan Deploy ulang
                  (Manage deployments → New version).
                </p>
              )}

            {/* Hubungkan / Ganti Spreadsheet Baru (Untuk Clone / Duplikasi) */}
            <form
              onSubmit={(e) => void handleSaveSpreadsheetTarget(e)}
              className="pt-4 border-t border-slate-100 space-y-2.5"
            >
              <div>
                <label
                  htmlFor="target-spreadsheet-id"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Hubungkan atau Ganti ID Google Spreadsheet
                </label>
                <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                  Tempel ID atau URL Google Spreadsheet baru Anda di sini. Sheet
                  wajib (<span className="font-mono">KATEGORI</span>,{' '}
                  <span className="font-mono">input PENGELUARAN</span>,{' '}
                  <span className="font-mono">input PEMASUKAN</span>,{' '}
                  <span className="font-mono">LogData</span>) dan seluruh
                  header kolomnya akan otomatis dibuat oleh sistem jika belum ada.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="target-spreadsheet-id"
                  type="text"
                  value={spreadsheetIdInput}
                  onChange={(e) => {
                    setSpreadsheetIdInput(e.target.value);
                    if (spreadsheetFeedback) setSpreadsheetFeedback(null);
                  }}
                  placeholder="Tempel ID Spreadsheet atau link https://docs.google.com/spreadsheets/d/..."
                  className={`flex-1 min-w-0 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[42px] text-base sm:text-xs font-mono text-slate-900 placeholder:text-slate-400 ${accent.ringFocusClass} focus:outline-none`}
                />
                <button
                  type="submit"
                  disabled={isSavingSpreadsheet || !appsScriptUrl.trim()}
                  className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${accent.primaryBtnClass}`}
                >
                  {isSavingSpreadsheet ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isSavingSpreadsheet
                      ? 'Menghubungkan...'
                      : 'Terapkan Spreadsheet'}
                  </span>
                </button>
              </div>

              {spreadsheetFeedback && (
                <div
                  role={
                    spreadsheetFeedback.tone === 'error' ? 'alert' : 'status'
                  }
                  className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed flex items-center gap-2 ${
                    spreadsheetFeedback.tone === 'error'
                      ? 'border-red-200 bg-red-50 text-red-800'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  }`}
                >
                  {spreadsheetFeedback.tone === 'success' && (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                  )}
                  <span>{spreadsheetFeedback.text}</span>
                </div>
              )}
            </form>
          </section>

          {/* Column Mapping Reference */}
          {bootstrap && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3 pb-3 mb-3 border-b border-slate-100">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">
                      Sheet {bootstrap.expenseTabTitle}
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Baca &amp; tulis ketat hanya Kolom A–D
                    </p>
                  </div>
                  <Table2 className="w-4 h-4 text-slate-400 shrink-0" />
                </div>
                <div className="divide-y divide-slate-100 text-xs sm:text-sm">
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-500">Kolom A</span>
                    <span className="font-mono font-medium text-slate-900">
                      TANGGAL
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-500">Kolom B</span>
                    <span className="font-mono font-medium text-slate-900">
                      KETERANGAN
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-500">Kolom C</span>
                    <span className="font-mono font-medium text-slate-900">
                      KATEGORI
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-500">Kolom D</span>
                    <span className="font-mono font-medium text-slate-900">
                      PENGELUARAN
                    </span>
                  </div>
                </div>
              </section>

              <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3 pb-3 mb-3 border-b border-slate-100">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">
                      Sheet {bootstrap.incomeTabTitle}
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Baca &amp; tulis ketat hanya Kolom A–C (tanpa kategori)
                    </p>
                  </div>
                  <Table2 className="w-4 h-4 text-slate-400 shrink-0" />
                </div>
                <div className="divide-y divide-slate-100 text-xs sm:text-sm">
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-500">Kolom A</span>
                    <span className="font-mono font-medium text-slate-900">
                      TANGGAL
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-500">Kolom B</span>
                    <span className="font-mono font-medium text-slate-900">
                      KETERANGAN
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-500">Kolom C</span>
                    <span className="font-mono font-medium text-slate-900">
                      NOMINAL
                    </span>
                  </div>
                </div>
              </section>

              <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3 pb-3 mb-3 border-b border-slate-100">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">
                      Sheet {bootstrap.logTabTitle}
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Audit otomatis Kolom A–H (terbaru di baris 2)
                    </p>
                  </div>
                  <History className="w-4 h-4 text-slate-400 shrink-0" />
                </div>
                <div className="divide-y divide-slate-100 text-xs sm:text-sm">
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-500">Kolom A–D</span>
                    <span className="font-mono font-medium text-slate-900 text-right">
                      Waktu, Aksi, Sheet, Baris
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-500">Kolom E–F</span>
                    <span className="font-mono font-medium text-slate-900 text-right">
                      Data Sebelum &amp; Sesudah
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-500">Kolom G–H</span>
                    <span className="font-mono font-medium text-slate-900 text-right">
                      Ringkasan &amp; Status
                    </span>
                  </div>
                </div>
              </section>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 5: MESIN AI & API KEY (GEMINI & GROQ) ==================== */}
      {activeTab === 'mesin_ai' && (
        <div className="space-y-4 sm:space-y-5">
          <section className={`border rounded-2xl p-4 sm:p-6 space-y-4 ${cardClass}`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-slate-600 shrink-0" />
                  <h3 className="text-base font-semibold text-slate-900">
                    Pengaturan Mesin AI (Gemini &amp; Groq)
                  </h3>
                </div>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Atur mesin AI mana yang aktif untuk membaca teks transaksi dan
                  asisten (berlaku sekaligus untuk Web App dan Bot Telegram).
                </p>
              </div>
              {isLoadingAiSettings ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 shrink-0">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Memuat...</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => void loadAiProviderSettings()}
                  disabled={!appsScriptUrl.trim() || isSavingAiSettings}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 transition-colors self-start sm:self-center shrink-0 disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Muat Ulang</span>
                </button>
              )}
            </div>

            {!appsScriptUrl.trim() ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                Hubungkan URL Web App Apps Script terlebih dahulu untuk mengatur
                status dan API Key Gemini AI maupun Groq AI.
              </div>
            ) : aiProviderSettings && !aiProviderSettings.supported ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900 space-y-2">
                <p className="leading-relaxed">
                  Apps Script yang sedang terpasang belum mendukung pengaturan
                  ON/OFF Gemini &amp; Groq dari menu Pengaturan. Salin kode terbaru
                  lalu klik <strong>Deploy New Version</strong>.
                </p>
                <button
                  type="button"
                  onClick={onOpenWriteSetup}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-900 text-white text-xs font-semibold hover:bg-amber-800 transition-colors"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Buka Setup Apps Script</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Gemini AI Toggle Card */}
                  <div className="flex items-start justify-between gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-slate-900">
                          Gemini AI
                        </span>
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${
                            aiProviderSettings?.geminiConfigured
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {aiProviderSettings?.geminiConfigured
                            ? `Terpasang (${aiProviderSettings.geminiKeyHint || 'aktif'})`
                            : 'Key belum ada'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        Prioritas utama jika aktif. Pakai GEMINI_API_KEY di
                        Script Properties.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={aiProviderSettings?.geminiEnabled ?? true}
                      aria-label="Aktifkan atau nonaktifkan Gemini AI"
                      disabled={isSavingAiSettings || isLoadingAiSettings}
                      onClick={() =>
                        void handleToggleAiProvider(
                          'gemini',
                          !(aiProviderSettings?.geminiEnabled ?? true),
                        )
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none disabled:opacity-50 ${
                        (aiProviderSettings?.geminiEnabled ?? true)
                          ? 'bg-emerald-600'
                          : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                          (aiProviderSettings?.geminiEnabled ?? true)
                            ? 'translate-x-5'
                            : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Groq AI Toggle Card */}
                  <div className="flex items-start justify-between gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-slate-900">
                          Groq AI (Gratis)
                        </span>
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${
                            aiProviderSettings?.groqConfigured
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {aiProviderSettings?.groqConfigured
                            ? `${aiProviderSettings.groqKeyCount} key (${aiProviderSettings.groqKeyHint || 'aktif'})`
                            : 'Key belum ada'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        Cadangan otomatis jika Gemini bermasalah, atau jadi AI
                        utama bila Gemini OFF.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={aiProviderSettings?.groqEnabled ?? true}
                      aria-label="Aktifkan atau nonaktifkan Groq AI"
                      disabled={isSavingAiSettings || isLoadingAiSettings}
                      onClick={() =>
                        void handleToggleAiProvider(
                          'groq',
                          !(aiProviderSettings?.groqEnabled ?? true),
                        )
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none disabled:opacity-50 ${
                        (aiProviderSettings?.groqEnabled ?? true)
                          ? 'bg-emerald-600'
                          : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                          (aiProviderSettings?.groqEnabled ?? true)
                            ? 'translate-x-5'
                            : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Live active mode summary */}
                {aiProviderSettings && (
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
                      !aiProviderSettings.geminiEnabled &&
                      !aiProviderSettings.groqEnabled
                        ? 'border-red-200 bg-red-50 text-red-800'
                        : 'border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    {aiProviderSettings.geminiEnabled &&
                      aiProviderSettings.groqEnabled && (
                        <span>
                          <strong>Mode Aktif:</strong> Gemini AI + Groq AI (Gemini
                          diproses lebih dulu, otomatis pindah ke Groq jika kuota
                          penuh/gagal).
                        </span>
                      )}
                    {!aiProviderSettings.geminiEnabled &&
                      aiProviderSettings.groqEnabled && (
                        <span>
                          <strong>Mode Aktif:</strong> Hanya Groq AI (Gemini
                          dilewati langsung agar lebih cepat jika key Gemini sedang
                          bermasalah).
                        </span>
                      )}
                    {aiProviderSettings.geminiEnabled &&
                      !aiProviderSettings.groqEnabled && (
                        <span>
                          <strong>Mode Aktif:</strong> Hanya Gemini AI (cadangan
                          Groq dinonaktifkan).
                        </span>
                      )}
                    {!aiProviderSettings.geminiEnabled &&
                      !aiProviderSettings.groqEnabled && (
                        <span>
                          <strong>Peringatan:</strong> Kedua mesin AI sedang OFF.
                          Input teks AI di Web App &amp; Bot Telegram tidak akan
                          bisa memproses catatan sampai minimal salah satu
                          diaktifkan.
                        </span>
                      )}
                  </div>
                )}

                {aiProviderFeedback && (
                  <div
                    role={
                      aiProviderFeedback.tone === 'error' ? 'alert' : 'status'
                    }
                    className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed flex items-center gap-2 ${
                      aiProviderFeedback.tone === 'error'
                        ? 'border-red-200 bg-red-50 text-red-800'
                        : aiProviderFeedback.tone === 'warning'
                          ? 'border-amber-200 bg-amber-50 text-amber-800'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    }`}
                  >
                    {aiProviderFeedback.tone === 'success' && (
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                    )}
                    <span>{aiProviderFeedback.text}</span>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Kelola & Ganti API Key Gemini & Groq */}
          {appsScriptUrl.trim() && (
            <section className={`border rounded-2xl p-4 sm:p-6 space-y-5 ${cardClass}`}>
              <div>
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-slate-600 shrink-0" />
                  <h3 className="text-base font-semibold text-slate-900">
                    Ganti API Key Gemini &amp; Groq
                  </h3>
                </div>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  API Key disimpan aman di{' '}
                  <span className="font-mono text-slate-700">
                    Script Properties
                  </span>{' '}
                  Google Apps Script Anda (bukan di browser). Demi keamanan,
                  key lama tidak ditampilkan utuh.
                </p>
              </div>

              {/* Form Ganti Gemini API Key */}
              <form
                onSubmit={(e) => void handleSaveGeminiKey(e)}
                className="pt-4 border-t border-slate-100 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="gemini-api-key-input"
                    className="text-xs font-semibold text-slate-800"
                  >
                    Gemini API Key (<span className="font-mono">GEMINI_API_KEY</span>)
                  </label>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                      aiProviderSettings?.geminiConfigured
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {aiProviderSettings?.geminiConfigured
                      ? `Saat ini: ${aiProviderSettings.geminiKeyHint || 'Terpasang'}`
                      : 'Belum diatur'}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1 min-w-0">
                    <input
                      id="gemini-api-key-input"
                      type={showGeminiKeyInput ? 'text' : 'password'}
                      value={geminiKeyInput}
                      onChange={(e) => {
                        setGeminiKeyInput(e.target.value);
                        if (aiKeyFeedback) setAiKeyFeedback(null);
                      }}
                      autoComplete="off"
                      placeholder="Tempel GEMINI_API_KEY baru (AIza... / AQ....)"
                      className={`w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-11 py-2.5 min-h-[42px] text-base sm:text-xs font-mono text-slate-900 placeholder:text-slate-400 ${accent.ringFocusClass} focus:outline-none`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowGeminiKeyInput((v) => !v)}
                      aria-label={
                        showGeminiKeyInput
                          ? 'Sembunyikan Gemini API Key'
                          : 'Tampilkan Gemini API Key'
                      }
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg"
                    >
                      {showGeminiKeyInput ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="submit"
                      disabled={isSavingAiKey !== null || !geminiKeyInput.trim()}
                      className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] text-xs font-semibold rounded-xl transition-colors whitespace-nowrap disabled:opacity-50 ${accent.primaryBtnClass}`}
                    >
                      {isSavingAiKey === 'gemini' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      <span>Simpan Gemini</span>
                    </button>
                    {aiProviderSettings?.geminiConfigured && (
                      <button
                        type="button"
                        disabled={isSavingAiKey !== null}
                        onClick={() => void handleClearGeminiKey()}
                        title="Hapus GEMINI_API_KEY"
                        aria-label="Hapus GEMINI_API_KEY"
                        className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-500 hover:text-red-700 hover:bg-red-50 hover:border-red-200 transition-colors disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </form>

              {/* Form Ganti Groq API Key */}
              <form
                onSubmit={(e) => void handleSaveGroqKey(e)}
                className="pt-4 border-t border-slate-100 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="groq-api-key-input"
                    className="text-xs font-semibold text-slate-800"
                  >
                    Groq API Key (<span className="font-mono">GROQ_API_KEY</span>)
                  </label>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                      aiProviderSettings?.groqConfigured
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {aiProviderSettings?.groqConfigured
                      ? `Saat ini: ${aiProviderSettings.groqKeyCount} key (${aiProviderSettings.groqKeyHint || 'terpasang'})`
                      : 'Belum diatur'}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1 min-w-0">
                    <input
                      id="groq-api-key-input"
                      type={showGroqKeyInput ? 'text' : 'password'}
                      value={groqKeyInput}
                      onChange={(e) => {
                        setGroqKeyInput(e.target.value);
                        if (aiKeyFeedback) setAiKeyFeedback(null);
                      }}
                      autoComplete="off"
                      placeholder="Tempel GROQ_API_KEY baru (gsk_..., pisah koma jika >1)"
                      className={`w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-11 py-2.5 min-h-[42px] text-base sm:text-xs font-mono text-slate-900 placeholder:text-slate-400 ${accent.ringFocusClass} focus:outline-none`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowGroqKeyInput((v) => !v)}
                      aria-label={
                        showGroqKeyInput
                          ? 'Sembunyikan Groq API Key'
                          : 'Tampilkan Groq API Key'
                      }
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg"
                    >
                      {showGroqKeyInput ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="submit"
                      disabled={isSavingAiKey !== null || !groqKeyInput.trim()}
                      className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] text-xs font-semibold rounded-xl transition-colors whitespace-nowrap disabled:opacity-50 ${accent.primaryBtnClass}`}
                    >
                      {isSavingAiKey === 'groq' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      <span>Simpan Groq</span>
                    </button>
                    {aiProviderSettings?.groqConfigured && (
                      <button
                        type="button"
                        disabled={isSavingAiKey !== null}
                        onClick={() => void handleClearGroqKey()}
                        title="Hapus GROQ_API_KEY"
                        aria-label="Hapus GROQ_API_KEY"
                        className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-500 hover:text-red-700 hover:bg-red-50 hover:border-red-200 transition-colors disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Tips: Anda bisa mengisi 1 key atau beberapa key Groq sekaligus
                  dipisahkan koma untuk cadangan kuota otomatis.
                </p>
              </form>

              {aiKeyFeedback && (
                <div
                  role={aiKeyFeedback.tone === 'error' ? 'alert' : 'status'}
                  className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed flex items-center gap-2 ${
                    aiKeyFeedback.tone === 'error'
                      ? 'border-red-200 bg-red-50 text-red-800'
                      : aiKeyFeedback.tone === 'warning'
                        ? 'border-amber-200 bg-amber-50 text-amber-800'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  }`}
                >
                  {aiKeyFeedback.tone === 'success' && (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                  )}
                  <span>{aiKeyFeedback.text}</span>
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* ==================== TAB 5B: KONFIGURASI BOT TELEGRAM ==================== */}
      {activeTab === 'telegram' && (
        <section className={`border rounded-2xl p-4 sm:p-6 space-y-5 ${cardClass}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Send className="w-4 h-4 text-slate-600 shrink-0" />
                <h3 className="text-base font-semibold text-slate-900">
                  Konfigurasi Bot Telegram
                </h3>
              </div>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Ganti Token Bot Telegram dan daftar Chat ID yang diizinkan
                langsung dari sini tanpa perlu membuka Script Properties.
              </p>
            </div>
            {appsScriptUrl.trim() && (
              <button
                type="button"
                onClick={() => void loadTelegramSettings()}
                disabled={isLoadingTelegramSettings || isSavingTelegram !== null}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 transition-colors self-start sm:self-center shrink-0 disabled:opacity-50"
              >
                {isLoadingTelegramSettings ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="w-3.5 h-3.5" />
                )}
                <span>Muat Ulang</span>
              </button>
            )}
          </div>

          {!appsScriptUrl.trim() ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              Hubungkan URL Web App Apps Script terlebih dahulu untuk mengatur
              Token &amp; Chat ID Bot Telegram.
            </div>
          ) : telegramSettings && !telegramSettings.supported ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900 space-y-2">
              <p className="leading-relaxed">
                Apps Script yang sedang terpasang belum mendukung ganti Token
                &amp; Chat ID Bot Telegram dari menu Pengaturan. Salin kode
                terbaru lalu klik <strong>Deploy New Version</strong>.
              </p>
              <button
                type="button"
                onClick={onOpenWriteSetup}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-900 text-white text-xs font-semibold hover:bg-amber-800 transition-colors"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Buka Setup Apps Script</span>
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Status badges */}
              {telegramSettings && (
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span
                    className={`inline-flex items-center px-2.5 py-1 rounded-lg font-semibold ${
                      telegramSettings.telegramConfigured
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {telegramSettings.telegramConfigured
                      ? `Token terpasang (${telegramSettings.telegramTokenHint})`
                      : 'Token Bot belum diatur'}
                  </span>
                  <span
                    className={`inline-flex items-center px-2.5 py-1 rounded-lg font-semibold ${
                      telegramSettings.telegramChatCount > 0
                        ? 'bg-sky-100 text-sky-800'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {telegramSettings.telegramChatCount > 0
                      ? `${telegramSettings.telegramChatCount} Chat ID diizinkan`
                      : 'Chat ID belum diisi'}
                  </span>
                  <span
                    className={`inline-flex items-center px-2.5 py-1 rounded-lg font-semibold ${
                      telegramSettings.telegramPollingActive ||
                      telegramSettings.telegramWebhookConfigured
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {telegramSettings.telegramWebhookConfigured
                      ? 'Mode: Webhook Aktif'
                      : telegramSettings.telegramPollingActive
                        ? 'Mode: Polling Aktif'
                        : 'Trigger Polling belum aktif'}
                  </span>
                </div>
              )}

              {/* Form 1: Token Bot Telegram */}
              <form
                onSubmit={(e) => void handleSaveTelegramToken(e)}
                className="pt-4 border-t border-slate-100 space-y-2.5"
              >
                <label
                  htmlFor="telegram-bot-token-input"
                  className="block text-xs font-semibold text-slate-800"
                >
                  Token Bot Telegram (<span className="font-mono">TELEGRAM_BOT_TOKEN</span>)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1 min-w-0">
                    <input
                      id="telegram-bot-token-input"
                      type={showTelegramTokenInput ? 'text' : 'password'}
                      value={telegramTokenInput}
                      onChange={(e) => {
                        setTelegramTokenInput(e.target.value);
                        if (telegramFeedback) setTelegramFeedback(null);
                      }}
                      autoComplete="off"
                      placeholder="Tempel Token Bot baru dari @BotFather (123456:AAH...)"
                      className={`w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-11 py-2.5 min-h-[42px] text-base sm:text-xs font-mono text-slate-900 placeholder:text-slate-400 ${accent.ringFocusClass} focus:outline-none`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowTelegramTokenInput((v) => !v)}
                      aria-label={
                        showTelegramTokenInput
                          ? 'Sembunyikan Token Bot'
                          : 'Tampilkan Token Bot'
                      }
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg"
                    >
                      {showTelegramTokenInput ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="submit"
                      disabled={
                        isSavingTelegram !== null || !telegramTokenInput.trim()
                      }
                      className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] text-xs font-semibold rounded-xl transition-colors whitespace-nowrap disabled:opacity-50 ${accent.primaryBtnClass}`}
                    >
                      {isSavingTelegram === 'token' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      <span>Simpan Token</span>
                    </button>
                    {telegramSettings?.telegramConfigured && (
                      <button
                        type="button"
                        disabled={isSavingTelegram !== null}
                        onClick={() => void handleClearTelegramToken()}
                        title="Hapus TELEGRAM_BOT_TOKEN"
                        aria-label="Hapus TELEGRAM_BOT_TOKEN"
                        className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-500 hover:text-red-700 hover:bg-red-50 hover:border-red-200 transition-colors disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Token otomatis diverifikasi ke server Telegram sebelum
                  disimpan. Token lama tidak ditampilkan utuh demi keamanan.
                </p>
              </form>

              {/* Form 2: Chat ID yang Diizinkan */}
              <form
                onSubmit={(e) => void handleSaveTelegramChatIds(e)}
                className="pt-4 border-t border-slate-100 space-y-2.5"
              >
                <label
                  htmlFor="telegram-chat-ids-input"
                  className="block text-xs font-semibold text-slate-800"
                >
                  Chat ID yang Diizinkan (<span className="font-mono">TELEGRAM_ALLOWED_CHAT_ID</span>)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="telegram-chat-ids-input"
                    type="text"
                    value={telegramChatIdsInput}
                    onChange={(e) => {
                      setTelegramChatIdsInput(e.target.value);
                      if (telegramFeedback) setTelegramFeedback(null);
                    }}
                    placeholder="Contoh: 123456789 atau 123456789, 987654321"
                    className={`flex-1 min-w-0 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[42px] text-base sm:text-xs font-mono text-slate-900 placeholder:text-slate-400 ${accent.ringFocusClass} focus:outline-none`}
                  />
                  <button
                    type="submit"
                    disabled={isSavingTelegram !== null}
                    className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${accent.primaryBtnClass}`}
                  >
                    {isSavingTelegram === 'chatIds' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    <span>Simpan Chat ID</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Jika ada lebih dari satu pengguna (misalnya HP Suami &amp; HP
                  Istri), pisahkan masing-masing Chat ID dengan tanda koma.
                </p>
              </form>

              {telegramFeedback && (
                <div
                  role={telegramFeedback.tone === 'error' ? 'alert' : 'status'}
                  className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed flex items-center gap-2 ${
                    telegramFeedback.tone === 'error'
                      ? 'border-red-200 bg-red-50 text-red-800'
                      : telegramFeedback.tone === 'warning'
                        ? 'border-amber-200 bg-amber-50 text-amber-800'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  }`}
                >
                  {telegramFeedback.tone === 'success' && (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                  )}
                  <span>{telegramFeedback.text}</span>
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  Belum mengaktifkan trigger polling / webhook Bot Telegram?
                </span>
                <button
                  type="button"
                  onClick={onOpenWriteSetup}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold transition-colors"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Panduan Setup Bot</span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ==================== TAB 6: RIWAYAT LOG PERUBAHAN ==================== */}
      {activeTab === 'log' && (
        <section className={`border rounded-2xl p-4 sm:p-6 ${cardClass}`}>
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-200">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-slate-900">
                  Riwayat Log Perubahan ({filteredLogs.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  Setiap perubahan data disimpan lengkap di sheet{' '}
                  <span className="font-mono font-medium text-slate-700">
                    {bootstrap?.logTabTitle || 'LogData'}
                  </span>{' '}
                  dengan entri terbaru paling atas.
                </p>
              </div>

              <div
                role="tablist"
                aria-label="Filter jenis log perubahan"
                className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0"
              >
                {LOG_FILTER_TABS.map((tab) => {
                  const active = logFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setLogFilter(tab.key);
                        setShowAllLogs(false);
                      }}
                      className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs font-semibold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {filteredLogs.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-500">
                {logEntries.length === 0
                  ? 'Belum ada catatan pada sheet LogData.'
                  : 'Tidak ada catatan log untuk filter yang dipilih.'}
              </div>
            ) : (
              <>
                <div className="divide-y divide-slate-200">
                  {visibleLogs.map((entry, idx) => {
                    const actionLower = entry.action.toLowerCase();
                    const actionColorClass = actionLower.includes('hapus')
                      ? 'text-red-700'
                      : actionLower.includes('tambah')
                        ? 'text-emerald-700'
                        : actionLower.includes('pulihkan')
                          ? 'text-amber-700'
                          : actionLower.includes('edit')
                            ? 'text-[#1E3A8A]'
                            : 'text-slate-800';
                    const canRestore = isRestorableLogEntry(entry);

                    return (
                      <div
                        key={`${entry.rowIndex}-${entry.timestamp}-${idx}`}
                        className="py-3.5 space-y-2"
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
                            <span className={`font-semibold ${actionColorClass}`}>
                              {entry.action}
                            </span>
                            {entry.sheetTarget && (
                              <>
                                <span
                                  className="text-slate-300"
                                  aria-hidden="true"
                                >
                                  ·
                                </span>
                                <span className="font-mono text-slate-700">
                                  {entry.sheetTarget}
                                </span>
                              </>
                            )}
                            {entry.rowTarget && (
                              <>
                                <span
                                  className="text-slate-300"
                                  aria-hidden="true"
                                >
                                  ·
                                </span>
                                <span className="text-slate-500">
                                  {entry.rowTarget}
                                </span>
                              </>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                            <span className="font-mono tabular-nums">
                              {entry.timestamp || '-'}
                            </span>
                            {entry.statusSource && (
                              <>
                                <span
                                  className="text-slate-300"
                                  aria-hidden="true"
                                >
                                  ·
                                </span>
                                <span className="text-slate-600 font-medium break-words">
                                  {entry.statusSource}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        {entry.summary && (
                          <p className="text-sm font-medium text-slate-900 break-words">
                            {entry.summary}
                          </p>
                        )}

                        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-1 text-xs text-slate-600 flex-1 min-w-0">
                            <div className="break-words">
                              <span className="font-semibold text-slate-500">
                                Sebelum:{' '}
                              </span>
                              <span>{entry.previousData || '(tidak ada)'}</span>
                            </div>
                            <div className="break-words">
                              <span className="font-semibold text-slate-500">
                                Sesudah:{' '}
                              </span>
                              <span>{entry.newData || '(tidak ada)'}</span>
                            </div>
                          </div>

                          {canRestore && (
                            <button
                              type="button"
                              onClick={() => {
                                setRestoreError(null);
                                setRestoreTarget(entry);
                              }}
                              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold border rounded-xl transition-colors whitespace-nowrap shrink-0 self-start sm:self-end ${accent.softBadgeClass}`}
                            >
                              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {actionLower.includes('hapus')
                                  ? 'Pulihkan Data'
                                  : 'Kembalikan Sebelumnya'}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {filteredLogs.length > 12 && (
                  <div className="pt-3 border-t border-slate-100 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setShowAllLogs((prev) => !prev)}
                      className="px-4 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                    >
                      {showAllLogs
                        ? 'Tampilkan 12 Log Terbaru'
                        : `Tampilkan Semua (${filteredLogs.length} Log)`}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
      )}
    </>
  );

  const restoreModalBody = restoreTarget ? (
    <>
      <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-2.5 mb-0.5 sm:hidden shrink-0" />

      <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <RotateCcw className={`w-5 h-5 ${accent.textClass} shrink-0`} />
          <h3
            id="restore-log-title"
            className="text-base font-semibold text-slate-900 truncate"
          >
            Konfirmasi Pulihkan Data
          </h3>
        </div>
        <button
          type="button"
          disabled={isRestoring}
          onClick={() => setRestoreTarget(null)}
          aria-label="Tutup dialog pulihkan"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl transition-colors disabled:opacity-50"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-4 sm:px-6 py-4 sm:py-5 space-y-3.5 overflow-y-auto text-sm">
        <p className="text-slate-600 leading-relaxed">
          {restoreTarget.action === 'Hapus Transaksi'
            ? 'Data yang sebelumnya dihapus akan ditambahkan kembali ke Google Sheets:'
            : 'Baris terkait pada Google Sheets akan dikembalikan ke versi sebelum perubahan:'}
        </p>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500">
            <span className="font-semibold text-slate-800">
              {restoreTarget.sheetTarget}
            </span>
            <span className="font-mono">{restoreTarget.timestamp}</span>
          </div>
          <div className="pt-2 border-t border-slate-200 space-y-1">
            <div className="font-semibold text-slate-700">
              Data yang akan dipulihkan:
            </div>
            <div className="text-slate-900 font-medium break-words">
              {restoreTarget.previousData}
            </div>
          </div>
        </div>

        {restoreError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 break-words"
          >
            {restoreError}
          </div>
        )}
      </div>

      <div className="px-4 sm:px-6 py-4 pb-safe bg-slate-50 border-t border-slate-200 grid grid-cols-2 sm:flex items-center justify-end gap-2.5 shrink-0">
        <button
          type="button"
          disabled={isRestoring}
          onClick={() => setRestoreTarget(null)}
          className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors disabled:opacity-50"
        >
          Batal
        </button>
        <button
          type="button"
          disabled={isRestoring}
          onClick={() => void handleConfirmRestore()}
          className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold rounded-xl transition-colors disabled:opacity-60 ${accent.primaryBtnClass}`}
        >
          {isRestoring ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Check className="w-4 h-4" />
          )}
          <span>{isRestoring ? 'Memulihkan...' : 'Ya, Pulihkan'}</span>
        </button>
      </div>
    </>
  ) : null;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Unified Settings Header & Sub-Navigation */}
      <section className={`border rounded-2xl p-4 sm:p-5 space-y-4 ${cardClass}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight truncate">
              Pengaturan Aplikasi &amp; Sheet
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {bootstrap
                ? `${bootstrap.spreadsheetTitle} · ${writeStatusLabel}`
                : writeStatusLabel}
            </p>
          </div>

          {lockStatus?.settingsLockEnabled !== false && (
            <button
              type="button"
              onClick={onLock}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-xl transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Kunci Pengaturan</span>
            </button>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Bagian Pengaturan"
          className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto sm:flex-wrap"
        >
          {subTabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`relative inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 flex-1 sm:flex-none ${
                  active
                    ? 'text-slate-900 font-semibold'
                    : 'text-slate-600 font-medium hover:text-slate-900'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="settings-subtab"
                    transition={SPRING_PILL}
                    className="absolute inset-0 bg-white rounded-lg shadow-xs"
                  />
                )}
                <span
                  className={`relative z-10 ${
                    active ? accent.textClass : 'text-slate-400'
                  }`}
                >
                  {tab.icon}
                </span>
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={TRANSITION_VIEW}
        >
          {tabPanels}
        </motion.div>
      </AnimatePresence>

      {/* Restore Log Confirmation Modal */}
      <AnimatePresence>
        {restoreTarget && (
          <motion.div
            key="restore-log-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="restore-log-title"
          >
            <motion.div
              key="restore-log-panel"
              initial={{ opacity: 0, y: 20, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.985 }}
              transition={SPRING_SHEET}
              className="bg-white border border-slate-200 rounded-t-3xl sm:rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl max-h-[88dvh] flex flex-col"
            >
              {restoreModalBody}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Delete or Reset AI Rule Confirmation Modal */}
      <AnimatePresence>
        {(deleteAiRuleTarget || confirmResetAiRules) && (
          <motion.div
            key="ai-rule-confirm-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ai-rule-confirm-title"
          >
            <motion.div
              key="ai-rule-confirm-panel"
              initial={{ opacity: 0, y: 20, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.985 }}
              transition={SPRING_SHEET}
              className="bg-white border border-slate-200 rounded-t-3xl sm:rounded-2xl max-w-md w-full overflow-hidden shadow-2xl flex flex-col"
            >
              <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-2.5 mb-0.5 sm:hidden shrink-0" />
              <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                <h3
                  id="ai-rule-confirm-title"
                  className="text-base font-semibold text-slate-900 truncate"
                >
                  {deleteAiRuleTarget
                    ? 'Hapus Aturan AI'
                    : 'Reset ke Aturan Bawaan'}
                </h3>
                <button
                  type="button"
                  disabled={isProcessingAiRuleModal}
                  onClick={() => {
                    setDeleteAiRuleTarget(null);
                    setConfirmResetAiRules(false);
                  }}
                  aria-label="Tutup dialog"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="px-4 sm:px-6 py-4 space-y-2 text-sm text-slate-600 leading-relaxed">
                {deleteAiRuleTarget ? (
                  <>
                    <p>
                      Hapus aturan{' '}
                      <strong className="text-slate-900">
                        {deleteAiRuleTarget.title}
                      </strong>{' '}
                      dari sheet ATURAN_AI?
                    </p>
                    <p className="text-xs text-slate-500">
                      Jika hanya ingin menonaktifkan sementara, gunakan tombol
                      geser ON/OFF tanpa menghapusnya.
                    </p>
                  </>
                ) : (
                  <p>
                    Semua aturan saat ini akan diganti kembali ke 5 aturan
                    bawaan standar aplikasi (Pemisahan Item, Perkalian @/-an,
                    Prioritas Penerima, Tanggal Kontekstual, dan Gaya Alasan).
                  </p>
                )}
              </div>
              <div className="px-4 sm:px-6 py-4 pb-safe bg-slate-50 border-t border-slate-200 grid grid-cols-2 sm:flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={isProcessingAiRuleModal}
                  onClick={() => {
                    setDeleteAiRuleTarget(null);
                    setConfirmResetAiRules(false);
                  }}
                  className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isProcessingAiRuleModal}
                  onClick={() =>
                    void (deleteAiRuleTarget
                      ? handleConfirmDeleteAiRule()
                      : handleConfirmResetAiRules())
                  }
                  className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white rounded-xl transition-colors disabled:opacity-60 ${
                    deleteAiRuleTarget
                      ? 'bg-red-600 hover:bg-red-700'
                      : accent.primaryBtnClass
                  }`}
                >
                  {isProcessingAiRuleModal && (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  )}
                  <span>
                    {deleteAiRuleTarget ? 'Ya, Hapus' : 'Ya, Reset'}
                  </span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
