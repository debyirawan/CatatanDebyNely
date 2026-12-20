import { DraftTransaction, TransactionRecord, TransactionType } from '../types/finance';

export const DUPLICATE_DATE_WINDOW_DAYS = 3;

export type DuplicateConfidence = 'high' | 'medium';
export type DuplicateSource = 'existing' | 'draft';

export interface DuplicateMatch {
  source: DuplicateSource;
  confidence: DuplicateConfidence;
  similarity: number;
  dayDiff: number; // absolute day difference (0..3)
  date: string;
  amount: number;
  type: TransactionType;
  category: string;
  description: string;
  existingId?: string;
  draftIndex?: number; // 0-based index of the other draft row
  reason: string;
}

const DUPLICATE_FILLER_WORDS = new Set([
  'beli',
  'bayar',
  'buat',
  'untuk',
  'ke',
  'dari',
  'di',
  'pada',
  'dan',
  'atau',
  'yang',
  'yg',
  'sama',
  'dengan',
  'jajan',
  'makan',
  'minum',
  'tf',
  'transfer',
  'kirim',
  'isi',
  'nya',
  'hari',
  'ini',
  'tadi',
  'kemarin',
  'via',
  'pakai',
  'pake',
]);

function normalizeText(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getCoreTokens(normalized: string): string[] {
  if (!normalized) return [];
  const all = normalized.split(' ').filter((w) => w.length >= 2);
  const core = all.filter((w) => !DUPLICATE_FILLER_WORDS.has(w));
  return core.length > 0 ? core : all;
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (la === 0) return lb;
  if (lb === 0) return la;

  let prev = new Array<number>(lb + 1);
  let curr = new Array<number>(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[lb];
}

function areTokensSimilar(a: string, b: string): boolean {
  if (a === b) return true;
  const maxLen = Math.max(a.length, b.length);
  const minLen = Math.min(a.length, b.length);
  if (minLen >= 4 && (a.includes(b) || b.includes(a))) {
    return true;
  }
  if (maxLen < 4) return false;
  const allowedDist = maxLen >= 7 ? 2 : 1;
  if (Math.abs(a.length - b.length) > allowedDist) return false;
  return levenshteinDistance(a, b) <= allowedDist;
}

export function computeDescriptionSimilarity(descA: string, descB: string): number {
  const normA = normalizeText(descA);
  const normB = normalizeText(descB);
  if (!normA && !normB) return 0;
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  const coreA = getCoreTokens(normA);
  const coreB = getCoreTokens(normB);
  const coreStrA = [...coreA].sort().join(' ');
  const coreStrB = [...coreB].sort().join(' ');
  if (coreStrA && coreStrA === coreStrB) return 0.98;

  let score = 0;

  // Full string Levenshtein similarity
  const maxStrLen = Math.max(normA.length, normB.length);
  if (maxStrLen > 0) {
    const dist = levenshteinDistance(normA, normB);
    score = Math.max(score, 1 - dist / maxStrLen);
  }

  // Substring containment (e.g., "kopi" in "kopi kenangan")
  const minStrLen = Math.min(normA.length, normB.length);
  if (minStrLen >= 4 && (normA.includes(normB) || normB.includes(normA))) {
    score = Math.max(score, 0.86);
  }

  // Core token fuzzy overlap (handles word reorder & minor typos)
  if (coreA.length > 0 && coreB.length > 0) {
    const usedB = new Array<boolean>(coreB.length).fill(false);
    let matched = 0;
    for (const tokA of coreA) {
      let foundIdx = -1;
      for (let j = 0; j < coreB.length; j++) {
        if (usedB[j]) continue;
        if (areTokensSimilar(tokA, coreB[j])) {
          foundIdx = j;
          break;
        }
      }
      if (foundIdx >= 0) {
        usedB[foundIdx] = true;
        matched += 1;
      }
    }
    if (matched > 0) {
      const union = coreA.length + coreB.length - matched;
      const jaccard = union > 0 ? matched / union : 0;
      const minTokLen = Math.min(coreA.length, coreB.length);
      const containment = minTokLen > 0 ? matched / minTokLen : 0;
      const blended = Math.max(
        jaccard,
        minTokLen >= 2 ? containment * 0.85 : containment * 0.72,
      );
      score = Math.max(score, blended);
    }
  }

  return Math.min(1, Math.max(0, score));
}

function parseIsoDateToUtcDay(iso: string): number | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return null;
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

function evaluateCandidateMatch(params: {
  draftType: TransactionType;
  draftAmount: number;
  draftDay: number;
  draftDesc: string;
  candType: TransactionType;
  candAmount: number;
  candDate: string;
  candDesc: string;
}): { confidence: DuplicateConfidence; similarity: number; dayDiff: number; reason: string } | null {
  if (params.draftType !== params.candType) return null;
  if (params.draftAmount <= 0 || params.candAmount <= 0) return null;
  if (Math.round(params.draftAmount) !== Math.round(params.candAmount)) return null;

  const candDay = parseIsoDateToUtcDay(params.candDate);
  if (candDay === null) return null;

  const dayDiff = Math.abs(params.draftDay - candDay);
  if (dayDiff > DUPLICATE_DATE_WINDOW_DAYS) return null;

  const normDraft = normalizeText(params.draftDesc);
  const normCand = normalizeText(params.candDesc);

  if (!normDraft && !normCand) {
    if (dayDiff === 0) {
      return {
        confidence: 'medium',
        similarity: 0.6,
        dayDiff,
        reason: 'Tanggal, jenis, dan nominal sama (tanpa keterangan)',
      };
    }
    return null;
  }

  if (!normDraft || !normCand) {
    return null;
  }

  const similarity = computeDescriptionSimilarity(normDraft, normCand);
  const isHigh =
    (dayDiff === 0 && similarity >= 0.72) ||
    (dayDiff <= 1 && similarity >= 0.85) ||
    (dayDiff <= DUPLICATE_DATE_WINDOW_DAYS && similarity >= 0.95);

  const isMedium =
    (dayDiff === 0 && similarity >= 0.45) ||
    (dayDiff <= DUPLICATE_DATE_WINDOW_DAYS && similarity >= 0.55);

  if (!isHigh && !isMedium) return null;

  const dayLabel = dayDiff === 0 ? 'tanggal sama' : `selisih ${dayDiff} hari`;
  const simPct = Math.round(similarity * 100);
  const reason =
    similarity >= 0.95
      ? `Nominal & keterangan sama (${dayLabel})`
      : `Nominal sama & keterangan mirip ${simPct}% (${dayLabel})`;

  return {
    confidence: isHigh ? 'high' : 'medium',
    similarity,
    dayDiff,
    reason,
  };
}

export function detectDuplicatesForDrafts(
  drafts: DraftTransaction[],
  existingTransactions: TransactionRecord[],
): Record<string, DuplicateMatch[]> {
  const result: Record<string, DuplicateMatch[]> = {};

  for (let i = 0; i < drafts.length; i++) {
    const draft = drafts[i];
    const draftAmount = Number(draft.amount);
    const draftDay = parseIsoDateToUtcDay(draft.date);
    if (!Number.isFinite(draftAmount) || draftAmount <= 0 || draftDay === null) {
      continue;
    }

    const matches: DuplicateMatch[] = [];

    // 1. Check against existing transactions
    for (const tx of existingTransactions) {
      if (tx.syncState === 'failed') continue;
      const evaluated = evaluateCandidateMatch({
        draftType: draft.type,
        draftAmount,
        draftDay,
        draftDesc: draft.description,
        candType: tx.type,
        candAmount: tx.amount,
        candDate: tx.date,
        candDesc: tx.description,
      });
      if (!evaluated) continue;

      matches.push({
        source: 'existing',
        confidence: evaluated.confidence,
        similarity: evaluated.similarity,
        dayDiff: evaluated.dayDiff,
        date: tx.date,
        amount: tx.amount,
        type: tx.type,
        category: tx.category || '',
        description: tx.description || '',
        existingId: tx.clientKey || tx.id,
        reason: evaluated.reason,
      });
    }

    // 2. Check against other rows in the same draft batch
    for (let j = 0; j < drafts.length; j++) {
      if (j === i) continue;
      const other = drafts[j];
      const otherAmount = Number(other.amount);
      if (!Number.isFinite(otherAmount) || otherAmount <= 0) continue;

      const evaluated = evaluateCandidateMatch({
        draftType: draft.type,
        draftAmount,
        draftDay,
        draftDesc: draft.description,
        candType: other.type,
        candAmount: otherAmount,
        candDate: other.date,
        candDesc: other.description,
      });
      if (!evaluated) continue;

      matches.push({
        source: 'draft',
        confidence: evaluated.confidence,
        similarity: evaluated.similarity,
        dayDiff: evaluated.dayDiff,
        date: other.date,
        amount: otherAmount,
        type: other.type,
        category: other.category || '',
        description: other.description || '',
        draftIndex: j,
        reason: `${evaluated.reason} · baris #${j + 1} di draf ini`,
      });
    }

    if (matches.length > 0) {
      matches.sort((a, b) => {
        if (a.confidence !== b.confidence) return a.confidence === 'high' ? -1 : 1;
        if (a.dayDiff !== b.dayDiff) return a.dayDiff - b.dayDiff;
        if (b.similarity !== a.similarity) return b.similarity - a.similarity;
        return a.source === 'existing' ? -1 : 1;
      });
      result[draft.tempId] = matches;
    }
  }

  return result;
}
