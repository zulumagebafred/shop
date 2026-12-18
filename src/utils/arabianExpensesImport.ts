import { collection, getDocs } from 'firebase/firestore';
import {
  BusinessExpense,
  ExpenseBranchScope,
  ExpenseCategory,
  FinancePaymentMethod,
} from '../types/fragrance';
import {
  getArabianHutClients,
  getArabianHutCurrentUser,
  signInArabianHutWithEmail,
  signInArabianHutWithGoogle,
  signOutArabianHut,
  subscribeArabianHutAuth,
} from './arabianStockImport';
import { sanitizeText } from './sanitize';

export {
  getArabianHutCurrentUser,
  signInArabianHutWithEmail,
  signInArabianHutWithGoogle,
  signOutArabianHut,
  subscribeArabianHutAuth,
};

export const DEFAULT_EXPENSE_IMPORT_MIN_DATE = '2025-01-01';

export interface ExpenseBranchStats {
  count: number;
  totalAmount: number;
}

export interface RawExpenseDoc {
  id: string;
  data: Record<string, unknown>;
}

export interface MappedExpensesSummary {
  expenses: BusinessExpense[];
  rawDocs: RawExpenseDoc[];
  totalDocs: number;
  validCount: number;
  skippedZeroAmountCount: number;
  skippedBeforeMinDateCount: number;
  minDate: string;
  totalAmount: number;
  withPopCount: number;
  salaryCount: number;
  branchBreakdown: Record<ExpenseBranchScope, ExpenseBranchStats>;
  categoryBreakdown: Array<{ category: ExpenseCategory; count: number; totalAmount: number }>;
  yearlyBreakdown: Array<{ year: string; count: number; totalAmount: number }>;
  dateRange: { earliest: string; latest: string } | null;
  sourceCollection: string;
}

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

function toCleanNumber(val: unknown, fallback = 0): number {
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
}

function sanitizeDocId(rawId: string, fallbackIndex: number): string {
  const cleaned = String(rawId ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 100);
  return cleaned || `item-${fallbackIndex + 1}`;
}

function parseTimestampMs(val: unknown, fallbackMs: number): number {
  if (val === null || val === undefined || val === '') return fallbackMs;
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val > 1e11 ? Math.round(val) : Math.round(val * 1000);
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return fallbackMs;
    const asNum = Number(trimmed);
    if (Number.isFinite(asNum) && asNum > 0) {
      return asNum > 1e11 ? Math.round(asNum) : Math.round(asNum * 1000);
    }
    // Handle Firestore console copy-paste format like "26 March 2026 at 00:00:00 UTC+2"
    const normalized = trimmed.replace(/\s+at\s+/i, ' ').replace(/UTC([+-]\d{1,2})/i, 'GMT$1');
    const parsed = Date.parse(normalized);
    return Number.isFinite(parsed) ? parsed : fallbackMs;
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (typeof obj.toMillis === 'function') {
      try {
        const ms = (obj.toMillis as () => number)();
        if (Number.isFinite(ms)) return Math.round(ms);
      } catch {
        // Fallback below
      }
    }
    const seconds = obj.seconds ?? obj._seconds;
    if (typeof seconds === 'number' && Number.isFinite(seconds)) {
      const nanos = Number(obj.nanoseconds ?? obj._nanoseconds ?? 0);
      return Math.round(seconds * 1000 + (Number.isFinite(nanos) ? nanos / 1e6 : 0));
    }
  }
  return fallbackMs;
}

