import {
  BasketItem,
  BasketPriceDelta,
  BasketRevalidationResult,
  BottleSize,
  ComboDeal,
  Coupon,
  FragranceProduct,
  GiftHamper,
  InfluencerReferral,
  PriceRangeFilter,
  PublicReferral,
  SizeOption,
  SpecialDiscountType,
  WeeklyFiveMlSpecial,
} from '../types/fragrance';

export const DECANT_MAX_ML = 22;

export interface AutoDecantPriceTier {
  label: string;
  minBottlePrice: number;
  maxBottlePrice: number;
  price5ml: number;
  price10ml: number;
  price22ml: number;
}

export const AUTO_DECANT_PRICE_TIERS: AutoDecantPriceTier[] = [
  {
    label: 'E250–E350',
    minBottlePrice: 200,
    maxBottlePrice: 355,
    price5ml: 30,
    price10ml: 60,
    price22ml: 120,
  },
  {
    label: 'E360–E450',
    minBottlePrice: 356,
    maxBottlePrice: 455,
    price5ml: 40,
    price10ml: 70,
    price22ml: 140,
  },
  {
    label: 'E460–E650',
    minBottlePrice: 456,
    maxBottlePrice: 655,
    price5ml: 50,
    price10ml: 90,
    price22ml: 180,
  },
  {
    label: 'E660–E800',
    minBottlePrice: 656,
    maxBottlePrice: 805,
    price5ml: 70,
    price10ml: 100,
    price22ml: 220,
  },
  {
    label: 'E810–E1000',
    minBottlePrice: 806,
    maxBottlePrice: 1055,
    price5ml: 100,
    price10ml: 140,
    price22ml: 300,
  },
  {
    label: 'E1110–E1500',
    minBottlePrice: 1056,
    maxBottlePrice: 1505,
    price5ml: 150,
    price10ml: 170,
    price22ml: 400,
  },
  {
    label: 'E1510–E1650+',
    minBottlePrice: 1506,
    maxBottlePrice: Number.POSITIVE_INFINITY,
    price5ml: 200,
    price10ml: 250,
    price22ml: 480,
  },
];

export function parseVolumeMl(sizeLabel: string): number {
  const match = sizeLabel.match(/\d+(?:\.\d+)?/);
  return match ? Number.parseFloat(match[0]) : 0;
}

export function getDecantPricesByBottlePrice(
  highestBottlePrice: number | null | undefined
): {
  price5ml: number;
  price10ml: number;
  price22ml: number;
  tierLabel: string;
} | null {
  if (
    highestBottlePrice === null ||
    highestBottlePrice === undefined ||
    !Number.isFinite(highestBottlePrice) ||
    highestBottlePrice < 200
  ) {
    return null;
  }

  for (const tier of AUTO_DECANT_PRICE_TIERS) {
    if (highestBottlePrice <= tier.maxBottlePrice) {
      return {
        price5ml: tier.price5ml,
        price10ml: tier.price10ml,
        price22ml: tier.price22ml,
        tierLabel: tier.label,
      };
    }
  }

  const topTier = AUTO_DECANT_PRICE_TIERS[AUTO_DECANT_PRICE_TIERS.length - 1];
  return {
    price5ml: topTier.price5ml,
    price10ml: topTier.price10ml,
    price22ml: topTier.price22ml,
    tierLabel: topTier.label,
  };
}

export function getHighestBottleSizeWithPrice(
  sizes?: SizeOption[] | null
): SizeOption | null {
  if (!sizes || sizes.length === 0) return null;
  const fullPricedAvailable = sizes.filter(
    (s) =>
      parseVolumeMl(s.size) > DECANT_MAX_ML &&
      s.available &&
      s.price !== null &&
      Number.isFinite(s.price) &&
      s.price > 0
  );
  const fullPricedAny = sizes.filter(
    (s) =>
      parseVolumeMl(s.size) > DECANT_MAX_ML &&
      s.price !== null &&
      Number.isFinite(s.price) &&
      s.price > 0
  );
  const pool =
    fullPricedAvailable.length > 0 ? fullPricedAvailable : fullPricedAny;
  if (pool.length === 0) return null;

  return pool.reduce((best, cur) => {
    const bestMl = parseVolumeMl(best.size);
    const curMl = parseVolumeMl(cur.size);
    if (curMl !== bestMl) return curMl > bestMl ? cur : best;
    return (cur.price ?? 0) > (best.price ?? 0) ? cur : best;
  }, pool[0]);
}

