import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  CheckCircle2,
  Download,
  Eye,
  FileCheck2,
  FileText,
  Lock,
  Paperclip,
  Printer,
  Wallet,
  X,
} from 'lucide-react';
import { formatPrice, siteConfig } from '../config/siteConfig';
import { useStore } from '../context/StoreContext';
import {
  EmployeePayoutMethod,
  FinanceScope,
  PayrollPopFile,
  PayrollRun,
} from '../types/fragrance';

interface AdminMyPayslipsPanelProps {
  onNotify: (title: string, subtitle: string) => void;
  previewLabel?: string;
}

function formatPeriodLabel(period: string): string {
  const [y, m] = period.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return period;
  return new Date(y, m - 1, 1).toLocaleDateString('en-ZA', {
    month: 'long',
    year: 'numeric',
  });
}

function formatShopLabel(scope: FinanceScope): string {
  if (scope === 'manzini') return 'Manzini';
  if (scope === 'mbabane') return 'Mbabane';
  return 'Shared / HQ';
}

function getBranchDetails(scope: FinanceScope) {
  if (scope === 'mbabane') return siteConfig.branches[1] ?? siteConfig.branches[0];
  return siteConfig.branches[0];
}

function formatPayoutMethodLabel(method: EmployeePayoutMethod): string {
  if (method === 'eft') return 'Bank EFT';
  if (method === 'momo') return 'MTN MoMo';
  return 'Cash Payout';
}

