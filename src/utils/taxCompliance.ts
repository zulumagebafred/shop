import {
  BusinessExpense,
  CompanyAsset,
  ExpenseCategory,
  PayrollRun,
  PosSale,
  ReferralSale,
  StockPurchase,
  TaxRegimeType,
  YearExpenseClosure,
} from '../types/fragrance';

export type TaxPeriodKey = 'annual' | 'Q1' | 'Q2' | 'Q3' | 'Q4';

export interface TaxCalculationInput {
  taxYear: number;
  periodKey: TaxPeriodKey;
  regime: TaxRegimeType;
  vatRegistered: boolean;
  presumptiveRatePercent?: number;
  posSales: PosSale[];
  stockPurchases: StockPurchase[];
  businessExpenses: BusinessExpense[];
  payrollRuns: PayrollRun[];
  referralSales: ReferralSale[];
  companyAssets: CompanyAsset[];
  yearClosures: YearExpenseClosure[];
}

export interface TaxExpenseBreakdownLine {
  category: string;
  amount: number;
}

export interface TaxComputationResult {
  taxYear: number;
  periodKey: TaxPeriodKey;
  periodLabel: string;
  regime: TaxRegimeType;
  vatRegistered: boolean;
  completedSalesCount: number;
  grossTurnover: number;
  inStoreTurnover: number;
  onlineTurnover: number;
  manziniTurnover: number;
  mbabaneTurnover: number;
  paymentBreakdown: {
    cash: number;
    momo: number;
    card: number;
    eft: number;
  };
  stockRestocksCost: number;
  payrollGrossAndEmployerCost: number;
  payrollNetPaid: number;
  payeRemitted: number;
  enpfEmployeeTotal: number;
  enpfEmployerTotal: number;
  enpfCombinedRemittance: number;
  coversEmployeeTotal: number;
  coversEmployerTotal: number;
  standaloneExpensesTotal: number;
  commissionsCost: number;
  expenseBreakdown: TaxExpenseBreakdownLine[];
  totalDeductibleExpenses: number;
  netAccountingProfit: number;
  taxableProfit: number;
  estimatedIncomeTax: number;
  incomeTaxRuleLabel: string;
  provisionalInstallmentEach: number;
  outputVat15: number;
  inputVatClaimable: number;
  netVatPayable: number;
  totalTaxAndStatutoryLiability: number;
  activeAssetsCost: number;
  activeAssetsCurrentValue: number;
  suggestedWearAndTearNote: number;
  yearExpenseClosureStatus: 'open' | 'confirmed';
  expensesMissingRefCount: number;
  largeExpensesMissingRefAmount: number;
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

function getDateParts(dateStr: string | undefined, fallbackMs: number): { year: number; month: number } {
  if (dateStr && /^\d{4}-\d{2}/.test(dateStr)) {
    const year = Number(dateStr.slice(0, 4));
    const month = Number(dateStr.slice(5, 7));
    if (year >= 2020 && year <= 2050 && month >= 1 && month <= 12) {
      return { year, month };
    }
  }
  const d = new Date(fallbackMs || Date.now());
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

function matchesPeriod(year: number, month: number, taxYear: number, periodKey: TaxPeriodKey): boolean {
  if (year !== taxYear) return false;
  if (periodKey === 'annual') return true;
  const q = Math.floor((month - 1) / 3) + 1;
  return `Q${q}` === periodKey;
}

export function getTaxPeriodLabel(taxYear: number, periodKey: TaxPeriodKey): string {
  switch (periodKey) {
    case 'Q1':
      return `${taxYear} Q1 (Jan – Mar)`;
    case 'Q2':
      return `${taxYear} Q2 (Apr – Jun)`;
    case 'Q3':
      return `${taxYear} Q3 (Jul – Sep)`;
    case 'Q4':
      return `${taxYear} Q4 (Oct – Dec)`;
    default:
      return `${taxYear} Full Tax Year (Jan – Dec)`;
  }
}

/**
 * Eswatini Revenue Service (ERS) Sole Trader progressive income tax brackets
 * (annualized for full-year or prorated cleanly when viewing a single quarter).
 */
export function computeEswatiniSoleTraderTax(annualizedTaxableProfit: number): number {
  const income = Math.max(0, annualizedTaxableProfit);
  if (income <= 0) return 0;

  let grossTax = 0;
  if (income <= 100000) {
    grossTax = income * 0.2;
  } else if (income <= 150000) {
    grossTax = 20000 + (income - 100000) * 0.25;
  } else if (income <= 200000) {
    grossTax = 32500 + (income - 150000) * 0.3;
  } else {
    grossTax = 47500 + (income - 200000) * 0.33;
  }
  return Math.max(0, round2(grossTax - 8200));
}

export function computeTaxComplianceSummary(input: TaxCalculationInput): TaxComputationResult {
  const { taxYear, periodKey, regime, vatRegistered } = input;

  const sales = input.posSales.filter((s) => {
    if (s.status === 'cancelled') return false;
    const { year, month } = getDateParts(undefined, s.createdAtMs);
    return matchesPeriod(year, month, taxYear, periodKey);
  });

  const purchases = input.stockPurchases.filter((p) => {
    const { year, month } = getDateParts(p.purchaseDate, p.createdAtMs);
    return matchesPeriod(year, month, taxYear, periodKey);
  });

  const expenses = input.businessExpenses.filter((e) => {
    const { year, month } = getDateParts(e.expenseDate, e.createdAtMs);
    return matchesPeriod(year, month, taxYear, periodKey);
  });

  const payrolls = input.payrollRuns.filter((r) => {
    if (r.status !== 'paid') return false;
    const { year, month } = getDateParts(r.payPeriod, r.createdAtMs);
    return matchesPeriod(year, month, taxYear, periodKey);
  });

  const commissions = input.referralSales.filter((rs) => {
    if (rs.commissionStatus === 'cancelled') return false;
    const { year, month } = getDateParts(undefined, rs.createdAtMs);
    return matchesPeriod(year, month, taxYear, periodKey);
  });

  const grossTurnover = round2(sales.reduce((sum, s) => sum + (s.totalAmount || 0), 0));
  const inStoreTurnover = round2(
    sales.filter((s) => s.source === 'in-store').reduce((sum, s) => sum + (s.totalAmount || 0), 0)
  );
  const onlineTurnover = round2(
    sales.filter((s) => s.source === 'online').reduce((sum, s) => sum + (s.totalAmount || 0), 0)
  );
  const manziniTurnover = round2(
    sales.filter((s) => s.branchId === 'manzini').reduce((sum, s) => sum + (s.totalAmount || 0), 0)
  );
  const mbabaneTurnover = round2(
    sales.filter((s) => s.branchId === 'mbabane').reduce((sum, s) => sum + (s.totalAmount || 0), 0)
  );

  const paymentBreakdown = {
    cash: round2(sales.filter((s) => s.paymentMethod === 'cash').reduce((sum, s) => sum + s.totalAmount, 0)),
    momo: round2(sales.filter((s) => s.paymentMethod === 'momo').reduce((sum, s) => sum + s.totalAmount, 0)),
    card: round2(sales.filter((s) => s.paymentMethod === 'card').reduce((sum, s) => sum + s.totalAmount, 0)),
    eft: round2(sales.filter((s) => s.paymentMethod === 'eft').reduce((sum, s) => sum + s.totalAmount, 0)),
  };

  const stockRestocksCost = round2(purchases.reduce((sum, p) => sum + (p.totalCost || 0), 0));

  const payrollGrossAndEmployerCost = round2(
    payrolls.reduce(
      (sum, r) =>
        sum +
        (r.basePay || 0) +
        (r.commissionBonus || 0) +
        (r.overtimeAllowance || 0) +
        (r.enpfEmployer || 0) +
        (r.coverEmployerTotal || 0),
      0
    )
  );
  const payrollNetPaid = round2(payrolls.reduce((sum, r) => sum + (r.netPay || 0), 0));
  const payeRemitted = round2(payrolls.reduce((sum, r) => sum + (r.payeAmount || 0), 0));
  const enpfEmployeeTotal = round2(payrolls.reduce((sum, r) => sum + (r.enpfEmployee || 0), 0));
  const enpfEmployerTotal = round2(payrolls.reduce((sum, r) => sum + (r.enpfEmployer || 0), 0));
  const enpfCombinedRemittance = round2(enpfEmployeeTotal + enpfEmployerTotal);
  const coversEmployeeTotal = round2(payrolls.reduce((sum, r) => sum + (r.coverEmployeeTotal || 0), 0));
  const coversEmployerTotal = round2(payrolls.reduce((sum, r) => sum + (r.coverEmployerTotal || 0), 0));

  const standaloneExpenses = expenses.filter((e) => !e.stockPurchaseId && !e.payrollRunId);
  const standaloneExpensesTotal = round2(standaloneExpenses.reduce((sum, e) => sum + (e.amount || 0), 0));
  const commissionsCost = round2(commissions.reduce((sum, c) => sum + (c.commissionAmount || 0), 0));

  const categoryTotals = new Map<ExpenseCategory, number>();
  for (const exp of standaloneExpenses) {
    categoryTotals.set(exp.category, (categoryTotals.get(exp.category) ?? 0) + exp.amount);
  }

  const expenseBreakdown: TaxExpenseBreakdownLine[] = [];
  if (stockRestocksCost > 0) {
    expenseBreakdown.push({ category: 'Supplier Stock Restocks & Bottles', amount: stockRestocksCost });
  }
  if (payrollGrossAndEmployerCost > 0) {
    expenseBreakdown.push({
      category: 'Staff Salaries, PAYE & Employer ENPF/Covers',
      amount: payrollGrossAndEmployerCost,
    });
  }
  if (commissionsCost > 0) {
    expenseBreakdown.push({ category: 'Influencer Referral Commissions', amount: commissionsCost });
  }
  for (const [cat, amt] of categoryTotals.entries()) {
    if (amt > 0) {
      expenseBreakdown.push({ category: cat, amount: round2(amt) });
    }
  }
  expenseBreakdown.sort((a, b) => b.amount - a.amount);

  const totalDeductibleExpenses = round2(
    stockRestocksCost + payrollGrossAndEmployerCost + standaloneExpensesTotal + commissionsCost
  );

  // If VAT registered, output VAT (15/115) & input VAT (15/115 of VATable stock + operating bills) apply
  const outputVat15 = vatRegistered ? round2((grossTurnover * 15) / 115) : 0;
  const vatableExpensesBase = round2(
    stockRestocksCost +
      standaloneExpenses
        .filter((e) => e.category !== 'Bank Fees & Tax' && e.category !== 'Salaries & Payroll')
        .reduce((sum, e) => sum + e.amount, 0)
  );
  const inputVatClaimable = vatRegistered ? round2((vatableExpensesBase * 15) / 115) : 0;
  const netVatPayable = vatRegistered ? round2(outputVat15 - inputVatClaimable) : 0;

  const revenueExclVat = vatRegistered ? round2(grossTurnover - outputVat15) : grossTurnover;
  const expensesExclVat = vatRegistered
    ? round2(totalDeductibleExpenses - inputVatClaimable)
    : totalDeductibleExpenses;

  const netAccountingProfit = round2(revenueExclVat - expensesExclVat);
  const taxableProfit = Math.max(0, netAccountingProfit);

  let estimatedIncomeTax = 0;
  let incomeTaxRuleLabel = '';
  if (regime === 'company-pty') {
    estimatedIncomeTax = round2(taxableProfit * 0.275);
    incomeTaxRuleLabel = 'Eswatini Corporate Income Tax (27.5% on taxable profit)';
  } else if (regime === 'presumptive-turnover') {
    const rate = Math.max(0, Math.min(25, Number(input.presumptiveRatePercent ?? 2)));
    estimatedIncomeTax = round2((grossTurnover * rate) / 100);
    incomeTaxRuleLabel = `Simplified Turnover Estimate (${rate}% of gross sales)`;
  } else {
    // Sole trader brackets: annualize when looking at a quarter so thresholds are proportional
    const quarterFactor = periodKey === 'annual' ? 1 : 4;
    const annualizedProfit = taxableProfit * quarterFactor;
    const annualizedTax = computeEswatiniSoleTraderTax(annualizedProfit);
    estimatedIncomeTax = round2(annualizedTax / quarterFactor);
    incomeTaxRuleLabel =
      'ERS Individual / Sole Trader Progressive Brackets (20%–33% less E8,200 annual rebate)';
  }

  const provisionalInstallmentEach = round2(estimatedIncomeTax / 2);

  const activeAssets = input.companyAssets.filter((a) => a.condition !== 'Retired');
  const activeAssetsCost = round2(
    activeAssets.reduce((sum, a) => sum + (a.purchaseCost || 0) * (a.quantity || 1), 0)
  );
  const activeAssetsCurrentValue = round2(
    activeAssets.reduce((sum, a) => sum + (a.currentValue || 0) * (a.quantity || 1), 0)
  );
  const suggestedWearAndTearNote = round2(activeAssetsCost * 0.2);

  const yearClosure = input.yearClosures.find((c) => c.year === taxYear);
  const yearExpenseClosureStatus: 'open' | 'confirmed' =
    yearClosure?.status === 'confirmed' ? 'confirmed' : 'open';

  const expensesMissingRef = expenses.filter(
    (e) => e.amount >= 500 && !e.reference.trim() && !e.payrollRunId
  );
  const expensesMissingRefCount = expensesMissingRef.length;
  const largeExpensesMissingRefAmount = round2(
    expensesMissingRef.reduce((sum, e) => sum + e.amount, 0)
  );

  const totalTaxAndStatutoryLiability = round2(
    estimatedIncomeTax + Math.max(0, netVatPayable) + payeRemitted + enpfCombinedRemittance
  );

  return {
    taxYear,
    periodKey,
    periodLabel: getTaxPeriodLabel(taxYear, periodKey),
    regime,
    vatRegistered,
    completedSalesCount: sales.length,
    grossTurnover,
    inStoreTurnover,
    onlineTurnover,
    manziniTurnover,
    mbabaneTurnover,
    paymentBreakdown,
    stockRestocksCost,
    payrollGrossAndEmployerCost,
    payrollNetPaid,
    payeRemitted,
    enpfEmployeeTotal,
    enpfEmployerTotal,
    enpfCombinedRemittance,
    coversEmployeeTotal,
    coversEmployerTotal,
    standaloneExpensesTotal,
    commissionsCost,
    expenseBreakdown,
    totalDeductibleExpenses,
    netAccountingProfit,
    taxableProfit,
    estimatedIncomeTax,
    incomeTaxRuleLabel,
    provisionalInstallmentEach,
    outputVat15,
    inputVatClaimable,
    netVatPayable,
    totalTaxAndStatutoryLiability,
    activeAssetsCost,
    activeAssetsCurrentValue,
    suggestedWearAndTearNote,
    yearExpenseClosureStatus,
    expensesMissingRefCount,
    largeExpensesMissingRefAmount,
  };
}