export function applyAutoDecantsByHighestSize(
  sizes: SizeOption[],
  options?: { overwriteExisting?: boolean }
): {
  sizes: SizeOption[];
  changed: boolean;
  tierLabel: string | null;
  highestSize: SizeOption | null;
} {
  const overwriteExisting = options?.overwriteExisting !== false;
  const highestSize = getHighestBottleSizeWithPrice(sizes);
  if (!highestSize || highestSize.price === null) {
    return { sizes, changed: false, tierLabel: null, highestSize: null };
  }

  const tier = getDecantPricesByBottlePrice(highestSize.price);
  if (!tier) {
    return { sizes, changed: false, tierLabel: null, highestSize };
  }

  const targetDecants: Array<{ label: string; price: number }> = [
    { label: '5ml', price: tier.price5ml },
    { label: '10ml', price: tier.price10ml },
    { label: '22ml', price: tier.price22ml },
  ];

  const nextSizes = sizes.map((s) => ({ ...s }));
  let changed = false;

  for (const dec of targetDecants) {
    const existingIdx = nextSizes.findIndex(
      (s) => s.size.trim().toLowerCase() === dec.label
    );
    if (existingIdx === -1) {
      nextSizes.push({
        size: dec.label,
        price: dec.price,
        available: true,
      });
      changed = true;
    } else {
      const existing = nextSizes[existingIdx];
      const missingOrZero =
        !existing.available || existing.price === null || existing.price <= 0;
      if (overwriteExisting || missingOrZero) {
        if (existing.price !== dec.price || !existing.available) {
          nextSizes[existingIdx] = {
            ...existing,
            size: dec.label,
            price: dec.price,
            available: true,
          };
          changed = true;
        }
      }
    }
  }

  const sorted = nextSizes
    .sort((a, b) => parseVolumeMl(a.size) - parseVolumeMl(b.size))
    .slice(0, 12);

  return {
    sizes: sorted,
    changed,
    tierLabel: tier.tierLabel,
    highestSize,
  };
}

export function normalizeSpecialSizes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const clean = entry.trim().slice(0, 24);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 12) break;
  }
  return out;
}

/**
 * Returns the single full-bottle size (> 22ml) eligible for Perfumes on Special:
 * always the highest ml size (never decants like 5ml, 10ml, or 22ml).
 */
export function getSpecialTargetSizeOption(
  sizes?: SizeOption[] | null
): SizeOption | null {
  if (!sizes || sizes.length === 0) return null;
  const fullBottles = sizes.filter((s) => parseVolumeMl(s.size) > DECANT_MAX_ML);
  if (fullBottles.length === 0) return null;
  const availablePriced = fullBottles.filter((s) => s.available && s.price !== null);
  const availableOnly = fullBottles.filter((s) => s.available);
  const pool =
    availablePriced.length > 0
      ? availablePriced
      : availableOnly.length > 0
      ? availableOnly
      : fullBottles;

  return pool.reduce((best, cur) => {
    const bestMl = parseVolumeMl(best.size);
    const curMl = parseVolumeMl(cur.size);
    if (curMl !== bestMl) return curMl > bestMl ? cur : best;
    return (cur.price ?? 0) > (best.price ?? 0) ? cur : best;
  }, pool[0]);
}

export function getSpecialTargetSizeLabel(
  sizes?: SizeOption[] | null
): string | null {
  return getSpecialTargetSizeOption(sizes)?.size ?? null;
}

export function doesSpecialApplyToSize(
  onSpecial?: boolean,
  productSizes?: SizeOption[] | null,
  sizeLabel?: string | null
): boolean {
  if (!onSpecial || !sizeLabel) return false;
  const targetMl = parseVolumeMl(sizeLabel);
  // Decants (5ml, 10ml, 22ml) are never discounted by Perfumes on Special
  if (targetMl <= DECANT_MAX_ML) return false;

  if (productSizes && productSizes.length > 0) {
    const highestFullBottle = getSpecialTargetSizeOption(productSizes);
    if (!highestFullBottle) return false;
    return (
      highestFullBottle.size.trim().toLowerCase() ===
      sizeLabel.trim().toLowerCase()
    );
  }

  return targetMl > DECANT_MAX_ML;
}

