import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowDownUp,
  ArrowUpDown,
  Loader2,
  Pencil,
  Plus,
  RotateCw,
  Trash2,
  X,
} from 'lucide-react';
import { TransactionRecord } from '../types/finance';
import { formatDisplayDate, formatIDR } from '../lib/formatters';
import { EASE_OUT_EXPO } from '../lib/motionPresets';
import { CategoryIconBadge } from './CategoryIcon';

interface TransactionTableProps {
  transactions: TransactionRecord[];
  totalAvailableCount: number;
  isSyncingHistory: boolean;
  isLoading: boolean;
  sortField: 'date' | 'amount' | 'category';
  sortDir: 'asc' | 'desc';
  filterResetKey: string | number;
  onToggleSort: (field: 'date' | 'amount' | 'category') => void;
  onEdit: (record: TransactionRecord) => void;
  onDelete: (record: TransactionRecord) => void;
  onRetrySync: (record: TransactionRecord) => void;
  onDismissFailedSync: (record: TransactionRecord) => void;
  onAddNew: () => void;
  onResetFilters: () => void;
  hasActiveFilters: boolean;
  cardBgClass?: string;
}

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100];

export const TransactionTable: React.FC<TransactionTableProps> = ({
  transactions,
  totalAvailableCount,
  isSyncingHistory,
  isLoading,
  sortField,
  sortDir,
  filterResetKey,
  onToggleSort,
  onEdit,
  onDelete,
  onRetrySync,
  onDismissFailedSync,
  onAddNew,
  onResetFilters,
  hasActiveFilters,
  cardBgClass = 'bg-white border-slate-200',
}) => {
  const [pageSize, setPageSize] = useState<number>(25);
  const [currentPage, setCurrentPage] = useState<number>(1);

  useEffect(() => {
    setCurrentPage(1);
  }, [filterResetKey]);

  const totalPages = Math.max(1, Math.ceil(transactions.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedRows = useMemo(() => {
    const startIdx = (safePage - 1) * pageSize;
    return transactions.slice(startIdx, startIdx + pageSize);
  }, [transactions, safePage, pageSize]);

  const startItemNum = transactions.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endItemNum = Math.min(safePage * pageSize, transactions.length);

  if (isLoading && transactions.length === 0) {
    return (
      <section className={`${cardBgClass} border rounded-2xl p-4 sm:p-6 space-y-3`}>
        <div className="h-5 w-48 bg-slate-200 rounded animate-pulse" />
        <div className="space-y-2.5">
          {[1, 2, 3, 4, 5].map((idx) => (
            <div
              key={idx}
              className="h-14 bg-slate-100 rounded-xl animate-pulse"
            />
          ))}
        </div>
      </section>
    );
  }

  if (transactions.length === 0) {
    return (
      <div className={`${cardBgClass} border rounded-2xl p-6 sm:p-10 text-center space-y-4`}>
        <div className="space-y-1.5">
          <h3 className="text-base font-semibold text-slate-900">
            {hasActiveFilters
              ? 'Tidak ada transaksi yang cocok dengan filter'
              : 'Belum ada transaksi tercatat'}
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
            {hasActiveFilters
              ? 'Coba ubah rentang periode, kategori, atau kata kunci pencarian.'
              : 'Mulai catat pengeluaran atau pemasukan baru agar langsung masuk ke Google Sheets.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Reset Filter
            </button>
          )}
          <button
            type="button"
            onClick={onAddNew}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-medium text-white bg-[#1E3A8A] bk-accent-btn rounded-xl hover:bg-blue-900 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Catat Transaksi</span>
          </button>
        </div>
      </div>
    );
  }

  const renderPaginationControls = () => (
    <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
      <div className="flex items-center gap-2">
        <label htmlFor="rows-per-page" className="text-slate-500">
          Tampil:
        </label>
        <select
          id="rows-per-page"
          value={String(pageSize)}
          onChange={(e) => {
            setPageSize(Number(e.target.value) || 25);
            setCurrentPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 min-h-[36px] text-xs font-medium text-slate-700 focus:border-[#1E3A8A] focus:outline-none"
        >
          {PAGE_SIZE_OPTIONS.map((opt) => (
            <option key={opt} value={String(opt)}>
              {opt} baris
            </option>
          ))}
        </select>
        <span className="text-slate-500 font-mono tabular-nums">
          {startItemNum}–{endItemNum} dari {transactions.length}
        </span>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={safePage <= 1}
            className="px-3 py-1.5 min-h-[36px] rounded-lg border border-slate-300 bg-white text-slate-700 font-medium hover:bg-slate-50 disabled:opacity-45 transition-colors"
          >
            Sebelumnya
          </button>
          <span className="px-2 font-mono tabular-nums text-slate-600">
            {safePage}/{totalPages}
          </span>
          <button
            type="button"
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            disabled={safePage >= totalPages}
            className="px-3 py-1.5 min-h-[36px] rounded-lg border border-slate-300 bg-white text-slate-700 font-medium hover:bg-slate-50 disabled:opacity-45 transition-colors"
          >
            Berikutnya
          </button>
        </div>
      )}
    </div>
  );

  const renderSortIcon = (field: 'date' | 'amount' | 'category') => {
    if (sortField !== field) {
      return <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />;
    }
    return (
      <ArrowDownUp
        className={`w-3.5 h-3.5 text-[#1E3A8A] bk-accent-text ${
          sortDir === 'asc' ? 'rotate-180' : ''
        } transition-transform`}
      />
    );
  };

  const renderSyncBadge = (row: TransactionRecord) => {
    if (row.syncState === 'syncing') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-[11px] font-medium text-[#1E3A8A]">
          <Loader2 className="w-3 h-3 animate-spin" />
          <span>Menyimpan</span>
        </span>
      );
    }
    if (row.syncState === 'failed') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-50 border border-red-200 text-[11px] font-medium text-red-700">
          <AlertCircle className="w-3 h-3" />
          <span>Gagal</span>
        </span>
      );
    }
    return null;
  };

  return (
    <section className={`${cardBgClass} border rounded-2xl overflow-hidden`}>
      {/* Section Header */}
      <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-semibold text-slate-900">
            Buku Catatan Transaksi
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Menampilkan {transactions.length} catatan
            {isSyncingHistory
              ? ` (menyinkronkan dari ${totalAvailableCount} total baris)`
              : totalAvailableCount > transactions.length && !hasActiveFilters
                ? ` dari ${totalAvailableCount} total baris`
                : ''}
          </p>
        </div>

        {/* Mobile Sort Buttons */}
        <div className="flex md:hidden items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => onToggleSort('date')}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded-lg border text-xs font-medium whitespace-nowrap ${
              sortField === 'date'
                ? 'border-[#1E3A8A] bg-blue-50 text-[#1E3A8A] bk-accent-soft'
                : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            <span>Tanggal</span>
            {renderSortIcon('date')}
          </button>
          <button
            type="button"
            onClick={() => onToggleSort('category')}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded-lg border text-xs font-medium whitespace-nowrap ${
              sortField === 'category'
                ? 'border-[#1E3A8A] bg-blue-50 text-[#1E3A8A] bk-accent-soft'
                : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            <span>Kategori</span>
            {renderSortIcon('category')}
          </button>
          <button
            type="button"
            onClick={() => onToggleSort('amount')}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded-lg border text-xs font-medium whitespace-nowrap ${
              sortField === 'amount'
                ? 'border-[#1E3A8A] bg-blue-50 text-[#1E3A8A] bk-accent-soft'
                : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            <span>Nominal</span>
            {renderSortIcon('amount')}
          </button>
        </div>
      </div>

      {/* Mobile Compact 3-Row Card List (matching Ringkasan per Hari typography) */}
      <motion.div
        key={`mob-page-${safePage}-${filterResetKey}`}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
        className="md:hidden divide-y divide-slate-100"
      >
        {paginatedRows.map((row) => {
          const isExpense = row.type === 'pengeluaran';
          const isSyncing = row.syncState === 'syncing';
          const isFailed = row.syncState === 'failed';

          return (
            <div key={row.id} className="px-4 py-2.5 space-y-1">
              {/* Baris 1: Ikon + Keterangan + Nominal */}
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {isExpense ? (
                    <CategoryIconBadge category={row.category || 'Lainnya'} size="sm" />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="w-6 h-6 rounded-lg bg-emerald-50 border border-emerald-200/80 inline-flex items-center justify-center shrink-0"
                    >
                      <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-700" />
                    </span>
                  )}
                  <span className="text-xs font-semibold text-slate-900 truncate">
                    {row.description || (isExpense ? row.category || 'Pengeluaran' : 'Pemasukan')}
                  </span>
                </div>

                <span
                  className={`text-xs font-mono tabular-nums font-semibold whitespace-nowrap shrink-0 ${
                    isExpense ? 'text-red-700' : 'text-emerald-700'
                  }`}
                >
                  {isExpense ? '-' : '+'}
                  {formatIDR(row.amount)}
                </span>
              </div>

              {/* Baris 2: Tanggal · Kategori (+ status sinkronisasi jika ada) */}
              <div className="flex items-center justify-between gap-2 pl-8 min-w-0">
                <div className="flex items-center gap-x-1.5 text-[11px] text-slate-500 min-w-0 truncate">
                  <span className="font-mono tabular-nums shrink-0">
                    {formatDisplayDate(row.date, row.rawDate)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`truncate ${
                      isExpense ? 'text-slate-700 font-medium' : 'text-emerald-700 font-medium'
                    }`}
                  >
                    {isExpense ? row.category || 'Lainnya' : 'Pemasukan'}
                  </span>
                </div>
                {renderSyncBadge(row)}
              </div>

              {/* Baris 3: Pesan gagal (jika ada) + Tombol Aksi Ikon Saja */}
              <div className="flex items-center justify-between gap-2 pl-8 min-w-0">
                {isFailed && row.syncError ? (
                  <span className="text-[11px] text-red-700 truncate min-w-0 flex-1">
                    {row.syncError}
                  </span>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                  {isFailed ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onRetrySync(row)}
                        title="Coba kirim ulang"
                        aria-label="Coba kirim ulang"
                        className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center text-[#1E3A8A] bk-accent-text bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDismissFailedSync(row)}
                        title="Singkirkan baris gagal"
                        aria-label="Singkirkan baris gagal"
                        className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onEdit(row)}
                        disabled={isSyncing}
                        title="Edit transaksi"
                        aria-label="Edit transaksi"
                        className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center text-slate-600 bg-white border border-slate-200 hover:text-[#1E3A8A] hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-45"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(row)}
                        disabled={isSyncing}
                        title="Hapus transaksi"
                        aria-label="Hapus transaksi"
                        className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-45"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </motion.div>

      {/* Desktop Table */}
      <motion.div
        key={`desk-page-${safePage}-${filterResetKey}`}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
        className="hidden md:block overflow-x-auto"
      >
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
              <th className="py-3 px-4 w-[140px]">
                <button
                  type="button"
                  onClick={() => onToggleSort('date')}
                  className="inline-flex items-center gap-1.5 hover:text-slate-900 transition-colors"
                >
                  <span>Tanggal</span>
                  {renderSortIcon('date')}
                </button>
              </th>
              <th className="py-3 px-4 w-[210px]">
                <button
                  type="button"
                  onClick={() => onToggleSort('category')}
                  className="inline-flex items-center gap-1.5 hover:text-slate-900 transition-colors"
                >
                  <span>Kategori</span>
                  {renderSortIcon('category')}
                </button>
              </th>
              <th className="py-3 px-4">Keterangan</th>
              <th className="py-3 px-4 text-right w-[160px]">
                <button
                  type="button"
                  onClick={() => onToggleSort('amount')}
                  className="inline-flex items-center gap-1.5 hover:text-slate-900 transition-colors ml-auto"
                >
                  <span>Nominal</span>
                  {renderSortIcon('amount')}
                </button>
              </th>
              <th className="py-3 px-4 text-right w-[128px]">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {paginatedRows.map((row) => {
              const isExpense = row.type === 'pengeluaran';
              const isSyncing = row.syncState === 'syncing';
              const isFailed = row.syncState === 'failed';

              return (
                <tr
                  key={row.id}
                  className="hover:bg-slate-50/80 transition-colors group"
                >
                  <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                    {formatDisplayDate(row.date, row.rawDate)}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2 min-w-0">
                      {isExpense ? (
                        <CategoryIconBadge
                          category={row.category || 'Lainnya'}
                          size="sm"
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="w-6 h-6 rounded-lg bg-emerald-50 border border-emerald-200/80 inline-flex items-center justify-center shrink-0"
                        >
                          <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-700" />
                        </span>
                      )}
                      <span
                        className={`text-xs font-medium truncate ${
                          isExpense ? 'text-slate-800' : 'text-emerald-700'
                        }`}
                      >
                        {isExpense ? row.category || 'Lainnya' : 'Pemasukan'}
                      </span>
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-slate-900 break-words">
                        {row.description || '—'}
                      </span>
                      {renderSyncBadge(row)}
                    </div>
                    {isFailed && row.syncError && (
                      <p className="text-xs text-red-700 mt-0.5">{row.syncError}</p>
                    )}
                  </td>
                  <td
                    className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                      isExpense ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {isExpense ? '-' : '+'}
                    {formatIDR(row.amount)}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {isFailed ? (
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onRetrySync(row)}
                          title="Coba kirim ulang"
                          aria-label="Coba kirim ulang"
                          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-[#1E3A8A] hover:bg-blue-50 rounded-lg transition-colors"
                        >
                          <RotateCw className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDismissFailedSync(row)}
                          title="Singkirkan baris gagal"
                          aria-label="Singkirkan baris gagal"
                          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onEdit(row)}
                          disabled={isSyncing}
                          title="Edit transaksi"
                          aria-label="Edit transaksi"
                          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-slate-500 hover:text-[#1E3A8A] hover:bg-blue-50 rounded-lg transition-colors disabled:opacity-45"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(row)}
                          disabled={isSyncing}
                          title="Hapus transaksi"
                          aria-label="Hapus transaksi"
                          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-45"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </motion.div>

      {/* Pagination Footer */}
      <div className="px-4 sm:px-6 py-3 border-t border-slate-200 bg-slate-50/70">
        {renderPaginationControls()}
      </div>
    </section>
  );
};
