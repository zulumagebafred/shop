import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  Printer,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { formatPrice } from '../config/siteConfig';
import { useStore } from '../context/StoreContext';
import { TaxFilingStatus, TaxRegimeType } from '../types/fragrance';
import {
  WatchdogAlert,
  WatchdogCategory,
  WatchdogTargetTab,
  scanBusinessAnomalies,
} from '../utils/businessWatchdog';
import {
  TaxPeriodKey,
  computeTaxComplianceSummary,
} from '../utils/taxCompliance';

export type ComplianceNavTab =
  | WatchdogTargetTab
  | 'assets'
  | 'reports';

interface AdminTaxCompliancePanelProps {
  onNavigateTab: (tab: ComplianceNavTab) => void;
  onNotify: (title: string, subtitle: string) => void;
}

const TARGET_TAB_LABELS: Record<WatchdogTargetTab, string> = {
  pos: 'POS & Store Stock',
  banking: 'Banking & Savings',
  expenses: 'Business Expenses',
  'stock-purchases': 'Restocks & Bottles',
  payroll: 'Payroll & Staff',
  perfumes: 'Perfumes & Pricing',
  audit: 'Audit Trail',
};

const CATEGORIES: WatchdogCategory[] = [
  'Cash & Banking',
  'POS & Discounts',
  'Expenses & Duplicates',
  'Stock & Restocks',
  'Staff & Off-Hours',
  'Payroll',
];

