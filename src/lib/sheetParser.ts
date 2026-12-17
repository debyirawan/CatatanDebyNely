import {
  AiInputRule,
  AiRuleCatalog,
  CategoryAggregate,
  CategoryCatalog,
  CategoryRule,
  DataLogEntry,
  MonthlyAggregate,
  OverallSummary,
  TransactionRecord,
  TransactionType,
} from '../types/finance';

export const TARGET_SPREADSHEET_ID = '';

export const EXPENSE_SHEET_TITLE = 'input PENGELUARAN';
export const INCOME_SHEET_TITLE = 'input PEMASUKAN';
export const CATEGORY_SHEET_TITLE = 'KATEGORI';
export const AI_RULE_SHEET_TITLE = 'ATURAN_AI';
export const LOG_SHEET_TITLE = 'LogData';

export function normalizeHeader(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseFlexibleAmount(raw: string): number {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return 0;

  let s = cleaned
    .replace(/rp/gi, '')
    .replace(/idr/gi, '')
    .replace(/\s+/g, '');

  const isNeg = s.startsWith('-') || (s.startsWith('(') && s.endsWith(')'));
  s = s.replace(/[()-]/g, '');

  if (!s) return 0;

  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) {
    s = s.replace(/,/g, '');
  } else if (/^\d+,\d{1,2}$/.test(s)) {
    s = s.replace(',', '.');
  } else {
    const dotCount = (s.match(/\./g) || []).length;
    const commaCount = (s.match(/,/g) || []).length;
    if (dotCount > 1) s = s.replace(/\./g, '');
    if (commaCount > 1) s = s.replace(/,/g, '');
    s = s.replace(/,/g, '');
  }

  const num = Number(s);
  if (!Number.isFinite(num)) return 0;
  return isNeg ? Math.abs(num) : Math.abs(num);
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  januari: 1,
  january: 1,
  feb: 2,
  februari: 2,
  february: 2,
  mar: 3,
  maret: 3,
  march: 3,
  apr: 4,
  april: 4,
  mei: 5,
  may: 5,
  jun: 6,
  juni: 6,
  june: 6,
  jul: 7,
  juli: 7,
  july: 7,
  agu: 8,
  ags: 8,
  agustus: 8,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oktober: 10,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  des: 12,
  desember: 12,
  dec: 12,
  december: 12,
};

function toISODate(y: number, m: number, d: number): string {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return '';
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function parseFlexibleDate(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';

  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return toISODate(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3]),
    );
  }

  const dmyMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (dmyMatch) {
    let day = Number(dmyMatch[1]);
    let month = Number(dmyMatch[2]);
    let year = Number(dmyMatch[3]);
    if (year < 100) year += 2000;
    if (month > 12 && day <= 12) {
      [day, month] = [month, day];
    }
    return toISODate(year, month, day);
  }

  const textMatch = s.match(/^(\d{1,2})[\s-]+([a-zA-Z]+)[\s,-]+(\d{2,4})/);
  if (textMatch) {
    const day = Number(textMatch[1]);
    const monthKey = textMatch[2].toLowerCase();
    const month = MONTH_MAP[monthKey];
    let year = Number(textMatch[3]);
    if (year < 100) year += 2000;
    if (month) {
      return toISODate(year, month, day);
    }
  }

  return '';
}

/**
 * Membaca daftar kategori resmi dari sheet `kategori`:
 * - Kolom A (indeks 0): nama kategori
 * - Kolom B (indeks 1): keterangan kategori sebagai acuan Gemini AI
 */
