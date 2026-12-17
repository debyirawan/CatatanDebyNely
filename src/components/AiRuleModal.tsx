import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Bot, Loader2, Plus, Save, X } from 'lucide-react';
import { AiInputRule } from '../types/finance';
import { EASE_OUT_EXPO, SPRING_SHEET } from '../lib/motionPresets';

export interface AiRuleModalState {
  mode: 'add' | 'edit';
  rule: AiInputRule | null;
}

interface AiRuleModalProps {
  state: AiRuleModalState | null;
  existingRules: AiInputRule[];
  onClose: () => void;
  onSubmit: (payload: {
    mode: 'add' | 'update';
    rowIndex?: number;
    oldTitle?: string;
    title: string;
    instruction: string;
    enabled: boolean;
  }) => Promise<void>;
}

export const AiRuleModal: React.FC<AiRuleModalProps> = ({
  state,
  existingRules,
  onClose,
  onSubmit,
}) => {
  const [title, setTitle] = useState('');
  const [instruction, setInstruction] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!state) return;
    if (state.mode === 'edit' && state.rule) {
      setTitle(state.rule.title);
      setInstruction(state.rule.instruction || '');
      setEnabled(state.rule.enabled !== false);
    } else {
      setTitle('');
      setInstruction('');
      setEnabled(true);
    }
    setErrorMsg(null);
    setIsSaving(false);
  }, [state]);

  return (
    <AnimatePresence>
      {state &&
        (() => {
          const isEdit = state.mode === 'edit' && Boolean(state.rule);
          const oldTitle = state.rule?.title || '';
          const trimmedTitle = title.trim();
          const trimmedInstruction = instruction.trim();

          const handleSubmit = async (e: React.FormEvent) => {
            e.preventDefault();
            setErrorMsg(null);

            if (!trimmedTitle) {
              setErrorMsg('Judul aturan (Kolom A) wajib diisi.');
              return;
            }
            if (trimmedTitle.length > 80) {
              setErrorMsg('Judul aturan maksimal 80 karakter.');
              return;
            }
            if (!trimmedInstruction) {
              setErrorMsg('Isi aturan / instruksi AI (Kolom B) wajib diisi.');
              return;
            }
            if (trimmedInstruction.length > 500) {
              setErrorMsg('Isi aturan AI maksimal 500 karakter.');
              return;
            }

            const duplicate = existingRules.find((r) => {
              if (
                isEdit &&
                r.title.trim().toLowerCase() === oldTitle.trim().toLowerCase()
              ) {
                return false;
              }
              return (
                r.title.trim().toLowerCase() === trimmedTitle.toLowerCase()
              );
            });
            if (duplicate) {
              setErrorMsg(
                `Aturan "${duplicate.title}" sudah ada di sheet ATURAN_AI.`,
              );
              return;
            }

            setIsSaving(true);
            try {
              await onSubmit({
                mode: isEdit ? 'update' : 'add',
                rowIndex: state.rule?.rowIndex,
                oldTitle: isEdit ? oldTitle : undefined,
                title: trimmedTitle,
                instruction: trimmedInstruction,
                enabled,
              });
            } catch (err: unknown) {
              setErrorMsg(
                err instanceof Error
                  ? err.message
                  : 'Gagal menyimpan aturan AI ke Google Sheets.',
              );
              setIsSaving(false);
            }
          };

          return (
            <motion.div
              key="ai-rule-modal-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
              className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 backdrop-blur-xs sm:p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="ai-rule-modal-title"
            >
              <motion.div
                key="ai-rule-modal-panel"
                initial={{ opacity: 0, y: 20, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 16, scale: 0.985 }}
                transition={SPRING_SHEET}
                className="bg-white border border-slate-200 rounded-t-3xl sm:rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl max-h-[92dvh] flex flex-col"
              >
                <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-2.5 mb-0.5 sm:hidden shrink-0" />

                <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Bot className="w-4 h-4 text-[#1E3A8A] bk-accent-text shrink-0" />
                    <div className="min-w-0">
                      <h2
                        id="ai-rule-modal-title"
                        className="text-base font-semibold text-slate-900 truncate"
                      >
                        {isEdit ? 'Edit Aturan Input AI' : 'Tambah Aturan Input AI'}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        Sheet ATURAN_AI · Berlaku di Web App &amp; Bot Telegram
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={isSaving}
                    aria-label="Tutup form aturan AI"
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form
                  onSubmit={(e) => void handleSubmit(e)}
                  className="px-4 sm:px-6 py-4 sm:py-5 space-y-4 overflow-y-auto"
                >
                  <div>
                    <label
                      htmlFor="ai-rule-title-input"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Judul Aturan (Kolom A)
                    </label>
                    <input
                      id="ai-rule-title-input"
                      type="text"
                      maxLength={80}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Contoh: Aturan Patungan / Bagi Dua"
                      required
                      autoFocus
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[44px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label
                        htmlFor="ai-rule-instruction-input"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Isi Instruksi AI (Kolom B)
                      </label>
                      <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                        {instruction.length}/500
                      </span>
                    </div>
                    <textarea
                      id="ai-rule-instruction-input"
                      rows={4}
                      maxLength={500}
                      value={instruction}
                      onChange={(e) => setInstruction(e.target.value)}
                      placeholder='Contoh: Jika catatan mengandung kata "patungan" atau "bagi 2", bagi dua nominalnya lalu tulis sisa tagihan saya saja.'
                      required
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none resize-none leading-relaxed"
                    />
                    <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                      Tulis dengan bahasa Indonesia biasa yang jelas. Aturan ini
                      akan langsung dibaca AI saat memecah catatan transaksi.
                    </p>
                  </div>

                  <label className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                    <div className="min-w-0">
                      <span className="block text-xs font-semibold text-slate-800">
                        Aktifkan Aturan Ini
                      </span>
                      <span className="block text-[11px] text-slate-500 mt-0.5">
                        Jika dimatikan, aturan tetap tersimpan namun dilewati AI.
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) => setEnabled(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-[#1E3A8A] focus:ring-2 focus:ring-blue-500 shrink-0"
                    />
                  </label>

                  {errorMsg && (
                    <div
                      role="alert"
                      className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 leading-relaxed"
                    >
                      {errorMsg}
                    </div>
                  )}

                  <div className="pt-3 pb-safe border-t border-slate-200 grid grid-cols-2 sm:flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={onClose}
                      disabled={isSaving}
                      className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors disabled:opacity-50"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={isSaving}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-[#1E3A8A] bk-accent-btn rounded-xl hover:bg-blue-900 transition-colors disabled:opacity-50 whitespace-nowrap"
                    >
                      {isSaving ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : isEdit ? (
                        <Save className="w-4 h-4" />
                      ) : (
                        <Plus className="w-4 h-4" />
                      )}
                      <span>
                        {isSaving
                          ? 'Menyimpan...'
                          : isEdit
                            ? 'Simpan Aturan'
                            : 'Tambah Aturan'}
                      </span>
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
