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
  /** Optional Member Stock Price for Inuka products (revealed only when a member code is provided in POS) */
  stockPrice?: number | null;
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
  /** Explicit flag marking an Inuka product eligible for Member Stock Price lookup in POS */
  isInukaProduct?: boolean;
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
  | 'pos'
  | 'customers'
  | 'banking'
  | 'expenses'
  | 'assets'
  | 'payroll'
  | 'tax-compliance'
  | 'stock-purchase'
  | 'access';

export type AdminRole = 'owner' | 'manager' | 'teller';

export type AdminTab =
  | 'reports'
  | 'pos'
  | 'customers'
  | 'perfumes'
  | 'stock-purchases'
  | 'banking'
  | 'expenses'
  | 'assets'
  | 'payroll'
  | 'my-payslips'
  | 'tax-compliance'
  | 'specials'
  | 'combos'
  | 'hampers'
  | 'coupons'
  | 'referrals'
  | 'audit'
  | 'access';

export interface StaffAccessRecord {
  id: string;
  email: string;
  displayName: string;
  role: AdminRole;
  branchScope: FinanceScope;
  allowedTabs: AdminTab[];
  active: boolean;
  authUid?: string;
  notes: string;
  updatedByEmail: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type FinanceScope = BranchId | 'shared';
export type FinancePaymentMethod = 'cash' | 'momo' | 'card' | 'eft';

export type BankAccountType = 'savings' | 'checking' | 'momo-vault' | 'cash-safe';
export type BankTxType = 'deposit' | 'withdrawal' | 'transfer-in';

export interface BankAccount {
  id: string;
  bankName: string;
  accountLabel: string;
  accountNumberMasked: string;
  accountType: BankAccountType;
  openingBalance: number;
  active: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface BankTransaction {
  id: string;
  accountId: string;
  accountLabel: string;
  type: BankTxType;
  amount: number;
  branchScope: FinanceScope;
  sourceMethod: FinancePaymentMethod;
  reference: string;
  note: string;
  txDate: string;
  actorEmail: string;
  createdAtMs: number;
}

export type ExpenseCategory =
  | 'Rent & Utilities'
  | 'Stock Restock'
  | 'Salaries & Payroll'
  | 'Marketing & Influencers'
  | 'Delivery & Fuel'
  | 'Packaging & Bottles'
  | 'Bank Fees & Tax'
  | 'Equipment & Repairs'
  | 'Other';

export type ExpenseBranchScope = FinanceScope | 'mhlaleni';

export interface BusinessExpense {
  id: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  branchScope: ExpenseBranchScope;
  paymentMethod: FinancePaymentMethod;
  vendor: string;
  reference: string;
  expenseDate: string;
  notes: string;
  popUrl?: string;
  popFileName?: string;
  popFileType?: string;
  popFileSize?: number;
  popUploadedAtMs?: number;
  payrollRunId?: string;
  stockPurchaseId?: string;
  statutoryTemplateId?: string;
  statutoryPeriod?: string;
  actorEmail: string;
  createdAtMs: number;
}

export interface ExpensePopFile {
  expenseId: string;
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  sizeBytes: number;
  dataUrl: string;
  actorEmail: string;
  uploadedAtMs: number;
}

export interface StatutoryExpenseTemplate {
  id: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  branchScope: ExpenseBranchScope;
  paymentMethod: FinancePaymentMethod;
  vendor: string;
  dayOfMonth: number;
  active: boolean;
  autoAdd: boolean;
  notes: string;
  actorEmail: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type EmployeeRole =
  | 'Store Manager'
  | 'Sales Teller'
  | 'Stocker'
  | 'Delivery Driver'
  | 'Social & Admin'
  | 'Other';

export type EmployeePayoutMethod = 'cash' | 'momo' | 'eft';

export interface PayrollCoverItem {
  id: string;
  name: string;
  employeeShare: number;
  employerShare: number;
}

export interface EmployeeRecord {
  id: string;
  fullName: string;
  role: EmployeeRole;
  branchScope: FinanceScope;
  phone: string;
  email: string;
  idNumber?: string;
  baseSalary: number;
  commissionRatePercent: number;
  payeEnabled: boolean;
  enpfEnabled: boolean;
  isSeniorCitizen?: boolean;
  covers: PayrollCoverItem[];
  payoutMethod: EmployeePayoutMethod;
  bankName?: string;
  payoutAccount: string;
  active: boolean;
  hiredDate: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type PayrollStatus = 'draft' | 'paid';

export interface PayrollRun {
  id: string;
  payPeriod: string;
  employeeId: string;
  employeeName: string;
  employeeEmail?: string;
  employeeRole: EmployeeRole;
  employeeIdNumber?: string;
  branchScope: FinanceScope;
  basePay: number;
  commissionBonus: number;
  overtimeAllowance: number;
  payeAmount: number;
  enpfEmployee: number;
  enpfEmployer: number;
  covers: PayrollCoverItem[];
  coverEmployeeTotal: number;
  coverEmployerTotal: number;
  otherDeductions: number;
  payeAuto: boolean;
  enpfAuto: boolean;
  deductions: number;
  netPay: number;
  paymentMethod: EmployeePayoutMethod;
  payoutAccount?: string;
  paymentReference?: string;
  popFileName?: string;
  popFileType?: string;
  popFileSize?: number;
  popUploadedAtMs?: number;
  status: PayrollStatus;
  paidDate: string;
  notes: string;
  loggedAsExpense: boolean;
  actorEmail: string;
  createdAtMs: number;
}

export interface PayrollPopFile {
  payrollId: string;
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  sizeBytes: number;
  dataUrl: string;
  actorEmail: string;
  uploadedAtMs: number;
}

export type SupplyItemType =
  | 'bottle'
  | 'atomiser'
  | 'box'
  | 'label'
  | 'oil-base'
  | 'other';

export interface SupplyItem {
  id: string;
  name: string;
  itemType: SupplyItemType;
  sizeLabel: string;
  unitCost: number;
  lowStockThreshold: number;
  branchStock: BranchStockMap;
  notes: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StockTransferItem {
  itemKind: 'perfume' | 'supply';
  itemId: string;
  itemName: string;
  sizeLabel?: string;
  quantity: number;
}

export interface StockTransfer {
  id: string;
  fromBranch: BranchId;
  toBranch: BranchId;
  transferDate: string;
  reference: string;
  driverOrNote: string;
  items: StockTransferItem[];
  totalUnits: number;
  actorEmail: string;
  createdAtMs: number;
}

export interface StockPurchase {
  id: string;
  supplierName: string;
  perfumeId: string;
  supplyItemId?: string;
  perfumeName: string;
  itemKind?: 'perfume' | 'supply';
  sizeLabel?: string;
  branchId: BranchId;
  quantity: number;
  totalCost: number;
  purchaseDate: string;
  reference: string;
  notes: string;
  addedToBranchStock: boolean;
  loggedAsExpense: boolean;
  actorEmail: string;
  createdAtMs: number;
}

export type PosSaleSource = 'in-store' | 'online';
export type PosPaymentMethod = 'cash' | 'momo' | 'card' | 'eft';
export type PosSaleStatus = 'completed' | 'pending' | 'cancelled';
export type InukaPriceTier = 'retail' | 'inuka-member-stock';

export interface PosSaleItem {
  productId: string;
  productName: string;
  size: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  isInuka?: boolean;
  priceTier?: InukaPriceTier;
}

export type SaleBranchId = BranchId | 'mhlaleni';

export interface PosSale {
  id: string;
  branchId: SaleBranchId;
  source: PosSaleSource;
  paymentMethod: PosPaymentMethod;
  status: PosSaleStatus;
  items: PosSaleItem[];
  subtotalAmount?: number;
  discountCode?: string;
  discountAmount?: number;
  discountLabel?: string;
  totalAmount: number;
  inukaMemberCode?: string;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  customerNote: string;
  popUrl?: string;
  paymentRef?: string;
  salePV?: number;
  isAgent?: boolean;
  actorEmail: string;
  createdAtMs: number;
}

export type CustomerBranchId = BranchId | 'mhlaleni';

export interface ShopCustomer {
  id: string;
  fullName: string;
  whatsappNumber: string;
  preferredBranch: CustomerBranchId;
  whatsappOptIn: boolean;
  totalPurchases: number;
  totalSpent: number;
  lastPurchasedPerfume: string;
  lastPurchaseAtMs: number;
  lastMessagedAtMs: number;
  gender?: string;
  location?: string;
  inukaId?: string;
  notes: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type WhatsAppCampaignType = 'thank-you' | 'special-promo' | 'custom';

export interface WhatsAppCampaignLog {
  id: string;
  campaignType: WhatsAppCampaignType;
  title: string;
  messageTemplate: string;
  recipientCount: number;
  sentCount: number;
  actorEmail: string;
  createdAtMs: number;
}

export type TaxRegimeType = 'sole-trader' | 'company-pty' | 'presumptive-turnover';
export type TaxFilingStatus = 'draft' | 'ready' | 'filed';

export interface TaxFilingSnapshot {
  id: string;
  taxYear: number;
  periodKey: string;
  regime: TaxRegimeType;
  vatRegistered: boolean;
  grossTurnover: number;
  deductibleExpenses: number;
  taxableProfit: number;
  estimatedIncomeTax: number;
  estimatedVatPayable: number;
  payeRemitted: number;
  enpfRemitted: number;
  status: TaxFilingStatus;
  referenceNumber: string;
  filedDate: string;
  notes: string;
  actorEmail: string;
  updatedAtMs: number;
}

export type WatchdogReviewStatus = 'checked' | 'dismissed';

export interface WatchdogReview {
  id: string;
  alertKey: string;
  title: string;
  status: WatchdogReviewStatus;
  note: string;
  actorEmail: string;
  reviewedAtMs: number;
}

export type AssetCategory =
  | 'Store Equipment'
  | 'Furniture & Displays'
  | 'POS & Tech'
  | 'Vehicles & Delivery'
  | 'Property & Fittings'
  | 'Other';

export type AssetCondition = 'New' | 'Good' | 'Fair' | 'Needs Repair' | 'Retired';

export interface CompanyAsset {
  id: string;
  name: string;
  category: AssetCategory;
  branchScope: FinanceScope;
  quantity: number;
  purchaseCost: number;
  currentValue: number;
  purchaseDate: string;
  condition: AssetCondition;
  serialOrTag: string;
  notes: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type YearExpenseClosureStatus = 'open' | 'confirmed';

export interface YearExpenseClosure {
  year: number;
  status: YearExpenseClosureStatus;
  confirmedTotalAmount: number;
  confirmedCount: number;
  confirmedAtMs: number;
  confirmedByEmail: string;
  note: string;
  updatedAtMs: number;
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
  | 'privacy-policy'
  | 'return-policy'
  | 'shipping-policy'
  | 'terms-of-service'
  | 'referral-auth'
  | 'referral-dashboard'
  | 'admin';

