import { PosSale, ShopCustomer } from '../types/fragrance';
import { sanitizeText } from './sanitize';
import { normalizeWhatsAppDigits } from './whatsapp';

export interface CustomerSalesMatch {
  latestSaleId: string;
  lastPurchasedPerfume: string;
  lastPurchaseAtMs: number;
  matchedOrderCount: number;
  matchedTotalSpent: number;
}

export interface EnrichedShopCustomer {
  customer: ShopCustomer;
  match?: CustomerSalesMatch;
  needsSync: boolean;
}

function normalizeNameKey(raw: string | undefined): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function isPlaceholderItemName(name: string): boolean {
  const clean = name.trim().toLowerCase();
  return !clean || clean === 'legacy in-store sale' || clean === 'fragrance purchase';
}

/**
 * Formats a concise, human-readable perfume summary from a sale's line items,
 * capped at 200 chars to satisfy Firestore `shopCustomers.lastPurchasedPerfume` rules.
 */
export function formatSalePerfumeSummary(sale: PosSale): string {
  if (!Array.isArray(sale.items) || sale.items.length === 0) return '';

  const labels: string[] = [];
  const seen = new Set<string>();

  for (const item of sale.items) {
    const rawName = sanitizeText(item.productName ?? '', 120);
    if (!rawName) continue;

    const rawSize = sanitizeText(item.size ?? '', 24);
    const showSize =
      Boolean(rawSize) &&
      rawSize.toLowerCase() !== 'standard' &&
      !rawName.toLowerCase().includes(rawSize.toLowerCase());

    const qty = Math.max(1, Math.floor(Number(item.quantity ?? 1)));
    const baseLabel = showSize ? `${rawName} (${rawSize})` : rawName;
    const fullLabel = qty > 1 ? `${baseLabel} ×${qty}` : baseLabel;
    const dedupeKey = fullLabel.toLowerCase();

    if (!seen.has(dedupeKey)) {
      seen.add(dedupeKey);
      labels.push(fullLabel);
    }
  }

  return sanitizeText(labels.join(', '), 200);
}

/**
 * Checks whether a sale has a real named perfume (not just a generic placeholder).
 */
function hasNamedPerfumeItem(sale: PosSale): boolean {
  return (
    Array.isArray(sale.items) &&
    sale.items.some((item) => !isPlaceholderItemName(String(item.productName ?? '')))
  );
}

/**
 * Fast O(S + C) matcher that links each ShopCustomer to their completed/non-cancelled
 * POS and imported historical sales by customerId, phone (exact or last 8 digits),
 * Inuka ID, or unambiguous customer name (when phones do not conflict).
 */
