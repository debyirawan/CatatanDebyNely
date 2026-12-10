import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Loader2,
  Pencil,
  Plus,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  CategoryCatalog,
  DraftTransaction,
  TransactionType,
} from '../types/finance';
import { formatDisplayDate, formatIDR, getTodayISO } from '../lib/formatters';
import {
  clearLastUsedAiApi,
  getLastUsedAiApi,
  parseTransactionsWithAI,
  warmAiBackend,
} from '../lib/aiParser';
import { CategoryIconBadge } from './CategoryIcon';

interface TransactionDrawerProps {
  isOpen: boolean;
  defaultType: TransactionType;
  categories: CategoryCatalog;
  appsScriptUrl?: string;
  isSaving: boolean;
  onClose: () => void;
  onSaveBatch: (drafts: DraftTransaction[]) => Promise<void>;
}

function createDraftRow(
  type: TransactionType,
  categories: CategoryCatalog,
  date = getTodayISO(),
): DraftTransaction {
  return {
    tempId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    type,
    date,
    category: type === 'pengeluaran' ? categories.categories[0] || '' : '',
    amount: '',
    description: '',
  };
}

function isRowEmpty(row: DraftTransaction): boolean {
  return !row.amount.trim() && !row.description.trim();
}

export const TransactionDrawer: React.FC<TransactionDrawerProps> = ({
  isOpen,
  defaultType,
  categories,
  appsScriptUrl,
  isSaving,
  onClose,
  onSaveBatch,
}) => {
  const [drafts, setDrafts] = useState<DraftTransaction[]>([]);
  const [aiInput, setAiInput] = useState('');
  const [lastSentAiText, setLastSentAiText] = useState('');
  const [isParsingAI, setIsParsingAI] = useState(false);
  const [aiElapsedSec, setAiElapsedSec] = useState(0);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'save' | 'cancel' | null>(
    null,
  );
  const abortControllerRef = useRef<AbortController | null>(null);
  const aiTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDrafts([createDraftRow(defaultType, categories)]);
      setAiInput('');
      setLastSentAiText('');
      setAiNotice(null);
      setAiError(null);
      setFormError(null);
      setConfirmAction(null);
      clearLastUsedAiApi();
      warmAiBackend(appsScriptUrl);
    } else {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      setIsParsingAI(false);
      setAiElapsedSec(0);
      setLastSentAiText('');
      clearLastUsedAiApi();
      setConfirmAction(null);
    }
  }, [isOpen, defaultType, categories, appsScriptUrl]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!isParsingAI) {
      setAiElapsedSec(0);
      return;
    }
    setAiElapsedSec(0);
    const intervalId = window.setInterval(() => {
      setAiElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [isParsingAI]);

  useEffect(() => {
    const el = aiTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [aiInput, isOpen]);

  const batchSummary = useMemo(() => {
    let expenseCount = 0;
    let incomeCount = 0;
    let expenseTotal = 0;
    let incomeTotal = 0;

    for (const d of drafts) {
      const amt = Number(d.amount) || 0;
      if (d.type === 'pemasukan') {
        incomeCount += 1;
        incomeTotal += amt;
      } else {
        expenseCount += 1;
        expenseTotal += amt;
      }
    }
    return { expenseCount, incomeCount, expenseTotal, incomeTotal };
  }, [drafts]);

  if (!isOpen) return null;

  const getCategoryOptions = (currentVal: string): string[] => {
    const merged = Array.from(
      new Set([
        ...categories.categories,
        ...(currentVal ? [currentVal] : []),
      ]),
    ).filter(Boolean);
    return merged.length > 0 ? merged : ['Lainnya'];
  };

  const handleAddRow = () => {
    const lastRow = drafts[drafts.length - 1];
    const nextType = lastRow ? lastRow.type : defaultType;
    const nextDate = lastRow ? lastRow.date : getTodayISO();
    setDrafts((prev) => [
      ...prev,
      createDraftRow(nextType, categories, nextDate),
    ]);
    setFormError(null);
  };

  const handleDuplicateRow = (row: DraftTransaction) => {
    const clone: DraftTransaction = {
      ...row,
      tempId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      aiNote: undefined,
    };
    setDrafts((prev) => [...prev, clone]);
  };

  const handleRemoveRow = (tempId: string) => {
    setDrafts((prev) => {
      if (prev.length <= 1) {
        return [createDraftRow(defaultType, categories)];
      }
      return prev.filter((r) => r.tempId !== tempId);
    });
  };

  const handleUpdateRow = (
    tempId: string,
    patch: Partial<DraftTransaction>,
  ) => {
    setDrafts((prev) =>
      prev.map((row) => {
        if (row.tempId !== tempId) return row;
        const next = { ...row, ...patch };
        if (
          patch.type === 'pengeluaran' &&
          !next.category &&
          categories.categories.length > 0
        ) {
          next.category = categories.categories[0];
        }
        return next;
      }),
    );
    setFormError(null);
  };

  const handleStopAI = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsParsingAI(false);
    setAiError(null);
    setAiNotice('Analisis dihentikan. Ketuk Edit teks terakhir untuk memperbaiki atau kirim ulang.');
  };

  const handleEditLastSentText = () => {
    if (!lastSentAiText) return;
    setAiInput(lastSentAiText);
    setAiError(null);
    setAiNotice(null);
    window.requestAnimationFrame(() => {
      const el = aiTextareaRef.current;
      if (el) {
        el.focus();
        const len = lastSentAiText.length;
        el.setSelectionRange(len, len);
      }
    });
  };

  const validateAndOpenSaveConfirm = (): string | null => {
    setFormError(null);

    for (let i = 0; i < drafts.length; i++) {
      const row = drafts[i];
      const rowNum = i + 1;

      if (!row.date) {
        const msg = `Baris #${rowNum}: Tanggal wajib diisi.`;
        setFormError(msg);
        return msg;
      }
      if (row.type === 'pengeluaran' && !row.category.trim()) {
        const msg = `Baris #${rowNum}: Kategori wajib dipilih.`;
        setFormError(msg);
        return msg;
      }
      const num = Number(row.amount);
      if (!Number.isFinite(num) || num <= 0) {
        const msg = `Baris #${rowNum}: Nominal harus berupa angka lebih dari 0.`;
        setFormError(msg);
        return msg;
      }
    }

    setConfirmAction('save');
    return null;
  };

  const handleParseWithAI = async () => {
    if (isParsingAI || isSaving) return;
    const trimmed = aiInput.trim();
    if (!trimmed) {
      setAiError('Ketik catatan transaksi terlebih dahulu sebelum dikirim.');
      return;
    }

    const commandNormalized = trimmed.replace(/[.!?\s]+$/g, '').toLowerCase();
    if (commandNormalized === 'simpan' || commandNormalized === 'simpan data') {
      setAiInput('');
      setAiNotice(null);
      setAiError(null);
      const validationMsg = validateAndOpenSaveConfirm();
      if (validationMsg) {
        setAiError(validationMsg);
      }
      return;
    }
    if (commandNormalized === 'batal' || commandNormalized === 'batalkan') {
      setAiInput('');
      setAiNotice(null);
      setAiError(null);
      handleRequestCancelConfirm();
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLastSentAiText(trimmed);
    setAiInput('');
    setIsParsingAI(true);
    setAiNotice(null);
    setAiError(null);
    setFormError(null);

    try {
      const parsed = await parseTransactionsWithAI({
        text: trimmed,
        categoryRules: categories.rules,
        referenceDate: getTodayISO(),
        appsScriptUrl,
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      const fallbackModel = getLastUsedAiApi();
      const newDrafts: DraftTransaction[] = parsed.map((item, idx) => ({
        tempId: `ai-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        type: item.type,
        date: item.date,
        category: item.type === 'pengeluaran' ? item.category : '',
        amount: String(item.amount),
        description: item.description,
        aiNote:
          item.note ||
          (item.type === 'pengeluaran'
            ? 'Kategori Kolom A dipilih Gemini AI'
            : 'Pemasukan terdeteksi Gemini AI'),
        aiModel: item.aiModel || fallbackModel || undefined,
      }));

      setDrafts((prev) => {
        const hasOnlyEmptyStarter = prev.length === 1 && isRowEmpty(prev[0]);
        return hasOnlyEmptyStarter ? newDrafts : [...prev, ...newDrafts];
      });
    } catch (err: unknown) {
      if (
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError')
      ) {
        return;
      }
      setAiError(
        err instanceof Error
          ? err.message
          : 'Gagal mengekstrak transaksi dengan Gemini AI.',
      );
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setIsParsingAI(false);
      }
    }
  };

  const nonEmptyDrafts = drafts.filter((d) => !isRowEmpty(d));
  const hasUnsavedInput =
    nonEmptyDrafts.length > 0 || Boolean(aiInput.trim()) || drafts.length > 1;

  const handleRequestSaveConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    validateAndOpenSaveConfirm();
  };

  const handleConfirmSave = async () => {
    setConfirmAction(null);
    try {
      await onSaveBatch(drafts);
    } catch (err: unknown) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan data ke Google Sheets.',
      );
    }
  };

  const handleRequestCancelConfirm = () => {
    if (isSaving) return;
    setConfirmAction('cancel');
  };

  const handleConfirmCancel = () => {
    setConfirmAction(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-slate-900/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-title"
    >
      <form
        onSubmit={handleRequestSaveConfirm}
        className="bg-white w-full sm:max-w-2xl h-[92dvh] sm:h-full rounded-t-3xl sm:rounded-none flex flex-col border-t sm:border-t-0 sm:border-l border-slate-200 shadow-2xl overflow-hidden"
      >
        {/* Mobile Drag Handle */}
        <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-2.5 mb-0.5 sm:hidden shrink-0" />

        {/* Sticky Top Header */}
        <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-200 bg-white shrink-0">
          <h2
            id="drawer-title"
            className="text-base sm:text-lg font-semibold text-slate-900 truncate"
          >
            Catat Transaksi Baru
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums truncate">
            {batchSummary.expenseCount} Keluar · {batchSummary.incomeCount}{' '}
            Masuk ·{' '}
            {formatIDR(batchSummary.expenseTotal + batchSummary.incomeTotal)}
          </p>
        </div>

        {/* Middle Scrollable Draft Rows */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 sm:py-5 space-y-4">
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Daftar Baris Siap Simpan ({drafts.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Ketuk + untuk menambah banyak baris sekaligus
                </p>
              </div>

              <button
                type="button"
                onClick={handleAddRow}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[44px] text-xs font-semibold text-[#1E3A8A] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Baris</span>
              </button>
            </div>

            {/* Stacked Draft Cards */}
            <div className="space-y-3">
              {drafts.map((row, idx) => {
                const categoryOptions = getCategoryOptions(row.category);
                const isExpense = row.type === 'pengeluaran';
                const numericAmount = Number(row.amount);

                return (
                  <div
                    key={row.tempId}
                    className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-xs font-semibold text-slate-500 shrink-0">
                          #{idx + 1}
                        </span>
                        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateRow(row.tempId, {
                                type: 'pengeluaran',
                              })
                            }
                            className={`px-2.5 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                              isExpense
                                ? 'bg-white text-red-700 shadow-xs'
                                : 'text-slate-600'
                            }`}
                          >
                            Pengeluaran
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateRow(row.tempId, {
                                type: 'pemasukan',
                              })
                            }
                            className={`px-2.5 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                              !isExpense
                                ? 'bg-white text-emerald-700 shadow-xs'
                                : 'text-slate-600'
                            }`}
                          >
                            Pemasukan
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDuplicateRow(row)}
                          title="Duplikat baris ini"
                          aria-label="Duplikat baris"
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(row.tempId)}
                          title="Hapus baris ini"
                          aria-label="Hapus baris"
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {row.aiNote && (
                      <div className="text-xs text-[#1E3A8A] leading-snug">
                        AI: {row.aiNote}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-4">
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Tanggal (Kolom A)
                        </label>
                        <input
                          type="date"
                          value={row.date}
                          onChange={(e) =>
                            handleUpdateRow(row.tempId, {
                              date: e.target.value,
                            })
                          }
                          required
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 min-h-[44px] text-base sm:text-sm font-mono text-slate-900 focus:border-[#1E3A8A] focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-medium text-slate-600">
                            Nominal ({isExpense ? 'Kolom D' : 'Kolom C'})
                          </label>
                          <span className="text-xs font-mono tabular-nums text-slate-500">
                            {Number.isFinite(numericAmount) && numericAmount > 0
                              ? formatIDR(numericAmount)
                              : 'Rp0'}
                          </span>
                        </div>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          step="any"
                          value={row.amount}
                          onChange={(e) =>
                            handleUpdateRow(row.tempId, {
                              amount: e.target.value,
                            })
                          }
                          placeholder="Contoh: 15000"
                          required
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 min-h-[44px] text-base sm:text-sm font-mono tabular-nums text-slate-900 focus:border-[#1E3A8A] focus:outline-none"
                        />
                      </div>

                      {isExpense ? (
                        <div className="sm:col-span-4">
                          <label className="block text-xs font-medium text-slate-600 mb-1">
                            Kategori (Kolom A)
                          </label>
                          <select
                            value={row.category}
                            onChange={(e) =>
                              handleUpdateRow(row.tempId, {
                                category: e.target.value,
                              })
                            }
                            required
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 min-h-[44px] text-base sm:text-sm text-slate-900 focus:border-[#1E3A8A] focus:outline-none"
                          >
                            {categoryOptions.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <div className="sm:col-span-4 flex items-end">
                          <div className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 min-h-[44px] flex items-center text-xs text-slate-500">
                            Pemasukan tanpa kolom kategori
                          </div>
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Keterangan (Kolom B)
                      </label>
                      <input
                        type="text"
                        value={row.description}
                        onChange={(e) =>
                          handleUpdateRow(row.tempId, {
                            description: e.target.value,
                          })
                        }
                        placeholder="Catatan singkat transaksi"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 min-h-[44px] text-base sm:text-sm text-slate-900 focus:border-[#1E3A8A] focus:outline-none"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleAddRow}
              className="w-full py-3 min-h-[44px] border border-dashed border-slate-300 rounded-2xl text-xs font-semibold text-slate-700 hover:border-[#1E3A8A] hover:text-[#1E3A8A] hover:bg-blue-50/40 transition-colors inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Baris Masal (+)</span>
            </button>
          </section>

          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
            >
              {formError}
            </div>
          )}
        </div>

        {/* Bottom WhatsApp-style Input Teks Cerdas (Gemini AI) */}
        <section className="shrink-0 border-t border-slate-200 bg-slate-50 px-3 sm:px-5 pt-2.5 pb-3 sm:py-3.5 pb-safe space-y-2">
          <div className="flex items-center justify-between gap-2 min-h-[40px]">
            <div className="flex items-center gap-1.5 min-w-0">
              <Sparkles className="w-3.5 h-3.5 text-[#1E3A8A] shrink-0" />
              <h3 className="text-xs font-semibold text-slate-800 truncate">
                Input Teks Cerdas (Gemini AI)
              </h3>
              {isParsingAI && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E3A8A] shrink-0">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span className="tabular-nums">
                    {aiElapsedSec > 0 ? `${aiElapsedSec}d` : '...'}
                  </span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {!isParsingAI && lastSentAiText && (
                <button
                  type="button"
                  onClick={handleEditLastSentText}
                  aria-label="Edit teks terakhir"
                  title={`Edit teks terakhir: "${lastSentAiText}"`}
                  className="w-10 h-10 min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-[#1E3A8A] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-xl transition-colors"
                >
                  <Pencil className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={handleRequestCancelConfirm}
                disabled={isSaving}
                aria-label="Batal"
                title="Batal"
                className="w-10 h-10 min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl transition-colors disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
              <button
                type="submit"
                disabled={isSaving || drafts.length === 0}
                aria-label={`Simpan (${drafts.length})`}
                title={`Simpan (${drafts.length})`}
                className="w-10 h-10 min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-white bg-[#1E3A8A] hover:bg-blue-900 rounded-xl transition-colors disabled:opacity-50"
              >
                {isSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {aiNotice && !aiError && (
            <div
              role="status"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600"
            >
              {aiNotice}
            </div>
          )}

          {aiError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
            >
              {aiError}
            </div>
          )}

          <div className="flex items-end gap-2">
            <textarea
              ref={aiTextareaRef}
              rows={1}
              value={aiInput}
              onFocus={() => warmAiBackend(appsScriptUrl)}
              onChange={(e) => setAiInput(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void handleParseWithAI();
                }
              }}
              placeholder='Ketik catatan transaksi... (ketik "simpan" atau "batal" untuk aksi cepat)'
              className="flex-1 min-w-0 rounded-2xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[44px] max-h-[120px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none resize-none leading-snug"
            />

            {isParsingAI ? (
              <button
                type="button"
                onClick={handleStopAI}
                aria-label="Hentikan analisis AI"
                title="Hentikan analisis"
                className="w-11 h-11 min-h-[44px] min-w-[44px] rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center transition-colors shrink-0 shadow-xs"
              >
                <Square className="w-4 h-4 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleParseWithAI()}
                disabled={!aiInput.trim()}
                aria-label="Kirim teks ke Gemini AI"
                title="Kirim ke Gemini AI"
                className="w-11 h-11 min-h-[44px] min-w-[44px] rounded-full bg-[#1E3A8A] hover:bg-blue-900 text-white flex items-center justify-center transition-colors disabled:opacity-45 shrink-0 shadow-xs"
              >
                <Send className="w-4 h-4" />
              </button>
            )}
          </div>
        </section>
      </form>

      {/* Confirmation Pop-up for Simpan / Batal */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-900/55 backdrop-blur-[1px] sm:p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="drawer-confirm-title"
        >
          <div className="bg-white border border-slate-200 rounded-t-3xl sm:rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl max-h-[88dvh] flex flex-col">
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-2.5 mb-0.5 sm:hidden shrink-0" />

            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                {confirmAction === 'cancel' ? (
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                ) : (
                  <Send className="w-5 h-5 text-[#1E3A8A] shrink-0" />
                )}
                <h3
                  id="drawer-confirm-title"
                  className="text-base font-semibold text-slate-900 truncate"
                >
                  {confirmAction === 'save'
                    ? `Konfirmasi Tambah Data (${drafts.length})`
                    : 'Konfirmasi Batalkan Transaksi Baru'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                aria-label="Tutup dialog konfirmasi"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 sm:px-6 py-4 sm:py-5 space-y-4 overflow-y-auto">
              {confirmAction === 'save' ? (
                <>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Periksa kembali detail{' '}
                    <strong className="text-slate-900">
                      {drafts.length} transaksi baru
                    </strong>{' '}
                    yang akan ditambahkan ke Google Sheets:
                  </p>

                  <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-600">
                      {batchSummary.expenseCount} Pengeluaran ·{' '}
                      {batchSummary.incomeCount} Pemasukan
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      Total{' '}
                      {formatIDR(
                        batchSummary.expenseTotal + batchSummary.incomeTotal,
                      )}
                    </span>
                  </div>
                </>
              ) : (
                <p className="text-sm text-slate-600 leading-relaxed">
                  {hasUnsavedInput
                    ? 'Data transaksi baru berikut belum disimpan dan akan dihapus jika Anda membatalkan:'
                    : 'Formulir transaksi baru masih kosong. Yakin ingin menutup formulir ini?'}
                </p>
              )}

              {(confirmAction === 'save' || nonEmptyDrafts.length > 0) && (
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 bg-white">
                  {(confirmAction === 'save' ? drafts : nonEmptyDrafts).map(
                    (row, idx) => {
                      const isExp = row.type === 'pengeluaran';
                      const numAmt = Number(row.amount) || 0;
                      return (
                        <div
                          key={row.tempId}
                          className="p-3.5 space-y-1.5 text-xs sm:text-sm"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono text-xs text-slate-400 shrink-0">
                                #{idx + 1}
                              </span>
                              <span
                                className={`text-xs font-semibold ${
                                  isExp ? 'text-red-700' : 'text-emerald-700'
                                }`}
                              >
                                {isExp ? 'Pengeluaran' : 'Pemasukan'}
                              </span>
                              <span className="text-slate-300" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-mono tabular-nums text-xs text-slate-600">
                                {row.date ? formatDisplayDate(row.date) : '—'}
                              </span>
                            </div>
                            <span
                              className={`font-mono tabular-nums font-semibold shrink-0 ${
                                isExp ? 'text-red-700' : 'text-emerald-700'
                              }`}
                            >
                              {numAmt > 0 ? formatIDR(numAmt) : 'Rp0'}
                            </span>
                          </div>

                          {isExp && row.category && (
                            <div className="flex items-center gap-1.5 text-xs text-slate-700">
                              <CategoryIconBadge
                                category={row.category}
                                size="sm"
                              />
                              <span className="font-medium break-words">
                                {row.category}
                              </span>
                            </div>
                          )}

                          <p className="text-xs text-slate-600 break-words">
                            Keterangan: {row.description.trim() || '—'}
                          </p>
                        </div>
                      );
                    },
                  )}
                </div>
              )}

              {confirmAction === 'cancel' && aiInput.trim() !== '' && (
                <div className="border border-slate-200 bg-slate-50 rounded-xl p-3 text-xs text-slate-600 space-y-1">
                  <div className="font-semibold text-slate-700">
                    Teks AI yang belum diproses:
                  </div>
                  <div className="break-words">{aiInput.trim()}</div>
                </div>
              )}
            </div>

            <div className="px-4 sm:px-6 py-4 pb-safe bg-slate-50 border-t border-slate-200 grid grid-cols-2 sm:flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                {confirmAction === 'save' ? 'Periksa Lagi' : 'Lanjut Mengisi'}
              </button>
              <button
                type="button"
                onClick={() =>
                  confirmAction === 'save'
                    ? void handleConfirmSave()
                    : handleConfirmCancel()
                }
                className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white rounded-xl transition-colors whitespace-nowrap ${
                  confirmAction === 'cancel'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-[#1E3A8A] hover:bg-blue-900'
                }`}
              >
                {confirmAction === 'save' ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <X className="w-4 h-4" />
                )}
                <span>
                  {confirmAction === 'save' ? 'Ya, Simpan' : 'Ya, Batalkan'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