function formatDateInEswatini(ms: number): string {
  try {
    // en-CA formats as YYYY-MM-DD in Africa/Mbabane (UTC+2) so midnight UTC+2 never shifts to prior day
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Mbabane',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(ms));
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) return formatted;
  } catch {
    // Fallback below
  }
  const d = new Date(ms + 2 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function formatExpenseBranchLabel(scope: ExpenseBranchScope): string {
  if (scope === 'manzini') return 'Manzini';
  if (scope === 'mbabane') return 'Mbabane';
  if (scope === 'mhlaleni') return 'Mhlaleni (Closed)';
  return 'Shared / HQ';
}

function mapShopToExpenseBranch(rawShop: unknown): ExpenseBranchScope {
  const clean = String(rawShop ?? '').trim().toLowerCase();
  if (!clean || clean === 'all' || clean.includes('shared') || clean.includes('hq') || clean.includes('head')) {
    return 'shared';
  }
  if (clean.includes('mhlaleni') || clean.startsWith('mhla')) {
    return 'mhlaleni';
  }
  if (clean.includes('mbabane') || clean.startsWith('mba')) {
    return 'mbabane';
  }
  if (clean.includes('manzini') || clean.startsWith('manz')) {
    return 'manzini';
  }
  return 'shared';
}

function mapLegacyTypeToCategory(rawType: string, rawDetails: string, hasStaffInfo: boolean): ExpenseCategory {
  const combined = `${rawType} ${rawDetails}`.toLowerCase();

  if (
    hasStaffInfo ||
    /\b(salary|salaries|wage|wages|payroll|stipend|commission|bonus|staff pay|allowance)\b/.test(combined)
  ) {
    return 'Salaries & Payroll';
  }
  if (
    /\b(rent|lease|electric|electricity|eec|water|ewsc|utility|utilities|wifi|internet|data|airtime|telephone|rates|levy)\b/.test(
      combined
    )
  ) {
    return 'Rent & Utilities';
  }
  if (
    /\b(stock|restock|inventory|perfume|inuka|oil|fragrance|supplier|wholesale|purchase|merchandise)\b/.test(
      combined
    )
  ) {
    return 'Stock Restock';
  }
  if (
    /\b(marketing|advert|ad|ads|promo|promotion|influencer|facebook|tiktok|instagram|flyer|poster|branding|billboard|radio)\b/.test(
      combined
    )
  ) {
    return 'Marketing & Influencers';
  }
  if (
    /\b(delivery|fuel|petrol|diesel|transport|courier|shipping|freight|taxi|bus|kombi|travel|postage|mileage)\b/.test(
      combined
    )
  ) {
    return 'Delivery & Fuel';
  }
  if (
    /\b(packag|bottle|bottles|atomiser|atomizer|box|boxes|bag|bags|label|sticker|ribbon|wrapper|pouch|supplies|stationery)\b/.test(
      combined
    )
  ) {
    return 'Packaging & Bottles';
  }
  if (
    /\b(bank|fee|fees|charge|charges|tax|paye|enpf|snpf|ers|sra|vat|license|licence|permit|audit|accounting|bookkeep|insurance)\b/.test(
      combined
    )
  ) {
    return 'Bank Fees & Tax';
  }
  if (
    /\b(equip|repair|maintenance|furniture|shelf|shelves|display|printer|laptop|phone|pos|hardware|paint|plumb|clean|security)\b/.test(
      combined
    )
  ) {
    return 'Equipment & Repairs';
  }
  return 'Other';
}

function inferPaymentMethod(
  rawData: Record<string, unknown>,
  expInfo: Record<string, unknown>,
  popUrl: string
): FinancePaymentMethod {
  const explicit = String(
    rawData.paymentMethod ?? rawData.expPaymentMethod ?? rawData.method ?? expInfo.paymentMethod ?? ''
  )
    .trim()
    .toLowerCase();

  if (explicit.includes('momo') || explicit.includes('mobile') || explicit.includes('ewallet')) {
    return 'momo';
  }
  if (explicit.includes('card') || explicit.includes('pos') || explicit.includes('swipe')) {
    return 'card';
  }
  if (
    explicit.includes('eft') ||
    explicit.includes('bank') ||
    explicit.includes('transfer') ||
    explicit.includes('cheque')
  ) {
    return 'eft';
  }
  if (explicit.includes('cash')) {
    return 'cash';
  }

  const detailsLower = `${String(rawData.expDetails ?? '')} ${String(rawData.expType ?? '')}`.toLowerCase();
  if (detailsLower.includes('momo') || detailsLower.includes('e-wallet') || detailsLower.includes('ewallet')) {
    return 'momo';
  }
  if (detailsLower.includes('card') || detailsLower.includes('swipe')) {
    return 'card';
  }
  if (toCleanNumber(expInfo.expCheque, 0) > 0 || popUrl.length > 0 || detailsLower.includes('eft') || detailsLower.includes('bank')) {
    return 'eft';
  }
  return 'cash';
}

function sanitizeSafePopUrl(rawUrl: unknown): string {
  const cleaned = String(rawUrl ?? '').trim();
  if (!cleaned) return '';
  if (!cleaned.startsWith('https://')) return '';
  return cleaned.slice(0, 600);
}

function formatCompactRand(val: number): string {
  const rounded = Math.round(val * 100) / 100;
  return Number.isInteger(rounded) ? `R${rounded}` : `R${rounded.toFixed(2)}`;
}

export function mapExpenseDocumentToBusinessExpense(
  rawDocId: string,
  rawData: Record<string, unknown>,
  index: number
): BusinessExpense | null {
  const nowMs = Date.now();
  const expInfo = asRecord(rawData.expInfo);
  const createdBy = asRecord(rawData.createdBy);
  const updatedBy = asRecord(rawData.updatedBy);

  const rawAmount = toCleanNumber(
    rawData.expAmount ?? rawData.amount ?? expInfo.expNet ?? expInfo.expBasic,
    0
  );
  const amount = Math.round(rawAmount * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) {
    return null;
  }

  const rawType = sanitizeText(rawData.expType ?? rawData.category ?? '', 80);
  const rawDetails = sanitizeText(rawData.expDetails ?? rawData.notes ?? '', 260);
  const stfName = sanitizeText(expInfo.stfName ?? rawData.stfName ?? '', 100);
  const stfId = sanitizeText(expInfo.stfID ?? expInfo.stfId ?? '', 60);
  const rawShop = sanitizeText(rawData.expShop ?? rawData.branchScope ?? rawData.branch ?? '', 40);
  const branchScope = mapShopToExpenseBranch(rawShop);
  const popUrl = sanitizeSafePopUrl(rawData.expPOP ?? rawData.popUrl ?? rawData.receiptUrl);

  const hasStaffInfo = Boolean(
    stfName ||
      stfId ||
      toCleanNumber(expInfo.expBasic, 0) > 0 ||
      toCleanNumber(expInfo.expNet, 0) > 0 ||
      toCleanNumber(expInfo.expSNPF, 0) > 0 ||
      toCleanNumber(expInfo.expPAYE, 0) > 0
  );

  const category = mapLegacyTypeToCategory(rawType, rawDetails, hasStaffInfo);
  const paymentMethod = inferPaymentMethod(rawData, expInfo, popUrl);

  const createdAtMs = parseTimestampMs(rawData.createdAt ?? rawData.createdAtMs, nowMs);
  const rawExpenseDateVal = expInfo.expDate ?? rawData.expDate ?? rawData.expenseDate ?? rawData.createdAt;
  let expenseDate: string;
  if (typeof rawExpenseDateVal === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawExpenseDateVal.trim())) {
    expenseDate = rawExpenseDateVal.trim();
  } else {
    const dateMs = parseTimestampMs(rawExpenseDateVal, createdAtMs);
    expenseDate = formatDateInEswatini(dateMs);
  }

  // Construct clear, readable title
  let title = '';
  if (stfName) {
    title = rawType ? `${rawType} — ${stfName}` : `Salary — ${stfName}`;
  } else if (rawType && rawDetails) {
    title = `${rawType} — ${rawDetails}`;
  } else if (rawDetails) {
    title = rawDetails;
  } else if (rawType) {
    title = rawShop ? `${rawType} (${rawShop})` : rawType;
  } else {
    title = `Imported Expense #${index + 1}`;
  }
  title = sanitizeText(title, 140);

  // Construct vendor / payee
  const explicitVendor = sanitizeText(
    rawData.vendor ?? expInfo.vendor ?? expInfo.supplier ?? expInfo.paidTo ?? '',
    120
  );
  const vendor = sanitizeText(explicitVendor || stfName || rawType || '', 120);

  // Construct reference
  const explicitRef = sanitizeText(
    rawData.reference ?? expInfo.reference ?? expInfo.receiptNo ?? expInfo.invoiceNo ?? '',
    100
  );
  const reference = sanitizeText(
    explicitRef || (popUrl ? 'Legacy POP Attached' : ''),
    100
  );

  // Build rich notes preserving salary breakdown (expInfo), expDetails, original expType, and staff trail
  const noteParts: string[] = [];
  if (rawType && rawType.toLowerCase() !== category.toLowerCase() && !title.toLowerCase().includes(rawType.toLowerCase())) {
    noteParts.push(`Type: ${rawType}`);
  }
  if (rawDetails && !title.toLowerCase().includes(rawDetails.toLowerCase())) {
    noteParts.push(rawDetails);
  }

  // Extract structured salary/payroll breakdown from expInfo when present
  const salaryPieces: string[] = [];
  const basic = toCleanNumber(expInfo.expBasic, 0);
  const net = toCleanNumber(expInfo.expNet, 0);
  const comm = toCleanNumber(expInfo.expComm, 0);
  const overtime = toCleanNumber(expInfo.expOvertime, 0);
  const paye = toCleanNumber(expInfo.expPAYE, 0);
  const snpf = toCleanNumber(expInfo.expSNPF, 0);
  const cover = toCleanNumber(expInfo.expCover, 0);
  const burial = toCleanNumber(expInfo.expBurial, 0);
  const loan = toCleanNumber(expInfo.expLoan, 0);
  const cheque = toCleanNumber(expInfo.expCheque, 0);

  if (basic > 0) salaryPieces.push(`Basic ${formatCompactRand(basic)}`);
  if (net > 0) salaryPieces.push(`Net ${formatCompactRand(net)}`);
  if (comm > 0) salaryPieces.push(`Comm ${formatCompactRand(comm)}`);
  if (overtime > 0) salaryPieces.push(`OT ${formatCompactRand(overtime)}`);
  if (paye > 0) salaryPieces.push(`PAYE ${formatCompactRand(paye)}`);
  if (snpf > 0) salaryPieces.push(`ENPF ${formatCompactRand(snpf)}`);
  if (cover > 0) salaryPieces.push(`Cover ${formatCompactRand(cover)}`);
  if (burial > 0) salaryPieces.push(`Burial ${formatCompactRand(burial)}`);
  if (loan > 0) salaryPieces.push(`Loan ${formatCompactRand(loan)}`);
  if (cheque > 0) salaryPieces.push(`Cheque ${formatCompactRand(cheque)}`);

  if (salaryPieces.length > 0) {
    noteParts.push(salaryPieces.join(' · '));
  }

  const createdByName = sanitizeText(createdBy.name, 60);
  const updatedByName = sanitizeText(updatedBy.name, 60);
  if (createdByName) {
    const trail =
      updatedByName && updatedByName.toLowerCase() !== createdByName.toLowerCase()
        ? `Logged by ${createdByName} (updated by ${updatedByName})`
        : `Logged by ${createdByName}`;
    noteParts.push(trail);
  }

  const notes = sanitizeText(noteParts.join(' | '), 400);
  const actorEmail = sanitizeText(createdByName || 'legacy-import', 160).toLowerCase();

  const id = `aph-exp-${sanitizeDocId(rawDocId, index)}`;

  return {
    id,
    title,
    category,
    amount,
    branchScope,
    paymentMethod,
    vendor,
    reference,
    expenseDate,
    notes,
    ...(popUrl ? { popUrl } : {}),
    actorEmail,
    createdAtMs,
  };
}

