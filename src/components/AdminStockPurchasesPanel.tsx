import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Edit3,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  Loader2,
  PackageCheck,
  PackagePlus,
  Plus,
  Printer,
  Search,
  Sparkles,
  Trash2,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import { formatPrice, siteConfig } from '../config/siteConfig';
import { useStore } from '../context/StoreContext';
import { AdminPaginationBar, paginateItems } from './AdminPaginationBar';
import {
  BranchId,
  FragranceProduct,
  StockTransfer,
  StockTransferItem,
  SupplyItem,
  SupplyItemType,
} from '../types/fragrance';
import {
  SearchablePerfumeOption,
  SearchablePerfumeSelect,
} from './SearchablePerfumeSelect';

interface AdminStockPurchasesPanelProps {
  onNotify: (title: string, subtitle: string) => void;
}

type PanelSubTab = 'receive' | 'supplies' | 'transfers' | 'ledger';
type RowActionMode = 'match-existing' | 'create-new' | 'custom-only';

interface DraftBatchRow {
  localId: string;
  rawLabel: string;
  itemKind: 'perfume' | 'supply';
  actionMode: RowActionMode;
  matchedId: string;
  itemName: string;
  brandHint: string;
  sizeLabel: string;
  supplyType: SupplyItemType;
  newRetailPrice: string;
  totalQty: number;
  manziniQty: number;
  mbabaneQty: number;
  unitCost: number;
  lineTotal: number;
  isNewSuggestion: boolean;
}

interface ScannedInvoiceResponse {
  supplierName: string;
  invoiceReference: string;
  invoiceDate: string;
  totalInvoiceCost: number;
  notes: string;
  items: Array<{
    rawName: string;
    itemKind: 'perfume' | 'bottle' | 'atomiser' | 'packaging';
    bottleSize: string;
    brandHint: string;
    quantity: number;
    unitCost: number;
    lineTotal: number;
    isNewSuggestion: boolean;
  }>;
  error?: string;
}

const STANDARD_BOTTLE_SIZE_PRESETS = ['5ml', '10ml', '22ml', '30ml', '50ml', '100ml', 'Universal'];

const SUPPLY_TYPE_LABELS: Record<SupplyItemType, string> = {
  atomiser: 'Atomiser / Vial',
  bottle: 'Empty Bottle',
  box: 'Gift Box / Bag',
  label: 'Sticker / Label',
  'oil-base': 'Perfume Oil / Base',
  other: 'Other Supply',
};

