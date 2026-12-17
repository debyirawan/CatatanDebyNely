import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy, Link2, X } from 'lucide-react';
import {
  APPS_SCRIPT_CODE,
  cleanAppsScriptUrl,
  isValidAppsScriptUrl,
} from '../lib/appsScriptTemplate';
import { EASE_OUT_EXPO, SPRING_SHEET } from '../lib/motionPresets';

interface WriteSetupModalProps {
  isOpen: boolean;
  currentUrl: string;
  errorMessage: string | null;
  onClose: () => void;
  onSaveAppsScriptUrl: (url: string) => void;
}

export const WriteSetupModal: React.FC<WriteSetupModalProps> = ({
  isOpen,
  currentUrl,
  errorMessage,
  onClose,
  onSaveAppsScriptUrl,
}) => {
  const [urlInput, setUrlInput] = useState(currentUrl);
  const [copied, setCopied] = useState(false);
  const [copiedWorker, setCopiedWorker] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setUrlInput(currentUrl);
      setLocalError(null);
    }
  }, [isOpen, currentUrl]);

  const effectiveGasUrl = useMemo(() => {
    const cleaned = cleanAppsScriptUrl(urlInput || currentUrl);
    return isValidAppsScriptUrl(cleaned)
      ? cleaned
      : 'TEMPEL_URL_WEB_APP_APPS_SCRIPT_ANDA';
  }, [urlInput, currentUrl]);

  const workerCode = useMemo(
    () => `const APPS_SCRIPT_URL = '${effectiveGasUrl}';

export default {
  async fetch(request, env, ctx) {
    if (request.method !== 'POST') {
      return new Response('BukuKas Telegram Relay Active', { status: 200 });
    }

    const incomingUrl = new URL(request.url);
    const tgSecret = incomingUrl.searchParams.get('tg_secret');
    if (!tgSecret) {
      return new Response('Missing tg_secret', { status: 403 });
    }

    const bodyText = await request.text();
    const targetBase = (env && env.APPS_SCRIPT_URL) || APPS_SCRIPT_URL;
    const targetUrl = new URL(targetBase);
    targetUrl.searchParams.set('tg_secret', tgSecret);

    ctx.waitUntil(
      fetch(targetUrl.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: bodyText,
        redirect: 'follow',
      }).catch(() => {}),
    );

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  },
};`,
    [effectiveGasUrl],
  );

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_CODE);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setLocalError(
        'Gagal menyalin otomatis. Silakan blok dan salin kode di atas.',
      );
    }
  };

  const handleCopyWorker = async () => {
    try {
      await navigator.clipboard.writeText(workerCode);
      setCopiedWorker(true);
      setTimeout(() => setCopiedWorker(false), 2000);
    } catch {
      setLocalError(
        'Gagal menyalin kode Worker otomatis. Silakan salin manual.',
      );
    }
  };

  const handleSubmitUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = cleanAppsScriptUrl(urlInput);
    if (!isValidAppsScriptUrl(cleaned)) {
      setLocalError(
        'URL harus berupa link Web App Apps Script (diawali https://script.google.com/macros/s/... dan diakhiri /exec).',
      );
      return;
    }
    setLocalError(null);
    onSaveAppsScriptUrl(cleaned);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="write-setup-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 backdrop-blur-xs sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="write-setup-title"
        >
          <motion.div
            key="write-setup-panel"
            initial={{ opacity: 0, y: 20, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.985 }}
            transition={SPRING_SHEET}
            className="bg-white border border-slate-200 rounded-t-3xl sm:rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl max-h-[92dvh] flex flex-col"
          >
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-2.5 mb-0.5 sm:hidden shrink-0" />

            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <Link2 className="w-5 h-5 text-[#1E3A8A] bk-accent-text shrink-0" />
                <h2
                  id="write-setup-title"
                  className="text-base font-semibold text-slate-900 truncate"
                >
                  Setup Koneksi Google Apps Script
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup pengaturan tulis"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 pb-safe overflow-y-auto space-y-5 text-sm">
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-slate-700 leading-relaxed">
                <strong>Sheet &amp; Kolom Dibuat Otomatis:</strong> Cukup pasang
                kode script di Google Spreadsheet kosong Anda. Saat pertama kali
                dijalankan atau dihubungkan dengan ID Spreadsheet baru, sistem
                otomatis membuat sheet{' '}
                <code className="font-mono font-semibold">KATEGORI</code>,{' '}
                <code className="font-mono font-semibold">input PENGELUARAN</code>
                ,{' '}
                <code className="font-mono font-semibold">input PEMASUKAN</code>
                , dan{' '}
                <code className="font-mono font-semibold">LogData</code> beserta
                seluruh kolomnya.
              </div>

              <p className="text-slate-600 leading-relaxed">
                Tambahkan properti berikut di{' '}
                <strong>Project Settings &rarr; Script Properties</strong> di
                Apps Script: <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">GEMINI_API_KEY</code>{' '}
                (untuk AI Gemini), opsional{' '}
                <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">GROQ_API_KEY</code>{' '}
                (cadangan AI gratis tanpa kartu kredit dari{' '}
                <span className="font-mono text-xs">console.groq.com</span>),
                opsional{' '}
                <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">ACCESS_PASSWORD</code>{' '}
                (sandi masuk), dan opsional{' '}
                <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">TARGET_SPREADSHEET_ID</code>{' '}
                (jika script standalone atau ingin menunjuk Spreadsheet lain).
              </p>

              <div className="space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 leading-relaxed">
                    1. Spreadsheet &rarr; Ekstensi &rarr; Apps Script &rarr;
                    jalankan <code className="font-mono">izinkanAksesAI</code>{' '}
                    (Run 1x) &rarr; Deploy Web App (Anyone; saat pembaruan pilih{' '}
                    <em>Manage deployments &rarr; Edit &rarr; New version</em>):
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    {copied ? (
                      <Check className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                    <span>
                      {copied ? 'Kode Tersalin' : 'Salin Kode Script'}
                    </span>
                  </button>
                </div>
                <pre className="bg-slate-900 text-slate-100 rounded-xl p-3.5 text-[11px] font-mono overflow-x-auto leading-relaxed max-h-[220px]">
                  {APPS_SCRIPT_CODE}
                </pre>
              </div>

              <form onSubmit={handleSubmitUrl} className="space-y-3">
                <label
                  htmlFor="apps-script-url"
                  className="block text-xs font-semibold text-slate-800"
                >
                  2. Tempel URL Web App (/exec) di sini:
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    id="apps-script-url"
                    type="url"
                    value={urlInput}
                    onChange={(e) => {
                      setUrlInput(e.target.value);
                      setLocalError(null);
                    }}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 min-h-[44px] text-base sm:text-sm font-mono text-slate-900 focus:border-[#1E3A8A] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-[#1E3A8A] bk-accent-btn rounded-xl hover:bg-blue-900 transition-colors whitespace-nowrap shrink-0"
                  >
                    Simpan URL
                  </button>
                </div>
              </form>

              {(localError || errorMessage) && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
                >
                  {localError || errorMessage}
                </div>
              )}

              <details className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3 text-xs text-slate-700">
                <summary className="cursor-pointer font-semibold text-slate-800 select-none">
                  Integrasi Bot Telegram dengan Pratinjau (Opsional)
                </summary>
                <div className="mt-3 space-y-3 leading-relaxed text-slate-600">
                  <p>
                    Pastikan di{' '}
                    <strong>Apps Script &rarr; Script Properties</strong>{' '}
                    sudah terisi{' '}
                    <code className="font-mono">TELEGRAM_BOT_TOKEN</code> (dari{' '}
                    <strong>@BotFather</strong>) dan{' '}
                    <code className="font-mono">TELEGRAM_ALLOWED_CHAT_ID</code>.
                  </p>

                  <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800">
                        Mode Tanpa Jeda (Gratis via Cloudflare Workers)
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyWorker()}
                        className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 min-h-[36px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        {copiedWorker ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {copiedWorker ? 'Worker Tersalin' : 'Salin Kode Worker'}
                        </span>
                      </button>
                    </div>
                    <ol className="list-decimal list-inside space-y-1">
                      <li>
                        Buka <strong>dash.cloudflare.com</strong> (akun gratis){' '}
                        &rarr;{' '}
                        <strong>
                          Workers &amp; Pages &rarr; Create &rarr; Hello World
                        </strong>{' '}
                        &rarr; <strong>Deploy</strong> &rarr;{' '}
                        <strong>Edit code</strong>.
                      </li>
                      <li>
                        Hapus kode bawaan, tempel kode Worker di bawah, pastikan{' '}
                        <code className="font-mono">APPS_SCRIPT_URL</code> berisi
                        link <code className="font-mono">/exec</code> Anda, lalu
                        klik <strong>Deploy</strong>.
                      </li>
                      <li>
                        Salin URL Worker (
                        <code className="font-mono">https://...workers.dev</code>
                        ), masukkan ke Script Properties Apps Script sebagai{' '}
                        <code className="font-mono">
                          TELEGRAM_WEBHOOK_PROXY_URL
                        </code>
                        .
                      </li>
                      <li>
                        Di Apps Script, jalankan fungsi{' '}
                        <code className="font-mono">
                          aktifkanWebhookTelegram
                        </code>{' '}
                        (Run 1x).
                      </li>
                    </ol>
                    <pre className="bg-slate-900 text-slate-100 rounded-lg p-3 text-[11px] font-mono overflow-x-auto leading-relaxed max-h-[170px]">
                      {workerCode}
                    </pre>
                  </div>

                  <p className="text-[11px] text-slate-500">
                    Alternatif tanpa akun Cloudflare: jalankan{' '}
                    <code className="font-mono">aktifkanPollingTelegram</code>{' '}
                    di Apps Script (pemeriksaan otomatis tiap ±1 menit).
                  </p>
                </div>
              </details>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
