import {
  AiRuleCatalog,
  BootstrapPayload,
  CategoryCatalog,
  DataLogEntry,
  DraftTransaction,
  HistoryChunkPayload,
  OverallSummary,
  TransactionRecord,
} from '../types/finance';
import { parseCsvMatrix } from './csvParser';
import {
  AI_RULE_SHEET_TITLE,
  buildWriteRow,
  CATEGORY_SHEET_TITLE,
  computeOverallSummary,
  EXPENSE_SHEET_TITLE,
  INCOME_SHEET_TITLE,
  LOG_SHEET_TITLE,
  parseAiRuleSheetABC,
  parseCategorySheetAB,
  parseExpenseRowsAD,
  parseIncomeRowsAC,
  parseLogDataRows,
  TARGET_SPREADSHEET_ID,
} from './sheetParser';
import {
  getInMemorySessionToken,
  notifySessionExpired,
} from './authSession';
import {
  AppsScriptConflictError,
  isLegacyAppsScriptError,
  postToAppsScript,
} from './appsScriptClient';
import { getLastUsedAiApi } from './aiParser';
import { mergeCategoryIconsFromServer } from '../components/CategoryIcon';

export {
  EXPENSE_SHEET_TITLE,
  INCOME_SHEET_TITLE,
  LOG_SHEET_TITLE,
  TARGET_SPREADSHEET_ID,
};

const CACHE_TTL_MS = 90_000;

interface CachedSpreadsheetData {
  fetchedAtMs: number;
  loadedAt: string;
  spreadsheetTitle: string;
  spreadsheetId: string;
  spreadsheetUrl?: string;
  scriptEditorUrl?: string;
  hasCustomSpreadsheetTarget: boolean;
  categories: CategoryCatalog;
  aiRules: AiRuleCatalog;
  aiRulesSupported: boolean;
  overallSummary: OverallSummary;
  transactions: TransactionRecord[];
  logEntries: DataLogEntry[];
  initialSliceCount: number;
  revision?: string;
}

let sheetCache: CachedSpreadsheetData | null = null;
let inFlightLoad: Promise<CachedSpreadsheetData> | null = null;

export function clearSheetCache(): void {
  sheetCache = null;
}

async function fetchPublicSheetCsv(
  spreadsheetId: string,
  sheetName: string,
): Promise<string[][]> {
  const url = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(
    sheetName,
  )}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(
      `Gagal membaca sheet "${sheetName}" dari spreadsheet publik (status ${res.status}). Pastikan spreadsheet dibagikan minimal "Siapa saja yang memiliki link dapat melihat" atau perbarui kode Apps Script.`,
    );
  }
  const contentType = res.headers.get('content-type') || '';
  const text = await res.text();
  if (contentType.includes('text/html') || text.trim().startsWith('<!DOCTYPE')) {
    throw new Error(
      'Spreadsheet belum dibagikan untuk baca publik. Perbarui kode Apps Script ke versi terbaru atau aktifkan akses baca spreadsheet.',
    );
  }
  return parseCsvMatrix(text);
}

interface ReadAllResponse {
  ok?: boolean;
  unauthorized?: boolean;
  error?: string;
  revision?: string;
  spreadsheetTitle?: string;
  spreadsheetId?: string;
  spreadsheetUrl?: string;
  scriptEditorUrl?: string;
  hasCustomSpreadsheetTarget?: boolean;
  categoryRows?: string[][];
  aiRuleRows?: string[][];
  expenseRows?: string[][];
  incomeRows?: string[][];
  logRows?: string[][];
  categoryIcons?: Record<string, string>;
}

export async function fetchSpreadsheetRevision(
  appsScriptUrl?: string,
): Promise<{ supported: boolean; revision: string | null }> {
  const res = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    error?: string;
    revision?: string;
  }>(appsScriptUrl, {
    action: 'getDataRevision',
    token: getInMemorySessionToken(),
  });

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (res.ok === true && typeof res.revision === 'string') {
    return { supported: true, revision: res.revision };
  }

  const rawErr = String(res.error || '');
  if (isLegacyAppsScriptError(rawErr)) {
    return { supported: false, revision: null };
  }

  throw new Error(rawErr || 'Gagal memeriksa pembaruan data.');
}

