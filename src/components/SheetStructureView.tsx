import React, { useMemo, useState } from 'react';
import {
  Check,
  ExternalLink,
  History,
  Link2,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Settings,
  Table2,
  X,
} from 'lucide-react';
import { BootstrapPayload, CategoryRule, DataLogEntry } from '../types/finance';
import { CategoryIconBadge } from './CategoryIcon';

type LogFilterKey =
  | 'all'
  | 'tambah'
  | 'edit'
  | 'hapus'
  | 'pulihkan'
  | 'kategori'
  | 'pengaturan';

const LOG_FILTER_TABS: { key: LogFilterKey; label: string }[] = [
  { key: 'all', label: 'Semua' },
  { key: 'tambah', label: 'Tambah' },
  { key: 'edit', label: 'Edit' },
  { key: 'hapus', label: 'Hapus' },
  { key: 'pulihkan', label: 'Pulihkan' },
  { key: 'kategori', label: 'Kategori' },
  { key: 'pengaturan', label: 'Pengaturan' },
];

function isRestorableLogEntry(entry: DataLogEntry): boolean {
  const act = (entry.action || '').trim();
  const prev = (entry.previousData || '').replace(/^'/, '').trim();
  if (
    !prev ||
    prev === '(tidak ada)' ||
    prev === '(data baru)' ||
    prev === '(dihapus)' ||
    prev === '(data terhapus)'
  ) {
    return false;
  }
  const targetLower = (entry.sheetTarget || '').toLowerCase();
  if (act === 'Hapus Transaksi' || act === 'Edit Transaksi' || act === 'Pulihkan Data') {
    return (
      (targetLower.includes('pengeluaran') || targetLower.includes('pemasukan')) &&
      /^Tanggal:\s*.+\|\s*Keterangan:/i.test(prev)
    );
  }
  if (act === 'Edit Kategori') {
    return (
      targetLower.includes('kategori') &&
      (/^Kategori:\s*.+\|\s*Keterangan AI:/i.test(prev) || /^Icon:\s*.+/i.test(prev))
    );
  }
  return false;
}

interface SheetStructureViewProps {
  bootstrap: BootstrapPayload;
  writeStatusLabel: string;
  onOpenWriteSetup: () => void;
  onOpenThemeSettings: () => void;
  onAddCategory: () => void;
  onEditCategory: (rule: CategoryRule) => void;
  onRestoreLog: (entry: DataLogEntry) => Promise<void>;
}

export const SheetStructureView: React.FC<SheetStructureViewProps> = ({
  bootstrap,
  writeStatusLabel,
  onOpenWriteSetup,
  onOpenThemeSettings,
  onAddCategory,
  onEditCategory,
  onRestoreLog,
}) => {
  const { categories, logEntries } = bootstrap;
  const [logFilter, setLogFilter] = useState<LogFilterKey>('all');
  const [showAllLogs, setShowAllLogs] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<DataLogEntry | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const filteredLogs = useMemo(() => {
    if (logFilter === 'all') return logEntries;
    return logEntries.filter((entry) => {
      const a = entry.action.toLowerCase();
      if (logFilter === 'tambah') return a.includes('tambah') && !a.includes('kategori');
      if (logFilter === 'edit') return a.includes('edit') && !a.includes('kategori');
      if (logFilter === 'hapus') return a.includes('hapus');
      if (logFilter === 'pulihkan') return a.includes('pulihkan');
      if (logFilter === 'kategori') return a.includes('kategori');
      if (logFilter === 'pengaturan') {
        return a.includes('sesi') || a.includes('sandi') || entry.sheetTarget.toLowerCase().includes('sistem');
      }
      return true;
    });
  }, [logEntries, logFilter]);

  const visibleLogs = showAllLogs ? filteredLogs : filteredLogs.slice(0, 12);

  const handleConfirmRestore = async () => {
    if (!restoreTarget || isRestoring) return;
    setIsRestoring(true);
    setRestoreError(null);
    try {
      await onRestoreLog(restoreTarget);
      setRestoreTarget(null);
    } catch (err: unknown) {
      setRestoreError(
        err instanceof Error ? err.message : 'Gagal memulihkan data dari log.',
      );
    } finally {
      setIsRestoring(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Spreadsheet & Apps Script Status Card */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 break-words">
              {bootstrap.spreadsheetTitle}
            </h2>
            <p className="text-xs text-slate-500 mt-1 break-all font-mono">
              {bootstrap.spreadsheetId} · {writeStatusLabel}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenThemeSettings}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-200 rounded-xl hover:bg-slate-200 transition-colors whitespace-nowrap"
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span>Pengaturan</span>
            </button>
            <button
              type="button"
              onClick={onOpenWriteSetup}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-[#1E3A8A] bg-blue-50 border border-blue-200 rounded-xl hover:bg-blue-100 transition-colors whitespace-nowrap"
            >
              <Link2 className="w-4 h-4 shrink-0" />
              <span>Pengaturan Apps Script</span>
            </button>
            <a
              href={`https://docs.google.com/spreadsheets/d/${bootstrap.spreadsheetId}/edit`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <span>Buka Spreadsheet</span>
              <ExternalLink className="w-4 h-4 shrink-0" />
            </a>
          </div>
        </div>
      </section>

      {/* Column Mapping Reference */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3 pb-3 mb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Sheet {bootstrap.expenseTabTitle}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Baca &amp; tulis ketat hanya Kolom A–D
              </p>
            </div>
            <Table2 className="w-4 h-4 text-slate-400 shrink-0" />
          </div>
          <div className="divide-y divide-slate-100 text-xs sm:text-sm">
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500">Kolom A</span>
              <span className="font-mono font-medium text-slate-900">
                TANGGAL
              </span>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500">Kolom B</span>
              <span className="font-mono font-medium text-slate-900">
                KETERANGAN
              </span>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500">Kolom C</span>
              <span className="font-mono font-medium text-slate-900">
                KATEGORI
              </span>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500">Kolom D</span>
              <span className="font-mono font-medium text-slate-900">
                PENGELUARAN
              </span>
            </div>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3 pb-3 mb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Sheet {bootstrap.incomeTabTitle}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Baca &amp; tulis ketat hanya Kolom A–C (tanpa kategori)
              </p>
            </div>
            <Table2 className="w-4 h-4 text-slate-400 shrink-0" />
          </div>
          <div className="divide-y divide-slate-100 text-xs sm:text-sm">
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500">Kolom A</span>
              <span className="font-mono font-medium text-slate-900">
                TANGGAL
              </span>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500">Kolom B</span>
              <span className="font-mono font-medium text-slate-900">
                KETERANGAN
              </span>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500">Kolom C</span>
              <span className="font-mono font-medium text-slate-900">
                NOMINAL
              </span>
            </div>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3 pb-3 mb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Sheet {bootstrap.logTabTitle}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Audit otomatis Kolom A–H (terbaru di baris 2)
              </p>
            </div>
            <History className="w-4 h-4 text-slate-400 shrink-0" />
          </div>
          <div className="divide-y divide-slate-100 text-xs sm:text-sm">
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500">Kolom A–D</span>
              <span className="font-mono font-medium text-slate-900 text-right">
                Waktu, Aksi, Sheet, Baris
              </span>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500">Kolom E–F</span>
              <span className="font-mono font-medium text-slate-900 text-right">
                Data Sebelum &amp; Sesudah
              </span>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500">Kolom G–H</span>
              <span className="font-mono font-medium text-slate-900 text-right">
                Ringkasan &amp; Status
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Category Rules from Sheet KATEGORI (Kolom A + Kolom B) */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">
              Daftar Kategori &amp; Acuan Gemini AI ({categories.rules.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              Kolom A dipakai untuk input manual &amp; filter, sedangkan Kolom B
              menjadi acuan Gemini AI saat membaca teks bebas.
            </p>
          </div>
          <button
            type="button"
            onClick={onAddCategory}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-blue-900 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Tambah Kategori</span>
          </button>
        </div>

        {categories.rules.length === 0 ? (
          <div className="border border-dashed border-slate-200 rounded-xl px-4 py-8 text-center space-y-3">
            <p className="text-sm text-slate-500">
              Kolom A dan B pada sheet kategori belum memiliki data.
            </p>
            <button
              type="button"
              onClick={onAddCategory}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-[#1E3A8A] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-xl transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Tambah Kategori Pertama</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {categories.rules.map((rule, idx) => (
              <div
                key={`${rule.rowIndex ?? idx}-${rule.name}`}
                className="py-3.5 space-y-2 sm:grid sm:grid-cols-12 sm:items-center sm:gap-4 sm:space-y-0"
              >
                <div className="sm:col-span-4 flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => onEditCategory(rule)}
                    title={`Ganti icon atau edit ${rule.name}`}
                    aria-label={`Ganti icon kategori ${rule.name}`}
                    className="rounded-xl transition-transform hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] shrink-0"
                  >
                    <CategoryIconBadge category={rule.name} size="md" />
                  </button>
                  <div className="min-w-0 flex items-baseline gap-2">
                    <span className="font-mono text-xs text-slate-400 shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="text-sm font-semibold text-slate-900 break-words">
                      {rule.name}
                    </span>
                  </div>
                </div>
                <div className="sm:col-span-6 text-xs sm:text-sm text-slate-600 leading-relaxed pl-10 sm:pl-0 break-words">
                  {rule.guide || 'Belum ada keterangan acuan di Kolom B.'}
                </div>
                <div className="sm:col-span-2 flex justify-end pl-10 sm:pl-0">
                  <button
                    type="button"
                    onClick={() => onEditCategory(rule)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 hover:bg-blue-50 hover:text-[#1E3A8A] hover:border-blue-200 rounded-xl transition-colors whitespace-nowrap"
                  >
                    <Pencil className="w-3.5 h-3.5 shrink-0" />
                    <span>Edit</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Audit Log Viewer from Sheet LogData */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">
              Riwayat Log Perubahan ({filteredLogs.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              Setiap perubahan data disimpan lengkap di sheet{' '}
              <span className="font-mono font-medium text-slate-700">
                {bootstrap.logTabTitle}
              </span>{' '}
              dengan entri terbaru berada paling atas tepat di bawah baris judul.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Filter jenis log perubahan"
            className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0"
          >
            {LOG_FILTER_TABS.map((tab) => {
              const active = logFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setLogFilter(tab.key);
                    setShowAllLogs(false);
                  }}
                  className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">
            {logEntries.length === 0
              ? 'Belum ada catatan pada sheet LogData. Catatan akan otomatis dibuat saat Anda menambah, mengedit, atau menghapus data dengan kode Apps Script terbaru.'
              : 'Tidak ada catatan log untuk filter yang dipilih.'}
          </div>
        ) : (
          <>
            <div className="divide-y divide-slate-200">
              {visibleLogs.map((entry, idx) => {
                const actionLower = entry.action.toLowerCase();
                const actionColorClass = actionLower.includes('hapus')
                  ? 'text-red-700'
                  : actionLower.includes('tambah')
                    ? 'text-emerald-700'
                    : actionLower.includes('pulihkan')
                      ? 'text-amber-700'
                      : actionLower.includes('edit')
                        ? 'text-[#1E3A8A]'
                        : 'text-slate-800';
                const canRestore = isRestorableLogEntry(entry);

                return (
                  <div
                    key={`${entry.rowIndex}-${entry.timestamp}-${idx}`}
                    className="py-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
                        <span className={`font-semibold ${actionColorClass}`}>
                          {entry.action}
                        </span>
                        {entry.sheetTarget && (
                          <>
                            <span className="text-slate-300" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-mono text-slate-700">
                              {entry.sheetTarget}
                            </span>
                          </>
                        )}
                        {entry.rowTarget && (
                          <>
                            <span className="text-slate-300" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-slate-500">
                              {entry.rowTarget}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                        <span className="font-mono tabular-nums">
                          {entry.timestamp || '-'}
                        </span>
                        {entry.statusSource && (
                          <>
                            <span className="text-slate-300" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-slate-600 font-medium break-words">
                              {entry.statusSource}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {entry.summary && (
                      <p className="text-sm font-medium text-slate-900 break-words">
                        {entry.summary}
                      </p>
                    )}

                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-1 text-xs text-slate-600 flex-1 min-w-0">
                        <div className="break-words">
                          <span className="font-semibold text-slate-500">
                            Sebelum:{' '}
                          </span>
                          <span>{entry.previousData || '(tidak ada)'}</span>
                        </div>
                        <div className="break-words">
                          <span className="font-semibold text-slate-500">
                            Sesudah:{' '}
                          </span>
                          <span>{entry.newData || '(tidak ada)'}</span>
                        </div>
                      </div>

                      {canRestore && (
                        <button
                          type="button"
                          onClick={() => {
                            setRestoreError(null);
                            setRestoreTarget(entry);
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold text-[#1E3A8A] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-xl transition-colors whitespace-nowrap shrink-0 self-start sm:self-end"
                        >
                          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {actionLower.includes('hapus')
                              ? 'Pulihkan Data'
                              : 'Kembalikan Sebelumnya'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {filteredLogs.length > 12 && (
              <div className="pt-3 border-t border-slate-100 flex justify-center">
                <button
                  type="button"
                  onClick={() => setShowAllLogs((prev) => !prev)}
                  className="px-4 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                >
                  {showAllLogs
                    ? 'Tampilkan 12 Log Terbaru'
                    : `Tampilkan Semua (${filteredLogs.length} Log)`}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {restoreTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-[1px] sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="restore-log-title"
        >
          <div className="bg-white border border-slate-200 rounded-t-3xl sm:rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl max-h-[88dvh] flex flex-col">
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-2.5 mb-0.5 sm:hidden shrink-0" />

            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <RotateCcw className="w-5 h-5 text-[#1E3A8A] shrink-0" />
                <h3
                  id="restore-log-title"
                  className="text-base font-semibold text-slate-900 truncate"
                >
                  Konfirmasi Pulihkan Data
                </h3>
              </div>
              <button
                type="button"
                disabled={isRestoring}
                onClick={() => setRestoreTarget(null)}
                aria-label="Tutup dialog pulihkan"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl transition-colors disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 sm:px-6 py-4 sm:py-5 space-y-3.5 overflow-y-auto text-sm">
              <p className="text-slate-600 leading-relaxed">
                {restoreTarget.action === 'Hapus Transaksi'
                  ? 'Data yang sebelumnya dihapus akan ditambahkan kembali ke Google Sheets:'
                  : 'Baris terkait pada Google Sheets akan dikembalikan ke versi sebelum perubahan:'}
              </p>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500">
                  <span className="font-semibold text-slate-800">
                    {restoreTarget.sheetTarget}
                  </span>
                  <span className="font-mono">{restoreTarget.timestamp}</span>
                </div>
                <div className="pt-2 border-t border-slate-200 space-y-1">
                  <div className="font-semibold text-slate-700">
                    Data yang akan dipulihkan:
                  </div>
                  <div className="text-slate-900 font-medium break-words">
                    {restoreTarget.previousData}
                  </div>
                </div>
              </div>

              {restoreError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 break-words"
                >
                  {restoreError}
                </div>
              )}
            </div>

            <div className="px-4 sm:px-6 py-4 pb-safe bg-slate-50 border-t border-slate-200 grid grid-cols-2 sm:flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                disabled={isRestoring}
                onClick={() => setRestoreTarget(null)}
                className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isRestoring}
                onClick={() => void handleConfirmRestore()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-blue-900 rounded-xl transition-colors disabled:opacity-60"
              >
                {isRestoring ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
                <span>{isRestoring ? 'Memulihkan...' : 'Ya, Pulihkan'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

