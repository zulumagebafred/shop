import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  Database,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { formatPrice } from '../config/siteConfig';
import { FragranceProduct } from '../types/fragrance';
import {
  AutoDecantsImportMode,
  MappedStockSummary,
  fetchAndMapArabianStock,
  getArabianHutCurrentUser,
  parseArabianStockJson,
  signInArabianHutWithEmail,
  signInArabianHutWithGoogle,
  signOutArabianHut,
  subscribeArabianHutAuth,
} from '../utils/arabianStockImport';
import { applyAutoDecantsByHighestSize } from '../utils/pricing';

interface ArabianStockImportModalProps {
  open: boolean;
  existingCount: number;
  onClose: () => void;
  onOverwrite: (
    products: FragranceProduct[],
    sourceLabel?: string
  ) => Promise<{
    deletedCount: number;
    importedCount: number;
    snapshotPublished: boolean;
  }>;
  onNotify: (title: string, message: string) => void;
}

export const ArabianStockImportModal: React.FC<ArabianStockImportModalProps> = ({
  open,
  existingCount,
  onClose,
  onOverwrite,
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
  const [fetchingStock, setFetchingStock] = useState(false);
  const [summary, setSummary] = useState<MappedStockSummary | null>(null);
  const [autoDecantsMode, setAutoDecantsMode] = useState<AutoDecantsImportMode>('all');
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [overwriting, setOverwriting] = useState(false);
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
    }
  }, [open]);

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

  const handleFetchStock = async () => {
    setErrorText(null);
    setConfirmOverwrite(false);
    setFetchingStock(true);
    try {
      const result = await fetchAndMapArabianStock(autoDecantsMode);
      if (result.totalDocs === 0) {
        setErrorText(
          'Connected successfully, but the Stock collection in arabian-perfume-hut returned 0 documents.'
        );
        setSummary(null);
      } else {
        setSummary(result);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to read Stock collection.';
      setErrorText(
        msg.includes('permission') || msg.includes('Missing or insufficient')
          ? 'Permission denied reading Stock in arabian-perfume-hut. Make sure you signed in with an account authorized on that project.'
          : msg
      );
      setSummary(null);
    } finally {
      setFetchingStock(false);
    }
  };

  const handleParseJson = () => {
    setErrorText(null);
    setConfirmOverwrite(false);
    try {
      const result = parseArabianStockJson(jsonInput, autoDecantsMode);
      setSummary(result);
    } catch (err) {
      setErrorText(
        err instanceof Error ? err.message : 'Invalid JSON format. Check and try again.'
      );
      setSummary(null);
    }
  };

  const handleRunOverwrite = async () => {
    if (!summary || summary.products.length === 0 || !confirmOverwrite) return;
    setErrorText(null);
    setOverwriting(true);
    try {
      const finalProducts =
        autoDecantsMode === 'none'
          ? summary.products
          : summary.products.map((p) => ({
              ...p,
              sizes: applyAutoDecantsByHighestSize(p.sizes, {
                overwriteExisting: autoDecantsMode === 'all',
              }).sizes,
            }));
      const res = await onOverwrite(
        finalProducts,
        `arabian-perfume-hut (${summary.sourceCollection})`
      );
      onNotify(
        'Stock Overwrite Complete',
        `Removed ${res.deletedCount} old entries and imported ${res.importedCount} perfumes (${summary.totalManziniUnits} Manzini, ${summary.totalMbabaneUnits} Mbabane).`
      );
      onClose();
    } catch (err) {
      setErrorText(
        err instanceof Error
          ? err.message
          : 'Failed to overwrite catalogue. Please try again.'
      );
    } finally {
      setOverwriting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !overwriting && onClose()}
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
              aria-label="Import & Overwrite from Arabian Perfume Hut"
              className="pointer-events-auto w-full max-w-3xl max-h-[92vh] bg-white border border-[#E5E5E5] rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col"
            >
              {/* Header */}
              <div className="px-4 py-3.5 sm:px-6 sm:py-4 bg-[#0A0A0A] text-white flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Database className="w-4 h-4 text-[#FACC15] shrink-0" />
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-bold truncate">
                      Import & Overwrite from Arabian Perfume Hut
                    </h2>
                    <p className="text-[11px] text-white/65 truncate">
                      Read-only sync from arabian-perfume-hut · Stock collection
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={overwriting}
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
                        arabian-perfume-hut (Firestore)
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
                          disabled={fetchingStock || overwriting}
                          onClick={handleFetchStock}
                          className="px-4 py-2 bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-50 rounded-full text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          {fetchingStock ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5" />
                          )}
                          <span>{fetchingStock ? 'Loading Stock...' : 'Load Stock'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={fetchingStock || overwriting}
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
                        Sign in with your authorized <strong>arabian-perfume-hut</strong> Google account so we can securely read its Stock collection.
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
                        Paste exported Stock documents as a JSON array or ID-keyed object:
                      </p>
                      <textarea
                        rows={4}
                        value={jsonInput}
                        onChange={(e) => setJsonInput(e.target.value)}
                        placeholder='[{"id":"...","onHand":{"manzQty":3,"mbaQty":1},"scentInfo":{"scentName":"Sublime","scentSize":100},"stockItem":{"itemName":"Bade\u0027e Al Oud"},"stockPricing":{"retailPrice":650,"scent5ml":50,"scent10ml":90}}]'
                        className="w-full p-3 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs font-mono text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                      />
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={!jsonInput.trim()}
                          onClick={handleParseJson}
                          className="px-4 py-2 bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-40 rounded-full text-xs font-semibold"
                        >
                          Parse & Preview Stock
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {errorText && (
                  <div className="p-3.5 bg-[#FEE2E2] border border-[#DC2626] rounded-xl text-xs text-[#991B1B] font-medium leading-relaxed">
                    {errorText}
                  </div>
                )}

                {/* Step 2: Summary & Preview */}
                {summary && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="p-3 bg-[#F6F6F7] border border-[#E5E5E5] rounded-xl">
                        <span className="block text-[10px] uppercase tracking-wider text-[#525252] font-semibold">
                          Perfumes Found
                        </span>
                        <span className="mt-1 block text-xl font-bold text-[#0A0A0A] tabular-nums">
                          {summary.totalDocs}
                        </span>
                      </div>
                      <div className="p-3 bg-[#F6F6F7] border border-[#E5E5E5] rounded-xl">
                        <span className="block text-[10px] uppercase tracking-wider text-[#525252] font-semibold">
                          Manzini Stock
                        </span>
                        <span className="mt-1 block text-xl font-bold text-[#0A0A0A] tabular-nums">
                          {summary.totalManziniUnits}
                        </span>
                      </div>
                      <div className="p-3 bg-[#F6F6F7] border border-[#E5E5E5] rounded-xl">
                        <span className="block text-[10px] uppercase tracking-wider text-[#525252] font-semibold">
                          Mbabane Stock
                        </span>
                        <span className="mt-1 block text-xl font-bold text-[#0A0A0A] tabular-nums">
                          {summary.totalMbabaneUnits}
                        </span>
                      </div>
                      <div className="p-3 bg-[#F6F6F7] border border-[#E5E5E5] rounded-xl">
                        <span className="block text-[10px] uppercase tracking-wider text-[#525252] font-semibold">
                          Inuka / Out of Stock
                        </span>
                        <span className="mt-1 block text-xl font-bold text-[#0A0A0A] tabular-nums">
                          {summary.inukaCount} / {summary.outOfStockCount}
                        </span>
                      </div>
                    </div>

                    <div className="p-3.5 bg-[#FAFAFA] border border-[#E5E5E5] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="space-y-0.5">
                        <p className="text-xs font-bold text-[#0A0A0A]">
                          Auto-Price Decants (5ml · 10ml · 22ml)
                        </p>
                        <p className="text-[11px] text-[#525252]">
                          Automatically set decant prices from each perfume&apos;s highest bottle size price tier.
                        </p>
                      </div>
                      <select
                        value={autoDecantsMode}
                        onChange={(e) => {
                          const nextMode = e.target.value as AutoDecantsImportMode;
                          setAutoDecantsMode(nextMode);
                        }}
                        aria-label="Auto decant pricing mode"
                        className="px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A] shrink-0"
                      >
                        <option value="all">Auto-Price All Decants (Recommended)</option>
                        <option value="missing">Only Fill Missing Decants</option>
                        <option value="none">Keep Source Decants Only</option>
                      </select>
                    </div>

                    <div className="border border-[#E5E5E5] rounded-2xl overflow-hidden">
                      <div className="px-4 py-2.5 bg-[#FAFAFA] border-b border-[#E5E5E5] flex items-center justify-between text-xs font-semibold text-[#0A0A0A]">
                        <span>
                          Preview (showing first {Math.min(12, summary.products.length)} of{' '}
                          {summary.products.length})
                        </span>
                        <span className="text-[11px] font-normal text-[#525252]">
                          Source: {summary.sourceCollection}
                        </span>
                      </div>
                      <div className="max-h-56 overflow-y-auto overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-[#F6F6F7] text-[10px] uppercase tracking-wider text-[#525252] border-b border-[#E5E5E5]">
                            <tr>
                              <th className="px-3.5 py-2">Perfume & House</th>
                              <th className="px-3 py-2 text-right">Manzini</th>
                              <th className="px-3 py-2 text-right">Mbabane</th>
                              <th className="px-3 py-2">Prices</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#F0F0F0]">
                            {summary.products.slice(0, 12).map((item) => (
                              <tr key={item.id} className="hover:bg-[#FAFAFA]">
                                <td className="px-3.5 py-2">
                                  <p className="font-semibold text-[#0A0A0A]">
                                    {item.name}
                                  </p>
                                  <p className="text-[10px] text-[#525252]">
                                    {item.brand} · {item.category}
                                    {item.isInukaProduct ? ' · Inuka' : ''}
                                  </p>
                                </td>
                                <td className="px-3.5 py-2 text-right font-semibold tabular-nums">
                                  {item.branchStock?.manzini ?? 0}
                                </td>
                                <td className="px-3.5 py-2 text-right font-semibold tabular-nums">
                                  {item.branchStock?.mbabane ?? 0}
                                </td>
                                <td className="px-3.5 py-2 text-[11px] text-[#525252] tabular-nums">
                                  {item.sizes
                                    .map((s) =>
                                      s.price ? `${s.size}: ${formatPrice(s.price)}` : `${s.size}`
                                    )
                                    .join(' · ')}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Step 3: Overwrite Confirmation */}
                    <div className="p-4 bg-[#FEF3C7] border border-[#F59E0B] rounded-2xl space-y-3">
                      <div className="flex items-start gap-2.5 text-xs text-[#92400E]">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <p className="leading-relaxed">
                          <strong>Overwrite Warning:</strong> This will replace all{' '}
                          <strong>{existingCount}</strong> current perfume listings in this app with these{' '}
                          <strong>{summary.totalDocs}</strong> perfumes and live Manzini & Mbabane quantities. Your original{' '}
                          <strong>arabian-perfume-hut</strong> database is not modified.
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
                          I confirm I want to overwrite all perfume stock in this store with the imported data.
                        </span>
                      </label>
                    </div>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="px-4 py-3.5 sm:px-6 bg-[#FAFAFA] border-t border-[#E5E5E5] flex flex-wrap items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  disabled={overwriting}
                  onClick={onClose}
                  className="px-4 py-2.5 border border-[#D4D4D4] bg-white hover:border-[#0A0A0A] rounded-full text-xs font-semibold uppercase tracking-wider"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!summary || !confirmOverwrite || overwriting}
                  onClick={handleRunOverwrite}
                  className="px-5 py-2.5 bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-40 rounded-full text-xs font-semibold uppercase tracking-wider inline-flex items-center gap-2"
                >
                  {overwriting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                  <span>
                    {overwriting
                      ? 'Overwriting Catalogue...'
                      : 'Overwrite All Perfumes & Stock'}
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
