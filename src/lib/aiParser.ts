import { CategoryRule, ParsedAITransaction } from '../types/finance';
import { getInMemorySessionToken, notifySessionExpired } from './authSession';
import { isLegacyAppsScriptError, postToAppsScript } from './appsScriptClient';

interface ParseRequest {
  text: string;
  categoryRules: CategoryRule[];
  referenceDate: string;
  appsScriptUrl?: string;
  signal?: AbortSignal;
}

let lastUsedAiApi = '';
let lastWarmAt = 0;

export function getLastUsedAiApi(): string {
  return lastUsedAiApi;
}

export function clearLastUsedAiApi(): void {
  lastUsedAiApi = '';
}

export function warmAiBackend(appsScriptUrl?: string): void {
  const token = getInMemorySessionToken();
  if (!token) return;
  const now = Date.now();
  if (now - lastWarmAt < 25_000) return;
  lastWarmAt = now;

  void postToAppsScript<{ ok?: boolean }>(appsScriptUrl, {
    action: 'ping',
    token,
  }).catch(() => {
    // Silent background warm-up; never disrupt UI
  });
}

export async function parseTransactionsWithAI(
  payload: ParseRequest,
): Promise<ParsedAITransaction[]> {
  const compactRules = payload.categoryRules.map((r) => ({
    name: r.name,
    guide: r.guide ? r.guide.slice(0, 500) : '',
  }));

  const data = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    transactions?: ParsedAITransaction[];
    usedApi?: string;
    error?: string;
  }>(
    payload.appsScriptUrl,
    {
      action: 'parseTransactions',
      token: getInMemorySessionToken(),
      text: payload.text,
      categoryRules: compactRules,
      referenceDate: payload.referenceDate,
    },
    { signal: payload.signal },
  );

  if (data.unauthorized) {
    notifySessionExpired();
    throw new Error(
      data.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (data.ok === false || data.error) {
    const rawErr = String(data.error || '');
    if (isLegacyAppsScriptError(rawErr)) {
      throw new Error(
        'Fitur Input Teks AI memerlukan pembaruan kode Google Apps Script. Buka menu "Setup Apps Script", salin kode terbaru ke Spreadsheet lalu Deploy New Version, dan isi GEMINI_API_KEY di Project Settings > Script Properties.',
      );
    }
    throw new Error(rawErr || 'Gagal memproses teks AI melalui Apps Script.');
  }

  lastUsedAiApi =
    typeof data.usedApi === 'string' ? data.usedApi.trim() : '';

  const items = Array.isArray(data.transactions) ? data.transactions : [];
  return lastUsedAiApi
    ? items.map((item) => ({ ...item, aiModel: lastUsedAiApi }))
    : items;
}

export interface CustomizeAppearanceChatItem {
  role: 'user' | 'model';
  text: string;
}

export async function customizeAppearanceWithAI<TSettings extends Record<string, unknown>, TPatch>(params: {
  prompt: string;
  currentSettings: TSettings;
  history?: CustomizeAppearanceChatItem[];
  appsScriptUrl?: string;
  signal?: AbortSignal;
}): Promise<{
  reply: string;
  resetToDefault: boolean;
  patch: TPatch;
  usedApi?: string;
}> {
  const cleanPrompt = params.prompt.trim();
  if (!cleanPrompt) {
    throw new Error('Tulis permintaan tampilan terlebih dahulu.');
  }

  const data = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    reply?: string;
    resetToDefault?: boolean;
    patch?: TPatch;
    usedApi?: string;
    error?: string;
  }>(
    params.appsScriptUrl,
    {
      action: 'customizeAppearance',
      token: getInMemorySessionToken(),
      prompt: cleanPrompt,
      currentSettings: params.currentSettings,
      history: (params.history || []).slice(-4),
    },
    { signal: params.signal },
  );

  if (data.unauthorized) {
    notifySessionExpired();
    throw new Error(
      data.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (data.ok !== true || data.error) {
    const rawErr = String(data.error || '');
    if (isLegacyAppsScriptError(rawErr)) {
      throw new Error(
        'Asisten Tampilan AI membutuhkan pembaruan kode Apps Script terbaru. Salin kode terbaru dari menu Pengaturan > Koneksi Apps Script lalu Deploy New Version.',
      );
    }
    throw new Error(rawErr || 'Gagal memproses perubahan tampilan melalui AI.');
  }

  return {
    reply:
      typeof data.reply === 'string' && data.reply.trim()
        ? data.reply.trim()
        : 'Tampilan berhasil diperbarui.',
    resetToDefault: Boolean(data.resetToDefault),
    patch: (data.patch && typeof data.patch === 'object' ? data.patch : {}) as TPatch,
    usedApi: typeof data.usedApi === 'string' ? data.usedApi.trim() : undefined,
  };
}
