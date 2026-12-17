import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  animate,
  AnimatePresence,
  motion,
  useDragControls,
  useMotionValue,
} from 'motion/react';
import {
  AlertTriangle,
  Camera,
  Check,
  Copy,
  Loader2,
  Mic,
  Pencil,
  Plus,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  AiInputRule,
  CategoryCatalog,
  CategoryRule,
  DraftTransaction,
  ParsedAITransaction,
  TransactionType,
} from '../types/finance';
import { formatDisplayDate, formatIDR, getTodayISO } from '../lib/formatters';
import { EASE_OUT_EXPO, SPRING_SHEET } from '../lib/motionPresets';
import {
  clearLastUsedAiApi,
  getLastUsedAiApi,
  parseAudioTransactionsWithAI,
  parseReceiptImageWithAI,
  parseTransactionsWithAI,
  prepareReceiptImagePayload,
  warmAiBackend,
} from '../lib/aiParser';
import { CategoryIconBadge } from './CategoryIcon';

export interface CategoryLearnUpdate {
  categoryName: string;
  keywords: string[];
}

interface TransactionDrawerProps {
  isOpen: boolean;
  defaultType: TransactionType;
  categories: CategoryCatalog;
  aiRules?: AiInputRule[];
  appsScriptUrl?: string;
  isSaving: boolean;
  onClose: () => void;
  onSaveBatch: (
    drafts: DraftTransaction[],
    categoryUpdates?: CategoryLearnUpdate[],
  ) => Promise<void>;
}

const GUIDE_STOPWORDS = new Set([
  'dan',
  'atau',
  'untuk',
  'buat',
  'yang',
  'dari',
  'ke',
  'di',
  'pada',
  'dengan',
  'dll',
  'dsb',
  'seperti',
  'lainnya',
  'umum',
]);

function buildInteractiveAiReason(
  item: ParsedAITransaction,
  originalText: string,
  rules: CategoryRule[],
): string {
  const cleanedServerNote = (item.note || '')
    .replace(/^ai\s*:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (
    cleanedServerNote &&
    !/^kategori kolom a dipilih gemini ai$/i.test(cleanedServerNote) &&
    !/^pemasukan terdeteksi gemini ai$/i.test(cleanedServerNote)
  ) {
    return cleanedServerNote;
  }

  const desc = (item.description || '').trim();
  const contextText = `${desc} ${originalText}`.trim();
  const contextLower = contextText.toLowerCase();

  if (item.type === 'pemasukan') {
    return desc
      ? `Saya catat sebagai Pemasukan karena tercatat "${desc}".`
      : 'Saya catat sebagai Pemasukan berdasarkan catatan Anda.';
  }

  const targetCat = (item.category || '').trim();
  const matchedRule = rules.find(
    (r) => r.name.trim().toLowerCase() === targetCat.toLowerCase(),
  );
  const guideRaw = (matchedRule?.guide || '').trim();

  if (guideRaw) {
    const rawPhrases = guideRaw
      .split(/[,;/|\n•]+/)
      .map((s) => s.replace(/^[\s\-–—.:()]+|[\s\-–—.:()]+$/g, '').trim())
      .filter((s) => s.length >= 2);

    const uniquePhrases = Array.from(new Set(rawPhrases)).sort(
      (a, b) => b.length - a.length,
    );

    const directPhraseMatch = uniquePhrases.find((phrase) =>
      contextLower.includes(phrase.toLowerCase()),
    );
    if (directPhraseMatch) {
      return `Saya masukkan ke kategori ${targetCat} karena ada "${directPhraseMatch}" di keterangan kategori.`;
    }

    const tokenCandidates = guideRaw
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !GUIDE_STOPWORDS.has(w));
    const matchedWord = tokenCandidates.find((w) => contextLower.includes(w));
    if (matchedWord) {
      return `Saya masukkan ke kategori ${targetCat} karena kata "${matchedWord}" cocok dengan keterangan kategori.`;
    }

    const shortGuide =
      guideRaw.length > 64 ? `${guideRaw.slice(0, 61).trim()}...` : guideRaw;
    return `Saya masukkan ke kategori ${targetCat} karena "${desc || originalText}" sesuai dengan keterangan kategori (${shortGuide}).`;
  }

  if (targetCat) {
    return desc
      ? `Saya masukkan ke kategori ${targetCat} karena "${desc}" paling cocok dengan kategori ini.`
      : `Saya masukkan ke kategori ${targetCat} sesuai konteks catatan Anda.`;
  }

  return 'Saya pilihkan kategori yang paling sesuai dengan catatan Anda.';
}

const CORRECTION_FILLER_WORDS = new Set([
  'buat',
  'untuk',
  'ke',
  'dari',
  'di',
  'pada',
  'sama',
  'dengan',
  'dan',
  'atau',
  'yang',
  'yg',
  'beli',
  'jajan',
  'makan',
  'minum',
  'bayar',
  'kasih',
  'transfer',
  'tf',
  'kirim',
  'isi',
  'nya',
  'hari',
  'ini',
  'kemarin',
  'tadi',
  'barusan',
  'nominal',
  'rp',
  'idr',
  'rb',
  'ribu',
  'jt',
  'juta',
]);

function guideAlreadyContainsKeyword(guide: string, keyword: string): boolean {
  const cleanGuide = guide.trim();
  const cleanKw = keyword.trim().toLowerCase();
  if (!cleanGuide || !cleanKw) return false;
  const parts = cleanGuide
    .split(/[,;/|\n•]+/)
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (parts.includes(cleanKw)) return true;
  const escaped = cleanKw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(
    cleanGuide,
  );
}

