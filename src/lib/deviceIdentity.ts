const DEVICE_ID_STORAGE_KEY = 'bukukas_device_id';
const DEVICE_NAME_STORAGE_KEY = 'bukukas_device_name';
const MULTI_NOTIF_ENABLED_KEY = 'bukukas_multi_notif_enabled';
const BROWSER_NOTIF_ENABLED_KEY = 'bukukas_browser_notif_enabled';
const LAST_SEEN_LOG_SIG_KEY = 'bukukas_last_seen_log_sig';

function generateShortDeviceId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return suffix;
}

function detectPlatformPrefix(): string {
  if (typeof navigator === 'undefined') return 'Web';
  const ua = navigator.userAgent || '';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Android/i.test(ua)) return 'Android';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac';
  if (/Windows/i.test(ua)) return 'PC';
  return 'Web';
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = (localStorage.getItem(DEVICE_ID_STORAGE_KEY) || '').trim();
    if (existing) return existing;
    const created = `${detectPlatformPrefix()}-${generateShortDeviceId()}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return `${detectPlatformPrefix()}-WEB`;
  }
}

export function sanitizeDeviceNameInput(raw: string): string {
  return String(raw || '')
    .replace(/[\[\]|<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 32);
}

export function getSavedCustomDeviceName(): string {
  try {
    return sanitizeDeviceNameInput(
      localStorage.getItem(DEVICE_NAME_STORAGE_KEY) || '',
    );
  } catch {
    return '';
  }
}

export function saveCustomDeviceName(name: string): string {
  const clean = sanitizeDeviceNameInput(name);
  try {
    if (clean) {
      localStorage.setItem(DEVICE_NAME_STORAGE_KEY, clean);
    } else {
      localStorage.removeItem(DEVICE_NAME_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
  return clean;
}

export function getDeviceDisplayLabel(): string {
  const custom = getSavedCustomDeviceName();
  if (custom) return custom;
  return getOrCreateDeviceId();
}

export function isMultiDeviceNotifEnabled(): boolean {
  try {
    const raw = localStorage.getItem(MULTI_NOTIF_ENABLED_KEY);
    if (raw === null) return true;
    return raw !== 'false' && raw !== '0';
  } catch {
    return true;
  }
}

export function setMultiDeviceNotifEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(MULTI_NOTIF_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

export function isBrowserNotifEnabled(): boolean {
  try {
    return localStorage.getItem(BROWSER_NOTIF_ENABLED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setBrowserNotifEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(BROWSER_NOTIF_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

export function getLastSeenLogSignature(): string | null {
  try {
    const raw = localStorage.getItem(LAST_SEEN_LOG_SIG_KEY);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function saveLastSeenLogSignature(signature: string): void {
  try {
    if (signature.trim()) {
      localStorage.setItem(LAST_SEEN_LOG_SIG_KEY, signature.trim());
    }
  } catch {
    // ignore storage errors
  }
}

export function extractActorFromStatusSource(statusSource: string): {
  actorLabel: string;
  actorKind: 'telegram' | 'device' | 'web';
  deviceTag: string;
} {
  const clean = String(statusSource || '').replace(/^'/, '').trim();
  if (!clean) {
    return {
      actorLabel: 'Perangkat Lain',
      actorKind: 'web',
      deviceTag: '',
    };
  }
  if (/bot\s+telegram/i.test(clean)) {
    return {
      actorLabel: 'Bot Telegram',
      actorKind: 'telegram',
      deviceTag: '',
    };
  }
  const bracketMatch = clean.match(/\[([^\]]{1,40})\]/);
  if (bracketMatch && bracketMatch[1]) {
    const tag = bracketMatch[1].trim();
    return {
      actorLabel: tag,
      actorKind: 'device',
      deviceTag: tag,
    };
  }
  if (/web\s*app/i.test(clean)) {
    return {
      actorLabel: 'Web App Lain',
      actorKind: 'web',
      deviceTag: '',
    };
  }
  return {
    actorLabel: clean.replace(/^Berhasil\s*·\s*/i, '').trim() || 'Perangkat Lain',
    actorKind: 'web',
    deviceTag: '',
  };
}

export function isStatusSourceFromCurrentDevice(
  statusSource: string,
  currentDeviceLabel: string,
): boolean {
  const { deviceTag } = extractActorFromStatusSource(statusSource);
  if (!deviceTag || !currentDeviceLabel.trim()) return false;
  return deviceTag.trim().toLowerCase() === currentDeviceLabel.trim().toLowerCase();
}
