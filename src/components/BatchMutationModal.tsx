import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Calendar,
  Check,
  Pencil,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { CategoryCatalog, TransactionRecord } from '../types/finance';
import { formatDisplayDate, formatIDR, getTodayISO } from '../lib/formatters';
import { EASE_OUT_EXPO, SPRING_SHEET } from '../lib/motionPresets';
import { CategoryIconBadge } from './CategoryIcon';
import { SimpleSelect } from './SimpleSelect';
import { SimpleDatePicker } from './SimpleDatePicker';

export type BatchActionMode =
  | 'delete'
  | 'edit-date'
  | 'edit-category'
  | 'edit-details';

export interface BatchUpdateItemPayload {
  record: TransactionRecord;
  updated: {
    date: string;
    category: string;
    amount: number;
    description: string;
  };
}

interface BatchMutationModalProps {
  mode: BatchActionMode | null;
  records: TransactionRecord[];
  categories: CategoryCatalog;
  isSubmitting: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onConfirmDelete: (records: TransactionRecord[]) => Promise<void>;
  onConfirmUpdate: (items: BatchUpdateItemPayload[]) => Promise<void>;
}

interface EditableRowDraft {
  id: string;
  date: string;
  category: string;
  description: string;
}

export const BatchMutationModal: React.FC<BatchMutationModalProps> = ({
  mode,
  records,
  categories,
  isSubmitting,
  errorMessage,
  onClose,
  onConfirmDelete,
  onConfirmUpdate,
}) => {
  const [step, setStep] = useState<'edit' | 'confirm'>('edit');
  const [bulkDate, setBulkDate] = useState<string>(getTodayISO());
  const [bulkCategory, setBulkCategory] = useState<string>('');
  const [rowDrafts, setRowDrafts] = useState<EditableRowDraft[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);

  const isExpenseList = useMemo(
    () => records.length > 0 && records.every((r) => r.type === 'pengeluaran'),
    [records],
  );

  const categoryOptions = useMemo(() => {
    const set = new Set<string>(categories.categories);
    for (const r of records) {
      if (r.type === 'pengeluaran' && r.category) {
        set.add(r.category);
      }
    }
    const list = Array.from(set).filter(Boolean);
    return list.length > 0 ? list : ['Lainnya'];
  }, [categories.categories, records]);

  useEffect(() => {
    if (!mode || records.length === 0) return;
    setLocalError(null);
    setStep(mode === 'delete' ? 'confirm' : 'edit');
    setBulkDate(records[0]?.date || getTodayISO());
    setBulkCategory(categoryOptions[0] || '');
    setRowDrafts(
      records.map((r) => ({
        id: r.id,
        date: r.date || getTodayISO(),
        category:
          r.type === 'pengeluaran'
            ? r.category || categoryOptions[0] || 'Lainnya'
            : '',
        description: r.description || '',
      })),
    );
  }, [mode, records, categoryOptions]);

  const totalAmount = useMemo(
    () => records.reduce((acc, r) => acc + (r.amount || 0), 0),
    [records],
  );

  const preparedUpdates: BatchUpdateItemPayload[] = useMemo(() => {
    if (!mode || mode === 'delete') return [];
    return records.map((record, idx) => {
      const draft = rowDrafts[idx];
      if (mode === 'edit-date') {
        return {
          record,
          updated: {
            date: bulkDate,
            category: record.type === 'pengeluaran' ? record.category : '',
            amount: record.amount,
            description: record.description,
          },
        };
      }
      if (mode === 'edit-category') {
        return {
          record,
          updated: {
            date: record.date,
            category: record.type === 'pengeluaran' ? bulkCategory : '',
            amount: record.amount,
            description: record.description,
          },
        };
      }
      return {
        record,
        updated: {
          date: draft?.date || record.date,
          category:
            record.type === 'pengeluaran'
              ? draft?.category || record.category
              : '',
          amount: record.amount,
          description: (draft?.description ?? record.description).trim(),
        },
      };
    });
  }, [mode, records, rowDrafts, bulkDate, bulkCategory]);

  const handleProceedToConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (mode === 'edit-date') {
      if (!bulkDate) {
        setLocalError('Pilih tanggal baru terlebih dahulu.');
        return;
      }
    } else if (mode === 'edit-category') {
      if (!bulkCategory.trim()) {
        setLocalError('Pilih kategori baru terlebih dahulu.');
        return;
      }
    } else if (mode === 'edit-details') {
      for (let i = 0; i < preparedUpdates.length; i++) {
        const item = preparedUpdates[i];
        if (!item.updated.date) {
          setLocalError(`Baris #${i + 1}: Tanggal wajib diisi.`);
          return;
        }
        if (
          item.record.type === 'pengeluaran' &&
          !item.updated.category.trim()
        ) {
          setLocalError(`Baris #${i + 1}: Kategori wajib dipilih.`);
          return;
        }
      }
    }
    setStep('confirm');
  };

  const handleApplyQuickDateToAll = () => {
    if (!bulkDate) return;
    setRowDrafts((prev) => prev.map((d) => ({ ...d, date: bulkDate })));
  };

  const handleApplyQuickCategoryToAll = () => {
    if (!bulkCategory) return;
    setRowDrafts((prev) => prev.map((d) => ({ ...d, category: bulkCategory })));
  };

  const titleText =
    mode === 'delete'
      ? `Hapus ${records.length} Transaksi`
      : mode === 'edit-date'
        ? `Edit Tanggal (${records.length} Transaksi)`
        : mode === 'edit-category'
          ? `Edit Kategori (${records.length} Transaksi)`
          : `Edit Keterangan (${records.length} Transaksi)`;

  const HeaderIcon =
    mode === 'delete'
      ? Trash2
      : mode === 'edit-date'
        ? Calendar
        : mode === 'edit-category'
          ? Tag
          : Pencil;

  const activeError = errorMessage || localError;

  return (
    <AnimatePresence>
      {mode && records.length > 0 && (
        <motion.div
          key="batch-mutation-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="batch-modal-title"
        >
          <motion.div
            key="batch-mutation-panel"
            initial={{ opacity: 0, y: 20, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.985 }}
            transition={SPRING_SHEET}
            className="bg-white border border-slate-200 rounded-t-3xl sm:rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl max-h-[90dvh] flex flex-col"
          >
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-2.5 mb-0.5 sm:hidden shrink-0" />

            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <HeaderIcon
                  className={`w-5 h-5 shrink-0 ${
                    mode === 'delete'
                      ? 'text-red-600'
                      : step === 'confirm'
                        ? 'text-amber-600'
                        : 'text-[#1E3A8A] bk-accent-text'
                  }`}
                />
                <h2
                  id="batch-modal-title"
                  className="text-base font-semibold text-slate-900 truncate"
                >
                  {step === 'confirm' && mode !== 'delete'
                    ? `Konfirmasi ${titleText}`
                    : titleText}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                aria-label="Tutup dialog"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {step === 'edit' && mode !== 'delete' ? (
              <form
                onSubmit={handleProceedToConfirm}
                className="flex flex-col min-h-0 flex-1 overflow-hidden"
              >
                <div className="px-4 sm:px-6 py-4 space-y-4 overflow-y-auto flex-1">
                  {mode === 'edit-date' && (
                    <div className="space-y-3">
                      <div>
                        <label
                          htmlFor="batch-new-date"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          Tanggal Baru untuk {records.length} Transaksi
                        </label>
                        <SimpleDatePicker
                          id="batch-new-date"
                          value={bulkDate}
                          onChange={(val) => setBulkDate(val)}
                          ariaLabel="Tanggal baru"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[44px] text-sm font-mono text-slate-900 hover:border-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                        />
                      </div>

                      <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-slate-50/70 max-h-60 overflow-y-auto">
                        {records.map((r, idx) => (
                          <div
                            key={r.id}
                            className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <span className="font-mono text-slate-400 mr-1.5">
                                #{idx + 1}
                              </span>
                              <span className="font-medium text-slate-900 truncate">
                                {r.description || '—'}
                              </span>
                            </div>
                            <span className="font-mono tabular-nums text-slate-500 shrink-0">
                              {formatDisplayDate(r.date, r.rawDate)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {mode === 'edit-category' && (
                    <div className="space-y-3">
                      <div>
                        <label
                          htmlFor="batch-new-category"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          Kategori Baru untuk {records.length} Pengeluaran
                        </label>
                        <SimpleSelect
                          id="batch-new-category"
                          value={bulkCategory}
                          onChange={(val) => setBulkCategory(val)}
                          ariaLabel="Kategori Baru"
                          searchable
                          searchPlaceholder="Cari kategori..."
                          options={categoryOptions.map((cat) => ({
                            value: cat,
                            label: cat,
                          }))}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[44px] text-sm text-slate-900 hover:border-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                        />
                      </div>

                      <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-slate-50/70 max-h-60 overflow-y-auto">
                        {records.map((r, idx) => (
                          <div
                            key={r.id}
                            className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0 flex-1 truncate">
                              <span className="font-mono text-slate-400 mr-1.5">
                                #{idx + 1}
                              </span>
                              <span className="font-medium text-slate-900">
                                {r.description || '—'}
                              </span>
                            </div>
                            <span className="text-slate-500 shrink-0 truncate max-w-[140px]">
                              {r.category}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {mode === 'edit-details' && (
                    <div className="space-y-3">
                      {/* Pintasan opsional terapkan tanggal/kategori ke semua baris */}
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                        <p className="text-[11px] font-semibold text-slate-700">
                          Ubah keterangan tiap transaksi di bawah satu per satu
                          (opsional: seragamkan tanggal/kategori sekaligus)
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="flex items-center gap-1.5">
                            <SimpleDatePicker
                              value={bulkDate}
                              onChange={(val) => setBulkDate(val)}
                              ariaLabel="Tanggal seragam"
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 min-h-[34px] text-xs font-mono text-slate-900 min-w-[138px] hover:border-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={handleApplyQuickDateToAll}
                              className="px-2.5 py-1.5 min-h-[34px] rounded-lg border border-slate-300 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                            >
                              Set Semua Tgl
                            </button>
                          </div>

                          {isExpenseList && (
                            <div className="flex items-center gap-1.5">
                              <SimpleSelect
                                value={bulkCategory}
                                onChange={(val) => setBulkCategory(val)}
                                ariaLabel="Kategori seragam"
                                searchable
                                searchPlaceholder="Cari kategori..."
                                options={categoryOptions.map((cat) => ({
                                  value: cat,
                                  label: cat,
                                }))}
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 min-h-[34px] text-xs text-slate-900 min-w-[130px] max-w-[170px] hover:border-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={handleApplyQuickCategoryToAll}
                                className="px-2.5 py-1.5 min-h-[34px] rounded-lg border border-slate-300 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                              >
                                Set Semua Kat
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        {records.map((record, idx) => {
                          const draft = rowDrafts[idx];
                          if (!draft) return null;
                          const isExp = record.type === 'pengeluaran';
                          return (
                            <div
                              key={record.id}
                              className="bg-white border border-slate-200 rounded-xl p-3 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2 text-xs pb-1.5 border-b border-slate-100">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="font-mono font-semibold text-slate-400">
                                    #{idx + 1}
                                  </span>
                                  <span className="font-mono text-[11px] text-slate-500">
                                    Baris {record.rowIndex}
                                  </span>
                                </div>
                                <span
                                  className={`font-mono tabular-nums font-semibold ${
                                    isExp ? 'text-red-700' : 'text-emerald-700'
                                  }`}
                                >
                                  {isExp ? '-' : '+'}
                                  {formatIDR(record.amount)}
                                </span>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                                <div className="sm:col-span-12">
                                  <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                                    Keterangan
                                  </label>
                                  <input
                                    type="text"
                                    value={draft.description}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setRowDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === record.id
                                            ? { ...item, description: val }
                                            : item,
                                        ),
                                      );
                                    }}
                                    placeholder="Keterangan transaksi..."
                                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 min-h-[36px] text-xs text-slate-900 focus:border-[#1E3A8A] focus:outline-none"
                                  />
                                </div>

                                <div
                                  className={
                                    isExp ? 'sm:col-span-5' : 'sm:col-span-12'
                                  }
                                >
                                  <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                                    Tanggal
                                  </label>
                                  <SimpleDatePicker
                                    value={draft.date}
                                    onChange={(val) => {
                                      setRowDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === record.id
                                            ? { ...item, date: val }
                                            : item,
                                        ),
                                      );
                                    }}
                                    ariaLabel="Tanggal baris"
                                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 min-h-[34px] text-xs font-mono text-slate-900 hover:border-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                                  />
                                </div>

                                {isExp && (
                                  <div className="sm:col-span-7">
                                    <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                                      Kategori
                                    </label>
                                    <SimpleSelect
                                      value={draft.category}
                                      onChange={(val) => {
                                        setRowDrafts((prev) =>
                                          prev.map((item) =>
                                            item.id === record.id
                                              ? { ...item, category: val }
                                              : item,
                                          ),
                                        );
                                      }}
                                      ariaLabel="Kategori baris"
                                      searchable
                                      searchPlaceholder="Cari kategori..."
                                      options={categoryOptions.map((cat) => ({
                                        value: cat,
                                        label: cat,
                                      }))}
                                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 min-h-[34px] text-xs text-slate-900 hover:border-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                                    />
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {activeError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
                    >
                      {activeError}
                    </div>
                  )}
                </div>

                <div className="px-4 sm:px-6 py-4 pb-safe bg-slate-50 border-t border-slate-200 grid grid-cols-2 sm:flex items-center justify-end gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={isSubmitting}
                    className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-[#1E3A8A] bk-accent-btn hover:bg-blue-900 rounded-xl transition-colors whitespace-nowrap"
                  >
                    <Check className="w-4 h-4" />
                    <span>Tinjau Perubahan</span>
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex flex-col min-h-0 flex-1 overflow-hidden">
                <div className="px-4 sm:px-6 py-4 space-y-4 overflow-y-auto flex-1">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-600">
                      {mode === 'delete'
                        ? `${records.length} transaksi akan dihapus permanen`
                        : `${preparedUpdates.length} transaksi akan diperbarui di Google Sheets`}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      Total {formatIDR(totalAmount)}
                    </span>
                  </div>

                  {mode === 'delete' ? (
                    <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 bg-white max-h-72 overflow-y-auto">
                      {records.map((r, idx) => (
                        <div key={r.id} className="p-3 space-y-1 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono text-slate-400">
                                #{idx + 1}
                              </span>
                              <span className="font-mono tabular-nums text-slate-600">
                                {formatDisplayDate(r.date, r.rawDate)}
                              </span>
                              {r.type === 'pengeluaran' && r.category && (
                                <>
                                  <span className="text-slate-300">·</span>
                                  <span className="inline-flex items-center gap-1 font-medium text-slate-700 truncate">
                                    <CategoryIconBadge
                                      category={r.category}
                                      size="sm"
                                    />
                                    <span className="truncate">
                                      {r.category}
                                    </span>
                                  </span>
                                </>
                              )}
                            </div>
                            <span
                              className={`font-mono tabular-nums font-semibold shrink-0 ${
                                r.type === 'pengeluaran'
                                  ? 'text-red-700'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {formatIDR(r.amount)}
                            </span>
                          </div>
                          <p className="text-slate-700 break-words pl-5">
                            {r.description || '—'}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 bg-white max-h-72 overflow-y-auto">
                      {preparedUpdates.map(({ record, updated }, idx) => (
                        <div key={record.id} className="p-3 space-y-1 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-slate-400">
                              #{idx + 1} · Baris {record.rowIndex}
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-slate-900">
                              {formatIDR(record.amount)}
                            </span>
                          </div>
                          {record.date !== updated.date && (
                            <div className="flex items-center gap-1.5 font-mono tabular-nums">
                              <span className="text-slate-400 line-through">
                                {formatDisplayDate(record.date, record.rawDate)}
                              </span>
                              <span className="text-slate-400">→</span>
                              <span className="font-semibold text-slate-900">
                                {formatDisplayDate(updated.date)}
                              </span>
                            </div>
                          )}
                          {record.type === 'pengeluaran' &&
                            record.category !== updated.category && (
                              <div className="flex items-center gap-1.5">
                                <span className="text-slate-400 line-through">
                                  {record.category}
                                </span>
                                <span className="text-slate-400">→</span>
                                <span className="font-semibold text-slate-900">
                                  {updated.category}
                                </span>
                              </div>
                            )}
                          {record.description !== updated.description ? (
                            <div className="space-y-0.5">
                              <div className="text-slate-400 line-through break-words">
                                {record.description || '—'}
                              </div>
                              <div className="font-medium text-slate-900 break-words">
                                {updated.description || '—'}
                              </div>
                            </div>
                          ) : (
                            <div className="text-slate-700 break-words">
                              {updated.description || '—'}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {activeError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2"
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{activeError}</span>
                    </div>
                  )}
                </div>

                <div className="px-4 sm:px-6 py-4 pb-safe bg-slate-50 border-t border-slate-200 grid grid-cols-2 sm:flex items-center justify-end gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      mode === 'delete' ? onClose() : setStep('edit')
                    }
                    disabled={isSubmitting}
                    className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors disabled:opacity-50 whitespace-nowrap"
                  >
                    {mode === 'delete' ? 'Batal' : 'Kembali'}
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() =>
                      mode === 'delete'
                        ? void onConfirmDelete(records)
                        : void onConfirmUpdate(preparedUpdates)
                    }
                    className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white rounded-xl transition-colors disabled:opacity-50 whitespace-nowrap ${
                      mode === 'delete'
                        ? 'bg-red-600 hover:bg-red-700'
                        : 'bg-[#1E3A8A] bk-accent-btn hover:bg-blue-900'
                    }`}
                  >
                    {mode === 'delete' ? (
                      <Trash2 className="w-4 h-4" />
                    ) : (
                      <Check className="w-4 h-4" />
                    )}
                    <span>
                      {isSubmitting
                        ? 'Memproses...'
                        : mode === 'delete'
                          ? `Ya, Hapus (${records.length})`
                          : `Ya, Simpan (${preparedUpdates.length})`}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