function suggestCategoryKeywordFromCorrection(
  row: DraftTransaction,
  rules: CategoryRule[],
): string {
  if (row.type !== 'pengeluaran') return '';
  const origCat = (row.aiOriginalCategory || '').trim();
  const nextCat = row.category.trim();
  if (!origCat || !nextCat || origCat.toLowerCase() === nextCat.toLowerCase()) {
    return '';
  }

  const rawText = (row.description || row.aiSourceText || '')
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:rb|ribu|k|jt|juta|rupiah|rp)?\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!rawText) return '';

  const targetRule = rules.find(
    (r) => r.name.trim().toLowerCase() === nextCat.toLowerCase(),
  );
  const targetGuide = targetRule?.guide || '';

  // 1. Prioritaskan deteksi nama/sapaan penerima (mis. "bak ida", "cak heri", "bapak wawan", "bu siti")
  const honorificMatch = rawText.match(
    /(?:^|\s)((?:bapak|pak|pakde|pakdhe|ibu|bu|bude|budhe|mbak|bak|mas|abang|bang|cak|ning|kang|neng|teteh|teh|om|tante|kak|adek|adik|dek|mbah|eyang|koh|cik|ustadz|ustad|haji|hj)\s+[a-z][a-z'.-]{1,24}(?:\s+[a-z][a-z'.-]{1,24})?)/i,
  );
  if (honorificMatch && honorificMatch[1]) {
    const candidatePerson = honorificMatch[1].trim();
    if (!guideAlreadyContainsKeyword(targetGuide, candidatePerson)) {
      return candidatePerson;
    }
    return '';
  }

  // 2. Saring kata dari kategori asal AI + kata pengisi agar kata umum tidak ikut terbawa
  const origRule = rules.find(
    (r) => r.name.trim().toLowerCase() === origCat.toLowerCase(),
  );
  const origTokens = new Set<string>(
    `${origRule?.name || ''} ${origRule?.guide || ''}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 2),
  );

  const rawWords = rawText
    .split(/\s+/)
    .map((w) => w.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, ''))
    .filter(Boolean);

  const distinctiveWords = rawWords.filter((w) => {
    const lw = w.toLowerCase();
    return (
      lw.length >= 2 &&
      !CORRECTION_FILLER_WORDS.has(lw) &&
      !origTokens.has(lw)
    );
  });

  const candidatePhrase = (
    distinctiveWords.length > 0 ? distinctiveWords : rawWords
  )
    .slice(0, 3)
    .join(' ')
    .trim();

  if (!candidatePhrase || guideAlreadyContainsKeyword(targetGuide, candidatePhrase)) {
    return '';
  }
  return candidatePhrase;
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
  aiRules,
  appsScriptUrl,
  isSaving,
  onClose,
  onSaveBatch,
}) => {
  const [drafts, setDrafts] = useState<DraftTransaction[]>([]);
  const [aiInput, setAiInput] = useState('');
  const [isAiInputFocused, setIsAiInputFocused] = useState(false);
  const [lastSentAiText, setLastSentAiText] = useState('');
  const [isParsingAI, setIsParsingAI] = useState(false);
  const [aiElapsedSec, setAiElapsedSec] = useState(0);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'save' | 'cancel' | null>(
    null,
  );
  const [learnItems, setLearnItems] = useState<
    Array<{
      tempId: string;
      categoryName: string;
      originalCategory: string;
      keyword: string;
      enabled: boolean;
    }>
  >([]);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [voiceMode, setVoiceMode] = useState<'speech' | 'recorder' | null>(null);
  const [voiceElapsedSec, setVoiceElapsedSec] = useState(0);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const aiTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const receiptFileInputRef = useRef<HTMLInputElement | null>(null);
  const panelRef = useRef<HTMLFormElement | null>(null);
  const speechRecRef = useRef<{ stop: () => void; abort: () => void } | null>(
    null,
  );
  const speechTranscriptRef = useRef<string>('');
  const speechCancelOnStopRef = useRef<boolean>(false);
  const speechApiBlockedRef = useRef<boolean>(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioCancelOnStopRef = useRef<boolean>(false);

  const dragControls = useDragControls();
  const dragY = useMotionValue(0);

  const cleanupVoiceSession = (cancelSubmit = true) => {
    if (speechRecRef.current) {
      speechCancelOnStopRef.current = cancelSubmit;
      try {
        speechRecRef.current.abort();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    if (mediaRecorderRef.current) {
      audioCancelOnStopRef.current = cancelSubmit;
      try {
        if (mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {
        // ignore
      }
      mediaRecorderRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      mediaStreamRef.current = null;
    }
    audioChunksRef.current = [];
    speechTranscriptRef.current = '';
    setIsRecordingVoice(false);
    setVoiceMode(null);
    setVoiceElapsedSec(0);
  };

  useEffect(() => {
    dragY.set(0);
    if (isOpen) {
      setDrafts([createDraftRow(defaultType, categories)]);
      setAiInput('');
      setIsAiInputFocused(false);
      setLastSentAiText('');
      setAiNotice(null);
      setAiError(null);
      setFormError(null);
      setConfirmAction(null);
      setReceiptPreviewUrl(null);
      cleanupVoiceSession(true);
      clearLastUsedAiApi();
      warmAiBackend(appsScriptUrl);
    } else {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      cleanupVoiceSession(true);
      setIsParsingAI(false);
      setAiElapsedSec(0);
      setIsAiInputFocused(false);
      setLastSentAiText('');
      setReceiptPreviewUrl(null);
      clearLastUsedAiApi();
      setConfirmAction(null);
      setLearnItems([]);
    }
  }, [isOpen, defaultType, categories, appsScriptUrl, dragY]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      if (speechRecRef.current) {
        try {
          speechRecRef.current.abort();
        } catch {
          // ignore
        }
      }
      if (mediaStreamRef.current) {
        for (const track of mediaStreamRef.current.getTracks()) {
          try {
            track.stop();
          } catch {
            // ignore
          }
        }
      }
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
    if (!isRecordingVoice) {
      setVoiceElapsedSec(0);
      return;
    }
    setVoiceElapsedSec(0);
    const intervalId = window.setInterval(() => {
      setVoiceElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [isRecordingVoice]);

  useEffect(() => {
    const el = aiTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 84)}px`;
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
          (patch.type !== undefined && patch.type !== row.type) ||
          (patch.category !== undefined && patch.category !== row.category)
        ) {
          next.aiNote = undefined;
        }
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
    setAiNotice(
      'Analisis dihentikan. Ketuk Edit teks terakhir untuk memperbaiki atau kirim ulang.',
    );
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

    const nextLearn: Array<{
      tempId: string;
      categoryName: string;
      originalCategory: string;
      keyword: string;
      enabled: boolean;
    }> = [];
    for (const row of drafts) {
      const suggested = suggestCategoryKeywordFromCorrection(
        row,
        categories.rules,
      );
      if (suggested && row.aiOriginalCategory) {
        nextLearn.push({
          tempId: row.tempId,
          categoryName: row.category.trim(),
          originalCategory: row.aiOriginalCategory,
          keyword: suggested,
          enabled: true,
        });
      }
    }
    setLearnItems(nextLearn);
    setConfirmAction('save');
    return null;
  };

  const nonEmptyDrafts = drafts.filter((d) => !isRowEmpty(d));
  const hasUnsavedInput =
    nonEmptyDrafts.length > 0 || Boolean(aiInput.trim()) || drafts.length > 1;

  const handleRequestDismiss = () => {
    if (isSaving) return;
    if (hasUnsavedInput) {
      setConfirmAction('cancel');
    } else {
      onClose();
    }
  };

  const appendAiDrafts = (
    parsed: ParsedAITransaction[],
    sourceText: string,
  ) => {
    const fallbackModel = getLastUsedAiApi();
    const newDrafts: DraftTransaction[] = parsed.map((item, idx) => ({
      tempId: `ai-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      type: item.type,
      date: item.date,
      category: item.type === 'pengeluaran' ? item.category : '',
      amount: String(item.amount),
      description: item.description,
      aiNote: buildInteractiveAiReason(item, sourceText, categories.rules),
      aiModel: item.aiModel || fallbackModel || undefined,
      aiOriginalCategory:
        item.type === 'pengeluaran' ? item.category : undefined,
      aiSourceText: sourceText,
    }));

    setDrafts((prev) => {
      const hasOnlyEmptyStarter = prev.length === 1 && isRowEmpty(prev[0]);
      return hasOnlyEmptyStarter ? newDrafts : [...prev, ...newDrafts];
    });
  };

  const handleParseWithAI = async (overrideText?: string) => {
    if (isParsingAI || isSaving) return;
    const rawSource = overrideText !== undefined ? overrideText : aiInput;
    const trimmed = rawSource.trim();
    if (!trimmed) {
      setAiError('Ketik catatan transaksi terlebih dahulu sebelum menekan Enter.');
      return;
    }

    const commandNormalized = trimmed.replace(/[.!?\s]+$/g, '').toLowerCase();
    if (commandNormalized === 'batal' || commandNormalized === 'batalkan') {
      setAiInput('');
      setAiNotice(null);
      setAiError(null);
      aiTextareaRef.current?.blur();
      handleRequestDismiss();
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLastSentAiText(trimmed);
    setAiInput('');
    setIsAiInputFocused(false);
    aiTextareaRef.current?.blur();
    setIsParsingAI(true);
    setAiNotice(null);
    setAiError(null);
    setFormError(null);

    try {
      const parsed = await parseTransactionsWithAI({
        text: trimmed,
        categoryRules: categories.rules,
        aiRules,
        referenceDate: getTodayISO(),
        appsScriptUrl,
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;
      appendAiDrafts(parsed, trimmed);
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

  const handleProcessReceiptFile = async (file: File) => {
    if (isParsingAI || isSaving) return;
    if (!file || (!file.type.startsWith('image/') && !/\.(jpg|jpeg|png|webp|heic|heif)$/i.test(file.name))) {
      setAiError('Pilih berkas gambar/foto struk yang valid (JPG, PNG, WebP).');
      return;
    }

    cleanupVoiceSession(true);
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const captionNote = aiInput.trim();
    setIsParsingAI(true);
    setAiNotice(null);
    setAiError(null);
    setFormError(null);

    try {
      const prepared = await prepareReceiptImagePayload(file);
      if (controller.signal.aborted) return;
      setReceiptPreviewUrl(prepared.previewDataUrl);

      const res = await parseReceiptImageWithAI({
        imageBase64: prepared.base64,
        imageMimeType: prepared.mimeType,
        caption: captionNote,
        categoryRules: categories.rules,
        aiRules,
        referenceDate: getTodayISO(),
        appsScriptUrl,
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;
      const summarySource = res.transcript || captionNote || 'Foto Struk';
      if (res.transcript) {
        setLastSentAiText(res.transcript);
        setAiNotice(`Struk terbaca: ${res.transcript}`);
      } else {
        setAiNotice(
          `Berhasil mengekstrak ${res.transactions.length} transaksi dari foto struk.`,
        );
      }
      if (captionNote) {
        setAiInput('');
      }
      appendAiDrafts(res.transactions, summarySource);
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
          : 'Gagal membaca foto struk dengan AI.',
      );
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setIsParsingAI(false);
        setReceiptPreviewUrl(null);
      }
    }
  };

  const handleProcessAudioBlob = async (blob: Blob, mimeType: string) => {
    if (!blob || blob.size < 256) {
      setAiError('Rekaman suara terlalu singkat atau tidak terdengar.');
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const captionNote = aiInput.trim();
    setIsParsingAI(true);
    setAiNotice(null);
    setAiError(null);
    setFormError(null);

    try {
      const base64Audio = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || '');
          resolve(dataUrl.split(',')[1] || '');
        };
        reader.onerror = () => reject(new Error('Gagal membaca rekaman audio.'));
        reader.readAsDataURL(blob);
      });

      if (controller.signal.aborted) return;

      const res = await parseAudioTransactionsWithAI({
        audioBase64: base64Audio,
        audioMimeType: mimeType || blob.type || 'audio/webm',
        caption: captionNote,
        categoryRules: categories.rules,
        aiRules,
        referenceDate: getTodayISO(),
        appsScriptUrl,
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;
      const sourceText = res.transcript || captionNote || 'Input Suara';
      if (res.transcript) {
        setLastSentAiText(res.transcript);
        setAiNotice(`Suara terdengar: "${res.transcript}"`);
      }
      setAiInput('');
      appendAiDrafts(res.transactions, sourceText);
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
          : 'Gagal memproses input suara melalui AI.',
      );
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setIsParsingAI(false);
      }
    }
  };

  const startMediaRecorderVoice = async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setAiError(
        'Browser atau perangkat ini belum mendukung perekaman suara mikrofon.',
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ];
      let chosenMime = '';
      for (const mt of preferredTypes) {
        if (
          typeof MediaRecorder.isTypeSupported === 'function' &&
          MediaRecorder.isTypeSupported(mt)
        ) {
          chosenMime = mt;
          break;
        }
      }

      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      audioCancelOnStopRef.current = false;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const shouldCancel = audioCancelOnStopRef.current;
        const mime = recorder.mimeType || chosenMime || 'audio/webm';
        const chunks = [...audioChunksRef.current];
        audioChunksRef.current = [];
        if (mediaStreamRef.current) {
          for (const track of mediaStreamRef.current.getTracks()) {
            try {
              track.stop();
            } catch {
              // ignore
            }
          }
          mediaStreamRef.current = null;
        }
        mediaRecorderRef.current = null;
        setIsRecordingVoice(false);
        setVoiceMode(null);

        if (!shouldCancel && chunks.length > 0) {
          const blob = new Blob(chunks, { type: mime });
          void handleProcessAudioBlob(blob, mime);
        }
      };

      recorder.start(250);
      setVoiceMode('recorder');
      setIsRecordingVoice(true);
      setAiError(null);
      setAiNotice(null);
    } catch (err: unknown) {
      cleanupVoiceSession(true);
      const msg = err instanceof Error ? err.message : '';
      if (/denied|notallowed|permission/i.test(msg)) {
        setAiError(
          'Izin mikrofon ditolak. Aktifkan izin mikrofon di pengaturan browser/HP lalu coba lagi.',
        );
      } else {
        setAiError(
          msg || 'Tidak dapat mengakses mikrofon pada perangkat ini.',
        );
      }
    }
  };

  const handleToggleVoiceInput = () => {
    if (isParsingAI || isSaving) return;

    if (isRecordingVoice) {
      if (voiceMode === 'speech' && speechRecRef.current) {
        speechCancelOnStopRef.current = false;
        try {
          speechRecRef.current.stop();
        } catch {
          cleanupVoiceSession(true);
        }
        return;
      }
      if (voiceMode === 'recorder' && mediaRecorderRef.current) {
        audioCancelOnStopRef.current = false;
        try {
          if (mediaRecorderRef.current.state !== 'inactive') {
            mediaRecorderRef.current.stop();
          }
        } catch {
          cleanupVoiceSession(true);
        }
        return;
      }
      cleanupVoiceSession(true);
      return;
    }

    setAiError(null);
    setAiNotice(null);

    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: ((e: {
          results: ArrayLike<{
            isFinal: boolean;
            0: { transcript: string };
          }>;
        }) => void) | null;
        onerror: ((e: { error?: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
        abort: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: ((e: {
          results: ArrayLike<{
            isFinal: boolean;
            0: { transcript: string };
          }>;
        }) => void) | null;
        onerror: ((e: { error?: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
        abort: () => void;
      };
    };

    const SpeechRecCtor =
      !speechApiBlockedRef.current
        ? win.SpeechRecognition || win.webkitSpeechRecognition
        : undefined;

    if (!SpeechRecCtor) {
      void startMediaRecorderVoice();
      return;
    }

    try {
      const rec = new SpeechRecCtor();
      rec.lang = 'id-ID';
      rec.interimResults = true;
      rec.continuous = true;
      const basePrefix = aiInput.trim();
      speechTranscriptRef.current = '';
      speechCancelOnStopRef.current = false;

      rec.onresult = (event) => {
        let fullSpoken = '';
        for (let i = 0; i < event.results.length; i++) {
          const segment = event.results[i]?.[0]?.transcript || '';
          fullSpoken += (fullSpoken && segment ? ' ' : '') + segment.trim();
        }
        const combined = [basePrefix, fullSpoken.trim()]
          .filter(Boolean)
          .join(' ')
          .trim();
        speechTranscriptRef.current = combined;
        setAiInput(combined);
      };

      rec.onerror = (event) => {
        const errCode = String(event?.error || '').toLowerCase();
        if (errCode === 'aborted') return;
        speechRecRef.current = null;
        setIsRecordingVoice(false);
        setVoiceMode(null);

        if (
          errCode === 'service-not-allowed' ||
          errCode === 'network' ||
          errCode === 'audio-capture' ||
          errCode === 'language-not-supported'
        ) {
          speechApiBlockedRef.current = true;
          void startMediaRecorderVoice();
          return;
        }
        if (errCode === 'not-allowed') {
          setAiError(
            'Izin mikrofon ditolak. Aktifkan izin mikrofon di browser lalu coba lagi.',
          );
          return;
        }
        if (errCode === 'no-speech') {
          setAiNotice('Suara belum terdeteksi. Ketuk ikon mikrofon untuk mengulangi.');
          return;
        }
        setAiError(`Gagal menangkap suara (${errCode || 'error'}).`);
      };

      rec.onend = () => {
        const wasCancelled = speechCancelOnStopRef.current;
        const finalSpoken = speechTranscriptRef.current.trim();
        speechRecRef.current = null;
        setIsRecordingVoice(false);
        setVoiceMode(null);
        if (!wasCancelled && finalSpoken) {
          void handleParseWithAI(finalSpoken);
        }
      };

      speechRecRef.current = rec;
      rec.start();
      setVoiceMode('speech');
      setIsRecordingVoice(true);
    } catch {
      speechApiBlockedRef.current = true;
      void startMediaRecorderVoice();
    }
  };

  const handleRequestSaveConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    validateAndOpenSaveConfirm();
  };

  const handleConfirmSave = async () => {
    const groupedMap = new Map<string, Set<string>>();
    for (const item of learnItems) {
      const kw = item.keyword.trim();
      if (!item.enabled || !kw) continue;
      const set = groupedMap.get(item.categoryName) || new Set<string>();
      set.add(kw);
      groupedMap.set(item.categoryName, set);
    }
    const categoryUpdates: CategoryLearnUpdate[] = Array.from(
      groupedMap.entries(),
    ).map(([categoryName, set]) => ({
      categoryName,
      keywords: Array.from(set),
    }));

    setConfirmAction(null);
    setLearnItems([]);
    try {
      await onSaveBatch(
        drafts,
        categoryUpdates.length > 0 ? categoryUpdates : undefined,
      );
    } catch (err: unknown) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan data ke Google Sheets.',
      );
    }
  };

  const handleConfirmCancel = () => {
    setConfirmAction(null);
    onClose();
  };

  const isDesktop =
    typeof window !== 'undefined' && window.innerWidth >= 640;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="transaction-drawer-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
          className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-slate-900/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="drawer-title"
        >
          <motion.form
            ref={panelRef}
            key="transaction-drawer-panel"
            initial={
              isDesktop ? { opacity: 0, x: 32 } : { opacity: 0, y: 28 }
            }
            animate={{ opacity: 1, x: 0, y: 0 }}
            exit={
              isDesktop ? { opacity: 0, x: 24 } : { opacity: 0, y: '100%' }
            }
            transition={SPRING_SHEET}
            drag={confirmAction ? false : 'y'}
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0 }}
            dragElastic={{ top: 0, bottom: 0.15 }}
            dragMomentum={false}
            style={{ y: dragY }}
            onDragEnd={(_event, info) => {
              const panelHeight = panelRef.current?.offsetHeight || 480;
              const threshold = panelHeight * 0.6;
              const currentOffset = Math.max(dragY.get(), info.offset.y);
              if (currentOffset >= threshold) {
                if (hasUnsavedInput) {
                  void animate(dragY, 0, SPRING_SHEET);
                  setConfirmAction('cancel');
                } else {
                  onClose();
                }
              } else {
                void animate(dragY, 0, SPRING_SHEET);
              }
            }}
            onSubmit={handleRequestSaveConfirm}
            className="bg-white w-full sm:max-w-[440px] h-[70dvh] sm:h-full sm:pt-safe rounded-t-3xl sm:rounded-none flex flex-col border-t sm:border-t-0 sm:border-l border-slate-200 shadow-2xl overflow-hidden"
          >
            {/* Interactive Drag Handle + Top Header (Swipe down >= 60% to dismiss) */}
            <div
              onPointerDown={(e) => {
                if (!isSaving && !confirmAction) {
                  dragControls.start(e);
                }
              }}
              className="touch-none select-none cursor-grab active:cursor-grabbing shrink-0 bg-white border-b border-slate-200"
            >
              <div className="w-9 h-1 bg-slate-300 rounded-full mx-auto mt-2 mb-1" />
              <div className="px-3.5 sm:px-4 pb-2.5 pt-0.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2
                    id="drawer-title"
                    className="text-sm sm:text-base font-semibold text-slate-900 truncate"
                  >
                    Catat Transaksi Baru
                  </h2>
                  <p className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                    {batchSummary.expenseCount} Keluar ·{' '}
                    {batchSummary.incomeCount} Masuk ·{' '}
                    {formatIDR(
                      batchSummary.expenseTotal + batchSummary.incomeTotal,
                    )}
                  </p>
                </div>
                <span className="text-[10px] text-slate-400 font-medium shrink-0">
                  Geser turun 60% untuk tutup
                </span>
              </div>
            </div>

            {/* Compact Middle Scrollable Draft Rows (~70% scale) */}
            <div className="flex-1 overflow-y-auto px-3.5 sm:px-4 py-2.5 space-y-2.5">
              <section className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-xs font-semibold text-slate-900">
                      Baris Siap Simpan ({drafts.length})
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Ketuk + untuk input masal
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddRow}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 min-h-[34px] text-[11px] font-semibold text-[#1E3A8A] bk-accent-soft bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Baris</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {drafts.map((row, idx) => {
                    const categoryOptions = getCategoryOptions(row.category);
                    const isExpense = row.type === 'pengeluaran';
                    const numericAmount = Number(row.amount);

                    return (
                      <div
                        key={row.tempId}
                        className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-mono text-[11px] font-semibold text-slate-500 shrink-0">
                              #{idx + 1}
                            </span>
                            <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg">
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateRow(row.tempId, {
                                    type: 'pengeluaran',
                                  })
                                }
                                className={`px-2 py-1 min-h-[28px] text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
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
                                className={`px-2 py-1 min-h-[28px] text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                                  !isExpense
                                    ? 'bg-white text-emerald-700 shadow-xs'
                                    : 'text-slate-600'
                                }`}
                              >
                                Pemasukan
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleDuplicateRow(row)}
                              title="Duplikat baris ini"
                              aria-label="Duplikat baris"
                              className="min-h-[30px] min-w-[30px] flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveRow(row.tempId)}
                              title="Hapus baris ini"
                              aria-label="Hapus baris"
                              className="min-h-[30px] min-w-[30px] flex items-center justify-center text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {row.aiNote && (
                          <div className="flex items-start gap-1.5 rounded-lg border border-blue-100 bg-blue-50/70 px-2.5 py-1.5 text-[11px] text-[#1E3A8A] bk-accent-soft leading-snug">
                            <Sparkles className="w-3 h-3 mt-0.5 shrink-0" />
                            <span>
                              <strong className="font-semibold">AI:</strong>{' '}
                              {row.aiNote}
                            </span>
                          </div>
                        )}

                        <div className="grid grid-cols-2 sm:grid-cols-12 gap-2">
                          <div className="col-span-1 sm:col-span-6">
                            <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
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
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 min-h-[34px] text-xs font-mono text-slate-900 focus:border-[#1E3A8A] focus:outline-none"
                            />
                          </div>

                          <div className="col-span-1 sm:col-span-6">
                            <div className="flex items-center justify-between mb-0.5 gap-1">
                              <label className="block text-[11px] font-medium text-slate-600 truncate">
                                Nominal ({isExpense ? 'Kolom D' : 'Kolom C'})
                              </label>
                              <span className="text-[10px] font-mono tabular-nums text-slate-500 shrink-0">
                                {Number.isFinite(numericAmount) &&
                                numericAmount > 0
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
                              placeholder="15000"
                              required
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 min-h-[34px] text-xs font-mono tabular-nums text-slate-900 focus:border-[#1E3A8A] focus:outline-none"
                            />
                          </div>

                          {isExpense ? (
                            <div className="col-span-2 sm:col-span-6">
                              <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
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
                                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 min-h-[34px] text-xs text-slate-900 focus:border-[#1E3A8A] focus:outline-none"
                              >
                                {categoryOptions.map((cat) => (
                                  <option key={cat} value={cat}>
                                    {cat}
                                  </option>
                                ))}
                              </select>
                            </div>
                          ) : (
                            <div className="col-span-2 sm:col-span-6 flex items-end">
                              <div className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 min-h-[34px] flex items-center text-[11px] text-slate-500">
                                Pemasukan tanpa kategori
                              </div>
                            </div>
                          )}

                          <div className="col-span-2 sm:col-span-6">
                            <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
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
                              placeholder="Catatan singkat"
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 min-h-[34px] text-xs text-slate-900 focus:border-[#1E3A8A] focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={handleAddRow}
                  className="w-full py-2 min-h-[36px] border border-dashed border-slate-300 rounded-xl text-[11px] font-semibold text-slate-700 hover:border-[#1E3A8A] hover:text-[#1E3A8A] hover:bg-blue-50/40 transition-colors inline-flex items-center justify-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Baris Masal (+)</span>
                </button>
              </section>

              {formError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-800"
                >
                  {formError}
                </div>
              )}
            </div>

            {/* Compact Bottom Input Teks, Struk & Suara AI */}
            <section className="shrink-0 border-t border-slate-200 bg-slate-50 px-3 sm:px-4 pt-2 pb-2.5 pb-safe space-y-1.5">
              <input
                ref={receiptFileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) {
                    void handleProcessReceiptFile(file);
                  }
                }}
              />

              <div className="flex items-center justify-between gap-2 min-h-[34px]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Sparkles className="w-3.5 h-3.5 text-[#1E3A8A] bk-accent-text shrink-0" />
                  <h3 className="text-[11px] font-semibold text-slate-800 truncate">
                    Input AI (Teks · Struk · Suara)
                  </h3>
                  {isParsingAI && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E3A8A] bk-accent-text shrink-0">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span className="tabular-nums">
                        {aiElapsedSec > 0 ? `${aiElapsedSec}d` : '...'}
                      </span>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!isParsingAI && !isRecordingVoice && lastSentAiText && (
                    <button
                      type="button"
                      onClick={handleEditLastSentText}
                      aria-label="Edit teks terakhir"
                      title={`Edit teks terakhir: "${lastSentAiText}"`}
                      className="w-8 h-8 min-h-[34px] min-w-[34px] inline-flex items-center justify-center text-[#1E3A8A] bk-accent-soft bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {!isAiInputFocused &&
                    aiInput.trim().length === 0 &&
                    !isParsingAI &&
                    !isRecordingVoice && (
                      <button
                        type="submit"
                        disabled={isSaving || drafts.length === 0}
                        aria-label={`Simpan (${drafts.length})`}
                        title={`Simpan (${drafts.length})`}
                        className="inline-flex items-center justify-center gap-1 px-3 h-8 min-h-[34px] text-xs font-semibold text-white bg-[#1E3A8A] bk-accent-btn hover:bg-blue-900 rounded-lg transition-colors disabled:opacity-50"
                      >
                        {isSaving ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        <span>Simpan ({drafts.length})</span>
                      </button>
                    )}
                </div>
              </div>

              {receiptPreviewUrl && isParsingAI && (
                <div className="flex items-center gap-2.5 rounded-lg border border-blue-200 bg-blue-50/80 px-2.5 py-1.5 text-[11px] text-[#1E3A8A]">
                  <img
                    src={receiptPreviewUrl}
                    alt="Pratinjau foto struk"
                    className="w-9 h-9 rounded-md object-cover border border-blue-200 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold truncate">
                      Membaca foto struk / nota...
                    </div>
                    <div className="text-[10px] opacity-80 truncate">
                      Mendeteksi toko, tanggal, dan nominal total
                    </div>
                  </div>
                </div>
              )}

              {isRecordingVoice && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-800">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-red-600 animate-ping shrink-0" />
                    <span className="font-semibold truncate">
                      {voiceMode === 'speech'
                        ? 'Mendengarkan suara...'
                        : 'Merekam suara...'}
                    </span>
                    <span className="font-mono tabular-nums text-[10px] text-red-700 shrink-0">
                      {Math.floor(voiceElapsedSec / 60)}:
                      {String(voiceElapsedSec % 60).padStart(2, '0')}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => cleanupVoiceSession(true)}
                      className="px-2 py-1 text-[10px] font-medium text-red-700 hover:bg-red-100 rounded-md transition-colors"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleVoiceInput}
                      className="px-2.5 py-1 text-[10px] font-semibold bg-red-600 hover:bg-red-700 text-white rounded-md transition-colors"
                    >
                      Selesai & Proses
                    </button>
                  </div>
                </div>
              )}

              {aiNotice && !aiError && (
                <div
                  role="status"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-600"
                >
                  {aiNotice}
                </div>
              )}

              {aiError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-800"
                >
                  {aiError}
                </div>
              )}

              <div className="flex items-end gap-1.5">
                <button
                  type="button"
                  disabled={isParsingAI || isSaving}
                  onClick={() => receiptFileInputRef.current?.click()}
                  aria-label="Scan foto struk atau nota"
                  title="Scan foto struk / nota (kamera atau galeri)"
                  className="w-9 h-9 min-h-[38px] min-w-[38px] rounded-xl border border-slate-300 bg-white hover:bg-slate-100 hover:border-slate-400 text-slate-700 flex items-center justify-center transition-colors shrink-0 disabled:opacity-45"
                >
                  <Camera className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  disabled={isParsingAI || isSaving}
                  onClick={handleToggleVoiceInput}
                  aria-label={
                    isRecordingVoice
                      ? 'Selesai rekam suara'
                      : 'Input transaksi dengan suara'
                  }
                  title={
                    isRecordingVoice
                      ? 'Ketuk untuk selesai & proses suara'
                      : 'Input suara (mikrofon)'
                  }
                  className={`w-9 h-9 min-h-[38px] min-w-[38px] rounded-xl border flex items-center justify-center transition-colors shrink-0 disabled:opacity-45 ${
                    isRecordingVoice
                      ? 'bg-red-600 border-red-600 text-white hover:bg-red-700 animate-pulse'
                      : 'border-slate-300 bg-white hover:bg-slate-100 hover:border-slate-400 text-slate-700'
                  }`}
                >
                  {isRecordingVoice ? (
                    <Square className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                </button>

                <textarea
                  ref={aiTextareaRef}
                  rows={1}
                  enterKeyHint="send"
                  value={aiInput}
                  onFocus={() => {
                    setIsAiInputFocused(true);
                    warmAiBackend(appsScriptUrl);
                  }}
                  onBlur={() => setIsAiInputFocused(false)}
                  onChange={(e) => setAiInput(e.target.value)}
                  onPaste={(e) => {
                    const files = e.clipboardData?.files;
                    if (files && files.length > 0) {
                      const imgFile = Array.from(files).find((f) =>
                        f.type.startsWith('image/'),
                      );
                      if (imgFile) {
                        e.preventDefault();
                        void handleProcessReceiptFile(imgFile);
                      }
                    }
                  }}
                  onKeyDown={(e) => {
                    if (
                      e.key === 'Enter' &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      void handleParseWithAI();
                    }
                  }}
                  placeholder="Ketik, scan struk 📷, atau bicara 🎙️ (Enter kirim)..."
                  className="flex-1 min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 min-h-[38px] max-h-[84px] text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none resize-none leading-snug"
                />

                {isParsingAI && (
                  <button
                    type="button"
                    onClick={handleStopAI}
                    aria-label="Hentikan analisis AI"
                    title="Hentikan analisis"
                    className="w-9 h-9 min-h-[38px] min-w-[38px] rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center transition-colors shrink-0 shadow-xs"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                  </button>
                )}
              </div>
            </section>
          </motion.form>

          {/* Confirmation Dialog for Save or Unsaved Swipe-Dismiss */}
          <AnimatePresence>
            {confirmAction && (
              <motion.div
                key="drawer-confirm-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-900/55 backdrop-blur-xs sm:p-4"
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="drawer-confirm-title"
              >
                <motion.div
                  key="drawer-confirm-panel"
                  initial={{ opacity: 0, y: 20, scale: 0.985 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 16, scale: 0.985 }}
                  transition={SPRING_SHEET}
                  className="bg-white border border-slate-200 rounded-t-3xl sm:rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl max-h-[88dvh] flex flex-col"
                >
                  <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-2.5 mb-0.5 sm:hidden shrink-0" />

                  <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {confirmAction === 'cancel' ? (
                        <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                      ) : (
                        <Send className="w-5 h-5 text-[#1E3A8A] bk-accent-text shrink-0" />
                      )}
                      <h3
                        id="drawer-confirm-title"
                        className="text-base font-semibold text-slate-900 truncate"
                      >
                        {confirmAction === 'save'
                          ? `Konfirmasi Tambah Data (${drafts.length})`
                          : 'Konfirmasi Tutup Catatan Baru'}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      aria-label="Tutup dialog konfirmasi"
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl transition-colors"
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
                              batchSummary.expenseTotal +
                                batchSummary.incomeTotal,
                            )}
                          </span>
                        </div>
                      </>
                    ) : (
                      <p className="text-sm text-slate-600 leading-relaxed">
                        Data transaksi baru berikut belum disimpan dan akan
                        dihapus jika Anda menutup formulir ini:
                      </p>
                    )}

                    {(confirmAction === 'save' ||
                      nonEmptyDrafts.length > 0) && (
                      <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 bg-white">
                        {(confirmAction === 'save'
                          ? drafts
                          : nonEmptyDrafts
                        ).map((row, idx) => {
                          const isExp = row.type === 'pengeluaran';
                          const numAmt = Number(row.amount) || 0;
                          return (
                            <div
                              key={row.tempId}
                              className="p-3 space-y-1 text-xs"
                            >
                              <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="font-mono text-xs text-slate-400 shrink-0">
                                    #{idx + 1}
                                  </span>
                                  <span
                                    className={`text-xs font-semibold ${
                                      isExp
                                        ? 'text-red-700'
                                        : 'text-emerald-700'
                                    }`}
                                  >
                                    {isExp ? 'Pengeluaran' : 'Pemasukan'}
                                  </span>
                                  <span
                                    className="text-slate-300"
                                    aria-hidden="true"
                                  >
                                    ·
                                  </span>
                                  <span className="font-mono tabular-nums text-xs text-slate-600">
                                    {row.date
                                      ? formatDisplayDate(row.date)
                                      : '—'}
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
                        })}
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

                    {confirmAction === 'save' && learnItems.length > 0 && (
                      <div className="border border-blue-200 bg-blue-50/70 bk-accent-soft rounded-xl p-3.5 space-y-2.5">
                        <div className="flex items-start gap-2">
                          <Sparkles className="w-4 h-4 mt-0.5 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold">
                              Perbarui Keterangan Kategori Otomatis (Kolom B)
                            </p>
                            <p className="text-[11px] opacity-85 leading-snug">
                              Anda mengubah kategori hasil AI. Tambahkan kata
                              kunci ini agar AI tidak salah lagi di input
                              berikutnya:
                            </p>
                          </div>
                        </div>

                        <div className="space-y-2">
                          {learnItems.map((item) => (
                            <div
                              key={item.tempId}
                              className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-1.5 text-xs text-slate-800"
                            >
                              <label className="flex items-center gap-2 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={item.enabled}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    setLearnItems((prev) =>
                                      prev.map((li) =>
                                        li.tempId === item.tempId
                                          ? { ...li, enabled: checked }
                                          : li,
                                      ),
                                    );
                                  }}
                                  className="w-4 h-4 rounded border-slate-300 text-[#1E3A8A]"
                                />
                                <span className="font-medium text-slate-700 truncate">
                                  Tambah ke{' '}
                                  <strong className="text-slate-900">
                                    {item.categoryName}
                                  </strong>
                                </span>
                              </label>
                              <input
                                type="text"
                                value={item.keyword}
                                disabled={!item.enabled}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setLearnItems((prev) =>
                                    prev.map((li) =>
                                      li.tempId === item.tempId
                                        ? { ...li, keyword: val }
                                        : li,
                                    ),
                                  );
                                }}
                                placeholder="Kata kunci baru (mis. bak ida)"
                                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 min-h-[34px] text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-400 focus:border-[#1E3A8A] focus:outline-none"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="px-4 sm:px-6 py-4 pb-safe bg-slate-50 border-t border-slate-200 grid grid-cols-2 sm:flex items-center justify-end gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap"
                    >
                      {confirmAction === 'save'
                        ? 'Periksa Lagi'
                        : 'Lanjut Mengisi'}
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
                          : 'bg-[#1E3A8A] bk-accent-btn hover:bg-blue-900'
                      }`}
                    >
                      {confirmAction === 'save' ? (
                        <Check className="w-4 h-4" />
                      ) : (
                        <X className="w-4 h-4" />
                      )}
                      <span>
                        {confirmAction === 'save'
                          ? 'Ya, Simpan'
                          : 'Ya, Tutup & Hapus'}
                      </span>
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
