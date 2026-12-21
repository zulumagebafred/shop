import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  FileCheck2,
  FileText,
  Paperclip,
  Plus,
  Printer,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { formatPrice, siteConfig } from '../config/siteConfig';
import { useStore } from '../context/StoreContext';
import { AdminPaginationBar, paginateItems } from './AdminPaginationBar';
import {
  EmployeePayoutMethod,
  EmployeeRecord,
  EmployeeRole,
  FinanceScope,
  PayrollCoverItem,
  PayrollPopFile,
  PayrollRun,
} from '../types/fragrance';
import {
  COMMON_ESWATINI_COVER_TEMPLATES,
  calculateEnpfContribution,
  calculateEswatiniPayrollBreakdown,
  calculateMonthlyPaye,
} from '../utils/eswatiniPayroll';

interface AdminPayrollPanelProps {
  onNotify: (title: string, subtitle: string) => void;
}

const EMPLOYEE_ROLES: EmployeeRole[] = [
  'Store Manager',
  'Sales Teller',
  'Stocker',
  'Delivery Driver',
  'Social & Admin',
  'Other',
];

function getCurrentPayPeriod(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function getTodayDateString(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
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

function numberToWordsUnderThousand(num: number): string {
  const ones = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const parts: string[] = [];
  const hundreds = Math.floor(num / 100);
  const rem = num % 100;
  if (hundreds > 0) {
    parts.push(`${ones[hundreds]} Hundred`);
  }
  if (rem > 0) {
    if (rem < 20) {
      parts.push(ones[rem]);
    } else {
      const t = Math.floor(rem / 10);
      const o = rem % 10;
      parts.push(o > 0 ? `${tens[t]}-${ones[o]}` : tens[t]);
    }
  }
  return parts.join(' ');
}

function amountToCurrencyWords(amount: number): string {
  const safe = Math.max(0, Math.round(amount * 100) / 100);
  const whole = Math.floor(safe);
  const cents = Math.round((safe - whole) * 100);

  if (whole === 0) {
    return `Zero Rand and ${String(cents).padStart(2, '0')} Cents`;
  }

  const scales = ['', 'Thousand', 'Million', 'Billion'];
  let n = whole;
  let scaleIdx = 0;
  const words: string[] = [];

  while (n > 0 && scaleIdx < scales.length) {
    const chunk = n % 1000;
    if (chunk > 0) {
      const chunkWords = numberToWordsUnderThousand(chunk);
      words.unshift(scales[scaleIdx] ? `${chunkWords} ${scales[scaleIdx]}` : chunkWords);
    }
    n = Math.floor(n / 1000);
    scaleIdx += 1;
  }

  return `${words.join(' ')} Rand and ${String(cents).padStart(2, '0')} Cents Only`;
}

interface PreparedPopUpload {
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  sizeBytes: number;
  dataUrl: string;
}

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return Math.max(1, Math.round((b64.length * 3) / 4));
}

function formatFileSizeKb(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

async function preparePopUploadFile(file: File): Promise<PreparedPopUpload> {
  const safeName = (file.name || 'proof-of-payment').trim().slice(0, 180);
  const rawType = (file.type || '').toLowerCase();
  const isPdf = rawType === 'application/pdf' || safeName.toLowerCase().endsWith('.pdf');

  if (isPdf) {
    if (file.size > 650 * 1024) {
      throw new Error(
        'PDF POP is larger than 650 KB. Please upload a smaller PDF or a screenshot/photo of the POP.'
      );
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () =>
        typeof reader.result === 'string'
          ? resolve(reader.result)
          : reject(new Error('Could not read the PDF file.'));
      reader.onerror = () => reject(new Error('Could not read the PDF file.'));
      reader.readAsDataURL(file);
    });
    if (dataUrl.length > 930000) {
      throw new Error('PDF file exceeds the storage size limit. Please upload a screenshot/photo instead.');
    }
    return {
      fileName: safeName,
      mimeType: 'application/pdf',
      sizeBytes: file.size || estimateBase64Bytes(dataUrl),
      dataUrl,
    };
  }

  if (!rawType.startsWith('image/')) {
    throw new Error('Please upload an image (JPG, PNG, WebP) or a PDF proof of payment.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Could not read the selected image.'));
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Unsupported image format. Please use JPG, PNG, or WebP.'));
    el.src = rawDataUrl;
  });

  const compressAttempt = (maxDim: number, quality: number): string => {
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return rawDataUrl;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', quality);
  };

  let finalDataUrl = compressAttempt(1400, 0.82);
  if (finalDataUrl.length > 620000) {
    finalDataUrl = compressAttempt(1100, 0.72);
  }
  if (finalDataUrl.length > 620000) {
    finalDataUrl = compressAttempt(900, 0.62);
  }
  const sizeBytes = estimateBase64Bytes(finalDataUrl);
  if (finalDataUrl.length > 930000 || sizeBytes > 680000) {
    throw new Error('Image is still too large after compression. Please crop or use a smaller photo.');
  }

  const normalizedName = /\.(png|webp|heic|gif|bmp)$/i.test(safeName)
    ? safeName.replace(/\.[^.]+$/, '.jpg')
    : safeName;

  return {
    fileName: normalizedName.slice(0, 180),
    mimeType: 'image/jpeg',
    sizeBytes,
    dataUrl: finalDataUrl,
  };
}