export function buildCustomerSalesMatchMap(
  customers: readonly ShopCustomer[],
  allSales: readonly PosSale[]
): Map<string, CustomerSalesMatch> {
  const byCustomerId = new Map<string, PosSale[]>();
  const byPhoneExact = new Map<string, PosSale[]>();
  const byPhoneLast8 = new Map<string, PosSale[]>();
  const byInukaId = new Map<string, PosSale[]>();
  const byNameNoPhone = new Map<string, PosSale[]>();
  const salePhoneCache = new Map<string, string>();

  const pushToMap = (map: Map<string, PosSale[]>, key: string, sale: PosSale) => {
    if (!key) return;
    const bucket = map.get(key);
    if (bucket) bucket.push(sale);
    else map.set(key, [sale]);
  };

  for (const sale of allSales) {
    if (sale.status === 'cancelled') continue;

    const saleCustId = (sale.customerId ?? '').trim();
    const saleDigits = normalizeWhatsAppDigits(sale.customerPhone ?? '');
    const saleLast8 = saleDigits.length >= 8 ? saleDigits.slice(-8) : '';
    const saleInuka = (sale.inukaMemberCode ?? '').trim().toLowerCase();
    const saleName = normalizeNameKey(sale.customerName);

    salePhoneCache.set(sale.id, saleDigits);

    if (saleCustId) pushToMap(byCustomerId, saleCustId, sale);
    if (saleDigits.length >= 6) pushToMap(byPhoneExact, saleDigits, sale);
    if (saleLast8) pushToMap(byPhoneLast8, saleLast8, sale);
    if (saleInuka) pushToMap(byInukaId, saleInuka, sale);
    if (!saleDigits && saleName.length >= 3) {
      pushToMap(byNameNoPhone, saleName, sale);
    }
  }

  // Count how many customers share each normalized name so we avoid false name-only collisions
  const customerNameCounts = new Map<string, number>();
  for (const c of customers) {
    const key = normalizeNameKey(c.fullName);
    if (key.length >= 3) {
      customerNameCounts.set(key, (customerNameCounts.get(key) ?? 0) + 1);
    }
  }

  const result = new Map<string, CustomerSalesMatch>();

  for (const customer of customers) {
    const custId = customer.id;
    const custDigits = normalizeWhatsAppDigits(customer.whatsappNumber);
    const custLast8 = custDigits.length >= 8 ? custDigits.slice(-8) : '';
    const custInuka = (customer.inukaId ?? '').trim().toLowerCase();
    const custName = normalizeNameKey(customer.fullName);

    const matchedById = new Map<string, PosSale>();

    const phonesConflict = (sale: PosSale): boolean => {
      const sDigits = salePhoneCache.get(sale.id) ?? '';
      if (!custDigits || !sDigits) return false;
      if (custDigits === sDigits) return false;
      if (custLast8 && sDigits.length >= 8 && sDigits.slice(-8) === custLast8) return false;
      return true;
    };

    const addBucket = (bucket: PosSale[] | undefined, checkPhoneConflict: boolean) => {
      if (!bucket) return;
      for (const sale of bucket) {
        if (matchedById.has(sale.id)) continue;
        if (checkPhoneConflict && phonesConflict(sale)) continue;
        matchedById.set(sale.id, sale);
      }
    };

    // 1. Exact customerId match
    addBucket(byCustomerId.get(custId), false);

    // 2. Phone exact and last-8-digit match
    if (custDigits.length >= 6) {
      addBucket(byPhoneExact.get(custDigits), false);
    }
    if (custLast8) {
      addBucket(byPhoneLast8.get(custLast8), false);
    }

    // 3. Inuka member ID match (only if phones don't conflict)
    if (custInuka) {
      addBucket(byInukaId.get(custInuka), true);
    }

    // 4. Exact customer name fallback for sales without phone (only if unique customer name)
    if (custName.length >= 3 && (customerNameCounts.get(custName) ?? 0) === 1) {
      addBucket(byNameNoPhone.get(custName), true);
    }

    if (matchedById.size === 0) continue;

    let latestSale: PosSale | null = null;
    let latestNamedSale: PosSale | null = null;
    let matchedTotalSpent = 0;

    for (const sale of matchedById.values()) {
      matchedTotalSpent += Number(sale.totalAmount) || 0;
      const saleTime = Number(sale.createdAtMs) || 0;

      if (!latestSale || saleTime > (latestSale.createdAtMs || 0)) {
        latestSale = sale;
      }

      if (hasNamedPerfumeItem(sale)) {
        if (!latestNamedSale || saleTime > (latestNamedSale.createdAtMs || 0)) {
          latestNamedSale = sale;
        }
      }
    }

    if (!latestSale) continue;

    const perfumeSource = latestNamedSale ?? latestSale;
    const lastPurchasedPerfume = formatSalePerfumeSummary(perfumeSource);
    if (!lastPurchasedPerfume) continue;

    result.set(custId, {
      latestSaleId: latestSale.id,
      lastPurchasedPerfume,
      lastPurchaseAtMs: Number(latestSale.createdAtMs) || 0,
      matchedOrderCount: matchedById.size,
      matchedTotalSpent: Math.round(matchedTotalSpent * 100) / 100,
    });
  }

  return result;
}

/**
 * Merges a stored ShopCustomer record with its matched sales summary for live display
 * and determines whether the Firestore customer document needs to be synced/updated.
 */
export function enrichCustomerWithSalesMatch(
  customer: ShopCustomer,
  match: CustomerSalesMatch | undefined
): EnrichedShopCustomer {
  if (!match) {
    return { customer, needsSync: false };
  }

  const storedPerfume = (customer.lastPurchasedPerfume ?? '').trim();
  const storedLastAt = Number(customer.lastPurchaseAtMs ?? 0);
  const useMatchedPerfume =
    Boolean(match.lastPurchasedPerfume) &&
    (!storedPerfume || match.lastPurchaseAtMs >= storedLastAt);

  const effectivePerfume = useMatchedPerfume ? match.lastPurchasedPerfume : storedPerfume;
  const effectiveLastPurchaseAtMs = Math.max(storedLastAt, match.lastPurchaseAtMs);
  const effectiveTotalPurchases = Math.min(
    100000,
    Math.max(customer.totalPurchases || 0, match.matchedOrderCount)
  );
  const effectiveTotalSpent = Math.min(
    100000000,
    Math.max(customer.totalSpent || 0, match.matchedTotalSpent)
  );

  const needsSync =
    effectivePerfume !== storedPerfume ||
    effectiveLastPurchaseAtMs > storedLastAt ||
    effectiveTotalPurchases > (customer.totalPurchases || 0) ||
    effectiveTotalSpent > (customer.totalSpent || 0) + 0.01;

  if (!needsSync) {
    return { customer, match, needsSync: false };
  }

  return {
    customer: {
      ...customer,
      lastPurchasedPerfume: effectivePerfume,
      lastPurchaseAtMs: effectiveLastPurchaseAtMs,
      totalPurchases: effectiveTotalPurchases,
      totalSpent: effectiveTotalSpent,
    },
    match,
    needsSync: true,
  };
}