export function buildExpensesSummary(
  docs: RawExpenseDoc[],
  sourceCollection: string,
  minDate: string = DEFAULT_EXPENSE_IMPORT_MIN_DATE
): MappedExpensesSummary {
  const cleanMinDate = /^\d{4}-\d{2}-\d{2}$/.test(minDate.trim()) ? minDate.trim() : '';
  const byId = new Map<string, BusinessExpense>();
  let skippedZeroAmountCount = 0;
  let skippedBeforeMinDateCount = 0;

  docs.forEach((entry, idx) => {
    const mapped = mapExpenseDocumentToBusinessExpense(entry.id, entry.data, idx);
    if (!mapped) {
      skippedZeroAmountCount += 1;
      return;
    }
    if (cleanMinDate && mapped.expenseDate && mapped.expenseDate < cleanMinDate) {
      skippedBeforeMinDateCount += 1;
      return;
    }
    byId.set(mapped.id, mapped);
  });

  const expenses = Array.from(byId.values()).sort(
    (a, b) =>
      (b.expenseDate || '').localeCompare(a.expenseDate || '') ||
      b.createdAtMs - a.createdAtMs
  );

  const branchBreakdown: Record<ExpenseBranchScope, ExpenseBranchStats> = {
    manzini: { count: 0, totalAmount: 0 },
    mbabane: { count: 0, totalAmount: 0 },
    mhlaleni: { count: 0, totalAmount: 0 },
    shared: { count: 0, totalAmount: 0 },
  };

  const categoryMap = new Map<ExpenseCategory, { count: number; totalAmount: number }>();
  const yearMap = new Map<string, { count: number; totalAmount: number }>();
  let totalAmount = 0;
  let withPopCount = 0;
  let salaryCount = 0;
  let earliest = '';
  let latest = '';

  for (const exp of expenses) {
    totalAmount += exp.amount;
    branchBreakdown[exp.branchScope].count += 1;
    branchBreakdown[exp.branchScope].totalAmount =
      Math.round((branchBreakdown[exp.branchScope].totalAmount + exp.amount) * 100) / 100;

    const existingCat = categoryMap.get(exp.category) ?? { count: 0, totalAmount: 0 };
    existingCat.count += 1;
    existingCat.totalAmount = Math.round((existingCat.totalAmount + exp.amount) * 100) / 100;
    categoryMap.set(exp.category, existingCat);

    const yr = (exp.expenseDate || '').slice(0, 4) || 'Unknown';
    const existingYr = yearMap.get(yr) ?? { count: 0, totalAmount: 0 };
    existingYr.count += 1;
    existingYr.totalAmount = Math.round((existingYr.totalAmount + exp.amount) * 100) / 100;
    yearMap.set(yr, existingYr);

    if (exp.popUrl) withPopCount += 1;
    if (exp.category === 'Salaries & Payroll') salaryCount += 1;

    if (exp.expenseDate) {
      if (!earliest || exp.expenseDate < earliest) earliest = exp.expenseDate;
      if (!latest || exp.expenseDate > latest) latest = exp.expenseDate;
    }
  }

  const categoryBreakdown = Array.from(categoryMap.entries())
    .map(([category, info]) => ({
      category,
      count: info.count,
      totalAmount: info.totalAmount,
    }))
    .sort((a, b) => b.totalAmount - a.totalAmount);

  const yearlyBreakdown = Array.from(yearMap.entries())
    .map(([year, info]) => ({
      year,
      count: info.count,
      totalAmount: info.totalAmount,
    }))
    .sort((a, b) => a.year.localeCompare(b.year));

  return {
    expenses,
    rawDocs: docs,
    totalDocs: docs.length,
    validCount: expenses.length,
    skippedZeroAmountCount,
    skippedBeforeMinDateCount,
    minDate: cleanMinDate,
    totalAmount: Math.round(totalAmount * 100) / 100,
    withPopCount,
    salaryCount,
    branchBreakdown,
    categoryBreakdown,
    yearlyBreakdown,
    dateRange: earliest && latest ? { earliest, latest } : null,
    sourceCollection,
  };
}

