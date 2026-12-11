import React, { useMemo, useState } from 'react';
import {
  Check,
  PackageCheck,
  Plus,
  Search,
  Trash2,
  Truck,
} from 'lucide-react';
import { formatPrice, siteConfig } from '../config/siteConfig';
import { useStore } from '../context/StoreContext';
import { BranchId } from '../types/fragrance';
import {
  SearchablePerfumeOption,
  SearchablePerfumeSelect,
} from './SearchablePerfumeSelect';

interface AdminStockPurchasesPanelProps {
  onNotify: (title: string, subtitle: string) => void;
}

function getTodayDateString(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const AdminStockPurchasesPanel: React.FC<AdminStockPurchasesPanelProps> = ({
  onNotify,
}) => {
  const { perfumes, stockPurchases, recordStockPurchase, deleteStockPurchase } = useStore();

  const [useCustomItem, setUseCustomItem] = useState(false);
  const [selectedPerfumeId, setSelectedPerfumeId] = useState('');
  const [customItemName, setCustomItemName] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [branchId, setBranchId] = useState<BranchId>('manzini');
  const [quantityInput, setQuantityInput] = useState('10');
  const [totalCostInput, setTotalCostInput] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(getTodayDateString());
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [addToBranchStock, setAddToBranchStock] = useState(true);
  const [logAsExpense, setLogAsExpense] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [branchFilter, setBranchFilter] = useState<'all' | BranchId>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const perfumeOptions: SearchablePerfumeOption[] = useMemo(
    () =>
      perfumes.map((p) => ({
        product: p,
        detailLabel: `Manzini ${p.branchStock?.manzini ?? 0} · Mbabane ${p.branchStock?.mbabane ?? 0}`,
      })),
    [perfumes]
  );

  const selectedPerfume = useMemo(
    () => perfumes.find((p) => p.id === selectedPerfumeId) ?? null,
    [perfumes, selectedPerfumeId]
  );

  const stats = useMemo(() => {
    let totalSpent = 0;
    let totalUnits = 0;
    let manziniUnits = 0;
    let mbabaneUnits = 0;
    for (const row of stockPurchases) {
      totalSpent += row.totalCost;
      totalUnits += row.quantity;
      if (row.branchId === 'manzini') manziniUnits += row.quantity;
      if (row.branchId === 'mbabane') mbabaneUnits += row.quantity;
    }
    return { totalSpent, totalUnits, manziniUnits, mbabaneUnits };
  }, [stockPurchases]);

  const filteredPurchases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stockPurchases.filter((row) => {
      if (branchFilter !== 'all' && row.branchId !== branchFilter) return false;
      if (!q) return true;
      return (
        row.perfumeName.toLowerCase().includes(q) ||
        row.supplierName.toLowerCase().includes(q) ||
        row.reference.toLowerCase().includes(q) ||
        row.notes.toLowerCase().includes(q)
      );
    });
  }, [stockPurchases, searchQuery, branchFilter]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Math.max(1, Math.round(Number(quantityInput) || 0));
    const cost = Math.max(0, Number(totalCostInput) || 0);
    const resolvedName = useCustomItem
      ? customItemName.trim()
      : selectedPerfume?.name ?? '';

    if (!resolvedName) {
      onNotify('Select Item', 'Choose a perfume or enter an item/supply name.');
      return;
    }
    if (!supplierName.trim()) {
      onNotify('Supplier Required', 'Enter the supplier or wholesaler name.');
      return;
    }
    if (cost <= 0) {
      onNotify('Enter Cost', 'Enter the total amount paid for this stock purchase.');
      return;
    }

    setSubmitting(true);
    try {
      await recordStockPurchase({
        supplierName: supplierName.trim(),
        perfumeId: useCustomItem ? '' : selectedPerfume?.id ?? '',
        perfumeName: resolvedName,
        branchId,
        quantity: qty,
        totalCost: cost,
        purchaseDate: purchaseDate || getTodayDateString(),
        reference: reference.trim(),
        notes: notes.trim(),
        addToBranchStock: !useCustomItem && Boolean(selectedPerfume) && addToBranchStock,
        logAsExpense,
      });

      onNotify(
        'Stock Purchase Saved',
        `${qty} × ${resolvedName} (${formatPrice(cost)}) recorded for ${branchId === 'manzini' ? 'Manzini' : 'Mbabane'}.`
      );
      setSelectedPerfumeId('');
      setCustomItemName('');
      setQuantityInput('10');
      setTotalCostInput('');
      setReference('');
      setNotes('');
    } catch (err) {
      onNotify(
        'Could Not Save Purchase',
        err instanceof Error ? err.message : 'Please check your values and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
            Total Stock Spend
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[#0A0A0A] tabular-nums">
            {formatPrice(stats.totalSpent)}
          </p>
          <p className="text-[11px] text-[#525252] mt-0.5">
            {stockPurchases.length} recorded deliveries
          </p>
        </div>
        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
            Total Units Restocked
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[#0A0A0A] tabular-nums">
            {stats.totalUnits}
          </p>
          <p className="text-[11px] text-[#525252] mt-0.5">All deliveries</p>
        </div>
        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
            Manzini Restocked
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[#0A0A0A] tabular-nums">
            {stats.manziniUnits} units
          </p>
          <p className="text-[11px] text-[#525252] mt-0.5">Flagship stock</p>
        </div>
        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
            Mbabane Restocked
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[#0A0A0A] tabular-nums">
            {stats.mbabaneUnits} units
          </p>
          <p className="text-[11px] text-[#525252] mt-0.5">Boutique stock</p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Form Card */}
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-5 bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#0A0A0A]">Record Stock Purchase</h3>
              <p className="text-xs text-[#737373]">
                Log supplier restocks and optionally update shop quantity.
              </p>
            </div>
            <Truck className="w-5 h-5 text-[#0A0A0A] shrink-0" />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setUseCustomItem(false)}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                !useCustomItem
                  ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                  : 'bg-white text-[#525252] border-[#D4D4D4]'
              }`}
            >
              Catalogue Perfume
            </button>
            <button
              type="button"
              onClick={() => setUseCustomItem(true)}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                useCustomItem
                  ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                  : 'bg-white text-[#525252] border-[#D4D4D4]'
              }`}
            >
              Bottles / Supplies / Other
            </button>
          </div>

          {!useCustomItem ? (
            <div>
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                Perfume Restocked
              </label>
              <SearchablePerfumeSelect
                options={perfumeOptions}
                value={selectedPerfumeId}
                onChange={setSelectedPerfumeId}
                placeholder="Search perfume by name or house..."
              />
            </div>
          ) : (
            <div>
              <label
                htmlFor="stock-custom-item"
                className="block text-xs font-semibold text-[#0A0A0A] mb-1.5"
              >
                Supply / Item Description
              </label>
              <input
                id="stock-custom-item"
                type="text"
                value={customItemName}
                onChange={(e) => setCustomItemName(e.target.value)}
                placeholder="e.g. Empty 10ml Atomizers (100 pack)"
                className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="stock-supplier"
                className="block text-xs font-semibold text-[#0A0A0A] mb-1.5"
              >
                Supplier / Wholesaler
              </label>
              <input
                id="stock-supplier"
                type="text"
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder="e.g. Lattafa Wholesale"
                required
                className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              />
            </div>

            <div>
              <label
                htmlFor="stock-branch"
                className="block text-xs font-semibold text-[#0A0A0A] mb-1.5"
              >
                Receiving Shop
              </label>
              <select
                id="stock-branch"
                value={branchId}
                onChange={(e) => setBranchId(e.target.value as BranchId)}
                className="w-full px-3.5 py-2.5 bg-white border border-[#D4D4D4] rounded-xl text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
              >
                {siteConfig.branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="stock-qty"
                className="block text-xs font-semibold text-[#0A0A0A] mb-1.5"
              >
                Quantity
              </label>
              <input
                id="stock-qty"
                type="number"
                min={1}
                value={quantityInput}
                onChange={(e) => setQuantityInput(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm font-semibold tabular-nums text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              />
            </div>

            <div>
              <label
                htmlFor="stock-cost"
                className="block text-xs font-semibold text-[#0A0A0A] mb-1.5"
              >
                Total Cost ({siteConfig.currency.symbol})
              </label>
              <input
                id="stock-cost"
                type="number"
                min={0}
                step="0.01"
                value={totalCostInput}
                onChange={(e) => setTotalCostInput(e.target.value)}
                placeholder="0.00"
                required
                className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm font-semibold tabular-nums text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              />
            </div>

            <div>
              <label
                htmlFor="stock-date"
                className="block text-xs font-semibold text-[#0A0A0A] mb-1.5"
              >
                Purchase Date
              </label>
              <input
                id="stock-date"
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full px-3 py-2.5 bg-white border border-[#D4D4D4] rounded-xl text-sm text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="stock-ref"
                className="block text-xs font-semibold text-[#0A0A0A] mb-1.5"
              >
                Invoice / Reference #
              </label>
              <input
                id="stock-ref"
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="Optional invoice number"
                className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              />
            </div>

            <div>
              <label
                htmlFor="stock-notes"
                className="block text-xs font-semibold text-[#0A0A0A] mb-1.5"
              >
                Notes
              </label>
              <input
                id="stock-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional notes"
                className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              />
            </div>
          </div>

          <div className="space-y-2 pt-1">
            {!useCustomItem && (
              <label className="flex items-center gap-2.5 text-xs text-[#262626] cursor-pointer">
                <input
                  type="checkbox"
                  checked={addToBranchStock}
                  onChange={(e) => setAddToBranchStock(e.target.checked)}
                  className="w-4 h-4 accent-[#0A0A0A] rounded"
                />
                <span>
                  Automatically add these units to{' '}
                  <strong>{branchId === 'manzini' ? 'Manzini' : 'Mbabane'}</strong> live stock
                </span>
              </label>
            )}

            <label className="flex items-center gap-2.5 text-xs text-[#262626] cursor-pointer">
              <input
                type="checkbox"
                checked={logAsExpense}
                onChange={(e) => setLogAsExpense(e.target.checked)}
                className="w-4 h-4 accent-[#0A0A0A] rounded"
              />
              <span>Also log this amount in Business Expenses (Stock Restock)</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 px-4 bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-50 rounded-xl text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>{submitting ? 'Saving Purchase...' : 'Save Stock Purchase'}</span>
          </button>
        </form>

        {/* Ledger Table Card */}
        <div className="xl:col-span-7 bg-white border border-[#E5E5E5] rounded-2xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#E5E5E5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#0A0A0A]">Stock Purchases Ledger</h3>
              <p className="text-xs text-[#737373]">
                {filteredPurchases.length} of {stockPurchases.length} entries shown
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search item, supplier..."
                  className="pl-8 pr-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                />
              </div>

              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value as 'all' | BranchId)}
                aria-label="Filter stock purchases by shop"
                className="px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
              >
                <option value="all">All Shops</option>
                <option value="manzini">Manzini</option>
                <option value="mbabane">Mbabane</option>
              </select>
            </div>
          </div>

          {filteredPurchases.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <PackageCheck className="w-7 h-7 mx-auto text-[#737373]" />
              <p className="text-sm font-bold text-[#0A0A0A]">No Stock Purchases Found</p>
              <p className="text-xs text-[#737373]">
                Record your first supplier invoice or restock delivery using the form.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#F0F0F0]">
              {filteredPurchases.map((row) => (
                <div
                  key={row.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAFAFB] transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#0A0A0A]">
                        {row.perfumeName}
                      </span>
                      <span className="text-xs font-semibold text-[#525252] tabular-nums">
                        ×{row.quantity}
                      </span>
                    </div>
                    <p className="text-xs text-[#525252]">
                      Supplier: <strong className="text-[#0A0A0A]">{row.supplierName}</strong>
                      {' · '}
                      {row.branchId === 'manzini' ? 'Manzini' : 'Mbabane'}
                      {' · '}
                      <span className="tabular-nums">{row.purchaseDate}</span>
                      {row.reference ? ` · Ref: ${row.reference}` : ''}
                    </p>
                    <p className="text-[11px] text-[#737373]">
                      {row.addedToBranchStock ? 'Added to branch stock' : 'Stock qty unchanged'}
                      {' · '}
                      {row.loggedAsExpense ? 'Logged in Expenses' : 'Not logged in Expenses'}
                      {row.notes ? ` · ${row.notes}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <span className="text-sm font-bold text-[#0A0A0A] tabular-nums">
                      {formatPrice(row.totalCost)}
                    </span>

                    {confirmDeleteId === row.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteStockPurchase(row.id);
                            setConfirmDeleteId(null);
                            onNotify('Purchase Deleted', `${row.perfumeName} entry removed.`);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#DC2626] text-white text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <Check className="w-3 h-3" />
                          <span>Confirm</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1 rounded-lg border border-[#D4D4D4] text-[11px] font-semibold text-[#525252]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(row.id)}
                        aria-label={`Delete purchase ${row.perfumeName}`}
                        className="p-2 rounded-lg text-[#737373] hover:text-[#DC2626] hover:bg-[#FEE2E2]/50 transition-colors"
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
