import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  Database,
  Eye,
  EyeOff,
  FileImage,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { formatPrice } from '../config/siteConfig';
import { PosPaymentMethod, PosSale, SaleBranchId } from '../types/fragrance';
import {
  MappedSalesSummary,
  fetchAndMapArabianSales,
  formatSaleBranchLabel,
  getArabianHutCurrentUser,
  parseArabianSalesJson,
  signInArabianHutWithEmail,
  signInArabianHutWithGoogle,
  signOutArabianHut,
  subscribeArabianHutAuth,
} from '../utils/arabianSalesImport';
import { formatWhatsAppDisplay } from '../utils/whatsapp';

interface ArabianSalesImportModalProps {
  open: boolean;
  existingCount: number;
  onClose: () => void;
  onImport: (
    sales: PosSale[],
    options?: {
      mode?: 'merge' | 'overwrite';
      sourceLabel?: string;
      onProgress?: (written: number, total: number) => void;
    }
  ) => Promise<{
    importedCount: number;
    updatedCount: number;
    deletedCount: number;
  }>;
  onNotify: (title: string, message: string) => void;
}

export const ArabianSalesImportModal: React.FC<ArabianSalesImportModalProps> = ({
  open,
  existingCount,
  onClose,
  onImport,
  onNotify,
}) => {
  const [sourceUser, setSourceUser] = useState<User | null>(() =>
    getArabianHutCurrentUser()
  );
  const [authMethod, setAuthMethod] = useState<'google' | 'email' | 'json'>('google');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);

  const [jsonInput, setJsonInput] = useState('');
  const [fetching, setFetching] = useState(false);
  const [summary, setSummary] = useState<MappedSalesSummary | null>(null);
  const [previewBranchFilter, setPreviewBranchFilter] = useState<'all' | SaleBranchId>('all');
  const [previewPaymentFilter, setPreviewPaymentFilter] = useState<'all' | PosPaymentMethod>('all');
  const [importMode, setImportMode] = useState<'merge' | 'overwrite'>('merge');
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{ written: number; total: number } | null>(
    null
  );
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const unsub = subscribeArabianHutAuth((u) => {
      setSourceUser(u);
    });
    return unsub;
  }, [open]);

  useEffect(() => {
    if (!open) {
      setErrorText(null);
      setConfirmOverwrite(false);
      setPreviewBranchFilter('all');
      setPreviewPaymentFilter('all');
      setImportProgress(null);
    }
  }, [open]);

  const filteredPreviewSales = useMemo(() => {
    if (!summary) return [];
    return summary.sales.filter((s) => {
      if (previewBranchFilter !== 'all' && s.branchId !== previewBranchFilter) return false;
      if (previewPaymentFilter !== 'all' && s.paymentMethod !== previewPaymentFilter) return false;
      return true;
    });
  }, [summary, previewBranchFilter, previewPaymentFilter]);

  const handleGoogleConnect = async () => {
    setErrorText(null);
    setAuthLoading(true);
    try {
      const signedIn = await signInArabianHutWithGoogle();
      setSourceUser(signedIn);
    } catch (err) {
      setErrorText(
        err instanceof Error
          ? err.message
          : 'Could not sign in to arabian-perfume-hut with Google.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleEmailConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    setAuthLoading(true);
    try {
      const signedIn = await signInArabianHutWithEmail(email, password);
      setSourceUser(signedIn);
      setPassword('');
    } catch (err) {
      setErrorText(
        err instanceof Error
          ? err.message
          : 'Could not sign in with that email and password.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleDisconnect = async () => {
    setErrorText(null);
    try {
      await signOutArabianHut();
      setSourceUser(null);
      setSummary(null);
      setConfirmOverwrite(false);
    } catch {
      // Ignore disconnect errors
    }
  };

  const handleFetchSales = async () => {
    setErrorText(null);
    setConfirmOverwrite(false);
    setPreviewBranchFilter('all');
    setPreviewPaymentFilter('all');
    setFetching(true);
    try {
      const result = await fetchAndMapArabianSales();
      if (result.totalDocs === 0) {
        setErrorText(
          'Connected successfully, but the Sales collection in arabian-perfume-hut returned 0 documents.'
        );
        setSummary(null);
      } else if (result.validCount === 0) {
        setErrorText(
          `Found ${result.totalDocs} document(s) in ${result.sourceCollection}, but none had valid items or totals.`
        );
        setSummary(null);
      } else {
        setSummary(result);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to read Sales collection.';
      setErrorText(
        msg.includes('permission') || msg.includes('Missing or insufficient')
          ? 'Permission denied reading Sales in arabian-perfume-hut. Make sure you signed in with an account authorized on that project.'
          : msg
      );
      setSummary(null);
    } finally {
      setFetching(false);
    }
  };

  const handleParseJson = () => {
    setErrorText(null);
    setConfirmOverwrite(false);
    setPreviewBranchFilter('all');
    setPreviewPaymentFilter('all');
    try {
      const result = parseArabianSalesJson(jsonInput);
      if (result.validCount === 0) {
        setErrorText('Parsed JSON successfully, but no valid sales records were found.');
        setSummary(null);
      } else {
        setSummary(result);
      }
    } catch (err) {
      setErrorText(
        err instanceof Error ? err.message : 'Invalid JSON format. Check and try again.'
      );
      setSummary(null);
    }
  };

  const handleRunImport = async () => {
    if (!summary || summary.sales.length === 0) return;
    if (importMode === 'overwrite' && !confirmOverwrite) return;
    setErrorText(null);
    setImporting(true);
    setImportProgress({ written: 0, total: summary.sales.length });
    try {
      const res = await onImport(summary.sales, {
        mode: importMode,
        sourceLabel: `arabian-perfume-hut (${summary.sourceCollection})`,
        onProgress: (written, total) => setImportProgress({ written, total }),
      });
      if (importMode === 'overwrite') {
        onNotify(
          'Sales History Replaced',
          `Removed ${res.deletedCount} previous entries and imported ${res.importedCount + res.updatedCount} sales (${formatPrice(summary.totalCompletedRevenue)} completed revenue).`
        );
      } else {
        onNotify(
          'Sales History Imported',
          `Added ${res.importedCount} new and updated ${res.updatedCount} existing sales (${formatPrice(summary.totalCompletedRevenue)} completed revenue · live stock unchanged).`
        );
      }
      onClose();
    } catch (err) {
      setErrorText(
        err instanceof Error ? err.message : 'Failed to import sales history. Please try again.'
      );
    } finally {
      setImporting(false);
      setImportProgress(null);
    }
  };

  const canConfirmImport =
    Boolean(summary && summary.sales.length > 0) &&
    (importMode === 'merge' || confirmOverwrite) &&
    !importing;

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !importing && onClose()}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs"
          />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 pointer-events-none">
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 10 }}
              transition={{ duration: 0.18 }}
              role="dialog"
              aria-modal="true"
              aria-label="Import All Historical Sales from Arabian Perfume Hut"
              className="pointer-events-auto w-full max-w-3xl max-h-[92vh] bg-white border border-[#E5E5E5] rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col"
            >
              {/* Header */}
              <div className="px-4 py-3.5 sm:px-6 sm:py-4 bg-[#0A0A0A] text-white flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Database className="w-4 h-4 text-[#FACC15] shrink-0" />
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-bold truncate">
                      Import All Sales from Arabian Perfume Hut
                    </h2>
                    <p className="text-[11px] text-white/65 truncate">
                      Imports complete Sales history since the beginning · links to Customer PDF statements · preserves live stock
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={importing}
                  onClick={onClose}
                  aria-label="Close modal"
                  className="p-1.5 text-white/70 hover:text-white rounded-full shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1">
                {/* Step 1: Source Connection */}
                <div className="p-4 bg-[#F6F6F7] border border-[#E5E5E5] rounded-2xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                        Step 1 · Connect Source Database
                      </p>
                      <h3 className="text-sm font-bold text-[#0A0A0A]">
                        arabian-perfume-hut (Sales — All Time)
                      </h3>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          { id: 'google', label: 'Google' },
                          { id: 'email', label: 'Email' },
                          { id: 'json', label: 'Paste JSON' },
                        ] as const
                      ).map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => {
                            setAuthMethod(mode.id);
                            setErrorText(null);
                          }}
                          className={`px-3 py-1.5 rounded-full text-[11px] font-semibold transition-colors ${
                            authMethod === mode.id
                              ? 'bg-[#0A0A0A] text-white'
                              : 'bg-white border border-[#D4D4D4] text-[#525252] hover:text-[#0A0A0A]'
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {authMethod !== 'json' && sourceUser ? (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-white border border-[#BBF7D0] rounded-xl">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-[#DCFCE7] text-[#166534] flex items-center justify-center shrink-0">
                          <ShieldCheck className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#0A0A0A] truncate">
                            Connected to arabian-perfume-hut
                          </p>
                          <p className="text-[11px] text-[#525252] truncate">
                            {sourceUser.email || sourceUser.uid}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={fetching || importing}
                          onClick={handleFetchSales}
                          className="px-4 py-2 bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-50 rounded-full text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          {fetching ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5" />
                          )}
                          <span>{fetching ? 'Loading All Sales...' : 'Load All Sales'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={fetching || importing}
                          onClick={handleDisconnect}
                          className="px-3 py-2 border border-[#D4D4D4] text-[#525252] hover:text-[#0A0A0A] rounded-full text-xs font-medium inline-flex items-center gap-1"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>Switch</span>
                        </button>
                      </div>
                    </div>
                  ) : authMethod === 'google' ? (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-white border border-[#E5E5E5] rounded-xl">
                      <p className="text-xs text-[#525252] leading-relaxed">
                        Sign in with your authorized <strong>arabian-perfume-hut</strong> Google
                        account so we can securely read its full Sales collection.
                      </p>
                      <button
                        type="button"
                        disabled={authLoading}
                        onClick={handleGoogleConnect}
                        className="px-4 py-2.5 bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-50 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-2"
                      >
                        {authLoading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        <span>{authLoading ? 'Signing in...' : 'Sign in with Google'}</span>
                      </button>
                    </div>
                  ) : authMethod === 'email' ? (
                    <form
                      onSubmit={handleEmailConnect}
                      className="p-3.5 bg-white border border-[#E5E5E5] rounded-xl grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
                    >
                      <div className="sm:col-span-5 space-y-1">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-[#525252]">
                          Source Account Email
                        </label>
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="owner@arabianperfumehut.com"
                          className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                        />
                      </div>
                      <div className="sm:col-span-5 space-y-1">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-[#525252]">
                          Password
                        </label>
                        <div className="relative">
                          <input
                            type={showPassword ? 'text' : 'password'}
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Password"
                            className="w-full pl-3 pr-9 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#525252]"
                          >
                            {showPassword ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                      <div className="sm:col-span-2">
                        <button
                          type="submit"
                          disabled={authLoading}
                          className="w-full px-3 py-2 bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-50 rounded-xl text-xs font-semibold"
                        >
                          {authLoading ? '...' : 'Connect'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="p-3.5 bg-white border border-[#E5E5E5] rounded-xl space-y-2.5">
                      <p className="text-xs text-[#525252]">
                        Paste exported Sales documents as a JSON array, single Sale object, or ID-keyed map:
                      </p>
                      <textarea
                        rows={4}
                        value={jsonInput}
                        onChange={(e) => setJsonInput(e.target.value)}
                        placeholder='[{"saleShop":"Manzini","salePMethod":"Cash","saleTotal":500,"saleStatus":1,"saleCustomer":{"custName":"Nokuthula S","custPhone":"76287402"},"saleItems":[{"itemQty":1,"itemSize":400,"itemSum":500,"stockItem":{"itemName":"40ml Hustlers Kit 10pcs"}}]}]'
                        className="w-full p-3 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs font-mono text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                      />
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={!jsonInput.trim()}
                          onClick={handleParseJson}
                          className="px-4 py-2 bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-40 rounded-full text-xs font-semibold"
                        >
                          Parse &amp; Preview Sales
                        </button>
                      </div>
                    </div>
                  )}

                  <p className="text-[11px] text-[#525252]">
                    Historical sales are imported as ledger records only — your current live bottle stock counts will <strong>not</strong> be deducted.
                  </p>
                </div>

                {errorText && (
                  <div className="p-3.5 bg-[#FEE2E2] border border-[#DC2626] rounded-xl text-xs text-[#991B1B] font-medium leading-relaxed">
                    {errorText}
                  </div>
                )}

                {/* Step 2: Summary & Breakdown */}
                {summary && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="p-3 bg-[#F6F6F7] border border-[#E5E5E5] rounded-xl">
                        <span className="block text-[10px] uppercase tracking-wider text-[#525252] font-semibold">
                          Total Sales Found
                        </span>
                        <span className="mt-1 block text-xl font-bold text-[#0A0A0A] tabular-nums">
                          {summary.validCount.toLocaleString()}
                        </span>
                        <span className="text-[10px] text-[#525252]">
                          {summary.completedCount.toLocaleString()} completed
                          {summary.cancelledCount > 0
                            ? ` · ${summary.cancelledCount} cancelled`
                            : ''}
                        </span>
                      </div>

                      <div className="p-3 bg-[#0A0A0A] text-white rounded-xl">
                        <span className="block text-[10px] uppercase tracking-wider text-white/70 font-semibold">
                          Completed Revenue
                        </span>
                        <span className="mt-1 block text-lg sm:text-xl font-bold text-[#FACC15] tabular-nums truncate">
                          {formatPrice(summary.totalCompletedRevenue)}
                        </span>
                        <span className="text-[10px] text-white/70 tabular-nums">
                          {summary.dateRange
                            ? `${summary.dateRange.earliest} → ${summary.dateRange.latest}`
                            : 'All time'}
                        </span>
                      </div>

                      <div className="p-3 bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl">
                        <span className="block text-[10px] uppercase tracking-wider text-[#166534] font-semibold">
                          Linked Customers
                        </span>
                        <span className="mt-1 block text-xl font-bold text-[#15803D] tabular-nums">
                          {summary.withCustomerCount.toLocaleString()}
                        </span>
                        <span className="text-[10px] text-[#166534]">
                          Auto-linked to PDF statements
                        </span>
                      </div>

                      <div className="p-3 bg-[#F6F6F7] border border-[#E5E5E5] rounded-xl">
                        <span className="block text-[10px] uppercase tracking-wider text-[#525252] font-semibold">
                          Units &amp; Inuka PV
                        </span>
                        <span className="mt-1 block text-xl font-bold text-[#0A0A0A] tabular-nums">
                          {summary.totalUnitsSold.toLocaleString()}
                        </span>
                        <span className="text-[10px] text-[#525252]">
                          {summary.inukaSalesCount.toLocaleString()} Inuka / PV · {summary.withPopCount} POP
                        </span>
                      </div>
                    </div>

                    {/* Per-Year Breakdown Strip */}
                    {summary.yearlyBreakdown.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                          By Year:
                        </span>
                        {summary.yearlyBreakdown.map((yr) => (
                          <span
                            key={yr.year}
                            className="px-2.5 py-1 rounded-lg bg-[#F6F6F7] border border-[#E5E5E5] font-semibold text-[#0A0A0A] tabular-nums"
                          >
                            {yr.year}: {yr.count.toLocaleString()} ({formatPrice(yr.totalRevenue)})
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Per-Branch Breakdown Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {(
                        [
                          {
                            id: 'manzini' as const,
                            label: 'Manzini',
                            sub: 'Active store',
                            stats: summary.branchBreakdown.manzini,
                          },
                          {
                            id: 'mbabane' as const,
                            label: 'Mbabane',
                            sub: 'Active store',
                            stats: summary.branchBreakdown.mbabane,
                          },
                          {
                            id: 'mhlaleni' as const,
                            label: 'Mhlaleni (Closed)',
                            sub: 'Former branch history',
                            stats: summary.branchBreakdown.mhlaleni,
                          },
                        ] as const
                      ).map((branch) => {
                        const isSelected = previewBranchFilter === branch.id;
                        return (
                          <button
                            key={branch.id}
                            type="button"
                            onClick={() =>
                              setPreviewBranchFilter(isSelected ? 'all' : branch.id)
                            }
                            className={`text-left p-3 rounded-xl border transition-colors ${
                              isSelected
                                ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                                : branch.id === 'mhlaleni'
                                  ? 'bg-[#FAFAFA] border-[#D4D4D4] hover:border-[#0A0A0A]'
                                  : 'bg-white border-[#E5E5E5] hover:border-[#0A0A0A]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-xs font-bold ${
                                  isSelected ? 'text-white' : 'text-[#0A0A0A]'
                                }`}
                              >
                                {branch.label}
                              </span>
                              <span
                                className={`text-sm font-bold tabular-nums ${
                                  isSelected ? 'text-white' : 'text-[#0A0A0A]'
                                }`}
                              >
                                {branch.stats.count.toLocaleString()}
                              </span>
                            </div>
                            <p
                              className={`text-[10px] mt-0.5 ${
                                isSelected ? 'text-white/70' : 'text-[#737373]'
                              }`}
                            >
                              {branch.sub}
                            </p>
                            <p
                              className={`mt-1.5 text-xs font-bold tabular-nums ${
                                isSelected ? 'text-[#FACC15]' : 'text-[#0A0A0A]'
                              }`}
                            >
                              {formatPrice(branch.stats.totalRevenue)}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    {/* Preview Table */}
                    <div className="border border-[#E5E5E5] rounded-2xl overflow-hidden">
                      <div className="px-4 py-2.5 bg-[#FAFAFA] border-b border-[#E5E5E5] flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#0A0A0A]">
                          Preview ({Math.min(20, filteredPreviewSales.length)} of{' '}
                          {filteredPreviewSales.length.toLocaleString()} matching)
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <select
                            value={previewBranchFilter}
                            onChange={(e) =>
                              setPreviewBranchFilter(e.target.value as 'all' | SaleBranchId)
                            }
                            aria-label="Filter preview by branch"
                            className="px-2.5 py-1 bg-white border border-[#D4D4D4] rounded-lg text-[11px] font-semibold text-[#0A0A0A]"
                          >
                            <option value="all">
                              All Branches ({summary.validCount.toLocaleString()})
                            </option>
                            <option value="manzini">
                              Manzini ({summary.branchBreakdown.manzini.count.toLocaleString()})
                            </option>
                            <option value="mbabane">
                              Mbabane ({summary.branchBreakdown.mbabane.count.toLocaleString()})
                            </option>
                            <option value="mhlaleni">
                              Mhlaleni Closed (
                              {summary.branchBreakdown.mhlaleni.count.toLocaleString()})
                            </option>
                          </select>
                          <select
                            value={previewPaymentFilter}
                            onChange={(e) =>
                              setPreviewPaymentFilter(e.target.value as 'all' | PosPaymentMethod)
                            }
                            aria-label="Filter preview by payment method"
                            className="px-2.5 py-1 bg-white border border-[#D4D4D4] rounded-lg text-[11px] font-semibold text-[#0A0A0A]"
                          >
                            <option value="all">All Payment Methods</option>
                            <option value="cash">
                              Cash ({summary.paymentBreakdown.cash.count.toLocaleString()})
                            </option>
                            <option value="momo">
                              MoMo ({summary.paymentBreakdown.momo.count.toLocaleString()})
                            </option>
                            <option value="card">
                              Card ({summary.paymentBreakdown.card.count.toLocaleString()})
                            </option>
                            <option value="eft">
                              EFT ({summary.paymentBreakdown.eft.count.toLocaleString()})
                            </option>
                          </select>
                        </div>
                      </div>
                      <div className="max-h-60 overflow-y-auto overflow-x-auto">
                        {filteredPreviewSales.length === 0 ? (
                          <p className="p-6 text-center text-xs text-[#737373]">
                            No imported sales match this filter.
                          </p>
                        ) : (
                          <table className="w-full text-left text-xs">
                            <thead className="bg-[#F6F6F7] text-[10px] uppercase tracking-wider text-[#525252] border-b border-[#E5E5E5]">
                              <tr>
                                <th className="px-3.5 py-2">Date &amp; Branch</th>
                                <th className="px-3 py-2">Customer &amp; Items</th>
                                <th className="px-3 py-2">Payment</th>
                                <th className="px-3 py-2 text-right">Total</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#F0F0F0]">
                              {filteredPreviewSales.slice(0, 20).map((item) => (
                                <tr key={item.id} className="hover:bg-[#FAFAFA]">
                                  <td className="px-3.5 py-2 whitespace-nowrap">
                                    <p className="font-semibold text-[#0A0A0A] tabular-nums">
                                      {new Date(item.createdAtMs).toLocaleDateString()}
                                    </p>
                                    <p
                                      className={`text-[10px] font-medium ${
                                        item.branchId === 'mhlaleni'
                                          ? 'text-[#B45309]'
                                          : 'text-[#525252]'
                                      }`}
                                    >
                                      {formatSaleBranchLabel(item.branchId)}
                                    </p>
                                  </td>
                                  <td className="px-3 py-2">
                                    <p className="font-semibold text-[#0A0A0A]">
                                      {item.customerName || 'Walk-in Customer'}
                                      {item.customerPhone && (
                                        <span className="font-normal text-[#525252]">
                                          {' '}
                                          · {formatWhatsAppDisplay(item.customerPhone)}
                                        </span>
                                      )}
                                    </p>
                                    <p className="text-[10px] text-[#525252] line-clamp-2">
                                      {item.items
                                        .map((it) => `${it.productName} (${it.size}) × ${it.quantity}`)
                                        .join(', ')}
                                    </p>
                                  </td>
                                  <td className="px-3 py-2 whitespace-nowrap">
                                    <span className="text-[11px] font-semibold uppercase text-[#0A0A0A]">
                                      {item.paymentMethod}
                                    </span>
                                    <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-[#525252]">
                                      <span>{item.actorEmail}</span>
                                      {item.popUrl && (
                                        <span className="inline-flex items-center gap-0.5 text-[#15803D] font-semibold">
                                          <FileImage className="w-3 h-3" />
                                          <span>POP</span>
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td
                                    className={`px-3 py-2 text-right font-bold tabular-nums whitespace-nowrap ${
                                      item.status === 'cancelled'
                                        ? 'line-through text-[#991B1B]'
                                        : 'text-[#0A0A0A]'
                                    }`}
                                  >
                                    {formatPrice(item.totalAmount)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    </div>

                    {/* Step 3: Import Mode */}
                    <div className="p-4 bg-[#FAFAFA] border border-[#E5E5E5] rounded-2xl space-y-3">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                        Step 2 · Choose Import Mode
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setImportMode('merge');
                            setConfirmOverwrite(false);
                          }}
                          className={`text-left p-3 rounded-xl border transition-colors ${
                            importMode === 'merge'
                              ? 'bg-white border-[#0A0A0A] ring-1 ring-[#0A0A0A]'
                              : 'bg-white border-[#D4D4D4] hover:border-[#737373]'
                          }`}
                        >
                          <p className="text-xs font-bold text-[#0A0A0A]">
                            Merge &amp; Update (Recommended)
                          </p>
                          <p className="mt-1 text-[11px] text-[#525252] leading-relaxed">
                            Adds all historical sales and updates matching legacy IDs without
                            deleting your {existingCount.toLocaleString()} existing POS/online
                            sale(s).
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => setImportMode('overwrite')}
                          className={`text-left p-3 rounded-xl border transition-colors ${
                            importMode === 'overwrite'
                              ? 'bg-[#FEF3C7] border-[#D97706] ring-1 ring-[#D97706]'
                              : 'bg-white border-[#D4D4D4] hover:border-[#737373]'
                          }`}
                        >
                          <p className="text-xs font-bold text-[#0A0A0A]">
                            Overwrite All Sales
                          </p>
                          <p className="mt-1 text-[11px] text-[#525252] leading-relaxed">
                            Replaces all {existingCount.toLocaleString()} current sales in this app
                            with these {summary.validCount.toLocaleString()} imported sales.
                          </p>
                        </button>
                      </div>

                      {importMode === 'overwrite' && (
                        <div className="p-3.5 bg-[#FEF3C7] border border-[#F59E0B] rounded-xl space-y-2.5">
                          <div className="flex items-start gap-2 text-xs text-[#92400E]">
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                            <p className="leading-relaxed">
                              <strong>Overwrite Warning:</strong> Existing POS and online sales not
                              in this import will be removed from this app. Your original{' '}
                              <strong>arabian-perfume-hut</strong> database is never modified.
                            </p>
                          </div>
                          <label className="flex items-center gap-2.5 text-xs font-semibold text-[#78350F] cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={confirmOverwrite}
                              onChange={(e) => setConfirmOverwrite(e.target.checked)}
                              className="w-4 h-4 accent-[#0A0A0A]"
                            />
                            <span>
                              I confirm I want to overwrite all sales records in this store.
                            </span>
                          </label>
                        </div>
                      )}
                    </div>

                    {importing && importProgress && (
                      <div className="p-3.5 bg-[#0A0A0A] text-white rounded-xl space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold">Importing sales batches to Firestore...</span>
                          <span className="tabular-nums text-[#FACC15] font-bold">
                            {importProgress.written.toLocaleString()} /{' '}
                            {importProgress.total.toLocaleString()}
                          </span>
                        </div>
                        <div className="h-1.5 bg-white/15 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#FACC15] transition-all duration-200"
                            style={{
                              width: `${Math.min(
                                100,
                                Math.round(
                                  (importProgress.written / Math.max(1, importProgress.total)) * 100
                                )
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="px-4 py-3.5 sm:px-6 bg-[#FAFAFA] border-t border-[#E5E5E5] flex flex-wrap items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  disabled={importing}
                  onClick={onClose}
                  className="px-4 py-2.5 border border-[#D4D4D4] bg-white hover:border-[#0A0A0A] rounded-full text-xs font-semibold uppercase tracking-wider"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!canConfirmImport}
                  onClick={handleRunImport}
                  className="px-5 py-2.5 bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-40 rounded-full text-xs font-semibold uppercase tracking-wider inline-flex items-center gap-2"
                >
                  {importing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                  <span>
                    {importing
                      ? importProgress
                        ? `Importing ${importProgress.written.toLocaleString()}/${importProgress.total.toLocaleString()}...`
                        : 'Importing Sales...'
                      : importMode === 'overwrite'
                        ? 'Overwrite All Sales'
                        : `Import ${summary ? summary.validCount.toLocaleString() : ''} Sales`}
                  </span>
                </button>
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
};
