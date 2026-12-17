import { AiInputRule, CategoryRule, ParsedAITransaction } from '../types/finance';
import { getInMemorySessionToken, notifySessionExpired } from './authSession';
import { isLegacyAppsScriptError, postToAppsScript } from './appsScriptClient';

interface ParseRequest {
  text: string;
  categoryRules: CategoryRule[];
  aiRules?: AiInputRule[];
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

  const compactAiRules = Array.isArray(payload.aiRules)
    ? payload.aiRules.map((r) => ({
        title: r.title.slice(0, 80),
        instruction: r.instruction.slice(0, 500),
        enabled: r.enabled !== false,
      }))
    : undefined;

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
      ...(compactAiRules !== undefined ? { aiRules: compactAiRules } : {}),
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

export interface MediaParseResult {
  transactions: ParsedAITransaction[];
  transcript?: string;
  usedApi?: string;
}

interface ReceiptParseRequest {
  imageBase64: string;
  imageMimeType: string;
  caption?: string;
  categoryRules: CategoryRule[];
  aiRules?: AiInputRule[];
  referenceDate: string;
  appsScriptUrl?: string;
  signal?: AbortSignal;
}

interface AudioParseRequest {
  audioBase64: string;
  audioMimeType: string;
  caption?: string;
  categoryRules: CategoryRule[];
  aiRules?: AiInputRule[];
  referenceDate: string;
  appsScriptUrl?: string;
  signal?: AbortSignal;
}

export async function prepareReceiptImagePayload(
  file: File,
): Promise<{ base64: string; mimeType: string; previewDataUrl: string }> {
  const readAsDataUrl = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
      reader.readAsDataURL(blob);
    });

  const rawDataUrl = await readAsDataUrl(file);
  const rawBase64 = rawDataUrl.split(',')[1] || '';
  const fallbackMime =
    file.type && file.type.startsWith('image/') ? file.type : 'image/jpeg';

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return { base64: rawBase64, mimeType: fallbackMime, previewDataUrl: rawDataUrl };
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Gambar tidak dapat dimuat.'));
      image.src = rawDataUrl;
    });

    const maxDim = 1600;
    const origW = img.naturalWidth || img.width;
    const origH = img.naturalHeight || img.height;
    if (!origW || !origH) {
      return { base64: rawBase64, mimeType: fallbackMime, previewDataUrl: rawDataUrl };
    }

    const scale = Math.min(1, maxDim / Math.max(origW, origH));
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { base64: rawBase64, mimeType: fallbackMime, previewDataUrl: rawDataUrl };
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const compressedUrl = canvas.toDataURL('image/jpeg', 0.84);
    const compressedBase64 = compressedUrl.split(',')[1] || rawBase64;
    return {
      base64: compressedBase64,
      mimeType: 'image/jpeg',
      previewDataUrl: compressedUrl,
    };
  } catch {
    return { base64: rawBase64, mimeType: fallbackMime, previewDataUrl: rawDataUrl };
  }
}

export async function parseReceiptImageWithAI(
  payload: ReceiptParseRequest,
): Promise<MediaParseResult> {
  const compactRules = payload.categoryRules.map((r) => ({
    name: r.name,
    guide: r.guide ? r.guide.slice(0, 500) : '',
  }));

  const compactAiRules = Array.isArray(payload.aiRules)
    ? payload.aiRules.map((r) => ({
        title: r.title.slice(0, 80),
        instruction: r.instruction.slice(0, 500),
        enabled: r.enabled !== false,
      }))
    : undefined;

  const data = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    transactions?: ParsedAITransaction[];
    transcript?: string;
    usedApi?: string;
    error?: string;
  }>(
    payload.appsScriptUrl,
    {
      action: 'parseReceiptImage',
      token: getInMemorySessionToken(),
      imageBase64: payload.imageBase64,
      imageMimeType: payload.imageMimeType,
      caption: (payload.caption || '').trim(),
      categoryRules: compactRules,
      ...(compactAiRules !== undefined ? { aiRules: compactAiRules } : {}),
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
        'Fitur Scan Struk AI membutuhkan pembaruan kode Google Apps Script. Salin kode terbaru dari menu "Setup Apps Script" lalu Deploy New Version.',
      );
    }
    throw new Error(rawErr || 'Gagal membaca foto struk melalui AI.');
  }

  lastUsedAiApi =
    typeof data.usedApi === 'string' ? data.usedApi.trim() : '';

  const rawItems = Array.isArray(data.transactions) ? data.transactions : [];
  const items = lastUsedAiApi
    ? rawItems.map((item) => ({ ...item, aiModel: lastUsedAiApi }))
    : rawItems;

  return {
    transactions: items,
    transcript: typeof data.transcript === 'string' ? data.transcript.trim() : undefined,
    usedApi: lastUsedAiApi || undefined,
  };
}

export async function parseAudioTransactionsWithAI(
  payload: AudioParseRequest,
): Promise<MediaParseResult> {
  const compactRules = payload.categoryRules.map((r) => ({
    name: r.name,
    guide: r.guide ? r.guide.slice(0, 500) : '',
  }));

  const compactAiRules = Array.isArray(payload.aiRules)
    ? payload.aiRules.map((r) => ({
        title: r.title.slice(0, 80),
        instruction: r.instruction.slice(0, 500),
        enabled: r.enabled !== false,
      }))
    : undefined;

  const data = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    transactions?: ParsedAITransaction[];
    transcript?: string;
    usedApi?: string;
    error?: string;
  }>(
    payload.appsScriptUrl,
    {
      action: 'parseAudioTransactions',
      token: getInMemorySessionToken(),
      audioBase64: payload.audioBase64,
      audioMimeType: payload.audioMimeType,
      caption: (payload.caption || '').trim(),
      categoryRules: compactRules,
      ...(compactAiRules !== undefined ? { aiRules: compactAiRules } : {}),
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
        'Fitur Input Suara AI membutuhkan pembaruan kode Google Apps Script. Salin kode terbaru dari menu "Setup Apps Script" lalu Deploy New Version.',
      );
    }
    throw new Error(rawErr || 'Gagal memproses rekaman suara melalui AI.');
  }

  lastUsedAiApi =
    typeof data.usedApi === 'string' ? data.usedApi.trim() : '';

  const rawItems = Array.isArray(data.transactions) ? data.transactions : [];
  const items = lastUsedAiApi
    ? rawItems.map((item) => ({ ...item, aiModel: lastUsedAiApi }))
    : rawItems;

  return {
    transactions: items,
    transcript: typeof data.transcript === 'string' ? data.transcript.trim() : undefined,
    usedApi: lastUsedAiApi || undefined,
  };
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
