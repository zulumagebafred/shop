import {
  AuditLogEntry,
  BankAccount,
  BankTransaction,
  BusinessExpense,
  EmployeeRecord,
  FragranceProduct,
  PayrollRun,
  PosSale,
  StockPurchase,
} from '../types/fragrance';
import { isValidInukaMemberCode } from './inuka';

export type WatchdogSeverity = 'high' | 'medium' | 'low';

export type WatchdogCategory =
  | 'Cash & Banking'
  | 'POS & Discounts'
  | 'Expenses & Duplicates'
  | 'Stock & Restocks'
  | 'Staff & Off-Hours'
  | 'Payroll';

export type WatchdogTargetTab =
  | 'pos'
  | 'banking'
  | 'expenses'
  | 'stock-purchases'
  | 'payroll'
  | 'perfumes'
  | 'audit';

export interface WatchdogAlert {
  id: string;
  severity: WatchdogSeverity;
  category: WatchdogCategory;
  title: string;
  explanation: string;
  amountAtRisk?: number;
  dateLabel?: string;
  actorOrBranch?: string;
  targetTab: WatchdogTargetTab;
}

export interface WatchdogScanInput {
  posSales: PosSale[];
  stockPurchases: StockPurchase[];
  businessExpenses: BusinessExpense[];
  bankAccounts: BankAccount[];
  bankTransactions: BankTransaction[];
  payrollRuns: PayrollRun[];
  employees: EmployeeRecord[];
  perfumes: FragranceProduct[];
  auditLogs: AuditLogEntry[];
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

function getYm(dateStr: string | undefined, fallbackMs: number): string {
  if (dateStr && /^\d{4}-\d{2}/.test(dateStr)) {
    return dateStr.slice(0, 7);
  }
  const d = new Date(fallbackMs || Date.now());
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function scanBusinessAnomalies(input: WatchdogScanInput): WatchdogAlert[] {
  const alerts: WatchdogAlert[] = [];

  // Map catalogue retail prices per perfume/size for POS underpricing checks
  const retailPriceMap = new Map<string, number>();
  for (const p of input.perfumes) {
    for (const s of p.sizes) {
      if (typeof s.price === 'number' && s.price > 0) {
        retailPriceMap.set(`${p.id}::${s.size.toLowerCase()}`, s.price);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 1. CASH & MOMO SALES VS BANK DEPOSITS / CASH SPENDING GAP (PER MONTH)
  // ---------------------------------------------------------------------------
  const monthlyCashSales = new Map<string, number>();
  for (const sale of input.posSales) {
    if (sale.status === 'cancelled') continue;
    if (sale.paymentMethod !== 'cash' && sale.paymentMethod !== 'momo') continue;
    const ym = getYm(undefined, sale.createdAtMs);
    monthlyCashSales.set(ym, (monthlyCashSales.get(ym) ?? 0) + (sale.totalAmount || 0));
  }

  const monthlyDeposits = new Map<string, number>();
  for (const tx of input.bankTransactions) {
    if (tx.type === 'withdrawal') continue;
    const ym = getYm(tx.txDate, tx.createdAtMs);
    monthlyDeposits.set(ym, (monthlyDeposits.get(ym) ?? 0) + (tx.amount || 0));
  }

  const monthlyCashExpenses = new Map<string, number>();
  for (const exp of input.businessExpenses) {
    if (exp.paymentMethod !== 'cash' && exp.paymentMethod !== 'momo') continue;
    const ym = getYm(exp.expenseDate, exp.createdAtMs);
    monthlyCashExpenses.set(ym, (monthlyCashExpenses.get(ym) ?? 0) + (exp.amount || 0));
  }

  if (input.bankAccounts.length === 0 && input.posSales.some((s) => s.status !== 'cancelled')) {
    alerts.push({
      id: 'cash-no-bank-accounts',
      severity: 'medium',
      category: 'Cash & Banking',
      title: 'No Bank or Cash Safe Account Set Up',
      explanation:
        'Sales are being recorded, but no business bank, MoMo vault, or cash safe account is set up yet to track where shop takings are saved.',
      targetTab: 'banking',
    });
  } else {
    for (const [ym, cashMomoTaken] of monthlyCashSales.entries()) {
      const banked = monthlyDeposits.get(ym) ?? 0;
      const spentFromTill = monthlyCashExpenses.get(ym) ?? 0;
      const accounted = banked + spentFromTill;
      const gap = round2(cashMomoTaken - accounted);
      if (cashMomoTaken >= 1000 && gap > 1000 && gap > cashMomoTaken * 0.2) {
        alerts.push({
          id: `cash-gap-${ym}`,
          severity: gap >= 3000 ? 'high' : 'medium',
          category: 'Cash & Banking',
          title: `Unbanked Cash / MoMo Gap in ${ym}`,
          explanation: `Staff recorded R${cashMomoTaken.toFixed(0)} in Cash & MoMo sales during ${ym}, while bank deposits (R${banked.toFixed(0)}) plus cash/MoMo expenses (R${spentFromTill.toFixed(0)}) only account for R${accounted.toFixed(0)}. Check the R${gap.toFixed(0)} difference.`,
          amountAtRisk: gap,
          dateLabel: ym,
          targetTab: 'banking',
        });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 2. CANCELLED POS TICKETS & REPEATED CANCELLATION PATTERNS
  // ---------------------------------------------------------------------------
  const cancelledByActorDay = new Map<string, PosSale[]>();
  for (const sale of input.posSales) {
    if (sale.status !== 'cancelled') continue;
    const day = new Date(sale.createdAtMs).toISOString().slice(0, 10);
    const actor = (sale.actorEmail || 'unknown').toLowerCase();
    const key = `${actor}::${day}`;
    const list = cancelledByActorDay.get(key) ?? [];
    list.push(sale);
    cancelledByActorDay.set(key, list);

    if (sale.source === 'in-store' && sale.totalAmount >= 400) {
      alerts.push({
        id: `cancelled-high-${sale.id}`,
        severity: sale.totalAmount >= 1000 ? 'high' : 'medium',
        category: 'POS & Discounts',
        title: `Cancelled In-Store Sale (R${sale.totalAmount.toFixed(0)})`,
        explanation: `A ${sale.branchId === 'mbabane' ? 'Mbabane' : 'Manzini'} in-store ticket of R${sale.totalAmount.toFixed(2)} handled by ${actor} on ${day} was cancelled. Confirm with the customer/receipt why this cash/payment did not stay completed.`,
        amountAtRisk: sale.totalAmount,
        dateLabel: day,
        actorOrBranch: `${sale.branchId} · ${actor}`,
        targetTab: 'pos',
      });
    }
  }

  for (const [key, list] of cancelledByActorDay.entries()) {
    if (list.length >= 2) {
      const [actor, day] = key.split('::');
      const total = round2(list.reduce((s, item) => s + item.totalAmount, 0));
      alerts.push({
        id: `cancelled-burst-${actor}-${day}`,
        severity: 'high',
        category: 'POS & Discounts',
        title: `${list.length} Cancelled Sales in One Day (${day})`,
        explanation: `${actor} had ${list.length} cancelled sales totalling R${total.toFixed(2)} on ${day}. Multiple cancellations in one shift can indicate till skimming or ringing errors.`,
        amountAtRisk: total,
        dateLabel: day,
        actorOrBranch: actor,
        targetTab: 'pos',
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 3. INUKA MEMBER STOCK ABUSE & SUSPICIOUS UNDERPRICING
  // ---------------------------------------------------------------------------
  const memberCodeUsage = new Map<string, number>();
  for (const sale of input.posSales) {
    if (sale.status === 'cancelled') continue;
    if (sale.inukaMemberCode) {
      memberCodeUsage.set(sale.inukaMemberCode, (memberCodeUsage.get(sale.inukaMemberCode) ?? 0) + 1);
    }

    const usesMemberTier = sale.items.some((it) => it.priceTier === 'inuka-member-stock');
    if (usesMemberTier && !isValidInukaMemberCode(sale.inukaMemberCode ?? '')) {
      alerts.push({
        id: `inuka-missing-code-${sale.id}`,
        severity: 'high',
        category: 'POS & Discounts',
        title: 'Inuka Member Stock Price Sold Without Member Code',
        explanation: `Sale ${sale.id} used discounted Inuka Member Stock pricing without a valid customer Inuka member code recorded.`,
        amountAtRisk: sale.totalAmount,
        dateLabel: new Date(sale.createdAtMs).toISOString().slice(0, 10),
        actorOrBranch: sale.actorEmail,
        targetTab: 'pos',
      });
    }

    if (sale.source === 'in-store') {
      for (const item of sale.items) {
        if (item.priceTier === 'inuka-member-stock') continue;
        const stdPrice = retailPriceMap.get(`${item.productId}::${(item.size || '').toLowerCase()}`);
        if (stdPrice && stdPrice > 0 && item.unitPrice > 0 && item.unitPrice < stdPrice * 0.65) {
          const shortChange = round2((stdPrice - item.unitPrice) * item.quantity);
          alerts.push({
            id: `underpriced-${sale.id}-${item.productId}-${item.size}`,
            severity: 'medium',
            category: 'POS & Discounts',
            title: `Unusually Low Price Charged for ${item.productName}`,
            explanation: `Sold at R${item.unitPrice.toFixed(2)} per ${item.size}, which is more than 35% below the listed R${stdPrice.toFixed(2)} price (diff R${shortChange.toFixed(0)}). Verify if a valid special applied.`,
            amountAtRisk: shortChange,
            dateLabel: new Date(sale.createdAtMs).toISOString().slice(0, 10),
            actorOrBranch: `${sale.branchId} · ${sale.actorEmail}`,
            targetTab: 'pos',
          });
        }
      }
    }
  }

  for (const [code, count] of memberCodeUsage.entries()) {
    if (count >= 5) {
      alerts.push({
        id: `inuka-code-overuse-${code}`,
        severity: 'medium',
        category: 'POS & Discounts',
        title: `Same Inuka Member Code Used ${count} Times (${code})`,
        explanation: `Member code ${code} was used across ${count} separate sales. Confirm that staff are not reusing one member code to give unauthorized discounts to walk-in customers.`,
        actorOrBranch: code,
        targetTab: 'pos',
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 4. DUPLICATE EXPENSES & MISSING RECEIPT REFERENCES
  // ---------------------------------------------------------------------------
  const seenExpenseFingerprints = new Map<string, BusinessExpense>();
  const seenExpenseRefs = new Map<string, BusinessExpense>();

  for (const exp of input.businessExpenses) {
    // Missing ref / vendor on big expenses
    if (exp.amount >= 500 && !exp.payrollRunId && !exp.reference.trim()) {
      alerts.push({
        id: `exp-noref-${exp.id}`,
        severity: exp.amount >= 2000 ? 'high' : 'low',
        category: 'Expenses & Duplicates',
        title: `Large Expense Without Receipt Reference (R${exp.amount.toFixed(0)})`,
        explanation: `"${exp.title}" (${exp.category}) on ${exp.expenseDate} has no receipt/invoice number recorded. Add the receipt reference for ERS tax audit readiness.`,
        amountAtRisk: exp.amount,
        dateLabel: exp.expenseDate,
        actorOrBranch: exp.branchScope,
        targetTab: 'expenses',
      });
    }

    // Duplicate non-empty receipt ref
    const cleanRef = exp.reference.trim().toLowerCase();
    if (cleanRef.length >= 3 && !exp.payrollRunId) {
      const priorRef = seenExpenseRefs.get(cleanRef);
      if (priorRef && priorRef.id !== exp.id) {
        alerts.push({
          id: `exp-dupref-${priorRef.id}-${exp.id}`,
          severity: 'high',
          category: 'Expenses & Duplicates',
          title: `Duplicate Receipt Reference "${exp.reference.trim()}"`,
          explanation: `Two expense entries ("${priorRef.title}" for R${priorRef.amount.toFixed(2)} and "${exp.title}" for R${exp.amount.toFixed(2)}) share the exact same receipt reference. Check for double entry.`,
          amountAtRisk: exp.amount,
          dateLabel: exp.expenseDate,
          targetTab: 'expenses',
        });
      } else {
        seenExpenseRefs.set(cleanRef, exp);
      }
    }

    // Same date + exact same amount + category
    const fp = `${exp.expenseDate}::${exp.amount.toFixed(2)}::${exp.category}`;
    const priorFp = seenExpenseFingerprints.get(fp);
    if (priorFp && priorFp.id !== exp.id) {
      alerts.push({
        id: `exp-dupamt-${priorFp.id}-${exp.id}`,
        severity: 'high',
        category: 'Expenses & Duplicates',
        title: `Possible Double Expense on ${exp.expenseDate} (R${exp.amount.toFixed(2)})`,
        explanation: `"${priorFp.title}" and "${exp.title}" were both recorded for R${exp.amount.toFixed(2)} under ${exp.category} on ${exp.expenseDate}. Confirm these are two separate payments.`,
        amountAtRisk: exp.amount,
        dateLabel: exp.expenseDate,
        targetTab: 'expenses',
      });
    } else {
      seenExpenseFingerprints.set(fp, exp);
    }
  }

  // Bank withdrawals without notes or references
  for (const tx of input.bankTransactions) {
    if (tx.type === 'withdrawal' && tx.amount >= 500 && !tx.reference.trim() && !tx.note.trim()) {
      alerts.push({
        id: `bank-wd-unexplained-${tx.id}`,
        severity: 'medium',
        category: 'Cash & Banking',
        title: `Unexplained Bank Withdrawal (R${tx.amount.toFixed(0)})`,
        explanation: `A withdrawal of R${tx.amount.toFixed(2)} from ${tx.accountLabel} on ${tx.txDate} has no reference or explanation note.`,
        amountAtRisk: tx.amount,
        dateLabel: tx.txDate,
        actorOrBranch: tx.actorEmail,
        targetTab: 'banking',
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 5. STOCK RESTOCK MISMATCHES & UNEXPLAINED MANUAL STOCK EDITS
  // ---------------------------------------------------------------------------
  for (const purchase of input.stockPurchases) {
    if (purchase.quantity > 0 && !purchase.addedToBranchStock) {
      alerts.push({
        id: `restock-unadded-${purchase.id}`,
        severity: 'medium',
        category: 'Stock & Restocks',
        title: `Paid Restock Not Added to Shelf Count (${purchase.perfumeName})`,
        explanation: `Supplier purchase of ${purchase.quantity} units of "${purchase.perfumeName}" (R${purchase.totalCost.toFixed(2)}) from ${purchase.supplierName} on ${purchase.purchaseDate} was not added to branch stock counts.`,
        amountAtRisk: purchase.totalCost,
        dateLabel: purchase.purchaseDate,
        actorOrBranch: purchase.branchId,
        targetTab: 'stock-purchases',
      });
    }
  }

  const manualStockDecreaseLogs = input.auditLogs.filter(
    (log) =>
      log.section === 'pos' &&
      log.action === 'update' &&
      /stock/i.test(log.summary) &&
      log.changes.some((c) => {
        const m = c.match(/(\d+)\s*->\s*(\d+)/);
        return m ? Number(m[2]) < Number(m[1]) : false;
      })
  );
  if (manualStockDecreaseLogs.length >= 3) {
    alerts.push({
      id: `manual-stock-decreases-${manualStockDecreaseLogs.length}`,
      severity: 'medium',
      category: 'Stock & Restocks',
      title: `${manualStockDecreaseLogs.length} Manual Stock Reductions Found`,
      explanation: `Staff manually lowered bottle stock numbers ${manualStockDecreaseLogs.length} times outside of regular POS sales or branch transfers. Review the Audit Trail to verify damaged/tester stock wasn't taken unrecorded.`,
      targetTab: 'audit',
    });
  }

  // ---------------------------------------------------------------------------
  // 6. OFF-HOURS ACTIVITY & MASS DELETIONS
  // ---------------------------------------------------------------------------
  const offHoursActions: string[] = [];
  const deletesByActorDay = new Map<string, number>();

  for (const log of input.auditLogs) {
    const dt = new Date(log.createdAtMs);
    const hr = dt.getHours();
    const day = dt.toISOString().slice(0, 10);
    if (hr >= 22 || hr < 5) {
      offHoursActions.push(`${log.actorUsername} (${log.summary}) at ${dt.toLocaleTimeString()}`);
    }
    if (log.action === 'delete') {
      const k = `${log.actorEmail}::${day}`;
      deletesByActorDay.set(k, (deletesByActorDay.get(k) ?? 0) + 1);
    }
  }

  if (offHoursActions.length >= 3) {
    alerts.push({
      id: `off-hours-audit-${offHoursActions.length}`,
      severity: 'medium',
      category: 'Staff & Off-Hours',
      title: `${offHoursActions.length} Admin Changes Made Late at Night (10pm – 5am)`,
      explanation: `Records were changed outside store hours (latest: ${offHoursActions[0]}). Confirm you or an authorized manager made these changes.`,
      targetTab: 'audit',
    });
  }

  for (const [k, count] of deletesByActorDay.entries()) {
    if (count >= 4) {
      const [actor, day] = k.split('::');
      alerts.push({
        id: `mass-delete-${actor}-${day}`,
        severity: 'high',
        category: 'Staff & Off-Hours',
        title: `${count} Records Deleted on ${day}`,
        explanation: `${actor} deleted ${count} entries in one day (${day}). Review the Audit Trail to confirm no sales, expenses, or products were removed improperly.`,
        dateLabel: day,
        actorOrBranch: actor,
        targetTab: 'audit',
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 7. PAYROLL CHECKS (DUPLICATE SALARY RUNS OR INACTIVE STAFF PAID)
  // ---------------------------------------------------------------------------
  const empActiveMap = new Map<string, boolean>();
  for (const emp of input.employees) {
    empActiveMap.set(emp.id, emp.active);
  }

  const paidEmpMonth = new Map<string, PayrollRun[]>();
  for (const run of input.payrollRuns) {
    if (run.status !== 'paid') continue;
    const key = `${run.employeeId}::${run.payPeriod}`;
    const list = paidEmpMonth.get(key) ?? [];
    list.push(run);
    paidEmpMonth.set(key, list);

    if (empActiveMap.has(run.employeeId) && empActiveMap.get(run.employeeId) === false) {
      alerts.push({
        id: `payroll-inactive-${run.id}`,
        severity: 'high',
        category: 'Payroll',
        title: `Salary Paid to Inactive Staff Member (${run.employeeName})`,
        explanation: `${run.employeeName} is marked inactive in Payroll & Staff, yet a paid salary run of R${run.netPay.toFixed(2)} exists for ${run.payPeriod}.`,
        amountAtRisk: run.netPay,
        dateLabel: run.payPeriod,
        targetTab: 'payroll',
      });
    }

    const expectedNet = Math.max(
      0,
      round2(run.basePay + run.commissionBonus + run.overtimeAllowance - run.deductions)
    );
    if (Math.abs(expectedNet - run.netPay) > 2) {
      alerts.push({
        id: `payroll-math-${run.id}`,
        severity: 'medium',
        category: 'Payroll',
        title: `Payslip Net Pay Mismatch (${run.employeeName} · ${run.payPeriod})`,
        explanation: `Stored net pay (R${run.netPay.toFixed(2)}) differs from Earnings minus Deductions (R${expectedNet.toFixed(2)}). Open Payroll & Staff to re-save the payslip.`,
        amountAtRisk: Math.abs(expectedNet - run.netPay),
        dateLabel: run.payPeriod,
        targetTab: 'payroll',
      });
    }
  }

  for (const [k, list] of paidEmpMonth.entries()) {
    if (list.length >= 2) {
      const total = round2(list.reduce((s, r) => s + r.netPay, 0));
      const period = k.split('::')[1];
      alerts.push({
        id: `payroll-dup-${k}`,
        severity: 'high',
        category: 'Payroll',
        title: `Duplicate Salary Run for ${list[0].employeeName} (${period})`,
        explanation: `${list.length} paid salary runs totalling R${total.toFixed(2)} were recorded for ${list[0].employeeName} in ${period}. Verify whether they were paid twice.`,
        amountAtRisk: total,
        dateLabel: period,
        targetTab: 'payroll',
      });
    }
  }

  const severityOrder: Record<WatchdogSeverity, number> = { high: 0, medium: 1, low: 2 };
  alerts.sort(
    (a, b) =>
      severityOrder[a.severity] - severityOrder[b.severity] ||
      (b.amountAtRisk ?? 0) - (a.amountAtRisk ?? 0)
  );

  return alerts;
}
