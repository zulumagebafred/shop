import React, { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  Check,
  CreditCard,
  Database,
  ExternalLink,
  FileImage,
  KeyRound,
  Lock,
  MessageCircle,
  Minus,
  Package,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShoppingBag,
  Smartphone,
  Store,
  Tag,
  Trash2,
  TrendingUp,
  UserPlus,
  X,
} from 'lucide-react';
import { formatPrice, siteConfig } from '../config/siteConfig';
import { useStore } from '../context/StoreContext';
import { AdminPaginationBar, paginateItems } from './AdminPaginationBar';
import {
  BasketItem,
  BranchId,
  Coupon,
  FragranceProduct,
  InukaPriceTier,
  PosPaymentMethod,
  PosSale,
  PosSaleItem,
  PublicReferral,
  SaleBranchId,
} from '../types/fragrance';
import { formatSaleBranchLabel } from '../utils/arabianSalesImport';
import {
  calculateCouponDiscount,
  calculateReferralBenefit,
  getEffectiveUnitPrice,
  getHighestAvailableSize,
} from '../utils/pricing';
import {
  getInukaMemberStockPrice,
  isInukaFragrance,
  isValidInukaMemberCode,
  normalizeInukaMemberCode,
} from '../utils/inuka';
import {
  buildPersonalizedCustomerMessage,
  createWhatsAppUrl,
  formatWhatsAppDisplay,
  normalizeWhatsAppDigits,
  openExternalUrl,
} from '../utils/whatsapp';
import { ArabianSalesImportModal } from './ArabianSalesImportModal';
import {
  SearchablePerfumeOption,
  SearchablePerfumeSelect,
} from './SearchablePerfumeSelect';

interface AdminPosPanelProps {
  onNotify: (title: string, subtitle: string) => void;
}

function getReferenceUnitPrice(product: FragranceProduct): number {
  const highest = getHighestAvailableSize(product);
  if (highest && typeof highest.price === 'number' && highest.price > 0) {
    return (
      getEffectiveUnitPrice(
        highest.price,
        product.onSpecial,
        product.specialDiscountPercent,
        product.specialDiscountType,
        product.specialDiscountAmount,
        highest.size,
        product.sizes
      ) ?? highest.price
    );
  }
  const firstPriced = product.sizes.find((s) => typeof s.price === 'number' && s.price > 0);
  return firstPriced?.price ?? 0;
}

const PAYMENT_OPTIONS: { id: PosPaymentMethod; label: string; icon: typeof Banknote }[] = [
  { id: 'cash', label: 'Cash', icon: Banknote },
  { id: 'momo', label: 'MoMo', icon: Smartphone },
  { id: 'card', label: 'Card', icon: CreditCard },
  { id: 'eft', label: 'EFT', icon: Receipt },
];