export function parseCategorySheetAB(rows: string[][]): CategoryCatalog {
  if (rows.length === 0) {
    return {
      headerName: 'kategori',
      headerGuide: 'keterangan kategori',
      rules: [],
      categories: [],
    };
  }

  const colA0 = String(rows[0]?.[0] || '').trim();
  const colB0 = String(rows[0]?.[1] || '').trim();
  const normA0 = normalizeHeader(colA0);
  const normB0 = normalizeHeader(colB0);

  const hasHeader =
    normA0.includes('kategori') ||
    normA0 === 'category' ||
    normB0.includes('keterangan');

  const startIdx = hasHeader ? 1 : 0;
  const headerName = hasHeader && colA0 ? colA0 : 'kategori';
  const headerGuide = hasHeader && colB0 ? colB0 : 'keterangan kategori';

  const seen = new Map<string, CategoryRule>();
  for (let i = startIdx; i < rows.length; i++) {
    const name = String(rows[i]?.[0] || '').trim();
    const guide = String(rows[i]?.[1] || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const rowIndex = i + 1;
    if (!seen.has(key)) {
      seen.set(key, { name, guide, rowIndex });
    } else if (guide && !seen.get(key)!.guide) {
      seen.set(key, {
        name: seen.get(key)!.name,
        guide,
        rowIndex: seen.get(key)!.rowIndex ?? rowIndex,
      });
    }
  }

  const rules = Array.from(seen.values());
  return {
    headerName,
    headerGuide,
    rules,
    categories: rules.map((r) => r.name),
  };
}

export function parseAiRuleSheetABC(rows: string[][]): AiRuleCatalog {
  if (rows.length === 0) {
    return { rules: [] };
  }

  const colA0 = normalizeHeader(String(rows[0]?.[0] || ''));
  const colB0 = normalizeHeader(String(rows[0]?.[1] || ''));
  const hasHeader =
    colA0.includes('judul') ||
    colA0 === 'aturan' ||
    colB0.includes('isi aturan') ||
    colB0.includes('aturan');

  const startIdx = hasHeader ? 1 : 0;
  const rules: AiInputRule[] = [];

  for (let i = startIdx; i < rows.length; i++) {
    const title = String(rows[i]?.[0] || '').trim();
    const instruction = String(rows[i]?.[1] || '').trim();
    const enabledRaw = String(rows[i]?.[2] || '').trim().toLowerCase();
    if (!title && !instruction) continue;
    const enabled =
      !enabledRaw ||
      (enabledRaw !== 'nonaktif' &&
        enabledRaw !== 'tidak' &&
        enabledRaw !== 'false' &&
        enabledRaw !== '0' &&
        enabledRaw !== 'off' &&
        enabledRaw !== 'no');
    rules.push({
      title: title || `Aturan #${i + 1}`,
      instruction,
      enabled,
      rowIndex: i + 1,
    });
  }

  return { rules };
}

function findHeaderRowIndex(rows: string[][], expectedColCount: number): number {
  const limit = Math.min(rows.length, 5);
  for (let i = 0; i < limit; i++) {
    const slice = (rows[i] || []).slice(0, expectedColCount).map((c) => normalizeHeader(String(c || '')));
    if (slice.some((c) => c === 'tanggal' || c === 'tgl' || c === 'date')) {
      return i;
    }
  }
  return 0;
}

/**
 * Membaca sheet `input pengeluaran` secara ketat hanya pada Kolom A-D:
 * A (0): TANGGAL
 * B (1): KETERANGAN
 * C (2): KATEGORI
 * D (3): PENGELUARAN
 */
export function parseExpenseRowsAD(
  rows: string[][],
  sheetTitle = EXPENSE_SHEET_TITLE,
): TransactionRecord[] {
  if (rows.length === 0) return [];
  const headerIdx = findHeaderRowIndex(rows, 4);
  const results: TransactionRecord[] = [];

  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const rawDate = String(r[0] || '').trim();
    const description = String(r[1] || '').trim();
    const category = String(r[2] || '').trim();
    const rawAmount = String(r[3] || '').trim();

    if (!rawDate && !description && !category && !rawAmount) continue;

    const date = parseFlexibleDate(rawDate);
    const amount = parseFlexibleAmount(rawAmount);

    const isSummaryLabel = /^(total|jumlah|subtotal|saldo|grand total)\b/i.test(
      rawDate || description,
    );
    if (isSummaryLabel && !date) continue;
    if (!date && amount === 0 && !category) continue;

    const rowIndex = i + 1;
    results.push({
      id: `pengeluaran-${rowIndex}`,
      type: 'pengeluaran',
      sheetTitle,
      rowIndex,
      date,
      rawDate,
      description,
      category: category || 'Tanpa Kategori',
      amount,
    });
  }

  return results;
}

/**
 * Membaca sheet `input pemasukan` secara ketat hanya pada Kolom A-C:
 * A (0): TANGGAL
 * B (1): KETERANGAN
 * C (2): NOMINAL
 */
export function parseIncomeRowsAC(
  rows: string[][],
  sheetTitle = INCOME_SHEET_TITLE,
): TransactionRecord[] {
  if (rows.length === 0) return [];
  const headerIdx = findHeaderRowIndex(rows, 3);
  const results: TransactionRecord[] = [];

  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const rawDate = String(r[0] || '').trim();
    const description = String(r[1] || '').trim();
    const rawAmount = String(r[2] || '').trim();

    if (!rawDate && !description && !rawAmount) continue;

    const date = parseFlexibleDate(rawDate);
    const amount = parseFlexibleAmount(rawAmount);

    const isSummaryLabel = /^(total|jumlah|subtotal|saldo|grand total)\b/i.test(
      rawDate || description,
    );
    if (isSummaryLabel && !date) continue;
    if (!date && amount === 0 && !description) continue;

    const rowIndex = i + 1;
    results.push({
      id: `pemasukan-${rowIndex}`,
      type: 'pemasukan',
      sheetTitle,
      rowIndex,
      date,
      rawDate,
      description,
      category: '',
      amount,
    });
  }

  return results;
}

/**
 * Membaca sheet `LogData` (Kolom A-H) secara berurutan dari atas ke bawah
 * (data terbaru berada tepat di bawah baris header judul).
 */
