import { collection, getDocs } from 'firebase/firestore';
import {
  InukaPriceTier,
  PosPaymentMethod,
  PosSale,
  PosSaleItem,
  PosSaleStatus,
  SaleBranchId,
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
import { normalizeWhatsAppDigits } from './whatsapp';

export {
  getArabianHutCurrentUser,
  signInArabianHutWithEmail,
  signInArabianHutWithGoogle,
  signOutArabianHut,
  subscribeArabianHutAuth,
};

export interface SaleBranchStats {
  count: number;
  completedCount: number;
  totalRevenue: number;
}

export interface RawSaleDoc {
  id: string;
  data: Record<string, unknown>;
}

export interface MappedSalesSummary {
  sales: PosSale[];
  rawDocs: RawSaleDoc[];
  totalDocs: number;
  validCount: number;
  completedCount: number;
  cancelledCount: number;
  skippedCount: number;
  totalCompletedRevenue: number;
  totalUnitsSold: number;
  inukaSalesCount: number;
  withCustomerCount: number;
  withPopCount: number;
  branchBreakdown: Record<SaleBranchId, SaleBranchStats>;
  paymentBreakdown: Record<PosPaymentMethod, { count: number; totalRevenue: number }>;
  yearlyBreakdown: Array<{ year: string; count: number; totalRevenue: number }>;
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

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function sanitizeDocId(rawId: string, fallbackIndex: number): string {
  const cleaned = String(rawId ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 100);
  return cleaned || `sale-${fallbackIndex + 1}`;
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

export function formatSaleBranchLabel(branchId: SaleBranchId): string {
  if (branchId === 'mbabane') return 'Mbabane';
  if (branchId === 'mhlaleni') return 'Mhlaleni (Closed)';
  return 'Manzini';
}

function mapShopToSaleBranch(rawShop: unknown): SaleBranchId {
  const clean = String(rawShop ?? '').trim().toLowerCase();
  if (clean.includes('mhlaleni') || clean.startsWith('mhla')) {
    return 'mhlaleni';
  }
  if (clean.includes('mbabane') || clean.startsWith('mba')) {
    return 'mbabane';
  }
  return 'manzini';
}

function mapLegacyPaymentMethod(rawMethod: unknown): PosPaymentMethod {
  const clean = String(rawMethod ?? '').trim().toLowerCase();
  if (clean.includes('momo') || clean.includes('mobile') || clean.includes('ewallet') || clean.includes('e-wallet')) {
    return 'momo';
  }
  if (clean.includes('card') || clean.includes('swipe') || clean.includes('pos') || clean.includes('visa') || clean.includes('master')) {
    return 'card';
  }
  if (clean.includes('eft') || clean.includes('bank') || clean.includes('transfer') || clean.includes('cheque')) {
    return 'eft';
  }
  return 'cash';
}

function mapLegacySaleStatus(rawStatus: unknown): PosSaleStatus {
  if (typeof rawStatus === 'number') {
    if (rawStatus === 0 || rawStatus < 0) return 'cancelled';
    if (rawStatus === 2) return 'pending';
    return 'completed';
  }
  const clean = String(rawStatus ?? '').trim().toLowerCase();
  if (
    clean === '0' ||
    clean === '-1' ||
    clean.includes('cancel') ||
    clean.includes('void') ||
    clean.includes('refund') ||
    clean.includes('deleted')
  ) {
    return 'cancelled';
  }
  if (clean === '2' || clean.includes('pending') || clean.includes('unpaid') || clean.includes('hold')) {
    return 'pending';
  }
  return 'completed';
}

function formatLegacySize(rawSize: unknown): string {
  if (typeof rawSize === 'number' && Number.isFinite(rawSize) && rawSize > 0) {
    return `${Math.round(rawSize)}ml`;
  }
  const clean = sanitizeText(rawSize, 24);
  if (!clean || clean === '0') return 'Standard';
  if (/^\d+(\.\d+)?$/.test(clean)) return `${clean}ml`;
  return clean;
}

function sanitizeSafePopUrl(rawUrl: unknown): string {
  const cleaned = String(rawUrl ?? '').trim();
  if (!cleaned || !cleaned.startsWith('https://')) return '';
  return cleaned.slice(0, 600);
}

export function mapSaleDocumentToPosSale(
  rawDocId: string,
  rawData: Record<string, unknown>,
  index: number
): PosSale | null {
  const nowMs = Date.now();
  const createdBy = asRecord(rawData.createdBy);
  const saleCustomer = asRecord(rawData.saleCustomer);

  const rawItemsArr = Array.isArray(rawData.saleItems)
    ? rawData.saleItems
    : Array.isArray(rawData.items)
      ? rawData.items
      : [];

  const isAgent = Boolean(rawData.isAgent);
  const salePV = Math.max(0, round2(toCleanNumber(rawData.salePV, 0)));

  const mappedItems: PosSaleItem[] = [];
  for (let i = 0; i < rawItemsArr.length; i += 1) {
    const it = asRecord(rawItemsArr[i]);
    const scentInfo = asRecord(it.scentInfo);
    const stockItem = asRecord(it.stockItem);

    const stockItemName = sanitizeText(stockItem.itemName ?? it.productName ?? it.itemName ?? '', 110);
    const scentName = sanitizeText(scentInfo.scentName ?? it.scentName ?? '', 70);

    let productName = stockItemName;
    if (scentName && !/^n\/a$|^none$|^-$/i.test(scentName)) {
      if (!productName) {
        productName = scentName;
      } else if (!productName.toLowerCase().includes(scentName.toLowerCase())) {
        productName = `${productName} · ${scentName}`;
      }
    }
    productName = sanitizeText(productName || `Item #${i + 1}`, 140);

    const productId = sanitizeText(
      stockItem.itemID ?? it.itemID ?? it.productId ?? `aph-item-${i + 1}`,
      120
    );

    const size = formatLegacySize(it.itemSize ?? scentInfo.scentSize ?? it.size);
    const quantity = Math.max(1, Math.floor(toCleanNumber(it.itemQty ?? it.quantity, 1)));
    const rawLineTotal = toCleanNumber(it.itemSum ?? it.lineTotal, -1);
    const rawStockPrice = toCleanNumber(stockItem.stockPrice ?? it.unitPrice, 0);
    const lineTotal =
      rawLineTotal >= 0
        ? Math.max(0, round2(rawLineTotal))
        : Math.max(0, round2(rawStockPrice * quantity));
    const unitPrice =
      quantity > 0 && lineTotal > 0
        ? round2(lineTotal / quantity)
        : Math.max(0, round2(rawStockPrice));

    const itemPV = toCleanNumber(it.itemPV ?? scentInfo.scentPV, 0);
    const priceTypeRaw = String(it.priceType ?? '').trim().toLowerCase();
    const isInuka =
      itemPV > 0 ||
      salePV > 0 ||
      isAgent ||
      /\b(inuka|hustlers?\s*kit)\b/i.test(productName);
    const priceTier: InukaPriceTier =
      isAgent ||
      priceTypeRaw.includes('stock') ||
      priceTypeRaw.includes('member') ||
      priceTypeRaw.includes('agent') ||
      priceTypeRaw.includes('wholesale')
        ? 'inuka-member-stock'
        : 'retail';

    mappedItems.push({
      productId,
      productName,
      size,
      quantity,
      unitPrice,
      lineTotal,
      ...(isInuka ? { isInuka: true } : {}),
      priceTier,
    });
  }

  const itemsSum = round2(mappedItems.reduce((acc, item) => acc + item.lineTotal, 0));
  const rawSaleTotal = toCleanNumber(rawData.saleTotal ?? rawData.totalAmount, -1);
  const totalAmount =
    rawSaleTotal >= 0 ? Math.max(0, round2(rawSaleTotal)) : Math.max(0, itemsSum);

  // Skip completely empty/corrupt records with zero items AND zero total
  if (mappedItems.length === 0 && totalAmount <= 0) {
    return null;
  }

  // Ensure at least 1 placeholder line item if legacy doc had a saleTotal without saleItems array
  if (mappedItems.length === 0) {
    mappedItems.push({
      productId: `aph-sale-item-${sanitizeDocId(rawDocId, index)}`,
      productName: 'Legacy In-Store Sale',
      size: 'Standard',
      quantity: 1,
      unitPrice: totalAmount,
      lineTotal: totalAmount,
      ...(salePV > 0 || isAgent ? { isInuka: true } : {}),
      priceTier: isAgent ? 'inuka-member-stock' : 'retail',
    });
  }

  const branchId = mapShopToSaleBranch(rawData.saleShop ?? rawData.branchId ?? rawData.shop);
  const paymentMethod = mapLegacyPaymentMethod(rawData.salePMethod ?? rawData.paymentMethod);
  const status = mapLegacySaleStatus(rawData.saleStatus ?? rawData.status);
  const createdAtMs = parseTimestampMs(rawData.createdAt ?? rawData.createdAtMs, nowMs);

  const rawCustName = sanitizeText(saleCustomer.custName ?? rawData.customerName ?? '', 120);
  const rawCustPhone = String(saleCustomer.custPhone ?? rawData.customerPhone ?? '').trim();
  const normalizedPhone = normalizeWhatsAppDigits(rawCustPhone).slice(0, 32);
  const hasPhone = normalizedPhone.length >= 6;
  const legacyCustId = sanitizeText(saleCustomer.custID ?? rawData.customerId ?? '', 100);
  const customerId = hasPhone
    ? `cust-${normalizedPhone.slice(0, 24)}`
    : legacyCustId
      ? `aph-${sanitizeDocId(legacyCustId, index)}`
      : undefined;

  const paymentRef = sanitizeText(rawData.saleRef ?? rawData.paymentRef ?? '', 100);
  const popUrl = sanitizeSafePopUrl(rawData.salePop ?? rawData.popUrl);
  const saleTendered = toCleanNumber(rawData.saleTendered, 0);
  const createdByName = sanitizeText(createdBy.name ?? '', 60);
  const actorEmail = sanitizeText(createdByName || 'legacy-import', 160);

  const noteParts: string[] = [];
  if (paymentRef) noteParts.push(`Ref: ${paymentRef}`);
  if (isAgent) noteParts.push('Agent / Member Stock');
  if (salePV > 0) noteParts.push(`PV: ${salePV}`);
  if (saleTendered > 0 && saleTendered !== totalAmount) {
    noteParts.push(`Tendered R${round2(saleTendered)}`);
  }
  if (createdByName) noteParts.push(`Teller: ${createdByName}`);
  const customerNote = sanitizeText(noteParts.join(' · '), 200);

  const id = `aph-sale-${sanitizeDocId(rawDocId, index)}`;

  return {
    id,
    branchId,
    source: 'in-store',
    paymentMethod,
    status,
    items: mappedItems,
    totalAmount,
    ...(customerId ? { customerId } : {}),
    ...(rawCustName ? { customerName: rawCustName } : {}),
    ...(hasPhone ? { customerPhone: normalizedPhone } : {}),
    customerNote,
    ...(popUrl ? { popUrl } : {}),
    ...(paymentRef ? { paymentRef } : {}),
    ...(salePV > 0 ? { salePV } : {}),
    ...(isAgent ? { isAgent: true } : {}),
    actorEmail,
    createdAtMs,
  };
}

export function buildSalesSummary(
  docs: RawSaleDoc[],
  sourceCollection: string
): MappedSalesSummary {
  const byId = new Map<string, PosSale>();
  let skippedCount = 0;

  docs.forEach((entry, idx) => {
    const mapped = mapSaleDocumentToPosSale(entry.id, entry.data, idx);
    if (!mapped) {
      skippedCount += 1;
      return;
    }
    byId.set(mapped.id, mapped);
  });

  const sales = Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);

  const branchBreakdown: Record<SaleBranchId, SaleBranchStats> = {
    manzini: { count: 0, completedCount: 0, totalRevenue: 0 },
    mbabane: { count: 0, completedCount: 0, totalRevenue: 0 },
    mhlaleni: { count: 0, completedCount: 0, totalRevenue: 0 },
  };

  const paymentBreakdown: Record<PosPaymentMethod, { count: number; totalRevenue: number }> = {
    cash: { count: 0, totalRevenue: 0 },
    momo: { count: 0, totalRevenue: 0 },
    card: { count: 0, totalRevenue: 0 },
    eft: { count: 0, totalRevenue: 0 },
  };

  const yearMap = new Map<string, { count: number; totalRevenue: number }>();

  let completedCount = 0;
  let cancelledCount = 0;
  let totalCompletedRevenue = 0;
  let totalUnitsSold = 0;
  let inukaSalesCount = 0;
  let withCustomerCount = 0;
  let withPopCount = 0;
  let earliest = '';
  let latest = '';

  for (const sale of sales) {
    const isCompleted = sale.status !== 'cancelled';
    if (isCompleted) {
      completedCount += 1;
      totalCompletedRevenue += sale.totalAmount;
      for (const it of sale.items) {
        totalUnitsSold += it.quantity;
      }
    } else {
      cancelledCount += 1;
    }

    branchBreakdown[sale.branchId].count += 1;
    if (isCompleted) {
      branchBreakdown[sale.branchId].completedCount += 1;
      branchBreakdown[sale.branchId].totalRevenue = round2(
        branchBreakdown[sale.branchId].totalRevenue + sale.totalAmount
      );
      paymentBreakdown[sale.paymentMethod].count += 1;
      paymentBreakdown[sale.paymentMethod].totalRevenue = round2(
        paymentBreakdown[sale.paymentMethod].totalRevenue + sale.totalAmount
      );
    }

    if (sale.salePV || sale.isAgent || sale.items.some((i) => i.isInuka)) {
      inukaSalesCount += 1;
    }
    if (sale.customerName || sale.customerPhone) {
      withCustomerCount += 1;
    }
    if (sale.popUrl) {
      withPopCount += 1;
    }

    const dateStr = formatDateInEswatini(sale.createdAtMs);
    if (dateStr) {
      if (!earliest || dateStr < earliest) earliest = dateStr;
      if (!latest || dateStr > latest) latest = dateStr;
      const yr = dateStr.slice(0, 4);
      const yrStat = yearMap.get(yr) ?? { count: 0, totalRevenue: 0 };
      yrStat.count += 1;
      if (isCompleted) {
        yrStat.totalRevenue = round2(yrStat.totalRevenue + sale.totalAmount);
      }
      yearMap.set(yr, yrStat);
    }
  }

  const yearlyBreakdown = Array.from(yearMap.entries())
    .map(([year, info]) => ({
      year,
      count: info.count,
      totalRevenue: info.totalRevenue,
    }))
    .sort((a, b) => a.year.localeCompare(b.year));

  return {
    sales,
    rawDocs: docs,
    totalDocs: docs.length,
    validCount: sales.length,
    completedCount,
    cancelledCount,
    skippedCount,
    totalCompletedRevenue: round2(totalCompletedRevenue),
    totalUnitsSold,
    inukaSalesCount,
    withCustomerCount,
    withPopCount,
    branchBreakdown,
    paymentBreakdown,
    yearlyBreakdown,
    dateRange: earliest && latest ? { earliest, latest } : null,
    sourceCollection,
  };
}

export async function fetchAndMapArabianSales(): Promise<MappedSalesSummary> {
  const { auth, db } = getArabianHutClients();
  if (!auth.currentUser) {
    throw new Error('Please sign in to the arabian-perfume-hut Firebase project first.');
  }

  // Try exact casing 'Sales' first, then fallback to 'sales' if empty
  let sourceCollection = 'Sales';
  let snapshot = await getDocs(collection(db, 'Sales'));
  if (snapshot.empty) {
    const lowerSnap = await getDocs(collection(db, 'sales'));
    if (!lowerSnap.empty) {
      snapshot = lowerSnap;
      sourceCollection = 'sales';
    }
  }

  const rawDocs: RawSaleDoc[] = snapshot.docs.map((docSnap) => ({
    id: docSnap.id,
    data: docSnap.data() as Record<string, unknown>,
  }));

  return buildSalesSummary(rawDocs, sourceCollection);
}

export function parseArabianSalesJson(rawJson: string): MappedSalesSummary {
  const parsed = JSON.parse(rawJson) as unknown;
  let entries: RawSaleDoc[] = [];

  if (Array.isArray(parsed)) {
    entries = parsed.map((row, idx) => {
      const rec = asRecord(row);
      const id = String(rec.id ?? rec.docId ?? rec.__id__ ?? `json-sale-${idx + 1}`);
      const nestedData =
        rec.data && typeof rec.data === 'object' ? asRecord(rec.data) : rec;
      return { id, data: nestedData };
    });
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if ('saleTotal' in obj || 'saleItems' in obj || 'saleShop' in obj) {
      entries = [
        {
          id: String(obj.id ?? obj.docId ?? 'json-sale-1'),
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
      'JSON must be an array of Sale documents, a single Sale object, or an ID-keyed object.'
    );
  }

  if (entries.length === 0) {
    throw new Error('No sales documents found in the pasted JSON.');
  }

  return buildSalesSummary(entries, 'JSON Import');
}
