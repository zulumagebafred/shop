import { PayrollCoverItem } from '../types/fragrance';

export interface EswatiniStatutoryConfig {
  payPeriod: string;
  grossPay: number;
  payeEnabled: boolean;
  enpfEnabled: boolean;
  isSeniorCitizen?: boolean;
  covers?: PayrollCoverItem[];
  otherDeductions?: number;
}

export interface EswatiniPayrollBreakdown {
  grossPay: number;
  payeAmount: number;
  enpfWageCeiling: number;
  enpfEmployee: number;
  enpfEmployer: number;
  coverEmployeeTotal: number;
  coverEmployerTotal: number;
  otherDeductions: number;
  totalDeductions: number;
  netPay: number;
  totalEmployerCost: number;
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

/**
 * Eswatini National Provident Fund (ENPF) statutory monthly wage ceiling
 * per Legal Notice No. 5 of 2025:
 * - 2025 & earlier: E 4,000.00 (max E 200.00 employee / E 200.00 employer)
 * - 2026:           E 4,300.00 (max E 215.00 employee / E 215.00 employer)
 * - 2027+:          E 4,600.00 (max E 230.00 employee / E 230.00 employer)
 */
export function getEnpfWageCeiling(payPeriod: string): number {
  const year = Number((payPeriod || '').slice(0, 4)) || new Date().getFullYear();
  if (year >= 2027) return 4600;
  if (year >= 2026) return 4300;
  return 4000;
}

export function calculateEnpfContribution(
  grossMonthlyPay: number,
  payPeriod: string,
  enabled = true
): { ceiling: number; employee: number; employer: number } {
  const ceiling = getEnpfWageCeiling(payPeriod);
  if (!enabled || grossMonthlyPay <= 0) {
    return { ceiling, employee: 0, employer: 0 };
  }
  const contributable = Math.min(Math.max(0, grossMonthlyPay), ceiling);
  const amount = round2(contributable * 0.05);
  return { ceiling, employee: amount, employer: amount };
}

/**
 * Eswatini Revenue Service (ERS) progressive PAYE tax calculation:
 * Annual taxable brackets:
 * - E0 – E100,000: 20% (less E8,200 rebate -> E0–E41,000 effectively 0%)
 * - E100,001 – E150,000: E20,000 + 25% over E100,000
 * - E150,001 – E200,000: E32,500 + 30% over E150,000
 * - Over E200,000: E47,500 + 33% over E200,000
 * Standard primary rebate: E8,200/yr (+E2,700 for 60+ senior citizens)
 */
export function calculateMonthlyPaye(
  grossMonthlyPay: number,
  enabled = true,
  isSeniorCitizen = false
): number {
  if (!enabled || grossMonthlyPay <= 0) return 0;

  const annualIncome = Math.max(0, grossMonthlyPay * 12);
  let grossAnnualTax = 0;

  if (annualIncome <= 100000) {
    grossAnnualTax = annualIncome * 0.2;
  } else if (annualIncome <= 150000) {
    grossAnnualTax = 20000 + (annualIncome - 100000) * 0.25;
  } else if (annualIncome <= 200000) {
    grossAnnualTax = 32500 + (annualIncome - 150000) * 0.3;
  } else {
    grossAnnualTax = 47500 + (annualIncome - 200000) * 0.33;
  }

  const rebate = 8200 + (isSeniorCitizen ? 2700 : 0);
  const netAnnualTax = Math.max(0, grossAnnualTax - rebate);
  return round2(netAnnualTax / 12);
}

export function calculateEswatiniPayrollBreakdown(
  input: EswatiniStatutoryConfig
): EswatiniPayrollBreakdown {
  const grossPay = Math.max(0, round2(input.grossPay));
  const payeAmount = calculateMonthlyPaye(
    grossPay,
    input.payeEnabled,
    Boolean(input.isSeniorCitizen)
  );
  const enpf = calculateEnpfContribution(grossPay, input.payPeriod, input.enpfEnabled);

  const safeCovers = Array.isArray(input.covers) ? input.covers : [];
  const coverEmployeeTotal = round2(
    safeCovers.reduce((acc, c) => acc + Math.max(0, Number(c.employeeShare) || 0), 0)
  );
  const coverEmployerTotal = round2(
    safeCovers.reduce((acc, c) => acc + Math.max(0, Number(c.employerShare) || 0), 0)
  );
  const otherDeductions = Math.max(0, round2(input.otherDeductions ?? 0));

  const totalDeductions = round2(
    payeAmount + enpf.employee + coverEmployeeTotal + otherDeductions
  );
  const netPay = Math.max(0, round2(grossPay - totalDeductions));
  const totalEmployerCost = round2(grossPay + enpf.employer + coverEmployerTotal);

  return {
    grossPay,
    payeAmount,
    enpfWageCeiling: enpf.ceiling,
    enpfEmployee: enpf.employee,
    enpfEmployer: enpf.employer,
    coverEmployeeTotal,
    coverEmployerTotal,
    otherDeductions,
    totalDeductions,
    netPay,
    totalEmployerCost,
  };
}

export const COMMON_ESWATINI_COVER_TEMPLATES: {
  name: string;
  defaultEmployeeShare: number;
  defaultEmployerShare: number;
}[] = [
  { name: 'Funeral Cover (Group)', defaultEmployeeShare: 60, defaultEmployerShare: 60 },
  { name: 'Medical Aid', defaultEmployeeShare: 250, defaultEmployerShare: 250 },
  { name: 'Life & Disability Cover', defaultEmployeeShare: 80, defaultEmployerShare: 80 },
  { name: 'Employer Wellness Cover', defaultEmployeeShare: 0, defaultEmployerShare: 150 },
];
