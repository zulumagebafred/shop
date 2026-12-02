export type FragranceCategory = 'Men' | 'Women' | 'Unisex' | 'Kiddies';

export type BottleSize = string;

export const STANDARD_BOTTLE_SIZES: string[] = [
  '5ml',
  '10ml',
  '22ml',
  '30ml',
  '50ml',
  '70ml',
  '80ml',
  '100ml',
  '120ml',
  '200ml',
];

export type AvailabilityStatus = 'In Stock' | 'Low Stock' | 'Out of Stock' | 'Pre-Order';

export type BranchId = 'manzini' | 'mbabane';
export type BranchStockFilter = 'all' | BranchId;
export type BranchStockMap = Partial<Record<BranchId, number>>;

export type DeliveryMethod = 'store-pickup' | 'post-office' | 'driver-delivery';
export type PaymentMethod = 'whatsapp-cash-momo' | 'card';

export type PriceRangeFilter =
  | 'all'
  | 'under-300'
  | 'under-500'
  | 'under-800'
  | '800-plus';

export type SeasonFilter = 'all' | 'winter' | 'summer' | 'spring' | 'autumn';

export const DRIVER_DELIVERY_FEE = 30;

export interface SizeOption {
  size: BottleSize;
  /** Catalogue price in configured store currency (e.g. ZAR / R) */
  price: number | null;
  available: boolean;
}

export interface FragranceNotes {
  top: string[];
  heart: string[];
  base: string[];
}

export interface FragranceProduct {
  id: string;
  slug: string;
  /** Clearly indicates whether this entry is a sample listing awaiting final catalogue upload */
  isSampleListing: boolean;
  name: string;
  brand: string;
  category: FragranceCategory;
  description: string;
  image: string;
  notes: FragranceNotes;
  sizes: SizeOption[];
  availability: AvailabilityStatus;
  /** Stores where this perfume is currently stocked (defaults to both Manzini & Mbabane if omitted) */
  availableBranches?: BranchId[];
  /** Unit stock count per store branch (e.g. { manzini: 6, mbabane: 4 }) */
  branchStock?: BranchStockMap;
  featured: boolean;
  bestseller: boolean;
  concentration: string;
  isUnboxed?: boolean;
  isNewArrival?: boolean;
  createdAtMs?: number;
  onSpecial?: boolean;
  specialLabel?: string;
  specialDiscountType?: SpecialDiscountType;
  specialDiscountPercent?: number;
  specialDiscountAmount?: number;
  /** Optional list of bottle/decant sizes eligible for this special (empty or omitted = all sizes) */
  specialSizes?: string[];
}

export type SpecialDiscountType = 'percentage' | 'fixed';

export type CouponDiscountType = 'percentage' | 'fixed';
export type CouponScope = 'all' | 'specials' | 'full-bottles';

export interface Coupon {
  id: string;
  code: string;
  description: string;
  discountType: CouponDiscountType;
  discountValue: number;
  minOrderAmount: number;
  appliesTo: CouponScope;
  active: boolean;
}

export type ReferralCommissionType = 'percentage' | 'fixed';
export type ReferralFollowerDiscountType = 'none' | 'percentage' | 'fixed';
export type ReferralSaleStatus = 'pending' | 'confirmed' | 'paid' | 'cancelled';
export type ReferralSaleSource = 'checkout' | 'manual';

export interface InfluencerReferral {
  id: string;
  code: string;
  influencerName: string;
  socialHandle: string;
  commissionType: ReferralCommissionType;
  commissionValue: number;
  followerDiscountType: ReferralFollowerDiscountType;
  followerDiscountValue: number;
  payoutNote: string;
  active: boolean;
  partnerUid?: string;
}

export type ReferralPartnerStatus = 'pending' | 'active' | 'paused';
export type ReferralPayoutMethod = 'momo' | 'bank' | 'store-credit';