export function parseLogDataRows(rows: string[][]): DataLogEntry[] {
  if (rows.length === 0) return [];
  const firstCol0 = normalizeHeader(String(rows[0]?.[0] || ''));
  const firstCol1 = normalizeHeader(String(rows[0]?.[1] || ''));
  const hasHeader =
    firstCol0.includes('waktu') ||
    firstCol0.includes('time') ||
    firstCol1.includes('aksi') ||
    firstCol1.includes('action');

  const startIdx = hasHeader ? 1 : 0;
  const entries: DataLogEntry[] = [];

  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i] || [];
    const timestamp = String(r[0] || '').trim();
    const action = String(r[1] || '').trim();
    const sheetTarget = String(r[2] || '').trim();
    const rowTarget = String(r[3] || '').trim();
    const previousData = String(r[4] || '').trim();
    const newData = String(r[5] || '').trim();
    const summary = String(r[6] || '').trim();
    const statusSource = String(r[7] || '').trim();

    if (!timestamp && !action && !summary && !previousData && !newData) {
      continue;
    }

    entries.push({
      rowIndex: i + 1,
      timestamp,
      action: action || 'Perubahan Data',
      sheetTarget,
      rowTarget,
      previousData,
      newData,
      summary,
      statusSource,
    });
  }

  return entries;
}

/**
 * Menyusun baris tepat sesuai kolom sheet:
 * - pengeluaran: Kolom A-D [Tanggal, Keterangan, Kategori, Nominal]
 * - pemasukan: Kolom A-C [Tanggal, Keterangan, Nominal]
 */
export function buildWriteRow(
  type: TransactionType,
  values: {
    date: string;
    description: string;
    category: string;
    amount: number;
  },
): string[] {
  const cleanDate = values.date.trim();
  const cleanDesc = values.description.trim();
  const cleanAmount = String(Math.round(Number(values.amount) || 0));

  if (type === 'pemasukan') {
    return [cleanDate, cleanDesc, cleanAmount];
  }
  return [cleanDate, cleanDesc, values.category.trim(), cleanAmount];
}

export function computeOverallSummary(
  transactions: TransactionRecord[],
): OverallSummary {
  let totalIncome = 0;
  let totalExpense = 0;
  let incomeCount = 0;
  let expenseCount = 0;

  const monthMap = new Map<
    string,
    { income: number; expense: number; incomeCount: number; expenseCount: number }
  >();
  const expenseCatMap = new Map<string, { amount: number; count: number }>();

  for (const tx of transactions) {
    const monthKey =
      tx.date && /^\d{4}-\d{2}/.test(tx.date) ? tx.date.slice(0, 7) : '';

    if (tx.type === 'pemasukan') {
      totalIncome += tx.amount;
      incomeCount += 1;
      if (monthKey) {
        const entry = monthMap.get(monthKey) || {
          income: 0,
          expense: 0,
          incomeCount: 0,
          expenseCount: 0,
        };
        entry.income += tx.amount;
        entry.incomeCount += 1;
        monthMap.set(monthKey, entry);
      }
    } else {
      totalExpense += tx.amount;
      expenseCount += 1;
      if (monthKey) {
        const entry = monthMap.get(monthKey) || {
          income: 0,
          expense: 0,
          incomeCount: 0,
          expenseCount: 0,
        };
        entry.expense += tx.amount;
        entry.expenseCount += 1;
        monthMap.set(monthKey, entry);
      }

      const cat = tx.category || 'Tanpa Kategori';
      const catEntry = expenseCatMap.get(cat) || { amount: 0, count: 0 };
      catEntry.amount += tx.amount;
      catEntry.count += 1;
      expenseCatMap.set(cat, catEntry);
    }
  }

  const sortedMonthKeys = Array.from(monthMap.keys()).sort();
  const monthly: MonthlyAggregate[] = sortedMonthKeys.map((monthKey) => {
    const v = monthMap.get(monthKey)!;
    return {
      monthKey,
      income: v.income,
      expense: v.expense,
      incomeCount: v.incomeCount,
      expenseCount: v.expenseCount,
    };
  });

  const expenseCategories: CategoryAggregate[] = Array.from(
    expenseCatMap.entries(),
  )
    .map(([category, v]) => ({
      category,
      amount: v.amount,
      count: v.count,
      percentage: totalExpense > 0 ? (v.amount / totalExpense) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const latestMonthKey =
    sortedMonthKeys.length > 0
      ? sortedMonthKeys[sortedMonthKeys.length - 1]
      : '';

  return {
    totalIncome,
    totalExpense,
    netBalance: totalIncome - totalExpense,
    incomeCount,
    expenseCount,
    totalCount: transactions.length,
    expenseRatio:
      totalIncome > 0 ? Math.min(999, (totalExpense / totalIncome) * 100) : 0,
    latestMonthKey,
    monthly,
    expenseCategories,
  };
}
