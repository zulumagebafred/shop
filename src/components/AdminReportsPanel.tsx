import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Building2,
  Calendar,
  ChevronDown,
  ChevronUp,
  Download,
  KeyRound,
  Landmark,
  Lock,
  PackageCheck,
  Receipt,
  RefreshCw,
  Share2,
  ShoppingBag,
  TrendingUp,
  Unlock,
  Users,
  Wallet,
} from 'lucide-react';
import { siteConfig } from '../config/siteConfig';
import { useStore } from '../context/StoreContext';
import { BranchId, ExpenseBranchScope, ExpenseCategory, FinanceScope } from '../types/fragrance';
import { isInukaFragrance, isPosSaleItemInuka } from '../utils/inuka';
import {
  DonutSlice,
  InteractiveDonutChart,
  MonthlyChartDatum,
  MonthlyComparisonBarChart,
} from './ReportCharts';

export type ReportTargetTab =
  | 'pos'
  | 'perfumes'
  | 'stock-purchases'
  | 'banking'
  | 'expenses'
  | 'assets'
  | 'payroll'
  | 'referrals';

interface AdminReportsPanelProps {
  onNavigateTab: (tab: ReportTargetTab) => void;
  onNotify: (title: string, subtitle: string) => void;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  'Rent & Utilities': '#0A0A0A',
  'Stock Restock': '#D97706',
  'Salaries & Payroll': '#2563EB',
  'Marketing & Influencers': '#9333EA',
  'Delivery & Fuel': '#0D9488',
  'Packaging & Bottles': '#EA580C',
  'Bank Fees & Tax': '#DC2626',
  'Equipment & Repairs': '#4F46E5',
  Other: '#64748B',
};

function getDateYearMonth(dateStr: string | undefined, fallbackMs: number): {
  year: number;
  month: number;
  ym: string;
} {
  if (dateStr && /^\d{4}-\d{2}/.test(dateStr)) {
    const year = Number(dateStr.slice(0, 4));
    const month = Number(dateStr.slice(5, 7));
    if (year > 2000 && month >= 1 && month <= 12) {
      return { year, month, ym: `${year}-${String(month).padStart(2, '0')}` };
    }
  }
  const d = new Date(fallbackMs || Date.now());
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  return { year, month, ym: `${year}-${String(month).padStart(2, '0')}` };
}

function getPayPeriodParts(payPeriod: string, fallbackMs: number) {
  if (/^\d{4}-\d{2}$/.test(payPeriod)) {
    return {
      year: Number(payPeriod.slice(0, 4)),
      month: Number(payPeriod.slice(5, 7)),
      ym: payPeriod,
    };
  }
  return getDateYearMonth(undefined, fallbackMs);
}

function matchesScopeFilter(
  scope: FinanceScope | ExpenseBranchScope,
  branchFilter: 'all' | BranchId
): boolean {
  if (branchFilter === 'all') return true;
  return scope === branchFilter;
}