export interface ReferralPartnerProfile {
  uid: string;
  email: string;
  displayName: string;
  socialHandle: string;
  requestedCode: string;
  assignedCode: string;
  payoutMethod: ReferralPayoutMethod;
  payoutAccount: string;
  status: ReferralPartnerStatus;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface PublicReferral {
  id: string;
  code: string;
  influencerName: string;
  socialHandle: string;
  followerDiscountType: ReferralFollowerDiscountType;
  followerDiscountValue: number;
  active: boolean;
}

export type ReferralAttributionStatus = 'pending' | 'converted' | 'dismissed';

export interface ReferralAttribution {
  id: string;
  referralCode: string;
  influencerName: string;
  orderSummary: string;
  reportedSubtotal: number;
  reportedDiscount: number;
  customerRef: string;
  status: ReferralAttributionStatus;
  convertedSaleId: string;
  createdAtMs: number;
}

export interface ReferralSale {
  id: string;
  referralCode: string;
  influencerName: string;
  orderSummary: string;
  orderSubtotal: number;
  discountAmount: number;
  netOrderAmount: number;
  commissionAmount: number;
  commissionStatus: ReferralSaleStatus;
  source: ReferralSaleSource;
  customerRef: string;
  partnerUid?: string;
  createdAtMs: number;
}

export type HeroDisplayMode = 'auto' | 'specials' | 'new-arrivals';

export interface SpecialCampaign {
  title: string;
  badgeText: string;
  subtitle: string;
  announcementText: string;
  promoCodeHint: string;
  endsAt: string;
  enabled: boolean;
  heroMode?: HeroDisplayMode;
  newArrivalsTitle?: string;
  newArrivalsBadge?: string;
  newArrivalsSubtitle?: string;
}

export interface StoreBranch {
  id: BranchId;
  name: string;
  city: string;
  address: string;
  landmarkNote: string;
  openingHours: {
    weekdays: string;
    saturday: string;
    sunday: string;
  };
  phoneDisplay: string;
  email: string;
  image: string;
  googleMapsUrl: string;
  isPlaceholderDetails: boolean;
}

export interface BasketItem {
  productId: string;
  productName: string;
  brand: string;
  image: string;
  size: BottleSize;
  unitPrice: number | null;
  originalUnitPrice?: number | null;
  onSpecial?: boolean;
  specialDiscountType?: SpecialDiscountType;
  specialDiscountPercent?: number;
  specialDiscountAmount?: number;
  isUnboxed?: boolean;
  quantity: number;
  isSampleListing: boolean;
}

export interface BasketPriceDelta {
  productId: string;
  productName: string;
  size: BottleSize;
  reason: 'price-changed' | 'special-changed' | 'unavailable';
  previousUnitPrice: number | null;
  currentUnitPrice: number | null;
}

export interface BasketRevalidationResult {
  validatedItems: BasketItem[];
  hasStalePrices: boolean;
  hasUnavailableItems: boolean;
  hasUnverifiedItems: boolean;
  staleChanges: BasketPriceDelta[];
}

export interface GiftHamper {
  id: string;
  title: string;
  occasion: string;
  subtitle: string;
  itemsIncluded: string[];
  regularPrice: number;
  hamperPrice: number;
  image: string;
  giftWrapNote: string;
  availability: AvailabilityStatus;
  featured: boolean;
  active: boolean;
}

export interface ComboDeal {
  id: string;
  title: string;
  subtitle: string;
  perfumeNames: string[];
  sizeLabel: string;
  regularPrice: number;
  comboPrice: number;
  tag: string;
  featured: boolean;
  active: boolean;
}

export interface LayeringIdea {
  id: string;
  title: string;
  vibe: string;
  basePerfumeName: string;
  topPerfumeName: string;
  sprayRatio: string;
  occasion: string;
  whyItWorks: string;
  active: boolean;
}

export type WeeklyFiveMlAudience = 'Women' | 'Men';

export interface ExclusiveFiveMlItem {
  perfumeId: string;
  customPrice: number;
  sizeLabel?: string;
}

export interface WeeklyFiveMlSpecial {
  enabled: boolean;
  autoRotateWeekly: boolean;
  weekKey: string;
  seedOffset: number;
  under500Ids: string[];
  under800Ids: string[];
  womenUnder500Ids: string[];
  womenUnder800Ids: string[];
  menUnder500Ids: string[];
  menUnder800Ids: string[];
  fourPackPrice: number;
  twoPackPrice: number;
  exclusiveEnabled: boolean;
  exclusiveTitle: string;
  exclusiveBadge: string;
  exclusiveSubtitle: string;
  exclusiveBundleEnabled: boolean;
  exclusiveBundlePrice: number;
  exclusiveItems: ExclusiveFiveMlItem[];
}

export type WeeklyFiveMlPackMode = '4-for-100' | '2-for-50';

export type ExclusiveFiveMlBasketPayload =
  | {
      type: 'item';
      product: FragranceProduct;
      sizeLabel: string;
      price: number;
      regularPrice: number | null;
    }
  | {
      type: 'bundle';
      title: string;
      items: { product: FragranceProduct; sizeLabel: string }[];
      products: FragranceProduct[];
      price: number;
      regularPrice: number | null;
    };

export type AuditAction = 'create' | 'update' | 'delete' | 'import';

export type AuditSection =
  | 'perfume'
  | 'specials'
  | 'weekly-special'
  | 'coupon'
  | 'combo'
  | 'layering'
  | 'hamper'
  | 'referral'
  | 'referral-sale'
  | 'referral-attribution'
  | 'referral-partner'
  | 'pos';

export type PosSaleSource = 'in-store' | 'online';
export type PosPaymentMethod = 'cash' | 'momo' | 'card' | 'eft';
export type PosSaleStatus = 'completed' | 'pending' | 'cancelled';

export interface PosSaleItem {
  productId: string;
  productName: string;
  size: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface PosSale {
  id: string;
  branchId: BranchId;
  source: PosSaleSource;
  paymentMethod: PosPaymentMethod;
  status: PosSaleStatus;
  items: PosSaleItem[];
  totalAmount: number;
  customerNote: string;
  actorEmail: string;
  createdAtMs: number;
}

export interface AuditLogEntry {
  id: string;
  actorEmail: string;
  actorUsername: string;
  action: AuditAction;
  section: AuditSection;
  targetId: string;
  targetLabel: string;
  summary: string;
  changes: string[];
  ownerUid: string;
  createdAtMs: number;
}

export type AppPage =
  | 'home'
  | 'shop'
  | 'product'
  | 'scent-finder'
  | 'combos'
  | 'decants'
  | 'gifts'
  | 'stores'
  | 'about'
  | 'referral-auth'
  | 'referral-dashboard'
  | 'admin';