export const AdminPayrollPanel: React.FC<AdminPayrollPanelProps> = ({ onNotify }) => {
  const {
    employees,
    payrollRuns,
    saveEmployee,
    deleteEmployee,
    generateMonthlyPayrollDrafts,
    savePayrollRun,
    markPayrollPaid,
    uploadPayrollPop,
    getPayrollPopFile,
    deletePayrollPop,
    deletePayrollRun,
  } = useStore();

  const [subView, setSubView] = useState<'payroll' | 'employees'>('payroll');

  // Payroll Period & Actions State
  const [selectedPeriod, setSelectedPeriod] = useState(getCurrentPayPeriod());
  const [showAllPeriods, setShowAllPeriods] = useState(false);
  const [runsPage, setRunsPage] = useState(1);
  const [generatingDrafts, setGeneratingDrafts] = useState(false);
  const [logExpenseOnPay, setLogExpenseOnPay] = useState(true);
  const [payingRunId, setPayingRunId] = useState<string | null>(null);
  const [confirmDeleteRunId, setConfirmDeleteRunId] = useState<string | null>(null);

  // Edit / Custom Payroll Modal State
  const [editingRun, setEditingRun] = useState<PayrollRun | null>(null);
  const [customPayrollOpen, setCustomPayrollOpen] = useState(false);
  const [runEmployeeName, setRunEmployeeName] = useState('');
  const [runEmployeeRole, setRunEmployeeRole] = useState<EmployeeRole>('Sales Teller');
  const [runEmployeeIdNumber, setRunEmployeeIdNumber] = useState('');
  const [runBranchScope, setRunBranchScope] = useState<FinanceScope>('manzini');
  const [runBasePay, setRunBasePay] = useState('0');
  const [runBonus, setRunBonus] = useState('0');
  const [runAllowance, setRunAllowance] = useState('0');
  const [runPayeAuto, setRunPayeAuto] = useState(true);
  const [runEnpfAuto, setRunEnpfAuto] = useState(true);
  const [runSeniorRebate, setRunSeniorRebate] = useState(false);
  const [runManualPaye, setRunManualPaye] = useState('0');
  const [runManualEnpfEmp, setRunManualEnpfEmp] = useState('0');
  const [runManualEnpfEr, setRunManualEnpfEr] = useState('0');
  const [runCovers, setRunCovers] = useState<PayrollCoverItem[]>([]);
  const [runOtherDeductions, setRunOtherDeductions] = useState('0');
  const [runPayoutMethod, setRunPayoutMethod] = useState<EmployeePayoutMethod>('cash');
  const [runPayoutAccount, setRunPayoutAccount] = useState('');
  const [runPaymentRef, setRunPaymentRef] = useState('');
  const [runNotes, setRunNotes] = useState('');
  const [savingRun, setSavingRun] = useState(false);

  // Payslip / Proof of Payment Document Modal State
  const [docModal, setDocModal] = useState<{
    run: PayrollRun;
    docType: 'payslip' | 'pop';
  } | null>(null);
  const [copiedDoc, setCopiedDoc] = useState(false);
  const [popRefOverride, setPopRefOverride] = useState('');
  const [savingPopRef, setSavingPopRef] = useState(false);

  // Uploaded POP File State
  const quickPopInputRef = useRef<HTMLInputElement | null>(null);
  const modalPopInputRef = useRef<HTMLInputElement | null>(null);
  const formPopInputRef = useRef<HTMLInputElement | null>(null);
  const [quickPopTargetId, setQuickPopTargetId] = useState<string | null>(null);
  const [uploadingPopRunId, setUploadingPopRunId] = useState<string | null>(null);
  const [deletingPopRunId, setDeletingPopRunId] = useState<string | null>(null);
  const [loadedPopFile, setLoadedPopFile] = useState<PayrollPopFile | null>(null);
  const [loadingPopFile, setLoadingPopFile] = useState(false);
  const [pendingFormPop, setPendingFormPop] = useState<PreparedPopUpload | null>(null);

  const activeDocRun = useMemo(() => {
    if (!docModal) return null;
    return payrollRuns.find((r) => r.id === docModal.run.id) ?? docModal.run;
  }, [docModal, payrollRuns]);

  useEffect(() => {
    let cancelled = false;
    if (!activeDocRun || docModal?.docType !== 'pop' || !activeDocRun.popFileName) {
      setLoadedPopFile(null);
      setLoadingPopFile(false);
      return;
    }
    setLoadingPopFile(true);
    void getPayrollPopFile(activeDocRun.id)
      .then((file) => {
        if (!cancelled) setLoadedPopFile(file);
      })
      .catch(() => {
        if (!cancelled) setLoadedPopFile(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingPopFile(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeDocRun?.id, activeDocRun?.popFileName, activeDocRun?.popUploadedAtMs, docModal?.docType, getPayrollPopFile]);

  // Employee Form State
  const [editingEmpId, setEditingEmpId] = useState<string | null>(null);
  const [empName, setEmpName] = useState('');
  const [empRole, setEmpRole] = useState<EmployeeRole>('Sales Teller');
  const [empScope, setEmpScope] = useState<FinanceScope>('manzini');
  const [empIdNumber, setEmpIdNumber] = useState('');
  const [empPhone, setEmpPhone] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empSalary, setEmpSalary] = useState('');
  const [empCommissionRate, setEmpCommissionRate] = useState('0');
  const [empPayeEnabled, setEmpPayeEnabled] = useState(true);
  const [empEnpfEnabled, setEmpEnpfEnabled] = useState(true);
  const [empSeniorCitizen, setEmpSeniorCitizen] = useState(false);
  const [empCovers, setEmpCovers] = useState<PayrollCoverItem[]>([]);
  const [empPayoutMethod, setEmpPayoutMethod] = useState<EmployeePayoutMethod>('momo');
  const [empBankName, setEmpBankName] = useState('');
  const [empPayoutAccount, setEmpPayoutAccount] = useState('');
  const [empActive, setEmpActive] = useState(true);
  const [empHiredDate, setEmpHiredDate] = useState(getTodayDateString());
  const [savingEmp, setSavingEmp] = useState(false);
  const [confirmDeleteEmpId, setConfirmDeleteEmpId] = useState<string | null>(null);

  const visibleRuns = useMemo(() => {
    return payrollRuns.filter((r) => (showAllPeriods ? true : r.payPeriod === selectedPeriod));
  }, [payrollRuns, showAllPeriods, selectedPeriod]);

  useEffect(() => {
    setRunsPage(1);
  }, [showAllPeriods, selectedPeriod]);

  const {
    pageItems: paginatedRuns,
    safePage: safeRunsPage,
  } = useMemo(
    () => paginateItems(visibleRuns, runsPage, 25),
    [visibleRuns, runsPage]
  );

  const payrollStats = useMemo(() => {
    const periodRuns = payrollRuns.filter((r) => r.payPeriod === selectedPeriod);
    const totalDue = periodRuns.reduce((acc, r) => acc + r.netPay, 0);
    const totalPaid = periodRuns
      .filter((r) => r.status === 'paid')
      .reduce((acc, r) => acc + r.netPay, 0);
    const totalPaye = periodRuns.reduce((acc, r) => acc + (r.payeAmount || 0), 0);
    const totalEnpfEmp = periodRuns.reduce((acc, r) => acc + (r.enpfEmployee || 0), 0);
    const totalDeductions = periodRuns.reduce((acc, r) => acc + (r.deductions || 0), 0);
    const draftCount = periodRuns.filter((r) => r.status === 'draft').length;
    const paidCount = periodRuns.filter((r) => r.status === 'paid').length;
    const activeEmployees = employees.filter((e) => e.active).length;

    return {
      totalDue,
      totalPaid,
      pendingAmount: Math.max(0, totalDue - totalPaid),
      totalPaye,
      totalEnpfEmp,
      totalDeductions,
      draftCount,
      paidCount,
      activeEmployees,
    };
  }, [payrollRuns, employees, selectedPeriod]);

  // Live preview inside Adjust / Custom Payroll modal
  const runPreview = useMemo(() => {
    const period = editingRun ? editingRun.payPeriod : selectedPeriod;
    const base = Math.max(0, Number(runBasePay) || 0);
    const bonus = Math.max(0, Number(runBonus) || 0);
    const allowance = Math.max(0, Number(runAllowance) || 0);
    const grossPay = Math.round((base + bonus + allowance) * 100) / 100;

    const autoPaye = calculateMonthlyPaye(grossPay, true, runSeniorRebate);
    const autoEnpf = calculateEnpfContribution(grossPay, period, true);

    const payeAmount = runPayeAuto
      ? autoPaye
      : Math.max(0, Math.round((Number(runManualPaye) || 0) * 100) / 100);
    const enpfEmployee = runEnpfAuto
      ? autoEnpf.employee
      : Math.max(0, Math.round((Number(runManualEnpfEmp) || 0) * 100) / 100);
    const enpfEmployer = runEnpfAuto
      ? autoEnpf.employer
      : Math.max(0, Math.round((Number(runManualEnpfEr) || 0) * 100) / 100);

    const coverEmployeeTotal =
      Math.round(
        runCovers.reduce((acc, c) => acc + Math.max(0, Number(c.employeeShare) || 0), 0) * 100
      ) / 100;
    const coverEmployerTotal =
      Math.round(
        runCovers.reduce((acc, c) => acc + Math.max(0, Number(c.employerShare) || 0), 0) * 100
      ) / 100;
    const otherDeductions = Math.max(
      0,
      Math.round((Number(runOtherDeductions) || 0) * 100) / 100
    );

    const totalDeductions =
      Math.round((payeAmount + enpfEmployee + coverEmployeeTotal + otherDeductions) * 100) / 100;
    const netPay = Math.max(0, Math.round((grossPay - totalDeductions) * 100) / 100);
    const employerContributions = Math.round((enpfEmployer + coverEmployerTotal) * 100) / 100;

    return {
      grossPay,
      payeAmount,
      enpfEmployee,
      enpfEmployer,
      enpfCeiling: autoEnpf.ceiling,
      coverEmployeeTotal,
      coverEmployerTotal,
      otherDeductions,
      totalDeductions,
      netPay,
      employerContributions,
    };
  }, [
    editingRun,
    selectedPeriod,
    runBasePay,
    runBonus,
    runAllowance,
    runPayeAuto,
    runEnpfAuto,
    runSeniorRebate,
    runManualPaye,
    runManualEnpfEmp,
    runManualEnpfEr,
    runCovers,
    runOtherDeductions,
  ]);

  // Live monthly estimate inside Staff Directory form
  const empSalaryPreview = useMemo(() => {
    const grossPay = Math.max(0, Number(empSalary) || 0);
    return calculateEswatiniPayrollBreakdown({
      payPeriod: selectedPeriod,
      grossPay,
      payeEnabled: empPayeEnabled,
      enpfEnabled: empEnpfEnabled,
      isSeniorCitizen: empSeniorCitizen,
      covers: empCovers,
      otherDeductions: 0,
    });
  }, [empSalary, empPayeEnabled, empEnpfEnabled, empSeniorCitizen, empCovers, selectedPeriod]);

  const handleGenerateDrafts = async () => {
    setGeneratingDrafts(true);
    try {
      const created = await generateMonthlyPayrollDrafts(selectedPeriod);
      if (created === 0) {
        onNotify(
          'Payroll Up to Date',
          `All active staff already have a ${selectedPeriod} entry (or no active staff yet).`
        );
      } else {
        onNotify(
          'Payroll Drafts Created',
          `Generated ${created} ${selectedPeriod} payroll ${created === 1 ? 'sheet' : 'sheets'} with PAYE & ENPF.`
        );
      }
    } catch (err) {
      onNotify(
        'Generation Failed',
        err instanceof Error ? err.message : 'Could not generate payroll.'
      );
    } finally {
      setGeneratingDrafts(false);
    }
  };

  const openEditRun = (run: PayrollRun) => {
    const linkedEmp = employees.find((e) => e.id === run.employeeId);
    setEditingRun(run);
    setCustomPayrollOpen(false);
    setRunEmployeeName(run.employeeName);
    setRunEmployeeRole(run.employeeRole);
    setRunEmployeeIdNumber(run.employeeIdNumber || linkedEmp?.idNumber || '');
    setRunBranchScope(run.branchScope);
    setRunBasePay(String(run.basePay));
    setRunBonus(String(run.commissionBonus));
    setRunAllowance(String(run.overtimeAllowance));
    setRunPayeAuto(run.payeAuto !== false);
    setRunEnpfAuto(run.enpfAuto !== false);
    setRunSeniorRebate(Boolean(linkedEmp?.isSeniorCitizen));
    setRunManualPaye(String(run.payeAmount ?? 0));
    setRunManualEnpfEmp(String(run.enpfEmployee ?? 0));
    setRunManualEnpfEr(String(run.enpfEmployer ?? 0));
    setRunCovers((run.covers ?? []).map((c) => ({ ...c })));
    setRunOtherDeductions(String(run.otherDeductions ?? 0));
    setRunPayoutMethod(run.paymentMethod);
    setRunPayoutAccount(run.payoutAccount || linkedEmp?.payoutAccount || '');
    setRunPaymentRef(run.paymentReference || '');
    setRunNotes(run.notes);
    setPendingFormPop(null);
  };

  const openCustomPayrollModal = () => {
    setEditingRun(null);
    setCustomPayrollOpen(true);
    setRunEmployeeName('');
    setRunEmployeeRole('Sales Teller');
    setRunEmployeeIdNumber('');
    setRunBranchScope('manzini');
    setRunBasePay('');
    setRunBonus('0');
    setRunAllowance('0');
    setRunPayeAuto(true);
    setRunEnpfAuto(true);
    setRunSeniorRebate(false);
    setRunManualPaye('0');
    setRunManualEnpfEmp('0');
    setRunManualEnpfEr('0');
    setRunCovers([]);
    setRunOtherDeductions('0');
    setRunPayoutMethod('cash');
    setRunPayoutAccount('');
    setRunPaymentRef('');
    setRunNotes('');
    setPendingFormPop(null);
  };

  const handlePopFileSelected = async (payrollId: string, file: File | null | undefined) => {
    if (!file) return;
    setUploadingPopRunId(payrollId);
    try {
      const prepared = await preparePopUploadFile(file);
      await uploadPayrollPop(payrollId, prepared);
      if (docModal && docModal.run.id === payrollId) {
        setLoadedPopFile({
          payrollId,
          fileName: prepared.fileName,
          mimeType: prepared.mimeType,
          sizeBytes: prepared.sizeBytes,
          dataUrl: prepared.dataUrl,
          actorEmail: '',
          uploadedAtMs: Date.now(),
        });
      }
      onNotify(
        'POP Uploaded',
        `${prepared.fileName} (${formatFileSizeKb(prepared.sizeBytes)}) attached to payroll.`
      );
    } catch (err) {
      onNotify(
        'POP Upload Failed',
        err instanceof Error ? err.message : 'Could not upload Proof of Payment.'
      );
    } finally {
      setUploadingPopRunId(null);
      setQuickPopTargetId(null);
    }
  };

  const handleDeletePopFile = async (payrollId: string) => {
    setDeletingPopRunId(payrollId);
    try {
      await deletePayrollPop(payrollId);
      if (docModal && docModal.run.id === payrollId) {
        setLoadedPopFile(null);
      }
      onNotify('POP Removed', 'Uploaded Proof of Payment attachment deleted.');
    } catch (err) {
      onNotify(
        'Remove Failed',
        err instanceof Error ? err.message : 'Could not remove POP attachment.'
      );
    } finally {
      setDeletingPopRunId(null);
    }
  };

  const handleSaveRunForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!runEmployeeName.trim()) {
      onNotify('Employee Name Required', 'Enter the staff member name.');
      return;
    }

    setSavingRun(true);
    try {
      const savedId = await savePayrollRun(
        {
          payPeriod: editingRun ? editingRun.payPeriod : selectedPeriod,
          employeeId: editingRun?.employeeId || `custom-${Date.now()}`,
          employeeName: runEmployeeName.trim(),
          employeeRole: runEmployeeRole,
          employeeIdNumber: runEmployeeIdNumber.trim(),
          branchScope: runBranchScope,
          basePay: Math.max(0, Number(runBasePay) || 0),
          commissionBonus: Math.max(0, Number(runBonus) || 0),
          overtimeAllowance: Math.max(0, Number(runAllowance) || 0),
          payeAmount: runPreview.payeAmount,
          enpfEmployee: runPreview.enpfEmployee,
          enpfEmployer: runPreview.enpfEmployer,
          covers: runCovers,
          otherDeductions: runPreview.otherDeductions,
          payeAuto: runPayeAuto,
          enpfAuto: runEnpfAuto,
          deductions: runPreview.totalDeductions,
          paymentMethod: runPayoutMethod,
          payoutAccount: runPayoutAccount.trim(),
          paymentReference: runPaymentRef.trim(),
          status: editingRun?.status || 'draft',
          paidDate: editingRun?.paidDate || '',
          notes: runNotes.trim(),
        },
        editingRun?.id
      );

      if (pendingFormPop) {
        await uploadPayrollPop(savedId, pendingFormPop);
      }

      onNotify(
        editingRun ? 'Payroll Updated' : 'Payroll Entry Added',
        `${runEmployeeName.trim()} net pay: ${formatPrice(runPreview.netPay)}${
          pendingFormPop ? ' · POP uploaded' : ''
        }`
      );
      setPendingFormPop(null);
      setEditingRun(null);
      setCustomPayrollOpen(false);
    } catch (err) {
      onNotify(
        'Could Not Save Payroll',
        err instanceof Error ? err.message : 'Please check numbers and try again.'
      );
    } finally {
      setSavingRun(false);
    }
  };

  const resetEmployeeForm = () => {
    setEditingEmpId(null);
    setEmpName('');
    setEmpRole('Sales Teller');
    setEmpScope('manzini');
    setEmpIdNumber('');
    setEmpPhone('');
    setEmpEmail('');
    setEmpSalary('');
    setEmpCommissionRate('0');
    setEmpPayeEnabled(true);
    setEmpEnpfEnabled(true);
    setEmpSeniorCitizen(false);
    setEmpCovers([]);
    setEmpPayoutMethod('momo');
    setEmpBankName('');
    setEmpPayoutAccount('');
    setEmpActive(true);
    setEmpHiredDate(getTodayDateString());
  };

  const startEditEmployee = (emp: EmployeeRecord) => {
    setEditingEmpId(emp.id);
    setEmpName(emp.fullName);
    setEmpRole(emp.role);
    setEmpScope(emp.branchScope);
    setEmpIdNumber(emp.idNumber || '');
    setEmpPhone(emp.phone);
    setEmpEmail(emp.email);
    setEmpSalary(String(emp.baseSalary));
    setEmpCommissionRate(String(emp.commissionRatePercent));
    setEmpPayeEnabled(emp.payeEnabled !== false);
    setEmpEnpfEnabled(emp.enpfEnabled !== false);
    setEmpSeniorCitizen(Boolean(emp.isSeniorCitizen));
    setEmpCovers((emp.covers ?? []).map((c) => ({ ...c })));
    setEmpPayoutMethod(emp.payoutMethod);
    setEmpBankName(emp.bankName || '');
    setEmpPayoutAccount(emp.payoutAccount);
    setEmpActive(emp.active);
    setEmpHiredDate(emp.hiredDate || getTodayDateString());
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empName.trim()) {
      onNotify('Name Required', 'Enter the employee full name.');
      return;
    }

    setSavingEmp(true);
    try {
      await saveEmployee(
        {
          fullName: empName.trim(),
          role: empRole,
          branchScope: empScope,
          phone: empPhone.trim(),
          email: empEmail.trim(),
          idNumber: empIdNumber.trim(),
          baseSalary: Math.max(0, Number(empSalary) || 0),
          commissionRatePercent: Math.max(0, Number(empCommissionRate) || 0),
          payeEnabled: empPayeEnabled,
          enpfEnabled: empEnpfEnabled,
          isSeniorCitizen: empSeniorCitizen,
          covers: empCovers,
          payoutMethod: empPayoutMethod,
          bankName: empBankName.trim(),
          payoutAccount: empPayoutAccount.trim(),
          active: empActive,
          hiredDate: empHiredDate || getTodayDateString(),
        },
        editingEmpId || undefined
      );
      onNotify(
        editingEmpId ? 'Employee Updated' : 'Employee Added',
        `${empName.trim()} (${empRole}) saved.`
      );
      resetEmployeeForm();
    } catch (err) {
      onNotify(
        'Could Not Save Employee',
        err instanceof Error ? err.message : 'Please verify employee fields.'
      );
    } finally {
      setSavingEmp(false);
    }
  };

  const addCoverItem = (
    setter: React.Dispatch<React.SetStateAction<PayrollCoverItem[]>>,
    name = '',
    employeeShare = 0,
    employerShare = 0
  ) => {
    setter((prev) => [
      ...prev,
      {
        id: `cov-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        name,
        employeeShare,
        employerShare,
      },
    ]);
  };

  const updateCoverItem = (
    setter: React.Dispatch<React.SetStateAction<PayrollCoverItem[]>>,
    id: string,
    patch: Partial<PayrollCoverItem>
  ) => {
    setter((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const removeCoverItem = (
    setter: React.Dispatch<React.SetStateAction<PayrollCoverItem[]>>,
    id: string
  ) => {
    setter((prev) => prev.filter((c) => c.id !== id));
  };

  const openDocumentModal = (run: PayrollRun, docType: 'payslip' | 'pop') => {
    setCopiedDoc(false);
    setPopRefOverride(resolvePopReference(run));
    setDocModal({ run, docType });
  };

  const handleUpdatePopRef = async () => {
    if (!docModal) return;
    const { run } = docModal;
    const trimmed = popRefOverride.trim();
    if (!trimmed) return;
    setSavingPopRef(true);
    try {
      await savePayrollRun(
        {
          payPeriod: run.payPeriod,
          employeeId: run.employeeId,
          employeeName: run.employeeName,
          employeeRole: run.employeeRole,
          employeeIdNumber: run.employeeIdNumber,
          branchScope: run.branchScope,
          basePay: run.basePay,
          commissionBonus: run.commissionBonus,
          overtimeAllowance: run.overtimeAllowance,
          payeAmount: run.payeAmount,
          enpfEmployee: run.enpfEmployee,
          enpfEmployer: run.enpfEmployer,
          covers: run.covers,
          otherDeductions: run.otherDeductions,
          payeAuto: run.payeAuto,
          enpfAuto: run.enpfAuto,
          deductions: run.deductions,
          paymentMethod: run.paymentMethod,
          payoutAccount: run.payoutAccount,
          paymentReference: trimmed,
          status: run.status,
          paidDate: run.paidDate,
          notes: run.notes,
        },
        run.id
      );
      setDocModal((prev) =>
        prev ? { ...prev, run: { ...prev.run, paymentReference: trimmed } } : null
      );
      onNotify('Reference Saved', `POP reference updated to ${trimmed}.`);
    } catch (err) {
      onNotify(
        'Could Not Save Reference',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setSavingPopRef(false);
    }
  };

  const buildDocumentText = (run: PayrollRun, docType: 'payslip' | 'pop') => {
    const gross = run.basePay + run.commissionBonus + run.overtimeAllowance;
    const ref = popRefOverride.trim() || resolvePopReference(run);
    const branch = getBranchDetails(run.branchScope);

    if (docType === 'pop') {
      return [
        `AURA HUT CO. — PROOF OF PAYMENT (POP)`,
        `Reference:         ${ref}`,
        `Status:            ${run.status === 'paid' ? `PAID ON ${run.paidDate || getTodayDateString()}` : 'DRAFT AUTHORIZATION'}`,
        `Pay Period:        ${formatPeriodLabel(run.payPeriod)} (${run.payPeriod})`,
        `----------------------------------------`,
        `Paid By:           AuraHut Co. (${branch.name})`,
        `Beneficiary:       ${run.employeeName} (${run.employeeRole})`,
        run.employeeIdNumber ? `ID / PIN:          ${run.employeeIdNumber}` : '',
        `Payment Method:    ${formatPayoutMethodLabel(run.paymentMethod)}`,
        run.payoutAccount ? `Account / MoMo:    ${run.payoutAccount}` : '',
        `----------------------------------------`,
        `Gross Earnings:    ${formatPrice(gross)}`,
        `Total Deductions: -${formatPrice(run.deductions)}`,
        `NET AMOUNT PAID:   ${formatPrice(run.netPay)}`,
        `In Words:          ${amountToCurrencyWords(run.netPay)}`,
        run.notes ? `Notes:             ${run.notes}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    }

    const coverLines = (run.covers ?? []).map(
      (c) =>
        `  Cover (${c.name}): -${formatPrice(c.employeeShare)}${
          c.employerShare > 0 ? ` (Co. benefit: ${formatPrice(c.employerShare)})` : ''
        }`
    );

    return [
      `AURA HUT CO. — OFFICIAL EMPLOYEE PAYSLIP`,
      `Company Branch:       ${branch.name} (${branch.phoneDisplay})`,
      `Pay Period:           ${formatPeriodLabel(run.payPeriod)} (${run.payPeriod})`,
      `Employee:             ${run.employeeName} (${run.employeeRole})`,
      run.employeeIdNumber ? `ID / Tax PIN:         ${run.employeeIdNumber}` : '',
      `Shop:                 ${formatShopLabel(run.branchScope)}`,
      `----------------------------------------`,
      `EARNINGS`,
      `  Base Salary:        ${formatPrice(run.basePay)}`,
      `  Commission / Bonus: ${formatPrice(run.commissionBonus)}`,
      `  Overtime/Allowance: ${formatPrice(run.overtimeAllowance)}`,
      `  GROSS EARNINGS:     ${formatPrice(gross)}`,
      `----------------------------------------`,
      `DEDUCTIONS`,
      `  Eswatini PAYE Tax: -${formatPrice(run.payeAmount || 0)}`,
      `  ENPF (5% Emp.):    -${formatPrice(run.enpfEmployee || 0)}`,
      ...coverLines,
      run.otherDeductions > 0
        ? `  Other Deductions:  -${formatPrice(run.otherDeductions)}`
        : '',
      `  TOTAL DEDUCTIONS:  -${formatPrice(run.deductions)}`,
      `----------------------------------------`,
      `NET SALARY PAYABLE:   ${formatPrice(run.netPay)}`,
      `Employer Contributions: ENPF ${formatPrice(run.enpfEmployer || 0)}${
        run.coverEmployerTotal > 0 ? ` · Covers ${formatPrice(run.coverEmployerTotal)}` : ''
      }`,
      `Payment Method:       ${formatPayoutMethodLabel(run.paymentMethod)}${
        run.payoutAccount ? ` (${run.payoutAccount})` : ''
      }`,
      `Status:               ${run.status === 'paid' ? `PAID (${run.paidDate}) · Ref ${ref}` : 'PENDING DRAFT'}`,
      run.notes ? `Notes:                ${run.notes}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  };

  const renderPayslipPaper = (run: PayrollRun) => {
    const gross = run.basePay + run.commissionBonus + run.overtimeAllowance;
    const branch = getBranchDetails(run.branchScope);
    const ref = popRefOverride.trim() || resolvePopReference(run);
    const employerTotal = (run.enpfEmployer || 0) + (run.coverEmployerTotal || 0);

    return (
      <div className="bg-white text-[#0A0A0A] border border-[#D4D4D4] rounded-xl p-6 sm:p-8 space-y-6 text-xs print:border-0 print:rounded-none print:p-0">
        {/* Letterhead */}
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

        {/* Employee Grid */}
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
            {(() => {
              const empBank = employees.find((e) => e.id === run.employeeId)?.bankName?.trim();
              return empBank ? (
                <p className="text-[11px] font-medium text-[#525252]">{empBank}</p>
              ) : null;
            })()}
            {run.payoutAccount && (
              <p className="text-[11px] text-[#525252] tabular-nums">{run.payoutAccount}</p>
            )}
          </div>
        </div>

        {/* Earnings & Deductions Columns */}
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

        {/* Employer Contributions + Net Salary Box */}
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

  const renderPopPaper = (run: PayrollRun) => {
    const gross = run.basePay + run.commissionBonus + run.overtimeAllowance;
    const branch = getBranchDetails(run.branchScope);
    const ref = popRefOverride.trim() || resolvePopReference(run);
    const displayDate = run.paidDate || getTodayDateString();

    return (
      <div className="bg-white text-[#0A0A0A] border border-[#D4D4D4] rounded-xl p-6 sm:p-8 space-y-6 text-xs print:border-0 print:rounded-none print:p-0">
        {/* Header */}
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
                Salary Remittance Voucher
              </p>
              <h2 className="text-xl font-bold tracking-tight text-[#0A0A0A] mt-0.5">
                {siteConfig.brandName} — PROOF OF PAYMENT
              </h2>
              <p className="text-[11px] text-[#525252] mt-1">
                {branch.name} · {branch.address}
              </p>
              <p className="text-[11px] text-[#525252]">
                Tel: {branch.phoneDisplay} · {branch.email}
              </p>
            </div>
          </div>

          <div className="sm:text-right space-y-1">
            <span
              className={`inline-block px-3 py-1 rounded text-[10px] font-bold uppercase tracking-wider ${
                run.status === 'paid'
                  ? 'bg-[#15803D] text-white print:bg-white print:text-[#0A0A0A] print:border print:border-[#0A0A0A]'
                  : 'bg-[#FEF3C7] text-[#92400E]'
              }`}
            >
              {run.status === 'paid' ? 'Payment Confirmed' : 'Draft Payment Voucher'}
            </span>
            <p className="font-bold text-sm text-[#0A0A0A] tabular-nums">Ref: {ref}</p>
            <p className="text-[11px] text-[#525252] tabular-nums">Payment Date: {displayDate}</p>
            <p className="text-[11px] text-[#525252]">
              Pay Period: {formatPeriodLabel(run.payPeriod)}
            </p>
          </div>
        </div>

        {/* Payer & Beneficiary Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="border border-[#E5E5E5] rounded-xl p-4 space-y-1.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#737373]">
              Payer (Employer)
            </p>
            <p className="font-bold text-sm text-[#0A0A0A]">{siteConfig.brandName}</p>
            <p className="text-[#525252]">{branch.name}</p>
            <p className="text-[#525252]">Origin Shop: {formatShopLabel(run.branchScope)}</p>
            <p className="text-[#525252]">Method: {formatPayoutMethodLabel(run.paymentMethod)}</p>
          </div>

          <div className="border border-[#E5E5E5] rounded-xl p-4 space-y-1.5 bg-[#FAFAFB] print:bg-white">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#737373]">
              Beneficiary (Employee)
            </p>
            <p className="font-bold text-sm text-[#0A0A0A]">{run.employeeName}</p>
            <p className="text-[#525252]">Role: {run.employeeRole}</p>
            <p className="text-[#525252] tabular-nums">
              ID / Tax PIN: {run.employeeIdNumber || 'On file'}
            </p>
            <p className="text-[#0A0A0A] font-semibold tabular-nums">
              Destination Account:{' '}
              {run.payoutAccount ||
                (run.paymentMethod === 'cash' ? 'Handed in Cash' : 'Account on file')}
            </p>
          </div>
        </div>

        {/* Payment Breakdown Table */}
        <div className="border border-[#E5E5E5] rounded-xl overflow-hidden">
          <div className="bg-[#FAFAFB] px-4 py-2.5 border-b border-[#E5E5E5] flex justify-between font-bold uppercase tracking-wider text-[10px]">
            <span>Payment Description</span>
            <span>Amount</span>
          </div>
          <div className="divide-y divide-[#F0F0F0] px-4">
            <div className="py-2.5 flex justify-between">
              <span>
                Gross Salary &amp; Allowances ({formatPeriodLabel(run.payPeriod)})
              </span>
              <span className="font-semibold tabular-nums">{formatPrice(gross)}</span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span>Less Eswatini PAYE Tax</span>
              <span className="text-[#991B1B] tabular-nums">
                -{formatPrice(run.payeAmount || 0)}
              </span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span>Less ENPF Employee Contribution (5%)</span>
              <span className="text-[#991B1B] tabular-nums">
                -{formatPrice(run.enpfEmployee || 0)}
              </span>
            </div>
            {run.coverEmployeeTotal > 0 && (
              <div className="py-2.5 flex justify-between">
                <span>
                  Less Staff Covers ({(run.covers ?? []).map((c) => c.name).join(', ')})
                </span>
                <span className="text-[#991B1B] tabular-nums">
                  -{formatPrice(run.coverEmployeeTotal)}
                </span>
              </div>
            )}
            {run.otherDeductions > 0 && (
              <div className="py-2.5 flex justify-between">
                <span>Less Other Deductions / Advances</span>
                <span className="text-[#991B1B] tabular-nums">
                  -{formatPrice(run.otherDeductions)}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Net Remittance Callout */}
        <div className="bg-[#0A0A0A] text-white rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:bg-white print:text-[#0A0A0A] print:border-2 print:border-[#0A0A0A]">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-white/70 print:text-[#525252]">
              Total Net Amount Paid
            </p>
            <p className="text-[11px] text-white/85 print:text-[#262626] mt-1">
              Amount in words: <strong>{amountToCurrencyWords(run.netPay)}</strong>
            </p>
          </div>
          <div className="sm:text-right shrink-0">
            <p className="text-2xl sm:text-3xl font-bold text-[#FACC15] print:text-[#0A0A0A] tabular-nums">
              {formatPrice(run.netPay)}
            </p>
          </div>
        </div>

        {run.notes && (
          <p className="text-[11px] text-[#525252]">
            <strong className="text-[#0A0A0A]">Payment Notes:</strong> {run.notes}
          </p>
        )}

        {/* Authorization */}
        <div className="grid grid-cols-2 gap-8 pt-6 border-t border-[#E5E5E5] text-[11px] text-[#525252]">
          <div>
            <div className="h-9 border-b border-dashed border-[#A3A3A3]" />
            <p className="mt-1.5 font-semibold text-[#0A0A0A]">
              Authorized Signatory · {siteConfig.brandName}
            </p>
            <p className="text-[10px]">Issued {displayDate}</p>
          </div>
          <div>
            <div className="h-9 border-b border-dashed border-[#A3A3A3]" />
            <p className="mt-1.5 font-semibold text-[#0A0A0A]">
              Received By · {run.employeeName}
            </p>
            <p className="text-[10px]">Proof of Payment Ref: {ref}</p>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <input
        ref={quickPopInputRef}
        type="file"
        accept="image/*,.pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          const selected = e.target.files?.[0];
          const targetId = quickPopTargetId;
          e.target.value = '';
          if (targetId && selected) {
            void handlePopFileSelected(targetId, selected);
          }
        }}
      />
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#0A0A0A] text-white rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/70">
            {selectedPeriod} Total Net Payroll
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[#FACC15] tabular-nums">
            {formatPrice(payrollStats.totalDue)}
          </p>
          <p className="text-[11px] text-white/75 mt-0.5">
            {payrollStats.paidCount} paid · {payrollStats.draftCount} pending
          </p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
            Paid This Period
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[#15803D] tabular-nums">
            {formatPrice(payrollStats.totalPaid)}
          </p>
          <p className="text-[11px] text-[#525252] mt-0.5">{payrollStats.paidCount} payslips</p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
            Pending Payout
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[#0A0A0A] tabular-nums">
            {formatPrice(payrollStats.pendingAmount)}
          </p>
          <p className="text-[11px] text-[#525252] mt-0.5">
            {payrollStats.draftCount} drafts awaiting pay
          </p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
            PAYE, ENPF &amp; Deductions
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[#0A0A0A] tabular-nums">
            {formatPrice(payrollStats.totalDeductions)}
          </p>
          <p className="text-[11px] text-[#525252] mt-0.5 tabular-nums">
            PAYE {formatPrice(payrollStats.totalPaye)} · ENPF {formatPrice(payrollStats.totalEnpfEmp)}
          </p>
        </div>
      </div>

      {/* Sub-navigation between Monthly Payroll Run & Employees Directory */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-[#D4D4D4] bg-white p-1">
          <button
            type="button"
            onClick={() => setSubView('payroll')}
            className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
              subView === 'payroll'
                ? 'bg-[#0A0A0A] text-white'
                : 'text-[#525252] hover:text-[#0A0A0A]'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>Monthly Payroll</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('employees')}
            className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
              subView === 'employees'
                ? 'bg-[#0A0A0A] text-white'
                : 'text-[#525252] hover:text-[#0A0A0A]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Staff Directory ({employees.length})</span>
          </button>
        </div>

        {subView === 'payroll' && (
          <label className="flex items-center gap-2 text-xs font-medium text-[#262626] cursor-pointer">
            <input
              type="checkbox"
              checked={logExpenseOnPay}
              onChange={(e) => setLogExpenseOnPay(e.target.checked)}
              className="w-4 h-4 accent-[#0A0A0A]"
            />
            <span>Auto-record paid salaries under Business Expenses</span>
          </label>
        )}
      </div>

      {subView === 'payroll' ? (
        <div className="bg-white border border-[#E5E5E5] rounded-2xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#E5E5E5] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#737373] mb-1">
                  Pay Period
                </label>
                <input
                  type="month"
                  value={selectedPeriod}
                  onChange={(e) => {
                    if (e.target.value) {
                      setSelectedPeriod(e.target.value);
                      setShowAllPeriods(false);
                    }
                  }}
                  className="px-3.5 py-2 bg-white border border-[#D4D4D4] rounded-xl text-sm font-bold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-[#525252] cursor-pointer mt-4">
                <input
                  type="checkbox"
                  checked={showAllPeriods}
                  onChange={(e) => setShowAllPeriods(e.target.checked)}
                  className="w-4 h-4 accent-[#0A0A0A]"
                />
                <span>Show all months</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openCustomPayrollModal}
                className="px-4 py-2.5 rounded-xl border border-[#D4D4D4] bg-white hover:border-[#0A0A0A] text-xs font-bold uppercase tracking-wider text-[#0A0A0A] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Custom Payout</span>
              </button>

              <button
                type="button"
                disabled={generatingDrafts}
                onClick={handleGenerateDrafts}
                className="px-4 py-2.5 rounded-xl bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-50 text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Users className="w-3.5 h-3.5" />
                <span>
                  {generatingDrafts ? 'Generating...' : `Generate ${selectedPeriod} Payroll`}
                </span>
              </button>
            </div>
          </div>

          {visibleRuns.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-3">
              <Wallet className="w-8 h-8 mx-auto text-[#737373]" />
              <p className="text-base font-bold text-[#0A0A0A]">
                No Payroll Entries for {selectedPeriod}
              </p>
              <p className="text-xs text-[#737373] max-w-md mx-auto">
                {payrollStats.activeEmployees > 0
                  ? `Click "Generate ${selectedPeriod} Payroll" above to create salary drafts with automatic Eswatini PAYE, ENPF & staff covers.`
                  : 'First add your tellers, stockers, managers, or drivers under the Staff Directory tab.'}
              </p>
              {payrollStats.activeEmployees === 0 && (
                <button
                  type="button"
                  onClick={() => setSubView('employees')}
                  className="px-5 py-2.5 rounded-xl bg-[#0A0A0A] text-white text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Add Staff Members</span>
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="divide-y divide-[#F0F0F0]">
                {paginatedRuns.map((run) => {
                const gross = run.basePay + run.commissionBonus + run.overtimeAllowance;
                const employerTotal = (run.enpfEmployer || 0) + (run.coverEmployerTotal || 0);
                return (
                  <div
                    key={run.id}
                    className="p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4 hover:bg-[#FAFAFB]"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#0A0A0A]">
                          {run.employeeName}
                        </span>
                        <span className="text-xs text-[#525252]">
                          · {run.employeeRole} · {formatShopLabel(run.branchScope)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                            run.status === 'paid'
                              ? 'bg-[#DCFCE7] text-[#166534]'
                              : 'bg-[#FEF3C7] text-[#92400E]'
                          }`}
                        >
                          {run.status === 'paid' ? `Paid ${run.paidDate || ''}` : 'Draft'}
                        </span>
                        {run.paymentReference && (
                          <span className="text-[11px] font-semibold text-[#525252] tabular-nums">
                            · Ref {run.paymentReference}
                          </span>
                        )}
                        {run.popFileName && (
                          <button
                            type="button"
                            onClick={() => openDocumentModal(run, 'pop')}
                            className="px-2 py-0.5 rounded-md bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534] hover:bg-[#DCFCE7] text-[10px] font-bold inline-flex items-center gap-1 transition-colors"
                            title={`View uploaded POP: ${run.popFileName}`}
                          >
                            <Paperclip className="w-3 h-3" />
                            <span>POP Uploaded</span>
                          </button>
                        )}
                      </div>

                      <p className="text-xs text-[#525252] tabular-nums">
                        {run.payPeriod} · Gross{' '}
                        <strong className="text-[#0A0A0A]">{formatPrice(gross)}</strong>
                        {run.payeAmount > 0 ? ` · PAYE -${formatPrice(run.payeAmount)}` : ''}
                        {run.enpfEmployee > 0
                          ? ` · ENPF -${formatPrice(run.enpfEmployee)}`
                          : ''}
                        {run.coverEmployeeTotal > 0
                          ? ` · Covers -${formatPrice(run.coverEmployeeTotal)}`
                          : ''}
                        {run.otherDeductions > 0
                          ? ` · Other -${formatPrice(run.otherDeductions)}`
                          : ''}
                        {' · '}
                        {formatPayoutMethodLabel(run.paymentMethod)}
                        {run.payoutAccount ? ` (${run.payoutAccount})` : ''}
                      </p>

                      {employerTotal > 0 && (
                        <p className="text-[11px] text-[#737373] tabular-nums">
                          Employer contributions: ENPF {formatPrice(run.enpfEmployer || 0)}
                          {run.coverEmployerTotal > 0
                            ? ` + Covers ${formatPrice(run.coverEmployerTotal)}`
                            : ''}
                        </p>
                      )}

                      {run.notes && <p className="text-[11px] text-[#737373]">{run.notes}</p>}
                    </div>

                    <div className="flex flex-wrap items-center justify-between xl:justify-end gap-2 shrink-0">
                      <div className="text-left xl:text-right mr-1.5">
                        <p className="text-[10px] uppercase tracking-wider text-[#737373] font-semibold">
                          Net Pay
                        </p>
                        <p className="text-base font-bold text-[#0A0A0A] tabular-nums">
                          {formatPrice(run.netPay)}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => openDocumentModal(run, 'payslip')}
                        className="px-3 py-2 rounded-xl border border-[#D4D4D4] hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Payslip</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openDocumentModal(run, 'pop')}
                        className={`px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${
                          run.popFileName
                            ? 'border-[#15803D] bg-[#F0FDF4] text-[#166534] hover:bg-[#DCFCE7]'
                            : 'border-[#D4D4D4] hover:border-[#0A0A0A] text-[#0A0A0A]'
                        }`}
                      >
                        <FileCheck2 className="w-3.5 h-3.5" />
                        <span>{run.popFileName ? 'View POP' : 'POP'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={uploadingPopRunId === run.id}
                        onClick={() => {
                          setQuickPopTargetId(run.id);
                          quickPopInputRef.current?.click();
                        }}
                        className="px-3 py-2 rounded-xl border border-[#D4D4D4] hover:border-[#0A0A0A] bg-white text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {uploadingPopRunId === run.id
                            ? 'Uploading...'
                            : run.popFileName
                              ? 'Replace POP'
                              : 'Upload POP'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditRun(run)}
                        className="px-3 py-2 rounded-xl border border-[#D4D4D4] hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Adjust</span>
                      </button>

                      {run.status === 'draft' && (
                        <button
                          type="button"
                          disabled={payingRunId === run.id}
                          onClick={async () => {
                            setPayingRunId(run.id);
                            try {
                              await markPayrollPaid(run.id, logExpenseOnPay);
                              onNotify(
                                'Salary Marked Paid',
                                `${run.employeeName} (${formatPrice(run.netPay)}) marked paid. POP ready to print.`
                              );
                            } finally {
                              setPayingRunId(null);
                            }
                          }}
                          className="px-3.5 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{payingRunId === run.id ? 'Paying...' : 'Mark Paid'}</span>
                        </button>
                      )}

                      {confirmDeleteRunId === run.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={async () => {
                              await deletePayrollRun(run.id);
                              setConfirmDeleteRunId(null);
                              onNotify('Payroll Removed', `${run.employeeName} entry deleted.`);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#DC2626] text-white text-[11px] font-bold"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteRunId(null)}
                            className="px-2 py-1.5 rounded-lg border border-[#D4D4D4] text-[11px]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteRunId(run.id)}
                          aria-label={`Delete payroll for ${run.employeeName}`}
                          className="p-2 rounded-lg text-[#737373] hover:text-[#DC2626] hover:bg-[#FEE2E2]/40"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              </div>
              <AdminPaginationBar
                currentPage={safeRunsPage}
                totalItems={visibleRuns.length}
                pageSize={25}
                onPageChange={setRunsPage}
                itemLabel="payroll entries"
              />
            </>
          )}
        </div>
      ) : (
        /* EMPLOYEES DIRECTORY */
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveEmployee}
            className="xl:col-span-5 bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0A0A0A]">
                  {editingEmpId ? 'Edit Staff Member' : 'Add Staff Member'}
                </h3>
                <p className="text-xs text-[#737373]">
                  Configure base salaries, automatic Eswatini PAYE &amp; ENPF, and staff covers.
                </p>
              </div>
              {editingEmpId && (
                <button
                  type="button"
                  onClick={resetEmployeeForm}
                  className="text-xs font-semibold text-[#525252] hover:text-[#0A0A0A] inline-flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Cancel Edit</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  value={empName}
                  onChange={(e) => setEmpName(e.target.value)}
                  placeholder="e.g. Ayanda Dlamini"
                  required
                  className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                  National ID / Tax PIN
                </label>
                <input
                  type="text"
                  value={empIdNumber}
                  onChange={(e) => setEmpIdNumber(e.target.value)}
                  placeholder="e.g. 9204126100123"
                  className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">Role</label>
                <select
                  value={empRole}
                  onChange={(e) => setEmpRole(e.target.value as EmployeeRole)}
                  className="w-full px-3.5 py-2.5 bg-white border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:border-[#0A0A0A]"
                >
                  {EMPLOYEE_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                  Assigned Shop
                </label>
                <select
                  value={empScope}
                  onChange={(e) => setEmpScope(e.target.value as FinanceScope)}
                  className="w-full px-3.5 py-2.5 bg-white border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:border-[#0A0A0A]"
                >
                  <option value="manzini">Manzini</option>
                  <option value="mbabane">Mbabane</option>
                  <option value="shared">Shared / Both Shops</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                  Monthly Base Salary ({siteConfig.currency.symbol})
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={empSalary}
                  onChange={(e) => setEmpSalary(e.target.value)}
                  placeholder="0.00"
                  required
                  className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm font-bold tabular-nums focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                  Commission Rate (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={empCommissionRate}
                  onChange={(e) => setEmpCommissionRate(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm tabular-nums focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                />
              </div>
            </div>

            {/* Eswatini Statutory Tax & Provident Fund */}
            <div className="border border-[#E5E5E5] rounded-xl p-3.5 space-y-2.5 bg-[#FAFAFB]">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#0A0A0A]">
                <ShieldCheck className="w-4 h-4 text-[#15803D]" />
                <span>Eswatini Statutory Deductions</span>
              </div>

              <label className="flex items-center gap-2 text-xs text-[#262626] cursor-pointer">
                <input
                  type="checkbox"
                  checked={empPayeEnabled}
                  onChange={(e) => setEmpPayeEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#0A0A0A]"
                />
                <span>Auto-calculate Eswatini PAYE tax (ERS progressive scale)</span>
              </label>

              <label className="flex items-center gap-2 text-xs text-[#262626] cursor-pointer">
                <input
                  type="checkbox"
                  checked={empEnpfEnabled}
                  onChange={(e) => setEmpEnpfEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#0A0A0A]"
                />
                <span>Auto-calculate ENPF (5% employee + 5% employer up to ceiling)</span>
              </label>

              {empPayeEnabled && (
                <label className="flex items-center gap-2 text-xs text-[#525252] cursor-pointer pl-6">
                  <input
                    type="checkbox"
                    checked={empSeniorCitizen}
                    onChange={(e) => setEmpSeniorCitizen(e.target.checked)}
                    className="w-4 h-4 accent-[#0A0A0A]"
                  />
                  <span>60+ Senior Citizen extra PAYE rebate</span>
                </label>
              )}
            </div>

            {/* Employee Covers */}
            <div className="border border-[#E5E5E5] rounded-xl p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-[#0A0A0A]">
                    Staff Covers &amp; Benefits
                  </p>
                  <p className="text-[11px] text-[#737373]">
                    Funeral cover, medical aid, wellness or life policies offered.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => addCoverItem(setEmpCovers, 'Custom Cover', 0, 0)}
                  className="px-2.5 py-1.5 rounded-lg border border-[#D4D4D4] hover:border-[#0A0A0A] text-[11px] font-bold text-[#0A0A0A] inline-flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Custom</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {COMMON_ESWATINI_COVER_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.name}
                    type="button"
                    onClick={() =>
                      addCoverItem(
                        setEmpCovers,
                        tpl.name,
                        tpl.defaultEmployeeShare,
                        tpl.defaultEmployerShare
                      )
                    }
                    className="px-2 py-1 rounded-lg bg-[#F6F6F7] hover:bg-[#E5E5E5] text-[11px] font-semibold text-[#262626]"
                  >
                    + {tpl.name}
                  </button>
                ))}
              </div>

              {empCovers.length > 0 && (
                <div className="space-y-2">
                  <div className="grid grid-cols-12 gap-1.5 text-[10px] font-bold uppercase text-[#737373] px-1">
                    <span className="col-span-5">Cover Name</span>
                    <span className="col-span-3">Emp. Deduct</span>
                    <span className="col-span-3">Co. Share</span>
                    <span className="col-span-1" />
                  </div>
                  {empCovers.map((cov) => (
                    <div key={cov.id} className="grid grid-cols-12 gap-1.5 items-center">
                      <input
                        type="text"
                        value={cov.name}
                        onChange={(e) =>
                          updateCoverItem(setEmpCovers, cov.id, { name: e.target.value })
                        }
                        placeholder="Cover name"
                        className="col-span-5 px-2.5 py-1.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-lg text-xs"
                      />
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={cov.employeeShare}
                        onChange={(e) =>
                          updateCoverItem(setEmpCovers, cov.id, {
                            employeeShare: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="col-span-3 px-2 py-1.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-lg text-xs tabular-nums"
                      />
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={cov.employerShare}
                        onChange={(e) =>
                          updateCoverItem(setEmpCovers, cov.id, {
                            employerShare: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="col-span-3 px-2 py-1.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-lg text-xs tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => removeCoverItem(setEmpCovers, cov.id)}
                        aria-label="Remove cover"
                        className="col-span-1 p-1 text-[#737373] hover:text-[#DC2626]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Live Monthly Breakdown Preview */}
            {Number(empSalary) > 0 && (
              <div className="bg-[#0A0A0A] text-white rounded-xl p-3.5 space-y-1 text-xs">
                <div className="flex justify-between text-white/75">
                  <span>Estimated PAYE Tax:</span>
                  <span className="tabular-nums">-{formatPrice(empSalaryPreview.payeAmount)}</span>
                </div>
                <div className="flex justify-between text-white/75">
                  <span>ENPF (5% Emp / 5% Co.):</span>
                  <span className="tabular-nums">
                    -{formatPrice(empSalaryPreview.enpfEmployee)} / +
                    {formatPrice(empSalaryPreview.enpfEmployer)}
                  </span>
                </div>
                {empSalaryPreview.coverEmployeeTotal > 0 && (
                  <div className="flex justify-between text-white/75">
                    <span>Staff Covers (Emp. Share):</span>
                    <span className="tabular-nums">
                      -{formatPrice(empSalaryPreview.coverEmployeeTotal)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between pt-1 border-t border-white/15 font-bold">
                  <span>Estimated Monthly Net Pay:</span>
                  <span className="text-[#FACC15] tabular-nums">
                    {formatPrice(empSalaryPreview.netPay)}
                  </span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                  Payout Method
                </label>
                <select
                  value={empPayoutMethod}
                  onChange={(e) => setEmpPayoutMethod(e.target.value as EmployeePayoutMethod)}
                  className="w-full px-3.5 py-2.5 bg-white border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:border-[#0A0A0A]"
                >
                  <option value="momo">MoMo</option>
                  <option value="eft">Bank EFT</option>
                  <option value="cash">Cash</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                  Bank Name
                </label>
                <input
                  type="text"
                  list="eswatini-staff-banks"
                  maxLength={100}
                  value={empBankName}
                  onChange={(e) => setEmpBankName(e.target.value)}
                  placeholder="e.g. FNB Eswatini, Nedbank, Standard Bank"
                  className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                />
                <datalist id="eswatini-staff-banks">
                  <option value="FNB Eswatini" />
                  <option value="Standard Bank Eswatini" />
                  <option value="Nedbank Eswatini" />
                  <option value="EswatiniBank" />
                  <option value="Eswatini Building Society (SBS)" />
                  <option value="MTN MoMo" />
                </datalist>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                MoMo / Account Number
              </label>
              <input
                type="text"
                maxLength={140}
                value={empPayoutAccount}
                onChange={(e) => setEmpPayoutAccount(e.target.value)}
                placeholder={
                  empPayoutMethod === 'eft' ? 'e.g. 6280 1234 567' : 'e.g. 7600 1234'
                }
                className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={empPhone}
                  onChange={(e) => setEmpPhone(e.target.value)}
                  placeholder="+268 ..."
                  className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                  Start Date
                </label>
                <input
                  type="date"
                  value={empHiredDate}
                  onChange={(e) => setEmpHiredDate(e.target.value)}
                  className="w-full px-3 py-2.5 bg-white border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-[#0A0A0A] cursor-pointer">
              <input
                type="checkbox"
                checked={empActive}
                onChange={(e) => setEmpActive(e.target.checked)}
                className="w-4 h-4 accent-[#0A0A0A]"
              />
              <span>Active staff member (include in monthly payroll generation)</span>
            </label>

            <button
              type="submit"
              disabled={savingEmp}
              className="w-full py-3 px-4 bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-50 rounded-xl text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2"
            >
              <UserPlus className="w-4 h-4" />
              <span>
                {savingEmp
                  ? 'Saving...'
                  : editingEmpId
                    ? 'Update Employee'
                    : 'Save Employee'}
              </span>
            </button>
          </form>

          <div className="xl:col-span-7 bg-white border border-[#E5E5E5] rounded-2xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[#E5E5E5]">
              <h3 className="text-base font-bold text-[#0A0A0A]">Staff Directory</h3>
              <p className="text-xs text-[#737373]">
                {employees.filter((e) => e.active).length} active · {employees.length} total
              </p>
            </div>

            {employees.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2">
                <Users className="w-7 h-7 mx-auto text-[#737373]" />
                <p className="text-sm font-bold text-[#0A0A0A]">No Employees Added Yet</p>
                <p className="text-xs text-[#737373]">
                  Add tellers, store managers, stockers, and drivers to manage monthly payroll.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#F0F0F0]">
                {employees.map((emp) => (
                  <div
                    key={emp.id}
                    className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      emp.active ? 'hover:bg-[#FAFAFB]' : 'bg-[#FAFAFB] opacity-65'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#0A0A0A]">{emp.fullName}</span>
                        <span className="text-xs font-semibold text-[#525252]">
                          · {emp.role} · {formatShopLabel(emp.branchScope)}
                        </span>
                        {!emp.active && (
                          <span className="text-[10px] font-bold uppercase text-[#991B1B]">
                            Inactive
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#525252]">
                        Base:{' '}
                        <strong className="text-[#0A0A0A] tabular-nums">
                          {formatPrice(emp.baseSalary)}
                        </strong>
                        {emp.commissionRatePercent > 0
                          ? ` · ${emp.commissionRatePercent}% comm`
                          : ''}
                        {' · '}
                        {emp.payeEnabled !== false ? 'PAYE Auto' : 'No PAYE'}
                        {' · '}
                        {emp.enpfEnabled !== false ? 'ENPF 5%' : 'No ENPF'}
                        {emp.covers.length > 0
                          ? ` · ${emp.covers.length} ${emp.covers.length === 1 ? 'cover' : 'covers'}`
                          : ''}
                      </p>
                      <p className="text-[11px] text-[#737373]">
                        {formatPayoutMethodLabel(emp.payoutMethod)}
                        {emp.bankName ? ` · ${emp.bankName}` : ''}
                        {emp.payoutAccount ? ` (${emp.payoutAccount})` : ''}
                        {emp.phone ? ` · ${emp.phone}` : ''}
                        {emp.idNumber ? ` · ID ${emp.idNumber}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditEmployee(emp)}
                        className="px-3 py-1.5 rounded-xl border border-[#D4D4D4] hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>

                      {confirmDeleteEmpId === emp.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteEmployee(emp.id);
                              setConfirmDeleteEmpId(null);
                              onNotify('Employee Removed', `${emp.fullName} deleted.`);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#DC2626] text-white text-[11px] font-bold"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteEmpId(null)}
                            className="px-2 py-1.5 rounded-lg border border-[#D4D4D4] text-[11px]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteEmpId(emp.id)}
                          aria-label={`Delete ${emp.fullName}`}
                          className="p-2 rounded-lg text-[#737373] hover:text-[#DC2626] hover:bg-[#FEE2E2]/40"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Adjust / Create Payroll Modal */}
      {(editingRun || customPayrollOpen) && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveRunForm}
            className="bg-white border border-[#E5E5E5] rounded-2xl max-w-2xl w-full p-5 sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0A0A0A]">
                {editingRun
                  ? `Adjust Payroll · ${editingRun.employeeName}`
                  : `Add Custom Payout · ${selectedPeriod}`}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditingRun(null);
                  setCustomPayrollOpen(false);
                }}
                className="p-1.5 rounded-lg text-[#737373] hover:text-[#0A0A0A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  Employee Name
                </label>
                <input
                  type="text"
                  value={runEmployeeName}
                  onChange={(e) => setRunEmployeeName(e.target.value)}
                  required
                  className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Role</label>
                <select
                  value={runEmployeeRole}
                  onChange={(e) => setRunEmployeeRole(e.target.value as EmployeeRole)}
                  className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-sm"
                >
                  {EMPLOYEE_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  ID / Tax PIN
                </label>
                <input
                  type="text"
                  value={runEmployeeIdNumber}
                  onChange={(e) => setRunEmployeeIdNumber(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm"
                />
              </div>
            </div>

            {/* Earnings Row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  Base Salary ({siteConfig.currency.symbol})
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={runBasePay}
                  onChange={(e) => setRunBasePay(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm font-semibold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  Commission / Bonus
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={runBonus}
                  onChange={(e) => setRunBonus(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm font-semibold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  Overtime / Allowance
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={runAllowance}
                  onChange={(e) => setRunAllowance(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm font-semibold tabular-nums"
                />
              </div>
            </div>

            {/* Eswatini PAYE & ENPF Auto-Calculation */}
            <div className="border border-[#E5E5E5] rounded-xl p-3.5 space-y-3 bg-[#FAFAFB]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0A0A0A]">
                  Eswatini Statutory Tax &amp; ENPF (Gross: {formatPrice(runPreview.grossPay)})
                </span>
                <span className="text-[11px] text-[#737373] tabular-nums">
                  ENPF Wage Ceiling: {formatPrice(runPreview.enpfCeiling)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-white border border-[#E5E5E5] rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={runPayeAuto}
                        onChange={(e) => {
                          const next = e.target.checked;
                          setRunPayeAuto(next);
                          if (!next) {
                            setRunManualPaye(String(runPreview.payeAmount));
                          }
                        }}
                        className="w-4 h-4 accent-[#0A0A0A]"
                      />
                      <span>Auto Eswatini PAYE</span>
                    </label>
                    <label className="flex items-center gap-1 text-[11px] text-[#525252] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={runSeniorRebate}
                        onChange={(e) => setRunSeniorRebate(e.target.checked)}
                        className="w-3.5 h-3.5 accent-[#0A0A0A]"
                      />
                      <span>60+ Rebate</span>
                    </label>
                  </div>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={runPayeAuto}
                    value={runPayeAuto ? runPreview.payeAmount : runManualPaye}
                    onChange={(e) => setRunManualPaye(e.target.value)}
                    className="w-full px-3 py-1.5 bg-[#F6F6F7] disabled:opacity-75 border border-[#D4D4D4] rounded-lg text-sm font-bold tabular-nums"
                  />
                </div>

                <div className="bg-white border border-[#E5E5E5] rounded-xl p-3 space-y-2">
                  <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={runEnpfAuto}
                      onChange={(e) => {
                        const next = e.target.checked;
                        setRunEnpfAuto(next);
                        if (!next) {
                          setRunManualEnpfEmp(String(runPreview.enpfEmployee));
                          setRunManualEnpfEr(String(runPreview.enpfEmployer));
                        }
                      }}
                      className="w-4 h-4 accent-[#0A0A0A]"
                    />
                    <span>Auto ENPF (5% Emp / 5% Er)</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="block text-[10px] text-[#737373]">Emp. 5%</span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        disabled={runEnpfAuto}
                        value={runEnpfAuto ? runPreview.enpfEmployee : runManualEnpfEmp}
                        onChange={(e) => setRunManualEnpfEmp(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-[#F6F6F7] disabled:opacity-75 border border-[#D4D4D4] rounded-lg text-xs font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#737373]">Employer 5%</span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        disabled={runEnpfAuto}
                        value={runEnpfAuto ? runPreview.enpfEmployer : runManualEnpfEr}
                        onChange={(e) => setRunManualEnpfEr(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-[#F6F6F7] disabled:opacity-75 border border-[#D4D4D4] rounded-lg text-xs font-bold tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Staff Covers */}
            <div className="border border-[#E5E5E5] rounded-xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#0A0A0A]">
                  Staff Covers &amp; Company Benefits
                </span>
                <button
                  type="button"
                  onClick={() => addCoverItem(setRunCovers, 'Custom Cover', 0, 0)}
                  className="px-2.5 py-1 rounded-lg border border-[#D4D4D4] hover:border-[#0A0A0A] text-[11px] font-bold text-[#0A0A0A] inline-flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Cover</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {COMMON_ESWATINI_COVER_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.name}
                    type="button"
                    onClick={() =>
                      addCoverItem(
                        setRunCovers,
                        tpl.name,
                        tpl.defaultEmployeeShare,
                        tpl.defaultEmployerShare
                      )
                    }
                    className="px-2 py-1 rounded-lg bg-[#F6F6F7] hover:bg-[#E5E5E5] text-[11px] font-semibold text-[#262626]"
                  >
                    + {tpl.name}
                  </button>
                ))}
              </div>

              {runCovers.length > 0 && (
                <div className="space-y-2">
                  <div className="grid grid-cols-12 gap-1.5 text-[10px] font-bold uppercase text-[#737373] px-1">
                    <span className="col-span-5">Cover Name</span>
                    <span className="col-span-3">Emp. Deduct</span>
                    <span className="col-span-3">Co. Share</span>
                    <span className="col-span-1" />
                  </div>
                  {runCovers.map((cov) => (
                    <div key={cov.id} className="grid grid-cols-12 gap-1.5 items-center">
                      <input
                        type="text"
                        value={cov.name}
                        onChange={(e) =>
                          updateCoverItem(setRunCovers, cov.id, { name: e.target.value })
                        }
                        className="col-span-5 px-2.5 py-1.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-lg text-xs"
                      />
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={cov.employeeShare}
                        onChange={(e) =>
                          updateCoverItem(setRunCovers, cov.id, {
                            employeeShare: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="col-span-3 px-2 py-1.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-lg text-xs tabular-nums"
                      />
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={cov.employerShare}
                        onChange={(e) =>
                          updateCoverItem(setRunCovers, cov.id, {
                            employerShare: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="col-span-3 px-2 py-1.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-lg text-xs tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => removeCoverItem(setRunCovers, cov.id)}
                        className="col-span-1 p-1 text-[#737373] hover:text-[#DC2626]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  Other Deductions / Advances
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={runOtherDeductions}
                  onChange={(e) => setRunOtherDeductions(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm font-semibold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Shop</label>
                <select
                  value={runBranchScope}
                  onChange={(e) => setRunBranchScope(e.target.value as FinanceScope)}
                  className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-sm"
                >
                  <option value="manzini">Manzini</option>
                  <option value="mbabane">Mbabane</option>
                  <option value="shared">Shared</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  Payout Method
                </label>
                <select
                  value={runPayoutMethod}
                  onChange={(e) => setRunPayoutMethod(e.target.value as EmployeePayoutMethod)}
                  className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-sm"
                >
                  <option value="momo">MoMo</option>
                  <option value="eft">Bank EFT</option>
                  <option value="cash">Cash</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  Destination Account / MoMo Number
                </label>
                <input
                  type="text"
                  value={runPayoutAccount}
                  onChange={(e) => setRunPayoutAccount(e.target.value)}
                  placeholder="e.g. 7600 1234 or FNB 620..."
                  className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  Payment / POP Reference
                </label>
                <input
                  type="text"
                  value={runPaymentRef}
                  onChange={(e) => setRunPaymentRef(e.target.value)}
                  placeholder="Auto-generated when paid if blank"
                  className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Notes</label>
              <input
                type="text"
                value={runNotes}
                onChange={(e) => setRunNotes(e.target.value)}
                placeholder="Optional note about bonus, cover or advance deduction"
                className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm"
              />
            </div>

            {/* Proof of Payment (POP) Upload */}
            <div className="border border-[#E5E5E5] rounded-xl p-3.5 bg-[#FAFAFB] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="block text-xs font-bold text-[#0A0A0A]">
                    Proof of Payment (POP) Attachment
                  </span>
                  <span className="block text-[11px] text-[#737373]">
                    Upload bank EFT receipt, MoMo screenshot, or PDF (max 650 KB for PDF; photos auto-compress).
                  </span>
                </div>
                <input
                  ref={formPopInputRef}
                  type="file"
                  accept="image/*,.pdf,application/pdf"
                  className="hidden"
                  onChange={async (e) => {
                    const selected = e.target.files?.[0];
                    e.target.value = '';
                    if (!selected) return;
                    if (editingRun) {
                      await handlePopFileSelected(editingRun.id, selected);
                    } else {
                      try {
                        const prepared = await preparePopUploadFile(selected);
                        setPendingFormPop(prepared);
                        onNotify('POP Ready', `${prepared.fileName} will attach when you save.`);
                      } catch (err) {
                        onNotify(
                          'Invalid POP File',
                          err instanceof Error ? err.message : 'Could not read POP file.'
                        );
                      }
                    }
                  }}
                />
                <button
                  type="button"
                  disabled={Boolean(editingRun && uploadingPopRunId === editingRun.id)}
                  onClick={() => formPopInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-50 text-[11px] font-bold inline-flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {editingRun && uploadingPopRunId === editingRun.id
                      ? 'Uploading...'
                      : pendingFormPop ||
                          (editingRun &&
                            (payrollRuns.find((r) => r.id === editingRun.id)?.popFileName ??
                              editingRun.popFileName))
                        ? 'Replace POP'
                        : 'Upload POP'}
                  </span>
                </button>
              </div>

              {pendingFormPop ? (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-[#BBF7D0] text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[#166534] font-semibold truncate">
                    <Paperclip className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{pendingFormPop.fileName}</span>
                    <span className="text-[11px] text-[#525252] tabular-nums shrink-0">
                      ({formatFileSizeKb(pendingFormPop.sizeBytes)})
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setPendingFormPop(null)}
                    className="text-[11px] font-semibold text-[#DC2626] hover:underline shrink-0"
                  >
                    Remove
                  </button>
                </div>
              ) : editingRun ? (
                (() => {
                  const liveRun =
                    payrollRuns.find((r) => r.id === editingRun.id) ?? editingRun;
                  if (!liveRun.popFileName) return null;
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-[#BBF7D0] text-xs">
                      <span className="inline-flex items-center gap-1.5 text-[#166534] font-semibold truncate">
                        <Paperclip className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{liveRun.popFileName}</span>
                        {liveRun.popFileSize ? (
                          <span className="text-[11px] text-[#525252] tabular-nums shrink-0">
                            ({formatFileSizeKb(liveRun.popFileSize)})
                          </span>
                        ) : null}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingRun(null);
                            openDocumentModal(liveRun, 'pop');
                          }}
                          className="text-[11px] font-bold text-[#0A0A0A] hover:underline"
                        >
                          View POP
                        </button>
                        <button
                          type="button"
                          disabled={deletingPopRunId === liveRun.id}
                          onClick={() => void handleDeletePopFile(liveRun.id)}
                          className="text-[11px] font-semibold text-[#DC2626] hover:underline disabled:opacity-50"
                        >
                          {deletingPopRunId === liveRun.id ? 'Removing...' : 'Remove'}
                        </button>
                      </div>
                    </div>
                  );
                })()
              ) : null}
            </div>

            {/* Live Summary */}
            <div className="bg-[#0A0A0A] text-white rounded-xl p-4 space-y-1.5 text-xs">
              <div className="flex justify-between text-white/75">
                <span>
                  Total Deductions (PAYE {formatPrice(runPreview.payeAmount)} + ENPF{' '}
                  {formatPrice(runPreview.enpfEmployee)} + Covers{' '}
                  {formatPrice(runPreview.coverEmployeeTotal)} + Other{' '}
                  {formatPrice(runPreview.otherDeductions)})
                </span>
                <span className="tabular-nums font-semibold">
                  -{formatPrice(runPreview.totalDeductions)}
                </span>
              </div>
              <div className="flex justify-between text-white/75">
                <span>Employer Contributions (ENPF Er + Covers Er)</span>
                <span className="tabular-nums">{formatPrice(runPreview.employerContributions)}</span>
              </div>
              <div className="flex items-center justify-between pt-1.5 border-t border-white/15">
                <span className="font-bold uppercase tracking-wider text-white/90">
                  Calculated Net Pay
                </span>
                <span className="text-xl font-bold text-[#FACC15] tabular-nums">
                  {formatPrice(runPreview.netPay)}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingRun(null);
                  setCustomPayrollOpen(false);
                }}
                className="px-4 py-2 rounded-xl border border-[#D4D4D4] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingRun}
                className="px-5 py-2.5 rounded-xl bg-[#0A0A0A] text-white text-xs font-bold uppercase tracking-wider"
              >
                {savingRun ? 'Saving...' : 'Save Payroll'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Payslip & Proof of Payment Print / Preview Modal */}
      {docModal && activeDocRun && (
        <>
          <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-3 sm:p-6 print:hidden">
            <div className="bg-white border border-[#E5E5E5] rounded-2xl max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden">
              {/* Top Action Toolbar */}
              <div className="p-4 border-b border-[#E5E5E5] flex flex-wrap items-center justify-between gap-3 bg-[#FAFAFB]">
                <div className="inline-flex rounded-xl border border-[#D4D4D4] bg-white p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCopiedDoc(false);
                      setDocModal((prev) => (prev ? { ...prev, docType: 'payslip' } : null));
                    }}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${
                      docModal.docType === 'payslip'
                        ? 'bg-[#0A0A0A] text-white'
                        : 'text-[#525252] hover:text-[#0A0A0A]'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Payslip</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCopiedDoc(false);
                      setDocModal((prev) => (prev ? { ...prev, docType: 'pop' } : null));
                    }}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${
                      docModal.docType === 'pop'
                        ? 'bg-[#0A0A0A] text-white'
                        : 'text-[#525252] hover:text-[#0A0A0A]'
                    }`}
                  >
                    <FileCheck2 className="w-3.5 h-3.5" />
                    <span>Proof of Payment (POP)</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard
                        ?.writeText(buildDocumentText(activeDocRun, docModal.docType))
                        .catch(() => {});
                      setCopiedDoc(true);
                      onNotify(
                        docModal.docType === 'pop' ? 'POP Copied' : 'Payslip Copied',
                        'Ready to paste into WhatsApp or email.'
                      );
                    }}
                    className="px-3.5 py-2 rounded-xl border border-[#D4D4D4] bg-white hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5"
                  >
                    {copiedDoc ? (
                      <Check className="w-3.5 h-3.5 text-[#15803D]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedDoc ? 'Copied' : 'Copy Text'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-4 py-2 rounded-xl bg-[#0A0A0A] hover:bg-[#262626] text-white text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>
                      {docModal.docType === 'pop' ? 'Print POP' : 'Print Payslip'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDocModal(null)}
                    aria-label="Close document preview"
                    className="p-2 rounded-xl border border-[#D4D4D4] bg-white text-[#525252] hover:text-[#0A0A0A]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Optional POP Reference + Upload Bar */}
              {docModal.docType === 'pop' && (
                <div className="px-4 py-2.5 bg-white border-b border-[#E5E5E5] flex flex-wrap items-center justify-between gap-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[#525252] font-medium">POP Ref:</span>
                    <input
                      type="text"
                      value={popRefOverride}
                      onChange={(e) => setPopRefOverride(e.target.value)}
                      placeholder="e.g. MOMO-884120"
                      className="px-3 py-1.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-lg text-xs font-semibold tabular-nums"
                    />
                    <button
                      type="button"
                      disabled={savingPopRef || !popRefOverride.trim()}
                      onClick={handleUpdatePopRef}
                      className="px-3 py-1.5 rounded-lg bg-[#0A0A0A] text-white text-[11px] font-bold disabled:opacity-50"
                    >
                      {savingPopRef ? 'Saving...' : 'Save Ref'}
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      ref={modalPopInputRef}
                      type="file"
                      accept="image/*,.pdf,application/pdf"
                      className="hidden"
                      onChange={(e) => {
                        const selected = e.target.files?.[0];
                        e.target.value = '';
                        if (selected) {
                          void handlePopFileSelected(activeDocRun.id, selected);
                        }
                      }}
                    />
                    <button
                      type="button"
                      disabled={uploadingPopRunId === activeDocRun.id}
                      onClick={() => modalPopInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg border border-[#0A0A0A] bg-[#FEFCE8] hover:bg-[#FEF08A] text-[#0A0A0A] text-[11px] font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {uploadingPopRunId === activeDocRun.id
                          ? 'Uploading...'
                          : activeDocRun.popFileName
                            ? 'Replace Uploaded POP'
                            : 'Upload POP (Image / PDF)'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* Scrollable Sheet Preview */}
              <div className="p-4 sm:p-6 overflow-y-auto bg-[#F6F6F7] space-y-4">
                {docModal.docType === 'pop' && (activeDocRun.popFileName || loadingPopFile) && (
                  <div className="bg-white border border-[#D4D4D4] rounded-xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0F0F0] pb-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-7 h-7 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] inline-flex items-center justify-center shrink-0">
                          <Paperclip className="w-3.5 h-3.5" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#0A0A0A] truncate">
                            Uploaded Proof of Payment: {activeDocRun.popFileName}
                          </p>
                          <p className="text-[11px] text-[#737373] tabular-nums">
                            {activeDocRun.popFileType === 'application/pdf' ? 'PDF Document' : 'Image Receipt'}
                            {activeDocRun.popFileSize ? ` · ${formatFileSizeKb(activeDocRun.popFileSize)}` : ''}
                            {activeDocRun.popUploadedAtMs
                              ? ` · Uploaded ${new Date(activeDocRun.popUploadedAtMs).toLocaleDateString('en-ZA')}`
                              : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {loadedPopFile?.dataUrl && (
                          <a
                            href={loadedPopFile.dataUrl}
                            download={loadedPopFile.fileName}
                            className="px-3 py-1.5 rounded-lg border border-[#D4D4D4] hover:border-[#0A0A0A] bg-white text-[11px] font-bold text-[#0A0A0A] inline-flex items-center gap-1"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download</span>
                          </a>
                        )}
                        <button
                          type="button"
                          disabled={deletingPopRunId === activeDocRun.id}
                          onClick={() => void handleDeletePopFile(activeDocRun.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-[#FECACA] text-[#DC2626] hover:bg-[#FEF2F2] text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{deletingPopRunId === activeDocRun.id ? 'Removing...' : 'Remove'}</span>
                        </button>
                      </div>
                    </div>

                    {loadingPopFile ? (
                      <div className="py-8 text-center text-xs text-[#737373]">
                        Loading uploaded POP...
                      </div>
                    ) : loadedPopFile?.dataUrl ? (
                      loadedPopFile.mimeType === 'application/pdf' ? (
                        <div className="space-y-2">
                          <iframe
                            src={loadedPopFile.dataUrl}
                            title={`Uploaded POP ${loadedPopFile.fileName}`}
                            className="w-full h-[420px] rounded-lg border border-[#E5E5E5] bg-[#FAFAFB]"
                          />
                        </div>
                      ) : (
                        <div className="flex justify-center bg-[#FAFAFB] border border-[#E5E5E5] rounded-lg p-2">
                          <img
                            src={loadedPopFile.dataUrl}
                            alt={`Uploaded POP for ${activeDocRun.employeeName}`}
                            className="max-h-[460px] w-auto object-contain rounded"
                          />
                        </div>
                      )
                    ) : (
                      <p className="text-xs text-[#737373]">
                        POP attachment preview unavailable. Upload a new file to replace it.
                      </p>
                    )}
                  </div>
                )}

                {docModal.docType === 'payslip'
                  ? renderPayslipPaper(activeDocRun)
                  : renderPopPaper(activeDocRun)}
              </div>
            </div>
          </div>

          {typeof document !== 'undefined' &&
            createPortal(
              <div id="payroll-print-portal" className="hidden print:block space-y-6">
                {docModal.docType === 'payslip'
                  ? renderPayslipPaper(activeDocRun)
                  : (
                      <>
                        {renderPopPaper(activeDocRun)}
                        {loadedPopFile?.dataUrl && loadedPopFile.mimeType !== 'application/pdf' && (
                          <div className="pt-4 border-t border-[#E5E5E5] break-inside-avoid">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-[#525252] mb-2">
                              Attached Bank / MoMo Receipt ({loadedPopFile.fileName})
                            </p>
                            <img
                              src={loadedPopFile.dataUrl}
                              alt={`Uploaded POP for ${activeDocRun.employeeName}`}
                              className="max-h-[600px] w-auto object-contain border border-[#D4D4D4] rounded"
                            />
                          </div>
                        )}
                      </>
                    )}
              </div>,
              document.body
            )}
        </>
      )}
    </div>
  );
};
