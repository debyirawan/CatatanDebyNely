import {
  DraftTransaction,
  OverallSummary,
  TransactionRecord,
  TransactionType,
} from '../types/finance';

export type PendingOpStatus = 'syncing' | 'reconciled' | 'failed';

export type PendingSyncOp =
  | {
      opId: string;
      kind: 'append';
      sheetTitle: string;
      txType: TransactionType;
      drafts: DraftTransaction[];
      optimisticRecords: TransactionRecord[];
      sourceApi?: string;
      status: PendingOpStatus;
      error?: string;
    }
  | {
      opId: string;
      kind: 'update';
      recordId: string;
      originalRecord: TransactionRecord;
      updatedRecord: TransactionRecord;
      updatedPayload: {
        date: string;
        category: string;
        amount: number;
        description: string;
      };
      status: PendingOpStatus;
      error?: string;
    }
  | {
      opId: string;
      kind: 'delete';
      recordId: string;
      record: TransactionRecord;
      status: PendingOpStatus;
      error?: string;
    };

export interface ReconciledKeyEntry {
  signature: string;
  clientKey: string;
  expiresAt: number;
}

export function buildTransactionSignature(tx: {
  type: TransactionType;
  date: string;
  category: string;
  amount: number;
  description: string;
}): string {
  return [
    tx.type,
    (tx.date || '').trim(),
    tx.type === 'pemasukan' ? '' : (tx.category || '').trim(),
    String(Math.round(Number(tx.amount) || 0)),
    (tx.description || '').trim(),
  ].join('|');
}

export function createOptimisticAppendRecords(
  opId: string,
  sheetTitle: string,
  drafts: DraftTransaction[],
): TransactionRecord[] {
  return drafts.map((d, idx) => {
    const key = `optimistic-${opId}-${idx}`;
    const isIncome = d.type === 'pemasukan';
    return {
      id: key,
      clientKey: key,
      type: d.type,
      sheetTitle,
      rowIndex: 0,
      date: d.date.trim(),
      rawDate: d.date.trim(),
      description: d.description.trim(),
      category: isIncome ? '' : d.category.trim() || 'Tanpa Kategori',
      amount: Math.round(Number(d.amount) || 0),
      syncState: 'syncing',
      retryKind: 'append',
    };
  });
}