async function fetchSpreadsheetMatrices(appsScriptUrl?: string): Promise<{
  revision?: string;
  spreadsheetTitle: string;
  spreadsheetId: string;
  spreadsheetUrl?: string;
  scriptEditorUrl?: string;
  hasCustomSpreadsheetTarget: boolean;
  aiRulesSupported: boolean;
  categoryRows: string[][];
  aiRuleRows: string[][];
  expenseRows: string[][];
  incomeRows: string[][];
  logRows: string[][];
}> {
  const res = await postToAppsScript<ReadAllResponse>(appsScriptUrl, {
    action: 'readAll',
    token: getInMemorySessionToken(),
  });

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (res.ok === true && Array.isArray(res.expenseRows)) {
    if (res.categoryIcons && typeof res.categoryIcons === 'object') {
      mergeCategoryIconsFromServer(res.categoryIcons);
    }
    return {
      revision: typeof res.revision === 'string' ? res.revision : undefined,
      spreadsheetTitle:
        typeof res.spreadsheetTitle === 'string' && res.spreadsheetTitle.trim()
          ? res.spreadsheetTitle.trim()
          : 'Spreadsheet Keuangan',
      spreadsheetId: '',
      spreadsheetUrl:
        typeof res.spreadsheetUrl === 'string' &&
        res.spreadsheetUrl.startsWith('https://docs.google.com/spreadsheets/')
          ? res.spreadsheetUrl.trim()
          : undefined,
      scriptEditorUrl:
        typeof res.scriptEditorUrl === 'string' &&
        res.scriptEditorUrl.startsWith('https://script.google.com/d/')
          ? res.scriptEditorUrl.trim()
          : undefined,
      hasCustomSpreadsheetTarget: Boolean(res.hasCustomSpreadsheetTarget),
      aiRulesSupported: Array.isArray(res.aiRuleRows),
      categoryRows: Array.isArray(res.categoryRows) ? res.categoryRows : [],
      aiRuleRows: Array.isArray(res.aiRuleRows) ? res.aiRuleRows : [],
      expenseRows: Array.isArray(res.expenseRows) ? res.expenseRows : [],
      incomeRows: Array.isArray(res.incomeRows) ? res.incomeRows : [],
      logRows: Array.isArray(res.logRows) ? res.logRows : [],
    };
  }

  if (!isLegacyAppsScriptError(String(res.error || ''))) {
    throw new Error(res.error || 'Gagal membaca data dari Apps Script.');
  }

  if (!TARGET_SPREADSHEET_ID) {
    throw new Error(
      'Kode Apps Script Anda masih versi lama. Salin kode terbaru dari menu "Setup Apps Script" lalu Deploy New Version.',
    );
  }

  const [expenseRows, incomeRows, categoryRows] = await Promise.all([
    fetchPublicSheetCsv(TARGET_SPREADSHEET_ID, EXPENSE_SHEET_TITLE),
    fetchPublicSheetCsv(TARGET_SPREADSHEET_ID, INCOME_SHEET_TITLE),
    fetchPublicSheetCsv(TARGET_SPREADSHEET_ID, CATEGORY_SHEET_TITLE),
  ]);

  return {
    spreadsheetTitle: 'Spreadsheet Keuangan',
    spreadsheetId: '',
    hasCustomSpreadsheetTarget: false,
    aiRulesSupported: false,
    categoryRows,
    aiRuleRows: [],
    expenseRows,
    incomeRows,
    logRows: [],
  };
}