export const AdminTaxCompliancePanel: React.FC<AdminTaxCompliancePanelProps> = ({
  onNavigateTab,
  onNotify,
}) => {
  const {
    posSales,
    stockPurchases,
    businessExpenses,
    bankAccounts,
    bankTransactions,
    payrollRuns,
    employees,
    perfumes,
    referralSales,
    companyAssets,
    yearClosures,
    auditLogs,
    taxFilings,
    watchdogReviews,
    operationsLoading,
    saveTaxFilingSnapshot,
    saveWatchdogReview,
    clearWatchdogReview,
  } = useStore();

  const currentYear = new Date().getFullYear();

  const [subView, setSubView] = useState<'tax' | 'watchdog'>('tax');

  // Tax Calculator Controls
  const [taxYear, setTaxYear] = useState<number>(currentYear);
  const [periodKey, setPeriodKey] = useState<TaxPeriodKey>('annual');
  const [regime, setRegime] = useState<TaxRegimeType>('sole-trader');
  const [vatRegistered, setVatRegistered] = useState<boolean>(false);
  const [presumptiveRate, setPresumptiveRate] = useState<string>('2');

  // Saved Filing Record Form
  const existingFiling = useMemo(
    () =>
      taxFilings.find((f) => f.taxYear === taxYear && f.periodKey === periodKey) ?? null,
    [taxFilings, taxYear, periodKey]
  );
  const [filingStatus, setFilingStatus] = useState<TaxFilingStatus>('draft');
  const [filingRef, setFilingRef] = useState('');
  const [filingDate, setFilingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [filingNotes, setFilingNotes] = useState('');
  const [syncedFilingKey, setSyncedFilingKey] = useState<string>('');
  const [savingFiling, setSavingFiling] = useState(false);

  // Sync filing draft when changing year/period
  const currentFilingKey = `${taxYear}::${periodKey}::${existingFiling?.updatedAtMs ?? 0}`;
  if (currentFilingKey !== syncedFilingKey) {
    setSyncedFilingKey(currentFilingKey);
    if (existingFiling) {
      setFilingStatus(existingFiling.status);
      setFilingRef(existingFiling.referenceNumber);
      setFilingDate(existingFiling.filedDate || new Date().toISOString().slice(0, 10));
      setFilingNotes(existingFiling.notes);
    } else {
      setFilingStatus('draft');
      setFilingRef('');
      setFilingNotes('');
    }
  }

  // Watchdog Filters & Action Note State
  const [watchdogFilter, setWatchdogFilter] = useState<'open' | 'high' | 'resolved'>('open');
  const [watchdogCategory, setWatchdogCategory] = useState<'all' | WatchdogCategory>('all');
  const [activeNoteAlertId, setActiveNoteAlertId] = useState<string | null>(null);
  const [reviewNoteDraft, setReviewNoteDraft] = useState('');
  const [savingReviewId, setSavingReviewId] = useState<string | null>(null);

  // Available tax years from data
  const yearOptions = useMemo(() => {
    const set = new Set<number>([currentYear, currentYear - 1]);
    for (const s of posSales) set.add(new Date(s.createdAtMs).getFullYear());
    for (const e of businessExpenses) {
      const y = Number((e.expenseDate || '').slice(0, 4));
      if (y >= 2020) set.add(y);
    }
    for (const p of stockPurchases) {
      const y = Number((p.purchaseDate || '').slice(0, 4));
      if (y >= 2020) set.add(y);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [currentYear, posSales, businessExpenses, stockPurchases]);

  const taxSummary = useMemo(
    () =>
      computeTaxComplianceSummary({
        taxYear,
        periodKey,
        regime,
        vatRegistered,
        presumptiveRatePercent: Number(presumptiveRate) || 2,
        posSales,
        stockPurchases,
        businessExpenses,
        payrollRuns,
        referralSales,
        companyAssets,
        yearClosures,
      }),
    [
      taxYear,
      periodKey,
      regime,
      vatRegistered,
      presumptiveRate,
      posSales,
      stockPurchases,
      businessExpenses,
      payrollRuns,
      referralSales,
      companyAssets,
      yearClosures,
    ]
  );

  // Business Watchdog Scan
  const allAlerts = useMemo(
    () =>
      scanBusinessAnomalies({
        posSales,
        stockPurchases,
        businessExpenses,
        bankAccounts,
        bankTransactions,
        payrollRuns,
        employees,
        perfumes,
        auditLogs,
      }),
    [
      posSales,
      stockPurchases,
      businessExpenses,
      bankAccounts,
      bankTransactions,
      payrollRuns,
      employees,
      perfumes,
      auditLogs,
    ]
  );

  const reviewByKey = useMemo(() => {
    const map = new Map<string, (typeof watchdogReviews)[number]>();
    for (const r of watchdogReviews) {
      map.set(r.alertKey, r);
    }
    return map;
  }, [watchdogReviews]);

  const openAlerts = useMemo(
    () => allAlerts.filter((a) => !reviewByKey.has(a.id)),
    [allAlerts, reviewByKey]
  );
  const openHighAlerts = useMemo(
    () => openAlerts.filter((a) => a.severity === 'high'),
    [openAlerts]
  );
  const resolvedAlerts = useMemo(
    () => allAlerts.filter((a) => reviewByKey.has(a.id)),
    [allAlerts, reviewByKey]
  );

  const displayedAlerts = useMemo(() => {
    const base =
      watchdogFilter === 'resolved'
        ? resolvedAlerts
        : watchdogFilter === 'high'
          ? openHighAlerts
          : openAlerts;
    if (watchdogCategory === 'all') return base;
    return base.filter((a) => a.category === watchdogCategory);
  }, [watchdogFilter, watchdogCategory, openAlerts, openHighAlerts, resolvedAlerts]);

  const handleSaveFiling = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingFiling(true);
    try {
      await saveTaxFilingSnapshot({
        taxYear,
        periodKey,
        regime,
        vatRegistered,
        grossTurnover: taxSummary.grossTurnover,
        deductibleExpenses: taxSummary.totalDeductibleExpenses,
        taxableProfit: taxSummary.taxableProfit,
        estimatedIncomeTax: taxSummary.estimatedIncomeTax,
        estimatedVatPayable: taxSummary.netVatPayable,
        payeRemitted: taxSummary.payeRemitted,
        enpfRemitted: taxSummary.enpfCombinedRemittance,
        status: filingStatus,
        referenceNumber: filingRef.trim(),
        filedDate: filingDate,
        notes: filingNotes.trim(),
      });
      onNotify(
        'Tax Return Saved',
        `${taxSummary.periodLabel} marked as ${filingStatus.toUpperCase()}.`
      );
    } catch (err) {
      onNotify(
        'Save Failed',
        err instanceof Error ? err.message : 'Could not save tax return record.'
      );
    } finally {
      setSavingFiling(false);
    }
  };

  const handleExportTaxCsv = () => {
    const rows: [string, string][] = [
      ['AuraHut Co. Eswatini Tax Return Summary', taxSummary.periodLabel],
      ['Tax Mode', taxSummary.incomeTaxRuleLabel],
      ['VAT Registered (15%)', vatRegistered ? 'Yes' : 'No'],
      ['Completed Sales Count', String(taxSummary.completedSalesCount)],
      ['Gross Turnover (ZAR/SZL)', taxSummary.grossTurnover.toFixed(2)],
      ['Manzini Branch Sales', taxSummary.manziniTurnover.toFixed(2)],
      ['Mbabane Branch Sales', taxSummary.mbabaneTurnover.toFixed(2)],
      ['Cash Sales', taxSummary.paymentBreakdown.cash.toFixed(2)],
      ['MoMo Sales', taxSummary.paymentBreakdown.momo.toFixed(2)],
      ['Card Sales', taxSummary.paymentBreakdown.card.toFixed(2)],
      ['EFT Sales', taxSummary.paymentBreakdown.eft.toFixed(2)],
      ...taxSummary.expenseBreakdown.map((l): [string, string] => [
        `Deduction: ${l.category}`,
        l.amount.toFixed(2),
      ]),
      ['Total Deductible Expenses', taxSummary.totalDeductibleExpenses.toFixed(2)],
      ['Net Accounting Profit', taxSummary.netAccountingProfit.toFixed(2)],
      ['Taxable Profit', taxSummary.taxableProfit.toFixed(2)],
      ['Estimated Income Tax Due', taxSummary.estimatedIncomeTax.toFixed(2)],
      ['Output VAT (15%)', taxSummary.outputVat15.toFixed(2)],
      ['Claimable Input VAT (15%)', taxSummary.inputVatClaimable.toFixed(2)],
      ['Net VAT Payable / (Refund)', taxSummary.netVatPayable.toFixed(2)],
      ['Staff PAYE Deducted', taxSummary.payeRemitted.toFixed(2)],
      ['Staff ENPF Employee (5%)', taxSummary.enpfEmployeeTotal.toFixed(2)],
      ['Company ENPF Employer (5%)', taxSummary.enpfEmployerTotal.toFixed(2)],
      ['Combined ENPF Due', taxSummary.enpfCombinedRemittance.toFixed(2)],
      ['Total Tax & Statutory Liability', taxSummary.totalTaxAndStatutoryLiability.toFixed(2)],
      ['Company Assets Cost', taxSummary.activeAssetsCost.toFixed(2)],
      ['Estimated 20% Wear & Tear', taxSummary.suggestedWearAndTearNote.toFixed(2)],
    ];

    const csv = rows
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aurahut-ers-tax-${taxYear}-${periodKey}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify('Tax CSV Downloaded', `${taxSummary.periodLabel} summary saved.`);
  };

  const handleMarkReviewed = async (
    alert: WatchdogAlert,
    status: 'checked' | 'dismissed'
  ) => {
    setSavingReviewId(alert.id);
    try {
      await saveWatchdogReview({
        alertKey: alert.id,
        title: alert.title,
        status,
        note: reviewNoteDraft.trim() || (status === 'checked' ? 'Verified by owner' : 'Dismissed'),
      });
      setActiveNoteAlertId(null);
      setReviewNoteDraft('');
      onNotify(
        status === 'checked' ? 'Alert Marked Checked' : 'Alert Dismissed',
        alert.title
      );
    } catch (err) {
      onNotify('Update Failed', err instanceof Error ? err.message : 'Try again.');
    } finally {
      setSavingReviewId(null);
    }
  };

  const handleReopenAlert = async (alertKey: string) => {
    setSavingReviewId(alertKey);
    try {
      await clearWatchdogReview(alertKey);
      onNotify('Alert Reopened', 'Moved back to Open Alerts for review.');
    } catch (err) {
      onNotify('Update Failed', err instanceof Error ? err.message : 'Try again.');
    } finally {
      setSavingReviewId(null);
    }
  };

  const renderTaxReturnPrintSheet = () => (
    <div className="bg-white text-[#0A0A0A] p-8 space-y-6 text-xs">
      <div className="flex items-start justify-between border-b-2 border-[#0A0A0A] pb-4">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-widest text-[#525252]">
            AuraHut Co. Eswatini · Manzini & Mbabane
          </p>
          <h1 className="text-2xl font-bold mt-1">
            ERS Tax Return & Statutory Summary
          </h1>
          <p className="text-xs text-[#525252] mt-0.5">
            Period: <strong>{taxSummary.periodLabel}</strong> · {taxSummary.incomeTaxRuleLabel}
          </p>
        </div>
        <div className="text-right tabular-nums">
          <p className="text-[10px] uppercase text-[#525252]">Generated</p>
          <p className="font-bold">{new Date().toLocaleDateString()}</p>
          {existingFiling && (
            <p className="mt-1 font-bold uppercase">
              Status: {existingFiling.status}
              {existingFiling.referenceNumber ? ` · Ref ${existingFiling.referenceNumber}` : ''}
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-4 gap-3 border border-[#D4D4D4] rounded-xl p-4">
        <div>
          <p className="text-[10px] uppercase text-[#525252]">Gross Turnover</p>
          <p className="text-lg font-bold tabular-nums">{formatPrice(taxSummary.grossTurnover)}</p>
        </div>
        <div>
          <p className="text-[10px] uppercase text-[#525252]">Deductible Expenses</p>
          <p className="text-lg font-bold tabular-nums">
            {formatPrice(taxSummary.totalDeductibleExpenses)}
          </p>
        </div>
        <div>
          <p className="text-[10px] uppercase text-[#525252]">Taxable Profit</p>
          <p className="text-lg font-bold tabular-nums">{formatPrice(taxSummary.taxableProfit)}</p>
        </div>
        <div>
          <p className="text-[10px] uppercase text-[#525252]">Est. Income Tax</p>
          <p className="text-lg font-bold tabular-nums">
            {formatPrice(taxSummary.estimatedIncomeTax)}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-6">
        <div className="space-y-2">
          <h2 className="font-bold uppercase tracking-wider border-b border-[#D4D4D4] pb-1">
            Sales Breakdown ({taxSummary.completedSalesCount} orders)
          </h2>
          <div className="flex justify-between">
            <span>Manzini Branch</span>
            <span className="font-semibold tabular-nums">
              {formatPrice(taxSummary.manziniTurnover)}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Mbabane Branch</span>
            <span className="font-semibold tabular-nums">
              {formatPrice(taxSummary.mbabaneTurnover)}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Cash / MoMo</span>
            <span className="font-semibold tabular-nums">
              {formatPrice(
                taxSummary.paymentBreakdown.cash + taxSummary.paymentBreakdown.momo
              )}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Card / EFT</span>
            <span className="font-semibold tabular-nums">
              {formatPrice(
                taxSummary.paymentBreakdown.card + taxSummary.paymentBreakdown.eft
              )}
            </span>
          </div>
        </div>

        <div className="space-y-2">
          <h2 className="font-bold uppercase tracking-wider border-b border-[#D4D4D4] pb-1">
            Statutory & Payroll Summary
          </h2>
          <div className="flex justify-between">
            <span>Staff PAYE Remitted</span>
            <span className="font-semibold tabular-nums">
              {formatPrice(taxSummary.payeRemitted)}
            </span>
          </div>
          <div className="flex justify-between">
            <span>ENPF Combined (Employee + Employer)</span>
            <span className="font-semibold tabular-nums">
              {formatPrice(taxSummary.enpfCombinedRemittance)}
            </span>
          </div>
          {vatRegistered && (
            <div className="flex justify-between">
              <span>Net 15% VAT Payable</span>
              <span className="font-semibold tabular-nums">
                {formatPrice(taxSummary.netVatPayable)}
              </span>
            </div>
          )}
          <div className="flex justify-between border-t border-[#D4D4D4] pt-1 font-bold">
            <span>Combined Tax & Statutory Total</span>
            <span className="tabular-nums">
              {formatPrice(taxSummary.totalTaxAndStatutoryLiability)}
            </span>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <h2 className="font-bold uppercase tracking-wider border-b border-[#D4D4D4] pb-1">
          Deductible Business Expenses (No Double Counting)
        </h2>
        {taxSummary.expenseBreakdown.map((line) => (
          <div key={line.category} className="flex justify-between py-0.5">
            <span>{line.category}</span>
            <span className="font-semibold tabular-nums">{formatPrice(line.amount)}</span>
          </div>
        ))}
        <div className="flex justify-between border-t border-[#0A0A0A] pt-1.5 font-bold">
          <span>Total Deductible Expenses</span>
          <span className="tabular-nums">{formatPrice(taxSummary.totalDeductibleExpenses)}</span>
        </div>
      </div>

      <p className="text-[10px] text-[#525252] border-t border-[#E5E5E5] pt-4">
        Note: Figures are compiled from your live AuraHut Co. POS sales, supplier restocks,
        expense ledger, and payroll records to help prepare Eswatini Revenue Service (ERS) returns.
        Confirm with your bookkeeper before final e-Tax submission.
      </p>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Top Banner + Sub-view Switcher */}
      <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Calculator className="w-5 h-5 text-[#0A0A0A]" />
            <h2 className="text-lg sm:text-xl font-bold text-[#0A0A0A]">
              Tax Returns (ERS) & Business Watchdog
            </h2>
          </div>
          <p className="text-xs text-[#525252]">
            Automatic Eswatini Revenue Service tax summary plus an instant check for missing money,
            unusual discounts, or things that do not add up.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-[#D4D4D4] bg-[#F6F6F7] p-1 self-start lg:self-auto">
          <button
            type="button"
            onClick={() => setSubView('tax')}
            className={`px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
              subView === 'tax'
                ? 'bg-[#0A0A0A] text-white'
                : 'text-[#525252] hover:text-[#0A0A0A]'
            }`}
          >
            <Calculator className="w-3.5 h-3.5" />
            <span>Tax Return Calculator</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('watchdog')}
            className={`px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
              subView === 'watchdog'
                ? 'bg-[#0A0A0A] text-white'
                : 'text-[#525252] hover:text-[#0A0A0A]'
            }`}
          >
            <ShieldAlert
              className={`w-3.5 h-3.5 ${
                openHighAlerts.length > 0 && subView !== 'watchdog' ? 'text-[#DC2626]' : ''
              }`}
            />
            <span>
              Watchdog Checks ({openAlerts.length})
            </span>
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* SUB-VIEW 1: ESWATINI TAX RETURNS (ERS) HELPER                         */}
      {/* ===================================================================== */}
      {subView === 'tax' && (
        <div className="space-y-6">
          {/* Controls Strip */}
          <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                  Tax Year
                </label>
                <select
                  value={taxYear}
                  onChange={(e) => setTaxYear(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs font-bold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y} Tax Year
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                  Period / Quarter
                </label>
                <select
                  value={periodKey}
                  onChange={(e) => setPeriodKey(e.target.value as TaxPeriodKey)}
                  className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs font-bold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                >
                  <option value="annual">Full Year (Jan – Dec)</option>
                  <option value="Q1">Quarter 1 (Jan – Mar)</option>
                  <option value="Q2">Quarter 2 (Apr – Jun)</option>
                  <option value="Q3">Quarter 3 (Jul – Sep)</option>
                  <option value="Q4">Quarter 4 (Oct – Dec)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                  Business Tax Type (ERS)
                </label>
                <select
                  value={regime}
                  onChange={(e) => setRegime(e.target.value as TaxRegimeType)}
                  className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs font-bold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                >
                  <option value="sole-trader">Sole Trader (Individual Brackets)</option>
                  <option value="company-pty">Registered Company (Pty Ltd · 27.5%)</option>
                  <option value="presumptive-turnover">Simplified Turnover Estimate (%)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                  {regime === 'presumptive-turnover'
                    ? 'Turnover Tax Rate (%)'
                    : 'VAT Registration'}
                </label>
                {regime === 'presumptive-turnover' ? (
                  <input
                    type="number"
                    min={0}
                    max={25}
                    step="0.5"
                    value={presumptiveRate}
                    onChange={(e) => setPresumptiveRate(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs font-bold text-[#0A0A0A] tabular-nums"
                  />
                ) : (
                  <label className="flex items-center gap-2 px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs font-semibold text-[#0A0A0A] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={vatRegistered}
                      onChange={(e) => setVatRegistered(e.target.checked)}
                      className="w-4 h-4 accent-[#0A0A0A]"
                    />
                    <span>VAT Registered (15%)</span>
                  </label>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5E5E5]">
              <p className="text-xs text-[#525252]">
                Showing: <strong className="text-[#0A0A0A]">{taxSummary.periodLabel}</strong> ·{' '}
                {taxSummary.incomeTaxRuleLabel}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportTaxCsv}
                  className="px-3.5 py-2 rounded-xl border border-[#D4D4D4] bg-white hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download ERS CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 rounded-xl bg-[#0A0A0A] hover:bg-[#262626] text-white text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Tax Summary</span>
                </button>
              </div>
            </div>
          </div>

          {/* Primary Tax KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
                Gross Business Sales
              </p>
              <p className="mt-1 text-2xl font-bold text-[#0A0A0A] tabular-nums">
                {formatPrice(taxSummary.grossTurnover)}
              </p>
              <p className="mt-0.5 text-[11px] text-[#525252] tabular-nums">
                {taxSummary.completedSalesCount} completed orders
              </p>
            </div>

            <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
                Deductible Costs
              </p>
              <p className="mt-1 text-2xl font-bold text-[#0A0A0A] tabular-nums">
                {formatPrice(taxSummary.totalDeductibleExpenses)}
              </p>
              <p className="mt-0.5 text-[11px] text-[#525252]">
                Stock + Staff + Rent & Bills
              </p>
            </div>

            <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
                Net Taxable Profit
              </p>
              <p
                className={`mt-1 text-2xl font-bold tabular-nums ${
                  taxSummary.netAccountingProfit >= 0 ? 'text-[#15803D]' : 'text-[#DC2626]'
                }`}
              >
                {formatPrice(taxSummary.netAccountingProfit)}
              </p>
              <p className="mt-0.5 text-[11px] text-[#525252]">Sales minus allowable costs</p>
            </div>

            <div className="bg-[#0A0A0A] text-white rounded-2xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-white/70">
                Estimated Income Tax
              </p>
              <p className="mt-1 text-2xl font-bold text-[#FACC15] tabular-nums">
                {formatPrice(taxSummary.estimatedIncomeTax)}
              </p>
              <p className="mt-0.5 text-[11px] text-white/80 tabular-nums">
                2 Provisional payments: {formatPrice(taxSummary.provisionalInstallmentEach)} each
              </p>
            </div>
          </div>

          {/* Filing Readiness Checklist (Plain English) */}
          <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-[#0A0A0A]" />
              <h3 className="text-sm font-bold uppercase tracking-wider text-[#0A0A0A]">
                Before You Submit Your Tax Return — 3 Quick Checks
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-[#FAFAFB] border border-[#E5E5E5] flex flex-col justify-between gap-2">
                <div className="space-y-1">
                  <p className="font-bold text-[#0A0A0A] flex items-center gap-1.5">
                    {taxSummary.yearExpenseClosureStatus === 'confirmed' ? (
                      <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-[#A16207] shrink-0" />
                    )}
                    <span>1. {taxYear} Year-End Expenses</span>
                  </p>
                  <p className="text-[#525252]">
                    {taxSummary.yearExpenseClosureStatus === 'confirmed'
                      ? `${taxYear} expenses are confirmed and locked for tax filing.`
                      : `${taxYear} expenses have not been confirmed yet at year-end.`}
                  </p>
                </div>
                {taxSummary.yearExpenseClosureStatus !== 'confirmed' && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('reports')}
                    className="self-start text-[11px] font-bold text-[#0A0A0A] underline inline-flex items-center gap-1"
                  >
                    <span>Confirm in Reports</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-[#FAFAFB] border border-[#E5E5E5] flex flex-col justify-between gap-2">
                <div className="space-y-1">
                  <p className="font-bold text-[#0A0A0A] flex items-center gap-1.5">
                    {openHighAlerts.length === 0 ? (
                      <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 text-[#DC2626] shrink-0" />
                    )}
                    <span>2. Business Watchdog Red Flags</span>
                  </p>
                  <p className="text-[#525252]">
                    {openHighAlerts.length === 0
                      ? 'No high-priority gaps or duplicate entries open.'
                      : `${openHighAlerts.length} urgent issue(s) need checking (unbanked cash, duplicates, or cancellations).`}
                  </p>
                </div>
                {openAlerts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSubView('watchdog')}
                    className="self-start text-[11px] font-bold text-[#DC2626] underline inline-flex items-center gap-1"
                  >
                    <span>Review {openAlerts.length} Watchdog Alert(s)</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-[#FAFAFB] border border-[#E5E5E5] flex flex-col justify-between gap-2">
                <div className="space-y-1">
                  <p className="font-bold text-[#0A0A0A] flex items-center gap-1.5">
                    {taxSummary.expensesMissingRefCount === 0 ? (
                      <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-[#A16207] shrink-0" />
                    )}
                    <span>3. Expense Receipts (≥ R500)</span>
                  </p>
                  <p className="text-[#525252]">
                    {taxSummary.expensesMissingRefCount === 0
                      ? 'All major expenses have receipt or invoice numbers.'
                      : `${taxSummary.expensesMissingRefCount} major expense(s) (${formatPrice(
                          taxSummary.largeExpensesMissingRefAmount
                        )}) are missing receipt references.`}
                  </p>
                </div>
                {taxSummary.expensesMissingRefCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('expenses')}
                    className="self-start text-[11px] font-bold text-[#0A0A0A] underline inline-flex items-center gap-1"
                  >
                    <span>Add Receipt Numbers</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Two-Column Detailed Breakdown: Revenue + Statutory vs Expenses */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Revenue, VAT & Staff Statutory Remittances */}
            <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-5 text-xs">
              <div className="space-y-2">
                <h3 className="text-sm font-bold uppercase tracking-wider text-[#0A0A0A] border-b border-[#E5E5E5] pb-2">
                  Turnover by Branch & Payment Type
                </h3>
                <div className="flex justify-between py-1">
                  <span className="text-[#525252]">Manzini Branch Sales</span>
                  <span className="font-semibold tabular-nums">
                    {formatPrice(taxSummary.manziniTurnover)}
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-[#525252]">Mbabane Branch Sales</span>
                  <span className="font-semibold tabular-nums">
                    {formatPrice(taxSummary.mbabaneTurnover)}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-t border-[#F0F0F0]">
                  <span className="text-[#525252]">In-Store POS · Online Orders</span>
                  <span className="font-semibold tabular-nums">
                    {formatPrice(taxSummary.inStoreTurnover)} ·{' '}
                    {formatPrice(taxSummary.onlineTurnover)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] text-[#525252]">
                  <div className="p-2.5 rounded-xl bg-[#FAFAFB] border border-[#E5E5E5] flex justify-between">
                    <span>Cash</span>
                    <strong className="text-[#0A0A0A] tabular-nums">
                      {formatPrice(taxSummary.paymentBreakdown.cash)}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#FAFAFB] border border-[#E5E5E5] flex justify-between">
                    <span>MoMo</span>
                    <strong className="text-[#0A0A0A] tabular-nums">
                      {formatPrice(taxSummary.paymentBreakdown.momo)}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#FAFAFB] border border-[#E5E5E5] flex justify-between">
                    <span>Card</span>
                    <strong className="text-[#0A0A0A] tabular-nums">
                      {formatPrice(taxSummary.paymentBreakdown.card)}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#FAFAFB] border border-[#E5E5E5] flex justify-between">
                    <span>EFT</span>
                    <strong className="text-[#0A0A0A] tabular-nums">
                      {formatPrice(taxSummary.paymentBreakdown.eft)}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Staff PAYE + ENPF Statutory Remittances */}
              <div className="space-y-2 pt-2 border-t border-[#E5E5E5]">
                <h3 className="text-sm font-bold uppercase tracking-wider text-[#0A0A0A]">
                  Staff Tax Already Tracked (PAYE & ENPF)
                </h3>
                <div className="flex justify-between py-1">
                  <span className="text-[#525252]">Staff PAYE Income Tax (Due to ERS)</span>
                  <span className="font-semibold tabular-nums">
                    {formatPrice(taxSummary.payeRemitted)}
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-[#525252]">ENPF Employee Deduction (5%)</span>
                  <span className="font-semibold tabular-nums">
                    {formatPrice(taxSummary.enpfEmployeeTotal)}
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-[#525252]">ENPF Employer Share (5%)</span>
                  <span className="font-semibold tabular-nums">
                    {formatPrice(taxSummary.enpfEmployerTotal)}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-t border-[#E5E5E5] font-bold text-[#0A0A0A]">
                  <span>Total ENPF Remittance (Combined)</span>
                  <span className="tabular-nums">
                    {formatPrice(taxSummary.enpfCombinedRemittance)}
                  </span>
                </div>
              </div>

              {/* Optional 15% VAT */}
              {vatRegistered && (
                <div className="space-y-2 pt-2 border-t border-[#E5E5E5]">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-[#0A0A0A]">
                    15% Eswatini VAT Estimate
                  </h3>
                  <div className="flex justify-between py-1">
                    <span className="text-[#525252]">Output VAT on Sales (15%)</span>
                    <span className="font-semibold tabular-nums">
                      {formatPrice(taxSummary.outputVat15)}
                    </span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-[#525252]">Claimable Input VAT on Stock & Bills</span>
                    <span className="font-semibold text-[#15803D] tabular-nums">
                      -{formatPrice(taxSummary.inputVatClaimable)}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-t border-[#E5E5E5] font-bold text-[#0A0A0A]">
                    <span>Net VAT Payable / (Refund Due)</span>
                    <span className="tabular-nums">{formatPrice(taxSummary.netVatPayable)}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Deductible Business Expenses + Assets Depreciation */}
            <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-5 text-xs">
              <div className="space-y-2">
                <h3 className="text-sm font-bold uppercase tracking-wider text-[#0A0A0A] border-b border-[#E5E5E5] pb-2">
                  Allowable Deductions (Zero Double-Counting)
                </h3>
                {taxSummary.expenseBreakdown.length === 0 ? (
                  <p className="text-[#737373] py-4">
                    No expenses, stock restocks, or paid payroll recorded in{' '}
                    {taxSummary.periodLabel}.
                  </p>
                ) : (
                  <div className="divide-y divide-[#F0F0F0]">
                    {taxSummary.expenseBreakdown.map((item) => (
                      <div key={item.category} className="flex justify-between py-2">
                        <span className="text-[#262626] font-medium">{item.category}</span>
                        <span className="font-bold text-[#0A0A0A] tabular-nums">
                          {formatPrice(item.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex justify-between py-2.5 border-t-2 border-[#0A0A0A] font-bold text-sm text-[#0A0A0A]">
                  <span>Total Deductible Business Costs</span>
                  <span className="tabular-nums">
                    {formatPrice(taxSummary.totalDeductibleExpenses)}
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#FAFAFB] border border-[#E5E5E5] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-[#0A0A0A]">Company Assets & Wear-and-Tear</p>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('assets')}
                    className="text-[11px] font-bold text-[#0A0A0A] underline"
                  >
                    Manage Assets
                  </button>
                </div>
                <div className="flex justify-between text-[#525252]">
                  <span>Active Equipment & Furniture Cost</span>
                  <strong className="text-[#0A0A0A] tabular-nums">
                    {formatPrice(taxSummary.activeAssetsCost)}
                  </strong>
                </div>
                <div className="flex justify-between text-[#525252]">
                  <span>Suggested Annual Wear-and-Tear Reference (20%)</span>
                  <strong className="text-[#15803D] tabular-nums">
                    {formatPrice(taxSummary.suggestedWearAndTearNote)}
                  </strong>
                </div>
                <p className="text-[11px] text-[#737373]">
                  Note: Wear-and-tear allowance on business equipment is separate from daily
                  expenses and can lower your final ERS tax bill.
                </p>
              </div>
            </div>
          </div>

          {/* Save Filing Status & Reference */}
          <form
            onSubmit={handleSaveFiling}
            className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E5E5E5] pb-3">
              <div>
                <h3 className="text-sm font-bold uppercase tracking-wider text-[#0A0A0A]">
                  Save Tax Return Record ({taxSummary.periodLabel})
                </h3>
                <p className="text-xs text-[#525252]">
                  Keep your ERS receipt number, submission date, and status safely recorded.
                </p>
              </div>
              {existingFiling && (
                <span className="text-xs font-bold uppercase text-[#15803D]">
                  Saved: {existingFiling.status}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                  Filing Status
                </label>
                <select
                  value={filingStatus}
                  onChange={(e) => setFilingStatus(e.target.value as TaxFilingStatus)}
                  className="w-full px-3 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs font-bold text-[#0A0A0A]"
                >
                  <option value="draft">Draft / Working On It</option>
                  <option value="ready">Ready to Submit to ERS</option>
                  <option value="filed">Submitted / Filed with ERS</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                  ERS Reference / Receipt #
                </label>
                <input
                  type="text"
                  value={filingRef}
                  onChange={(e) => setFilingRef(e.target.value)}
                  placeholder="e.g. ERS-2026-88410"
                  className="w-full px-3 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A]"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                  Submission Date
                </label>
                <input
                  type="date"
                  value={filingDate}
                  onChange={(e) => setFilingDate(e.target.value)}
                  className="w-full px-3 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A]"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                  Note / Accountant Name
                </label>
                <input
                  type="text"
                  value={filingNotes}
                  onChange={(e) => setFilingNotes(e.target.value)}
                  placeholder="Optional reminder"
                  className="w-full px-3 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A]"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingFiling}
                className="px-5 py-2.5 rounded-xl bg-[#0A0A0A] hover:bg-[#262626] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-50"
              >
                {savingFiling ? 'Saving...' : 'Save Tax Return Record'}
              </button>
            </div>
          </form>

          {/* Saved Filings Ledger */}
          {taxFilings.length > 0 && (
            <div className="bg-white border border-[#E5E5E5] rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-[#E5E5E5]">
                <h3 className="text-sm font-bold uppercase tracking-wider text-[#0A0A0A]">
                  Saved Tax Filing History
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E5E5E5] bg-[#FAFAFB] text-[10px] font-bold uppercase tracking-wider text-[#737373]">
                      <th className="py-2.5 px-4">Period</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Turnover</th>
                      <th className="py-2.5 px-3 text-right">Taxable Profit</th>
                      <th className="py-2.5 px-3 text-right">Est. Tax</th>
                      <th className="py-2.5 px-4">ERS Reference</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E5E5]">
                    {taxFilings.map((f) => (
                      <tr key={f.id}>
                        <td className="py-2.5 px-4 font-bold text-[#0A0A0A]">
                          {f.taxYear} · {f.periodKey === 'annual' ? 'Full Year' : f.periodKey}
                        </td>
                        <td className="py-2.5 px-3 uppercase font-bold">
                          <span
                            className={
                              f.status === 'filed'
                                ? 'text-[#15803D]'
                                : f.status === 'ready'
                                  ? 'text-[#A16207]'
                                  : 'text-[#737373]'
                            }
                          >
                            {f.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatPrice(f.grossTurnover)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatPrice(f.taxableProfit)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold tabular-nums">
                          {formatPrice(f.estimatedIncomeTax)}
                        </td>
                        <td className="py-2.5 px-4 text-[#525252]">
                          {f.referenceNumber || '—'} {f.filedDate ? `· ${f.filedDate}` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-VIEW 2: BUSINESS WATCHDOG ("SEE WHEN THINGS DON'T ADD UP")        */}
      {/* ===================================================================== */}
      {subView === 'watchdog' && (
        <div className="space-y-5">
          {/* Watchdog KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
                Open Alerts
              </p>
              <p
                className={`mt-1 text-2xl font-bold tabular-nums ${
                  openAlerts.length > 0 ? 'text-[#0A0A0A]' : 'text-[#15803D]'
                }`}
              >
                {openAlerts.length}
              </p>
              <p className="mt-0.5 text-[11px] text-[#525252]">Needs your quick look</p>
            </div>

            <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
                High Priority Red Flags
              </p>
              <p
                className={`mt-1 text-2xl font-bold tabular-nums ${
                  openHighAlerts.length > 0 ? 'text-[#DC2626]' : 'text-[#15803D]'
                }`}
              >
                {openHighAlerts.length}
              </p>
              <p className="mt-0.5 text-[11px] text-[#525252]">Possible cash/stock leak</p>
            </div>

            <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
                Medium / Routine Checks
              </p>
              <p className="mt-1 text-2xl font-bold text-[#0A0A0A] tabular-nums">
                {openAlerts.length - openHighAlerts.length}
              </p>
              <p className="mt-0.5 text-[11px] text-[#525252]">Receipts or small notes</p>
            </div>

            <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
                Checked & Cleared
              </p>
              <p className="mt-1 text-2xl font-bold text-[#15803D] tabular-nums">
                {resolvedAlerts.length}
              </p>
              <p className="mt-0.5 text-[11px] text-[#525252]">Verified by owner</p>
            </div>
          </div>

          {/* Filter Toolbar */}
          <div className="bg-white border border-[#E5E5E5] rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setWatchdogFilter('open')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border ${
                  watchdogFilter === 'open'
                    ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                    : 'bg-white text-[#525252] border-[#D4D4D4]'
                }`}
              >
                Open ({openAlerts.length})
              </button>
              <button
                type="button"
                onClick={() => setWatchdogFilter('high')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border ${
                  watchdogFilter === 'high'
                    ? 'bg-[#DC2626] text-white border-[#DC2626]'
                    : 'bg-white text-[#DC2626] border-[#FCA5A5]'
                }`}
              >
                High Priority ({openHighAlerts.length})
              </button>
              <button
                type="button"
                onClick={() => setWatchdogFilter('resolved')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border ${
                  watchdogFilter === 'resolved'
                    ? 'bg-[#15803D] text-white border-[#15803D]'
                    : 'bg-white text-[#525252] border-[#D4D4D4]'
                }`}
              >
                Checked / Dismissed ({resolvedAlerts.length})
              </button>
            </div>

            <select
              value={watchdogCategory}
              onChange={(e) =>
                setWatchdogCategory(e.target.value as 'all' | WatchdogCategory)
              }
              className="px-3.5 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs font-semibold text-[#0A0A0A]"
            >
              <option value="all">All Check Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {/* Alerts Feed */}
          {operationsLoading ? (
            <p className="p-6 text-xs text-[#737373]">Scanning store records...</p>
          ) : displayedAlerts.length === 0 ? (
            <div className="bg-white border border-[#E5E5E5] rounded-2xl p-10 text-center space-y-2">
              <ShieldCheck className="w-8 h-8 mx-auto text-[#15803D]" />
              <p className="text-base font-bold text-[#0A0A0A]">
                {watchdogFilter === 'resolved'
                  ? 'No Checked Alerts Yet'
                  : 'Everything Adds Up Cleanly'}
              </p>
              <p className="text-xs text-[#525252] max-w-md mx-auto">
                {watchdogFilter === 'resolved'
                  ? 'Alerts you verify or dismiss will appear here with your owner notes.'
                  : 'No unbanked cash gaps, duplicate expenses, suspicious cancellations, or restock mismatches found in this view.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {displayedAlerts.map((alert) => {
                const review = reviewByKey.get(alert.id);
                const severityLabel =
                  alert.severity === 'high'
                    ? 'HIGH PRIORITY'
                    : alert.severity === 'medium'
                      ? 'MEDIUM CHECK'
                      : 'ROUTINE NOTE';
                const severityColor =
                  alert.severity === 'high'
                    ? 'text-[#DC2626]'
                    : alert.severity === 'medium'
                      ? 'text-[#A16207]'
                      : 'text-[#525252]';

                return (
                  <div
                    key={alert.id}
                    className={`bg-white border rounded-2xl p-4 sm:p-5 space-y-3 ${
                      alert.severity === 'high' && !review
                        ? 'border-[#FCA5A5]'
                        : 'border-[#E5E5E5]'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#737373]">
                          <span className={severityColor}>{severityLabel}</span> · {alert.category}
                          {alert.dateLabel ? ` · ${alert.dateLabel}` : ''}
                          {alert.actorOrBranch ? ` · ${alert.actorOrBranch}` : ''}
                        </p>
                        <h4 className="text-sm sm:text-base font-bold text-[#0A0A0A]">
                          {alert.title}
                        </h4>
                      </div>

                      {typeof alert.amountAtRisk === 'number' && alert.amountAtRisk > 0 && (
                        <div className="text-left sm:text-right shrink-0">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#737373] block">
                            Amount Involved
                          </span>
                          <span className="text-base font-bold text-[#0A0A0A] tabular-nums">
                            {formatPrice(alert.amountAtRisk)}
                          </span>
                        </div>
                      )}
                    </div>

                    <p className="text-xs text-[#404040] leading-relaxed">{alert.explanation}</p>

                    {review && (
                      <div className="p-3 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-xs text-[#166534] flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <strong>
                            {review.status === 'checked' ? 'Marked Checked' : 'Dismissed'}
                          </strong>{' '}
                          by {review.actorEmail} ({new Date(review.reviewedAtMs).toLocaleDateString()}
                          ): {review.note}
                        </span>
                        <button
                          type="button"
                          disabled={savingReviewId === alert.id}
                          onClick={() => handleReopenAlert(alert.id)}
                          className="font-bold text-[#0A0A0A] hover:underline inline-flex items-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reopen</span>
                        </button>
                      </div>
                    )}

                    {!review && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#F0F0F0]">
                        <button
                          type="button"
                          onClick={() => onNavigateTab(alert.targetTab)}
                          className="px-3.5 py-2 rounded-xl bg-[#0A0A0A] hover:bg-[#262626] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <span>Check in {TARGET_TAB_LABELS[alert.targetTab]}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>

                        {activeNoteAlertId === alert.id ? (
                          <div className="flex flex-wrap items-center gap-2 flex-1 justify-end">
                            <input
                              type="text"
                              value={reviewNoteDraft}
                              onChange={(e) => setReviewNoteDraft(e.target.value)}
                              placeholder="Optional note (e.g. Owner counted cash, OK)"
                              className="px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs min-w-[200px]"
                            />
                            <button
                              type="button"
                              disabled={savingReviewId === alert.id}
                              onClick={() => handleMarkReviewed(alert, 'checked')}
                              className="px-3 py-2 rounded-xl bg-[#15803D] text-white text-xs font-bold"
                            >
                              {savingReviewId === alert.id ? 'Saving...' : 'Save Check'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveNoteAlertId(null);
                                setReviewNoteDraft('');
                              }}
                              className="px-2.5 py-2 text-xs font-semibold text-[#737373]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveNoteAlertId(alert.id);
                                setReviewNoteDraft('');
                              }}
                              className="px-3 py-2 rounded-xl border border-[#D4D4D4] bg-white hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A]"
                            >
                              Mark Checked
                            </button>
                            <button
                              type="button"
                              disabled={savingReviewId === alert.id}
                              onClick={() => handleMarkReviewed(alert, 'dismissed')}
                              className="px-3 py-2 rounded-xl border border-[#D4D4D4] bg-white hover:border-[#737373] text-xs font-semibold text-[#525252]"
                            >
                              Dismiss
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* A4 Print Portal for Tax Return Summary */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div id="tax-return-print-portal" className="hidden print:block">
            {renderTaxReturnPrintSheet()}
          </div>,
          document.body
        )}
    </div>
  );
};
