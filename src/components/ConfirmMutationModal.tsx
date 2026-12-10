import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Check, Trash2, X } from 'lucide-react';
import { TransactionRecord } from '../types/finance';
import { formatDisplayDate, formatIDR } from '../lib/formatters';
import { EASE_OUT_EXPO, SPRING_SHEET } from '../lib/motionPresets';
import { CategoryIconBadge } from './CategoryIcon';

export type PendingMutation =
  | {
      kind: 'delete';
      record: TransactionRecord;
    }
  | {
      kind: 'edit';
      record: TransactionRecord;
      updated: {
        date: string;
        category: string;
        amount: number;
        description: string;
      };
    };

interface ConfirmMutationModalProps {
  mutation: PendingMutation | null;
  isSubmitting: boolean;
  errorMessage: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmMutationModal: React.FC<ConfirmMutationModalProps> = ({
  mutation,
  isSubmitting,
  errorMessage,
  onCancel,
  onConfirm,
}) => {
  return (
    <AnimatePresence>
      {mutation && (() => {
        const isDelete = mutation.kind === 'delete';
        const { record } = mutation;
        const isExpense = record.type === 'pengeluaran';

        return (
          <motion.div
            key="confirm-mutation-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 backdrop-blur-xs sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-mutation-title"
          >
            <motion.div
              key="confirm-mutation-panel"
              initial={{ opacity: 0, y: 20, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.985 }}
              transition={SPRING_SHEET}
              className="bg-white border border-slate-200 rounded-t-3xl sm:rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl max-h-[90dvh] flex flex-col"
            >
              <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-2.5 mb-0.5 sm:hidden shrink-0" />

              <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {isDelete ? (
                    <Trash2 className="w-5 h-5 text-red-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                  )}
                  <h2
                    id="confirm-mutation-title"
                    className="text-base font-semibold text-slate-900 truncate"
                  >
                    {isDelete ? 'Konfirmasi Hapus Data' : 'Konfirmasi Edit Data'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onCancel}
                  disabled={isSubmitting}
                  aria-label="Tutup dialog"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="px-4 sm:px-6 py-4 sm:py-5 space-y-4 overflow-y-auto">
                <p className="text-sm text-slate-600 leading-relaxed">
                  {isDelete ? (
                    <>
                      Baris{' '}
                      <span className="font-mono font-semibold text-slate-900">
                        {record.rowIndex}
                      </span>{' '}
                      di{' '}
                      <span className="font-semibold text-slate-900">
                        {record.sheetTitle}
                      </span>{' '}
                      akan dihapus permanen.
                    </>
                  ) : (
                    <>
                      Perubahan berikut akan disimpan ke{' '}
                      <span className="font-semibold text-slate-900">
                        {record.sheetTitle}
                      </span>{' '}
                      (Baris{' '}
                      <span className="font-mono font-semibold text-slate-900">
                        {record.rowIndex}
                      </span>
                      ).
                    </>
                  )}
                </p>

                {isDelete ? (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5 text-sm">
                    <div className="flex justify-between gap-4">
                      <span className="text-slate-500">Jenis</span>
                      <span
                        className={`font-semibold capitalize ${
                          isExpense ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {record.type}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-slate-500">Tanggal</span>
                      <span className="font-mono tabular-nums text-slate-900">
                        {formatDisplayDate(record.date, record.rawDate)}
                      </span>
                    </div>
                    {isExpense && (
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-slate-500 shrink-0">Kategori</span>
                        <span className="inline-flex items-center gap-1.5 font-medium text-slate-900 text-right break-words">
                          <CategoryIconBadge category={record.category} size="sm" />
                          <span>{record.category}</span>
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between gap-4">
                      <span className="text-slate-500">Nominal</span>
                      <span className="font-mono tabular-nums font-semibold text-red-700">
                        {formatIDR(record.amount)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-slate-500 shrink-0">Keterangan</span>
                      <span className="text-slate-800 text-right break-words">
                        {record.description || '—'}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl divide-y divide-slate-200 text-xs sm:text-sm">
                    <div className="p-3 flex items-center justify-between gap-3">
                      <span className="text-slate-500 font-medium">Jenis</span>
                      <span
                        className={`font-semibold capitalize ${
                          isExpense ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {record.type}
                      </span>
                    </div>

                    <div className="p-3 space-y-1">
                      <div className="text-slate-500 font-medium">Tanggal</div>
                      <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
                        <span className="text-slate-400 line-through">
                          {formatDisplayDate(record.date, record.rawDate)}
                        </span>
                        <span className="text-slate-400">→</span>
                        <span className="font-semibold text-slate-900">
                          {formatDisplayDate(mutation.updated.date)}
                        </span>
                      </div>
                    </div>

                    {isExpense && (
                      <div className="p-3 space-y-1">
                        <div className="text-slate-500 font-medium">Kategori</div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 text-slate-400 line-through break-words">
                            <CategoryIconBadge
                              category={record.category}
                              size="sm"
                            />
                            <span>{record.category}</span>
                          </span>
                          <span className="text-slate-400">→</span>
                          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 break-words">
                            <CategoryIconBadge
                              category={mutation.updated.category}
                              size="sm"
                            />
                            <span>{mutation.updated.category}</span>
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="p-3 space-y-1">
                      <div className="text-slate-500 font-medium">Nominal</div>
                      <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
                        <span className="text-slate-400 line-through">
                          {formatIDR(record.amount)}
                        </span>
                        <span className="text-slate-400">→</span>
                        <span className="font-semibold text-slate-900">
                          {formatIDR(mutation.updated.amount)}
                        </span>
                      </div>
                    </div>

                    <div className="p-3 space-y-1">
                      <div className="text-slate-500 font-medium">Keterangan</div>
                      <div className="space-y-0.5">
                        <div className="text-slate-400 line-through break-words">
                          {record.description || '—'}
                        </div>
                        <div className="font-medium text-slate-900 break-words">
                          {mutation.updated.description || '—'}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {errorMessage && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
                  >
                    {errorMessage}
                  </div>
                )}
              </div>

              <div className="px-4 sm:px-6 py-4 pb-safe bg-slate-50 border-t border-slate-200 grid grid-cols-2 sm:flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={onCancel}
                  disabled={isSubmitting}
                  className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={onConfirm}
                  disabled={isSubmitting}
                  className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white rounded-xl transition-colors disabled:opacity-50 ${
                    isDelete
                      ? 'bg-red-600 hover:bg-red-700'
                      : 'bg-[#1E3A8A] bk-accent-btn hover:bg-blue-900'
                  }`}
                >
                  {isDelete ? (
                    <Trash2 className="w-4 h-4" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                  <span>
                    {isSubmitting
                      ? 'Memproses...'
                      : isDelete
                        ? 'Ya, Hapus'
                        : 'Ya, Simpan'}
                  </span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        );
      })()}
    </AnimatePresence>
  );
};