async function loadAndCacheSpreadsheet(
  appsScriptUrl?: string,
  forceRefresh = false,
): Promise<CachedSpreadsheetData> {
  const now = Date.now();
  if (!forceRefresh && sheetCache && now - sheetCache.fetchedAtMs < CACHE_TTL_MS) {
    return sheetCache;
  }

  if (inFlightLoad && !forceRefresh) {
    return inFlightLoad;
  }

  inFlightLoad = (async () => {
    const matrices = await fetchSpreadsheetMatrices(appsScriptUrl);
    const categories = parseCategorySheetAB(matrices.categoryRows);
    const aiRules = parseAiRuleSheetABC(matrices.aiRuleRows);
    const expenseRecords = parseExpenseRowsAD(
      matrices.expenseRows,
      EXPENSE_SHEET_TITLE,
    );
    const incomeRecords = parseIncomeRowsAC(
      matrices.incomeRows,
      INCOME_SHEET_TITLE,
    );
    const logEntries = parseLogDataRows(matrices.logRows);

    const transactions = [...expenseRecords, ...incomeRecords].sort((a, b) => {
      const dateCmp = (b.date || '').localeCompare(a.date || '');
      if (dateCmp !== 0) return dateCmp;
      return b.rowIndex - a.rowIndex;
    });

    const overallSummary = computeOverallSummary(transactions);

    let latestMonthRows = 0;
    if (overallSummary.latestMonthKey) {
      for (const tx of transactions) {
        if (tx.date.startsWith(overallSummary.latestMonthKey)) {
          latestMonthRows += 1;
        }
      }
    }
    const initialSliceCount = Math.min(
      transactions.length,
      Math.max(150, Math.min(350, latestMonthRows || 150)),
    );

    const nextCache: CachedSpreadsheetData = {
      fetchedAtMs: Date.now(),
      loadedAt: new Date().toISOString(),
      spreadsheetTitle: matrices.spreadsheetTitle,
      spreadsheetId: matrices.spreadsheetId,
      spreadsheetUrl: matrices.spreadsheetUrl,
      scriptEditorUrl: matrices.scriptEditorUrl,
      hasCustomSpreadsheetTarget: matrices.hasCustomSpreadsheetTarget,
      categories,
      aiRules,
      aiRulesSupported: matrices.aiRulesSupported,
      overallSummary,
      transactions,
      logEntries,
      initialSliceCount,
      revision: matrices.revision,
    };
    sheetCache = nextCache;
    return nextCache;
  })();

  try {
    return await inFlightLoad;
  } finally {
    inFlightLoad = null;
  }
}

export async function loadBootstrapData(
  forceRefresh = false,
  appsScriptUrl?: string,
): Promise<BootstrapPayload> {
  const cached = await loadAndCacheSpreadsheet(appsScriptUrl, forceRefresh);
  const initialTransactions = cached.transactions.slice(
    0,
    cached.initialSliceCount,
  );

  return {
    spreadsheetTitle: cached.spreadsheetTitle,
    spreadsheetId: cached.spreadsheetId,
    spreadsheetUrl: cached.spreadsheetUrl,
    scriptEditorUrl: cached.scriptEditorUrl,
    expenseTabTitle: EXPENSE_SHEET_TITLE,
    incomeTabTitle: INCOME_SHEET_TITLE,
    categoryTabTitle: CATEGORY_SHEET_TITLE,
    aiRuleTabTitle: AI_RULE_SHEET_TITLE,
    logTabTitle: LOG_SHEET_TITLE,
    categories: cached.categories,
    aiRules: cached.aiRules,
    aiRulesSupported: cached.aiRulesSupported,
    overallSummary: cached.overallSummary,
    initialTransactions,
    logEntries: cached.logEntries,
    loadedCount: initialTransactions.length,
    totalTransactionsCount: cached.transactions.length,
    hasMoreHistory: initialTransactions.length < cached.transactions.length,
    loadedAt: cached.loadedAt,
    serverAppsScriptConfigured: true,
    hasCustomSpreadsheetTarget: cached.hasCustomSpreadsheetTarget,
    revision: cached.revision,
  };
}

export async function loadHistoryChunk(
  offset: number,
  limit = 800,
): Promise<HistoryChunkPayload> {
  const cached = sheetCache || (await loadAndCacheSpreadsheet(undefined, false));
  const safeOffset = Number.isFinite(offset) && offset >= 0 ? Math.floor(offset) : 0;
  const safeLimit = Number.isFinite(limit)
    ? Math.min(1500, Math.max(100, Math.floor(limit)))
    : 800;

  const items = cached.transactions.slice(safeOffset, safeOffset + safeLimit);
  return {
    offset: safeOffset,
    limit: safeLimit,
    items,
    totalTransactionsCount: cached.transactions.length,
    hasMore: safeOffset + items.length < cached.transactions.length,
  };
}

function buildExpectedRowSnapshot(record: TransactionRecord) {
  return {
    date: record.date,
    rawDate: record.rawDate,
    description: record.description,
    category: record.type === 'pengeluaran' ? record.category : '',
    amount: record.amount,
  };
}

