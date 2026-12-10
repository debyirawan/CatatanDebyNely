import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Loader2, Plus, RotateCcw, Save, Tag, X } from 'lucide-react';
import { CategoryRule } from '../types/finance';
import { EASE_OUT_EXPO, SPRING_SHEET } from '../lib/motionPresets';
import {
  CATEGORY_ICON_PRESETS,
  CategoryIconBadge,
  CategoryIconKey,
  getSavedCategoryIconKey,
} from './CategoryIcon';

export interface CategoryModalState {
  mode: 'add' | 'edit';
  rule: CategoryRule | null;
}

interface CategoryModalProps {
  state: CategoryModalState | null;
  existingRules: CategoryRule[];
  onClose: () => void;
  onSubmit: (payload: {
    mode: 'add' | 'update';
    rowIndex?: number;
    oldName?: string;
    oldGuide?: string;
    name: string;
    guide: string;
    syncExpenseRows: boolean;
    iconKey: CategoryIconKey | null;
    iconChanged: boolean;
  }) => Promise<void>;
}

export const CategoryModal: React.FC<CategoryModalProps> = ({
  state,
  existingRules,
  onClose,
  onSubmit,
}) => {
  const [name, setName] = useState('');
  const [guide, setGuide] = useState('');
  const [iconKey, setIconKey] = useState<CategoryIconKey | null>(null);
  const [initialIconKey, setInitialIconKey] = useState<CategoryIconKey | null>(
    null,
  );
  const [syncExpenseRows, setSyncExpenseRows] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!state) return;
    if (state.mode === 'edit' && state.rule) {
      const savedIcon = getSavedCategoryIconKey(state.rule.name);
      setName(state.rule.name);
      setGuide(state.rule.guide || '');
      setIconKey(savedIcon);
      setInitialIconKey(savedIcon);
    } else {
      setName('');
      setGuide('');
      setIconKey(null);
      setInitialIconKey(null);
    }
    setSyncExpenseRows(true);
    setErrorMsg(null);
    setIsSaving(false);
  }, [state]);

  return (
    <AnimatePresence>
      {state &&
        (() => {
          const isEdit = state.mode === 'edit' && Boolean(state.rule);
          const oldName = state.rule?.name || '';
          const oldGuide = state.rule?.guide || '';
          const trimmedName = name.trim();
          const isNameChanged =
            isEdit && trimmedName !== '' && trimmedName !== oldName;
          const selectedPreset = iconKey
            ? CATEGORY_ICON_PRESETS.find((p) => p.key === iconKey) || null
            : null;

          const handleSubmit = async (e: React.FormEvent) => {
            e.preventDefault();
            setErrorMsg(null);

            if (!trimmedName) {
              setErrorMsg('Nama kategori (Kolom A) wajib diisi.');
              return;
            }
            if (trimmedName.length > 80) {
              setErrorMsg('Nama kategori maksimal 80 karakter.');
              return;
            }
            if (guide.trim().length > 500) {
              setErrorMsg('Keterangan kategori (Kolom B) maksimal 500 karakter.');
              return;
            }

            const duplicate = existingRules.find((r) => {
              if (isEdit && r.name.toLowerCase() === oldName.toLowerCase()) {
                return false;
              }
              return r.name.trim().toLowerCase() === trimmedName.toLowerCase();
            });
            if (duplicate) {
              setErrorMsg(
                `Kategori "${duplicate.name}" sudah ada di sheet KATEGORI.`,
              );
              return;
            }

            setIsSaving(true);
            try {
              await onSubmit({
                mode: isEdit ? 'update' : 'add',
                rowIndex: state.rule?.rowIndex,
                oldName: isEdit ? oldName : undefined,
                oldGuide: isEdit ? oldGuide : undefined,
                name: trimmedName,
                guide: guide.trim(),
                syncExpenseRows: isNameChanged ? syncExpenseRows : false,
                iconKey,
                iconChanged: iconKey !== initialIconKey,
              });
            } catch (err: unknown) {
              setErrorMsg(
                err instanceof Error
                  ? err.message
                  : 'Gagal menyimpan kategori ke Google Sheets.',
              );
              setIsSaving(false);
            }
          };

          return (
            <motion.div
              key="category-modal-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
              className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 backdrop-blur-xs sm:p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="category-modal-title"
            >
              <motion.div
                key="category-modal-panel"
                initial={{ opacity: 0, y: 20, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 16, scale: 0.985 }}
                transition={SPRING_SHEET}
                className="bg-white border border-slate-200 rounded-t-3xl sm:rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl max-h-[92dvh] flex flex-col"
              >
                <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-2.5 mb-0.5 sm:hidden shrink-0" />

                <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Tag className="w-4 h-4 text-[#1E3A8A] bk-accent-text shrink-0" />
                    <div className="min-w-0">
                      <h2
                        id="category-modal-title"
                        className="text-base font-semibold text-slate-900 truncate"
                      >
                        {isEdit
                          ? 'Edit Kategori & Keterangan'
                          : 'Tambah Kategori Baru'}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        Sheet KATEGORI · Kolom A &amp; Kolom B
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={isSaving}
                    aria-label="Tutup form kategori"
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
                      htmlFor="category-name-input"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Nama Kategori (Kolom A)
                    </label>
                    <div className="flex items-center gap-2.5">
                      <CategoryIconBadge
                        category={trimmedName || 'Kategori'}
                        iconKeyOverride={iconKey}
                        size="md"
                      />
                      <input
                        id="category-name-input"
                        type="text"
                        maxLength={80}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Contoh: Orang Tua dan Keluarga"
                        required
                        autoFocus
                        className="flex-1 min-w-0 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[44px] text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="block text-xs font-semibold text-slate-700">
                        Icon Kategori
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {selectedPreset
                          ? selectedPreset.label
                          : 'Otomatis sesuai nama'}
                      </span>
                    </div>
                    <div className="grid grid-cols-6 sm:grid-cols-8 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setIconKey(null)}
                        aria-pressed={iconKey === null}
                        title="Otomatis sesuai nama kategori"
                        className={`min-h-[42px] px-1 rounded-xl border text-[11px] font-medium flex flex-col items-center justify-center gap-0.5 transition-colors ${
                          iconKey === null
                            ? 'border-[#1E3A8A] ring-2 ring-[#1E3A8A]/20 bg-blue-50/70 text-[#1E3A8A] bk-accent-soft'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Auto</span>
                      </button>

                      {CATEGORY_ICON_PRESETS.map((preset) => {
                        const IconComp = preset.icon;
                        const isSelected = iconKey === preset.key;
                        return (
                          <button
                            key={preset.key}
                            type="button"
                            onClick={() => setIconKey(preset.key)}
                            aria-label={`Pilih ikon ${preset.label}`}
                            aria-pressed={isSelected}
                            title={preset.label}
                            className={`min-h-[42px] rounded-xl border flex items-center justify-center transition-colors ${
                              isSelected
                                ? `${preset.containerClass} border-[#1E3A8A] ring-2 ring-[#1E3A8A]/25`
                                : 'border-slate-200 bg-white hover:bg-slate-50'
                            }`}
                          >
                            <IconComp
                              className={`w-4 h-4 ${
                                isSelected ? preset.iconClass : 'text-slate-600'
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="category-guide-input"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Keterangan / Acuan Gemini AI (Kolom B)
                    </label>
                    <textarea
                      id="category-guide-input"
                      rows={3}
                      maxLength={500}
                      value={guide}
                      onChange={(e) => setGuide(e.target.value)}
                      placeholder="Contoh: Biaya makan, belanja, atau kebutuhan yang dibelikan untuk bapak, ibu, dan keluarga"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none resize-none"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Keterangan ini dibaca oleh Gemini AI untuk menentukan
                      kategori otomatis saat input teks bebas.
                    </p>
                  </div>

                  {isNameChanged && (
                    <label className="flex items-start gap-2.5 px-3.5 py-3 rounded-xl border border-blue-200 bg-blue-50/60 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={syncExpenseRows}
                        onChange={(e) => setSyncExpenseRows(e.target.checked)}
                        className="w-4 h-4 mt-0.5 rounded border-slate-300 text-[#1E3A8A]"
                      />
                      <span className="text-xs text-slate-700 leading-relaxed">
                        Perbarui juga nama kategori pada riwayat pengeluaran
                        yang memakai{' '}
                        <strong className="text-slate-900">{oldName}</strong>{' '}
                        menjadi{' '}
                        <strong className="text-slate-900">{trimmedName}</strong>
                        .
                      </span>
                    </label>
                  )}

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
                            ? 'Simpan Perubahan'
                            : 'Tambah Kategori'}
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
