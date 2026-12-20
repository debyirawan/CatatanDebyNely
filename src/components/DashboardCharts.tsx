import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  CalendarRange,
  ChevronDown,
  ChevronUp,
  Minus,
} from 'lucide-react';
import {
  CategoryAggregate,
  MonthlyAggregate,
  OverallSummary,
  TransactionRecord,
} from '../types/finance';
import {
  formatCompactIDR,
  formatDisplayDate,
  formatIDR,
  formatMonthLabel,
  getMonthBounds,
  getTodayISO,
} from '../lib/formatters';
import { EASE_OUT_EXPO } from '../lib/motionPresets';
import { CategoryIconBadge } from './CategoryIcon';
import { SimpleSelect } from './SimpleSelect';

const WEEKDAY_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

function getDayShortLabel(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  return WEEKDAY_SHORT[new Date(y, m - 1, d).getDay()] || '';
}

function getRelativeDayTag(isoDate: string, todayIso: string): string {
  if (isoDate === todayIso) return 'Hari ini';
  const [y, m, d] = todayIso.split('-').map(Number);
  const yesterday = new Date(y, m - 1, d - 1);
  const yIso = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
  if (isoDate === yIso) return 'Kemarin';
  return '';
}

function formatPctDelta(current: number, previous: number): string {
  if (previous <= 0) {
    return current > 0 ? 'Baru' : '0%';
  }
  const pct = ((current - previous) / previous) * 100;
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(1)}%`;
}

function formatAmountDelta(diff: number): string {
  if (diff === 0) return 'Rp0';
  const prefix = diff > 0 ? '+' : '-';
  return `${prefix}${formatCompactIDR(Math.abs(diff))}`;
}

interface DashboardChartsProps {
  transactions: TransactionRecord[];
  allTransactions?: TransactionRecord[];
  overallSummary: OverallSummary | null;
  useOverallSummary: boolean;
  isLoading: boolean;
  selectedCategory?: string;
  onSelectCategory?: (category: string) => void;
  onSelectMonth?: (monthKey: string) => void;
  accentBarClass?: string;
  cardBgClass?: string;
  sectionMode?: 'all' | 'summary' | 'trends';
}

interface MonthlyBucket {
  monthKey: string;
  label: string;
  income: number;
  expense: number;
  incomeCount: number;
  expenseCount: number;
}

interface DailyBucket {
  date: string;
  weekday: string;
  relativeTag: string;
  income: number;
  expense: number;
  net: number;
  incomeCount: number;
  expenseCount: number;
  totalCount: number;
  items: TransactionRecord[];
}

export const DashboardCharts: React.FC<DashboardChartsProps> = ({
  transactions,
  allTransactions,
  overallSummary,
  useOverallSummary,
  isLoading,
  selectedCategory = 'all',
  onSelectCategory,
  onSelectMonth,
  accentBarClass = 'bg-[#1E3A8A] bk-accent-bg',
  cardBgClass = 'bg-white border-slate-200',
  sectionMode = 'all',
}) => {
  const [monthRange, setMonthRange] = useState<'all' | '12m'>('all');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
  const [expandCategoryList, setExpandCategoryList] = useState(false);
  const [expandedCategoryShowAllItems, setExpandedCategoryShowAllItems] =
    useState(false);
  const [showAllDays, setShowAllDays] = useState(false);
  const [expandedDate, setExpandedDate] = useState<string | null>(null);

  const [comparisonTab, setComparisonTab] = useState<'pair' | 'table'>('pair');
  const [compareMonthA, setCompareMonthA] = useState<string>('');
  const [compareMonthB, setCompareMonthB] = useState<string>('');
  const hasUserPickedCompareRef = useRef(false);
  const [showAllComparisonCats, setShowAllComparisonCats] = useState(false);
  const [showAllComparisonMonths, setShowAllComparisonMonths] = useState(false);

  const currentMonthKey = useMemo(() => getMonthBounds(0).start.slice(0, 7), []);
  const previousMonthKey = useMemo(() => getMonthBounds(-1).start.slice(0, 7), []);

  const globalMonthlyBuckets = useMemo<MonthlyBucket[]>(() => {
    if (overallSummary && overallSummary.monthly.length > 0) {
      return overallSummary.monthly.map((m: MonthlyAggregate) => ({
        monthKey: m.monthKey,
        label: formatMonthLabel(m.monthKey),
        income: m.income,
        expense: m.expense,
        incomeCount: m.incomeCount,
        expenseCount: m.expenseCount,
      }));
    }

    const src = allTransactions || transactions;
    const map = new Map<
      string,
      { income: number; expense: number; incomeCount: number; expenseCount: number }
    >();
    for (const tx of src) {
      const monthKey =
        tx.date && /^\d{4}-\d{2}/.test(tx.date) ? tx.date.slice(0, 7) : '';
      if (!monthKey) continue;
      const entry = map.get(monthKey) || {
        income: 0,
        expense: 0,
        incomeCount: 0,
        expenseCount: 0,
      };
      if (tx.type === 'pemasukan') {
        entry.income += tx.amount;
        entry.incomeCount += 1;
      } else {
        entry.expense += tx.amount;
        entry.expenseCount += 1;
      }
      map.set(monthKey, entry);
    }

    return Array.from(map.keys())
      .sort()
      .map((monthKey) => {
        const val = map.get(monthKey)!;
        return {
          monthKey,
          label: formatMonthLabel(monthKey),
          income: val.income,
          expense: val.expense,
          incomeCount: val.incomeCount,
          expenseCount: val.expenseCount,
        };
      });
  }, [overallSummary, allTransactions, transactions]);

  const filteredMonthlyBuckets = useMemo<MonthlyBucket[]>(() => {
    const map = new Map<
      string,
      { income: number; expense: number; incomeCount: number; expenseCount: number }
    >();
    for (const tx of transactions) {
      const monthKey =
        tx.date && /^\d{4}-\d{2}/.test(tx.date) ? tx.date.slice(0, 7) : '';
      if (!monthKey) continue;
      const entry = map.get(monthKey) || {
        income: 0,
        expense: 0,
        incomeCount: 0,
        expenseCount: 0,
      };
      if (tx.type === 'pemasukan') {
        entry.income += tx.amount;
        entry.incomeCount += 1;
      } else {
        entry.expense += tx.amount;
        entry.expenseCount += 1;
      }
      map.set(monthKey, entry);
    }

    return Array.from(map.keys())
      .sort()
      .map((monthKey) => {
        const val = map.get(monthKey)!;
        return {
          monthKey,
          label: formatMonthLabel(monthKey),
          income: val.income,
          expense: val.expense,
          incomeCount: val.incomeCount,
          expenseCount: val.expenseCount,
        };
      });
  }, [transactions]);

  const allMonthlyData = useMemo<MonthlyBucket[]>(() => {
    if (useOverallSummary) {
      return globalMonthlyBuckets;
    }
    if (
      filteredMonthlyBuckets.length <= 1 &&
      selectedCategory === 'all' &&
      globalMonthlyBuckets.length > filteredMonthlyBuckets.length
    ) {
      return globalMonthlyBuckets;
    }
    return filteredMonthlyBuckets;
  }, [
    useOverallSummary,
    globalMonthlyBuckets,
    filteredMonthlyBuckets,
    selectedCategory,
  ]);

  const monthlyData = useMemo(() => {
    if (monthRange === '12m' && allMonthlyData.length > 12) {
      return allMonthlyData.slice(-12);
    }
    return allMonthlyData;
  }, [allMonthlyData, monthRange]);

  const selectedMonth = useMemo(
    () => monthlyData.find((m) => m.monthKey === selectedMonthKey) || null,
    [monthlyData, selectedMonthKey],
  );

  const comparisonMonthlyBuckets = useMemo<MonthlyBucket[]>(() => {
    if (globalMonthlyBuckets.length === 0) return [];
    const hasCurrent = globalMonthlyBuckets.some(
      (m) => m.monthKey === currentMonthKey,
    );
    if (hasCurrent) return globalMonthlyBuckets;
    return [
      ...globalMonthlyBuckets,
      {
        monthKey: currentMonthKey,
        label: formatMonthLabel(currentMonthKey),
        income: 0,
        expense: 0,
        incomeCount: 0,
        expenseCount: 0,
      },
    ].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  }, [globalMonthlyBuckets, currentMonthKey]);

  useEffect(() => {
    if (comparisonMonthlyBuckets.length === 0) return;
    const keys = comparisonMonthlyBuckets.map((m) => m.monthKey);
    const defaultB = keys.includes(currentMonthKey)
      ? currentMonthKey
      : keys[keys.length - 1];
    const earlierKeys = keys.filter((k) => k < defaultB);
    const defaultA = keys.includes(previousMonthKey)
      ? previousMonthKey
      : earlierKeys.length > 0
        ? earlierKeys[earlierKeys.length - 1]
        : keys.length >= 2
          ? keys[keys.length - 2]
          : defaultB;

    if (!hasUserPickedCompareRef.current) {
      setCompareMonthB(defaultB);
      setCompareMonthA(defaultA);
      return;
    }

    setCompareMonthB((prev) => (prev && keys.includes(prev) ? prev : defaultB));
    setCompareMonthA((prev) => (prev && keys.includes(prev) ? prev : defaultA));
  }, [comparisonMonthlyBuckets, currentMonthKey, previousMonthKey]);

  const monthMapByKey = useMemo(() => {
    const map = new Map<string, MonthlyBucket>();
    for (const m of comparisonMonthlyBuckets) {
      map.set(m.monthKey, m);
    }
    return map;
  }, [comparisonMonthlyBuckets]);

  const bucketA = monthMapByKey.get(compareMonthA) || null;
  const bucketB = monthMapByKey.get(compareMonthB) || null;

  const categoryComparisonRows = useMemo(() => {
    const src = allTransactions || transactions;
    if (!compareMonthA || !compareMonthB) return [];

    const catMap = new Map<string, { amountA: number; amountB: number }>();
    for (const tx of src) {
      if (tx.type !== 'pengeluaran') continue;
      const mk = tx.date && /^\d{4}-\d{2}/.test(tx.date) ? tx.date.slice(0, 7) : '';
      if (mk !== compareMonthA && mk !== compareMonthB) continue;
      const cat = tx.category || 'Tanpa Kategori';
      const cur = catMap.get(cat) || { amountA: 0, amountB: 0 };
      if (mk === compareMonthA) cur.amountA += tx.amount;
      if (mk === compareMonthB) cur.amountB += tx.amount;
      catMap.set(cat, cur);
    }

    return Array.from(catMap.entries())
      .map(([category, vals]) => ({
        category,
        amountA: vals.amountA,
        amountB: vals.amountB,
        diff: vals.amountB - vals.amountA,
        absDiff: Math.abs(vals.amountB - vals.amountA),
      }))
      .sort((a, b) => b.absDiff - a.absDiff || b.amountB - a.amountB);
  }, [allTransactions, transactions, compareMonthA, compareMonthB]);

  const monthOverMonthRows = useMemo(() => {
    const asc = comparisonMonthlyBuckets;
    const rows = asc.map((cur, idx) => {
      const prev = idx > 0 ? asc[idx - 1] : null;
      const net = cur.income - cur.expense;
      const prevNet = prev ? prev.income - prev.expense : 0;
      const ratio = cur.income > 0 ? (cur.expense / cur.income) * 100 : null;
      return {
        ...cur,
        net,
        ratio,
        prevMonthKey: prev ? prev.monthKey : null,
        incomeDiff: prev ? cur.income - prev.income : 0,
        expenseDiff: prev ? cur.expense - prev.expense : 0,
        netDiff: prev ? net - prevNet : 0,
        prevIncome: prev ? prev.income : 0,
        prevExpense: prev ? prev.expense : 0,
      };
    });
    return rows.reverse();
  }, [comparisonMonthlyBuckets]);

  const categoryBreakdown = useMemo<CategoryAggregate[]>(() => {
    if (useOverallSummary && overallSummary) {
      return overallSummary.expenseCategories;
    }

    const expenses = transactions.filter((t) => t.type === 'pengeluaran');
    const total = expenses.reduce((acc, t) => acc + t.amount, 0);
    const map = new Map<string, { amount: number; count: number }>();

    for (const tx of expenses) {
      const name = tx.category || 'Tanpa Kategori';
      const prev = map.get(name) || { amount: 0, count: 0 };
      prev.amount += tx.amount;
      prev.count += 1;
      map.set(name, prev);
    }

    return Array.from(map.entries())
      .map(([category, info]) => ({
        category,
        amount: info.amount,
        count: info.count,
        percentage: total > 0 ? (info.amount / total) * 100 : 0,
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [transactions, overallSummary, useOverallSummary]);

  const categoryTransactionsMap = useMemo(() => {
    const map = new Map<string, TransactionRecord[]>();
    for (const tx of transactions) {
      if (tx.type !== 'pengeluaran') continue;
      const name = tx.category || 'Tanpa Kategori';
      const list = map.get(name);
      if (list) {
        list.push(tx);
      } else {
        map.set(name, [tx]);
      }
    }
    for (const list of map.values()) {
      list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    }
    return map;
  }, [transactions]);

  const dailySummary = useMemo<DailyBucket[]>(() => {
    const todayIso = getTodayISO();
    const map = new Map<
      string,
      {
        income: number;
        expense: number;
        incomeCount: number;
        expenseCount: number;
        items: TransactionRecord[];
      }
    >();

    for (const tx of transactions) {
      if (!tx.date || !/^\d{4}-\d{2}-\d{2}$/.test(tx.date)) continue;
      const entry = map.get(tx.date) || {
        income: 0,
        expense: 0,
        incomeCount: 0,
        expenseCount: 0,
        items: [],
      };
      if (tx.type === 'pemasukan') {
        entry.income += tx.amount;
        entry.incomeCount += 1;
      } else {
        entry.expense += tx.amount;
        entry.expenseCount += 1;
      }
      entry.items.push(tx);
      map.set(tx.date, entry);
    }

    return Array.from(map.entries())
      .sort(([dateA], [dateB]) => dateB.localeCompare(dateA))
      .map(([date, info]) => ({
        date,
        weekday: getDayShortLabel(date),
        relativeTag: getRelativeDayTag(date, todayIso),
        income: info.income,
        expense: info.expense,
        net: info.income - info.expense,
        incomeCount: info.incomeCount,
        expenseCount: info.expenseCount,
        totalCount: info.incomeCount + info.expenseCount,
        items: info.items,
      }));
  }, [transactions]);

  const visibleDays = showAllDays ? dailySummary : dailySummary.slice(0, 10);

  const showTrends = sectionMode !== 'summary';
  const showSummary = sectionMode !== 'trends';
  const isStandaloneTrends = sectionMode === 'trends';
  const isStandaloneSummary = sectionMode === 'summary';

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {showTrends && (
          <>
            <div
              className={`${isStandaloneTrends ? 'lg:col-span-12' : 'lg:col-span-7'} bg-white border border-slate-200 rounded-2xl p-5 h-[280px] animate-pulse`}
            />
            {isStandaloneTrends && (
              <div className="lg:col-span-12 bg-white border border-slate-200 rounded-2xl p-5 h-[280px] animate-pulse" />
            )}
          </>
        )}
        {showSummary && (
          <>
            <div
              className={`${isStandaloneSummary ? 'lg:col-span-12' : 'lg:col-span-5'} bg-white border border-slate-200 rounded-2xl p-5 h-[280px] animate-pulse`}
            />
            <div className="lg:col-span-12 bg-white border border-slate-200 rounded-2xl p-5 h-[240px] animate-pulse" />
          </>
        )}
      </div>
    );
  }

  const maxMonthlyValue = Math.max(
    1,
    ...monthlyData.flatMap((d) => [d.income, d.expense]),
  );

  const chartWidth = isStandaloneTrends ? 760 : 540;
  const chartHeight = isStandaloneTrends ? 235 : 205;
  const padLeft = 56;
  const padRight = 10;
  const padTop = 12;
  const padBottom = 28;
  const plotWidth = chartWidth - padLeft - padRight;
  const plotHeight = chartHeight - padTop - padBottom;
  const labelStep = Math.max(
    1,
    Math.ceil(monthlyData.length / (isStandaloneTrends ? 10 : 6)),
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left / Full: Responsive Monthly Cashflow Bar Chart (zero horizontal overflow) */}
      {showTrends && (
      <section className={`${isStandaloneTrends ? 'lg:col-span-12' : 'lg:col-span-7'} ${cardBgClass} border rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-w-0`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Tren Arus Kas Bulanan
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {monthlyData.length} bulan · ketuk batang grafik untuk rincian
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3">
            {allMonthlyData.length > 12 && (
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setMonthRange('all')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap min-h-[36px] ${
                    monthRange === 'all'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Semua ({allMonthlyData.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMonthRange('12m')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap min-h-[36px] ${
                    monthRange === '12m'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  12 Bulan
                </button>
              </div>
            )}

            <div className="flex items-center gap-3 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
                Masuk
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-red-600 inline-block" />
                Keluar
              </span>
            </div>
          </div>
        </div>

        {monthlyData.length === 0 ? (
          <div className="flex-1 min-h-[200px] flex items-center justify-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-xl p-4 text-center">
            Belum ada data bertanggal pada filter ini.
          </div>
        ) : (
          <div className="space-y-2.5">
            <AnimatePresence initial={false}>
              {selectedMonth && (
                <motion.div
                  key={selectedMonth.monthKey}
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                  className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                >
                  <span className="font-semibold text-slate-900">
                    {selectedMonth.label}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="text-emerald-700 font-mono tabular-nums">
                    Masuk {formatIDR(selectedMonth.income)}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="text-red-700 font-mono tabular-nums">
                    Keluar {formatIDR(selectedMonth.expense)}
                  </span>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="w-full overflow-hidden">
              <svg
                viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                className={`w-full h-auto ${isStandaloneTrends ? 'max-h-[270px]' : 'max-h-[220px]'}`}
                role="img"
                aria-label="Grafik tren pemasukan dan pengeluaran bulanan"
              >
                {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                  const y = padTop + plotHeight * (1 - ratio);
                  const val = maxMonthlyValue * ratio;
                  return (
                    <g key={ratio}>
                      <line
                        x1={padLeft}
                        x2={chartWidth - padRight}
                        y1={y}
                        y2={y}
                        stroke="#E2E8F0"
                        strokeDasharray={ratio === 0 ? undefined : '3 3'}
                        strokeWidth={1}
                      />
                      <text
                        x={padLeft - 6}
                        y={y + 3.5}
                        textAnchor="end"
                        className="fill-slate-400 text-[10px] font-mono"
                      >
                        {ratio === 0 ? '0' : formatCompactIDR(val)}
                      </text>
                    </g>
                  );
                })}

                {monthlyData.map((bucket, idx) => {
                  const groupWidth = plotWidth / monthlyData.length;
                  const maxBarWidth =
                    monthlyData.length <= 2
                      ? 36
                      : monthlyData.length <= 6
                        ? 24
                        : 18;
                  const barWidth = Math.min(
                    maxBarWidth,
                    Math.max(3, groupWidth * 0.32),
                  );
                  const gap = Math.max(2, Math.min(8, groupWidth * 0.08));
                  const centerX = padLeft + groupWidth * idx + groupWidth / 2;
                  const incomeH = (bucket.income / maxMonthlyValue) * plotHeight;
                  const expenseH =
                    (bucket.expense / maxMonthlyValue) * plotHeight;
                  const isActive = selectedMonth?.monthKey === bucket.monthKey;
                  const showLabel =
                    idx % labelStep === 0 || idx === monthlyData.length - 1;

                  return (
                    <g
                      key={bucket.monthKey}
                      className="cursor-pointer"
                      onMouseEnter={() => setSelectedMonthKey(bucket.monthKey)}
                      onClick={() => setSelectedMonthKey(bucket.monthKey)}
                    >
                      <rect
                        x={padLeft + groupWidth * idx}
                        y={padTop}
                        width={groupWidth}
                        height={plotHeight}
                        fill={
                          isActive ? 'rgba(226, 232, 240, 0.65)' : 'transparent'
                        }
                        rx={3}
                      />
                      <rect
                        x={centerX - barWidth - gap / 2}
                        y={padTop + plotHeight - incomeH}
                        width={barWidth}
                        height={Math.max(incomeH, bucket.income > 0 ? 2 : 0)}
                        fill="#16A34A"
                        rx={2}
                      />
                      <rect
                        x={centerX + gap / 2}
                        y={padTop + plotHeight - expenseH}
                        width={barWidth}
                        height={Math.max(expenseH, bucket.expense > 0 ? 2 : 0)}
                        fill="#DC2626"
                        rx={2}
                      />
                      {showLabel && (
                        <text
                          x={centerX}
                          y={chartHeight - 7}
                          textAnchor="middle"
                          className="fill-slate-500 text-[10px] font-mono"
                        >
                          {bucket.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
        )}
      </section>
      )}

      {/* Right / Full: Full Expense Category Breakdown */}
      {showSummary && (
      <section className={`${isStandaloneSummary ? 'lg:col-span-12' : 'lg:col-span-5'} ${cardBgClass} border rounded-2xl p-4 sm:p-5 flex flex-col min-w-0`}>
        <div className="mb-3">
          <button
            type="button"
            onClick={() => setExpandCategoryList((prev) => !prev)}
            aria-expanded={expandCategoryList}
            className="w-full text-left flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 -mx-2 -mt-1 hover:bg-slate-50/90 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] min-h-[40px]"
          >
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900">
                Pengeluaran per Kategori ({categoryBreakdown.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ketuk kategori untuk rincian · ketuk judul untuk{' '}
                {expandCategoryList ? 'ringkas' : 'perluas daftar'}
              </p>
            </div>
            {categoryBreakdown.length > 0 && (
              <span className="shrink-0 inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                <span className="hidden sm:inline">
                  {expandCategoryList ? 'Ringkas' : 'Semua'}
                </span>
                {expandCategoryList ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </span>
            )}
          </button>
        </div>

        {categoryBreakdown.length === 0 ? (
          <div className="flex-1 min-h-[180px] flex items-center justify-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-xl px-4 text-center">
            Belum ada catatan pengeluaran pada filter ini.
          </div>
        ) : (
          <div
            className={`space-y-2 pr-1 flex-1 ${
              expandCategoryList ? '' : 'max-h-[280px] overflow-y-auto'
            }`}
          >
            {categoryBreakdown.map((item, catIdx) => {
              const isSelected = selectedCategory === item.category;
              const isExpanded = expandedCategory === item.category;
              const categoryItems =
                categoryTransactionsMap.get(item.category) || [];
              const visibleItems = expandedCategoryShowAllItems
                ? categoryItems
                : categoryItems.slice(0, 12);

              return (
                <div
                  key={item.category}
                  className={`rounded-xl transition-colors ${
                    isSelected
                      ? 'bg-blue-50/80 ring-1 ring-blue-200 px-2.5 py-2'
                      : isExpanded
                        ? 'bg-slate-50/70 ring-1 ring-slate-200/80 px-2.5 py-2'
                        : 'py-0.5'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedCategoryShowAllItems(false);
                      setExpandedCategory((prev) =>
                        prev === item.category ? null : item.category,
                      );
                    }}
                    aria-expanded={isExpanded}
                    className="w-full text-left group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] rounded-lg py-1 min-h-[40px]"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs sm:text-sm mb-1.5">
                      <div className="min-w-0 flex-1 flex items-center gap-2">
                        <CategoryIconBadge category={item.category} size="sm" />
                        <div className="min-w-0 flex-1">
                          <span
                            className={`font-medium break-words ${
                              isSelected || isExpanded
                                ? 'text-[#1E3A8A] font-semibold'
                                : 'text-slate-800 group-hover:text-[#1E3A8A]'
                            }`}
                          >
                            {item.category}
                          </span>
                          <span className="text-[11px] text-slate-400 font-mono tabular-nums ml-1.5">
                            · {item.count}x
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono tabular-nums text-[11px] text-slate-500">
                          {item.percentage.toFixed(1)}%
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900 text-xs sm:text-sm">
                          {formatIDR(item.amount)}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                        )}
                      </div>
                    </div>
                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${accentBarClass} transition-all duration-300`}
                        style={{ width: `${Math.max(item.percentage, 2)}%` }}
                      />
                    </div>
                  </button>

                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <motion.div
                        key={`cat-exp-${item.category}`}
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                        className="mt-2 pt-2 border-t border-slate-200/80 space-y-2"
                      >
                      {categoryItems.length === 0 ? (
                        <p className="text-xs text-slate-500 py-1">
                          Rincian transaksi kategori ini belum dimuat pada tampilan saat ini.
                        </p>
                      ) : (
                        <>
                          <div className="divide-y divide-slate-200/70">
                            {visibleItems.map((tx) => (
                              <div
                                key={tx.clientKey || tx.id}
                                className="py-1.5 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="text-slate-800 font-medium truncate">
                                    {tx.description || item.category}
                                  </div>
                                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                                    {formatDisplayDate(tx.date, tx.rawDate)}
                                  </div>
                                </div>
                                <span className="font-mono tabular-nums font-semibold text-red-700 shrink-0">
                                  -{formatIDR(tx.amount)}
                                </span>
                              </div>
                            ))}
                          </div>

                          {categoryItems.length > 12 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedCategoryShowAllItems((prev) => !prev)
                              }
                              className="text-xs font-medium text-[#1E3A8A] hover:underline py-1"
                            >
                              {expandedCategoryShowAllItems
                                ? 'Ringkas rincian (12 terbaru)'
                                : `Lihat semua (${categoryItems.length} transaksi)`}
                            </button>
                          )}

                          {categoryItems.length < item.count && (
                            <p className="text-[11px] text-slate-500">
                              Menampilkan {categoryItems.length} dari {item.count} transaksi terbaru yang dimuat.
                            </p>
                          )}
                        </>
                      )}

                      {onSelectCategory && (
                        <div className="pt-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => onSelectCategory(item.category)}
                            className={`px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg transition-colors ${
                              isSelected
                                ? 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
                                : 'bg-[#1E3A8A] text-white hover:bg-blue-900'
                            }`}
                          >
                            {isSelected
                              ? 'Tampilkan Semua Kategori'
                              : 'Saring Ringkasan'}
                          </button>
                        </div>
                      )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        )}
      </section>
      )}

      {/* Middle: Perbandingan Tiap Bulan */}
      {showTrends && comparisonMonthlyBuckets.length > 0 && (
        <section className={`lg:col-span-12 ${cardBgClass} border rounded-2xl p-4 sm:p-5 min-w-0 space-y-4`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div className="flex items-start gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-200/80 flex items-center justify-center shrink-0 mt-0.5">
                <CalendarRange className="w-4 h-4 text-[#1E3A8A] bk-accent-text" />
              </span>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-slate-900">
                  Perbandingan Tiap Bulan ({comparisonMonthlyBuckets.length} Bulan)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Bandingkan pemasukan, pengeluaran, selisih bersih, dan kategori antar bulan
                </p>
              </div>
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start sm:self-auto shrink-0">
              <button
                type="button"
                onClick={() => setComparisonTab('pair')}
                className={`px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  comparisonTab === 'pair'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Bandingkan 2 Bulan
              </button>
              <button
                type="button"
                onClick={() => setComparisonTab('table')}
                className={`px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  comparisonTab === 'table'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Rekap Bulan ke Bulan
              </button>
            </div>
          </div>

          {comparisonTab === 'pair' ? (
            <div className="space-y-4">
              {/* Month A vs Month B Selectors */}
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-end gap-2.5">
                <div>
                  <label
                    htmlFor="compare-month-a"
                    className="block text-[11px] font-medium text-slate-600 mb-1"
                  >
                    Bulan Pembanding (Awal)
                  </label>
                  <SimpleSelect
                    id="compare-month-a"
                    searchable={comparisonMonthlyBuckets.length >= 8}
                    searchPlaceholder="Cari bulan..."
                    value={compareMonthA}
                    onChange={(val) => {
                      hasUserPickedCompareRef.current = true;
                      setCompareMonthA(val);
                    }}
                    ariaLabel="Bulan Pembanding (Awal)"
                    options={[...comparisonMonthlyBuckets].reverse().map((m) => ({
                      value: m.monthKey,
                      label: `${m.label}${m.monthKey === currentMonthKey ? ' (Bulan ini)' : ''} (${m.expenseCount + m.incomeCount} transaksi)`,
                    }))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 min-h-[40px] text-xs sm:text-sm font-medium text-slate-900 hover:border-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    hasUserPickedCompareRef.current = true;
                    const prevA = compareMonthA;
                    setCompareMonthA(compareMonthB);
                    setCompareMonthB(prevA);
                  }}
                  title="Tukar bulan pembanding"
                  aria-label="Tukar bulan pembanding"
                  className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 inline-flex items-center justify-center gap-1.5 text-xs font-medium transition-colors"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  <span className="sm:hidden">Tukar Bulan</span>
                </button>

                <div>
                  <label
                    htmlFor="compare-month-b"
                    className="block text-[11px] font-medium text-slate-600 mb-1"
                  >
                    Bulan Utama (Dibandingkan)
                  </label>
                  <SimpleSelect
                    id="compare-month-b"
                    searchable={comparisonMonthlyBuckets.length >= 8}
                    searchPlaceholder="Cari bulan..."
                    value={compareMonthB}
                    onChange={(val) => {
                      hasUserPickedCompareRef.current = true;
                      setCompareMonthB(val);
                    }}
                    ariaLabel="Bulan Utama (Dibandingkan)"
                    options={[...comparisonMonthlyBuckets].reverse().map((m) => ({
                      value: m.monthKey,
                      label: `${m.label}${m.monthKey === currentMonthKey ? ' (Bulan ini)' : ''} (${m.expenseCount + m.incomeCount} transaksi)`,
                    }))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 min-h-[40px] text-xs sm:text-sm font-medium text-slate-900 hover:border-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                  />
                </div>
              </div>

              {bucketA && bucketB && (
                <>
                  {/* 4 Metric Deltas */}
                  {(() => {
                    const incDiff = bucketB.income - bucketA.income;
                    const expDiff = bucketB.expense - bucketA.expense;
                    const netA = bucketA.income - bucketA.expense;
                    const netB = bucketB.income - bucketB.expense;
                    const netDiff = netB - netA;
                    const ratioA =
                      bucketA.income > 0
                        ? (bucketA.expense / bucketA.income) * 100
                        : null;
                    const ratioB =
                      bucketB.income > 0
                        ? (bucketB.expense / bucketB.income) * 100
                        : null;
                    const ratioDiff =
                      ratioA !== null && ratioB !== null
                        ? ratioB - ratioA
                        : null;

                    return (
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1">
                          <div className="text-[11px] font-medium text-slate-500">
                            Pemasukan
                          </div>
                          <div className="font-mono tabular-nums text-sm sm:text-base font-bold text-emerald-700 truncate">
                            {formatIDR(bucketB.income)}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                            vs {bucketA.label}: {formatCompactIDR(bucketA.income)}
                          </div>
                          <div
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold font-mono tabular-nums ${
                              incDiff > 0
                                ? 'text-emerald-700'
                                : incDiff < 0
                                  ? 'text-red-700'
                                  : 'text-slate-500'
                            }`}
                          >
                            {incDiff > 0 ? (
                              <ArrowUpRight className="w-3 h-3" />
                            ) : incDiff < 0 ? (
                              <ArrowDownRight className="w-3 h-3" />
                            ) : (
                              <Minus className="w-3 h-3" />
                            )}
                            <span>
                              {formatAmountDelta(incDiff)} (
                              {formatPctDelta(bucketB.income, bucketA.income)})
                            </span>
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1">
                          <div className="text-[11px] font-medium text-slate-500">
                            Pengeluaran
                          </div>
                          <div className="font-mono tabular-nums text-sm sm:text-base font-bold text-red-700 truncate">
                            {formatIDR(bucketB.expense)}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                            vs {bucketA.label}: {formatCompactIDR(bucketA.expense)}
                          </div>
                          <div
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold font-mono tabular-nums ${
                              expDiff < 0
                                ? 'text-emerald-700'
                                : expDiff > 0
                                  ? 'text-red-700'
                                  : 'text-slate-500'
                            }`}
                          >
                            {expDiff > 0 ? (
                              <ArrowUpRight className="w-3 h-3" />
                            ) : expDiff < 0 ? (
                              <ArrowDownRight className="w-3 h-3" />
                            ) : (
                              <Minus className="w-3 h-3" />
                            )}
                            <span>
                              {formatAmountDelta(expDiff)} (
                              {formatPctDelta(bucketB.expense, bucketA.expense)})
                            </span>
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1">
                          <div className="text-[11px] font-medium text-slate-500">
                            Selisih Bersih
                          </div>
                          <div
                            className={`font-mono tabular-nums text-sm sm:text-base font-bold truncate ${
                              netB >= 0 ? 'text-slate-900' : 'text-red-700'
                            }`}
                          >
                            {netB > 0 ? '+' : ''}
                            {formatIDR(netB)}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                            vs {bucketA.label}: {netA > 0 ? '+' : ''}
                            {formatCompactIDR(netA)}
                          </div>
                          <div
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold font-mono tabular-nums ${
                              netDiff > 0
                                ? 'text-emerald-700'
                                : netDiff < 0
                                  ? 'text-red-700'
                                  : 'text-slate-500'
                            }`}
                          >
                            {netDiff > 0 ? (
                              <ArrowUpRight className="w-3 h-3" />
                            ) : netDiff < 0 ? (
                              <ArrowDownRight className="w-3 h-3" />
                            ) : (
                              <Minus className="w-3 h-3" />
                            )}
                            <span>{formatAmountDelta(netDiff)}</span>
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1">
                          <div className="text-[11px] font-medium text-slate-500">
                            Rasio Keluar / Masuk
                          </div>
                          <div className="font-mono tabular-nums text-sm sm:text-base font-bold text-slate-900">
                            {ratioB !== null ? `${ratioB.toFixed(1)}%` : '—'}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                            vs {bucketA.label}:{' '}
                            {ratioA !== null ? `${ratioA.toFixed(1)}%` : '—'}
                          </div>
                          <div
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold font-mono tabular-nums ${
                              ratioDiff === null
                                ? 'text-slate-500'
                                : ratioDiff <= 0
                                  ? 'text-emerald-700'
                                  : 'text-red-700'
                            }`}
                          >
                            <span>
                              {ratioDiff === null
                                ? `${bucketB.expenseCount + bucketB.incomeCount} transaksi`
                                : `${ratioDiff > 0 ? '+' : ''}${ratioDiff.toFixed(1)} poin`}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Category-level Comparison between Month A & Month B */}
                  {categoryComparisonRows.length > 0 && (
                    <div className="border border-slate-200 rounded-xl p-3 sm:p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
                            Perubahan Pengeluaran per Kategori ({bucketA.label} →{' '}
                            {bucketB.label})
                          </h3>
                          <p className="text-[11px] text-slate-500">
                            Diurutkan dari perubahan nominal terbesar antar kedua bulan
                          </p>
                        </div>
                        {categoryComparisonRows.length > 6 && (
                          <button
                            type="button"
                            onClick={() =>
                              setShowAllComparisonCats((prev) => !prev)
                            }
                            className="text-xs font-semibold text-[#1E3A8A] hover:underline"
                          >
                            {showAllComparisonCats
                              ? 'Tampilkan 6 Teratas'
                              : `Lihat Semua (${categoryComparisonRows.length})`}
                          </button>
                        )}
                      </div>

                      <div className="divide-y divide-slate-100">
                        {(showAllComparisonCats
                          ? categoryComparisonRows
                          : categoryComparisonRows.slice(0, 6)
                        ).map((row) => {
                          const maxCatVal = Math.max(
                            1,
                            row.amountA,
                            row.amountB,
                          );
                          const pctA = (row.amountA / maxCatVal) * 100;
                          const pctB = (row.amountB / maxCatVal) * 100;

                          return (
                            <div
                              key={`cmp-cat-${row.category}`}
                              className="py-2.5 space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <div className="flex items-center gap-2 min-w-0">
                                  <CategoryIconBadge
                                    category={row.category}
                                    size="sm"
                                  />
                                  <span className="font-semibold text-slate-800 truncate">
                                    {row.category}
                                  </span>
                                </div>

                                <span
                                  className={`font-mono tabular-nums font-semibold shrink-0 ${
                                    row.diff < 0
                                      ? 'text-emerald-700'
                                      : row.diff > 0
                                        ? 'text-red-700'
                                        : 'text-slate-500'
                                  }`}
                                >
                                  {row.diff === 0
                                    ? 'Sama'
                                    : `${formatAmountDelta(row.diff)} (${formatPctDelta(row.amountB, row.amountA)})`}
                                </span>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-3 text-[11px] font-mono tabular-nums">
                                <div className="flex items-center gap-2">
                                  <span className="w-16 text-slate-500 shrink-0 truncate">
                                    {bucketA.label}
                                  </span>
                                  <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                                    <div
                                      className="h-full bg-slate-400 rounded-full transition-all"
                                      style={{
                                        width: `${row.amountA > 0 ? Math.max(3, pctA) : 0}%`,
                                      }}
                                    />
                                  </div>
                                  <span className="text-slate-700 shrink-0">
                                    {formatCompactIDR(row.amountA)}
                                  </span>
                                </div>

                                <div className="flex items-center gap-2">
                                  <span className="w-16 text-slate-700 font-semibold shrink-0 truncate">
                                    {bucketB.label}
                                  </span>
                                  <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                                    <div
                                      className={`h-full rounded-full transition-all ${accentBarClass}`}
                                      style={{
                                        width: `${row.amountB > 0 ? Math.max(3, pctB) : 0}%`,
                                      }}
                                    />
                                  </div>
                                  <span className="text-slate-900 font-semibold shrink-0">
                                    {formatCompactIDR(row.amountB)}
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {/* Desktop Month-over-Month Table */}
              <div className="hidden sm:grid sm:grid-cols-12 gap-3 py-2 text-xs font-medium text-slate-500 border-b border-slate-200">
                <div className="sm:col-span-3">Bulan</div>
                <div className="sm:col-span-3 text-right">Pemasukan</div>
                <div className="sm:col-span-3 text-right">Pengeluaran</div>
                <div className="sm:col-span-2 text-right">Selisih Bersih</div>
                <div className="sm:col-span-1 text-right">Rasio</div>
              </div>

              <div className="divide-y divide-slate-100">
                {(showAllComparisonMonths
                  ? monthOverMonthRows
                  : monthOverMonthRows.slice(0, 6)
                ).map((row) => {
                  const hasPrev = Boolean(row.prevMonthKey);
                  return (
                    <div
                      key={`mom-${row.monthKey}`}
                      className="py-2.5 sm:py-3 hover:bg-slate-50/70 rounded-xl px-2 -mx-2 transition-colors"
                    >
                      {/* Mobile Compact Card */}
                      <div className="sm:hidden space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-semibold text-slate-900">
                              {row.label}
                            </span>
                            <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                              {row.incomeCount + row.expenseCount}x
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`font-mono tabular-nums font-semibold ${
                                row.net >= 0 ? 'text-slate-900' : 'text-red-700'
                              }`}
                            >
                              {row.net > 0 ? '+' : ''}
                              {formatIDR(row.net)}
                            </span>
                            {onSelectMonth && (
                              <button
                                type="button"
                                onClick={() => onSelectMonth(row.monthKey)}
                                className="px-2 py-1 text-[10px] font-semibold text-[#1E3A8A] bg-blue-50 border border-blue-200 rounded-md"
                              >
                                Saring
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                          <span className="text-emerald-700">
                            Masuk {formatCompactIDR(row.income)}
                            {hasPrev && (
                              <span
                                className={`ml-1 ${
                                  row.incomeDiff >= 0
                                    ? 'text-emerald-700'
                                    : 'text-red-700'
                                }`}
                              >
                                ({formatPctDelta(row.income, row.prevIncome)})
                              </span>
                            )}
                          </span>
                          <span className="text-red-700">
                            Keluar {formatCompactIDR(row.expense)}
                            {hasPrev && (
                              <span
                                className={`ml-1 ${
                                  row.expenseDiff <= 0
                                    ? 'text-emerald-700'
                                    : 'text-red-700'
                                }`}
                              >
                                ({formatPctDelta(row.expense, row.prevExpense)})
                              </span>
                            )}
                          </span>
                        </div>
                      </div>

                      {/* Desktop Grid Row */}
                      <div className="hidden sm:grid sm:grid-cols-12 sm:items-center gap-3 text-xs sm:text-sm">
                        <div className="sm:col-span-3 flex items-center justify-between gap-2 min-w-0">
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">
                              {row.label}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                              {row.expenseCount} keluar · {row.incomeCount} masuk
                            </div>
                          </div>
                          {onSelectMonth && (
                            <button
                              type="button"
                              onClick={() => onSelectMonth(row.monthKey)}
                              className="px-2 py-1 text-[11px] font-medium text-[#1E3A8A] hover:bg-blue-50 border border-slate-200 rounded-lg transition-colors shrink-0"
                            >
                              Saring
                            </button>
                          )}
                        </div>

                        <div className="sm:col-span-3 text-right font-mono tabular-nums">
                          <div className="font-medium text-emerald-700">
                            {formatIDR(row.income)}
                          </div>
                          {hasPrev && (
                            <div
                              className={`text-[11px] ${
                                row.incomeDiff >= 0
                                  ? 'text-emerald-700'
                                  : 'text-red-700'
                              }`}
                            >
                              {formatAmountDelta(row.incomeDiff)} (
                              {formatPctDelta(row.income, row.prevIncome)})
                            </div>
                          )}
                        </div>

                        <div className="sm:col-span-3 text-right font-mono tabular-nums">
                          <div className="font-medium text-red-700">
                            {formatIDR(row.expense)}
                          </div>
                          {hasPrev && (
                            <div
                              className={`text-[11px] ${
                                row.expenseDiff <= 0
                                  ? 'text-emerald-700'
                                  : 'text-red-700'
                              }`}
                            >
                              {formatAmountDelta(row.expenseDiff)} (
                              {formatPctDelta(row.expense, row.prevExpense)})
                            </div>
                          )}
                        </div>

                        <div
                          className={`sm:col-span-2 text-right font-mono tabular-nums font-semibold ${
                            row.net >= 0 ? 'text-slate-900' : 'text-red-700'
                          }`}
                        >
                          <div>
                            {row.net > 0 ? '+' : ''}
                            {formatIDR(row.net)}
                          </div>
                          {hasPrev && (
                            <div
                              className={`text-[11px] font-normal ${
                                row.netDiff >= 0
                                  ? 'text-emerald-700'
                                  : 'text-red-700'
                              }`}
                            >
                              {formatAmountDelta(row.netDiff)}
                            </div>
                          )}
                        </div>

                        <div className="sm:col-span-1 text-right font-mono tabular-nums text-xs text-slate-600">
                          {row.ratio !== null ? `${row.ratio.toFixed(0)}%` : '—'}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {monthOverMonthRows.length > 6 && (
                <div className="pt-2 border-t border-slate-100 flex justify-center">
                  <button
                    type="button"
                    onClick={() =>
                      setShowAllComparisonMonths((prev) => !prev)
                    }
                    className="px-4 py-2 min-h-[38px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                  >
                    {showAllComparisonMonths
                      ? 'Tampilkan 6 Bulan Terbaru'
                      : `Tampilkan Semua (${monthOverMonthRows.length} Bulan)`}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Bottom: Daily Summary (Newest Date First) */}
      {showSummary && (
      <section className={`lg:col-span-12 ${cardBgClass} border rounded-2xl p-4 sm:p-5 min-w-0`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Ringkasan per Hari ({dailySummary.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tanggal terbaru di paling atas · ketuk baris tanggal untuk rincian transaksi
            </p>
          </div>

          {dailySummary.length > 0 && (
            <div className="text-xs text-slate-500 font-mono tabular-nums">
              Terbaru: {formatDisplayDate(dailySummary[0].date)}
            </div>
          )}
        </div>

        {dailySummary.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            Belum ada catatan transaksi bertanggal pada filter ini.
          </div>
        ) : (
          <>
            {/* Desktop Column Header */}
            <div className="hidden sm:grid sm:grid-cols-12 gap-3 py-2.5 text-xs font-medium text-slate-500 border-b border-slate-100">
              <div className="sm:col-span-4">Tanggal</div>
              <div className="sm:col-span-2 text-right">Transaksi</div>
              <div className="sm:col-span-2 text-right">Pemasukan</div>
              <div className="sm:col-span-2 text-right">Pengeluaran</div>
              <div className="sm:col-span-2 text-right">Selisih Bersih</div>
            </div>

            <div className="divide-y divide-slate-100">
              {visibleDays.map((day) => {
                const isExpanded = expandedDate === day.date;
                return (
                  <div key={day.date} className="py-2.5 sm:py-3">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedDate((prev) =>
                          prev === day.date ? null : day.date,
                        )
                      }
                      aria-expanded={isExpanded}
                      className="w-full text-left rounded-xl hover:bg-slate-50/80 px-2 py-1.5 -mx-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]"
                    >
                      {/* Mobile Compact Layout */}
                      <div className="sm:hidden space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0 text-xs">
                            <span className="font-semibold text-slate-900 font-mono tabular-nums">
                              {day.weekday ? `${day.weekday}, ` : ''}
                              {formatDisplayDate(day.date)}
                            </span>
                            {day.relativeTag && (
                              <span className="text-[#1E3A8A] font-medium">
                                · {day.relativeTag}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`font-mono tabular-nums text-xs font-semibold ${
                                day.net >= 0 ? 'text-slate-900' : 'text-red-700'
                              }`}
                            >
                              {day.net > 0 ? '+' : ''}
                              {formatIDR(day.net)}
                            </span>
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono tabular-nums text-slate-500">
                          <span>{day.totalCount} transaksi</span>
                          {day.income > 0 && (
                            <span className="text-emerald-700">
                              · Masuk {formatIDR(day.income)}
                            </span>
                          )}
                          {day.expense > 0 && (
                            <span className="text-red-700">
                              · Keluar {formatIDR(day.expense)}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Desktop Grid Layout */}
                      <div className="hidden sm:grid sm:grid-cols-12 sm:items-center gap-3 text-xs sm:text-sm">
                        <div className="sm:col-span-4 flex items-center gap-2 min-w-0">
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                          <span className="font-mono tabular-nums font-semibold text-slate-900 truncate">
                            {day.weekday ? `${day.weekday}, ` : ''}
                            {formatDisplayDate(day.date)}
                          </span>
                          {day.relativeTag && (
                            <span className="text-xs font-medium text-[#1E3A8A] shrink-0">
                              · {day.relativeTag}
                            </span>
                          )}
                        </div>

                        <div className="sm:col-span-2 text-right font-mono tabular-nums text-xs text-slate-500">
                          {day.expenseCount > 0 && `${day.expenseCount} keluar`}
                          {day.expenseCount > 0 && day.incomeCount > 0 && ' · '}
                          {day.incomeCount > 0 && `${day.incomeCount} masuk`}
                        </div>

                        <div className="sm:col-span-2 text-right font-mono tabular-nums text-emerald-700">
                          {day.income > 0 ? `+${formatIDR(day.income)}` : '—'}
                        </div>

                        <div className="sm:col-span-2 text-right font-mono tabular-nums text-red-700">
                          {day.expense > 0 ? `-${formatIDR(day.expense)}` : '—'}
                        </div>

                        <div
                          className={`sm:col-span-2 text-right font-mono tabular-nums font-semibold ${
                            day.net >= 0 ? 'text-slate-900' : 'text-red-700'
                          }`}
                        >
                          {day.net > 0 ? '+' : ''}
                          {formatIDR(day.net)}
                        </div>
                      </div>
                    </button>

                    <AnimatePresence initial={false}>
                      {isExpanded && (
                        <motion.div
                          key={`day-exp-${day.date}`}
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                          className="mt-2 ml-1 sm:ml-6 pl-3 border-l border-slate-200 divide-y divide-slate-100"
                        >
                          {day.items.map((item) => {
                            const isExp = item.type === 'pengeluaran';
                            return (
                              <div
                                key={item.clientKey || item.id}
                                className="py-2 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0 flex items-center gap-2">
                                  {isExp ? (
                                    <CategoryIconBadge
                                      category={item.category}
                                      size="sm"
                                    />
                                  ) : (
                                    <span className="w-6 h-6 rounded-lg bg-emerald-50 border border-emerald-200/80 inline-flex items-center justify-center text-[11px] font-semibold text-emerald-700 shrink-0">
                                      +
                                    </span>
                                  )}
                                  <div className="min-w-0">
                                    <div className="text-slate-800 font-medium truncate">
                                      {item.description ||
                                        (isExp ? item.category : 'Pemasukan')}
                                    </div>
                                    <div className="text-[11px] text-slate-500">
                                      {isExp && item.category
                                        ? item.category
                                        : 'Pemasukan'}
                                    </div>
                                  </div>
                                </div>
                                <span
                                  className={`font-mono tabular-nums font-semibold shrink-0 ${
                                    isExp ? 'text-red-700' : 'text-emerald-700'
                                  }`}
                                >
                                  {isExp ? '-' : '+'}
                                  {formatIDR(item.amount)}
                                </span>
                              </div>
                            );
                          })}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>

            {dailySummary.length > 10 && (
              <div className="pt-3 border-t border-slate-100 flex justify-center">
                <button
                  type="button"
                  onClick={() => setShowAllDays((prev) => !prev)}
                  className="px-4 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                >
                  {showAllDays
                    ? 'Tampilkan 10 Hari Terbaru'
                    : `Tampilkan Semua (${dailySummary.length} Hari)`}
                </button>
              </div>
            )}
          </>
        )}
      </section>
      )}
    </div>
  );
};
