import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  CalendarClock,
  CalendarDays,
  Check,
  CheckCircle2,
  Database,
  Download,
  Edit3,
  ExternalLink,
  FileImage,
  FileText,
  Filter,
  Loader2,
  Lock,
  Paperclip,
  PauseCircle,
  PlayCircle,
  Plus,
  Receipt,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { formatPrice, siteConfig } from '../config/siteConfig';
import { useStore } from '../context/StoreContext';
import {
  BusinessExpense,
  ExpenseBranchScope,
  ExpenseCategory,
  ExpensePopFile,
  FinancePaymentMethod,
  StatutoryExpenseTemplate,
} from '../types/fragrance';
import { formatExpenseBranchLabel } from '../utils/arabianExpensesImport';
import {
  PreparedPopUpload,
  formatFileSizeKb,
  preparePopUploadFile,
} from '../utils/popAttachment';
import { AdminPaginationBar, paginateItems } from './AdminPaginationBar';
import { ArabianExpensesImportModal } from './ArabianExpensesImportModal';
import {
  DonutSlice,
  InteractiveDonutChart,
  MonthlyExpenseBarChart,
  MonthlyExpenseChartDatum,
} from './ReportCharts';

interface AdminExpensesPanelProps {
  onNotify: (title: string, subtitle: string) => void;
}

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Rent & Utilities',
  'Stock Restock',
  'Salaries & Payroll',
  'Marketing & Influencers',
  'Delivery & Fuel',
  'Packaging & Bottles',
  'Bank Fees & Tax',
  'Equipment & Repairs',
  'Other',
];

const EXPENSE_CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  'Rent & Utilities': '#0A0A0A',
  'Salaries & Payroll': '#D97706',
  'Stock Restock': '#2563EB',
  'Marketing & Influencers': '#7C3AED',
  'Delivery & Fuel': '#059669',
  'Packaging & Bottles': '#DB2777',
  'Bank Fees & Tax': '#DC2626',
  'Equipment & Repairs': '#0891B2',
  Other: '#737373',
};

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