export function getEffectiveUnitPrice(
  rawPrice: number | null,
  onSpecial?: boolean,
  specialDiscountPercent?: number,
  specialDiscountType: SpecialDiscountType = 'percentage',
  specialDiscountAmount?: number,
  sizeLabel?: string | null,
  productSizes?: SizeOption[] | null
): number | null {
  if (rawPrice === null || Number.isNaN(rawPrice)) return null;
  if (!onSpecial) {
    return rawPrice;
  }
  if (sizeLabel) {
    if (!doesSpecialApplyToSize(onSpecial, productSizes, sizeLabel)) {
      return rawPrice;
    }
  }
  if (specialDiscountType === 'fixed') {
    const amount = Number(specialDiscountAmount ?? 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      return rawPrice;
    }
    if (rawPrice <= amount) {
      return rawPrice;
    }
    return Math.max(1, Math.round((rawPrice - amount) * 100) / 100);
  }
  if (!specialDiscountPercent || specialDiscountPercent <= 0) {
    return rawPrice;
  }
  const clamped = Math.min(90, Math.max(0, specialDiscountPercent));
  return Math.max(0, Math.round(rawPrice * (1 - clamped / 100) * 100) / 100);
}

export function formatSpecialDiscountTag(
  onSpecial?: boolean,
  specialDiscountPercent?: number,
  specialDiscountType: SpecialDiscountType = 'percentage',
  specialDiscountAmount?: number
): string {
  if (!onSpecial) return '';
  if (specialDiscountType === 'fixed') {
    const amount = Number(specialDiscountAmount ?? 0);
    if (Number.isFinite(amount) && amount > 0) {
      const formatted = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
      return `-R${formatted}`;
    }
    return '';
  }
  const pct = Number(specialDiscountPercent ?? 0);
  if (Number.isFinite(pct) && pct > 0) {
    return `-${pct}%`;
  }
  return '';
}

export function getHighestAvailableSize(product: FragranceProduct): SizeOption | null {
  const available = product.sizes.filter((s) => s.available);
  if (available.length === 0) return product.sizes[0] ?? null;

  return available.reduce((best, cur) => {
    const bestMl = parseVolumeMl(best.size);
    const curMl = parseVolumeMl(cur.size);
    if (curMl !== bestMl) return curMl > bestMl ? cur : best;
    return (cur.price ?? 0) > (best.price ?? 0) ? cur : best;
  }, available[0]);
}

export function getProductPriceSummary(product: FragranceProduct): {
  minOriginal: number | null;
  maxOriginal: number | null;
  minEffective: number | null;
  maxEffective: number | null;
  highestOriginal: number | null;
  highestEffective: number | null;
  highestSize: string | null;
  hasDiscount: boolean;
  hasAnyDiscount: boolean;
  discountedSizes: string[];
  specialTargetOption: {
    size: string;
    originalPrice: number;
    effectivePrice: number;
  } | null;
  pricedCount: number;
} {
  const availableSizes = product.sizes.filter((s) => s.available && s.price !== null);
  if (availableSizes.length === 0) {
    return {
      minOriginal: null,
      maxOriginal: null,
      minEffective: null,
      maxEffective: null,
      highestOriginal: null,
      highestEffective: null,
      highestSize: null,
      hasDiscount: false,
      hasAnyDiscount: false,
      discountedSizes: [],
      specialTargetOption: null,
      pricedCount: 0,
    };
  }

  const evaluated = availableSizes.map((s) => {
    const originalPrice = s.price as number;
    const effectivePrice = getEffectiveUnitPrice(
      originalPrice,
      product.onSpecial,
      product.specialDiscountPercent,
      product.specialDiscountType,
      product.specialDiscountAmount,
      s.size,
      product.sizes
    ) as number;
    return {
      option: s,
      size: s.size,
      originalPrice,
      effectivePrice,
      hasDiscount: Boolean(product.onSpecial) && effectivePrice < originalPrice,
      ml: parseVolumeMl(s.size),
    };
  });

  const originals = evaluated.map((e) => e.originalPrice);
  const effectives = evaluated.map((e) => e.effectivePrice);

  const highestEval = evaluated.reduce((best, cur) => {
    if (cur.ml !== best.ml) return cur.ml > best.ml ? cur : best;
    return cur.originalPrice > best.originalPrice ? cur : best;
  }, evaluated[0]);

  const discountedList = evaluated.filter((e) => e.hasDiscount);
  const specialTargetEval =
    discountedList.length > 0
      ? discountedList.reduce((best, cur) => {
          if (cur.ml !== best.ml) return cur.ml > best.ml ? cur : best;
          return cur.originalPrice > best.originalPrice ? cur : best;
        }, discountedList[0])
      : null;

  const highestOriginal = highestEval.originalPrice;
  const highestEffective = highestEval.effectivePrice;

  const minOriginal = Math.min(...originals);
  const maxOriginal = Math.max(...originals);
  const minEffective = Math.min(...effectives);
  const maxEffective = Math.max(...effectives);
  const hasDiscount = highestEval.hasDiscount;

  return {
    minOriginal,
    maxOriginal,
    minEffective,
    maxEffective,
    highestOriginal,
    highestEffective,
    highestSize: highestEval.size,
    hasDiscount,
    hasAnyDiscount: discountedList.length > 0,
    discountedSizes: discountedList.map((d) => d.size),
    specialTargetOption: specialTargetEval
      ? {
          size: specialTargetEval.size,
          originalPrice: specialTargetEval.originalPrice,
          effectivePrice: specialTargetEval.effectivePrice,
        }
      : null,
    pricedCount: availableSizes.length,
  };
}

