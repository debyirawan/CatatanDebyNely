import {
  cleanAppsScriptUrl,
  DEFAULT_APPS_SCRIPT_URL,
  isValidAppsScriptUrl,
} from './appsScriptTemplate';
import { getDeviceDisplayLabel } from './deviceIdentity';

export interface AppsScriptResponse {
  ok?: boolean;
  unauthorized?: boolean;
  conflict?: boolean;
  busy?: boolean;
  error?: string;
}

export class AppsScriptConflictError extends Error {
  readonly isConflict = true;
  constructor(message: string) {
    super(message);
    this.name = 'AppsScriptConflictError';
  }
}

export function resolveActiveAppsScriptUrl(overrideUrl?: string): string {
  const cleanedOverride = cleanAppsScriptUrl(overrideUrl || '');
  if (cleanedOverride && isValidAppsScriptUrl(cleanedOverride)) {
    return cleanedOverride;
  }
  try {
    const saved = cleanAppsScriptUrl(
      localStorage.getItem('bukukas_apps_script_url') || '',
    );
    if (saved && isValidAppsScriptUrl(saved)) {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_APPS_SCRIPT_URL;
}

export function isLegacyAppsScriptError(errorMsg: string): boolean {
  return (
    /sheet tidak ditemukan:\s*undefined/i.test(errorMsg) ||
    /aksi tidak dikenal/i.test(errorMsg) ||
    /sheet tujuan tidak diizinkan/i.test(errorMsg)
  );
}

export interface PostAppsScriptOptions {
  signal?: AbortSignal;
}

export async function postToAppsScript<T extends AppsScriptResponse>(
  appsScriptUrl: string | undefined,
  payload: Record<string, unknown>,
  options?: PostAppsScriptOptions,
): Promise<T> {
  const targetUrl = resolveActiveAppsScriptUrl(appsScriptUrl);
  if (!isValidAppsScriptUrl(targetUrl)) {
    throw new Error(
      'URL Web App Apps Script belum diatur. Buka "Setup Apps Script" dan tempel URL Web App (/exec) Anda terlebih dahulu.',
    );
  }

  const enrichedPayload =
    payload && payload.deviceLabel === undefined
      ? { ...payload, deviceLabel: getDeviceDisplayLabel() }
      : payload;

  let res: Response;
  try {
    res = await fetch(targetUrl, {
      method: 'POST',
      // text/plain skips CORS preflight OPTIONS requests, which Google Apps Script does not handle.
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(enrichedPayload),
      redirect: 'follow',
      signal: options?.signal,
    });
  } catch (err: unknown) {
    if (
      options?.signal?.aborted ||
      (err instanceof DOMException && err.name === 'AbortError') ||
      (err instanceof Error && err.name === 'AbortError')
    ) {
      throw err instanceof Error ? err : new DOMException('Aborted', 'AbortError');
    }
    const rawMsg = err instanceof Error ? err.message : String(err || '');
    if (payload.action === 'parseTransactions') {
      throw new Error(
        `Gagal terhubung ke Apps Script (${rawMsg || 'Failed to fetch'}). Biasanya ini terjadi karena izin UrlFetchApp belum disetujui di Google Apps Script: buka editor Apps Script → pilih fungsi "izinkanAksesAI" → klik Run & izinkan akses → lalu Deploy New Version dengan akses "Anyone".`,
      );
    }
    throw new Error(
      `Gagal terhubung ke Google Apps Script (${rawMsg || 'Failed to fetch'}). Periksa koneksi internet Anda dan pastikan Web App Apps Script di-deploy dengan akses "Anyone" (Siapa saja).`,
    );
  }

  const text = await res.text();
  let json: T | null = null;
  try {
    json = JSON.parse(text) as T;
  } catch {
    // Apps Script returns HTML if not deployed as Web App with access "Anyone"
  }

  if (!res.ok) {
    throw new Error(
      (json && typeof json.error === 'string' && json.error) ||
        `Gagal menghubungi Google Apps Script (status ${res.status}).`,
    );
  }

  if (!json) {
    throw new Error(
      'Apps Script tidak mengembalikan JSON. Pastikan Web App di-deploy ulang dengan akses "Anyone" (Siapa saja).',
    );
  }

  return json;
}