export async function writeViaAppsScript(
  appsScriptUrl: string | undefined,
  payload:
    | {
        action: 'append';
        sheetTitle: string;
        drafts: DraftTransaction[];
        sourceApi?: string;
      }
    | {
        action: 'update';
        sheetTitle: string;
        record: TransactionRecord;
        updated: {
          date: string;
          category: string;
          amount: number;
          description: string;
        };
      }
    | {
        action: 'delete';
        sheetTitle: string;
        rowIndex: number;
        record?: TransactionRecord;
      },
): Promise<void> {
  let body: Record<string, unknown>;
  const token = getInMemorySessionToken();

  if (payload.action === 'append') {
    const rows = payload.drafts.map((d) =>
      buildWriteRow(d.type, {
        date: d.date,
        description: d.description,
        category: d.category,
        amount: Number(d.amount) || 0,
      }),
    );
    const resolvedSourceApi =
      payload.sourceApi !== undefined ? payload.sourceApi : getLastUsedAiApi();
    body = {
      action: 'append',
      sheetTitle: payload.sheetTitle,
      rows,
      sourceApi: resolvedSourceApi || '',
      token,
    };
  } else if (payload.action === 'update') {
    const row = buildWriteRow(payload.record.type, payload.updated);
    body = {
      action: 'update',
      sheetTitle: payload.sheetTitle,
      rowIndex: payload.record.rowIndex,
      row,
      expected: buildExpectedRowSnapshot(payload.record),
      token,
    };
  } else {
    body = {
      action: 'delete',
      sheetTitle: payload.sheetTitle,
      rowIndex: payload.rowIndex,
      ...(payload.record
        ? { expected: buildExpectedRowSnapshot(payload.record) }
        : {}),
      token,
    };
  }

  const res = await postToAppsScript(appsScriptUrl, body);
  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }
  if (res.conflict) {
    clearSheetCache();
    throw new AppsScriptConflictError(
      res.error ||
        'Data di Google Sheets baru saja berubah atau bergeser (kemungkinan dari Bot Telegram). Data telah disegarkan otomatis.',
    );
  }
  if (res.ok === false || res.error) {
    throw new Error(
      res.error ||
        'Gagal menyimpan melalui Apps Script. Pastikan Web App di-deploy dengan akses "Anyone".',
    );
  }

  clearSheetCache();
}

export async function batchUpdateViaAppsScript(
  appsScriptUrl: string | undefined,
  payload: {
    sheetTitle: string;
    items: Array<{
      record: TransactionRecord;
      updated: {
        date: string;
        category: string;
        amount: number;
        description: string;
      };
    }>;
  },
): Promise<void> {
  const token = getInMemorySessionToken();
  const res = await postToAppsScript(appsScriptUrl, {
    action: 'batchUpdate',
    sheetTitle: payload.sheetTitle,
    items: payload.items.map((item) => ({
      rowIndex: item.record.rowIndex,
      row: buildWriteRow(item.record.type, item.updated),
      expected: buildExpectedRowSnapshot(item.record),
    })),
    token,
  });

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }
  if (res.conflict) {
    clearSheetCache();
    throw new AppsScriptConflictError(
      res.error ||
        'Sebagian data yang dipilih baru saja berubah atau bergeser di Google Sheets. Pembaruan masal dibatalkan agar data tetap aman.',
    );
  }
  if (res.ok !== true || res.error) {
    const rawErr = String(res.error || '');
    if (isLegacyAppsScriptError(rawErr)) {
      throw new Error(
        'Fitur Edit Masal memerlukan kode Apps Script terbaru. Salin kode terbaru dari menu Pengaturan > Koneksi Apps Script lalu Deploy New Version.',
      );
    }
    throw new Error(rawErr || 'Gagal memperbarui transaksi secara masal.');
  }

  clearSheetCache();
}

