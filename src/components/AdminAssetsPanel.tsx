import React, { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Download,
  Edit3,
  Plus,
  Search,
  Trash2,
  Wrench,
} from 'lucide-react';
import { formatPrice } from '../config/siteConfig';
import { useStore } from '../context/StoreContext';
import { AdminPaginationBar, paginateItems } from './AdminPaginationBar';
import {
  AssetCategory,
  AssetCondition,
  CompanyAsset,
  FinanceScope,
} from '../types/fragrance';

interface AdminAssetsPanelProps {
  onNotify: (title: string, subtitle: string) => void;
}

const ASSET_CATEGORIES: AssetCategory[] = [
  'Store Equipment',
  'Furniture & Displays',
  'POS & Tech',
  'Vehicles & Delivery',
  'Property & Fittings',
  'Other',
];

const ASSET_CONDITIONS: AssetCondition[] = [
  'New',
  'Good',
  'Fair',
  'Needs Repair',
  'Retired',
];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function scopeLabel(scope: FinanceScope): string {
  if (scope === 'manzini') return 'Manzini';
  if (scope === 'mbabane') return 'Mbabane';
  return 'Shared / Head Office';
}

function conditionTone(condition: AssetCondition): string {
  switch (condition) {
    case 'New':
    case 'Good':
      return 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]';
    case 'Fair':
      return 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]';
    case 'Needs Repair':
      return 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]';
    case 'Retired':
    default:
      return 'bg-[#F5F5F5] text-[#525252] border-[#D4D4D4]';
  }
}

