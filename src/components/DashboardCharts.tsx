import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, ChevronUp } from 'lucide-react';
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
  getTodayISO,
} from '../lib/formatters';
import { EASE_OUT_EXPO } from '../lib/motionPresets';
import { CategoryIconBadge } from './CategoryIcon';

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

interface DashboardChartsProps {
  transactions: TransactionRecord[];
  overallSummary: OverallSummary | null;
  useOverallSummary: boolean;
  isLoading: boolean;
  selectedCategory?: string;
  onSelectCategory?: (category: string) => void;
  accentBarClass?: string;
  cardBgClass?: string;
}

interface MonthlyBucket {
  monthKey: string;
  label: string;
  income: number;
  expense: number;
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
  overallSummary,
  useOverallSummary,
  isLoading,
  selectedCategory = 'all',
  onSelectCategory,
  accentBarClass = 'bg-[#1E3A8A] bk-accent-bg',
  cardBgClass = 'bg-white border-slate-200',
}) => {
  const [monthRange, setMonthRange] = useState<'all' | '12m'>('all');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
  const [expandCategoryList, setExpandCategoryList] = useState(false);
  const [expandedCategoryShowAllItems, setExpandedCategoryShowAllItems] =
    useState(false);
  const [showAllDays, setShowAllDays] = useState(false);
  const [expandedDate, setExpandedDate] = useState<string | null>(null);

  const allMonthlyData = useMemo<MonthlyBucket[]>(() => {
    if (useOverallSummary && overallSummary) {
      return overallSummary.monthly.map((m: MonthlyAggregate) => ({
        monthKey: m.monthKey,
        label: formatMonthLabel(m.monthKey),
        income: m.income,
        expense: m.expense,
      }));
    }

    const map = new Map<string, { income: number; expense: number }>();
    for (const tx of transactions) {
      const monthKey =
        tx.date && /^\d{4}-\d{2}/.test(tx.date) ? tx.date.slice(0, 7) : '';
      if (!monthKey) continue;
      const entry = map.get(monthKey) || { income: 0, expense: 0 };
      if (tx.type === 'pemasukan') {
        entry.income += tx.amount;
      } else {
        entry.expense += tx.amount;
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
        };
      });
  }, [transactions, overallSummary, useOverallSummary]);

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

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 h-[280px] animate-pulse" />
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 h-[280px] animate-pulse" />
        <div className="lg:col-span-12 bg-white border border-slate-200 rounded-2xl p-5 h-[240px] animate-pulse" />
      </div>
    );
  }

  const maxMonthlyValue = Math.max(
    1,
    ...monthlyData.flatMap((d) => [d.income, d.expense]),
  );

  const chartWidth = 540;
  const chartHeight = 205;
  const padLeft = 56;
  const padRight = 10;
  const padTop = 12;
  const padBottom = 28;
  const plotWidth = chartWidth - padLeft - padRight;
  const plotHeight = chartHeight - padTop - padBottom;
  const labelStep = Math.max(1, Math.ceil(monthlyData.length / 6));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: Responsive Monthly Cashflow Bar Chart (zero horizontal overflow) */}
      <section className={`lg:col-span-7 ${cardBgClass} border rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-w-0`}>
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
                className="w-full h-auto max-h-[220px]"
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

      {/* Right: Full Expense Category Breakdown */}
      <section className={`lg:col-span-5 ${cardBgClass} border rounded-2xl p-4 sm:p-5 flex flex-col min-w-0`}>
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

      {/* Bottom: Daily Summary (Newest Date First) */}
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
    </div>
  );
};
