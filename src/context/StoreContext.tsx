import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  EmailAuthProvider,
  User,
  createUserWithEmailAndPassword,
  linkWithCredential,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import {
  DocumentData,
  QueryDocumentSnapshot,
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { fragranceCatalogue } from '../data/catalogue';
import {
  starterCombos,
  starterLayeringIdeas,
} from '../data/combosAndLayering';
import {
  DEFAULT_HAMPER_IMAGE,
  HER_HAMPER_IMAGE,
  HIM_HAMPER_IMAGE,
  starterHampers,
} from '../data/hampers';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isAuthorizedAdminEmail,
  isPrimaryOwnerEmail,
  provisionStaffAuthAccount,
} from '../lib/firebase';
import {
  AdminRole,
  AdminTab,
  AssetCategory,
  AssetCondition,
  AuditAction,
  AuditLogEntry,
  AuditSection,
  BankAccount,
  BankAccountType,
  BankTransaction,
  BankTxType,
  BranchId,
  BranchStockMap,
  BusinessExpense,
  ComboDeal,
  CompanyAsset,
  Coupon,
  CustomerBranchId,
  EmployeePayoutMethod,
  EmployeeRecord,
  EmployeeRole,
  ExclusiveFiveMlItem,
  ExpenseBranchScope,
  ExpenseCategory,
  ExpensePopFile,
  FinancePaymentMethod,
  FinanceScope,
  FragranceProduct,
  GiftHamper,
  InfluencerReferral,
  InukaPriceTier,
  LayeringIdea,
  PayrollCoverItem,
  PayrollPopFile,
  PayrollRun,
  PayrollStatus,
  PosPaymentMethod,
  PosSale,
  PosSaleItem,
  PosSaleStatus,
  PublicReferral,
  ReferralAttribution,
  ReferralAttributionStatus,
  ReferralPartnerProfile,
  ReferralPartnerStatus,
  ReferralPayoutMethod,
  ReferralSale,
  ReferralSaleStatus,
  SaleBranchId,
  SizeOption,
  ShopCustomer,
  SpecialCampaign,
  SpecialDiscountType,
  StaffAccessRecord,
  StatutoryExpenseTemplate,
  StockPurchase,
  StockTransfer,
  StockTransferItem,
  SupplyItem,
  SupplyItemType,
  TaxFilingSnapshot,
  TaxFilingStatus,
  TaxRegimeType,
  WatchdogReview,
  WatchdogReviewStatus,
  WeeklyFiveMlSpecial,
  WhatsAppCampaignLog,
  WhatsAppCampaignType,
  YearExpenseClosure,
} from '../types/fragrance';
import {
  ALL_ADMIN_TABS,
  emailToStaffAccessId,
  getEffectiveTabsForStaffRecord,
  sanitizeAllowedTabs,
} from '../utils/adminPermissions';
import { normalizeInukaMemberCode } from '../utils/inuka';
import { stripSupplierAttribution } from '../utils/productDescription';
import { calculateEswatiniPayrollBreakdown } from '../utils/eswatiniPayroll';
import { hasWhatsAppNumber, normalizeWhatsAppDigits } from '../utils/whatsapp';
import {
  buildCustomerSalesMatchMap,
  enrichCustomerWithSalesMatch,
} from '../utils/customerSalesMatch';
import {
  DEFAULT_WEEKLY_FIVE_ML_SPECIAL,
  getWeekWindowBounds,
} from '../utils/weeklySpecial';
import {
  applyAutoDecantsByHighestSize,
  calculateReferralCommission,
  getSpecialTargetSizeLabel,
  normalizeSpecialSizes,
} from '../utils/pricing';
import { normalizeBranches } from '../utils/branches';
import {
  buildCampaignDiff,
  buildComboDiff,
  buildCouponDiff,
  buildHamperDiff,
  buildLayeringDiff,
  buildPerfumeDiff,
  buildReferralDiff,
  buildWeeklySpecialDiff,
  deriveAdminUsername,
  sanitizeAuditChanges,
} from '../utils/auditDiff';
import { sha256Hex } from '../utils/hash';
import { withRetry } from '../utils/retry';
import { recordFirestoreRead } from '../utils/perfMonitor';
import { sanitizePromoCode, sanitizeText } from '../utils/sanitize';

export const DEFAULT_CAMPAIGN: SpecialCampaign = {
  title: 'Black Friday Specials',
  badgeText: 'BLACK FRIDAY',
  subtitle:
    'Selected Arabian extraits and hand-poured discovery decants crafted for lasting daily wear.',
  announcementText:
    'Black Friday Specials — Limited savings on curated Arabian fragrances & decants.',
  promoCodeHint: '',
  endsAt: '',
  enabled: false,
  heroMode: 'auto',
  newArrivalsTitle: 'New Arrivals',
  newArrivalsBadge: 'JUST LANDED',
  newArrivalsSubtitle:
    'Freshly landed Arabian extraits & travel decants stocked in Manzini and Mbabane.',
};

export type PerfumeInput = Omit<FragranceProduct, 'id' | 'slug'> & {
  id?: string;
  slug?: string;
};

export type CouponInput = Omit<Coupon, 'id'>;
export type ReferralInput = Omit<InfluencerReferral, 'id'>;
export type ManualReferralSaleInput = {
  referralCode: string;
  orderSummary: string;
  orderSubtotal: number;
  discountAmount?: number;
  customerRef?: string;
  commissionStatus?: ReferralSaleStatus;
};
export type CheckoutReferralSaleInput = {
  referral: PublicReferral | InfluencerReferral;
  orderSummary: string;
  reportedSubtotal: number;
  reportedDiscount: number;
  customerRef: string;
};
export type ComboInput = Omit<ComboDeal, 'id'>;
export type LayeringIdeaInput = Omit<LayeringIdea, 'id'>;
export type GiftHamperInput = Omit<GiftHamper, 'id'>;

export interface SnapshotStatusInfo {
  count: number;
  updatedAtMs: number | null;
  bytes: number;
}

export type PartnerApplicationInput = {
  displayName: string;
  socialHandle: string;
  requestedCode: string;
  payoutMethod: ReferralPayoutMethod;
  payoutAccount: string;
};

export type ApprovePartnerInput = {
  code: string;
  commissionType: 'percentage' | 'fixed';
  commissionValue: number;
  followerDiscountType: 'none' | 'percentage' | 'fixed';
  followerDiscountValue: number;
  payoutNote: string;
  active: boolean;
};

export interface SaveStaffAccessResult {
  accessId: string;
  authAccountStatus: 'skipped' | 'created' | 'linked' | 'already-exists';
  verificationEmailSent: boolean;
  autoVerified: boolean;
}

interface StoreContextValue {
  // Auth & Staff Role Permissions
  user: User | null;
  authReady: boolean;
  isOwner: boolean;
  isFullOwner: boolean;
  isPrimaryOwner: boolean;
  isStaffSuspended: boolean;
  currentAdminRole: AdminRole | null;
  currentStaffAccess: StaffAccessRecord | null;
  staffAccessLoading: boolean;
  allowedAdminTabs: AdminTab[];
  canAccessAdminTab: (tab: AdminTab) => boolean;
  staffAccessList: StaffAccessRecord[];
  staffAccessListLoading: boolean;
  saveStaffAccess: (input: {
    email: string;
    displayName: string;
    role: AdminRole;
    branchScope: FinanceScope;
    allowedTabs: AdminTab[];
    active: boolean;
    notes: string;
    initialPassword?: string;
  }) => Promise<SaveStaffAccessResult>;
  toggleStaffAccessActive: (accessId: string, active: boolean) => Promise<void>;
  deleteStaffAccess: (accessId: string) => Promise<void>;
  signInOwnerWithGoogle: () => Promise<void>;
  signInOwnerWithPassword: (loginInput: string, password: string) => Promise<void>;
  sendOwnerPasswordReset: (loginInput: string) => Promise<string>;
  resendOwnerVerificationEmail: () => Promise<void>;
  refreshAuthUser: () => Promise<boolean>;
  setOwnerPasswordCredential: (newPassword: string) => Promise<void>;
  signOutOwner: () => Promise<void>;

  // Referral Partner Auth & Scoped Portal
  signUpPartnerWithPassword: (
    displayName: string,
    email: string,
    password: string
  ) => Promise<void>;
  signInPartnerWithPassword: (email: string, password: string) => Promise<void>;
  signInPartnerWithGoogle: () => Promise<void>;
  sendPartnerPasswordReset: (email: string) => Promise<string>;
  setPartnerPortalActive: (active: boolean) => void;
  partnerProfile: ReferralPartnerProfile | null;
  partnerProfileLoading: boolean;
  partnerReferral: InfluencerReferral | null;
  partnerSales: ReferralSale[];
  partnerSalesLoading: boolean;
  submitPartnerApplication: (input: PartnerApplicationInput) => Promise<void>;
  updatePartnerProfile: (input: PartnerApplicationInput) => Promise<void>;

  // Admin Partner Applications Queue
  partnerApplications: ReferralPartnerProfile[];
  partnerApplicationsLoading: boolean;
  approvePartnerApplication: (
    partner: ReferralPartnerProfile,
    config: ApprovePartnerInput
  ) => Promise<void>;
  updatePartnerApplicationStatus: (
    partnerUid: string,
    status: ReferralPartnerStatus
  ) => Promise<void>;

  // Live Catalogue & Specials
  perfumes: FragranceProduct[];
  livePerfumes: FragranceProduct[];
  usingSampleFallback: boolean;
  catalogueLoading: boolean;
  catalogueComplete: boolean;
  catalogueHasMore: boolean;
  catalogueError: string | null;
  campaign: SpecialCampaign;
  campaignLoading: boolean;
  coupons: Coupon[];
  couponsLoading: boolean;
  referrals: InfluencerReferral[];
  referralsLoading: boolean;
  referralAttributions: ReferralAttribution[];
  referralAttributionsLoading: boolean;
  referralSales: ReferralSale[];
  referralSalesLoading: boolean;
  auditLogs: AuditLogEntry[];
  auditLogsLoading: boolean;
  posSales: PosSale[];
  posSalesLoading: boolean;
  bankAccounts: BankAccount[];
  bankTransactions: BankTransaction[];
  businessExpenses: BusinessExpense[];
  statutoryExpenses: StatutoryExpenseTemplate[];
  employees: EmployeeRecord[];
  payrollRuns: PayrollRun[];
  myPayslips: PayrollRun[];
  myPayslipsLoading: boolean;
  stockPurchases: StockPurchase[];
  supplyItems: SupplyItem[];
  stockTransfers: StockTransfer[];
  companyAssets: CompanyAsset[];
  yearClosures: YearExpenseClosure[];
  shopCustomers: ShopCustomer[];
  whatsappCampaigns: WhatsAppCampaignLog[];
  taxFilings: TaxFilingSnapshot[];
  watchdogReviews: WatchdogReview[];
  operationsLoading: boolean;
  snapshotStatus: SnapshotStatusInfo | null;

  // Combos & Layering
  combos: ComboDeal[];
  liveCombos: ComboDeal[];
  usingSampleCombos: boolean;
  combosLoading: boolean;
  layeringIdeas: LayeringIdea[];
  liveLayeringIdeas: LayeringIdea[];
  usingSampleLayering: boolean;
  layeringLoading: boolean;

  // Gift Hampers & Gifts
  hampers: GiftHamper[];
  liveHampers: GiftHamper[];
  usingSampleHampers: boolean;
  hampersLoading: boolean;

  // Weekly 5ml Special
  weeklySpecial: WeeklyFiveMlSpecial;
  weeklySpecialLoading: boolean;

  // On-Demand Loading, Pagination & Portal Scoping
  loadMorePerfumes: () => Promise<void>;
  ensureAllPerfumesLoaded: () => Promise<void>;
  ensureSecondaryLoaded: (section: 'combos' | 'layering' | 'hampers') => Promise<void>;
  retryCatalogueSync: () => Promise<void>;
  setAdminConsoleActive: (active: boolean) => void;
  publishCatalogueSnapshot: (
    overrideList?: FragranceProduct[]
  ) => Promise<{ ok: boolean; count: number; bytes: number }>;

  // Storefront Coupon & Referral Validation
  lookupCouponByCode: (
    rawCode: string
  ) => Promise<{ coupon: Coupon | null; error?: string }>;
  lookupReferralByCode: (
    rawCode: string
  ) => Promise<{ referral: PublicReferral | null; error?: string }>;
  recordCheckoutReferralSale: (input: CheckoutReferralSaleInput) => Promise<void>;

  // Owner CRUD Actions
  savePerfume: (input: PerfumeInput, existingId?: string) => Promise<string>;
  deletePerfume: (perfumeId: string) => Promise<void>;
  togglePerfumeSpecial: (
    perfume: FragranceProduct,
    onSpecial: boolean,
    specialDiscountPercent?: number,
    specialLabel?: string,
    specialDiscountType?: SpecialDiscountType,
    specialDiscountAmount?: number,
    skipSnapshotPublish?: boolean
  ) => Promise<void>;
  bulkSetPerfumesSpecial: (options: {
    perfumes: readonly FragranceProduct[];
    onSpecial: boolean;
    specialDiscountPercent?: number;
    specialLabel?: string;
    specialDiscountType?: SpecialDiscountType;
    specialDiscountAmount?: number;
  }) => Promise<{
    updatedCount: number;
    skippedCount: number;
    snapshotPublished: boolean;
  }>;
  togglePerfumeNewArrival: (
    perfume: FragranceProduct,
    isNewArrival: boolean
  ) => Promise<void>;
  importStarterCatalogue: () => Promise<number>;
  overwritePerfumesCatalogue: (
    products: FragranceProduct[],
    sourceLabel?: string
  ) => Promise<{
    deletedCount: number;
    importedCount: number;
    snapshotPublished: boolean;
  }>;
  bulkApplyAutoDecants: (
    mode: 'all' | 'missing-only'
  ) => Promise<{
    updatedCount: number;
    skippedCount: number;
    snapshotPublished: boolean;
  }>;
  saveCoupon: (input: CouponInput, isEdit?: boolean) => Promise<void>;
  toggleCouponActive: (coupon: Coupon) => Promise<void>;
  deleteCoupon: (code: string) => Promise<void>;
  saveReferral: (input: ReferralInput, isEdit?: boolean) => Promise<void>;
  toggleReferralActive: (referral: InfluencerReferral) => Promise<void>;
  deleteReferral: (code: string) => Promise<void>;
  approveReferralAttribution: (
    attribution: ReferralAttribution,
    verifiedSubtotal: number,
    verifiedDiscount: number
  ) => Promise<string>;
  dismissReferralAttribution: (attributionId: string) => Promise<void>;
  logManualReferralSale: (input: ManualReferralSaleInput) => Promise<string>;
  updateReferralSaleStatus: (
    saleId: string,
    status: ReferralSaleStatus
  ) => Promise<void>;
  deleteReferralSale: (saleId: string) => Promise<void>;
  saveCampaign: (campaign: SpecialCampaign) => Promise<void>;
  saveWeeklySpecial: (next: WeeklyFiveMlSpecial) => Promise<void>;
  saveComboDeal: (input: ComboInput, existingId?: string) => Promise<string>;
  deleteComboDeal: (comboId: string) => Promise<void>;
  saveLayeringIdea: (input: LayeringIdeaInput, existingId?: string) => Promise<string>;
  deleteLayeringIdea: (ideaId: string) => Promise<void>;
  importStarterCombosAndLayering: () => Promise<number>;
  saveHamper: (input: GiftHamperInput, existingId?: string) => Promise<string>;
  deleteHamper: (hamperId: string) => Promise<void>;
  importStarterHampers: () => Promise<number>;
  updatePerfumeBranchStock: (
    perfumeId: string,
    branchId: BranchId,
    quantity: number
  ) => Promise<void>;
  recordPosSale: (input: {
    branchId: BranchId;
    paymentMethod: PosPaymentMethod;
    items: PosSaleItem[];
    subtotalAmount?: number;
    discountCode?: string;
    discountAmount?: number;
    discountLabel?: string;
    totalAmount: number;
    inukaMemberCode?: string;
    customerName?: string;
    customerPhone?: string;
    saveCustomer?: boolean;
    customerNote?: string;
  }) => Promise<{ saleId: string; customerId?: string }>;
  recordOnlineOrderSale: (input: {
    branchId: BranchId;
    paymentMethod: PosPaymentMethod;
    items: PosSaleItem[];
    totalAmount: number;
    customerNote?: string;
  }) => Promise<void>;
  updatePosSaleStatus: (saleId: string, status: PosSaleStatus) => Promise<void>;
  importPosSales: (
    sales: PosSale[],
    options?: {
      mode?: 'merge' | 'overwrite';
      sourceLabel?: string;
      onProgress?: (written: number, total: number) => void;
    }
  ) => Promise<{
    importedCount: number;
    updatedCount: number;
    deletedCount: number;
  }>;

  // Banking, Expenses, Employees, Payroll & Stock Purchases
  saveBankAccount: (
    input: {
      bankName: string;
      accountLabel: string;
      accountNumberMasked: string;
      accountType: BankAccountType;
      openingBalance: number;
      active: boolean;
    },
    existingId?: string
  ) => Promise<string>;
  deleteBankAccount: (accountId: string) => Promise<void>;
  recordBankTransaction: (input: {
    accountId: string;
    type: BankTxType;
    amount: number;
    branchScope: FinanceScope;
    sourceMethod: FinancePaymentMethod;
    reference: string;
    note: string;
    txDate: string;
  }) => Promise<string>;
  deleteBankTransaction: (txId: string) => Promise<void>;
  saveBusinessExpense: (
    input: {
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
    },
    existingId?: string
  ) => Promise<string>;
  importBusinessExpenses: (
    expenses: BusinessExpense[],
    options?: {
      mode?: 'merge' | 'overwrite';
      sourceLabel?: string;
    }
  ) => Promise<{
    importedCount: number;
    updatedCount: number;
    deletedCount: number;
  }>;
  deleteBusinessExpense: (expenseId: string) => Promise<void>;
  uploadExpensePop: (
    expenseId: string,
    file: {
      fileName: string;
      mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
      sizeBytes: number;
      dataUrl: string;
    }
  ) => Promise<void>;
  getExpensePopFile: (expenseId: string) => Promise<ExpensePopFile | null>;
  deleteExpensePop: (expenseId: string) => Promise<void>;
  saveStatutoryExpense: (
    input: {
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
    },
    existingId?: string
  ) => Promise<string>;
  deleteStatutoryExpense: (templateId: string) => Promise<void>;
  postStatutoryExpensesForMonth: (options?: {
    periodYm?: string;
    templateIds?: string[];
    onlyDue?: boolean;
  }) => Promise<{ postedCount: number; postedTitles: string[] }>;
  confirmYearExpenses: (year: number, note?: string) => Promise<void>;
  reopenYearExpenses: (year: number, note?: string) => Promise<void>;
  saveCompanyAsset: (
    input: {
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
    },
    existingId?: string
  ) => Promise<string>;
  deleteCompanyAsset: (assetId: string) => Promise<void>;
  saveShopCustomer: (
    input: {
      fullName: string;
      whatsappNumber: string;
      preferredBranch: CustomerBranchId;
      whatsappOptIn: boolean;
      notes: string;
      lastPurchasedPerfume?: string;
      gender?: string;
      location?: string;
      inukaId?: string;
    },
    existingId?: string
  ) => Promise<string>;
  importShopCustomers: (
    customers: ShopCustomer[],
    options?: {
      mode?: 'merge' | 'overwrite';
      sourceLabel?: string;
    }
  ) => Promise<{
    importedCount: number;
    updatedCount: number;
    deletedCount: number;
  }>;
  syncCustomersFromSales: (options?: {
    onProgress?: (written: number, total: number) => void;
  }) => Promise<{
    matchedCount: number;
    updatedCount: number;
  }>;
  deleteShopCustomer: (customerId: string) => Promise<void>;
  markCustomerMessaged: (customerId: string) => Promise<void>;
  recordWhatsAppCampaign: (input: {
    campaignType: WhatsAppCampaignType;
    title: string;
    messageTemplate: string;
    recipientCount: number;
    sentCount: number;
  }) => Promise<string>;
  saveTaxFilingSnapshot: (input: {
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
  }) => Promise<string>;
  saveWatchdogReview: (input: {
    alertKey: string;
    title: string;
    status: WatchdogReviewStatus;
    note: string;
  }) => Promise<void>;
  clearWatchdogReview: (reviewId: string) => Promise<void>;
  saveEmployee: (
    input: {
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
    },
    existingId?: string
  ) => Promise<string>;
  deleteEmployee: (employeeId: string) => Promise<void>;
  generateMonthlyPayrollDrafts: (payPeriod: string) => Promise<number>;
  savePayrollRun: (
    input: {
      payPeriod: string;
      employeeId: string;
      employeeName: string;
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
      otherDeductions: number;
      payeAuto: boolean;
      enpfAuto: boolean;
      deductions: number;
      paymentMethod: EmployeePayoutMethod;
      payoutAccount?: string;
      paymentReference?: string;
      status: PayrollStatus;
      paidDate: string;
      notes: string;
    },
    existingId?: string
  ) => Promise<string>;
  markPayrollPaid: (
    payrollId: string,
    logAsExpense: boolean,
    paymentReference?: string
  ) => Promise<void>;
  uploadPayrollPop: (
    payrollId: string,
    file: {
      fileName: string;
      mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
      sizeBytes: number;
      dataUrl: string;
    }
  ) => Promise<void>;
  getPayrollPopFile: (payrollId: string) => Promise<PayrollPopFile | null>;
  deletePayrollPop: (payrollId: string) => Promise<void>;
  deletePayrollRun: (payrollId: string) => Promise<void>;
  recordStockPurchase: (input: {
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
    addToBranchStock: boolean;
    logAsExpense: boolean;
  }) => Promise<string>;
  deleteStockPurchase: (purchaseId: string) => Promise<void>;
  saveSupplyItem: (
    input: {
      name: string;
      itemType: SupplyItemType;
      sizeLabel: string;
      unitCost: number;
      lowStockThreshold: number;
      branchStock: BranchStockMap;
      notes: string;
    },
    existingId?: string
  ) => Promise<string>;
  adjustSupplyItemStock: (
    itemId: string,
    branchId: BranchId,
    quantityOrDelta: number,
    mode?: 'set' | 'delta'
  ) => Promise<void>;
  deleteSupplyItem: (itemId: string) => Promise<void>;
  initializeStandardSupplyBottles: () => Promise<number>;
  transferStockBetweenBranches: (input: {
    fromBranch: BranchId;
    toBranch: BranchId;
    transferDate: string;
    reference: string;
    driverOrNote: string;
    items: StockTransferItem[];
  }) => Promise<string>;
  deleteStockTransfer: (transferId: string) => Promise<void>;
  recordBatchStockReceiving: (input: {
    supplierName: string;
    purchaseDate: string;
    reference: string;
    notes: string;
    logAsExpense: boolean;
    items: Array<{
      itemKind: 'perfume' | 'supply';
      actionMode: 'match-existing' | 'create-new' | 'custom-only';
      matchedId?: string;
      itemName: string;
      brandHint?: string;
      sizeLabel: string;
      supplyType?: SupplyItemType;
      newRetailPrice?: number;
      manziniQty: number;
      mbabaneQty: number;
      unitCost: number;
      lineTotal: number;
    }>;
  }) => Promise<{
    purchaseCount: number;
    transferCreated: boolean;
    createdPerfumes: number;
    createdSupplies: number;
  }>;
}

const StoreContext = createContext<StoreContextValue | undefined>(undefined);

function slugifyId(input: string): string {
  const cleaned = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return cleaned || `perfume-${Date.now()}`;
}

function normalizeAdminEmailInput(loginInput: string): string {
  const cleaned = loginInput.trim().toLowerCase();
  if (!cleaned || !cleaned.includes('@')) {
    throw new Error('Enter your full admin email address.');
  }
  return cleaned;
}

function isPermissionDeniedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: unknown }).code;
  const msg = error instanceof Error ? error.message : String(error);
  return (
    code === 'permission-denied' ||
    msg.includes('permission-denied') ||
    msg.includes('Missing or insufficient permissions')
  );
}

// Cache Keys & TTLs engineered to stay comfortably under Spark 50k reads/day
const CAMPAIGN_CACHE_KEY = 'aurahut_campaign_cache_v1';
const PERFUMES_CACHE_KEY = 'aurahut_perfumes_cache_v1';
const PERFUMES_META_KEY = 'aurahut_perfumes_meta_v2';
const COMBOS_CACHE_KEY = 'aurahut_combos_cache_v1';
const LAYERING_CACHE_KEY = 'aurahut_layering_cache_v1';
const WEEKLY_5ML_CACHE_KEY = 'aurahut_weekly_5ml_cache_v1';
const HAMPERS_CACHE_KEY = 'aurahut_hampers_cache_v2';

function resolveHamperImage(rawImage: unknown, occasion: unknown): string {
  const raw = String(rawImage ?? '').trim();
  const occ = String(occasion ?? '').trim().toLowerCase();
  const fallback = occ === 'for her' || occ === 'anniversary' ? HER_HAMPER_IMAGE : HIM_HAMPER_IMAGE;
  if (
    !raw ||
    raw === '/assets/images/luxury_gift_hamper_1795005244668.jpg' ||
    raw === '/src/assets/images/luxury_gift_hamper_1795005244668.jpg'
  ) {
    return fallback;
  }
  return raw;
}
const CACHE_TS_KEY = 'aurahut_cache_timestamps_v1';
const COUPON_LOOKUP_CACHE_KEY = 'aurahut_coupon_lookup_v1';
const REFERRAL_LOOKUP_CACHE_KEY = 'aurahut_referral_lookup_v1';

const CATALOGUE_TTL_MS = 60 * 1000; // 1 minute stale-while-revalidate (1-read snapshot)
const PROMO_TTL_MS = 60 * 1000; // 1 minute stale-while-revalidate
const SECONDARY_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const LOOKUP_TTL_MS = 15 * 60 * 1000; // 15 minutes
const DUPLICATE_REFERRAL_WINDOW_MS = 12_000;
const INITIAL_PAGE_SIZE = 60;
const INCREMENTAL_PAGE_SIZE = 140;
const SNAPSHOT_DOC_ID = 'public';
const SNAPSHOT_VERSION = 1;
const SNAPSHOT_MAX_BYTES = 890_000;
const PUBLIC_AVAILABILITIES = ['In Stock', 'Low Stock', 'Out of Stock', 'Pre-Order'] as const;

type CompactPerfumeTuple = {
  i: string;
  sl: string;
  sm?: 1;
  n: string;
  b: string;
  c: 'M' | 'W' | 'U' | 'K';
  cn: string;
  d: string;
  im: string;
  nt: [string[], string[], string[]];
  sz: ([string, number | null, 0 | 1] | [string, number | null, 0 | 1, number])[];
  av: FragranceProduct['availability'];
  ab?: ('mz' | 'mb')[];
  bst?: { mz?: number; mb?: number };
  f?: 1;
  bs?: 1;
  ub?: 1;
  na?: 1;
  in?: 1;
  cm?: number;
  sp?: 1;
  spl?: string;
  spt?: 'f';
  spd?: number;
  spa?: number;
  sps?: string[];
};

function getCacheTimestamp(section: string): number {
  try {
    const raw = localStorage.getItem(CACHE_TS_KEY);
    if (!raw) return 0;
    const map = JSON.parse(raw) as Record<string, number>;
    return typeof map[section] === 'number' ? map[section] : 0;
  } catch {
    return 0;
  }
}

function setCacheTimestamp(section: string, ts = Date.now()): void {
  try {
    const raw = localStorage.getItem(CACHE_TS_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    map[section] = ts;
    localStorage.setItem(CACHE_TS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function isCacheFresh(section: string, ttlMs: number): boolean {
  const ts = getCacheTimestamp(section);
  return ts > 0 && Date.now() - ts < ttlMs;
}

function encodeCompactPerfumes(items: FragranceProduct[]): string {
  const packed: CompactPerfumeTuple[] = items.map((p) => {
    const catChar: 'M' | 'W' | 'U' | 'K' =
      p.category === 'Men'
        ? 'M'
        : p.category === 'Women'
          ? 'W'
          : p.category === 'Kiddies'
            ? 'K'
            : 'U';
    const obj: CompactPerfumeTuple = {
      i: p.id,
      sl: p.slug,
      n: p.name,
      b: p.brand,
      c: catChar,
      cn: p.concentration,
      d: p.description,
      im: p.image,
      nt: [p.notes.top, p.notes.heart, p.notes.base],
      sz: p.sizes.map((s) =>
        typeof s.stockPrice === 'number' && Number.isFinite(s.stockPrice)
          ? [s.size, s.price, s.available ? 1 : 0, s.stockPrice]
          : [s.size, s.price, s.available ? 1 : 0]
      ),
      av: p.availability,
    };
    if (p.isSampleListing) obj.sm = 1;
    if (p.availableBranches && p.availableBranches.length > 0) {
      obj.ab = p.availableBranches.map((br) => (br === 'mbabane' ? 'mb' : 'mz'));
    }
    if (p.branchStock && (typeof p.branchStock.manzini === 'number' || typeof p.branchStock.mbabane === 'number')) {
      obj.bst = {
        ...(typeof p.branchStock.manzini === 'number' ? { mz: p.branchStock.manzini } : {}),
        ...(typeof p.branchStock.mbabane === 'number' ? { mb: p.branchStock.mbabane } : {}),
      };
    }
    if (p.featured) obj.f = 1;
    if (p.bestseller) obj.bs = 1;
    if (p.isUnboxed) obj.ub = 1;
    if (p.isNewArrival) obj.na = 1;
    if (p.isInukaProduct) obj.in = 1;
    if (p.createdAtMs) obj.cm = p.createdAtMs;
    if (p.onSpecial) obj.sp = 1;
    if (p.specialLabel) obj.spl = p.specialLabel;
    if (p.specialDiscountType === 'fixed') obj.spt = 'f';
    if (p.specialDiscountPercent) obj.spd = p.specialDiscountPercent;
    if (p.specialDiscountAmount) obj.spa = p.specialDiscountAmount;
    if (p.specialSizes && p.specialSizes.length > 0) {
      obj.sps = normalizeSpecialSizes(p.specialSizes);
    }
    return obj;
  });
  return JSON.stringify(packed);
}

function decodeCompactPerfumes(jsonStr: string): FragranceProduct[] {
  const rawList = JSON.parse(jsonStr) as CompactPerfumeTuple[];
  if (!Array.isArray(rawList)) return [];
  return rawList.map((row) => ({
    id: String(row.i ?? ''),
    slug: String(row.sl ?? row.i ?? ''),
    isSampleListing: Boolean(row.sm),
    name: String(row.n ?? ''),
    brand: String(row.b ?? ''),
    category:
      row.c === 'M'
        ? 'Men'
        : row.c === 'W'
          ? 'Women'
          : row.c === 'K'
            ? 'Kiddies'
            : 'Unisex',
    concentration: String(row.cn ?? 'Eau de Parfum'),
    description: stripSupplierAttribution(String(row.d ?? '')),
    image: String(row.im ?? ''),
    notes: {
      top: Array.isArray(row.nt?.[0]) ? row.nt[0].map(String) : [],
      heart: Array.isArray(row.nt?.[1]) ? row.nt[1].map(String) : [],
      base: Array.isArray(row.nt?.[2]) ? row.nt[2].map(String) : [],
    },
    sizes: normalizeAndDedupeSizes(
      Array.isArray(row.sz)
        ? row.sz.map((tuple) => ({
          size: tuple[0],
          price: tuple[1],
          available: Boolean(tuple[2]),
          ...(tuple.length > 3 && typeof tuple[3] === 'number'
            ? { stockPrice: tuple[3] }
            : {}),
        }))
        : []
    ),
    availability: row.av ?? 'In Stock',
    availableBranches: Array.isArray(row.ab)
      ? normalizeBranches(row.ab.map((b) => (b === 'mb' ? 'mbabane' : 'manzini')))
      : undefined,
    branchStock: row.bst
      ? {
        ...(typeof row.bst.mz === 'number' ? { manzini: Math.max(0, Math.floor(row.bst.mz)) } : {}),
        ...(typeof row.bst.mb === 'number' ? { mbabane: Math.max(0, Math.floor(row.bst.mb)) } : {}),
      }
      : undefined,
    featured: Boolean(row.f),
    bestseller: Boolean(row.bs),
    isUnboxed: Boolean(row.ub),
    isNewArrival: Boolean(row.na),
    isInukaProduct: Boolean(row.in),
    createdAtMs: typeof row.cm === 'number' ? row.cm : undefined,
    onSpecial: Boolean(row.sp),
    specialLabel: row.spl ? String(row.spl) : '',
    specialDiscountType: row.spt === 'f' ? 'fixed' : 'percentage',
    specialDiscountPercent:
      typeof row.spd === 'number' ? row.spd : 0,
    specialDiscountAmount:
      typeof row.spa === 'number' ? row.spa : 0,
    specialSizes: Array.isArray(row.sps) ? normalizeSpecialSizes(row.sps) : [],
  }));
}

function normalizeAndDedupeSizes(rawSizes: unknown): SizeOption[] {
  if (!Array.isArray(rawSizes)) return [];
  const byKey = new Map<string, SizeOption>();

  for (const entry of rawSizes) {
    if (!entry || typeof entry !== 'object') continue;
    const s = entry as {
      size?: unknown;
      price?: unknown;
      stockPrice?: unknown;
      available?: unknown;
    };
    const cleanSize = String(s.size ?? '').trim().slice(0, 24);
    if (!cleanSize) continue;
    const parsedPrice =
      s.price !== null &&
        s.price !== undefined &&
        Number.isFinite(Number(s.price)) &&
        Number(s.price) >= 0
        ? Math.min(100000, Number(s.price))
        : null;
    const parsedStockPrice =
      s.stockPrice !== null &&
        s.stockPrice !== undefined &&
        s.stockPrice !== '' &&
        Number.isFinite(Number(s.stockPrice)) &&
        Number(s.stockPrice) >= 0
        ? Math.min(100000, Math.round(Number(s.stockPrice) * 100) / 100)
        : undefined;
    const available = Boolean(s.available);
    const dedupeKey = cleanSize.toLowerCase();
    const existing = byKey.get(dedupeKey);

    if (!existing) {
      byKey.set(dedupeKey, {
        size: cleanSize,
        price: parsedPrice,
        ...(parsedStockPrice !== undefined ? { stockPrice: parsedStockPrice } : {}),
        available,
      });
    } else {
      const nextAvailable = existing.available || available;
      const nextPrice =
        parsedPrice !== null && (available || existing.price === null)
          ? parsedPrice
          : existing.price;
      const nextStockPrice =
        parsedStockPrice !== undefined && (available || existing.stockPrice === undefined)
          ? parsedStockPrice
          : existing.stockPrice;
      byKey.set(dedupeKey, {
        size: existing.size,
        price: nextPrice,
        ...(nextStockPrice !== undefined ? { stockPrice: nextStockPrice } : {}),
        available: nextAvailable,
      });
    }
  }

  return Array.from(byKey.values());
}

function normalizeBranchStock(raw: unknown): BranchStockMap | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const out: BranchStockMap = {};
  if (typeof r.manzini === 'number' && Number.isFinite(r.manzini)) {
    out.manzini = Math.max(0, Math.floor(r.manzini));
  }
  if (typeof r.mbabane === 'number' && Number.isFinite(r.mbabane)) {
    out.mbabane = Math.max(0, Math.floor(r.mbabane));
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function mapPerfumeDoc(id: string, d: DocumentData): FragranceProduct {
  return {
    id,
    slug: typeof d.slug === 'string' ? d.slug : id,
    isSampleListing: Boolean(d.isSampleListing),
    name: String(d.name ?? ''),
    brand: String(d.brand ?? ''),
    category:
      d.category === 'Men' || d.category === 'Women' || d.category === 'Kiddies'
        ? d.category
        : 'Unisex',
    concentration: String(d.concentration ?? 'Eau de Parfum'),
    description: stripSupplierAttribution(String(d.description ?? '')),
    image: String(d.image ?? ''),
    notes: {
      top: Array.isArray(d.notes?.top) ? d.notes.top.map(String) : [],
      heart: Array.isArray(d.notes?.heart) ? d.notes.heart.map(String) : [],
      base: Array.isArray(d.notes?.base) ? d.notes.base.map(String) : [],
    },
    sizes: normalizeAndDedupeSizes(d.sizes),
    availability: d.availability ?? 'In Stock',
    availableBranches: Array.isArray(d.availableBranches)
      ? normalizeBranches(d.availableBranches)
      : undefined,
    branchStock: normalizeBranchStock(d.branchStock),
    featured: Boolean(d.featured),
    bestseller: Boolean(d.bestseller),
    isUnboxed: Boolean(d.isUnboxed),
    isNewArrival: Boolean(d.isNewArrival),
    isInukaProduct: Boolean(d.isInukaProduct),
    createdAtMs:
      d.createdAt && typeof (d.createdAt as { toMillis?: () => number }).toMillis === 'function'
        ? (d.createdAt as { toMillis: () => number }).toMillis()
        : undefined,
    onSpecial: Boolean(d.onSpecial),
    specialLabel: typeof d.specialLabel === 'string' ? d.specialLabel : '',
    specialDiscountType: d.specialDiscountType === 'fixed' ? 'fixed' : 'percentage',
    specialDiscountPercent:
      typeof d.specialDiscountPercent === 'number' ? d.specialDiscountPercent : 0,
    specialDiscountAmount:
      typeof d.specialDiscountAmount === 'number' ? d.specialDiscountAmount : 0,
    specialSizes: Array.isArray(d.specialSizes)
      ? normalizeSpecialSizes(d.specialSizes)
      : [],
  };
}

function sanitizeExclusiveItemsInput(raw: unknown): ExclusiveFiveMlItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: ExclusiveFiveMlItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as { perfumeId?: unknown; customPrice?: unknown; sizeLabel?: unknown };
    const perfumeId = String(obj.perfumeId ?? '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 128);
    const price = Number(obj.customPrice);
    if (!perfumeId || seen.has(perfumeId) || !Number.isFinite(price) || price <= 0) {
      continue;
    }
    const cleanSizeLabel =
      typeof obj.sizeLabel === 'string'
        ? sanitizeText(obj.sizeLabel, 40)
        : '';
    seen.add(perfumeId);
    out.push({
      perfumeId,
      customPrice: Math.min(50000, Math.max(1, Math.round(price * 100) / 100)),
      sizeLabel: cleanSizeLabel || '5ml',
    });
    if (out.length >= 6) break;
  }
  return out;
}

function readCachedWeeklySpecial(): WeeklyFiveMlSpecial | null {
  try {
    const raw = localStorage.getItem(WEEKLY_5ML_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WeeklyFiveMlSpecial>;
    if (typeof parsed.enabled !== 'boolean') return null;
    return {
      enabled: parsed.enabled,
      autoRotateWeekly: parsed.autoRotateWeekly !== false,
      weekKey: String(parsed.weekKey ?? ''),
      seedOffset: Math.max(0, Number(parsed.seedOffset ?? 0) || 0),
      under500Ids: Array.isArray(parsed.under500Ids)
        ? parsed.under500Ids.map(String).slice(0, 3)
        : [],
      under800Ids: Array.isArray(parsed.under800Ids)
        ? parsed.under800Ids.map(String).slice(0, 3)
        : [],
      womenUnder500Ids: Array.isArray(parsed.womenUnder500Ids)
        ? parsed.womenUnder500Ids.map(String).slice(0, 4)
        : [],
      womenUnder800Ids: Array.isArray(parsed.womenUnder800Ids)
        ? parsed.womenUnder800Ids.map(String).slice(0, 2)
        : [],
      menUnder500Ids: Array.isArray(parsed.menUnder500Ids)
        ? parsed.menUnder500Ids.map(String).slice(0, 4)
        : [],
      menUnder800Ids: Array.isArray(parsed.menUnder800Ids)
        ? parsed.menUnder800Ids.map(String).slice(0, 2)
        : [],
      fourPackPrice: Number(parsed.fourPackPrice ?? 100) || 100,
      twoPackPrice: Number(parsed.twoPackPrice ?? 50) || 50,
      exclusiveEnabled: Boolean(parsed.exclusiveEnabled),
      exclusiveTitle:
        typeof parsed.exclusiveTitle === 'string' && parsed.exclusiveTitle.trim()
          ? parsed.exclusiveTitle.slice(0, 100)
          : DEFAULT_WEEKLY_FIVE_ML_SPECIAL.exclusiveTitle,
      exclusiveBadge:
        typeof parsed.exclusiveBadge === 'string' && parsed.exclusiveBadge.trim()
          ? parsed.exclusiveBadge.slice(0, 40)
          : DEFAULT_WEEKLY_FIVE_ML_SPECIAL.exclusiveBadge,
      exclusiveSubtitle:
        typeof parsed.exclusiveSubtitle === 'string'
          ? parsed.exclusiveSubtitle.slice(0, 240)
          : DEFAULT_WEEKLY_FIVE_ML_SPECIAL.exclusiveSubtitle,
      exclusiveBundleEnabled: Boolean(parsed.exclusiveBundleEnabled),
      exclusiveBundlePrice: Math.max(
        0,
        Number(parsed.exclusiveBundlePrice ?? 0) || 0
      ),
      exclusiveItems: sanitizeExclusiveItemsInput(parsed.exclusiveItems),
    };
  } catch {
    return null;
  }
}

function readCachedCampaign(): SpecialCampaign | null {
  try {
    const raw = localStorage.getItem(CAMPAIGN_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SpecialCampaign>;
    if (typeof parsed.enabled !== 'boolean') return null;
    return {
      title: String(parsed.title ?? DEFAULT_CAMPAIGN.title),
      badgeText: String(parsed.badgeText ?? DEFAULT_CAMPAIGN.badgeText),
      subtitle: String(parsed.subtitle ?? DEFAULT_CAMPAIGN.subtitle),
      announcementText: String(parsed.announcementText ?? ''),
      promoCodeHint: String(parsed.promoCodeHint ?? ''),
      endsAt: String(parsed.endsAt ?? ''),
      enabled: parsed.enabled,
      heroMode:
        parsed.heroMode === 'new-arrivals' || parsed.heroMode === 'specials'
          ? parsed.heroMode
          : 'auto',
      newArrivalsTitle: String(
        parsed.newArrivalsTitle ?? DEFAULT_CAMPAIGN.newArrivalsTitle ?? 'New Arrivals'
      ),
      newArrivalsBadge: String(
        parsed.newArrivalsBadge ?? DEFAULT_CAMPAIGN.newArrivalsBadge ?? 'JUST LANDED'
      ),
      newArrivalsSubtitle: String(
        parsed.newArrivalsSubtitle ?? DEFAULT_CAMPAIGN.newArrivalsSubtitle ?? ''
      ),
    };
  } catch {
    return null;
  }
}

function readCachedPerfumes(): {
  items: FragranceProduct[];
  complete: boolean;
} {
  try {
    const raw = localStorage.getItem(PERFUMES_CACHE_KEY);
    if (!raw) return { items: [], complete: false };
    const parsed = JSON.parse(raw);
    const metaRaw = localStorage.getItem(PERFUMES_META_KEY);
    const meta = metaRaw ? (JSON.parse(metaRaw) as { complete?: boolean }) : {};
    if (Array.isArray(parsed) && parsed.length > 0) {
      // Support both compact tuple format and legacy object format seamlessly
      const items =
        'i' in parsed[0]
          ? decodeCompactPerfumes(raw)
          : (parsed as FragranceProduct[]).map((item) => ({
            ...item,
            sizes: normalizeAndDedupeSizes(item.sizes),
          }));
      return { items, complete: Boolean(meta.complete ?? true) };
    }
  } catch {
    // Ignore cache parse errors
  }
  return { items: [], complete: false };
}

let pendingPerfumesCacheTimer: ReturnType<typeof setTimeout> | null = null;
let pendingPerfumesCachePayload: { items: FragranceProduct[]; complete: boolean } | null = null;
let perfumesCacheFlushBound = false;

function writePerfumesCache(items: FragranceProduct[], complete: boolean): void {
  try {
    if (items.length > 0) {
      localStorage.setItem(PERFUMES_CACHE_KEY, encodeCompactPerfumes(items));
      localStorage.setItem(PERFUMES_META_KEY, JSON.stringify({ complete }));
      if (complete) {
        setCacheTimestamp('perfumes');
      }
    } else {
      localStorage.removeItem(PERFUMES_CACHE_KEY);
      localStorage.removeItem(PERFUMES_META_KEY);
    }
  } catch {
    // Ignore storage quota errors in restricted browsers
  }
}

function flushPendingPerfumesCache(): void {
  if (pendingPerfumesCacheTimer !== null) {
    clearTimeout(pendingPerfumesCacheTimer);
    pendingPerfumesCacheTimer = null;
  }
  if (pendingPerfumesCachePayload) {
    const payload = pendingPerfumesCachePayload;
    pendingPerfumesCachePayload = null;
    writePerfumesCache(payload.items, payload.complete);
  }
}

function schedulePerfumesCacheWrite(items: FragranceProduct[], complete: boolean): void {
  pendingPerfumesCachePayload = { items, complete };
  if (!perfumesCacheFlushBound && typeof window !== 'undefined') {
    perfumesCacheFlushBound = true;
    window.addEventListener('pagehide', flushPendingPerfumesCache);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        flushPendingPerfumesCache();
      }
    });
  }
  if (pendingPerfumesCacheTimer !== null) {
    clearTimeout(pendingPerfumesCacheTimer);
  }
  pendingPerfumesCacheTimer = setTimeout(() => {
    flushPendingPerfumesCache();
  }, 280);
}

function readCachedCombos(): ComboDeal[] {
  try {
    const raw = localStorage.getItem(COMBOS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed as ComboDeal[];
  } catch {
    // Ignore cache parse errors
  }
  return [];
}

function readCachedLayering(): LayeringIdea[] {
  try {
    const raw = localStorage.getItem(LAYERING_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed as LayeringIdea[];
  } catch {
    // Ignore cache parse errors
  }
  return [];
}

function readCachedHampers(): GiftHamper[] {
  try {
    const raw = localStorage.getItem(HAMPERS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed as GiftHamper[];
  } catch {
    // Ignore cache parse errors
  }
  return [];
}

function readSessionLookupCache<T>(storageKey: string, code: string): T | null {
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, { ts: number; data: T }>;
    const entry = map[code];
    if (!entry) return null;
    if (Date.now() - entry.ts > LOOKUP_TTL_MS) return null;
    return entry.data;
  } catch {
    return null;
  }
}

function writeSessionLookupCache<T>(storageKey: string, code: string, data: T): void {
  try {
    const raw = sessionStorage.getItem(storageKey);
    const map = raw ? (JSON.parse(raw) as Record<string, { ts: number; data: T }>) : {};
    map[code] = { ts: Date.now(), data };
    sessionStorage.setItem(storageKey, JSON.stringify(map));
  } catch {
    // Ignore session storage errors
  }
}

function clearSessionLookupCache(storageKey: string, code?: string): void {
  try {
    if (!code) {
      sessionStorage.removeItem(storageKey);
      return;
    }
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return;
    const map = JSON.parse(raw) as Record<string, unknown>;
    delete map[code];
    sessionStorage.setItem(storageKey, JSON.stringify(map));
  } catch {
    // Ignore session storage errors
  }
}

function mergePerfumeLists(
  existing: FragranceProduct[],
  incomingList: FragranceProduct[]
): FragranceProduct[] {
  const byId = new Map<string, FragranceProduct>();
  for (const item of existing) byId.set(item.id, item);
  for (const item of incomingList) byId.set(item.id, item);
  return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const initialPerfumeCache = useMemo(() => readCachedPerfumes(), []);
  const initialCachedCampaign = useMemo(() => readCachedCampaign(), []);
  const initialCachedCombos = useMemo(() => readCachedCombos(), []);
  const initialCachedLayering = useMemo(() => readCachedLayering(), []);
  const initialCachedWeeklySpecial = useMemo(() => readCachedWeeklySpecial(), []);
  const initialCachedHampers = useMemo(() => readCachedHampers(), []);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authRevision, setAuthRevision] = useState(0);
  const [adminConsoleActive, setAdminConsoleActive] = useState(false);
  const [partnerPortalActive, setPartnerPortalActive] = useState(false);

  const [partnerProfile, setPartnerProfile] = useState<ReferralPartnerProfile | null>(null);
  const [partnerProfileLoading, setPartnerProfileLoading] = useState(false);
  const [partnerReferral, setPartnerReferral] = useState<InfluencerReferral | null>(null);
  const [partnerSales, setPartnerSales] = useState<ReferralSale[]>([]);
  const [partnerSalesLoading, setPartnerSalesLoading] = useState(false);

  const [partnerApplications, setPartnerApplications] = useState<ReferralPartnerProfile[]>([]);
  const [partnerApplicationsLoading, setPartnerApplicationsLoading] = useState(false);

  const [livePerfumes, setLivePerfumes] = useState<FragranceProduct[]>(
    initialPerfumeCache.items
  );
  const [catalogueLoading, setCatalogueLoading] = useState(
    initialPerfumeCache.items.length === 0
  );
  const [catalogueComplete, setCatalogueComplete] = useState(
    initialPerfumeCache.items.length > 0 && initialPerfumeCache.complete
  );
  const [catalogueHasMore, setCatalogueHasMore] = useState(
    initialPerfumeCache.items.length > 0 && !initialPerfumeCache.complete
  );
  const [catalogueError, setCatalogueError] = useState<string | null>(null);
  const [snapshotStatus, setSnapshotStatus] = useState<SnapshotStatusInfo | null>(null);
  const [posSales, setPosSales] = useState<PosSale[]>([]);
  const [posSalesLoading, setPosSalesLoading] = useState(false);

  const [campaign, setCampaign] = useState<SpecialCampaign>(
    initialCachedCampaign ?? DEFAULT_CAMPAIGN
  );
  const [campaignLoading, setCampaignLoading] = useState(initialCachedCampaign === null);
  const [weeklySpecial, setWeeklySpecial] = useState<WeeklyFiveMlSpecial>(
    initialCachedWeeklySpecial ?? DEFAULT_WEEKLY_FIVE_ML_SPECIAL
  );
  const [weeklySpecialLoading, setWeeklySpecialLoading] = useState(
    initialCachedWeeklySpecial === null
  );

  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [couponsLoading, setCouponsLoading] = useState(false);
  const [referrals, setReferrals] = useState<InfluencerReferral[]>([]);
  const [referralsLoading, setReferralsLoading] = useState(false);
  const [referralAttributions, setReferralAttributions] = useState<ReferralAttribution[]>([]);
  const [referralAttributionsLoading, setReferralAttributionsLoading] = useState(false);
  const [referralSales, setReferralSales] = useState<ReferralSale[]>([]);
  const [referralSalesLoading, setReferralSalesLoading] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditLogsLoading, setAuditLogsLoading] = useState(false);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [bankTransactions, setBankTransactions] = useState<BankTransaction[]>([]);
  const [businessExpenses, setBusinessExpenses] = useState<BusinessExpense[]>([]);
  const [statutoryExpenses, setStatutoryExpenses] = useState<StatutoryExpenseTemplate[]>([]);
  const expensePopCacheRef = useRef<Map<string, ExpensePopFile>>(new Map());
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [payrollRuns, setPayrollRuns] = useState<PayrollRun[]>([]);
  const [myPayslipsRaw, setMyPayslipsRaw] = useState<PayrollRun[]>([]);
  const [myPayslipsLoading, setMyPayslipsLoading] = useState(false);
  const syncedPayrollEmailsRef = useRef<Set<string>>(new Set());
  const payrollPopCacheRef = useRef<Map<string, PayrollPopFile>>(new Map());
  const [stockPurchases, setStockPurchases] = useState<StockPurchase[]>([]);
  const [supplyItems, setSupplyItems] = useState<SupplyItem[]>([]);
  const [stockTransfers, setStockTransfers] = useState<StockTransfer[]>([]);
  const [companyAssets, setCompanyAssets] = useState<CompanyAsset[]>([]);
  const [yearClosures, setYearClosures] = useState<YearExpenseClosure[]>([]);
  const [shopCustomers, setShopCustomers] = useState<ShopCustomer[]>([]);
  const [whatsappCampaigns, setWhatsappCampaigns] = useState<WhatsAppCampaignLog[]>([]);
  const [taxFilings, setTaxFilings] = useState<TaxFilingSnapshot[]>([]);
  const [watchdogReviews, setWatchdogReviews] = useState<WatchdogReview[]>([]);
  const [operationsLoading, setOperationsLoading] = useState(false);

  const [liveCombos, setLiveCombos] = useState<ComboDeal[]>(initialCachedCombos);
  const [combosLoading, setCombosLoading] = useState(false);
  const [liveLayeringIdeas, setLiveLayeringIdeas] = useState<LayeringIdea[]>(
    initialCachedLayering
  );
  const [layeringLoading, setLayeringLoading] = useState(false);
  const [liveHampers, setLiveHampers] = useState<GiftHamper[]>(initialCachedHampers);
  const [hampersLoading, setHampersLoading] = useState(false);

  const [currentStaffAccess, setCurrentStaffAccess] = useState<StaffAccessRecord | null>(null);
  const [staffAccessLoadingRaw, setStaffAccessLoadingRaw] = useState<boolean>(false);
  const [staffAccessLoadedForEmail, setStaffAccessLoadedForEmail] = useState<string | null>(null);
  const [staffAccessList, setStaffAccessList] = useState<StaffAccessRecord[]>([]);
  const [staffAccessListLoading, setStaffAccessListLoading] = useState<boolean>(false);

  const staffAccessLoading = useMemo(() => {
    void authRevision;
    if (!authReady || !user || !user.email || !adminConsoleActive) {
      return false;
    }
    if (user.emailVerified && isPrimaryOwnerEmail(user.email)) return false;
    const cleanEmail = user.email.trim().toLowerCase();
    return staffAccessLoadingRaw || staffAccessLoadedForEmail !== cleanEmail;
  }, [
    authReady,
    user,
    authRevision,
    adminConsoleActive,
    staffAccessLoadingRaw,
    staffAccessLoadedForEmail,
  ]);

  // Verified either via Firebase email_verified OR via owner-bound authUid on staffAccess
  const isStaffIdentityVerified = useMemo(() => {
    void authRevision;
    if (!user) return false;
    if (user.emailVerified) return true;
    return Boolean(
      currentStaffAccess &&
        typeof currentStaffAccess.authUid === 'string' &&
        currentStaffAccess.authUid.length > 0 &&
        currentStaffAccess.authUid === user.uid
    );
  }, [user, authRevision, currentStaffAccess]);

  const isPrimaryOwner = useMemo(() => {
    void authRevision;
    return Boolean(user && user.emailVerified && isPrimaryOwnerEmail(user.email));
  }, [user, authRevision]);

  const isFullOwner = useMemo(() => {
    void authRevision;
    if (!user) return false;
    if (user.emailVerified && isPrimaryOwnerEmail(user.email)) return true;
    if (currentStaffAccess && isStaffIdentityVerified) {
      return currentStaffAccess.active && currentStaffAccess.role === 'owner';
    }
    return Boolean(user.emailVerified && isAuthorizedAdminEmail(user.email));
  }, [user, authRevision, currentStaffAccess, isStaffIdentityVerified]);

  const currentAdminRole = useMemo<AdminRole | null>(() => {
    void authRevision;
    if (!user) return null;
    if (user.emailVerified && isPrimaryOwnerEmail(user.email)) return 'owner';
    if (currentStaffAccess && isStaffIdentityVerified) {
      return currentStaffAccess.active ? currentStaffAccess.role : null;
    }
    if (user.emailVerified && isAuthorizedAdminEmail(user.email)) return 'owner';
    return null;
  }, [user, authRevision, currentStaffAccess, isStaffIdentityVerified]);

  const isStaffSuspended = useMemo(() => {
    void authRevision;
    return Boolean(
      user &&
        isStaffIdentityVerified &&
        !isPrimaryOwnerEmail(user.email) &&
        currentStaffAccess &&
        !currentStaffAccess.active
    );
  }, [user, authRevision, currentStaffAccess, isStaffIdentityVerified]);

  const allowedAdminTabs = useMemo<AdminTab[]>(() => {
    if (!currentAdminRole) return [];
    if (isFullOwner) return [...ALL_ADMIN_TABS];
    if (currentStaffAccess) {
      return getEffectiveTabsForStaffRecord(currentStaffAccess);
    }
    return [];
  }, [currentAdminRole, isFullOwner, currentStaffAccess]);

  const canAccessAdminTab = useCallback(
    (tab: AdminTab) => allowedAdminTabs.includes(tab),
    [allowedAdminTabs]
  );

  // `isOwner` represents verified active admin-console access (Owner, Manager, or Teller)
  const isOwner = useMemo(() => {
    void authRevision;
    return Boolean(
      user && isStaffIdentityVerified && currentAdminRole !== null && allowedAdminTabs.length > 0
    );
  }, [user, authRevision, isStaffIdentityVerified, currentAdminRole, allowedAdminTabs.length]);

  // Refs for deduplicating in-flight network requests, pagination cursor & referral double-submits
  const lastPerfumeCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const catalogueSyncPromiseRef = useRef<Promise<void> | null>(null);
  const loadMorePromiseRef = useRef<Promise<void> | null>(null);
  const loadAllPromiseRef = useRef<Promise<void> | null>(null);
  const promoFetchPromiseRef = useRef<Promise<void> | null>(null);
  const secondaryInFlightRef = useRef<Record<string, Promise<void> | undefined>>({});
  const promoLookupInFlightRef = useRef<Record<string, Promise<unknown> | undefined>>({});
  const recentReferralSalesRef = useRef<Map<string, number>>(new Map());
  const publicReferralsSyncedRef = useRef(false);
  const snapshotPublishTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const adminSnapshotCheckedRef = useRef(false);
  const bulkOverwriteInProgressRef = useRef(false);
  const livePerfumesRef = useRef<FragranceProduct[]>(livePerfumes);
  livePerfumesRef.current = livePerfumes;

  // 1. Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setAuthRevision((r) => r + 1);
    });
    return unsubscribe;
  }, []);

  // 1b. Live Self StaffAccess Listener (determines role, owner-bound verification & allowed tabs)
  useEffect(() => {
    void authRevision;
    if (!authReady || !user || !user.email || !adminConsoleActive) {
      setCurrentStaffAccess(null);
      setStaffAccessLoadingRaw(false);
      setStaffAccessLoadedForEmail(null);
      return;
    }
    const cleanEmail = user.email.trim().toLowerCase();
    const accessId = emailToStaffAccessId(cleanEmail);
    if (!accessId) {
      setCurrentStaffAccess(null);
      setStaffAccessLoadingRaw(false);
      setStaffAccessLoadedForEmail(cleanEmail);
      return;
    }

    setStaffAccessLoadingRaw(true);
    const unsub = onSnapshot(
      doc(db, 'staffAccess', accessId),
      (snap) => {
        if (!snap.exists()) {
          setCurrentStaffAccess(null);
          setStaffAccessLoadingRaw(false);
          setStaffAccessLoadedForEmail(cleanEmail);
          return;
        }
        const d = snap.data();
        const role: AdminRole =
          d.role === 'owner' || d.role === 'manager' ? d.role : 'teller';
        const branchScope: FinanceScope =
          d.branchScope === 'manzini' || d.branchScope === 'mbabane'
            ? d.branchScope
            : 'shared';
        const rawTabs = Array.isArray(d.allowedTabs) ? d.allowedTabs.map(String) : [];
        const rawAuthUid = typeof d.authUid === 'string' ? d.authUid.trim() : '';
        setCurrentStaffAccess({
          id: snap.id,
          email: String(d.email ?? cleanEmail).toLowerCase(),
          displayName: String(d.displayName ?? ''),
          role,
          branchScope,
          allowedTabs: sanitizeAllowedTabs(role, rawTabs),
          active: d.active !== false,
          authUid: rawAuthUid || undefined,
          notes: String(d.notes ?? ''),
          updatedByEmail: String(d.updatedByEmail ?? ''),
          createdAtMs: Number(d.createdAtMs ?? Date.now()),
          updatedAtMs: Number(d.updatedAtMs ?? Date.now()),
        });
        setStaffAccessLoadingRaw(false);
        setStaffAccessLoadedForEmail(cleanEmail);
      },
      () => {
        setCurrentStaffAccess(null);
        setStaffAccessLoadingRaw(false);
        setStaffAccessLoadedForEmail(cleanEmail);
      }
    );
    return unsub;
  }, [authReady, user, authRevision, adminConsoleActive]);

  // 1c. Owner-Only Full StaffAccess Directory Listener
  useEffect(() => {
    if (!authReady || !isFullOwner || !adminConsoleActive) {
      setStaffAccessList([]);
      setStaffAccessListLoading(false);
      return;
    }

    setStaffAccessListLoading(true);
    const unsub = onSnapshot(
      query(collection(db, 'staffAccess'), limit(150)),
      (snapshot) => {
        const items: StaffAccessRecord[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          const role: AdminRole =
            d.role === 'owner' || d.role === 'manager' ? d.role : 'teller';
          const branchScope: FinanceScope =
            d.branchScope === 'manzini' || d.branchScope === 'mbabane'
              ? d.branchScope
              : 'shared';
          const rawTabs = Array.isArray(d.allowedTabs) ? d.allowedTabs.map(String) : [];
          const rawAuthUid = typeof d.authUid === 'string' ? d.authUid.trim() : '';
          return {
            id: docSnap.id,
            email: String(d.email ?? '').toLowerCase(),
            displayName: String(d.displayName ?? ''),
            role,
            branchScope,
            allowedTabs: sanitizeAllowedTabs(role, rawTabs),
            active: d.active !== false,
            authUid: rawAuthUid || undefined,
            notes: String(d.notes ?? ''),
            updatedByEmail: String(d.updatedByEmail ?? ''),
            createdAtMs: Number(d.createdAtMs ?? Date.now()),
            updatedAtMs: Number(d.updatedAtMs ?? Date.now()),
          };
        });
        const roleRank: Record<AdminRole, number> = { owner: 0, manager: 1, teller: 2 };
        items.sort(
          (a, b) =>
            roleRank[a.role] - roleRank[b.role] ||
            a.displayName.localeCompare(b.displayName) ||
            a.email.localeCompare(b.email)
        );
        setStaffAccessList(items);
        setStaffAccessListLoading(false);
      },
      (error) => {
        setStaffAccessListLoading(false);
        try {
          handleFirestoreError(error, OperationType.LIST, 'staffAccess');
        } catch {
          // Diagnostic error logged
        }
      }
    );
    return unsub;
  }, [authReady, isFullOwner, adminConsoleActive]);

  // Helper: fetch first page (60 items) or next cursor pages (zero composite indexes!)
  const fetchCataloguePage = useCallback(
    async (cursor: QueryDocumentSnapshot<DocumentData> | null, pageSize: number) => {
      const started = performance.now();
      const q = cursor
        ? query(
          collection(db, 'perfumes'),
          where('availability', 'in', [...PUBLIC_AVAILABILITIES]),
          startAfter(cursor),
          limit(pageSize)
        )
        : query(
          collection(db, 'perfumes'),
          where('availability', 'in', [...PUBLIC_AVAILABILITIES]),
          limit(pageSize)
        );
      const snapshot = await withRetry(() => getDocs(q), { maxAttempts: 3 });
      recordFirestoreRead(
        cursor ? 'perfumes:page-next' : 'perfumes:page-init',
        snapshot.docs.length,
        performance.now() - started
      );
      const items = snapshot.docs.map((docSnap) => mapPerfumeDoc(docSnap.id, docSnap.data()));
      const nextCursor =
        snapshot.docs.length > 0 ? snapshot.docs[snapshot.docs.length - 1] : null;
      const hasMore = snapshot.docs.length === pageSize;
      return { items, nextCursor, hasMore };
    },
    []
  );

  // 2. Cost-Engineered Public Catalogue Loader (1-Read Snapshot -> TTL Cache -> Paginated Fallback)
  const syncPublicCatalogue = useCallback(
    async (force = false) => {
      if (catalogueSyncPromiseRef.current && !force) {
        return catalogueSyncPromiseRef.current;
      }
      if (
        !force &&
        livePerfumesRef.current.length > 0 &&
        catalogueComplete &&
        isCacheFresh('perfumes', CATALOGUE_TTL_MS)
      ) {
        recordFirestoreRead('perfumes:cache-hit', 0, 0, true);
        setCatalogueLoading(false);
        return;
      }

      const task = (async () => {
        if (livePerfumesRef.current.length === 0) {
          setCatalogueLoading(true);
        }
        try {
          const started = performance.now();
          const snapDoc = await withRetry(
              () => getDoc(doc(db, 'catalogueSnapshots', SNAPSHOT_DOC_ID)),
              { maxAttempts: 2 }
            );
          if (snapDoc.exists()) {
            const data = snapDoc.data();
            const rawJson = typeof data.itemsJson === 'string' ? data.itemsJson : '';
            if (rawJson.length >= 2) {
              const decoded = decodeCompactPerfumes(rawJson);
              decoded.sort((a, b) => a.name.localeCompare(b.name));
              const updatedAtTs = data.updatedAt as { toMillis?: () => number } | undefined;
              const updatedAtMs =
                updatedAtTs && typeof updatedAtTs.toMillis === 'function'
                  ? updatedAtTs.toMillis()
                  : Date.now();
              setSnapshotStatus({
                count: decoded.length,
                updatedAtMs,
                bytes: rawJson.length,
              });
              recordFirestoreRead(
                'catalogueSnapshots/public',
                1,
                performance.now() - started
              );

              // Protective merge: if local in-memory/cache already has active specials that the snapshot lacks
              // (e.g. recent admin edits before snapshot sync or during write), preserve those specials!
              const currentSpecials = livePerfumesRef.current.filter((p) => Boolean(p.onSpecial));
              let finalList = decoded;
              if (currentSpecials.length > 0) {
                finalList = mergePerfumeLists(decoded, currentSpecials);
              }

              setLivePerfumes(finalList);
              setCatalogueComplete(true);
              setCatalogueHasMore(false);
              setCatalogueError(null);
              setCatalogueLoading(false);
              writePerfumesCache(finalList, true);
              return;
            }
          }

          // Snapshot doc doesn't exist yet -> paginated first batch (0 composite indexes)
          const page = await fetchCataloguePage(null, INITIAL_PAGE_SIZE);
          lastPerfumeCursorRef.current = page.nextCursor;
          const sorted = [...page.items].sort((a, b) => a.name.localeCompare(b.name));
          if (sorted.length > 0) {
            setLivePerfumes(sorted);
            writePerfumesCache(sorted, !page.hasMore);
          }
          setCatalogueComplete(!page.hasMore);
          setCatalogueHasMore(page.hasMore);
          setCatalogueError(null);
        } catch (error) {
          setCatalogueError(
            error instanceof Error ? error.message : 'Unable to sync live catalogue.'
          );
        } finally {
          setCatalogueLoading(false);
          catalogueSyncPromiseRef.current = null;
        }
      })();

      catalogueSyncPromiseRef.current = task;
      return task;
    },
    [catalogueComplete, fetchCataloguePage]
  );

  const wasAdminConsoleActiveRef = useRef(false);

  // Trigger initial storefront catalogue load when NOT in real-time admin mode,
  // and force-refresh whenever leaving Admin Console so storefront reflects latest edits immediately
  useEffect(() => {
    if (isOwner && adminConsoleActive) {
      wasAdminConsoleActiveRef.current = true;
      return;
    }
    // If browser is on an admin/portal route, do not load the public snapshot (admin onSnapshot handles live catalogue)
    if (typeof window !== 'undefined') {
      const hash = (window.location.hash || '').toLowerCase();
      const search = (window.location.search || '').toLowerCase();
      if (hash.includes('admin') || search.includes('admin') || search.includes('portal')) {
        return;
      }
    }
    const returningFromAdmin = wasAdminConsoleActiveRef.current;
    wasAdminConsoleActiveRef.current = false;
    void syncPublicCatalogue(returningFromAdmin);
  }, [isOwner, adminConsoleActive, syncPublicCatalogue]);

  const loadMorePerfumes = useCallback(async () => {
    if (catalogueComplete || !catalogueHasMore) return;
    if (loadMorePromiseRef.current) return loadMorePromiseRef.current;

    const task = (async () => {
      try {
        const page = await fetchCataloguePage(
          lastPerfumeCursorRef.current,
          INCREMENTAL_PAGE_SIZE
        );
        lastPerfumeCursorRef.current = page.nextCursor;
        const merged = mergePerfumeLists(livePerfumesRef.current, page.items);
        setLivePerfumes(merged);
        setCatalogueHasMore(page.hasMore);
        setCatalogueComplete(!page.hasMore);
        writePerfumesCache(merged, !page.hasMore);
      } catch (error) {
        setCatalogueError(
          error instanceof Error ? error.message : 'Unable to load additional fragrances.'
        );
      } finally {
        loadMorePromiseRef.current = null;
      }
    })();

    loadMorePromiseRef.current = task;
    return task;
  }, [catalogueComplete, catalogueHasMore, fetchCataloguePage]);

  const ensureAllPerfumesLoaded = useCallback(async () => {
    if (catalogueComplete || !catalogueHasMore) return;
    if (loadAllPromiseRef.current) return loadAllPromiseRef.current;

    const task = (async () => {
      try {
        let cursor = lastPerfumeCursorRef.current;
        let hasMore: boolean = catalogueHasMore;
        let accumulated = [...livePerfumesRef.current];
        let safetyPages = 0;

        while (hasMore && safetyPages < 12) {
          safetyPages += 1;
          const page = await fetchCataloguePage(cursor, INCREMENTAL_PAGE_SIZE);
          cursor = page.nextCursor;
          hasMore = page.hasMore;
          accumulated = mergePerfumeLists(accumulated, page.items);
          setLivePerfumes(accumulated);
          setCatalogueHasMore(hasMore);
          if (!hasMore) {
            setCatalogueComplete(true);
            writePerfumesCache(accumulated, true);
          }
        }
        lastPerfumeCursorRef.current = cursor;
      } catch (error) {
        setCatalogueError(
          error instanceof Error ? error.message : 'Unable to finish loading catalogue.'
        );
      } finally {
        loadAllPromiseRef.current = null;
      }
    })();

    loadAllPromiseRef.current = task;
    return task;
  }, [catalogueComplete, catalogueHasMore, fetchCataloguePage]);

  const retryCatalogueSync = useCallback(async () => {
    await syncPublicCatalogue(true);
  }, [syncPublicCatalogue]);

  // 2b. Admin-Only Live Perfumes Listener (only active inside Admin Dashboard!)
  useEffect(() => {
    if (!authReady || !isOwner || !adminConsoleActive) return;

    setCatalogueLoading(livePerfumesRef.current.length === 0);
    const q = query(collection(db, 'perfumes'));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (bulkOverwriteInProgressRef.current) return;
        const items = snapshot.docs.map((docSnap) =>
          mapPerfumeDoc(docSnap.id, docSnap.data())
        );
        items.sort((a, b) => a.name.localeCompare(b.name));
        recordFirestoreRead('admin:perfumes-snapshot', items.length, 0);

        livePerfumesRef.current = items;
        setLivePerfumes(items);
        setCatalogueComplete(true);
        setCatalogueHasMore(false);
        setCatalogueError(null);
        setCatalogueLoading(false);
        writePerfumesCache(items, true);
      },
      (error) => {
        setCatalogueLoading(false);
        setCatalogueError(
          error instanceof Error ? error.message : 'Unable to sync admin catalogue.'
        );
        try {
          handleFirestoreError(error, OperationType.LIST, 'perfumes');
        } catch {
          // Diagnostic error already logged
        }
      }
    );

    return unsubscribe;
  }, [authReady, isOwner, adminConsoleActive]);

  // Helper: Publish Compact 1-Read Public Snapshot Document
  const publishCatalogueSnapshot = useCallback(
    async (
      overrideList?: FragranceProduct[]
    ): Promise<{ ok: boolean; count: number; bytes: number }> => {
      const uid = auth.currentUser?.uid;
      if (!uid || !isOwner) {
        return { ok: false, count: 0, bytes: 0 };
      }

      const sourceList = overrideList ?? livePerfumesRef.current;
      if (sourceList.length === 0) {
        return { ok: false, count: 0, bytes: 0 };
      }

      const sorted = [...sourceList].sort((a, b) => a.name.localeCompare(b.name));
      const itemsJson = encodeCompactPerfumes(sorted);
      const byteLength = new TextEncoder().encode(itemsJson).length;
      if (byteLength > SNAPSHOT_MAX_BYTES) {
        return { ok: false, count: sorted.length, bytes: byteLength };
      }

      try {
        await withRetry(
          () =>
            setDoc(doc(db, 'catalogueSnapshots', SNAPSHOT_DOC_ID), {
              version: SNAPSHOT_VERSION,
              totalCount: sorted.length,
              itemsJson,
              ownerUid: uid,
              updatedAt: serverTimestamp(),
            }),
          { maxAttempts: 2 }
        );
        setSnapshotStatus({
          count: sorted.length,
          updatedAtMs: Date.now(),
          bytes: byteLength,
        });
        writePerfumesCache(sorted, true);
        return { ok: true, count: sorted.length, bytes: byteLength };
      } catch {
        return { ok: false, count: sorted.length, bytes: byteLength };
      }
    },
    [isOwner]
  );

  // Helper: Debounced Snapshot Publishing (prevents blocking admin UI & hammering Firestore on rapid edits)
  const scheduleDebouncedSnapshotPublish = useCallback(
    (delayMs = 2000) => {
      if (snapshotPublishTimeoutRef.current) {
        clearTimeout(snapshotPublishTimeoutRef.current);
      }
      snapshotPublishTimeoutRef.current = setTimeout(() => {
        snapshotPublishTimeoutRef.current = null;
        void publishCatalogueSnapshot(livePerfumesRef.current).catch(() => { });
      }, delayMs);
    },
    [publishCatalogueSnapshot]
  );

  useEffect(() => {
    return () => {
      if (snapshotPublishTimeoutRef.current) {
        clearTimeout(snapshotPublishTimeoutRef.current);
      }
    };
  }, []);

  // Auto-seed or verify 1-read public snapshot once when Admin opens Admin Console if missing
  useEffect(() => {
    if (!authReady || !isOwner || !adminConsoleActive) {
      adminSnapshotCheckedRef.current = false;
      return;
    }
    if (adminSnapshotCheckedRef.current) return;
    if (!catalogueComplete || livePerfumesRef.current.length === 0) return;

    adminSnapshotCheckedRef.current = true;
    let cancelled = false;
    void (async () => {
      try {
        const snap = await getDoc(doc(db, 'catalogueSnapshots', SNAPSHOT_DOC_ID));
        if (cancelled) return;
        const currentList = livePerfumesRef.current;
        if (!snap.exists() || Number(snap.data().totalCount ?? 0) === 0) {
          await publishCatalogueSnapshot(currentList);
        } else {
          const ts = snap.data().updatedAt as { toMillis?: () => number } | undefined;
          setSnapshotStatus({
            count: Number(snap.data().totalCount ?? currentList.length),
            updatedAtMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : null,
            bytes:
              typeof snap.data().itemsJson === 'string'
                ? snap.data().itemsJson.length
                : 0,
          });
        }
      } catch {
        // Non-blocking auto-sync
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, isOwner, adminConsoleActive, catalogueComplete, publishCatalogueSnapshot]);

  // 3. Cached One-Shot Promos (Campaign & Weekly 5ml Special — Replaces 2 Continuous Listeners!)
  useEffect(() => {
    const campaignFresh = isCacheFresh('campaign', PROMO_TTL_MS) && initialCachedCampaign !== null;
    const weeklyFresh = isCacheFresh('weeklySpecial', PROMO_TTL_MS) && initialCachedWeeklySpecial !== null;

    if (campaignFresh && weeklyFresh && !adminConsoleActive) {
      recordFirestoreRead('promos:cache-hit', 0, 0, true);
      setCampaignLoading(false);
      setWeeklySpecialLoading(false);
      return;
    }

    if (promoFetchPromiseRef.current) return;

    const task = (async () => {
      const started = performance.now();
      try {
        const [campSnap, weeklySnap] = await Promise.all([
          campaignFresh && !adminConsoleActive
            ? Promise.resolve(null)
            : withRetry(() => getDoc(doc(db, 'campaigns', 'active-special')), { maxAttempts: 2 }),
          weeklyFresh && !adminConsoleActive
            ? Promise.resolve(null)
            : withRetry(() => getDoc(doc(db, 'weeklySpecials', 'active-5ml')), { maxAttempts: 2 }),
        ]);

        let reads = 0;
        if (campSnap) {
          reads += 1;
          const nextCampaign: SpecialCampaign = campSnap.exists()
            ? (() => {
              const d = campSnap.data();
              return {
                title: String(d.title ?? DEFAULT_CAMPAIGN.title),
                badgeText: String(d.badgeText ?? DEFAULT_CAMPAIGN.badgeText),
                subtitle: String(d.subtitle ?? DEFAULT_CAMPAIGN.subtitle),
                announcementText: String(d.announcementText ?? ''),
                promoCodeHint: String(d.promoCodeHint ?? ''),
                endsAt: String(d.endsAt ?? ''),
                enabled: Boolean(d.enabled),
                heroMode:
                  d.heroMode === 'new-arrivals' || d.heroMode === 'specials'
                    ? d.heroMode
                    : 'auto',
                newArrivalsTitle: String(
                  d.newArrivalsTitle ?? DEFAULT_CAMPAIGN.newArrivalsTitle ?? 'New Arrivals'
                ),
                newArrivalsBadge: String(
                  d.newArrivalsBadge ?? DEFAULT_CAMPAIGN.newArrivalsBadge ?? 'JUST LANDED'
                ),
                newArrivalsSubtitle: String(
                  d.newArrivalsSubtitle ?? DEFAULT_CAMPAIGN.newArrivalsSubtitle ?? ''
                ),
              };
            })()
            : DEFAULT_CAMPAIGN;
          setCampaign(nextCampaign);
          try {
            localStorage.setItem(CAMPAIGN_CACHE_KEY, JSON.stringify(nextCampaign));
            setCacheTimestamp('campaign');
          } catch {
            // Ignore storage errors
          }
        }

        if (weeklySnap) {
          reads += 1;
          const nextWeekly: WeeklyFiveMlSpecial = weeklySnap.exists()
            ? (() => {
              const d = weeklySnap.data();
              const fourPrice = Number(d.fourPackPrice ?? 100);
              const twoPrice = Number(d.twoPackPrice ?? 50);
              return {
                enabled: Boolean(d.enabled),
                autoRotateWeekly: d.autoRotateWeekly !== false,
                weekKey: String(d.weekKey ?? ''),
                seedOffset: Math.max(0, Number(d.seedOffset ?? 0) || 0),
                under500Ids: Array.isArray(d.under500Ids)
                  ? d.under500Ids.map(String).slice(0, 3)
                  : [],
                under800Ids: Array.isArray(d.under800Ids)
                  ? d.under800Ids.map(String).slice(0, 3)
                  : [],
                womenUnder500Ids: Array.isArray(d.womenUnder500Ids)
                  ? d.womenUnder500Ids.map(String).slice(0, 4)
                  : [],
                womenUnder800Ids: Array.isArray(d.womenUnder800Ids)
                  ? d.womenUnder800Ids.map(String).slice(0, 2)
                  : [],
                menUnder500Ids: Array.isArray(d.menUnder500Ids)
                  ? d.menUnder500Ids.map(String).slice(0, 4)
                  : [],
                menUnder800Ids: Array.isArray(d.menUnder800Ids)
                  ? d.menUnder800Ids.map(String).slice(0, 2)
                  : [],
                fourPackPrice:
                  Number.isFinite(fourPrice) && fourPrice > 0 ? fourPrice : 100,
                twoPackPrice:
                  Number.isFinite(twoPrice) && twoPrice > 0 ? twoPrice : 50,
                exclusiveEnabled: Boolean(d.exclusiveEnabled),
                exclusiveTitle:
                  typeof d.exclusiveTitle === 'string' && d.exclusiveTitle.trim()
                    ? d.exclusiveTitle.slice(0, 100)
                    : DEFAULT_WEEKLY_FIVE_ML_SPECIAL.exclusiveTitle,
                exclusiveBadge:
                  typeof d.exclusiveBadge === 'string' && d.exclusiveBadge.trim()
                    ? d.exclusiveBadge.slice(0, 40)
                    : DEFAULT_WEEKLY_FIVE_ML_SPECIAL.exclusiveBadge,
                exclusiveSubtitle:
                  typeof d.exclusiveSubtitle === 'string'
                    ? d.exclusiveSubtitle.slice(0, 240)
                    : DEFAULT_WEEKLY_FIVE_ML_SPECIAL.exclusiveSubtitle,
                exclusiveBundleEnabled: Boolean(d.exclusiveBundleEnabled),
                exclusiveBundlePrice: Math.max(
                  0,
                  Number(d.exclusiveBundlePrice ?? 0) || 0
                ),
                exclusiveItems: sanitizeExclusiveItemsInput(d.exclusiveItems),
              };
            })()
            : DEFAULT_WEEKLY_FIVE_ML_SPECIAL;
          setWeeklySpecial(nextWeekly);
          try {
            localStorage.setItem(WEEKLY_5ML_CACHE_KEY, JSON.stringify(nextWeekly));
            setCacheTimestamp('weeklySpecial');
          } catch {
            // Ignore storage errors
          }
        }

        if (reads > 0) {
          recordFirestoreRead('promos:getDoc', reads, performance.now() - started);
        }
      } catch {
        // Fallback gracefully to cached/default campaign values
      } finally {
        setCampaignLoading(false);
        setWeeklySpecialLoading(false);
        promoFetchPromiseRef.current = null;
      }
    })();

    promoFetchPromiseRef.current = task;
  }, [adminConsoleActive, initialCachedCampaign, initialCachedWeeklySpecial]);

  // 4. Permission-Gated Admin Console Listeners (only subscribe to collections permitted for current staff role!)
  const canReadCoupons = canAccessAdminTab('coupons');
  const canReadReferrals = canAccessAdminTab('referrals') || canAccessAdminTab('reports');
  const canReadPosSales =
    canAccessAdminTab('pos') ||
    canAccessAdminTab('customers') ||
    canAccessAdminTab('reports') ||
    canAccessAdminTab('tax-compliance');
  const canReadAudit = canAccessAdminTab('audit');

  useEffect(() => {
    if (!authReady || !isOwner || !adminConsoleActive || !canReadCoupons) {
      setCoupons([]);
      setCouponsLoading(false);
      return;
    }

    setCouponsLoading(true);
    const unsub = onSnapshot(
      query(collection(db, 'coupons')),
      (snapshot) => {
        const items: Coupon[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            code: String(d.code ?? docSnap.id),
            description: String(d.description ?? ''),
            discountType: d.discountType === 'fixed' ? 'fixed' : 'percentage',
            discountValue: Number(d.discountValue ?? 0),
            minOrderAmount: Number(d.minOrderAmount ?? 0),
            appliesTo:
              d.appliesTo === 'specials' || d.appliesTo === 'full-bottles'
                ? d.appliesTo
                : 'all',
            active: Boolean(d.active),
          };
        });
        items.sort((a, b) => a.code.localeCompare(b.code));
        setCoupons(items);
        setCouponsLoading(false);
      },
      (error) => {
        setCouponsLoading(false);
        try {
          handleFirestoreError(error, OperationType.LIST, 'coupons');
        } catch {
          // Diagnostic error logged
        }
      }
    );
    return unsub;
  }, [authReady, isOwner, adminConsoleActive, canReadCoupons]);

  useEffect(() => {
    if (!authReady || !isOwner || !adminConsoleActive || !canReadReferrals) {
      setReferrals([]);
      setReferralsLoading(false);
      return;
    }

    setReferralsLoading(true);
    const unsub = onSnapshot(
      query(collection(db, 'referrals')),
      (snapshot) => {
        const items: InfluencerReferral[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            code: String(d.code ?? docSnap.id),
            influencerName: String(d.influencerName ?? ''),
            socialHandle: String(d.socialHandle ?? ''),
            commissionType: d.commissionType === 'fixed' ? 'fixed' : 'percentage',
            commissionValue: Number(d.commissionValue ?? 0),
            followerDiscountType:
              d.followerDiscountType === 'percentage' || d.followerDiscountType === 'fixed'
                ? d.followerDiscountType
                : 'none',
            followerDiscountValue: Number(d.followerDiscountValue ?? 0),
            payoutNote: String(d.payoutNote ?? ''),
            active: Boolean(d.active),
            partnerUid: typeof d.partnerUid === 'string' ? d.partnerUid : '',
          };
        });
        items.sort((a, b) => a.code.localeCompare(b.code));
        setReferrals(items);
        setReferralsLoading(false);

        // One-time per session sync: mirror legacy referrals into publicReferrals safely
        const currentUid = auth.currentUser?.uid;
        if (
          !publicReferralsSyncedRef.current &&
          currentUid &&
          items.length > 0 &&
          canAccessAdminTab('referrals')
        ) {
          publicReferralsSyncedRef.current = true;
          void (async () => {
            try {
              const pubSnap = await getDocs(collection(db, 'publicReferrals'));
              const existingMap = new Map(pubSnap.docs.map((p) => [p.id, p.data()]));
              const batch = writeBatch(db);
              let dirty = 0;
              for (const r of items) {
                const pub = existingMap.get(r.code);
                const needsSync =
                  !pub ||
                  String(pub.influencerName ?? '') !== r.influencerName ||
                  String(pub.socialHandle ?? '') !== r.socialHandle ||
                  String(pub.followerDiscountType ?? 'none') !== r.followerDiscountType ||
                  Number(pub.followerDiscountValue ?? 0) !== r.followerDiscountValue ||
                  Boolean(pub.active) !== r.active;
                if (needsSync) {
                  batch.set(doc(db, 'publicReferrals', r.code), {
                    code: r.code,
                    influencerName: r.influencerName,
                    socialHandle: r.socialHandle,
                    followerDiscountType: r.followerDiscountType,
                    followerDiscountValue: r.followerDiscountValue,
                    active: r.active,
                    ownerUid: currentUid,
                    updatedAt: serverTimestamp(),
                  });
                  dirty += 1;
                }
              }
              if (dirty > 0) {
                await batch.commit();
              }
            } catch {
              // Non-blocking sync retry on next admin open if offline
              publicReferralsSyncedRef.current = false;
            }
          })();
        }
      },
      (error) => {
        setReferralsLoading(false);
        try {
          handleFirestoreError(error, OperationType.LIST, 'referrals');
        } catch {
          // Diagnostic error logged
        }
      }
    );
    return unsub;
  }, [authReady, isOwner, adminConsoleActive, canReadReferrals, canAccessAdminTab]);

  useEffect(() => {
    if (!authReady || !isOwner || !adminConsoleActive || !canReadReferrals) {
      setReferralAttributions([]);
      setReferralAttributionsLoading(false);
      return;
    }

    setReferralAttributionsLoading(true);
    const unsub = onSnapshot(
      query(collection(db, 'referralAttributions')),
      (snapshot) => {
        const items: ReferralAttribution[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          const rawCreated = d.createdAt as { toMillis?: () => number } | undefined;
          const createdAtMs =
            rawCreated && typeof rawCreated.toMillis === 'function'
              ? rawCreated.toMillis()
              : Date.now();
          const status: ReferralAttributionStatus =
            d.status === 'converted' || d.status === 'dismissed' ? d.status : 'pending';
          return {
            id: docSnap.id,
            referralCode: String(d.referralCode ?? ''),
            influencerName: String(d.influencerName ?? ''),
            orderSummary: String(d.orderSummary ?? ''),
            reportedSubtotal: Number(d.reportedSubtotal ?? 0),
            reportedDiscount: Number(d.reportedDiscount ?? 0),
            customerRef: String(d.customerRef ?? ''),
            status,
            convertedSaleId: String(d.convertedSaleId ?? ''),
            createdAtMs,
          };
        });
        items.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setReferralAttributions(items);
        setReferralAttributionsLoading(false);
      },
      (error) => {
        setReferralAttributionsLoading(false);
        try {
          handleFirestoreError(error, OperationType.LIST, 'referralAttributions');
        } catch {
          // Diagnostic error logged
        }
      }
    );
    return unsub;
  }, [authReady, isOwner, adminConsoleActive, canReadReferrals]);

  useEffect(() => {
    if (!authReady || !isOwner || !adminConsoleActive || !canReadReferrals) {
      setReferralSales([]);
      setReferralSalesLoading(false);
      return;
    }

    setReferralSalesLoading(true);
    const unsub = onSnapshot(
      query(collection(db, 'referralSales')),
      (snapshot) => {
        const items: ReferralSale[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          const rawCreated = d.createdAt as { toMillis?: () => number } | undefined;
          const createdAtMs =
            rawCreated && typeof rawCreated.toMillis === 'function'
              ? rawCreated.toMillis()
              : Date.now();
          const status: ReferralSaleStatus =
            d.commissionStatus === 'confirmed' ||
              d.commissionStatus === 'paid' ||
              d.commissionStatus === 'cancelled'
              ? d.commissionStatus
              : 'pending';
          return {
            id: docSnap.id,
            referralCode: String(d.referralCode ?? ''),
            influencerName: String(d.influencerName ?? ''),
            orderSummary: String(d.orderSummary ?? ''),
            orderSubtotal: Number(d.orderSubtotal ?? 0),
            discountAmount: Number(d.discountAmount ?? 0),
            netOrderAmount: Number(d.netOrderAmount ?? 0),
            commissionAmount: Number(d.commissionAmount ?? 0),
            commissionStatus: status,
            source: d.source === 'manual' ? 'manual' : 'checkout',
            customerRef: String(d.customerRef ?? ''),
            partnerUid: typeof d.partnerUid === 'string' ? d.partnerUid : '',
            createdAtMs,
          };
        });
        items.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setReferralSales(items);
        setReferralSalesLoading(false);
      },
      (error) => {
        setReferralSalesLoading(false);
        try {
          handleFirestoreError(error, OperationType.LIST, 'referralSales');
        } catch {
          // Diagnostic error logged
        }
      }
    );
    return unsub;
  }, [authReady, isOwner, adminConsoleActive, canReadReferrals]);

  useEffect(() => {
    if (!authReady || !isOwner || !adminConsoleActive || !canReadPosSales) {
      setPosSales([]);
      setPosSalesLoading(false);
      return;
    }

    setPosSalesLoading(true);
    const unsub = onSnapshot(
      query(collection(db, 'posSales'), limit(15000)),
      (snapshot) => {
        const items: PosSale[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          const rawCreated = d.createdAt as { toMillis?: () => number } | undefined;
          const createdAtMs =
            typeof d.createdAtMs === 'number' &&
            Number.isFinite(d.createdAtMs) &&
            d.createdAtMs > 0
              ? d.createdAtMs
              : rawCreated && typeof rawCreated.toMillis === 'function'
                ? rawCreated.toMillis()
                : Date.now();
          const rawItems = Array.isArray(d.items) ? d.items : [];
          const mappedItems: PosSaleItem[] = rawItems.map((it: Record<string, unknown>) => {
            const tier: InukaPriceTier =
              it.priceTier === 'inuka-member-stock' ? 'inuka-member-stock' : 'retail';
            return {
              productId: String(it.productId ?? ''),
              productName: String(it.productName ?? ''),
              size: String(it.size ?? ''),
              quantity: Math.max(1, Math.floor(Number(it.quantity ?? 1))),
              unitPrice: Number(it.unitPrice ?? 0),
              lineTotal: Number(it.lineTotal ?? 0),
              ...(typeof it.isInuka === 'boolean' ? { isInuka: it.isInuka } : {}),
              ...(it.priceTier === 'inuka-member-stock' || it.priceTier === 'retail'
                ? { priceTier: tier }
                : {}),
            };
          });
          const pm = d.paymentMethod;
          const paymentMethod: PosPaymentMethod =
            pm === 'momo' || pm === 'card' || pm === 'eft' ? pm : 'cash';
          const st = d.status;
          const status: PosSaleStatus =
            st === 'pending' || st === 'cancelled' ? st : 'completed';
          const branchId: SaleBranchId =
            d.branchId === 'mbabane'
              ? 'mbabane'
              : d.branchId === 'mhlaleni'
                ? 'mhlaleni'
                : 'manzini';
          const rawMemberCode = typeof d.inukaMemberCode === 'string' ? d.inukaMemberCode.trim() : '';
          const rawCustId = typeof d.customerId === 'string' ? d.customerId.trim() : '';
          const rawCustName = typeof d.customerName === 'string' ? d.customerName.trim() : '';
          const rawCustPhone = typeof d.customerPhone === 'string' ? d.customerPhone.trim() : '';
          const rawPopUrl =
            typeof d.popUrl === 'string' && d.popUrl.trim().startsWith('https://')
              ? d.popUrl.trim()
              : '';
          const rawPaymentRef = typeof d.paymentRef === 'string' ? d.paymentRef.trim() : '';
          const rawSalePV = Number(d.salePV);
          const rawSubtotal = Number(d.subtotalAmount);
          const rawDiscountAmount = Number(d.discountAmount);
          const rawDiscountCode =
            typeof d.discountCode === 'string' ? d.discountCode.trim() : '';
          const rawDiscountLabel =
            typeof d.discountLabel === 'string' ? d.discountLabel.trim() : '';
          return {
            id: docSnap.id,
            branchId,
            source: d.source === 'online' ? 'online' : 'in-store',
            paymentMethod,
            status,
            items: mappedItems,
            ...(Number.isFinite(rawSubtotal) && rawSubtotal >= 0
              ? { subtotalAmount: rawSubtotal }
              : {}),
            ...(rawDiscountCode ? { discountCode: rawDiscountCode } : {}),
            ...(Number.isFinite(rawDiscountAmount) && rawDiscountAmount > 0
              ? { discountAmount: rawDiscountAmount }
              : {}),
            ...(rawDiscountLabel ? { discountLabel: rawDiscountLabel } : {}),
            totalAmount: Number(d.totalAmount ?? 0),
            ...(rawMemberCode ? { inukaMemberCode: rawMemberCode } : {}),
            ...(rawCustId ? { customerId: rawCustId } : {}),
            ...(rawCustName ? { customerName: rawCustName } : {}),
            ...(rawCustPhone ? { customerPhone: rawCustPhone } : {}),
            customerNote: String(d.customerNote ?? ''),
            ...(rawPopUrl ? { popUrl: rawPopUrl } : {}),
            ...(rawPaymentRef ? { paymentRef: rawPaymentRef } : {}),
            ...(Number.isFinite(rawSalePV) && rawSalePV > 0 ? { salePV: rawSalePV } : {}),
            ...(typeof d.isAgent === 'boolean' && d.isAgent ? { isAgent: true } : {}),
            actorEmail: String(d.actorEmail ?? ''),
            createdAtMs,
          };
        });
        items.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setPosSales(items);
        setPosSalesLoading(false);
      },
      (error) => {
        setPosSalesLoading(false);
        try {
          handleFirestoreError(error, OperationType.LIST, 'posSales');
        } catch {
          // Diagnostic error logged
        }
      }
    );
    return unsub;
  }, [authReady, isOwner, adminConsoleActive, canReadPosSales]);

  useEffect(() => {
    if (!authReady || !isOwner || !adminConsoleActive || !canReadReferrals) {
      setPartnerApplications([]);
      setPartnerApplicationsLoading(false);
      return;
    }

    setPartnerApplicationsLoading(true);
    const unsub = onSnapshot(
      query(collection(db, 'referralPartners')),
      (snapshot) => {
        const items: ReferralPartnerProfile[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          const rawCreated = d.createdAt as { toMillis?: () => number } | undefined;
          const rawUpdated = d.updatedAt as { toMillis?: () => number } | undefined;
          const status: ReferralPartnerStatus =
            d.status === 'active' || d.status === 'paused' ? d.status : 'pending';
          const payoutMethod: ReferralPayoutMethod =
            d.payoutMethod === 'bank' || d.payoutMethod === 'store-credit'
              ? d.payoutMethod
              : 'momo';
          return {
            uid: String(d.uid ?? docSnap.id),
            email: String(d.email ?? ''),
            displayName: String(d.displayName ?? ''),
            socialHandle: String(d.socialHandle ?? ''),
            requestedCode: String(d.requestedCode ?? ''),
            assignedCode: String(d.assignedCode ?? ''),
            payoutMethod,
            payoutAccount: String(d.payoutAccount ?? ''),
            status,
            createdAtMs:
              rawCreated && typeof rawCreated.toMillis === 'function'
                ? rawCreated.toMillis()
                : Date.now(),
            updatedAtMs:
              rawUpdated && typeof rawUpdated.toMillis === 'function'
                ? rawUpdated.toMillis()
                : Date.now(),
          };
        });
        items.sort((a, b) => {
          if (a.status === 'pending' && b.status !== 'pending') return -1;
          if (a.status !== 'pending' && b.status === 'pending') return 1;
          return b.createdAtMs - a.createdAtMs;
        });
        setPartnerApplications(items);
        setPartnerApplicationsLoading(false);
      },
      (error) => {
        setPartnerApplicationsLoading(false);
        try {
          handleFirestoreError(error, OperationType.LIST, 'referralPartners');
        } catch {
          // Diagnostic error logged
        }
      }
    );
    return unsub;
  }, [authReady, isOwner, adminConsoleActive, canReadReferrals]);

  // 4b. Scoped Creator Referral Partner Listeners (only active when Partner Dashboard is open & email verified!)
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !partnerPortalActive) {
      setPartnerProfile(null);
      setPartnerProfileLoading(false);
      return;
    }

    setPartnerProfileLoading(true);
    const profilePath = `referralPartners/${user.uid}`;
    const unsub = onSnapshot(
      doc(db, 'referralPartners', user.uid),
      (docSnap) => {
        if (!docSnap.exists()) {
          setPartnerProfile(null);
          setPartnerProfileLoading(false);
          return;
        }
        const d = docSnap.data();
        const rawCreated = d.createdAt as { toMillis?: () => number } | undefined;
        const rawUpdated = d.updatedAt as { toMillis?: () => number } | undefined;
        const status: ReferralPartnerStatus =
          d.status === 'active' || d.status === 'paused' ? d.status : 'pending';
        const payoutMethod: ReferralPayoutMethod =
          d.payoutMethod === 'bank' || d.payoutMethod === 'store-credit'
            ? d.payoutMethod
            : 'momo';
        setPartnerProfile({
          uid: String(d.uid ?? docSnap.id),
          email: String(d.email ?? ''),
          displayName: String(d.displayName ?? ''),
          socialHandle: String(d.socialHandle ?? ''),
          requestedCode: String(d.requestedCode ?? ''),
          assignedCode: String(d.assignedCode ?? ''),
          payoutMethod,
          payoutAccount: String(d.payoutAccount ?? ''),
          status,
          createdAtMs:
            rawCreated && typeof rawCreated.toMillis === 'function'
              ? rawCreated.toMillis()
              : Date.now(),
          updatedAtMs:
            rawUpdated && typeof rawUpdated.toMillis === 'function'
              ? rawUpdated.toMillis()
              : Date.now(),
        });
        setPartnerProfileLoading(false);
      },
      (error) => {
        setPartnerProfileLoading(false);
        try {
          handleFirestoreError(error, OperationType.GET, profilePath);
        } catch {
          // Diagnostic error logged
        }
      }
    );
    return unsub;
  }, [authReady, user, partnerPortalActive]);

  useEffect(() => {
    const code = partnerProfile?.assignedCode?.trim() ?? '';
    if (!authReady || !user || !user.emailVerified || !partnerPortalActive || !code) {
      setPartnerReferral(null);
      setPartnerSales([]);
      setPartnerSalesLoading(false);
      return;
    }

    const unsubRef = onSnapshot(
      doc(db, 'referrals', code),
      (docSnap) => {
        if (!docSnap.exists()) {
          setPartnerReferral(null);
          return;
        }
        const d = docSnap.data();
        setPartnerReferral({
          id: docSnap.id,
          code: String(d.code ?? docSnap.id),
          influencerName: String(d.influencerName ?? ''),
          socialHandle: String(d.socialHandle ?? ''),
          commissionType: d.commissionType === 'fixed' ? 'fixed' : 'percentage',
          commissionValue: Number(d.commissionValue ?? 0),
          followerDiscountType:
            d.followerDiscountType === 'percentage' || d.followerDiscountType === 'fixed'
              ? d.followerDiscountType
              : 'none',
          followerDiscountValue: Number(d.followerDiscountValue ?? 0),
          payoutNote: String(d.payoutNote ?? ''),
          active: Boolean(d.active),
          partnerUid: typeof d.partnerUid === 'string' ? d.partnerUid : '',
        });
      },
      () => {
        setPartnerReferral(null);
      }
    );

    setPartnerSalesLoading(true);
    const salesQuery = query(
      collection(db, 'referralSales'),
      where('partnerUid', '==', user.uid)
    );
    const unsubSales = onSnapshot(
      salesQuery,
      (snapshot) => {
        const items: ReferralSale[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          const rawCreated = d.createdAt as { toMillis?: () => number } | undefined;
          const createdAtMs =
            rawCreated && typeof rawCreated.toMillis === 'function'
              ? rawCreated.toMillis()
              : Date.now();
          const status: ReferralSaleStatus =
            d.commissionStatus === 'confirmed' ||
              d.commissionStatus === 'paid' ||
              d.commissionStatus === 'cancelled'
              ? d.commissionStatus
              : 'pending';
          return {
            id: docSnap.id,
            referralCode: String(d.referralCode ?? ''),
            influencerName: String(d.influencerName ?? ''),
            orderSummary: String(d.orderSummary ?? ''),
            orderSubtotal: Number(d.orderSubtotal ?? 0),
            discountAmount: Number(d.discountAmount ?? 0),
            netOrderAmount: Number(d.netOrderAmount ?? 0),
            commissionAmount: Number(d.commissionAmount ?? 0),
            commissionStatus: status,
            source: d.source === 'manual' ? 'manual' : 'checkout',
            customerRef: String(d.customerRef ?? ''),
            partnerUid: typeof d.partnerUid === 'string' ? d.partnerUid : '',
            createdAtMs,
          };
        });
        items.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setPartnerSales(items);
        setPartnerSalesLoading(false);
      },
      (error) => {
        setPartnerSalesLoading(false);
        try {
          handleFirestoreError(error, OperationType.LIST, 'referralSales');
        } catch {
          // Diagnostic error logged
        }
      }
    );

    return () => {
      unsubRef();
      unsubSales();
    };
  }, [authReady, user, partnerPortalActive, partnerProfile?.assignedCode]);

  useEffect(() => {
    if (!authReady || !isOwner || !adminConsoleActive || !canReadAudit) {
      setAuditLogs([]);
      setAuditLogsLoading(false);
      return;
    }

    setAuditLogsLoading(true);
    const unsub = onSnapshot(
      query(collection(db, 'auditLogs')),
      (snapshot) => {
        const items: AuditLogEntry[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          const rawCreated = d.createdAt as { toMillis?: () => number } | undefined;
          const createdAtMs =
            rawCreated && typeof rawCreated.toMillis === 'function'
              ? rawCreated.toMillis()
              : Date.now();
          const action: AuditAction =
            d.action === 'create' ||
              d.action === 'update' ||
              d.action === 'delete' ||
              d.action === 'import'
              ? d.action
              : 'update';
          const section: AuditSection =
            d.section === 'perfume' ||
              d.section === 'specials' ||
              d.section === 'weekly-special' ||
              d.section === 'coupon' ||
              d.section === 'combo' ||
              d.section === 'layering' ||
              d.section === 'hamper' ||
              d.section === 'referral' ||
              d.section === 'referral-sale' ||
              d.section === 'referral-attribution' ||
              d.section === 'referral-partner' ||
              d.section === 'pos' ||
              d.section === 'customers' ||
              d.section === 'banking' ||
              d.section === 'expenses' ||
              d.section === 'assets' ||
              d.section === 'payroll' ||
              d.section === 'tax-compliance' ||
              d.section === 'stock-purchase' ||
              d.section === 'access'
              ? d.section
              : 'perfume';

          return {
            id: docSnap.id,
            actorEmail: String(d.actorEmail ?? ''),
            actorUsername: String(d.actorUsername ?? 'admin'),
            action,
            section,
            targetId: String(d.targetId ?? docSnap.id),
            targetLabel: String(d.targetLabel ?? ''),
            summary: String(d.summary ?? ''),
            changes: Array.isArray(d.changes) ? d.changes.map(String).filter(Boolean) : [],
            ownerUid: String(d.ownerUid ?? ''),
            createdAtMs,
          };
        });
        items.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setAuditLogs(items);
        setAuditLogsLoading(false);
      },
      (error) => {
        setAuditLogsLoading(false);
        try {
          handleFirestoreError(error, OperationType.LIST, 'auditLogs');
        } catch {
          // Diagnostic error logged
        }
      }
    );
    return unsub;
  }, [authReady, isOwner, adminConsoleActive, canReadAudit]);

  // 4b. Permission-Gated Business Operations Listeners
  const canReadBanking =
    canAccessAdminTab('banking') ||
    canAccessAdminTab('reports') ||
    canAccessAdminTab('tax-compliance');
  const canReadExpenses =
    canAccessAdminTab('expenses') ||
    canAccessAdminTab('reports') ||
    canAccessAdminTab('tax-compliance');
  const canReadPayroll =
    canAccessAdminTab('payroll') ||
    canAccessAdminTab('reports') ||
    canAccessAdminTab('tax-compliance');
  const canReadStockPurchases =
    canAccessAdminTab('stock-purchases') ||
    canAccessAdminTab('reports') ||
    canAccessAdminTab('tax-compliance');
  const canReadAssets =
    canAccessAdminTab('assets') ||
    canAccessAdminTab('reports') ||
    canAccessAdminTab('tax-compliance');
  const canReadCustomers =
    canAccessAdminTab('customers') || canAccessAdminTab('pos');
  const canReadWhatsappCampaigns = canAccessAdminTab('customers');
  const canReadTaxCompliance = canAccessAdminTab('tax-compliance');
  const canReadMyPayslips = canAccessAdminTab('my-payslips');
  const canWritePayroll = canAccessAdminTab('payroll');

  useEffect(() => {
    if (!authReady || !isOwner || !adminConsoleActive) {
      setBankAccounts([]);
      setBankTransactions([]);
      setBusinessExpenses([]);
      setStatutoryExpenses([]);
      setEmployees([]);
      setPayrollRuns([]);
      setStockPurchases([]);
      setSupplyItems([]);
      setStockTransfers([]);
      setCompanyAssets([]);
      setYearClosures([]);
      setShopCustomers([]);
      setWhatsappCampaigns([]);
      setTaxFilings([]);
      setWatchdogReviews([]);
      setOperationsLoading(false);
      return;
    }

    const unsubs: Array<() => void> = [];
    let pendingInitial = 0;
    const markSettled = () => {
      pendingInitial = Math.max(0, pendingInitial - 1);
      if (pendingInitial === 0) {
        setOperationsLoading(false);
      }
    };
    const trackListener = (unsub: () => void) => {
      pendingInitial += 1;
      unsubs.push(unsub);
    };

    setOperationsLoading(true);

    if (!canReadBanking) {
      setBankAccounts([]);
      setBankTransactions([]);
    }
    if (!canReadExpenses) {
      setBusinessExpenses([]);
      setStatutoryExpenses([]);
      setYearClosures([]);
    }
    if (!canReadPayroll) {
      setEmployees([]);
      setPayrollRuns([]);
    }
    if (!canReadStockPurchases) {
      setStockPurchases([]);
      setSupplyItems([]);
      setStockTransfers([]);
    }
    if (!canReadAssets) {
      setCompanyAssets([]);
    }
    if (!canReadCustomers) {
      setShopCustomers([]);
    }
    if (!canReadWhatsappCampaigns) {
      setWhatsappCampaigns([]);
    }
    if (!canReadTaxCompliance) {
      setTaxFilings([]);
      setWatchdogReviews([]);
    }

    if (canReadBanking) {
      trackListener(
        onSnapshot(
          query(collection(db, 'bankAccounts'), limit(100)),
          (snapshot) => {
            const items: BankAccount[] = snapshot.docs.map((docSnap) => {
              const d = docSnap.data();
              const t = d.accountType;
              const accountType: BankAccountType =
                t === 'checking' || t === 'momo-vault' || t === 'cash-safe' ? t : 'savings';
              return {
                id: docSnap.id,
                bankName: String(d.bankName ?? ''),
                accountLabel: String(d.accountLabel ?? ''),
                accountNumberMasked: String(d.accountNumberMasked ?? ''),
                accountType,
                openingBalance: Number(d.openingBalance ?? 0),
                active: d.active !== false,
                createdAtMs: Number(d.createdAtMs ?? Date.now()),
                updatedAtMs: Date.now(),
              };
            });
            items.sort((a, b) => a.accountLabel.localeCompare(b.accountLabel));
            setBankAccounts(items);
            markSettled();
          },
          (error) => {
            markSettled();
            try {
              handleFirestoreError(error, OperationType.LIST, 'bankAccounts');
            } catch {
              // Diagnostic error logged
            }
          }
        )
      );

      trackListener(
        onSnapshot(
          query(collection(db, 'bankTransactions'), limit(500)),
      (snapshot) => {
        const items: BankTransaction[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          const txType: BankTxType =
            d.type === 'withdrawal' || d.type === 'transfer-in' ? d.type : 'deposit';
          const branchScope: FinanceScope =
            d.branchScope === 'manzini' || d.branchScope === 'mbabane'
              ? d.branchScope
              : 'shared';
          const pm = d.sourceMethod;
          const sourceMethod: FinancePaymentMethod =
            pm === 'momo' || pm === 'card' || pm === 'eft' ? pm : 'cash';
          return {
            id: docSnap.id,
            accountId: String(d.accountId ?? ''),
            accountLabel: String(d.accountLabel ?? ''),
            type: txType,
            amount: Number(d.amount ?? 0),
            branchScope,
            sourceMethod,
            reference: String(d.reference ?? ''),
            note: String(d.note ?? ''),
            txDate: String(d.txDate ?? ''),
            actorEmail: String(d.actorEmail ?? ''),
            createdAtMs: Number(d.createdAtMs ?? Date.now()),
          };
        });
        items.sort((a, b) => (b.txDate || '').localeCompare(a.txDate || '') || b.createdAtMs - a.createdAtMs);
        setBankTransactions(items);
        markSettled();
      },
      (error) => {
        markSettled();
        try {
          handleFirestoreError(error, OperationType.LIST, 'bankTransactions');
        } catch {
          // Diagnostic error logged
        }
          }
        )
      );
    }

    if (canReadExpenses) {
      trackListener(
        onSnapshot(
          query(collection(db, 'businessExpenses'), limit(5000)),
      (snapshot) => {
        const items: BusinessExpense[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          const branchScope: ExpenseBranchScope =
            d.branchScope === 'manzini' ||
            d.branchScope === 'mbabane' ||
            d.branchScope === 'mhlaleni'
              ? d.branchScope
              : 'shared';
          const pm = d.paymentMethod;
          const paymentMethod: FinancePaymentMethod =
            pm === 'momo' || pm === 'card' || pm === 'eft' ? pm : 'cash';
          return {
            id: docSnap.id,
            title: String(d.title ?? ''),
            category: (d.category as ExpenseCategory) || 'Other',
            amount: Number(d.amount ?? 0),
            branchScope,
            paymentMethod,
            vendor: String(d.vendor ?? ''),
            reference: String(d.reference ?? ''),
            expenseDate: String(d.expenseDate ?? ''),
            notes: String(d.notes ?? ''),
            popUrl: typeof d.popUrl === 'string' && d.popUrl.trim() ? d.popUrl.trim() : undefined,
            popFileName:
              typeof d.popFileName === 'string' && d.popFileName.trim()
                ? d.popFileName.trim()
                : undefined,
            popFileType:
              typeof d.popFileType === 'string' && d.popFileType.trim()
                ? d.popFileType.trim()
                : undefined,
            popFileSize:
              typeof d.popFileSize === 'number' && d.popFileSize > 0
                ? d.popFileSize
                : undefined,
            popUploadedAtMs:
              typeof d.popUploadedAtMs === 'number' && d.popUploadedAtMs > 0
                ? d.popUploadedAtMs
                : undefined,
            payrollRunId: typeof d.payrollRunId === 'string' ? d.payrollRunId : undefined,
            stockPurchaseId: typeof d.stockPurchaseId === 'string' ? d.stockPurchaseId : undefined,
            statutoryTemplateId:
              typeof d.statutoryTemplateId === 'string' && d.statutoryTemplateId.trim()
                ? d.statutoryTemplateId.trim()
                : undefined,
            statutoryPeriod:
              typeof d.statutoryPeriod === 'string' && d.statutoryPeriod.trim()
                ? d.statutoryPeriod.trim()
                : undefined,
            actorEmail: String(d.actorEmail ?? ''),
            createdAtMs: Number(d.createdAtMs ?? Date.now()),
          };
        });
        items.sort((a, b) => (b.expenseDate || '').localeCompare(a.expenseDate || '') || b.createdAtMs - a.createdAtMs);
        setBusinessExpenses(items);
        markSettled();
      },
      (error) => {
        markSettled();
        try {
          handleFirestoreError(error, OperationType.LIST, 'businessExpenses');
        } catch {
          // Diagnostic error logged
        }
          }
        )
      );

      trackListener(
        onSnapshot(
          query(collection(db, 'statutoryExpenses'), limit(150)),
          (snapshot) => {
            const items: StatutoryExpenseTemplate[] = snapshot.docs.map((docSnap) => {
              const d = docSnap.data();
              const branchScope: ExpenseBranchScope =
                d.branchScope === 'manzini' ||
                d.branchScope === 'mbabane' ||
                d.branchScope === 'mhlaleni'
                  ? d.branchScope
                  : 'shared';
              const pm = d.paymentMethod;
              const paymentMethod: FinancePaymentMethod =
                pm === 'momo' || pm === 'card' || pm === 'eft' ? pm : 'cash';
              const rawDay = Math.floor(Number(d.dayOfMonth ?? 1));
              const dayOfMonth = Number.isFinite(rawDay) ? Math.min(28, Math.max(1, rawDay)) : 1;
              return {
                id: docSnap.id,
                title: String(d.title ?? ''),
                category: (d.category as ExpenseCategory) || 'Rent & Utilities',
                amount: Number(d.amount ?? 0),
                branchScope,
                paymentMethod,
                vendor: String(d.vendor ?? ''),
                dayOfMonth,
                active: d.active !== false,
                autoAdd: d.autoAdd !== false,
                notes: String(d.notes ?? ''),
                actorEmail: String(d.actorEmail ?? ''),
                createdAtMs: Number(d.createdAtMs ?? Date.now()),
                updatedAtMs: Number(d.updatedAtMs ?? Date.now()),
              };
            });
            items.sort((a, b) => a.dayOfMonth - b.dayOfMonth || a.title.localeCompare(b.title));
            setStatutoryExpenses(items);
            markSettled();
          },
          (error) => {
            markSettled();
            try {
              handleFirestoreError(error, OperationType.LIST, 'statutoryExpenses');
            } catch {
              // Diagnostic error logged
            }
          }
        )
      );
    }

    if (canReadPayroll) {
      trackListener(
        onSnapshot(
          query(collection(db, 'employees'), limit(200)),
      (snapshot) => {
        const items: EmployeeRecord[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          const branchScope: FinanceScope =
            d.branchScope === 'manzini' || d.branchScope === 'mbabane'
              ? d.branchScope
              : 'shared';
          const pm = d.payoutMethod;
          const payoutMethod: EmployeePayoutMethod =
            pm === 'momo' || pm === 'eft' ? pm : 'cash';
          const rawCovers = Array.isArray(d.covers) ? d.covers : [];
          const covers: PayrollCoverItem[] = rawCovers
            .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
            .map((item, idx) => ({
              id: String(item.id ?? `cov-${idx}`),
              name: String(item.name ?? 'Staff Cover'),
              employeeShare: Math.max(0, Number(item.employeeShare ?? 0)),
              employerShare: Math.max(0, Number(item.employerShare ?? 0)),
            }));
          return {
            id: docSnap.id,
            fullName: String(d.fullName ?? ''),
            role: (d.role as EmployeeRole) || 'Sales Teller',
            branchScope,
            phone: String(d.phone ?? ''),
            email: String(d.email ?? ''),
            idNumber: String(d.idNumber ?? ''),
            baseSalary: Number(d.baseSalary ?? 0),
            commissionRatePercent: Number(d.commissionRatePercent ?? 0),
            payeEnabled: d.payeEnabled !== false,
            enpfEnabled: d.enpfEnabled !== false,
            isSeniorCitizen: Boolean(d.isSeniorCitizen),
            covers,
            payoutMethod,
            bankName: String(d.bankName ?? ''),
            payoutAccount: String(d.payoutAccount ?? ''),
            active: d.active !== false,
            hiredDate: String(d.hiredDate ?? ''),
            createdAtMs: Number(d.createdAtMs ?? Date.now()),
            updatedAtMs: Number(d.updatedAtMs ?? Date.now()),
          };
        });
        items.sort((a, b) => a.fullName.localeCompare(b.fullName));
        setEmployees(items);
        markSettled();
      },
      (error) => {
        markSettled();
        try {
          handleFirestoreError(error, OperationType.LIST, 'employees');
        } catch {
          // Diagnostic error logged
        }
          }
        )
      );

      trackListener(
        onSnapshot(
          query(collection(db, 'payrollRuns'), limit(500)),
      (snapshot) => {
        const items: PayrollRun[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          const branchScope: FinanceScope =
            d.branchScope === 'manzini' || d.branchScope === 'mbabane'
              ? d.branchScope
              : 'shared';
          const pm = d.paymentMethod;
          const paymentMethod: EmployeePayoutMethod =
            pm === 'momo' || pm === 'eft' ? pm : 'cash';
          const rawCovers = Array.isArray(d.covers) ? d.covers : [];
          const covers: PayrollCoverItem[] = rawCovers
            .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
            .map((item, idx) => ({
              id: String(item.id ?? `cov-${idx}`),
              name: String(item.name ?? 'Staff Cover'),
              employeeShare: Math.max(0, Number(item.employeeShare ?? 0)),
              employerShare: Math.max(0, Number(item.employerShare ?? 0)),
            }));
          const basePay = Number(d.basePay ?? 0);
          const commissionBonus = Number(d.commissionBonus ?? 0);
          const overtimeAllowance = Number(d.overtimeAllowance ?? 0);
          const payeAmount = Number(d.payeAmount ?? 0);
          const enpfEmployee = Number(d.enpfEmployee ?? 0);
          const enpfEmployer = Number(d.enpfEmployer ?? 0);
          const coverEmployeeTotal =
            typeof d.coverEmployeeTotal === 'number'
              ? d.coverEmployeeTotal
              : covers.reduce((acc, c) => acc + c.employeeShare, 0);
          const coverEmployerTotal =
            typeof d.coverEmployerTotal === 'number'
              ? d.coverEmployerTotal
              : covers.reduce((acc, c) => acc + c.employerShare, 0);
          const deductions = Number(d.deductions ?? 0);
          const otherDeductions =
            typeof d.otherDeductions === 'number'
              ? d.otherDeductions
              : Math.max(0, deductions - (payeAmount + enpfEmployee + coverEmployeeTotal));
          return {
            id: docSnap.id,
            payPeriod: String(d.payPeriod ?? ''),
            employeeId: String(d.employeeId ?? ''),
            employeeName: String(d.employeeName ?? ''),
            employeeEmail:
              typeof d.employeeEmail === 'string' && d.employeeEmail.trim()
                ? d.employeeEmail.trim().toLowerCase()
                : undefined,
            employeeRole: (d.employeeRole as EmployeeRole) || 'Sales Teller',
            employeeIdNumber: String(d.employeeIdNumber ?? ''),
            branchScope,
            basePay,
            commissionBonus,
            overtimeAllowance,
            payeAmount,
            enpfEmployee,
            enpfEmployer,
            covers,
            coverEmployeeTotal,
            coverEmployerTotal,
            otherDeductions,
            payeAuto: d.payeAuto !== false,
            enpfAuto: d.enpfAuto !== false,
            deductions,
            netPay: Number(d.netPay ?? 0),
            paymentMethod,
            payoutAccount: String(d.payoutAccount ?? ''),
            paymentReference: String(d.paymentReference ?? ''),
            popFileName: typeof d.popFileName === 'string' && d.popFileName ? d.popFileName : undefined,
            popFileType: typeof d.popFileType === 'string' && d.popFileType ? d.popFileType : undefined,
            popFileSize: typeof d.popFileSize === 'number' && d.popFileSize > 0 ? d.popFileSize : undefined,
            popUploadedAtMs: typeof d.popUploadedAtMs === 'number' && d.popUploadedAtMs > 0 ? d.popUploadedAtMs : undefined,
            status: d.status === 'paid' ? 'paid' : 'draft',
            paidDate: String(d.paidDate ?? ''),
            notes: String(d.notes ?? ''),
            loggedAsExpense: Boolean(d.loggedAsExpense),
            actorEmail: String(d.actorEmail ?? ''),
            createdAtMs: Number(d.createdAtMs ?? Date.now()),
          };
        });
        items.sort((a, b) => (b.payPeriod || '').localeCompare(a.payPeriod || '') || a.employeeName.localeCompare(b.employeeName));
        setPayrollRuns(items);
        markSettled();
      },
      (error) => {
        markSettled();
        try {
          handleFirestoreError(error, OperationType.LIST, 'payrollRuns');
        } catch {
          // Diagnostic error logged
        }
          }
        )
      );
    }

    if (canReadStockPurchases) {
      trackListener(
        onSnapshot(
          query(collection(db, 'stockPurchases'), limit(500)),
      (snapshot) => {
        const items: StockPurchase[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            supplierName: String(d.supplierName ?? ''),
            perfumeId: String(d.perfumeId ?? ''),
            supplyItemId: typeof d.supplyItemId === 'string' ? d.supplyItemId : undefined,
            perfumeName: String(d.perfumeName ?? ''),
            itemKind: d.itemKind === 'supply' ? 'supply' : 'perfume',
            sizeLabel: typeof d.sizeLabel === 'string' ? d.sizeLabel : undefined,
            branchId: d.branchId === 'mbabane' ? 'mbabane' : 'manzini',
            quantity: Number(d.quantity ?? 0),
            totalCost: Number(d.totalCost ?? 0),
            purchaseDate: String(d.purchaseDate ?? ''),
            reference: String(d.reference ?? ''),
            notes: String(d.notes ?? ''),
            addedToBranchStock: Boolean(d.addedToBranchStock),
            loggedAsExpense: Boolean(d.loggedAsExpense),
            actorEmail: String(d.actorEmail ?? ''),
            createdAtMs: Number(d.createdAtMs ?? Date.now()),
          };
        });
        items.sort((a, b) => (b.purchaseDate || '').localeCompare(a.purchaseDate || '') || b.createdAtMs - a.createdAtMs);
        setStockPurchases(items);
        markSettled();
      },
      (error) => {
        markSettled();
        try {
          handleFirestoreError(error, OperationType.LIST, 'stockPurchases');
        } catch {
          // Diagnostic error logged
        }
          }
        )
      );

      trackListener(
        onSnapshot(
          query(collection(db, 'supplyItems'), limit(300)),
      (snapshot) => {
        const items: SupplyItem[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          const bs = (d.branchStock ?? {}) as Record<string, unknown>;
          const rawType = d.itemType;
          const itemType: SupplyItemType =
            rawType === 'bottle' ||
            rawType === 'atomiser' ||
            rawType === 'box' ||
            rawType === 'label' ||
            rawType === 'oil-base'
              ? rawType
              : 'other';
          return {
            id: docSnap.id,
            name: String(d.name ?? ''),
            itemType,
            sizeLabel: String(d.sizeLabel ?? 'Universal'),
            unitCost: Number(d.unitCost ?? 0),
            lowStockThreshold: Number(d.lowStockThreshold ?? 20),
            branchStock: {
              manzini: Math.max(0, Number(bs.manzini ?? 0)),
              mbabane: Math.max(0, Number(bs.mbabane ?? 0)),
            },
            notes: String(d.notes ?? ''),
            createdAtMs: Number(d.createdAtMs ?? Date.now()),
            updatedAtMs: Number(d.updatedAtMs ?? Date.now()),
          };
        });
        items.sort((a, b) => a.name.localeCompare(b.name));
        setSupplyItems(items);
        markSettled();
      },
      (error) => {
        markSettled();
        try {
          handleFirestoreError(error, OperationType.LIST, 'supplyItems');
        } catch {
          // Diagnostic error logged
        }
          }
        )
      );

      trackListener(
        onSnapshot(
          query(collection(db, 'stockTransfers'), limit(300)),
      (snapshot) => {
        const items: StockTransfer[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          const rawItems = Array.isArray(d.items) ? d.items : [];
          const cleanItems: StockTransferItem[] = rawItems
            .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
            .map((x) => ({
              itemKind: x.itemKind === 'supply' ? 'supply' : 'perfume',
              itemId: String(x.itemId ?? ''),
              itemName: String(x.itemName ?? ''),
              sizeLabel: typeof x.sizeLabel === 'string' ? x.sizeLabel : undefined,
              quantity: Math.max(1, Number(x.quantity ?? 1)),
            }));
          return {
            id: docSnap.id,
            fromBranch: d.fromBranch === 'mbabane' ? 'mbabane' : 'manzini',
            toBranch: d.toBranch === 'manzini' ? 'manzini' : 'mbabane',
            transferDate: String(d.transferDate ?? ''),
            reference: String(d.reference ?? ''),
            driverOrNote: String(d.driverOrNote ?? ''),
            items: cleanItems,
            totalUnits: Number(d.totalUnits ?? cleanItems.reduce((s, i) => s + i.quantity, 0)),
            actorEmail: String(d.actorEmail ?? ''),
            createdAtMs: Number(d.createdAtMs ?? Date.now()),
          };
        });
        items.sort(
          (a, b) =>
            (b.transferDate || '').localeCompare(a.transferDate || '') ||
            b.createdAtMs - a.createdAtMs
        );
        setStockTransfers(items);
        markSettled();
      },
      (error) => {
        markSettled();
        try {
          handleFirestoreError(error, OperationType.LIST, 'stockTransfers');
        } catch {
          // Diagnostic error logged
        }
          }
        )
      );
    }

    if (canReadAssets) {
      trackListener(
        onSnapshot(
          query(collection(db, 'companyAssets'), limit(300)),
      (snapshot) => {
        const items: CompanyAsset[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          const branchScope: FinanceScope =
            d.branchScope === 'manzini' || d.branchScope === 'mbabane'
              ? d.branchScope
              : 'shared';
          const cat = d.category as AssetCategory;
          const validCats: AssetCategory[] = [
            'Store Equipment',
            'Furniture & Displays',
            'POS & Tech',
            'Vehicles & Delivery',
            'Property & Fittings',
            'Other',
          ];
          const cond = d.condition as AssetCondition;
          const validConds: AssetCondition[] = ['New', 'Good', 'Fair', 'Needs Repair', 'Retired'];
          return {
            id: docSnap.id,
            name: String(d.name ?? ''),
            category: validCats.includes(cat) ? cat : 'Other',
            branchScope,
            quantity: Math.max(1, Math.floor(Number(d.quantity ?? 1))),
            purchaseCost: Math.max(0, Number(d.purchaseCost ?? 0)),
            currentValue: Math.max(0, Number(d.currentValue ?? 0)),
            purchaseDate: String(d.purchaseDate ?? ''),
            condition: validConds.includes(cond) ? cond : 'Good',
            serialOrTag: String(d.serialOrTag ?? ''),
            notes: String(d.notes ?? ''),
            createdAtMs: Number(d.createdAtMs ?? Date.now()),
            updatedAtMs: Number(d.updatedAtMs ?? Date.now()),
          };
        });
        items.sort((a, b) => b.currentValue * b.quantity - a.currentValue * a.quantity || a.name.localeCompare(b.name));
        setCompanyAssets(items);
        markSettled();
      },
      (error) => {
        markSettled();
        try {
          handleFirestoreError(error, OperationType.LIST, 'companyAssets');
        } catch {
          // Diagnostic error logged
        }
          }
        )
      );
    }

    if (canReadExpenses) {
      trackListener(
        onSnapshot(
          query(collection(db, 'yearClosures'), limit(50)),
      (snapshot) => {
        const items: YearExpenseClosure[] = snapshot.docs
          .map((docSnap) => {
            const d = docSnap.data();
            const parsedYear = Number(d.year ?? docSnap.id);
            if (!Number.isFinite(parsedYear) || parsedYear < 2020) return null;
            return {
              year: Math.floor(parsedYear),
              status: d.status === 'confirmed' ? 'confirmed' : 'open',
              confirmedTotalAmount: Number(d.confirmedTotalAmount ?? 0),
              confirmedCount: Math.max(0, Math.floor(Number(d.confirmedCount ?? 0))),
              confirmedAtMs: Number(d.confirmedAtMs ?? 0),
              confirmedByEmail: String(d.confirmedByEmail ?? ''),
              note: String(d.note ?? ''),
              updatedAtMs: Number(d.updatedAtMs ?? 0),
            } satisfies YearExpenseClosure;
          })
          .filter((item): item is YearExpenseClosure => item !== null)
          .sort((a, b) => b.year - a.year);
        setYearClosures(items);
        markSettled();
      },
      (error) => {
        markSettled();
        try {
          handleFirestoreError(error, OperationType.LIST, 'yearClosures');
        } catch {
          // Diagnostic error logged
        }
          }
        )
      );
    }

    if (canReadCustomers) {
      trackListener(
        onSnapshot(
          query(collection(db, 'shopCustomers'), limit(3000)),
      (snapshot) => {
        const items: ShopCustomer[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          const gender = typeof d.gender === 'string' && d.gender.trim() ? d.gender.trim() : undefined;
          const location =
            typeof d.location === 'string' && d.location.trim() ? d.location.trim() : undefined;
          const inukaId =
            typeof d.inukaId === 'string' && d.inukaId.trim() ? d.inukaId.trim() : undefined;
          return {
            id: docSnap.id,
            fullName: String(d.fullName ?? ''),
            whatsappNumber: String(d.whatsappNumber ?? ''),
            preferredBranch:
              d.preferredBranch === 'mbabane'
                ? 'mbabane'
                : d.preferredBranch === 'mhlaleni'
                  ? 'mhlaleni'
                  : 'manzini',
            whatsappOptIn: d.whatsappOptIn !== false,
            totalPurchases: Math.max(0, Math.floor(Number(d.totalPurchases ?? 0))),
            totalSpent: Math.max(0, Number(d.totalSpent ?? 0)),
            lastPurchasedPerfume: String(d.lastPurchasedPerfume ?? ''),
            lastPurchaseAtMs: Number(d.lastPurchaseAtMs ?? 0),
            lastMessagedAtMs: Number(d.lastMessagedAtMs ?? 0),
            ...(gender ? { gender } : {}),
            ...(location ? { location } : {}),
            ...(inukaId ? { inukaId } : {}),
            notes: String(d.notes ?? ''),
            createdAtMs: Number(d.createdAtMs ?? Date.now()),
            updatedAtMs: Number(d.updatedAtMs ?? Date.now()),
          };
        });
        items.sort((a, b) => b.lastPurchaseAtMs - a.lastPurchaseAtMs || b.updatedAtMs - a.updatedAtMs);
        setShopCustomers(items);
        markSettled();
      },
      (error) => {
        markSettled();
        try {
          handleFirestoreError(error, OperationType.LIST, 'shopCustomers');
        } catch {
          // Diagnostic error logged
        }
          }
        )
      );
    }

    if (canReadWhatsappCampaigns) {
      trackListener(
        onSnapshot(
          query(collection(db, 'whatsappCampaigns'), limit(150)),
      (snapshot) => {
        const items: WhatsAppCampaignLog[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          const ct = d.campaignType;
          const campaignType: WhatsAppCampaignType =
            ct === 'thank-you' || ct === 'special-promo' ? ct : 'custom';
          return {
            id: docSnap.id,
            campaignType,
            title: String(d.title ?? ''),
            messageTemplate: String(d.messageTemplate ?? ''),
            recipientCount: Math.max(0, Number(d.recipientCount ?? 0)),
            sentCount: Math.max(0, Number(d.sentCount ?? 0)),
            actorEmail: String(d.actorEmail ?? ''),
            createdAtMs: Number(d.createdAtMs ?? Date.now()),
          };
        });
        items.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setWhatsappCampaigns(items);
        markSettled();
      },
      (error) => {
        markSettled();
        try {
          handleFirestoreError(error, OperationType.LIST, 'whatsappCampaigns');
        } catch {
          // Diagnostic error logged
        }
          }
        )
      );
    }

    if (canReadTaxCompliance) {
      trackListener(
        onSnapshot(
          query(collection(db, 'taxFilings'), limit(100)),
      (snapshot) => {
        const items: TaxFilingSnapshot[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          const r = d.regime;
          const regime: TaxRegimeType =
            r === 'company-pty' || r === 'presumptive-turnover' ? r : 'sole-trader';
          const st = d.status;
          const status: TaxFilingStatus = st === 'ready' || st === 'filed' ? st : 'draft';
          return {
            id: docSnap.id,
            taxYear: Number(d.taxYear ?? new Date().getFullYear()),
            periodKey: String(d.periodKey ?? 'annual'),
            regime,
            vatRegistered: Boolean(d.vatRegistered),
            grossTurnover: Number(d.grossTurnover ?? 0),
            deductibleExpenses: Number(d.deductibleExpenses ?? 0),
            taxableProfit: Number(d.taxableProfit ?? 0),
            estimatedIncomeTax: Number(d.estimatedIncomeTax ?? 0),
            estimatedVatPayable: Number(d.estimatedVatPayable ?? 0),
            payeRemitted: Number(d.payeRemitted ?? 0),
            enpfRemitted: Number(d.enpfRemitted ?? 0),
            status,
            referenceNumber: String(d.referenceNumber ?? ''),
            filedDate: String(d.filedDate ?? ''),
            notes: String(d.notes ?? ''),
            actorEmail: String(d.actorEmail ?? ''),
            updatedAtMs: Number(d.updatedAtMs ?? Date.now()),
          };
        });
        items.sort((a, b) => b.taxYear - a.taxYear || b.updatedAtMs - a.updatedAtMs);
        setTaxFilings(items);
        markSettled();
      },
      (error) => {
        markSettled();
        try {
          handleFirestoreError(error, OperationType.LIST, 'taxFilings');
        } catch {
          // Diagnostic error logged
        }
          }
        )
      );

      trackListener(
        onSnapshot(
          query(collection(db, 'watchdogReviews'), limit(300)),
      (snapshot) => {
        const items: WatchdogReview[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            alertKey: String(d.alertKey ?? docSnap.id),
            title: String(d.title ?? ''),
            status: d.status === 'dismissed' ? 'dismissed' : 'checked',
            note: String(d.note ?? ''),
            actorEmail: String(d.actorEmail ?? ''),
            reviewedAtMs: Number(d.reviewedAtMs ?? Date.now()),
          };
        });
        items.sort((a, b) => b.reviewedAtMs - a.reviewedAtMs);
        setWatchdogReviews(items);
        markSettled();
      },
      (error) => {
        markSettled();
        try {
          handleFirestoreError(error, OperationType.LIST, 'watchdogReviews');
        } catch {
          // Diagnostic error logged
        }
          }
        )
      );
    }

    if (pendingInitial === 0) {
      setOperationsLoading(false);
    }

    return () => {
      for (const unsub of unsubs) {
        unsub();
      }
    };
  }, [
    authReady,
    isOwner,
    adminConsoleActive,
    canReadBanking,
    canReadExpenses,
    canReadPayroll,
    canReadStockPurchases,
    canReadAssets,
    canReadCustomers,
    canReadWhatsappCampaigns,
    canReadTaxCompliance,
  ]);

  // 4c. Self-Service "My Payslips" Scoped Listener (only runs when user has my-payslips without full payroll read)
  useEffect(() => {
    const cleanEmail = (user?.email ?? '').trim().toLowerCase();
    if (
      !authReady ||
      !isOwner ||
      !adminConsoleActive ||
      !canReadMyPayslips ||
      !cleanEmail ||
      canReadPayroll
    ) {
      setMyPayslipsRaw([]);
      setMyPayslipsLoading(false);
      return;
    }

    setMyPayslipsLoading(true);
    const unsub = onSnapshot(
      query(
        collection(db, 'payrollRuns'),
        where('employeeEmail', '==', cleanEmail),
        limit(120)
      ),
      (snapshot) => {
        const items: PayrollRun[] = snapshot.docs.map((docSnap) => {
          const d = docSnap.data();
          const branchScope: FinanceScope =
            d.branchScope === 'manzini' || d.branchScope === 'mbabane'
              ? d.branchScope
              : 'shared';
          const pm = d.paymentMethod;
          const paymentMethod: EmployeePayoutMethod =
            pm === 'momo' || pm === 'eft' ? pm : 'cash';
          const rawCovers = Array.isArray(d.covers) ? d.covers : [];
          const covers: PayrollCoverItem[] = rawCovers
            .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
            .map((item, idx) => ({
              id: String(item.id ?? `cov-${idx}`),
              name: String(item.name ?? 'Staff Cover'),
              employeeShare: Math.max(0, Number(item.employeeShare ?? 0)),
              employerShare: Math.max(0, Number(item.employerShare ?? 0)),
            }));
          const basePay = Number(d.basePay ?? 0);
          const commissionBonus = Number(d.commissionBonus ?? 0);
          const overtimeAllowance = Number(d.overtimeAllowance ?? 0);
          const payeAmount = Number(d.payeAmount ?? 0);
          const enpfEmployee = Number(d.enpfEmployee ?? 0);
          const enpfEmployer = Number(d.enpfEmployer ?? 0);
          const coverEmployeeTotal =
            typeof d.coverEmployeeTotal === 'number'
              ? d.coverEmployeeTotal
              : covers.reduce((acc, c) => acc + c.employeeShare, 0);
          const coverEmployerTotal =
            typeof d.coverEmployerTotal === 'number'
              ? d.coverEmployerTotal
              : covers.reduce((acc, c) => acc + c.employerShare, 0);
          const deductions = Number(d.deductions ?? 0);
          const otherDeductions =
            typeof d.otherDeductions === 'number'
              ? d.otherDeductions
              : Math.max(0, deductions - (payeAmount + enpfEmployee + coverEmployeeTotal));
          return {
            id: docSnap.id,
            payPeriod: String(d.payPeriod ?? ''),
            employeeId: String(d.employeeId ?? ''),
            employeeName: String(d.employeeName ?? ''),
            employeeEmail:
              typeof d.employeeEmail === 'string' && d.employeeEmail.trim()
                ? d.employeeEmail.trim().toLowerCase()
                : cleanEmail,
            employeeRole: (d.employeeRole as EmployeeRole) || 'Sales Teller',
            employeeIdNumber: String(d.employeeIdNumber ?? ''),
            branchScope,
            basePay,
            commissionBonus,
            overtimeAllowance,
            payeAmount,
            enpfEmployee,
            enpfEmployer,
            covers,
            coverEmployeeTotal,
            coverEmployerTotal,
            otherDeductions,
            payeAuto: d.payeAuto !== false,
            enpfAuto: d.enpfAuto !== false,
            deductions,
            netPay: Number(d.netPay ?? 0),
            paymentMethod,
            payoutAccount: String(d.payoutAccount ?? ''),
            paymentReference: String(d.paymentReference ?? ''),
            popFileName:
              typeof d.popFileName === 'string' && d.popFileName ? d.popFileName : undefined,
            popFileType:
              typeof d.popFileType === 'string' && d.popFileType ? d.popFileType : undefined,
            popFileSize:
              typeof d.popFileSize === 'number' && d.popFileSize > 0 ? d.popFileSize : undefined,
            popUploadedAtMs:
              typeof d.popUploadedAtMs === 'number' && d.popUploadedAtMs > 0
                ? d.popUploadedAtMs
                : undefined,
            status: d.status === 'paid' ? 'paid' : 'draft',
            paidDate: String(d.paidDate ?? ''),
            notes: String(d.notes ?? ''),
            loggedAsExpense: Boolean(d.loggedAsExpense),
            actorEmail: String(d.actorEmail ?? ''),
            createdAtMs: Number(d.createdAtMs ?? Date.now()),
          };
        });
        items.sort(
          (a, b) =>
            (b.payPeriod || '').localeCompare(a.payPeriod || '') || b.createdAtMs - a.createdAtMs
        );
        setMyPayslipsRaw(items);
        setMyPayslipsLoading(false);
      },
      (error) => {
        setMyPayslipsLoading(false);
        try {
          handleFirestoreError(error, OperationType.LIST, 'payrollRuns');
        } catch {
          // Diagnostic error logged
        }
      }
    );

    return () => unsub();
  }, [authReady, isOwner, adminConsoleActive, canReadMyPayslips, canReadPayroll, user?.email]);

  const myPayslips = useMemo<PayrollRun[]>(() => {
    const cleanEmail = (user?.email ?? '').trim().toLowerCase();
    if (!cleanEmail) return [];
    if (!canReadPayroll) return myPayslipsRaw;
    const empEmailById = new Map<string, string>();
    for (const emp of employees) {
      const em = (emp.email ?? '').trim().toLowerCase();
      if (em) empEmailById.set(emp.id, em);
    }
    return payrollRuns
      .filter((run) => {
        const direct = (run.employeeEmail ?? '').trim().toLowerCase();
        const linked = empEmailById.get(run.employeeId) ?? '';
        return direct === cleanEmail || linked === cleanEmail;
      })
      .sort(
        (a, b) =>
          (b.payPeriod || '').localeCompare(a.payPeriod || '') || b.createdAtMs - a.createdAtMs
      );
  }, [user?.email, canReadPayroll, myPayslipsRaw, employees, payrollRuns]);

  // 4d. Silent one-time backfill: stamp lowercase employeeEmail onto legacy payrollRuns so staff can view their own payslips
  useEffect(() => {
    if (!isOwner || !canWritePayroll || !user?.uid) return;
    if (employees.length === 0 || payrollRuns.length === 0) return;

    const empEmailById = new Map<string, string>();
    for (const emp of employees) {
      const em = (emp.email ?? '').trim().toLowerCase();
      if (em) empEmailById.set(emp.id, em);
    }
    if (empEmailById.size === 0) return;

    const pending = payrollRuns
      .filter((run) => {
        const targetEmail = empEmailById.get(run.employeeId);
        if (!targetEmail) return false;
        const current = (run.employeeEmail ?? '').trim().toLowerCase();
        if (current === targetEmail) return false;
        return !syncedPayrollEmailsRef.current.has(`${run.id}:${targetEmail}`);
      })
      .slice(0, 40);

    if (pending.length === 0) return;

    const batch = writeBatch(db);
    for (const run of pending) {
      const targetEmail = empEmailById.get(run.employeeId)!;
      syncedPayrollEmailsRef.current.add(`${run.id}:${targetEmail}`);
      batch.update(doc(db, 'payrollRuns', run.id), {
        employeeEmail: targetEmail,
        ownerUid: user.uid,
        updatedAt: serverTimestamp(),
      });
    }
    void batch.commit().catch(() => {
      // Non-blocking background sync
    });
  }, [isOwner, canWritePayroll, user?.uid, employees, payrollRuns]);

  // 5. Lazy On-Demand Loader for Secondary Collections (Combos, Layering Ideas, Hampers)
  const ensureSecondaryLoaded = useCallback(
    async (section: 'combos' | 'layering' | 'hampers') => {
      const existingPromise = secondaryInFlightRef.current[section];
      if (existingPromise) return existingPromise;

      if (!adminConsoleActive && isCacheFresh(section, SECONDARY_TTL_MS)) {
        const hasCached =
          (section === 'combos' && liveCombos.length > 0) ||
          (section === 'layering' && liveLayeringIdeas.length > 0) ||
          (section === 'hampers' && liveHampers.length > 0);
        if (hasCached) {
          recordFirestoreRead(`${section}:cache-hit`, 0, 0, true);
          return;
        }
      }

      const task = (async () => {
        const started = performance.now();
        try {
          if (section === 'combos') {
            setCombosLoading(true);
            const q = isOwner
              ? query(collection(db, 'combos'))
              : query(collection(db, 'combos'), where('active', '==', true));
            const snap = await withRetry(() => getDocs(q), { maxAttempts: 2 });
            recordFirestoreRead('combos:getDocs', snap.docs.length, performance.now() - started);
            const items: ComboDeal[] = snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                title: String(d.title ?? ''),
                subtitle: String(d.subtitle ?? ''),
                perfumeNames: Array.isArray(d.perfumeNames)
                  ? d.perfumeNames.map(String)
                  : [],
                sizeLabel: String(d.sizeLabel ?? ''),
                regularPrice: Number(d.regularPrice ?? 0),
                comboPrice: Number(d.comboPrice ?? 0),
                tag: String(d.tag ?? ''),
                featured: Boolean(d.featured),
                active: Boolean(d.active),
              };
            });
            items.sort((a, b) => Number(b.featured) - Number(a.featured));
            setLiveCombos(items);
            try {
              if (items.length > 0) {
                localStorage.setItem(COMBOS_CACHE_KEY, JSON.stringify(items));
                setCacheTimestamp('combos');
              } else {
                localStorage.removeItem(COMBOS_CACHE_KEY);
              }
            } catch {
              // Ignore storage errors
            }
          } else if (section === 'layering') {
            setLayeringLoading(true);
            const q = isOwner
              ? query(collection(db, 'layeringIdeas'))
              : query(collection(db, 'layeringIdeas'), where('active', '==', true));
            const snap = await withRetry(() => getDocs(q), { maxAttempts: 2 });
            recordFirestoreRead(
              'layeringIdeas:getDocs',
              snap.docs.length,
              performance.now() - started
            );
            const items: LayeringIdea[] = snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                title: String(d.title ?? ''),
                vibe: String(d.vibe ?? ''),
                basePerfumeName: String(d.basePerfumeName ?? ''),
                topPerfumeName: String(d.topPerfumeName ?? ''),
                sprayRatio: String(d.sprayRatio ?? ''),
                occasion: String(d.occasion ?? ''),
                whyItWorks: String(d.whyItWorks ?? ''),
                active: Boolean(d.active),
              };
            });
            items.sort((a, b) => a.title.localeCompare(b.title));
            setLiveLayeringIdeas(items);
            try {
              if (items.length > 0) {
                localStorage.setItem(LAYERING_CACHE_KEY, JSON.stringify(items));
                setCacheTimestamp('layering');
              } else {
                localStorage.removeItem(LAYERING_CACHE_KEY);
              }
            } catch {
              // Ignore storage errors
            }
          } else {
            setHampersLoading(true);
            const q = isOwner
              ? query(collection(db, 'hampers'))
              : query(collection(db, 'hampers'), where('active', '==', true));
            const snap = await withRetry(() => getDocs(q), { maxAttempts: 2 });
            recordFirestoreRead('hampers:getDocs', snap.docs.length, performance.now() - started);
            const items: GiftHamper[] = snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                title: String(d.title ?? ''),
                occasion: String(d.occasion ?? 'For Her'),
                subtitle: String(d.subtitle ?? ''),
                itemsIncluded: Array.isArray(d.itemsIncluded)
                  ? d.itemsIncluded.map(String).filter(Boolean)
                  : [],
                regularPrice: Number(d.regularPrice ?? 0),
                hamperPrice: Number(d.hamperPrice ?? 0),
                image: resolveHamperImage(d.image, d.occasion),
                giftWrapNote: String(d.giftWrapNote ?? ''),
                availability: d.availability ?? 'In Stock',
                featured: Boolean(d.featured),
                active: Boolean(d.active),
              };
            });
            items.sort(
              (a, b) =>
                Number(b.featured) - Number(a.featured) || a.title.localeCompare(b.title)
            );
            setLiveHampers(items);
            try {
              if (items.length > 0) {
                localStorage.setItem(HAMPERS_CACHE_KEY, JSON.stringify(items));
                setCacheTimestamp('hampers');
              } else {
                localStorage.removeItem(HAMPERS_CACHE_KEY);
              }
            } catch {
              // Ignore storage errors
            }
          }
        } catch {
          // Graceful fallback to starter items
        } finally {
          if (section === 'combos') setCombosLoading(false);
          else if (section === 'layering') setLayeringLoading(false);
          else setHampersLoading(false);
          secondaryInFlightRef.current[section] = undefined;
        }
      })();

      secondaryInFlightRef.current[section] = task;
      return task;
    },
    [
      adminConsoleActive,
      isOwner,
      liveCombos.length,
      liveLayeringIdeas.length,
      liveHampers.length,
    ]
  );

  // Admin-only real-time listeners for combos, layering, hampers when Admin Console is active
  useEffect(() => {
    if (!authReady || !isOwner || !adminConsoleActive) return;

    const unsubCombos = onSnapshot(query(collection(db, 'combos')), (snap) => {
      const items: ComboDeal[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          title: String(d.title ?? ''),
          subtitle: String(d.subtitle ?? ''),
          perfumeNames: Array.isArray(d.perfumeNames) ? d.perfumeNames.map(String) : [],
          sizeLabel: String(d.sizeLabel ?? ''),
          regularPrice: Number(d.regularPrice ?? 0),
          comboPrice: Number(d.comboPrice ?? 0),
          tag: String(d.tag ?? ''),
          featured: Boolean(d.featured),
          active: Boolean(d.active),
        };
      });
      items.sort((a, b) => Number(b.featured) - Number(a.featured));
      setLiveCombos(items);
      setCombosLoading(false);
    });

    const unsubLayer = onSnapshot(query(collection(db, 'layeringIdeas')), (snap) => {
      const items: LayeringIdea[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          title: String(d.title ?? ''),
          vibe: String(d.vibe ?? ''),
          basePerfumeName: String(d.basePerfumeName ?? ''),
          topPerfumeName: String(d.topPerfumeName ?? ''),
          sprayRatio: String(d.sprayRatio ?? ''),
          occasion: String(d.occasion ?? ''),
          whyItWorks: String(d.whyItWorks ?? ''),
          active: Boolean(d.active),
        };
      });
      items.sort((a, b) => a.title.localeCompare(b.title));
      setLiveLayeringIdeas(items);
      setLayeringLoading(false);
    });

    const unsubHampers = onSnapshot(query(collection(db, 'hampers')), (snap) => {
      const items: GiftHamper[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          title: String(d.title ?? ''),
          occasion: String(d.occasion ?? 'For Her'),
          subtitle: String(d.subtitle ?? ''),
          itemsIncluded: Array.isArray(d.itemsIncluded)
            ? d.itemsIncluded.map(String).filter(Boolean)
            : [],
          regularPrice: Number(d.regularPrice ?? 0),
          hamperPrice: Number(d.hamperPrice ?? 0),
          image: resolveHamperImage(d.image, d.occasion),
          giftWrapNote: String(d.giftWrapNote ?? ''),
          availability: d.availability ?? 'In Stock',
          featured: Boolean(d.featured),
          active: Boolean(d.active),
        };
      });
      items.sort(
        (a, b) => Number(b.featured) - Number(a.featured) || a.title.localeCompare(b.title)
      );
      setLiveHampers(items);
      setHampersLoading(false);
    });

    return () => {
      unsubCombos();
      unsubLayer();
      unsubHampers();
    };
  }, [authReady, isOwner, adminConsoleActive]);

  const usingSampleFallback = !catalogueLoading && livePerfumes.length === 0;
  const perfumes = livePerfumes.length > 0 ? livePerfumes : fragranceCatalogue;
  const usingSampleCombos = !combosLoading && liveCombos.length === 0;
  const combos = liveCombos.length > 0 ? liveCombos : starterCombos;
  const usingSampleLayering = !layeringLoading && liveLayeringIdeas.length === 0;
  const layeringIdeas =
    liveLayeringIdeas.length > 0 ? liveLayeringIdeas : starterLayeringIdeas;
  const usingSampleHampers = !hampersLoading && liveHampers.length === 0;
  const hampers = liveHampers.length > 0 ? liveHampers : starterHampers;

  const signInOwnerWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const signInOwnerWithPassword = useCallback(
    async (loginInput: string, password: string) => {
      const email = normalizeAdminEmailInput(loginInput);
      if (!password) {
        throw new Error('Please enter your admin password.');
      }
      await signInWithEmailAndPassword(auth, email, password);
    },
    []
  );

  const sendOwnerPasswordReset = useCallback(async (loginInput: string): Promise<string> => {
    const email = normalizeAdminEmailInput(loginInput);
    await sendPasswordResetEmail(auth, email);
    return email;
  }, []);

  const resendOwnerVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) {
      throw new Error('Sign in first before sending verification email.');
    }
    await sendEmailVerification(auth.currentUser);
  }, []);

  const refreshAuthUser = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    setUser(auth.currentUser);
    setAuthRevision((r) => r + 1);
    return Boolean(auth.currentUser.emailVerified);
  }, []);

  const setOwnerPasswordCredential = useCallback(async (newPassword: string) => {
    const current = auth.currentUser;
    if (!current || !current.email) {
      throw new Error('You must be signed in as the store owner.');
    }
    if (newPassword.length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }
    const hasPasswordProvider = current.providerData.some(
      (p) => p.providerId === 'password'
    );
    if (hasPasswordProvider) {
      await updatePassword(current, newPassword);
    } else {
      const cred = EmailAuthProvider.credential(current.email, newPassword);
      await linkWithCredential(current, cred);
    }
    setAuthRevision((r) => r + 1);
  }, []);

  const signOutOwner = useCallback(async () => {
    await signOut(auth);
  }, []);

  const signUpPartnerWithPassword = useCallback(
    async (displayName: string, email: string, password: string) => {
      const cleanName = sanitizeText(displayName, 120);
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanName) throw new Error('Enter your full name or creator name.');
      if (!cleanEmail || !cleanEmail.includes('@')) {
        throw new Error('Enter a valid email address.');
      }
      if (password.length < 6) {
        throw new Error('Password must be at least 6 characters.');
      }
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      await updateProfile(cred.user, { displayName: cleanName });
      await sendEmailVerification(cred.user);
      setAuthRevision((r) => r + 1);
    },
    []
  );

  const signInPartnerWithPassword = useCallback(async (email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Enter your account email address.');
    }
    if (!password) {
      throw new Error('Enter your password.');
    }
    await signInWithEmailAndPassword(auth, cleanEmail, password);
  }, []);

  const signInPartnerWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const sendPartnerPasswordReset = useCallback(async (email: string): Promise<string> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Enter your account email address first.');
    }
    await sendPasswordResetEmail(auth, cleanEmail);
    return cleanEmail;
  }, []);

  const submitPartnerApplication = useCallback(
    async (input: PartnerApplicationInput): Promise<void> => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified || !current.email) {
        throw new Error('Please sign in and verify your email first.');
      }
      const cleanName = sanitizeText(input.displayName, 120);
      if (!cleanName) throw new Error('Your name is required.');
      const cleanCode = sanitizePromoCode(input.requestedCode);
      if (cleanCode.length < 2) {
        throw new Error('Preferred referral code must be at least 2 letters or numbers.');
      }
      const cleanHandle = sanitizeText(input.socialHandle, 100);
      const cleanAccount = sanitizeText(input.payoutAccount, 160);
      const path = `referralPartners/${current.uid}`;

      try {
        await setDoc(doc(db, 'referralPartners', current.uid), {
          uid: current.uid,
          email: current.email.toLowerCase(),
          displayName: cleanName,
          socialHandle: cleanHandle,
          requestedCode: cleanCode,
          assignedCode: '',
          payoutMethod: input.payoutMethod,
          payoutAccount: cleanAccount,
          status: 'pending',
          ownerUid: current.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    },
    []
  );

  const updatePartnerProfile = useCallback(
    async (input: PartnerApplicationInput): Promise<void> => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) {
        throw new Error('Please sign in and verify your email first.');
      }
      const cleanName = sanitizeText(input.displayName, 120);
      if (!cleanName) throw new Error('Display name is required.');
      const cleanCode = sanitizePromoCode(input.requestedCode);
      if (cleanCode.length < 2) {
        throw new Error('Preferred referral code must be at least 2 letters or numbers.');
      }
      const path = `referralPartners/${current.uid}`;
      try {
        await setDoc(
          doc(db, 'referralPartners', current.uid),
          {
            displayName: cleanName,
            socialHandle: sanitizeText(input.socialHandle, 100),
            requestedCode: cleanCode,
            payoutMethod: input.payoutMethod,
            payoutAccount: sanitizeText(input.payoutAccount, 160),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    []
  );

  const lookupCouponByCode = useCallback(
    async (rawCode: string): Promise<{ coupon: Coupon | null; error?: string }> => {
      const code = sanitizePromoCode(rawCode);
      if (code.length < 2) {
        return { coupon: null, error: 'Enter a valid coupon code (letters/numbers).' };
      }

      const cached = readSessionLookupCache<{ coupon: Coupon | null; error?: string }>(
        COUPON_LOOKUP_CACHE_KEY,
        code
      );
      if (cached) {
        recordFirestoreRead(`coupon:${code}:cache`, 0, 0, true);
        return cached;
      }

      const flightKey = `coupon:${code}`;
      const inFlight = promoLookupInFlightRef.current[flightKey] as
        | Promise<{ coupon: Coupon | null; error?: string }>
        | undefined;
      if (inFlight) return inFlight;

      const task = (async () => {
        const started = performance.now();
        const path = `coupons/${code}`;
        try {
          const snap = await withRetry(() => getDoc(doc(db, 'coupons', code)), {
            maxAttempts: 2,
          });
          recordFirestoreRead(path, 1, performance.now() - started);
          if (!snap.exists()) {
            const res = { coupon: null, error: `Coupon code "${code}" was not found or is inactive.` };
            writeSessionLookupCache(COUPON_LOOKUP_CACHE_KEY, code, res);
            return res;
          }
          const d = snap.data();
          const coupon: Coupon = {
            id: snap.id,
            code: String(d.code ?? snap.id),
            description: String(d.description ?? ''),
            discountType: d.discountType === 'fixed' ? 'fixed' : 'percentage',
            discountValue: Number(d.discountValue ?? 0),
            minOrderAmount: Number(d.minOrderAmount ?? 0),
            appliesTo:
              d.appliesTo === 'specials' || d.appliesTo === 'full-bottles'
                ? d.appliesTo
                : 'all',
            active: Boolean(d.active),
          };
          const res = !coupon.active
            ? { coupon: null, error: `Coupon "${code}" is not active right now.` }
            : { coupon };
          writeSessionLookupCache(COUPON_LOOKUP_CACHE_KEY, code, res);
          return res;
        } catch (error) {
          if (isPermissionDeniedError(error)) {
            const res = { coupon: null, error: `Coupon "${code}" is invalid or currently paused.` };
            writeSessionLookupCache(COUPON_LOOKUP_CACHE_KEY, code, res);
            return res;
          }
          handleFirestoreError(error, OperationType.GET, path);
        } finally {
          promoLookupInFlightRef.current[flightKey] = undefined;
        }
      })();

      promoLookupInFlightRef.current[flightKey] = task;
      return task;
    },
    []
  );

  const lookupReferralByCode = useCallback(
    async (
      rawCode: string
    ): Promise<{ referral: PublicReferral | null; error?: string }> => {
      const code = sanitizePromoCode(rawCode);
      if (code.length < 2) {
        return {
          referral: null,
          error: 'Enter a valid referral code (letters/numbers).',
        };
      }

      const cached = readSessionLookupCache<{
        referral: PublicReferral | null;
        error?: string;
      }>(REFERRAL_LOOKUP_CACHE_KEY, code);
      if (cached) {
        recordFirestoreRead(`publicReferral:${code}:cache`, 0, 0, true);
        return cached;
      }

      const flightKey = `referral:${code}`;
      const inFlight = promoLookupInFlightRef.current[flightKey] as
        | Promise<{ referral: PublicReferral | null; error?: string }>
        | undefined;
      if (inFlight) return inFlight;

      const task = (async () => {
        const started = performance.now();
        const path = `publicReferrals/${code}`;
        try {
          const snap = await withRetry(() => getDoc(doc(db, 'publicReferrals', code)), {
            maxAttempts: 2,
          });
          recordFirestoreRead(path, 1, performance.now() - started);
          if (!snap.exists()) {
            const res = {
              referral: null,
              error: `Referral code "${code}" was not found or is inactive.`,
            };
            writeSessionLookupCache(REFERRAL_LOOKUP_CACHE_KEY, code, res);
            return res;
          }
          const d = snap.data();
          const referral: PublicReferral = {
            id: snap.id,
            code: String(d.code ?? snap.id),
            influencerName: String(d.influencerName ?? ''),
            socialHandle: String(d.socialHandle ?? ''),
            followerDiscountType:
              d.followerDiscountType === 'percentage' ||
                d.followerDiscountType === 'fixed'
                ? d.followerDiscountType
                : 'none',
            followerDiscountValue: Number(d.followerDiscountValue ?? 0),
            active: Boolean(d.active),
          };
          const res = !referral.active
            ? { referral: null, error: `Referral code "${code}" is currently paused.` }
            : { referral };
          writeSessionLookupCache(REFERRAL_LOOKUP_CACHE_KEY, code, res);
          return res;
        } catch (error) {
          if (isPermissionDeniedError(error)) {
            const res = {
              referral: null,
              error: `Referral code "${code}" is invalid or currently paused.`,
            };
            writeSessionLookupCache(REFERRAL_LOOKUP_CACHE_KEY, code, res);
            return res;
          }
          handleFirestoreError(error, OperationType.GET, path);
        } finally {
          promoLookupInFlightRef.current[flightKey] = undefined;
        }
      })();

      promoLookupInFlightRef.current[flightKey] = task;
      return task;
    },
    []
  );

  const recordCheckoutReferralSale = useCallback(
    async (input: CheckoutReferralSaleInput): Promise<void> => {
      const code = sanitizePromoCode(input.referral.code);
      if (code.length < 2 || !input.referral.active) return;

      const reportedSubtotal = Math.min(
        250000,
        Math.max(0, Math.round(input.reportedSubtotal * 100) / 100)
      );
      const reportedDiscount = Math.min(
        reportedSubtotal,
        Math.max(0, Math.round(input.reportedDiscount * 100) / 100)
      );

      const cleanSummary = sanitizeText(input.orderSummary || 'WhatsApp Order', 240);
      const cleanRef = sanitizeText(input.customerRef, 120);
      const fingerprint = `${code}|${reportedSubtotal}|${cleanRef}|${cleanSummary.slice(0, 80)}`;
      const now = Date.now();
      const lastLoggedAt = recentReferralSalesRef.current.get(fingerprint) ?? 0;
      if (now - lastLoggedAt < DUPLICATE_REFERRAL_WINDOW_MS) {
        return;
      }
      recentReferralSalesRef.current.set(fingerprint, now);

      // 5-minute deterministic attribution ID to mitigate accidental double-taps / replay duplicates
      const bucket5m = Math.floor(now / 300_000).toString(36);
      const fpHash = sha256Hex(fingerprint).slice(0, 10);
      const attrId = `ra-${code.toLowerCase().slice(0, 16)}-${bucket5m}-${fpHash}`;

      try {
        await withRetry(
          () =>
            setDoc(doc(db, 'referralAttributions', attrId), {
              referralCode: code,
              influencerName:
                sanitizeText(input.referral.influencerName, 120) || code,
              orderSummary: cleanSummary || 'WhatsApp Order',
              reportedSubtotal,
              reportedDiscount,
              customerRef: cleanRef,
              status: 'pending',
              convertedSaleId: '',
              ownerUid:
                auth.currentUser?.uid && isOwner ? auth.currentUser.uid : 'guest-checkout',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
          { maxAttempts: 2 }
        );
      } catch {
        // Non-blocking: duplicate bucket collisions (!exists guard) or offline state never break WhatsApp handoff
      }
    },
    [isOwner]
  );

  const requireOwnerUid = useCallback((): string => {
    const uid = auth.currentUser?.uid;
    if (!uid || !isOwner) {
      throw new Error('Owner authorization required.');
    }
    return uid;
  }, [isOwner]);

  const writeAuditLog = useCallback(
    async (entry: {
      action: AuditAction;
      section: AuditSection;
      targetId: string;
      targetLabel: string;
      summary: string;
      changes: string[];
    }): Promise<void> => {
      const currentUser = auth.currentUser;
      const actorEmail = (currentUser?.email ?? '').trim().slice(0, 160);
      if (!currentUser?.uid || !isOwner || actorEmail.length < 3) return;

      const actorUsername = deriveAdminUsername(actorEmail, currentUser.displayName);
      const auditId = `audit-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 7)}`;

      try {
        await withRetry(
          () =>
            setDoc(doc(db, 'auditLogs', auditId), {
              actorEmail,
              actorUsername: actorUsername.slice(0, 80) || 'admin',
              action: entry.action,
              section: entry.section,
              targetId: (entry.targetId.trim() || 'item').slice(0, 160),
              targetLabel: (entry.targetLabel.trim() || 'Store Item').slice(0, 160),
              summary: (entry.summary.trim() || 'Updated record').slice(0, 300),
              changes: sanitizeAuditChanges(entry.changes),
              ownerUid: currentUser.uid,
              createdAt: serverTimestamp(),
            }),
          { maxAttempts: 2 }
        );
      } catch {
        console.warn('Audit log write skipped due to network or permission failure.');
      }
    },
    [isOwner]
  );

  const savePerfume = useCallback(
    async (input: PerfumeInput, existingId?: string): Promise<string> => {
      const ownerUid = requireOwnerUid();
      const id = existingId || `${slugifyId(input.name)}-${Date.now().toString(36)}`;
      const slug = (
        input.slug?.trim() ||
        slugifyId(`${input.brand}-${input.name}`) ||
        id
      ).slice(0, 160);

      const cleanName = sanitizeText(input.name, 140);
      const cleanBrand = sanitizeText(input.brand, 100);
      if (!cleanName) throw new Error('Perfume name is required.');
      if (!cleanBrand) throw new Error('Perfume house / brand is required.');

      const sanitizedSizes = normalizeAndDedupeSizes(input.sizes.slice(0, 12));
      if (sanitizedSizes.length === 0) {
        throw new Error('At least one bottle size must be configured.');
      }

      const cleanNotes = (arr: string[]) =>
        arr.map((n) => sanitizeText(n, 60)).filter(Boolean).slice(0, 10);

      const specialDiscountType: SpecialDiscountType =
        input.specialDiscountType === 'fixed' ? 'fixed' : 'percentage';

      const parsedDiscount = Number(input.specialDiscountPercent ?? 0);
      const safeDiscount = Number.isFinite(parsedDiscount)
        ? Math.min(90, Math.max(0, parsedDiscount))
        : 0;

      const parsedAmount = Number(input.specialDiscountAmount ?? 0);
      const safeDiscountAmount = Number.isFinite(parsedAmount)
        ? Math.min(50000, Math.max(0, Math.round(parsedAmount * 100) / 100))
        : 0;

      const cleanDescription = (
        stripSupplierAttribution(sanitizeText(input.description, 2000)) ||
        `${cleanName} by ${cleanBrand} — curated Arabian fragrance.`
      ).slice(0, 2000);

      const ref = doc(db, 'perfumes', id);
      const path = `perfumes/${id}`;

      const cleanBranches =
        input.availability === 'Out of Stock'
          ? []
          : normalizeBranches(input.availableBranches ?? ['manzini', 'mbabane']);

      const cleanBranchStock = normalizeBranchStock(input.branchStock);

      const cleanImage = (
        input.image.trim() || '/images/perfume-placeholder.png'
      ).slice(0, 500);
      const basePayload = {
        slug,
        isSampleListing: Boolean(input.isSampleListing),
        name: cleanName,
        brand: cleanBrand,
        category: input.category,
        concentration: sanitizeText(input.concentration, 100) || 'Eau de Parfum',
        description: cleanDescription,
        image: cleanImage,
        notes: {
          top: cleanNotes(input.notes.top),
          heart: cleanNotes(input.notes.heart),
          base: cleanNotes(input.notes.base),
        },
        sizes: sanitizedSizes,
        availability: input.availability,
        availableBranches: cleanBranches,
        ...(cleanBranchStock ? { branchStock: cleanBranchStock } : {}),
        featured: Boolean(input.featured),
        bestseller: Boolean(input.bestseller),
        isUnboxed: Boolean(input.isUnboxed),
        isNewArrival: Boolean(input.isNewArrival),
        isInukaProduct: Boolean(input.isInukaProduct),
        onSpecial: Boolean(input.onSpecial),
        specialLabel: sanitizeText(input.specialLabel ?? '', 60),
        specialDiscountType,
        specialDiscountPercent: safeDiscount,
        specialDiscountAmount: safeDiscountAmount,
        updatedAt: serverTimestamp(),
      };

      const previousList = livePerfumesRef.current;
      const prevPerfume = existingId
        ? previousList.find((p) => p.id === existingId)
        : undefined;

      const updatedProduct: FragranceProduct = {
        id,
        slug,
        isSampleListing: basePayload.isSampleListing,
        name: cleanName,
        brand: cleanBrand,
        category: input.category,
        concentration: basePayload.concentration,
        description: cleanDescription,
        image: cleanImage,
        notes: basePayload.notes,
        sizes: sanitizedSizes,
        availability: input.availability,
        availableBranches: cleanBranches,
        ...(cleanBranchStock ? { branchStock: cleanBranchStock } : {}),
        featured: basePayload.featured,
        bestseller: basePayload.bestseller,
        isUnboxed: basePayload.isUnboxed,
        isNewArrival: basePayload.isNewArrival,
        isInukaProduct: basePayload.isInukaProduct,
        createdAtMs: prevPerfume?.createdAtMs ?? Date.now(),
        onSpecial: basePayload.onSpecial,
        specialLabel: basePayload.specialLabel,
        specialDiscountType,
        specialDiscountPercent: safeDiscount,
        specialDiscountAmount: safeDiscountAmount,
      };

      // 1. Instant Optimistic Local Update (non-blocking)
      const nextList = mergePerfumeLists(previousList, [updatedProduct]);
      livePerfumesRef.current = nextList;
      setLivePerfumes(nextList);
      schedulePerfumesCacheWrite(nextList, true);

      // 2. Persist to Firestore with automatic rollback on failure
      try {
        if (existingId) {
          try {
            await setDoc(ref, basePayload, { merge: true });
          } catch (innerErr) {
            const docSnap = await getDoc(ref);
            if (!docSnap.exists()) {
              await setDoc(ref, {
                ...basePayload,
                ownerUid,
                createdAt: serverTimestamp(),
              });
            } else if (auth.currentUser) {
              await auth.currentUser.getIdToken(true);
              await setDoc(ref, basePayload, { merge: true });
            } else {
              throw innerErr;
            }
          }
        } else {
          await setDoc(ref, {
            ...basePayload,
            ownerUid,
            createdAt: serverTimestamp(),
          });
        }
        void writeAuditLog({
          action: existingId ? 'update' : 'create',
          section: 'perfume',
          targetId: id,
          targetLabel: `${cleanName} (${cleanBrand})`,
          summary: existingId
            ? `Updated perfume "${cleanName}"`
            : `Added new perfume "${cleanName}"`,
          changes: buildPerfumeDiff(prevPerfume, basePayload),
        }).catch(() => { });

        scheduleDebouncedSnapshotPublish(1500);
        return id;
      } catch (error) {
        livePerfumesRef.current = previousList;
        setLivePerfumes(previousList);
        schedulePerfumesCacheWrite(previousList, true);
        handleFirestoreError(
          error,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          path
        );
      }
    },
    [requireOwnerUid, scheduleDebouncedSnapshotPublish, writeAuditLog]
  );

  const togglePerfumeSpecial = useCallback(
    async (
      perfume: FragranceProduct,
      onSpecial: boolean,
      specialDiscountPercent?: number,
      specialLabel?: string,
      specialDiscountType?: SpecialDiscountType,
      specialDiscountAmount?: number,
      skipSnapshotPublish = false
    ): Promise<void> => {
      const ownerUid = requireOwnerUid();
      const path = `perfumes/${perfume.id}`;
      const resolvedType: SpecialDiscountType =
        (specialDiscountType ?? perfume.specialDiscountType) === 'fixed'
          ? 'fixed'
          : 'percentage';
      const rawDiscount = Number(
        specialDiscountPercent ?? perfume.specialDiscountPercent ?? 0
      );
      const safeDiscount = Number.isFinite(rawDiscount)
        ? Math.min(90, Math.max(0, rawDiscount))
        : 0;
      const rawAmount = Number(
        specialDiscountAmount ?? perfume.specialDiscountAmount ?? 0
      );
      const safeDiscountAmount = Number.isFinite(rawAmount)
        ? Math.min(50000, Math.max(0, Math.round(rawAmount * 100) / 100))
        : 0;
      const cleanLabel = sanitizeText(
        specialLabel ?? perfume.specialLabel ?? campaign.badgeText ?? 'Special Offer',
        60
      );
      const highestBottleSize = onSpecial
        ? getSpecialTargetSizeLabel(perfume.sizes)
        : null;
      const offerSummary =
        resolvedType === 'fixed'
          ? `-R${safeDiscountAmount} Off`
          : `${safeDiscount}% Off`;
      const sizesSummary = highestBottleSize ?? 'Full bottle';

      // 1. Instant Optimistic Local Update
      const previousList = livePerfumesRef.current;
      const nextList = previousList.map((p) =>
        p.id === perfume.id
          ? {
            ...p,
            onSpecial,
            specialDiscountType: resolvedType,
            specialDiscountPercent: safeDiscount,
            specialDiscountAmount: safeDiscountAmount,
            specialLabel: cleanLabel,
          }
          : p
      );
      livePerfumesRef.current = nextList;
      setLivePerfumes(nextList);
      schedulePerfumesCacheWrite(nextList, true);

      // 2. Persist to Firestore with fallback for unseeded catalogue docs
      try {
        const docRef = doc(db, 'perfumes', perfume.id);
        const updatePayload = {
          onSpecial,
          specialDiscountType: resolvedType,
          specialDiscountPercent: safeDiscount,
          specialDiscountAmount: safeDiscountAmount,
          specialLabel: cleanLabel,
          updatedAt: serverTimestamp(),
        };

        try {
          await setDoc(docRef, updatePayload, { merge: true });
        } catch (innerErr) {
          const docSnap = await getDoc(docRef);
          if (!docSnap.exists()) {
            await setDoc(docRef, {
              slug: (perfume.slug || perfume.id).slice(0, 160),
              isSampleListing: Boolean(perfume.isSampleListing),
              name: perfume.name.slice(0, 140),
              brand: perfume.brand.slice(0, 100),
              category: perfume.category,
              concentration: (perfume.concentration || 'Eau de Parfum').slice(0, 100),
              description: (perfume.description || '').slice(0, 2000),
              image: perfume.image.slice(0, 500),
              notes: {
                top: (perfume.notes?.top ?? []).slice(0, 10),
                heart: (perfume.notes?.heart ?? []).slice(0, 10),
                base: (perfume.notes?.base ?? []).slice(0, 10),
              },
              sizes: perfume.sizes.slice(0, 12),
              availability: perfume.availability,
              availableBranches:
                perfume.availability === 'Out of Stock'
                  ? []
                  : normalizeBranches(perfume.availableBranches ?? ['manzini', 'mbabane']),
              featured: Boolean(perfume.featured),
              bestseller: Boolean(perfume.bestseller),
              isUnboxed: Boolean(perfume.isUnboxed),
              isNewArrival: Boolean(perfume.isNewArrival),
              ...updatePayload,
              ownerUid,
              createdAt: serverTimestamp(),
            });
          } else if (auth.currentUser) {
            await auth.currentUser.getIdToken(true);
            await setDoc(docRef, updatePayload, { merge: true });
          } else {
            throw innerErr;
          }
        }

        // 3. Background audit log
        void writeAuditLog({
          action: 'update',
          section: 'perfume',
          targetId: perfume.id,
          targetLabel: `${perfume.name} (${perfume.brand})`,
          summary: onSpecial
            ? `Marked "${perfume.name}" on special (${offerSummary} · ${sizesSummary})`
            : `Removed "${perfume.name}" from specials`,
          changes: [
            `On Special: ${perfume.onSpecial ? 'Yes' : 'No'} → ${onSpecial ? 'Yes' : 'No'}`,
            onSpecial
              ? `Special Discount: ${offerSummary} · Sizes: ${sizesSummary} · Label: ${cleanLabel || 'None'}`
              : 'Special offer deactivated',
          ],
        }).catch(() => { });

        // 4. Debounced snapshot publish (non-blocking)
        if (!skipSnapshotPublish) {
          scheduleDebouncedSnapshotPublish(1500);
        }
      } catch (error) {
        livePerfumesRef.current = previousList;
        setLivePerfumes(previousList);
        schedulePerfumesCacheWrite(previousList, true);
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [
      campaign.badgeText,
      requireOwnerUid,
      scheduleDebouncedSnapshotPublish,
      writeAuditLog,
    ]
  );

  const bulkSetPerfumesSpecial = useCallback(
    async (options: {
      perfumes: readonly FragranceProduct[];
      onSpecial: boolean;
      specialDiscountPercent?: number;
      specialLabel?: string;
      specialDiscountType?: SpecialDiscountType;
      specialDiscountAmount?: number;
    }): Promise<{
      updatedCount: number;
      skippedCount: number;
      snapshotPublished: boolean;
    }> => {
      const ownerUid = requireOwnerUid();
      const {
        perfumes: targetList,
        onSpecial,
        specialDiscountPercent,
        specialLabel,
        specialDiscountType,
        specialDiscountAmount,
      } = options;

      const resolvedType: SpecialDiscountType =
        specialDiscountType === 'fixed' ? 'fixed' : 'percentage';
      const rawDiscount = Number(specialDiscountPercent ?? 0);
      const safeDiscount =
        onSpecial && resolvedType === 'percentage' && Number.isFinite(rawDiscount)
          ? Math.min(90, Math.max(0, rawDiscount))
          : 0;
      const rawAmount = Number(specialDiscountAmount ?? 0);
      const safeDiscountAmount =
        onSpecial && resolvedType === 'fixed' && Number.isFinite(rawAmount)
          ? Math.min(50000, Math.max(0, Math.round(rawAmount * 100) / 100))
          : 0;
      const cleanLabel = onSpecial
        ? sanitizeText(specialLabel ?? campaign.badgeText ?? 'Special Offer', 60)
        : '';

      const eligiblePerfumes = onSpecial
        ? targetList.filter((p) => getSpecialTargetSizeLabel(p.sizes) !== null)
        : [...targetList];
      const skippedCount = targetList.length - eligiblePerfumes.length;

      if (eligiblePerfumes.length === 0) {
        return {
          updatedCount: 0,
          skippedCount,
          snapshotPublished: false,
        };
      }

      const eligibleIds = new Set(eligiblePerfumes.map((p) => p.id));
      const previousList = livePerfumesRef.current;
      const nextList = previousList.map((p) =>
        eligibleIds.has(p.id)
          ? {
            ...p,
            onSpecial,
            specialDiscountType: resolvedType,
            specialDiscountPercent: safeDiscount,
            specialDiscountAmount: safeDiscountAmount,
            specialLabel: cleanLabel,
          }
          : p
      );

      livePerfumesRef.current = nextList;
      setLivePerfumes(nextList);
      schedulePerfumesCacheWrite(nextList, true);

      const updatePayload = {
        onSpecial,
        specialDiscountType: resolvedType,
        specialDiscountPercent: safeDiscount,
        specialDiscountAmount: safeDiscountAmount,
        specialLabel: cleanLabel,
        updatedAt: serverTimestamp(),
      };

      try {
        const CHUNK_SIZE = 300;
        for (let i = 0; i < eligiblePerfumes.length; i += CHUNK_SIZE) {
          const chunk = eligiblePerfumes.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          for (const perfume of chunk) {
            batch.update(doc(db, 'perfumes', perfume.id), updatePayload);
          }
          try {
            await batch.commit();
          } catch {
            // Fallback per-doc in case any starter/unseeded catalogue doc doesn't exist in Firestore yet
            for (const perfume of chunk) {
              const docRef = doc(db, 'perfumes', perfume.id);
              const docSnap = await getDoc(docRef);
              if (!docSnap.exists()) {
                await setDoc(docRef, {
                  slug: (perfume.slug || perfume.id).slice(0, 160),
                  isSampleListing: Boolean(perfume.isSampleListing),
                  name: perfume.name.slice(0, 140),
                  brand: perfume.brand.slice(0, 100),
                  category: perfume.category,
                  concentration: (perfume.concentration || 'Eau de Parfum').slice(0, 100),
                  description: (perfume.description || '').slice(0, 2000),
                  image: perfume.image.slice(0, 500),
                  notes: {
                    top: (perfume.notes?.top ?? []).slice(0, 10),
                    heart: (perfume.notes?.heart ?? []).slice(0, 10),
                    base: (perfume.notes?.base ?? []).slice(0, 10),
                  },
                  sizes: perfume.sizes.slice(0, 12),
                  availability: perfume.availability,
                  availableBranches:
                    perfume.availability === 'Out of Stock'
                      ? []
                      : normalizeBranches(perfume.availableBranches ?? ['manzini', 'mbabane']),
                  featured: Boolean(perfume.featured),
                  bestseller: Boolean(perfume.bestseller),
                  isUnboxed: Boolean(perfume.isUnboxed),
                  isNewArrival: Boolean(perfume.isNewArrival),
                  ...updatePayload,
                  ownerUid,
                  createdAt: serverTimestamp(),
                });
              } else {
                await setDoc(docRef, updatePayload, { merge: true });
              }
            }
          }
        }

        const offerSummary =
          resolvedType === 'fixed'
            ? `-E${safeDiscountAmount} Off`
            : `${safeDiscount}% Off`;

        void writeAuditLog({
          action: 'update',
          section: 'perfume',
          targetId: 'bulk-specials',
          targetLabel: `${eligiblePerfumes.length} Perfumes`,
          summary: onSpecial
            ? `Added/updated ${eligiblePerfumes.length} perfume(s) on special (${offerSummary})`
            : `Removed ${eligiblePerfumes.length} perfume(s) from specials`,
          changes: [
            onSpecial
              ? `Marked ${eligiblePerfumes.length} full-bottle perfume(s) on special (${offerSummary} · Label: ${cleanLabel || 'None'})`
              : `Cleared special status on ${eligiblePerfumes.length} perfume(s)`,
            ...(skippedCount > 0
              ? [`Skipped ${skippedCount} decant-only listing(s)`]
              : []),
          ],
        }).catch(() => {});

        const snapRes = await publishCatalogueSnapshot(nextList);
        return {
          updatedCount: eligiblePerfumes.length,
          skippedCount,
          snapshotPublished: snapRes.ok,
        };
      } catch (error) {
        livePerfumesRef.current = previousList;
        setLivePerfumes(previousList);
        schedulePerfumesCacheWrite(previousList, true);
        handleFirestoreError(error, OperationType.UPDATE, 'perfumes');
      }
    },
    [campaign.badgeText, publishCatalogueSnapshot, requireOwnerUid, writeAuditLog]
  );

  const togglePerfumeNewArrival = useCallback(
    async (perfume: FragranceProduct, isNewArrival: boolean): Promise<void> => {
      const ownerUid = requireOwnerUid();
      const path = `perfumes/${perfume.id}`;
      const docRef = doc(db, 'perfumes', perfume.id);

      const previousList = livePerfumesRef.current;
      const nextList = previousList.map((p) =>
        p.id === perfume.id ? { ...p, isNewArrival } : p
      );
      livePerfumesRef.current = nextList;
      setLivePerfumes(nextList);
      schedulePerfumesCacheWrite(nextList, true);

      try {
        try {
          await setDoc(
            docRef,
            {
              isNewArrival,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } catch (innerErr) {
          const docSnap = await getDoc(docRef);
          if (!docSnap.exists()) {
            await setDoc(docRef, {
              slug: (perfume.slug || perfume.id).slice(0, 160),
              isSampleListing: Boolean(perfume.isSampleListing),
              name: perfume.name.slice(0, 140),
              brand: perfume.brand.slice(0, 100),
              category: perfume.category,
              concentration: (perfume.concentration || 'Eau de Parfum').slice(0, 100),
              description: (perfume.description || '').slice(0, 2000),
              image: perfume.image.slice(0, 500),
              notes: {
                top: (perfume.notes?.top ?? []).slice(0, 10),
                heart: (perfume.notes?.heart ?? []).slice(0, 10),
                base: (perfume.notes?.base ?? []).slice(0, 10),
              },
              sizes: perfume.sizes.slice(0, 12),
              availability: perfume.availability,
              availableBranches:
                perfume.availability === 'Out of Stock'
                  ? []
                  : normalizeBranches(perfume.availableBranches ?? ['manzini', 'mbabane']),
              featured: Boolean(perfume.featured),
              bestseller: Boolean(perfume.bestseller),
              isUnboxed: Boolean(perfume.isUnboxed),
              isNewArrival,
              onSpecial: Boolean(perfume.onSpecial),
              specialLabel: sanitizeText(perfume.specialLabel ?? '', 60),
              specialDiscountType: perfume.specialDiscountType || 'percentage',
              specialDiscountPercent: perfume.specialDiscountPercent || 0,
              specialDiscountAmount: perfume.specialDiscountAmount || 0,
              ownerUid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else if (auth.currentUser) {
            await auth.currentUser.getIdToken(true);
            await setDoc(
              docRef,
              {
                isNewArrival,
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            );
          } else {
            throw innerErr;
          }
        }

        void writeAuditLog({
          action: 'update',
          section: 'perfume',
          targetId: perfume.id,
          targetLabel: `${perfume.name} (${perfume.brand})`,
          summary: isNewArrival
            ? `Marked "${perfume.name}" as New Arrival`
            : `Removed "${perfume.name}" from New Arrivals`,
          changes: [
            `New Arrival: ${perfume.isNewArrival ? 'Yes' : 'No'} → ${isNewArrival ? 'Yes' : 'No'}`,
          ],
        }).catch(() => { });

        scheduleDebouncedSnapshotPublish(1500);
      } catch (error) {
        livePerfumesRef.current = previousList;
        setLivePerfumes(previousList);
        schedulePerfumesCacheWrite(previousList, true);
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [requireOwnerUid, scheduleDebouncedSnapshotPublish, writeAuditLog]
  );

  const deletePerfume = useCallback(
    async (perfumeId: string): Promise<void> => {
      requireOwnerUid();
      const path = `perfumes/${perfumeId}`;
      const existing = livePerfumesRef.current.find((p) => p.id === perfumeId);
      const previousList = livePerfumesRef.current;
      const nextList = previousList.filter((p) => p.id !== perfumeId);
      livePerfumesRef.current = nextList;
      setLivePerfumes(nextList);
      schedulePerfumesCacheWrite(nextList, true);

      try {
        await deleteDoc(doc(db, 'perfumes', perfumeId));
        void writeAuditLog({
          action: 'delete',
          section: 'perfume',
          targetId: perfumeId,
          targetLabel: existing ? `${existing.name} (${existing.brand})` : perfumeId,
          summary: existing
            ? `Deleted perfume "${existing.name}"`
            : `Deleted perfume (${perfumeId})`,
          changes: existing
            ? [
              `Removed ${existing.name} by ${existing.brand} (${existing.category})`,
              `Previous availability: ${existing.availability}`,
            ]
            : [`Deleted perfume document ${perfumeId}`],
        }).catch(() => { });
        scheduleDebouncedSnapshotPublish(1500);
      } catch (error) {
        livePerfumesRef.current = previousList;
        setLivePerfumes(previousList);
        schedulePerfumesCacheWrite(previousList, true);
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [requireOwnerUid, scheduleDebouncedSnapshotPublish, writeAuditLog]
  );

  const importStarterCatalogue = useCallback(async (): Promise<number> => {
    const ownerUid = requireOwnerUid();
    const CHUNK_SIZE = 300;
    try {
      for (let i = 0; i < fragranceCatalogue.length; i += CHUNK_SIZE) {
        const chunk = fragranceCatalogue.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const item of chunk) {
          const ref = doc(db, 'perfumes', item.id);
          batch.set(ref, {
            slug: item.slug.slice(0, 160),
            isSampleListing: true,
            name: item.name.slice(0, 140),
            brand: item.brand.slice(0, 100),
            category: item.category,
            concentration: item.concentration.slice(0, 100),
            description: item.description.slice(0, 2000),
            image: item.image.slice(0, 500),
            notes: {
              top: item.notes.top.slice(0, 10),
              heart: item.notes.heart.slice(0, 10),
              base: item.notes.base.slice(0, 10),
            },
            sizes: item.sizes.slice(0, 12),
            availability: item.availability,
            availableBranches:
              item.availability === 'Out of Stock'
                ? []
                : normalizeBranches(item.availableBranches ?? ['manzini', 'mbabane']),
            featured: item.featured,
            bestseller: item.bestseller,
            isUnboxed: Boolean(item.isUnboxed),
            isNewArrival: false,
            onSpecial: false,
            specialLabel: '',
            specialDiscountType: 'percentage',
            specialDiscountPercent: 0,
            specialDiscountAmount: 0,
            ownerUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
      await writeAuditLog({
        action: 'import',
        section: 'perfume',
        targetId: 'starter-catalogue',
        targetLabel: `Starter Catalogue (${fragranceCatalogue.length} SKUs)`,
        summary: `Imported ${fragranceCatalogue.length} starter perfumes into Firestore`,
        changes: [`Published ${fragranceCatalogue.length} catalogue items`],
      });
      const merged = mergePerfumeLists(livePerfumesRef.current, fragranceCatalogue);
      livePerfumesRef.current = merged;
      setLivePerfumes(merged);
      writePerfumesCache(merged, true);
      scheduleDebouncedSnapshotPublish(1500);
      return fragranceCatalogue.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'perfumes');
    }
  }, [requireOwnerUid, scheduleDebouncedSnapshotPublish, writeAuditLog]);

  const overwritePerfumesCatalogue = useCallback(
    async (
      products: FragranceProduct[],
      sourceLabel = 'arabian-perfume-hut (Stock)'
    ): Promise<{
      deletedCount: number;
      importedCount: number;
      snapshotPublished: boolean;
    }> => {
      const ownerUid = requireOwnerUid();
      if (!Array.isArray(products) || products.length === 0) {
        throw new Error('No perfumes found to overwrite with.');
      }

      if (snapshotPublishTimeoutRef.current) {
        clearTimeout(snapshotPublishTimeoutRef.current);
        snapshotPublishTimeoutRef.current = null;
      }

      bulkOverwriteInProgressRef.current = true;
      try {
        const existingSnap = await getDocs(collection(db, 'perfumes'));
        const incomingIds = new Set(products.map((p) => p.id));
        const docsToDelete = existingSnap.docs.filter((d) => !incomingIds.has(d.id));

        const DELETE_CHUNK = 350;
        for (let i = 0; i < docsToDelete.length; i += DELETE_CHUNK) {
          const chunk = docsToDelete.slice(i, i + DELETE_CHUNK);
          const delBatch = writeBatch(db);
          for (const d of chunk) {
            delBatch.delete(doc(db, 'perfumes', d.id));
          }
          await delBatch.commit();
        }

        const sanitizedProducts: FragranceProduct[] = products.map((item) => {
          const cleanName = sanitizeText(item.name, 140) || 'Imported Perfume';
          const cleanBrand = sanitizeText(item.brand, 100) || 'AuraHut Collection';
          const cleanBranchStock = normalizeBranchStock(item.branchStock) ?? {
            manzini: 0,
            mbabane: 0,
          };
          const totalQty =
            (cleanBranchStock.manzini ?? 0) + (cleanBranchStock.mbabane ?? 0);
          const cleanAvailability =
            item.availability === 'Out of Stock' || totalQty <= 0
              ? 'Out of Stock'
              : item.availability;
          const cleanBranches =
            cleanAvailability === 'Out of Stock'
              ? []
              : normalizeBranches(
                  item.availableBranches && item.availableBranches.length > 0
                    ? item.availableBranches
                    : [
                        ...(cleanBranchStock.manzini ? (['manzini'] as const) : []),
                        ...(cleanBranchStock.mbabane ? (['mbabane'] as const) : []),
                      ]
                );
          const cleanSizes = normalizeAndDedupeSizes(item.sizes.slice(0, 12));
          const finalSizes =
            cleanSizes.length > 0
              ? cleanSizes
              : [{ size: '100ml', price: null, available: true }];

          return {
            ...item,
            slug: (item.slug || slugifyId(`${cleanBrand}-${cleanName}`) || item.id).slice(0, 160),
            isSampleListing: false,
            name: cleanName,
            brand: cleanBrand,
            concentration: sanitizeText(item.concentration, 100) || 'Eau de Parfum',
            description: (
              sanitizeText(item.description, 2000) ||
              `${cleanName} by ${cleanBrand} — stocked at AuraHut Co.`
            ).slice(0, 2000),
            image: (item.image.trim() || '/images/perfume-placeholder.png').slice(0, 500),
            notes: {
              top: (item.notes?.top ?? []).map((n) => sanitizeText(n, 60)).filter(Boolean).slice(0, 10),
              heart: (item.notes?.heart ?? []).map((n) => sanitizeText(n, 60)).filter(Boolean).slice(0, 10),
              base: (item.notes?.base ?? []).map((n) => sanitizeText(n, 60)).filter(Boolean).slice(0, 10),
            },
            sizes: finalSizes,
            availability: cleanAvailability,
            availableBranches: cleanBranches,
            branchStock: cleanBranchStock,
            isInukaProduct: Boolean(item.isInukaProduct),
            onSpecial: Boolean(item.onSpecial),
            specialLabel: sanitizeText(item.specialLabel ?? '', 60),
            specialDiscountType: item.specialDiscountType === 'fixed' ? 'fixed' : 'percentage',
            specialDiscountPercent: Math.min(90, Math.max(0, Number(item.specialDiscountPercent ?? 0) || 0)),
            specialDiscountAmount: Math.min(50000, Math.max(0, Number(item.specialDiscountAmount ?? 0) || 0)),
            createdAtMs: item.createdAtMs ?? Date.now(),
          };
        });

        const WRITE_CHUNK = 300;
        for (let i = 0; i < sanitizedProducts.length; i += WRITE_CHUNK) {
          const chunk = sanitizedProducts.slice(i, i + WRITE_CHUNK);
          const batch = writeBatch(db);
          for (const item of chunk) {
            const ref = doc(db, 'perfumes', item.id);
            batch.set(ref, {
              slug: item.slug,
              isSampleListing: false,
              name: item.name,
              brand: item.brand,
              category: item.category,
              concentration: item.concentration,
              description: item.description,
              image: item.image,
              notes: item.notes,
              sizes: item.sizes,
              availability: item.availability,
              availableBranches: item.availableBranches ?? [],
              branchStock: item.branchStock ?? { manzini: 0, mbabane: 0 },
              featured: Boolean(item.featured),
              bestseller: Boolean(item.bestseller),
              isUnboxed: Boolean(item.isUnboxed),
              isNewArrival: Boolean(item.isNewArrival),
              isInukaProduct: Boolean(item.isInukaProduct),
              onSpecial: Boolean(item.onSpecial),
              specialLabel: item.specialLabel ?? '',
              specialDiscountType: item.specialDiscountType ?? 'percentage',
              specialDiscountPercent: item.specialDiscountPercent ?? 0,
              specialDiscountAmount: item.specialDiscountAmount ?? 0,
              ownerUid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        }

        const sorted = [...sanitizedProducts].sort((a, b) => a.name.localeCompare(b.name));
        livePerfumesRef.current = sorted;
        setLivePerfumes(sorted);
        setCatalogueComplete(true);
        setCatalogueHasMore(false);
        setCatalogueError(null);
        setCatalogueLoading(false);
        writePerfumesCache(sorted, true);

        void writeAuditLog({
          action: 'import',
          section: 'perfume',
          targetId: 'stock-overwrite-import',
          targetLabel: `${sourceLabel} (${sorted.length} SKUs)`,
          summary: `Overwrote perfume stock from ${sourceLabel}: removed ${docsToDelete.length} old listings and imported ${sorted.length} perfumes.`,
          changes: [
            `Removed ${docsToDelete.length} previous perfume documents`,
            `Imported ${sorted.length} perfumes with live Manzini & Mbabane counts`,
          ],
        }).catch(() => { });

        const snapRes = await publishCatalogueSnapshot(sorted);
        return {
          deletedCount: docsToDelete.length,
          importedCount: sorted.length,
          snapshotPublished: snapRes.ok,
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'perfumes');
      } finally {
        bulkOverwriteInProgressRef.current = false;
      }
    },
    [publishCatalogueSnapshot, requireOwnerUid, writeAuditLog]
  );

  const bulkApplyAutoDecants = useCallback(
    async (
      mode: 'all' | 'missing-only'
    ): Promise<{
      updatedCount: number;
      skippedCount: number;
      snapshotPublished: boolean;
    }> => {
      requireOwnerUid();
      const overwriteExisting = mode === 'all';
      const current = [...livePerfumesRef.current];
      const updates: Array<{ id: string; sizes: SizeOption[] }> = [];
      const nextMap = new Map<string, FragranceProduct>();

      for (const product of current) {
        const result = applyAutoDecantsByHighestSize(product.sizes, {
          overwriteExisting,
        });
        const cleanSizes = normalizeAndDedupeSizes(result.sizes.slice(0, 12));
        if (result.changed && cleanSizes.length > 0) {
          updates.push({ id: product.id, sizes: cleanSizes });
          nextMap.set(product.id, { ...product, sizes: cleanSizes });
        } else {
          nextMap.set(product.id, product);
        }
      }

      if (updates.length === 0) {
        return {
          updatedCount: 0,
          skippedCount: current.length,
          snapshotPublished: false,
        };
      }

      try {
        const CHUNK_SIZE = 350;
        for (let i = 0; i < updates.length; i += CHUNK_SIZE) {
          const chunk = updates.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          for (const item of chunk) {
            batch.update(doc(db, 'perfumes', item.id), {
              sizes: item.sizes,
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        }

        const nextList = current.map((p) => nextMap.get(p.id) ?? p);
        livePerfumesRef.current = nextList;
        setLivePerfumes(nextList);
        writePerfumesCache(nextList, true);

        void writeAuditLog({
          action: 'update',
          section: 'perfume',
          targetId: 'bulk-auto-decants',
          targetLabel: `${updates.length} Perfumes`,
          summary: `Auto-priced 5ml, 10ml & 22ml decants by highest bottle size across ${updates.length} perfumes (${mode === 'all' ? 'overwrite all decants' : 'fill missing decants only'}).`,
          changes: [
            `Updated ${updates.length} perfumes with tier-based 5ml, 10ml, 22ml decants`,
            `Skipped ${current.length - updates.length} perfumes`,
          ],
        }).catch(() => {});

        const snapRes = await publishCatalogueSnapshot(nextList);
        return {
          updatedCount: updates.length,
          skippedCount: current.length - updates.length,
          snapshotPublished: snapRes.ok,
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'perfumes');
      }
    },
    [publishCatalogueSnapshot, requireOwnerUid, writeAuditLog]
  );

  const saveCoupon = useCallback(
    async (input: CouponInput, isEdit = false): Promise<void> => {
      const ownerUid = requireOwnerUid();
      const code = sanitizePromoCode(input.code);
      if (code.length < 2) {
        throw new Error('Coupon code must be at least 2 characters (A-Z, 0-9, -, _).');
      }
      const maxVal = input.discountType === 'percentage' ? 95 : 50000;
      const discountValue = Math.min(maxVal, Math.max(1, Number(input.discountValue)));
      const minOrderAmount = Math.min(
        100000,
        Math.max(0, Number(input.minOrderAmount || 0))
      );

      const ref = doc(db, 'coupons', code);
      const path = `coupons/${code}`;
      const existingSnap = isEdit ? await getDoc(ref) : null;
      const prevCoupon = coupons.find((c) => c.code === code);

      const cleanPayload: CouponInput = {
        code,
        description: sanitizeText(input.description, 200),
        discountType: input.discountType,
        discountValue,
        minOrderAmount,
        appliesTo: input.appliesTo,
        active: Boolean(input.active),
      };

      try {
        if (isEdit && existingSnap?.exists()) {
          await setDoc(
            ref,
            {
              description: cleanPayload.description,
              discountType: cleanPayload.discountType,
              discountValue,
              minOrderAmount,
              appliesTo: cleanPayload.appliesTo,
              active: cleanPayload.active,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } else {
          await setDoc(ref, {
            code,
            description: cleanPayload.description,
            discountType: cleanPayload.discountType,
            discountValue,
            minOrderAmount,
            appliesTo: cleanPayload.appliesTo,
            active: cleanPayload.active,
            ownerUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        clearSessionLookupCache(COUPON_LOOKUP_CACHE_KEY, code);
        await writeAuditLog({
          action: isEdit && prevCoupon ? 'update' : 'create',
          section: 'coupon',
          targetId: code,
          targetLabel: `Coupon ${code}`,
          summary:
            isEdit && prevCoupon
              ? `Updated coupon code ${code}`
              : `Created coupon code ${code}`,
          changes: buildCouponDiff(prevCoupon, cleanPayload),
        });
      } catch (error) {
        handleFirestoreError(
          error,
          isEdit ? OperationType.UPDATE : OperationType.CREATE,
          path
        );
      }
    },
    [coupons, requireOwnerUid, writeAuditLog]
  );

  const toggleCouponActive = useCallback(
    async (coupon: Coupon): Promise<void> => {
      requireOwnerUid();
      const path = `coupons/${coupon.code}`;
      const nextActive = !coupon.active;
      try {
        await setDoc(
          doc(db, 'coupons', coupon.code),
          { active: nextActive, updatedAt: serverTimestamp() },
          { merge: true }
        );
        clearSessionLookupCache(COUPON_LOOKUP_CACHE_KEY, coupon.code);
        await writeAuditLog({
          action: 'update',
          section: 'coupon',
          targetId: coupon.code,
          targetLabel: `Coupon ${coupon.code}`,
          summary: `${nextActive ? 'Activated' : 'Paused'} coupon ${coupon.code}`,
          changes: [
            `Status: ${coupon.active ? 'Active' : 'Paused'} → ${nextActive ? 'Active' : 'Paused'
            }`,
          ],
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [requireOwnerUid, writeAuditLog]
  );

  const deleteCoupon = useCallback(
    async (code: string): Promise<void> => {
      requireOwnerUid();
      const clean = sanitizePromoCode(code);
      const path = `coupons/${clean}`;
      const existing = coupons.find((c) => c.code === clean);
      try {
        await deleteDoc(doc(db, 'coupons', clean));
        clearSessionLookupCache(COUPON_LOOKUP_CACHE_KEY, clean);
        await writeAuditLog({
          action: 'delete',
          section: 'coupon',
          targetId: clean,
          targetLabel: `Coupon ${clean}`,
          summary: `Deleted coupon code ${clean}`,
          changes: existing
            ? [
              `Removed ${existing.discountValue}${existing.discountType === 'percentage' ? '%' : ' ZAR'
              } coupon (${existing.appliesTo})`,
            ]
            : [`Deleted coupon ${clean}`],
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [coupons, requireOwnerUid, writeAuditLog]
  );

  const saveReferral = useCallback(
    async (input: ReferralInput, isEdit = false): Promise<void> => {
      const ownerUid = requireOwnerUid();
      const code = sanitizePromoCode(input.code);
      if (code.length < 2) {
        throw new Error('Referral code must be at least 2 characters (A-Z, 0-9, -, _).');
      }
      const influencerName = sanitizeText(input.influencerName, 120);
      if (!influencerName) {
        throw new Error('Influencer name is required.');
      }
      const maxComm = input.commissionType === 'percentage' ? 90 : 50000;
      const commissionValue = Math.min(
        maxComm,
        Math.max(0, Math.round(Number(input.commissionValue || 0) * 100) / 100)
      );

      const followerDiscountType = input.followerDiscountType;
      const maxFollowerDisc = followerDiscountType === 'percentage' ? 95 : 50000;
      const followerDiscountValue =
        followerDiscountType === 'none'
          ? 0
          : Math.min(
            maxFollowerDisc,
            Math.max(0, Math.round(Number(input.followerDiscountValue || 0) * 100) / 100)
          );

      const ref = doc(db, 'referrals', code);
      const pubRef = doc(db, 'publicReferrals', code);
      const path = `referrals/${code}`;
      const existingSnap = isEdit ? await getDoc(ref) : null;
      const prevReferral = referrals.find((r) => r.code === code);

      const cleanReferral: ReferralInput = {
        code,
        influencerName,
        socialHandle: sanitizeText(input.socialHandle, 100),
        commissionType: input.commissionType,
        commissionValue,
        followerDiscountType,
        followerDiscountValue,
        payoutNote: sanitizeText(input.payoutNote, 200),
        active: Boolean(input.active),
        partnerUid:
          input.partnerUid !== undefined
            ? input.partnerUid.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128)
            : prevReferral?.partnerUid ?? '',
      };

      const mutablePayload = {
        influencerName: cleanReferral.influencerName,
        socialHandle: cleanReferral.socialHandle,
        commissionType: cleanReferral.commissionType,
        commissionValue,
        followerDiscountType,
        followerDiscountValue,
        payoutNote: cleanReferral.payoutNote,
        active: cleanReferral.active,
        partnerUid: cleanReferral.partnerUid ?? '',
        updatedAt: serverTimestamp(),
      };

      const publicPayload = {
        code,
        influencerName: cleanReferral.influencerName,
        socialHandle: cleanReferral.socialHandle,
        followerDiscountType,
        followerDiscountValue,
        active: cleanReferral.active,
        ownerUid,
        updatedAt: serverTimestamp(),
      };

      try {
        const batch = writeBatch(db);
        if (isEdit && existingSnap?.exists()) {
          batch.set(ref, mutablePayload, { merge: true });
        } else {
          batch.set(ref, {
            code,
            ...mutablePayload,
            ownerUid,
            createdAt: serverTimestamp(),
          });
        }
        batch.set(pubRef, publicPayload);
        await batch.commit();

        clearSessionLookupCache(REFERRAL_LOOKUP_CACHE_KEY, code);
        await writeAuditLog({
          action: isEdit && prevReferral ? 'update' : 'create',
          section: 'referral',
          targetId: code,
          targetLabel: `${code} · ${influencerName}`,
          summary:
            isEdit && prevReferral
              ? `Updated influencer partner ${code} (${influencerName})`
              : `Added influencer partner ${code} (${influencerName})`,
          changes: buildReferralDiff(prevReferral, cleanReferral),
        });
      } catch (error) {
        handleFirestoreError(
          error,
          isEdit ? OperationType.UPDATE : OperationType.CREATE,
          path
        );
      }
    },
    [referrals, requireOwnerUid, writeAuditLog]
  );

  const toggleReferralActive = useCallback(
    async (referral: InfluencerReferral): Promise<void> => {
      const ownerUid = requireOwnerUid();
      const path = `referrals/${referral.code}`;
      const nextActive = !referral.active;
      try {
        const batch = writeBatch(db);
        batch.set(
          doc(db, 'referrals', referral.code),
          { active: nextActive, updatedAt: serverTimestamp() },
          { merge: true }
        );
        batch.set(doc(db, 'publicReferrals', referral.code), {
          code: referral.code,
          influencerName: referral.influencerName,
          socialHandle: referral.socialHandle,
          followerDiscountType: referral.followerDiscountType,
          followerDiscountValue: referral.followerDiscountValue,
          active: nextActive,
          ownerUid,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        clearSessionLookupCache(REFERRAL_LOOKUP_CACHE_KEY, referral.code);
        await writeAuditLog({
          action: 'update',
          section: 'referral',
          targetId: referral.code,
          targetLabel: `${referral.code} · ${referral.influencerName}`,
          summary: `${nextActive ? 'Activated' : 'Paused'} influencer code ${referral.code}`,
          changes: [
            `Status: ${referral.active ? 'Active' : 'Paused'} → ${nextActive ? 'Active' : 'Paused'
            }`,
          ],
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [requireOwnerUid, writeAuditLog]
  );

  const deleteReferral = useCallback(
    async (code: string): Promise<void> => {
      requireOwnerUid();
      const clean = sanitizePromoCode(code);
      const path = `referrals/${clean}`;
      const existing = referrals.find((r) => r.code === clean);
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'referrals', clean));
        batch.delete(doc(db, 'publicReferrals', clean));
        await batch.commit();
        clearSessionLookupCache(REFERRAL_LOOKUP_CACHE_KEY, clean);
        await writeAuditLog({
          action: 'delete',
          section: 'referral',
          targetId: clean,
          targetLabel: existing ? `${clean} · ${existing.influencerName}` : clean,
          summary: `Deleted influencer referral code ${clean}`,
          changes: existing
            ? [`Removed partner ${existing.influencerName} (${clean})`]
            : [`Deleted referral code ${clean}`],
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [referrals, requireOwnerUid, writeAuditLog]
  );

  const approveReferralAttribution = useCallback(
    async (
      attribution: ReferralAttribution,
      verifiedSubtotal: number,
      verifiedDiscount: number
    ): Promise<string> => {
      const ownerUid = requireOwnerUid();
      const code = sanitizePromoCode(attribution.referralCode);
      let targetReferral = referrals.find((r) => r.code === code) ?? null;
      if (!targetReferral) {
        const snap = await getDoc(doc(db, 'referrals', code));
        if (!snap.exists()) {
          throw new Error(`Referral profile "${code}" does not exist.`);
        }
        const d = snap.data();
        targetReferral = {
          id: snap.id,
          code: String(d.code ?? snap.id),
          influencerName: String(d.influencerName ?? code),
          socialHandle: String(d.socialHandle ?? ''),
          commissionType: d.commissionType === 'fixed' ? 'fixed' : 'percentage',
          commissionValue: Number(d.commissionValue ?? 0),
          followerDiscountType:
            d.followerDiscountType === 'percentage' || d.followerDiscountType === 'fixed'
              ? d.followerDiscountType
              : 'none',
          followerDiscountValue: Number(d.followerDiscountValue ?? 0),
          payoutNote: String(d.payoutNote ?? ''),
          active: Boolean(d.active),
          partnerUid: typeof d.partnerUid === 'string' ? d.partnerUid : '',
        };
      }

      const orderSubtotal = Math.min(
        250000,
        Math.max(0, Math.round(Number(verifiedSubtotal || 0) * 100) / 100)
      );
      const discountAmount = Math.min(
        orderSubtotal,
        Math.max(0, Math.round(Number(verifiedDiscount || 0) * 100) / 100)
      );
      const netOrderAmount = Math.max(
        0,
        Math.round((orderSubtotal - discountAmount) * 100) / 100
      );
      const commissionAmount = calculateReferralCommission(netOrderAmount, targetReferral);

      const saleId = `rs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const path = `referralAttributions/${attribution.id}`;

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'referralSales', saleId), {
          referralCode: code,
          influencerName:
            sanitizeText(targetReferral.influencerName, 120) || code,
          orderSummary: sanitizeText(attribution.orderSummary, 240) || 'WhatsApp Order',
          orderSubtotal,
          discountAmount,
          netOrderAmount,
          commissionAmount,
          commissionStatus: 'confirmed',
          source: 'checkout',
          customerRef: sanitizeText(attribution.customerRef, 120),
          partnerUid: targetReferral.partnerUid ?? '',
          ownerUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(
          doc(db, 'referralAttributions', attribution.id),
          {
            status: 'converted',
            convertedSaleId: saleId,
            reportedSubtotal: orderSubtotal,
            reportedDiscount: discountAmount,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        await batch.commit();

        await writeAuditLog({
          action: 'create',
          section: 'referral-attribution',
          targetId: attribution.id,
          targetLabel: `${code} · ${attribution.orderSummary.slice(0, 60)}`,
          summary: `Verified attribution and created R${commissionAmount.toFixed(2)} commission for ${code}`,
          changes: [
            `Verified Order Net: R${netOrderAmount.toFixed(2)}`,
            `Commission: R${commissionAmount.toFixed(2)} (confirmed)`,
            `Sale Ledger ID: ${saleId}`,
          ],
        });
        return saleId;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [referrals, requireOwnerUid, writeAuditLog]
  );

  const dismissReferralAttribution = useCallback(
    async (attributionId: string): Promise<void> => {
      requireOwnerUid();
      const path = `referralAttributions/${attributionId}`;
      const target = referralAttributions.find((a) => a.id === attributionId);
      try {
        await setDoc(
          doc(db, 'referralAttributions', attributionId),
          {
            status: 'dismissed',
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        await writeAuditLog({
          action: 'update',
          section: 'referral-attribution',
          targetId: attributionId,
          targetLabel: target
            ? `${target.referralCode} · ${target.orderSummary.slice(0, 60)}`
            : attributionId,
          summary: `Dismissed checkout attribution ${target?.referralCode ?? attributionId}`,
          changes: ['Attribution Status: pending → dismissed'],
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [referralAttributions, requireOwnerUid, writeAuditLog]
  );

  const logManualReferralSale = useCallback(
    async (input: ManualReferralSaleInput): Promise<string> => {
      const ownerUid = requireOwnerUid();
      const code = sanitizePromoCode(input.referralCode);
      if (code.length < 2) {
        throw new Error('Select a valid influencer referral code.');
      }

      let targetReferral = referrals.find((r) => r.code === code) ?? null;
      if (!targetReferral) {
        const snap = await getDoc(doc(db, 'referrals', code));
        if (!snap.exists()) {
          throw new Error(`Referral code "${code}" does not exist.`);
        }
        const d = snap.data();
        targetReferral = {
          id: snap.id,
          code: String(d.code ?? snap.id),
          influencerName: String(d.influencerName ?? code),
          socialHandle: String(d.socialHandle ?? ''),
          commissionType: d.commissionType === 'fixed' ? 'fixed' : 'percentage',
          commissionValue: Number(d.commissionValue ?? 0),
          followerDiscountType: 'none',
          followerDiscountValue: 0,
          payoutNote: String(d.payoutNote ?? ''),
          active: Boolean(d.active),
          partnerUid: typeof d.partnerUid === 'string' ? d.partnerUid : '',
        };
      }

      const orderSummary = sanitizeText(input.orderSummary, 240);
      if (!orderSummary) {
        throw new Error('Enter a short summary of the perfume(s) sold.');
      }

      const orderSubtotal = Math.min(
        250000,
        Math.max(0, Math.round(Number(input.orderSubtotal || 0) * 100) / 100)
      );
      const discountAmount = Math.min(
        orderSubtotal,
        Math.max(0, Math.round(Number(input.discountAmount || 0) * 100) / 100)
      );
      const netOrderAmount = Math.max(
        0,
        Math.round((orderSubtotal - discountAmount) * 100) / 100
      );
      const commissionAmount = calculateReferralCommission(netOrderAmount, targetReferral);
      const status: ReferralSaleStatus = input.commissionStatus ?? 'confirmed';

      const saleId = `rs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const path = `referralSales/${saleId}`;

      try {
        await setDoc(doc(db, 'referralSales', saleId), {
          referralCode: code,
          influencerName: sanitizeText(targetReferral.influencerName, 120) || code,
          orderSummary,
          orderSubtotal,
          discountAmount,
          netOrderAmount,
          commissionAmount,
          commissionStatus: status,
          source: 'manual',
          customerRef: sanitizeText(input.customerRef ?? '', 120),
          partnerUid: targetReferral.partnerUid ?? '',
          ownerUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await writeAuditLog({
          action: 'create',
          section: 'referral-sale',
          targetId: saleId,
          targetLabel: `${code} · ${orderSummary.slice(0, 60)}`,
          summary: `Logged referral sale for ${code} (R${commissionAmount.toFixed(0)} commission)`,
          changes: [
            `Order: ${orderSummary}`,
            `Net Order: R${netOrderAmount.toFixed(2)} · Commission: R${commissionAmount.toFixed(2)} (${status})`,
          ],
        });
        return saleId;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    },
    [referrals, requireOwnerUid, writeAuditLog]
  );

  const updateReferralSaleStatus = useCallback(
    async (saleId: string, status: ReferralSaleStatus): Promise<void> => {
      requireOwnerUid();
      const path = `referralSales/${saleId}`;
      const prevSale = referralSales.find((s) => s.id === saleId);
      try {
        await setDoc(
          doc(db, 'referralSales', saleId),
          { commissionStatus: status, updatedAt: serverTimestamp() },
          { merge: true }
        );
        await writeAuditLog({
          action: 'update',
          section: 'referral-sale',
          targetId: saleId,
          targetLabel: prevSale
            ? `${prevSale.referralCode} · ${prevSale.orderSummary.slice(0, 60)}`
            : saleId,
          summary: prevSale
            ? `Changed referral payout status for ${prevSale.referralCode} to "${status}"`
            : `Updated referral sale status to "${status}"`,
          changes: [
            `Commission Status: ${prevSale?.commissionStatus ?? 'unknown'} → ${status}`,
            prevSale ? `Commission Amount: R${prevSale.commissionAmount.toFixed(2)}` : '',
          ],
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [referralSales, requireOwnerUid, writeAuditLog]
  );

  const deleteReferralSale = useCallback(
    async (saleId: string): Promise<void> => {
      requireOwnerUid();
      const path = `referralSales/${saleId}`;
      const prevSale = referralSales.find((s) => s.id === saleId);
      try {
        await deleteDoc(doc(db, 'referralSales', saleId));
        await writeAuditLog({
          action: 'delete',
          section: 'referral-sale',
          targetId: saleId,
          targetLabel: prevSale
            ? `${prevSale.referralCode} · ${prevSale.orderSummary.slice(0, 60)}`
            : saleId,
          summary: prevSale
            ? `Deleted referral sale record for ${prevSale.referralCode}`
            : `Deleted referral sale (${saleId})`,
          changes: prevSale
            ? [
              `Order: ${prevSale.orderSummary}`,
              `Previous commission: R${prevSale.commissionAmount.toFixed(2)} (${prevSale.commissionStatus})`,
            ]
            : [`Deleted sale record ${saleId}`],
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [referralSales, requireOwnerUid, writeAuditLog]
  );

  const approvePartnerApplication = useCallback(
    async (
      partner: ReferralPartnerProfile,
      config: ApprovePartnerInput
    ): Promise<void> => {
      const ownerUid = requireOwnerUid();
      const code = sanitizePromoCode(config.code);
      if (code.length < 2) {
        throw new Error('Assigned referral code must be at least 2 characters.');
      }
      const maxComm = config.commissionType === 'percentage' ? 90 : 50000;
      const commissionValue = Math.min(
        maxComm,
        Math.max(0, Math.round(Number(config.commissionValue || 0) * 100) / 100)
      );
      const followerDiscountType = config.followerDiscountType;
      const maxDisc = followerDiscountType === 'percentage' ? 95 : 50000;
      const followerDiscountValue =
        followerDiscountType === 'none'
          ? 0
          : Math.min(
            maxDisc,
            Math.max(0, Math.round(Number(config.followerDiscountValue || 0) * 100) / 100)
          );

      const refDoc = doc(db, 'referrals', code);
      const pubDoc = doc(db, 'publicReferrals', code);
      const partnerDoc = doc(db, 'referralPartners', partner.uid);
      const existingRefSnap = await getDoc(refDoc);

      const payoutSummary =
        sanitizeText(config.payoutNote, 200) ||
        `${partner.payoutMethod.toUpperCase()}${partner.payoutAccount ? ` · ${partner.payoutAccount}` : ''
          }`.slice(0, 200);

      try {
        const batch = writeBatch(db);
        if (existingRefSnap.exists()) {
          batch.set(
            refDoc,
            {
              influencerName: sanitizeText(partner.displayName, 120) || code,
              socialHandle: sanitizeText(partner.socialHandle, 100),
              commissionType: config.commissionType,
              commissionValue,
              followerDiscountType,
              followerDiscountValue,
              payoutNote: payoutSummary,
              active: Boolean(config.active),
              partnerUid: partner.uid,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } else {
          batch.set(refDoc, {
            code,
            influencerName: sanitizeText(partner.displayName, 120) || code,
            socialHandle: sanitizeText(partner.socialHandle, 100),
            commissionType: config.commissionType,
            commissionValue,
            followerDiscountType,
            followerDiscountValue,
            payoutNote: payoutSummary,
            active: Boolean(config.active),
            partnerUid: partner.uid,
            ownerUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        batch.set(pubDoc, {
          code,
          influencerName: sanitizeText(partner.displayName, 120) || code,
          socialHandle: sanitizeText(partner.socialHandle, 100),
          followerDiscountType,
          followerDiscountValue,
          active: Boolean(config.active),
          ownerUid,
          updatedAt: serverTimestamp(),
        });

        batch.set(
          partnerDoc,
          {
            assignedCode: code,
            status: config.active ? 'active' : 'paused',
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );

        // Backfill partnerUid on any existing referralSales matching this code so historical earnings display on dashboard
        const matchingSales = referralSales
          .filter((s) => s.referralCode === code && s.partnerUid !== partner.uid)
          .slice(0, 120);
        for (const s of matchingSales) {
          batch.set(
            doc(db, 'referralSales', s.id),
            { partnerUid: partner.uid, updatedAt: serverTimestamp() },
            { merge: true }
          );
        }

        await batch.commit();
        clearSessionLookupCache(REFERRAL_LOOKUP_CACHE_KEY, code);

        await writeAuditLog({
          action: 'update',
          section: 'referral-partner',
          targetId: partner.uid,
          targetLabel: `${code} · ${partner.displayName}`,
          summary: `Approved creator partner "${partner.displayName}" and linked code ${code}`,
          changes: [
            `Assigned Code: ${code} (${config.active ? 'Active' : 'Paused'})`,
            `Commission: ${config.commissionType === 'percentage'
              ? `${commissionValue}%`
              : `R${commissionValue}`
            } · Backfilled ${matchingSales.length} existing sales`,
          ],
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `referralPartners/${partner.uid}`);
      }
    },
    [referralSales, requireOwnerUid, writeAuditLog]
  );

  const updatePartnerApplicationStatus = useCallback(
    async (partnerUid: string, status: ReferralPartnerStatus): Promise<void> => {
      requireOwnerUid();
      const target = partnerApplications.find((p) => p.uid === partnerUid);
      const path = `referralPartners/${partnerUid}`;
      try {
        await setDoc(
          doc(db, 'referralPartners', partnerUid),
          { status, updatedAt: serverTimestamp() },
          { merge: true }
        );
        await writeAuditLog({
          action: 'update',
          section: 'referral-partner',
          targetId: partnerUid,
          targetLabel: target ? `${target.displayName} (${target.assignedCode || target.requestedCode})` : partnerUid,
          summary: `Updated partner portal access status to "${status}"`,
          changes: [
            `Partner Status: ${target?.status ?? 'unknown'} → ${status}`,
          ],
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [partnerApplications, requireOwnerUid, writeAuditLog]
  );

  const saveCampaign = useCallback(
    async (next: SpecialCampaign): Promise<void> => {
      const ownerUid = requireOwnerUid();
      const ref = doc(db, 'campaigns', 'active-special');
      const path = 'campaigns/active-special';
      const previousCampaign = campaign;

      const rawEndsAt = String(next.endsAt ?? '').trim();
      const parsedEnd = rawEndsAt ? new Date(rawEndsAt) : null;
      const cleanEndsAt =
        parsedEnd && !Number.isNaN(parsedEnd.getTime())
          ? parsedEnd.toISOString().slice(0, 64)
          : '';

      const cleanNextCampaign: SpecialCampaign = {
        title: sanitizeText(next.title, 100) || 'Special Offers',
        badgeText: sanitizeText(next.badgeText, 40) || 'SPECIAL',
        subtitle: sanitizeText(next.subtitle, 400),
        announcementText: sanitizeText(next.announcementText, 240),
        promoCodeHint: sanitizePromoCode(next.promoCodeHint).slice(0, 32),
        endsAt: cleanEndsAt,
        enabled: Boolean(next.enabled),
        heroMode:
          next.heroMode === 'new-arrivals' || next.heroMode === 'specials'
            ? next.heroMode
            : 'auto',
        newArrivalsTitle: sanitizeText(next.newArrivalsTitle ?? '', 100) || 'New Arrivals',
        newArrivalsBadge: sanitizeText(next.newArrivalsBadge ?? '', 40) || 'JUST LANDED',
        newArrivalsSubtitle: sanitizeText(next.newArrivalsSubtitle ?? '', 400),
      };

      // Instant optimistic update
      setCampaign(cleanNextCampaign);
      try {
        localStorage.setItem(CAMPAIGN_CACHE_KEY, JSON.stringify(cleanNextCampaign));
        setCacheTimestamp('campaign');
      } catch {
        // Ignore storage quota errors
      }

      try {
        const payload = { ...cleanNextCampaign, updatedAt: serverTimestamp() };
        try {
          await setDoc(ref, payload, { merge: true });
        } catch (innerErr) {
          const existing = await getDoc(ref);
          if (!existing.exists()) {
            await setDoc(ref, { ...payload, ownerUid });
          } else if (auth.currentUser) {
            await auth.currentUser.getIdToken(true);
            await setDoc(ref, payload, { merge: true });
          } else {
            throw innerErr;
          }
        }

        void writeAuditLog({
          action: 'update',
          section: 'specials',
          targetId: 'active-special',
          targetLabel: cleanNextCampaign.title,
          summary: `Updated seasonal campaign "${cleanNextCampaign.title}" (${cleanNextCampaign.enabled ? 'Live' : 'Paused'
            })`,
          changes: buildCampaignDiff(previousCampaign, cleanNextCampaign),
        }).catch(() => { });
      } catch (error) {
        setCampaign(previousCampaign);
        try {
          localStorage.setItem(CAMPAIGN_CACHE_KEY, JSON.stringify(previousCampaign));
        } catch {
          // Ignore storage quota errors
        }
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [campaign, requireOwnerUid, writeAuditLog]
  );

  const saveWeeklySpecial = useCallback(
    async (next: WeeklyFiveMlSpecial): Promise<void> => {
      const ownerUid = requireOwnerUid();
      const ref = doc(db, 'weeklySpecials', 'active-5ml');
      const path = 'weeklySpecials/active-5ml';
      const previousWeekly = weeklySpecial;

      const safeId = (val: string) =>
        val.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
      const fourPackPrice = Math.min(
        10000,
        Math.max(1, Number(next.fourPackPrice || 100))
      );
      const twoPackPrice = Math.min(
        fourPackPrice,
        Math.max(1, Number(next.twoPackPrice || 50))
      );
      const activeWeek = (next.weekKey.trim() || getWeekWindowBounds().weekKey).slice(
        0,
        24
      );
      const sanitizeList = (
        arr: string[],
        maxLen: number,
        exclude?: Set<string>
      ) =>
        arr
          .map(safeId)
          .filter((id) => Boolean(id) && (!exclude || !exclude.has(id)))
          .slice(0, maxLen);

      const womenUnder500Ids = sanitizeList(next.womenUnder500Ids ?? [], 4);
      const womenUnder800Ids = sanitizeList(
        next.womenUnder800Ids ?? [],
        2,
        new Set(womenUnder500Ids)
      );
      const menUnder500Ids = sanitizeList(next.menUnder500Ids ?? [], 4);
      const menUnder800Ids = sanitizeList(
        next.menUnder800Ids ?? [],
        2,
        new Set(menUnder500Ids)
      );

      const under500Ids = sanitizeList(
        next.under500Ids.length > 0 ? next.under500Ids : womenUnder500Ids,
        4
      );
      const under800Ids = sanitizeList(
        next.under800Ids.length > 0 ? next.under800Ids : womenUnder800Ids,
        2,
        new Set(under500Ids)
      );

      const cleanExclusiveItems = sanitizeExclusiveItemsInput(next.exclusiveItems);
      const cleanExclusiveTitle =
        sanitizeText(next.exclusiveTitle ?? '', 100) ||
        DEFAULT_WEEKLY_FIVE_ML_SPECIAL.exclusiveTitle;
      const cleanExclusiveBadge =
        sanitizeText(next.exclusiveBadge ?? '', 40) ||
        DEFAULT_WEEKLY_FIVE_ML_SPECIAL.exclusiveBadge;
      const cleanExclusiveSubtitle = sanitizeText(
        next.exclusiveSubtitle ?? '',
        240
      );
      const cleanBundlePrice = Math.min(
        50000,
        Math.max(0, Number(next.exclusiveBundlePrice ?? 0) || 0)
      );

      const cleanNextWeekly: WeeklyFiveMlSpecial = {
        enabled: Boolean(next.enabled),
        autoRotateWeekly: Boolean(next.autoRotateWeekly),
        weekKey: activeWeek,
        seedOffset: Math.min(
          1000000,
          Math.max(0, Math.floor(Number(next.seedOffset || 0)))
        ),
        under500Ids,
        under800Ids,
        womenUnder500Ids,
        womenUnder800Ids,
        menUnder500Ids,
        menUnder800Ids,
        fourPackPrice,
        twoPackPrice,
        exclusiveEnabled: Boolean(next.exclusiveEnabled),
        exclusiveTitle: cleanExclusiveTitle,
        exclusiveBadge: cleanExclusiveBadge,
        exclusiveSubtitle: cleanExclusiveSubtitle,
        exclusiveBundleEnabled:
          Boolean(next.exclusiveBundleEnabled) &&
          cleanExclusiveItems.length >= 2 &&
          cleanBundlePrice > 0,
        exclusiveBundlePrice: cleanBundlePrice,
        exclusiveItems: cleanExclusiveItems,
      };

      // Instant optimistic update
      setWeeklySpecial(cleanNextWeekly);
      try {
        localStorage.setItem(WEEKLY_5ML_CACHE_KEY, JSON.stringify(cleanNextWeekly));
        setCacheTimestamp('weeklySpecial');
      } catch {
        // Ignore storage quota errors
      }

      try {
        // Preserve existing ownerUid when updating so any authorized admin can save
        // without violating firestore.rules (incoming().ownerUid == existing().ownerUid),
        // while still doing a full replace (no merge) to strip any stale legacy fields.
        const existingSnap = await getDoc(ref);
        const preservedOwnerUid =
          existingSnap.exists() && typeof existingSnap.data()?.ownerUid === 'string' && existingSnap.data()?.ownerUid
            ? (existingSnap.data()?.ownerUid as string)
            : ownerUid;
        const payload = {
          ...cleanNextWeekly,
          ownerUid: preservedOwnerUid,
          updatedAt: serverTimestamp(),
        };
        try {
          await setDoc(ref, payload);
        } catch (innerErr) {
          // Retry once with a fresh token in case the JWT was stale.
          if (auth.currentUser) {
            await auth.currentUser.getIdToken(true);
            await setDoc(ref, payload);
          } else {
            throw innerErr;
          }
        }

        void writeAuditLog({
          action: 'update',
          section: 'weekly-special',
          targetId: 'active-5ml',
          targetLabel: `Weekly 5ml Special (${activeWeek})`,
          summary: `Updated Weekly 5ml Decant Special (${cleanNextWeekly.enabled ? 'Active' : 'Paused'
            })`,
          changes: buildWeeklySpecialDiff(
            previousWeekly,
            cleanNextWeekly,
            (id) => livePerfumesRef.current.find((p) => p.id === id)?.name ?? id
          ),
        }).catch(() => { });
      } catch (error) {
        setWeeklySpecial(previousWeekly);
        try {
          localStorage.setItem(WEEKLY_5ML_CACHE_KEY, JSON.stringify(previousWeekly));
        } catch {
          // Ignore storage quota errors
        }
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [requireOwnerUid, weeklySpecial, writeAuditLog]
  );

  const saveComboDeal = useCallback(
    async (input: ComboInput, existingId?: string): Promise<string> => {
      const ownerUid = requireOwnerUid();
      const cleanTitle = sanitizeText(input.title, 140);
      if (!cleanTitle) throw new Error('Combo title is required.');
      const cleanNames = input.perfumeNames
        .map((n) => sanitizeText(n, 140))
        .filter(Boolean)
        .slice(0, 6);
      if (cleanNames.length < 2) {
        throw new Error('Include at least 2 perfume names in a combo bundle.');
      }
      const cleanSize = sanitizeText(input.sizeLabel, 60) || '2 × Bottles';
      const regularPrice = Math.min(100000, Math.max(0, Number(input.regularPrice || 0)));
      const comboPrice = Math.min(regularPrice, Math.max(0, Number(input.comboPrice || 0)));

      const id = existingId || `combo-${slugifyId(cleanTitle)}-${Date.now().toString(36)}`;
      const ref = doc(db, 'combos', id);
      const path = `combos/${id}`;
      const prevCombo = existingId
        ? liveCombos.find((c) => c.id === existingId)
        : undefined;

      const cleanCombo: ComboInput = {
        title: cleanTitle,
        subtitle: sanitizeText(input.subtitle, 300),
        perfumeNames: cleanNames,
        sizeLabel: cleanSize,
        regularPrice,
        comboPrice,
        tag: sanitizeText(input.tag, 40),
        featured: Boolean(input.featured),
        active: Boolean(input.active),
      };

      const mutablePayload = { ...cleanCombo, updatedAt: serverTimestamp() };
      try {
        if (existingId) {
          await setDoc(ref, mutablePayload, { merge: true });
        } else {
          await setDoc(ref, {
            ...mutablePayload,
            ownerUid,
            createdAt: serverTimestamp(),
          });
        }
        await writeAuditLog({
          action: existingId ? 'update' : 'create',
          section: 'combo',
          targetId: id,
          targetLabel: cleanTitle,
          summary: existingId
            ? `Updated combo bundle "${cleanTitle}"`
            : `Created combo bundle "${cleanTitle}"`,
          changes: buildComboDiff(prevCombo, cleanCombo),
        });
        return id;
      } catch (error) {
        handleFirestoreError(
          error,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          path
        );
      }
    },
    [liveCombos, requireOwnerUid, writeAuditLog]
  );

  const deleteComboDeal = useCallback(
    async (comboId: string): Promise<void> => {
      requireOwnerUid();
      const path = `combos/${comboId}`;
      const existing = liveCombos.find((c) => c.id === comboId);
      try {
        await deleteDoc(doc(db, 'combos', comboId));
        await writeAuditLog({
          action: 'delete',
          section: 'combo',
          targetId: comboId,
          targetLabel: existing?.title ?? comboId,
          summary: existing
            ? `Deleted combo bundle "${existing.title}"`
            : `Deleted combo bundle (${comboId})`,
          changes: existing
            ? [`Removed combo: ${existing.perfumeNames.join(' + ')} (R${existing.comboPrice})`]
            : [`Deleted combo ${comboId}`],
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [liveCombos, requireOwnerUid, writeAuditLog]
  );

  const saveLayeringIdea = useCallback(
    async (input: LayeringIdeaInput, existingId?: string): Promise<string> => {
      const ownerUid = requireOwnerUid();
      const cleanTitle = sanitizeText(input.title, 140);
      const cleanBase = sanitizeText(input.basePerfumeName, 140);
      const cleanTop = sanitizeText(input.topPerfumeName, 140);
      if (!cleanTitle || !cleanBase || !cleanTop) {
        throw new Error('Title, Base Perfume, and Topper Perfume are required.');
      }

      const id = existingId || `layer-${slugifyId(cleanTitle)}-${Date.now().toString(36)}`;
      const ref = doc(db, 'layeringIdeas', id);
      const path = `layeringIdeas/${id}`;
      const prevIdea = existingId
        ? liveLayeringIdeas.find((i) => i.id === existingId)
        : undefined;

      const cleanIdea: LayeringIdeaInput = {
        title: cleanTitle,
        vibe: sanitizeText(input.vibe, 60) || 'Signature Blend',
        basePerfumeName: cleanBase,
        topPerfumeName: cleanTop,
        sprayRatio:
          sanitizeText(input.sprayRatio, 80) || '2 sprays base · 2 sprays top',
        occasion: sanitizeText(input.occasion, 120),
        whyItWorks:
          sanitizeText(input.whyItWorks, 500) ||
          `${cleanBase} anchors the skin while ${cleanTop} adds luminous projection.`,
        active: Boolean(input.active),
      };

      const mutablePayload = { ...cleanIdea, updatedAt: serverTimestamp() };
      try {
        if (existingId) {
          await setDoc(ref, mutablePayload, { merge: true });
        } else {
          await setDoc(ref, {
            ...mutablePayload,
            ownerUid,
            createdAt: serverTimestamp(),
          });
        }
        await writeAuditLog({
          action: existingId ? 'update' : 'create',
          section: 'layering',
          targetId: id,
          targetLabel: cleanTitle,
          summary: existingId
            ? `Updated layering ritual "${cleanTitle}"`
            : `Created layering ritual "${cleanTitle}"`,
          changes: buildLayeringDiff(prevIdea, cleanIdea),
        });
        return id;
      } catch (error) {
        handleFirestoreError(
          error,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          path
        );
      }
    },
    [liveLayeringIdeas, requireOwnerUid, writeAuditLog]
  );

  const deleteLayeringIdea = useCallback(
    async (ideaId: string): Promise<void> => {
      requireOwnerUid();
      const path = `layeringIdeas/${ideaId}`;
      const existing = liveLayeringIdeas.find((i) => i.id === ideaId);
      try {
        await deleteDoc(doc(db, 'layeringIdeas', ideaId));
        await writeAuditLog({
          action: 'delete',
          section: 'layering',
          targetId: ideaId,
          targetLabel: existing?.title ?? ideaId,
          summary: existing
            ? `Deleted layering ritual "${existing.title}"`
            : `Deleted layering ritual (${ideaId})`,
          changes: existing
            ? [`Removed pairing: ${existing.basePerfumeName} + ${existing.topPerfumeName}`]
            : [`Deleted layering idea ${ideaId}`],
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [liveLayeringIdeas, requireOwnerUid, writeAuditLog]
  );

  const importStarterCombosAndLayering = useCallback(async (): Promise<number> => {
    const ownerUid = requireOwnerUid();
    const batch = writeBatch(db);
    try {
      for (const item of starterCombos) {
        batch.set(doc(db, 'combos', item.id), {
          title: item.title.slice(0, 140),
          subtitle: item.subtitle.slice(0, 300),
          perfumeNames: item.perfumeNames.slice(0, 6),
          sizeLabel: item.sizeLabel.slice(0, 60),
          regularPrice: item.regularPrice,
          comboPrice: item.comboPrice,
          tag: item.tag.slice(0, 40),
          featured: item.featured,
          active: item.active,
          ownerUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const idea of starterLayeringIdeas) {
        batch.set(doc(db, 'layeringIdeas', idea.id), {
          title: idea.title.slice(0, 140),
          vibe: idea.vibe.slice(0, 60),
          basePerfumeName: idea.basePerfumeName.slice(0, 140),
          topPerfumeName: idea.topPerfumeName.slice(0, 140),
          sprayRatio: idea.sprayRatio.slice(0, 80),
          occasion: idea.occasion.slice(0, 120),
          whyItWorks: idea.whyItWorks.slice(0, 500),
          active: idea.active,
          ownerUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await writeAuditLog({
        action: 'import',
        section: 'combo',
        targetId: 'starter-combos-layering',
        targetLabel: `Starter Combos & Layering (${starterCombos.length + starterLayeringIdeas.length})`,
        summary: `Imported ${starterCombos.length} combos and ${starterLayeringIdeas.length} layering ideas`,
        changes: [
          `Imported ${starterCombos.length} starter combo bundles`,
          `Imported ${starterLayeringIdeas.length} starter layering rituals`,
        ],
      });
      return starterCombos.length + starterLayeringIdeas.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'combos');
    }
  }, [requireOwnerUid, writeAuditLog]);

  const saveHamper = useCallback(
    async (input: GiftHamperInput, existingId?: string): Promise<string> => {
      const ownerUid = requireOwnerUid();
      const cleanTitle = sanitizeText(input.title, 140);
      if (!cleanTitle) throw new Error('Gift hamper title is required.');
      const cleanOccasion = sanitizeText(input.occasion, 60) || 'For Her';
      const cleanItems = input.itemsIncluded
        .map((item) => sanitizeText(item, 140))
        .filter(Boolean)
        .slice(0, 8);
      if (cleanItems.length < 1) {
        throw new Error('Add at least 1 included item to this gift hamper.');
      }
      const regularPrice = Math.min(100000, Math.max(0, Number(input.regularPrice || 0)));
      const hamperPrice = Math.min(regularPrice, Math.max(0, Number(input.hamperPrice || 0)));
      const cleanImage = (input.image.trim() || DEFAULT_HAMPER_IMAGE).slice(0, 500);

      const id = existingId || `hamper-${slugifyId(cleanTitle)}-${Date.now().toString(36)}`;
      const ref = doc(db, 'hampers', id);
      const path = `hampers/${id}`;
      const prevHamper = existingId
        ? liveHampers.find((h) => h.id === existingId)
        : undefined;

      const cleanHamper: GiftHamperInput = {
        title: cleanTitle,
        occasion: cleanOccasion,
        subtitle: sanitizeText(input.subtitle, 300),
        itemsIncluded: cleanItems,
        regularPrice,
        hamperPrice,
        image: cleanImage,
        giftWrapNote: sanitizeText(input.giftWrapNote, 200),
        availability: input.availability,
        featured: Boolean(input.featured),
        active: Boolean(input.active),
      };

      const mutablePayload = { ...cleanHamper, updatedAt: serverTimestamp() };
      try {
        if (existingId) {
          await setDoc(ref, mutablePayload, { merge: true });
        } else {
          await setDoc(ref, {
            ...mutablePayload,
            ownerUid,
            createdAt: serverTimestamp(),
          });
        }
        await writeAuditLog({
          action: existingId ? 'update' : 'create',
          section: 'hamper',
          targetId: id,
          targetLabel: cleanTitle,
          summary: existingId
            ? `Updated gift hamper "${cleanTitle}"`
            : `Created gift hamper "${cleanTitle}"`,
          changes: buildHamperDiff(prevHamper, cleanHamper),
        });
        return id;
      } catch (error) {
        handleFirestoreError(
          error,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          path
        );
      }
    },
    [liveHampers, requireOwnerUid, writeAuditLog]
  );

  const deleteHamper = useCallback(
    async (hamperId: string): Promise<void> => {
      requireOwnerUid();
      const path = `hampers/${hamperId}`;
      const existing = liveHampers.find((h) => h.id === hamperId);
      try {
        await deleteDoc(doc(db, 'hampers', hamperId));
        await writeAuditLog({
          action: 'delete',
          section: 'hamper',
          targetId: hamperId,
          targetLabel: existing?.title ?? hamperId,
          summary: existing
            ? `Deleted gift hamper "${existing.title}"`
            : `Deleted gift hamper (${hamperId})`,
          changes: existing
            ? [`Removed gift hamper (${existing.occasion}, R${existing.hamperPrice})`]
            : [`Deleted gift hamper ${hamperId}`],
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [liveHampers, requireOwnerUid, writeAuditLog]
  );

  const importStarterHampers = useCallback(async (): Promise<number> => {
    const ownerUid = requireOwnerUid();
    const batch = writeBatch(db);
    try {
      for (const item of starterHampers) {
        batch.set(doc(db, 'hampers', item.id), {
          title: item.title.slice(0, 140),
          occasion: item.occasion.slice(0, 60),
          subtitle: item.subtitle.slice(0, 300),
          itemsIncluded: item.itemsIncluded.slice(0, 8).map((x) => x.slice(0, 140)),
          regularPrice: item.regularPrice,
          hamperPrice: item.hamperPrice,
          image: (item.image || DEFAULT_HAMPER_IMAGE).slice(0, 500),
          giftWrapNote: item.giftWrapNote.slice(0, 200),
          availability: item.availability,
          featured: item.featured,
          active: item.active,
          ownerUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await writeAuditLog({
        action: 'import',
        section: 'hamper',
        targetId: 'starter-hampers',
        targetLabel: `Starter Gift Hampers (${starterHampers.length})`,
        summary: `Imported ${starterHampers.length} starter gift hampers`,
        changes: [`Published ${starterHampers.length} starter gift hampers`],
      });
      return starterHampers.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'hampers');
    }
  }, [requireOwnerUid, writeAuditLog]);

  const applyStockDeltaLocallyAndRemote = useCallback(
    async (branchId: BranchId, items: PosSaleItem[], multiplier: -1 | 1): Promise<void> => {
      const qtyByProduct = new Map<string, number>();
      for (const item of items) {
        if (!item.productId) continue;
        qtyByProduct.set(
          item.productId,
          (qtyByProduct.get(item.productId) ?? 0) + Math.max(1, Math.floor(item.quantity))
        );
      }
      if (qtyByProduct.size === 0) return;

      const currentList = livePerfumesRef.current;
      const updates: { id: string; nextStock: BranchStockMap }[] = [];

      const nextList = currentList.map((p) => {
        const deltaQty = qtyByProduct.get(p.id);
        if (!deltaQty) return p;
        const currentBranchVal = p.branchStock?.[branchId];
        // Only adjust if stock tracking is initialized on this perfume, or initialize to 0 if deducting
        const baseQty = typeof currentBranchVal === 'number' ? currentBranchVal : 0;
        const nextQty = Math.max(0, baseQty + multiplier * deltaQty);
        const nextStock: BranchStockMap = {
          ...(p.branchStock ?? {}),
          [branchId]: nextQty,
        };
        updates.push({ id: p.id, nextStock });
        return { ...p, branchStock: nextStock };
      });

      if (updates.length === 0) return;

      livePerfumesRef.current = nextList;
      setLivePerfumes(nextList);
      schedulePerfumesCacheWrite(nextList, true);

      await Promise.all(
        updates.map(({ id, nextStock }) =>
          setDoc(
            doc(db, 'perfumes', id),
            { branchStock: nextStock, updatedAt: serverTimestamp() },
            { merge: true }
          ).catch(() => { })
        )
      );
    },
    []
  );

  const updatePerfumeBranchStock = useCallback(
    async (perfumeId: string, branchId: BranchId, quantity: number): Promise<void> => {
      requireOwnerUid();
      const safeQty = Math.max(0, Math.min(100000, Math.floor(Number(quantity) || 0)));
      const currentList = livePerfumesRef.current;
      const target = currentList.find((p) => p.id === perfumeId);
      const nextStock: BranchStockMap = {
        ...(target?.branchStock ?? {}),
        [branchId]: safeQty,
      };

      const nextList = currentList.map((p) =>
        p.id === perfumeId ? { ...p, branchStock: nextStock } : p
      );
      livePerfumesRef.current = nextList;
      setLivePerfumes(nextList);
      schedulePerfumesCacheWrite(nextList, true);

      try {
        await setDoc(
          doc(db, 'perfumes', perfumeId),
          { branchStock: nextStock, updatedAt: serverTimestamp() },
          { merge: true }
        );
        scheduleDebouncedSnapshotPublish(1500);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `perfumes/${perfumeId}`);
      }
    },
    [requireOwnerUid, scheduleDebouncedSnapshotPublish]
  );

  const recordPosSale = useCallback(
    async (input: {
      branchId: BranchId;
      paymentMethod: PosPaymentMethod;
      items: PosSaleItem[];
      subtotalAmount?: number;
      discountCode?: string;
      discountAmount?: number;
      discountLabel?: string;
      totalAmount: number;
      inukaMemberCode?: string;
      customerName?: string;
      customerPhone?: string;
      saveCustomer?: boolean;
      customerNote?: string;
    }): Promise<{ saleId: string; customerId?: string }> => {
      const ownerUid = requireOwnerUid();
      if (input.items.length === 0) {
        throw new Error('Add at least one item to complete the sale.');
      }
      const saleId = `pos-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const cleanSubtotal = Math.max(
        0,
        Math.round(Number(input.subtotalAmount ?? input.totalAmount) * 100) / 100
      );
      const cleanDiscountCode = sanitizePromoCode(input.discountCode ?? '').slice(0, 32);
      const cleanDiscountAmount = Math.min(
        cleanSubtotal,
        Math.max(0, Math.round(Number(input.discountAmount ?? 0) * 100) / 100)
      );
      const cleanDiscountLabel = sanitizeText(input.discountLabel ?? '', 120);
      const cleanTotal = Math.max(0, Math.round(Number(input.totalAmount) * 100) / 100);
      const cleanNote = sanitizeText(input.customerNote ?? '', 200);
      const cleanMemberCode = normalizeInukaMemberCode(input.inukaMemberCode ?? '');
      const cleanCustName = sanitizeText(input.customerName ?? '', 120);
      const cleanCustDigits = normalizeWhatsAppDigits(input.customerPhone ?? '');
      const shouldSaveCust =
        input.saveCustomer !== false &&
        cleanCustName.length > 0 &&
        cleanCustDigits.length >= 6;
      const resolvedCustId = shouldSaveCust
        ? `cust-${cleanCustDigits.slice(0, 24)}`
        : undefined;

      const cleanItems: PosSaleItem[] = input.items.map((item) => ({
        productId: item.productId,
        productName: sanitizeText(item.productName, 140),
        size: sanitizeText(item.size, 32),
        quantity: Math.max(1, Math.floor(Number(item.quantity || 1))),
        unitPrice: Math.max(0, Math.round(Number(item.unitPrice || 0) * 100) / 100),
        lineTotal: Math.max(0, Math.round(Number(item.lineTotal || 0) * 100) / 100),
        ...(item.isInuka !== undefined ? { isInuka: Boolean(item.isInuka) } : {}),
        ...(item.priceTier ? { priceTier: item.priceTier } : {}),
      }));
      const actorEmail = (auth.currentUser?.email ?? 'admin').toLowerCase();
      const nowMs = Date.now();

      try {
        await setDoc(doc(db, 'posSales', saleId), {
          branchId: input.branchId,
          source: 'in-store',
          paymentMethod: input.paymentMethod,
          status: 'completed',
          items: cleanItems,
          ...(cleanDiscountCode || cleanDiscountAmount > 0
            ? {
                subtotalAmount: cleanSubtotal,
                ...(cleanDiscountCode ? { discountCode: cleanDiscountCode } : {}),
                ...(cleanDiscountAmount > 0 ? { discountAmount: cleanDiscountAmount } : {}),
                ...(cleanDiscountLabel ? { discountLabel: cleanDiscountLabel } : {}),
              }
            : {}),
          totalAmount: cleanTotal,
          ...(cleanMemberCode ? { inukaMemberCode: cleanMemberCode } : {}),
          ...(resolvedCustId ? { customerId: resolvedCustId } : {}),
          ...(cleanCustName ? { customerName: cleanCustName } : {}),
          ...(cleanCustDigits ? { customerPhone: cleanCustDigits } : {}),
          customerNote: cleanNote,
          actorEmail,
          ownerUid,
          createdAtMs: nowMs,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        await applyStockDeltaLocallyAndRemote(input.branchId, cleanItems, -1);
        scheduleDebouncedSnapshotPublish(1500);

        if (shouldSaveCust && resolvedCustId) {
          const existingCust =
            shopCustomers.find(
              (c) =>
                c.id === resolvedCustId ||
                normalizeWhatsAppDigits(c.whatsappNumber) === cleanCustDigits
            ) ?? null;
          const targetId = existingCust?.id ?? resolvedCustId;
          const boughtSummary = cleanItems
            .map((i) => `${i.productName} (${i.size})`)
            .join(', ')
            .slice(0, 200);
          const resolvedInukaId = sanitizeText(
            cleanMemberCode || existingCust?.inukaId || '',
            60
          );
          await setDoc(doc(db, 'shopCustomers', targetId), {
            fullName: cleanCustName,
            whatsappNumber: cleanCustDigits.slice(0, 32),
            preferredBranch: input.branchId,
            whatsappOptIn: existingCust ? existingCust.whatsappOptIn : true,
            totalPurchases: (existingCust?.totalPurchases ?? 0) + 1,
            totalSpent: Math.round(((existingCust?.totalSpent ?? 0) + cleanTotal) * 100) / 100,
            lastPurchasedPerfume: boughtSummary,
            lastPurchaseAtMs: nowMs,
            lastMessagedAtMs: existingCust?.lastMessagedAtMs ?? 0,
            ...(existingCust?.gender ? { gender: sanitizeText(existingCust.gender, 30) } : {}),
            ...(existingCust?.location ? { location: sanitizeText(existingCust.location, 120) } : {}),
            ...(resolvedInukaId ? { inukaId: resolvedInukaId } : {}),
            notes: existingCust?.notes ?? cleanNote.slice(0, 400),
            ownerUid,
            createdAtMs: existingCust?.createdAtMs ?? nowMs,
            updatedAtMs: nowMs,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        void writeAuditLog({
          action: 'create',
          section: 'pos',
          targetId: saleId,
          targetLabel: `${input.branchId === 'mbabane' ? 'Mbabane' : 'Manzini'} POS · R${cleanTotal.toFixed(0)}`,
          summary: `Recorded in-store ${input.paymentMethod.toUpperCase()} sale at ${input.branchId} (R${cleanTotal.toFixed(2)})${cleanDiscountCode ? ` · Code ${cleanDiscountCode}${cleanDiscountAmount > 0 ? ` (-R${cleanDiscountAmount.toFixed(2)})` : ''}` : ''}${cleanMemberCode ? ` · Inuka Member ${cleanMemberCode}` : ''}${cleanCustName ? ` · Customer: ${cleanCustName}` : ''}`,
          changes: cleanItems.slice(0, 5).map((i) => `${i.productName} (${i.size}) × ${i.quantity}`),
        }).catch(() => { });

        return { saleId, customerId: resolvedCustId };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `posSales/${saleId}`);
      }
    },
    [applyStockDeltaLocallyAndRemote, requireOwnerUid, scheduleDebouncedSnapshotPublish, shopCustomers, writeAuditLog]
  );

  const recordOnlineOrderSale = useCallback(
    async (input: {
      branchId: BranchId;
      paymentMethod: PosPaymentMethod;
      items: PosSaleItem[];
      totalAmount: number;
      customerNote?: string;
    }): Promise<void> => {
      if (input.items.length === 0) return;
      const saleId = `onl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const cleanTotal = Math.max(0, Math.round(Number(input.totalAmount) * 100) / 100);
      const cleanNote = sanitizeText(input.customerNote ?? '', 200);

      try {
        await setDoc(doc(db, 'posSales', saleId), {
          branchId: input.branchId,
          source: 'online',
          paymentMethod: input.paymentMethod,
          status: 'completed',
          items: input.items,
          totalAmount: cleanTotal,
          customerNote: cleanNote,
          actorEmail: 'online-customer',
          ownerUid: auth.currentUser?.uid ?? 'guest-checkout',
          createdAtMs: Date.now(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        await applyStockDeltaLocallyAndRemote(input.branchId, input.items, -1);
      } catch {
        // Non-blocking: never block WhatsApp handoff if online sale logging fails
      }
    },
    [applyStockDeltaLocallyAndRemote]
  );

  const updatePosSaleStatus = useCallback(
    async (saleId: string, status: PosSaleStatus): Promise<void> => {
      requireOwnerUid();
      const prev = posSales.find((s) => s.id === saleId);
      try {
        await setDoc(
          doc(db, 'posSales', saleId),
          { status, updatedAt: serverTimestamp() },
          { merge: true }
        );
        const shouldAdjustLiveStock =
          Boolean(prev) &&
          !saleId.startsWith('aph-sale-') &&
          (prev!.branchId === 'manzini' || prev!.branchId === 'mbabane');
        if (shouldAdjustLiveStock && prev && prev.status !== 'cancelled' && status === 'cancelled') {
          await applyStockDeltaLocallyAndRemote(prev.branchId as BranchId, prev.items, 1);
          scheduleDebouncedSnapshotPublish(1500);
        } else if (shouldAdjustLiveStock && prev && prev.status === 'cancelled' && status === 'completed') {
          await applyStockDeltaLocallyAndRemote(prev.branchId as BranchId, prev.items, -1);
          scheduleDebouncedSnapshotPublish(1500);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `posSales/${saleId}`);
      }
    },
    [applyStockDeltaLocallyAndRemote, posSales, requireOwnerUid, scheduleDebouncedSnapshotPublish]
  );

  const importPosSales = useCallback(
    async (
      incomingSales: PosSale[],
      options?: {
        mode?: 'merge' | 'overwrite';
        sourceLabel?: string;
        onProgress?: (written: number, total: number) => void;
      }
    ): Promise<{
      importedCount: number;
      updatedCount: number;
      deletedCount: number;
    }> => {
      const ownerUid = requireOwnerUid();
      if (!Array.isArray(incomingSales) || incomingSales.length === 0) {
        throw new Error('No sales found to import.');
      }

      const mode = options?.mode === 'overwrite' ? 'overwrite' : 'merge';
      const sourceLabel = sanitizeText(
        options?.sourceLabel ?? 'arabian-perfume-hut (Sales)',
        120
      );
      const nowMs = Date.now();
      const fallbackActorEmail = (auth.currentUser?.email ?? 'admin').toLowerCase().slice(0, 160);

      try {
        const existingSnap = await getDocs(collection(db, 'posSales'));
        const existingIds = new Set<string>(existingSnap.docs.map((d) => d.id));

        const preparedRecords: Array<{
          id: string;
          isUpdate: boolean;
          payload: Record<string, unknown>;
        }> = [];
        const incomingTargetIds = new Set<string>();

        for (let i = 0; i < incomingSales.length; i += 1) {
          const raw = incomingSales[i];
          const cleanId =
            String(raw.id ?? '')
              .trim()
              .replace(/[^a-zA-Z0-9_-]/g, '-')
              .replace(/-+/g, '-')
              .replace(/^-|-$/g, '')
              .slice(0, 120) || `aph-sale-${nowMs.toString(36)}-${i + 1}`;

          if (incomingTargetIds.has(cleanId)) continue;
          incomingTargetIds.add(cleanId);

          const branchId: SaleBranchId =
            raw.branchId === 'mbabane'
              ? 'mbabane'
              : raw.branchId === 'mhlaleni'
                ? 'mhlaleni'
                : 'manzini';
          const paymentMethod: PosPaymentMethod =
            raw.paymentMethod === 'momo' ||
            raw.paymentMethod === 'card' ||
            raw.paymentMethod === 'eft'
              ? raw.paymentMethod
              : 'cash';
          const status: PosSaleStatus =
            raw.status === 'cancelled' || raw.status === 'pending'
              ? raw.status
              : 'completed';
          const cleanItems: PosSaleItem[] = (Array.isArray(raw.items) ? raw.items : [])
            .slice(0, 80)
            .map((it, idx) => ({
              productId: sanitizeText(it.productId || `aph-item-${idx + 1}`, 120),
              productName: sanitizeText(it.productName || `Item #${idx + 1}`, 140),
              size: sanitizeText(it.size || 'Standard', 32),
              quantity: Math.max(1, Math.floor(Number(it.quantity || 1))),
              unitPrice: Math.max(0, Math.round(Number(it.unitPrice || 0) * 100) / 100),
              lineTotal: Math.max(0, Math.round(Number(it.lineTotal || 0) * 100) / 100),
              ...(it.isInuka !== undefined ? { isInuka: Boolean(it.isInuka) } : {}),
              ...(it.priceTier === 'inuka-member-stock' || it.priceTier === 'retail'
                ? { priceTier: it.priceTier }
                : {}),
            }));

          const totalAmount = Math.max(0, Math.round(Number(raw.totalAmount || 0) * 100) / 100);
          if (cleanItems.length === 0 && totalAmount <= 0) continue;

          const createdAtMs =
            Number.isFinite(Number(raw.createdAtMs)) && Number(raw.createdAtMs) > 0
              ? Math.round(Number(raw.createdAtMs))
              : nowMs;
          const cleanMemberCode = normalizeInukaMemberCode(raw.inukaMemberCode ?? '');
          const cleanCustId = sanitizeText(raw.customerId ?? '', 120);
          const cleanCustName = sanitizeText(raw.customerName ?? '', 120);
          const cleanCustPhone = normalizeWhatsAppDigits(raw.customerPhone ?? '').slice(0, 32);
          const cleanNote = sanitizeText(raw.customerNote ?? '', 200);
          const cleanPopUrl =
            typeof raw.popUrl === 'string' && raw.popUrl.trim().startsWith('https://')
              ? raw.popUrl.trim().slice(0, 600)
              : '';
          const cleanPaymentRef = sanitizeText(raw.paymentRef ?? '', 100);
          const cleanSalePV =
            Number.isFinite(Number(raw.salePV)) && Number(raw.salePV) > 0
              ? Math.round(Number(raw.salePV) * 100) / 100
              : 0;
          const actorEmail =
            sanitizeText(raw.actorEmail || fallbackActorEmail, 160) || fallbackActorEmail;

          preparedRecords.push({
            id: cleanId,
            isUpdate: existingIds.has(cleanId),
            payload: {
              branchId,
              source: raw.source === 'online' ? 'online' : 'in-store',
              paymentMethod,
              status,
              items: cleanItems,
              totalAmount,
              ...(cleanMemberCode ? { inukaMemberCode: cleanMemberCode } : {}),
              ...(cleanCustId ? { customerId: cleanCustId } : {}),
              ...(cleanCustName ? { customerName: cleanCustName } : {}),
              ...(cleanCustPhone ? { customerPhone: cleanCustPhone } : {}),
              customerNote: cleanNote,
              ...(cleanPopUrl ? { popUrl: cleanPopUrl } : {}),
              ...(cleanPaymentRef ? { paymentRef: cleanPaymentRef } : {}),
              ...(cleanSalePV > 0 ? { salePV: cleanSalePV } : {}),
              ...(raw.isAgent ? { isAgent: true } : {}),
              actorEmail,
              ownerUid,
              createdAtMs,
              createdAt: Timestamp.fromMillis(createdAtMs),
              updatedAt: serverTimestamp(),
            },
          });
        }

        if (preparedRecords.length === 0) {
          throw new Error('No valid sales records found to import.');
        }

        let deletedCount = 0;
        if (mode === 'overwrite') {
          const docsToDelete = existingSnap.docs.filter((d) => !incomingTargetIds.has(d.id));
          const DELETE_CHUNK = 350;
          for (let i = 0; i < docsToDelete.length; i += DELETE_CHUNK) {
            const chunk = docsToDelete.slice(i, i + DELETE_CHUNK);
            const delBatch = writeBatch(db);
            for (const d of chunk) {
              delBatch.delete(doc(db, 'posSales', d.id));
            }
            await delBatch.commit();
          }
          deletedCount = docsToDelete.length;
        }

        const WRITE_CHUNK = 250;
        let writtenSoFar = 0;
        for (let i = 0; i < preparedRecords.length; i += WRITE_CHUNK) {
          const chunk = preparedRecords.slice(i, i + WRITE_CHUNK);
          const batch = writeBatch(db);
          for (const rec of chunk) {
            batch.set(doc(db, 'posSales', rec.id), rec.payload);
          }
          await batch.commit();
          writtenSoFar += chunk.length;
          options?.onProgress?.(writtenSoFar, preparedRecords.length);
        }

        const updatedCount = preparedRecords.filter((r) => r.isUpdate).length;
        const importedCount = preparedRecords.length - updatedCount;

        // Best-effort auto-sync of matching customers' lastPurchasedPerfume & order stats
        try {
          if (shopCustomers.length > 0) {
            const combinedSalesMap = new Map<string, PosSale>();
            if (mode !== 'overwrite') {
              for (const existing of posSales) {
                combinedSalesMap.set(existing.id, existing);
              }
            }
            for (const incoming of incomingSales) {
              combinedSalesMap.set(incoming.id, incoming);
            }
            const matchMap = buildCustomerSalesMatchMap(
              shopCustomers,
              Array.from(combinedSalesMap.values())
            );
            const customersToUpdate: ShopCustomer[] = [];
            for (const customer of shopCustomers) {
              const enriched = enrichCustomerWithSalesMatch(customer, matchMap.get(customer.id));
              if (enriched.needsSync) {
                customersToUpdate.push(enriched.customer);
              }
            }
            const CUST_CHUNK = 250;
            for (let i = 0; i < customersToUpdate.length; i += CUST_CHUNK) {
              const chunk = customersToUpdate.slice(i, i + CUST_CHUNK);
              const custBatch = writeBatch(db);
              for (const cust of chunk) {
                const cleanName = sanitizeText(cust.fullName, 120) || 'Customer';
                const cleanPhone = normalizeWhatsAppDigits(cust.whatsappNumber).slice(0, 32);
                const cleanBranch: CustomerBranchId =
                  cust.preferredBranch === 'mbabane'
                    ? 'mbabane'
                    : cust.preferredBranch === 'mhlaleni'
                      ? 'mhlaleni'
                      : 'manzini';
                const cleanGender = sanitizeText(cust.gender ?? '', 30);
                const cleanLocation = sanitizeText(cust.location ?? '', 120);
                const cleanInukaId = sanitizeText(cust.inukaId ?? '', 60);
                custBatch.set(doc(db, 'shopCustomers', cust.id), {
                  fullName: cleanName,
                  whatsappNumber: cleanPhone,
                  preferredBranch: cleanBranch,
                  whatsappOptIn: Boolean(cust.whatsappOptIn),
                  totalPurchases: Math.min(100000, Math.max(0, Math.floor(cust.totalPurchases || 0))),
                  totalSpent: Math.min(100000000, Math.max(0, Math.round((cust.totalSpent || 0) * 100) / 100)),
                  lastPurchasedPerfume: sanitizeText(cust.lastPurchasedPerfume, 200),
                  lastPurchaseAtMs: Number(cust.lastPurchaseAtMs || 0),
                  lastMessagedAtMs: Number(cust.lastMessagedAtMs || 0),
                  ...(cleanGender ? { gender: cleanGender } : {}),
                  ...(cleanLocation ? { location: cleanLocation } : {}),
                  ...(cleanInukaId ? { inukaId: cleanInukaId } : {}),
                  notes: sanitizeText(cust.notes, 400),
                  ownerUid,
                  createdAtMs: Number(cust.createdAtMs || nowMs),
                  updatedAtMs: nowMs,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
              }
              await custBatch.commit();
            }
          }
        } catch {
          // Non-blocking: sales import already succeeded
        }

        void writeAuditLog({
          action: 'import',
          section: 'pos',
          targetId: 'sales-arabian-import',
          targetLabel: `${sourceLabel} (${preparedRecords.length} sales)`,
          summary:
            mode === 'overwrite'
              ? `Replaced sales ledger from ${sourceLabel}: removed ${deletedCount} previous records and imported ${preparedRecords.length} sales.`
              : `Imported sales history from ${sourceLabel}: ${importedCount} added, ${updatedCount} updated (live stock unchanged).`,
          changes: [
            `Mode: ${mode === 'overwrite' ? 'Overwrite All' : 'Merge & Update'}`,
            `New sales added: ${importedCount}`,
            `Existing sales updated: ${updatedCount}`,
            ...(deletedCount > 0 ? [`Previous records removed: ${deletedCount}`] : []),
          ],
        }).catch(() => {});

        return {
          importedCount,
          updatedCount,
          deletedCount,
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'posSales');
      }
    },
    [posSales, requireOwnerUid, shopCustomers, writeAuditLog]
  );

  const saveBankAccount = useCallback(
    async (
      input: {
        bankName: string;
        accountLabel: string;
        accountNumberMasked: string;
        accountType: BankAccountType;
        openingBalance: number;
        active: boolean;
      },
      existingId?: string
    ): Promise<string> => {
      const ownerUid = requireOwnerUid();
      const bankName = sanitizeText(input.bankName, 100);
      const accountLabel = sanitizeText(input.accountLabel, 100);
      if (!bankName || !accountLabel) {
        throw new Error('Bank name and account label are required.');
      }
      const id =
        existingId ??
        `acct-${slugifyId(accountLabel).slice(0, 40)}-${Math.random().toString(36).slice(2, 6)}`;
      const existing = existingId ? bankAccounts.find((a) => a.id === existingId) : undefined;
      const openingBalance = Math.max(0, Math.round(Number(input.openingBalance || 0) * 100) / 100);

      try {
        await setDoc(doc(db, 'bankAccounts', id), {
          bankName,
          accountLabel,
          accountNumberMasked: sanitizeText(input.accountNumberMasked, 40),
          accountType: input.accountType,
          openingBalance,
          active: Boolean(input.active),
          ownerUid,
          createdAtMs: existing?.createdAtMs ?? Date.now(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        void writeAuditLog({
          action: existingId ? 'update' : 'create',
          section: 'banking',
          targetId: id,
          targetLabel: `${bankName} · ${accountLabel}`,
          summary: `${existingId ? 'Updated' : 'Added'} bank/savings account "${accountLabel}" (${bankName})`,
          changes: [`Opening balance: R${openingBalance.toFixed(2)}`],
        }).catch(() => {});
        return id;
      } catch (error) {
        handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `bankAccounts/${id}`);
      }
    },
    [bankAccounts, requireOwnerUid, writeAuditLog]
  );

  const deleteBankAccount = useCallback(
    async (accountId: string): Promise<void> => {
      requireOwnerUid();
      const existing = bankAccounts.find((a) => a.id === accountId);
      try {
        await deleteDoc(doc(db, 'bankAccounts', accountId));
        void writeAuditLog({
          action: 'delete',
          section: 'banking',
          targetId: accountId,
          targetLabel: existing?.accountLabel ?? accountId,
          summary: `Removed bank account "${existing?.accountLabel ?? accountId}"`,
          changes: [],
        }).catch(() => {});
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `bankAccounts/${accountId}`);
      }
    },
    [bankAccounts, requireOwnerUid, writeAuditLog]
  );

  const recordBankTransaction = useCallback(
    async (input: {
      accountId: string;
      type: BankTxType;
      amount: number;
      branchScope: FinanceScope;
      sourceMethod: FinancePaymentMethod;
      reference: string;
      note: string;
      txDate: string;
    }): Promise<string> => {
      const ownerUid = requireOwnerUid();
      const account = bankAccounts.find((a) => a.id === input.accountId);
      if (!account) {
        throw new Error('Select a valid bank or savings account first.');
      }
      const amount = Math.round(Number(input.amount) * 100) / 100;
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error('Enter an amount greater than 0.');
      }
      const txId = `btx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const actorEmail = (auth.currentUser?.email ?? 'admin').toLowerCase().slice(0, 160);
      const txDate = sanitizeText(input.txDate, 20) || new Date().toISOString().slice(0, 10);

      try {
        await setDoc(doc(db, 'bankTransactions', txId), {
          accountId: account.id,
          accountLabel: account.accountLabel,
          type: input.type,
          amount,
          branchScope: input.branchScope,
          sourceMethod: input.sourceMethod,
          reference: sanitizeText(input.reference, 100),
          note: sanitizeText(input.note, 300),
          txDate,
          actorEmail,
          ownerUid,
          createdAtMs: Date.now(),
          createdAt: serverTimestamp(),
        });
        void writeAuditLog({
          action: 'create',
          section: 'banking',
          targetId: txId,
          targetLabel: `${account.accountLabel} · R${amount.toFixed(2)}`,
          summary: `Logged ${input.type} of R${amount.toFixed(2)} to "${account.accountLabel}"`,
          changes: [`Branch: ${input.branchScope}`, `Method: ${input.sourceMethod}`, `Date: ${txDate}`],
        }).catch(() => {});
        return txId;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `bankTransactions/${txId}`);
      }
    },
    [bankAccounts, requireOwnerUid, writeAuditLog]
  );

  const deleteBankTransaction = useCallback(
    async (txId: string): Promise<void> => {
      requireOwnerUid();
      try {
        await deleteDoc(doc(db, 'bankTransactions', txId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `bankTransactions/${txId}`);
      }
    },
    [requireOwnerUid]
  );

  const isExpenseYearLocked = useCallback(
    (dateStr: string): number | null => {
      const yr = Number(String(dateStr ?? '').slice(0, 4));
      if (!Number.isFinite(yr)) return null;
      const closure = yearClosures.find((c) => c.year === yr);
      return closure?.status === 'confirmed' ? yr : null;
    },
    [yearClosures]
  );

  const saveBusinessExpense = useCallback(
    async (
      input: {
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
      },
      existingId?: string
    ): Promise<string> => {
      const ownerUid = requireOwnerUid();
      const title = sanitizeText(input.title, 140);
      if (!title) throw new Error('Expense description is required.');
      const amount = Math.round(Number(input.amount) * 100) / 100;
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error('Expense amount must be greater than 0.');
      }
      const id = existingId ?? `exp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const existing = existingId ? businessExpenses.find((e) => e.id === existingId) : undefined;
      const actorEmail = (auth.currentUser?.email ?? 'admin').toLowerCase().slice(0, 160);
      const expenseDate = sanitizeText(input.expenseDate, 20) || new Date().toISOString().slice(0, 10);

      const lockedExistingYr = existing ? isExpenseYearLocked(existing.expenseDate) : null;
      const lockedTargetYr = isExpenseYearLocked(expenseDate);
      const lockedYr = lockedExistingYr ?? lockedTargetYr;
      if (lockedYr !== null) {
        throw new Error(
          `${lockedYr} expenses have already been confirmed and finalised. Reopen ${lockedYr} under Year-End Confirmation if you need to add or edit an entry.`
        );
      }

      const rawPopUrl = input.popUrl !== undefined ? input.popUrl : existing?.popUrl;
      const cleanPopUrl =
        typeof rawPopUrl === 'string' && rawPopUrl.trim().startsWith('https://')
          ? rawPopUrl.trim().slice(0, 600)
          : '';

      try {
        await setDoc(doc(db, 'businessExpenses', id), {
          title,
          category: input.category,
          amount,
          branchScope: input.branchScope,
          paymentMethod: input.paymentMethod,
          vendor: sanitizeText(input.vendor, 120),
          reference: sanitizeText(input.reference, 100),
          expenseDate,
          notes: sanitizeText(input.notes, 400),
          ...(cleanPopUrl ? { popUrl: cleanPopUrl } : {}),
          ...(existing?.popFileName ? { popFileName: sanitizeText(existing.popFileName, 180) } : {}),
          ...(existing?.popFileType ? { popFileType: sanitizeText(existing.popFileType, 80) } : {}),
          ...(existing?.popFileSize ? { popFileSize: existing.popFileSize } : {}),
          ...(existing?.popUploadedAtMs ? { popUploadedAtMs: existing.popUploadedAtMs } : {}),
          ...(existing?.payrollRunId ? { payrollRunId: existing.payrollRunId } : {}),
          ...(existing?.stockPurchaseId ? { stockPurchaseId: existing.stockPurchaseId } : {}),
          ...(existing?.statutoryTemplateId
            ? { statutoryTemplateId: sanitizeText(existing.statutoryTemplateId, 128) }
            : {}),
          ...(existing?.statutoryPeriod
            ? { statutoryPeriod: sanitizeText(existing.statutoryPeriod, 10) }
            : {}),
          actorEmail,
          ownerUid,
          createdAtMs: existing?.createdAtMs ?? Date.now(),
          createdAt: serverTimestamp(),
        });
        void writeAuditLog({
          action: existingId ? 'update' : 'create',
          section: 'expenses',
          targetId: id,
          targetLabel: `${title} · R${amount.toFixed(2)}`,
          summary: `${existingId ? 'Updated' : 'Recorded'} expense "${title}" (${input.category}) for R${amount.toFixed(2)}`,
          changes: [`Branch: ${input.branchScope}`, `Date: ${expenseDate}`],
        }).catch(() => {});
        return id;
      } catch (error) {
        handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `businessExpenses/${id}`);
      }
    },
    [businessExpenses, isExpenseYearLocked, requireOwnerUid, writeAuditLog]
  );

  const importBusinessExpenses = useCallback(
    async (
      incomingExpenses: BusinessExpense[],
      options?: {
        mode?: 'merge' | 'overwrite';
        sourceLabel?: string;
      }
    ): Promise<{
      importedCount: number;
      updatedCount: number;
      deletedCount: number;
    }> => {
      const ownerUid = requireOwnerUid();
      if (!Array.isArray(incomingExpenses) || incomingExpenses.length === 0) {
        throw new Error('No business expenses found to import.');
      }

      const mode = options?.mode === 'overwrite' ? 'overwrite' : 'merge';
      const sourceLabel = sanitizeText(
        options?.sourceLabel ?? 'arabian-perfume-hut (Expenses)',
        120
      );
      const nowMs = Date.now();
      const fallbackActorEmail = (auth.currentUser?.email ?? 'admin').toLowerCase().slice(0, 160);

      // Verify none of the incoming expense years are locked by Year-End Confirmation
      const lockedYears = new Set<number>();
      for (const exp of incomingExpenses) {
        const lockedYr = isExpenseYearLocked(exp.expenseDate);
        if (lockedYr !== null) lockedYears.add(lockedYr);
      }
      if (lockedYears.size > 0) {
        const yearsList = Array.from(lockedYears).sort().join(', ');
        throw new Error(
          `Cannot import expenses into finalised year(s): ${yearsList}. Reopen those year(s) under Year-End Confirmation first.`
        );
      }

      const VALID_CATEGORIES = new Set<ExpenseCategory>([
        'Rent & Utilities',
        'Stock Restock',
        'Salaries & Payroll',
        'Marketing & Influencers',
        'Delivery & Fuel',
        'Packaging & Bottles',
        'Bank Fees & Tax',
        'Equipment & Repairs',
        'Other',
      ]);

      try {
        const existingSnap = await getDocs(collection(db, 'businessExpenses'));
        const existingIds = new Set<string>(existingSnap.docs.map((d) => d.id));

        if (mode === 'overwrite') {
          for (const d of existingSnap.docs) {
            const lockedYr = isExpenseYearLocked(String(d.data().expenseDate ?? ''));
            if (lockedYr !== null) {
              throw new Error(
                `Cannot overwrite all expenses because ${lockedYr} is finalised and locked. Use Merge mode or reopen ${lockedYr} first.`
              );
            }
          }
        }

        const preparedRecords: Array<{
          id: string;
          isUpdate: boolean;
          payload: Record<string, unknown>;
        }> = [];
        const incomingTargetIds = new Set<string>();

        for (let i = 0; i < incomingExpenses.length; i += 1) {
          const raw = incomingExpenses[i];
          const amount = Math.round(Number(raw.amount) * 100) / 100;
          if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) continue;

          const cleanId =
            String(raw.id ?? '')
              .trim()
              .replace(/[^a-zA-Z0-9_-]/g, '-')
              .replace(/-+/g, '-')
              .replace(/^-|-$/g, '')
              .slice(0, 120) || `aph-exp-${nowMs.toString(36)}-${i + 1}`;

          if (incomingTargetIds.has(cleanId)) continue;
          incomingTargetIds.add(cleanId);

          const title = sanitizeText(raw.title || `Imported Expense #${i + 1}`, 140) || 'Imported Expense';
          const category: ExpenseCategory = VALID_CATEGORIES.has(raw.category)
            ? raw.category
            : 'Other';
          const branchScope: ExpenseBranchScope =
            raw.branchScope === 'manzini' ||
            raw.branchScope === 'mbabane' ||
            raw.branchScope === 'mhlaleni'
              ? raw.branchScope
              : 'shared';
          const paymentMethod: FinancePaymentMethod =
            raw.paymentMethod === 'momo' ||
            raw.paymentMethod === 'card' ||
            raw.paymentMethod === 'eft'
              ? raw.paymentMethod
              : 'cash';
          const expenseDate =
            sanitizeText(raw.expenseDate, 20) || new Date().toISOString().slice(0, 10);
          const cleanPopUrl =
            typeof raw.popUrl === 'string' && raw.popUrl.trim().startsWith('https://')
              ? raw.popUrl.trim().slice(0, 600)
              : '';
          const actorEmail =
            sanitizeText(raw.actorEmail || fallbackActorEmail, 160).toLowerCase() ||
            fallbackActorEmail;
          const createdAtMs =
            Number.isFinite(Number(raw.createdAtMs)) && Number(raw.createdAtMs) > 0
              ? Math.round(Number(raw.createdAtMs))
              : nowMs;

          preparedRecords.push({
            id: cleanId,
            isUpdate: existingIds.has(cleanId),
            payload: {
              title,
              category,
              amount,
              branchScope,
              paymentMethod,
              vendor: sanitizeText(raw.vendor ?? '', 120),
              reference: sanitizeText(raw.reference ?? '', 100),
              expenseDate,
              notes: sanitizeText(raw.notes ?? '', 400),
              ...(cleanPopUrl ? { popUrl: cleanPopUrl } : {}),
              actorEmail,
              ownerUid,
              createdAtMs,
              createdAt: serverTimestamp(),
            },
          });
        }

        if (preparedRecords.length === 0) {
          throw new Error('No valid expenses (amount > 0) found to import.');
        }

        let deletedCount = 0;
        if (mode === 'overwrite') {
          const docsToDelete = existingSnap.docs.filter((d) => !incomingTargetIds.has(d.id));
          const DELETE_CHUNK = 350;
          for (let i = 0; i < docsToDelete.length; i += DELETE_CHUNK) {
            const chunk = docsToDelete.slice(i, i + DELETE_CHUNK);
            const delBatch = writeBatch(db);
            for (const d of chunk) {
              delBatch.delete(doc(db, 'businessExpenses', d.id));
            }
            await delBatch.commit();
          }
          deletedCount = docsToDelete.length;
        }

        const WRITE_CHUNK = 300;
        for (let i = 0; i < preparedRecords.length; i += WRITE_CHUNK) {
          const chunk = preparedRecords.slice(i, i + WRITE_CHUNK);
          const batch = writeBatch(db);
          for (const rec of chunk) {
            batch.set(doc(db, 'businessExpenses', rec.id), rec.payload);
          }
          await batch.commit();
        }

        const updatedCount = preparedRecords.filter((r) => r.isUpdate).length;
        const importedCount = preparedRecords.length - updatedCount;

        void writeAuditLog({
          action: 'import',
          section: 'expenses',
          targetId: 'expenses-arabian-import',
          targetLabel: `${sourceLabel} (${preparedRecords.length} expenses)`,
          summary:
            mode === 'overwrite'
              ? `Replaced business expenses from ${sourceLabel}: removed ${deletedCount} previous records and imported ${preparedRecords.length} expenses.`
              : `Imported business expenses from ${sourceLabel}: ${importedCount} added, ${updatedCount} updated.`,
          changes: [
            `Mode: ${mode === 'overwrite' ? 'Overwrite All' : 'Merge & Update'}`,
            `New expenses added: ${importedCount}`,
            `Existing expenses updated: ${updatedCount}`,
            ...(deletedCount > 0 ? [`Previous records removed: ${deletedCount}`] : []),
          ],
        }).catch(() => {});

        return {
          importedCount,
          updatedCount,
          deletedCount,
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'businessExpenses');
      }
    },
    [isExpenseYearLocked, requireOwnerUid, writeAuditLog]
  );

  const deleteBusinessExpense = useCallback(
    async (expenseId: string): Promise<void> => {
      requireOwnerUid();
      const existing = businessExpenses.find((e) => e.id === expenseId);
      if (existing) {
        const lockedYr = isExpenseYearLocked(existing.expenseDate);
        if (lockedYr !== null) {
          throw new Error(
            `${lockedYr} expenses are confirmed and finalised. Reopen ${lockedYr} under Year-End Confirmation before deleting entries.`
          );
        }
      }
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'businessExpenses', expenseId, 'popFiles', 'pop'));
        batch.delete(doc(db, 'businessExpenses', expenseId));
        await batch.commit();
        expensePopCacheRef.current.delete(expenseId);
        void writeAuditLog({
          action: 'delete',
          section: 'expenses',
          targetId: expenseId,
          targetLabel: existing?.title ?? expenseId,
          summary: `Deleted expense "${existing?.title ?? expenseId}"`,
          changes: [],
        }).catch(() => {});
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `businessExpenses/${expenseId}`);
      }
    },
    [businessExpenses, isExpenseYearLocked, requireOwnerUid, writeAuditLog]
  );

  const uploadExpensePop = useCallback(
    async (
      expenseId: string,
      file: {
        fileName: string;
        mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
        sizeBytes: number;
        dataUrl: string;
      }
    ): Promise<void> => {
      const ownerUid = requireOwnerUid();
      const entry = businessExpenses.find((e) => e.id === expenseId);
      if (entry) {
        const lockedYr = isExpenseYearLocked(entry.expenseDate);
        if (lockedYr !== null) {
          throw new Error(
            `${lockedYr} expenses are finalised. Reopen ${lockedYr} under Year-End Confirmation before attaching receipts.`
          );
        }
      }
      const cleanName = sanitizeText(file.fileName, 180) || 'receipt-pop';
      const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
      if (!allowedMimes.includes(file.mimeType)) {
        throw new Error('Only JPG, PNG, WebP images or PDF files are supported for receipts/POPs.');
      }
      if (!file.dataUrl || file.dataUrl.length > 940000 || file.sizeBytes <= 0 || file.sizeBytes > 700000) {
        throw new Error('Receipt/POP file is too large. Please upload an image or a PDF under 650 KB.');
      }
      const actorEmail = (auth.currentUser?.email ?? 'admin').toLowerCase().slice(0, 160);
      const uploadedAtMs = Date.now();

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'businessExpenses', expenseId, 'popFiles', 'pop'), {
          expenseId,
          fileName: cleanName,
          mimeType: file.mimeType,
          sizeBytes: Math.round(file.sizeBytes),
          dataUrl: file.dataUrl,
          actorEmail,
          ownerUid,
          uploadedAtMs,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'businessExpenses', expenseId), {
          popFileName: cleanName,
          popFileType: file.mimeType,
          popFileSize: Math.round(file.sizeBytes),
          popUploadedAtMs: uploadedAtMs,
          actorEmail,
          ownerUid,
        });
        await batch.commit();

        expensePopCacheRef.current.set(expenseId, {
          expenseId,
          fileName: cleanName,
          mimeType: file.mimeType,
          sizeBytes: Math.round(file.sizeBytes),
          dataUrl: file.dataUrl,
          actorEmail,
          uploadedAtMs,
        });

        void writeAuditLog({
          action: 'update',
          section: 'expenses',
          targetId: expenseId,
          targetLabel: entry ? `${entry.title} (${entry.expenseDate})` : expenseId,
          summary: `Attached receipt/POP (${cleanName}) to expense "${entry?.title ?? expenseId}".`,
          changes: [`Receipt attachment: ${cleanName} (${Math.max(1, Math.round(file.sizeBytes / 1024))} KB)`],
        }).catch(() => {});
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `businessExpenses/${expenseId}/popFiles/pop`);
      }
    },
    [businessExpenses, isExpenseYearLocked, requireOwnerUid, writeAuditLog]
  );

  const getExpensePopFile = useCallback(
    async (expenseId: string): Promise<ExpensePopFile | null> => {
      requireOwnerUid();
      const cached = expensePopCacheRef.current.get(expenseId);
      if (cached) return cached;
      try {
        const snap = await getDoc(doc(db, 'businessExpenses', expenseId, 'popFiles', 'pop'));
        if (!snap.exists()) return null;
        const d = snap.data();
        const rawMime = String(d.mimeType ?? '');
        const mimeType: ExpensePopFile['mimeType'] =
          rawMime === 'image/png' || rawMime === 'image/webp' || rawMime === 'application/pdf'
            ? rawMime
            : 'image/jpeg';
        const result: ExpensePopFile = {
          expenseId,
          fileName: String(d.fileName ?? 'receipt-pop'),
          mimeType,
          sizeBytes: Number(d.sizeBytes ?? 0),
          dataUrl: String(d.dataUrl ?? ''),
          actorEmail: String(d.actorEmail ?? ''),
          uploadedAtMs: Number(d.uploadedAtMs ?? Date.now()),
        };
        expensePopCacheRef.current.set(expenseId, result);
        return result;
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `businessExpenses/${expenseId}/popFiles/pop`);
      }
    },
    [requireOwnerUid]
  );

  const deleteExpensePop = useCallback(
    async (expenseId: string): Promise<void> => {
      const ownerUid = requireOwnerUid();
      const entry = businessExpenses.find((e) => e.id === expenseId);
      if (entry) {
        const lockedYr = isExpenseYearLocked(entry.expenseDate);
        if (lockedYr !== null) {
          throw new Error(
            `${lockedYr} expenses are finalised. Reopen ${lockedYr} under Year-End Confirmation before removing receipts.`
          );
        }
      }
      const actorEmail = (auth.currentUser?.email ?? 'admin').toLowerCase().slice(0, 160);
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'businessExpenses', expenseId, 'popFiles', 'pop'));
        batch.update(doc(db, 'businessExpenses', expenseId), {
          popFileName: '',
          popFileType: '',
          popFileSize: 0,
          popUploadedAtMs: 0,
          actorEmail,
          ownerUid,
        });
        await batch.commit();
        expensePopCacheRef.current.delete(expenseId);

        void writeAuditLog({
          action: 'update',
          section: 'expenses',
          targetId: expenseId,
          targetLabel: entry ? `${entry.title} (${entry.expenseDate})` : expenseId,
          summary: `Removed receipt/POP attachment from expense "${entry?.title ?? expenseId}".`,
          changes: ['Removed uploaded receipt/POP file'],
        }).catch(() => {});
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `businessExpenses/${expenseId}/popFiles/pop`);
      }
    },
    [businessExpenses, isExpenseYearLocked, requireOwnerUid, writeAuditLog]
  );

  const saveStatutoryExpense = useCallback(
    async (
      input: {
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
      },
      existingId?: string
    ): Promise<string> => {
      const ownerUid = requireOwnerUid();
      const title = sanitizeText(input.title, 140);
      if (!title) throw new Error('Statutory expense name is required.');
      const amount = Math.round(Number(input.amount) * 100) / 100;
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error('Monthly amount must be greater than 0.');
      }
      const dayOfMonth = Math.min(28, Math.max(1, Math.floor(Number(input.dayOfMonth || 1))));
      const id =
        existingId ??
        `stat-tpl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const existing = existingId ? statutoryExpenses.find((t) => t.id === existingId) : undefined;
      const actorEmail = (auth.currentUser?.email ?? 'admin').toLowerCase().slice(0, 160);
      const nowMs = Date.now();

      try {
        await setDoc(doc(db, 'statutoryExpenses', id), {
          title,
          category: input.category,
          amount,
          branchScope: input.branchScope,
          paymentMethod: input.paymentMethod,
          vendor: sanitizeText(input.vendor, 120),
          dayOfMonth,
          active: Boolean(input.active),
          autoAdd: Boolean(input.autoAdd),
          notes: sanitizeText(input.notes, 400),
          actorEmail,
          ownerUid,
          createdAtMs: existing?.createdAtMs ?? nowMs,
          updatedAtMs: nowMs,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        void writeAuditLog({
          action: existingId ? 'update' : 'create',
          section: 'expenses',
          targetId: id,
          targetLabel: `${title} · R${amount.toFixed(2)}/mo`,
          summary: `${existingId ? 'Updated' : 'Added'} statutory monthly expense "${title}" (R${amount.toFixed(2)} on day ${dayOfMonth})`,
          changes: [
            `Category: ${input.category}`,
            `Branch: ${input.branchScope}`,
            `Auto-add: ${input.autoAdd ? 'Enabled' : 'Manual'}`,
          ],
        }).catch(() => {});

        return id;
      } catch (error) {
        handleFirestoreError(
          error,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `statutoryExpenses/${id}`
        );
      }
    },
    [requireOwnerUid, statutoryExpenses, writeAuditLog]
  );

  const deleteStatutoryExpense = useCallback(
    async (templateId: string): Promise<void> => {
      requireOwnerUid();
      const existing = statutoryExpenses.find((t) => t.id === templateId);
      try {
        await deleteDoc(doc(db, 'statutoryExpenses', templateId));
        void writeAuditLog({
          action: 'delete',
          section: 'expenses',
          targetId: templateId,
          targetLabel: existing?.title ?? templateId,
          summary: `Removed statutory monthly expense template "${existing?.title ?? templateId}"`,
          changes: [],
        }).catch(() => {});
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `statutoryExpenses/${templateId}`);
      }
    },
    [requireOwnerUid, statutoryExpenses, writeAuditLog]
  );

  const postStatutoryExpensesForMonth = useCallback(
    async (options?: {
      periodYm?: string;
      templateIds?: string[];
      onlyDue?: boolean;
    }): Promise<{ postedCount: number; postedTitles: string[] }> => {
      const ownerUid = requireOwnerUid();
      const now = new Date();
      const defaultPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const periodYm =
        options?.periodYm && /^\d{4}-\d{2}$/.test(options.periodYm)
          ? options.periodYm
          : defaultPeriod;

      const lockedYr = isExpenseYearLocked(`${periodYm}-01`);
      if (lockedYr !== null) {
        if (options?.onlyDue) {
          return { postedCount: 0, postedTitles: [] };
        }
        throw new Error(
          `${lockedYr} expenses are finalised. Reopen ${lockedYr} under Year-End Confirmation before posting statutory expenses.`
        );
      }

      const todayDay = now.getDate();
      const isCurrentMonth = periodYm === defaultPeriod;
      const allowedSet =
        options?.templateIds && options.templateIds.length > 0
          ? new Set(options.templateIds)
          : null;

      const [yrNum, moNum] = periodYm.split('-').map(Number);
      const monthLabel =
        yrNum && moNum
          ? new Date(yrNum, moNum - 1, 1).toLocaleDateString('en-ZA', {
              month: 'short',
              year: 'numeric',
            })
          : periodYm;

      const existingIds = new Set(businessExpenses.map((e) => e.id));
      const existingTemplatePeriods = new Set(
        businessExpenses
          .filter((e) => e.statutoryTemplateId && e.statutoryPeriod)
          .map((e) => `${e.statutoryTemplateId}::${e.statutoryPeriod}`)
      );

      const candidates = statutoryExpenses.filter((tpl) => {
        if (!tpl.active || tpl.amount <= 0) return false;
        if (allowedSet && !allowedSet.has(tpl.id)) return false;
        if (options?.onlyDue) {
          if (!tpl.autoAdd) return false;
          if (isCurrentMonth && tpl.dayOfMonth > todayDay) return false;
        }
        const safeTplSlug = tpl.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80);
        const deterministicId = `stat-${safeTplSlug}-${periodYm}`;
        if (existingIds.has(deterministicId)) return false;
        if (existingTemplatePeriods.has(`${tpl.id}::${periodYm}`)) return false;
        return true;
      });

      if (candidates.length === 0) {
        return { postedCount: 0, postedTitles: [] };
      }

      const actorEmail = (auth.currentUser?.email ?? 'admin').toLowerCase().slice(0, 160);
      const nowMs = Date.now();
      const postedTitles: string[] = [];

      try {
        const batch = writeBatch(db);
        candidates.forEach((tpl, idx) => {
          const safeTplSlug = tpl.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80);
          const expId = `stat-${safeTplSlug}-${periodYm}`;
          const safeDay = String(Math.min(28, Math.max(1, Math.floor(tpl.dayOfMonth || 1)))).padStart(
            2,
            '0'
          );
          const expenseDate = `${periodYm}-${safeDay}`;
          const formattedTitle = sanitizeText(
            tpl.title.toLowerCase().includes(monthLabel.toLowerCase())
              ? tpl.title
              : `${tpl.title} (${monthLabel})`,
            140
          );
          const combinedNote = sanitizeText(
            tpl.notes
              ? `${tpl.notes} · Auto statutory (${periodYm})`
              : `Auto-added monthly statutory expense (${monthLabel})`,
            400
          );

          batch.set(doc(db, 'businessExpenses', expId), {
            title: formattedTitle,
            category: tpl.category,
            amount: Math.round(tpl.amount * 100) / 100,
            branchScope: tpl.branchScope,
            paymentMethod: tpl.paymentMethod,
            vendor: sanitizeText(tpl.vendor, 120),
            reference: `STAT-${periodYm.replace('-', '')}`,
            expenseDate,
            notes: combinedNote,
            statutoryTemplateId: tpl.id.slice(0, 128),
            statutoryPeriod: periodYm,
            actorEmail,
            ownerUid,
            createdAtMs: nowMs + idx,
            createdAt: serverTimestamp(),
          });
          postedTitles.push(tpl.title);
        });

        await batch.commit();

        void writeAuditLog({
          action: 'create',
          section: 'expenses',
          targetId: `statutory-post-${periodYm}`,
          targetLabel: `Statutory Expenses · ${monthLabel}`,
          summary: `Posted ${postedTitles.length} monthly statutory expense(s) for ${monthLabel}: ${postedTitles.slice(0, 4).join(', ')}`,
          changes: postedTitles.slice(0, 8),
        }).catch(() => {});

        return { postedCount: postedTitles.length, postedTitles };
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'businessExpenses');
      }
    },
    [businessExpenses, isExpenseYearLocked, requireOwnerUid, statutoryExpenses, writeAuditLog]
  );

  const confirmYearExpenses = useCallback(
    async (year: number, note = ''): Promise<void> => {
      const ownerUid = requireOwnerUid();
      const safeYear = Math.floor(Number(year));
      if (!Number.isFinite(safeYear) || safeYear < 2020 || safeYear > 2050) {
        throw new Error('Select a valid financial year between 2020 and 2050.');
      }
      const yearPrefix = `${safeYear}-`;
      const matching = businessExpenses.filter((e) => (e.expenseDate || '').startsWith(yearPrefix));
      const confirmedTotalAmount = Math.round(matching.reduce((s, e) => s + e.amount, 0) * 100) / 100;
      const confirmedCount = matching.length;
      const nowMs = Date.now();
      const actorEmail = (auth.currentUser?.email ?? 'owner').toLowerCase().slice(0, 160);
      const cleanNote = sanitizeText(note, 400);

      try {
        await setDoc(doc(db, 'yearClosures', String(safeYear)), {
          year: safeYear,
          status: 'confirmed',
          confirmedTotalAmount,
          confirmedCount,
          confirmedAtMs: nowMs,
          confirmedByEmail: actorEmail,
          note: cleanNote,
          ownerUid,
          updatedAtMs: nowMs,
          updatedAt: serverTimestamp(),
        });
        void writeAuditLog({
          action: 'update',
          section: 'expenses',
          targetId: String(safeYear),
          targetLabel: `${safeYear} Year-End Expenses`,
          summary: `Confirmed & finalised ${safeYear} expenses (${confirmedCount} entries, R${confirmedTotalAmount.toFixed(2)})`,
          changes: cleanNote ? [cleanNote] : [],
        }).catch(() => {});
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `yearClosures/${safeYear}`);
      }
    },
    [businessExpenses, requireOwnerUid, writeAuditLog]
  );

  const reopenYearExpenses = useCallback(
    async (year: number, note = ''): Promise<void> => {
      const ownerUid = requireOwnerUid();
      const safeYear = Math.floor(Number(year));
      if (!Number.isFinite(safeYear) || safeYear < 2020 || safeYear > 2050) {
        throw new Error('Invalid year.');
      }
      const existing = yearClosures.find((c) => c.year === safeYear);
      const nowMs = Date.now();
      const actorEmail = (auth.currentUser?.email ?? 'owner').toLowerCase().slice(0, 160);
      const cleanNote = sanitizeText(note, 400);

      try {
        await setDoc(doc(db, 'yearClosures', String(safeYear)), {
          year: safeYear,
          status: 'open',
          confirmedTotalAmount: existing?.confirmedTotalAmount ?? 0,
          confirmedCount: existing?.confirmedCount ?? 0,
          confirmedAtMs: existing?.confirmedAtMs ?? 0,
          confirmedByEmail: actorEmail,
          note: cleanNote,
          ownerUid,
          updatedAtMs: nowMs,
          updatedAt: serverTimestamp(),
        });
        void writeAuditLog({
          action: 'update',
          section: 'expenses',
          targetId: String(safeYear),
          targetLabel: `${safeYear} Year-End Expenses`,
          summary: `Reopened ${safeYear} expenses for adjustment`,
          changes: cleanNote ? [cleanNote] : [],
        }).catch(() => {});
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `yearClosures/${safeYear}`);
      }
    },
    [requireOwnerUid, writeAuditLog, yearClosures]
  );

  const saveCompanyAsset = useCallback(
    async (
      input: {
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
      },
      existingId?: string
    ): Promise<string> => {
      const ownerUid = requireOwnerUid();
      const name = sanitizeText(input.name, 140);
      if (!name) throw new Error('Asset name is required.');
      const quantity = Math.max(1, Math.min(100000, Math.floor(Number(input.quantity || 1))));
      const purchaseCost = Math.max(0, Math.round(Number(input.purchaseCost || 0) * 100) / 100);
      const currentValue = Math.max(0, Math.round(Number(input.currentValue || 0) * 100) / 100);
      const purchaseDate = sanitizeText(input.purchaseDate, 20) || new Date().toISOString().slice(0, 10);
      const id =
        existingId ??
        `asset-${slugifyId(name).slice(0, 40)}-${Math.random().toString(36).slice(2, 6)}`;
      const existing = existingId ? companyAssets.find((a) => a.id === existingId) : undefined;
      const nowMs = Date.now();

      try {
        await setDoc(doc(db, 'companyAssets', id), {
          name,
          category: input.category,
          branchScope: input.branchScope,
          quantity,
          purchaseCost,
          currentValue,
          purchaseDate,
          condition: input.condition,
          serialOrTag: sanitizeText(input.serialOrTag, 100),
          notes: sanitizeText(input.notes, 400),
          ownerUid,
          createdAtMs: existing?.createdAtMs ?? nowMs,
          updatedAtMs: nowMs,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        void writeAuditLog({
          action: existingId ? 'update' : 'create',
          section: 'assets',
          targetId: id,
          targetLabel: `${name} (${quantity}x)`,
          summary: `${existingId ? 'Updated' : 'Added'} company asset "${name}" — current value E${(currentValue * quantity).toFixed(2)}`,
          changes: [`Category: ${input.category}`, `Branch: ${input.branchScope}`, `Condition: ${input.condition}`],
        }).catch(() => {});
        return id;
      } catch (error) {
        handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `companyAssets/${id}`);
      }
    },
    [companyAssets, requireOwnerUid, writeAuditLog]
  );

  const deleteCompanyAsset = useCallback(
    async (assetId: string): Promise<void> => {
      requireOwnerUid();
      const existing = companyAssets.find((a) => a.id === assetId);
      try {
        await deleteDoc(doc(db, 'companyAssets', assetId));
        void writeAuditLog({
          action: 'delete',
          section: 'assets',
          targetId: assetId,
          targetLabel: existing?.name ?? assetId,
          summary: `Removed company asset "${existing?.name ?? assetId}"`,
          changes: [],
        }).catch(() => {});
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `companyAssets/${assetId}`);
      }
    },
    [companyAssets, requireOwnerUid, writeAuditLog]
  );

  const saveShopCustomer = useCallback(
    async (
      input: {
        fullName: string;
        whatsappNumber: string;
        preferredBranch: CustomerBranchId;
        whatsappOptIn: boolean;
        notes: string;
        lastPurchasedPerfume?: string;
        gender?: string;
        location?: string;
        inukaId?: string;
      },
      existingId?: string
    ): Promise<string> => {
      const ownerUid = requireOwnerUid();
      const fullName = sanitizeText(input.fullName, 120);
      if (!fullName) throw new Error('Customer name is required.');
      const normalizedDigits = normalizeWhatsAppDigits(input.whatsappNumber);
      if (!existingId && normalizedDigits.length < 6) {
        throw new Error('Enter a valid WhatsApp phone number (e.g. 76123456 or +268 7612 3456).');
      }
      if (existingId && input.whatsappNumber.trim().length > 0 && normalizedDigits.length < 6) {
        throw new Error('Enter a valid WhatsApp phone number (e.g. 76123456 or +268 7612 3456).');
      }
      const existingByPhone =
        !existingId && normalizedDigits.length >= 6
          ? shopCustomers.find((c) => normalizeWhatsAppDigits(c.whatsappNumber) === normalizedDigits)
          : undefined;
      const targetId =
        existingId ??
        existingByPhone?.id ??
        (normalizedDigits.length >= 6
          ? `cust-${normalizedDigits.slice(0, 24)}`
          : `cust-${Date.now().toString(36)}`);
      const existing =
        (existingId ? shopCustomers.find((c) => c.id === existingId) : existingByPhone) ?? undefined;
      const nowMs = Date.now();
      const cleanGender = sanitizeText(input.gender ?? existing?.gender ?? '', 30);
      const cleanLocation = sanitizeText(input.location ?? existing?.location ?? '', 120);
      const cleanInukaId = sanitizeText(input.inukaId ?? existing?.inukaId ?? '', 60);

      try {
        await setDoc(doc(db, 'shopCustomers', targetId), {
          fullName,
          whatsappNumber: normalizedDigits.slice(0, 32),
          preferredBranch: input.preferredBranch,
          whatsappOptIn: Boolean(input.whatsappOptIn),
          totalPurchases: existing?.totalPurchases ?? 0,
          totalSpent: existing?.totalSpent ?? 0,
          lastPurchasedPerfume: sanitizeText(
            input.lastPurchasedPerfume ?? existing?.lastPurchasedPerfume ?? '',
            200
          ),
          lastPurchaseAtMs: existing?.lastPurchaseAtMs ?? 0,
          lastMessagedAtMs: existing?.lastMessagedAtMs ?? 0,
          ...(cleanGender ? { gender: cleanGender } : {}),
          ...(cleanLocation ? { location: cleanLocation } : {}),
          ...(cleanInukaId ? { inukaId: cleanInukaId } : {}),
          notes: sanitizeText(input.notes, 400),
          ownerUid,
          createdAtMs: existing?.createdAtMs ?? nowMs,
          updatedAtMs: nowMs,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        void writeAuditLog({
          action: existing ? 'update' : 'create',
          section: 'customers',
          targetId,
          targetLabel: normalizedDigits ? `${fullName} (+${normalizedDigits})` : fullName,
          summary: `${existing ? 'Updated' : 'Saved'} shop customer "${fullName}"${normalizedDigits ? ` (+${normalizedDigits})` : ''}`,
          changes: [`Branch: ${input.preferredBranch}`, `WhatsApp Opt-In: ${input.whatsappOptIn ? 'Yes' : 'No'}`],
        }).catch(() => {});
        return targetId;
      } catch (error) {
        handleFirestoreError(
          error,
          existing ? OperationType.UPDATE : OperationType.CREATE,
          `shopCustomers/${targetId}`
        );
      }
    },
    [requireOwnerUid, shopCustomers, writeAuditLog]
  );

  const importShopCustomers = useCallback(
    async (
      customers: ShopCustomer[],
      options?: {
        mode?: 'merge' | 'overwrite';
        sourceLabel?: string;
      }
    ): Promise<{
      importedCount: number;
      updatedCount: number;
      deletedCount: number;
    }> => {
      const ownerUid = requireOwnerUid();
      if (!Array.isArray(customers) || customers.length === 0) {
        throw new Error('No customers found to import.');
      }

      const mode = options?.mode === 'overwrite' ? 'overwrite' : 'merge';
      const sourceLabel = sanitizeText(
        options?.sourceLabel ?? 'arabian-perfume-hut (Customers)',
        120
      );
      const nowMs = Date.now();

      try {
        const existingSnap = await getDocs(collection(db, 'shopCustomers'));
        const existingById = new Map<string, ShopCustomer>();
        const existingByPhone = new Map<string, ShopCustomer>();

        for (const docSnap of existingSnap.docs) {
          const d = docSnap.data();
          const item: ShopCustomer = {
            id: docSnap.id,
            fullName: String(d.fullName ?? ''),
            whatsappNumber: String(d.whatsappNumber ?? ''),
            preferredBranch:
              d.preferredBranch === 'mbabane'
                ? 'mbabane'
                : d.preferredBranch === 'mhlaleni'
                  ? 'mhlaleni'
                  : 'manzini',
            whatsappOptIn: d.whatsappOptIn !== false,
            totalPurchases: Math.max(0, Math.floor(Number(d.totalPurchases ?? 0))),
            totalSpent: Math.max(0, Number(d.totalSpent ?? 0)),
            lastPurchasedPerfume: String(d.lastPurchasedPerfume ?? ''),
            lastPurchaseAtMs: Number(d.lastPurchaseAtMs ?? 0),
            lastMessagedAtMs: Number(d.lastMessagedAtMs ?? 0),
            ...(typeof d.gender === 'string' && d.gender.trim() ? { gender: d.gender.trim() } : {}),
            ...(typeof d.location === 'string' && d.location.trim()
              ? { location: d.location.trim() }
              : {}),
            ...(typeof d.inukaId === 'string' && d.inukaId.trim()
              ? { inukaId: d.inukaId.trim() }
              : {}),
            notes: String(d.notes ?? ''),
            createdAtMs: Number(d.createdAtMs ?? nowMs),
            updatedAtMs: Number(d.updatedAtMs ?? nowMs),
          };
          existingById.set(item.id, item);
          const normPhone = normalizeWhatsAppDigits(item.whatsappNumber);
          if (normPhone.length >= 6 && !existingByPhone.has(normPhone)) {
            existingByPhone.set(normPhone, item);
          }
        }

        const preparedRecords: Array<{
          id: string;
          isUpdate: boolean;
          payload: Record<string, unknown>;
        }> = [];
        const incomingTargetIds = new Set<string>();

        for (let i = 0; i < customers.length; i += 1) {
          const raw = customers[i];
          const cleanName = sanitizeText(raw.fullName, 120) || `Customer #${i + 1}`;
          const normalizedPhone = normalizeWhatsAppDigits(raw.whatsappNumber).slice(0, 32);
          const cleanId =
            String(raw.id ?? '')
              .trim()
              .replace(/[^a-zA-Z0-9_-]/g, '-')
              .replace(/-+/g, '-')
              .replace(/^-|-$/g, '')
              .slice(0, 128) ||
            (normalizedPhone.length >= 6
              ? `cust-${normalizedPhone.slice(0, 24)}`
              : `aph-cust-${i + 1}`);

          const matchedExisting =
            mode === 'merge'
              ? existingById.get(cleanId) ??
                (normalizedPhone.length >= 6 ? existingByPhone.get(normalizedPhone) : undefined)
              : undefined;

          const targetId = matchedExisting?.id ?? cleanId;
          if (incomingTargetIds.has(targetId)) continue;
          incomingTargetIds.add(targetId);

          const cleanBranch: CustomerBranchId =
            raw.preferredBranch === 'mbabane'
              ? 'mbabane'
              : raw.preferredBranch === 'mhlaleni'
                ? 'mhlaleni'
                : 'manzini';
          const cleanTotalSpent = Math.min(
            100000000,
            Math.max(0, Math.round(Number(raw.totalSpent ?? 0) * 100) / 100)
          );
          const cleanTotalPurchases = Math.min(
            100000,
            Math.max(0, Math.floor(Number(raw.totalPurchases ?? (cleanTotalSpent > 0 ? 1 : 0))))
          );
          const cleanGender = sanitizeText(raw.gender ?? matchedExisting?.gender ?? '', 30);
          const cleanLocation = sanitizeText(raw.location ?? matchedExisting?.location ?? '', 120);
          const cleanInukaId = sanitizeText(raw.inukaId ?? matchedExisting?.inukaId ?? '', 60);
          const cleanLastPerfume = sanitizeText(
            matchedExisting?.lastPurchasedPerfume || raw.lastPurchasedPerfume || '',
            200
          );
          const cleanNotes = sanitizeText(
            matchedExisting?.notes || raw.notes || '',
            400
          );
          const cleanCreatedAtMs = matchedExisting
            ? Math.min(matchedExisting.createdAtMs, Number(raw.createdAtMs ?? nowMs))
            : Number(raw.createdAtMs ?? nowMs);
          const cleanUpdatedAtMs = Math.max(
            matchedExisting?.updatedAtMs ?? 0,
            Number(raw.updatedAtMs ?? nowMs)
          );
          const cleanLastPurchaseAtMs = Math.max(
            matchedExisting?.lastPurchaseAtMs ?? 0,
            Number(raw.lastPurchaseAtMs ?? 0)
          );
          const cleanLastMessagedAtMs = Math.max(
            matchedExisting?.lastMessagedAtMs ?? 0,
            Number(raw.lastMessagedAtMs ?? 0)
          );

          preparedRecords.push({
            id: targetId,
            isUpdate: Boolean(matchedExisting),
            payload: {
              fullName: cleanName,
              whatsappNumber: normalizedPhone,
              preferredBranch: cleanBranch,
              whatsappOptIn: matchedExisting
                ? matchedExisting.whatsappOptIn
                : Boolean(raw.whatsappOptIn && hasWhatsAppNumber(normalizedPhone)),
              totalPurchases: matchedExisting
                ? Math.max(matchedExisting.totalPurchases, cleanTotalPurchases)
                : cleanTotalPurchases,
              totalSpent: matchedExisting
                ? Math.max(matchedExisting.totalSpent, cleanTotalSpent)
                : cleanTotalSpent,
              lastPurchasedPerfume: cleanLastPerfume,
              lastPurchaseAtMs: cleanLastPurchaseAtMs,
              lastMessagedAtMs: cleanLastMessagedAtMs,
              ...(cleanGender ? { gender: cleanGender } : {}),
              ...(cleanLocation ? { location: cleanLocation } : {}),
              ...(cleanInukaId ? { inukaId: cleanInukaId } : {}),
              notes: cleanNotes,
              ownerUid,
              createdAtMs: Number.isFinite(cleanCreatedAtMs) ? cleanCreatedAtMs : nowMs,
              updatedAtMs: Number.isFinite(cleanUpdatedAtMs) ? cleanUpdatedAtMs : nowMs,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
          });
        }

        let deletedCount = 0;
        if (mode === 'overwrite') {
          const docsToDelete = existingSnap.docs.filter((d) => !incomingTargetIds.has(d.id));
          const DELETE_CHUNK = 350;
          for (let i = 0; i < docsToDelete.length; i += DELETE_CHUNK) {
            const chunk = docsToDelete.slice(i, i + DELETE_CHUNK);
            const delBatch = writeBatch(db);
            for (const d of chunk) {
              delBatch.delete(doc(db, 'shopCustomers', d.id));
            }
            await delBatch.commit();
          }
          deletedCount = docsToDelete.length;
        }

        const WRITE_CHUNK = 300;
        for (let i = 0; i < preparedRecords.length; i += WRITE_CHUNK) {
          const chunk = preparedRecords.slice(i, i + WRITE_CHUNK);
          const batch = writeBatch(db);
          for (const rec of chunk) {
            batch.set(doc(db, 'shopCustomers', rec.id), rec.payload);
          }
          await batch.commit();
        }

        const updatedCount = preparedRecords.filter((r) => r.isUpdate).length;
        const importedCount = preparedRecords.length - updatedCount;

        void writeAuditLog({
          action: 'import',
          section: 'customers',
          targetId: 'customers-arabian-import',
          targetLabel: `${sourceLabel} (${preparedRecords.length} customers)`,
          summary:
            mode === 'overwrite'
              ? `Replaced customer directory from ${sourceLabel}: removed ${deletedCount} old records and imported ${preparedRecords.length} customers.`
              : `Imported customers from ${sourceLabel}: ${importedCount} added, ${updatedCount} merged/updated.`,
          changes: [
            `Mode: ${mode === 'overwrite' ? 'Overwrite All' : 'Merge & Update'}`,
            `New customers added: ${importedCount}`,
            `Existing customers updated: ${updatedCount}`,
            ...(deletedCount > 0 ? [`Previous records removed: ${deletedCount}`] : []),
          ],
        }).catch(() => {});

        return {
          importedCount,
          updatedCount,
          deletedCount,
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'shopCustomers');
      }
    },
    [requireOwnerUid, writeAuditLog]
  );

  const syncCustomersFromSales = useCallback(
    async (options?: {
      onProgress?: (written: number, total: number) => void;
    }): Promise<{
      matchedCount: number;
      updatedCount: number;
    }> => {
      const ownerUid = requireOwnerUid();
      const nowMs = Date.now();
      const matchMap = buildCustomerSalesMatchMap(shopCustomers, posSales);
      const customersToUpdate: ShopCustomer[] = [];

      for (const customer of shopCustomers) {
        const enriched = enrichCustomerWithSalesMatch(customer, matchMap.get(customer.id));
        if (enriched.needsSync) {
          customersToUpdate.push(enriched.customer);
        }
      }

      if (customersToUpdate.length === 0) {
        return { matchedCount: matchMap.size, updatedCount: 0 };
      }

      try {
        const WRITE_CHUNK = 250;
        let writtenSoFar = 0;
        for (let i = 0; i < customersToUpdate.length; i += WRITE_CHUNK) {
          const chunk = customersToUpdate.slice(i, i + WRITE_CHUNK);
          const batch = writeBatch(db);
          for (const cust of chunk) {
            const cleanName = sanitizeText(cust.fullName, 120) || 'Customer';
            const cleanPhone = normalizeWhatsAppDigits(cust.whatsappNumber).slice(0, 32);
            const cleanBranch: CustomerBranchId =
              cust.preferredBranch === 'mbabane'
                ? 'mbabane'
                : cust.preferredBranch === 'mhlaleni'
                  ? 'mhlaleni'
                  : 'manzini';
            const cleanGender = sanitizeText(cust.gender ?? '', 30);
            const cleanLocation = sanitizeText(cust.location ?? '', 120);
            const cleanInukaId = sanitizeText(cust.inukaId ?? '', 60);
            batch.set(doc(db, 'shopCustomers', cust.id), {
              fullName: cleanName,
              whatsappNumber: cleanPhone,
              preferredBranch: cleanBranch,
              whatsappOptIn: Boolean(cust.whatsappOptIn),
              totalPurchases: Math.min(100000, Math.max(0, Math.floor(cust.totalPurchases || 0))),
              totalSpent: Math.min(100000000, Math.max(0, Math.round((cust.totalSpent || 0) * 100) / 100)),
              lastPurchasedPerfume: sanitizeText(cust.lastPurchasedPerfume, 200),
              lastPurchaseAtMs: Number(cust.lastPurchaseAtMs || 0),
              lastMessagedAtMs: Number(cust.lastMessagedAtMs || 0),
              ...(cleanGender ? { gender: cleanGender } : {}),
              ...(cleanLocation ? { location: cleanLocation } : {}),
              ...(cleanInukaId ? { inukaId: cleanInukaId } : {}),
              notes: sanitizeText(cust.notes, 400),
              ownerUid,
              createdAtMs: Number(cust.createdAtMs || nowMs),
              updatedAtMs: nowMs,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
          writtenSoFar += chunk.length;
          options?.onProgress?.(writtenSoFar, customersToUpdate.length);
        }

        void writeAuditLog({
          action: 'update',
          section: 'customers',
          targetId: 'customers-sales-sync',
          targetLabel: `Synced ${customersToUpdate.length} customer(s) from sales`,
          summary: `Matched ${matchMap.size} customer(s) against POS & imported sales history and updated ${customersToUpdate.length} customer record(s) with their last perfume bought and order stats.`,
          changes: [
            `Customers matched to sales: ${matchMap.size}`,
            `Customer records saved: ${customersToUpdate.length}`,
          ],
        }).catch(() => {});

        return {
          matchedCount: matchMap.size,
          updatedCount: customersToUpdate.length,
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'shopCustomers');
      }
    },
    [posSales, requireOwnerUid, shopCustomers, writeAuditLog]
  );

  const deleteShopCustomer = useCallback(
    async (customerId: string): Promise<void> => {
      requireOwnerUid();
      const existing = shopCustomers.find((c) => c.id === customerId);
      try {
        await deleteDoc(doc(db, 'shopCustomers', customerId));
        void writeAuditLog({
          action: 'delete',
          section: 'customers',
          targetId: customerId,
          targetLabel: existing?.fullName ?? customerId,
          summary: `Removed customer "${existing?.fullName ?? customerId}"`,
          changes: [],
        }).catch(() => {});
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `shopCustomers/${customerId}`);
      }
    },
    [requireOwnerUid, shopCustomers, writeAuditLog]
  );

  const markCustomerMessaged = useCallback(
    async (customerId: string): Promise<void> => {
      const ownerUid = requireOwnerUid();
      const existing = shopCustomers.find((c) => c.id === customerId);
      if (!existing) return;
      const nowMs = Date.now();
      try {
        await setDoc(doc(db, 'shopCustomers', customerId), {
          fullName: existing.fullName,
          whatsappNumber: existing.whatsappNumber,
          preferredBranch: existing.preferredBranch,
          whatsappOptIn: existing.whatsappOptIn,
          totalPurchases: existing.totalPurchases,
          totalSpent: existing.totalSpent,
          lastPurchasedPerfume: existing.lastPurchasedPerfume,
          lastPurchaseAtMs: existing.lastPurchaseAtMs,
          lastMessagedAtMs: nowMs,
          ...(existing.gender ? { gender: existing.gender } : {}),
          ...(existing.location ? { location: existing.location } : {}),
          ...(existing.inukaId ? { inukaId: existing.inukaId } : {}),
          notes: existing.notes,
          ownerUid,
          createdAtMs: existing.createdAtMs,
          updatedAtMs: nowMs,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking timestamp update
      }
    },
    [requireOwnerUid, shopCustomers]
  );

  const recordWhatsAppCampaign = useCallback(
    async (input: {
      campaignType: WhatsAppCampaignType;
      title: string;
      messageTemplate: string;
      recipientCount: number;
      sentCount: number;
    }): Promise<string> => {
      const ownerUid = requireOwnerUid();
      const id = `wa-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const title = sanitizeText(input.title, 140) || 'WhatsApp Customer Campaign';
      const messageTemplate = sanitizeText(input.messageTemplate, 1200) || 'Thank you from AuraHut Co.';
      const actorEmail = (auth.currentUser?.email ?? 'owner').toLowerCase().slice(0, 160);
      try {
        await setDoc(doc(db, 'whatsappCampaigns', id), {
          campaignType: input.campaignType,
          title,
          messageTemplate,
          recipientCount: Math.max(0, Math.floor(Number(input.recipientCount || 0))),
          sentCount: Math.max(0, Math.floor(Number(input.sentCount || 0))),
          actorEmail,
          ownerUid,
          createdAtMs: Date.now(),
          createdAt: serverTimestamp(),
        });
        void writeAuditLog({
          action: 'create',
          section: 'customers',
          targetId: id,
          targetLabel: title,
          summary: `Sent "${title}" campaign (${input.sentCount}/${input.recipientCount} WhatsApp messages)`,
          changes: [],
        }).catch(() => {});
        return id;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `whatsappCampaigns/${id}`);
      }
    },
    [requireOwnerUid, writeAuditLog]
  );

  const saveTaxFilingSnapshot = useCallback(
    async (input: {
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
    }): Promise<string> => {
      const ownerUid = requireOwnerUid();
      const safeYear = Math.max(2020, Math.min(2050, Math.floor(Number(input.taxYear))));
      const safePeriod = sanitizeText(input.periodKey, 12).replace(/[^a-zA-Z0-9_-]/g, '') || 'annual';
      const filingId = `${safeYear}-${safePeriod}`;
      const actorEmail = (auth.currentUser?.email ?? 'owner').toLowerCase().slice(0, 160);
      const nowMs = Date.now();
      const round2 = (v: number) => Math.round((Number.isFinite(v) ? v : 0) * 100) / 100;

      try {
        await setDoc(doc(db, 'taxFilings', filingId), {
          taxYear: safeYear,
          periodKey: safePeriod,
          regime: input.regime,
          vatRegistered: Boolean(input.vatRegistered),
          grossTurnover: Math.max(0, round2(input.grossTurnover)),
          deductibleExpenses: Math.max(0, round2(input.deductibleExpenses)),
          taxableProfit: Math.max(0, round2(input.taxableProfit)),
          estimatedIncomeTax: Math.max(0, round2(input.estimatedIncomeTax)),
          estimatedVatPayable: round2(input.estimatedVatPayable),
          payeRemitted: Math.max(0, round2(input.payeRemitted)),
          enpfRemitted: Math.max(0, round2(input.enpfRemitted)),
          status: input.status,
          referenceNumber: sanitizeText(input.referenceNumber, 100),
          filedDate: sanitizeText(input.filedDate, 20),
          notes: sanitizeText(input.notes, 500),
          actorEmail,
          ownerUid,
          updatedAtMs: nowMs,
          updatedAt: serverTimestamp(),
        });
        void writeAuditLog({
          action: 'update',
          section: 'tax-compliance',
          targetId: filingId,
          targetLabel: `ERS Tax Return ${filingId}`,
          summary: `Saved ${filingId} ERS tax filing snapshot (${input.status.toUpperCase()})`,
          changes: [
            `Turnover: R${round2(input.grossTurnover).toFixed(2)}`,
            `Taxable Profit: R${round2(input.taxableProfit).toFixed(2)}`,
            `Est. Income Tax: R${round2(input.estimatedIncomeTax).toFixed(2)}`,
          ],
        }).catch(() => {});
        return filingId;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `taxFilings/${filingId}`);
      }
    },
    [requireOwnerUid, writeAuditLog]
  );

  const saveWatchdogReview = useCallback(
    async (input: {
      alertKey: string;
      title: string;
      status: WatchdogReviewStatus;
      note: string;
    }): Promise<void> => {
      const ownerUid = requireOwnerUid();
      const reviewId = `wd-${slugifyId(input.alertKey).slice(0, 90)}`;
      const actorEmail = (auth.currentUser?.email ?? 'owner').toLowerCase().slice(0, 160);
      const nowMs = Date.now();
      try {
        await setDoc(doc(db, 'watchdogReviews', reviewId), {
          alertKey: sanitizeText(input.alertKey, 128) || reviewId,
          title: sanitizeText(input.title, 160) || 'Flagged Item',
          status: input.status,
          note: sanitizeText(input.note, 400),
          actorEmail,
          ownerUid,
          reviewedAtMs: nowMs,
          updatedAt: serverTimestamp(),
        });
        void writeAuditLog({
          action: 'update',
          section: 'tax-compliance',
          targetId: reviewId,
          targetLabel: input.title,
          summary: `Marked anomaly check "${input.title}" as ${input.status}`,
          changes: input.note ? [input.note] : [],
        }).catch(() => {});
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `watchdogReviews/${reviewId}`);
      }
    },
    [requireOwnerUid, writeAuditLog]
  );

  const clearWatchdogReview = useCallback(
    async (reviewId: string): Promise<void> => {
      requireOwnerUid();
      try {
        await deleteDoc(doc(db, 'watchdogReviews', reviewId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `watchdogReviews/${reviewId}`);
      }
    },
    [requireOwnerUid]
  );

  const saveEmployee = useCallback(
    async (
      input: {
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
      },
      existingId?: string
    ): Promise<string> => {
      const ownerUid = requireOwnerUid();
      const fullName = sanitizeText(input.fullName, 120);
      if (!fullName) throw new Error('Employee full name is required.');
      const id =
        existingId ??
        `emp-${slugifyId(fullName).slice(0, 40)}-${Math.random().toString(36).slice(2, 6)}`;
      const existing = existingId ? employees.find((e) => e.id === existingId) : undefined;
      const baseSalary = Math.max(0, Math.round(Number(input.baseSalary || 0) * 100) / 100);
      const commissionRatePercent = Math.min(
        100,
        Math.max(0, Math.round(Number(input.commissionRatePercent || 0) * 100) / 100)
      );
      const cleanCovers: PayrollCoverItem[] = (input.covers ?? [])
        .slice(0, 12)
        .filter((c) => c.name.trim().length > 0)
        .map((c, idx) => ({
          id: sanitizeText(c.id || `cov-${idx}`, 60),
          name: sanitizeText(c.name, 80),
          employeeShare: Math.max(0, Math.round(Number(c.employeeShare || 0) * 100) / 100),
          employerShare: Math.max(0, Math.round(Number(c.employerShare || 0) * 100) / 100),
        }));
      const nowMs = Date.now();

      const cleanEmail = sanitizeText(input.email, 160).toLowerCase();

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'employees', id), {
          fullName,
          role: input.role,
          branchScope: input.branchScope,
          phone: sanitizeText(input.phone, 40),
          email: cleanEmail,
          idNumber: sanitizeText(input.idNumber ?? '', 40),
          baseSalary,
          commissionRatePercent,
          payeEnabled: Boolean(input.payeEnabled),
          enpfEnabled: Boolean(input.enpfEnabled),
          isSeniorCitizen: Boolean(input.isSeniorCitizen),
          covers: cleanCovers,
          payoutMethod: input.payoutMethod,
          bankName: sanitizeText(input.bankName ?? '', 100),
          payoutAccount: sanitizeText(input.payoutAccount, 140),
          active: Boolean(input.active),
          hiredDate: sanitizeText(input.hiredDate, 20) || new Date().toISOString().slice(0, 10),
          ownerUid,
          createdAtMs: existing?.createdAtMs ?? nowMs,
          updatedAtMs: nowMs,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        // Keep existing payrollRuns in sync with this employee's lowercase email for My Payslips access
        if (existingId && cleanEmail) {
          const linkedRuns = payrollRuns.filter(
            (r) =>
              r.employeeId === existingId &&
              (r.employeeEmail ?? '').trim().toLowerCase() !== cleanEmail
          );
          for (const run of linkedRuns.slice(0, 50)) {
            batch.update(doc(db, 'payrollRuns', run.id), {
              employeeEmail: cleanEmail,
              ownerUid,
              updatedAt: serverTimestamp(),
            });
          }
        }

        await batch.commit();
        void writeAuditLog({
          action: existingId ? 'update' : 'create',
          section: 'payroll',
          targetId: id,
          targetLabel: fullName,
          summary: `${existingId ? 'Updated' : 'Added'} staff member "${fullName}" (${input.role})`,
          changes: [`Base salary: R${baseSalary.toFixed(2)}`],
        }).catch(() => {});
        return id;
      } catch (error) {
        handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `employees/${id}`);
      }
    },
    [employees, payrollRuns, requireOwnerUid, writeAuditLog]
  );

  const deleteEmployee = useCallback(
    async (employeeId: string): Promise<void> => {
      requireOwnerUid();
      const existing = employees.find((e) => e.id === employeeId);
      try {
        await deleteDoc(doc(db, 'employees', employeeId));
        void writeAuditLog({
          action: 'delete',
          section: 'payroll',
          targetId: employeeId,
          targetLabel: existing?.fullName ?? employeeId,
          summary: `Removed staff profile "${existing?.fullName ?? employeeId}"`,
          changes: [],
        }).catch(() => {});
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `employees/${employeeId}`);
      }
    },
    [employees, requireOwnerUid, writeAuditLog]
  );

  const generateMonthlyPayrollDrafts = useCallback(
    async (payPeriod: string): Promise<number> => {
      const ownerUid = requireOwnerUid();
      const cleanPeriod = sanitizeText(payPeriod, 10) || new Date().toISOString().slice(0, 7);
      const actorEmail = (auth.currentUser?.email ?? 'admin').toLowerCase().slice(0, 160);
      const activeEmployees = employees.filter((e) => e.active);
      const existingEmpIds = new Set(
        payrollRuns.filter((r) => r.payPeriod === cleanPeriod).map((r) => r.employeeId)
      );
      const toCreate = activeEmployees.filter((e) => !existingEmpIds.has(e.id));
      if (toCreate.length === 0) return 0;

      const batch = writeBatch(db);
      const nowMs = Date.now();
      for (const emp of toCreate) {
        const id = `pay-${cleanPeriod.replace(/[^0-9]/g, '')}-${emp.id}`.slice(0, 120);
        const basePay = Math.max(0, emp.baseSalary);
        const calc = calculateEswatiniPayrollBreakdown({
          payPeriod: cleanPeriod,
          grossPay: basePay,
          payeEnabled: emp.payeEnabled !== false,
          enpfEnabled: emp.enpfEnabled !== false,
          isSeniorCitizen: Boolean(emp.isSeniorCitizen),
          covers: emp.covers ?? [],
          otherDeductions: 0,
        });
        batch.set(doc(db, 'payrollRuns', id), {
          payPeriod: cleanPeriod,
          employeeId: emp.id,
          employeeName: emp.fullName,
          employeeEmail: sanitizeText(emp.email ?? '', 160).toLowerCase(),
          employeeRole: emp.role,
          employeeIdNumber: sanitizeText(emp.idNumber ?? '', 40),
          branchScope: emp.branchScope,
          basePay,
          commissionBonus: 0,
          overtimeAllowance: 0,
          payeAmount: calc.payeAmount,
          enpfEmployee: calc.enpfEmployee,
          enpfEmployer: calc.enpfEmployer,
          covers: emp.covers ?? [],
          coverEmployeeTotal: calc.coverEmployeeTotal,
          coverEmployerTotal: calc.coverEmployerTotal,
          otherDeductions: 0,
          payeAuto: emp.payeEnabled !== false,
          enpfAuto: emp.enpfEnabled !== false,
          deductions: calc.totalDeductions,
          netPay: calc.netPay,
          paymentMethod: emp.payoutMethod,
          payoutAccount: sanitizeText(emp.payoutAccount ?? '', 140),
          paymentReference: '',
          status: 'draft',
          paidDate: '',
          notes: '',
          loggedAsExpense: false,
          actorEmail,
          ownerUid,
          createdAtMs: nowMs,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
        void writeAuditLog({
          action: 'create',
          section: 'payroll',
          targetId: cleanPeriod,
          targetLabel: `Payroll ${cleanPeriod}`,
          summary: `Generated ${toCreate.length} payroll draft(s) for ${cleanPeriod} (PAYE & ENPF calculated)`,
          changes: toCreate.map((e) => `${e.fullName}: Base R${e.baseSalary.toFixed(2)}`),
        }).catch(() => {});
        return toCreate.length;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'payrollRuns');
      }
    },
    [employees, payrollRuns, requireOwnerUid, writeAuditLog]
  );

  const savePayrollRun = useCallback(
    async (
      input: {
        payPeriod: string;
        employeeId: string;
        employeeName: string;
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
        otherDeductions: number;
        payeAuto: boolean;
        enpfAuto: boolean;
        deductions: number;
        paymentMethod: EmployeePayoutMethod;
        payoutAccount?: string;
        paymentReference?: string;
        status: PayrollStatus;
        paidDate: string;
        notes: string;
      },
      existingId?: string
    ): Promise<string> => {
      const ownerUid = requireOwnerUid();
      const basePay = Math.max(0, Math.round(Number(input.basePay || 0) * 100) / 100);
      const commissionBonus = Math.max(0, Math.round(Number(input.commissionBonus || 0) * 100) / 100);
      const overtimeAllowance = Math.max(0, Math.round(Number(input.overtimeAllowance || 0) * 100) / 100);
      const cleanCovers: PayrollCoverItem[] = (input.covers ?? [])
        .slice(0, 12)
        .filter((c) => c.name.trim().length > 0)
        .map((c, idx) => ({
          id: sanitizeText(c.id || `cov-${idx}`, 60),
          name: sanitizeText(c.name, 80),
          employeeShare: Math.max(0, Math.round(Number(c.employeeShare || 0) * 100) / 100),
          employerShare: Math.max(0, Math.round(Number(c.employerShare || 0) * 100) / 100),
        }));
      const payeAmount = Math.max(0, Math.round(Number(input.payeAmount || 0) * 100) / 100);
      const enpfEmployee = Math.max(0, Math.round(Number(input.enpfEmployee || 0) * 100) / 100);
      const enpfEmployer = Math.max(0, Math.round(Number(input.enpfEmployer || 0) * 100) / 100);
      const coverEmployeeTotal = Math.round(
        cleanCovers.reduce((acc, c) => acc + c.employeeShare, 0) * 100
      ) / 100;
      const coverEmployerTotal = Math.round(
        cleanCovers.reduce((acc, c) => acc + c.employerShare, 0) * 100
      ) / 100;
      const otherDeductions = Math.max(0, Math.round(Number(input.otherDeductions || 0) * 100) / 100);
      const deductions = Math.max(
        0,
        Math.round((payeAmount + enpfEmployee + coverEmployeeTotal + otherDeductions) * 100) / 100
      );
      const netPay = Math.max(
        0,
        Math.round((basePay + commissionBonus + overtimeAllowance - deductions) * 100) / 100
      );
      const id =
        existingId ?? `pay-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const existing = existingId ? payrollRuns.find((r) => r.id === existingId) : undefined;
      const linkedEmp = employees.find((e) => e.id === input.employeeId);
      const resolvedEmployeeEmail = sanitizeText(
        linkedEmp?.email || existing?.employeeEmail || '',
        160
      ).toLowerCase();
      const actorEmail = (auth.currentUser?.email ?? 'admin').toLowerCase().slice(0, 160);

      try {
        await setDoc(doc(db, 'payrollRuns', id), {
          payPeriod: sanitizeText(input.payPeriod, 10) || new Date().toISOString().slice(0, 7),
          employeeId: sanitizeText(input.employeeId, 128),
          employeeName: sanitizeText(input.employeeName, 120),
          employeeEmail: resolvedEmployeeEmail,
          employeeRole: input.employeeRole,
          employeeIdNumber: sanitizeText(input.employeeIdNumber ?? existing?.employeeIdNumber ?? '', 40),
          branchScope: input.branchScope,
          basePay,
          commissionBonus,
          overtimeAllowance,
          payeAmount,
          enpfEmployee,
          enpfEmployer,
          covers: cleanCovers,
          coverEmployeeTotal,
          coverEmployerTotal,
          otherDeductions,
          payeAuto: Boolean(input.payeAuto),
          enpfAuto: Boolean(input.enpfAuto),
          deductions,
          netPay,
          paymentMethod: input.paymentMethod,
          payoutAccount: sanitizeText(input.payoutAccount ?? existing?.payoutAccount ?? '', 140),
          paymentReference: sanitizeText(input.paymentReference ?? existing?.paymentReference ?? '', 120),
          ...(existing?.popFileName
            ? {
                popFileName: existing.popFileName,
                popFileType: existing.popFileType ?? '',
                popFileSize: existing.popFileSize ?? 0,
                popUploadedAtMs: existing.popUploadedAtMs ?? 0,
              }
            : {}),
          status: input.status,
          paidDate: sanitizeText(input.paidDate, 20),
          notes: sanitizeText(input.notes, 300),
          loggedAsExpense: existing?.loggedAsExpense ?? false,
          actorEmail,
          ownerUid,
          createdAtMs: existing?.createdAtMs ?? Date.now(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return id;
      } catch (error) {
        handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `payrollRuns/${id}`);
      }
    },
    [employees, payrollRuns, requireOwnerUid]
  );

  const markPayrollPaid = useCallback(
    async (
      payrollId: string,
      logAsExpense: boolean,
      paymentReference?: string
    ): Promise<void> => {
      const ownerUid = requireOwnerUid();
      const entry = payrollRuns.find((r) => r.id === payrollId);
      if (!entry) throw new Error('Payroll entry not found.');
      const todayIso = new Date().toISOString().slice(0, 10);
      const actorEmail = (auth.currentUser?.email ?? 'admin').toLowerCase().slice(0, 160);
      const shouldLogExpense = logAsExpense && !entry.loggedAsExpense && entry.netPay > 0;
      const finalPaymentRef = sanitizeText(
        paymentReference ??
          entry.paymentReference ??
          `POP-${entry.payPeriod.replace(/[^0-9]/g, '')}-${payrollId.slice(-5).toUpperCase()}`,
        120
      );

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'payrollRuns', payrollId), {
          payPeriod: entry.payPeriod,
          employeeId: entry.employeeId,
          employeeName: entry.employeeName,
          employeeEmail: sanitizeText(
            entry.employeeEmail ||
              employees.find((e) => e.id === entry.employeeId)?.email ||
              '',
            160
          ).toLowerCase(),
          employeeRole: entry.employeeRole,
          employeeIdNumber: entry.employeeIdNumber ?? '',
          branchScope: entry.branchScope,
          basePay: entry.basePay,
          commissionBonus: entry.commissionBonus,
          overtimeAllowance: entry.overtimeAllowance,
          payeAmount: entry.payeAmount ?? 0,
          enpfEmployee: entry.enpfEmployee ?? 0,
          enpfEmployer: entry.enpfEmployer ?? 0,
          covers: entry.covers ?? [],
          coverEmployeeTotal: entry.coverEmployeeTotal ?? 0,
          coverEmployerTotal: entry.coverEmployerTotal ?? 0,
          otherDeductions: entry.otherDeductions ?? 0,
          payeAuto: entry.payeAuto ?? true,
          enpfAuto: entry.enpfAuto ?? true,
          deductions: entry.deductions,
          netPay: entry.netPay,
          paymentMethod: entry.paymentMethod,
          payoutAccount: entry.payoutAccount ?? '',
          paymentReference: finalPaymentRef,
          ...(entry.popFileName
            ? {
                popFileName: entry.popFileName,
                popFileType: entry.popFileType ?? '',
                popFileSize: entry.popFileSize ?? 0,
                popUploadedAtMs: entry.popUploadedAtMs ?? 0,
              }
            : {}),
          status: 'paid',
          paidDate: entry.paidDate || todayIso,
          notes: entry.notes,
          loggedAsExpense: entry.loggedAsExpense || shouldLogExpense,
          actorEmail,
          ownerUid,
          createdAtMs: entry.createdAtMs,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (shouldLogExpense) {
          const expId = `exp-pay-${payrollId}`.slice(0, 128);
          batch.set(doc(db, 'businessExpenses', expId), {
            title: `Payroll (${entry.payPeriod}) — ${entry.employeeName}`,
            category: 'Salaries & Payroll',
            amount: entry.netPay,
            branchScope: entry.branchScope,
            paymentMethod: entry.paymentMethod,
            vendor: entry.employeeName,
            reference: finalPaymentRef,
            expenseDate: entry.paidDate || todayIso,
            notes: `Role: ${entry.employeeRole}${entry.notes ? ` · ${entry.notes}` : ''}`.slice(0, 400),
            payrollRunId: payrollId,
            actorEmail,
            ownerUid,
            createdAtMs: Date.now(),
            createdAt: serverTimestamp(),
          });
        }

        await batch.commit();
        void writeAuditLog({
          action: 'update',
          section: 'payroll',
          targetId: payrollId,
          targetLabel: `${entry.employeeName} (${entry.payPeriod})`,
          summary: `Marked payroll paid for ${entry.employeeName} (R${entry.netPay.toFixed(2)})${shouldLogExpense ? ' and logged as Salaries & Payroll expense' : ''}`,
          changes: [
            `Net pay: R${entry.netPay.toFixed(2)}`,
            `Method: ${entry.paymentMethod.toUpperCase()}`,
            `Ref: ${finalPaymentRef}`,
          ],
        }).catch(() => {});
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `payrollRuns/${payrollId}`);
      }
    },
    [employees, payrollRuns, requireOwnerUid, writeAuditLog]
  );

  const uploadPayrollPop = useCallback(
    async (
      payrollId: string,
      file: {
        fileName: string;
        mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
        sizeBytes: number;
        dataUrl: string;
      }
    ): Promise<void> => {
      const ownerUid = requireOwnerUid();
      const entry = payrollRuns.find((r) => r.id === payrollId);
      const cleanName = sanitizeText(file.fileName, 180) || 'proof-of-payment';
      const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
      if (!allowedMimes.includes(file.mimeType)) {
        throw new Error('Only JPG, PNG, WebP images or PDF files are supported for POP uploads.');
      }
      if (!file.dataUrl || file.dataUrl.length > 940000 || file.sizeBytes <= 0 || file.sizeBytes > 700000) {
        throw new Error('POP file is too large. Please upload an image or a PDF under 650 KB.');
      }
      const actorEmail = (auth.currentUser?.email ?? 'admin').toLowerCase().slice(0, 160);
      const uploadedAtMs = Date.now();

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'payrollRuns', payrollId, 'popFiles', 'pop'), {
          payrollId,
          fileName: cleanName,
          mimeType: file.mimeType,
          sizeBytes: Math.round(file.sizeBytes),
          dataUrl: file.dataUrl,
          actorEmail,
          ownerUid,
          uploadedAtMs,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'payrollRuns', payrollId), {
          popFileName: cleanName,
          popFileType: file.mimeType,
          popFileSize: Math.round(file.sizeBytes),
          popUploadedAtMs: uploadedAtMs,
          actorEmail,
          ownerUid,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();

        payrollPopCacheRef.current.set(payrollId, {
          payrollId,
          fileName: cleanName,
          mimeType: file.mimeType,
          sizeBytes: Math.round(file.sizeBytes),
          dataUrl: file.dataUrl,
          actorEmail,
          uploadedAtMs,
        });

        void writeAuditLog({
          action: 'update',
          section: 'payroll',
          targetId: payrollId,
          targetLabel: entry ? `${entry.employeeName} (${entry.payPeriod})` : payrollId,
          summary: `Uploaded Proof of Payment (${cleanName}) for ${entry?.employeeName ?? payrollId}.`,
          changes: [`POP attachment: ${cleanName} (${Math.max(1, Math.round(file.sizeBytes / 1024))} KB)`],
        }).catch(() => {});
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `payrollRuns/${payrollId}/popFiles/pop`);
      }
    },
    [payrollRuns, requireOwnerUid, writeAuditLog]
  );

  const getPayrollPopFile = useCallback(
    async (payrollId: string): Promise<PayrollPopFile | null> => {
      requireOwnerUid();
      const cached = payrollPopCacheRef.current.get(payrollId);
      if (cached) return cached;
      try {
        const snap = await getDoc(doc(db, 'payrollRuns', payrollId, 'popFiles', 'pop'));
        if (!snap.exists()) return null;
        const d = snap.data();
        const rawMime = String(d.mimeType ?? '');
        const mimeType: PayrollPopFile['mimeType'] =
          rawMime === 'image/png' || rawMime === 'image/webp' || rawMime === 'application/pdf'
            ? rawMime
            : 'image/jpeg';
        const result: PayrollPopFile = {
          payrollId,
          fileName: String(d.fileName ?? 'proof-of-payment'),
          mimeType,
          sizeBytes: Number(d.sizeBytes ?? 0),
          dataUrl: String(d.dataUrl ?? ''),
          actorEmail: String(d.actorEmail ?? ''),
          uploadedAtMs: Number(d.uploadedAtMs ?? Date.now()),
        };
        payrollPopCacheRef.current.set(payrollId, result);
        return result;
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `payrollRuns/${payrollId}/popFiles/pop`);
      }
    },
    [requireOwnerUid]
  );

  const deletePayrollPop = useCallback(
    async (payrollId: string): Promise<void> => {
      const ownerUid = requireOwnerUid();
      const entry = payrollRuns.find((r) => r.id === payrollId);
      const actorEmail = (auth.currentUser?.email ?? 'admin').toLowerCase().slice(0, 160);
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'payrollRuns', payrollId, 'popFiles', 'pop'));
        batch.update(doc(db, 'payrollRuns', payrollId), {
          popFileName: '',
          popFileType: '',
          popFileSize: 0,
          popUploadedAtMs: 0,
          actorEmail,
          ownerUid,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        payrollPopCacheRef.current.delete(payrollId);

        void writeAuditLog({
          action: 'update',
          section: 'payroll',
          targetId: payrollId,
          targetLabel: entry ? `${entry.employeeName} (${entry.payPeriod})` : payrollId,
          summary: `Removed uploaded Proof of Payment attachment for ${entry?.employeeName ?? payrollId}.`,
          changes: ['Removed uploaded POP file'],
        }).catch(() => {});
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `payrollRuns/${payrollId}/popFiles/pop`);
      }
    },
    [payrollRuns, requireOwnerUid, writeAuditLog]
  );

  const deletePayrollRun = useCallback(
    async (payrollId: string): Promise<void> => {
      requireOwnerUid();
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'payrollRuns', payrollId, 'popFiles', 'pop'));
        batch.delete(doc(db, 'payrollRuns', payrollId));
        await batch.commit();
        payrollPopCacheRef.current.delete(payrollId);
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `payrollRuns/${payrollId}`);
      }
    },
    [requireOwnerUid]
  );

  const recordStockPurchase = useCallback(
    async (input: {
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
      addToBranchStock: boolean;
      logAsExpense: boolean;
    }): Promise<string> => {
      const ownerUid = requireOwnerUid();
      const supplierName = sanitizeText(input.supplierName, 120);
      const perfumeName = sanitizeText(input.perfumeName, 160);
      if (!supplierName || !perfumeName) {
        throw new Error('Supplier name and perfume/stock item name are required.');
      }
      const quantity = Math.max(0, Math.round(Number(input.quantity || 0)));
      const totalCost = Math.max(0, Math.round(Number(input.totalCost || 0) * 100) / 100);
      const purchaseDate = sanitizeText(input.purchaseDate, 20) || new Date().toISOString().slice(0, 10);
      const purchaseId = `stk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const actorEmail = (auth.currentUser?.email ?? 'admin').toLowerCase().slice(0, 160);
      const itemKind = input.itemKind === 'supply' ? 'supply' : 'perfume';

      try {
        await setDoc(doc(db, 'stockPurchases', purchaseId), {
          supplierName,
          perfumeId: sanitizeText(input.perfumeId, 128),
          ...(input.supplyItemId ? { supplyItemId: sanitizeText(input.supplyItemId, 128) } : {}),
          perfumeName,
          itemKind,
          ...(input.sizeLabel ? { sizeLabel: sanitizeText(input.sizeLabel, 32) } : {}),
          branchId: input.branchId,
          quantity,
          totalCost,
          purchaseDate,
          reference: sanitizeText(input.reference, 100),
          notes: sanitizeText(input.notes, 300),
          addedToBranchStock: Boolean(
            input.addToBranchStock && (input.perfumeId || input.supplyItemId) && quantity > 0
          ),
          loggedAsExpense: Boolean(input.logAsExpense && totalCost > 0),
          actorEmail,
          ownerUid,
          createdAtMs: Date.now(),
          createdAt: serverTimestamp(),
        });

        if (input.addToBranchStock && input.perfumeId && quantity > 0 && itemKind === 'perfume') {
          await applyStockDeltaLocallyAndRemote(
            input.branchId,
            [
              {
                productId: input.perfumeId,
                productName: perfumeName,
                size: input.sizeLabel || '100ml',
                quantity,
                unitPrice: 0,
                lineTotal: 0,
              },
            ],
            1
          );
          scheduleDebouncedSnapshotPublish(1500);
        }

        if (input.addToBranchStock && input.supplyItemId && quantity > 0 && itemKind === 'supply') {
          const targetSupply = supplyItems.find((s) => s.id === input.supplyItemId);
          if (targetSupply) {
            const nextStock: BranchStockMap = {
              manzini: Math.max(0, Number(targetSupply.branchStock?.manzini ?? 0)),
              mbabane: Math.max(0, Number(targetSupply.branchStock?.mbabane ?? 0)),
            };
            nextStock[input.branchId] = Math.max(0, (nextStock[input.branchId] ?? 0) + quantity);
            await setDoc(
              doc(db, 'supplyItems', targetSupply.id),
              { branchStock: nextStock, updatedAtMs: Date.now(), updatedAt: serverTimestamp() },
              { merge: true }
            );
          }
        }

        if (input.logAsExpense && totalCost > 0) {
          const expId = `exp-stk-${purchaseId}`.slice(0, 128);
          await setDoc(doc(db, 'businessExpenses', expId), {
            title: `Stock Purchase — ${perfumeName} (${quantity} units)`,
            category: itemKind === 'supply' ? 'Packaging & Bottles' : 'Stock Restock',
            amount: totalCost,
            branchScope: input.branchId,
            paymentMethod: 'eft',
            vendor: supplierName,
            reference: sanitizeText(input.reference, 100) || purchaseId,
            expenseDate: purchaseDate,
            notes: sanitizeText(input.notes, 400),
            stockPurchaseId: purchaseId,
            actorEmail,
            ownerUid,
            createdAtMs: Date.now(),
            createdAt: serverTimestamp(),
          });
        }

        void writeAuditLog({
          action: 'create',
          section: 'stock-purchase',
          targetId: purchaseId,
          targetLabel: `${perfumeName} (+${quantity})`,
          summary: `Recorded stock purchase from ${supplierName}: ${quantity} units of "${perfumeName}" for R${totalCost.toFixed(2)} (${input.branchId})`,
          changes: [`Supplier: ${supplierName}`, `Branch: ${input.branchId}`, `Total cost: R${totalCost.toFixed(2)}`],
        }).catch(() => {});

        return purchaseId;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `stockPurchases/${purchaseId}`);
      }
    },
    [applyStockDeltaLocallyAndRemote, requireOwnerUid, scheduleDebouncedSnapshotPublish, supplyItems, writeAuditLog]
  );

  const deleteStockPurchase = useCallback(
    async (purchaseId: string): Promise<void> => {
      requireOwnerUid();
      try {
        await deleteDoc(doc(db, 'stockPurchases', purchaseId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `stockPurchases/${purchaseId}`);
      }
    },
    [requireOwnerUid]
  );

  const saveSupplyItem = useCallback(
    async (
      input: {
        name: string;
        itemType: SupplyItemType;
        sizeLabel: string;
        unitCost: number;
        lowStockThreshold: number;
        branchStock: BranchStockMap;
        notes: string;
      },
      existingId?: string
    ): Promise<string> => {
      const ownerUid = requireOwnerUid();
      const name = sanitizeText(input.name, 140);
      if (!name) throw new Error('Bottle or supply name is required.');
      const id =
        existingId ??
        `sup-${slugifyId(`${name}-${input.sizeLabel}`).slice(0, 44)}-${Math.random().toString(36).slice(2, 6)}`;
      const existing = existingId ? supplyItems.find((s) => s.id === existingId) : undefined;
      const nowMs = Date.now();
      const cleanStock: BranchStockMap = {
        manzini: Math.max(0, Math.floor(Number(input.branchStock?.manzini ?? 0) || 0)),
        mbabane: Math.max(0, Math.floor(Number(input.branchStock?.mbabane ?? 0) || 0)),
      };

      try {
        await setDoc(doc(db, 'supplyItems', id), {
          name,
          itemType: input.itemType,
          sizeLabel: sanitizeText(input.sizeLabel || 'Universal', 32) || 'Universal',
          unitCost: Math.max(0, Math.round(Number(input.unitCost || 0) * 100) / 100),
          lowStockThreshold: Math.max(0, Math.floor(Number(input.lowStockThreshold || 20))),
          branchStock: cleanStock,
          notes: sanitizeText(input.notes, 300),
          ownerUid,
          createdAtMs: existing?.createdAtMs ?? nowMs,
          updatedAtMs: nowMs,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return id;
      } catch (error) {
        handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `supplyItems/${id}`);
      }
    },
    [requireOwnerUid, supplyItems]
  );

  const adjustSupplyItemStock = useCallback(
    async (
      itemId: string,
      branchId: BranchId,
      quantityOrDelta: number,
      mode: 'set' | 'delta' = 'delta'
    ): Promise<void> => {
      requireOwnerUid();
      const target = supplyItems.find((s) => s.id === itemId);
      if (!target) throw new Error('Supply item not found.');
      const currentVal = Number(target.branchStock?.[branchId] ?? 0);
      const nextVal =
        mode === 'set'
          ? Math.max(0, Math.floor(Number(quantityOrDelta) || 0))
          : Math.max(0, Math.floor(currentVal + (Number(quantityOrDelta) || 0)));
      const nextStock: BranchStockMap = {
        manzini: Math.max(0, Number(target.branchStock?.manzini ?? 0)),
        mbabane: Math.max(0, Number(target.branchStock?.mbabane ?? 0)),
        [branchId]: nextVal,
      };
      try {
        await setDoc(
          doc(db, 'supplyItems', itemId),
          { branchStock: nextStock, updatedAtMs: Date.now(), updatedAt: serverTimestamp() },
          { merge: true }
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `supplyItems/${itemId}`);
      }
    },
    [requireOwnerUid, supplyItems]
  );

  const deleteSupplyItem = useCallback(
    async (itemId: string): Promise<void> => {
      requireOwnerUid();
      try {
        await deleteDoc(doc(db, 'supplyItems', itemId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `supplyItems/${itemId}`);
      }
    },
    [requireOwnerUid]
  );

  const initializeStandardSupplyBottles = useCallback(async (): Promise<number> => {
    const ownerUid = requireOwnerUid();
    const existingKeys = new Set(
      supplyItems.map((s) => `${s.sizeLabel.toLowerCase()}::${s.itemType}`)
    );
    const starterTemplates: Array<{
      id: string;
      name: string;
      itemType: SupplyItemType;
      sizeLabel: string;
      unitCost: number;
      lowStockThreshold: number;
      notes: string;
    }> = [
      {
        id: 'sup-5ml-atomiser',
        name: '5ml Travel Atomiser Bottle',
        itemType: 'atomiser',
        sizeLabel: '5ml',
        unitCost: 8,
        lowStockThreshold: 30,
        notes: 'Used for 5ml discovery decants & Weekly Special packs',
      },
      {
        id: 'sup-10ml-atomiser',
        name: '10ml Pocket Spray Atomiser',
        itemType: 'atomiser',
        sizeLabel: '10ml',
        unitCost: 12,
        lowStockThreshold: 25,
        notes: 'Standard 10ml travel spray bottle',
      },
      {
        id: 'sup-22ml-atomiser',
        name: '22ml Luxury Glass Atomiser',
        itemType: 'bottle',
        sizeLabel: '22ml',
        unitCost: 22,
        lowStockThreshold: 20,
        notes: 'Signature 22ml travel bottle',
      },
      {
        id: 'sup-100ml-bottle',
        name: '100ml Refill Spray Bottle',
        itemType: 'bottle',
        sizeLabel: '100ml',
        unitCost: 45,
        lowStockThreshold: 12,
        notes: 'Full-size 100ml glass perfume bottle with crimp/screw pump',
      },
      {
        id: 'sup-gift-boxes',
        name: 'AuraHut Presentation Gift Boxes',
        itemType: 'box',
        sizeLabel: 'Universal',
        unitCost: 18,
        lowStockThreshold: 15,
        notes: 'Store gift bags & hamper boxes',
      },
    ];

    const toCreate = starterTemplates.filter(
      (t) => !existingKeys.has(`${t.sizeLabel.toLowerCase()}::${t.itemType}`)
    );
    if (toCreate.length === 0) return 0;

    const batch = writeBatch(db);
    const nowMs = Date.now();
    for (const tpl of toCreate) {
      batch.set(doc(db, 'supplyItems', tpl.id), {
        name: tpl.name,
        itemType: tpl.itemType,
        sizeLabel: tpl.sizeLabel,
        unitCost: tpl.unitCost,
        lowStockThreshold: tpl.lowStockThreshold,
        branchStock: { manzini: 0, mbabane: 0 },
        notes: tpl.notes,
        ownerUid,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
      return toCreate.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'supplyItems');
    }
  }, [requireOwnerUid, supplyItems]);

  const transferStockBetweenBranches = useCallback(
    async (input: {
      fromBranch: BranchId;
      toBranch: BranchId;
      transferDate: string;
      reference: string;
      driverOrNote: string;
      items: StockTransferItem[];
    }): Promise<string> => {
      const ownerUid = requireOwnerUid();
      if (input.fromBranch === input.toBranch) {
        throw new Error('Source and destination shops must be different.');
      }
      const validItems = (input.items ?? [])
        .filter((i) => i.itemId && i.itemName.trim() && i.quantity > 0)
        .slice(0, 100);
      if (validItems.length === 0) {
        throw new Error('Select at least one perfume or empty bottle to transfer.');
      }

      const transferId = `trf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const transferDate = sanitizeText(input.transferDate, 20) || new Date().toISOString().slice(0, 10);
      const actorEmail = (auth.currentUser?.email ?? 'admin').toLowerCase().slice(0, 160);
      const cleanItems: StockTransferItem[] = validItems.map((i) => ({
        itemKind: i.itemKind === 'supply' ? 'supply' : 'perfume',
        itemId: sanitizeText(i.itemId, 128),
        itemName: sanitizeText(i.itemName, 140),
        sizeLabel: i.sizeLabel ? sanitizeText(i.sizeLabel, 32) : undefined,
        quantity: Math.max(1, Math.floor(Number(i.quantity) || 1)),
      }));
      const totalUnits = cleanItems.reduce((acc, i) => acc + i.quantity, 0);

      const batch = writeBatch(db);
      const nowMs = Date.now();
      let updatedPerfumes = [...livePerfumesRef.current];

      for (const line of cleanItems) {
        if (line.itemKind === 'perfume') {
          const target = updatedPerfumes.find((p) => p.id === line.itemId);
          if (!target) continue;
          const prevFrom = Math.max(0, Number(target.branchStock?.[input.fromBranch] ?? 0));
          const prevTo = Math.max(0, Number(target.branchStock?.[input.toBranch] ?? 0));
          const nextStock: BranchStockMap = {
            ...(target.branchStock ?? {}),
            [input.fromBranch]: Math.max(0, prevFrom - line.quantity),
            [input.toBranch]: prevTo + line.quantity,
          };
          const nextBranches = Array.from(
            new Set([
              ...(target.availableBranches ?? []),
              ...(nextStock[input.toBranch]! > 0 ? [input.toBranch] : []),
            ])
          );
          batch.set(
            doc(db, 'perfumes', target.id),
            {
              branchStock: nextStock,
              availableBranches: normalizeBranches(nextBranches),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
          updatedPerfumes = updatedPerfumes.map((p) =>
            p.id === target.id
              ? { ...p, branchStock: nextStock, availableBranches: normalizeBranches(nextBranches) }
              : p
          );
        } else {
          const targetSup = supplyItems.find((s) => s.id === line.itemId);
          if (!targetSup) continue;
          const prevFrom = Math.max(0, Number(targetSup.branchStock?.[input.fromBranch] ?? 0));
          const prevTo = Math.max(0, Number(targetSup.branchStock?.[input.toBranch] ?? 0));
          const nextStock: BranchStockMap = {
            ...(targetSup.branchStock ?? {}),
            [input.fromBranch]: Math.max(0, prevFrom - line.quantity),
            [input.toBranch]: prevTo + line.quantity,
          };
          batch.set(
            doc(db, 'supplyItems', targetSup.id),
            {
              branchStock: nextStock,
              updatedAtMs: nowMs,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        }
      }

      batch.set(doc(db, 'stockTransfers', transferId), {
        fromBranch: input.fromBranch,
        toBranch: input.toBranch,
        transferDate,
        reference: sanitizeText(input.reference, 100) || `TRF-${transferId.slice(-5).toUpperCase()}`,
        driverOrNote: sanitizeText(input.driverOrNote, 300),
        items: cleanItems,
        totalUnits,
        actorEmail,
        ownerUid,
        createdAtMs: nowMs,
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        livePerfumesRef.current = updatedPerfumes;
        setLivePerfumes(updatedPerfumes);
        schedulePerfumesCacheWrite(updatedPerfumes, true);
        scheduleDebouncedSnapshotPublish(1500);

        void writeAuditLog({
          action: 'update',
          section: 'stock-purchase',
          targetId: transferId,
          targetLabel: `${input.fromBranch} → ${input.toBranch} (${totalUnits} units)`,
          summary: `Divided/transferred ${totalUnits} units from ${input.fromBranch} to ${input.toBranch}`,
          changes: cleanItems.slice(0, 6).map((i) => `${i.itemName} × ${i.quantity}`),
        }).catch(() => {});

        return transferId;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `stockTransfers/${transferId}`);
      }
    },
    [requireOwnerUid, scheduleDebouncedSnapshotPublish, supplyItems, writeAuditLog]
  );

  const deleteStockTransfer = useCallback(
    async (transferId: string): Promise<void> => {
      requireOwnerUid();
      try {
        await deleteDoc(doc(db, 'stockTransfers', transferId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `stockTransfers/${transferId}`);
      }
    },
    [requireOwnerUid]
  );

  const recordBatchStockReceiving = useCallback(
    async (input: {
      supplierName: string;
      purchaseDate: string;
      reference: string;
      notes: string;
      logAsExpense: boolean;
      items: Array<{
        itemKind: 'perfume' | 'supply';
        actionMode: 'match-existing' | 'create-new' | 'custom-only';
        matchedId?: string;
        itemName: string;
        brandHint?: string;
        sizeLabel: string;
        supplyType?: SupplyItemType;
        newRetailPrice?: number;
        manziniQty: number;
        mbabaneQty: number;
        unitCost: number;
        lineTotal: number;
      }>;
    }): Promise<{
      purchaseCount: number;
      transferCreated: boolean;
      createdPerfumes: number;
      createdSupplies: number;
    }> => {
      const ownerUid = requireOwnerUid();
      const supplierName = sanitizeText(input.supplierName, 120) || 'Wholesale Supplier';
      const purchaseDate = sanitizeText(input.purchaseDate, 20) || new Date().toISOString().slice(0, 10);
      const baseRef = sanitizeText(input.reference, 100);
      const baseNotes = sanitizeText(input.notes, 300);
      const actorEmail = (auth.currentUser?.email ?? 'admin').toLowerCase().slice(0, 160);
      const nowMs = Date.now();

      const activeItems = (input.items ?? []).filter(
        (row) => row.itemName.trim().length > 0 && row.manziniQty + row.mbabaneQty > 0
      );
      if (activeItems.length === 0) {
        throw new Error('Add at least one received item with a quantity above 0.');
      }

      const batch = writeBatch(db);
      let updatedPerfumes = [...livePerfumesRef.current];
      const createdPerfumeRecords: FragranceProduct[] = [];
      let purchaseCount = 0;
      let createdPerfumes = 0;
      let createdSupplies = 0;
      let grandExpenseTotal = 0;
      let hasPerfumeLines = false;
      const transferItemsForMbabane: StockTransferItem[] = [];

      // Track cumulative deltas if the same perfume/supply appears on multiple rows
      const perfumeStockAccum = new Map<string, BranchStockMap>();
      const supplyStockAccum = new Map<string, BranchStockMap>();

      const getCurrentPerfumeStock = (perfId: string): BranchStockMap => {
        if (perfumeStockAccum.has(perfId)) return perfumeStockAccum.get(perfId)!;
        const p = updatedPerfumes.find((x) => x.id === perfId);
        const s: BranchStockMap = {
          manzini: Math.max(0, Number(p?.branchStock?.manzini ?? 0)),
          mbabane: Math.max(0, Number(p?.branchStock?.mbabane ?? 0)),
        };
        perfumeStockAccum.set(perfId, s);
        return s;
      };

      const getCurrentSupplyStock = (supId: string): BranchStockMap => {
        if (supplyStockAccum.has(supId)) return supplyStockAccum.get(supId)!;
        const sObj = supplyItems.find((x) => x.id === supId);
        const s: BranchStockMap = {
          manzini: Math.max(0, Number(sObj?.branchStock?.manzini ?? 0)),
          mbabane: Math.max(0, Number(sObj?.branchStock?.mbabane ?? 0)),
        };
        supplyStockAccum.set(supId, s);
        return s;
      };

      for (let idx = 0; idx < activeItems.length; idx += 1) {
        const row = activeItems[idx];
        const cleanName = sanitizeText(row.itemName, 140);
        const cleanBrand = sanitizeText(row.brandHint || 'Arabian Collection', 100) || 'Arabian Collection';
        const cleanSize = sanitizeText(row.sizeLabel || (row.itemKind === 'supply' ? '10ml' : '100ml'), 32);
        const mQty = Math.max(0, Math.floor(Number(row.manziniQty) || 0));
        const bQty = Math.max(0, Math.floor(Number(row.mbabaneQty) || 0));
        const totalQty = mQty + bQty;
        if (totalQty <= 0) continue;

        const safeLineTotal = Math.max(
          0,
          Math.round((Number(row.lineTotal) > 0 ? Number(row.lineTotal) : row.unitCost * totalQty) * 100) / 100
        );
        grandExpenseTotal += safeLineTotal;

        let targetPerfumeId = '';
        let targetSupplyId = '';

        if (row.itemKind === 'perfume') {
          hasPerfumeLines = true;
          if (row.actionMode === 'match-existing' && row.matchedId) {
            targetPerfumeId = row.matchedId;
            const st = getCurrentPerfumeStock(targetPerfumeId);
            st.manzini = (st.manzini ?? 0) + mQty;
            st.mbabane = (st.mbabane ?? 0) + bQty;
          } else if (row.actionMode === 'create-new') {
            const newId = `${slugifyId(`${cleanName}-${cleanSize}`)}-${Math.random().toString(36).slice(2, 5)}`;
            targetPerfumeId = newId;
            const fullBottlePrice = Math.max(
              50,
              Math.round(Number(row.newRetailPrice) || Math.max(150, (Number(row.unitCost) || 120) * 1.8))
            );
            const activeBranches: BranchId[] = [];
            if (mQty > 0) activeBranches.push('manzini');
            if (bQty > 0) activeBranches.push('mbabane');
            if (activeBranches.length === 0) activeBranches.push('manzini');

            const fullBottleSize =
              cleanSize.toLowerCase() === '50ml' ? ('50ml' as const) : ('100ml' as const);
            const sizes = applyAutoDecantsByHighestSize(
              [
                {
                  size: fullBottleSize,
                  price: fullBottlePrice,
                  available: true,
                },
              ],
              { overwriteExisting: true }
            ).sizes;
            const newPerf: FragranceProduct = {
              id: newId,
              slug: newId,
              isSampleListing: false,
              name: cleanName,
              brand: cleanBrand,
              category: 'Unisex',
              concentration: 'Eau de Parfum',
              description: `${cleanName} by ${cleanBrand}. Newly restocked fragrance selection available at AuraHut Co.`,
              image: '/images/perfume-placeholder.png',
              notes: { top: ['Bergamot', 'Amber'], heart: ['Oud', 'Rose'], base: ['Musk', 'Vanilla'] },
              sizes,
              availability: 'In Stock',
              availableBranches: activeBranches,
              branchStock: { manzini: mQty, mbabane: bQty },
              featured: false,
              bestseller: false,
              isUnboxed: false,
              isNewArrival: true,
              createdAtMs: nowMs,
              onSpecial: false,
              specialLabel: '',
              specialDiscountType: 'percentage',
              specialDiscountPercent: 0,
              specialDiscountAmount: 0,
            };
            batch.set(doc(db, 'perfumes', newId), {
              ...newPerf,
              ownerUid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            createdPerfumeRecords.push(newPerf);
            createdPerfumes += 1;
          }
        } else {
          if (row.actionMode === 'match-existing' && row.matchedId) {
            targetSupplyId = row.matchedId;
            const st = getCurrentSupplyStock(targetSupplyId);
            st.manzini = (st.manzini ?? 0) + mQty;
            st.mbabane = (st.mbabane ?? 0) + bQty;
          } else if (row.actionMode === 'create-new') {
            const newSupId = `sup-${slugifyId(`${cleanName}-${cleanSize}`).slice(0, 42)}-${Math.random().toString(36).slice(2, 5)}`;
            targetSupplyId = newSupId;
            batch.set(doc(db, 'supplyItems', newSupId), {
              name: cleanName,
              itemType: row.supplyType ?? 'atomiser',
              sizeLabel: cleanSize,
              unitCost: Math.max(0, Math.round((Number(row.unitCost) || (safeLineTotal / totalQty)) * 100) / 100),
              lowStockThreshold: 20,
              branchStock: { manzini: mQty, mbabane: bQty },
              notes: `Received from ${supplierName}`,
              ownerUid,
              createdAtMs: nowMs,
              updatedAtMs: nowMs,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            createdSupplies += 1;
          }
        }

        // Write stockPurchases entries proportional to branch split
        const manzCost =
          totalQty > 0 ? Math.round((safeLineTotal * (mQty / totalQty)) * 100) / 100 : 0;
        const mbaCost = Math.max(0, Math.round((safeLineTotal - manzCost) * 100) / 100);

        if (mQty > 0) {
          const pId = `stk-${nowMs.toString(36)}-${idx}m-${Math.random().toString(36).slice(2, 5)}`;
          batch.set(doc(db, 'stockPurchases', pId), {
            supplierName,
            perfumeId: targetPerfumeId,
            ...(targetSupplyId ? { supplyItemId: targetSupplyId } : {}),
            perfumeName: cleanName,
            itemKind: row.itemKind,
            sizeLabel: cleanSize,
            branchId: 'manzini',
            quantity: mQty,
            totalCost: manzCost,
            purchaseDate,
            reference: baseRef || `INV-${nowMs.toString(36).toUpperCase().slice(-5)}`,
            notes: baseNotes,
            addedToBranchStock: Boolean(targetPerfumeId || targetSupplyId),
            loggedAsExpense: Boolean(input.logAsExpense && safeLineTotal > 0),
            actorEmail,
            ownerUid,
            createdAtMs: nowMs + idx,
            createdAt: serverTimestamp(),
          });
          purchaseCount += 1;
        }

        if (bQty > 0) {
          const pId = `stk-${nowMs.toString(36)}-${idx}b-${Math.random().toString(36).slice(2, 5)}`;
          batch.set(doc(db, 'stockPurchases', pId), {
            supplierName,
            perfumeId: targetPerfumeId,
            ...(targetSupplyId ? { supplyItemId: targetSupplyId } : {}),
            perfumeName: cleanName,
            itemKind: row.itemKind,
            sizeLabel: cleanSize,
            branchId: 'mbabane',
            quantity: bQty,
            totalCost: mbaCost,
            purchaseDate,
            reference: baseRef || `INV-${nowMs.toString(36).toUpperCase().slice(-5)}`,
            notes: `Split from Manzini delivery${baseNotes ? ` · ${baseNotes}` : ''}`.slice(0, 300),
            addedToBranchStock: Boolean(targetPerfumeId || targetSupplyId),
            loggedAsExpense: Boolean(input.logAsExpense && safeLineTotal > 0),
            actorEmail,
            ownerUid,
            createdAtMs: nowMs + idx + 1,
            createdAt: serverTimestamp(),
          });
          purchaseCount += 1;

          if (targetPerfumeId || targetSupplyId) {
            transferItemsForMbabane.push({
              itemKind: row.itemKind,
              itemId: row.itemKind === 'perfume' ? targetPerfumeId : targetSupplyId,
              itemName: cleanName,
              sizeLabel: cleanSize,
              quantity: bQty,
            });
          }
        }
      }

      // Apply accumulated updates to existing perfumes & supply items
      perfumeStockAccum.forEach((nextStock, perfId) => {
        const target = updatedPerfumes.find((p) => p.id === perfId);
        const nextBranches = new Set<BranchId>(target?.availableBranches ?? []);
        if ((nextStock.manzini ?? 0) > 0) nextBranches.add('manzini');
        if ((nextStock.mbabane ?? 0) > 0) nextBranches.add('mbabane');
        const normalized = normalizeBranches(Array.from(nextBranches));

        batch.set(
          doc(db, 'perfumes', perfId),
          {
            branchStock: nextStock,
            availableBranches: normalized,
            availability: target?.availability === 'Out of Stock' ? 'In Stock' : target?.availability ?? 'In Stock',
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        updatedPerfumes = updatedPerfumes.map((p) =>
          p.id === perfId
            ? {
                ...p,
                branchStock: nextStock,
                availableBranches: normalized,
                availability: p.availability === 'Out of Stock' ? 'In Stock' : p.availability,
              }
            : p
        );
      });

      supplyStockAccum.forEach((nextStock, supId) => {
        batch.set(
          doc(db, 'supplyItems', supId),
          {
            branchStock: nextStock,
            updatedAtMs: nowMs,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      });

      // Automatically log transfer slip for items split to Mbabane
      let transferCreated = false;
      if (transferItemsForMbabane.length > 0) {
        const transferId = `trf-${nowMs.toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
        batch.set(doc(db, 'stockTransfers', transferId), {
          fromBranch: 'manzini',
          toBranch: 'mbabane',
          transferDate: purchaseDate,
          reference: baseRef || `DEL-${nowMs.toString(36).toUpperCase().slice(-5)}`,
          driverOrNote: `Initial split from ${supplierName} delivery`,
          items: transferItemsForMbabane.slice(0, 100),
          totalUnits: transferItemsForMbabane.reduce((s, i) => s + i.quantity, 0),
          actorEmail,
          ownerUid,
          createdAtMs: nowMs,
          createdAt: serverTimestamp(),
        });
        transferCreated = true;
      }

      // Single consolidated Business Expense entry for the supplier invoice
      if (input.logAsExpense && grandExpenseTotal > 0) {
        const expId = `exp-inv-${nowMs.toString(36)}`.slice(0, 128);
        batch.set(doc(db, 'businessExpenses', expId), {
          title: `Supplier Delivery — ${supplierName} (${activeItems.length} ${activeItems.length === 1 ? 'item' : 'items'})`.slice(0, 140),
          category: hasPerfumeLines ? 'Stock Restock' : 'Packaging & Bottles',
          amount: Math.round(grandExpenseTotal * 100) / 100,
          branchScope: transferCreated ? 'shared' : 'manzini',
          paymentMethod: 'eft',
          vendor: supplierName,
          reference: baseRef || expId,
          expenseDate: purchaseDate,
          notes: baseNotes || `${activeItems.length} line items received`,
          actorEmail,
          ownerUid,
          createdAtMs: nowMs,
          createdAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
        const finalPerfumes =
          createdPerfumeRecords.length > 0
            ? mergePerfumeLists(updatedPerfumes, createdPerfumeRecords)
            : updatedPerfumes;
        livePerfumesRef.current = finalPerfumes;
        setLivePerfumes(finalPerfumes);
        schedulePerfumesCacheWrite(finalPerfumes, true);
        scheduleDebouncedSnapshotPublish(1500);

        void writeAuditLog({
          action: 'create',
          section: 'stock-purchase',
          targetId: baseRef || supplierName,
          targetLabel: `${supplierName} (${activeItems.length} items)`,
          summary: `Received ${activeItems.length} line items from ${supplierName} (R${grandExpenseTotal.toFixed(2)})${transferCreated ? ' & split to Mbabane' : ''}`,
          changes: activeItems.slice(0, 5).map((i) => `${i.itemName}: Manzini +${i.manziniQty}, Mbabane +${i.mbabaneQty}`),
        }).catch(() => {});

        return { purchaseCount, transferCreated, createdPerfumes, createdSupplies };
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'stockPurchases');
      }
    },
    [requireOwnerUid, scheduleDebouncedSnapshotPublish, supplyItems, writeAuditLog]
  );

  const saveStaffAccess = useCallback(
    async (input: {
      email: string;
      displayName: string;
      role: AdminRole;
      branchScope: FinanceScope;
      allowedTabs: AdminTab[];
      active: boolean;
      notes: string;
      initialPassword?: string;
    }): Promise<SaveStaffAccessResult> => {
      const uid = auth.currentUser?.uid;
      if (!uid || !isFullOwner) {
        throw new Error('Only a Store Owner can manage staff roles and permissions.');
      }
      const cleanEmail = input.email.trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@') || cleanEmail.length < 3 || cleanEmail.length > 160) {
        throw new Error('Enter a valid staff email address.');
      }
      const accessId = emailToStaffAccessId(cleanEmail);
      if (!accessId) {
        throw new Error('Unable to generate access ID for this email address.');
      }

      const isTargetPrimary = isPrimaryOwnerEmail(cleanEmail);
      const requestedPassword =
        !isTargetPrimary && typeof input.initialPassword === 'string'
          ? input.initialPassword
          : '';
      if (requestedPassword && requestedPassword.length < 6) {
        throw new Error('Temporary staff password must be at least 6 characters.');
      }

      const effectiveRole: AdminRole = isTargetPrimary ? 'owner' : input.role;
      const effectiveActive = isTargetPrimary ? true : Boolean(input.active);
      const effectiveTabs = isTargetPrimary
        ? [...ALL_ADMIN_TABS]
        : sanitizeAllowedTabs(effectiveRole, input.allowedTabs);

      const cleanName = sanitizeText(input.displayName, 120) || cleanEmail.split('@')[0] || 'Staff Member';
      const cleanNotes = sanitizeText(input.notes, 300);
      const actorEmail = (auth.currentUser?.email ?? '').trim().slice(0, 160);
      const now = Date.now();
      const docRef = doc(db, 'staffAccess', accessId);
      const path = `staffAccess/${accessId}`;

      let authAccountStatus: SaveStaffAccessResult['authAccountStatus'] = 'skipped';
      let verificationEmailSent = false;
      let provisionedUid = '';

      if (requestedPassword) {
        const provisioned = await provisionStaffAuthAccount(
          cleanEmail,
          requestedPassword,
          cleanName
        );
        authAccountStatus = provisioned.status;
        verificationEmailSent = provisioned.verificationEmailSent;
        provisionedUid = provisioned.uid;
      }

      let existed = false;
      let boundAuthUid = '';
      try {
        const existingSnap = await getDoc(docRef);
        existed = existingSnap.exists();
        const existingData = existed ? existingSnap.data() : null;
        const createdAtMs =
          existingData && typeof existingData.createdAtMs === 'number'
            ? existingData.createdAtMs
            : now;
        const existingAuthUid =
          existingData && typeof existingData.authUid === 'string'
            ? existingData.authUid.trim()
            : '';
        const candidateUid = provisionedUid || existingAuthUid;
        boundAuthUid =
          candidateUid && /^[a-zA-Z0-9_-]{1,128}$/.test(candidateUid) ? candidateUid : '';

        await setDoc(docRef, {
          email: cleanEmail,
          displayName: cleanName,
          role: effectiveRole,
          branchScope: input.branchScope,
          allowedTabs: effectiveTabs,
          active: effectiveActive,
          ...(boundAuthUid ? { authUid: boundAuthUid } : {}),
          notes: cleanNotes,
          updatedByEmail: actorEmail,
          ownerUid: uid,
          createdAtMs,
          updatedAtMs: now,
          createdAt: existingData?.createdAt ?? serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }

      const auditChanges = [
        `Role: ${effectiveRole}`,
        `Branch: ${input.branchScope}`,
        `Status: ${effectiveActive ? 'Active' : 'Suspended'}`,
        `Allowed sections: ${effectiveTabs.join(', ')}`,
      ];
      if (authAccountStatus === 'created') {
        auditChanges.push('Login account: Created & auto-verified');
      } else if (authAccountStatus === 'linked') {
        auditChanges.push('Login account: Linked & auto-verified');
      } else if (authAccountStatus === 'already-exists') {
        auditChanges.push('Login account: Already registered');
      }

      void writeAuditLog({
        action: existed ? 'update' : 'create',
        section: 'access',
        targetId: accessId,
        targetLabel: `${cleanName} (${cleanEmail})`,
        summary: `${existed ? 'Updated' : 'Granted'} ${effectiveRole} access (${effectiveTabs.length} sections, ${effectiveActive ? 'Active' : 'Suspended'})`,
        changes: auditChanges,
      }).catch(() => {});

      return {
        accessId,
        authAccountStatus,
        verificationEmailSent,
        autoVerified: Boolean(boundAuthUid),
      };
    },
    [isFullOwner, writeAuditLog]
  );

  const toggleStaffAccessActive = useCallback(
    async (accessId: string, active: boolean): Promise<void> => {
      const uid = auth.currentUser?.uid;
      if (!uid || !isFullOwner) {
        throw new Error('Only a Store Owner can suspend or restore staff access.');
      }
      const existing = staffAccessList.find((s) => s.id === accessId);
      if (existing && isPrimaryOwnerEmail(existing.email)) {
        throw new Error('The primary store owner account cannot be suspended.');
      }
      const actorEmail = (auth.currentUser?.email ?? '').trim().slice(0, 160);
      const path = `staffAccess/${accessId}`;
      try {
        await updateDoc(doc(db, 'staffAccess', accessId), {
          active: Boolean(active),
          updatedByEmail: actorEmail,
          ownerUid: uid,
          updatedAtMs: Date.now(),
          updatedAt: serverTimestamp(),
        });
        void writeAuditLog({
          action: 'update',
          section: 'access',
          targetId: accessId,
          targetLabel: existing ? `${existing.displayName} (${existing.email})` : accessId,
          summary: `${active ? 'Restored' : 'Suspended'} admin portal access`,
          changes: [`Status: ${active ? 'Active' : 'Suspended'}`],
        }).catch(() => {});
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [isFullOwner, staffAccessList, writeAuditLog]
  );

  const deleteStaffAccess = useCallback(
    async (accessId: string): Promise<void> => {
      const uid = auth.currentUser?.uid;
      if (!uid || !isFullOwner) {
        throw new Error('Only a Store Owner can remove staff access.');
      }
      const existing = staffAccessList.find((s) => s.id === accessId);
      if (existing && isPrimaryOwnerEmail(existing.email)) {
        throw new Error('The primary store owner account cannot be removed.');
      }
      const path = `staffAccess/${accessId}`;
      try {
        await deleteDoc(doc(db, 'staffAccess', accessId));
        void writeAuditLog({
          action: 'delete',
          section: 'access',
          targetId: accessId,
          targetLabel: existing ? `${existing.displayName} (${existing.email})` : accessId,
          summary: 'Removed staff access record',
          changes: existing ? [`Removed role: ${existing.role}`] : [],
        }).catch(() => {});
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [isFullOwner, staffAccessList, writeAuditLog]
  );

  const value = useMemo<StoreContextValue>(
    () => ({
      user,
      authReady,
      isOwner,
      isFullOwner,
      isPrimaryOwner,
      isStaffSuspended,
      currentAdminRole,
      currentStaffAccess,
      staffAccessLoading,
      allowedAdminTabs,
      canAccessAdminTab,
      staffAccessList,
      staffAccessListLoading,
      saveStaffAccess,
      toggleStaffAccessActive,
      deleteStaffAccess,
      signInOwnerWithGoogle,
      signInOwnerWithPassword,
      sendOwnerPasswordReset,
      resendOwnerVerificationEmail,
      refreshAuthUser,
      setOwnerPasswordCredential,
      signOutOwner,
      signUpPartnerWithPassword,
      signInPartnerWithPassword,
      signInPartnerWithGoogle,
      sendPartnerPasswordReset,
      setPartnerPortalActive,
      partnerProfile,
      partnerProfileLoading,
      partnerReferral,
      partnerSales,
      partnerSalesLoading,
      submitPartnerApplication,
      updatePartnerProfile,
      partnerApplications,
      partnerApplicationsLoading,
      approvePartnerApplication,
      updatePartnerApplicationStatus,
      perfumes,
      livePerfumes,
      usingSampleFallback,
      catalogueLoading,
      catalogueComplete,
      catalogueHasMore,
      catalogueError,
      campaign,
      campaignLoading,
      coupons,
      couponsLoading,
      referrals,
      referralsLoading,
      referralAttributions,
      referralAttributionsLoading,
      referralSales,
      referralSalesLoading,
      auditLogs,
      auditLogsLoading,
      posSales,
      posSalesLoading,
      bankAccounts,
      bankTransactions,
      businessExpenses,
      statutoryExpenses,
      employees,
      payrollRuns,
      myPayslips,
      myPayslipsLoading,
      stockPurchases,
      supplyItems,
      stockTransfers,
      companyAssets,
      yearClosures,
      shopCustomers,
      whatsappCampaigns,
      taxFilings,
      watchdogReviews,
      operationsLoading,
      snapshotStatus,
      combos,
      liveCombos,
      usingSampleCombos,
      combosLoading,
      layeringIdeas,
      liveLayeringIdeas,
      usingSampleLayering,
      layeringLoading,
      hampers,
      liveHampers,
      usingSampleHampers,
      hampersLoading,
      weeklySpecial,
      weeklySpecialLoading,
      loadMorePerfumes,
      ensureAllPerfumesLoaded,
      ensureSecondaryLoaded,
      retryCatalogueSync,
      setAdminConsoleActive,
      publishCatalogueSnapshot,
      lookupCouponByCode,
      lookupReferralByCode,
      recordCheckoutReferralSale,
      savePerfume,
      deletePerfume,
      togglePerfumeSpecial,
      bulkSetPerfumesSpecial,
      togglePerfumeNewArrival,
      importStarterCatalogue,
      overwritePerfumesCatalogue,
      bulkApplyAutoDecants,
      saveCoupon,
      toggleCouponActive,
      deleteCoupon,
      saveReferral,
      toggleReferralActive,
      deleteReferral,
      approveReferralAttribution,
      dismissReferralAttribution,
      logManualReferralSale,
      updateReferralSaleStatus,
      deleteReferralSale,
      saveCampaign,
      saveWeeklySpecial,
      saveComboDeal,
      deleteComboDeal,
      saveLayeringIdea,
      deleteLayeringIdea,
      importStarterCombosAndLayering,
      saveHamper,
      deleteHamper,
      importStarterHampers,
      updatePerfumeBranchStock,
      recordPosSale,
      recordOnlineOrderSale,
      updatePosSaleStatus,
      importPosSales,
      saveBankAccount,
      deleteBankAccount,
      recordBankTransaction,
      deleteBankTransaction,
      saveBusinessExpense,
      importBusinessExpenses,
      deleteBusinessExpense,
      uploadExpensePop,
      getExpensePopFile,
      deleteExpensePop,
      saveStatutoryExpense,
      deleteStatutoryExpense,
      postStatutoryExpensesForMonth,
      confirmYearExpenses,
      reopenYearExpenses,
      saveCompanyAsset,
      deleteCompanyAsset,
      saveShopCustomer,
      importShopCustomers,
      syncCustomersFromSales,
      deleteShopCustomer,
      markCustomerMessaged,
      recordWhatsAppCampaign,
      saveTaxFilingSnapshot,
      saveWatchdogReview,
      clearWatchdogReview,
      saveEmployee,
      deleteEmployee,
      generateMonthlyPayrollDrafts,
      savePayrollRun,
      markPayrollPaid,
      uploadPayrollPop,
      getPayrollPopFile,
      deletePayrollPop,
      deletePayrollRun,
      recordStockPurchase,
      deleteStockPurchase,
      saveSupplyItem,
      adjustSupplyItemStock,
      deleteSupplyItem,
      initializeStandardSupplyBottles,
      transferStockBetweenBranches,
      deleteStockTransfer,
      recordBatchStockReceiving,
    }),
    [
      user,
      authReady,
      isOwner,
      isFullOwner,
      isPrimaryOwner,
      isStaffSuspended,
      currentAdminRole,
      currentStaffAccess,
      staffAccessLoading,
      allowedAdminTabs,
      canAccessAdminTab,
      staffAccessList,
      staffAccessListLoading,
      saveStaffAccess,
      toggleStaffAccessActive,
      deleteStaffAccess,
      signInOwnerWithGoogle,
      signInOwnerWithPassword,
      sendOwnerPasswordReset,
      resendOwnerVerificationEmail,
      refreshAuthUser,
      setOwnerPasswordCredential,
      signOutOwner,
      signUpPartnerWithPassword,
      signInPartnerWithPassword,
      signInPartnerWithGoogle,
      sendPartnerPasswordReset,
      partnerProfile,
      partnerProfileLoading,
      partnerReferral,
      partnerSales,
      partnerSalesLoading,
      submitPartnerApplication,
      updatePartnerProfile,
      partnerApplications,
      partnerApplicationsLoading,
      approvePartnerApplication,
      updatePartnerApplicationStatus,
      perfumes,
      livePerfumes,
      usingSampleFallback,
      catalogueLoading,
      catalogueComplete,
      catalogueHasMore,
      catalogueError,
      campaign,
      campaignLoading,
      coupons,
      couponsLoading,
      referrals,
      referralsLoading,
      referralAttributions,
      referralAttributionsLoading,
      referralSales,
      referralSalesLoading,
      auditLogs,
      auditLogsLoading,
      posSales,
      posSalesLoading,
      bankAccounts,
      bankTransactions,
      businessExpenses,
      statutoryExpenses,
      employees,
      payrollRuns,
      myPayslips,
      myPayslipsLoading,
      stockPurchases,
      supplyItems,
      stockTransfers,
      companyAssets,
      yearClosures,
      shopCustomers,
      whatsappCampaigns,
      taxFilings,
      watchdogReviews,
      operationsLoading,
      snapshotStatus,
      combos,
      liveCombos,
      usingSampleCombos,
      combosLoading,
      layeringIdeas,
      liveLayeringIdeas,
      usingSampleLayering,
      layeringLoading,
      hampers,
      liveHampers,
      usingSampleHampers,
      hampersLoading,
      weeklySpecial,
      weeklySpecialLoading,
      loadMorePerfumes,
      ensureAllPerfumesLoaded,
      ensureSecondaryLoaded,
      retryCatalogueSync,
      publishCatalogueSnapshot,
      lookupCouponByCode,
      lookupReferralByCode,
      recordCheckoutReferralSale,
      savePerfume,
      deletePerfume,
      togglePerfumeSpecial,
      bulkSetPerfumesSpecial,
      togglePerfumeNewArrival,
      importStarterCatalogue,
      overwritePerfumesCatalogue,
      bulkApplyAutoDecants,
      saveCoupon,
      toggleCouponActive,
      deleteCoupon,
      saveReferral,
      toggleReferralActive,
      deleteReferral,
      approveReferralAttribution,
      dismissReferralAttribution,
      logManualReferralSale,
      updateReferralSaleStatus,
      deleteReferralSale,
      saveCampaign,
      saveWeeklySpecial,
      saveComboDeal,
      deleteComboDeal,
      saveLayeringIdea,
      deleteLayeringIdea,
      importStarterCombosAndLayering,
      saveHamper,
      deleteHamper,
      importStarterHampers,
      updatePerfumeBranchStock,
      recordPosSale,
      recordOnlineOrderSale,
      updatePosSaleStatus,
      importPosSales,
      saveBankAccount,
      deleteBankAccount,
      recordBankTransaction,
      deleteBankTransaction,
      saveBusinessExpense,
      importBusinessExpenses,
      deleteBusinessExpense,
      uploadExpensePop,
      getExpensePopFile,
      deleteExpensePop,
      saveStatutoryExpense,
      deleteStatutoryExpense,
      postStatutoryExpensesForMonth,
      confirmYearExpenses,
      reopenYearExpenses,
      saveCompanyAsset,
      deleteCompanyAsset,
      saveShopCustomer,
      importShopCustomers,
      syncCustomersFromSales,
      deleteShopCustomer,
      markCustomerMessaged,
      recordWhatsAppCampaign,
      saveTaxFilingSnapshot,
      saveWatchdogReview,
      clearWatchdogReview,
      saveEmployee,
      deleteEmployee,
      generateMonthlyPayrollDrafts,
      savePayrollRun,
      markPayrollPaid,
      uploadPayrollPop,
      getPayrollPopFile,
      deletePayrollPop,
      deletePayrollRun,
      recordStockPurchase,
      deleteStockPurchase,
      saveSupplyItem,
      adjustSupplyItemStock,
      deleteSupplyItem,
      initializeStandardSupplyBottles,
      transferStockBetweenBranches,
      deleteStockTransfer,
      recordBatchStockReceiving,
    ]
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
};

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error('useStore must be used inside a StoreProvider.');
  }
  return ctx;
}