function formatMoney(amount: number, mode: 'easy' | 'exact'): string {
  const sym = siteConfig.currency.symbol;
  if (!Number.isFinite(amount)) return `${sym}0`;
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';

  if (mode === 'easy') {
    if (abs >= 1_000_000) {
      return `${sign}${sym}${(abs / 1_000_000).toFixed(2)}M`;
    }
    if (abs >= 100_000) {
      return `${sign}${sym}${(abs / 1_000).toFixed(1)}k`;
    }
    if (abs >= 10_000) {
      return `${sign}${sym}${Math.round(abs).toLocaleString('en-US')}`;
    }
    return `${sign}${sym}${abs.toLocaleString('en-US', {
      minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    })}`;
  }

  return `${sign}${sym}${abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatCount(val: number): string {
  return Math.round(val || 0).toLocaleString('en-US');
}

export const AdminReportsPanel: React.FC<AdminReportsPanelProps> = ({
  onNavigateTab,
  onNotify,
}) => {
  const {
    perfumes,
    posSales,
    stockPurchases,
    businessExpenses,
    bankAccounts,
    bankTransactions,
    payrollRuns,
    employees,
    referralSales,
    companyAssets,
    yearClosures,
    operationsLoading,
  } = useStore();

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentYm = `${currentYear}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedMonthYm, setSelectedMonthYm] = useState<string>(currentYm);
  const [selectedQuarter, setSelectedQuarter] = useState<'all' | 1 | 2 | 3 | 4>('all');
  const [branchFilter, setBranchFilter] = useState<'all' | BranchId>('all');
  const [numberMode, setNumberMode] = useState<'easy' | 'exact'>('easy');
  const [pieScope, setPieScope] = useState<'year' | 'month'>('year');
  const [channelPieMode, setChannelPieMode] = useState<'shop' | 'channel'>('shop');
  const [mixPieMode, setMixPieMode] = useState<'sizes' | 'expenses'>('sizes');
  const [programScope, setProgramScope] = useState<'year' | 'month'>('year');
  const [refreshStamp, setRefreshStamp] = useState<number>(Date.now());
  const [showDetailedReports, setShowDetailedReports] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('aurahut_reports_detailed_v1') === 'true';
    } catch {
      return false;
    }
  });

  const toggleDetailedReports = () => {
    setShowDetailedReports((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('aurahut_reports_detailed_v1', String(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const fmt = (val: number) => formatMoney(val, numberMode);
  const fmtExact = (val: number) => formatMoney(val, 'exact');

  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear, currentYear - 1]);
    posSales.forEach((s) => years.add(new Date(s.createdAtMs).getFullYear()));
    stockPurchases.forEach((p) =>
      years.add(getDateYearMonth(p.purchaseDate, p.createdAtMs).year)
    );
    businessExpenses.forEach((e) =>
      years.add(getDateYearMonth(e.expenseDate, e.createdAtMs).year)
    );
    bankTransactions.forEach((t) => years.add(getDateYearMonth(t.txDate, t.createdAtMs).year));
    payrollRuns.forEach((r) => years.add(getPayPeriodParts(r.payPeriod, r.createdAtMs).year));
    return Array.from(years)
      .filter((y) => y >= 2020 && y <= 2035)
      .sort((a, b) => b - a);
  }, [
    currentYear,
    posSales,
    stockPurchases,
    businessExpenses,
    bankTransactions,
    payrollRuns,
  ]);

  // Live current balances across bank/savings accounts
  const bankSummary = useMemo(() => {
    const activeAccounts = bankAccounts.filter((a) => a.active);
    let totalSavedBalance = 0;
    for (const acc of activeAccounts) {
      let bal = acc.openingBalance;
      for (const tx of bankTransactions) {
        if (tx.accountId !== acc.id) continue;
        if (tx.type === 'withdrawal') bal -= tx.amount;
        else bal += tx.amount;
      }
      totalSavedBalance += bal;
    }
    return {
      accountCount: activeAccounts.length,
      totalSavedBalance,
    };
  }, [bankAccounts, bankTransactions]);

  const assetsSummary = useMemo(() => {
    let activeCount = 0;
    let totalUnits = 0;
    let totalCurrentValue = 0;
    let totalPurchaseCost = 0;
    for (const a of companyAssets) {
      if (a.condition === 'Retired') continue;
      if (branchFilter !== 'all' && a.branchScope !== branchFilter) continue;
      activeCount += 1;
      totalUnits += a.quantity;
      totalCurrentValue += a.currentValue * a.quantity;
      totalPurchaseCost += a.purchaseCost * a.quantity;
    }
    return {
      activeCount,
      totalUnits,
      totalCurrentValue,
      totalPurchaseCost,
    };
  }, [companyAssets, branchFilter]);

  const selectedYearClosure = useMemo(
    () => yearClosures.find((c) => c.year === selectedYear) ?? null,
    [yearClosures, selectedYear]
  );

  const inukaPerfumeIds = useMemo(() => {
    const ids = new Set<string>();
    for (const p of perfumes) {
      if (isInukaFragrance(p)) ids.add(p.id);
    }
    return ids;
  }, [perfumes]);

  // Compute full financial & sales snapshot for any period filter
  const computePeriodSnapshot = useMemo(() => {
    return (filterFn: (ym: string, year: number) => boolean) => {
      const sales = posSales.filter((s) => {
        if (s.status === 'cancelled') return false;
        if (branchFilter !== 'all' && s.branchId !== branchFilter) return false;
        const { year, ym } = getDateYearMonth(undefined, s.createdAtMs);
        return filterFn(ym, year);
      });

      const purchases = stockPurchases.filter((p) => {
        if (branchFilter !== 'all' && p.branchId !== branchFilter) return false;
        const { year, ym } = getDateYearMonth(p.purchaseDate, p.createdAtMs);
        return filterFn(ym, year);
      });

      const expenses = businessExpenses.filter((e) => {
        if (!matchesScopeFilter(e.branchScope, branchFilter)) return false;
        const { year, ym } = getDateYearMonth(e.expenseDate, e.createdAtMs);
        return filterFn(ym, year);
      });

      const payrolls = payrollRuns.filter((r) => {
        if (r.status !== 'paid') return false;
        if (!matchesScopeFilter(r.branchScope, branchFilter)) return false;
        const { year, ym } = getPayPeriodParts(r.payPeriod, r.createdAtMs);
        return filterFn(ym, year);
      });

      const bankTxs = bankTransactions.filter((t) => {
        if (!matchesScopeFilter(t.branchScope, branchFilter)) return false;
        const { year, ym } = getDateYearMonth(t.txDate, t.createdAtMs);
        return filterFn(ym, year);
      });

      const commissions =
        branchFilter === 'all'
          ? referralSales.filter((rs) => {
              if (rs.commissionStatus === 'cancelled') return false;
              const { year, ym } = getDateYearMonth(undefined, rs.createdAtMs);
              return filterFn(ym, year);
            })
          : [];

      const salesTotal = sales.reduce((acc, s) => acc + s.totalAmount, 0);
      const inStoreSalesTotal = sales
        .filter((s) => s.source === 'in-store')
        .reduce((acc, s) => acc + s.totalAmount, 0);
      const onlineSalesTotal = sales
        .filter((s) => s.source === 'online')
        .reduce((acc, s) => acc + s.totalAmount, 0);

      const totalOrders = sales.length;
      const inStoreOrders = sales.filter((s) => s.source === 'in-store').length;
      const onlineOrders = sales.filter((s) => s.source === 'online').length;

      let soldPerfumes = 0;
      let inukaRevenue = 0;
      let inukaRetailRevenue = 0;
      let inukaMemberStockRevenue = 0;
      let inukaUnitsSold = 0;
      const inukaMemberSaleIds = new Set<string>();
      const inukaMemberCodes = new Set<string>();
      const sizeCounts = {
        s3ml: 0,
        s5ml: 0,
        s6ml: 0,
        s10ml: 0,
        s22ml: 0,
        s50ml: 0,
        s100mlPlus: 0,
      };

      for (const sale of sales) {
        if (sale.inukaMemberCode) {
          inukaMemberCodes.add(sale.inukaMemberCode);
        }
        for (const item of sale.items) {
          const qty = item.quantity || 0;
          const lineAmt = Number.isFinite(item.lineTotal)
            ? item.lineTotal
            : (item.unitPrice || 0) * qty;
          soldPerfumes += qty;

          if (isPosSaleItemInuka(item, inukaPerfumeIds)) {
            inukaRevenue += lineAmt;
            inukaUnitsSold += qty;
            if (item.priceTier === 'inuka-member-stock' || Boolean(sale.inukaMemberCode)) {
              inukaMemberStockRevenue += lineAmt;
              inukaMemberSaleIds.add(sale.id);
            } else {
              inukaRetailRevenue += lineAmt;
            }
          }

          const sz = (item.size || '').toLowerCase();
          if (sz.includes('3ml')) sizeCounts.s3ml += qty;
          else if (sz.includes('5ml')) sizeCounts.s5ml += qty;
          else if (sz.includes('6ml')) sizeCounts.s6ml += qty;
          else if (sz.includes('10ml')) sizeCounts.s10ml += qty;
          else if (sz.includes('22ml')) sizeCounts.s22ml += qty;
          else if (sz.includes('50ml')) sizeCounts.s50ml += qty;
          else sizeCounts.s100mlPlus += qty;
        }
      }

      const stockPurchasedTotal = purchases.reduce((acc, p) => acc + p.totalCost, 0);
      const stockPurchasedUnits = purchases.reduce((acc, p) => acc + p.quantity, 0);
      const payrollPaidTotal = payrolls.reduce((acc, r) => acc + r.netPay, 0);
      const commissionsTotal = commissions.reduce((acc, c) => acc + c.commissionAmount, 0);

      const referralGrossSales = commissions.reduce((acc, c) => acc + c.orderSubtotal, 0);
      const referralFollowerDiscounts = commissions.reduce((acc, c) => acc + c.discountAmount, 0);
      const referralRevenueCollected = commissions.reduce((acc, c) => acc + c.netOrderAmount, 0);
      const referralPaidCommissions = commissions
        .filter((c) => c.commissionStatus === 'paid')
        .reduce((acc, c) => acc + c.commissionAmount, 0);
      const referralUnpaidCommissions = commissions
        .filter((c) => c.commissionStatus === 'pending' || c.commissionStatus === 'confirmed')
        .reduce((acc, c) => acc + c.commissionAmount, 0);
      const referralNetKept = referralRevenueCollected - commissionsTotal;

      const referralCodeMap = new Map<
        string,
        {
          code: string;
          influencerName: string;
          ordersCount: number;
          revenueCollected: number;
          commissionAmount: number;
          netKept: number;
        }
      >();
      for (const rs of commissions) {
        const code = rs.referralCode || 'UNKNOWN';
        const prev = referralCodeMap.get(code) ?? {
          code,
          influencerName: rs.influencerName || code,
          ordersCount: 0,
          revenueCollected: 0,
          commissionAmount: 0,
          netKept: 0,
        };
        prev.ordersCount += 1;
        prev.revenueCollected += rs.netOrderAmount;
        prev.commissionAmount += rs.commissionAmount;
        prev.netKept = prev.revenueCollected - prev.commissionAmount;
        referralCodeMap.set(code, prev);
      }
      const topReferralCodes = Array.from(referralCodeMap.values()).sort(
        (a, b) => b.revenueCollected - a.revenueCollected
      );

      const allRecordedExpenses = expenses.reduce((acc, e) => acc + e.amount, 0);
      const standaloneExpenses = expenses
        .filter((e) => !e.stockPurchaseId && !e.payrollRunId)
        .reduce((acc, e) => acc + e.amount, 0);

      const expenseByCategory = new Map<ExpenseCategory, number>();
      for (const exp of expenses) {
        expenseByCategory.set(
          exp.category,
          (expenseByCategory.get(exp.category) ?? 0) + exp.amount
        );
      }

      const bankedTotal = bankTxs
        .filter((t) => t.type === 'deposit' || t.type === 'transfer-in')
        .reduce((acc, t) => acc + t.amount, 0);
      const withdrawnTotal = bankTxs
        .filter((t) => t.type === 'withdrawal')
        .reduce((acc, t) => acc + t.amount, 0);

      const totalOutflow =
        stockPurchasedTotal + payrollPaidTotal + standaloneExpenses + commissionsTotal;
      const netProfit = salesTotal - totalOutflow;
      const profitMarginPct = salesTotal > 0 ? (netProfit / salesTotal) * 100 : 0;

      const manziniSales = sales
        .filter((s) => s.branchId === 'manzini')
        .reduce((acc, s) => acc + s.totalAmount, 0);
      const mbabaneSales = sales
        .filter((s) => s.branchId === 'mbabane')
        .reduce((acc, s) => acc + s.totalAmount, 0);

      const paymentSplit = {
        cash: sales
          .filter((s) => s.paymentMethod === 'cash')
          .reduce((acc, s) => acc + s.totalAmount, 0),
        momo: sales
          .filter((s) => s.paymentMethod === 'momo')
          .reduce((acc, s) => acc + s.totalAmount, 0),
        card: sales
          .filter((s) => s.paymentMethod === 'card')
          .reduce((acc, s) => acc + s.totalAmount, 0),
        eft: sales
          .filter((s) => s.paymentMethod === 'eft')
          .reduce((acc, s) => acc + s.totalAmount, 0),
      };

      return {
        salesTotal,
        inStoreSalesTotal,
        onlineSalesTotal,
        totalOrders,
        inStoreOrders,
        onlineOrders,
        soldPerfumes,
        inukaRevenue,
        inukaRetailRevenue,
        inukaMemberStockRevenue,
        inukaUnitsSold,
        inukaMemberOrderCount: inukaMemberSaleIds.size,
        inukaMemberCodesCount: inukaMemberCodes.size,
        sizeCounts,
        stockPurchasedTotal,
        stockPurchasedUnits,
        payrollPaidTotal,
        payrollCount: payrolls.length,
        commissionsTotal,
        referralOrdersCount: commissions.length,
        referralGrossSales,
        referralFollowerDiscounts,
        referralRevenueCollected,
        referralPaidCommissions,
        referralUnpaidCommissions,
        referralNetKept,
        topReferralCodes,
        allRecordedExpenses,
        standaloneExpenses,
        expenseByCategory,
        bankedTotal,
        withdrawnTotal,
        totalOutflow,
        netProfit,
        profitMarginPct,
        manziniSales,
        mbabaneSales,
        paymentSplit,
      };
    };
  }, [
    posSales,
    stockPurchases,
    businessExpenses,
    payrollRuns,
    bankTransactions,
    referralSales,
    branchFilter,
    inukaPerfumeIds,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    refreshStamp,
  ]);

  const yearlyData = useMemo(
    () => computePeriodSnapshot((_ym, year) => year === selectedYear),
    [computePeriodSnapshot, selectedYear]
  );

  const monthlyData = useMemo(
    () => computePeriodSnapshot((ym) => ym === selectedMonthYm),
    [computePeriodSnapshot, selectedMonthYm]
  );

  const selectedMonthLabel = useMemo(() => {
    const [yStr, mStr] = selectedMonthYm.split('-');
    const mIdx = Number(mStr) - 1;
    const mName = MONTH_NAMES[mIdx] || mStr;
    return `${mName} ${yStr}`;
  }, [selectedMonthYm]);

  // 12-month data for Bar Graph and Quarterly Comparison Table
  const monthlyBreakdownRows = useMemo(() => {
    return MONTH_NAMES.map((name, idx) => {
      const ym = `${selectedYear}-${String(idx + 1).padStart(2, '0')}`;
      const quarter = (Math.floor(idx / 3) + 1) as 1 | 2 | 3 | 4;
      const snap = computePeriodSnapshot((rowYm) => rowYm === ym);
      return {
        ym,
        quarter,
        shortMonth: SHORT_MONTHS[idx],
        monthName: name,
        ...snap,
      };
    });
  }, [computePeriodSnapshot, selectedYear]);

  const quarterlyGroups = useMemo(() => {
    const meta: { quarter: 1 | 2 | 3 | 4; label: string; rangeLabel: string }[] = [
      { quarter: 1, label: 'Quarter 1', rangeLabel: 'Jan – Mar' },
      { quarter: 2, label: 'Quarter 2', rangeLabel: 'Apr – Jun' },
      { quarter: 3, label: 'Quarter 3', rangeLabel: 'Jul – Sep' },
      { quarter: 4, label: 'Quarter 4', rangeLabel: 'Oct – Dec' },
    ];
    return meta.map((qMeta) => {
      const rows = monthlyBreakdownRows.filter((r) => r.quarter === qMeta.quarter);
      const totalOrders = rows.reduce((s, r) => s + r.totalOrders, 0);
      const soldPerfumes = rows.reduce((s, r) => s + r.soldPerfumes, 0);
      const salesTotal = rows.reduce((s, r) => s + r.salesTotal, 0);
      const stockPurchasedTotal = rows.reduce((s, r) => s + r.stockPurchasedTotal, 0);
      const payrollPaidTotal = rows.reduce((s, r) => s + r.payrollPaidTotal, 0);
      const standaloneExpenses = rows.reduce((s, r) => s + r.standaloneExpenses, 0);
      const bankedTotal = rows.reduce((s, r) => s + r.bankedTotal, 0);
      const commissionsTotal = rows.reduce((s, r) => s + r.commissionsTotal, 0);
      const netProfit = rows.reduce((s, r) => s + r.netProfit, 0);
      return {
        ...qMeta,
        rows,
        totalOrders,
        soldPerfumes,
        salesTotal,
        stockPurchasedTotal,
        payrollPaidTotal,
        standaloneExpenses,
        bankedTotal,
        commissionsTotal,
        netProfit,
      };
    });
  }, [monthlyBreakdownRows]);

  const visibleQuarterlyGroups = useMemo(
    () =>
      selectedQuarter === 'all'
        ? quarterlyGroups
        : quarterlyGroups.filter((g) => g.quarter === selectedQuarter),
    [quarterlyGroups, selectedQuarter]
  );

  const activeProgramData = programScope === 'year' ? yearlyData : monthlyData;
  const activeProgramLabel = programScope === 'year' ? `${selectedYear}` : selectedMonthLabel;

  const chartData: MonthlyChartDatum[] = useMemo(
    () =>
      monthlyBreakdownRows.map((r) => ({
        ym: r.ym,
        shortMonth: r.shortMonth,
        monthName: r.monthName,
        salesTotal: r.salesTotal,
        totalOutflow: r.totalOutflow,
        netProfit: r.netProfit,
        bankedTotal: r.bankedTotal,
        totalOrders: r.totalOrders,
        soldPerfumes: r.soldPerfumes,
      })),
    [monthlyBreakdownRows]
  );

  // Active data for Donut Charts (follows pieScope toggle: Full Year vs Selected Month)
  const activePieData = pieScope === 'year' ? yearlyData : monthlyData;
  const activePieLabel = pieScope === 'year' ? `${selectedYear}` : selectedMonthLabel;

  const moneyAllocationSlices: DonutSlice[] = useMemo(
    () => [
      {
        id: 'profit',
        label: 'Net Profit Kept',
        value: Math.max(0, activePieData.netProfit),
        color: '#16A34A',
      },
      {
        id: 'stock',
        label: 'Stock Restocks',
        value: activePieData.stockPurchasedTotal,
        color: '#0A0A0A',
      },
      {
        id: 'payroll',
        label: 'Staff Payroll',
        value: activePieData.payrollPaidTotal,
        color: '#2563EB',
      },
      {
        id: 'expenses',
        label: 'Operating Bills',
        value: activePieData.standaloneExpenses,
        color: '#D97706',
      },
      {
        id: 'commissions',
        label: 'Commissions',
        value: activePieData.commissionsTotal,
        color: '#9333EA',
      },
    ],
    [activePieData]
  );

  const channelOrShopSlices: DonutSlice[] = useMemo(() => {
    if (channelPieMode === 'shop') {
      return [
        {
          id: 'manzini',
          label: 'Manzini Shop',
          value: activePieData.manziniSales,
          color: '#0A0A0A',
        },
        {
          id: 'mbabane',
          label: 'Mbabane Shop',
          value: activePieData.mbabaneSales,
          color: '#EAB308',
        },
      ];
    }
    return [
      {
        id: 'in-store',
        label: 'In-Store POS',
        value: activePieData.inStoreSalesTotal,
        color: '#0A0A0A',
      },
      {
        id: 'online',
        label: 'Online Orders',
        value: activePieData.onlineSalesTotal,
        color: '#2563EB',
      },
    ];
  }, [activePieData, channelPieMode]);

  const paymentMethodSlices: DonutSlice[] = useMemo(
    () => [
      { id: 'cash', label: 'Cash', value: activePieData.paymentSplit.cash, color: '#16A34A' },
      { id: 'momo', label: 'MTN MoMo', value: activePieData.paymentSplit.momo, color: '#EAB308' },
      { id: 'card', label: 'Card Swipe', value: activePieData.paymentSplit.card, color: '#0A0A0A' },
      { id: 'eft', label: 'Bank EFT', value: activePieData.paymentSplit.eft, color: '#2563EB' },
    ],
    [activePieData]
  );

  const bottleSizeSlices: DonutSlice[] = useMemo(
    () => [
      { id: '5ml', label: '5ml Travel', value: activePieData.sizeCounts.s5ml, color: '#EAB308' },
      { id: '10ml', label: '10ml Atomizer', value: activePieData.sizeCounts.s10ml, color: '#2563EB' },
      {
        id: '22-50ml',
        label: '22ml & 50ml',
        value: activePieData.sizeCounts.s22ml + activePieData.sizeCounts.s50ml,
        color: '#16A34A',
      },
      {
        id: '100ml',
        label: '100ml+ Full',
        value: activePieData.sizeCounts.s100mlPlus,
        color: '#0A0A0A',
      },
      {
        id: '3-6ml',
        label: '3ml & 6ml Oils',
        value: activePieData.sizeCounts.s3ml + activePieData.sizeCounts.s6ml,
        color: '#9333EA',
      },
    ],
    [activePieData]
  );

  const expenseCategorySlices: DonutSlice[] = useMemo(() => {
    return Array.from(activePieData.expenseByCategory.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([cat, amt]) => ({
        id: cat,
        label: cat,
        value: amt,
        color: CATEGORY_COLORS[cat] ?? '#64748B',
      }));
  }, [activePieData]);

  // Inventory stock snapshot
  const inventorySnapshot = useMemo(() => {
    let manziniUnits = 0;
    let mbabaneUnits = 0;
    let lowStockCount = 0;
    for (const p of perfumes) {
      const mz = p.branchStock?.manzini ?? 0;
      const mb = p.branchStock?.mbabane ?? 0;
      manziniUnits += mz;
      mbabaneUnits += mb;
      if (p.availability === 'Low Stock' || p.availability === 'Out of Stock') {
        lowStockCount += 1;
      }
    }
    return {
      totalSkus: perfumes.length,
      manziniUnits,
      mbabaneUnits,
      lowStockCount,
    };
  }, [perfumes]);

  const handleExportYearCsv = () => {
    const headers = [
      'Quarter',
      'Period',
      'Orders',
      'Units Sold',
      'Sales Revenue',
      'Stock Purchased',
      'Payroll Paid',
      'Standalone Expenses',
      'Referral Commissions',
      'Net Operating Profit',
      'Banked / Saved',
    ];
    const rows: (string | number)[][] = [];
    for (const q of quarterlyGroups) {
      for (const r of q.rows) {
        rows.push([
          `Q${q.quarter}`,
          `${r.monthName} ${selectedYear}`,
          r.totalOrders,
          r.soldPerfumes,
          r.salesTotal.toFixed(2),
          r.stockPurchasedTotal.toFixed(2),
          r.payrollPaidTotal.toFixed(2),
          r.standaloneExpenses.toFixed(2),
          r.commissionsTotal.toFixed(2),
          r.netProfit.toFixed(2),
          r.bankedTotal.toFixed(2),
        ]);
      }
      rows.push([
        `Q${q.quarter} Total`,
        `${q.label} (${q.rangeLabel}) ${selectedYear}`,
        q.totalOrders,
        q.soldPerfumes,
        q.salesTotal.toFixed(2),
        q.stockPurchasedTotal.toFixed(2),
        q.payrollPaidTotal.toFixed(2),
        q.standaloneExpenses.toFixed(2),
        q.commissionsTotal.toFixed(2),
        q.netProfit.toFixed(2),
        q.bankedTotal.toFixed(2),
      ]);
    }
    rows.push([
      'FULL YEAR',
      `${selectedYear} Annual Total`,
      yearlyData.totalOrders,
      yearlyData.soldPerfumes,
      yearlyData.salesTotal.toFixed(2),
      yearlyData.stockPurchasedTotal.toFixed(2),
      yearlyData.payrollPaidTotal.toFixed(2),
      yearlyData.standaloneExpenses.toFixed(2),
      yearlyData.commissionsTotal.toFixed(2),
      yearlyData.netProfit.toFixed(2),
      yearlyData.bankedTotal.toFixed(2),
    ]);
    const csv = [headers, ...rows]
      .map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aurahut-quarterly-report-${selectedYear}-${branchFilter}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    onNotify('Report Exported', `${selectedYear} quarterly financial report downloaded as CSV.`);
  };

  return (
    <div className="space-y-6">
      {/* CALM OWNER NUMBERS BAR */}
      <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#737373]">
              Shop Money &amp; Numbers
            </p>
            <h2 className="text-xl sm:text-2xl font-bold text-[#0A0A0A] tracking-tight mt-0.5">
              How the Business is Doing
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Month Picker */}
            <input
              id="report-month-input"
              aria-label="Select Month"
              type="month"
              value={selectedMonthYm}
              onChange={(e) => {
                if (e.target.value) {
                  setSelectedMonthYm(e.target.value);
                  setSelectedYear(Number(e.target.value.slice(0, 4)));
                }
              }}
              className="min-h-[38px] px-3 py-1.5 bg-white border border-[#D4D4D4] rounded-xl text-xs font-bold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            />

            {/* Shop Filter */}
            <div className="inline-flex rounded-xl border border-[#D4D4D4] bg-[#F6F6F7] p-1">
              {(
                [
                  { id: 'all', label: 'All Shops' },
                  { id: 'manzini', label: 'Manzini' },
                  { id: 'mbabane', label: 'Mbabane' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBranchFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    branchFilter === opt.id
                      ? 'bg-[#0A0A0A] text-white'
                      : 'text-[#525252] hover:text-[#0A0A0A]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {showDetailedReports && (
              <>
                <select
                  id="report-year-select"
                  aria-label="Select Report Year"
                  value={selectedYear}
                  onChange={(e) => {
                    const nextYear = Number(e.target.value);
                    setSelectedYear(nextYear);
                    setSelectedMonthYm(`${nextYear}-${selectedMonthYm.slice(5, 7)}`);
                  }}
                  className="min-h-[38px] px-3 py-1.5 bg-white border border-[#D4D4D4] rounded-xl text-xs font-bold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                >
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      Year: {y}
                    </option>
                  ))}
                </select>

                <div className="inline-flex rounded-xl border border-[#D4D4D4] bg-[#F6F6F7] p-1">
                  <button
                    type="button"
                    onClick={() => setNumberMode('easy')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      numberMode === 'easy'
                        ? 'bg-[#0A0A0A] text-white'
                        : 'text-[#525252] hover:text-[#0A0A0A]'
                    }`}
                  >
                    Simple
                  </button>
                  <button
                    type="button"
                    onClick={() => setNumberMode('exact')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      numberMode === 'exact'
                        ? 'bg-[#0A0A0A] text-white'
                        : 'text-[#525252] hover:text-[#0A0A0A]'
                    }`}
                  >
                    Exact
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleExportYearCsv}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#D4D4D4] bg-white hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download CSV</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                setRefreshStamp(Date.now());
                onNotify('Numbers Updated', 'Latest sales, stock, and expenses loaded.');
              }}
              className="min-h-[38px] px-3 py-1.5 bg-[#0A0A0A] text-white hover:bg-[#262626] rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* 5 CLEAR MONTHLY & LIVE NUMBERS FOR THE OWNER */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 pt-1">
          <button
            type="button"
            onClick={() => onNavigateTab('pos')}
            title={fmtExact(monthlyData.salesTotal)}
            className="text-left p-3.5 rounded-xl border border-[#E5E5E5] hover:border-[#0A0A0A] bg-[#FAFAFB] transition-colors"
          >
            <div className="flex items-center justify-between text-[#737373]">
              <span className="text-[11px] font-semibold uppercase tracking-wider truncate">
                Sales · {selectedMonthLabel}
              </span>
              <Receipt className="w-4 h-4 text-[#0A0A0A] shrink-0" />
            </div>
            <p className="mt-1 text-lg sm:text-2xl font-bold text-[#0A0A0A] tabular-nums">
              {fmt(monthlyData.salesTotal)}
            </p>
            <p className="text-[11px] text-[#525252] mt-0.5 tabular-nums">
              {formatCount(monthlyData.totalOrders)} order{monthlyData.totalOrders === 1 ? '' : 's'} · Sell POS
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('expenses')}
            title={fmtExact(monthlyData.allRecordedExpenses)}
            className="text-left p-3.5 rounded-xl border border-[#E5E5E5] hover:border-[#0A0A0A] bg-[#FAFAFB] transition-colors"
          >
            <div className="flex items-center justify-between text-[#737373]">
              <span className="text-[11px] font-semibold uppercase tracking-wider truncate">
                Expenses · {selectedMonthLabel}
              </span>
              <Wallet className="w-4 h-4 text-[#0A0A0A] shrink-0" />
            </div>
            <p className="mt-1 text-lg sm:text-2xl font-bold text-[#0A0A0A] tabular-nums">
              {fmt(monthlyData.allRecordedExpenses)}
            </p>
            <p className="text-[11px] text-[#525252] mt-0.5">
              Bills &amp; slips · Open Expenses
            </p>
          </button>

          <div
            title={fmtExact(monthlyData.netProfit)}
            className="text-left p-3.5 rounded-xl border border-[#E5E5E5] bg-[#FAFAFB]"
          >
            <div className="flex items-center justify-between text-[#737373]">
              <span className="text-[11px] font-semibold uppercase tracking-wider truncate">
                Profit · {selectedMonthLabel}
              </span>
              <TrendingUp
                className={`w-4 h-4 shrink-0 ${
                  monthlyData.netProfit >= 0 ? 'text-[#15803D]' : 'text-[#DC2626]'
                }`}
              />
            </div>
            <p
              className={`mt-1 text-lg sm:text-2xl font-bold tabular-nums ${
                monthlyData.netProfit >= 0 ? 'text-[#15803D]' : 'text-[#DC2626]'
              }`}
            >
              {fmt(monthlyData.netProfit)}
            </p>
            <p className="text-[11px] text-[#525252] mt-0.5 tabular-nums">
              {monthlyData.profitMarginPct.toFixed(0)}% profit margin
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('banking')}
            title={fmtExact(bankSummary.totalSavedBalance)}
            className="text-left p-3.5 rounded-xl border border-[#E5E5E5] hover:border-[#0A0A0A] bg-[#FAFAFB] transition-colors"
          >
            <div className="flex items-center justify-between text-[#737373]">
              <span className="text-[11px] font-semibold uppercase tracking-wider truncate">
                Cash &amp; Bank Balance
              </span>
              <Landmark className="w-4 h-4 text-[#0A0A0A] shrink-0" />
            </div>
            <p className="mt-1 text-lg sm:text-2xl font-bold text-[#0A0A0A] tabular-nums">
              {fmt(bankSummary.totalSavedBalance)}
            </p>
            <p className="text-[11px] text-[#525252] mt-0.5">
              {bankSummary.accountCount} account{bankSummary.accountCount === 1 ? '' : 's'} · Banking
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('perfumes')}
            className="col-span-2 lg:col-span-1 text-left p-3.5 rounded-xl border border-[#E5E5E5] hover:border-[#0A0A0A] bg-[#FAFAFB] transition-colors"
          >
            <div className="flex items-center justify-between text-[#737373]">
              <span className="text-[11px] font-semibold uppercase tracking-wider truncate">
                Bottles in Shops
              </span>
              <Building2 className="w-4 h-4 text-[#0A0A0A] shrink-0" />
            </div>
            <p className="mt-1 text-lg sm:text-2xl font-bold text-[#0A0A0A] tabular-nums">
              {formatCount(inventorySnapshot.manziniUnits + inventorySnapshot.mbabaneUnits)} units
            </p>
            <p className="text-[11px] text-[#525252] mt-0.5 tabular-nums">
              Manzini {formatCount(inventorySnapshot.manziniUnits)} · Mbabane{' '}
              {formatCount(inventorySnapshot.mbabaneUnits)}
            </p>
          </button>
        </div>
      </div>

      {/* MAIN MONTHLY BAR CHART + EXPANDABLE FULL REPORTS CONTROL */}
      <div className="space-y-4">
        <MonthlyComparisonBarChart
          year={selectedYear}
          data={chartData}
          selectedMonthYm={selectedMonthYm}
          onSelectMonth={(ym) => setSelectedMonthYm(ym)}
          formatValue={fmt}
        />

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-[#0A0A0A]">
              {showDetailedReports
                ? 'Showing Full Charts, Pie Breakdowns & Quarterly Tables'
                : 'Want to see more numbers & breakdown charts?'}
            </p>
            <p className="text-xs text-[#525252]">
              {showDetailedReports
                ? 'Tap to hide extra charts and keep this page short and simple.'
                : 'Open payment method pie charts, bottle sizes sold, Inuka/referral totals, and quarterly tables.'}
            </p>
          </div>
          <button
            type="button"
            onClick={toggleDetailedReports}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-[#0A0A0A] bg-[#0A0A0A] text-white hover:bg-[#262626] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            {showDetailedReports ? (
              <>
                <ChevronUp className="w-4 h-4 text-[#FACC15]" />
                <span>Keep It Simple</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-4 h-4 text-[#FACC15]" />
                <span>Show All Charts &amp; Tables</span>
              </>
            )}
          </button>
        </div>
      </div>

      {showDetailedReports && (
        <>
          {/* EXTRA SNAPSHOT CARDS (ASSETS, TEAM, RESTOCKS) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => onNavigateTab('assets')}
              title={fmtExact(assetsSummary.totalCurrentValue)}
              className="text-left p-4 rounded-2xl border border-[#E5E5E5] hover:border-[#0A0A0A] bg-white transition-colors"
            >
              <div className="flex items-center justify-between text-[#737373]">
                <span className="text-[11px] font-semibold uppercase tracking-wider">
                  Shop Equipment
                </span>
                <Briefcase className="w-4 h-4 text-[#0A0A0A]" />
              </div>
              <p className="mt-1.5 text-xl font-bold text-[#0A0A0A] tabular-nums">
                {fmt(assetsSummary.totalCurrentValue)}
              </p>
              <p className="text-[11px] text-[#525252] mt-0.5">
                {assetsSummary.activeCount} assets ({assetsSummary.totalUnits} units)
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('payroll')}
              className="text-left p-4 rounded-2xl border border-[#E5E5E5] hover:border-[#0A0A0A] bg-white transition-colors"
            >
              <div className="flex items-center justify-between text-[#737373]">
                <span className="text-[11px] font-semibold uppercase tracking-wider">
                  Staff &amp; Salaries
                </span>
                <Users className="w-4 h-4 text-[#0A0A0A]" />
              </div>
              <p className="mt-1.5 text-xl font-bold text-[#0A0A0A] tabular-nums">
                {employees.filter((e) => e.active).length} active staff
              </p>
              <p className="text-[11px] text-[#525252] mt-0.5">
                {payrollRuns.filter((r) => r.status === 'draft').length} pending payslips
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('stock-purchases')}
              title={fmtExact(yearlyData.stockPurchasedTotal)}
              className="text-left p-4 rounded-2xl border border-[#E5E5E5] hover:border-[#0A0A0A] bg-white transition-colors"
            >
              <div className="flex items-center justify-between text-[#737373]">
                <span className="text-[11px] font-semibold uppercase tracking-wider">
                  Restocked ({selectedYear})
                </span>
                <PackageCheck className="w-4 h-4 text-[#0A0A0A]" />
              </div>
              <p className="mt-1.5 text-xl font-bold text-[#0A0A0A] tabular-nums">
                {formatCount(yearlyData.stockPurchasedUnits)} units
              </p>
              <p className="text-[11px] text-[#525252] mt-0.5">
                Spend {fmt(yearlyData.stockPurchasedTotal)}
              </p>
            </button>
          </div>

          {/* PIE / DONUT BREAKDOWN CHARTS */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <InteractiveDonutChart
              title="Where Sales Money Went"
              subtitle={`Costs vs profit kept · ${activePieLabel}`}
              centerLabel="Total Volume"
              slices={moneyAllocationSlices}
              formatValue={fmt}
              emptyMessage="Record sales, expenses, stock restocks, or payroll to see the profit vs cost breakdown."
              headerAction={
                <div className="inline-flex rounded-lg border border-[#D4D4D4] bg-[#F6F6F7] p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPieScope('year')}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      pieScope === 'year' ? 'bg-[#0A0A0A] text-white' : 'text-[#525252]'
                    }`}
                  >
                    {selectedYear}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPieScope('month')}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      pieScope === 'month' ? 'bg-[#0A0A0A] text-white' : 'text-[#525252]'
                    }`}
                  >
                    Month
                  </button>
                </div>
              }
            />
        {/* Donut 1: Shop Split / Sales Channel */}
        <InteractiveDonutChart
          title={channelPieMode === 'shop' ? 'Sales by Shop' : 'Sales by Channel'}
          subtitle={`${activePieLabel} revenue share`}
          centerLabel="Total Sales"
          slices={channelOrShopSlices}
          formatValue={fmt}
          emptyMessage="Sales in POS or Online checkout will populate this pie chart."
          headerAction={
            <div className="inline-flex rounded-lg border border-[#D4D4D4] bg-[#F6F6F7] p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setChannelPieMode('shop')}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                  channelPieMode === 'shop' ? 'bg-[#0A0A0A] text-white' : 'text-[#525252]'
                }`}
              >
                Shops
              </button>
              <button
                type="button"
                onClick={() => setChannelPieMode('channel')}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                  channelPieMode === 'channel' ? 'bg-[#0A0A0A] text-white' : 'text-[#525252]'
                }`}
              >
                Channel
              </button>
            </div>
          }
        />

        {/* Donut 2: Payment Methods */}
        <InteractiveDonutChart
          title="Payment Methods"
          subtitle={`Cash, MoMo, Card & EFT · ${activePieLabel}`}
          centerLabel="Collected"
          slices={paymentMethodSlices}
          formatValue={fmt}
          emptyMessage="Complete a POS or online sale to view payment method proportions."
        />

        {/* Donut 3: Bottle Sizes Sold OR Expense Categories */}
        <InteractiveDonutChart
          title={mixPieMode === 'sizes' ? 'Bottle Sizes Sold' : 'Expenses by Category'}
          subtitle={`${activePieLabel} breakdown`}
          centerLabel={mixPieMode === 'sizes' ? 'Total Bottles' : 'Expenses'}
          slices={mixPieMode === 'sizes' ? bottleSizeSlices : expenseCategorySlices}
          formatValue={mixPieMode === 'sizes' ? (v) => `${formatCount(v)} btl` : fmt}
          emptyMessage={
            mixPieMode === 'sizes'
              ? 'Bottle size mix will appear as orders are completed.'
              : 'Record business expenses to view category percentages.'
          }
          headerAction={
            <div className="inline-flex rounded-lg border border-[#D4D4D4] bg-[#F6F6F7] p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setMixPieMode('sizes')}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                  mixPieMode === 'sizes' ? 'bg-[#0A0A0A] text-white' : 'text-[#525252]'
                }`}
              >
                Sizes
              </button>
              <button
                type="button"
                onClick={() => setMixPieMode('expenses')}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                  mixPieMode === 'expenses' ? 'bg-[#0A0A0A] text-white' : 'text-[#525252]'
                }`}
              >
                Expenses
              </button>
            </div>
          }
        />
      </div>

      {/* SECTION 1: YEARLY SUMMARY CARDS (Client-Friendly Formatted Numbers) */}
      <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#0A0A0A]">
              {selectedYear} Annual Key Figures
            </h3>
            <p className="text-xs text-[#737373]">
              {operationsLoading
                ? 'Syncing live business data...'
                : 'Click any black summary tile to open its full management screen. Hover for exact cents.'}
            </p>
          </div>
          <span className="text-xs font-semibold text-[#525252]">
            Profit Margin:{' '}
            <strong
              className={`tabular-nums ${
                yearlyData.profitMarginPct >= 0 ? 'text-[#15803D]' : 'text-[#DC2626]'
              }`}
            >
              {yearlyData.profitMarginPct.toFixed(1)}%
            </strong>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
          <button
            type="button"
            onClick={() => onNavigateTab('pos')}
            title={fmtExact(yearlyData.salesTotal)}
            className="text-left bg-[#0A0A0A] text-white hover:bg-[#171717] rounded-xl p-4 transition-colors"
          >
            <div className="flex items-center gap-1.5 text-[11px] text-white/70 font-medium">
              <Calendar className="w-3.5 h-3.5" />
              <span>{selectedYear}</span>
            </div>
            <p className="mt-2 text-lg sm:text-xl font-bold text-white tabular-nums truncate">
              {fmt(yearlyData.salesTotal)}
            </p>
            <p className="mt-0.5 text-xs text-white/75">Sales Revenue</p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('stock-purchases')}
            title={fmtExact(yearlyData.stockPurchasedTotal)}
            className="text-left bg-[#0A0A0A] text-white hover:bg-[#171717] rounded-xl p-4 transition-colors"
          >
            <div className="flex items-center gap-1.5 text-[11px] text-white/70 font-medium">
              <Calendar className="w-3.5 h-3.5" />
              <span>{selectedYear}</span>
            </div>
            <p className="mt-2 text-lg sm:text-xl font-bold text-white tabular-nums truncate">
              {fmt(yearlyData.stockPurchasedTotal)}
            </p>
            <p className="mt-0.5 text-xs text-white/75">Stock Purchased</p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('expenses')}
            title={fmtExact(yearlyData.allRecordedExpenses)}
            className="text-left bg-[#0A0A0A] text-white hover:bg-[#171717] rounded-xl p-4 transition-colors"
          >
            <div className="flex items-center gap-1.5 text-[11px] text-white/70 font-medium">
              <Calendar className="w-3.5 h-3.5" />
              <span>{selectedYear}</span>
            </div>
            <p className="mt-2 text-lg sm:text-xl font-bold text-white tabular-nums truncate">
              {fmt(yearlyData.allRecordedExpenses)}
            </p>
            <p className="mt-0.5 text-xs text-white/75">Total Expenses</p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('payroll')}
            title={fmtExact(yearlyData.payrollPaidTotal)}
            className="text-left bg-[#0A0A0A] text-white hover:bg-[#171717] rounded-xl p-4 transition-colors"
          >
            <div className="flex items-center gap-1.5 text-[11px] text-white/70 font-medium">
              <Calendar className="w-3.5 h-3.5" />
              <span>{selectedYear}</span>
            </div>
            <p className="mt-2 text-lg sm:text-xl font-bold text-white tabular-nums truncate">
              {fmt(yearlyData.payrollPaidTotal)}
            </p>
            <p className="mt-0.5 text-xs text-white/75">Payroll Paid</p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('banking')}
            title={fmtExact(yearlyData.bankedTotal)}
            className="text-left bg-[#0A0A0A] text-white hover:bg-[#171717] rounded-xl p-4 transition-colors"
          >
            <div className="flex items-center gap-1.5 text-[11px] text-white/70 font-medium">
              <Calendar className="w-3.5 h-3.5" />
              <span>{selectedYear}</span>
            </div>
            <p className="mt-2 text-lg sm:text-xl font-bold text-[#FACC15] tabular-nums truncate">
              {fmt(yearlyData.bankedTotal)}
            </p>
            <p className="mt-0.5 text-xs text-white/75">Banked / Saved</p>
          </button>

          <div
            title={fmtExact(yearlyData.netProfit)}
            className={`text-left rounded-xl p-4 border ${
              yearlyData.netProfit >= 0
                ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                : 'bg-[#7F1D1D] text-white border-[#7F1D1D]'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] text-white/70 font-medium">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>{selectedYear}</span>
            </div>
            <p className="mt-2 text-lg sm:text-xl font-bold text-white tabular-nums truncate">
              {fmt(yearlyData.netProfit)}
            </p>
            <p className="mt-0.5 text-xs text-white/80">Net Profit</p>
          </div>

          <div className="bg-[#0A0A0A] text-white rounded-xl p-4">
            <div className="flex items-center gap-1.5 text-[11px] text-white/70 font-medium">
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>{selectedYear}</span>
            </div>
            <p className="mt-2 text-lg sm:text-xl font-bold text-white tabular-nums">
              {formatCount(yearlyData.soldPerfumes)}
            </p>
            <p className="mt-0.5 text-xs text-white/75">Sold Perfumes</p>
          </div>

          <div className="bg-[#0A0A0A] text-white rounded-xl p-4">
            <div className="flex items-center gap-1.5 text-[11px] text-white/70 font-medium">
              <Calendar className="w-3.5 h-3.5" />
              <span>{selectedYear}</span>
            </div>
            <p className="mt-2 text-lg sm:text-xl font-bold text-white tabular-nums">
              {formatCount(yearlyData.sizeCounts.s5ml)}
            </p>
            <p className="mt-0.5 text-xs text-white/75">5ml Sold</p>
          </div>

          <div className="bg-[#0A0A0A] text-white rounded-xl p-4">
            <div className="flex items-center gap-1.5 text-[11px] text-white/70 font-medium">
              <Calendar className="w-3.5 h-3.5" />
              <span>{selectedYear}</span>
            </div>
            <p className="mt-2 text-lg sm:text-xl font-bold text-white tabular-nums">
              {formatCount(yearlyData.sizeCounts.s10ml)}
            </p>
            <p className="mt-0.5 text-xs text-white/75">10ml Sold</p>
          </div>

          <div className="bg-[#0A0A0A] text-white rounded-xl p-4">
            <div className="flex items-center gap-1.5 text-[11px] text-white/70 font-medium">
              <Calendar className="w-3.5 h-3.5" />
              <span>{selectedYear}</span>
            </div>
            <p className="mt-2 text-lg sm:text-xl font-bold text-white tabular-nums">
              {formatCount(yearlyData.sizeCounts.s22ml + yearlyData.sizeCounts.s50ml)}
            </p>
            <p className="mt-0.5 text-xs text-white/75">22ml & 50ml Sold</p>
          </div>

          <div className="bg-[#0A0A0A] text-white rounded-xl p-4">
            <div className="flex items-center gap-1.5 text-[11px] text-white/70 font-medium">
              <Calendar className="w-3.5 h-3.5" />
              <span>{selectedYear}</span>
            </div>
            <p className="mt-2 text-lg sm:text-xl font-bold text-white tabular-nums">
              {formatCount(yearlyData.sizeCounts.s100mlPlus)}
            </p>
            <p className="mt-0.5 text-xs text-white/75">100ml+ Sold</p>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('referrals')}
            title={fmtExact(yearlyData.commissionsTotal)}
            className="text-left bg-[#0A0A0A] text-white hover:bg-[#171717] rounded-xl p-4 transition-colors"
          >
            <div className="flex items-center gap-1.5 text-[11px] text-white/70 font-medium">
              <Calendar className="w-3.5 h-3.5" />
              <span>{selectedYear}</span>
            </div>
            <p className="mt-2 text-lg sm:text-xl font-bold text-white tabular-nums truncate">
              {fmt(yearlyData.commissionsTotal)}
            </p>
            <p className="mt-0.5 text-xs text-white/75">Influencer Comm.</p>
          </button>
        </div>
      </div>

      {/* SECTION 2: SELECTED MONTH CARDS */}
      <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#0A0A0A]">
              {selectedMonthLabel} Deep Dive
            </h3>
            <p className="text-xs text-[#737373]">
              Orders, sales channels, banked savings, and monthly operating profit.
            </p>
          </div>
          <span className="text-xs font-semibold text-[#525252]">
            Monthly Margin:{' '}
            <strong
              className={`tabular-nums ${
                monthlyData.profitMarginPct >= 0 ? 'text-[#15803D]' : 'text-[#DC2626]'
              }`}
            >
              {monthlyData.profitMarginPct.toFixed(1)}%
            </strong>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-[#0A0A0A] text-white rounded-xl p-4">
            <div className="flex items-center gap-1.5 text-[11px] text-white/70 font-medium">
              <Receipt className="w-3.5 h-3.5" />
              <span>{selectedMonthLabel}</span>
            </div>
            <p className="mt-2 text-lg sm:text-xl font-bold text-white tabular-nums">
              {formatCount(monthlyData.totalOrders)}
            </p>
            <p className="mt-0.5 text-xs text-white/75">Total Orders</p>
          </div>

          <div className="bg-[#0A0A0A] text-white rounded-xl p-4">
            <div className="flex items-center gap-1.5 text-[11px] text-white/70 font-medium">
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>{selectedMonthLabel}</span>
            </div>
            <p className="mt-2 text-lg sm:text-xl font-bold text-white tabular-nums">
              {formatCount(monthlyData.soldPerfumes)}
            </p>
            <p className="mt-0.5 text-xs text-white/75">Sold Perfumes</p>
          </div>

          <div
            title={fmtExact(monthlyData.inStoreSalesTotal)}
            className="bg-[#0A0A0A] text-white rounded-xl p-4"
          >
            <div className="flex items-center gap-1.5 text-[11px] text-white/70 font-medium">
              <Calendar className="w-3.5 h-3.5" />
              <span>{selectedMonthLabel}</span>
            </div>
            <p className="mt-2 text-lg sm:text-xl font-bold text-white tabular-nums truncate">
              {fmt(monthlyData.inStoreSalesTotal)}
            </p>
            <p className="mt-0.5 text-xs text-white/75">
              In-Store ({formatCount(monthlyData.inStoreOrders)})
            </p>
          </div>

          <div
            title={fmtExact(monthlyData.onlineSalesTotal)}
            className="bg-[#0A0A0A] text-white rounded-xl p-4"
          >
            <div className="flex items-center gap-1.5 text-[11px] text-white/70 font-medium">
              <Calendar className="w-3.5 h-3.5" />
              <span>{selectedMonthLabel}</span>
            </div>
            <p className="mt-2 text-lg sm:text-xl font-bold text-white tabular-nums truncate">
              {fmt(monthlyData.onlineSalesTotal)}
            </p>
            <p className="mt-0.5 text-xs text-white/75">
              Online ({formatCount(monthlyData.onlineOrders)})
            </p>
          </div>

          <div
            title={fmtExact(monthlyData.bankedTotal)}
            className="bg-[#0A0A0A] text-white rounded-xl p-4"
          >
            <div className="flex items-center gap-1.5 text-[11px] text-white/70 font-medium">
              <Wallet className="w-3.5 h-3.5" />
              <span>{selectedMonthLabel}</span>
            </div>
            <p className="mt-2 text-lg sm:text-xl font-bold text-[#FACC15] tabular-nums truncate">
              {fmt(monthlyData.bankedTotal)}
            </p>
            <p className="mt-0.5 text-xs text-white/75">Banked / Saved</p>
          </div>

          <div
            title={fmtExact(monthlyData.netProfit)}
            className={`rounded-xl p-4 text-white ${
              monthlyData.netProfit >= 0 ? 'bg-[#0A0A0A]' : 'bg-[#7F1D1D]'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] text-white/70 font-medium">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>{selectedMonthLabel}</span>
            </div>
            <p className="mt-2 text-lg sm:text-xl font-bold text-white tabular-nums truncate">
              {fmt(monthlyData.netProfit)}
            </p>
            <p className="mt-0.5 text-xs text-white/80">Monthly Net Profit</p>
          </div>
        </div>
      </div>

      {/* SECTION 2.5: INUKA & REFERRAL PROGRAM MONEY REPORT */}
      <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E5E5] pb-4">
          <div>
            <h3 className="text-base font-bold text-[#0A0A0A]">
              Money Made from Inuka &amp; Referral Program ({activeProgramLabel})
            </h3>
            <p className="text-xs text-[#737373]">
              See how much revenue AuraHut Co. brought in from Inuka products (retail vs member stock price) and influencer referral orders after payouts.
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-[#D4D4D4] bg-[#F6F6F7] p-1 self-start sm:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setProgramScope('year')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                programScope === 'year' ? 'bg-[#0A0A0A] text-white' : 'text-[#525252]'
              }`}
            >
              {selectedYear} Year
            </button>
            <button
              type="button"
              onClick={() => setProgramScope('month')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                programScope === 'month' ? 'bg-[#0A0A0A] text-white' : 'text-[#525252]'
              }`}
            >
              {selectedMonthLabel}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Inuka Product Revenue */}
          <div className="border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 bg-[#FAFAFB] space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#92400E] flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Inuka Product Revenue</span>
                </p>
                <p
                  title={fmtExact(activeProgramData.inukaRevenue)}
                  className="mt-1 text-2xl sm:text-3xl font-bold text-[#0A0A0A] tabular-nums"
                >
                  {fmt(activeProgramData.inukaRevenue)}
                </p>
                <p className="text-xs text-[#525252] mt-0.5">
                  {activeProgramData.salesTotal > 0
                    ? `${((activeProgramData.inukaRevenue / activeProgramData.salesTotal) * 100).toFixed(1)}% of total store revenue`
                    : 'No store sales yet in this period'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('pos')}
                className="px-3 py-1.5 rounded-xl border border-[#D4D4D4] bg-white hover:border-[#0A0A0A] text-[11px] font-semibold text-[#0A0A0A] shrink-0"
              >
                Open POS
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="bg-white border border-[#E5E5E5] rounded-xl p-3">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
                  Retail Sales
                </span>
                <span
                  title={fmtExact(activeProgramData.inukaRetailRevenue)}
                  className="mt-1 block text-sm font-bold text-[#0A0A0A] tabular-nums"
                >
                  {fmt(activeProgramData.inukaRetailRevenue)}
                </span>
              </div>
              <div className="bg-white border border-[#E5E5E5] rounded-xl p-3">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#92400E]">
                  Member Stock
                </span>
                <span
                  title={fmtExact(activeProgramData.inukaMemberStockRevenue)}
                  className="mt-1 block text-sm font-bold text-[#92400E] tabular-nums"
                >
                  {fmt(activeProgramData.inukaMemberStockRevenue)}
                </span>
              </div>
              <div className="bg-white border border-[#E5E5E5] rounded-xl p-3">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
                  Inuka Units
                </span>
                <span className="mt-1 block text-sm font-bold text-[#0A0A0A] tabular-nums">
                  {formatCount(activeProgramData.inukaUnitsSold)}
                </span>
              </div>
            </div>

            <p className="text-[11px] text-[#525252]">
              <strong className="text-[#0A0A0A]">
                {activeProgramData.inukaMemberOrderCount}
              </strong>{' '}
              Inuka Member Stock-Price sale{activeProgramData.inukaMemberOrderCount === 1 ? '' : 's'} ·{' '}
              <strong className="text-[#0A0A0A]">
                {activeProgramData.inukaMemberCodesCount}
              </strong>{' '}
              verified member code{activeProgramData.inukaMemberCodesCount === 1 ? '' : 's'} used in POS.
            </p>
          </div>

          {/* Referral Program Revenue */}
          <div className="border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 bg-[#FAFAFB] space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#525252] flex items-center gap-1.5">
                  <Share2 className="w-3.5 h-3.5 text-[#0A0A0A]" />
                  <span>Referral Program Net Revenue Kept</span>
                </p>
                <p
                  title={fmtExact(activeProgramData.referralNetKept)}
                  className={`mt-1 text-2xl sm:text-3xl font-bold tabular-nums ${
                    activeProgramData.referralNetKept >= 0 ? 'text-[#15803D]' : 'text-[#DC2626]'
                  }`}
                >
                  {fmt(activeProgramData.referralNetKept)}
                </p>
                <p className="text-xs text-[#525252] mt-0.5">
                  From {formatCount(activeProgramData.referralOrdersCount)} referred order
                  {activeProgramData.referralOrdersCount === 1 ? '' : 's'} (after influencer commissions)
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('referrals')}
                className="px-3 py-1.5 rounded-xl border border-[#D4D4D4] bg-white hover:border-[#0A0A0A] text-[11px] font-semibold text-[#0A0A0A] shrink-0"
              >
                Manage Referrals
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="bg-white border border-[#E5E5E5] rounded-xl p-3">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
                  Cash Collected
                </span>
                <span
                  title={fmtExact(activeProgramData.referralRevenueCollected)}
                  className="mt-1 block text-sm font-bold text-[#0A0A0A] tabular-nums"
                >
                  {fmt(activeProgramData.referralRevenueCollected)}
                </span>
              </div>
              <div className="bg-white border border-[#E5E5E5] rounded-xl p-3">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
                  Follower Disc.
                </span>
                <span
                  title={fmtExact(activeProgramData.referralFollowerDiscounts)}
                  className="mt-1 block text-sm font-bold text-[#0A0A0A] tabular-nums"
                >
                  {fmt(activeProgramData.referralFollowerDiscounts)}
                </span>
              </div>
              <div className="bg-white border border-[#E5E5E5] rounded-xl p-3">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#9333EA]">
                  Commissions
                </span>
                <span
                  title={fmtExact(activeProgramData.commissionsTotal)}
                  className="mt-1 block text-sm font-bold text-[#9333EA] tabular-nums"
                >
                  {fmt(activeProgramData.commissionsTotal)}
                </span>
              </div>
            </div>

            {activeProgramData.topReferralCodes.length > 0 ? (
              <div className="bg-white border border-[#E5E5E5] rounded-xl overflow-hidden">
                <div className="px-3 py-2 border-b border-[#E5E5E5] bg-[#F6F6F7] flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
                  <span>Partner / Code</span>
                  <span>Collected · Net Kept</span>
                </div>
                <div className="divide-y divide-[#F0F0F0] max-h-36 overflow-y-auto">
                  {activeProgramData.topReferralCodes.slice(0, 5).map((row) => (
                    <div
                      key={row.code}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="truncate text-[#0A0A0A]">
                        <strong className="font-mono">{row.code}</strong> · {row.influencerName} (
                        {row.ordersCount})
                      </span>
                      <span className="tabular-nums shrink-0 text-right">
                        <span className="font-semibold text-[#0A0A0A]">
                          {fmt(row.revenueCollected)}
                        </span>
                        <span className="text-[#15803D] font-bold ml-1.5">
                          ({fmt(row.netKept)} net)
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-[#737373]">
                Paid Commissions: {fmt(activeProgramData.referralPaidCommissions)} · Pending/Confirmed:{' '}
                {fmt(activeProgramData.referralUnpaidCommissions)}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* SECTION 3: QUARTERLY REPORTS (Q1–Q4) & MONTHLY BREAKDOWN */}
      <div className="bg-white border border-[#E5E5E5] rounded-2xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#E5E5E5] space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-[#0A0A0A]">
                {selectedYear} Quarterly &amp; Monthly Breakdown (Q1 – Q4)
              </h3>
              <p className="text-xs text-[#737373]">
                Click a quarter below to focus on Q1–Q4 or click any month row to inspect its numbers above.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedYearClosure?.status === 'confirmed' ? (
                <button
                  type="button"
                  onClick={() => onNavigateTab('expenses')}
                  className="px-3 py-1.5 rounded-xl bg-[#DCFCE7] border border-[#BBF7D0] text-[#166534] text-[11px] font-semibold inline-flex items-center gap-1.5"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{selectedYear} Expenses Finalised</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigateTab('expenses')}
                  className="px-3 py-1.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] text-[11px] font-semibold inline-flex items-center gap-1.5"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>{selectedYear} Expenses Pending Confirmation</span>
                </button>
              )}

              <div className="inline-flex rounded-xl border border-[#D4D4D4] bg-[#F6F6F7] p-1">
                {(['all', 1, 2, 3, 4] as const).map((qOpt) => (
                  <button
                    key={String(qOpt)}
                    type="button"
                    onClick={() => setSelectedQuarter(qOpt)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      selectedQuarter === qOpt
                        ? 'bg-[#0A0A0A] text-white'
                        : 'text-[#525252] hover:text-[#0A0A0A]'
                    }`}
                  >
                    {qOpt === 'all' ? 'All Year' : `Q${qOpt}`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 4 Quarter Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {quarterlyGroups.map((q) => {
              const active = selectedQuarter === q.quarter;
              return (
                <button
                  key={q.quarter}
                  type="button"
                  onClick={() => setSelectedQuarter(active ? 'all' : q.quarter)}
                  className={`text-left rounded-xl border p-3.5 transition-colors ${
                    active
                      ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                      : 'bg-[#FAFAFB] text-[#0A0A0A] border-[#E5E5E5] hover:border-[#0A0A0A]'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider">
                    <span className={active ? 'text-[#FACC15]' : 'text-[#0A0A0A]'}>
                      Q{q.quarter} ({q.rangeLabel})
                    </span>
                    <span className={active ? 'text-white/70' : 'text-[#737373]'}>
                      {formatCount(q.totalOrders)} orders
                    </span>
                  </div>
                  <p className="mt-1.5 text-lg font-bold tabular-nums">
                    {fmt(q.salesTotal)}
                  </p>
                  <p
                    className={`mt-0.5 text-[11px] tabular-nums ${
                      active
                        ? 'text-white/80'
                        : q.netProfit >= 0
                          ? 'text-[#15803D]'
                          : 'text-[#DC2626]'
                    }`}
                  >
                    Net Profit: {fmt(q.netProfit)}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-[#E5E5E5] bg-[#FAFAFB] text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
                <th className="py-3 px-4">Quarter / Month</th>
                <th className="py-3 px-3 text-right">Orders</th>
                <th className="py-3 px-3 text-right">Units</th>
                <th className="py-3 px-3 text-right">Sales</th>
                <th className="py-3 px-3 text-right">Stock</th>
                <th className="py-3 px-3 text-right">Payroll</th>
                <th className="py-3 px-3 text-right">Other Exp.</th>
                <th className="py-3 px-3 text-right">Banked</th>
                <th className="py-3 px-4 text-right">Net Profit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F0F0] text-xs">
              {visibleQuarterlyGroups.map((q) => (
                <React.Fragment key={q.quarter}>
                  <tr className="bg-[#F6F6F7] border-y border-[#E5E5E5]">
                    <td
                      colSpan={9}
                      className="py-2 px-4 text-[11px] font-bold uppercase tracking-wider text-[#0A0A0A]"
                    >
                      {q.label} ({q.rangeLabel} {selectedYear})
                    </td>
                  </tr>
                  {q.rows.map((row) => {
                    const isSelected = row.ym === selectedMonthYm;
                    const hasActivity =
                      row.salesTotal > 0 ||
                      row.stockPurchasedTotal > 0 ||
                      row.payrollPaidTotal > 0 ||
                      row.standaloneExpenses > 0 ||
                      row.bankedTotal > 0;
                    return (
                      <tr
                        key={row.ym}
                        onClick={() => setSelectedMonthYm(row.ym)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#FEFCE8]'
                            : hasActivity
                              ? 'hover:bg-[#FAFAFB]'
                              : 'text-[#A3A3A3] hover:bg-[#FAFAFB]'
                        }`}
                      >
                        <td className="py-2.5 px-4 font-semibold text-[#0A0A0A]">
                          {row.monthName}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatCount(row.totalOrders)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatCount(row.soldPerfumes)}
                        </td>
                        <td
                          title={fmtExact(row.salesTotal)}
                          className="py-2.5 px-3 text-right font-semibold text-[#0A0A0A] tabular-nums"
                        >
                          {fmt(row.salesTotal)}
                        </td>
                        <td title={fmtExact(row.stockPurchasedTotal)} className="py-2.5 px-3 text-right tabular-nums">
                          {fmt(row.stockPurchasedTotal)}
                        </td>
                        <td title={fmtExact(row.payrollPaidTotal)} className="py-2.5 px-3 text-right tabular-nums">
                          {fmt(row.payrollPaidTotal)}
                        </td>
                        <td title={fmtExact(row.standaloneExpenses)} className="py-2.5 px-3 text-right tabular-nums">
                          {fmt(row.standaloneExpenses)}
                        </td>
                        <td title={fmtExact(row.bankedTotal)} className="py-2.5 px-3 text-right tabular-nums">
                          {fmt(row.bankedTotal)}
                        </td>
                        <td
                          title={fmtExact(row.netProfit)}
                          className={`py-2.5 px-4 text-right font-bold tabular-nums ${
                            row.netProfit > 0
                              ? 'text-[#15803D]'
                              : row.netProfit < 0
                                ? 'text-[#DC2626]'
                                : ''
                          }`}
                        >
                          {fmt(row.netProfit)}
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="bg-[#FAFAFB] font-bold text-[#0A0A0A] border-t border-[#E5E5E5]">
                    <td className="py-2.5 px-4">Q{q.quarter} Subtotal</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {formatCount(q.totalOrders)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {formatCount(q.soldPerfumes)}
                    </td>
                    <td title={fmtExact(q.salesTotal)} className="py-2.5 px-3 text-right tabular-nums">
                      {fmt(q.salesTotal)}
                    </td>
                    <td title={fmtExact(q.stockPurchasedTotal)} className="py-2.5 px-3 text-right tabular-nums">
                      {fmt(q.stockPurchasedTotal)}
                    </td>
                    <td title={fmtExact(q.payrollPaidTotal)} className="py-2.5 px-3 text-right tabular-nums">
                      {fmt(q.payrollPaidTotal)}
                    </td>
                    <td title={fmtExact(q.standaloneExpenses)} className="py-2.5 px-3 text-right tabular-nums">
                      {fmt(q.standaloneExpenses)}
                    </td>
                    <td title={fmtExact(q.bankedTotal)} className="py-2.5 px-3 text-right tabular-nums">
                      {fmt(q.bankedTotal)}
                    </td>
                    <td
                      title={fmtExact(q.netProfit)}
                      className={`py-2.5 px-4 text-right tabular-nums ${
                        q.netProfit > 0
                          ? 'text-[#15803D]'
                          : q.netProfit < 0
                            ? 'text-[#DC2626]'
                            : ''
                      }`}
                    >
                      {fmt(q.netProfit)}
                    </td>
                  </tr>
                </React.Fragment>
              ))}
              {selectedQuarter === 'all' && (
                <tr className="bg-[#0A0A0A] text-white font-bold">
                  <td className="py-3 px-4">{selectedYear} Full Year Total</td>
                  <td className="py-3 px-3 text-right tabular-nums">
                    {formatCount(yearlyData.totalOrders)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums">
                    {formatCount(yearlyData.soldPerfumes)}
                  </td>
                  <td title={fmtExact(yearlyData.salesTotal)} className="py-3 px-3 text-right tabular-nums text-[#FACC15]">
                    {fmt(yearlyData.salesTotal)}
                  </td>
                  <td title={fmtExact(yearlyData.stockPurchasedTotal)} className="py-3 px-3 text-right tabular-nums">
                    {fmt(yearlyData.stockPurchasedTotal)}
                  </td>
                  <td title={fmtExact(yearlyData.payrollPaidTotal)} className="py-3 px-3 text-right tabular-nums">
                    {fmt(yearlyData.payrollPaidTotal)}
                  </td>
                  <td title={fmtExact(yearlyData.standaloneExpenses)} className="py-3 px-3 text-right tabular-nums">
                    {fmt(yearlyData.standaloneExpenses)}
                  </td>
                  <td title={fmtExact(yearlyData.bankedTotal)} className="py-3 px-3 text-right tabular-nums">
                    {fmt(yearlyData.bankedTotal)}
                  </td>
                  <td title={fmtExact(yearlyData.netProfit)} className="py-3 px-4 text-right tabular-nums text-[#FACC15]">
                    {fmt(yearlyData.netProfit)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}
    </div>
  );
};
