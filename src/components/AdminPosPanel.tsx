import React, { useMemo, useState } from 'react';
import {
  Banknote,
  Check,
  CreditCard,
  Minus,
  Package,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShoppingBag,
  Smartphone,
  Store,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { formatPrice, siteConfig } from '../config/siteConfig';
import { useStore } from '../context/StoreContext';
import {
  BranchId,
  FragranceProduct,
  PosPaymentMethod,
  PosSaleItem,
} from '../types/fragrance';
import { getEffectiveUnitPrice, getHighestAvailableSize } from '../utils/pricing';
import {
  SearchablePerfumeOption,
  SearchablePerfumeSelect,
} from './SearchablePerfumeSelect';

interface AdminPosPanelProps {
  onNotify: (title: string, subtitle: string) => void;
}

function getReferenceUnitPrice(product: FragranceProduct): number {
  const highest = getHighestAvailableSize(product);
  if (highest && typeof highest.price === 'number' && highest.price > 0) {
    return (
      getEffectiveUnitPrice(
        highest.price,
        product.onSpecial,
        product.specialDiscountPercent,
        product.specialDiscountType,
        product.specialDiscountAmount,
        highest.size,
        product.sizes
      ) ?? highest.price
    );
  }
  const firstPriced = product.sizes.find((s) => typeof s.price === 'number' && s.price > 0);
  return firstPriced?.price ?? 0;
}

const PAYMENT_OPTIONS: { id: PosPaymentMethod; label: string; icon: typeof Banknote }[] = [
  { id: 'cash', label: 'Cash', icon: Banknote },
  { id: 'momo', label: 'MoMo', icon: Smartphone },
  { id: 'card', label: 'Card', icon: CreditCard },
  { id: 'eft', label: 'EFT', icon: Receipt },
];

export const AdminPosPanel: React.FC<AdminPosPanelProps> = ({ onNotify }) => {
  const {
    perfumes,
    posSales,
    posSalesLoading,
    recordPosSale,
    updatePerfumeBranchStock,
    updatePosSaleStatus,
  } = useStore();

  // POS Register State
  const [posBranch, setPosBranch] = useState<BranchId>('manzini');
  const [selectedPerfumeId, setSelectedPerfumeId] = useState<string>('');
  const [selectedSize, setSelectedSize] = useState<string>('100ml');
  const [selectedQty, setSelectedQty] = useState<number>(1);
  const [ticketItems, setTicketItems] = useState<PosSaleItem[]>([]);
  const [posPaymentMethod, setPosPaymentMethod] = useState<PosPaymentMethod>('cash');
  const [posCustomerNote, setPosCustomerNote] = useState<string>('');
  const [submittingSale, setSubmittingSale] = useState(false);

  // Stock Table State
  const [stockSearch, setStockSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'tracked'>('all');
  const [savingStockKey, setSavingStockKey] = useState<string | null>(null);
  const [draftStockValues, setDraftStockValues] = useState<Record<string, string>>({});

  // Sales Ledger Filter State
  const [ledgerBranch, setLedgerBranch] = useState<'all' | BranchId>('all');
  const [ledgerSource, setLedgerSource] = useState<'all' | 'in-store' | 'online'>('all');
  const [ledgerTimeframe, setLedgerTimeframe] = useState<'today' | 'all'>('today');

  const todayStartMs = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }, []);

  const stats = useMemo(() => {
    const todaysActive = posSales.filter(
      (s) => s.status !== 'cancelled' && s.createdAtMs >= todayStartMs
    );
    const manziniToday = todaysActive.filter((s) => s.branchId === 'manzini');
    const mbabaneToday = todaysActive.filter((s) => s.branchId === 'mbabane');

    const sumTotal = (arr: typeof todaysActive) =>
      arr.reduce((acc, s) => acc + (Number.isFinite(s.totalAmount) ? s.totalAmount : 0), 0);

    let manziniUnits = 0;
    let mbabaneUnits = 0;
    let manziniValue = 0;
    let mbabaneValue = 0;

    for (const p of perfumes) {
      const refPrice = getReferenceUnitPrice(p);
      const mzQty = p.branchStock?.manzini ?? 0;
      const mbQty = p.branchStock?.mbabane ?? 0;
      manziniUnits += mzQty;
      mbabaneUnits += mbQty;
      manziniValue += mzQty * refPrice;
      mbabaneValue += mbQty * refPrice;
    }

    return {
      totalToday: sumTotal(todaysActive),
      totalCountToday: todaysActive.length,
      manziniToday: sumTotal(manziniToday),
      manziniCountToday: manziniToday.length,
      mbabaneToday: sumTotal(mbabaneToday),
      mbabaneCountToday: mbabaneToday.length,
      inStoreToday: sumTotal(todaysActive.filter((s) => s.source === 'in-store')),
      onlineToday: sumTotal(todaysActive.filter((s) => s.source === 'online')),
      manziniUnits,
      mbabaneUnits,
      manziniValue,
      mbabaneValue,
    };
  }, [posSales, perfumes, todayStartMs]);

  const posPerfumeOptions = useMemo<SearchablePerfumeOption[]>(
    () =>
      perfumes.map((p) => {
        const refPrice = getReferenceUnitPrice(p);
        const branchQty = p.branchStock?.[posBranch];
        return {
          product: p,
          detailLabel: `${p.brand} · ${formatPrice(refPrice)}`,
          badgeText: typeof branchQty === 'number' ? `${branchQty} in stock` : undefined,
        };
      }),
    [perfumes, posBranch]
  );

  const selectedPerfume = useMemo(
    () => perfumes.find((p) => p.id === selectedPerfumeId) ?? null,
    [perfumes, selectedPerfumeId]
  );

  const handleSelectPosPerfume = (nextId: string) => {
    setSelectedPerfumeId(nextId);
    const match = perfumes.find((p) => p.id === nextId);
    if (match) {
      const defSize = getHighestAvailableSize(match)?.size ?? match.sizes[0]?.size ?? '100ml';
      setSelectedSize(defSize);
    }
  };

  const selectedSizePrice = useMemo(() => {
    if (!selectedPerfume) return 0;
    const sizeOpt = selectedPerfume.sizes.find((s) => s.size === selectedSize);
    const raw = sizeOpt?.price ?? null;
    if (raw === null) return 0;
    return (
      getEffectiveUnitPrice(
        raw,
        selectedPerfume.onSpecial,
        selectedPerfume.specialDiscountPercent,
        selectedPerfume.specialDiscountType,
        selectedPerfume.specialDiscountAmount,
        selectedSize,
        selectedPerfume.sizes
      ) ?? raw
    );
  }, [selectedPerfume, selectedSize]);

  const handleAddItemToTicket = () => {
    if (!selectedPerfume) return;
    const qty = Math.max(1, Math.floor(selectedQty || 1));
    const unitPrice = Math.max(0, Number(selectedSizePrice) || 0);
    setTicketItems((prev) => {
      const idx = prev.findIndex(
        (it) => it.productId === selectedPerfume.id && it.size === selectedSize
      );
      if (idx >= 0) {
        const next = [...prev];
        const nextQty = next[idx].quantity + qty;
        next[idx] = {
          ...next[idx],
          quantity: nextQty,
          lineTotal: nextQty * next[idx].unitPrice,
        };
        return next;
      }
      return [
        ...prev,
        {
          productId: selectedPerfume.id,
          productName: selectedPerfume.name,
          size: selectedSize,
          quantity: qty,
          unitPrice,
          lineTotal: qty * unitPrice,
        },
      ];
    });
    setSelectedQty(1);
  };

  const ticketTotal = useMemo(
    () => ticketItems.reduce((sum, item) => sum + item.lineTotal, 0),
    [ticketItems]
  );

  const handleCompletePosSale = async () => {
    if (ticketItems.length === 0) return;
    setSubmittingSale(true);
    try {
      await recordPosSale({
        branchId: posBranch,
        paymentMethod: posPaymentMethod,
        items: ticketItems,
        totalAmount: ticketTotal,
        customerNote: posCustomerNote.trim(),
      });
      const branchLabel = posBranch === 'mbabane' ? 'Mbabane' : 'Manzini';
      onNotify(
        'POS Sale Recorded',
        `${branchLabel} · ${formatPrice(ticketTotal)} (${posPaymentMethod.toUpperCase()}) — stock updated.`
      );
      setTicketItems([]);
      setPosCustomerNote('');
    } catch (err) {
      onNotify(
        'Sale Failed',
        err instanceof Error ? err.message : 'Unable to record POS sale.'
      );
    } finally {
      setSubmittingSale(false);
    }
  };

  const filteredStockPerfumes = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return perfumes.filter((p) => {
      const mz = p.branchStock?.manzini;
      const mb = p.branchStock?.mbabane;
      if (stockFilter === 'low') {
        const hasLow =
          (typeof mz === 'number' && mz <= 2) || (typeof mb === 'number' && mb <= 2);
        if (!hasLow) return false;
      } else if (stockFilter === 'tracked') {
        if (typeof mz !== 'number' && typeof mb !== 'number') return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [perfumes, stockSearch, stockFilter]);

  const handleCommitStock = async (perfumeId: string, branchId: BranchId, nextQty: number) => {
    const key = `${perfumeId}:${branchId}`;
    setSavingStockKey(key);
    try {
      await updatePerfumeBranchStock(perfumeId, branchId, Math.max(0, Math.floor(nextQty)));
      setDraftStockValues((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    } catch {
      onNotify('Stock Update Failed', 'Could not update store stock count.');
    } finally {
      setSavingStockKey(null);
    }
  };

  const filteredSales = useMemo(() => {
    return posSales.filter((s) => {
      if (ledgerTimeframe === 'today' && s.createdAtMs < todayStartMs) return false;
      if (ledgerBranch !== 'all' && s.branchId !== ledgerBranch) return false;
      if (ledgerSource !== 'all' && s.source !== ledgerSource) return false;
      return true;
    });
  }, [posSales, ledgerTimeframe, ledgerBranch, ledgerSource, todayStartMs]);

  return (
    <div className="space-y-6">
      {/* 1. Today's Revenue & Store Stock KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[#0A0A0A] text-white rounded-2xl p-4 sm:p-5 space-y-1.5">
          <div className="flex items-center justify-between text-white/70 text-[11px] font-semibold uppercase tracking-wider">
            <span>Made Today (All Stores)</span>
            <TrendingUp className="w-4 h-4 text-[#FACC15]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums text-[#FACC15]">
            {formatPrice(stats.totalToday)}
          </p>
          <p className="text-[11px] text-white/70">
            {stats.totalCountToday} order{stats.totalCountToday === 1 ? '' : 's'} · In-Store{' '}
            {formatPrice(stats.inStoreToday)} · Online {formatPrice(stats.onlineToday)}
          </p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-1.5">
          <div className="flex items-center justify-between text-[#525252] text-[11px] font-semibold uppercase tracking-wider">
            <span>Manzini Today</span>
            <Store className="w-4 h-4 text-[#0A0A0A]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums text-[#0A0A0A]">
            {formatPrice(stats.manziniToday)}
          </p>
          <p className="text-[11px] text-[#525252]">
            {stats.manziniCountToday} sale{stats.manziniCountToday === 1 ? '' : 's'} · Stock:{' '}
            <strong className="text-[#0A0A0A]">{stats.manziniUnits} units</strong> (
            {formatPrice(stats.manziniValue)})
          </p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-1.5">
          <div className="flex items-center justify-between text-[#525252] text-[11px] font-semibold uppercase tracking-wider">
            <span>Mbabane Today</span>
            <Store className="w-4 h-4 text-[#0A0A0A]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums text-[#0A0A0A]">
            {formatPrice(stats.mbabaneToday)}
          </p>
          <p className="text-[11px] text-[#525252]">
            {stats.mbabaneCountToday} sale{stats.mbabaneCountToday === 1 ? '' : 's'} · Stock:{' '}
            <strong className="text-[#0A0A0A]">{stats.mbabaneUnits} units</strong> (
            {formatPrice(stats.mbabaneValue)})
          </p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-1.5">
          <div className="flex items-center justify-between text-[#525252] text-[11px] font-semibold uppercase tracking-wider">
            <span>Total Stock Value</span>
            <Package className="w-4 h-4 text-[#0A0A0A]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums text-[#0A0A0A]">
            {formatPrice(stats.manziniValue + stats.mbabaneValue)}
          </p>
          <p className="text-[11px] text-[#525252]">
            {stats.manziniUnits + stats.mbabaneUnits} total tracked bottles across both stores
          </p>
        </div>
      </div>

      {/* 2. In-Store Point of Sale (POS) Checkout */}
      <section className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E5E5] pb-4">
          <div>
            <h2 className="text-lg font-bold text-[#0A0A0A] flex items-center gap-2">
              <ShoppingBag className="w-5 h-5" />
              <span>In-Store Point of Sale (POS)</span>
            </h2>
            <p className="text-xs text-[#525252]">
              Ring up an in-store sale for Manzini or Mbabane — automatically deducts store stock and updates today&apos;s revenue.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {siteConfig.branches.map((branch) => {
              const active = posBranch === branch.id;
              return (
                <button
                  key={branch.id}
                  type="button"
                  onClick={() => setPosBranch(branch.id)}
                  className={`px-4 py-2 rounded-full text-xs font-semibold uppercase tracking-wider border transition-colors ${
                    active
                      ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                      : 'bg-[#F6F6F7] text-[#0A0A0A] border-[#D4D4D4] hover:border-[#0A0A0A]'
                  }`}
                >
                  {branch.city} Store
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Item Picker */}
          <div className="lg:col-span-7 space-y-3">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#0A0A0A]">
              Add Perfume to Sale
            </label>
            <SearchablePerfumeSelect
              options={posPerfumeOptions}
              value={selectedPerfumeId}
              onChange={handleSelectPosPerfume}
              placeholder="Select perfume for sale..."
              searchPlaceholder="Search perfume by name or brand..."
              ariaLabel="Select perfume for POS sale"
            />

            {selectedPerfume && (
              <div className="p-3.5 bg-[#F6F6F7] border border-[#E5E5E5] rounded-xl flex flex-wrap items-end gap-3">
                <div className="min-w-[120px] flex-1">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#525252] mb-1">
                    Bottle Size
                  </label>
                  <select
                    value={selectedSize}
                    onChange={(e) => setSelectedSize(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-lg text-xs text-[#0A0A0A]"
                  >
                    {selectedPerfume.sizes.map((s) => (
                      <option key={s.size} value={s.size}>
                        {s.size} ({s.price !== null ? formatPrice(s.price) : 'Unpriced'})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="w-24">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#525252] mb-1">
                    Qty
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={selectedQty}
                    onChange={(e) => setSelectedQty(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-lg text-xs text-[#0A0A0A]"
                  />
                </div>

                <div className="text-xs text-[#525252] pb-2">
                  <span>{posBranch === 'mbabane' ? 'Mbabane' : 'Manzini'} Stock: </span>
                  <strong className="text-[#0A0A0A]">
                    {selectedPerfume.branchStock?.[posBranch] ?? 'Not set'}
                  </strong>
                </div>

                <button
                  type="button"
                  onClick={handleAddItemToTicket}
                  className="px-4 py-2 rounded-full bg-[#0A0A0A] text-white hover:bg-[#262626] text-xs font-semibold uppercase tracking-wider inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add ({formatPrice(selectedSizePrice * selectedQty)})</span>
                </button>
              </div>
            )}

            {/* Ticket Items */}
            {ticketItems.length === 0 ? (
              <div className="p-6 border border-dashed border-[#D4D4D4] rounded-xl text-center text-xs text-[#737373]">
                Search and add perfumes above to build an in-store sale ticket.
              </div>
            ) : (
              <div className="space-y-2">
                {ticketItems.map((item) => (
                  <div
                    key={`${item.productId}-${item.size}`}
                    className="p-3 bg-[#F6F6F7] border border-[#E5E5E5] rounded-xl flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0A0A0A] truncate">
                        {item.productName}
                      </p>
                      <p className="text-xs text-[#525252]">
                        {item.size} · {formatPrice(item.unitPrice)} each
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-semibold px-2 py-1 bg-white border border-[#E5E5E5] rounded-lg tabular-nums">
                        × {item.quantity}
                      </span>
                      <span className="text-sm font-bold text-[#0A0A0A] tabular-nums w-20 text-right">
                        {formatPrice(item.lineTotal)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setTicketItems((prev) =>
                            prev.filter(
                              (x) =>
                                !(x.productId === item.productId && x.size === item.size)
                            )
                          )
                        }
                        aria-label="Remove item"
                        className="p-1.5 text-[#737373] hover:text-[#DC2626]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Payment & Complete Sale */}
          <div className="lg:col-span-5 bg-[#F6F6F7] border border-[#E5E5E5] rounded-2xl p-4 space-y-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#0A0A0A] mb-2">
                Payment Method
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2">
                {PAYMENT_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = posPaymentMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPosPaymentMethod(opt.id)}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        active
                          ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                          : 'bg-white text-[#0A0A0A] border-[#D4D4D4] hover:border-[#0A0A0A]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#0A0A0A] mb-1.5">
                Customer / Note (Optional)
              </label>
              <input
                type="text"
                value={posCustomerNote}
                onChange={(e) => setPosCustomerNote(e.target.value)}
                placeholder="Walk-in customer, receipt ref..."
                className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A]"
              />
            </div>

            <div className="pt-2 border-t border-[#E5E5E5] flex items-baseline justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#525252]">
                Sale Total ({posBranch === 'mbabane' ? 'Mbabane' : 'Manzini'})
              </span>
              <span className="text-2xl font-bold text-[#0A0A0A] tabular-nums">
                {formatPrice(ticketTotal)}
              </span>
            </div>

            <button
              type="button"
              disabled={ticketItems.length === 0 || submittingSale}
              onClick={handleCompletePosSale}
              className="w-full py-3.5 px-5 rounded-full bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Check className="w-4 h-4 text-[#FACC15]" />
              <span>
                {submittingSale
                  ? 'Recording Sale...'
                  : `Complete Sale · ${formatPrice(ticketTotal)}`}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* 3. Store Stock Levels (Manzini & Mbabane) */}
      <section className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#0A0A0A]">
              Store Stock Levels (Manzini &amp; Mbabane)
            </h2>
            <p className="text-xs text-[#525252]">
              Set or adjust bottle counts per store. In-store POS sales and online orders automatically reduce these numbers.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: 'All Perfumes' },
                { id: 'tracked', label: 'Tracked Stock' },
                { id: 'low', label: 'Low Stock (≤ 2)' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStockFilter(f.id)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-semibold uppercase tracking-wider border ${
                  stockFilter === f.id
                    ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                    : 'bg-[#F6F6F7] text-[#525252] border-[#D4D4D4]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#737373] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={stockSearch}
            onChange={(e) => setStockSearch(e.target.value)}
            placeholder="Search perfume stock by name or brand..."
            className="w-full pl-10 pr-4 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A]"
          />
        </div>

        <div className="divide-y divide-[#E5E5E5] border border-[#E5E5E5] rounded-xl overflow-hidden max-h-[440px] overflow-y-auto">
          {filteredStockPerfumes.slice(0, 80).map((p) => {
            const refPrice = getReferenceUnitPrice(p);
            const mzQty = p.branchStock?.manzini ?? 0;
            const mbQty = p.branchStock?.mbabane ?? 0;
            const mzKey = `${p.id}:manzini`;
            const mbKey = `${p.id}:mbabane`;
            const mzDraft = draftStockValues[mzKey] ?? String(mzQty);
            const mbDraft = draftStockValues[mbKey] ?? String(mbQty);

            return (
              <div
                key={p.id}
                className="p-3 sm:px-4 bg-white flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#0A0A0A] truncate">
                    {p.name}{' '}
                    <span className="text-xs font-normal text-[#737373]">· {p.brand}</span>
                  </p>
                  <p className="text-[11px] text-[#525252]">
                    Ref Price: {formatPrice(refPrice)} · Combined Value:{' '}
                    <strong className="text-[#0A0A0A]">
                      {formatPrice((mzQty + mbQty) * refPrice)}
                    </strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  {/* Manzini Counter */}
                  <div className="flex items-center gap-1.5 bg-[#F6F6F7] border border-[#E5E5E5] rounded-xl px-2.5 py-1.5">
                    <span className="text-[11px] font-semibold text-[#525252] mr-1">
                      Manzini:
                    </span>
                    <button
                      type="button"
                      disabled={savingStockKey === mzKey || mzQty <= 0}
                      onClick={() => void handleCommitStock(p.id, 'manzini', mzQty - 1)}
                      className="w-6 h-6 rounded-md bg-white border border-[#D4D4D4] flex items-center justify-center hover:border-[#0A0A0A] disabled:opacity-40"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <input
                      type="number"
                      min={0}
                      value={mzDraft}
                      onChange={(e) =>
                        setDraftStockValues((prev) => ({ ...prev, [mzKey]: e.target.value }))
                      }
                      onBlur={() => {
                        const parsed = Number(mzDraft);
                        if (Number.isFinite(parsed) && parsed !== mzQty) {
                          void handleCommitStock(p.id, 'manzini', parsed);
                        }
                      }}
                      className="w-12 text-center text-xs font-bold bg-white border border-[#D4D4D4] rounded-md py-1 tabular-nums"
                    />
                    <button
                      type="button"
                      disabled={savingStockKey === mzKey}
                      onClick={() => void handleCommitStock(p.id, 'manzini', mzQty + 1)}
                      className="w-6 h-6 rounded-md bg-white border border-[#D4D4D4] flex items-center justify-center hover:border-[#0A0A0A] disabled:opacity-40"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Mbabane Counter */}
                  <div className="flex items-center gap-1.5 bg-[#F6F6F7] border border-[#E5E5E5] rounded-xl px-2.5 py-1.5">
                    <span className="text-[11px] font-semibold text-[#525252] mr-1">
                      Mbabane:
                    </span>
                    <button
                      type="button"
                      disabled={savingStockKey === mbKey || mbQty <= 0}
                      onClick={() => void handleCommitStock(p.id, 'mbabane', mbQty - 1)}
                      className="w-6 h-6 rounded-md bg-white border border-[#D4D4D4] flex items-center justify-center hover:border-[#0A0A0A] disabled:opacity-40"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <input
                      type="number"
                      min={0}
                      value={mbDraft}
                      onChange={(e) =>
                        setDraftStockValues((prev) => ({ ...prev, [mbKey]: e.target.value }))
                      }
                      onBlur={() => {
                        const parsed = Number(mbDraft);
                        if (Number.isFinite(parsed) && parsed !== mbQty) {
                          void handleCommitStock(p.id, 'mbabane', parsed);
                        }
                      }}
                      className="w-12 text-center text-xs font-bold bg-white border border-[#D4D4D4] rounded-md py-1 tabular-nums"
                    />
                    <button
                      type="button"
                      disabled={savingStockKey === mbKey}
                      onClick={() => void handleCommitStock(p.id, 'mbabane', mbQty + 1)}
                      className="w-6 h-6 rounded-md bg-white border border-[#D4D4D4] flex items-center justify-center hover:border-[#0A0A0A] disabled:opacity-40"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Today's Sales & Online Orders Ledger */}
      <section className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#0A0A0A]">
              Sales Ledger (In-Store &amp; Online)
            </h2>
            <p className="text-xs text-[#525252]">
              Every in-store POS sale and online WhatsApp checkout order recorded per store.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={ledgerTimeframe}
              onChange={(e) => setLedgerTimeframe(e.target.value as 'today' | 'all')}
              className="px-3 py-1.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-full text-xs font-semibold text-[#0A0A0A]"
            >
              <option value="today">Today</option>
              <option value="all">All Time</option>
            </select>
            <select
              value={ledgerBranch}
              onChange={(e) => setLedgerBranch(e.target.value as 'all' | BranchId)}
              className="px-3 py-1.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-full text-xs font-semibold text-[#0A0A0A]"
            >
              <option value="all">All Stores</option>
              <option value="manzini">Manzini</option>
              <option value="mbabane">Mbabane</option>
            </select>
            <select
              value={ledgerSource}
              onChange={(e) => setLedgerSource(e.target.value as 'all' | 'in-store' | 'online')}
              className="px-3 py-1.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-full text-xs font-semibold text-[#0A0A0A]"
            >
              <option value="all">All Channels</option>
              <option value="in-store">In-Store POS</option>
              <option value="online">Online Orders</option>
            </select>
          </div>
        </div>

        {posSalesLoading ? (
          <div className="py-10 text-center text-xs text-[#737373] flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>Loading sales ledger...</span>
          </div>
        ) : filteredSales.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#737373] border border-dashed border-[#D4D4D4] rounded-xl">
            No sales recorded for the selected filters yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredSales.map((sale) => {
              const isCancelled = sale.status === 'cancelled';
              return (
                <div
                  key={sale.id}
                  className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isCancelled
                      ? 'bg-[#FEF2F2]/60 border-[#FECACA] opacity-75'
                      : 'bg-[#F6F6F7] border-[#E5E5E5]'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-[#0A0A0A] text-white text-[10px] font-bold uppercase tracking-wider">
                        {sale.branchId === 'mbabane' ? 'Mbabane' : 'Manzini'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                          sale.source === 'in-store'
                            ? 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]'
                            : 'bg-[#DBEAFE] text-[#1E40AF] border-[#BFDBFE]'
                        }`}
                      >
                        {sale.source === 'in-store' ? 'In-Store POS' : 'Online'}
                      </span>
                      <span className="text-[11px] font-semibold uppercase text-[#525252]">
                        {sale.paymentMethod.toUpperCase()}
                      </span>
                      <span className="text-[11px] text-[#737373]">
                        {new Date(sale.createdAtMs).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-[#0A0A0A]">
                      {sale.items
                        .map((it) => `${it.productName} (${it.size}) × ${it.quantity}`)
                        .join(', ')}
                    </p>
                    {sale.customerNote && (
                      <p className="text-[11px] text-[#525252]">Note: {sale.customerNote}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`text-base font-bold tabular-nums ${
                        isCancelled ? 'line-through text-[#991B1B]' : 'text-[#0A0A0A]'
                      }`}
                    >
                      {formatPrice(sale.totalAmount)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void updatePosSaleStatus(
                          sale.id,
                          isCancelled ? 'completed' : 'cancelled'
                        )
                      }
                      className="px-3 py-1.5 rounded-full border border-[#D4D4D4] bg-white hover:border-[#0A0A0A] text-[11px] font-semibold text-[#0A0A0A]"
                    >
                      {isCancelled ? 'Restore Sale' : 'Cancel & Restore Stock'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