export function preserveClientKeys(
  serverRows: TransactionRecord[],
  prevRows: TransactionRecord[],
  reconciledEntries: ReconciledKeyEntry[],
): TransactionRecord[] {
  if (prevRows.length === 0 && reconciledEntries.length === 0) {
    return serverRows;
  }

  const now = Date.now();
  const activeReconciled = reconciledEntries.filter((e) => e.expiresAt > now);
  const usedPrevIndices = new Set<number>();
  const usedReconciledIndices = new Set<number>();

  const prevById = new Map<string, number>();
  const prevSigs = prevRows.map((r) => buildTransactionSignature(r));
  prevRows.forEach((r, idx) => {
    prevById.set(r.id, idx);
  });

  const assignedKeys: Array<string | undefined> = new Array(serverRows.length).fill(
    undefined,
  );
  const serverSigs = serverRows.map((r) => buildTransactionSignature(r));

  // Pass 1: exact id + signature match (untouched or in-place updated rows)
  serverRows.forEach((sr, sIdx) => {
    const pIdx = prevById.get(sr.id);
    if (
      pIdx !== undefined &&
      !usedPrevIndices.has(pIdx) &&
      prevSigs[pIdx] === serverSigs[sIdx]
    ) {
      usedPrevIndices.add(pIdx);
      assignedKeys[sIdx] = prevRows[pIdx].clientKey || prevRows[pIdx].id;
    }
  });

  // Pass 2: match newly reconciled optimistic append rows (prefer highest rowIndex first)
  if (activeReconciled.length > 0) {
    const descOrderIndices = serverRows
      .map((_, idx) => idx)
      .sort((a, b) => serverRows[b].rowIndex - serverRows[a].rowIndex);

    for (const sIdx of descOrderIndices) {
      if (assignedKeys[sIdx]) continue;
      const sig = serverSigs[sIdx];
      const matchIdx = activeReconciled.findIndex(
        (entry, rIdx) => !usedReconciledIndices.has(rIdx) && entry.signature === sig,
      );
      if (matchIdx !== -1) {
        usedReconciledIndices.add(matchIdx);
        assignedKeys[sIdx] = activeReconciled[matchIdx].clientKey;
      }
    }
  }

  // Pass 3: match shifted rows (e.g. after row deletion) by signature + sheetTitle
  serverRows.forEach((sr, sIdx) => {
    if (assignedKeys[sIdx]) return;
    const sig = serverSigs[sIdx];
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let pIdx = 0; pIdx < prevRows.length; pIdx++) {
      if (usedPrevIndices.has(pIdx)) continue;
      const pr = prevRows[pIdx];
      if (pr.sheetTitle === sr.sheetTitle && prevSigs[pIdx] === sig) {
        const dist = Math.abs((pr.rowIndex || 0) - sr.rowIndex);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = pIdx;
        }
      }
    }
    if (bestIdx !== -1) {
      usedPrevIndices.add(bestIdx);
      assignedKeys[sIdx] = prevRows[bestIdx].clientKey || prevRows[bestIdx].id;
    }
  });

  // Pass 4: fallback id match
  serverRows.forEach((sr, sIdx) => {
    if (assignedKeys[sIdx]) return;
    const pIdx = prevById.get(sr.id);
    if (pIdx !== undefined && !usedPrevIndices.has(pIdx)) {
      usedPrevIndices.add(pIdx);
      assignedKeys[sIdx] = prevRows[pIdx].clientKey || prevRows[pIdx].id;
    }
  });

  return serverRows.map((sr, idx) => {
    const key = assignedKeys[idx];
    return key ? { ...sr, clientKey: key } : sr;
  });
}

export function applyPendingOpsToTransactions(
  baseRows: TransactionRecord[],
  ops: PendingSyncOp[],
): TransactionRecord[] {
  if (ops.length === 0) return baseRows;

  const hiddenDeleteIds = new Set<string>();
  const failedDeleteById = new Map<string, TransactionRecord>();
  const updateById = new Map<string, TransactionRecord>();
  const appendedRows: TransactionRecord[] = [];

  for (const op of ops) {
    if (op.kind === 'delete') {
      if (op.status === 'failed') {
        failedDeleteById.set(op.recordId, {
          ...op.record,
          syncState: 'failed',
          syncError: op.error,
          retryKind: 'delete',
        });
      } else {
        hiddenDeleteIds.add(op.recordId);
      }
    } else if (op.kind === 'update') {
      updateById.set(op.recordId, {
        ...op.updatedRecord,
        syncState: op.status === 'reconciled' ? undefined : op.status,
        syncError: op.status === 'failed' ? op.error : undefined,
        retryKind: op.status === 'reconciled' ? undefined : 'update',
      });
    } else if (op.kind === 'append') {
      for (const rec of op.optimisticRecords) {
        appendedRows.push({
          ...rec,
          syncState: op.status === 'reconciled' ? undefined : op.status,
          syncError: op.status === 'failed' ? op.error : undefined,
          retryKind: op.status === 'reconciled' ? undefined : 'append',
        });
      }
    }
  }

  const seenIds = new Set<string>();
  const next: TransactionRecord[] = [];

  for (const row of baseRows) {
    if (hiddenDeleteIds.has(row.id)) continue;
    seenIds.add(row.id);

    const failedDel = failedDeleteById.get(row.id);
    if (failedDel) {
      next.push({
        ...failedDel,
        clientKey: row.clientKey || failedDel.clientKey || row.id,
      });
      continue;
    }

    const updated = updateById.get(row.id);
    if (updated) {
      next.push({
        ...updated,
        clientKey: row.clientKey || updated.clientKey || row.id,
      });
      continue;
    }

    next.push(row);
  }

  // Restore any failed delete rows that were already filtered out locally
  for (const [id, failedDel] of failedDeleteById.entries()) {
    if (!seenIds.has(id)) {
      seenIds.add(id);
      next.unshift(failedDel);
    }
  }

  const extraAppends = appendedRows.filter((r) => !seenIds.has(r.id));
  return extraAppends.length > 0 ? [...extraAppends, ...next] : next;
}

