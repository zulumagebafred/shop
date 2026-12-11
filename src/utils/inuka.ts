import { FragranceProduct, PosSaleItem } from '../types/fragrance';

export function isInukaFragrance(
  product?: Pick<FragranceProduct, 'brand' | 'name' | 'isInukaProduct'> | null
): boolean {
  if (!product) return false;
  if (product.isInukaProduct) return true;
  const brand = String(product.brand ?? '').toLowerCase();
  const name = String(product.name ?? '').toLowerCase();
  return brand.includes('inuka') || name.includes('inuka');
}

export function normalizeInukaMemberCode(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 40);
}

export function isValidInukaMemberCode(raw: string): boolean {
  const clean = normalizeInukaMemberCode(raw);
  return clean.length >= 3;
}

export function getInukaMemberStockPrice(
  product: FragranceProduct | undefined | null,
  sizeLabel: string
): number | null {
  if (!product || !isInukaFragrance(product)) return null;
  const normalizedTarget = sizeLabel.trim().toLowerCase();
  const matched =
    product.sizes.find((s) => s.size.trim().toLowerCase() === normalizedTarget) ??
    product.sizes.find((s) => s.available);
  if (!matched) return null;
  if (
    typeof matched.stockPrice === 'number' &&
    Number.isFinite(matched.stockPrice) &&
    matched.stockPrice >= 0
  ) {
    return matched.stockPrice;
  }
  return null;
}

export function isPosSaleItemInuka(
  item: PosSaleItem,
  inukaProductIds?: Set<string>
): boolean {
  if (item.isInuka) return true;
  if (item.priceTier === 'inuka-member-stock') return true;
  if (inukaProductIds && inukaProductIds.has(item.productId)) return true;
  return String(item.productName ?? '').toLowerCase().includes('inuka');
}
