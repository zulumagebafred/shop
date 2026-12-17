import { collection, getDocs } from 'firebase/firestore';
import { CustomerBranchId, ShopCustomer } from '../types/fragrance';
import {
  getArabianHutClients,
  getArabianHutCurrentUser,
  signInArabianHutWithEmail,
  signInArabianHutWithGoogle,
  signOutArabianHut,
  subscribeArabianHutAuth,
} from './arabianStockImport';
import { sanitizeText } from './sanitize';
import { hasWhatsAppNumber, normalizeWhatsAppDigits } from './whatsapp';

export {
  getArabianHutCurrentUser,
  signInArabianHutWithEmail,
  signInArabianHutWithGoogle,
  signOutArabianHut,
  subscribeArabianHutAuth,
};

export interface BranchCustomerBreakdown {
  total: number;
  withWhatsApp: number;
  withoutWhatsApp: number;
}

export interface MappedCustomersSummary {
  customers: ShopCustomer[];
  totalDocs: number;
  uniqueCustomers: number;
  mergedDuplicatesCount: number;
  manziniCount: number;
  mbabaneCount: number;
  mhlaleniCount: number;
  withWhatsAppCount: number;
  withoutWhatsAppCount: number;
  withInukaIdCount: number;
  totalSpendAmount: number;
  branchBreakdown: Record<CustomerBranchId, BranchCustomerBreakdown>;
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
    .slice(0, 110);
  return cleaned || `aph-cust-${fallbackIndex + 1}`;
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
    const parsed = Date.parse(trimmed);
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

function mapShopToBranch(rawShop: unknown): CustomerBranchId {
  const clean = String(rawShop ?? '').trim().toLowerCase();
  if (clean.includes('mhlaleni') || clean.startsWith('mhla')) {
    return 'mhlaleni';
  }
  if (clean.includes('mbabane') || clean.startsWith('mba')) {
    return 'mbabane';
  }
  return 'manzini';
}

function normalizeGender(rawGender: unknown): string {
  const clean = sanitizeText(rawGender, 30);
  if (!clean) return '';
  const lower = clean.toLowerCase();
  if (lower === 'm' || lower === 'male') return 'Male';
  if (lower === 'f' || lower === 'female') return 'Female';
  return clean;
}

export function mapCustomerDocumentToShopCustomer(
  rawDocId: string,
  rawData: Record<string, unknown>,
  index: number
): ShopCustomer {
  const nowMs = Date.now();
  const createdBy = asRecord(rawData.createdBy);
  const updatedBy = asRecord(rawData.updatedBy);

  const rawPhone = String(
    rawData.custPhone ?? rawData.whatsappNumber ?? rawData.phone ?? ''
  ).trim();
  const normalizedPhone = normalizeWhatsAppDigits(rawPhone).slice(0, 32);
  const hasPhoneDigits = normalizedPhone.length >= 6;
  const hasWhatsApp = hasWhatsAppNumber(normalizedPhone);

  const rawName = sanitizeText(
    rawData.custName ?? rawData.fullName ?? rawData.name ?? '',
    120
  );
  const fullName =
    rawName ||
    (hasPhoneDigits ? `Customer ${normalizedPhone.slice(-8)}` : `Customer #${index + 1}`);

  const preferredBranch = mapShopToBranch(
    rawData.custShop ?? rawData.preferredBranch ?? rawData.branch
  );

  const rawAmount = toCleanNumber(rawData.custAmount ?? rawData.totalSpent, 0);
  const totalSpent = Math.min(
    100000000,
    Math.max(0, Math.round(rawAmount * 100) / 100)
  );
  const rawPurchases = toCleanNumber(rawData.totalPurchases, -1);
  const totalPurchases =
    rawPurchases >= 0
      ? Math.min(100000, Math.floor(rawPurchases))
      : totalSpent > 0
        ? 1
        : 0;

  const gender = normalizeGender(rawData.custGender ?? rawData.gender);
  const location = sanitizeText(rawData.custLocation ?? rawData.location ?? '', 120);
  const inukaId = sanitizeText(rawData.inukaID ?? rawData.inukaId ?? '', 60);

  const createdAtMs = parseTimestampMs(rawData.createdAt ?? rawData.createdAtMs, nowMs);
  const updatedAtMs = parseTimestampMs(
    rawData.updatedAt ?? rawData.updatedAtMs,
    createdAtMs
  );
  const lastPurchaseAtMs =
    rawData.lastPurchaseAtMs !== undefined
      ? parseTimestampMs(rawData.lastPurchaseAtMs, 0)
      : totalSpent > 0
        ? updatedAtMs || createdAtMs
        : 0;

  const createdByName = sanitizeText(createdBy.name, 60);
  const updatedByName = sanitizeText(updatedBy.name, 60);
  const existingNote = sanitizeText(rawData.notes ?? '', 300);

  const staffTrailParts: string[] = [];
  if (createdByName) staffTrailParts.push(`Added by ${createdByName}`);
  if (updatedByName && updatedByName.toLowerCase() !== createdByName.toLowerCase()) {
    staffTrailParts.push(`Updated by ${updatedByName}`);
  }
  const staffTrail = staffTrailParts.join(' · ');
  const combinedNotes = sanitizeText(
    existingNote && staffTrail
      ? `${existingNote} (${staffTrail})`
      : existingNote || staffTrail,
    400
  );

  const id = hasPhoneDigits
    ? `cust-${normalizedPhone.slice(0, 24)}`
    : `aph-${sanitizeDocId(rawDocId, index)}`;

  return {
    id,
    fullName,
    whatsappNumber: hasPhoneDigits ? normalizedPhone : '',
    preferredBranch,
    whatsappOptIn:
      typeof rawData.whatsappOptIn === 'boolean'
        ? rawData.whatsappOptIn && hasWhatsApp
        : hasWhatsApp,
    totalPurchases,
    totalSpent,
    lastPurchasedPerfume: sanitizeText(rawData.lastPurchasedPerfume ?? '', 200),
    lastPurchaseAtMs,
    lastMessagedAtMs: parseTimestampMs(rawData.lastMessagedAtMs, 0),
    ...(gender ? { gender } : {}),
    ...(location ? { location } : {}),
    ...(inukaId ? { inukaId } : {}),
    notes: combinedNotes,
    createdAtMs,
    updatedAtMs,
  };
}

export function buildCustomersSummary(
  docs: Array<{ id: string; data: Record<string, unknown> }>,
  sourceCollection: string
): MappedCustomersSummary {
  const byId = new Map<string, ShopCustomer>();
  let mergedDuplicatesCount = 0;

  docs.forEach((entry, idx) => {
    const mapped = mapCustomerDocumentToShopCustomer(entry.id, entry.data, idx);
    const existing = byId.get(mapped.id);
    if (!existing) {
      byId.set(mapped.id, mapped);
      return;
    }

    mergedDuplicatesCount += 1;
    const useIncomingAsNewer = mapped.updatedAtMs >= existing.updatedAtMs;
    const primary = useIncomingAsNewer ? mapped : existing;
    const secondary = useIncomingAsNewer ? existing : mapped;

    byId.set(mapped.id, {
      ...primary,
      fullName:
        primary.fullName && !primary.fullName.startsWith('Customer ')
          ? primary.fullName
          : secondary.fullName || primary.fullName,
      whatsappNumber: primary.whatsappNumber || secondary.whatsappNumber,
      preferredBranch: primary.preferredBranch || secondary.preferredBranch,
      whatsappOptIn: primary.whatsappOptIn || secondary.whatsappOptIn,
      totalPurchases: Math.min(
        100000,
        existing.totalPurchases + mapped.totalPurchases
      ),
      totalSpent: Math.min(
        100000000,
        Math.round((existing.totalSpent + mapped.totalSpent) * 100) / 100
      ),
      lastPurchasedPerfume:
        primary.lastPurchasedPerfume || secondary.lastPurchasedPerfume,
      lastPurchaseAtMs: Math.max(
        existing.lastPurchaseAtMs,
        mapped.lastPurchaseAtMs
      ),
      lastMessagedAtMs: Math.max(
        existing.lastMessagedAtMs,
        mapped.lastMessagedAtMs
      ),
      ...(primary.gender || secondary.gender
        ? { gender: primary.gender || secondary.gender }
        : {}),
      ...(primary.location || secondary.location
        ? { location: primary.location || secondary.location }
        : {}),
      ...(primary.inukaId || secondary.inukaId
        ? { inukaId: primary.inukaId || secondary.inukaId }
        : {}),
      notes: primary.notes || secondary.notes,
      createdAtMs: Math.min(existing.createdAtMs, mapped.createdAtMs),
      updatedAtMs: Math.max(existing.updatedAtMs, mapped.updatedAtMs),
    });
  });

  const customers = Array.from(byId.values()).sort(
    (a, b) =>
      b.totalSpent - a.totalSpent ||
      b.updatedAtMs - a.updatedAtMs ||
      a.fullName.localeCompare(b.fullName)
  );

  const branchBreakdown: Record<CustomerBranchId, BranchCustomerBreakdown> = {
    manzini: { total: 0, withWhatsApp: 0, withoutWhatsApp: 0 },
    mbabane: { total: 0, withWhatsApp: 0, withoutWhatsApp: 0 },
    mhlaleni: { total: 0, withWhatsApp: 0, withoutWhatsApp: 0 },
  };

  let withWhatsAppCount = 0;
  let withoutWhatsAppCount = 0;
  let withInukaIdCount = 0;
  let totalSpendAmount = 0;

  for (const c of customers) {
    const branchKey: CustomerBranchId =
      c.preferredBranch === 'mbabane'
        ? 'mbabane'
        : c.preferredBranch === 'mhlaleni'
          ? 'mhlaleni'
          : 'manzini';
    const hasWA = hasWhatsAppNumber(c.whatsappNumber);

    branchBreakdown[branchKey].total += 1;
    if (hasWA) {
      branchBreakdown[branchKey].withWhatsApp += 1;
      withWhatsAppCount += 1;
    } else {
      branchBreakdown[branchKey].withoutWhatsApp += 1;
      withoutWhatsAppCount += 1;
    }
    if (c.inukaId) withInukaIdCount += 1;
    totalSpendAmount += c.totalSpent;
  }

  return {
    customers,
    totalDocs: docs.length,
    uniqueCustomers: customers.length,
    mergedDuplicatesCount,
    manziniCount: branchBreakdown.manzini.total,
    mbabaneCount: branchBreakdown.mbabane.total,
    mhlaleniCount: branchBreakdown.mhlaleni.total,
    withWhatsAppCount,
    withoutWhatsAppCount,
    withInukaIdCount,
    totalSpendAmount: Math.round(totalSpendAmount * 100) / 100,
    branchBreakdown,
    sourceCollection,
  };
}

export async function fetchAndMapArabianCustomers(): Promise<MappedCustomersSummary> {
  const { auth, db } = getArabianHutClients();
  if (!auth.currentUser) {
    throw new Error('Please sign in to the arabian-perfume-hut Firebase project first.');
  }

  // Try exact casing 'Customers' first, then fallback to 'customers' if empty
  let sourceCollection = 'Customers';
  let snapshot = await getDocs(collection(db, 'Customers'));
  if (snapshot.empty) {
    const lowerSnap = await getDocs(collection(db, 'customers'));
    if (!lowerSnap.empty) {
      snapshot = lowerSnap;
      sourceCollection = 'customers';
    }
  }

  const rawDocs = snapshot.docs.map((docSnap) => ({
    id: docSnap.id,
    data: docSnap.data() as Record<string, unknown>,
  }));

  return buildCustomersSummary(rawDocs, sourceCollection);
}

export function parseArabianCustomersJson(rawJson: string): MappedCustomersSummary {
  const parsed = JSON.parse(rawJson) as unknown;
  let entries: Array<{ id: string; data: Record<string, unknown> }> = [];

  if (Array.isArray(parsed)) {
    entries = parsed.map((row, idx) => {
      const rec = asRecord(row);
      const id = String(rec.id ?? rec.docId ?? rec.__id__ ?? `json-cust-${idx + 1}`);
      const nestedData =
        rec.data && typeof rec.data === 'object' ? asRecord(rec.data) : rec;
      return { id, data: nestedData };
    });
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    entries = Object.entries(obj).map(([key, val]) => ({
      id: key,
      data: asRecord(val),
    }));
  } else {
    throw new Error(
      'JSON must be an array of Customer documents or an ID-keyed object.'
    );
  }

  if (entries.length === 0) {
    throw new Error('No customer documents found in the pasted JSON.');
  }

  return buildCustomersSummary(entries, 'JSON Import');
}
