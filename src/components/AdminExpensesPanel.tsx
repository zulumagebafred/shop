import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  Edit3,
  Plus,
  Receipt,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { formatPrice, siteConfig } from '../config/siteConfig';
import { useStore } from '../context/StoreContext';
import {
  BusinessExpense,
  ExpenseCategory,
  FinancePaymentMethod,
  FinanceScope,
} from '../types/fragrance';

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

function getTodayDateString(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const AdminExpensesPanel: React.FC<AdminExpensesPanelProps> = ({ onNotify }) => {
  const { businessExpenses, saveBusinessExpense, deleteBusinessExpense } = useStore();

  // Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Rent & Utilities');
  const [amountInput, setAmountInput] = useState('');
  const [branchScope, setBranchScope] = useState<FinanceScope>('manzini');
  const [paymentMethod, setPaymentMethod] = useState<FinancePaymentMethod>('cash');
  const [vendor, setVendor] = useState('');
  const [reference, setReference] = useState('');
  const [expenseDate, setExpenseDate] = useState(getTodayDateString());
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<'all' | ExpenseCategory>('all');
  const [filterScope, setFilterScope] = useState<'all' | FinanceScope>('all');
  const [filterMonth, setFilterMonth] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const currentMonthYm = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }, []);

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
      await saveBusinessExpense(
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
      onNotify(
        editingId ? 'Expense Updated' : 'Expense Recorded',
        `${title.trim()} (${formatPrice(amount)}) saved.`
      );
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
            Filtered View Total
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[#0A0A0A] tabular-nums">
            {formatPrice(stats.filteredTotal)}
          </p>
          <p className="text-[11px] text-[#525252] mt-0.5">
            {filteredExpenses.length} matching entries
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

      {/* Category Breakdown Bars */}
      {stats.sortedCategories.length > 0 && (
        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#0A0A0A]">
            Spending by Category
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {stats.sortedCategories.slice(0, 6).map(([catName, catAmount]) => {
              const pct =
                stats.totalAll > 0 ? Math.round((catAmount / stats.totalAll) * 100) : 0;
              return (
                <div key={catName} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#0A0A0A] truncate">{catName}</span>
                    <span className="font-bold text-[#0A0A0A] tabular-nums shrink-0 ml-2">
                      {formatPrice(catAmount)} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 bg-[#F4F4F5] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0A0A0A] rounded-full"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Form */}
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
                Log rent, electricity, packaging, deliveries, marketing, or bills.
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
                onChange={(e) => setBranchScope(e.target.value as FinanceScope)}
                className="w-full px-3 py-2.5 bg-white border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:border-[#0A0A0A]"
              >
                <option value="manzini">Manzini</option>
                <option value="mbabane">Mbabane</option>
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
                className="w-full px-3 py-2.5 bg-white border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:border-[#0A0A0A]"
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
                className="w-full px-3 py-2.5 bg-white border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:border-[#0A0A0A]"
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

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 px-4 bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-50 rounded-xl text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>
              {submitting ? 'Saving...' : editingId ? 'Update Expense' : 'Save Expense'}
            </span>
          </button>
        </form>

        {/* Ledger */}
        <div className="xl:col-span-7 bg-white border border-[#E5E5E5] rounded-2xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#E5E5E5] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#0A0A0A]">Expenses Ledger</h3>
                <p className="text-xs text-[#737373]">
                  {filteredExpenses.length} of {businessExpenses.length} expenses
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-3 py-1.5 rounded-xl border border-[#D4D4D4] hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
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
                onChange={(e) => setFilterScope(e.target.value as 'all' | FinanceScope)}
                aria-label="Filter by shop"
                className="px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs focus:outline-none focus:border-[#0A0A0A]"
              >
                <option value="all">All Shops</option>
                <option value="manzini">Manzini</option>
                <option value="mbabane">Mbabane</option>
                <option value="shared">Shared</option>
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
            <div className="divide-y divide-[#F0F0F0]">
              {filteredExpenses.map((exp) => (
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
                    </div>
                    <p className="text-xs text-[#525252]">
                      {exp.branchScope === 'manzini'
                        ? 'Manzini'
                        : exp.branchScope === 'mbabane'
                          ? 'Mbabane'
                          : 'Shared'}
                      {' · '}
                      {exp.paymentMethod.toUpperCase()}
                      {' · '}
                      <span className="tabular-nums">{exp.expenseDate}</span>
                      {exp.vendor ? ` · ${exp.vendor}` : ''}
                      {exp.reference ? ` · Ref: ${exp.reference}` : ''}
                    </p>
                    {exp.notes && <p className="text-[11px] text-[#737373]">{exp.notes}</p>}
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                    <span className="text-sm font-bold text-[#0A0A0A] tabular-nums">
                      {formatPrice(exp.amount)}
                    </span>

                    <button
                      type="button"
                      onClick={() => startEdit(exp)}
                      aria-label={`Edit ${exp.title}`}
                      className="p-1.5 rounded-lg text-[#525252] hover:text-[#0A0A0A] hover:bg-[#F4F4F5]"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>

                    {confirmDeleteId === exp.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteBusinessExpense(exp.id);
                            setConfirmDeleteId(null);
                            onNotify('Expense Deleted', `${exp.title} removed.`);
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
                        onClick={() => setConfirmDeleteId(exp.id)}
                        aria-label={`Delete ${exp.title}`}
                        className="p-1.5 rounded-lg text-[#737373] hover:text-[#DC2626] hover:bg-[#FEE2E2]/40"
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
    </div>
  );
};
