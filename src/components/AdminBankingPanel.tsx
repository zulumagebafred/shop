import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Edit3,
  Landmark,
  Plus,
  Search,
  Trash2,
  Vault,
  X,
} from 'lucide-react';
import { formatPrice, siteConfig } from '../config/siteConfig';
import { useStore } from '../context/StoreContext';
import { AdminPaginationBar, paginateItems } from './AdminPaginationBar';
import {
  BankAccount,
  BankAccountType,
  BankTxType,
  FinancePaymentMethod,
  FinanceScope,
} from '../types/fragrance';

interface AdminBankingPanelProps {
  onNotify: (title: string, subtitle: string) => void;
}

const ACCOUNT_TYPE_LABELS: Record<BankAccountType, string> = {
  savings: 'Savings Account',
  checking: 'Business Checking',
  'momo-vault': 'MoMo Vault',
  'cash-safe': 'Cash Safe',
};

const TX_TYPE_LABELS: Record<BankTxType, string> = {
  deposit: 'Deposit',
  'transfer-in': 'Savings Transfer In',
  withdrawal: 'Withdrawal',
};

function getTodayDateString(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const AdminBankingPanel: React.FC<AdminBankingPanelProps> = ({ onNotify }) => {
  const {
    bankAccounts,
    bankTransactions,
    saveBankAccount,
    deleteBankAccount,
    recordBankTransaction,
    deleteBankTransaction,
  } = useStore();

  // Account Form State
  const [accountFormOpen, setAccountFormOpen] = useState(false);
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [bankName, setBankName] = useState('');
  const [accountLabel, setAccountLabel] = useState('');
  const [accountNumberMasked, setAccountNumberMasked] = useState('');
  const [accountType, setAccountType] = useState<BankAccountType>('savings');
  const [openingBalanceInput, setOpeningBalanceInput] = useState('0');
  const [accountActive, setAccountActive] = useState(true);
  const [savingAccount, setSavingAccount] = useState(false);
  const [confirmDeleteAccountId, setConfirmDeleteAccountId] = useState<string | null>(null);

  // Transaction Form State
  const [txAccountId, setTxAccountId] = useState('');
  const [txType, setTxType] = useState<BankTxType>('deposit');
  const [txAmountInput, setTxAmountInput] = useState('');
  const [txBranchScope, setTxBranchScope] = useState<FinanceScope>('manzini');
  const [txSourceMethod, setTxSourceMethod] = useState<FinancePaymentMethod>('cash');
  const [txDate, setTxDate] = useState(getTodayDateString());
  const [txReference, setTxReference] = useState('');
  const [txNote, setTxNote] = useState('');
  const [submittingTx, setSubmittingTx] = useState(false);

  // Ledger Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [filterAccountId, setFilterAccountId] = useState('all');
  const [filterType, setFilterType] = useState<'all' | BankTxType>('all');
  const [filterScope, setFilterScope] = useState<'all' | FinanceScope>('all');
  const [txPage, setTxPage] = useState(1);
  const [txPageSize, setTxPageSize] = useState(25);
  const [confirmDeleteTxId, setConfirmDeleteTxId] = useState<string | null>(null);

  const currentMonthYm = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }, []);

  // Compute live balance per account
  const accountsWithBalance = useMemo(() => {
    return bankAccounts.map((acc) => {
      let deposits = 0;
      let withdrawals = 0;
      for (const tx of bankTransactions) {
        if (tx.accountId !== acc.id) continue;
        if (tx.type === 'withdrawal') withdrawals += tx.amount;
        else deposits += tx.amount;
      }
      return {
        ...acc,
        deposits,
        withdrawals,
        currentBalance: acc.openingBalance + deposits - withdrawals,
      };
    });
  }, [bankAccounts, bankTransactions]);

  const summary = useMemo(() => {
    const totalSaved = accountsWithBalance
      .filter((a) => a.active)
      .reduce((acc, a) => acc + a.currentBalance, 0);

    let monthDeposited = 0;
    let monthWithdrawn = 0;
    for (const tx of bankTransactions) {
      const ym = tx.txDate?.slice(0, 7) || '';
      if (ym !== currentMonthYm) continue;
      if (tx.type === 'withdrawal') monthWithdrawn += tx.amount;
      else monthDeposited += tx.amount;
    }

    return {
      totalSaved,
      monthDeposited,
      monthWithdrawn,
      activeCount: bankAccounts.filter((a) => a.active).length,
    };
  }, [accountsWithBalance, bankTransactions, bankAccounts, currentMonthYm]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bankTransactions.filter((tx) => {
      if (filterAccountId !== 'all' && tx.accountId !== filterAccountId) return false;
      if (filterType !== 'all' && tx.type !== filterType) return false;
      if (filterScope !== 'all' && tx.branchScope !== filterScope) return false;
      if (!q) return true;
      return (
        tx.accountLabel.toLowerCase().includes(q) ||
        tx.reference.toLowerCase().includes(q) ||
        tx.note.toLowerCase().includes(q)
      );
    });
  }, [bankTransactions, filterAccountId, filterType, filterScope, searchQuery]);

  useEffect(() => {
    setTxPage(1);
  }, [filterAccountId, filterType, filterScope, searchQuery]);

  const {
    pageItems: paginatedTransactions,
    safePage: safeTxPage,
  } = useMemo(
    () => paginateItems(filteredTransactions, txPage, txPageSize),
    [filteredTransactions, txPage, txPageSize]
  );

  const resetAccountForm = () => {
    setEditingAccountId(null);
    setBankName('');
    setAccountLabel('');
    setAccountNumberMasked('');
    setAccountType('savings');
    setOpeningBalanceInput('0');
    setAccountActive(true);
  };

  const openEditAccount = (acc: BankAccount) => {
    setEditingAccountId(acc.id);
    setBankName(acc.bankName);
    setAccountLabel(acc.accountLabel);
    setAccountNumberMasked(acc.accountNumberMasked);
    setAccountType(acc.accountType);
    setOpeningBalanceInput(String(acc.openingBalance));
    setAccountActive(acc.active);
    setAccountFormOpen(true);
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankName.trim() || !accountLabel.trim()) {
      onNotify('Missing Details', 'Enter both Bank/Vault Name and Account Label.');
      return;
    }

    setSavingAccount(true);
    try {
      const savedId = await saveBankAccount(
        {
          bankName: bankName.trim(),
          accountLabel: accountLabel.trim(),
          accountNumberMasked: accountNumberMasked.trim(),
          accountType,
          openingBalance: Math.max(0, Number(openingBalanceInput) || 0),
          active: accountActive,
        },
        editingAccountId || undefined
      );
      if (!txAccountId) setTxAccountId(savedId);
      onNotify(
        editingAccountId ? 'Account Updated' : 'Account Added',
        `${accountLabel.trim()} (${bankName.trim()}) saved.`
      );
      resetAccountForm();
      setAccountFormOpen(false);
    } catch (err) {
      onNotify(
        'Failed to Save Account',
        err instanceof Error ? err.message : 'Please verify your account fields.'
      );
    } finally {
      setSavingAccount(false);
    }
  };

  const effectiveTxAccountId = txAccountId || bankAccounts.find((a) => a.active)?.id || '';

  const handleRecordTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveTxAccountId) {
      onNotify('Create Account First', 'Add a bank account, MoMo vault, or cash safe first.');
      setAccountFormOpen(true);
      return;
    }
    const amt = Number(txAmountInput) || 0;
    if (amt <= 0) {
      onNotify('Invalid Amount', 'Enter a deposit or withdrawal amount greater than zero.');
      return;
    }

    setSubmittingTx(true);
    try {
      await recordBankTransaction({
        accountId: effectiveTxAccountId,
        type: txType,
        amount: amt,
        branchScope: txBranchScope,
        sourceMethod: txSourceMethod,
        reference: txReference.trim(),
        note: txNote.trim(),
        txDate: txDate || getTodayDateString(),
      });
      onNotify(
        `${TX_TYPE_LABELS[txType]} Recorded`,
        `${formatPrice(amt)} logged cleanly.`
      );
      setTxAmountInput('');
      setTxReference('');
      setTxNote('');
    } catch (err) {
      onNotify(
        'Transaction Failed',
        err instanceof Error ? err.message : 'Could not save banking entry.'
      );
    } finally {
      setSubmittingTx(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#0A0A0A] text-white rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/70">
            Total Banked & Saved
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[#FACC15] tabular-nums">
            {formatPrice(summary.totalSaved)}
          </p>
          <p className="text-[11px] text-white/75 mt-0.5">
            Across {summary.activeCount} active {summary.activeCount === 1 ? 'account' : 'accounts'}
          </p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
            Deposited This Month
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[#15803D] tabular-nums">
            {formatPrice(summary.monthDeposited)}
          </p>
          <p className="text-[11px] text-[#525252] mt-0.5">{currentMonthYm}</p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
            Withdrawn This Month
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[#0A0A0A] tabular-nums">
            {formatPrice(summary.monthWithdrawn)}
          </p>
          <p className="text-[11px] text-[#525252] mt-0.5">{currentMonthYm}</p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
            Net Monthly Cash Flow
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[#0A0A0A] tabular-nums">
            {formatPrice(summary.monthDeposited - summary.monthWithdrawn)}
          </p>
          <p className="text-[11px] text-[#525252] mt-0.5">Deposits minus withdrawals</p>
        </div>
      </div>

      {/* Bank & Savings Accounts Section */}
      <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#0A0A0A]">
              Business Accounts & Savings Vaults
            </h3>
            <p className="text-xs text-[#737373]">
              Track where business money is saved (FNB, Nedbank, Standard Bank, MoMo Vault, Shop Cash Safe).
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (accountFormOpen) {
                resetAccountForm();
                setAccountFormOpen(false);
              } else {
                resetAccountForm();
                setAccountFormOpen(true);
              }
            }}
            className="px-4 py-2 rounded-xl bg-[#0A0A0A] text-white hover:bg-[#262626] text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {accountFormOpen ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{accountFormOpen ? 'Close Form' : 'Add Bank Account'}</span>
          </button>
        </div>

        {accountFormOpen && (
          <form
            onSubmit={handleSaveAccount}
            className="border border-[#E5E5E5] bg-[#FAFAFB] rounded-xl p-4 space-y-3"
          >
            <p className="text-xs font-bold uppercase tracking-wider text-[#0A0A0A]">
              {editingAccountId ? 'Edit Account Details' : 'New Bank or Savings Account'}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  Bank / Institution Name
                </label>
                <input
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="e.g. FNB Eswatini / MTN MoMo"
                  required
                  className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  Account Label
                </label>
                <input
                  type="text"
                  value={accountLabel}
                  onChange={(e) => setAccountLabel(e.target.value)}
                  placeholder="e.g. Business Savings / Manzini Safe"
                  required
                  className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  Account Type
                </label>
                <select
                  value={accountType}
                  onChange={(e) => setAccountType(e.target.value as BankAccountType)}
                  className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:border-[#0A0A0A]"
                >
                  <option value="savings">Savings Account</option>
                  <option value="checking">Business Checking</option>
                  <option value="momo-vault">MoMo Vault</option>
                  <option value="cash-safe">Cash Safe</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  Last 4 Digits / Masked Ref
                </label>
                <input
                  type="text"
                  value={accountNumberMasked}
                  onChange={(e) => setAccountNumberMasked(e.target.value)}
                  placeholder="e.g. **** 4821"
                  className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  Opening Balance ({siteConfig.currency.symbol})
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={openingBalanceInput}
                  onChange={(e) => setOpeningBalanceInput(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-sm font-semibold tabular-nums focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div className="flex items-end pb-1">
                <label className="flex items-center gap-2 text-xs font-semibold text-[#0A0A0A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={accountActive}
                    onChange={(e) => setAccountActive(e.target.checked)}
                    className="w-4 h-4 accent-[#0A0A0A]"
                  />
                  <span>Active account</span>
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  resetAccountForm();
                  setAccountFormOpen(false);
                }}
                className="px-4 py-2 rounded-xl border border-[#D4D4D4] text-xs font-semibold text-[#525252]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingAccount}
                className="px-5 py-2 rounded-xl bg-[#0A0A0A] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-50"
              >
                {savingAccount ? 'Saving...' : editingAccountId ? 'Update Account' : 'Save Account'}
              </button>
            </div>
          </form>
        )}

        {accountsWithBalance.length === 0 ? (
          <div className="border border-dashed border-[#D4D4D4] rounded-xl py-8 px-4 text-center space-y-2">
            <Vault className="w-7 h-7 mx-auto text-[#737373]" />
            <p className="text-sm font-bold text-[#0A0A0A]">No Bank or Savings Accounts Yet</p>
            <p className="text-xs text-[#737373] max-w-md mx-auto">
              Add your business bank accounts, MoMo vault, or cash safe to track where daily sales money is deposited and saved.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {accountsWithBalance.map((acc) => (
              <div
                key={acc.id}
                className={`border rounded-xl p-4 flex flex-col justify-between gap-3 ${
                  acc.active ? 'border-[#E5E5E5] bg-white' : 'border-[#E5E5E5] bg-[#F5F5F5] opacity-75'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
                      {acc.bankName} · {ACCOUNT_TYPE_LABELS[acc.accountType]}
                    </p>
                    <h4 className="text-sm font-bold text-[#0A0A0A] mt-0.5">
                      {acc.accountLabel}
                      {acc.accountNumberMasked ? (
                        <span className="ml-1.5 text-xs font-mono font-normal text-[#737373]">
                          {acc.accountNumberMasked}
                        </span>
                      ) : null}
                    </h4>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditAccount(acc)}
                      aria-label={`Edit ${acc.accountLabel}`}
                      className="p-1.5 rounded-lg text-[#525252] hover:text-[#0A0A0A] hover:bg-[#F4F4F5]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    {confirmDeleteAccountId === acc.id ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteBankAccount(acc.id);
                          setConfirmDeleteAccountId(null);
                          onNotify('Account Deleted', `${acc.accountLabel} removed.`);
                        }}
                        className="px-2 py-1 rounded-lg bg-[#DC2626] text-white text-[10px] font-bold"
                      >
                        Delete
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteAccountId(acc.id)}
                        aria-label={`Delete ${acc.accountLabel}`}
                        className="p-1.5 rounded-lg text-[#737373] hover:text-[#DC2626] hover:bg-[#FEE2E2]/40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="pt-2 border-t border-[#F0F0F0] flex items-end justify-between">
                  <div>
                    <p className="text-[11px] text-[#737373]">Current Balance</p>
                    <p className="text-lg font-bold text-[#0A0A0A] tabular-nums">
                      {formatPrice(acc.currentBalance)}
                    </p>
                  </div>
                  <p className="text-[11px] text-[#525252] tabular-nums text-right">
                    +{formatPrice(acc.deposits)} in
                    <br />-{formatPrice(acc.withdrawals)} out
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Record Deposit / Transfer / Withdrawal + Ledger */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleRecordTx}
          className="xl:col-span-5 bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-[#0A0A0A]">Record Deposit / Transfer</h3>
              <p className="text-xs text-[#737373]">
                Log shop cash banked, savings deposits, or withdrawals.
              </p>
            </div>
            <Landmark className="w-5 h-5 text-[#0A0A0A]" />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
              Destination / Source Account
            </label>
            <select
              value={effectiveTxAccountId}
              onChange={(e) => setTxAccountId(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-white border border-[#D4D4D4] rounded-xl text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            >
              {bankAccounts.length === 0 ? (
                <option value="">Add a bank account above first</option>
              ) : (
                bankAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.accountLabel} ({acc.bankName})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'deposit', label: 'Deposit' },
                { id: 'transfer-in', label: 'Save Transfer' },
                { id: 'withdrawal', label: 'Withdrawal' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTxType(opt.id)}
                className={`py-2 px-2 rounded-xl text-xs font-semibold border transition-colors ${
                  txType === opt.id
                    ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                    : 'bg-white text-[#525252] border-[#D4D4D4]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                Amount ({siteConfig.currency.symbol})
              </label>
              <input
                type="number"
                min={0.01}
                step="0.01"
                value={txAmountInput}
                onChange={(e) => setTxAmountInput(e.target.value)}
                placeholder="0.00"
                required
                className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm font-bold tabular-nums focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                Date
              </label>
              <input
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="w-full px-3 py-2.5 bg-white border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                Shop / Branch Origin
              </label>
              <select
                value={txBranchScope}
                onChange={(e) => setTxBranchScope(e.target.value as FinanceScope)}
                className="w-full px-3.5 py-2.5 bg-white border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:border-[#0A0A0A]"
              >
                <option value="manzini">Manzini Shop</option>
                <option value="mbabane">Mbabane Shop</option>
                <option value="shared">Shared / Business</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                Payment Source
              </label>
              <select
                value={txSourceMethod}
                onChange={(e) => setTxSourceMethod(e.target.value as FinancePaymentMethod)}
                className="w-full px-3.5 py-2.5 bg-white border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:border-[#0A0A0A]"
              >
                <option value="cash">Cash</option>
                <option value="momo">MoMo</option>
                <option value="card">Card Settlement</option>
                <option value="eft">EFT Transfer</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                Bank Slip / Ref
              </label>
              <input
                type="text"
                value={txReference}
                onChange={(e) => setTxReference(e.target.value)}
                placeholder="Optional slip number"
                className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                Note
              </label>
              <input
                type="text"
                value={txNote}
                onChange={(e) => setTxNote(e.target.value)}
                placeholder="e.g. Friday takings banked"
                className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submittingTx || bankAccounts.length === 0}
            className="w-full py-3 px-4 bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-50 rounded-xl text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>{submittingTx ? 'Recording...' : `Record ${TX_TYPE_LABELS[txType]}`}</span>
          </button>
        </form>

        {/* Banking Ledger */}
        <div className="xl:col-span-7 bg-white border border-[#E5E5E5] rounded-2xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#E5E5E5] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#0A0A0A]">Banking & Savings History</h3>
                <p className="text-xs text-[#737373]">
                  {filteredTransactions.length} of {bankTransactions.length} entries
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search reference, note..."
                  className="w-full pl-8 pr-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                />
              </div>

              <select
                value={filterAccountId}
                onChange={(e) => setFilterAccountId(e.target.value)}
                aria-label="Filter by account"
                className="px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs focus:outline-none focus:border-[#0A0A0A]"
              >
                <option value="all">All Accounts</option>
                {bankAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.accountLabel}
                  </option>
                ))}
              </select>

              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as 'all' | BankTxType)}
                aria-label="Filter by transaction type"
                className="px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs focus:outline-none focus:border-[#0A0A0A]"
              >
                <option value="all">All Types</option>
                <option value="deposit">Deposits</option>
                <option value="transfer-in">Savings Transfers</option>
                <option value="withdrawal">Withdrawals</option>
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
            </div>
          </div>

          {filteredTransactions.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <Landmark className="w-7 h-7 mx-auto text-[#737373]" />
              <p className="text-sm font-bold text-[#0A0A0A]">No Banking Records Yet</p>
              <p className="text-xs text-[#737373]">
                Log daily deposits, bankings, or savings transfers to keep clear cash records.
              </p>
            </div>
          ) : (
            <>
              <div className="divide-y divide-[#F0F0F0]">
                {paginatedTransactions.map((tx) => {
                const isWithdrawal = tx.type === 'withdrawal';
                return (
                  <div
                    key={tx.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAFAFB]"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          isWithdrawal
                            ? 'bg-[#FEE2E2] text-[#991B1B]'
                            : 'bg-[#DCFCE7] text-[#166534]'
                        }`}
                      >
                        {isWithdrawal ? (
                          <ArrowUpRight className="w-4 h-4" />
                        ) : (
                          <ArrowDownLeft className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-bold text-[#0A0A0A] truncate">
                          {tx.accountLabel} · {TX_TYPE_LABELS[tx.type]}
                        </p>
                        <p className="text-xs text-[#525252]">
                          {tx.branchScope === 'manzini'
                            ? 'Manzini'
                            : tx.branchScope === 'mbabane'
                              ? 'Mbabane'
                              : 'Shared'}
                          {' · '}
                          {tx.sourceMethod.toUpperCase()}
                          {' · '}
                          <span className="tabular-nums">{tx.txDate}</span>
                          {tx.reference ? ` · Ref: ${tx.reference}` : ''}
                        </p>
                        {tx.note && <p className="text-[11px] text-[#737373]">{tx.note}</p>}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <span
                        className={`text-sm font-bold tabular-nums ${
                          isWithdrawal ? 'text-[#DC2626]' : 'text-[#15803D]'
                        }`}
                      >
                        {isWithdrawal ? '-' : '+'}
                        {formatPrice(tx.amount)}
                      </span>

                      {confirmDeleteTxId === tx.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteBankTransaction(tx.id);
                              setConfirmDeleteTxId(null);
                              onNotify('Entry Removed', 'Banking record deleted.');
                            }}
                            className="px-2 py-1 rounded-lg bg-[#DC2626] text-white text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <Check className="w-3 h-3" />
                            <span>Confirm</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTxId(null)}
                            className="px-2 py-1 rounded-lg border border-[#D4D4D4] text-[11px] font-semibold"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTxId(tx.id)}
                          aria-label="Delete banking transaction"
                          className="p-1.5 rounded-lg text-[#737373] hover:text-[#DC2626] hover:bg-[#FEE2E2]/40"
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
                currentPage={safeTxPage}
                totalItems={filteredTransactions.length}
                pageSize={txPageSize}
                onPageChange={setTxPage}
                itemLabel="transactions"
                pageSizeOptions={[25, 50, 100]}
                onPageSizeChange={setTxPageSize}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
};
