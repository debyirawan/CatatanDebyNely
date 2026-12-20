export type TransactionType = 'pengeluaran' | 'pemasukan';

export interface CategoryRule {
  name: string; // Kolom A: nama kategori resmi
  guide: string; // Kolom B: keterangan kategori untuk acuan Gemini AI
  rowIndex?: number; // 1-based row index in KATEGORI sheet
}

export interface CategoryCatalog {
  headerName: string;
  headerGuide: string;
  rules: CategoryRule[];
  categories: string[];
}

export type TransactionSyncState = 'syncing' | 'failed';
export type TransactionSyncKind = 'append' | 'update' | 'delete';

export interface TransactionRecord {
  id: string;
  clientKey?: string;
  type: TransactionType;
  sheetTitle: string;
  rowIndex: number; // 1-based row index in Google Sheet
  date: string; // normalized YYYY-MM-DD (or '' if unparseable)
  rawDate: string;
  description: string;
  category: string; // Kolom C pada input pengeluaran; '' pada input pemasukan
  amount: number;
  syncState?: TransactionSyncState;
  syncError?: string;
  retryKind?: TransactionSyncKind;
}

export interface MonthlyAggregate {
  monthKey: string;
  income: number;
  expense: number;
  incomeCount: number;
  expenseCount: number;
}

export interface CategoryAggregate {
  category: string;
  amount: number;
  count: number;
  percentage: number;
}

export interface OverallSummary {
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
  incomeCount: number;
  expenseCount: number;
  totalCount: number;
  expenseRatio: number;
  latestMonthKey: string;
  monthly: MonthlyAggregate[];
  expenseCategories: CategoryAggregate[];
}

export interface DataLogEntry {
  rowIndex: number;
  timestamp: string;
  action: string;
  sheetTarget: string;
  rowTarget: string;
  previousData: string;
  newData: string;
  summary: string;
  statusSource: string;
}

export interface AiInputRule {
  title: string; // Kolom A: judul aturan
  instruction: string; // Kolom B: isi aturan / panduan AI
  enabled: boolean; // Kolom C: AKTIF / NONAKTIF
  rowIndex?: number; // 1-based row index in ATURAN_AI sheet
}

export interface AiRuleCatalog {
  rules: AiInputRule[];
}

export interface BootstrapPayload {
  spreadsheetTitle: string;
  spreadsheetId: string;
  spreadsheetUrl?: string;
  scriptEditorUrl?: string;
  expenseTabTitle: string;
  incomeTabTitle: string;
  categoryTabTitle: string;
  aiRuleTabTitle?: string;
  logTabTitle: string;
  categories: CategoryCatalog;
  aiRules?: AiRuleCatalog;
  aiRulesSupported?: boolean;
  overallSummary: OverallSummary;
  initialTransactions: TransactionRecord[];
  logEntries: DataLogEntry[];
  loadedCount: number;
  totalTransactionsCount: number;
  hasMoreHistory: boolean;
  loadedAt: string;
  serverAppsScriptConfigured: boolean;
  hasCustomSpreadsheetTarget?: boolean;
  revision?: string;
}

export interface HistoryChunkPayload {
  offset: number;
  limit: number;
  items: TransactionRecord[];
  totalTransactionsCount: number;
  hasMore: boolean;
}

export interface DraftTransaction {
  tempId: string;
  type: TransactionType;
  date: string;
  category: string;
  amount: string;
  description: string;
  aiNote?: string;
  aiModel?: string;
  aiOriginalCategory?: string;
  aiSourceText?: string;
}

export type PeriodPreset =
  | 'all'
  | 'this-month'
  | 'last-month'
  | 'last-3-months'
  | 'this-year'
  | 'custom';

export interface FilterState {
  period: PeriodPreset;
  customStart: string;
  customEnd: string;
  type: 'all' | TransactionType;
  category: string;
  search: string;
  sortField: 'date' | 'amount' | 'category';
  sortDir: 'asc' | 'desc';
}

export interface ParsedAITransaction {
  type: TransactionType;
  date: string;
  category: string;
  amount: number;
  description: string;
  note?: string;
  aiModel?: string;
}