export const AdminAssetsPanel: React.FC<AdminAssetsPanelProps> = ({ onNotify }) => {
  const { companyAssets, saveCompanyAsset, deleteCompanyAsset, operationsLoading } = useStore();

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<AssetCategory>('Store Equipment');
  const [branchScope, setBranchScope] = useState<FinanceScope>('manzini');
  const [quantity, setQuantity] = useState('1');
  const [purchaseCost, setPurchaseCost] = useState('');
  const [currentValue, setCurrentValue] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayIso());
  const [condition, setCondition] = useState<AssetCondition>('Good');
  const [serialOrTag, setSerialOrTag] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [scopeFilter, setScopeFilter] = useState<'all' | FinanceScope>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | AssetCategory>('all');
  const [assetsPage, setAssetsPage] = useState(1);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setCategory('Store Equipment');
    setBranchScope('manzini');
    setQuantity('1');
    setPurchaseCost('');
    setCurrentValue('');
    setPurchaseDate(todayIso());
    setCondition('Good');
    setSerialOrTag('');
    setNotes('');
  };

  const openEdit = (asset: CompanyAsset) => {
    setEditingId(asset.id);
    setName(asset.name);
    setCategory(asset.category);
    setBranchScope(asset.branchScope);
    setQuantity(String(asset.quantity));
    setPurchaseCost(String(asset.purchaseCost));
    setCurrentValue(String(asset.currentValue));
    setPurchaseDate(asset.purchaseDate || todayIso());
    setCondition(asset.condition);
    setSerialOrTag(asset.serialOrTag);
    setNotes(asset.notes);
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onNotify('Name Required', 'Enter a name for this company asset.');
      return;
    }
    const qty = Math.max(1, Math.floor(Number(quantity || 1)));
    const costNum = Math.max(0, Number(purchaseCost || 0));
    const valNum =
      currentValue.trim() === '' ? costNum : Math.max(0, Number(currentValue || 0));

    setSaving(true);
    try {
      await saveCompanyAsset(
        {
          name: name.trim(),
          category,
          branchScope,
          quantity: qty,
          purchaseCost: costNum,
          currentValue: valNum,
          purchaseDate: purchaseDate || todayIso(),
          condition,
          serialOrTag: serialOrTag.trim(),
          notes: notes.trim(),
        },
        editingId ?? undefined
      );
      onNotify(
        editingId ? 'Asset Updated' : 'Asset Added',
        `${name.trim()} (${qty}x) saved to Company Assets.`
      );
      resetForm();
      setShowForm(false);
    } catch (err) {
      onNotify('Save Failed', err instanceof Error ? err.message : 'Unable to save asset.');
    } finally {
      setSaving(false);
    }
  };

  const filteredAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return companyAssets.filter((a) => {
      if (scopeFilter !== 'all' && a.branchScope !== scopeFilter) return false;
      if (categoryFilter !== 'all' && a.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        a.serialOrTag.toLowerCase().includes(q) ||
        a.notes.toLowerCase().includes(q)
      );
    });
  }, [companyAssets, searchQuery, scopeFilter, categoryFilter]);

  useEffect(() => {
    setAssetsPage(1);
  }, [searchQuery, scopeFilter, categoryFilter]);

  const {
    pageItems: paginatedAssets,
    safePage: safeAssetsPage,
  } = useMemo(
    () => paginateItems(filteredAssets, assetsPage, 25),
    [filteredAssets, assetsPage]
  );

  const summary = useMemo(() => {
    let totalCurrentValue = 0;
    let totalPurchaseCost = 0;
    let totalUnits = 0;
    let repairCount = 0;
    let manziniValue = 0;
    let mbabaneValue = 0;

    for (const a of companyAssets) {
      if (a.condition === 'Retired') continue;
      const lineCurrent = a.currentValue * a.quantity;
      const lineCost = a.purchaseCost * a.quantity;
      totalCurrentValue += lineCurrent;
      totalPurchaseCost += lineCost;
      totalUnits += a.quantity;
      if (a.condition === 'Needs Repair') repairCount += 1;
      if (a.branchScope === 'manzini') manziniValue += lineCurrent;
      if (a.branchScope === 'mbabane') mbabaneValue += lineCurrent;
    }

    return {
      totalCurrentValue,
      totalPurchaseCost,
      totalUnits,
      repairCount,
      manziniValue,
      mbabaneValue,
    };
  }, [companyAssets]);

  const handleExportCsv = () => {
    const rows = [
      [
        'Asset Name',
        'Category',
        'Branch',
        'Qty',
        'Unit Cost (E)',
        'Total Purchase Cost (E)',
        'Unit Current Value (E)',
        'Total Current Value (E)',
        'Purchase Date',
        'Condition',
        'Serial / Tag',
        'Notes',
      ],
      ...filteredAssets.map((a) => [
        a.name,
        a.category,
        scopeLabel(a.branchScope),
        String(a.quantity),
        a.purchaseCost.toFixed(2),
        (a.purchaseCost * a.quantity).toFixed(2),
        a.currentValue.toFixed(2),
        (a.currentValue * a.quantity).toFixed(2),
        a.purchaseDate,
        a.condition,
        a.serialOrTag,
        a.notes,
      ]),
    ];

    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aurahut-company-assets-${todayIso()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header & CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#0A0A0A]">Company Assets Registry</h2>
          <p className="text-xs text-[#525252]">
            Track display shelves, fridges, POS tablets, generators, signage, and delivery vehicles owned by the business.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredAssets.length === 0}
            className="px-3.5 py-2.5 rounded-xl border border-[#D4D4D4] bg-white hover:border-[#0A0A0A] disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (showForm && !editingId) {
                setShowForm(false);
              } else {
                resetForm();
                setShowForm(true);
              }
            }}
            className="px-4 py-2.5 rounded-xl bg-[#0A0A0A] text-white hover:bg-[#262626] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>{showForm && !editingId ? 'Close Form' : 'Add Company Asset'}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[#0A0A0A] text-white rounded-2xl p-4 sm:p-5 space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-white/70">
            Total Asset Value (Active)
          </span>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums text-[#FACC15]">
            {formatPrice(summary.totalCurrentValue)}
          </p>
          <p className="text-[11px] text-white/70">
            Manzini {formatPrice(summary.manziniValue)} · Mbabane {formatPrice(summary.mbabaneValue)}
          </p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#525252]">
            Original Purchase Cost
          </span>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums text-[#0A0A0A]">
            {formatPrice(summary.totalPurchaseCost)}
          </p>
          <p className="text-[11px] text-[#525252]">
            What the business paid for active equipment
          </p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#525252]">
            Tracked Assets &amp; Units
          </span>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums text-[#0A0A0A]">
            {companyAssets.length} items
          </p>
          <p className="text-[11px] text-[#525252]">
            {summary.totalUnits} total active units across branches
          </p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#525252] flex items-center justify-between">
            <span>Needs Repair</span>
            <Wrench className="w-3.5 h-3.5 text-[#737373]" />
          </span>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums text-[#0A0A0A]">
            {summary.repairCount}
          </p>
          <p className="text-[11px] text-[#525252]">
            {summary.repairCount === 0
              ? 'All company equipment working well'
              : 'Items flagged for maintenance or replacement'}
          </p>
        </div>
      </div>

      {/* Add / Edit Asset Form */}
      {showForm && (
        <form
          onSubmit={handleSave}
          className="bg-white border border-[#0A0A0A] rounded-2xl p-4 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
            <h3 className="text-sm font-bold text-[#0A0A0A]">
              {editingId ? 'Edit Company Asset' : 'Register New Company Asset'}
            </h3>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm(false);
              }}
              className="text-xs font-semibold text-[#525252] hover:text-[#0A0A0A]"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#525252] mb-1">
                Asset Name *
              </label>
              <input
                type="text"
                required
                maxLength={140}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Glass Perfume Display Cabinet, iPad POS, Delivery Bike"
                className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#525252] mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AssetCategory)}
                className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs"
              >
                {ASSET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#525252] mb-1">
                Location / Store
              </label>
              <select
                value={branchScope}
                onChange={(e) => setBranchScope(e.target.value as FinanceScope)}
                className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs"
              >
                <option value="manzini">Manzini Store</option>
                <option value="mbabane">Mbabane Store</option>
                <option value="shared">Shared / Head Office</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#525252] mb-1">
                Quantity
              </label>
              <input
                type="number"
                min={1}
                max={100000}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs tabular-nums"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#525252] mb-1">
                Unit Purchase Cost (E)
              </label>
              <input
                type="number"
                min={0}
                step="any"
                value={purchaseCost}
                onChange={(e) => setPurchaseCost(e.target.value)}
                placeholder="e.g. 3500"
                className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs tabular-nums"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#525252] mb-1">
                Current Value Each (E)
              </label>
              <input
                type="number"
                min={0}
                step="any"
                value={currentValue}
                onChange={(e) => setCurrentValue(e.target.value)}
                placeholder={purchaseCost ? `Defaults to E${purchaseCost}` : 'e.g. 2800'}
                className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs tabular-nums"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#525252] mb-1">
                Condition
              </label>
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value as AssetCondition)}
                className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs"
              >
                {ASSET_CONDITIONS.map((cond) => (
                  <option key={cond} value={cond}>
                    {cond}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#525252] mb-1">
                Date Acquired
              </label>
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#525252] mb-1">
                Serial / Tag / Plate (Optional)
              </label>
              <input
                type="text"
                maxLength={100}
                value={serialOrTag}
                onChange={(e) => setSerialOrTag(e.target.value)}
                placeholder="Serial no., number plate..."
                className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#525252] mb-1">
                Notes (Optional)
              </label>
              <input
                type="text"
                maxLength={400}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Supplier warranty, branch placement, service notes..."
                className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#E5E5E5]">
            <p className="text-xs text-[#525252] tabular-nums">
              Estimated Total Current Value:{' '}
              <strong className="text-[#0A0A0A]">
                {formatPrice(
                  Math.max(1, Math.floor(Number(quantity || 1))) *
                    Math.max(
                      0,
                      Number(currentValue.trim() === '' ? purchaseCost || 0 : currentValue || 0)
                    )
                )}
              </strong>
            </p>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-full bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-45 text-xs font-semibold uppercase tracking-wider"
            >
              {saving ? 'Saving Asset...' : editingId ? 'Save Changes' : 'Save Asset'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filters + List */}
      <section className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#737373] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search assets by name, serial tag, or notes..."
              className="w-full pl-10 pr-4 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs"
            />
          </div>
          <select
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value as 'all' | FinanceScope)}
            className="px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs font-semibold"
          >
            <option value="all">All Locations</option>
            <option value="manzini">Manzini</option>
            <option value="mbabane">Mbabane</option>
            <option value="shared">Shared / Head Office</option>
          </select>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | AssetCategory)}
            className="px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs font-semibold"
          >
            <option value="all">All Categories</option>
            {ASSET_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {operationsLoading ? (
          <p className="py-10 text-center text-xs text-[#737373]">Loading company assets...</p>
        ) : filteredAssets.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#737373] border border-dashed border-[#D4D4D4] rounded-xl space-y-2">
            <Box className="w-6 h-6 text-[#A3A3A3] mx-auto" />
            <p>
              No company assets recorded yet. Add your shelves, POS devices, fixtures, or vehicles above.
            </p>
          </div>
        ) : (
          <div className="border border-[#E5E5E5] rounded-xl overflow-hidden">
            <div className="divide-y divide-[#E5E5E5]">
              {paginatedAssets.map((asset) => {
              const totalCurrent = asset.currentValue * asset.quantity;
              const totalCost = asset.purchaseCost * asset.quantity;
              const confirmingDelete = confirmDeleteId === asset.id;
              return (
                <div
                  key={asset.id}
                  className="p-3.5 sm:px-4 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#0A0A0A]">{asset.name}</span>
                      <span className="text-[11px] font-semibold text-[#525252]">
                        · {asset.category}
                      </span>
                      <span className="text-[11px] font-semibold text-[#525252]">
                        · {scopeLabel(asset.branchScope)}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider ${conditionTone(
                          asset.condition
                        )}`}
                      >
                        {asset.condition}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#525252]">
                      Qty: <strong className="text-[#0A0A0A]">{asset.quantity}</strong> · Cost:{' '}
                      {formatPrice(totalCost)}
                      {asset.purchaseDate ? ` · Acquired ${asset.purchaseDate}` : ''}
                      {asset.serialOrTag ? ` · Tag: ${asset.serialOrTag}` : ''}
                    </p>
                    {asset.notes && <p className="text-[11px] text-[#737373]">{asset.notes}</p>}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <span className="block text-[10px] uppercase tracking-wider text-[#737373]">
                        Current Value
                      </span>
                      <span className="text-sm font-bold tabular-nums text-[#0A0A0A]">
                        {formatPrice(totalCurrent)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => openEdit(asset)}
                      aria-label={`Edit ${asset.name}`}
                      className="p-2 rounded-lg border border-[#E5E5E5] hover:border-[#0A0A0A] text-[#525252] hover:text-[#0A0A0A]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    {confirmingDelete ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await deleteCompanyAsset(asset.id);
                              onNotify('Asset Removed', `${asset.name} deleted from registry.`);
                            } catch (err) {
                              onNotify(
                                'Delete Failed',
                                err instanceof Error ? err.message : 'Unable to delete asset.'
                              );
                            } finally {
                              setConfirmDeleteId(null);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#DC2626] text-white text-[11px] font-semibold"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 rounded-lg border border-[#D4D4D4] text-[11px]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(asset.id)}
                        aria-label={`Delete ${asset.name}`}
                        className="p-2 rounded-lg border border-[#E5E5E5] hover:border-[#DC2626] text-[#737373] hover:text-[#DC2626]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            </div>
            <AdminPaginationBar
              currentPage={safeAssetsPage}
              totalItems={filteredAssets.length}
              pageSize={25}
              onPageChange={setAssetsPage}
              itemLabel="assets"
            />
          </div>
        )}
      </section>
    </div>
  );
};