export async function batchDeleteViaAppsScript(
  appsScriptUrl: string | undefined,
  payload: {
    sheetTitle: string;
    records: TransactionRecord[];
  },
): Promise<void> {
  const token = getInMemorySessionToken();
  const res = await postToAppsScript(appsScriptUrl, {
    action: 'batchDelete',
    sheetTitle: payload.sheetTitle,
    items: payload.records.map((record) => ({
      rowIndex: record.rowIndex,
      expected: buildExpectedRowSnapshot(record),
    })),
    token,
  });

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }
  if (res.conflict) {
    clearSheetCache();
    throw new AppsScriptConflictError(
      res.error ||
        'Sebagian data yang dipilih baru saja berubah atau bergeser di Google Sheets. Penghapusan masal dibatalkan demi keamanan data.',
    );
  }
  if (res.ok !== true || res.error) {
    const rawErr = String(res.error || '');
    if (isLegacyAppsScriptError(rawErr)) {
      throw new Error(
        'Fitur Hapus Masal memerlukan kode Apps Script terbaru. Salin kode terbaru dari menu Pengaturan > Koneksi Apps Script lalu Deploy New Version.',
      );
    }
    throw new Error(rawErr || 'Gagal menghapus transaksi secara masal.');
  }

  clearSheetCache();
}

export async function appendCategoryKeywordsInSheet(
  appsScriptUrl: string | undefined,
  payload: {
    sheetTitle?: string;
    categoryName: string;
    keywords: string[];
  },
): Promise<{
  rowIndex?: number;
  updatedGuide?: string;
  addedKeywords: string[];
}> {
  const token = getInMemorySessionToken();
  const res = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    error?: string;
    rowIndex?: number;
    updatedGuide?: string;
    addedKeywords?: string[];
  }>(appsScriptUrl, {
    action: 'appendCategoryKeywords',
    sheetTitle: payload.sheetTitle || CATEGORY_SHEET_TITLE,
    categoryName: payload.categoryName.trim(),
    keywords: payload.keywords.map((k) => k.trim()).filter(Boolean),
    token,
  });

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }
  if (res.ok !== true || res.error) {
    const rawErr = String(res.error || '');
    if (isLegacyAppsScriptError(rawErr)) {
      throw new Error(
        'Fitur pembaruan kata kunci kategori otomatis memerlukan kode Apps Script terbaru. Salin kode terbaru lalu Deploy New Version.',
      );
    }
    throw new Error(rawErr || 'Gagal memperbarui keterangan kategori otomatis.');
  }

  clearSheetCache();
  return {
    rowIndex: typeof res.rowIndex === 'number' ? res.rowIndex : undefined,
    updatedGuide:
      typeof res.updatedGuide === 'string' ? res.updatedGuide : undefined,
    addedKeywords: Array.isArray(res.addedKeywords) ? res.addedKeywords : [],
  };
}

export interface SaveCategoryPayload {
  mode: 'add' | 'update';
  sheetTitle: string;
  rowIndex?: number;
  oldName?: string;
  name: string;
  guide: string;
  syncExpenseRows?: boolean;
  iconKey?: string | null;
}

export async function saveCategoryInSheet(
  appsScriptUrl: string | undefined,
  payload: SaveCategoryPayload,
): Promise<{ rowIndex?: number; updatedTransactionsCount?: number }> {
  const token = getInMemorySessionToken();
  const body =
    payload.mode === 'add'
      ? {
          action: 'addCategory',
          sheetTitle: payload.sheetTitle || CATEGORY_SHEET_TITLE,
          name: payload.name.trim(),
          guide: payload.guide.trim(),
          ...(payload.iconKey !== undefined
            ? { iconKey: payload.iconKey || '' }
            : {}),
          token,
        }
      : {
          action: 'updateCategory',
          sheetTitle: payload.sheetTitle || CATEGORY_SHEET_TITLE,
          rowIndex: payload.rowIndex,
          oldName: payload.oldName || '',
          name: payload.name.trim(),
          guide: payload.guide.trim(),
          syncExpenseRows: Boolean(payload.syncExpenseRows),
          ...(payload.iconKey !== undefined
            ? { iconKey: payload.iconKey || '' }
            : {}),
          token,
        };

  const res = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    error?: string;
    rowIndex?: number;
    updatedTransactionsCount?: number;
  }>(appsScriptUrl, body);

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (res.ok !== true || res.error) {
    const rawErr = String(res.error || '');
    if (isLegacyAppsScriptError(rawErr)) {
      throw new Error(
        'Fitur tambah/edit kategori memerlukan kode Apps Script terbaru. Buka menu "Setup Apps Script" → salin kode terbaru → Deploy New Version.',
      );
    }
    throw new Error(rawErr || 'Gagal menyimpan kategori ke Google Sheets.');
  }

  clearSheetCache();
  return {
    rowIndex: typeof res.rowIndex === 'number' ? res.rowIndex : undefined,
    updatedTransactionsCount:
      typeof res.updatedTransactionsCount === 'number'
        ? res.updatedTransactionsCount
        : undefined,
  };
}