export function doesPriceMatchRange(
  price: number | null,
  priceRange: PriceRangeFilter
): boolean {
  if (priceRange === 'all') return true;
  if (price === null || !Number.isFinite(price)) return false;
  if (priceRange === 'under-300') return price <= 300;
  if (priceRange === 'under-500') return price <= 500;
  if (priceRange === 'under-800') return price <= 800;
  return price > 800;
}

export function getBestPriceOptionForRange(
  product: FragranceProduct,
  priceRange: PriceRangeFilter,
  sizeFilter: BottleSize | 'All' = 'All'
): {
  size: string;
  originalPrice: number;
  effectivePrice: number;
  hasDiscount: boolean;
} | null {
  if (priceRange === 'all') return null;

  const normalizedSize =
    sizeFilter && sizeFilter !== 'All' ? sizeFilter.trim().toLowerCase() : null;

  const candidates = product.sizes
    .filter((s) => {
      if (!s.available || s.price === null) return false;
      if (normalizedSize && s.size.trim().toLowerCase() !== normalizedSize) {
        return false;
      }
      return true;
    })
    .map((s) => {
      const originalPrice = s.price as number;
      const effectivePrice = getEffectiveUnitPrice(
        originalPrice,
        product.onSpecial,
        product.specialDiscountPercent,
        product.specialDiscountType,
        product.specialDiscountAmount,
        s.size,
        product.sizes
      ) as number;
      return {
        size: s.size,
        originalPrice,
        effectivePrice,
        hasDiscount: effectivePrice < originalPrice,
        ml: parseVolumeMl(s.size),
      };
    })
    .filter((entry) => doesPriceMatchRange(entry.effectivePrice, priceRange));

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    if (b.ml !== a.ml) return b.ml - a.ml;
    return b.effectivePrice - a.effectivePrice;
  });

  const best = candidates[0];
  return {
    size: best.size,
    originalPrice: best.originalPrice,
    effectivePrice: best.effectivePrice,
    hasDiscount: best.hasDiscount,
  };
}

export function matchesPriceRange(
  product: FragranceProduct,
  priceRange: PriceRangeFilter,
  sizeFilter: BottleSize | 'All' = 'All'
): boolean {
  if (priceRange === 'all') return true;
  return getBestPriceOptionForRange(product, priceRange, sizeFilter) !== null;
}

export function getSizeEffectivePrice(
  product: FragranceProduct,
  sizeOption: SizeOption | null
): {
  originalPrice: number | null;
  effectivePrice: number | null;
  hasDiscount: boolean;
} {
  if (!sizeOption || sizeOption.price === null) {
    return { originalPrice: null, effectivePrice: null, hasDiscount: false };
  }
  const effectivePrice = getEffectiveUnitPrice(
    sizeOption.price,
    product.onSpecial,
    product.specialDiscountPercent,
    product.specialDiscountType,
    product.specialDiscountAmount,
    sizeOption.size,
    product.sizes
  );
  return {
    originalPrice: sizeOption.price,
    effectivePrice,
    hasDiscount: effectivePrice !== null && effectivePrice < sizeOption.price,
  };
}

export interface CouponCalculation {
  subtotal: number;
  eligibleSubtotal: number;
  discountAmount: number;
  finalTotal: number;
  valid: boolean;
  errorReason?: string;
}

