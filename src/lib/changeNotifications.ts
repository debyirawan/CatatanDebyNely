import { DataLogEntry } from '../types/finance';
import {
  extractActorFromStatusSource,
  isStatusSourceFromCurrentDevice,
} from './deviceIdentity';

export type ChangeNotificationTone =
  | 'add'
  | 'edit'
  | 'delete'
  | 'category'
  | 'info';

export interface ExternalChangeNotification {
  id: string;
  signature: string;
  timestamp: string;
  action: string;
  actorLabel: string;
  actorKind: 'telegram' | 'device' | 'web';
  title: string;
  subtitle: string;
  details: string[];
  tone: ChangeNotificationTone;
  sheetTarget: string;
  unread: boolean;
}

const IGNORED_SYSTEM_ACTIONS = new Set([
  'pengaturan login',
  'pengaturan notifikasi',
  'pengaturan ai',
  'pengaturan api key',
  'pengaturan telegram',
  'ubah sandi',
  'ubah sandi pengaturan',
  'ubah durasi sesi',
  'inisialisasi sheet',
]);

function cleanCell(val: string): string {
  return String(val || '').replace(/^'/, '').trim();
}

export function buildLogEntrySignature(entry: DataLogEntry): string {
  return [
    cleanCell(entry.timestamp),
    cleanCell(entry.action),
    cleanCell(entry.sheetTarget),
    cleanCell(entry.rowTarget),
    cleanCell(entry.newData).slice(0, 80),
    cleanCell(entry.summary).slice(0, 80),
  ].join('|');
}

interface ParsedTxSnap {
  date: string;
  desc: string;
  cat: string;
  nominal: string;
  amountNum: number;
}

function parseSnapshotFields(raw: string): ParsedTxSnap | null {
  const s = cleanCell(raw);
  if (!s || s === '(tidak ada)' || s === '(data baru)' || s === '(dihapus)') {
    return null;
  }
  const dateM = s.match(/Tanggal:\s*([^|]+)/i);
  const descM = s.match(/Keterangan:\s*([^|]+)/i);
  const catM = s.match(/Kategori:\s*([^|]+)/i);
  const nomM = s.match(/Nominal:\s*(.+)$/i);
  if (!descM && !nomM) return null;
  const nominal = nomM ? nomM[1].trim() : '';
  const digits = nominal.replace(/[^\d]/g, '');
  const amountNum = digits ? Number(digits) : 0;
  return {
    date: dateM ? dateM[1].trim() : '',
    desc: descM ? descM[1].trim() : '',
    cat: catM ? catM[1].trim() : '',
    nominal,
    amountNum: Number.isFinite(amountNum) ? amountNum : 0,
  };
}

function formatShortRupiah(num: number): string {
  const n = Math.round(Number(num) || 0);
  return 'Rp' + n.toLocaleString('id-ID');
}

function resolveNotificationTone(action: string): ChangeNotificationTone {
  const lower = action.toLowerCase();
  if (lower.includes('hapus')) return 'delete';
  if (lower.includes('kategori')) return 'category';
  if (lower.includes('tambah') || lower.includes('pulihkan')) return 'add';
  if (lower.includes('edit')) return 'edit';
  return 'info';
}

function formatSingleDetailLine(entry: DataLogEntry): string {
  const actionLower = cleanCell(entry.action).toLowerCase();
  const sheetLower = cleanCell(entry.sheetTarget).toLowerCase();
  const isExpense = sheetLower.includes('pengeluaran');
  const typeTag = isExpense
    ? 'Keluar'
    : sheetLower.includes('pemasukan')
      ? 'Masuk'
      : '';

  if (actionLower === 'tambah transaksi') {
    const snap = parseSnapshotFields(entry.newData);
    if (snap) {
      return `${snap.desc || 'Transaksi'}${typeTag ? ` (${typeTag})` : ''} · ${snap.nominal}${snap.cat ? ` · ${snap.cat}` : ''}`;
    }
  }

  if (actionLower === 'hapus transaksi') {
    const snap = parseSnapshotFields(entry.previousData);
    if (snap) {
      return `${snap.desc || 'Transaksi'}${typeTag ? ` (${typeTag})` : ''} · ${snap.nominal}`;
    }
  }

  if (actionLower === 'edit transaksi') {
    const snap = parseSnapshotFields(entry.newData);
    const summary = cleanCell(entry.summary);
    if (snap && summary) {
      return `${snap.desc || 'Transaksi'}: ${summary}`;
    }
  }

  return cleanCell(entry.summary) || `${cleanCell(entry.action)} (${cleanCell(entry.sheetTarget)})`;
}

export interface ParsedExternalNotificationsResult {
  items: ExternalChangeNotification[];
  latestAnySignature: string | null;
  unreadCount: number;
  newlyArrived: ExternalChangeNotification[];
}

export function buildExternalChangeNotifications(
  entries: DataLogEntry[],
  currentDeviceLabel: string,
  lastSeenAnySignature: string | null,
  previousSnapshotSignature?: string | null,
): ParsedExternalNotificationsResult {
  if (!Array.isArray(entries) || entries.length === 0) {
    return {
      items: [],
      latestAnySignature: null,
      unreadCount: 0,
      newlyArrived: [],
    };
  }

  const latestAnySignature = buildLogEntrySignature(entries[0]);

  // Filter out internal security entries and self-originated entries
  const externalEntries: Array<{ entry: DataLogEntry; sig: string; index: number }> = [];
  for (let i = 0; i < Math.min(entries.length, 80); i++) {
    const entry = entries[i];
    const actionLower = cleanCell(entry.action).toLowerCase();
    if (IGNORED_SYSTEM_ACTIONS.has(actionLower)) continue;
    const sig = buildLogEntrySignature(entry);
    if (isStatusSourceFromCurrentDevice(entry.statusSource, currentDeviceLabel)) {
      continue;
    }
    externalEntries.push({ entry, sig, index: i });
  }

  // Group consecutive entries with the exact same timestamp + statusSource + action
  const groups: Array<{
    entries: DataLogEntry[];
    firstSig: string;
    firstIndex: number;
  }> = [];

  for (const wrapped of externalEntries) {
    const { entry, sig, index } = wrapped;
    const prevGroup = groups[groups.length - 1];
    const prevFirst = prevGroup?.entries[0];
    if (
      prevGroup &&
      prevFirst &&
      cleanCell(prevFirst.timestamp) === cleanCell(entry.timestamp) &&
      cleanCell(prevFirst.statusSource) === cleanCell(entry.statusSource) &&
      cleanCell(prevFirst.action) === cleanCell(entry.action)
    ) {
      prevGroup.entries.push(entry);
    } else {
      groups.push({ entries: [entry], firstSig: sig, firstIndex: index });
    }
  }

  const seenBoundaryIdx = lastSeenAnySignature
    ? entries.findIndex((e) => buildLogEntrySignature(e) === lastSeenAnySignature)
    : -1;

  const prevSnapIdx = previousSnapshotSignature
    ? entries.findIndex((e) => buildLogEntrySignature(e) === previousSnapshotSignature)
    : -1;

  const items: ExternalChangeNotification[] = [];
  const newlyArrived: ExternalChangeNotification[] = [];

  for (const grp of groups) {
    const head = grp.entries[0];
    const action = cleanCell(head.action) || 'Perubahan Data';
    const { actorLabel, actorKind } = extractActorFromStatusSource(
      head.statusSource,
    );
    const tone = resolveNotificationTone(action);
    const count = grp.entries.length;

    let title = action;
    if (action === 'Tambah Transaksi') {
      title = count > 1 ? `${count} Transaksi Baru` : 'Transaksi Baru';
    } else if (action === 'Edit Transaksi') {
      title = count > 1 ? `${count} Transaksi Diedit` : 'Transaksi Diedit';
    } else if (action === 'Hapus Transaksi') {
      title = count > 1 ? `${count} Transaksi Dihapus` : 'Transaksi Dihapus';
    }

    const details = grp.entries.slice(0, 4).map(formatSingleDetailLine);
    if (count > 4) {
      details.push(`...dan ${count - 4} item lainnya`);
    }

    let subtitle = details[0] || cleanCell(head.summary);
    if (count > 1 && action === 'Tambah Transaksi') {
      let total = 0;
      for (const ge of grp.entries) {
        const parsed = parseSnapshotFields(ge.newData);
        if (parsed) total += parsed.amountNum;
      }
      subtitle =
        total > 0
          ? `${count} transaksi · Total ${formatShortRupiah(total)}`
          : `${count} transaksi baru ditambahkan`;
    } else if (count > 1) {
      subtitle = `${count} perubahan (${details[0] || action})`;
    }

    const isUnread =
      lastSeenAnySignature !== null &&
      (seenBoundaryIdx === -1 ? true : grp.firstIndex < seenBoundaryIdx);

    const isNewlyArrived =
      previousSnapshotSignature != null &&
      (prevSnapIdx === -1 ? true : grp.firstIndex < prevSnapIdx);

    const notifItem: ExternalChangeNotification = {
      id: grp.firstSig,
      signature: grp.firstSig,
      timestamp: cleanCell(head.timestamp),
      action,
      actorLabel,
      actorKind,
      title,
      subtitle,
      details,
      tone,
      sheetTarget: cleanCell(head.sheetTarget),
      unread: isUnread,
    };

    items.push(notifItem);
    if (isNewlyArrived) {
      newlyArrived.push(notifItem);
    }
  }

  const unreadCount = items.filter((item) => item.unread).length;
  return {
    items,
    latestAnySignature,
    unreadCount,
    newlyArrived,
  };
}

export function triggerBrowserNotificationIfAllowed(
  notif: ExternalChangeNotification,
): void {
  try {
    if (
      typeof window === 'undefined' ||
      typeof Notification === 'undefined' ||
      Notification.permission !== 'granted'
    ) {
      return;
    }
    const bodyText =
      notif.details.length > 1
        ? `${notif.subtitle}\n${notif.details.slice(0, 2).join(' · ')}`
        : notif.subtitle;
    new Notification(`${notif.title} (${notif.actorLabel})`, {
      body: bodyText,
      tag: notif.signature,
      icon: '/apple-touch-icon.png',
    });
  } catch {
    // ignore unsupported environments (e.g. iOS Safari non-PWA tab)
  }
}