export async function saveCategoryIconInSheet(
  appsScriptUrl: string | undefined,
  payload: { name: string; iconKey: string | null },
): Promise<{ syncedToServer: boolean }> {
  const token = getInMemorySessionToken();
  const res = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    error?: string;
  }>(appsScriptUrl, {
    action: 'updateCategoryIcon',
    name: payload.name.trim(),
    iconKey: payload.iconKey || '',
    token,
  });

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (res.ok !== true || res.error) {
    if (isLegacyAppsScriptError(String(res.error || ''))) {
      return { syncedToServer: false };
    }
    return { syncedToServer: false };
  }

  clearSheetCache();
  return { syncedToServer: true };
}

export async function restoreFromLogEntry(
  appsScriptUrl: string | undefined,
  payload: {
    actionType: string;
    sheetTarget: string;
    rowTarget: string;
    previousData: string;
    newData: string;
  },
): Promise<{ message: string }> {
  const token = getInMemorySessionToken();
  const res = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    message?: string;
    error?: string;
  }>(appsScriptUrl, {
    action: 'restoreFromLog',
    actionType: payload.actionType,
    sheetTarget: payload.sheetTarget,
    rowTarget: payload.rowTarget,
    previousData: payload.previousData,
    newData: payload.newData,
    token,
  });

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (res.ok !== true || res.error) {
    const rawErr = String(res.error || '');
    if (isLegacyAppsScriptError(rawErr)) {
      throw new Error(
        'Fitur Pulihkan Data dari Log memerlukan kode Apps Script terbaru. Buka "Pengaturan Apps Script" -> salin kode terbaru -> Deploy New Version.',
      );
    }
    throw new Error(rawErr || 'Gagal memulihkan data dari log.');
  }

  clearSheetCache();
  return {
    message: res.message || 'Data berhasil dipulihkan dari log.',
  };
}

export async function setSpreadsheetConfigInAppsScript(
  appsScriptUrl: string | undefined,
  spreadsheetId: string,
): Promise<{
  spreadsheetTitle: string;
  hasCustomSpreadsheetTarget: boolean;
  createdSheets: string[];
}> {
  const token = getInMemorySessionToken();
  const res = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    spreadsheetTitle?: string;
    hasCustomSpreadsheetTarget?: boolean;
    createdSheets?: string[];
    error?: string;
  }>(appsScriptUrl, {
    action: 'setSpreadsheetConfig',
    spreadsheetId: spreadsheetId.trim(),
    token,
  });

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (res.ok !== true || res.error) {
    const rawErr = String(res.error || '');
    if (isLegacyAppsScriptError(rawErr)) {
      throw new Error(
        'Fitur hubungkan Spreadsheet baru membutuhkan kode Apps Script terbaru. Salin kode terbaru dari menu Koneksi Apps Script lalu Deploy New Version.',
      );
    }
    throw new Error(rawErr || 'Gagal menghubungkan Spreadsheet tujuan.');
  }

  clearSheetCache();
  return {
    spreadsheetTitle: res.spreadsheetTitle || 'Spreadsheet Keuangan',
    hasCustomSpreadsheetTarget: Boolean(res.hasCustomSpreadsheetTarget),
    createdSheets: Array.isArray(res.createdSheets) ? res.createdSheets : [],
  };
}

export async function initializeSheetsInAppsScript(
  appsScriptUrl: string | undefined,
): Promise<{
  spreadsheetTitle: string;
  createdSheets: string[];
}> {
  const token = getInMemorySessionToken();
  const res = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    spreadsheetTitle?: string;
    createdSheets?: string[];
    error?: string;
  }>(appsScriptUrl, {
    action: 'initializeSheets',
    token,
  });

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (res.ok !== true || res.error) {
    const rawErr = String(res.error || '');
    if (isLegacyAppsScriptError(rawErr)) {
      throw new Error(
        'Fitur pembuatan sheet otomatis membutuhkan kode Apps Script terbaru. Salin kode terbaru lalu Deploy New Version.',
      );
    }
    throw new Error(rawErr || 'Gagal memeriksa atau membuat sheet otomatis.');
  }

  clearSheetCache();
  return {
    spreadsheetTitle: res.spreadsheetTitle || 'Spreadsheet Keuangan',
    createdSheets: Array.isArray(res.createdSheets) ? res.createdSheets : [],
  };
}