function getTodayDateString(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function makeLocalId(prefix = 'row'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function normalizeMatchText(value: string): string {
  return value
    .toLowerCase()
    .replace(/\b(eau de parfum|edp|edt|extrait|parfum|perfume|empty|bottle|bottles|atomiser|atomisers|atomizer|atomizers|decant|vial|vials|ml)\b/gi, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function findBestPerfumeMatch(
  rawName: string,
  perfumes: FragranceProduct[]
): FragranceProduct | null {
  const cleaned = normalizeMatchText(rawName);
  if (!cleaned) return null;
  const queryTokens = cleaned.split(/\s+/).filter((t) => t.length >= 2);
  if (queryTokens.length === 0) return null;

  let best: FragranceProduct | null = null;
  let bestScore = 0;

  for (const p of perfumes) {
    const targetFull = normalizeMatchText(`${p.name} ${p.brand}`);
    const targetName = normalizeMatchText(p.name);
    if (!targetName) continue;

    if (targetName === cleaned || targetFull === cleaned) {
      return p;
    }

    let score = 0;
    if (targetName.includes(cleaned) || cleaned.includes(targetName)) {
      score += 0.65;
    }

    let matchedTokens = 0;
    for (const token of queryTokens) {
      if (targetFull.includes(token)) matchedTokens += 1;
    }
    const tokenRatio = matchedTokens / queryTokens.length;
    score += tokenRatio * 0.6;

    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }

  return bestScore >= 0.72 ? best : null;
}

function findBestSupplyMatch(
  rawName: string,
  bottleSize: string,
  supplyItems: SupplyItem[]
): SupplyItem | null {
  const sizeNorm = bottleSize.trim().toLowerCase();
  const queryLower = `${rawName} ${bottleSize}`.toLowerCase();

  let best: SupplyItem | null = null;
  let bestScore = 0;

  for (const s of supplyItems) {
    let score = 0;
    const itemSizeNorm = s.sizeLabel.trim().toLowerCase();
    if (sizeNorm && itemSizeNorm === sizeNorm) {
      score += 0.6;
    }
    const sNameNorm = normalizeMatchText(s.name);
    const qNorm = normalizeMatchText(rawName);
    if (sNameNorm && qNorm && (sNameNorm.includes(qNorm) || qNorm.includes(sNameNorm))) {
      score += 0.5;
    }
    if (
      (s.itemType === 'atomiser' || s.itemType === 'bottle') &&
      (queryLower.includes('bottle') || queryLower.includes('atomis') || queryLower.includes('atomiz') || queryLower.includes('decant') || queryLower.includes('vial'))
    ) {
      score += 0.2;
    }
    if (s.itemType === 'box' && (queryLower.includes('box') || queryLower.includes('bag') || queryLower.includes('gift'))) {
      score += 0.45;
    }
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }

  return bestScore >= 0.65 ? best : null;
}

function createEmptyPerfumeRow(): DraftBatchRow {
  return {
    localId: makeLocalId('perf'),
    rawLabel: '',
    itemKind: 'perfume',
    actionMode: 'match-existing',
    matchedId: '',
    itemName: '',
    brandHint: '',
    sizeLabel: '100ml',
    supplyType: 'atomiser',
    newRetailPrice: '',
    totalQty: 5,
    manziniQty: 5,
    mbabaneQty: 0,
    unitCost: 0,
    lineTotal: 0,
    isNewSuggestion: false,
  };
}

function createEmptySupplyRow(
  presetSize = '10ml',
  supplyItems: SupplyItem[] = []
): DraftBatchRow {
  const matchedSupply = supplyItems.find(
    (s) => s.sizeLabel.toLowerCase() === presetSize.toLowerCase()
  );
  const supplyType: SupplyItemType =
    presetSize === 'Universal'
      ? 'box'
      : presetSize === '100ml' || presetSize === '22ml'
        ? 'bottle'
        : 'atomiser';
  const defaultName =
    presetSize === 'Universal'
      ? 'AuraHut Presentation Gift Boxes'
      : `${presetSize} Empty Bottles / Atomisers`;

  return {
    localId: makeLocalId('sup'),
    rawLabel: defaultName,
    itemKind: 'supply',
    actionMode: matchedSupply ? 'match-existing' : 'create-new',
    matchedId: matchedSupply?.id ?? '',
    itemName: matchedSupply?.name ?? defaultName,
    brandHint: '',
    sizeLabel: matchedSupply?.sizeLabel ?? presetSize,
    supplyType: matchedSupply?.itemType ?? supplyType,
    newRetailPrice: '',
    totalQty: 50,
    manziniQty: 50,
    mbabaneQty: 0,
    unitCost: matchedSupply?.unitCost ?? 0,
    lineTotal: matchedSupply ? Math.round(matchedSupply.unitCost * 50 * 100) / 100 : 0,
    isNewSuggestion: !matchedSupply,
  };
}

function readFileAsBase64(file: File): Promise<{ base64: string; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({ base64, dataUrl: result });
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

export const AdminStockPurchasesPanel: React.FC<AdminStockPurchasesPanelProps> = ({
  onNotify,
}) => {
  const {
    perfumes,
    stockPurchases,
    supplyItems,
    stockTransfers,
    deleteStockPurchase,
    saveSupplyItem,
    adjustSupplyItemStock,
    deleteSupplyItem,
    initializeStandardSupplyBottles,
    transferStockBetweenBranches,
    deleteStockTransfer,
    recordBatchStockReceiving,
  } = useStore();

  const [activeSubTab, setActiveSubTab] = useState<PanelSubTab>('receive');

  // --- Receive & Scan Invoice State ---
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [invoiceFileName, setInvoiceFileName] = useState('');
  const [invoiceMimeType, setInvoiceMimeType] = useState('');
  const [invoiceBase64, setInvoiceBase64] = useState('');
  const [invoicePreviewUrl, setInvoicePreviewUrl] = useState('');
  const [whatsappText, setWhatsappText] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanBanner, setScanBanner] = useState<string | null>(null);

  const [supplierName, setSupplierName] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(getTodayDateString());
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [logAsExpense, setLogAsExpense] = useState(true);
  const [batchRows, setBatchRows] = useState<DraftBatchRow[]>([createEmptyPerfumeRow()]);
  const [submittingBatch, setSubmittingBatch] = useState(false);

  // --- Empty Bottles & Supplies State ---
  const [supplySearch, setSupplySearch] = useState('');
  const [supplyFilter, setSupplyFilter] = useState<'all' | 'low' | 'bottles' | 'packaging'>('all');
  const [editingSupplyId, setEditingSupplyId] = useState<string | null>(null);
  const [supName, setSupName] = useState('');
  const [supType, setSupType] = useState<SupplyItemType>('atomiser');
  const [supSizeLabel, setSupSizeLabel] = useState('10ml');
  const [supUnitCost, setSupUnitCost] = useState('10');
  const [supLowThreshold, setSupLowThreshold] = useState('20');
  const [supManziniStock, setSupManziniStock] = useState('0');
  const [supMbabaneStock, setSupMbabaneStock] = useState('0');
  const [supNotes, setSupNotes] = useState('');
  const [savingSupply, setSavingSupply] = useState(false);
  const [seedingDefaults, setSeedingDefaults] = useState(false);
  const [confirmDeleteSupplyId, setConfirmDeleteSupplyId] = useState<string | null>(null);

  // --- Branch Transfer State (Manzini -> Mbabane) ---
  const [fromBranch, setFromBranch] = useState<BranchId>('manzini');
  const [toBranch, setToBranch] = useState<BranchId>('mbabane');
  const [transferDate, setTransferDate] = useState(getTodayDateString());
  const [transferRef, setTransferRef] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [transferPickerKind, setTransferPickerKind] = useState<'perfume' | 'supply'>('perfume');
  const [pickerPerfumeId, setPickerPerfumeId] = useState('');
  const [pickerSupplyId, setPickerSupplyId] = useState('');
  const [pickerQty, setPickerQty] = useState('2');
  const [transferBasket, setTransferBasket] = useState<StockTransferItem[]>([]);
  const [submittingTransfer, setSubmittingTransfer] = useState(false);
  const [confirmDeleteTransferId, setConfirmDeleteTransferId] = useState<string | null>(null);
  const [printableTransfer, setPrintableTransfer] = useState<StockTransfer | null>(null);

  // --- Ledger Filter State ---
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerBranchFilter, setLedgerBranchFilter] = useState<'all' | BranchId>('all');
  const [ledgerKindFilter, setLedgerKindFilter] = useState<'all' | 'perfume' | 'supply'>('all');
  const [suppliesPage, setSuppliesPage] = useState(1);
  const [purchasesPage, setPurchasesPage] = useState(1);
  const [purchasesPageSize, setPurchasesPageSize] = useState(25);
  const [confirmDeletePurchaseId, setConfirmDeletePurchaseId] = useState<string | null>(null);

  const perfumeOptions: SearchablePerfumeOption[] = useMemo(
    () =>
      perfumes.map((p) => ({
        product: p,
        detailLabel: `Mnz ${p.branchStock?.manzini ?? 0} · Mba ${p.branchStock?.mbabane ?? 0}`,
      })),
    [perfumes]
  );

  const stats = useMemo(() => {
    let totalSpent = 0;
    let totalUnits = 0;
    for (const row of stockPurchases) {
      totalSpent += row.totalCost;
      totalUnits += row.quantity;
    }
    const lowSupplies = supplyItems.filter((s) => {
      const total = (s.branchStock?.manzini ?? 0) + (s.branchStock?.mbabane ?? 0);
      return total <= s.lowStockThreshold;
    }).length;
    const totalTransferUnits = stockTransfers.reduce((sum, t) => sum + t.totalUnits, 0);
    return {
      totalSpent,
      totalUnits,
      lowSupplies,
      totalTransferUnits,
    };
  }, [stockPurchases, supplyItems, stockTransfers]);

  const missingStandardBottles = useMemo(() => {
    const existingSizes = new Set(supplyItems.map((s) => s.sizeLabel.trim().toLowerCase()));
    return ['5ml', '10ml', '22ml', '100ml'].some((sz) => !existingSizes.has(sz));
  }, [supplyItems]);

  const batchSummary = useMemo(() => {
    let activeCount = 0;
    let totalManzini = 0;
    let totalMbabane = 0;
    let newPerfumes = 0;
    let newSupplies = 0;
    let grandTotal = 0;

    for (const r of batchRows) {
      if (!r.itemName.trim() || r.manziniQty + r.mbabaneQty <= 0) continue;
      activeCount += 1;
      totalManzini += r.manziniQty;
      totalMbabane += r.mbabaneQty;
      grandTotal += r.lineTotal;
      if (r.actionMode === 'create-new') {
        if (r.itemKind === 'perfume') newPerfumes += 1;
        else newSupplies += 1;
      }
    }
    return { activeCount, totalManzini, totalMbabane, newPerfumes, newSupplies, grandTotal };
  }, [batchRows]);

  const filteredSupplies = useMemo(() => {
    const q = supplySearch.trim().toLowerCase();
    return supplyItems.filter((s) => {
      const totalQty = (s.branchStock?.manzini ?? 0) + (s.branchStock?.mbabane ?? 0);
      if (supplyFilter === 'low' && totalQty > s.lowStockThreshold) return false;
      if (supplyFilter === 'bottles' && s.itemType !== 'bottle' && s.itemType !== 'atomiser') {
        return false;
      }
      if (supplyFilter === 'packaging' && s.itemType !== 'box' && s.itemType !== 'label' && s.itemType !== 'other') {
        return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.sizeLabel.toLowerCase().includes(q) ||
        s.notes.toLowerCase().includes(q)
      );
    });
  }, [supplyItems, supplySearch, supplyFilter]);

  const filteredPurchases = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return stockPurchases.filter((row) => {
      if (ledgerBranchFilter !== 'all' && row.branchId !== ledgerBranchFilter) return false;
      const inferredKind = row.itemKind ?? (row.perfumeId ? 'perfume' : 'supply');
      if (ledgerKindFilter !== 'all' && inferredKind !== ledgerKindFilter) return false;
      if (!q) return true;
      return (
        row.perfumeName.toLowerCase().includes(q) ||
        row.supplierName.toLowerCase().includes(q) ||
        row.reference.toLowerCase().includes(q) ||
        (row.sizeLabel ?? '').toLowerCase().includes(q) ||
        row.notes.toLowerCase().includes(q)
      );
    });
  }, [stockPurchases, ledgerSearch, ledgerBranchFilter, ledgerKindFilter]);

  React.useEffect(() => {
    setSuppliesPage(1);
  }, [supplySearch, supplyFilter]);

  React.useEffect(() => {
    setPurchasesPage(1);
  }, [ledgerSearch, ledgerBranchFilter, ledgerKindFilter]);

  const {
    pageItems: paginatedSupplies,
    safePage: safeSuppliesPage,
  } = useMemo(
    () => paginateItems(filteredSupplies, suppliesPage, 20),
    [filteredSupplies, suppliesPage]
  );

  const {
    pageItems: paginatedPurchases,
    safePage: safePurchasesPage,
  } = useMemo(
    () => paginateItems(filteredPurchases, purchasesPage, purchasesPageSize),
    [filteredPurchases, purchasesPage, purchasesPageSize]
  );

  // --- File Selection for AI Scanner ---
  const handleInvoiceFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanError(null);

    if (file.size > 10 * 1024 * 1024) {
      setScanError('Invoice file is larger than 10MB. Please choose a smaller photo or PDF.');
      return;
    }

    try {
      const { base64, dataUrl } = await readFileAsBase64(file);
      const mime = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
      setInvoiceFileName(file.name);
      setInvoiceMimeType(mime);
      setInvoiceBase64(base64);
      setInvoicePreviewUrl(mime.startsWith('image/') ? dataUrl : '');
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Unable to read that invoice file.');
    }
  };

  const clearUploadedInvoice = () => {
    setInvoiceFileName('');
    setInvoiceMimeType('');
    setInvoiceBase64('');
    setInvoicePreviewUrl('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // --- Call Gemini Invoice Scanner ---
  const handleScanInvoice = async () => {
    setScanError(null);
    setScanBanner(null);

    if (!invoiceBase64 && !whatsappText.trim()) {
      setScanError(
        'Upload a receipt/invoice photo or PDF, OR paste the WhatsApp supplier message first.'
      );
      return;
    }

    setScanning(true);
    try {
      const response = await fetch('/api/scan-supplier-invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceText: whatsappText.trim(),
          imageBase64: invoiceBase64 || undefined,
          imageMimeType: invoiceMimeType || undefined,
          catalogNames: perfumes.slice(0, 220).map((p) => `${p.name} (${p.brand})`),
          supplyNames: supplyItems.slice(0, 80).map((s) => `${s.name} ${s.sizeLabel}`),
        }),
      });

      const payload = (await response.json()) as ScannedInvoiceResponse;
      if (!response.ok) {
        throw new Error(payload.error || 'Could not scan supplier invoice.');
      }

      if (payload.supplierName && !supplierName.trim()) {
        setSupplierName(payload.supplierName);
      } else if (payload.supplierName) {
        setSupplierName(payload.supplierName);
      }
      if (payload.invoiceReference) setReference(payload.invoiceReference);
      if (payload.invoiceDate) setPurchaseDate(payload.invoiceDate);
      if (payload.notes) setNotes(payload.notes);

      if (!Array.isArray(payload.items) || payload.items.length === 0) {
        setScanError(
          'No line items were detected on that invoice. You can add rows manually below or paste the item list.'
        );
        return;
      }

      const mappedRows: DraftBatchRow[] = payload.items.map((item) => {
        const isSupply =
          item.itemKind === 'bottle' ||
          item.itemKind === 'atomiser' ||
          item.itemKind === 'packaging';
        const qty = Math.max(1, Math.round(Number(item.quantity) || 1));
        const lineTotal = Math.max(0, Math.round((Number(item.lineTotal) || 0) * 100) / 100);
        const unitCost =
          item.unitCost > 0
            ? Math.round(item.unitCost * 100) / 100
            : qty > 0
              ? Math.round((lineTotal / qty) * 100) / 100
              : 0;

        if (!isSupply) {
          const matchedPerfume = findBestPerfumeMatch(item.rawName, perfumes);
          return {
            localId: makeLocalId('scan-p'),
            rawLabel: item.rawName,
            itemKind: 'perfume',
            actionMode: matchedPerfume ? 'match-existing' : 'create-new',
            matchedId: matchedPerfume?.id ?? '',
            itemName: matchedPerfume?.name ?? item.rawName,
            brandHint: matchedPerfume?.brand ?? (item.brandHint || 'Arabian Collection'),
            sizeLabel: item.bottleSize || '100ml',
            supplyType: 'atomiser',
            newRetailPrice: matchedPerfume
              ? ''
              : String(Math.max(150, Math.round((unitCost || 120) * 1.8))),
            totalQty: qty,
            manziniQty: qty,
            mbabaneQty: 0,
            unitCost,
            lineTotal,
            isNewSuggestion: !matchedPerfume || item.isNewSuggestion,
          };
        }

        const matchedSupply = findBestSupplyMatch(item.rawName, item.bottleSize, supplyItems);
        const supType: SupplyItemType =
          item.itemKind === 'packaging'
            ? 'box'
            : item.itemKind === 'bottle'
              ? 'bottle'
              : 'atomiser';

        return {
          localId: makeLocalId('scan-s'),
          rawLabel: item.rawName,
          itemKind: 'supply',
          actionMode: matchedSupply ? 'match-existing' : 'create-new',
          matchedId: matchedSupply?.id ?? '',
          itemName: matchedSupply?.name ?? item.rawName,
          brandHint: '',
          sizeLabel: matchedSupply?.sizeLabel ?? (item.bottleSize || '10ml'),
          supplyType: matchedSupply?.itemType ?? supType,
          newRetailPrice: '',
          totalQty: qty,
          manziniQty: qty,
          mbabaneQty: 0,
          unitCost,
          lineTotal,
          isNewSuggestion: !matchedSupply,
        };
      });

      setBatchRows(mappedRows);
      const matchedCount = mappedRows.filter((r) => r.actionMode === 'match-existing').length;
      const newCount = mappedRows.filter((r) => r.actionMode === 'create-new').length;
      setScanBanner(
        `Read ${mappedRows.length} items (${matchedCount} matched to your store, ${newCount} ready to add as new). Set how many go to Manzini vs Mbabane below.`
      );
      onNotify(
        'Invoice Scanned',
        `${mappedRows.length} items loaded into the receiving table.`
      );
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Unable to read invoice right now. Please try again.'
      );
    } finally {
      setScanning(false);
    }
  };

  // --- Row Mutators for Batch Receiving ---
  const updateBatchRow = (localId: string, updater: (row: DraftBatchRow) => DraftBatchRow) => {
    setBatchRows((prev) => prev.map((row) => (row.localId === localId ? updater(row) : row)));
  };

  const handleRowTotalQtyChange = (localId: string, rawVal: string) => {
    const nextTotal = Math.max(1, Math.floor(Number(rawVal) || 1));
    updateBatchRow(localId, (row) => {
      const nextMba = Math.min(row.mbabaneQty, nextTotal);
      const nextMnz = nextTotal - nextMba;
      return {
        ...row,
        totalQty: nextTotal,
        manziniQty: nextMnz,
        mbabaneQty: nextMba,
        lineTotal: Math.round(row.unitCost * nextTotal * 100) / 100,
      };
    });
  };

  const handleRowMbabaneQtyChange = (localId: string, rawVal: string) => {
    updateBatchRow(localId, (row) => {
      const nextMba = Math.max(0, Math.min(row.totalQty, Math.floor(Number(rawVal) || 0)));
      const nextMnz = row.totalQty - nextMba;
      return {
        ...row,
        mbabaneQty: nextMba,
        manziniQty: nextMnz,
      };
    });
  };

  const handleRowManziniQtyChange = (localId: string, rawVal: string) => {
    updateBatchRow(localId, (row) => {
      const nextMnz = Math.max(0, Math.min(row.totalQty, Math.floor(Number(rawVal) || 0)));
      const nextMba = row.totalQty - nextMnz;
      return {
        ...row,
        manziniQty: nextMnz,
        mbabaneQty: nextMba,
      };
    });
  };

  const handleRowUnitCostChange = (localId: string, rawVal: string) => {
    const nextUnit = Math.max(0, Number(rawVal) || 0);
    updateBatchRow(localId, (row) => ({
      ...row,
      unitCost: nextUnit,
      lineTotal: Math.round(nextUnit * row.totalQty * 100) / 100,
    }));
  };

  const handleRowLineTotalChange = (localId: string, rawVal: string) => {
    const nextTotal = Math.max(0, Number(rawVal) || 0);
    updateBatchRow(localId, (row) => ({
      ...row,
      lineTotal: nextTotal,
      unitCost: row.totalQty > 0 ? Math.round((nextTotal / row.totalQty) * 100) / 100 : 0,
    }));
  };

  const applyGlobalBranchSplit = (mbabaneRatio: number) => {
    setBatchRows((prev) =>
      prev.map((row) => {
        const nextMba = Math.round(row.totalQty * mbabaneRatio);
        const nextMnz = Math.max(0, row.totalQty - nextMba);
        return {
          ...row,
          manziniQty: nextMnz,
          mbabaneQty: nextMba,
        };
      })
    );
  };

  const handleConfirmBatchReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    const validRows = batchRows.filter(
      (r) => r.itemName.trim().length > 0 && r.manziniQty + r.mbabaneQty > 0
    );
    if (validRows.length === 0) {
      onNotify(
        'Nothing to Save',
        'Make sure at least one row has a product or bottle selected and a quantity above 0.'
      );
      return;
    }

    const unmatchedRow = validRows.find(
      (r) => r.actionMode === 'match-existing' && !r.matchedId
    );
    if (unmatchedRow) {
      onNotify(
        'Pick Existing Item or Create New',
        `Row "${unmatchedRow.itemName}" is set to Match Existing, but no item is chosen yet.`
      );
      return;
    }

    setSubmittingBatch(true);
    try {
      const result = await recordBatchStockReceiving({
        supplierName: supplierName.trim() || 'Wholesale Supplier',
        purchaseDate: purchaseDate || getTodayDateString(),
        reference: reference.trim(),
        notes: notes.trim(),
        logAsExpense,
        items: validRows.map((r) => ({
          itemKind: r.itemKind,
          actionMode: r.actionMode,
          matchedId: r.matchedId || undefined,
          itemName: r.itemName.trim(),
          brandHint: r.brandHint.trim() || undefined,
          sizeLabel: r.sizeLabel.trim() || (r.itemKind === 'supply' ? '10ml' : '100ml'),
          supplyType: r.supplyType,
          newRetailPrice: r.newRetailPrice ? Number(r.newRetailPrice) : undefined,
          manziniQty: r.manziniQty,
          mbabaneQty: r.mbabaneQty,
          unitCost: r.unitCost,
          lineTotal: r.lineTotal,
        })),
      });

      const details: string[] = [`${result.purchaseCount} branch stock entries saved`];
      if (result.createdPerfumes > 0) details.push(`${result.createdPerfumes} new perfumes added`);
      if (result.createdSupplies > 0) details.push(`${result.createdSupplies} new bottle SKUs added`);
      if (result.transferCreated) details.push('Manzini -> Mbabane split slip created');

      onNotify('Delivery Received & Stock Updated', details.join(' · '));
      setBatchRows([createEmptyPerfumeRow()]);
      setReference('');
      setNotes('');
      setWhatsappText('');
      clearUploadedInvoice();
      setScanBanner(null);
      setScanError(null);
    } catch (err) {
      onNotify(
        'Could Not Save Delivery',
        err instanceof Error ? err.message : 'Please review your rows and try again.'
      );
    } finally {
      setSubmittingBatch(false);
    }
  };

  // --- Empty Bottles & Supplies Handlers ---
  const resetSupplyForm = () => {
    setEditingSupplyId(null);
    setSupName('');
    setSupType('atomiser');
    setSupSizeLabel('10ml');
    setSupUnitCost('10');
    setSupLowThreshold('20');
    setSupManziniStock('0');
    setSupMbabaneStock('0');
    setSupNotes('');
  };

  const handleEditSupply = (item: SupplyItem) => {
    setEditingSupplyId(item.id);
    setSupName(item.name);
    setSupType(item.itemType);
    setSupSizeLabel(item.sizeLabel);
    setSupUnitCost(String(item.unitCost));
    setSupLowThreshold(String(item.lowStockThreshold));
    setSupManziniStock(String(item.branchStock?.manzini ?? 0));
    setSupMbabaneStock(String(item.branchStock?.mbabane ?? 0));
    setSupNotes(item.notes);
  };

  const handleSaveSupply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim()) {
      onNotify('Name Required', 'Enter a name like "5ml Travel Atomiser".');
      return;
    }
    setSavingSupply(true);
    try {
      await saveSupplyItem(
        {
          name: supName.trim(),
          itemType: supType,
          sizeLabel: supSizeLabel.trim() || '10ml',
          unitCost: Math.max(0, Number(supUnitCost) || 0),
          lowStockThreshold: Math.max(0, Math.round(Number(supLowThreshold) || 0)),
          branchStock: {
            manzini: Math.max(0, Math.round(Number(supManziniStock) || 0)),
            mbabane: Math.max(0, Math.round(Number(supMbabaneStock) || 0)),
          },
          notes: supNotes.trim(),
        },
        editingSupplyId ?? undefined
      );
      onNotify(
        editingSupplyId ? 'Bottle / Supply Updated' : 'Bottle / Supply Added',
        `${supName.trim()} (${supSizeLabel.trim() || '10ml'}) saved.`
      );
      resetSupplyForm();
    } catch (err) {
      onNotify(
        'Could Not Save Supply',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setSavingSupply(false);
    }
  };

  const handleSeedStandardBottles = async () => {
    setSeedingDefaults(true);
    try {
      const created = await initializeStandardSupplyBottles();
      if (created > 0) {
        onNotify(
          'Standard Bottles Added',
          `Added ${created} bottle & packaging items (5ml, 10ml, 22ml, 100ml & Gift Boxes).`
        );
      } else {
        onNotify(
          'Already Set Up',
          'Standard 5ml, 10ml, 22ml, and 100ml bottles are already in your inventory.'
        );
      }
    } catch (err) {
      onNotify(
        'Setup Failed',
        err instanceof Error ? err.message : 'Could not add standard bottles.'
      );
    } finally {
      setSeedingDefaults(false);
    }
  };

  // --- Branch Transfer Handlers ---
  const handleAddItemToTransfer = () => {
    const qty = Math.max(1, Math.floor(Number(pickerQty) || 1));
    if (transferPickerKind === 'perfume') {
      const perf = perfumes.find((p) => p.id === pickerPerfumeId);
      if (!perf) {
        onNotify('Select Perfume', 'Choose a perfume to add to the branch transfer.');
        return;
      }
      setTransferBasket((prev) => {
        const existingIdx = prev.findIndex(
          (i) => i.itemKind === 'perfume' && i.itemId === perf.id
        );
        if (existingIdx >= 0) {
          return prev.map((item, idx) =>
            idx === existingIdx ? { ...item, quantity: item.quantity + qty } : item
          );
        }
        return [
          ...prev,
          {
            itemKind: 'perfume',
            itemId: perf.id,
            itemName: perf.name,
            sizeLabel: perf.sizes[0]?.size ?? '100ml',
            quantity: qty,
          },
        ];
      });
      setPickerPerfumeId('');
      setPickerQty('2');
    } else {
      const sup = supplyItems.find((s) => s.id === pickerSupplyId);
      if (!sup) {
        onNotify('Select Bottle / Supply', 'Choose an empty bottle size or supply item.');
        return;
      }
      setTransferBasket((prev) => {
        const existingIdx = prev.findIndex(
          (i) => i.itemKind === 'supply' && i.itemId === sup.id
        );
        if (existingIdx >= 0) {
          return prev.map((item, idx) =>
            idx === existingIdx ? { ...item, quantity: item.quantity + qty } : item
          );
        }
        return [
          ...prev,
          {
            itemKind: 'supply',
            itemId: sup.id,
            itemName: sup.name,
            sizeLabel: sup.sizeLabel,
            quantity: qty,
          },
        ];
      });
      setPickerSupplyId('');
      setPickerQty('20');
    }
  };

  const handleSubmitTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (transferBasket.length === 0) {
      onNotify('Add Items First', 'Add perfumes or empty bottles to move between shops.');
      return;
    }
    setSubmittingTransfer(true);
    try {
      await transferStockBetweenBranches({
        fromBranch,
        toBranch,
        transferDate: transferDate || getTodayDateString(),
        reference: transferRef.trim(),
        driverOrNote: transferNote.trim(),
        items: transferBasket,
      });
      const totalMoved = transferBasket.reduce((s, i) => s + i.quantity, 0);
      onNotify(
        'Branch Transfer Complete',
        `Moved ${totalMoved} units from ${fromBranch === 'manzini' ? 'Manzini' : 'Mbabane'} to ${toBranch === 'manzini' ? 'Manzini' : 'Mbabane'}.`
      );
      setTransferBasket([]);
      setTransferRef('');
      setTransferNote('');
    } catch (err) {
      onNotify(
        'Transfer Failed',
        err instanceof Error ? err.message : 'Unable to save transfer.'
      );
    } finally {
      setSubmittingTransfer(false);
    }
  };

  const handleCopyTransferWhatsApp = async (transfer: StockTransfer) => {
    const fromName = transfer.fromBranch === 'manzini' ? 'Manzini' : 'Mbabane';
    const toName = transfer.toBranch === 'manzini' ? 'Manzini' : 'Mbabane';
    const lines = [
      `*AuraHut Co. Stock Dispatch (${transfer.reference})*`,
      `Date: ${transfer.transferDate}`,
      `Route: ${fromName} -> ${toName}`,
      transfer.driverOrNote ? `Note: ${transfer.driverOrNote}` : '',
      '',
      ...transfer.items.map(
        (i, idx) =>
          `${idx + 1}. ${i.itemName}${i.sizeLabel ? ` (${i.sizeLabel})` : ''} × ${i.quantity}`
      ),
      '',
      `Total Units: ${transfer.totalUnits}`,
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onNotify('Copied for WhatsApp', `${transfer.reference} dispatch list copied.`);
    } catch {
      onNotify('Copy Ready', 'Select and copy the dispatch details manually if blocked.');
    }
  };

  const handlePrintTransferSlip = (transfer: StockTransfer) => {
    setPrintableTransfer(transfer);
    window.setTimeout(() => {
      window.print();
    }, 60);
  };

  const fromBranchLabel = fromBranch === 'manzini' ? 'Manzini' : 'Mbabane';
  const toBranchLabel = toBranch === 'manzini' ? 'Manzini' : 'Mbabane';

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
          <p className="text-[11px] text-[#525252] mt-0.5 tabular-nums">
            {stockPurchases.length} recorded entries
          </p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
            Units Restocked
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[#0A0A0A] tabular-nums">
            {stats.totalUnits}
          </p>
          <p className="text-[11px] text-[#525252] mt-0.5">
            Perfumes & empty bottles combined
          </p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
            Bottles & Supplies SKUs
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[#0A0A0A] tabular-nums">
            {supplyItems.length}
          </p>
          <p
            className={`text-[11px] mt-0.5 tabular-nums ${
              stats.lowSupplies > 0 ? 'text-[#B91C1C] font-semibold' : 'text-[#525252]'
            }`}
          >
            {stats.lowSupplies > 0
              ? `${stats.lowSupplies} sizes running low`
              : '5ml · 10ml · 22ml · 100ml'}
          </p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
            Branch Dispatches
          </p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-[#0A0A0A] tabular-nums">
            {stockTransfers.length}
          </p>
          <p className="text-[11px] text-[#525252] mt-0.5 tabular-nums">
            {stats.totalTransferUnits} units divided between shops
          </p>
        </div>
      </div>

      {/* Sub-Navigation Bar */}
      <div className="bg-white border border-[#E5E5E5] rounded-2xl p-2 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setActiveSubTab('receive')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
            activeSubTab === 'receive'
              ? 'bg-[#0A0A0A] text-white'
              : 'text-[#525252] hover:bg-[#F6F6F7] hover:text-[#0A0A0A]'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Receive & Scan Invoice</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('supplies')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
            activeSubTab === 'supplies'
              ? 'bg-[#0A0A0A] text-white'
              : 'text-[#525252] hover:bg-[#F6F6F7] hover:text-[#0A0A0A]'
          }`}
        >
          <FlaskConical className="w-3.5 h-3.5" />
          <span>
            Empty Bottles & Supplies ({supplyItems.length})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('transfers')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
            activeSubTab === 'transfers'
              ? 'bg-[#0A0A0A] text-white'
              : 'text-[#525252] hover:bg-[#F6F6F7] hover:text-[#0A0A0A]'
          }`}
        >
          <ArrowLeftRight className="w-3.5 h-3.5" />
          <span>Manzini → Mbabane Split ({stockTransfers.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('ledger')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
            activeSubTab === 'ledger'
              ? 'bg-[#0A0A0A] text-white'
              : 'text-[#525252] hover:bg-[#F6F6F7] hover:text-[#0A0A0A]'
          }`}
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          <span>Purchase History ({stockPurchases.length})</span>
        </button>
      </div>

      {/* =================================================================== */}
      {/* SUB-TAB 1: RECEIVE DELIVERY & SMART INVOICE SCANNER                 */}
      {/* =================================================================== */}
      {activeSubTab === 'receive' && (
        <div className="space-y-6">
          {/* AI Invoice & WhatsApp List Reader */}
          <section className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#0A0A0A]">
                  1. Snap Receipt or Paste WhatsApp Supplier List
                </h3>
                <p className="text-xs text-[#525252] mt-0.5 max-w-2xl leading-relaxed">
                  Got a supplier receipt photo, PDF invoice, or WhatsApp message (&ldquo;best sellers + new to try&rdquo;)? Upload or paste it below so you do not have to type items one by one.
                </p>
              </div>
              <span className="text-[11px] font-semibold text-[#525252] shrink-0">
                Supports Perfumes + 5ml, 10ml, 22ml & 100ml Bottles
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Upload Receipt Photo / PDF */}
              <div className="border border-dashed border-[#D4D4D4] bg-[#FAFAFA] rounded-2xl p-4 flex flex-col justify-between gap-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf"
                  onChange={handleInvoiceFileSelected}
                  className="sr-only"
                  id="supplier-invoice-file"
                />

                {!invoiceFileName ? (
                  <label
                    htmlFor="supplier-invoice-file"
                    className="cursor-pointer flex flex-col items-center justify-center text-center py-5 px-3 gap-2"
                  >
                    <div className="w-10 h-10 rounded-xl bg-white border border-[#E5E5E5] flex items-center justify-center text-[#0A0A0A]">
                      <Camera className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#0A0A0A]">
                        Upload Supplier Invoice Photo or PDF
                      </p>
                      <p className="text-[11px] text-[#737373] mt-0.5">
                        JPG, PNG, WebP or PDF (under 10MB)
                      </p>
                    </div>
                    <span className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#D4D4D4] text-xs font-semibold text-[#0A0A0A]">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Choose File</span>
                    </span>
                  </label>
                ) : (
                  <div className="flex items-center justify-between gap-3 bg-white border border-[#E5E5E5] rounded-xl p-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {invoicePreviewUrl ? (
                        <img
                          src={invoicePreviewUrl}
                          alt="Uploaded supplier receipt preview"
                          className="w-12 h-12 rounded-lg object-cover border border-[#E5E5E5] shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-[#F6F6F7] border border-[#E5E5E5] flex items-center justify-center shrink-0">
                          <FileText className="w-5 h-5 text-[#0A0A0A]" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0A0A0A] truncate">
                          {invoiceFileName}
                        </p>
                        <p className="text-[11px] text-[#525252]">
                          Ready to read line items
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={clearUploadedInvoice}
                      aria-label="Remove uploaded invoice file"
                      className="p-1.5 rounded-lg text-[#737373] hover:text-[#DC2626] hover:bg-[#FEE2E2]/50"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <p className="text-[11px] text-[#737373]">
                  Tip: You can attach a photo AND paste extra WhatsApp notes together.
                </p>
              </div>

              {/* WhatsApp Supplier Text */}
              <div className="flex flex-col gap-2">
                <label
                  htmlFor="whatsapp-order-paste"
                  className="text-xs font-semibold text-[#0A0A0A]"
                >
                  Paste WhatsApp Order / Packing List (Optional)
                </label>
                <textarea
                  id="whatsapp-order-paste"
                  rows={5}
                  value={whatsappText}
                  onChange={(e) => setWhatsappText(e.target.value)}
                  placeholder={`Example:\nLattafa Khamrah 100ml x6 - R1680\nLattafa Yara 100ml x4 - R1040\nEmpty 5ml atomisers x100 - R800\nEmpty 22ml bottles x50 - R1100\nNew to try: French Avenue Vulcan x2 - R720`}
                  className="w-full flex-1 px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A] placeholder:text-[#737373] focus:outline-none focus:bg-white focus:border-[#0A0A0A] resize-y"
                />
              </div>
            </div>

            {scanError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] flex items-start gap-2.5"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{scanError}</span>
              </div>
            )}

            {scanBanner && (
              <div className="p-3 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-xs text-[#166534] flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{scanBanner}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={handleScanInvoice}
                disabled={scanning}
                className="px-4 py-2.5 rounded-xl bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-50 text-xs font-bold inline-flex items-center gap-2 transition-colors"
              >
                {scanning ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>
                  {scanning ? 'Reading Supplier Invoice...' : 'Read Invoice & Fill Items'}
                </span>
              </button>

              <span className="text-[11px] text-[#737373]">
                Or skip scanning and add rows directly below.
              </span>
            </div>
          </section>

          {/* Delivery Header + Multi-Item Split Table */}
          <form
            onSubmit={handleConfirmBatchReceive}
            className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-6 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#0A0A0A]">
                  2. Review Delivery & Divide Stock (Manzini / Mbabane)
                </h3>
                <p className="text-xs text-[#525252] mt-0.5">
                  New deliveries default to Manzini. Type how many units go to Mbabane and the rest stay in Manzini automatically.
                </p>
              </div>
              <Truck className="w-5 h-5 text-[#0A0A0A] shrink-0 hidden sm:block" />
            </div>

            {/* Supplier Header Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label
                  htmlFor="batch-supplier"
                  className="block text-xs font-semibold text-[#0A0A0A] mb-1.5"
                >
                  Supplier / Wholesaler
                </label>
                <input
                  id="batch-supplier"
                  type="text"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="e.g. Dubai Wholesalers / WhatsApp"
                  className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                />
              </div>

              <div>
                <label
                  htmlFor="batch-date"
                  className="block text-xs font-semibold text-[#0A0A0A] mb-1.5"
                >
                  Delivery Date
                </label>
                <input
                  id="batch-date"
                  type="date"
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                  className="w-full px-3 py-2.5 bg-white border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                />
              </div>

              <div>
                <label
                  htmlFor="batch-ref"
                  className="block text-xs font-semibold text-[#0A0A0A] mb-1.5"
                >
                  Invoice / Receipt #
                </label>
                <input
                  id="batch-ref"
                  type="text"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="Optional receipt #"
                  className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                />
              </div>

              <div>
                <label
                  htmlFor="batch-notes"
                  className="block text-xs font-semibold text-[#0A0A0A] mb-1.5"
                >
                  Delivery Notes
                </label>
                <input
                  id="batch-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Best sellers + empty decant bottles"
                  className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                />
              </div>
            </div>

            {/* Quick Row Adders & Quick Split Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 px-3 rounded-xl bg-[#F6F6F7] border border-[#E5E5E5]">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setBatchRows((prev) => [...prev, createEmptyPerfumeRow()])}
                  className="px-3 py-1.5 rounded-lg bg-[#0A0A0A] text-white text-[11px] font-semibold inline-flex items-center gap-1.5 hover:bg-[#262626]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Perfume</span>
                </button>

                {(['5ml', '10ml', '22ml', '100ml'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() =>
                      setBatchRows((prev) => [...prev, createEmptySupplyRow(sz, supplyItems)])
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-[#D4D4D4] text-[11px] font-semibold text-[#0A0A0A] hover:border-[#0A0A0A] inline-flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{sz} Bottles</span>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#737373] mr-1">
                  Quick Split All:
                </span>
                <button
                  type="button"
                  onClick={() => applyGlobalBranchSplit(0)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#D4D4D4] text-[11px] font-semibold text-[#0A0A0A] hover:border-[#0A0A0A]"
                >
                  All Manzini
                </button>
                <button
                  type="button"
                  onClick={() => applyGlobalBranchSplit(0.3)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#D4D4D4] text-[11px] font-semibold text-[#0A0A0A] hover:border-[#0A0A0A]"
                >
                  70% Mnz / 30% Mba
                </button>
                <button
                  type="button"
                  onClick={() => applyGlobalBranchSplit(0.5)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#D4D4D4] text-[11px] font-semibold text-[#0A0A0A] hover:border-[#0A0A0A]"
                >
                  50% / 50%
                </button>
              </div>
            </div>

            {/* Batch Line Items */}
            <div className="space-y-3">
              {batchRows.map((row, index) => (
                <div
                  key={row.localId}
                  className="border border-[#E5E5E5] rounded-2xl p-3.5 sm:p-4 bg-[#FAFAFB] space-y-3"
                >
                  {/* Row Top Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-bold text-[#737373] tabular-nums">
                        #{index + 1}
                      </span>

                      <div className="inline-flex rounded-lg border border-[#D4D4D4] bg-white p-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            updateBatchRow(row.localId, (r) => ({
                              ...r,
                              itemKind: 'perfume',
                              matchedId: '',
                              sizeLabel: r.sizeLabel === 'Universal' ? '100ml' : r.sizeLabel || '100ml',
                            }))
                          }
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                            row.itemKind === 'perfume'
                              ? 'bg-[#0A0A0A] text-white'
                              : 'text-[#525252]'
                          }`}
                        >
                          Perfume
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateBatchRow(row.localId, (r) => ({
                              ...r,
                              itemKind: 'supply',
                              matchedId: '',
                              sizeLabel: r.sizeLabel || '10ml',
                            }))
                          }
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                            row.itemKind === 'supply'
                              ? 'bg-[#0A0A0A] text-white'
                              : 'text-[#525252]'
                          }`}
                        >
                          Bottle / Supply
                        </button>
                      </div>

                      <select
                        value={row.actionMode}
                        onChange={(e) => {
                          const mode = e.target.value as RowActionMode;
                          updateBatchRow(row.localId, (r) => ({
                            ...r,
                            actionMode: mode,
                            matchedId: mode === 'match-existing' ? r.matchedId : '',
                          }));
                        }}
                        aria-label={`Row ${index + 1} action mode`}
                        className="px-2.5 py-1 rounded-lg bg-white border border-[#D4D4D4] text-[11px] font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                      >
                        <option value="match-existing">Add to Existing Store Item</option>
                        <option value="create-new">
                          {row.itemKind === 'perfume'
                            ? 'Create as New Perfume ("New to Try")'
                            : 'Create New Bottle / Supply SKU'}
                        </option>
                        <option value="custom-only">Expense Ledger Only</option>
                      </select>

                      {row.rawLabel && (
                        <span className="text-[11px] text-[#525252] truncate max-w-xs">
                          Invoice text: <strong>{row.rawLabel}</strong>
                        </span>
                      )}
                    </div>

                    {batchRows.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setBatchRows((prev) => prev.filter((x) => x.localId !== row.localId))
                        }
                        aria-label={`Remove row ${index + 1}`}
                        className="p-1.5 rounded-lg text-[#737373] hover:text-[#DC2626] hover:bg-[#FEE2E2]/60"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Row Main Fields */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
                    {/* Item Selector or Name */}
                    <div className="lg:col-span-5 space-y-2">
                      {row.actionMode === 'match-existing' && row.itemKind === 'perfume' ? (
                        <div>
                          <label className="block text-[11px] font-semibold text-[#525252] mb-1">
                            Match Perfume in Store
                          </label>
                          <SearchablePerfumeSelect
                            options={perfumeOptions}
                            value={row.matchedId}
                            onChange={(id) => {
                              const picked = perfumes.find((p) => p.id === id);
                              updateBatchRow(row.localId, (r) => ({
                                ...r,
                                matchedId: id,
                                itemName: picked?.name ?? r.itemName,
                                brandHint: picked?.brand ?? r.brandHint,
                              }));
                            }}
                            placeholder="Search perfume to add stock to..."
                          />
                        </div>
                      ) : row.actionMode === 'match-existing' && row.itemKind === 'supply' ? (
                        <div>
                          <label className="block text-[11px] font-semibold text-[#525252] mb-1">
                            Match Bottle / Supply in Inventory
                          </label>
                          <select
                            value={row.matchedId}
                            onChange={(e) => {
                              const picked = supplyItems.find((s) => s.id === e.target.value);
                              updateBatchRow(row.localId, (r) => ({
                                ...r,
                                matchedId: e.target.value,
                                itemName: picked?.name ?? r.itemName,
                                sizeLabel: picked?.sizeLabel ?? r.sizeLabel,
                                supplyType: picked?.itemType ?? r.supplyType,
                              }));
                            }}
                            className="w-full px-3 py-2.5 bg-white border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                          >
                            <option value="">
                              {supplyItems.length === 0
                                ? 'No bottles saved yet — switch to Create New'
                                : 'Choose bottle or supply SKU...'}
                            </option>
                            {supplyItems.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name} ({s.sizeLabel}) · Mnz {s.branchStock?.manzini ?? 0} / Mba{' '}
                                {s.branchStock?.mbabane ?? 0}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-semibold text-[#525252] mb-1">
                              {row.itemKind === 'perfume' ? 'New Perfume Name' : 'Bottle / Supply Name'}
                            </label>
                            <input
                              type="text"
                              value={row.itemName}
                              onChange={(e) =>
                                updateBatchRow(row.localId, (r) => ({
                                  ...r,
                                  itemName: e.target.value,
                                }))
                              }
                              placeholder={
                                row.itemKind === 'perfume'
                                  ? 'e.g. French Avenue Vulcan'
                                  : 'e.g. 10ml Glass Atomiser'
                              }
                              className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                            />
                          </div>

                          {row.itemKind === 'perfume' ? (
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[11px] font-semibold text-[#525252] mb-1">
                                  House / Brand
                                </label>
                                <input
                                  type="text"
                                  value={row.brandHint}
                                  onChange={(e) =>
                                    updateBatchRow(row.localId, (r) => ({
                                      ...r,
                                      brandHint: e.target.value,
                                    }))
                                  }
                                  placeholder="e.g. Lattafa"
                                  className="w-full px-2.5 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-[#525252] mb-1">
                                  Sell Price (R)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  value={row.newRetailPrice}
                                  onChange={(e) =>
                                    updateBatchRow(row.localId, (r) => ({
                                      ...r,
                                      newRetailPrice: e.target.value,
                                    }))
                                  }
                                  placeholder="e.g. 380"
                                  className="w-full px-2.5 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs tabular-nums text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                                />
                              </div>
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[11px] font-semibold text-[#525252] mb-1">
                                  Type
                                </label>
                                <select
                                  value={row.supplyType}
                                  onChange={(e) =>
                                    updateBatchRow(row.localId, (r) => ({
                                      ...r,
                                      supplyType: e.target.value as SupplyItemType,
                                    }))
                                  }
                                  className="w-full px-2 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A]"
                                >
                                  {Object.entries(SUPPLY_TYPE_LABELS).map(([k, lbl]) => (
                                    <option key={k} value={k}>
                                      {lbl}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-[#525252] mb-1">
                                  Size
                                </label>
                                <select
                                  value={row.sizeLabel}
                                  onChange={(e) =>
                                    updateBatchRow(row.localId, (r) => ({
                                      ...r,
                                      sizeLabel: e.target.value,
                                    }))
                                  }
                                  className="w-full px-2 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A]"
                                >
                                  {STANDARD_BOTTLE_SIZE_PRESETS.map((sz) => (
                                    <option key={sz} value={sz}>
                                      {sz}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Quantity Split Controls */}
                    <div className="lg:col-span-4 grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#525252] mb-1">
                          Total Qty
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={row.totalQty}
                          onChange={(e) => handleRowTotalQtyChange(row.localId, e.target.value)}
                          className="w-full px-2.5 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs font-bold tabular-nums text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">
                          Keep Manzini
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={row.totalQty}
                          value={row.manziniQty}
                          onChange={(e) => handleRowManziniQtyChange(row.localId, e.target.value)}
                          className="w-full px-2.5 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs font-bold tabular-nums text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">
                          Send Mbabane
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={row.totalQty}
                          value={row.mbabaneQty}
                          onChange={(e) => handleRowMbabaneQtyChange(row.localId, e.target.value)}
                          className="w-full px-2.5 py-2 bg-white border border-[#0A0A0A]/40 rounded-xl text-xs font-bold tabular-nums text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                        />
                      </div>
                    </div>

                    {/* Costing Inputs */}
                    <div className="lg:col-span-3 grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#525252] mb-1">
                          Unit Cost ({siteConfig.currency.symbol})
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={row.unitCost}
                          onChange={(e) => handleRowUnitCostChange(row.localId, e.target.value)}
                          className="w-full px-2.5 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs font-semibold tabular-nums text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#525252] mb-1">
                          Line Total ({siteConfig.currency.symbol})
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={row.lineTotal}
                          onChange={(e) => handleRowLineTotalChange(row.localId, e.target.value)}
                          className="w-full px-2.5 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs font-bold tabular-nums text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Footer Summary & Submit */}
            <div className="border-t border-[#E5E5E5] pt-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-2">
                <label className="flex items-center gap-2.5 text-xs text-[#262626] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={logAsExpense}
                    onChange={(e) => setLogAsExpense(e.target.checked)}
                    className="w-4 h-4 accent-[#0A0A0A] rounded"
                  />
                  <span>
                    Automatically log total invoice cost in Business Expenses
                  </span>
                </label>
                <p className="text-xs text-[#525252] tabular-nums">
                  Ready: <strong>{batchSummary.activeCount} items</strong> · Manzini{' '}
                  <strong>+{batchSummary.totalManzini}</strong> · Mbabane{' '}
                  <strong>+{batchSummary.totalMbabane}</strong>
                  {batchSummary.newPerfumes > 0 ? ` · ${batchSummary.newPerfumes} new perfumes` : ''}
                  {batchSummary.newSupplies > 0 ? ` · ${batchSummary.newSupplies} new bottle SKUs` : ''}
                  {' · '}Invoice Total:{' '}
                  <strong className="text-[#0A0A0A]">{formatPrice(batchSummary.grandTotal)}</strong>
                </p>
              </div>

              <button
                type="submit"
                disabled={submittingBatch || batchSummary.activeCount === 0}
                className="px-6 py-3 rounded-xl bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-50 text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 shrink-0"
              >
                {submittingBatch ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <PackagePlus className="w-4 h-4" />
                )}
                <span>
                  {submittingBatch ? 'Updating Stock...' : 'Confirm & Receive All Stock'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-TAB 2: EMPTY BOTTLES, ATOMISERS & PACKAGING SUPPLIES            */}
      {/* =================================================================== */}
      {activeSubTab === 'supplies' && (
        <div className="space-y-5">
          {missingStandardBottles && (
            <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#0A0A0A]">
                  Quick Setup: Standard Decant Bottles & Boxes
                </h3>
                <p className="text-xs text-[#525252] mt-0.5">
                  Add 5ml, 10ml, 22ml, and 100ml empty spray bottles plus AuraHut Gift Boxes with one click.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSeedStandardBottles}
                disabled={seedingDefaults}
                className="px-4 py-2.5 rounded-xl bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-50 text-xs font-bold inline-flex items-center gap-2 shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {seedingDefaults
                    ? 'Adding Bottles...'
                    : 'Add 5ml, 10ml, 22ml & 100ml Bottles'}
                </span>
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Add / Edit Bottle Form */}
            <form
              onSubmit={handleSaveSupply}
              className="xl:col-span-4 bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#0A0A0A]">
                    {editingSupplyId ? 'Edit Bottle / Supply' : 'Add Empty Bottle or Supply'}
                  </h3>
                  <p className="text-[11px] text-[#737373]">
                    Track stock separately for Manzini & Mbabane.
                  </p>
                </div>
                {editingSupplyId && (
                  <button
                    type="button"
                    onClick={resetSupplyForm}
                    className="text-xs font-semibold text-[#525252] hover:text-[#0A0A0A]"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <div>
                <label
                  htmlFor="sup-name"
                  className="block text-xs font-semibold text-[#0A0A0A] mb-1"
                >
                  Bottle / Supply Name
                </label>
                <input
                  id="sup-name"
                  type="text"
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  placeholder="e.g. 10ml Pocket Spray Atomiser"
                  required
                  className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="sup-type"
                    className="block text-xs font-semibold text-[#0A0A0A] mb-1"
                  >
                    Type
                  </label>
                  <select
                    id="sup-type"
                    value={supType}
                    onChange={(e) => setSupType(e.target.value as SupplyItemType)}
                    className="w-full px-3 py-2.5 bg-white border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                  >
                    {Object.entries(SUPPLY_TYPE_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="sup-size"
                    className="block text-xs font-semibold text-[#0A0A0A] mb-1"
                  >
                    Size Label
                  </label>
                  <input
                    id="sup-size"
                    type="text"
                    value={supSizeLabel}
                    onChange={(e) => setSupSizeLabel(e.target.value)}
                    placeholder="e.g. 5ml, 10ml, 22ml, 100ml"
                    className="w-full px-3 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {STANDARD_BOTTLE_SIZE_PRESETS.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setSupSizeLabel(sz)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                      supSizeLabel === sz
                        ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                        : 'bg-white text-[#525252] border-[#D4D4D4]'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="sup-cost"
                    className="block text-xs font-semibold text-[#0A0A0A] mb-1"
                  >
                    Unit Cost ({siteConfig.currency.symbol})
                  </label>
                  <input
                    id="sup-cost"
                    type="number"
                    min={0}
                    step="0.01"
                    value={supUnitCost}
                    onChange={(e) => setSupUnitCost(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs tabular-nums text-[#0A0A0A]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sup-threshold"
                    className="block text-xs font-semibold text-[#0A0A0A] mb-1"
                  >
                    Low Stock Alert At
                  </label>
                  <input
                    id="sup-threshold"
                    type="number"
                    min={0}
                    value={supLowThreshold}
                    onChange={(e) => setSupLowThreshold(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs tabular-nums text-[#0A0A0A]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="sup-manz"
                    className="block text-xs font-semibold text-[#0A0A0A] mb-1"
                  >
                    Manzini Qty
                  </label>
                  <input
                    id="sup-manz"
                    type="number"
                    min={0}
                    value={supManziniStock}
                    onChange={(e) => setSupManziniStock(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs font-bold tabular-nums text-[#0A0A0A]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sup-mba"
                    className="block text-xs font-semibold text-[#0A0A0A] mb-1"
                  >
                    Mbabane Qty
                  </label>
                  <input
                    id="sup-mba"
                    type="number"
                    min={0}
                    value={supMbabaneStock}
                    onChange={(e) => setSupMbabaneStock(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs font-bold tabular-nums text-[#0A0A0A]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="sup-notes"
                  className="block text-xs font-semibold text-[#0A0A0A] mb-1"
                >
                  Notes
                </label>
                <input
                  id="sup-notes"
                  type="text"
                  value={supNotes}
                  onChange={(e) => setSupNotes(e.target.value)}
                  placeholder="e.g. Gold crimp cap, pocket travel spray"
                  className="w-full px-3.5 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A]"
                />
              </div>

              <button
                type="submit"
                disabled={savingSupply}
                className="w-full py-2.5 px-4 rounded-xl bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-50 text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {savingSupply
                    ? 'Saving...'
                    : editingSupplyId
                      ? 'Save Changes'
                      : 'Add Supply SKU'}
                </span>
              </button>
            </form>

            {/* Supplies Stock List */}
            <div className="xl:col-span-8 bg-white border border-[#E5E5E5] rounded-2xl overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-[#E5E5E5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#0A0A0A]">
                    Empty Bottles & Packaging Stock
                  </h3>
                  <p className="text-xs text-[#737373]">
                    Quick-adjust Manzini & Mbabane counts as bottles are filled or received.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={supplySearch}
                      onChange={(e) => setSupplySearch(e.target.value)}
                      placeholder="Search size (5ml, 10ml, 22ml)..."
                      className="pl-8 pr-3 py-1.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A]"
                    />
                  </div>
                  <select
                    value={supplyFilter}
                    onChange={(e) =>
                      setSupplyFilter(e.target.value as 'all' | 'low' | 'bottles' | 'packaging')
                    }
                    aria-label="Filter supply inventory"
                    className="px-3 py-1.5 bg-white border border-[#D4D4D4] rounded-xl text-xs font-semibold text-[#0A0A0A]"
                  >
                    <option value="all">All Supplies</option>
                    <option value="bottles">Bottles & Atomisers</option>
                    <option value="packaging">Gift Boxes & Labels</option>
                    <option value="low">Low Stock Only</option>
                  </select>
                </div>
              </div>

              {filteredSupplies.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-2">
                  <FlaskConical className="w-7 h-7 mx-auto text-[#737373]" />
                  <p className="text-sm font-bold text-[#0A0A0A]">No Bottle or Supply Items Yet</p>
                  <p className="text-xs text-[#737373]">
                    Click &ldquo;Add 5ml, 10ml, 22ml & 100ml Bottles&rdquo; above or create a custom bottle SKU.
                  </p>
                </div>
              ) : (
                <>
                  <div className="divide-y divide-[#F0F0F0]">
                    {paginatedSupplies.map((item) => {
                    const manzQty = item.branchStock?.manzini ?? 0;
                    const mbaQty = item.branchStock?.mbabane ?? 0;
                    const totalQty = manzQty + mbaQty;
                    const isLow = totalQty <= item.lowStockThreshold;
                    return (
                      <div
                        key={item.id}
                        className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#FAFAFB]"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-[#0A0A0A]">
                              {item.name}
                            </span>
                            <span className="text-xs font-semibold text-[#525252]">
                              · {item.sizeLabel}
                            </span>
                            {isLow && (
                              <span className="text-[11px] font-bold text-[#DC2626]">
                                Low stock (alert ≤ {item.lowStockThreshold})
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#525252] tabular-nums">
                            {SUPPLY_TYPE_LABELS[item.itemType]} · Cost {formatPrice(item.unitCost)}/unit · Total{' '}
                            <strong className="text-[#0A0A0A]">{totalQty}</strong>
                            {item.notes ? ` · ${item.notes}` : ''}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 shrink-0">
                          {/* Manzini Quick Adjust */}
                          <div className="border border-[#E5E5E5] bg-white rounded-xl px-2.5 py-1.5 flex items-center gap-1.5">
                            <span className="text-[10px] font-bold uppercase text-[#737373] mr-1">
                              Mnz
                            </span>
                            <button
                              type="button"
                              onClick={() => adjustSupplyItemStock(item.id, 'manzini', -10, 'delta')}
                              className="px-1.5 py-0.5 rounded bg-[#F6F6F7] hover:bg-[#E5E5E5] text-[10px] font-bold tabular-nums"
                            >
                              -10
                            </button>
                            <button
                              type="button"
                              onClick={() => adjustSupplyItemStock(item.id, 'manzini', -1, 'delta')}
                              className="px-1.5 py-0.5 rounded bg-[#F6F6F7] hover:bg-[#E5E5E5] text-[10px] font-bold tabular-nums"
                            >
                              -1
                            </button>
                            <span className="min-w-[2rem] text-center text-xs font-bold text-[#0A0A0A] tabular-nums">
                              {manzQty}
                            </span>
                            <button
                              type="button"
                              onClick={() => adjustSupplyItemStock(item.id, 'manzini', 1, 'delta')}
                              className="px-1.5 py-0.5 rounded bg-[#F6F6F7] hover:bg-[#E5E5E5] text-[10px] font-bold tabular-nums"
                            >
                              +1
                            </button>
                            <button
                              type="button"
                              onClick={() => adjustSupplyItemStock(item.id, 'manzini', 10, 'delta')}
                              className="px-1.5 py-0.5 rounded bg-[#F6F6F7] hover:bg-[#E5E5E5] text-[10px] font-bold tabular-nums"
                            >
                              +10
                            </button>
                          </div>

                          {/* Mbabane Quick Adjust */}
                          <div className="border border-[#E5E5E5] bg-white rounded-xl px-2.5 py-1.5 flex items-center gap-1.5">
                            <span className="text-[10px] font-bold uppercase text-[#737373] mr-1">
                              Mba
                            </span>
                            <button
                              type="button"
                              onClick={() => adjustSupplyItemStock(item.id, 'mbabane', -10, 'delta')}
                              className="px-1.5 py-0.5 rounded bg-[#F6F6F7] hover:bg-[#E5E5E5] text-[10px] font-bold tabular-nums"
                            >
                              -10
                            </button>
                            <button
                              type="button"
                              onClick={() => adjustSupplyItemStock(item.id, 'mbabane', -1, 'delta')}
                              className="px-1.5 py-0.5 rounded bg-[#F6F6F7] hover:bg-[#E5E5E5] text-[10px] font-bold tabular-nums"
                            >
                              -1
                            </button>
                            <span className="min-w-[2rem] text-center text-xs font-bold text-[#0A0A0A] tabular-nums">
                              {mbaQty}
                            </span>
                            <button
                              type="button"
                              onClick={() => adjustSupplyItemStock(item.id, 'mbabane', 1, 'delta')}
                              className="px-1.5 py-0.5 rounded bg-[#F6F6F7] hover:bg-[#E5E5E5] text-[10px] font-bold tabular-nums"
                            >
                              +1
                            </button>
                            <button
                              type="button"
                              onClick={() => adjustSupplyItemStock(item.id, 'mbabane', 10, 'delta')}
                              className="px-1.5 py-0.5 rounded bg-[#F6F6F7] hover:bg-[#E5E5E5] text-[10px] font-bold tabular-nums"
                            >
                              +10
                            </button>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleEditSupply(item)}
                              aria-label={`Edit ${item.name}`}
                              className="p-1.5 rounded-lg text-[#525252] hover:text-[#0A0A0A] hover:bg-[#F4F4F5]"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>

                            {confirmDeleteSupplyId === item.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await deleteSupplyItem(item.id);
                                    setConfirmDeleteSupplyId(null);
                                    onNotify('Supply Removed', `${item.name} deleted.`);
                                  }}
                                  className="px-2 py-1 rounded bg-[#DC2626] text-white text-[10px] font-bold"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteSupplyId(null)}
                                  className="px-2 py-1 rounded border border-[#D4D4D4] text-[10px] font-semibold"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSupplyId(item.id)}
                                aria-label={`Delete ${item.name}`}
                                className="p-1.5 rounded-lg text-[#737373] hover:text-[#DC2626] hover:bg-[#FEE2E2]/50"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  </div>
                  <AdminPaginationBar
                    currentPage={safeSuppliesPage}
                    totalItems={filteredSupplies.length}
                    pageSize={20}
                    onPageChange={setSuppliesPage}
                    itemLabel="supply items"
                  />
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-TAB 3: MANZINI <-> MBABANE STOCK SPLIT & DISPATCH SLIPS         */}
      {/* =================================================================== */}
      {activeSubTab === 'transfers' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Transfer Builder */}
          <form
            onSubmit={handleSubmitTransfer}
            className="xl:col-span-5 bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-6 space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-[#0A0A0A]">
                Divide Stock Between Branches
              </h3>
              <p className="text-xs text-[#525252] mt-0.5">
                Stock arrived at Manzini? Build a dispatch list to deduct from Manzini and add to Mbabane automatically.
              </p>
            </div>

            <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#F6F6F7] border border-[#E5E5E5]">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0A0A0A]">
                <span>{fromBranchLabel}</span>
                <ArrowRight className="w-4 h-4 text-[#525252]" />
                <span>{toBranchLabel}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const prevFrom = fromBranch;
                  setFromBranch(toBranch);
                  setToBranch(prevFrom);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-[#D4D4D4] text-[11px] font-semibold text-[#0A0A0A] hover:border-[#0A0A0A] inline-flex items-center gap-1.5"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>Swap Direction</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="trf-date"
                  className="block text-xs font-semibold text-[#0A0A0A] mb-1"
                >
                  Dispatch Date
                </label>
                <input
                  id="trf-date"
                  type="date"
                  value={transferDate}
                  onChange={(e) => setTransferDate(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A]"
                />
              </div>
              <div>
                <label
                  htmlFor="trf-ref"
                  className="block text-xs font-semibold text-[#0A0A0A] mb-1"
                >
                  Slip Reference #
                </label>
                <input
                  id="trf-ref"
                  type="text"
                  value={transferRef}
                  onChange={(e) => setTransferRef(e.target.value)}
                  placeholder="Optional (auto if blank)"
                  className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="trf-note"
                className="block text-xs font-semibold text-[#0A0A0A] mb-1"
              >
                Driver / Staff Handover Note
              </label>
              <input
                id="trf-note"
                type="text"
                value={transferNote}
                onChange={(e) => setTransferNote(e.target.value)}
                placeholder="e.g. Sent with morning Kombi / Mbabane teller box"
                className="w-full px-3.5 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A]"
              />
            </div>

            {/* Add Perfume or Empty Bottle to Transfer Basket */}
            <div className="border border-[#E5E5E5] rounded-2xl p-3.5 space-y-3 bg-[#FAFAFA]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTransferPickerKind('perfume')}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border ${
                    transferPickerKind === 'perfume'
                      ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                      : 'bg-white text-[#525252] border-[#D4D4D4]'
                  }`}
                >
                  Add Perfume
                </button>
                <button
                  type="button"
                  onClick={() => setTransferPickerKind('supply')}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border ${
                    transferPickerKind === 'supply'
                      ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                      : 'bg-white text-[#525252] border-[#D4D4D4]'
                  }`}
                >
                  Add Empty Bottle
                </button>
              </div>

              {transferPickerKind === 'perfume' ? (
                <SearchablePerfumeSelect
                  options={perfumeOptions}
                  value={pickerPerfumeId}
                  onChange={setPickerPerfumeId}
                  placeholder={`Pick perfume from ${fromBranchLabel}...`}
                />
              ) : (
                <select
                  value={pickerSupplyId}
                  onChange={(e) => setPickerSupplyId(e.target.value)}
                  aria-label="Choose bottle or supply item for branch transfer"
                  className="w-full px-3 py-2.5 bg-white border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A]"
                >
                  <option value="">Choose 5ml, 10ml, 22ml, 100ml bottle or box...</option>
                  {supplyItems.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.sizeLabel}) · {fromBranchLabel} has {s.branchStock?.[fromBranch] ?? 0}
                    </option>
                  ))}
                </select>
              )}

              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  value={pickerQty}
                  onChange={(e) => setPickerQty(e.target.value)}
                  aria-label="Quantity to transfer"
                  className="w-24 px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs font-bold tabular-nums text-[#0A0A0A]"
                />
                <button
                  type="button"
                  onClick={handleAddItemToTransfer}
                  className="flex-1 py-2 px-3 rounded-xl bg-white border border-[#0A0A0A] text-xs font-bold text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add to Dispatch Slip</span>
                </button>
              </div>
            </div>

            {/* Dispatch Basket */}
            {transferBasket.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-[#0A0A0A]">
                  Items in This Dispatch ({transferBasket.reduce((s, i) => s + i.quantity, 0)} units)
                </p>
                <div className="divide-y divide-[#F0F0F0] border border-[#E5E5E5] rounded-xl bg-white">
                  {transferBasket.map((line, idx) => {
                    const sourceAvailable =
                      line.itemKind === 'perfume'
                        ? perfumes.find((p) => p.id === line.itemId)?.branchStock?.[fromBranch] ?? 0
                        : supplyItems.find((s) => s.id === line.itemId)?.branchStock?.[fromBranch] ?? 0;
                    const exceedsStock = line.quantity > sourceAvailable;
                    return (
                      <div
                        key={`${line.itemKind}-${line.itemId}`}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[#0A0A0A] truncate">
                            {line.itemName}
                            {line.sizeLabel ? ` (${line.sizeLabel})` : ''}
                          </p>
                          <p className={`text-[11px] tabular-nums ${exceedsStock ? 'text-[#B91C1C] font-semibold' : 'text-[#737373]'}`}>
                            {fromBranchLabel} stock: {sourceAvailable}
                            {exceedsStock ? ' (transfer exceeds current count)' : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="number"
                            min={1}
                            value={line.quantity}
                            onChange={(e) => {
                              const nextQ = Math.max(1, Math.floor(Number(e.target.value) || 1));
                              setTransferBasket((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, quantity: nextQ } : it))
                              );
                            }}
                            className="w-16 px-2 py-1 border border-[#D4D4D4] rounded-lg text-xs font-bold tabular-nums text-center"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setTransferBasket((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label={`Remove ${line.itemName}`}
                            className="p-1 text-[#737373] hover:text-[#DC2626]"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submittingTransfer || transferBasket.length === 0}
              className="w-full py-3 px-4 rounded-xl bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-50 text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2"
            >
              <Truck className="w-4 h-4" />
              <span>
                {submittingTransfer
                  ? 'Transferring Stock...'
                  : `Confirm ${fromBranchLabel} → ${toBranchLabel} Transfer`}
              </span>
            </button>
          </form>

          {/* Transfer History */}
          <div className="xl:col-span-7 bg-white border border-[#E5E5E5] rounded-2xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[#E5E5E5]">
              <h3 className="text-base font-bold text-[#0A0A0A]">
                Branch Split & Dispatch Slips
              </h3>
              <p className="text-xs text-[#737373]">
                Print a slip for your driver or copy a WhatsApp message for the Mbabane shop.
              </p>
            </div>

            {stockTransfers.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2">
                <ArrowLeftRight className="w-7 h-7 mx-auto text-[#737373]" />
                <p className="text-sm font-bold text-[#0A0A0A]">No Branch Transfers Logged Yet</p>
                <p className="text-xs text-[#737373]">
                  When you split an incoming delivery to Mbabane or move stock from Manzini, the slip appears here.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#F0F0F0]">
                {stockTransfers.map((trf) => {
                  const fromTxt = trf.fromBranch === 'manzini' ? 'Manzini' : 'Mbabane';
                  const toTxt = trf.toBranch === 'manzini' ? 'Manzini' : 'Mbabane';
                  return (
                    <div key={trf.id} className="p-4 space-y-2.5 hover:bg-[#FAFAFB]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-[#0A0A0A]">
                            {trf.reference} · {fromTxt} → {toTxt}
                          </p>
                          <p className="text-xs text-[#525252] tabular-nums">
                            {trf.transferDate} · <strong>{trf.totalUnits} units</strong>
                            {trf.driverOrNote ? ` · ${trf.driverOrNote}` : ''}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopyTransferWhatsApp(trf)}
                            className="px-2.5 py-1.5 rounded-lg border border-[#D4D4D4] bg-white text-[11px] font-semibold text-[#0A0A0A] hover:border-[#0A0A0A] inline-flex items-center gap-1"
                          >
                            <ClipboardCopy className="w-3.5 h-3.5" />
                            <span>WhatsApp</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handlePrintTransferSlip(trf)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#0A0A0A] text-white text-[11px] font-semibold hover:bg-[#262626] inline-flex items-center gap-1"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Print Slip</span>
                          </button>

                          {confirmDeleteTransferId === trf.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteStockTransfer(trf.id);
                                  setConfirmDeleteTransferId(null);
                                  onNotify('Slip Removed', `${trf.reference} record deleted.`);
                                }}
                                className="px-2 py-1 rounded bg-[#DC2626] text-white text-[10px] font-bold"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteTransferId(null)}
                                className="px-2 py-1 rounded border border-[#D4D4D4] text-[10px] font-semibold"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTransferId(trf.id)}
                              aria-label={`Delete dispatch slip ${trf.reference}`}
                              className="p-1.5 rounded-lg text-[#737373] hover:text-[#DC2626]"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#525252]">
                        {trf.items.map((item, idx) => (
                          <span key={`${trf.id}-${idx}`} className="tabular-nums">
                            {item.itemName}
                            {item.sizeLabel ? ` (${item.sizeLabel})` : ''}:{' '}
                            <strong className="text-[#0A0A0A]">×{item.quantity}</strong>
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-TAB 4: PURCHASE HISTORY LEDGER                                  */}
      {/* =================================================================== */}
      {activeSubTab === 'ledger' && (
        <div className="bg-white border border-[#E5E5E5] rounded-2xl overflow-hidden">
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
                  value={ledgerSearch}
                  onChange={(e) => setLedgerSearch(e.target.value)}
                  placeholder="Search item, bottle size, supplier..."
                  className="pl-8 pr-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                />
              </div>

              <select
                value={ledgerKindFilter}
                onChange={(e) => setLedgerKindFilter(e.target.value as 'all' | 'perfume' | 'supply')}
                aria-label="Filter purchases by item type"
                className="px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs font-semibold text-[#0A0A0A]"
              >
                <option value="all">Perfumes & Bottles</option>
                <option value="perfume">Perfumes Only</option>
                <option value="supply">Empty Bottles & Supplies</option>
              </select>

              <select
                value={ledgerBranchFilter}
                onChange={(e) => setLedgerBranchFilter(e.target.value as 'all' | BranchId)}
                aria-label="Filter stock purchases by shop"
                className="px-3 py-2 bg-white border border-[#D4D4D4] rounded-xl text-xs font-semibold text-[#0A0A0A]"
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
                Use &ldquo;Receive & Scan Invoice&rdquo; to log supplier deliveries.
              </p>
            </div>
          ) : (
            <>
              <div className="divide-y divide-[#F0F0F0]">
                {paginatedPurchases.map((row) => (
                <div
                  key={row.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAFAFB]"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#0A0A0A]">
                        {row.perfumeName}
                      </span>
                      {row.sizeLabel && (
                        <span className="text-xs text-[#525252]">({row.sizeLabel})</span>
                      )}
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

                    {confirmDeletePurchaseId === row.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteStockPurchase(row.id);
                            setConfirmDeletePurchaseId(null);
                            onNotify('Purchase Deleted', `${row.perfumeName} entry removed.`);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#DC2626] text-white text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <Check className="w-3 h-3" />
                          <span>Confirm</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePurchaseId(null)}
                          className="px-2.5 py-1 rounded-lg border border-[#D4D4D4] text-[11px] font-semibold text-[#525252]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePurchaseId(row.id)}
                        aria-label={`Delete purchase ${row.perfumeName}`}
                        className="p-2 rounded-lg text-[#737373] hover:text-[#DC2626] hover:bg-[#FEE2E2]/50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              </div>
              <AdminPaginationBar
                currentPage={safePurchasesPage}
                totalItems={filteredPurchases.length}
                pageSize={purchasesPageSize}
                onPageChange={setPurchasesPage}
                itemLabel="stock purchases"
                pageSizeOptions={[25, 50, 100]}
                onPageSizeChange={setPurchasesPageSize}
              />
            </>
          )}
        </div>
      )}

      {/* Printable Dispatch Slip Portal */}
      {printableTransfer &&
        typeof document !== 'undefined' &&
        createPortal(
          <div id="stock-transfer-print-portal" className="hidden print:block p-6 text-[#0A0A0A]">
            <div className="border-b-2 border-[#0A0A0A] pb-4 mb-5 flex items-start justify-between">
              <div>
                <h1 className="text-xl font-bold uppercase tracking-wide">
                  AuraHut Co. — Branch Stock Dispatch Slip
                </h1>
                <p className="text-xs text-[#525252] mt-1">
                  Internal Stock Transfer ({printableTransfer.fromBranch === 'manzini' ? 'Manzini' : 'Mbabane'} →{' '}
                  {printableTransfer.toBranch === 'manzini' ? 'Manzini' : 'Mbabane'})
                </p>
              </div>
              <div className="text-right text-xs tabular-nums">
                <p className="font-bold">Ref: {printableTransfer.reference}</p>
                <p>Date: {printableTransfer.transferDate}</p>
              </div>
            </div>

            {printableTransfer.driverOrNote && (
              <p className="text-xs mb-4">
                <strong>Delivery / Handover Note:</strong> {printableTransfer.driverOrNote}
              </p>
            )}

            <table className="w-full text-xs border-collapse border border-[#D4D4D4]">
              <thead>
                <tr className="bg-[#F6F6F7] text-left">
                  <th className="border border-[#D4D4D4] px-3 py-2">#</th>
                  <th className="border border-[#D4D4D4] px-3 py-2">Item</th>
                  <th className="border border-[#D4D4D4] px-3 py-2">Type</th>
                  <th className="border border-[#D4D4D4] px-3 py-2">Size</th>
                  <th className="border border-[#D4D4D4] px-3 py-2 text-right">Qty Sent</th>
                  <th className="border border-[#D4D4D4] px-3 py-2 text-center">Received Check</th>
                </tr>
              </thead>
              <tbody>
                {printableTransfer.items.map((item, idx) => (
                  <tr key={`${item.itemId}-${idx}`}>
                    <td className="border border-[#D4D4D4] px-3 py-2 tabular-nums">{idx + 1}</td>
                    <td className="border border-[#D4D4D4] px-3 py-2 font-semibold">
                      {item.itemName}
                    </td>
                    <td className="border border-[#D4D4D4] px-3 py-2">
                      {item.itemKind === 'perfume' ? 'Perfume' : 'Bottle / Supply'}
                    </td>
                    <td className="border border-[#D4D4D4] px-3 py-2">{item.sizeLabel || '—'}</td>
                    <td className="border border-[#D4D4D4] px-3 py-2 text-right font-bold tabular-nums">
                      {item.quantity}
                    </td>
                    <td className="border border-[#D4D4D4] px-3 py-2 text-center">[ &nbsp;&nbsp; ]</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-5 flex justify-between items-center text-xs font-bold tabular-nums">
              <span>Total Items: {printableTransfer.items.length}</span>
              <span>Total Units Sent: {printableTransfer.totalUnits}</span>
            </div>

            <div className="mt-10 grid grid-cols-2 gap-10 text-xs">
              <div className="border-t border-[#737373] pt-2">
                Dispatched By ({printableTransfer.fromBranch === 'manzini' ? 'Manzini' : 'Mbabane'} Staff)
              </div>
              <div className="border-t border-[#737373] pt-2">
                Received & Counted By ({printableTransfer.toBranch === 'manzini' ? 'Manzini' : 'Mbabane'} Staff)
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