export function calculateCouponDiscount(
  items: BasketItem[],
  coupon: Coupon | null
): CouponCalculation {
  const subtotal = items.reduce(
    (sum, item) => sum + (item.unitPrice ?? 0) * item.quantity,
    0
  );

  if (!coupon) {
    return {
      subtotal,
      eligibleSubtotal: subtotal,
      discountAmount: 0,
      finalTotal: subtotal,
      valid: false,
    };
  }

  if (!coupon.active) {
    return {
      subtotal,
      eligibleSubtotal: 0,
      discountAmount: 0,
      finalTotal: subtotal,
      valid: false,
      errorReason: `Coupon "${coupon.code}" is currently paused.`,
    };
  }

  const isFullBottleSize = (rawSize: string): boolean => {
    const match = rawSize.match(/\d+(?:\.\d+)?/);
    if (!match) return false;
    return Number(match[0]) >= 30;
  };

  const eligibleItems = items.filter((item) => {
    if (coupon.appliesTo === 'specials') return Boolean(item.onSpecial);
    if (coupon.appliesTo === 'full-bottles') return isFullBottleSize(item.size);
    return true;
  });

  const eligibleSubtotal = eligibleItems.reduce(
    (sum, item) => sum + (item.unitPrice ?? 0) * item.quantity,
    0
  );

  if (eligibleItems.length === 0 || eligibleSubtotal <= 0) {
    const scopeLabel =
      coupon.appliesTo === 'specials'
        ? 'items currently on Special'
        : 'full bottles (30ml+)';
    return {
      subtotal,
      eligibleSubtotal: 0,
      discountAmount: 0,
      finalTotal: subtotal,
      valid: false,
      errorReason: `Coupon "${coupon.code}" applies only to ${scopeLabel}.`,
    };
  }

  if (coupon.minOrderAmount > 0 && subtotal < coupon.minOrderAmount) {
    return {
      subtotal,
      eligibleSubtotal,
      discountAmount: 0,
      finalTotal: subtotal,
      valid: false,
      errorReason: `Minimum order of R${coupon.minOrderAmount.toFixed(2)} required for "${coupon.code}".`,
    };
  }

  let rawDiscount = 0;
  if (coupon.discountType === 'percentage') {
    rawDiscount = (eligibleSubtotal * coupon.discountValue) / 100;
  } else {
    rawDiscount = coupon.discountValue;
  }

  const discountAmount = Math.min(
    eligibleSubtotal,
    Math.round(rawDiscount * 100) / 100
  );
  const finalTotal = Math.max(
    0,
    Math.round((subtotal - discountAmount) * 100) / 100
  );

  return {
    subtotal,
    eligibleSubtotal,
    discountAmount,
    finalTotal,
    valid: true,
  };
}

export interface ReferralBenefitCalculation {
  discountAmount: number;
  netOrderAmount: number;
  commissionAmount: number;
}

export function calculateReferralCommission(
  netOrderAmount: number,
  referral: Pick<InfluencerReferral, 'commissionType' | 'commissionValue'> | null
): number {
  if (!referral || netOrderAmount <= 0 || referral.commissionValue <= 0) return 0;
  if (referral.commissionType === 'percentage') {
    const pct = Math.min(90, Math.max(0, referral.commissionValue));
    return Math.round(((netOrderAmount * pct) / 100) * 100) / 100;
  }
  return Math.min(100000, Math.round(Math.max(0, referral.commissionValue) * 100) / 100);
}

export function calculateReferralBenefit(
  eligibleSubtotal: number,
  referral: PublicReferral | InfluencerReferral | null
): ReferralBenefitCalculation {
  const safeSubtotal = Math.max(0, eligibleSubtotal);
  if (!referral || !referral.active || safeSubtotal <= 0) {
    return {
      discountAmount: 0,
      netOrderAmount: safeSubtotal,
      commissionAmount: 0,
    };
  }

  let rawDiscount = 0;
  if (
    referral.followerDiscountType === 'percentage' &&
    referral.followerDiscountValue > 0
  ) {
    const pct = Math.min(95, Math.max(0, referral.followerDiscountValue));
    rawDiscount = (safeSubtotal * pct) / 100;
  } else if (
    referral.followerDiscountType === 'fixed' &&
    referral.followerDiscountValue > 0
  ) {
    rawDiscount = referral.followerDiscountValue;
  }

  const discountAmount = Math.min(
    safeSubtotal,
    Math.round(rawDiscount * 100) / 100
  );
  const netOrderAmount = Math.max(
    0,
    Math.round((safeSubtotal - discountAmount) * 100) / 100
  );
  const commissionAmount =
    'commissionType' in referral
      ? calculateReferralCommission(netOrderAmount, referral)
      : 0;

  return {
    discountAmount,
    netOrderAmount,
    commissionAmount,
  };
}