export interface SaveAiRulePayload {
  mode: 'add' | 'update';
  sheetTitle?: string;
  rowIndex?: number;
  oldTitle?: string;
  title: string;
  instruction: string;
  enabled: boolean;
}

export async function saveAiRuleInSheet(
  appsScriptUrl: string | undefined,
  payload: SaveAiRulePayload,
): Promise<{ rowIndex?: number }> {
  const token = getInMemorySessionToken();
  const body =
    payload.mode === 'add'
      ? {
          action: 'addAiRule',
          sheetTitle: payload.sheetTitle || AI_RULE_SHEET_TITLE,
          title: payload.title.trim(),
          instruction: payload.instruction.trim(),
          enabled: payload.enabled,
          token,
        }
      : {
          action: 'updateAiRule',
          sheetTitle: payload.sheetTitle || AI_RULE_SHEET_TITLE,
          rowIndex: payload.rowIndex,
          oldTitle: payload.oldTitle || '',
          title: payload.title.trim(),
          instruction: payload.instruction.trim(),
          enabled: payload.enabled,
          token,
        };

  const res = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    error?: string;
    rowIndex?: number;
  }>(appsScriptUrl, body);

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (res.ok !== true || res.error) {
    const rawErr = String(res.error || '');
    if (isLegacyAppsScriptError(rawErr)) {
      throw new Error(
        'Fitur aturan AI kustom memerlukan kode Apps Script terbaru. Buka menu "Setup Apps Script" → salin kode terbaru → Deploy New Version.',
      );
    }
    throw new Error(rawErr || 'Gagal menyimpan aturan AI ke Google Sheets.');
  }

  clearSheetCache();
  return {
    rowIndex: typeof res.rowIndex === 'number' ? res.rowIndex : undefined,
  };
}

export async function deleteAiRuleInSheet(
  appsScriptUrl: string | undefined,
  payload: { sheetTitle?: string; rowIndex?: number; title: string },
): Promise<void> {
  const token = getInMemorySessionToken();
  const res = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    error?: string;
  }>(appsScriptUrl, {
    action: 'deleteAiRule',
    sheetTitle: payload.sheetTitle || AI_RULE_SHEET_TITLE,
    rowIndex: payload.rowIndex,
    title: payload.title,
    token,
  });

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (res.ok !== true || res.error) {
    const rawErr = String(res.error || '');
    if (isLegacyAppsScriptError(rawErr)) {
      throw new Error(
        'Fitur hapus aturan AI memerlukan kode Apps Script terbaru. Salin kode terbaru lalu Deploy New Version.',
      );
    }
    throw new Error(rawErr || 'Gagal menghapus aturan AI.');
  }

  clearSheetCache();
}

export async function resetAiRulesInSheet(
  appsScriptUrl: string | undefined,
  sheetTitle = AI_RULE_SHEET_TITLE,
): Promise<{ count: number }> {
  const token = getInMemorySessionToken();
  const res = await postToAppsScript<{
    ok?: boolean;
    unauthorized?: boolean;
    count?: number;
    error?: string;
  }>(appsScriptUrl, {
    action: 'resetAiRules',
    sheetTitle,
    token,
  });

  if (res.unauthorized) {
    notifySessionExpired();
    throw new Error(
      res.error || 'Sesi Anda telah berakhir. Silakan masukkan sandi kembali.',
    );
  }

  if (res.ok !== true || res.error) {
    const rawErr = String(res.error || '');
    if (isLegacyAppsScriptError(rawErr)) {
      throw new Error(
        'Fitur reset aturan AI memerlukan kode Apps Script terbaru. Salin kode terbaru lalu Deploy New Version.',
      );
    }
    throw new Error(rawErr || 'Gagal mengembalikan aturan AI bawaan.');
  }

  clearSheetCache();
  return { count: Number(res.count) || 5 };
}