const FULL_MONTHS = [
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

interface StatutoryPreset {
  label: string;
  title: string;
  category: ExpenseCategory;
  branchScope: ExpenseBranchScope;
  paymentMethod: FinancePaymentMethod;
  vendor: string;
  dayOfMonth: number;
  useStaffPayrollSum?: boolean;
}

const STATUTORY_PRESETS: StatutoryPreset[] = [
  {
    label: 'Manzini Rent',
    title: 'Manzini Shop Rent',
    category: 'Rent & Utilities',
    branchScope: 'manzini',
    paymentMethod: 'eft',
    vendor: 'Landlord / Mall',
    dayOfMonth: 1,
  },
  {
    label: 'Mbabane Rent',
    title: 'Mbabane Shop Rent',
    category: 'Rent & Utilities',
    branchScope: 'mbabane',
    paymentMethod: 'eft',
    vendor: 'Landlord / Mall',
    dayOfMonth: 1,
  },
  {
    label: 'Staff Salaries',
    title: 'Monthly Staff Salaries',
    category: 'Salaries & Payroll',
    branchScope: 'shared',
    paymentMethod: 'eft',
    vendor: 'Staff Payroll',
    dayOfMonth: 25,
    useStaffPayrollSum: true,
  },
  {
    label: 'ENPF',
    title: 'ENPF Statutory Contribution',
    category: 'Bank Fees & Tax',
    branchScope: 'shared',
    paymentMethod: 'eft',
    vendor: 'ENPF Eswatini',
    dayOfMonth: 7,
  },
  {
    label: 'ERS PAYE',
    title: 'ERS PAYE Tax Remittance',
    category: 'Bank Fees & Tax',
    branchScope: 'shared',
    paymentMethod: 'eft',
    vendor: 'Eswatini Revenue Service',
    dayOfMonth: 7,
  },
  {
    label: 'Electricity & Water',
    title: 'Electricity & Water',
    category: 'Rent & Utilities',
    branchScope: 'shared',
    paymentMethod: 'eft',
    vendor: 'EEC / EWSC',
    dayOfMonth: 5,
  },
  {
    label: 'Wi-Fi / Internet',
    title: 'Shop Wi-Fi & Internet',
    category: 'Rent & Utilities',
    branchScope: 'shared',
    paymentMethod: 'eft',
    vendor: 'Internet Provider',
    dayOfMonth: 1,
  },
];

function getTodayDateString(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function getCurrentMonthYm(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(periodYm: string): string {
  const [y, m] = periodYm.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return periodYm;
  return new Date(y, m - 1, 1).toLocaleDateString('en-ZA', {
    month: 'long',
    year: 'numeric',
  });
}

function formatDayOrdinal(day: number): string {
  const d = Math.min(28, Math.max(1, Math.floor(day || 1)));
  if (d >= 11 && d <= 13) return `${d}th`;
  const rem = d % 10;
  if (rem === 1) return `${d}st`;
  if (rem === 2) return `${d}nd`;
  if (rem === 3) return `${d}rd`;
  return `${d}th`;
}

export const AdminExpensesPanel: React.FC<AdminExpensesPanelProps> = ({ onNotify }) => {
  const {
    businessExpenses,
    statutoryExpenses,
    employees,
    yearClosures,
    operationsLoading,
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
  } = useStore();

  // Record Expense Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Rent & Utilities');
  const [amountInput, setAmountInput] = useState('');
  const [branchScope, setBranchScope] = useState<ExpenseBranchScope>('manzini');
  const [paymentMethod, setPaymentMethod] = useState<FinancePaymentMethod>('cash');
  const [vendor, setVendor] = useState('');
  const [reference, setReference] = useState('');
  const [expenseDate, setExpenseDate] = useState(getTodayDateString());
  const [notes, setNotes] = useState('');
  const [pendingPop, setPendingPop] = useState<PreparedPopUpload | null>(null);
  const [preparingPop, setPreparingPop] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const formPopInputRef = useRef<HTMLInputElement | null>(null);

  // Quick-attach POP for existing ledger rows
  const quickPopInputRef = useRef<HTMLInputElement | null>(null);
  const [quickPopTargetExpense, setQuickPopTargetExpense] = useState<BusinessExpense | null>(null);
  const [uploadingQuickPopId, setUploadingQuickPopId] = useState<string | null>(null);

  // Import & Receipt/POP Preview Modal State
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [viewingPopExpense, setViewingPopExpense] = useState<BusinessExpense | null>(null);
  const [loadedPopFile, setLoadedPopFile] = useState<ExpensePopFile | null>(null);
  const [loadingPopFile, setLoadingPopFile] = useState(false);
  const [deletingPop, setDeletingPop] = useState(false);

  // Statutory Monthly Expenses State
  const [statutoryMonth, setStatutoryMonth] = useState<string>(getCurrentMonthYm);
  const [statutoryEditorOpen, setStatutoryEditorOpen] = useState(false);
  const [editingStatutoryId, setEditingStatutoryId] = useState<string | null>(null);
  const [statTitle, setStatTitle] = useState('');
  const [statCategory, setStatCategory] = useState<ExpenseCategory>('Rent & Utilities');
  const [statAmount, setStatAmount] = useState('');
  const [statBranch, setStatBranch] = useState<ExpenseBranchScope>('manzini');
  const [statMethod, setStatMethod] = useState<FinancePaymentMethod>('eft');
  const [statVendor, setStatVendor] = useState('');
  const [statDayOfMonth, setStatDayOfMonth] = useState('1');
  const [statAutoAdd, setStatAutoAdd] = useState(true);
  const [statActive, setStatActive] = useState(true);
  const [statNotes, setStatNotes] = useState('');
  const [savingStatutory, setSavingStatutory] = useState(false);
  const [postingStatutory, setPostingStatutory] = useState(false);
  const [confirmDeleteStatutoryId, setConfirmDeleteStatutoryId] = useState<string | null>(null);
  const [autoPostedBanner, setAutoPostedBanner] = useState<string | null>(null);
  const autoPostAttemptedKeyRef = useRef<string>('');

  // Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<'all' | ExpenseCategory>('all');
  const [filterScope, setFilterScope] = useState<'all' | ExpenseBranchScope>('all');
  const [filterMonth, setFilterMonth] = useState('');
  const [expensesPage, setExpensesPage] = useState(1);
  const [expensesPageSize, setExpensesPageSize] = useState(25);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Year-End Confirmation State
  const currentYearNum = new Date().getFullYear();
  const [reviewYear, setReviewYear] = useState<number>(currentYearNum);
  const [closureNote, setClosureNote] = useState('');
  const [confirmingClosure, setConfirmingClosure] = useState(false);

  // Charts & Monthly Summaries State
  const currentMonthYm = useMemo(() => getCurrentMonthYm(), []);
  const todayDayOfMonth = useMemo(() => new Date().getDate(), []);
  const [analyticsYear, setAnalyticsYear] = useState<number>(currentYearNum);
  const [selectedChartMonthYm, setSelectedChartMonthYm] = useState<string>(currentMonthYm);
  const [donutScope, setDonutScope] = useState<'year' | 'month'>('year');
  const [breakdownDonutMode, setBreakdownDonutMode] = useState<'shop' | 'method'>('shop');
  const [showAllMonths, setShowAllMonths] = useState<boolean>(false);
  const ledgerSectionRef = useRef<HTMLDivElement | null>(null);

  const activeStaffBasePayrollTotal = useMemo(
    () =>
      Math.round(
        employees
          .filter((e) => e.active && e.baseSalary > 0)
          .reduce((sum, e) => sum + e.baseSalary, 0) * 100
      ) / 100,
    [employees]
  );

  // Track which statutory templates are already posted for the chosen month
  const postedStatutoryByTemplateId = useMemo(() => {
    const map = new Map<string, BusinessExpense>();
    for (const exp of businessExpenses) {
      if (exp.statutoryTemplateId && exp.statutoryPeriod === statutoryMonth) {
        map.set(exp.statutoryTemplateId, exp);
      }
    }
    return map;
  }, [businessExpenses, statutoryMonth]);

  // Also check current month for automatic due-date posting
  const dueAutoStatutoryCount = useMemo(() => {
    const postedThisMonth = new Set<string>();
    for (const exp of businessExpenses) {
      if (exp.statutoryTemplateId && exp.statutoryPeriod === currentMonthYm) {
        postedThisMonth.add(exp.statutoryTemplateId);
      }
    }
    return statutoryExpenses.filter(
      (tpl) =>
        tpl.active &&
        tpl.autoAdd &&
        tpl.amount > 0 &&
        tpl.dayOfMonth <= todayDayOfMonth &&
        !postedThisMonth.has(tpl.id)
    ).length;
  }, [businessExpenses, currentMonthYm, statutoryExpenses, todayDayOfMonth]);

  // Automatically post any active auto-add statutory expenses that are due this month
  useEffect(() => {
    if (operationsLoading || dueAutoStatutoryCount === 0) return;
    const runKey = `${currentMonthYm}:${statutoryExpenses.length}:${dueAutoStatutoryCount}`;
    if (autoPostAttemptedKeyRef.current === runKey) return;
    autoPostAttemptedKeyRef.current = runKey;

    let cancelled = false;
    void postStatutoryExpensesForMonth({ periodYm: currentMonthYm, onlyDue: true })
      .then((res) => {
        if (cancelled || res.postedCount === 0) return;
        const summary = `Auto-added ${res.postedCount} due statutory expense${res.postedCount === 1 ? '' : 's'} for ${formatMonthLabel(currentMonthYm)}: ${res.postedTitles.join(', ')}.`;
        setAutoPostedBanner(summary);
        onNotify('Statutory Expenses Auto-Added', summary);
      })
      .catch(() => {
        // Non-fatal if year is locked or network interrupted
      });

    return () => {
      cancelled = true;
    };
  }, [
    currentMonthYm,
    dueAutoStatutoryCount,
    onNotify,
    operationsLoading,
    postStatutoryExpensesForMonth,
    statutoryExpenses.length,
  ]);

  // Load uploaded POP file from subcollection when viewing an expense POP
  useEffect(() => {
    if (!viewingPopExpense) {
      setLoadedPopFile(null);
      setLoadingPopFile(false);
      return;
    }
    if (!viewingPopExpense.popFileName) {
      setLoadedPopFile(null);
      setLoadingPopFile(false);
      return;
    }

    let cancelled = false;
    setLoadingPopFile(true);
    void getExpensePopFile(viewingPopExpense.id)
      .then((file) => {
        if (!cancelled) setLoadedPopFile(file);
      })
      .catch((err) => {
        if (!cancelled) {
          onNotify(
            'Could Not Load Receipt',
            err instanceof Error ? err.message : 'Unable to load the uploaded receipt.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPopFile(false);
      });

    return () => {
      cancelled = true;
    };
  }, [getExpensePopFile, onNotify, viewingPopExpense]);

  const editingExpense = useMemo(
    () => (editingId ? businessExpenses.find((e) => e.id === editingId) ?? null : null),
    [businessExpenses, editingId]
  );

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setCategory('Rent & Utilities');
    setAmountInput('');
    setBranchScope('manzini');
    setPaymentMethod('cash');
    setVendor('');
    setReference('');
    setExpenseDate(getTodayDateString());
    setNotes('');
    setPendingPop(null);
    if (formPopInputRef.current) formPopInputRef.current.value = '';
  };

  const startEdit = (exp: BusinessExpense) => {
    setEditingId(exp.id);
    setTitle(exp.title);
    setCategory(exp.category);
    setAmountInput(String(exp.amount));
    setBranchScope(exp.branchScope);
    setPaymentMethod(exp.paymentMethod);
    setVendor(exp.vendor);
    setReference(exp.reference);
    setExpenseDate(exp.expenseDate);
    setNotes(exp.notes);
    setPendingPop(null);
    if (formPopInputRef.current) formPopInputRef.current.value = '';
  };

  const resetStatutoryForm = () => {
    setEditingStatutoryId(null);
    setStatTitle('');
    setStatCategory('Rent & Utilities');
    setStatAmount('');
    setStatBranch('manzini');
    setStatMethod('eft');
    setStatVendor('');
    setStatDayOfMonth('1');
    setStatAutoAdd(true);
    setStatActive(true);
    setStatNotes('');
  };

  const startEditStatutory = (tpl: StatutoryExpenseTemplate) => {
    setEditingStatutoryId(tpl.id);
    setStatTitle(tpl.title);
    setStatCategory(tpl.category);
    setStatAmount(String(tpl.amount));
    setStatBranch(tpl.branchScope);
    setStatMethod(tpl.paymentMethod);
    setStatVendor(tpl.vendor);
    setStatDayOfMonth(String(tpl.dayOfMonth));
    setStatAutoAdd(tpl.autoAdd);
    setStatActive(tpl.active);
    setStatNotes(tpl.notes);
    setStatutoryEditorOpen(true);
  };

  const applyStatutoryPreset = (preset: StatutoryPreset) => {
    setEditingStatutoryId(null);
    setStatTitle(preset.title);
    setStatCategory(preset.category);
    setStatBranch(preset.branchScope);
    setStatMethod(preset.paymentMethod);
    setStatVendor(preset.vendor);
    setStatDayOfMonth(String(preset.dayOfMonth));
    setStatAutoAdd(true);
    setStatActive(true);
    if (preset.useStaffPayrollSum && activeStaffBasePayrollTotal > 0) {
      setStatAmount(String(activeStaffBasePayrollTotal));
      setStatNotes('Synced from active staff base salaries');
    } else {
      setStatAmount('');
      setStatNotes('');
    }
    setStatutoryEditorOpen(true);
  };

  const handleFormPopFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPreparingPop(true);
    try {
      const prepared = await preparePopUploadFile(file);
      setPendingPop(prepared);
    } catch (err) {
      onNotify(
        'Receipt File Not Supported',
        err instanceof Error ? err.message : 'Please select a JPG, PNG, WebP image or PDF under 650 KB.'
      );
      if (formPopInputRef.current) formPopInputRef.current.value = '';
    } finally {
      setPreparingPop(false);
    }
  };

  const handleQuickPopFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const target = quickPopTargetExpense;
    e.target.value = '';
    setQuickPopTargetExpense(null);
    if (!file || !target) return;

    setUploadingQuickPopId(target.id);
    try {
      const prepared = await preparePopUploadFile(file);
      await uploadExpensePop(target.id, prepared);
      onNotify('Receipt / POP Attached', `${prepared.fileName} attached to "${target.title}".`);
      if (viewingPopExpense && viewingPopExpense.id === target.id) {
        setViewingPopExpense({
          ...viewingPopExpense,
          popFileName: prepared.fileName,
          popFileType: prepared.mimeType,
          popFileSize: prepared.sizeBytes,
          popUploadedAtMs: Date.now(),
        });
        setLoadedPopFile({
          expenseId: target.id,
          fileName: prepared.fileName,
          mimeType: prepared.mimeType,
          sizeBytes: prepared.sizeBytes,
          dataUrl: prepared.dataUrl,
          actorEmail: '',
          uploadedAtMs: Date.now(),
        });
      }
    } catch (err) {
      onNotify(
        'Upload Failed',
        err instanceof Error ? err.message : 'Could not attach receipt / POP.'
      );
    } finally {
      setUploadingQuickPopId(null);
    }
  };

  const handleDeleteUploadedPop = async (exp: BusinessExpense) => {
    setDeletingPop(true);
    try {
      await deleteExpensePop(exp.id);
      setLoadedPopFile(null);
      if (!exp.popUrl) {
        setViewingPopExpense(null);
      } else {
        setViewingPopExpense({
          ...exp,
          popFileName: undefined,
          popFileType: undefined,
          popFileSize: undefined,
          popUploadedAtMs: undefined,
        });
      }
      onNotify('Receipt Removed', `Removed attached file from "${exp.title}".`);
    } catch (err) {
      onNotify(
        'Remove Failed',
        err instanceof Error ? err.message : 'Unable to remove receipt attachment.'
      );
    } finally {
      setDeletingPop(false);
    }
  };

  const handleSaveStatutory = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(statAmount) || 0;
    if (!statTitle.trim()) {
      onNotify('Name Required', 'Enter a name for this monthly statutory expense (e.g. Shop Rent).');
      return;
    }
    if (amount <= 0) {
      onNotify('Amount Required', 'Enter a monthly amount greater than zero.');
      return;
    }
    const day = Math.min(28, Math.max(1, Math.floor(Number(statDayOfMonth) || 1)));

    setSavingStatutory(true);
    try {
      const savedTplId = await saveStatutoryExpense(
        {
          title: statTitle.trim(),
          category: statCategory,
          amount,
          branchScope: statBranch,
          paymentMethod: statMethod,
          vendor: statVendor.trim(),
          dayOfMonth: day,
          active: statActive,
          autoAdd: statAutoAdd,
          notes: statNotes.trim(),
        },
        editingStatutoryId ?? undefined
      );
      onNotify(
        editingStatutoryId ? 'Statutory Expense Updated' : 'Statutory Expense Added',
        `${statTitle.trim()} (${formatPrice(amount)}/mo on the ${formatDayOrdinal(day)}) saved.`
      );
      resetStatutoryForm();
      setStatutoryEditorOpen(false);
      // Allow auto-post effect to evaluate the newly added/updated template if due this month
      if (savedTplId) {
        autoPostAttemptedKeyRef.current = '';
      }
    } catch (err) {
      onNotify(
        'Save Failed',
        err instanceof Error ? err.message : 'Could not save statutory expense template.'
      );
    } finally {
      setSavingStatutory(false);
    }
  };

  const handlePostStatutory = async (templateIds?: string[]) => {
    setPostingStatutory(true);
    try {
      const res = await postStatutoryExpensesForMonth({
        periodYm: statutoryMonth,
        templateIds,
        onlyDue: false,
      });
      if (res.postedCount === 0) {
        onNotify(
          'Already Posted',
          `All selected statutory expenses are already recorded for ${formatMonthLabel(statutoryMonth)}.`
        );
      } else {
        onNotify(
          'Statutory Expenses Posted',
          `Added ${res.postedCount} expense${res.postedCount === 1 ? '' : 's'} for ${formatMonthLabel(statutoryMonth)}.`
        );
      }
    } catch (err) {
      onNotify(
        'Posting Failed',
        err instanceof Error ? err.message : 'Could not post statutory expenses.'
      );
    } finally {
      setPostingStatutory(false);
    }
  };

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return businessExpenses.filter((exp) => {
      if (filterCategory !== 'all' && exp.category !== filterCategory) return false;
      if (filterScope !== 'all' && exp.branchScope !== filterScope) return false;
      if (filterMonth && !exp.expenseDate.startsWith(filterMonth)) return false;
      if (!q) return true;
      return (
        exp.title.toLowerCase().includes(q) ||
        exp.vendor.toLowerCase().includes(q) ||
        exp.category.toLowerCase().includes(q) ||
        exp.reference.toLowerCase().includes(q) ||
        exp.notes.toLowerCase().includes(q)
      );
    });
  }, [businessExpenses, filterCategory, filterScope, filterMonth, searchQuery]);

  useEffect(() => {
    setExpensesPage(1);
  }, [filterCategory, filterScope, filterMonth, searchQuery]);

  const {
    pageItems: paginatedExpenses,
    safePage: safeExpensesPage,
  } = useMemo(
    () => paginateItems(filteredExpenses, expensesPage, expensesPageSize),
    [filteredExpenses, expensesPage, expensesPageSize]
  );

  const stats = useMemo(() => {
    let totalAll = 0;
    let totalThisMonth = 0;
    const categoryTotals = new Map<ExpenseCategory, number>();

    for (const exp of businessExpenses) {
      totalAll += exp.amount;
      if (exp.expenseDate.startsWith(currentMonthYm)) {
        totalThisMonth += exp.amount;
      }
      categoryTotals.set(exp.category, (categoryTotals.get(exp.category) ?? 0) + exp.amount);
    }

    const sortedCategories = Array.from(categoryTotals.entries()).sort((a, b) => b[1] - a[1]);
    const topCategory = sortedCategories[0];
    const filteredTotal = filteredExpenses.reduce((acc, e) => acc + e.amount, 0);

    return {
      totalAll,
      totalThisMonth,
      topCategoryName: topCategory?.[0] ?? 'None yet',
      topCategoryAmount: topCategory?.[1] ?? 0,
      sortedCategories,
      filteredTotal,
    };
  }, [businessExpenses, filteredExpenses, currentMonthYm]);

  const statutorySummary = useMemo(() => {
    const activeList = statutoryExpenses.filter((t) => t.active);
    const totalMonthly = activeList.reduce((sum, t) => sum + t.amount, 0);
    const postedCount = activeList.filter((t) => postedStatutoryByTemplateId.has(t.id)).length;
    const unpostedCount = activeList.length - postedCount;
    return {
      activeCount: activeList.length,
      totalMonthly,
      postedCount,
      unpostedCount,
    };
  }, [postedStatutoryByTemplateId, statutoryExpenses]);

  const availableYears = useMemo(() => {
    const yrs = new Set<number>([currentYearNum, currentYearNum - 1]);
    for (const exp of businessExpenses) {
      const y = Number((exp.expenseDate || '').slice(0, 4));
      if (Number.isFinite(y) && y >= 2020 && y <= 2050) yrs.add(y);
    }
    for (const cl of yearClosures) {
      yrs.add(cl.year);
    }
    return Array.from(yrs).sort((a, b) => b - a);
  }, [businessExpenses, yearClosures, currentYearNum]);

  const handleChangeAnalyticsYear = (nextYear: number) => {
    setAnalyticsYear(nextYear);
    const curMm = selectedChartMonthYm.slice(5, 7) || currentMonthYm.slice(5, 7) || '01';
    setSelectedChartMonthYm(`${nextYear}-${curMm}`);
  };

  interface MonthlyExpenseSummaryRow extends MonthlyExpenseChartDatum {
    mhlaleniAmount: number;
    popCount: number;
    momChangePct: number | null;
  }

  const monthlyAnalytics = useMemo(() => {
    const yearPrefix = `${analyticsYear}-`;
    const yearExpenses = businessExpenses.filter((exp) =>
      (exp.expenseDate || '').startsWith(yearPrefix)
    );

    const rows: MonthlyExpenseSummaryRow[] = Array.from({ length: 12 }, (_, idx) => {
      const mm = String(idx + 1).padStart(2, '0');
      const ym = `${analyticsYear}-${mm}`;
      const list = yearExpenses.filter((e) => e.expenseDate.startsWith(ym));

      let totalAmount = 0;
      let statutoryAmount = 0;
      let variableAmount = 0;
      let manziniAmount = 0;
      let mbabaneAmount = 0;
      let sharedAmount = 0;
      let mhlaleniAmount = 0;
      let popCount = 0;
      const catTotals = new Map<ExpenseCategory, number>();

      for (const exp of list) {
        totalAmount += exp.amount;
        if (exp.statutoryTemplateId) {
          statutoryAmount += exp.amount;
        } else {
          variableAmount += exp.amount;
        }
        if (exp.branchScope === 'manzini') {
          manziniAmount += exp.amount;
        } else if (exp.branchScope === 'mbabane') {
          mbabaneAmount += exp.amount;
        } else if (exp.branchScope === 'mhlaleni') {
          mhlaleniAmount += exp.amount;
          sharedAmount += exp.amount;
        } else {
          sharedAmount += exp.amount;
        }
        if (exp.popFileName || exp.popUrl) {
          popCount += 1;
        }
        catTotals.set(exp.category, (catTotals.get(exp.category) ?? 0) + exp.amount);
      }

      const topCat = Array.from(catTotals.entries()).sort((a, b) => b[1] - a[1])[0];

      return {
        ym,
        shortMonth: SHORT_MONTHS[idx],
        monthName: FULL_MONTHS[idx],
        totalAmount,
        statutoryAmount,
        variableAmount,
        manziniAmount,
        mbabaneAmount,
        sharedAmount,
        mhlaleniAmount,
        entryCount: list.length,
        popCount,
        topCategoryName: topCat?.[0] ?? 'None',
        topCategoryAmount: topCat?.[1] ?? 0,
        momChangePct: null,
      };
    });

    for (let i = 1; i < rows.length; i += 1) {
      const prev = rows[i - 1].totalAmount;
      const curr = rows[i].totalAmount;
      if (prev > 0 && curr > 0) {
        rows[i].momChangePct = ((curr - prev) / prev) * 100;
      }
    }

    const activeMonths = rows.filter((r) => r.entryCount > 0);
    const annualTotal = rows.reduce((sum, r) => sum + r.totalAmount, 0);
    const annualStatutory = rows.reduce((sum, r) => sum + r.statutoryAmount, 0);
    const annualVariable = rows.reduce((sum, r) => sum + r.variableAmount, 0);
    const annualEntries = rows.reduce((sum, r) => sum + r.entryCount, 0);
    const annualPopCount = rows.reduce((sum, r) => sum + r.popCount, 0);
    const monthlyAvg = activeMonths.length > 0 ? annualTotal / activeMonths.length : 0;
    const highestMonth =
      activeMonths.length > 0
        ? activeMonths.reduce((best, cur) => (cur.totalAmount > best.totalAmount ? cur : best))
        : null;

    const scopedExpenses =
      donutScope === 'month'
        ? yearExpenses.filter((e) => e.expenseDate.startsWith(selectedChartMonthYm))
        : yearExpenses;

    const catMap = new Map<ExpenseCategory, number>();
    const shopMap = new Map<ExpenseBranchScope, number>();
    const methodMap = new Map<FinancePaymentMethod, number>();

    for (const exp of scopedExpenses) {
      catMap.set(exp.category, (catMap.get(exp.category) ?? 0) + exp.amount);
      shopMap.set(exp.branchScope, (shopMap.get(exp.branchScope) ?? 0) + exp.amount);
      methodMap.set(exp.paymentMethod, (methodMap.get(exp.paymentMethod) ?? 0) + exp.amount);
    }

    const categorySlices: DonutSlice[] = Array.from(catMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([cat, val]) => ({
        id: cat,
        label: cat,
        value: val,
        color: EXPENSE_CATEGORY_COLORS[cat] ?? '#737373',
      }));

    const shopColors: Record<ExpenseBranchScope, string> = {
      manzini: '#0A0A0A',
      mbabane: '#2563EB',
      shared: '#10B981',
      mhlaleni: '#D97706',
    };
    const shopSlices: DonutSlice[] = Array.from(shopMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([scope, val]) => ({
        id: scope,
        label: formatExpenseBranchLabel(scope),
        value: val,
        color: shopColors[scope],
      }));

    const methodLabels: Record<FinancePaymentMethod, string> = {
      eft: 'EFT / Bank',
      cash: 'Cash',
      momo: 'MoMo',
      card: 'Card',
    };
    const methodColors: Record<FinancePaymentMethod, string> = {
      eft: '#0A0A0A',
      cash: '#16A34A',
      momo: '#F59E0B',
      card: '#2563EB',
    };
    const methodSlices: DonutSlice[] = Array.from(methodMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([method, val]) => ({
        id: method,
        label: methodLabels[method],
        value: val,
        color: methodColors[method],
      }));

    return {
      rows,
      activeMonths,
      annualTotal,
      annualStatutory,
      annualVariable,
      annualEntries,
      annualPopCount,
      monthlyAvg,
      highestMonth,
      categorySlices,
      shopSlices,
      methodSlices,
    };
  }, [analyticsYear, businessExpenses, donutScope, selectedChartMonthYm]);

  const confirmedYearSet = useMemo(() => {
    const set = new Set<number>();
    for (const cl of yearClosures) {
      if (cl.status === 'confirmed') set.add(cl.year);
    }
    return set;
  }, [yearClosures]);

  const selectedFormYear = useMemo(() => {
    const y = Number((expenseDate || '').slice(0, 4));
    return Number.isFinite(y) ? y : currentYearNum;
  }, [expenseDate, currentYearNum]);

  const formYearLocked = confirmedYearSet.has(selectedFormYear);
  const statutoryMonthYear = Number((statutoryMonth || '').slice(0, 4));
  const statutoryYearLocked =
    Number.isFinite(statutoryMonthYear) && confirmedYearSet.has(statutoryMonthYear);

  const reviewYearSummary = useMemo(() => {
    const prefix = `${reviewYear}-`;
    const list = businessExpenses.filter((e) => (e.expenseDate || '').startsWith(prefix));
    const quarters = [0, 0, 0, 0];
    let total = 0;
    for (const exp of list) {
      total += exp.amount;
      const monthNum = Number((exp.expenseDate || '').slice(5, 7));
      if (Number.isFinite(monthNum) && monthNum >= 1 && monthNum <= 12) {
        quarters[Math.floor((monthNum - 1) / 3)] += exp.amount;
      }
    }
    const closure = yearClosures.find((c) => c.year === reviewYear);
    return {
      count: list.length,
      total,
      quarters,
      closure,
      isConfirmed: closure?.status === 'confirmed',
    };
  }, [businessExpenses, reviewYear, yearClosures]);

  const handleConfirmYear = async () => {
    setConfirmingClosure(true);
    try {
      await confirmYearExpenses(reviewYear, closureNote);
      onNotify(
        `${reviewYear} Expenses Finalised`,
        `Confirmed ${reviewYearSummary.count} expense entries totaling ${formatPrice(reviewYearSummary.total)}.`
      );
      setClosureNote('');
    } catch (err) {
      onNotify(
        'Confirmation Failed',
        err instanceof Error ? err.message : 'Unable to confirm year expenses.'
      );
    } finally {
      setConfirmingClosure(false);
    }
  };

  const handleReopenYear = async () => {
    setConfirmingClosure(true);
    try {
      await reopenYearExpenses(reviewYear, closureNote || 'Reopened by owner for update');
      onNotify(`${reviewYear} Reopened`, `${reviewYear} expenses can now be added or edited again.`);
      setClosureNote('');
    } catch (err) {
      onNotify(
        'Reopen Failed',
        err instanceof Error ? err.message : 'Unable to reopen year expenses.'
      );
    } finally {
      setConfirmingClosure(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(amountInput) || 0;
    if (!title.trim()) {
      onNotify('Expense Title Required', 'Describe what the expense was for.');
      return;
    }
    if (amount <= 0) {
      onNotify('Invalid Amount', 'Enter an expense amount greater than zero.');
      return;
    }

    setSubmitting(true);
    try {
      const savedId = await saveBusinessExpense(
        {
          title: title.trim(),
          category,
          amount,
          branchScope,
          paymentMethod,
          vendor: vendor.trim(),
          reference: reference.trim(),
          expenseDate: expenseDate || getTodayDateString(),
          notes: notes.trim(),
        },
        editingId || undefined
      );

      if (pendingPop) {
        try {
          await uploadExpensePop(savedId, pendingPop);
          onNotify(
            editingId ? 'Expense & Receipt Updated' : 'Expense & Receipt Saved',
            `${title.trim()} (${formatPrice(amount)}) saved with ${pendingPop.fileName}.`
          );
        } catch (popErr) {
          onNotify(
            'Expense Saved (Receipt Pending)',
            popErr instanceof Error
              ? `Expense saved, but receipt upload failed: ${popErr.message}`
              : 'Expense saved, but the receipt could not be uploaded.'
          );
        }
      } else {
        onNotify(
          editingId ? 'Expense Updated' : 'Expense Recorded',
          `${title.trim()} (${formatPrice(amount)}) saved.`
        );
      }

      resetForm();
    } catch (err) {
      onNotify(
        'Save Failed',
        err instanceof Error ? err.message : 'Could not save business expense.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Date',
      'Title',
      'Category',
      'Shop',
      'Method',
      'Vendor',
      'Reference',
      'Amount',
      'Receipt / POP',
      'Notes',
    ];
    const rows = filteredExpenses.map((e) => [
      e.expenseDate,
      e.title,
      e.category,
      e.branchScope,
      e.paymentMethod,
      e.vendor,
      e.reference,
      e.amount.toFixed(2),
      e.popFileName || (e.popUrl ? 'External POP URL' : ''),
      e.notes,
    ]);
    const csv = [headers, ...rows]
      .map((line) => line.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aurahut-expenses-${filterMonth || 'all'}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    onNotify('Expenses Exported', `${filteredExpenses.length} expense rows exported.`);
  };

  return (
    <div className="space-y-6">
      {/* Hidden shared file input for quick-attaching a POP to any existing ledger row */}
      <input
        ref={quickPopInputRef}
        type="file"
        accept="image/*,application/pdf"
        onChange={handleQuickPopFileSelected}
        className="hidden"
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#0A0A0A] text-white rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/70">
            This Month Expenses
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-white tabular-nums">
            {formatPrice(stats.totalThisMonth)}
          </p>
          <p className="text-[11px] text-white/75 mt-0.5">{currentMonthYm}</p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
            All Recorded Expenses
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[#0A0A0A] tabular-nums">
            {formatPrice(stats.totalAll)}
          </p>
          <p className="text-[11px] text-[#525252] mt-0.5">
            {businessExpenses.length} total entries
          </p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
            Monthly Statutory Fixed
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[#0A0A0A] tabular-nums">
            {formatPrice(statutorySummary.totalMonthly)}
          </p>
          <p className="text-[11px] text-[#525252] mt-0.5 tabular-nums">
            {statutorySummary.activeCount > 0
              ? `${statutorySummary.postedCount}/${statutorySummary.activeCount} posted for ${statutoryMonth}`
              : 'Set up rent, salaries, ENPF'}
          </p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
            Top Expense Category
          </p>
          <p className="mt-1 text-sm sm:text-base font-bold text-[#0A0A0A] truncate">
            {stats.topCategoryName}
          </p>
          <p className="text-xs font-semibold text-[#525252] tabular-nums mt-0.5">
            {formatPrice(stats.topCategoryAmount)}
          </p>
        </div>
      </div>

      {/* MONTHLY STATUTORY & FIXED EXPENSES (AUTO-ADDED) */}
      <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#E5E5E5] pb-3.5">
          <div>
            <h3 className="text-sm font-bold text-[#0A0A0A] flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-[#A16207]" />
              <span>Statutory &amp; Fixed Monthly Expenses (Auto-Added)</span>
            </h3>
            <p className="text-xs text-[#525252] mt-0.5">
              Set up recurring obligations like shop rent, salaries, ENPF, PAYE, and utilities once.
              Auto-add items are logged automatically every month on their due date so nothing is
              forgotten.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              type="month"
              value={statutoryMonth}
              onChange={(e) => setStatutoryMonth(e.target.value || currentMonthYm)}
              aria-label="Statutory posting month"
              className="px-3 py-1.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs font-bold text-[#0A0A0A]"
            />
            {statutorySummary.unpostedCount > 0 && (
              <button
                type="button"
                disabled={postingStatutory || statutoryYearLocked}
                onClick={() => handlePostStatutory()}
                className="px-3 py-1.5 rounded-xl bg-[#FACC15] hover:bg-[#EAB308] disabled:opacity-50 text-[#0A0A0A] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {postingStatutory
                    ? 'Posting...'
                    : `Post Remaining (${statutorySummary.unpostedCount})`}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (statutoryEditorOpen && !editingStatutoryId) {
                  setStatutoryEditorOpen(false);
                } else {
                  resetStatutoryForm();
                  setStatutoryEditorOpen(true);
                }
              }}
              className="px-3 py-1.5 rounded-xl bg-[#0A0A0A] hover:bg-[#262626] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Statutory Item</span>
            </button>
          </div>
        </div>

        {autoPostedBanner && (
          <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-[#166534]">
            <span className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{autoPostedBanner}</span>
            </span>
            <button
              type="button"
              onClick={() => setAutoPostedBanner(null)}
              aria-label="Dismiss notice"
              className="p-1 rounded-lg hover:bg-[#DCFCE7]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Quick 1-Click Starter Presets */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#737373]">
            Quick Add Common Statutory Costs
          </p>
          <div className="flex flex-wrap gap-1.5">
            {STATUTORY_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyStatutoryPreset(preset)}
                className="px-2.5 py-1.5 rounded-xl bg-[#F6F6F7] hover:bg-[#0A0A0A] hover:text-white border border-[#E5E5E5] text-[11px] font-semibold text-[#0A0A0A] transition-colors inline-flex items-center gap-1"
              >
                <Plus className="w-3 h-3" />
                <span>{preset.label}</span>
                {preset.useStaffPayrollSum && activeStaffBasePayrollTotal > 0 && (
                  <span className="opacity-70 tabular-nums">
                    ({formatPrice(activeStaffBasePayrollTotal)})
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Add / Edit Statutory Expense Form */}
        {statutoryEditorOpen && (
          <form
            onSubmit={handleSaveStatutory}
            className="bg-[#FAFAFB] border border-[#0A0A0A] rounded-2xl p-4 space-y-3.5"
          >
            <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#0A0A0A]">
                {editingStatutoryId ? 'Edit Monthly Statutory Expense' : 'New Monthly Statutory Expense'}
              </h4>
              <button
                type="button"
                onClick={() => {
                  resetStatutoryForm();
                  setStatutoryEditorOpen(false);
                }}
                className="p-1 text-[#525252] hover:text-[#0A0A0A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252] mb-1">
                  Expense Name *
                </label>
                <input
                  type="text"
                  required
                  value={statTitle}
                  onChange={(e) => setStatTitle(e.target.value)}
                  placeholder="e.g. Manzini Shop Rent / Monthly Staff Salaries"
                  className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252] mb-1">
                  Monthly Amount ({siteConfig.currency.symbol}) *
                </label>
                <input
                  type="number"
                  required
                  min={0.01}
                  step="0.01"
                  value={statAmount}
                  onChange={(e) => setStatAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs font-bold tabular-nums focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252] mb-1">
                  Due Day (1–28) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={28}
                  value={statDayOfMonth}
                  onChange={(e) => setStatDayOfMonth(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs font-bold tabular-nums focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252] mb-1">
                  Category
                </label>
                <select
                  value={statCategory}
                  onChange={(e) => setStatCategory(e.target.value as ExpenseCategory)}
                  className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs focus:outline-none focus:border-[#0A0A0A]"
                >
                  {EXPENSE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252] mb-1">
                  Shop Scope
                </label>
                <select
                  value={statBranch}
                  onChange={(e) => setStatBranch(e.target.value as ExpenseBranchScope)}
                  className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs focus:outline-none focus:border-[#0A0A0A]"
                >
                  <option value="manzini">Manzini</option>
                  <option value="mbabane">Mbabane</option>
                  <option value="shared">Shared / HQ</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252] mb-1">
                  Paid Via
                </label>
                <select
                  value={statMethod}
                  onChange={(e) => setStatMethod(e.target.value as FinancePaymentMethod)}
                  className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs focus:outline-none focus:border-[#0A0A0A]"
                >
                  <option value="eft">EFT / Bank</option>
                  <option value="cash">Cash</option>
                  <option value="momo">MoMo</option>
                  <option value="card">Card</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252] mb-1">
                  Paid To / Vendor
                </label>
                <input
                  type="text"
                  value={statVendor}
                  onChange={(e) => setStatVendor(e.target.value)}
                  placeholder="e.g. Bhunu Mall / ENPF"
                  className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-4">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252] mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={statNotes}
                  onChange={(e) => setStatNotes(e.target.value)}
                  placeholder="e.g. Lease account # or statutory reference"
                  className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#0A0A0A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={statAutoAdd}
                    onChange={(e) => setStatAutoAdd(e.target.checked)}
                    className="w-4 h-4 accent-[#0A0A0A]"
                  />
                  <span>Automatically add to Expenses every month when due</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#525252] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={statActive}
                    onChange={(e) => setStatActive(e.target.checked)}
                    className="w-4 h-4 accent-[#0A0A0A]"
                  />
                  <span>Active</span>
                </label>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    resetStatutoryForm();
                    setStatutoryEditorOpen(false);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-[#D4D4D4] bg-white text-xs font-semibold text-[#525252] hover:text-[#0A0A0A]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingStatutory}
                  className="px-4 py-2 rounded-xl bg-[#0A0A0A] hover:bg-[#262626] disabled:opacity-50 text-white text-xs font-bold uppercase tracking-wider"
                >
                  {savingStatutory
                    ? 'Saving...'
                    : editingStatutoryId
                      ? 'Update Statutory Item'
                      : 'Save Statutory Item'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Active / Saved Statutory Templates List */}
        {statutoryExpenses.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#D4D4D4] bg-[#FAFAFB] p-4 text-center text-xs text-[#525252]">
            No monthly statutory expenses set up yet. Tap a quick template above (such as{' '}
            <strong>Manzini Rent</strong>, <strong>Mbabane Rent</strong>, or{' '}
            <strong>Staff Salaries</strong>) so it posts automatically each month.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {statutoryExpenses.map((tpl) => {
              const postedExp = postedStatutoryByTemplateId.get(tpl.id);
              const isCurrentMo = statutoryMonth === currentMonthYm;
              const isDueNow = !postedExp && tpl.active && (!isCurrentMo || tpl.dayOfMonth <= todayDayOfMonth);
              return (
                <div
                  key={tpl.id}
                  className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 ${
                    !tpl.active
                      ? 'bg-[#FAFAFB] border-[#E5E5E5] opacity-65'
                      : postedExp
                        ? 'bg-[#F0FDF4]/60 border-[#BBF7D0]'
                        : 'bg-white border-[#E5E5E5]'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0A0A0A] truncate">{tpl.title}</p>
                        <p className="text-[11px] text-[#525252]">
                          {tpl.category} · {formatExpenseBranchLabel(tpl.branchScope)}
                        </p>
                      </div>
                      <span className="text-sm font-bold text-[#0A0A0A] tabular-nums shrink-0">
                        {formatPrice(tpl.amount)}
                      </span>
                    </div>

                    <p className="text-[11px] text-[#737373]">
                      Due {formatDayOrdinal(tpl.dayOfMonth)} of every month ·{' '}
                      {tpl.paymentMethod.toUpperCase()}
                      {tpl.vendor ? ` · ${tpl.vendor}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E5E5E5]/70">
                    <div className="flex items-center gap-1.5 text-[11px]">
                      {!tpl.active ? (
                        <span className="font-semibold text-[#737373]">Paused</span>
                      ) : postedExp ? (
                        <span className="inline-flex items-center gap-1 font-bold text-[#166534]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Posted ({statutoryMonth})</span>
                        </span>
                      ) : (
                        <span
                          className={`font-semibold ${
                            isDueNow ? 'text-[#B45309]' : 'text-[#525252]'
                          }`}
                        >
                          {tpl.autoAdd ? 'Auto-add' : 'Manual'} ·{' '}
                          {isDueNow ? 'Due' : `Scheduled ${formatDayOrdinal(tpl.dayOfMonth)}`}
                        </span>
                      )}
                    </div>

                    <div className="inline-flex items-center gap-1">
                      {tpl.active && !postedExp && (
                        <button
                          type="button"
                          disabled={postingStatutory || statutoryYearLocked}
                          onClick={() => handlePostStatutory([tpl.id])}
                          className="px-2 py-1 rounded-lg bg-[#0A0A0A] hover:bg-[#262626] disabled:opacity-40 text-white text-[10px] font-bold uppercase tracking-wider"
                        >
                          Post Now
                        </button>
                      )}
                      <button
                        type="button"
                        title={tpl.active ? 'Pause monthly rule' : 'Resume monthly rule'}
                        onClick={async () => {
                          try {
                            await saveStatutoryExpense(
                              {
                                title: tpl.title,
                                category: tpl.category,
                                amount: tpl.amount,
                                branchScope: tpl.branchScope,
                                paymentMethod: tpl.paymentMethod,
                                vendor: tpl.vendor,
                                dayOfMonth: tpl.dayOfMonth,
                                active: !tpl.active,
                                autoAdd: tpl.autoAdd,
                                notes: tpl.notes,
                              },
                              tpl.id
                            );
                            onNotify(
                              tpl.active ? 'Statutory Expense Paused' : 'Statutory Expense Active',
                              `${tpl.title} ${tpl.active ? 'paused' : 'resumed'}.`
                            );
                          } catch (err) {
                            onNotify(
                              'Update Failed',
                              err instanceof Error ? err.message : 'Unable to update status.'
                            );
                          }
                        }}
                        className="p-1 rounded-lg text-[#525252] hover:text-[#0A0A0A] hover:bg-[#F4F4F5]"
                      >
                        {tpl.active ? (
                          <PauseCircle className="w-3.5 h-3.5" />
                        ) : (
                          <PlayCircle className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditStatutory(tpl)}
                        title="Edit statutory template"
                        className="p-1 rounded-lg text-[#525252] hover:text-[#0A0A0A] hover:bg-[#F4F4F5]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteStatutoryId === tpl.id ? (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await deleteStatutoryExpense(tpl.id);
                              setConfirmDeleteStatutoryId(null);
                              onNotify('Statutory Item Removed', `${tpl.title} deleted.`);
                            } catch (err) {
                              onNotify(
                                'Delete Failed',
                                err instanceof Error ? err.message : 'Unable to delete item.'
                              );
                            }
                          }}
                          className="px-2 py-0.5 rounded-lg bg-[#DC2626] text-white text-[10px] font-bold"
                        >
                          Confirm
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteStatutoryId(tpl.id)}
                          title="Delete statutory template"
                          className="p-1 rounded-lg text-[#737373] hover:text-[#DC2626] hover:bg-[#FEE2E2]/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Expense Charts & Monthly Summaries */}
      <div className="space-y-4">
        <MonthlyExpenseBarChart
          year={analyticsYear}
          data={monthlyAnalytics.rows}
          selectedMonthYm={selectedChartMonthYm}
          onSelectMonth={(ym) => setSelectedChartMonthYm(ym)}
          formatValue={formatPrice}
          headerAction={
            <select
              value={analyticsYear}
              onChange={(e) => handleChangeAnalyticsYear(Number(e.target.value))}
              aria-label="Expense chart financial year"
              className="px-3 py-1.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs font-bold text-[#0A0A0A]"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          }
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <InteractiveDonutChart
            title="Expenses by Category"
            subtitle={
              donutScope === 'month'
                ? `${formatMonthLabel(selectedChartMonthYm)} breakdown`
                : `Full-year ${analyticsYear} category breakdown`
            }
            centerLabel={donutScope === 'month' ? 'Month Spend' : `${analyticsYear} Spend`}
            slices={monthlyAnalytics.categorySlices}
            formatValue={formatPrice}
            emptyMessage="No expenses recorded in this period yet."
            headerAction={
              <div className="inline-flex rounded-xl border border-[#D4D4D4] bg-[#F6F6F7] p-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setDonutScope('year')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    donutScope === 'year'
                      ? 'bg-[#0A0A0A] text-white'
                      : 'text-[#525252] hover:text-[#0A0A0A]'
                  }`}
                >
                  {analyticsYear}
                </button>
                <button
                  type="button"
                  onClick={() => setDonutScope('month')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    donutScope === 'month'
                      ? 'bg-[#0A0A0A] text-white'
                      : 'text-[#525252] hover:text-[#0A0A0A]'
                  }`}
                >
                  {SHORT_MONTHS[
                    Math.max(0, Math.min(11, Number(selectedChartMonthYm.slice(5, 7)) - 1 || 0))
                  ]}
                </button>
              </div>
            }
          />

          <InteractiveDonutChart
            title={
              breakdownDonutMode === 'shop'
                ? 'Expenses by Shop'
                : 'Expenses by Payment Method'
            }
            subtitle={
              donutScope === 'month'
                ? `${formatMonthLabel(selectedChartMonthYm)} split`
                : `Full-year ${analyticsYear} split`
            }
            centerLabel={breakdownDonutMode === 'shop' ? 'By Shop' : 'By Method'}
            slices={
              breakdownDonutMode === 'shop'
                ? monthlyAnalytics.shopSlices
                : monthlyAnalytics.methodSlices
            }
            formatValue={formatPrice}
            emptyMessage="No expenses recorded in this period yet."
            headerAction={
              <div className="inline-flex rounded-xl border border-[#D4D4D4] bg-[#F6F6F7] p-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setBreakdownDonutMode('shop')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    breakdownDonutMode === 'shop'
                      ? 'bg-[#0A0A0A] text-white'
                      : 'text-[#525252] hover:text-[#0A0A0A]'
                  }`}
                >
                  By Shop
                </button>
                <button
                  type="button"
                  onClick={() => setBreakdownDonutMode('method')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    breakdownDonutMode === 'method'
                      ? 'bg-[#0A0A0A] text-white'
                      : 'text-[#525252] hover:text-[#0A0A0A]'
                  }`}
                >
                  By Method
                </button>
              </div>
            }
          />
        </div>

        {/* Monthly Business Expense Summaries */}
        <div className="bg-white border border-[#E5E5E5] rounded-2xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#E5E5E5] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-[#0A0A0A] flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-[#0A0A0A]" />
                <span>Monthly Business Expense Summaries ({analyticsYear})</span>
              </h3>
              <p className="text-xs text-[#525252] mt-0.5">
                Annual Total:{' '}
                <strong className="text-[#0A0A0A] tabular-nums">
                  {formatPrice(monthlyAnalytics.annualTotal)}
                </strong>{' '}
                ({monthlyAnalytics.annualEntries} entries) · Avg/Active Month:{' '}
                <strong className="text-[#0A0A0A] tabular-nums">
                  {formatPrice(monthlyAnalytics.monthlyAvg)}
                </strong>
                {monthlyAnalytics.highestMonth && (
                  <>
                    {' · '}Peak:{' '}
                    <strong className="text-[#0A0A0A]">
                      {monthlyAnalytics.highestMonth.monthName} (
                      {formatPrice(monthlyAnalytics.highestMonth.totalAmount)})
                    </strong>
                  </>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {filterMonth && (
                <button
                  type="button"
                  onClick={() => setFilterMonth('')}
                  className="px-3 py-1.5 rounded-xl bg-[#FEF3C7] border border-[#FDE68A] text-[11px] font-bold text-[#92400E] inline-flex items-center gap-1"
                >
                  <X className="w-3 h-3" />
                  <span>Clear Ledger Month ({filterMonth})</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAllMonths((v) => !v)}
                className="px-3 py-1.5 rounded-xl border border-[#D4D4D4] hover:border-[#0A0A0A] bg-[#F6F6F7] text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>{showAllMonths ? 'Active Months Only' : 'Show All 12 Months'}</span>
              </button>
            </div>
          </div>

          {(() => {
            const summaryRows = showAllMonths
              ? monthlyAnalytics.rows
              : monthlyAnalytics.activeMonths;

            if (summaryRows.length === 0) {
              return (
                <div className="py-10 px-4 text-center text-xs text-[#737373]">
                  No expenses recorded for {analyticsYear} yet. Record or import expenses below to
                  see monthly summaries.
                </div>
              );
            }

            return (
              <>
                {/* Desktop & Tablet Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#FAFAFB] border-b border-[#E5E5E5] text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                        <th className="py-2.5 px-4">Month</th>
                        <th className="py-2.5 px-3">Entries / POP</th>
                        <th className="py-2.5 px-3">Top Category</th>
                        <th className="py-2.5 px-3 text-right">Manzini</th>
                        <th className="py-2.5 px-3 text-right">Mbabane</th>
                        <th className="py-2.5 px-3 text-right">Shared / HQ</th>
                        <th className="py-2.5 px-3 text-right">Statutory</th>
                        <th className="py-2.5 px-3 text-right">Month Total</th>
                        <th className="py-2.5 px-4 text-right">Ledger</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0F0F0]">
                      {summaryRows.map((row) => {
                        const isChartFocused = row.ym === selectedChartMonthYm;
                        const isLedgerFiltered = row.ym === filterMonth;
                        return (
                          <tr
                            key={row.ym}
                            onClick={() => setSelectedChartMonthYm(row.ym)}
                            className={`cursor-pointer transition-colors ${
                              isLedgerFiltered
                                ? 'bg-[#FEFCE8]'
                                : isChartFocused
                                  ? 'bg-[#FAFAFB]'
                                  : 'hover:bg-[#FAFAFB]'
                            }`}
                          >
                            <td className="py-3 px-4 font-bold text-[#0A0A0A] whitespace-nowrap">
                              <span>{row.monthName}</span>
                              {row.momChangePct !== null && (
                                <span
                                  className={`ml-2 text-[10px] font-semibold tabular-nums ${
                                    row.momChangePct > 0
                                      ? 'text-[#DC2626]'
                                      : 'text-[#16A34A]'
                                  }`}
                                >
                                  {row.momChangePct > 0 ? '+' : ''}
                                  {row.momChangePct.toFixed(0)}%
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-[#525252] tabular-nums whitespace-nowrap">
                              <strong className="text-[#0A0A0A]">{row.entryCount}</strong>
                              {row.entryCount > 0 && (
                                <span className="text-[11px] text-[#737373]">
                                  {' '}
                                  · {row.popCount} POP
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-[#525252] max-w-[170px] truncate">
                              {row.entryCount > 0 ? row.topCategoryName : '—'}
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums text-[#0A0A0A]">
                              {row.manziniAmount > 0 ? formatPrice(row.manziniAmount) : '—'}
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums text-[#0A0A0A]">
                              {row.mbabaneAmount > 0 ? formatPrice(row.mbabaneAmount) : '—'}
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums text-[#525252]">
                              {row.sharedAmount > 0 ? formatPrice(row.sharedAmount) : '—'}
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums text-[#D97706] font-semibold">
                              {row.statutoryAmount > 0 ? formatPrice(row.statutoryAmount) : '—'}
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums font-bold text-[#0A0A0A]">
                              {formatPrice(row.totalAmount)}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                disabled={row.entryCount === 0}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedChartMonthYm(row.ym);
                                  setFilterMonth(isLedgerFiltered ? '' : row.ym);
                                  if (!isLedgerFiltered) {
                                    ledgerSectionRef.current?.scrollIntoView({
                                      behavior: 'smooth',
                                      block: 'start',
                                    });
                                  }
                                }}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-35 disabled:cursor-not-allowed ${
                                  isLedgerFiltered
                                    ? 'bg-[#0A0A0A] text-white'
                                    : 'border border-[#D4D4D4] bg-white hover:border-[#0A0A0A] text-[#0A0A0A]'
                                }`}
                              >
                                <Filter className="w-3 h-3" />
                                <span>{isLedgerFiltered ? 'Filtered' : 'View'}</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[#0A0A0A] text-white font-bold text-xs">
                        <td className="py-3 px-4">{analyticsYear} Total</td>
                        <td className="py-3 px-3 tabular-nums">
                          {monthlyAnalytics.annualEntries} · {monthlyAnalytics.annualPopCount} POP
                        </td>
                        <td className="py-3 px-3 text-white/75">
                          {monthlyAnalytics.activeMonths.length} active month
                          {monthlyAnalytics.activeMonths.length === 1 ? '' : 's'}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          {formatPrice(
                            monthlyAnalytics.rows.reduce((s, r) => s + r.manziniAmount, 0)
                          )}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          {formatPrice(
                            monthlyAnalytics.rows.reduce((s, r) => s + r.mbabaneAmount, 0)
                          )}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          {formatPrice(
                            monthlyAnalytics.rows.reduce((s, r) => s + r.sharedAmount, 0)
                          )}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-[#FACC15]">
                          {formatPrice(monthlyAnalytics.annualStatutory)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-[#FACC15]">
                          {formatPrice(monthlyAnalytics.annualTotal)}
                        </td>
                        <td className="py-3 px-4" />
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Mobile Stacked Monthly Summary Cards */}
                <div className="md:hidden divide-y divide-[#F0F0F0]">
                  {summaryRows.map((row) => {
                    const isLedgerFiltered = row.ym === filterMonth;
                    return (
                      <div
                        key={row.ym}
                        onClick={() => setSelectedChartMonthYm(row.ym)}
                        className={`p-4 space-y-2 ${
                          isLedgerFiltered ? 'bg-[#FEFCE8]' : 'bg-white'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-[#0A0A0A]">
                              {row.monthName} {analyticsYear}
                              {row.momChangePct !== null && (
                                <span
                                  className={`ml-2 text-[11px] font-semibold tabular-nums ${
                                    row.momChangePct > 0
                                      ? 'text-[#DC2626]'
                                      : 'text-[#16A34A]'
                                  }`}
                                >
                                  {row.momChangePct > 0 ? '+' : ''}
                                  {row.momChangePct.toFixed(0)}% MoM
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-[#525252] tabular-nums">
                              {row.entryCount} entries · {row.popCount} POP · Top:{' '}
                              {row.topCategoryName}
                            </p>
                          </div>
                          <span className="text-sm font-bold text-[#0A0A0A] tabular-nums shrink-0">
                            {formatPrice(row.totalAmount)}
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-[11px] bg-[#FAFAFB] border border-[#E5E5E5] rounded-xl p-2 tabular-nums">
                          <div>
                            <span className="block text-[10px] text-[#737373]">Manzini</span>
                            <strong className="text-[#0A0A0A]">
                              {formatPrice(row.manziniAmount)}
                            </strong>
                          </div>
                          <div>
                            <span className="block text-[10px] text-[#737373]">Mbabane</span>
                            <strong className="text-[#0A0A0A]">
                              {formatPrice(row.mbabaneAmount)}
                            </strong>
                          </div>
                          <div>
                            <span className="block text-[10px] text-[#737373]">Statutory</span>
                            <strong className="text-[#D97706]">
                              {formatPrice(row.statutoryAmount)}
                            </strong>
                          </div>
                        </div>

                        {row.entryCount > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedChartMonthYm(row.ym);
                              setFilterMonth(isLedgerFiltered ? '' : row.ym);
                              if (!isLedgerFiltered) {
                                ledgerSectionRef.current?.scrollIntoView({
                                  behavior: 'smooth',
                                  block: 'start',
                                });
                              }
                            }}
                            className={`w-full py-2 px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                              isLedgerFiltered
                                ? 'bg-[#0A0A0A] text-white'
                                : 'border border-[#D4D4D4] bg-white text-[#0A0A0A]'
                            }`}
                          >
                            <Filter className="w-3.5 h-3.5" />
                            <span>
                              {isLedgerFiltered
                                ? `Showing ${row.monthName} in Ledger (Tap to Clear)`
                                : `Filter Ledger to ${row.monthName}`}
                            </span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            );
          })()}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Record Business Expense Form */}
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-5 bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-[#0A0A0A]">
                {editingId ? 'Edit Expense Entry' : 'Record Business Expense'}
              </h3>
              <p className="text-xs text-[#737373]">
                Log rent, electricity, packaging, deliveries, marketing, or bills with receipt / POP.
              </p>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-semibold text-[#525252] hover:text-[#0A0A0A] inline-flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel Edit</span>
              </button>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
              Expense Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Manzini Shop Rent - December"
              required
              className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className="w-full px-3.5 py-2.5 bg-white border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:border-[#0A0A0A]"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                Amount ({siteConfig.currency.symbol})
              </label>
              <input
                type="number"
                min={0.01}
                step="0.01"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="0.00"
                required
                className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm font-bold tabular-nums focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                Shop Scope
              </label>
              <select
                value={branchScope}
                onChange={(e) => setBranchScope(e.target.value as ExpenseBranchScope)}
                className="w-full px-3.5 py-2.5 bg-white border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:border-[#0A0A0A]"
              >
                <option value="manzini">Manzini</option>
                <option value="mbabane">Mbabane</option>
                <option value="mhlaleni">Mhlaleni (Closed)</option>
                <option value="shared">Shared / HQ</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                Paid Via
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as FinancePaymentMethod)}
                className="w-full px-3.5 py-2.5 bg-white border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:border-[#0A0A0A]"
              >
                <option value="cash">Cash</option>
                <option value="momo">MoMo</option>
                <option value="card">Card</option>
                <option value="eft">EFT / Bank</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                Date
              </label>
              <input
                type="date"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                Paid To / Vendor
              </label>
              <input
                type="text"
                value={vendor}
                onChange={(e) => setVendor(e.target.value)}
                placeholder="e.g. Bhunu Mall / EEC"
                className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                Receipt / Ref #
              </label>
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="Optional receipt number"
                className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
              Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional description"
              className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
            />
          </div>

          {/* Receipt / Proof of Payment Attachment */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#0A0A0A]">
              Attach Receipt or Proof of Payment (POP)
            </label>

            <input
              ref={formPopInputRef}
              type="file"
              accept="image/*,application/pdf"
              onChange={handleFormPopFileSelected}
              className="hidden"
            />

            {pendingPop ? (
              <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0]">
                <div className="flex items-center gap-2.5 min-w-0">
                  {pendingPop.mimeType.startsWith('image/') ? (
                    <img
                      src={pendingPop.dataUrl}
                      alt="Receipt preview"
                      className="w-10 h-10 rounded-lg object-cover border border-[#BBF7D0] shrink-0 bg-white"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-white border border-[#BBF7D0] flex items-center justify-center shrink-0 text-[#166534]">
                      <FileText className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#166534] truncate">
                      {pendingPop.fileName}
                    </p>
                    <p className="text-[11px] text-[#166534]/80 tabular-nums">
                      Ready to upload · {formatFileSizeKb(pendingPop.sizeBytes)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => formPopInputRef.current?.click()}
                    className="px-2 py-1 rounded-lg bg-white border border-[#BBF7D0] text-[11px] font-semibold text-[#166534] hover:bg-[#DCFCE7]"
                  >
                    Change
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingPop(null);
                      if (formPopInputRef.current) formPopInputRef.current.value = '';
                    }}
                    aria-label="Remove selected receipt"
                    className="p-1 rounded-lg text-[#166534] hover:bg-[#DCFCE7]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {editingExpense && (editingExpense.popFileName || editingExpense.popUrl) && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-xs text-[#166534]">
                    <span className="truncate font-medium">
                      Current POP: {editingExpense.popFileName || 'Attached POP image'}
                      {editingExpense.popFileSize
                        ? ` (${formatFileSizeKb(editingExpense.popFileSize)})`
                        : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => setViewingPopExpense(editingExpense)}
                      className="font-bold underline underline-offset-2 shrink-0"
                    >
                      View
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  disabled={preparingPop || formYearLocked}
                  onClick={() => formPopInputRef.current?.click()}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-dashed border-[#A3A3A3] hover:border-[#0A0A0A] bg-[#FAFAFB] hover:bg-white text-xs font-semibold text-[#0A0A0A] inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                >
                  {preparingPop ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Preparing receipt...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4 text-[#525252]" />
                      <span>
                        {editingExpense && (editingExpense.popFileName || editingExpense.popUrl)
                          ? 'Replace Receipt / POP (Photo or PDF)'
                          : 'Attach Receipt or POP (Photo, Screenshot, or PDF)'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {formYearLocked && (
            <div className="p-3 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl text-xs text-[#92400E] flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                {selectedFormYear} expenses are confirmed and locked. Change the date to an open
                year or click &ldquo;Reopen {selectedFormYear}&rdquo; below first.
              </span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || preparingPop || formYearLocked}
            className="w-full py-3 px-4 bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-50 rounded-xl text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>
              {submitting
                ? pendingPop
                  ? 'Saving & Uploading POP...'
                  : 'Saving...'
                : formYearLocked
                  ? `${selectedFormYear} Locked`
                  : editingId
                    ? 'Update Expense'
                    : 'Save Expense'}
            </span>
          </button>
        </form>

        {/* Ledger */}
        <div
          ref={ledgerSectionRef}
          className="xl:col-span-7 bg-white border border-[#E5E5E5] rounded-2xl overflow-hidden"
        >
          <div className="p-4 sm:p-5 border-b border-[#E5E5E5] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#0A0A0A]">Expenses Ledger</h3>
                <p className="text-xs text-[#737373]">
                  {filteredExpenses.length} of {businessExpenses.length} expenses ·{' '}
                  <span className="font-semibold text-[#0A0A0A] tabular-nums">
                    {formatPrice(stats.filteredTotal)}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setImportModalOpen(true)}
                  className="px-3 py-1.5 rounded-xl bg-[#0A0A0A] text-white hover:bg-[#262626] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Database className="w-3.5 h-3.5 text-[#FACC15]" />
                  <span>Import from Arabian Hut</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="px-3 py-1.5 rounded-xl border border-[#D4D4D4] hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search title, vendor..."
                  className="w-full pl-8 pr-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                />
              </div>

              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value as 'all' | ExpenseCategory)}
                aria-label="Filter by expense category"
                className="px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs focus:outline-none focus:border-[#0A0A0A]"
              >
                <option value="all">All Categories</option>
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <select
                value={filterScope}
                onChange={(e) => setFilterScope(e.target.value as 'all' | ExpenseBranchScope)}
                aria-label="Filter by shop"
                className="px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs focus:outline-none focus:border-[#0A0A0A]"
              >
                <option value="all">All Shops</option>
                <option value="manzini">Manzini</option>
                <option value="mbabane">Mbabane</option>
                <option value="mhlaleni">Mhlaleni (Closed)</option>
                <option value="shared">Shared / HQ</option>
              </select>

              <input
                type="month"
                value={filterMonth}
                onChange={(e) => setFilterMonth(e.target.value)}
                aria-label="Filter by month"
                className="px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>
          </div>

          {filteredExpenses.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <Receipt className="w-7 h-7 mx-auto text-[#737373]" />
              <p className="text-sm font-bold text-[#0A0A0A]">No Expenses Found</p>
              <p className="text-xs text-[#737373]">
                Record business costs on the left or clear your filters.
              </p>
            </div>
          ) : (
            <>
              <div className="divide-y divide-[#F0F0F0]">
                {paginatedExpenses.map((exp) => {
                const expYear = Number((exp.expenseDate || '').slice(0, 4));
                const expLocked = Number.isFinite(expYear) && confirmedYearSet.has(expYear);
                const hasPop = Boolean(exp.popFileName || exp.popUrl);
                const isUploadingQuickPop = uploadingQuickPopId === exp.id;
                return (
                  <div
                    key={exp.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAFAFB]"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#0A0A0A]">{exp.title}</span>
                        <span className="text-[11px] font-semibold text-[#525252]">
                          · {exp.category}
                        </span>
                        {exp.statutoryTemplateId && (
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#A16207]">
                            · Statutory
                          </span>
                        )}
                        {expLocked && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-[#166534]">
                            <Lock className="w-3 h-3" />
                            <span>Finalised</span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#525252]">
                        <span
                          className={
                            exp.branchScope === 'mhlaleni' ? 'font-semibold text-[#B45309]' : ''
                          }
                        >
                          {formatExpenseBranchLabel(exp.branchScope)}
                        </span>
                        {' · '}
                        {exp.paymentMethod.toUpperCase()}
                        {' · '}
                        <span className="tabular-nums">{exp.expenseDate}</span>
                        {exp.vendor ? ` · ${exp.vendor}` : ''}
                        {exp.reference ? ` · Ref: ${exp.reference}` : ''}
                      </p>
                      {exp.notes && <p className="text-[11px] text-[#737373]">{exp.notes}</p>}
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                      <span className="text-sm font-bold text-[#0A0A0A] tabular-nums">
                        {formatPrice(exp.amount)}
                      </span>

                      {hasPop ? (
                        <button
                          type="button"
                          onClick={() => setViewingPopExpense(exp)}
                          title={
                            exp.popFileName
                              ? `View receipt: ${exp.popFileName}`
                              : 'View Proof of Payment'
                          }
                          className="px-2.5 py-1 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534] hover:bg-[#DCFCE7] text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          {exp.popFileType === 'application/pdf' ? (
                            <FileText className="w-3.5 h-3.5" />
                          ) : (
                            <FileImage className="w-3.5 h-3.5" />
                          )}
                          <span>POP</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={expLocked || isUploadingQuickPop}
                          title={
                            expLocked
                              ? `${expYear} expenses are finalised`
                              : 'Attach receipt or Proof of Payment'
                          }
                          onClick={() => {
                            setQuickPopTargetExpense(exp);
                            quickPopInputRef.current?.click();
                          }}
                          aria-label={`Attach receipt to ${exp.title}`}
                          className="p-1.5 rounded-lg text-[#737373] hover:text-[#0A0A0A] hover:bg-[#F4F4F5] disabled:opacity-35 disabled:cursor-not-allowed"
                        >
                          {isUploadingQuickPop ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Paperclip className="w-4 h-4" />
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={expLocked}
                        title={expLocked ? `${expYear} expenses are finalised` : 'Edit expense'}
                        onClick={() => startEdit(exp)}
                        aria-label={`Edit ${exp.title}`}
                        className="p-1.5 rounded-lg text-[#525252] hover:text-[#0A0A0A] hover:bg-[#F4F4F5] disabled:opacity-35 disabled:cursor-not-allowed"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>

                      {confirmDeleteId === exp.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await deleteBusinessExpense(exp.id);
                                setConfirmDeleteId(null);
                                onNotify('Expense Deleted', `${exp.title} removed.`);
                              } catch (err) {
                                onNotify(
                                  'Delete Blocked',
                                  err instanceof Error ? err.message : 'Unable to delete expense.'
                                );
                                setConfirmDeleteId(null);
                              }
                            }}
                            className="px-2 py-1 rounded-lg bg-[#DC2626] text-white text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <Check className="w-3 h-3" />
                            <span>Confirm</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 rounded-lg border border-[#D4D4D4] text-[11px] font-semibold"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={expLocked}
                          title={expLocked ? `${expYear} expenses are finalised` : 'Delete expense'}
                          onClick={() => setConfirmDeleteId(exp.id)}
                          aria-label={`Delete ${exp.title}`}
                          className="p-1.5 rounded-lg text-[#737373] hover:text-[#DC2626] hover:bg-[#FEE2E2]/40 disabled:opacity-35 disabled:cursor-not-allowed"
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
                currentPage={safeExpensesPage}
                totalItems={filteredExpenses.length}
                pageSize={expensesPageSize}
                onPageChange={setExpensesPage}
                itemLabel="expenses"
                pageSizeOptions={[25, 50, 100]}
                onPageSizeChange={setExpensesPageSize}
              />
            </>
          )}
        </div>
      </div>

      {/* Year-End Expense Review & Finalisation */}
      <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E5E5] pb-3.5">
          <div>
            <h3 className="text-sm font-bold text-[#0A0A0A] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0A0A0A]" />
              <span>Year-End Expense Confirmation &amp; Finalisation</span>
            </h3>
            <p className="text-xs text-[#525252]">
              After year-end, review all Q1–Q4 expenses for a year and confirm them before closing
              your annual books.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <label
              htmlFor="review-expense-year"
              className="text-[11px] font-semibold uppercase tracking-wider text-[#525252]"
            >
              Financial Year
            </label>
            <select
              id="review-expense-year"
              value={reviewYear}
              onChange={(e) => setReviewYear(Number(e.target.value))}
              className="px-3 py-1.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs font-bold text-[#0A0A0A]"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y} {confirmedYearSet.has(y) ? '— Confirmed' : '— Open'}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <div className="bg-[#F6F6F7] border border-[#E5E5E5] rounded-xl p-3">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
              Q1 (Jan–Mar)
            </span>
            <span className="text-sm font-bold text-[#0A0A0A] tabular-nums">
              {formatPrice(reviewYearSummary.quarters[0])}
            </span>
          </div>
          <div className="bg-[#F6F6F7] border border-[#E5E5E5] rounded-xl p-3">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
              Q2 (Apr–Jun)
            </span>
            <span className="text-sm font-bold text-[#0A0A0A] tabular-nums">
              {formatPrice(reviewYearSummary.quarters[1])}
            </span>
          </div>
          <div className="bg-[#F6F6F7] border border-[#E5E5E5] rounded-xl p-3">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
              Q3 (Jul–Sep)
            </span>
            <span className="text-sm font-bold text-[#0A0A0A] tabular-nums">
              {formatPrice(reviewYearSummary.quarters[2])}
            </span>
          </div>
          <div className="bg-[#F6F6F7] border border-[#E5E5E5] rounded-xl p-3">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
              Q4 (Oct–Dec)
            </span>
            <span className="text-sm font-bold text-[#0A0A0A] tabular-nums">
              {formatPrice(reviewYearSummary.quarters[3])}
            </span>
          </div>
          <div
            className={`col-span-2 sm:col-span-1 rounded-xl p-3 border ${
              reviewYearSummary.isConfirmed
                ? 'bg-[#DCFCE7] border-[#BBF7D0]'
                : 'bg-[#FFFBEB] border-[#FDE68A]'
            }`}
          >
            <span
              className={`block text-[10px] font-semibold uppercase tracking-wider ${
                reviewYearSummary.isConfirmed ? 'text-[#166534]' : 'text-[#92400E]'
              }`}
            >
              {reviewYear} Total ({reviewYearSummary.count} items)
            </span>
            <span
              className={`text-sm font-bold tabular-nums ${
                reviewYearSummary.isConfirmed ? 'text-[#166534]' : 'text-[#92400E]'
              }`}
            >
              {formatPrice(reviewYearSummary.total)}
            </span>
          </div>
        </div>

        {reviewYearSummary.isConfirmed && reviewYearSummary.closure ? (
          <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5 text-xs text-[#166534]">
              <p className="font-bold flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                <span>{reviewYear} Expenses Confirmed &amp; Locked</span>
              </p>
              <p>
                Finalised on{' '}
                {reviewYearSummary.closure.confirmedAtMs
                  ? new Date(reviewYearSummary.closure.confirmedAtMs).toLocaleDateString()
                  : 'recorded date'}{' '}
                by {reviewYearSummary.closure.confirmedByEmail || 'owner'} (
                {reviewYearSummary.closure.confirmedCount} entries ·{' '}
                {formatPrice(reviewYearSummary.closure.confirmedTotalAmount)}).
              </p>
              {reviewYearSummary.closure.note && (
                <p className="text-[11px] italic">Note: {reviewYearSummary.closure.note}</p>
              )}
            </div>
            <button
              type="button"
              disabled={confirmingClosure}
              onClick={handleReopenYear}
              className="px-4 py-2 rounded-xl border border-[#166534] bg-white hover:bg-[#DCFCE7] text-[#166534] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>{confirmingClosure ? 'Updating...' : `Reopen ${reviewYear}`}</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <input
              type="text"
              maxLength={400}
              value={closureNote}
              onChange={(e) => setClosureNote(e.target.value)}
              placeholder={`Confirmation note for ${reviewYear} (optional, e.g. Reviewed all receipts)`}
              className="flex-1 px-3.5 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs"
            />
            <button
              type="button"
              disabled={confirmingClosure}
              onClick={handleConfirmYear}
              className="px-4 py-2.5 rounded-xl bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-45 text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <Lock className="w-3.5 h-3.5 text-[#FACC15]" />
              <span>
                {confirmingClosure
                  ? 'Confirming...'
                  : `Confirm & Finalise ${reviewYear} Expenses`}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Arabian Perfume Hut Expenses Import Modal */}
      <ArabianExpensesImportModal
        open={importModalOpen}
        existingCount={businessExpenses.length}
        onClose={() => setImportModalOpen(false)}
        onImport={importBusinessExpenses}
        onNotify={onNotify}
      />

      {/* In-App Receipt / Proof of Payment Viewer Modal */}
      {viewingPopExpense && (viewingPopExpense.popFileName || viewingPopExpense.popUrl) && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setViewingPopExpense(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Receipt and Proof of Payment Viewer"
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-[#E5E5E5] rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl"
          >
            <div className="px-5 py-3.5 bg-[#0A0A0A] text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold truncate">{viewingPopExpense.title}</h3>
                <p className="text-[11px] text-white/70">
                  {formatPrice(viewingPopExpense.amount)} · {viewingPopExpense.expenseDate} ·{' '}
                  {formatExpenseBranchLabel(viewingPopExpense.branchScope)}
                  {viewingPopExpense.popFileName ? ` · ${viewingPopExpense.popFileName}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingPopExpense(null)}
                aria-label="Close receipt viewer"
                className="p-1.5 text-white/70 hover:text-white rounded-full"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex-1 bg-[#F6F6F7] flex flex-col items-center justify-center gap-3 min-h-[260px]">
              {viewingPopExpense.popFileName ? (
                loadingPopFile ? (
                  <div className="py-12 flex flex-col items-center gap-2 text-xs text-[#525252]">
                    <Loader2 className="w-6 h-6 animate-spin text-[#0A0A0A]" />
                    <span>Loading attached receipt...</span>
                  </div>
                ) : loadedPopFile ? (
                  loadedPopFile.mimeType === 'application/pdf' ? (
                    <iframe
                      src={loadedPopFile.dataUrl}
                      title={loadedPopFile.fileName}
                      className="w-full h-[62vh] rounded-xl border border-[#E5E5E5] bg-white"
                    />
                  ) : (
                    <img
                      src={loadedPopFile.dataUrl}
                      alt={`Receipt for ${viewingPopExpense.title}`}
                      className="max-h-[64vh] w-auto object-contain rounded-xl border border-[#E5E5E5] bg-white"
                    />
                  )
                ) : (
                  <p className="text-xs text-[#737373]">Receipt file not found.</p>
                )
              ) : viewingPopExpense.popUrl ? (
                <img
                  src={viewingPopExpense.popUrl}
                  alt={`Proof of payment for ${viewingPopExpense.title}`}
                  className="max-h-[64vh] w-auto object-contain rounded-xl border border-[#E5E5E5] bg-white"
                />
              ) : null}

              {viewingPopExpense.notes && (
                <p className="text-xs text-[#525252] text-center max-w-lg">
                  {viewingPopExpense.notes}
                </p>
              )}
            </div>

            <div className="px-5 py-3 bg-white border-t border-[#E5E5E5] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {loadedPopFile && (
                  <a
                    href={loadedPopFile.dataUrl}
                    download={loadedPopFile.fileName}
                    className="px-3.5 py-2 rounded-full border border-[#D4D4D4] hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </a>
                )}
                {!viewingPopExpense.popFileName && viewingPopExpense.popUrl && (
                  <a
                    href={viewingPopExpense.popUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 rounded-full border border-[#D4D4D4] hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Original File</span>
                  </a>
                )}
                {!confirmedYearSet.has(Number((viewingPopExpense.expenseDate || '').slice(0, 4))) && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickPopTargetExpense(viewingPopExpense);
                        quickPopInputRef.current?.click();
                      }}
                      className="px-3.5 py-2 rounded-full border border-[#D4D4D4] hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Replace</span>
                    </button>
                    {viewingPopExpense.popFileName && (
                      <button
                        type="button"
                        disabled={deletingPop}
                        onClick={() => handleDeleteUploadedPop(viewingPopExpense)}
                        className="px-3.5 py-2 rounded-full border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] text-xs font-semibold text-[#DC2626] inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{deletingPop ? 'Removing...' : 'Remove'}</span>
                      </button>
                    )}
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setViewingPopExpense(null)}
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