function pricesDiffer(a: number | null | undefined, b: number | null | undefined): boolean {
  if ((a === null || a === undefined) && (b === null || b === undefined)) return false;
  if (a === null || a === undefined || b === null || b === undefined) return true;
  return Math.abs(a - b) > 0.005;
}

/**
 * Revalidates persisted cart items against authoritative live catalogue, hamper,
 * combo, and weekly special pricing. Never trusts stored localStorage prices.
 */
export function revalidateBasketItems(
  items: BasketItem[],
  catalogue: FragranceProduct[],
  hampers: GiftHamper[] = [],
  combos: ComboDeal[] = [],
  weeklySpecial?: WeeklyFiveMlSpecial | null
): BasketRevalidationResult {
  const perfumeMap = new Map(catalogue.map((p) => [p.id, p]));
  const hamperMap = new Map(hampers.map((h) => [h.id, h]));
  const comboMap = new Map(combos.map((c) => [c.id, c]));

  const validatedItems: BasketItem[] = [];
  const staleChanges: BasketPriceDelta[] = [];
  let hasStalePrices = false;
  let hasUnavailableItems = false;
  let hasUnverifiedItems = catalogue.length === 0;

  for (const rawItem of items) {
    const safeQuantity = Math.min(50, Math.max(1, Math.floor(Number(rawItem.quantity) || 1)));

    if (rawItem.productId.startsWith('hamper-')) {
      const hamperId = rawItem.productId.slice('hamper-'.length);
      if (hampers.length === 0) {
        hasUnverifiedItems = true;
        validatedItems.push({ ...rawItem, quantity: safeQuantity });
        continue;
      }
      const liveHamper = hamperMap.get(hamperId);
      if (!liveHamper || !liveHamper.active || liveHamper.availability === 'Out of Stock') {
        hasUnavailableItems = true;
        staleChanges.push({
          productId: rawItem.productId,
          productName: rawItem.productName,
          size: rawItem.size,
          reason: 'unavailable',
          previousUnitPrice: rawItem.unitPrice,
          currentUnitPrice: null,
        });
        continue;
      }
      const nextOnSpecial = liveHamper.regularPrice > liveHamper.hamperPrice;
      const changed =
        pricesDiffer(rawItem.unitPrice, liveHamper.hamperPrice) ||
        pricesDiffer(rawItem.originalUnitPrice, liveHamper.regularPrice) ||
        Boolean(rawItem.onSpecial) !== nextOnSpecial;

      if (changed) {
        hasStalePrices = true;
        staleChanges.push({
          productId: rawItem.productId,
          productName: liveHamper.title,
          size: rawItem.size,
          reason: 'price-changed',
          previousUnitPrice: rawItem.unitPrice,
          currentUnitPrice: liveHamper.hamperPrice,
        });
      }

      validatedItems.push({
        ...rawItem,
        productName: liveHamper.title,
        image: liveHamper.image || rawItem.image,
        unitPrice: liveHamper.hamperPrice,
        originalUnitPrice: liveHamper.regularPrice,
        onSpecial: nextOnSpecial,
        quantity: safeQuantity,
      });
      continue;
    }

    if (rawItem.productId.startsWith('combo-')) {
      const comboId = rawItem.productId.slice('combo-'.length);
      if (combos.length === 0) {
        hasUnverifiedItems = true;
        validatedItems.push({ ...rawItem, quantity: safeQuantity });
        continue;
      }
      const liveCombo = comboMap.get(comboId);
      if (!liveCombo || !liveCombo.active) {
        hasUnavailableItems = true;
        staleChanges.push({
          productId: rawItem.productId,
          productName: rawItem.productName,
          size: rawItem.size,
          reason: 'unavailable',
          previousUnitPrice: rawItem.unitPrice,
          currentUnitPrice: null,
        });
        continue;
      }
      const nextOnSpecial = liveCombo.regularPrice > liveCombo.comboPrice;
      const changed =
        pricesDiffer(rawItem.unitPrice, liveCombo.comboPrice) ||
        pricesDiffer(rawItem.originalUnitPrice, liveCombo.regularPrice) ||
        Boolean(rawItem.onSpecial) !== nextOnSpecial;

      if (changed) {
        hasStalePrices = true;
        staleChanges.push({
          productId: rawItem.productId,
          productName: liveCombo.title,
          size: rawItem.size,
          reason: 'price-changed',
          previousUnitPrice: rawItem.unitPrice,
          currentUnitPrice: liveCombo.comboPrice,
        });
      }

      validatedItems.push({
        ...rawItem,
        productName: liveCombo.title,
        unitPrice: liveCombo.comboPrice,
        originalUnitPrice: liveCombo.regularPrice,
        onSpecial: nextOnSpecial,
        quantity: safeQuantity,
      });
      continue;
    }

    if (rawItem.productId.startsWith('weekly-5ml-')) {
      if (!weeklySpecial) {
        hasUnverifiedItems = true;
        validatedItems.push({ ...rawItem, quantity: safeQuantity });
        continue;
      }
      if (!weeklySpecial.enabled) {
        hasUnavailableItems = true;
        staleChanges.push({
          productId: rawItem.productId,
          productName: rawItem.productName,
          size: rawItem.size,
          reason: 'unavailable',
          previousUnitPrice: rawItem.unitPrice,
          currentUnitPrice: null,
        });
        continue;
      }
      const isFourPack = rawItem.productId.endsWith('-4-for-100');
      const livePrice = isFourPack
        ? Number(weeklySpecial.fourPackPrice || 100)
        : Number(weeklySpecial.twoPackPrice || 50);

      if (pricesDiffer(rawItem.unitPrice, livePrice)) {
        hasStalePrices = true;
        staleChanges.push({
          productId: rawItem.productId,
          productName: rawItem.productName,
          size: rawItem.size,
          reason: 'special-changed',
          previousUnitPrice: rawItem.unitPrice,
          currentUnitPrice: livePrice,
        });
      }

      validatedItems.push({
        ...rawItem,
        unitPrice: livePrice,
        onSpecial: true,
        quantity: safeQuantity,
      });
      continue;
    }

    if (rawItem.productId === 'exclusive-5ml-bundle') {
      if (!weeklySpecial) {
        hasUnverifiedItems = true;
        validatedItems.push({ ...rawItem, quantity: safeQuantity });
        continue;
      }
      const validBundle =
        Boolean(weeklySpecial.exclusiveEnabled) &&
        Boolean(weeklySpecial.exclusiveBundleEnabled) &&
        Array.isArray(weeklySpecial.exclusiveItems) &&
        weeklySpecial.exclusiveItems.length >= 2 &&
        Number(weeklySpecial.exclusiveBundlePrice) > 0;

      if (!validBundle) {
        hasUnavailableItems = true;
        staleChanges.push({
          productId: rawItem.productId,
          productName: rawItem.productName,
          size: rawItem.size,
          reason: 'unavailable',
          previousUnitPrice: rawItem.unitPrice,
          currentUnitPrice: null,
        });
        continue;
      }

      const livePrice = Number(weeklySpecial.exclusiveBundlePrice);
      if (pricesDiffer(rawItem.unitPrice, livePrice)) {
        hasStalePrices = true;
        staleChanges.push({
          productId: rawItem.productId,
          productName: rawItem.productName,
          size: rawItem.size,
          reason: 'special-changed',
          previousUnitPrice: rawItem.unitPrice,
          currentUnitPrice: livePrice,
        });
      }

      validatedItems.push({
        ...rawItem,
        unitPrice: livePrice,
        onSpecial: true,
        quantity: safeQuantity,
      });
      continue;
    }

    if (rawItem.productId.startsWith('exclusive-5ml-item-')) {
      if (!weeklySpecial) {
        hasUnverifiedItems = true;
        validatedItems.push({ ...rawItem, quantity: safeQuantity });
        continue;
      }
      const targetPerfumeId = rawItem.productId.slice('exclusive-5ml-item-'.length);
      const matchedEntry = Array.isArray(weeklySpecial.exclusiveItems)
        ? weeklySpecial.exclusiveItems.find((e) => e.perfumeId === targetPerfumeId)
        : undefined;
      const livePerfume = perfumeMap.get(targetPerfumeId);

      if (
        !weeklySpecial.exclusiveEnabled ||
        !matchedEntry ||
        (catalogue.length > 0 && (!livePerfume || livePerfume.availability === 'Out of Stock'))
      ) {
        hasUnavailableItems = true;
        staleChanges.push({
          productId: rawItem.productId,
          productName: rawItem.productName,
          size: rawItem.size,
          reason: 'unavailable',
          previousUnitPrice: rawItem.unitPrice,
          currentUnitPrice: null,
        });
        continue;
      }

      const livePrice = Number(matchedEntry.customPrice);
      if (pricesDiffer(rawItem.unitPrice, livePrice)) {
        hasStalePrices = true;
        staleChanges.push({
          productId: rawItem.productId,
          productName: livePerfume?.name ?? rawItem.productName,
          size: rawItem.size,
          reason: 'special-changed',
          previousUnitPrice: rawItem.unitPrice,
          currentUnitPrice: livePrice,
        });
      }

      const liveSizeLabel = (matchedEntry.sizeLabel ?? '').trim() || '5ml';
      validatedItems.push({
        ...rawItem,
        size: `${liveSizeLabel} · Exclusive Special`,
        brand: livePerfume ? `${livePerfume.brand} · Exclusive ${liveSizeLabel}` : rawItem.brand,
        unitPrice: livePrice,
        onSpecial: true,
        quantity: safeQuantity,
      });
      continue;
    }

    if (catalogue.length === 0) {
      validatedItems.push({ ...rawItem, quantity: safeQuantity });
      continue;
    }

    const liveProduct = perfumeMap.get(rawItem.productId);
    if (!liveProduct || liveProduct.availability === 'Out of Stock') {
      hasUnavailableItems = true;
      staleChanges.push({
        productId: rawItem.productId,
        productName: rawItem.productName,
        size: rawItem.size,
        reason: 'unavailable',
        previousUnitPrice: rawItem.unitPrice,
        currentUnitPrice: null,
      });
      continue;
    }

    const normalizedSize = rawItem.size.trim().toLowerCase();
    const liveSizeOption = liveProduct.sizes.find(
      (s) => s.size.trim().toLowerCase() === normalizedSize
    );

    if (!liveSizeOption || !liveSizeOption.available) {
      hasUnavailableItems = true;
      staleChanges.push({
        productId: rawItem.productId,
        productName: liveProduct.name,
        size: rawItem.size,
        reason: 'unavailable',
        previousUnitPrice: rawItem.unitPrice,
        currentUnitPrice: null,
      });
      continue;
    }

    const pricing = getSizeEffectivePrice(liveProduct, liveSizeOption);
    const liveSizeOnSpecial = doesSpecialApplyToSize(
      liveProduct.onSpecial,
      liveProduct.sizes,
      liveSizeOption.size
    );
    const prevSpecialType = rawItem.specialDiscountType ?? 'percentage';
    const liveSpecialType = liveSizeOnSpecial
      ? liveProduct.specialDiscountType ?? 'percentage'
      : 'percentage';
    const prevSpecialPct = Number(rawItem.specialDiscountPercent ?? 0);
    const liveSpecialPct = liveSizeOnSpecial
      ? Number(liveProduct.specialDiscountPercent ?? 0)
      : 0;
    const prevSpecialAmt = Number(rawItem.specialDiscountAmount ?? 0);
    const liveSpecialAmt = liveSizeOnSpecial
      ? Number(liveProduct.specialDiscountAmount ?? 0)
      : 0;
    const priceChanged =
      pricesDiffer(rawItem.unitPrice, pricing.effectivePrice) ||
      pricesDiffer(rawItem.originalUnitPrice, pricing.originalPrice);
    const specialChanged =
      Boolean(rawItem.onSpecial) !== liveSizeOnSpecial ||
      prevSpecialType !== liveSpecialType ||
      (liveSpecialType === 'fixed'
        ? prevSpecialAmt !== liveSpecialAmt
        : prevSpecialPct !== liveSpecialPct);

    if (priceChanged || specialChanged) {
      hasStalePrices = true;
      staleChanges.push({
        productId: rawItem.productId,
        productName: liveProduct.name,
        size: liveSizeOption.size,
        reason: specialChanged && !priceChanged ? 'special-changed' : 'price-changed',
        previousUnitPrice: rawItem.unitPrice,
        currentUnitPrice: pricing.effectivePrice,
      });
    }

    validatedItems.push({
      productId: liveProduct.id,
      productName: liveProduct.name,
      brand: liveProduct.brand,
      image: liveProduct.image,
      size: liveSizeOption.size,
      unitPrice: pricing.effectivePrice,
      originalUnitPrice: pricing.originalPrice,
      onSpecial: liveSizeOnSpecial,
      specialDiscountType: liveSpecialType,
      specialDiscountPercent: liveSpecialPct,
      specialDiscountAmount: liveSpecialAmt,
      isUnboxed: Boolean(liveProduct.isUnboxed),
      quantity: safeQuantity,
      isSampleListing: liveProduct.isSampleListing,
    });
  }

  return {
    validatedItems,
    hasStalePrices,
    hasUnavailableItems,
    hasUnverifiedItems,
    staleChanges,
  };
}
