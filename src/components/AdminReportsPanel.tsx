import React, { useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  Download,
  Landmark,
  PackageCheck,
  Receipt,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { siteConfig } from '../config/siteConfig';
import { useStore } from '../context/StoreContext';
import { BranchId, ExpenseCategory, FinanceScope } from '../types/fragrance';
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

function matchesScopeFilter(scope: FinanceScope, branchFilter: 'all' | BranchId): boolean {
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
    operationsLoading,
  } = useStore();

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentYm = `${currentYear}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedMonthYm, setSelectedMonthYm] = useState<string>(currentYm);
  const [branchFilter, setBranchFilter] = useState<'all' | BranchId>('all');
  const [numberMode, setNumberMode] = useState<'easy' | 'exact'>('easy');
  const [pieScope, setPieScope] = useState<'year' | 'month'>('year');
  const [channelPieMode, setChannelPieMode] = useState<'shop' | 'channel'>('shop');
  const [mixPieMode, setMixPieMode] = useState<'sizes' | 'expenses'>('sizes');
  const [refreshStamp, setRefreshStamp] = useState<number>(Date.now());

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
        for (const item of sale.items) {
          const qty = item.quantity || 0;
          soldPerfumes += qty;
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
        sizeCounts,
        stockPurchasedTotal,
        stockPurchasedUnits,
        payrollPaidTotal,
        payrollCount: payrolls.length,
        commissionsTotal,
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

  // 12-month data for Bar Graph and Comparison Table
  const monthlyBreakdownRows = useMemo(() => {
    return MONTH_NAMES.map((name, idx) => {
      const ym = `${selectedYear}-${String(idx + 1).padStart(2, '0')}`;
      const snap = computePeriodSnapshot((rowYm) => rowYm === ym);
      return {
        ym,
        shortMonth: SHORT_MONTHS[idx],
        monthName: name,
        ...snap,
      };
    });
  }, [computePeriodSnapshot, selectedYear]);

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
      'Month',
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
    const rows = monthlyBreakdownRows.map((r) => [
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
    const csv = [headers, ...rows]
      .map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aurahut-business-report-${selectedYear}-${branchFilter}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    onNotify('Report Exported', `${selectedYear} financial report downloaded as CSV.`);
  };

  return (
    <div className="space-y-6">
      {/* EXECUTIVE CONTROLS BAR */}
      <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#737373]">
              Business Intelligence & Visual Reports
            </p>
            <h2 className="text-xl sm:text-2xl font-bold text-[#0A0A0A] tracking-tight mt-0.5">
              Executive Performance Dashboard
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Year Selector */}
            <select
              id="report-year-select"
              aria-label="Select Report Year"
              value={selectedYear}
              onChange={(e) => {
                const nextYear = Number(e.target.value);
                setSelectedYear(nextYear);
                setSelectedMonthYm(`${nextYear}-${selectedMonthYm.slice(5, 7)}`);
              }}
              className="px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs font-bold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  Year: {y}
                </option>
              ))}
            </select>

            {/* Month Picker */}
            <input
              id="report-month-input"
              aria-label="Select Report Month"
              type="month"
              value={selectedMonthYm}
              onChange={(e) => {
                if (e.target.value) {
                  setSelectedMonthYm(e.target.value);
                  setSelectedYear(Number(e.target.value.slice(0, 4)));
                }
              }}
              className="px-3 py-1.5 bg-white border border-[#D4D4D4] rounded-xl text-xs font-bold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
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

            {/* Client-friendly Numbers Format Toggle */}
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
                Easy Read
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
                Exact Cents
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setRefreshStamp(Date.now());
                onNotify('Reports Refreshed', 'Charts and figures updated from live data.');
              }}
              className="px-3 py-2 bg-[#0A0A0A] text-white hover:bg-[#262626] rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Load</span>
            </button>

            <button
              type="button"
              onClick={handleExportYearCsv}
              className="px-3 py-2 rounded-xl border border-[#D4D4D4] bg-white hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* LIVE OPERATIONS SNAPSHOT STRIP */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <button
            type="button"
            onClick={() => onNavigateTab('banking')}
            title={fmtExact(bankSummary.totalSavedBalance)}
            className="text-left p-3.5 rounded-xl border border-[#E5E5E5] hover:border-[#0A0A0A] bg-[#FAFAFB] transition-colors"
          >
            <div className="flex items-center justify-between text-[#737373]">
              <span className="text-[11px] font-semibold uppercase tracking-wider">
                Total Banked & Saved
              </span>
              <Landmark className="w-4 h-4 text-[#0A0A0A]" />
            </div>
            <p className="mt-1 text-lg sm:text-2xl font-bold text-[#0A0A0A] tabular-nums">
              {fmt(bankSummary.totalSavedBalance)}
            </p>
            <p className="text-[11px] text-[#525252] mt-0.5">
              {bankSummary.accountCount} active {bankSummary.accountCount === 1 ? 'account' : 'accounts'} · Open Banking
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('pos')}
            className="text-left p-3.5 rounded-xl border border-[#E5E5E5] hover:border-[#0A0A0A] bg-[#FAFAFB] transition-colors"
          >
            <div className="flex items-center justify-between text-[#737373]">
              <span className="text-[11px] font-semibold uppercase tracking-wider">
                Shop Stock On Hand
              </span>
              <Building2 className="w-4 h-4 text-[#0A0A0A]" />
            </div>
            <p className="mt-1 text-lg sm:text-2xl font-bold text-[#0A0A0A] tabular-nums">
              {formatCount(inventorySnapshot.manziniUnits + inventorySnapshot.mbabaneUnits)} units
            </p>
            <p className="text-[11px] text-[#525252] mt-0.5">
              Manzini {formatCount(inventorySnapshot.manziniUnits)} · Mbabane{' '}
              {formatCount(inventorySnapshot.mbabaneUnits)}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('payroll')}
            className="text-left p-3.5 rounded-xl border border-[#E5E5E5] hover:border-[#0A0A0A] bg-[#FAFAFB] transition-colors"
          >
            <div className="flex items-center justify-between text-[#737373]">
              <span className="text-[11px] font-semibold uppercase tracking-wider">
                Team & Payroll
              </span>
              <Users className="w-4 h-4 text-[#0A0A0A]" />
            </div>
            <p className="mt-1 text-lg sm:text-2xl font-bold text-[#0A0A0A] tabular-nums">
              {employees.filter((e) => e.active).length} active staff
            </p>
            <p className="text-[11px] text-[#525252] mt-0.5">
              {payrollRuns.filter((r) => r.status === 'draft').length} pending payslips · Open Payroll
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('stock-purchases')}
            title={fmtExact(yearlyData.stockPurchasedTotal)}
            className="text-left p-3.5 rounded-xl border border-[#E5E5E5] hover:border-[#0A0A0A] bg-[#FAFAFB] transition-colors"
          >
            <div className="flex items-center justify-between text-[#737373]">
              <span className="text-[11px] font-semibold uppercase tracking-wider">
                Restocked ({selectedYear})
              </span>
              <PackageCheck className="w-4 h-4 text-[#0A0A0A]" />
            </div>
            <p className="mt-1 text-lg sm:text-2xl font-bold text-[#0A0A0A] tabular-nums">
              {formatCount(yearlyData.stockPurchasedUnits)} units
            </p>
            <p className="text-[11px] text-[#525252] mt-0.5">
              Spend {fmt(yearlyData.stockPurchasedTotal)} · Record Restock
            </p>
          </button>
        </div>
      </div>

      {/* HERO VISUAL ANALYTICS: 12-MONTH BAR GRAPH + MONEY ALLOCATION PIE CHART */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-8">
          <MonthlyComparisonBarChart
            year={selectedYear}
            data={chartData}
            selectedMonthYm={selectedMonthYm}
            onSelectMonth={(ym) => setSelectedMonthYm(ym)}
            formatValue={fmt}
          />
        </div>

        <div className="xl:col-span-4 flex flex-col">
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
        </div>
      </div>

      {/* SECOND VISUAL ROW: THREE INTERACTIVE PIE / DONUT CHARTS */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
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

      {/* SECTION 3: 12-MONTH LEDGER TABLE FOR SELECTED YEAR */}
      <div className="bg-white border border-[#E5E5E5] rounded-2xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#E5E5E5] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-[#0A0A0A]">
              {selectedYear} Monthly Breakdown
            </h3>
            <p className="text-xs text-[#737373]">
              Click any month row to sync the charts and deep dive cards above.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-[#E5E5E5] bg-[#FAFAFB] text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
                <th className="py-3 px-4">Month</th>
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
              {monthlyBreakdownRows.map((row) => {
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
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
