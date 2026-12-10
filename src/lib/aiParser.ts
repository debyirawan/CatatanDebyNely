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
