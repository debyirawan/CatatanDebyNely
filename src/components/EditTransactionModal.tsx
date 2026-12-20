import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { CategoryCatalog, TransactionRecord } from '../types/finance';
import { formatIDR, getTodayISO } from '../lib/formatters';
import { EASE_OUT_EXPO, SPRING_SHEET } from '../lib/motionPresets';
import { SimpleSelect } from './SimpleSelect';
import { SimpleDatePicker } from './SimpleDatePicker';

interface EditTransactionModalProps {
  record: TransactionRecord | null;
  categories: CategoryCatalog;
  onClose: () => void;
  onRequestConfirm: (
    record: TransactionRecord,
    updated: {
      date: string;
      category: string;
      amount: number;
      description: string;
    },
  ) => void;
}

export const EditTransactionModal: React.FC<EditTransactionModalProps> = ({
  record,
  categories,
  onClose,
  onRequestConfirm,
}) => {
  const [date, setDate] = useState('');
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!record) return;
    setDate(record.date || getTodayISO());
    setCategory(record.category || categories.categories[0] || '');
    setAmount(String(record.amount || ''));
    setDescription(record.description || '');
    setFormError(null);
  }, [record, categories.categories]);

  const parsedAmount = Number(amount);

  return (
    <AnimatePresence>
      {record &&
        (() => {
          const isExpense = record.type === 'pengeluaran';
          const categoryOptions = Array.from(
            new Set([
              ...categories.categories,
              ...(record.category ? [record.category] : []),
            ]),
          ).filter(Boolean);

          const handleSubmit = (e: React.FormEvent) => {
            e.preventDefault();
            if (!date) {
              setFormError('Tanggal transaksi wajib diisi.');
              return;
            }
            if (isExpense && !category.trim()) {
              setFormError('Kategori wajib dipilih.');
              return;
            }
            if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
              setFormError('Nominal harus berupa angka lebih dari 0.');
              return;
            }

            onRequestConfirm(record, {
              date,
              category: isExpense ? category.trim() : '',
              amount: Math.round(parsedAmount),
              description: description.trim(),
            });
          };

          return (
            <motion.div
              key="edit-modal-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
              className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 backdrop-blur-xs sm:p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-modal-title"
            >
              <motion.div
                key="edit-modal-panel"
                initial={{ opacity: 0, y: 20, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 16, scale: 0.985 }}
                transition={SPRING_SHEET}
                className="bg-white border border-slate-200 rounded-t-3xl sm:rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl max-h-[92dvh] flex flex-col"
              >
                <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-2.5 mb-0.5 sm:hidden shrink-0" />

                <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2
                      id="edit-modal-title"
                      className="text-base font-semibold text-slate-900 truncate"
                    >
                      Edit {isExpense ? 'Pengeluaran' : 'Pemasukan'}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5 font-mono truncate">
                      {record.sheetTitle} · Baris {record.rowIndex}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Tutup form edit"
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form
                  onSubmit={handleSubmit}
                  className="px-4 sm:px-6 py-4 sm:py-5 space-y-4 overflow-y-auto"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="edit-date"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Tanggal (Kolom A)
                      </label>
                      <SimpleDatePicker
                        id="edit-date"
                        value={date}
                        onChange={(val) => setDate(val)}
                        ariaLabel="Tanggal transaksi"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 min-h-[44px] text-sm font-mono text-slate-900 hover:border-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                      />
                    </div>

                    {isExpense ? (
                      <div>
                        <label
                          htmlFor="edit-category"
                          className="block text-xs font-medium text-slate-700 mb-1.5"
                        >
                          Kategori (Kolom A · Sheet Kategori)
                        </label>
                        <SimpleSelect
                          id="edit-category"
                          value={category}
                          onChange={(val) => setCategory(val)}
                          ariaLabel="Kategori"
                          searchable
                          searchPlaceholder="Cari kategori..."
                          options={categoryOptions.map((opt) => ({
                            value: opt,
                            label: opt,
                          }))}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 min-h-[44px] text-sm text-slate-900 hover:border-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                        />
                      </div>
                    ) : (
                      <div>
                        <span className="block text-xs font-medium text-slate-700 mb-1.5">
                          Kolom Sheet
                        </span>
                        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 min-h-[44px] flex items-center text-xs text-slate-500">
                          Pemasukan hanya memakai Kolom A–C
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="edit-amount"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Nominal ({isExpense ? 'Kolom D' : 'Kolom C'})
                      </label>
                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        {Number.isFinite(parsedAmount) && parsedAmount > 0
                          ? formatIDR(parsedAmount)
                          : 'Rp0'}
                      </span>
                    </div>
                    <input
                      id="edit-amount"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      step="any"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      required
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 min-h-[44px] text-base sm:text-sm font-mono tabular-nums text-slate-900 focus:border-[#1E3A8A] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="edit-desc"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Keterangan (Kolom B)
                    </label>
                    <input
                      id="edit-desc"
                      type="text"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Catatan atau uraian transaksi"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 min-h-[44px] text-base sm:text-sm text-slate-900 focus:border-[#1E3A8A] focus:outline-none"
                    />
                  </div>

                  {formError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
                    >
                      {formError}
                    </div>
                  )}

                  <div className="pt-3 pb-safe border-t border-slate-200 grid grid-cols-2 sm:flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-[#1E3A8A] bk-accent-btn rounded-xl hover:bg-blue-900 transition-colors"
                    >
                      Tinjau Perubahan
                    </button>
                  </div>
                </form>
              </motion.div>
            </motion.div>
          );
        })()}
    </AnimatePresence>
  );
};