export function applyPendingOpsToSummary(
  baseSummary: OverallSummary,
  ops: PendingSyncOp[],
): OverallSummary {
  if (ops.length === 0) return baseSummary;

  let totalIncome = baseSummary.totalIncome;
  let totalExpense = baseSummary.totalExpense;
  let incomeCount = baseSummary.incomeCount;
  let expenseCount = baseSummary.expenseCount;

  const monthMap = new Map(
    baseSummary.monthly.map((m) => [m.monthKey, { ...m }]),
  );
  const catMap = new Map(
    baseSummary.expenseCategories.map((c) => [c.category, { ...c }]),
  );

  const adjust = (tx: TransactionRecord, sign: 1 | -1) => {
    const amt = tx.amount * sign;
    const monthKey =
      tx.date && /^\d{4}-\d{2}/.test(tx.date) ? tx.date.slice(0, 7) : '';

    if (tx.type === 'pemasukan') {
      totalIncome += amt;
      incomeCount += sign;
      if (monthKey) {
        const entry = monthMap.get(monthKey) || {
          monthKey,
          income: 0,
          expense: 0,
          incomeCount: 0,
          expenseCount: 0,
        };
        entry.income += amt;
        entry.incomeCount += sign;
        monthMap.set(monthKey, entry);
      }
    } else {
      totalExpense += amt;
      expenseCount += sign;
      if (monthKey) {
        const entry = monthMap.get(monthKey) || {
          monthKey,
          income: 0,
          expense: 0,
          incomeCount: 0,
          expenseCount: 0,
        };
        entry.expense += amt;
        entry.expenseCount += sign;
        monthMap.set(monthKey, entry);
      }
      const cat = tx.category || 'Tanpa Kategori';
      const catEntry = catMap.get(cat) || {
        category: cat,
        amount: 0,
        count: 0,
        percentage: 0,
      };
      catEntry.amount += amt;
      catEntry.count += sign;
      catMap.set(cat, catEntry);
    }
  };

  for (const op of ops) {
    if (op.kind === 'append') {
      for (const rec of op.optimisticRecords) adjust(rec, 1);
    } else if (op.kind === 'update') {
      adjust(op.originalRecord, -1);
      adjust(op.updatedRecord, 1);
    } else if (op.kind === 'delete' && op.status !== 'failed') {
      adjust(op.record, -1);
    }
  }

  const safeIncome = Math.max(0, totalIncome);
  const safeExpense = Math.max(0, totalExpense);
  const monthly = Array.from(monthMap.values())
    .filter((m) => m.incomeCount > 0 || m.expenseCount > 0 || m.income > 0 || m.expense > 0)
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey));

  const expenseCategories = Array.from(catMap.values())
    .filter((c) => c.count > 0 && c.amount > 0)
    .map((c) => ({
      ...c,
      percentage: safeExpense > 0 ? (c.amount / safeExpense) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  return {
    totalIncome: safeIncome,
    totalExpense: safeExpense,
    netBalance: safeIncome - safeExpense,
    incomeCount: Math.max(0, incomeCount),
    expenseCount: Math.max(0, expenseCount),
    totalCount: Math.max(0, incomeCount + expenseCount),
    expenseRatio:
      safeIncome > 0 ? Math.min(999, (safeExpense / safeIncome) * 100) : 0,
    latestMonthKey:
      monthly.length > 0 ? monthly[monthly.length - 1].monthKey : baseSummary.latestMonthKey,
    monthly,
    expenseCategories,
  };
}