function resolvePopReference(run: PayrollRun): string {
  if (run.paymentReference && run.paymentReference.trim()) {
    return run.paymentReference.trim();
  }
  const cleanPeriod = (run.payPeriod || '').replace(/[^0-9]/g, '') || 'PAY';
  return `POP-${cleanPeriod}-${run.id.slice(-5).toUpperCase()}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildDownloadablePayslipHtml(run: PayrollRun): string {
  const gross = run.basePay + run.commissionBonus + run.overtimeAllowance;
  const branch = getBranchDetails(run.branchScope);
  const ref = resolvePopReference(run);
  const employerTotal = (run.enpfEmployer || 0) + (run.coverEmployerTotal || 0);
  const logoUrl = `${window.location.origin}/assets/aistudio/aurahut_logo_a0bd1434.jpg`;

  const coverEmployeeRows = (run.covers ?? [])
    .map(
      (cov) =>
        `<tr><td>${escapeHtml(cov.name)} (Emp. Share)</td><td class="neg">-${escapeHtml(
          formatPrice(cov.employeeShare)
        )}</td></tr>`
    )
    .join('');

  const coverEmployerRows = (run.covers ?? [])
    .filter((c) => c.employerShare > 0)
    .map(
      (cov) =>
        `<tr><td>${escapeHtml(cov.name)} (Employer Share)</td><td>${escapeHtml(
          formatPrice(cov.employerShare)
        )}</td></tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Payslip - ${escapeHtml(run.employeeName)} (${escapeHtml(run.payPeriod)})</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0A0A0A; background: #F6F6F7; margin: 0; padding: 24px; }
    .sheet { max-width: 820px; margin: 0 auto; background: #FFFFFF; border: 1px solid #D4D4D4; border-radius: 12px; padding: 32px; }
    .header { display: flex; justify-content: space-between; gap: 16px; border-bottom: 2px solid #0A0A0A; padding-bottom: 16px; margin-bottom: 20px; }
    .brand { display: flex; gap: 14px; align-items: flex-start; }
    .logo { width: 68px; height: 68px; border-radius: 10px; background: #0A0A0A; overflow: hidden; flex-shrink: 0; }
    .logo img { width: 100%; height: 100%; object-fit: cover; }
    .eyebrow { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.16em; color: #525252; margin: 0; }
    h1 { font-size: 20px; margin: 4px 0; }
    .meta { font-size: 11px; color: #525252; margin: 2px 0; }
    .badge { display: inline-block; background: #0A0A0A; color: #FFFFFF; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; padding: 5px 10px; border-radius: 6px; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; background: #F6F6F7; border: 1px solid #E5E5E5; border-radius: 10px; padding: 14px; margin-bottom: 20px; }
    .label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #737373; margin: 0 0 4px; }
    .val { font-size: 12px; font-weight: 700; margin: 0; }
    .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 20px; }
    .box { border: 1px solid #E5E5E5; border-radius: 10px; overflow: hidden; }
    .box-head { background: #FAFAFB; border-bottom: 1px solid #E5E5E5; padding: 10px 14px; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; display: flex; justify-content: space-between; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    td { padding: 8px 14px; border-bottom: 1px solid #F0F0F0; }
    td:last-child { text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
    .neg { color: #991B1B; }
    .box-foot { background: #FAFAFB; border-top: 1px solid #E5E5E5; padding: 10px 14px; font-size: 12px; font-weight: 700; display: flex; justify-content: space-between; }
    .summary { display: grid; grid-template-columns: 7fr 5fr; gap: 16px; margin-bottom: 18px; }
    .net { background: #0A0A0A; color: #FFFFFF; border-radius: 10px; padding: 18px; display: flex; flex-direction: column; justify-content: space-between; }
    .net-amt { font-size: 26px; font-weight: 700; color: #FACC15; margin: 6px 0; font-variant-numeric: tabular-nums; }
    .footer { border-top: 1px solid #E5E5E5; padding-top: 12px; font-size: 10px; color: #737373; display: flex; justify-content: space-between; }
    @media print {
      body { background: #FFFFFF; padding: 0; }
      .sheet { border: none; border-radius: 0; padding: 0; }
      .net { background: #FFFFFF; color: #0A0A0A; border: 2px solid #0A0A0A; }
      .net-amt { color: #0A0A0A; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div class="brand">
        <div class="logo"><img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(siteConfig.brandName)} Logo" /></div>
        <div>
          <p class="eyebrow">Official Remuneration Statement</p>
          <h1>${escapeHtml(siteConfig.brandName)}</h1>
          <p class="meta">${escapeHtml(branch.name)} · ${escapeHtml(branch.address)}</p>
          <p class="meta">Tel: ${escapeHtml(branch.phoneDisplay)} · ${escapeHtml(branch.email)}</p>
        </div>
      </div>
      <div style="text-align:right;">
        <span class="badge">Employee Payslip</span>
        <p style="font-weight:700;font-size:14px;margin:8px 0 2px;">${escapeHtml(formatPeriodLabel(run.payPeriod))}</p>
        <p class="meta">Period: ${escapeHtml(run.payPeriod)} · Payslip #${escapeHtml(run.id.slice(-6).toUpperCase())}</p>
        <p class="meta">Status: ${run.status === 'paid' ? `PAID (${escapeHtml(run.paidDate)})` : 'DRAFT'}</p>
      </div>
    </div>

    <div class="grid">
      <div><p class="label">Employee</p><p class="val">${escapeHtml(run.employeeName)}</p><p class="meta">${escapeHtml(run.employeeRole)}</p></div>
      <div><p class="label">ID / Tax PIN</p><p class="val">${escapeHtml(run.employeeIdNumber || '—')}</p></div>
      <div><p class="label">Assigned Shop</p><p class="val">${escapeHtml(formatShopLabel(run.branchScope))}</p></div>
      <div><p class="label">Payout Method</p><p class="val">${escapeHtml(formatPayoutMethodLabel(run.paymentMethod))}</p>${run.payoutAccount ? `<p class="meta">${escapeHtml(run.payoutAccount)}</p>` : ''}</div>
    </div>

    <div class="cols">
      <div class="box">
        <div class="box-head"><span>Earnings</span><span>Amount</span></div>
        <table>
          <tr><td>Basic Salary</td><td>${escapeHtml(formatPrice(run.basePay))}</td></tr>
          <tr><td>Commission / Bonus</td><td>${escapeHtml(formatPrice(run.commissionBonus))}</td></tr>
          <tr><td>Overtime / Allowance</td><td>${escapeHtml(formatPrice(run.overtimeAllowance))}</td></tr>
        </table>
        <div class="box-foot"><span>Gross Earnings</span><span>${escapeHtml(formatPrice(gross))}</span></div>
      </div>

      <div class="box">
        <div class="box-head"><span>Statutory &amp; Cover Deductions</span><span>Amount</span></div>
        <table>
          <tr><td>Eswatini PAYE (Income Tax)</td><td class="neg">-${escapeHtml(formatPrice(run.payeAmount || 0))}</td></tr>
          <tr><td>ENPF Statutory (5% Employee)</td><td class="neg">-${escapeHtml(formatPrice(run.enpfEmployee || 0))}</td></tr>
          ${coverEmployeeRows}
          ${run.otherDeductions > 0 ? `<tr><td>Other Deductions / Advances</td><td class="neg">-${escapeHtml(formatPrice(run.otherDeductions))}</td></tr>` : ''}
        </table>
        <div class="box-foot"><span class="neg">Total Deductions</span><span class="neg">-${escapeHtml(formatPrice(run.deductions))}</span></div>
      </div>
    </div>

    <div class="summary">
      <div class="box">
        <div class="box-head"><span>Employer Statutory &amp; Cover Contributions</span><span>Amount</span></div>
        <table>
          <tr><td>ENPF Employer Match (5%)</td><td>${escapeHtml(formatPrice(run.enpfEmployer || 0))}</td></tr>
          ${coverEmployerRows}
        </table>
        <div class="box-foot"><span>Total Employer Contributions</span><span>${escapeHtml(formatPrice(employerTotal))}</span></div>
      </div>
      <div class="net">
        <p class="eyebrow" style="color:rgba(255,255,255,0.72);">Net Salary Payable</p>
        <p class="net-amt">${escapeHtml(formatPrice(run.netPay))}</p>
        <p class="meta" style="color:rgba(255,255,255,0.82);">${run.status === 'paid' ? `Paid on ${escapeHtml(run.paidDate)} · Ref: ${escapeHtml(ref)}` : 'Pending Payout'}</p>
      </div>
    </div>

    ${run.notes ? `<p class="meta" style="margin-bottom:14px;"><strong>Remarks:</strong> ${escapeHtml(run.notes)}</p>` : ''}
    <div class="footer">
      <span>Electronically generated payslip · ${escapeHtml(siteConfig.brandName)}</span>
      <span>Manzini &amp; Mbabane, Eswatini</span>
    </div>
  </div>
</body>
</html>`;
}

export const AdminMyPayslipsPanel: React.FC<AdminMyPayslipsPanelProps> = ({
  onNotify,
  previewLabel,
}) => {
  const { user, myPayslips, myPayslipsLoading, getPayrollPopFile } = useStore();
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [activeRun, setActiveRun] = useState<PayrollRun | null>(null);
  const [popFile, setPopFile] = useState<PayrollPopFile | null>(null);
  const [loadingPopId, setLoadingPopId] = useState<string | null>(null);

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    for (const run of myPayslips) {
      const y = (run.payPeriod || '').slice(0, 4);
      if (/^\d{4}$/.test(y)) years.add(y);
    }
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [myPayslips]);

  const filteredPayslips = useMemo(() => {
    if (selectedYear === 'all') return myPayslips;
    return myPayslips.filter((r) => (r.payPeriod || '').startsWith(selectedYear));
  }, [myPayslips, selectedYear]);

  const stats = useMemo(() => {
    const paid = filteredPayslips.filter((r) => r.status === 'paid');
    const totalNet = paid.reduce((sum, r) => sum + r.netPay, 0);
    const totalGross = paid.reduce(
      (sum, r) => sum + r.basePay + r.commissionBonus + r.overtimeAllowance,
      0
    );
    const latest = filteredPayslips[0] ?? null;
    return {
      count: filteredPayslips.length,
      paidCount: paid.length,
      totalNet,
      totalGross,
      latest,
    };
  }, [filteredPayslips]);

  useEffect(() => {
    if (!activeRun || !activeRun.popFileName) {
      setPopFile(null);
      return;
    }
    let cancelled = false;
    setLoadingPopId(activeRun.id);
    void getPayrollPopFile(activeRun.id)
      .then((file) => {
        if (!cancelled) setPopFile(file);
      })
      .catch(() => {
        if (!cancelled) setPopFile(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingPopId(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeRun, getPayrollPopFile]);

  const handleDownloadPayslipFile = (run: PayrollRun) => {
    const html = buildDownloadablePayslipHtml(run);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const safeName = (run.employeeName || 'Employee').replace(/[^a-zA-Z0-9_-]+/g, '-');
    const a = document.createElement('a');
    a.href = url;
    a.download = `AuraHut-Payslip-${run.payPeriod || 'statement'}-${safeName}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify(
      'Payslip Downloaded',
      `${formatPeriodLabel(run.payPeriod)} payslip saved to your device.`
    );
  };

  const handleDownloadPopDirect = async (run: PayrollRun) => {
    if (!run.popFileName) return;
    setLoadingPopId(run.id);
    try {
      const file = await getPayrollPopFile(run.id);
      if (!file?.dataUrl) {
        onNotify('POP Unavailable', 'No uploaded Proof of Payment file was found for this period.');
        return;
      }
      const a = document.createElement('a');
      a.href = file.dataUrl;
      a.download = file.fileName || `POP-${run.payPeriod}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      onNotify('POP Downloaded', `${file.fileName} saved to your device.`);
    } catch {
      onNotify('Download Failed', 'Could not fetch your Proof of Payment right now.');
    } finally {
      setLoadingPopId(null);
    }
  };

  const renderPayslipSheet = (run: PayrollRun) => {
    const gross = run.basePay + run.commissionBonus + run.overtimeAllowance;
    const branch = getBranchDetails(run.branchScope);
    const ref = resolvePopReference(run);
    const employerTotal = (run.enpfEmployer || 0) + (run.coverEmployerTotal || 0);

    return (
      <div className="bg-white text-[#0A0A0A] border border-[#D4D4D4] rounded-xl p-6 sm:p-8 space-y-6 text-xs print:border-0 print:rounded-none print:p-0">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-[#0A0A0A] pb-4">
          <div className="flex items-start gap-3.5">
            <div className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-xl bg-[#0A0A0A] border border-[#0A0A0A] overflow-hidden shrink-0 flex items-center justify-center">
              <img
                src="/assets/aistudio/aurahut_logo_a0bd1434.jpg"
                alt="AuraHut Co. Logo"
                className="w-full h-full object-cover scale-[1.42]"
              />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#525252]">
                Official Remuneration Statement
              </p>
              <h2 className="text-xl font-bold tracking-tight text-[#0A0A0A] mt-0.5">
                {siteConfig.brandName}
              </h2>
              <p className="text-[11px] text-[#525252] mt-1 max-w-sm">
                {branch.name} · {branch.address}
              </p>
              <p className="text-[11px] text-[#525252]">
                Tel: {branch.phoneDisplay} · {branch.email}
              </p>
            </div>
          </div>
          <div className="sm:text-right">
            <span className="inline-block px-2.5 py-1 rounded bg-[#0A0A0A] text-white text-[10px] font-bold uppercase tracking-wider">
              Employee Payslip
            </span>
            <p className="mt-2 font-bold text-sm text-[#0A0A0A]">
              {formatPeriodLabel(run.payPeriod)}
            </p>
            <p className="text-[11px] text-[#525252] tabular-nums">
              Period: {run.payPeriod} · Payslip #{run.id.slice(-6).toUpperCase()}
            </p>
            <p className="text-[11px] text-[#525252] tabular-nums">
              Status: {run.status === 'paid' ? `PAID (${run.paidDate})` : 'DRAFT'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#F6F6F7] border border-[#E5E5E5] rounded-xl p-3.5 print:bg-white">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
              Employee
            </p>
            <p className="font-bold text-[#0A0A0A] mt-0.5">{run.employeeName}</p>
            <p className="text-[11px] text-[#525252]">{run.employeeRole}</p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
              ID / Tax PIN
            </p>
            <p className="font-semibold text-[#0A0A0A] mt-0.5 tabular-nums">
              {run.employeeIdNumber || '—'}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
              Assigned Shop
            </p>
            <p className="font-semibold text-[#0A0A0A] mt-0.5">{formatShopLabel(run.branchScope)}</p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
              Payout Method
            </p>
            <p className="font-semibold text-[#0A0A0A] mt-0.5">
              {formatPayoutMethodLabel(run.paymentMethod)}
            </p>
            {run.payoutAccount && (
              <p className="text-[11px] text-[#525252] tabular-nums">{run.payoutAccount}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="border border-[#E5E5E5] rounded-xl overflow-hidden">
            <div className="bg-[#FAFAFB] px-3.5 py-2 border-b border-[#E5E5E5] flex items-center justify-between">
              <span className="font-bold uppercase tracking-wider text-[10px] text-[#0A0A0A]">
                Earnings
              </span>
              <span className="font-bold uppercase tracking-wider text-[10px] text-[#737373]">
                Amount
              </span>
            </div>
            <div className="divide-y divide-[#F0F0F0] px-3.5">
              <div className="py-2 flex justify-between">
                <span>Basic Salary</span>
                <span className="font-semibold tabular-nums">{formatPrice(run.basePay)}</span>
              </div>
              <div className="py-2 flex justify-between">
                <span>Commission / Bonus</span>
                <span className="font-semibold tabular-nums">
                  {formatPrice(run.commissionBonus)}
                </span>
              </div>
              <div className="py-2 flex justify-between">
                <span>Overtime / Allowance</span>
                <span className="font-semibold tabular-nums">
                  {formatPrice(run.overtimeAllowance)}
                </span>
              </div>
            </div>
            <div className="bg-[#FAFAFB] px-3.5 py-2.5 border-t border-[#E5E5E5] flex justify-between font-bold text-[#0A0A0A]">
              <span>Gross Earnings</span>
              <span className="tabular-nums">{formatPrice(gross)}</span>
            </div>
          </div>

          <div className="border border-[#E5E5E5] rounded-xl overflow-hidden">
            <div className="bg-[#FAFAFB] px-3.5 py-2 border-b border-[#E5E5E5] flex items-center justify-between">
              <span className="font-bold uppercase tracking-wider text-[10px] text-[#0A0A0A]">
                Statutory &amp; Cover Deductions
              </span>
              <span className="font-bold uppercase tracking-wider text-[10px] text-[#737373]">
                Amount
              </span>
            </div>
            <div className="divide-y divide-[#F0F0F0] px-3.5">
              <div className="py-2 flex justify-between">
                <span>Eswatini PAYE (Income Tax)</span>
                <span className="font-semibold text-[#991B1B] tabular-nums">
                  -{formatPrice(run.payeAmount || 0)}
                </span>
              </div>
              <div className="py-2 flex justify-between">
                <span>ENPF Statutory (5% Employee)</span>
                <span className="font-semibold text-[#991B1B] tabular-nums">
                  -{formatPrice(run.enpfEmployee || 0)}
                </span>
              </div>
              {(run.covers ?? []).map((cov) => (
                <div key={cov.id} className="py-2 flex justify-between">
                  <span>{cov.name} (Emp. Share)</span>
                  <span className="font-semibold text-[#991B1B] tabular-nums">
                    -{formatPrice(cov.employeeShare)}
                  </span>
                </div>
              ))}
              {run.otherDeductions > 0 && (
                <div className="py-2 flex justify-between">
                  <span>Other Deductions / Advances</span>
                  <span className="font-semibold text-[#991B1B] tabular-nums">
                    -{formatPrice(run.otherDeductions)}
                  </span>
                </div>
              )}
            </div>
            <div className="bg-[#FAFAFB] px-3.5 py-2.5 border-t border-[#E5E5E5] flex justify-between font-bold text-[#991B1B]">
              <span>Total Deductions</span>
              <span className="tabular-nums">-{formatPrice(run.deductions)}</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
          <div className="md:col-span-7 border border-[#E5E5E5] rounded-xl p-3.5 space-y-1.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#525252]">
              Employer Statutory &amp; Cover Contributions (Company Paid)
            </p>
            <div className="flex justify-between text-[11px]">
              <span className="text-[#525252]">ENPF Employer Match (5%)</span>
              <span className="font-semibold tabular-nums">{formatPrice(run.enpfEmployer || 0)}</span>
            </div>
            {(run.covers ?? [])
              .filter((c) => c.employerShare > 0)
              .map((cov) => (
                <div key={cov.id} className="flex justify-between text-[11px]">
                  <span className="text-[#525252]">{cov.name} (Employer Share)</span>
                  <span className="font-semibold tabular-nums">
                    {formatPrice(cov.employerShare)}
                  </span>
                </div>
              ))}
            <div className="flex justify-between text-[11px] pt-1 border-t border-[#F0F0F0] font-bold">
              <span>Total Employer Contributions</span>
              <span className="tabular-nums">{formatPrice(employerTotal)}</span>
            </div>
          </div>

          <div className="md:col-span-5 bg-[#0A0A0A] text-white rounded-xl p-4 flex flex-col justify-between print:bg-white print:text-[#0A0A0A] print:border-2 print:border-[#0A0A0A]">
            <p className="text-[10px] font-bold uppercase tracking-wider text-white/70 print:text-[#525252]">
              Net Salary Payable
            </p>
            <p className="text-2xl font-bold text-[#FACC15] print:text-[#0A0A0A] tabular-nums my-1">
              {formatPrice(run.netPay)}
            </p>
            <p className="text-[11px] text-white/80 print:text-[#525252]">
              {run.status === 'paid' ? `Paid on ${run.paidDate} · Ref: ${ref}` : 'Pending Payout'}
            </p>
          </div>
        </div>

        {run.notes && (
          <div className="border-t border-[#E5E5E5] pt-3 text-[11px] text-[#525252]">
            <strong className="text-[#0A0A0A]">Remarks:</strong> {run.notes}
          </div>
        )}

        <div className="pt-3 border-t border-[#E5E5E5] flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#737373]">
          <span>Electronically generated payslip · {siteConfig.brandName}</span>
          <span>Manzini &amp; Mbabane, Eswatini</span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Privacy & Scope Banner */}
      <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#0A0A0A] text-[#FACC15] flex items-center justify-center shrink-0">
            <Lock className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#0A0A0A]">
              Private Read-Only Payslips
            </p>
            <p className="text-xs text-[#525252] leading-relaxed">
              Showing payslips linked to <strong className="text-[#0A0A0A]">{user?.email}</strong>.
              {previewLabel
                ? ` In live use, ${previewLabel} only sees payslips matching their own sign-in email and cannot run payroll.`
                : ' You can view, print, or download your own payslips and Proof of Payment anytime.'}
            </p>
          </div>
        </div>

        {availableYears.length > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            <Calendar className="w-3.5 h-3.5 text-[#737373]" />
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              aria-label="Filter payslips by year"
              className="px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            >
              <option value="all">All Years</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
              Available Payslips
            </span>
            <FileText className="w-4 h-4 text-[#0A0A0A]" />
          </div>
          <p className="text-2xl font-bold text-[#0A0A0A] tabular-nums">{stats.count}</p>
          <p className="text-xs text-[#525252] tabular-nums">{stats.paidCount} paid statements</p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
              Latest Net Pay
            </span>
            <Wallet className="w-4 h-4 text-[#0A0A0A]" />
          </div>
          <p className="text-2xl font-bold text-[#0A0A0A] tabular-nums">
            {stats.latest ? formatPrice(stats.latest.netPay) : '—'}
          </p>
          <p className="text-xs text-[#525252]">
            {stats.latest ? formatPeriodLabel(stats.latest.payPeriod) : 'No payslip yet'}
          </p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
              Paid Total ({selectedYear === 'all' ? 'All Time' : selectedYear})
            </span>
            <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
          </div>
          <p className="text-2xl font-bold text-[#0A0A0A] tabular-nums">
            {formatPrice(stats.totalNet)}
          </p>
          <p className="text-xs text-[#525252] tabular-nums">
            Gross: {formatPrice(stats.totalGross)}
          </p>
        </div>
      </div>

      {/* Payslip List */}
      <div className="bg-white border border-[#E5E5E5] rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#F0F0F0] flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#0A0A0A]">Your Salary Statements</h2>
          <span className="text-[11px] font-semibold text-[#737373] tabular-nums">
            {filteredPayslips.length} {filteredPayslips.length === 1 ? 'record' : 'records'}
          </span>
        </div>

        {myPayslipsLoading ? (
          <div className="p-8 text-center text-xs font-semibold uppercase tracking-wider text-[#737373]">
            Loading your payslips...
          </div>
        ) : filteredPayslips.length === 0 ? (
          <div className="p-8 sm:p-10 text-center space-y-2.5">
            <div className="w-11 h-11 rounded-2xl bg-[#F4F4F5] text-[#0A0A0A] flex items-center justify-center mx-auto">
              <FileText className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-[#0A0A0A]">No payslips available yet</p>
            <p className="text-xs text-[#525252] max-w-md mx-auto leading-relaxed">
              Once the Store Owner runs payroll with your email (<strong className="text-[#0A0A0A]">{user?.email}</strong>) saved on your employee profile, your payslips will automatically appear here for viewing and download.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#F0F0F0]">
            {filteredPayslips.map((run) => {
              const gross = run.basePay + run.commissionBonus + run.overtimeAllowance;
              return (
                <div
                  key={run.id}
                  className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#FAFAFB] transition-colors"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#0A0A0A]">
                        {formatPeriodLabel(run.payPeriod)}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                          run.status === 'paid'
                            ? 'bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]'
                            : 'bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]'
                        }`}
                      >
                        {run.status === 'paid' ? `Paid ${run.paidDate}` : 'Draft'}
                      </span>
                      {run.popFileName && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] text-[10px] font-bold uppercase tracking-wider">
                          <Paperclip className="w-2.5 h-2.5" />
                          <span>POP Attached</span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#525252] tabular-nums">
                      <span>
                        Gross: <strong className="text-[#0A0A0A]">{formatPrice(gross)}</strong>
                      </span>
                      <span>
                        Deductions:{' '}
                        <strong className="text-[#991B1B]">-{formatPrice(run.deductions)}</strong>
                      </span>
                      <span>
                        Net Pay:{' '}
                        <strong className="text-[#0A0A0A]">{formatPrice(run.netPay)}</strong>
                      </span>
                      <span>· {formatPayoutMethodLabel(run.paymentMethod)}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveRun(run)}
                      className="px-3.5 py-2 rounded-xl border border-[#D4D4D4] bg-white hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View &amp; Print</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadPayslipFile(run)}
                      className="px-3.5 py-2 rounded-xl bg-[#0A0A0A] hover:bg-[#262626] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5 text-[#FACC15]" />
                      <span>Download Payslip</span>
                    </button>

                    {run.popFileName && (
                      <button
                        type="button"
                        disabled={loadingPopId === run.id}
                        onClick={() => void handleDownloadPopDirect(run)}
                        className="px-3.5 py-2 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] hover:border-[#15803D] text-[#15803D] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        <FileCheck2 className="w-3.5 h-3.5" />
                        <span>{loadingPopId === run.id ? 'Fetching...' : 'Download POP'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Payslip Preview & Print Modal */}
      {activeRun && (
        <>
          <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-3 sm:p-6 print:hidden">
            <div className="bg-white border border-[#E5E5E5] rounded-2xl max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden">
              <div className="p-4 border-b border-[#E5E5E5] flex flex-wrap items-center justify-between gap-3 bg-[#FAFAFB]">
                <div>
                  <p className="text-sm font-bold text-[#0A0A0A]">
                    {formatPeriodLabel(activeRun.payPeriod)} Payslip
                  </p>
                  <p className="text-xs text-[#525252]">
                    {activeRun.employeeName} · Read-only copy
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadPayslipFile(activeRun)}
                    className="px-3.5 py-2 rounded-xl border border-[#D4D4D4] bg-white hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download File</span>
                  </button>

                  {popFile?.dataUrl && (
                    <a
                      href={popFile.dataUrl}
                      download={popFile.fileName}
                      className="px-3.5 py-2 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] hover:border-[#15803D] text-[#15803D] text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <FileCheck2 className="w-3.5 h-3.5" />
                      <span>Download POP</span>
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-4 py-2 rounded-xl bg-[#0A0A0A] hover:bg-[#262626] text-white text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#FACC15]" />
                    <span>Print / Save PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveRun(null)}
                    aria-label="Close payslip preview"
                    className="p-2 rounded-xl border border-[#D4D4D4] bg-white text-[#525252] hover:text-[#0A0A0A]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-4 sm:p-6 overflow-y-auto bg-[#F6F6F7] space-y-4">
                {renderPayslipSheet(activeRun)}
              </div>
            </div>
          </div>

          {typeof document !== 'undefined' &&
            createPortal(
              <div id="payroll-print-portal" className="hidden print:block space-y-6">
                {renderPayslipSheet(activeRun)}
              </div>,
              document.body
            )}
        </>
      )}
    </div>
  );
};