export async function fetchAndMapArabianExpenses(
  minDate: string = DEFAULT_EXPENSE_IMPORT_MIN_DATE
): Promise<MappedExpensesSummary> {
  const { auth, db } = getArabianHutClients();
  if (!auth.currentUser) {
    throw new Error('Please sign in to the arabian-perfume-hut Firebase project first.');
  }

  // Try exact casing 'Expenses' first, then fallback to 'expenses' if empty
  let sourceCollection = 'Expenses';
  let snapshot = await getDocs(collection(db, 'Expenses'));
  if (snapshot.empty) {
    const lowerSnap = await getDocs(collection(db, 'expenses'));
    if (!lowerSnap.empty) {
      snapshot = lowerSnap;
      sourceCollection = 'expenses';
    }
  }

  const rawDocs: RawExpenseDoc[] = snapshot.docs.map((docSnap) => ({
    id: docSnap.id,
    data: docSnap.data() as Record<string, unknown>,
  }));

  return buildExpensesSummary(rawDocs, sourceCollection, minDate);
}

export function parseArabianExpensesJson(
  rawJson: string,
  minDate: string = DEFAULT_EXPENSE_IMPORT_MIN_DATE
): MappedExpensesSummary {
  const parsed = JSON.parse(rawJson) as unknown;
  let entries: RawExpenseDoc[] = [];

  if (Array.isArray(parsed)) {
    entries = parsed.map((row, idx) => {
      const rec = asRecord(row);
      const id = String(rec.id ?? rec.docId ?? rec.__id__ ?? `json-exp-${idx + 1}`);
      const nestedData =
        rec.data && typeof rec.data === 'object' ? asRecord(rec.data) : rec;
      return { id, data: nestedData };
    });
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    // Allow pasting a single Expense object directly (has expAmount or expType)
    if ('expAmount' in obj || 'expType' in obj || 'expInfo' in obj) {
      entries = [
        {
          id: String(obj.id ?? obj.docId ?? 'json-exp-1'),
          data: obj,
        },
      ];
    } else {
      entries = Object.entries(obj).map(([key, val]) => ({
        id: key,
        data: asRecord(val),
      }));
    }
  } else {
    throw new Error(
      'JSON must be an array of Expense documents, a single Expense object, or an ID-keyed object.'
    );
  }

  if (entries.length === 0) {
    throw new Error('No expense documents found in the pasted JSON.');
  }

  return buildExpensesSummary(entries, 'JSON Import', minDate);
}