export const AdminPosPanel: React.FC<AdminPosPanelProps> = ({ onNotify }) => {
  const {
    perfumes,
    coupons,
    posSales,
    posSalesLoading,
    shopCustomers,
    currentStaffAccess,
    lookupCouponByCode,
    lookupReferralByCode,
    recordCheckoutReferralSale,
    recordPosSale,
    updatePerfumeBranchStock,
    updatePosSaleStatus,
    importPosSales,
    markCustomerMessaged,
  } = useStore();

  // POS Register State
  const [posBranch, setPosBranch] = useState<BranchId>(() =>
    currentStaffAccess?.branchScope === 'mbabane' ? 'mbabane' : 'manzini'
  );

  useEffect(() => {
    if (
      currentStaffAccess?.branchScope === 'manzini' ||
      currentStaffAccess?.branchScope === 'mbabane'
    ) {
      setPosBranch(currentStaffAccess.branchScope);
    }
  }, [currentStaffAccess?.branchScope]);
  const [selectedPerfumeId, setSelectedPerfumeId] = useState<string>('');
  const [selectedSize, setSelectedSize] = useState<string>('100ml');
  const [selectedQty, setSelectedQty] = useState<number>(1);
  const [ticketItems, setTicketItems] = useState<PosSaleItem[]>([]);
  const [posPaymentMethod, setPosPaymentMethod] = useState<PosPaymentMethod>('cash');
  const [posCustomerName, setPosCustomerName] = useState<string>('');
  const [posCustomerPhone, setPosCustomerPhone] = useState<string>('');
  const [saveCustomerToList, setSaveCustomerToList] = useState<boolean>(true);
  const [posCustomerNote, setPosCustomerNote] = useState<string>('');
  const [inukaPriceTier, setInukaPriceTier] = useState<InukaPriceTier>('retail');
  const [inukaMemberCode, setInukaMemberCode] = useState<string>('');
  const [customInukaStockPrice, setCustomInukaStockPrice] = useState<string>('');
  const [discountCodeInput, setDiscountCodeInput] = useState<string>('');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [appliedReferral, setAppliedReferral] = useState<PublicReferral | null>(null);
  const [discountFeedback, setDiscountFeedback] = useState<string | null>(null);
  const [checkingDiscountCode, setCheckingDiscountCode] = useState<boolean>(false);
  const [submittingSale, setSubmittingSale] = useState(false);
  const [lastCompletedThankYou, setLastCompletedThankYou] = useState<{
    customerId?: string;
    fullName: string;
    whatsappDigits: string;
    perfumeSummary: string;
    branchId: BranchId;
  } | null>(null);

  // Stock Table State
  const [stockSearch, setStockSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'tracked'>('all');
  const [savingStockKey, setSavingStockKey] = useState<string | null>(null);
  const [draftStockValues, setDraftStockValues] = useState<Record<string, string>>({});

  // Sales Ledger Filter & Import State
  const [ledgerBranch, setLedgerBranch] = useState<'all' | SaleBranchId>('all');
  const [ledgerSource, setLedgerSource] = useState<'all' | 'in-store' | 'online'>('all');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [stockPage, setStockPage] = useState(1);
  const [stockPageSize, setStockPageSize] = useState(25);
  const [salesPage, setSalesPage] = useState(1);
  const [salesPageSize, setSalesPageSize] = useState(25);
  const [salesImportOpen, setSalesImportOpen] = useState(false);
  const [viewingPopSale, setViewingPopSale] = useState<PosSale | null>(null);
  const [ledgerTimeframe, setLedgerTimeframe] = useState<'today' | 'all'>('today');

  const todayStartMs = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }, []);

  const stats = useMemo(() => {
    const todaysActive = posSales.filter(
      (s) => s.status !== 'cancelled' && s.createdAtMs >= todayStartMs
    );
    const manziniToday = todaysActive.filter((s) => s.branchId === 'manzini');
    const mbabaneToday = todaysActive.filter((s) => s.branchId === 'mbabane');

    const sumTotal = (arr: typeof todaysActive) =>
      arr.reduce((acc, s) => acc + (Number.isFinite(s.totalAmount) ? s.totalAmount : 0), 0);

    let manziniUnits = 0;
    let mbabaneUnits = 0;
    let manziniValue = 0;
    let mbabaneValue = 0;

    for (const p of perfumes) {
      const refPrice = getReferenceUnitPrice(p);
      const mzQty = p.branchStock?.manzini ?? 0;
      const mbQty = p.branchStock?.mbabane ?? 0;
      manziniUnits += mzQty;
      mbabaneUnits += mbQty;
      manziniValue += mzQty * refPrice;
      mbabaneValue += mbQty * refPrice;
    }

    return {
      totalToday: sumTotal(todaysActive),
      totalCountToday: todaysActive.length,
      manziniToday: sumTotal(manziniToday),
      manziniCountToday: manziniToday.length,
      mbabaneToday: sumTotal(mbabaneToday),
      mbabaneCountToday: mbabaneToday.length,
      inStoreToday: sumTotal(todaysActive.filter((s) => s.source === 'in-store')),
      onlineToday: sumTotal(todaysActive.filter((s) => s.source === 'online')),
      manziniUnits,
      mbabaneUnits,
      manziniValue,
      mbabaneValue,
    };
  }, [posSales, perfumes, todayStartMs]);

  const posPerfumeOptions = useMemo<SearchablePerfumeOption[]>(
    () =>
      perfumes.map((p) => {
        const refPrice = getReferenceUnitPrice(p);
        const branchQty = p.branchStock?.[posBranch];
        return {
          product: p,
          detailLabel: `${p.brand} · ${formatPrice(refPrice)}`,
          badgeText: typeof branchQty === 'number' ? `${branchQty} in stock` : undefined,
        };
      }),
    [perfumes, posBranch]
  );

  const selectedPerfume = useMemo(
    () => perfumes.find((p) => p.id === selectedPerfumeId) ?? null,
    [perfumes, selectedPerfumeId]
  );

  const selectedIsInuka = useMemo(
    () => isInukaFragrance(selectedPerfume),
    [selectedPerfume]
  );

  const memberCodeUnlocked = useMemo(
    () => isValidInukaMemberCode(inukaMemberCode),
    [inukaMemberCode]
  );

  const configuredInukaStockPrice = useMemo(
    () => getInukaMemberStockPrice(selectedPerfume, selectedSize),
    [selectedPerfume, selectedSize]
  );

  const handleSelectPosPerfume = (nextId: string) => {
    setSelectedPerfumeId(nextId);
    const match = perfumes.find((p) => p.id === nextId);
    if (match) {
      const defSize = getHighestAvailableSize(match)?.size ?? match.sizes[0]?.size ?? '100ml';
      setSelectedSize(defSize);
      if (!isInukaFragrance(match)) {
        setInukaPriceTier('retail');
      }
      setCustomInukaStockPrice('');
    }
  };

  const selectedRegularPrice = useMemo(() => {
    if (!selectedPerfume) return 0;
    const sizeOpt = selectedPerfume.sizes.find((s) => s.size === selectedSize);
    const raw = sizeOpt?.price ?? null;
    if (raw === null) return 0;
    return (
      getEffectiveUnitPrice(
        raw,
        selectedPerfume.onSpecial,
        selectedPerfume.specialDiscountPercent,
        selectedPerfume.specialDiscountType,
        selectedPerfume.specialDiscountAmount,
        selectedSize,
        selectedPerfume.sizes
      ) ?? raw
    );
  }, [selectedPerfume, selectedSize]);

  const usingInukaMemberStockPrice =
    selectedIsInuka && inukaPriceTier === 'inuka-member-stock';

  const resolvedMemberStockUnitPrice = useMemo(() => {
    if (!usingInukaMemberStockPrice || !memberCodeUnlocked) return null;
    if (configuredInukaStockPrice !== null) return configuredInukaStockPrice;
    const customNum = Number(customInukaStockPrice);
    if (customInukaStockPrice.trim() !== '' && Number.isFinite(customNum) && customNum >= 0) {
      return Math.round(customNum * 100) / 100;
    }
    return null;
  }, [
    configuredInukaStockPrice,
    customInukaStockPrice,
    memberCodeUnlocked,
    usingInukaMemberStockPrice,
  ]);

  const selectedSizePrice = useMemo(() => {
    if (usingInukaMemberStockPrice) {
      return resolvedMemberStockUnitPrice ?? selectedRegularPrice;
    }
    return selectedRegularPrice;
  }, [resolvedMemberStockUnitPrice, selectedRegularPrice, usingInukaMemberStockPrice]);

  const canAddSelectedItem =
    Boolean(selectedPerfume) &&
    (!usingInukaMemberStockPrice ||
      (memberCodeUnlocked && resolvedMemberStockUnitPrice !== null));

  const handleAddItemToTicket = () => {
    if (!selectedPerfume || !canAddSelectedItem) return;
    const qty = Math.max(1, Math.floor(selectedQty || 1));
    const unitPrice = Math.max(0, Number(selectedSizePrice) || 0);
    const tier: InukaPriceTier = usingInukaMemberStockPrice
      ? 'inuka-member-stock'
      : 'retail';
    setTicketItems((prev) => {
      const idx = prev.findIndex(
        (it) =>
          it.productId === selectedPerfume.id &&
          it.size === selectedSize &&
          (it.priceTier ?? 'retail') === tier
      );
      if (idx >= 0) {
        const next = [...prev];
        const nextQty = next[idx].quantity + qty;
        next[idx] = {
          ...next[idx],
          unitPrice,
          lineTotal: nextQty * unitPrice,
          isInuka: selectedIsInuka,
          priceTier: tier,
        };
        return next;
      }
      return [
        ...prev,
        {
          productId: selectedPerfume.id,
          productName: selectedPerfume.name,
          size: selectedSize,
          quantity: qty,
          unitPrice,
          lineTotal: qty * unitPrice,
          isInuka: selectedIsInuka,
          priceTier: tier,
        },
      ];
    });
    setSelectedQty(1);
    setCustomInukaStockPrice('');
  };

  const ticketSubtotal = useMemo(
    () => ticketItems.reduce((sum, item) => sum + item.lineTotal, 0),
    [ticketItems]
  );

  const ticketAsBasketItems = useMemo<BasketItem[]>(() => {
    const byId = new Map(perfumes.map((p) => [p.id, p]));
    return ticketItems.map((it) => {
      const product = byId.get(it.productId);
      return {
        productId: it.productId,
        productName: it.productName,
        brand: product?.brand ?? '',
        size: it.size,
        unitPrice: it.unitPrice,
        quantity: it.quantity,
        image: product?.image ?? '',
        onSpecial: Boolean(product?.onSpecial),
        isSampleListing: Boolean(product?.isSampleListing),
      };
    });
  }, [perfumes, ticketItems]);

  const activeCouponsList = useMemo(
    () => coupons.filter((c) => c.active),
    [coupons]
  );

  const couponCalc = useMemo(
    () => calculateCouponDiscount(ticketAsBasketItems, appliedCoupon),
    [ticketAsBasketItems, appliedCoupon]
  );

  const referralBenefit = useMemo(
    () => calculateReferralBenefit(ticketSubtotal, appliedReferral),
    [ticketSubtotal, appliedReferral]
  );

  const activeDiscount = useMemo(() => {
    if (appliedCoupon) {
      const label =
        appliedCoupon.discountType === 'percentage'
          ? `${appliedCoupon.discountValue}% Off`
          : `${formatPrice(appliedCoupon.discountValue)} Off`;
      return {
        kind: 'coupon' as const,
        code: appliedCoupon.code,
        label,
        discountAmount: couponCalc.valid ? couponCalc.discountAmount : 0,
        finalTotal: couponCalc.valid ? couponCalc.finalTotal : ticketSubtotal,
        warning:
          ticketItems.length > 0 && !couponCalc.valid
            ? couponCalc.errorReason ?? 'Coupon does not apply to current items.'
            : null,
      };
    }
    if (appliedReferral) {
      const label =
        appliedReferral.followerDiscountType === 'percentage' &&
        appliedReferral.followerDiscountValue > 0
          ? `${appliedReferral.followerDiscountValue}% Follower Perk`
          : appliedReferral.followerDiscountType === 'fixed' &&
              appliedReferral.followerDiscountValue > 0
            ? `${formatPrice(appliedReferral.followerDiscountValue)} Follower Perk`
            : `Referral · ${appliedReferral.influencerName}`;
      return {
        kind: 'referral' as const,
        code: appliedReferral.code,
        label,
        discountAmount: referralBenefit.discountAmount,
        finalTotal: referralBenefit.netOrderAmount,
        warning: null,
      };
    }
    return {
      kind: null,
      code: '',
      label: '',
      discountAmount: 0,
      finalTotal: ticketSubtotal,
      warning: null,
    };
  }, [
    appliedCoupon,
    appliedReferral,
    couponCalc.discountAmount,
    couponCalc.errorReason,
    couponCalc.finalTotal,
    couponCalc.valid,
    referralBenefit.discountAmount,
    referralBenefit.netOrderAmount,
    ticketItems.length,
    ticketSubtotal,
  ]);

  const ticketTotal = activeDiscount.finalTotal;

  const ticketUsesMemberStock = useMemo(
    () => ticketItems.some((item) => item.priceTier === 'inuka-member-stock'),
    [ticketItems]
  );

  const handleApplyDiscountCode = async (overrideRaw?: string) => {
    const raw = (overrideRaw ?? discountCodeInput).trim();
    setDiscountFeedback(null);
    if (!raw) return;
    const upper = raw.toUpperCase();

    setCheckingDiscountCode(true);
    try {
      const localCoupon = coupons.find((c) => c.code.toUpperCase() === upper) ?? null;
      const couponResult = localCoupon
        ? localCoupon.active
          ? { coupon: localCoupon }
          : { coupon: null, error: `Coupon "${localCoupon.code}" is currently paused.` }
        : await lookupCouponByCode(raw);

      if (couponResult.coupon) {
        if (ticketItems.length > 0) {
          const check = calculateCouponDiscount(ticketAsBasketItems, couponResult.coupon);
          if (!check.valid) {
            setDiscountFeedback(check.errorReason ?? 'Coupon does not apply to these items.');
            return;
          }
        }
        setAppliedCoupon(couponResult.coupon);
        setAppliedReferral(null);
        setDiscountCodeInput('');
        return;
      }

      const { referral, error: referralError } = await lookupReferralByCode(raw);
      if (referral) {
        setAppliedReferral(referral);
        setAppliedCoupon(null);
        setDiscountCodeInput('');
        return;
      }

      setDiscountFeedback(
        couponResult.error ?? referralError ?? `Discount code "${upper}" was not found.`
      );
    } catch {
      setDiscountFeedback('Could not verify discount code right now. Please try again.');
    } finally {
      setCheckingDiscountCode(false);
    }
  };

  const handleClearDiscountCode = () => {
    setAppliedCoupon(null);
    setAppliedReferral(null);
    setDiscountFeedback(null);
  };

  const handleCompletePosSale = async () => {
    if (ticketItems.length === 0) return;
    const cleanMemberCode = normalizeInukaMemberCode(inukaMemberCode);
    if (ticketUsesMemberStock && !isValidInukaMemberCode(cleanMemberCode)) {
      onNotify(
        'Inuka Member Code Required',
        'Enter the customer’s Inuka Member Code before completing a Member Stock Price sale.'
      );
      return;
    }
    const cleanCustName = posCustomerName.trim();
    const cleanCustDigits = normalizeWhatsAppDigits(posCustomerPhone);
    const perfumeSummary = ticketItems
      .map((i) => `${i.productName} (${i.size})`)
      .join(', ');

    setSubmittingSale(true);
    try {
      const { customerId } = await recordPosSale({
        branchId: posBranch,
        paymentMethod: posPaymentMethod,
        items: ticketItems,
        subtotalAmount: ticketSubtotal,
        discountCode: activeDiscount.code || undefined,
        discountAmount:
          activeDiscount.discountAmount > 0 ? activeDiscount.discountAmount : undefined,
        discountLabel: activeDiscount.label || undefined,
        totalAmount: ticketTotal,
        inukaMemberCode: cleanMemberCode || undefined,
        customerName: cleanCustName || undefined,
        customerPhone: cleanCustDigits || undefined,
        saveCustomer: saveCustomerToList,
        customerNote: posCustomerNote.trim(),
      });
      if (appliedReferral && appliedReferral.active) {
        void recordCheckoutReferralSale({
          referral: appliedReferral,
          orderSummary: perfumeSummary,
          reportedSubtotal: ticketSubtotal,
          reportedDiscount: activeDiscount.discountAmount,
          customerRef: `${posBranch === 'mbabane' ? 'Mbabane' : 'Manzini'} POS${
            cleanCustName ? ` · ${cleanCustName}` : ''
          }`,
        });
      }
      const branchLabel = posBranch === 'mbabane' ? 'Mbabane' : 'Manzini';
      onNotify(
        'POS Sale Recorded',
        `${branchLabel} · ${formatPrice(ticketTotal)} (${posPaymentMethod.toUpperCase()})${
          activeDiscount.code ? ` · Code ${activeDiscount.code}` : ''
        }${cleanCustName && cleanCustDigits ? ` · Saved ${cleanCustName}` : ' — stock updated.'}`
      );
      if (cleanCustName && cleanCustDigits.length >= 6) {
        setLastCompletedThankYou({
          customerId,
          fullName: cleanCustName,
          whatsappDigits: cleanCustDigits,
          perfumeSummary,
          branchId: posBranch,
        });
      } else {
        setLastCompletedThankYou(null);
      }
      setTicketItems([]);
      setPosCustomerName('');
      setPosCustomerPhone('');
      setPosCustomerNote('');
      setInukaMemberCode('');
      setInukaPriceTier('retail');
      setCustomInukaStockPrice('');
      setDiscountCodeInput('');
      setAppliedCoupon(null);
      setAppliedReferral(null);
      setDiscountFeedback(null);
    } catch (err) {
      onNotify(
        'Sale Failed',
        err instanceof Error ? err.message : 'Unable to record POS sale.'
      );
    } finally {
      setSubmittingSale(false);
    }
  };

  const filteredStockPerfumes = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return perfumes.filter((p) => {
      const mz = p.branchStock?.manzini;
      const mb = p.branchStock?.mbabane;
      if (stockFilter === 'low') {
        const hasLow =
          (typeof mz === 'number' && mz <= 2) || (typeof mb === 'number' && mb <= 2);
        if (!hasLow) return false;
      } else if (stockFilter === 'tracked') {
        if (typeof mz !== 'number' && typeof mb !== 'number') return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [perfumes, stockSearch, stockFilter]);

  const handleCommitStock = async (perfumeId: string, branchId: BranchId, nextQty: number) => {
    const key = `${perfumeId}:${branchId}`;
    setSavingStockKey(key);
    try {
      await updatePerfumeBranchStock(perfumeId, branchId, Math.max(0, Math.floor(nextQty)));
      setDraftStockValues((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    } catch {
      onNotify('Stock Update Failed', 'Could not update store stock count.');
    } finally {
      setSavingStockKey(null);
    }
  };

  const filteredSales = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return posSales.filter((s) => {
      if (ledgerTimeframe === 'today' && s.createdAtMs < todayStartMs) return false;
      if (ledgerBranch !== 'all' && s.branchId !== ledgerBranch) return false;
      if (ledgerSource !== 'all' && s.source !== ledgerSource) return false;
      if (!q) return true;
      return (
        (s.customerName ?? '').toLowerCase().includes(q) ||
        (s.customerPhone ?? '').toLowerCase().includes(q) ||
        (s.discountCode ?? '').toLowerCase().includes(q) ||
        s.actorEmail.toLowerCase().includes(q) ||
        s.customerNote.toLowerCase().includes(q) ||
        (s.paymentRef ?? '').toLowerCase().includes(q) ||
        s.items.some((it) => it.productName.toLowerCase().includes(q))
      );
    });
  }, [posSales, ledgerTimeframe, ledgerBranch, ledgerSource, ledgerSearch, todayStartMs]);

  useEffect(() => {
    setStockPage(1);
  }, [stockSearch]);

  useEffect(() => {
    setSalesPage(1);
  }, [ledgerTimeframe, ledgerBranch, ledgerSource, ledgerSearch]);

  const {
    pageItems: paginatedStockPerfumes,
    safePage: safeStockPage,
  } = useMemo(
    () => paginateItems(filteredStockPerfumes, stockPage, stockPageSize),
    [filteredStockPerfumes, stockPage, stockPageSize]
  );

  const {
    pageItems: paginatedSales,
    safePage: safeSalesPage,
  } = useMemo(
    () => paginateItems(filteredSales, salesPage, salesPageSize),
    [filteredSales, salesPage, salesPageSize]
  );

  return (
    <div className="space-y-6">
      {/* 1. Today's Revenue & Store Stock KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[#0A0A0A] text-white rounded-2xl p-4 sm:p-5 space-y-1.5">
          <div className="flex items-center justify-between text-white/70 text-[11px] font-semibold uppercase tracking-wider">
            <span>Made Today (All Stores)</span>
            <TrendingUp className="w-4 h-4 text-[#FACC15]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums text-[#FACC15]">
            {formatPrice(stats.totalToday)}
          </p>
          <p className="text-[11px] text-white/70">
            {stats.totalCountToday} order{stats.totalCountToday === 1 ? '' : 's'} · In-Store{' '}
            {formatPrice(stats.inStoreToday)} · Online {formatPrice(stats.onlineToday)}
          </p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-1.5">
          <div className="flex items-center justify-between text-[#525252] text-[11px] font-semibold uppercase tracking-wider">
            <span>Manzini Today</span>
            <Store className="w-4 h-4 text-[#0A0A0A]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums text-[#0A0A0A]">
            {formatPrice(stats.manziniToday)}
          </p>
          <p className="text-[11px] text-[#525252]">
            {stats.manziniCountToday} sale{stats.manziniCountToday === 1 ? '' : 's'} · Stock:{' '}
            <strong className="text-[#0A0A0A]">{stats.manziniUnits} units</strong> (
            {formatPrice(stats.manziniValue)})
          </p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-1.5">
          <div className="flex items-center justify-between text-[#525252] text-[11px] font-semibold uppercase tracking-wider">
            <span>Mbabane Today</span>
            <Store className="w-4 h-4 text-[#0A0A0A]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums text-[#0A0A0A]">
            {formatPrice(stats.mbabaneToday)}
          </p>
          <p className="text-[11px] text-[#525252]">
            {stats.mbabaneCountToday} sale{stats.mbabaneCountToday === 1 ? '' : 's'} · Stock:{' '}
            <strong className="text-[#0A0A0A]">{stats.mbabaneUnits} units</strong> (
            {formatPrice(stats.mbabaneValue)})
          </p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-1.5">
          <div className="flex items-center justify-between text-[#525252] text-[11px] font-semibold uppercase tracking-wider">
            <span>Total Stock Value</span>
            <Package className="w-4 h-4 text-[#0A0A0A]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums text-[#0A0A0A]">
            {formatPrice(stats.manziniValue + stats.mbabaneValue)}
          </p>
          <p className="text-[11px] text-[#525252]">
            {stats.manziniUnits + stats.mbabaneUnits} total tracked bottles across both stores
          </p>
        </div>
      </div>

      {/* 2. In-Store Point of Sale (POS) Checkout */}
      <section className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E5E5] pb-4">
          <div>
            <h2 className="text-lg font-bold text-[#0A0A0A] flex items-center gap-2">
              <ShoppingBag className="w-5 h-5" />
              <span>In-Store Point of Sale (POS)</span>
            </h2>
            <p className="text-xs text-[#525252]">
              Ring up an in-store sale for Manzini or Mbabane — automatically deducts store stock and updates today&apos;s revenue.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {siteConfig.branches.map((branch) => {
              const active = posBranch === branch.id;
              return (
                <button
                  key={branch.id}
                  type="button"
                  onClick={() => setPosBranch(branch.id)}
                  className={`px-4 py-2 rounded-full text-xs font-semibold uppercase tracking-wider border transition-colors ${
                    active
                      ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                      : 'bg-[#F6F6F7] text-[#0A0A0A] border-[#D4D4D4] hover:border-[#0A0A0A]'
                  }`}
                >
                  {branch.city} Store
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Item Picker */}
          <div className="lg:col-span-7 space-y-3">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#0A0A0A]">
              Add Perfume to Sale
            </label>
            <SearchablePerfumeSelect
              options={posPerfumeOptions}
              value={selectedPerfumeId}
              onChange={handleSelectPosPerfume}
              placeholder="Select perfume for sale..."
              searchPlaceholder="Search perfume by name or brand..."
              ariaLabel="Select perfume for POS sale"
            />

            {selectedPerfume && (
              <div className="space-y-3">
                <div className="p-3.5 bg-[#F6F6F7] border border-[#E5E5E5] rounded-xl flex flex-wrap items-end gap-3">
                  <div className="min-w-[120px] flex-1">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#525252] mb-1">
                      Bottle Size
                    </label>
                    <select
                      value={selectedSize}
                      onChange={(e) => {
                        setSelectedSize(e.target.value);
                        setCustomInukaStockPrice('');
                      }}
                      className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-lg text-xs text-[#0A0A0A]"
                    >
                      {selectedPerfume.sizes.map((s) => (
                        <option key={s.size} value={s.size}>
                          {s.size} ({s.price !== null ? formatPrice(s.price) : 'Unpriced'})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="w-24">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#525252] mb-1">
                      Qty
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={selectedQty}
                      onChange={(e) => setSelectedQty(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-lg text-xs text-[#0A0A0A]"
                    />
                  </div>

                  <div className="text-xs text-[#525252] pb-2">
                    <span>{posBranch === 'mbabane' ? 'Mbabane' : 'Manzini'} Stock: </span>
                    <strong className="text-[#0A0A0A]">
                      {selectedPerfume.branchStock?.[posBranch] ?? 'Not set'}
                    </strong>
                  </div>

                  <button
                    type="button"
                    disabled={!canAddSelectedItem}
                    onClick={handleAddItemToTicket}
                    className="px-4 py-2 rounded-full bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold uppercase tracking-wider inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {usingInukaMemberStockPrice && !memberCodeUnlocked
                        ? 'Enter Member Code First'
                        : usingInukaMemberStockPrice && resolvedMemberStockUnitPrice === null
                          ? 'Enter Stock Price'
                          : `Add (${formatPrice(selectedSizePrice * selectedQty)})`}
                    </span>
                  </button>
                </div>

                {/* Inuka Product Member Stock Price Gate (ONLY shown for Inuka products) */}
                {selectedIsInuka && (
                  <div className="p-3.5 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-[#0A0A0A] flex items-center gap-1.5">
                          <KeyRound className="w-3.5 h-3.5 text-[#92400E]" />
                          <span>Inuka Product Pricing Check</span>
                        </p>
                        <p className="text-[11px] text-[#78350F]">
                          Ask the customer for their Inuka Member Code before quoting or applying Member Stock Price.
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setInukaPriceTier('retail')}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                            inukaPriceTier === 'retail'
                              ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                              : 'bg-white text-[#525252] border-[#D4D4D4]'
                          }`}
                        >
                          Retail ({formatPrice(selectedRegularPrice)})
                        </button>
                        <button
                          type="button"
                          onClick={() => setInukaPriceTier('inuka-member-stock')}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                            inukaPriceTier === 'inuka-member-stock'
                              ? 'bg-[#92400E] text-white border-[#92400E]'
                              : 'bg-white text-[#92400E] border-[#FCD34D]'
                          }`}
                        >
                          Member Stock Price
                        </button>
                      </div>
                    </div>

                    {usingInukaMemberStockPrice && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#FDE68A]">
                        <div>
                          <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78350F] mb-1">
                            Customer Inuka Member Code *
                          </label>
                          <input
                            type="text"
                            maxLength={40}
                            value={inukaMemberCode}
                            onChange={(e) => setInukaMemberCode(e.target.value)}
                            placeholder="e.g. INU48210"
                            className="w-full px-3 py-2 bg-white border border-[#F59E0B] rounded-lg text-xs font-mono uppercase text-[#0A0A0A]"
                          />
                        </div>

                        {!memberCodeUnlocked ? (
                          <div className="flex items-center gap-2 bg-white border border-[#FDE68A] rounded-lg px-3 py-2 text-xs text-[#78350F]">
                            <Lock className="w-4 h-4 text-[#B45309] shrink-0" />
                            <span>
                              Member Stock Price stays hidden until an Inuka Member Code (min 3 characters) is entered.
                            </span>
                          </div>
                        ) : configuredInukaStockPrice !== null ? (
                          <div className="bg-white border border-[#BBF7D0] rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                            <div>
                              <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#166534]">
                                Stock Price Unlocked ({selectedSize})
                              </span>
                              <span className="text-sm font-bold text-[#166534] tabular-nums">
                                {formatPrice(configuredInukaStockPrice)}
                              </span>
                            </div>
                            <span className="text-[11px] font-mono font-semibold text-[#166534]">
                              {normalizeInukaMemberCode(inukaMemberCode)}
                            </span>
                          </div>
                        ) : (
                          <div>
                            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78350F] mb-1">
                              Stock Price for {selectedSize} (E) *
                            </label>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={customInukaStockPrice}
                              onChange={(e) => setCustomInukaStockPrice(e.target.value)}
                              placeholder="Enter member stock price"
                              className="w-full px-3 py-2 bg-white border border-[#F59E0B] rounded-lg text-xs tabular-nums text-[#0A0A0A]"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Ticket Items */}
            {ticketItems.length === 0 ? (
              <div className="p-6 border border-dashed border-[#D4D4D4] rounded-xl text-center text-xs text-[#737373]">
                Search and add perfumes above to build an in-store sale ticket.
              </div>
            ) : (
              <div className="space-y-2">
                {ticketItems.map((item) => {
                  const isMemberLine = item.priceTier === 'inuka-member-stock';
                  return (
                    <div
                      key={`${item.productId}-${item.size}-${item.priceTier ?? 'retail'}`}
                      className="p-3 bg-[#F6F6F7] border border-[#E5E5E5] rounded-xl flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#0A0A0A] truncate">
                          {item.productName}
                          {isMemberLine && (
                            <span className="ml-2 text-[10px] font-bold uppercase tracking-wider text-[#92400E]">
                              · Inuka Member Stock Price
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-[#525252]">
                          {item.size} · {formatPrice(item.unitPrice)} each
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-semibold px-2 py-1 bg-white border border-[#E5E5E5] rounded-lg tabular-nums">
                          × {item.quantity}
                        </span>
                        <span className="text-sm font-bold text-[#0A0A0A] tabular-nums w-20 text-right">
                          {formatPrice(item.lineTotal)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setTicketItems((prev) =>
                              prev.filter(
                                (x) =>
                                  !(
                                    x.productId === item.productId &&
                                    x.size === item.size &&
                                    (x.priceTier ?? 'retail') === (item.priceTier ?? 'retail')
                                  )
                              )
                            )
                          }
                          aria-label="Remove item"
                          className="p-1.5 text-[#737373] hover:text-[#DC2626]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Payment & Complete Sale */}
          <div className="lg:col-span-5 bg-[#F6F6F7] border border-[#E5E5E5] rounded-2xl p-4 space-y-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#0A0A0A] mb-2">
                Payment Method
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2">
                {PAYMENT_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = posPaymentMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPosPaymentMethod(opt.id)}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        active
                          ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                          : 'bg-white text-[#0A0A0A] border-[#D4D4D4] hover:border-[#0A0A0A]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-[#E5E5E5]">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#0A0A0A] flex items-center gap-1.5">
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Shop Customer (Optional)</span>
                </p>
                {shopCustomers.length > 0 && (
                  <select
                    value=""
                    onChange={(e) => {
                      const picked = shopCustomers.find((c) => c.id === e.target.value);
                      if (picked) {
                        setPosCustomerName(picked.fullName);
                        setPosCustomerPhone(formatWhatsAppDisplay(picked.whatsappNumber));
                      }
                    }}
                    aria-label="Pick existing customer"
                    className="max-w-[170px] px-2.5 py-1 bg-white border border-[#D4D4D4] rounded-lg text-[11px] text-[#0A0A0A]"
                  >
                    <option value="">Returning customer...</option>
                    {shopCustomers.slice(0, 60).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName} ({formatWhatsAppDisplay(c.whatsappNumber)})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  maxLength={120}
                  value={posCustomerName}
                  onChange={(e) => setPosCustomerName(e.target.value)}
                  placeholder="Customer name"
                  className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A]"
                />
                <input
                  type="tel"
                  maxLength={32}
                  value={posCustomerPhone}
                  onChange={(e) => setPosCustomerPhone(e.target.value)}
                  placeholder="WhatsApp e.g. 7612 3456"
                  className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A]"
                />
              </div>

              {posCustomerName.trim() && normalizeWhatsAppDigits(posCustomerPhone).length >= 6 && (
                <label className="flex items-center gap-2 text-[11px] text-[#525252] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveCustomerToList}
                    onChange={(e) => setSaveCustomerToList(e.target.checked)}
                    className="rounded border-[#D4D4D4]"
                  />
                  <span>Save customer for Thank-You &amp; Specials WhatsApp alerts</span>
                </label>
              )}

              <input
                type="text"
                value={posCustomerNote}
                onChange={(e) => setPosCustomerNote(e.target.value)}
                placeholder="Receipt note or extra info (optional)..."
                className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A]"
              />
            </div>

            {/* Discount / Promo Code */}
            <div className="space-y-2 pt-2 border-t border-[#E5E5E5]">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="pos-discount-code"
                  className="text-xs font-semibold uppercase tracking-wider text-[#0A0A0A] flex items-center gap-1.5"
                >
                  <Tag className="w-3.5 h-3.5" />
                  <span>Discount Code (Optional)</span>
                </label>
                {activeCouponsList.length > 0 && (
                  <select
                    value=""
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val) {
                        void handleApplyDiscountCode(val);
                      }
                    }}
                    aria-label="Pick active discount code"
                    className="max-w-[165px] px-2.5 py-1 bg-white border border-[#D4D4D4] rounded-lg text-[11px] text-[#0A0A0A]"
                  >
                    <option value="">Active codes...</option>
                    {activeCouponsList.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} (
                        {c.discountType === 'percentage'
                          ? `${c.discountValue}% off`
                          : `${formatPrice(c.discountValue)} off`}
                        )
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {activeDiscount.code ? (
                <div className="p-2.5 bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#166534] flex flex-wrap items-center gap-1.5">
                        <span className="font-mono uppercase">{activeDiscount.code}</span>
                        <span className="font-medium text-[#15803D]">
                          · {activeDiscount.label}
                        </span>
                      </p>
                      {activeDiscount.discountAmount > 0 ? (
                        <p className="text-[11px] font-semibold text-[#166534] tabular-nums">
                          Saving -{formatPrice(activeDiscount.discountAmount)}
                        </p>
                      ) : activeDiscount.warning ? (
                        <p className="text-[11px] text-[#B45309]">{activeDiscount.warning}</p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={handleClearDiscountCode}
                      aria-label="Remove discount code"
                      className="px-2.5 py-1 rounded-full bg-white border border-[#BBF7D0] text-[11px] font-semibold text-[#166534] hover:border-[#166534] shrink-0"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <input
                    id="pos-discount-code"
                    type="text"
                    maxLength={32}
                    value={discountCodeInput}
                    onChange={(e) => {
                      setDiscountCodeInput(e.target.value.toUpperCase());
                      if (discountFeedback) setDiscountFeedback(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleApplyDiscountCode();
                      }
                    }}
                    placeholder="Enter promo or referral code..."
                    className="flex-1 min-w-0 px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs font-mono uppercase text-[#0A0A0A] placeholder:font-sans placeholder:normal-case"
                  />
                  <button
                    type="button"
                    disabled={!discountCodeInput.trim() || checkingDiscountCode}
                    onClick={() => void handleApplyDiscountCode()}
                    className="px-4 py-2 rounded-xl bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold uppercase tracking-wider shrink-0"
                  >
                    {checkingDiscountCode ? 'Checking...' : 'Apply'}
                  </button>
                </div>
              )}

              {discountFeedback && (
                <p className="text-[11px] font-medium text-[#DC2626]">{discountFeedback}</p>
              )}
            </div>

            <div className="pt-2 border-t border-[#E5E5E5] space-y-1.5">
              {activeDiscount.discountAmount > 0 && (
                <>
                  <div className="flex items-baseline justify-between text-xs text-[#525252]">
                    <span>Items Subtotal</span>
                    <span className="tabular-nums font-medium">
                      {formatPrice(ticketSubtotal)}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between text-xs font-semibold text-[#166534]">
                    <span>Discount ({activeDiscount.code})</span>
                    <span className="tabular-nums">
                      -{formatPrice(activeDiscount.discountAmount)}
                    </span>
                  </div>
                </>
              )}
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#525252]">
                  Sale Total ({posBranch === 'mbabane' ? 'Mbabane' : 'Manzini'})
                </span>
                <span className="text-2xl font-bold text-[#0A0A0A] tabular-nums">
                  {formatPrice(ticketTotal)}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={ticketItems.length === 0 || submittingSale}
              onClick={handleCompletePosSale}
              className="w-full py-3.5 px-5 rounded-full bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Check className="w-4 h-4 text-[#FACC15]" />
              <span>
                {submittingSale
                  ? 'Recording Sale...'
                  : `Complete Sale · ${formatPrice(ticketTotal)}`}
              </span>
            </button>

            {lastCompletedThankYou && (
              <div className="p-3 bg-[#DCFCE7] border border-[#BBF7D0] rounded-xl space-y-2">
                <p className="text-xs font-semibold text-[#166534]">
                  Sale saved for {lastCompletedThankYou.fullName}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const msg = buildPersonalizedCustomerMessage(
                        'Hi {first_name}, thank you so much for shopping at AuraHut Co. ({branch}) today! We hope you love your {perfume}. Reply anytime if you need a refill or new scent!',
                        {
                          fullName: lastCompletedThankYou.fullName,
                          preferredBranch: lastCompletedThankYou.branchId,
                          lastPurchasedPerfume: lastCompletedThankYou.perfumeSummary,
                        }
                      );
                      const url = createWhatsAppUrl(msg, lastCompletedThankYou.whatsappDigits);
                      if (url) {
                        openExternalUrl(url);
                        if (lastCompletedThankYou.customerId) {
                          void markCustomerMessaged(lastCompletedThankYou.customerId);
                        }
                      }
                    }}
                    className="px-3 py-1.5 rounded-full bg-[#166534] text-white text-[11px] font-semibold inline-flex items-center gap-1.5 hover:bg-[#14532D]"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Send Thank-You WhatsApp</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLastCompletedThankYou(null)}
                    className="text-[11px] text-[#166534] underline"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 3. Store Stock Levels (Manzini & Mbabane) */}
      <section className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#0A0A0A]">
              Store Stock Levels (Manzini &amp; Mbabane)
            </h2>
            <p className="text-xs text-[#525252]">
              Set or adjust bottle counts per store. In-store POS sales and online orders automatically reduce these numbers.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: 'All Perfumes' },
                { id: 'tracked', label: 'Tracked Stock' },
                { id: 'low', label: 'Low Stock (≤ 2)' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStockFilter(f.id)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-semibold uppercase tracking-wider border ${
                  stockFilter === f.id
                    ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                    : 'bg-[#F6F6F7] text-[#525252] border-[#D4D4D4]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#737373] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={stockSearch}
            onChange={(e) => setStockSearch(e.target.value)}
            placeholder="Search perfume stock by name or brand..."
            className="w-full pl-10 pr-4 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A]"
          />
        </div>

        <div className="border border-[#E5E5E5] rounded-xl overflow-hidden">
          <div className="divide-y divide-[#E5E5E5] max-h-[440px] overflow-y-auto">
            {paginatedStockPerfumes.map((p) => {
            const refPrice = getReferenceUnitPrice(p);
            const mzQty = p.branchStock?.manzini ?? 0;
            const mbQty = p.branchStock?.mbabane ?? 0;
            const mzKey = `${p.id}:manzini`;
            const mbKey = `${p.id}:mbabane`;
            const mzDraft = draftStockValues[mzKey] ?? String(mzQty);
            const mbDraft = draftStockValues[mbKey] ?? String(mbQty);

            return (
              <div
                key={p.id}
                className="p-3 sm:px-4 bg-white flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#0A0A0A] truncate">
                    {p.name}{' '}
                    <span className="text-xs font-normal text-[#737373]">· {p.brand}</span>
                  </p>
                  <p className="text-[11px] text-[#525252]">
                    Ref Price: {formatPrice(refPrice)} · Combined Value:{' '}
                    <strong className="text-[#0A0A0A]">
                      {formatPrice((mzQty + mbQty) * refPrice)}
                    </strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  {/* Manzini Counter */}
                  <div className="flex items-center gap-1.5 bg-[#F6F6F7] border border-[#E5E5E5] rounded-xl px-2.5 py-1.5">
                    <span className="text-[11px] font-semibold text-[#525252] mr-1">
                      Manzini:
                    </span>
                    <button
                      type="button"
                      disabled={savingStockKey === mzKey || mzQty <= 0}
                      onClick={() => void handleCommitStock(p.id, 'manzini', mzQty - 1)}
                      className="w-6 h-6 rounded-md bg-white border border-[#D4D4D4] flex items-center justify-center hover:border-[#0A0A0A] disabled:opacity-40"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <input
                      type="number"
                      min={0}
                      value={mzDraft}
                      onChange={(e) =>
                        setDraftStockValues((prev) => ({ ...prev, [mzKey]: e.target.value }))
                      }
                      onBlur={() => {
                        const parsed = Number(mzDraft);
                        if (Number.isFinite(parsed) && parsed !== mzQty) {
                          void handleCommitStock(p.id, 'manzini', parsed);
                        }
                      }}
                      className="w-12 text-center text-xs font-bold bg-white border border-[#D4D4D4] rounded-md py-1 tabular-nums"
                    />
                    <button
                      type="button"
                      disabled={savingStockKey === mzKey}
                      onClick={() => void handleCommitStock(p.id, 'manzini', mzQty + 1)}
                      className="w-6 h-6 rounded-md bg-white border border-[#D4D4D4] flex items-center justify-center hover:border-[#0A0A0A] disabled:opacity-40"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Mbabane Counter */}
                  <div className="flex items-center gap-1.5 bg-[#F6F6F7] border border-[#E5E5E5] rounded-xl px-2.5 py-1.5">
                    <span className="text-[11px] font-semibold text-[#525252] mr-1">
                      Mbabane:
                    </span>
                    <button
                      type="button"
                      disabled={savingStockKey === mbKey || mbQty <= 0}
                      onClick={() => void handleCommitStock(p.id, 'mbabane', mbQty - 1)}
                      className="w-6 h-6 rounded-md bg-white border border-[#D4D4D4] flex items-center justify-center hover:border-[#0A0A0A] disabled:opacity-40"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <input
                      type="number"
                      min={0}
                      value={mbDraft}
                      onChange={(e) =>
                        setDraftStockValues((prev) => ({ ...prev, [mbKey]: e.target.value }))
                      }
                      onBlur={() => {
                        const parsed = Number(mbDraft);
                        if (Number.isFinite(parsed) && parsed !== mbQty) {
                          void handleCommitStock(p.id, 'mbabane', parsed);
                        }
                      }}
                      className="w-12 text-center text-xs font-bold bg-white border border-[#D4D4D4] rounded-md py-1 tabular-nums"
                    />
                    <button
                      type="button"
                      disabled={savingStockKey === mbKey}
                      onClick={() => void handleCommitStock(p.id, 'mbabane', mbQty + 1)}
                      className="w-6 h-6 rounded-md bg-white border border-[#D4D4D4] flex items-center justify-center hover:border-[#0A0A0A] disabled:opacity-40"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
          </div>
          <AdminPaginationBar
            currentPage={safeStockPage}
            totalItems={filteredStockPerfumes.length}
            pageSize={stockPageSize}
            onPageChange={setStockPage}
            itemLabel="perfumes"
            pageSizeOptions={[25, 50, 100]}
            onPageSizeChange={setStockPageSize}
          />
        </div>
      </section>

      {/* 4. Today's Sales & Online Orders Ledger */}
      <section className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#0A0A0A]">
              Sales Ledger (In-Store &amp; Online)
            </h2>
            <p className="text-xs text-[#525252]">
              {filteredSales.length.toLocaleString()} matching of {posSales.length.toLocaleString()} total recorded sales across stores.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSalesImportOpen(true)}
              className="px-3.5 py-1.5 rounded-full bg-[#0A0A0A] text-white hover:bg-[#262626] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Database className="w-3.5 h-3.5 text-[#FACC15]" />
              <span>Import from Arabian Hut</span>
            </button>
            <select
              value={ledgerTimeframe}
              onChange={(e) => {
                setLedgerTimeframe(e.target.value as 'today' | 'all');
                setSalesPage(1);
              }}
              className="px-3 py-1.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-full text-xs font-semibold text-[#0A0A0A]"
            >
              <option value="today">Today</option>
              <option value="all">All Time</option>
            </select>
            <select
              value={ledgerBranch}
              onChange={(e) => {
                setLedgerBranch(e.target.value as 'all' | SaleBranchId);
                setSalesPage(1);
              }}
              className="px-3 py-1.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-full text-xs font-semibold text-[#0A0A0A]"
            >
              <option value="all">All Stores</option>
              <option value="manzini">Manzini</option>
              <option value="mbabane">Mbabane</option>
              <option value="mhlaleni">Mhlaleni (Closed)</option>
            </select>
            <select
              value={ledgerSource}
              onChange={(e) => {
                setLedgerSource(e.target.value as 'all' | 'in-store' | 'online');
                setSalesPage(1);
              }}
              className="px-3 py-1.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-full text-xs font-semibold text-[#0A0A0A]"
            >
              <option value="all">All Channels</option>
              <option value="in-store">In-Store POS</option>
              <option value="online">Online Orders</option>
            </select>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#737373] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={ledgerSearch}
            onChange={(e) => {
              setLedgerSearch(e.target.value);
              setSalesPage(1);
            }}
            placeholder="Search sales by customer, phone, perfume, teller, or reference..."
            className="w-full pl-10 pr-4 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
          />
        </div>

        {posSalesLoading ? (
          <div className="py-10 text-center text-xs text-[#737373] flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>Loading sales ledger...</span>
          </div>
        ) : filteredSales.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#737373] border border-dashed border-[#D4D4D4] rounded-xl space-y-2">
            <p>No sales recorded for the selected filters yet.</p>
            {ledgerTimeframe === 'today' && posSales.length > 0 && (
              <button
                type="button"
                onClick={() => setLedgerTimeframe('all')}
                className="px-3 py-1.5 rounded-full border border-[#D4D4D4] bg-white text-[#0A0A0A] font-semibold hover:border-[#0A0A0A]"
              >
                View All {posSales.length.toLocaleString()} Historical Sales
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {paginatedSales.map((sale) => {
              const isCancelled = sale.status === 'cancelled';
              const isLegacyImported = sale.id.startsWith('aph-sale-') || sale.branchId === 'mhlaleni';
              return (
                <div
                  key={sale.id}
                  className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isCancelled
                      ? 'bg-[#FEF2F2]/60 border-[#FECACA] opacity-75'
                      : 'bg-[#F6F6F7] border-[#E5E5E5]'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-white text-[10px] font-bold uppercase tracking-wider ${
                          sale.branchId === 'mhlaleni' ? 'bg-[#B45309]' : 'bg-[#0A0A0A]'
                        }`}
                      >
                        {formatSaleBranchLabel(sale.branchId)}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                          sale.source === 'in-store'
                            ? 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]'
                            : 'bg-[#DBEAFE] text-[#1E40AF] border-[#BFDBFE]'
                        }`}
                      >
                        {sale.source === 'in-store' ? 'In-Store POS' : 'Online'}
                      </span>
                      <span className="text-[11px] font-semibold uppercase text-[#525252]">
                        {sale.paymentMethod.toUpperCase()}
                      </span>
                      {sale.inukaMemberCode && (
                        <span className="text-[11px] font-mono font-semibold text-[#92400E]">
                          · Inuka Member: {sale.inukaMemberCode}
                        </span>
                      )}
                      {sale.salePV && sale.salePV > 0 && (
                        <span className="text-[11px] font-semibold text-[#92400E]">
                          · {sale.salePV} PV
                        </span>
                      )}
                      {(sale.discountCode || (sale.discountAmount && sale.discountAmount > 0)) && (
                        <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] text-[10px] font-bold uppercase tracking-wider">
                          {sale.discountCode ? `Code: ${sale.discountCode}` : 'Discount'}
                          {sale.discountAmount && sale.discountAmount > 0
                            ? ` (-${formatPrice(sale.discountAmount)})`
                            : ''}
                        </span>
                      )}
                      <span className="text-[11px] text-[#737373]">
                        {new Date(sale.createdAtMs).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-[#0A0A0A]">
                      {sale.items
                        .map((it) => {
                          const memberTag =
                            it.priceTier === 'inuka-member-stock' ? ' [Member Stock]' : '';
                          return `${it.productName} (${it.size}${memberTag}) × ${it.quantity}`;
                        })
                        .join(', ')}
                    </p>
                    {(sale.customerName || sale.customerPhone) && (
                      <p className="text-[11px] font-medium text-[#0A0A0A]">
                        Customer: {sale.customerName || 'Walk-in'}
                        {sale.customerPhone ? ` · ${formatWhatsAppDisplay(sale.customerPhone)}` : ''}
                      </p>
                    )}
                    {sale.customerNote && (
                      <p className="text-[11px] text-[#525252]">Note: {sale.customerNote}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span
                      className={`text-base font-bold tabular-nums ${
                        isCancelled ? 'line-through text-[#991B1B]' : 'text-[#0A0A0A]'
                      }`}
                    >
                      {formatPrice(sale.totalAmount)}
                    </span>
                    {sale.popUrl && (
                      <button
                        type="button"
                        onClick={() => setViewingPopSale(sale)}
                        className="px-2.5 py-1.5 rounded-full bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534] hover:bg-[#DCFCE7] text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <FileImage className="w-3.5 h-3.5" />
                        <span>POP</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void updatePosSaleStatus(
                          sale.id,
                          isCancelled ? 'completed' : 'cancelled'
                        )
                      }
                      className="px-3 py-1.5 rounded-full border border-[#D4D4D4] bg-white hover:border-[#0A0A0A] text-[11px] font-semibold text-[#0A0A0A]"
                    >
                      {isCancelled
                        ? 'Restore Sale'
                        : isLegacyImported
                          ? 'Mark Cancelled'
                          : 'Cancel & Restore Stock'}
                    </button>
                  </div>
                </div>
              );
            })}

            <AdminPaginationBar
              currentPage={safeSalesPage}
              totalItems={filteredSales.length}
              pageSize={salesPageSize}
              onPageChange={setSalesPage}
              itemLabel="sales"
              pageSizeOptions={[25, 50, 100]}
              onPageSizeChange={setSalesPageSize}
              className="rounded-xl border border-[#E5E5E5]"
            />
          </div>
        )}
      </section>

      {/* Arabian Perfume Hut Sales Import Modal */}
      <ArabianSalesImportModal
        open={salesImportOpen}
        existingCount={posSales.length}
        onClose={() => setSalesImportOpen(false)}
        onImport={importPosSales}
        onNotify={onNotify}
      />

      {/* In-App Sale Proof of Payment Viewer */}
      {viewingPopSale && viewingPopSale.popUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setViewingPopSale(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Sale Proof of Payment"
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-[#E5E5E5] rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl"
          >
            <div className="px-5 py-3.5 bg-[#0A0A0A] text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold truncate">
                  Sale POP · {viewingPopSale.customerName || 'Walk-in Customer'}
                </h3>
                <p className="text-[11px] text-white/70">
                  {formatPrice(viewingPopSale.totalAmount)} ·{' '}
                  {new Date(viewingPopSale.createdAtMs).toLocaleString()} ·{' '}
                  {formatSaleBranchLabel(viewingPopSale.branchId)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingPopSale(null)}
                aria-label="Close receipt viewer"
                className="p-1.5 text-white/70 hover:text-white rounded-full"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1 bg-[#F6F6F7] flex flex-col items-center justify-center gap-3">
              <img
                src={viewingPopSale.popUrl}
                alt={`Proof of payment for sale ${viewingPopSale.id}`}
                className="max-h-[64vh] w-auto object-contain rounded-xl border border-[#E5E5E5] bg-white"
              />
            </div>
            <div className="px-5 py-3 bg-white border-t border-[#E5E5E5] flex items-center justify-between gap-2">
              <a
                href={viewingPopSale.popUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 rounded-full border border-[#D4D4D4] hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Original File</span>
              </a>
              <button
                type="button"
                onClick={() => setViewingPopSale(null)}
                className="px-4 py-2 rounded-full bg-[#0A0A0A] text-white hover:bg-[#262626] text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
