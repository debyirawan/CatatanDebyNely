import { isLegacyAppsScriptError, postToAppsScript } from './appsScriptClient';

let inMemorySessionToken: string | null = null;
let inMemoryAuthenticated = false;
let inMemoryExpiresAt: number | null = null;
let inMemorySettingsLockEnabled = true;
let sessionExpiredHandler: (() => void) | null = null;

export interface SessionStatusResponse {
  authenticated: boolean;
  loginEnabled: boolean;
  settingsLockEnabled: boolean;
  expiresAt?: number;
}

export function setSessionExpiredHandler(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

export function getInMemorySessionToken(): string | null {
  return inMemorySessionToken;
}

export function clearInMemorySessionToken(): void {
  inMemorySessionToken = null;
  inMemoryAuthenticated = false;
  inMemoryExpiresAt = null;
}

export function notifySessionExpired(): void {
  clearInMemorySessionToken();
  sessionExpiredHandler?.();
}

export async function checkSessionStatus(
  appsScriptUrl?: string,
): Promise<SessionStatusResponse> {
  if (
    inMemoryAuthenticated &&
    inMemoryExpiresAt !== null &&
    Date.now() < inMemoryExpiresAt
  ) {
    return {
      authenticated: true,
      loginEnabled: true,
      settingsLockEnabled: inMemorySettingsLockEnabled,
      expiresAt: inMemoryExpiresAt,
    };
  }
  clearInMemorySessionToken();

  try {
    const data = await postToAppsScript<{
      ok?: boolean;
      loginEnabled?: boolean;
      settingsLockEnabled?: boolean;
      unauthorized?: boolean;
    }>(appsScriptUrl, {
      action: 'getAuthStatus',
    });

    if (data.ok === true) {
      inMemorySettingsLockEnabled = data.settingsLockEnabled !== false;
      if (data.loginEnabled === false) {
        inMemoryAuthenticated = true;
        inMemorySessionToken = null;
        inMemoryExpiresAt = null;
        return {
          authenticated: true,
          loginEnabled: false,
          settingsLockEnabled: inMemorySettingsLockEnabled,
        };
      }
      return {
        authenticated: false,
        loginEnabled: true,
        settingsLockEnabled: inMemorySettingsLockEnabled,
      };
    }
  } catch {
    // Fail closed if Apps Script is unreachable or legacy
  }

  return {
    authenticated: false,
    loginEnabled: true,
    settingsLockEnabled: true,
  };
}

export async function loginWithPassword(
  password: string,
  appsScriptUrl: string,
  sessionDurationMinutes = 60,
): Promise<{ expiresAt: number }> {
  if (!password.trim() || password.length > 256) {
    throw new Error('Sandi wajib diisi (maksimal 256 karakter).');
  }

  const safeMinutes = Math.min(
    10080,
    Math.max(5, Math.round(Number(sessionDurationMinutes) || 60)),
  );

  const data = await postToAppsScript<{
    ok?: boolean;
    token?: string;
    expiresAt?: number;
    sessionDurationMinutes?: number;
    error?: string;
  }>(appsScriptUrl, {
    action: 'verifyPassword',
    password,
    sessionDurationMinutes: safeMinutes,
  });

  if (data.ok !== true) {
    const errMsg = String(data.error || '');
    if (isLegacyAppsScriptError(errMsg)) {
      throw new Error(
        'Verifikasi sandi pada Google Apps Script belum aktif. Pastikan kode Apps Script terbaru sudah dipasang dan di-deploy.',
      );
    }
    throw new Error(errMsg || 'Sandi yang Anda masukkan salah.');
  }

  const requestedExpiresAt = Date.now() + safeMinutes * 60_000;
  const serverExpiresAt =
    typeof data.expiresAt === 'number' && Number.isFinite(data.expiresAt)
      ? data.expiresAt
      : requestedExpiresAt;
  const expiresAt =
    typeof data.sessionDurationMinutes === 'number'
      ? serverExpiresAt
      : Math.min(serverExpiresAt, requestedExpiresAt);

  inMemorySessionToken = typeof data.token === 'string' ? data.token : null;
  inMemoryAuthenticated = true;
  inMemoryExpiresAt = expiresAt;

  return { expiresAt };
}

export async function logoutSession(): Promise<void> {
  clearInMemorySessionToken();
}

export async function changePasswordInAppsScript(
  currentPassword: string,
  newPassword: string,
  appsScriptUrl: string,
  sessionDurationMinutes = 60,
): Promise<{ expiresAt: number }> {
  if (!currentPassword.trim()) {
    throw new Error('Masukkan sandi saat ini terlebih dahulu.');
  }
  const trimmedNew = newPassword.trim();
  if (trimmedNew.length < 4 || trimmedNew.length > 128) {
    throw new Error('Sandi baru harus terdiri dari 4 hingga 128 karakter.');
  }

  const safeMinutes = Math.min(
    10080,
    Math.max(5, Math.round(Number(sessionDurationMinutes) || 60)),
  );

  const data = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    token?: string;
    expiresAt?: number;
    sessionDurationMinutes?: number;
    error?: string;
  }>(appsScriptUrl, {
    action: 'changePassword',
    token: getInMemorySessionToken(),
    currentPassword,
    newPassword: trimmedNew,
    sessionDurationMinutes: safeMinutes,
  });

  if (data.unauthorized) {
    notifySessionExpired();
    throw new Error(
      data.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (data.ok !== true) {
    const rawErr = String(data.error || '');
    if (isLegacyAppsScriptError(rawErr)) {
      throw new Error(
        'Fitur ubah sandi memerlukan kode Apps Script terbaru. Salin kode dari menu "Setup Apps Script" lalu Deploy New Version.',
      );
    }
    throw new Error(rawErr || 'Gagal mengubah sandi masuk.');
  }

  const requestedExpiresAt = Date.now() + safeMinutes * 60_000;
  const serverExpiresAt =
    typeof data.expiresAt === 'number' && Number.isFinite(data.expiresAt)
      ? data.expiresAt
      : requestedExpiresAt;
  const expiresAt =
    typeof data.sessionDurationMinutes === 'number'
      ? serverExpiresAt
      : Math.min(serverExpiresAt, requestedExpiresAt);

  if (typeof data.token === 'string' && data.token) {
    inMemorySessionToken = data.token;
  }
  inMemoryAuthenticated = true;
  inMemoryExpiresAt = expiresAt;

  return { expiresAt };
}

export async function updateSessionDurationInAppsScript(
  minutes: number,
  appsScriptUrl: string,
): Promise<{
  expiresAt: number;
  syncedToServer: boolean;
  requiresAppsScriptUpdate?: boolean;
}> {
  const safeMinutes = Math.min(
    10080,
    Math.max(5, Math.round(Number(minutes) || 60)),
  );
  const requestedExpiresAt = Date.now() + safeMinutes * 60_000;

  const data = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    token?: string;
    expiresAt?: number;
    error?: string;
  }>(appsScriptUrl, {
    action: 'updateSessionDuration',
    token: getInMemorySessionToken(),
    minutes: safeMinutes,
  });

  if (data.unauthorized) {
    notifySessionExpired();
    throw new Error(
      data.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (data.ok === true) {
    const serverExpiresAt =
      typeof data.expiresAt === 'number' && Number.isFinite(data.expiresAt)
        ? data.expiresAt
        : requestedExpiresAt;
    if (typeof data.token === 'string' && data.token) {
      inMemorySessionToken = data.token;
    }
    inMemoryAuthenticated = true;
    inMemoryExpiresAt = serverExpiresAt;
    return { expiresAt: serverExpiresAt, syncedToServer: true };
  }

  const rawErr = String(data.error || '');
  if (isLegacyAppsScriptError(rawErr)) {
    const capped = Math.min(
      inMemoryExpiresAt ?? Date.now() + 3600_000,
      requestedExpiresAt,
    );
    inMemoryExpiresAt = capped;
    return {
      expiresAt: capped,
      syncedToServer: false,
      requiresAppsScriptUpdate: safeMinutes > 60,
    };
  }

  throw new Error(rawErr || 'Gagal memperbarui waktu sesi logout.');
}

export interface UpdateAuthModeResult {
  loginEnabled: boolean;
  expiresAt: number | null;
}

export class AuthSetupPasswordRequiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthSetupPasswordRequiredError';
  }
}

export async function updateAuthModeInAppsScript(
  params: {
    enabled: boolean;
    currentPassword?: string;
    newPassword?: string;
    sessionDurationMinutes?: number;
  },
  appsScriptUrl: string,
): Promise<UpdateAuthModeResult> {
  const safeMinutes = Math.min(
    10080,
    Math.max(5, Math.round(Number(params.sessionDurationMinutes) || 60)),
  );

  if (!params.enabled && !String(params.currentPassword || '').trim()) {
    throw new Error(
      'Masukkan sandi saat ini terlebih dahulu untuk menonaktifkan fitur login.',
    );
  }

  const data = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    needsPasswordSetup?: boolean;
    loginEnabled?: boolean;
    token?: string;
    expiresAt?: number;
    error?: string;
  }>(appsScriptUrl, {
    action: 'updateAuthMode',
    token: getInMemorySessionToken(),
    enabled: params.enabled,
    currentPassword: params.currentPassword,
    newPassword: params.newPassword,
    sessionDurationMinutes: safeMinutes,
  });

  if (data.unauthorized) {
    notifySessionExpired();
    throw new Error(
      data.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (data.needsPasswordSetup) {
    throw new AuthSetupPasswordRequiredError(
      data.error ||
        'Sandi masuk belum diatur di Apps Script. Buat sandi baru minimal 4 karakter.',
    );
  }

  if (data.ok !== true) {
    const rawErr = String(data.error || '');
    if (isLegacyAppsScriptError(rawErr)) {
      throw new Error(
        'Pengaturan nonaktifkan/aktifkan login memerlukan kode Apps Script terbaru. Salin kode dari menu "Setup Apps Script" lalu Deploy New Version.',
      );
    }
    throw new Error(rawErr || 'Gagal mengubah pengaturan fitur login.');
  }

  if (params.enabled) {
    const fallbackExpiresAt = Date.now() + safeMinutes * 60_000;
    const expiresAt =
      typeof data.expiresAt === 'number' && Number.isFinite(data.expiresAt)
        ? data.expiresAt
        : fallbackExpiresAt;
    if (typeof data.token === 'string' && data.token) {
      inMemorySessionToken = data.token;
    }
    inMemoryAuthenticated = true;
    inMemoryExpiresAt = expiresAt;
    return { loginEnabled: true, expiresAt };
  }

  inMemorySessionToken = null;
  inMemoryAuthenticated = true;
  inMemoryExpiresAt = null;
  return { loginEnabled: false, expiresAt: null };
}

const LOCAL_SETTINGS_PASS_KEY = 'bukukas_settings_pass_hash_v1';

interface LocalSettingsHashRecord {
  salt: string;
  hash: string;
}

function loadLocalSettingsHash(): LocalSettingsHashRecord | null {
  try {
    const raw = localStorage.getItem(LOCAL_SETTINGS_PASS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalSettingsHashRecord>;
    if (
      typeof parsed.salt === 'string' &&
      parsed.salt &&
      typeof parsed.hash === 'string' &&
      parsed.hash
    ) {
      return { salt: parsed.salt, hash: parsed.hash };
    }
    return null;
  } catch {
    return null;
  }
}

function clearLocalSettingsHash(): void {
  try {
    localStorage.removeItem(LOCAL_SETTINGS_PASS_KEY);
  } catch {
    // ignore storage failures
  }
}

async function computeSaltedSha256(salt: string, secret: string): Promise<string> {
  const input = `${salt}:${secret}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `fb-${(h1 >>> 0).toString(16)}-${(h2 >>> 0).toString(16)}`;
}

async function saveLocalSettingsHash(password: string): Promise<void> {
  const saltBytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(saltBytes);
  } else {
    for (let i = 0; i < saltBytes.length; i++) {
      saltBytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const salt = Array.from(saltBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const hash = await computeSaltedSha256(salt, password);
  try {
    localStorage.setItem(
      LOCAL_SETTINGS_PASS_KEY,
      JSON.stringify({ salt, hash }),
    );
  } catch {
    throw new Error('Gagal menyimpan sandi pengaturan di penyimpanan browser.');
  }
}

async function verifyLocalSettingsHash(
  password: string,
  record: LocalSettingsHashRecord,
): Promise<boolean> {
  const candidate = await computeSaltedSha256(record.salt, password);
  if (candidate.length !== record.hash.length) return false;
  let diff = 0;
  for (let i = 0; i < candidate.length; i++) {
    diff |= candidate.charCodeAt(i) ^ record.hash.charCodeAt(i);
  }
  return diff === 0;
}

export interface SettingsLockStatus {
  settingsLockEnabled: boolean;
  requiresSetup: boolean;
  hasCustomSettingsPassword: boolean;
  hasDashboardPassword: boolean;
  serverHasCustomSettingsPassword: boolean;
  localHasCustomSettingsPassword: boolean;
}

export class SettingsLockSetupPasswordRequiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SettingsLockSetupPasswordRequiredError';
  }
}

export async function checkSettingsLockStatus(
  appsScriptUrl?: string,
): Promise<SettingsLockStatus> {
  const localRecord = loadLocalSettingsHash();
  const localHas = Boolean(localRecord);
  let hasDashboardPassword = true;
  let serverHasCustom = false;
  let settingsLockEnabled = true;

  try {
    const data = await postToAppsScript<{
      ok?: boolean;
      settingsLockEnabled?: boolean;
      passwordConfigured?: boolean;
      settingsPasswordConfigured?: boolean;
    }>(appsScriptUrl, { action: 'getAuthStatus' });

    if (data.ok === true) {
      settingsLockEnabled = data.settingsLockEnabled !== false;
      hasDashboardPassword = data.passwordConfigured !== false;
      serverHasCustom = data.settingsPasswordConfigured === true;
      inMemorySettingsLockEnabled = settingsLockEnabled;
    }
  } catch {
    // Keep conservative default if network check fails
  }

  const hasCustom = serverHasCustom || localHas;
  const requiresSetup = settingsLockEnabled && !hasCustom && !hasDashboardPassword;

  return {
    settingsLockEnabled,
    requiresSetup,
    hasCustomSettingsPassword: hasCustom,
    hasDashboardPassword,
    serverHasCustomSettingsPassword: serverHasCustom,
    localHasCustomSettingsPassword: localHas,
  };
}

export async function verifySettingsEntryPassword(
  password: string,
  appsScriptUrl: string,
): Promise<{ mode: 'custom' | 'dashboard' | 'disabled' }> {
  const status = await checkSettingsLockStatus(appsScriptUrl);
  if (!status.settingsLockEnabled) {
    return { mode: 'disabled' };
  }

  const trimmed = password.trim();
  if (!trimmed || password.length > 256) {
    throw new Error('Masukkan sandi pengaturan terlebih dahulu.');
  }

  if (status.requiresSetup) {
    throw new Error(
      'Sandi pengaturan belum dibuat. Buat sandi baru terlebih dahulu.',
    );
  }

  if (status.serverHasCustomSettingsPassword) {
    const res = await postToAppsScript<{
      ok?: boolean;
      unauthorized?: boolean;
      mode?: 'custom' | 'dashboard';
      error?: string;
    }>(appsScriptUrl, {
      action: 'verifySettingsPassword',
      token: getInMemorySessionToken(),
      password,
    });

    if (res.unauthorized) {
      notifySessionExpired();
      throw new Error(
        res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
      );
    }

    if (res.ok === true) {
      clearLocalSettingsHash();
      return { mode: res.mode || 'custom' };
    }
    throw new Error(res.error || 'Sandi pengaturan yang Anda masukkan salah.');
  }

  const localRecord = loadLocalSettingsHash();
  if (localRecord) {
    const matched = await verifyLocalSettingsHash(password, localRecord);
    if (!matched) {
      throw new Error('Sandi pengaturan yang Anda masukkan salah.');
    }
    return { mode: 'custom' };
  }

  const res = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    needsSettingsPasswordSetup?: boolean;
    mode?: 'custom' | 'dashboard';
    error?: string;
  }>(appsScriptUrl, {
    action: 'verifySettingsPassword',
    token: getInMemorySessionToken(),
    password,
  });

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (res.ok === true) {
    return { mode: res.mode || 'dashboard' };
  }

  const rawErr = String(res.error || '');
  if (!isLegacyAppsScriptError(rawErr)) {
    throw new Error(rawErr || 'Sandi pengaturan yang Anda masukkan salah.');
  }

  // Fallback for Apps Script deployments that do not yet implement verifySettingsPassword:
  // verify directly against ACCESS_PASSWORD via verifyPassword.
  const fallbackRes = await postToAppsScript<{
    ok?: boolean;
    token?: string;
    expiresAt?: number;
    error?: string;
  }>(appsScriptUrl, {
    action: 'verifyPassword',
    password,
  });

  if (fallbackRes.ok === true) {
    if (typeof fallbackRes.token === 'string' && fallbackRes.token) {
      inMemorySessionToken = fallbackRes.token;
    }
    return { mode: 'dashboard' };
  }

  throw new Error(
    fallbackRes.error || 'Sandi pengaturan yang Anda masukkan salah.',
  );
}

export async function saveSettingsPassword(
  params: {
    mode: 'custom' | 'followDashboard';
    currentPassword?: string;
    newPassword?: string;
  },
  appsScriptUrl: string,
): Promise<{
  syncedToServer: boolean;
  hasCustomSettingsPassword: boolean;
}> {
  const status = await checkSettingsLockStatus(appsScriptUrl);

  if (!status.requiresSetup) {
    const current = params.currentPassword || '';
    if (!current.trim()) {
      throw new Error('Masukkan sandi pengaturan saat ini terlebih dahulu.');
    }
    await verifySettingsEntryPassword(current, appsScriptUrl);
  }

  if (params.mode === 'custom') {
    const cleanNew = (params.newPassword || '').trim();
    if (cleanNew.length < 4 || cleanNew.length > 128) {
      throw new Error('Sandi pengaturan baru minimal 4 hingga 128 karakter.');
    }
  }

  const res = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    settingsPasswordConfigured?: boolean;
    error?: string;
  }>(appsScriptUrl, {
    action: 'updateSettingsPassword',
    token: getInMemorySessionToken(),
    mode: params.mode,
    currentPassword: params.currentPassword || '',
    newPassword: (params.newPassword || '').trim(),
  });

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (res.ok === true) {
    clearLocalSettingsHash();
    return {
      syncedToServer: true,
      hasCustomSettingsPassword: res.settingsPasswordConfigured === true,
    };
  }

  const rawErr = String(res.error || '');
  if (!isLegacyAppsScriptError(rawErr)) {
    throw new Error(rawErr || 'Gagal menyimpan sandi pengaturan.');
  }

  if (params.mode === 'followDashboard') {
    if (!status.hasDashboardPassword) {
      throw new Error(
        'Sandi dashboard (ACCESS_PASSWORD) belum diatur sehingga sandi khusus pengaturan tetap diperlukan.',
      );
    }
    clearLocalSettingsHash();
    return { syncedToServer: false, hasCustomSettingsPassword: false };
  }

  await saveLocalSettingsHash((params.newPassword || '').trim());
  return { syncedToServer: false, hasCustomSettingsPassword: true };
}

export async function updateSettingsLockModeInAppsScript(
  params: {
    enabled: boolean;
    currentPassword?: string;
    newPassword?: string;
  },
  appsScriptUrl: string,
): Promise<{
  settingsLockEnabled: boolean;
  hasCustomSettingsPassword?: boolean;
}> {
  if (!params.enabled && !String(params.currentPassword || '').trim()) {
    throw new Error(
      'Masukkan sandi pengaturan saat ini untuk menonaktifkan kunci sandi Pengaturan.',
    );
  }

  const res = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    needsSettingsPasswordSetup?: boolean;
    settingsLockEnabled?: boolean;
    settingsPasswordConfigured?: boolean;
    error?: string;
  }>(appsScriptUrl, {
    action: 'updateSettingsLockMode',
    token: getInMemorySessionToken(),
    enabled: params.enabled,
    currentPassword: params.currentPassword || '',
    newPassword: (params.newPassword || '').trim(),
  });

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (res.needsSettingsPasswordSetup) {
    throw new SettingsLockSetupPasswordRequiredError(
      res.error ||
        'Buat sandi pengaturan baru (minimal 4 karakter) sebelum mengaktifkan kunci sandi Pengaturan.',
    );
  }

  if (res.ok !== true) {
    const rawErr = String(res.error || '');
    if (isLegacyAppsScriptError(rawErr)) {
      throw new Error(
        'Fitur nonaktifkan/aktifkan sandi pengaturan memerlukan kode Apps Script terbaru. Salin kode terbaru dari Pengaturan lalu Deploy New Version.',
      );
    }
    throw new Error(
      rawErr || 'Gagal memperbarui status kunci sandi Pengaturan.',
    );
  }

  const nextEnabled = res.settingsLockEnabled !== false;
  inMemorySettingsLockEnabled = nextEnabled;
  return {
    settingsLockEnabled: nextEnabled,
    hasCustomSettingsPassword:
      typeof res.settingsPasswordConfigured === 'boolean'
        ? res.settingsPasswordConfigured
        : undefined,
  };
}

export interface AiProviderSettings {
  supported: boolean;
  geminiEnabled: boolean;
  groqEnabled: boolean;
  geminiConfigured: boolean;
  groqConfigured: boolean;
  geminiKeyCount: number;
  groqKeyCount: number;
  geminiKeyHint?: string;
  groqKeyHint?: string;
}

export async function fetchAiProviderSettings(
  appsScriptUrl: string,
): Promise<AiProviderSettings> {
  const res = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    geminiEnabled?: boolean;
    groqEnabled?: boolean;
    geminiConfigured?: boolean;
    groqConfigured?: boolean;
    geminiKeyCount?: number;
    groqKeyCount?: number;
    geminiKeyHint?: string;
    groqKeyHint?: string;
    error?: string;
  }>(appsScriptUrl, {
    action: 'getAiProviderSettings',
    token: getInMemorySessionToken(),
  });

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (res.ok === true) {
    return {
      supported: true,
      geminiEnabled: res.geminiEnabled !== false,
      groqEnabled: res.groqEnabled !== false,
      geminiConfigured: Boolean(res.geminiConfigured),
      groqConfigured: Boolean(res.groqConfigured),
      geminiKeyCount: Number(res.geminiKeyCount) || 0,
      groqKeyCount: Number(res.groqKeyCount) || 0,
      geminiKeyHint: String(res.geminiKeyHint || ''),
      groqKeyHint: String(res.groqKeyHint || ''),
    };
  }

  const rawErr = String(res.error || '');
  if (isLegacyAppsScriptError(rawErr)) {
    return {
      supported: false,
      geminiEnabled: true,
      groqEnabled: true,
      geminiConfigured: false,
      groqConfigured: false,
      geminiKeyCount: 0,
      groqKeyCount: 0,
      geminiKeyHint: '',
      groqKeyHint: '',
    };
  }

  throw new Error(rawErr || 'Gagal memuat pengaturan mesin AI.');
}

export async function updateAiProviderSettings(
  params: {
    geminiEnabled: boolean;
    groqEnabled: boolean;
  },
  appsScriptUrl: string,
): Promise<AiProviderSettings> {
  const res = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    geminiEnabled?: boolean;
    groqEnabled?: boolean;
    geminiConfigured?: boolean;
    groqConfigured?: boolean;
    geminiKeyCount?: number;
    groqKeyCount?: number;
    geminiKeyHint?: string;
    groqKeyHint?: string;
    error?: string;
  }>(appsScriptUrl, {
    action: 'updateAiProviderSettings',
    token: getInMemorySessionToken(),
    geminiEnabled: params.geminiEnabled,
    groqEnabled: params.groqEnabled,
  });

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (res.ok === true) {
    return {
      supported: true,
      geminiEnabled: res.geminiEnabled !== false,
      groqEnabled: res.groqEnabled !== false,
      geminiConfigured: Boolean(res.geminiConfigured),
      groqConfigured: Boolean(res.groqConfigured),
      geminiKeyCount: Number(res.geminiKeyCount) || 0,
      groqKeyCount: Number(res.groqKeyCount) || 0,
      geminiKeyHint: String(res.geminiKeyHint || ''),
      groqKeyHint: String(res.groqKeyHint || ''),
    };
  }

  const rawErr = String(res.error || '');
  if (isLegacyAppsScriptError(rawErr)) {
    throw new Error(
      'Pengaturan ON/OFF Gemini & Groq memerlukan kode Apps Script terbaru. Salin kode terbaru dari menu "Setup Apps Script" lalu Deploy New Version.',
    );
  }
  throw new Error(rawErr || 'Gagal menyimpan pengaturan mesin AI.');
}

export async function updateAiApiKeys(
  params: {
    geminiApiKey?: string;
    clearGeminiKey?: boolean;
    groqApiKey?: string;
    clearGroqKey?: boolean;
  },
  appsScriptUrl: string,
): Promise<AiProviderSettings> {
  const res = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    geminiEnabled?: boolean;
    groqEnabled?: boolean;
    geminiConfigured?: boolean;
    groqConfigured?: boolean;
    geminiKeyCount?: number;
    groqKeyCount?: number;
    geminiKeyHint?: string;
    groqKeyHint?: string;
    error?: string;
  }>(appsScriptUrl, {
    action: 'updateAiApiKeys',
    token: getInMemorySessionToken(),
    ...params,
  });

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (res.ok === true) {
    return {
      supported: true,
      geminiEnabled: res.geminiEnabled !== false,
      groqEnabled: res.groqEnabled !== false,
      geminiConfigured: Boolean(res.geminiConfigured),
      groqConfigured: Boolean(res.groqConfigured),
      geminiKeyCount: Number(res.geminiKeyCount) || 0,
      groqKeyCount: Number(res.groqKeyCount) || 0,
      geminiKeyHint: String(res.geminiKeyHint || ''),
      groqKeyHint: String(res.groqKeyHint || ''),
    };
  }

  const rawErr = String(res.error || '');
  if (isLegacyAppsScriptError(rawErr)) {
    throw new Error(
      'Pengaturan ganti API Key memerlukan kode Apps Script terbaru. Salin kode terbaru dari menu "Setup Apps Script" lalu Deploy New Version.',
    );
  }
  throw new Error(rawErr || 'Gagal menyimpan API Key AI.');
}

export interface NotificationSettings {
  supported: boolean;
  telegramWebNotifEnabled: boolean;
  telegramConfigured: boolean;
  telegramChatCount: number;
}

export async function fetchNotificationSettings(
  appsScriptUrl: string,
): Promise<NotificationSettings> {
  const res = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    telegramWebNotifEnabled?: boolean;
    telegramConfigured?: boolean;
    telegramChatCount?: number;
    error?: string;
  }>(appsScriptUrl, {
    action: 'getNotificationSettings',
    token: getInMemorySessionToken(),
  });

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (res.ok === true) {
    return {
      supported: true,
      telegramWebNotifEnabled: res.telegramWebNotifEnabled !== false,
      telegramConfigured: Boolean(res.telegramConfigured),
      telegramChatCount: Number(res.telegramChatCount) || 0,
    };
  }

  const rawErr = String(res.error || '');
  if (isLegacyAppsScriptError(rawErr)) {
    return {
      supported: false,
      telegramWebNotifEnabled: true,
      telegramConfigured: false,
      telegramChatCount: 0,
    };
  }

  throw new Error(rawErr || 'Gagal memuat pengaturan notifikasi.');
}

export async function updateNotificationSettings(
  params: {
    telegramWebNotifEnabled: boolean;
  },
  appsScriptUrl: string,
): Promise<NotificationSettings> {
  const res = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    telegramWebNotifEnabled?: boolean;
    telegramConfigured?: boolean;
    telegramChatCount?: number;
    error?: string;
  }>(appsScriptUrl, {
    action: 'updateNotificationSettings',
    token: getInMemorySessionToken(),
    telegramWebNotifEnabled: params.telegramWebNotifEnabled,
  });

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (res.ok === true) {
    return {
      supported: true,
      telegramWebNotifEnabled: res.telegramWebNotifEnabled !== false,
      telegramConfigured: Boolean(res.telegramConfigured),
      telegramChatCount: Number(res.telegramChatCount) || 0,
    };
  }

  const rawErr = String(res.error || '');
  if (isLegacyAppsScriptError(rawErr)) {
    throw new Error(
      'Pengaturan ON/OFF notifikasi Telegram memerlukan kode Apps Script terbaru. Salin kode terbaru dari menu "Setup Apps Script" lalu Deploy New Version.',
    );
  }
  throw new Error(rawErr || 'Gagal menyimpan pengaturan notifikasi.');
}

export interface TelegramSettings {
  supported: boolean;
  telegramConfigured: boolean;
  telegramTokenHint: string;
  telegramAllowedChatIds: string;
  telegramChatCount: number;
  telegramWebNotifEnabled: boolean;
  telegramPollingActive: boolean;
  telegramWebhookConfigured: boolean;
  botUsername?: string;
}

export async function fetchTelegramSettings(
  appsScriptUrl: string,
): Promise<TelegramSettings> {
  const res = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    telegramConfigured?: boolean;
    telegramTokenHint?: string;
    telegramAllowedChatIds?: string;
    telegramChatCount?: number;
    telegramWebNotifEnabled?: boolean;
    telegramPollingActive?: boolean;
    telegramWebhookConfigured?: boolean;
    error?: string;
  }>(appsScriptUrl, {
    action: 'getTelegramSettings',
    token: getInMemorySessionToken(),
  });

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (res.ok === true) {
    return {
      supported: true,
      telegramConfigured: Boolean(res.telegramConfigured),
      telegramTokenHint: String(res.telegramTokenHint || ''),
      telegramAllowedChatIds: String(res.telegramAllowedChatIds || ''),
      telegramChatCount: Number(res.telegramChatCount) || 0,
      telegramWebNotifEnabled: res.telegramWebNotifEnabled !== false,
      telegramPollingActive: Boolean(res.telegramPollingActive),
      telegramWebhookConfigured: Boolean(res.telegramWebhookConfigured),
    };
  }

  const rawErr = String(res.error || '');
  if (isLegacyAppsScriptError(rawErr)) {
    return {
      supported: false,
      telegramConfigured: false,
      telegramTokenHint: '',
      telegramAllowedChatIds: '',
      telegramChatCount: 0,
      telegramWebNotifEnabled: true,
      telegramPollingActive: false,
      telegramWebhookConfigured: false,
    };
  }

  throw new Error(rawErr || 'Gagal memuat pengaturan Bot Telegram.');
}

export async function updateTelegramSettings(
  params: {
    telegramBotToken?: string;
    clearTelegramBotToken?: boolean;
    telegramAllowedChatIds?: string;
  },
  appsScriptUrl: string,
): Promise<TelegramSettings> {
  const res = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    telegramConfigured?: boolean;
    telegramTokenHint?: string;
    telegramAllowedChatIds?: string;
    telegramChatCount?: number;
    telegramWebNotifEnabled?: boolean;
    telegramPollingActive?: boolean;
    telegramWebhookConfigured?: boolean;
    botUsername?: string;
    error?: string;
  }>(appsScriptUrl, {
    action: 'updateTelegramSettings',
    token: getInMemorySessionToken(),
    ...params,
  });

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (res.ok === true) {
    return {
      supported: true,
      telegramConfigured: Boolean(res.telegramConfigured),
      telegramTokenHint: String(res.telegramTokenHint || ''),
      telegramAllowedChatIds: String(res.telegramAllowedChatIds || ''),
      telegramChatCount: Number(res.telegramChatCount) || 0,
      telegramWebNotifEnabled: res.telegramWebNotifEnabled !== false,
      telegramPollingActive: Boolean(res.telegramPollingActive),
      telegramWebhookConfigured: Boolean(res.telegramWebhookConfigured),
      botUsername: res.botUsername ? String(res.botUsername) : undefined,
    };
  }

  const rawErr = String(res.error || '');
  if (isLegacyAppsScriptError(rawErr)) {
    throw new Error(
      'Pengaturan Token & Chat ID Bot Telegram memerlukan kode Apps Script terbaru. Salin kode terbaru dari menu "Setup Apps Script" lalu Deploy New Version.',
    );
  }
  throw new Error(rawErr || 'Gagal menyimpan pengaturan Bot Telegram.');
}
