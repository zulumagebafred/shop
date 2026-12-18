import React, { Suspense, lazy, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Database,
  Download,
  Edit3,
  FileText,
  History,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { formatPrice } from '../config/siteConfig';
import { useStore } from '../context/StoreContext';
import { CustomerBranchId, ShopCustomer, WhatsAppCampaignType } from '../types/fragrance';
import {
  buildCustomerSalesMatchMap,
  enrichCustomerWithSalesMatch,
} from '../utils/customerSalesMatch';
import {
  buildPersonalizedCustomerMessage,
  createWhatsAppUrl,
  formatCustomerBranchLabel,
  formatWhatsAppDisplay,
  getWhatsAppUnavailableReason,
  hasWhatsAppNumber,
  normalizeWhatsAppDigits,
  openExternalUrl,
} from '../utils/whatsapp';

const ArabianCustomersImportModal = lazy(() =>
  import('./ArabianCustomersImportModal').then((m) => ({
    default: m.ArabianCustomersImportModal,
  }))
);

const CustomerStatementModal = lazy(() =>
  import('./CustomerStatementModal').then((m) => ({
    default: m.CustomerStatementModal,
  }))
);

interface AdminCustomersPanelProps {
  onNotify: (title: string, subtitle: string) => void;
}

type AudiencePreset =
  | 'opted-in'
  | 'manzini'
  | 'mbabane'
  | 'mhlaleni'
  | 'recent-7d'
  | 'recent-30d'
  | 'repeat';

type DirectorySortOption =
  | 'recent'
  | 'spent-desc'
  | 'spent-asc'
  | 'orders-desc'
  | 'orders-asc'
  | 'name-asc';

type DirectoryFrequencyFilter = 'all' | 'repeat' | 'one-time' | 'none';

interface TemplatePreset {
  type: WhatsAppCampaignType;
  label: string;
  title: string;
  body: string;
}

const TEMPLATE_PRESETS: TemplatePreset[] = [
  {
    type: 'thank-you',
    label: 'Thank You (Purchase)',
    title: 'Post-Purchase Thank You',
    body: 'Hi {first_name}, thank you so much for shopping with AuraHut Co. ({branch})! We hope you are loving {perfume}. Reply anytime if you want scent recommendations or refills.',
  },
  {
    type: 'special-promo',
    label: 'Special / Promo Alert',
    title: 'Special Offer Announcement',
    body: 'Hi {first_name}! AuraHut Co. ({branch}) just launched {special}. Come enjoy exclusive savings on your favourite scents! {code}',
  },
  {
    type: 'special-promo',
    label: 'New Arrivals Drop',
    title: 'New Perfume Arrivals Alert',
    body: 'Hey {first_name}! Fresh bottles and 5ml/10ml decants just landed at AuraHut Co. {branch}. Since you loved {perfume}, we thought you should see our newest arrivals first!',
  },
  {
    type: 'custom',
    label: 'Custom Message',
    title: 'Custom Customer Update',
    body: 'Hello {first_name}, warm greetings from AuraHut Co. {branch}! ',
  },
];

const PLACEHOLDER_TOKENS = [
  { token: '{first_name}', label: 'First Name' },
  { token: '{name}', label: 'Full Name' },
  { token: '{perfume}', label: 'Last Perfume' },
  { token: '{branch}', label: 'Branch' },
  { token: '{special}', label: 'Special Title' },
  { token: '{code}', label: 'Promo Code' },
];

export const AdminCustomersPanel: React.FC<AdminCustomersPanelProps> = ({ onNotify }) => {
  const {
    shopCustomers,
    posSales,
    whatsappCampaigns,
    campaign,
    operationsLoading,
    saveShopCustomer,
    importShopCustomers,
    syncCustomersFromSales,
    deleteShopCustomer,
    markCustomerMessaged,
    recordWhatsAppCampaign,
  } = useStore();

  // Directory filters, pagination & editor
  const [directorySearch, setDirectorySearch] = useState('');
  const [directoryBranch, setDirectoryBranch] = useState<'all' | CustomerBranchId>('all');
  const [directoryWhatsAppFilter, setDirectoryWhatsAppFilter] = useState<
    'all' | 'has-wa' | 'no-wa'
  >('all');
  const [directoryFrequencyFilter, setDirectoryFrequencyFilter] =
    useState<DirectoryFrequencyFilter>('all');
  const [directorySort, setDirectorySort] = useState<DirectorySortOption>('recent');
  const [directoryPage, setDirectoryPage] = useState(1);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [statementCustomer, setStatementCustomer] = useState<ShopCustomer | null>(null);
  const [syncingFromSales, setSyncingFromSales] = useState(false);
  const [syncProgress, setSyncProgress] = useState<{ written: number; total: number } | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [cName, setCName] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cBranch, setCBranch] = useState<CustomerBranchId>('manzini');
  const [cOptIn, setCOptIn] = useState(true);
  const [cPerfume, setCPerfume] = useState('');
  const [cGender, setCGender] = useState('');
  const [cLocation, setCLocation] = useState('');
  const [cInukaId, setCInukaId] = useState('');
  const [cNotes, setCNotes] = useState('');
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [customerError, setCustomerError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Bulk WhatsApp Composer & Queue
  const [campaignType, setCampaignType] = useState<WhatsAppCampaignType>('thank-you');
  const [campaignTitle, setCampaignTitle] = useState('Post-Purchase Thank You');
  const [messageTemplate, setMessageTemplate] = useState(TEMPLATE_PRESETS[0].body);
  const [specialTitleOverride, setSpecialTitleOverride] = useState(
    () => campaign.title || 'This Week’s Specials'
  );
  const [promoCodeOverride, setPromoCodeOverride] = useState(() =>
    campaign.promoCodeHint ? `Use code: ${campaign.promoCodeHint}` : ''
  );
  const [audiencePreset, setAudiencePreset] = useState<AudiencePreset>('opted-in');
  const [excludedIds, setExcludedIds] = useState<Record<string, boolean>>({});
  const [queueIndex, setQueueIndex] = useState(0);
  const [sentInSessionIds, setSentInSessionIds] = useState<Record<string, boolean>>({});
  const [copiedPhoneList, setCopiedPhoneList] = useState(false);
  const [copiedCurrentMsg, setCopiedCurrentMsg] = useState(false);
  const [loggingCampaign, setLoggingCampaign] = useState(false);

  const nowMs = Date.now();
  const sevenDaysAgo = nowMs - 7 * 86400000;
  const thirtyDaysAgo = nowMs - 30 * 86400000;

  // Match each customer live against POS + imported historical sales for Last Perfume & order stats
  const {
    enrichedCustomers,
    matchedSalesByCustomerId,
    matchedCustomerCount,
    pendingSyncCount,
  } = useMemo(() => {
    const matchMap = buildCustomerSalesMatchMap(shopCustomers, posSales);
    const list: ShopCustomer[] = [];
    let pending = 0;

    for (const customer of shopCustomers) {
      const result = enrichCustomerWithSalesMatch(customer, matchMap.get(customer.id));
      list.push(result.customer);
      if (result.needsSync) {
        pending += 1;
      }
    }

    return {
      enrichedCustomers: list,
      matchedSalesByCustomerId: matchMap,
      matchedCustomerCount: matchMap.size,
      pendingSyncCount: pending,
    };
  }, [shopCustomers, posSales]);

  const stats = useMemo(() => {
    const branches: Record<
      CustomerBranchId,
      { total: number; withWhatsApp: number; withoutWhatsApp: number }
    > = {
      manzini: { total: 0, withWhatsApp: 0, withoutWhatsApp: 0 },
      mbabane: { total: 0, withWhatsApp: 0, withoutWhatsApp: 0 },
      mhlaleni: { total: 0, withWhatsApp: 0, withoutWhatsApp: 0 },
    };
    let withWhatsApp = 0;
    let withoutWhatsApp = 0;
    let optedIn = 0;
    let repeatBuyers = 0;
    let oneTimeBuyers = 0;
    let noPurchases = 0;
    let messagedThisWeek = 0;

    for (const c of enrichedCustomers) {
      const hasWA = hasWhatsAppNumber(c.whatsappNumber);
      const bKey: CustomerBranchId =
        c.preferredBranch === 'mbabane'
          ? 'mbabane'
          : c.preferredBranch === 'mhlaleni'
            ? 'mhlaleni'
            : 'manzini';
      branches[bKey].total += 1;
      if (hasWA) {
        withWhatsApp += 1;
        branches[bKey].withWhatsApp += 1;
        if (c.whatsappOptIn) optedIn += 1;
      } else {
        withoutWhatsApp += 1;
        branches[bKey].withoutWhatsApp += 1;
      }
      if (c.totalPurchases >= 2) repeatBuyers += 1;
      else if (c.totalPurchases === 1) oneTimeBuyers += 1;
      else noPurchases += 1;
      if (c.lastMessagedAtMs > 0 && c.lastMessagedAtMs >= sevenDaysAgo) {
        messagedThisWeek += 1;
      }
    }

    return {
      total: enrichedCustomers.length,
      withWhatsApp,
      withoutWhatsApp,
      optedIn,
      repeatBuyers,
      oneTimeBuyers,
      noPurchases,
      messagedThisWeek,
      branches,
    };
  }, [enrichedCustomers, sevenDaysAgo]);

  // Audience candidates (WhatsApp-capable customers only)
  const audienceCandidates = useMemo(() => {
    return enrichedCustomers.filter((c) => {
      if (!hasWhatsAppNumber(c.whatsappNumber)) return false;
      if (audiencePreset === 'opted-in') return c.whatsappOptIn;
      if (audiencePreset === 'manzini') return c.whatsappOptIn && c.preferredBranch === 'manzini';
      if (audiencePreset === 'mbabane') return c.whatsappOptIn && c.preferredBranch === 'mbabane';
      if (audiencePreset === 'mhlaleni') return c.whatsappOptIn && c.preferredBranch === 'mhlaleni';
      if (audiencePreset === 'recent-7d') {
        return c.whatsappOptIn && c.lastPurchaseAtMs >= sevenDaysAgo;
      }
      if (audiencePreset === 'recent-30d') {
        return c.whatsappOptIn && c.lastPurchaseAtMs >= thirtyDaysAgo;
      }
      if (audiencePreset === 'repeat') return c.whatsappOptIn && c.totalPurchases >= 2;
      return true;
    });
  }, [enrichedCustomers, audiencePreset, sevenDaysAgo, thirtyDaysAgo]);

  const activeQueue = useMemo(
    () => audienceCandidates.filter((c) => !excludedIds[c.id]),
    [audienceCandidates, excludedIds]
  );

  const safeQueueIdx = activeQueue.length > 0 ? Math.min(queueIndex, activeQueue.length - 1) : 0;
  const currentRecipient = activeQueue[safeQueueIdx] ?? null;

  const currentMessagePreview = useMemo(() => {
    if (!currentRecipient) return '';
    return buildPersonalizedCustomerMessage(messageTemplate, currentRecipient, {
      specialTitle: specialTitleOverride,
      promoCode: promoCodeOverride,
    });
  }, [messageTemplate, currentRecipient, specialTitleOverride, promoCodeOverride]);

  const sentSessionCount = useMemo(
    () => activeQueue.filter((c) => sentInSessionIds[c.id]).length,
    [activeQueue, sentInSessionIds]
  );

  // Filtered & Sorted Customer Directory
  const filteredCustomers = useMemo(() => {
    const q = directorySearch.trim().toLowerCase();
    const matched = enrichedCustomers.filter((c) => {
      if (directoryBranch !== 'all' && c.preferredBranch !== directoryBranch) return false;
      const hasWA = hasWhatsAppNumber(c.whatsappNumber);
      if (directoryWhatsAppFilter === 'has-wa' && !hasWA) return false;
      if (directoryWhatsAppFilter === 'no-wa' && hasWA) return false;
      if (directoryFrequencyFilter === 'repeat' && c.totalPurchases < 2) return false;
      if (directoryFrequencyFilter === 'one-time' && c.totalPurchases !== 1) return false;
      if (directoryFrequencyFilter === 'none' && c.totalPurchases > 0) return false;
      if (!q) return true;
      return (
        c.fullName.toLowerCase().includes(q) ||
        c.whatsappNumber.toLowerCase().includes(q) ||
        c.lastPurchasedPerfume.toLowerCase().includes(q) ||
        (c.location ?? '').toLowerCase().includes(q) ||
        (c.inukaId ?? '').toLowerCase().includes(q) ||
        (c.gender ?? '').toLowerCase().includes(q) ||
        c.notes.toLowerCase().includes(q)
      );
    });

    return [...matched].sort((a, b) => {
      if (directorySort === 'spent-desc') {
        return (
          (b.totalSpent || 0) - (a.totalSpent || 0) ||
          (b.totalPurchases || 0) - (a.totalPurchases || 0) ||
          a.fullName.localeCompare(b.fullName)
        );
      }
      if (directorySort === 'spent-asc') {
        return (
          (a.totalSpent || 0) - (b.totalSpent || 0) ||
          (a.totalPurchases || 0) - (b.totalPurchases || 0) ||
          a.fullName.localeCompare(b.fullName)
        );
      }
      if (directorySort === 'orders-desc') {
        return (
          (b.totalPurchases || 0) - (a.totalPurchases || 0) ||
          (b.totalSpent || 0) - (a.totalSpent || 0) ||
          a.fullName.localeCompare(b.fullName)
        );
      }
      if (directorySort === 'orders-asc') {
        return (
          (a.totalPurchases || 0) - (b.totalPurchases || 0) ||
          (a.totalSpent || 0) - (b.totalSpent || 0) ||
          a.fullName.localeCompare(b.fullName)
        );
      }
      if (directorySort === 'name-asc') {
        return a.fullName.localeCompare(b.fullName);
      }
      return (
        (b.lastPurchaseAtMs || 0) - (a.lastPurchaseAtMs || 0) ||
        (b.updatedAtMs || 0) - (a.updatedAtMs || 0)
      );
    });
  }, [
    enrichedCustomers,
    directorySearch,
    directoryBranch,
    directoryWhatsAppFilter,
    directoryFrequencyFilter,
    directorySort,
  ]);

  const hasActiveDirectoryControls =
    directorySearch.trim().length > 0 ||
    directoryBranch !== 'all' ||
    directoryWhatsAppFilter !== 'all' ||
    directoryFrequencyFilter !== 'all' ||
    directorySort !== 'recent';

  const resetDirectoryControls = () => {
    setDirectorySearch('');
    setDirectoryBranch('all');
    setDirectoryWhatsAppFilter('all');
    setDirectoryFrequencyFilter('all');
    setDirectorySort('recent');
    setDirectoryPage(1);
  };

  const toggleColumnSort = (column: 'orders' | 'spent') => {
    setDirectorySort((prev) => {
      if (column === 'orders') {
        return prev === 'orders-desc' ? 'orders-asc' : 'orders-desc';
      }
      return prev === 'spent-desc' ? 'spent-asc' : 'spent-desc';
    });
    setDirectoryPage(1);
  };

  const DIRECTORY_PAGE_SIZE = 50;
  const totalDirectoryPages = Math.max(
    1,
    Math.ceil(filteredCustomers.length / DIRECTORY_PAGE_SIZE)
  );
  const safeDirectoryPage = Math.min(directoryPage, totalDirectoryPages);
  const paginatedCustomers = useMemo(() => {
    const start = (safeDirectoryPage - 1) * DIRECTORY_PAGE_SIZE;
    return filteredCustomers.slice(start, start + DIRECTORY_PAGE_SIZE);
  }, [filteredCustomers, safeDirectoryPage]);

  const openCreateCustomer = () => {
    setEditingCustomerId(null);
    setCName('');
    setCPhone('');
    setCBranch('manzini');
    setCOptIn(true);
    setCPerfume('');
    setCGender('');
    setCLocation('');
    setCInukaId('');
    setCNotes('');
    setCustomerError(null);
    setEditorOpen(true);
  };

  const openEditCustomer = (customer: ShopCustomer) => {
    setEditingCustomerId(customer.id);
    setCName(customer.fullName);
    setCPhone(customer.whatsappNumber ? formatWhatsAppDisplay(customer.whatsappNumber) : '');
    setCBranch(customer.preferredBranch);
    setCOptIn(customer.whatsappOptIn);
    setCPerfume(customer.lastPurchasedPerfume);
    setCGender(customer.gender ?? '');
    setCLocation(customer.location ?? '');
    setCInukaId(customer.inukaId ?? '');
    setCNotes(customer.notes);
    setCustomerError(null);
    setEditorOpen(true);
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustomerError(null);
    if (!cName.trim()) {
      setCustomerError('Please enter the customer name.');
      return;
    }
    const digits = normalizeWhatsAppDigits(cPhone);
    if (!editingCustomerId && digits.length < 8) {
      setCustomerError('Please enter a valid 8-digit Eswatini or international WhatsApp number.');
      return;
    }
    if (editingCustomerId && cPhone.trim().length > 0 && digits.length < 8) {
      setCustomerError('Please enter a valid 8-digit Eswatini or international WhatsApp number.');
      return;
    }

    setSavingCustomer(true);
    try {
      await saveShopCustomer(
        {
          fullName: cName.trim(),
          whatsappNumber: cPhone.trim(),
          preferredBranch: cBranch,
          whatsappOptIn: cOptIn,
          notes: cNotes.trim(),
          lastPurchasedPerfume: cPerfume.trim(),
          gender: cGender.trim(),
          location: cLocation.trim(),
          inukaId: cInukaId.trim(),
        },
        editingCustomerId ?? undefined
      );
      onNotify(
        editingCustomerId ? 'Customer Updated' : 'Customer Saved',
        digits
          ? `${cName.trim()} (${formatWhatsAppDisplay(digits)}) saved.`
          : `${cName.trim()} saved.`
      );
      setEditorOpen(false);
    } catch (err) {
      setCustomerError(err instanceof Error ? err.message : 'Could not save customer.');
    } finally {
      setSavingCustomer(false);
    }
  };

  const handleDeleteCustomer = async (id: string) => {
    setDeletingId(id);
    try {
      await deleteShopCustomer(id);
      setConfirmDeleteId(null);
      onNotify('Customer Removed', 'Customer removed from your WhatsApp directory.');
    } catch (err) {
      onNotify('Delete Failed', err instanceof Error ? err.message : 'Could not delete customer.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleSyncCustomersFromSales = async () => {
    if (syncingFromSales) return;
    setSyncingFromSales(true);
    setSyncProgress(null);
    try {
      const result = await syncCustomersFromSales({
        onProgress: (written, total) => setSyncProgress({ written, total }),
      });
      if (result.updatedCount === 0) {
        onNotify(
          'Already Up to Date',
          `All ${result.matchedCount} customer(s) matched to sales already have their latest perfume saved.`
        );
      } else {
        onNotify(
          'Last Perfumes Saved',
          `Updated ${result.updatedCount} customer profile(s) from ${posSales.length.toLocaleString()} sales records.`
        );
      }
    } catch (err) {
      onNotify(
        'Sync Failed',
        err instanceof Error ? err.message : 'Could not save matched perfumes to customers.'
      );
    } finally {
      setSyncingFromSales(false);
      setSyncProgress(null);
    }
  };

  const handleApplyPreset = (preset: TemplatePreset) => {
    setCampaignType(preset.type);
    setCampaignTitle(preset.title);
    setMessageTemplate(preset.body);
    if (preset.type === 'special-promo' && campaign.title) {
      setSpecialTitleOverride(campaign.title);
      setPromoCodeOverride(campaign.promoCodeHint ? `Use code: ${campaign.promoCodeHint}` : '');
    }
  };

  const handleSendCurrentAndAdvance = async () => {
    if (!currentRecipient) return;
    const msg = buildPersonalizedCustomerMessage(messageTemplate, currentRecipient, {
      specialTitle: specialTitleOverride,
      promoCode: promoCodeOverride,
    });
    const url = createWhatsAppUrl(msg, currentRecipient.whatsappNumber);
    if (!url) {
      onNotify('Invalid Number', 'This customer does not have a valid WhatsApp number.');
      return;
    }
    openExternalUrl(url);
    setSentInSessionIds((prev) => ({ ...prev, [currentRecipient.id]: true }));
    try {
      await markCustomerMessaged(currentRecipient.id);
    } catch {
      // Non-fatal UI tracking update
    }
    if (safeQueueIdx < activeQueue.length - 1) {
      setQueueIndex(safeQueueIdx + 1);
    }
  };

  const handleQuickThankYou = async (customer: ShopCustomer) => {
    const msg = buildPersonalizedCustomerMessage(TEMPLATE_PRESETS[0].body, customer);
    const url = createWhatsAppUrl(msg, customer.whatsappNumber);
    if (!url) {
      onNotify('Missing WhatsApp Number', 'Update this customer’s phone number first.');
      return;
    }
    openExternalUrl(url);
    try {
      await markCustomerMessaged(customer.id);
    } catch {
      // Ignore tracking failure
    }
    onNotify('WhatsApp Opened', `Thank-you message ready for ${customer.fullName}.`);
  };

  const handleCopyPhoneList = () => {
    const numbers = activeQueue.map((c) => formatWhatsAppDisplay(c.whatsappNumber)).join('\n');
    if (!numbers) return;
    navigator.clipboard?.writeText(numbers).catch(() => {});
    setCopiedPhoneList(true);
    onNotify(
      'Broadcast Numbers Copied',
      `${activeQueue.length} WhatsApp number(s) copied to clipboard.`
    );
    window.setTimeout(() => setCopiedPhoneList(false), 2200);
  };

  const handleExportCustomersCsv = () => {
    const headers = [
      'Full Name',
      'WhatsApp Number',
      'WhatsApp Status',
      'Branch',
      'Location',
      'Gender',
      'Inuka ID',
      'Opted In',
      'Purchases',
      'Total Spent',
      'Last Perfume',
      'Notes',
    ];
    const rows = filteredCustomers.map((c) => [
      c.fullName,
      c.whatsappNumber ? formatWhatsAppDisplay(c.whatsappNumber) : '',
      hasWhatsAppNumber(c.whatsappNumber) ? 'Has WhatsApp' : 'No WhatsApp',
      formatCustomerBranchLabel(c.preferredBranch),
      c.location || '',
      c.gender || '',
      c.inukaId || '',
      c.whatsappOptIn ? 'Yes' : 'No',
      String(c.totalPurchases),
      String(c.totalSpent),
      c.lastPurchasedPerfume || '',
      c.notes || '',
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aurahut-customers-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify('Customer List Exported', `${filteredCustomers.length} customer record(s) exported.`);
  };

  const handleSaveCampaignLog = async () => {
    if (activeQueue.length === 0) return;
    setLoggingCampaign(true);
    try {
      await recordWhatsAppCampaign({
        campaignType,
        title: campaignTitle.trim() || 'Customer WhatsApp Campaign',
        messageTemplate,
        recipientCount: activeQueue.length,
        sentCount: sentSessionCount > 0 ? sentSessionCount : activeQueue.length,
      });
      setSentInSessionIds({});
      onNotify(
        'Campaign Saved',
        `Recorded "${campaignTitle.trim() || 'WhatsApp Message'}" to message history.`
      );
    } catch (err) {
      onNotify(
        'Could Not Save Log',
        err instanceof Error ? err.message : 'Try again in a moment.'
      );
    } finally {
      setLoggingCampaign(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Top Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <MessageCircle className="w-5 h-5 text-[#15803D]" />
            <h2 className="text-lg sm:text-xl font-bold text-[#0A0A0A]">
              Customers & Bulk WhatsApp Messaging
            </h2>
          </div>
          <p className="text-xs text-[#525252]">
            Customers entered at the till are saved here automatically. Send personalized Thank-You
            notes and Special alerts in one smooth queue.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setImportModalOpen(true)}
            className="px-3.5 py-2.5 rounded-xl border border-[#0A0A0A] bg-[#FAFAFB] hover:bg-[#0A0A0A] hover:text-white text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5 transition-colors"
          >
            <Database className="w-3.5 h-3.5" />
            <span>Import from Arabian Hut</span>
          </button>
          <button
            type="button"
            onClick={handleExportCustomersCsv}
            disabled={filteredCustomers.length === 0}
            className="px-3.5 py-2.5 rounded-xl border border-[#D4D4D4] bg-white hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={openCreateCustomer}
            className="px-4 py-2.5 rounded-xl bg-[#0A0A0A] hover:bg-[#262626] text-white text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Add Customer</span>
          </button>
        </div>
      </div>

      {/* KPI Strip: Total, Has WhatsApp, No WhatsApp, Messaged */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => {
            setDirectoryBranch('all');
            setDirectoryWhatsAppFilter('all');
            setDirectoryFrequencyFilter('all');
            setDirectoryPage(1);
          }}
          className={`text-left bg-white border rounded-2xl p-4 transition-colors ${
            directoryBranch === 'all' &&
            directoryWhatsAppFilter === 'all' &&
            directoryFrequencyFilter === 'all'
              ? 'border-[#0A0A0A]'
              : 'border-[#E5E5E5] hover:border-[#0A0A0A]'
          }`}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
            Total Customers
          </p>
          <p className="mt-1 text-2xl font-bold text-[#0A0A0A] tabular-nums">{stats.total}</p>
          <p className="mt-0.5 text-[11px] text-[#525252]">
            {stats.repeatBuyers} repeat buyer(s)
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setDirectoryWhatsAppFilter(directoryWhatsAppFilter === 'has-wa' ? 'all' : 'has-wa');
            setDirectoryPage(1);
          }}
          className={`text-left rounded-2xl p-4 border transition-colors ${
            directoryWhatsAppFilter === 'has-wa'
              ? 'bg-[#F0FDF4] border-[#15803D] ring-1 ring-[#15803D]'
              : 'bg-white border-[#E5E5E5] hover:border-[#15803D]'
          }`}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#166534]">
            Has WhatsApp
          </p>
          <p className="mt-1 text-2xl font-bold text-[#15803D] tabular-nums">
            {stats.withWhatsApp}
          </p>
          <p className="mt-0.5 text-[11px] text-[#525252] tabular-nums">
            {stats.optedIn} opted-in · tap to filter
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setDirectoryWhatsAppFilter(directoryWhatsAppFilter === 'no-wa' ? 'all' : 'no-wa');
            setDirectoryPage(1);
          }}
          className={`text-left rounded-2xl p-4 border transition-colors ${
            directoryWhatsAppFilter === 'no-wa'
              ? 'bg-[#FFFBEB] border-[#D97706] ring-1 ring-[#D97706]'
              : 'bg-white border-[#E5E5E5] hover:border-[#D97706]'
          }`}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#92400E]">
            No WhatsApp
          </p>
          <p className="mt-1 text-2xl font-bold text-[#B45309] tabular-nums">
            {stats.withoutWhatsApp}
          </p>
          <p className="mt-0.5 text-[11px] text-[#525252]">
            Missing, landline, or invalid · tap to filter
          </p>
        </button>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
            Messaged Last 7 Days
          </p>
          <p className="mt-1 text-2xl font-bold text-[#0A0A0A] tabular-nums">
            {stats.messagedThisWeek}
          </p>
          <p className="mt-0.5 text-[11px] text-[#525252]">Personal outreach sent</p>
        </div>
      </div>

      {/* Per-Branch Customer Breakdown (Manzini, Mbabane & Closed Mhlaleni) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {(
          [
            {
              id: 'manzini' as const,
              title: 'Manzini Branch',
              subtitle: 'Active store',
              data: stats.branches.manzini,
            },
            {
              id: 'mbabane' as const,
              title: 'Mbabane Branch',
              subtitle: 'Active store',
              data: stats.branches.mbabane,
            },
            {
              id: 'mhlaleni' as const,
              title: 'Mhlaleni Branch (Closed)',
              subtitle: 'Former branch contacts',
              data: stats.branches.mhlaleni,
            },
          ] as const
        ).map((branch) => {
          const active = directoryBranch === branch.id;
          return (
            <button
              key={branch.id}
              type="button"
              onClick={() => {
                setDirectoryBranch(active ? 'all' : branch.id);
                setDirectoryPage(1);
              }}
              className={`text-left rounded-2xl p-4 border transition-colors ${
                active
                  ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                  : branch.id === 'mhlaleni'
                    ? 'bg-[#FAFAFB] border-[#D4D4D4] hover:border-[#0A0A0A]'
                    : 'bg-white border-[#E5E5E5] hover:border-[#0A0A0A]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p
                    className={`text-xs font-bold uppercase tracking-wider ${
                      active
                        ? 'text-white'
                        : branch.id === 'mhlaleni'
                          ? 'text-[#B45309]'
                          : 'text-[#0A0A0A]'
                    }`}
                  >
                    {branch.title}
                  </p>
                  <p className={`text-[11px] mt-0.5 ${active ? 'text-white/70' : 'text-[#737373]'}`}>
                    {branch.subtitle}
                  </p>
                </div>
                <span
                  className={`text-2xl font-bold tabular-nums ${
                    active ? 'text-white' : 'text-[#0A0A0A]'
                  }`}
                >
                  {branch.data.total}
                </span>
              </div>
              <div className="mt-3 pt-2.5 border-t border-current/10 flex items-center justify-between text-xs tabular-nums">
                <span className={active ? 'text-[#86EFAC] font-semibold' : 'text-[#15803D] font-semibold'}>
                  {branch.data.withWhatsApp} with WhatsApp
                </span>
                <span className={active ? 'text-[#FDE68A] font-semibold' : 'text-[#B45309] font-semibold'}>
                  {branch.data.withoutWhatsApp} without
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Add / Edit Customer Form */}
      {editorOpen && (
        <form
          onSubmit={handleSaveCustomer}
          className="bg-white border border-[#0A0A0A] rounded-2xl p-4 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
            <h3 className="text-sm font-bold uppercase tracking-wider text-[#0A0A0A]">
              {editingCustomerId ? 'Edit Customer Details' : 'Add New Customer'}
            </h3>
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="p-1.5 rounded-lg text-[#525252] hover:bg-[#F4F4F5]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {customerError && (
            <p className="text-xs font-semibold text-[#DC2626] bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-3.5 py-2.5">
              {customerError}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div className="space-y-1">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                Customer Full Name *
              </label>
              <input
                type="text"
                required
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                placeholder="e.g. Thandi Dlamini"
                className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                WhatsApp Number {!editingCustomerId && '*'}
              </label>
              <input
                type="tel"
                required={!editingCustomerId}
                value={cPhone}
                onChange={(e) => setCPhone(e.target.value)}
                placeholder="e.g. 7612 3456 or +268 7612 3456"
                className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A] tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                Preferred Store Branch
              </label>
              <select
                value={cBranch}
                onChange={(e) => setCBranch(e.target.value as CustomerBranchId)}
                className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              >
                <option value="manzini">Manzini</option>
                <option value="mbabane">Mbabane</option>
                <option value="mhlaleni">Mhlaleni (Closed)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                Location / Area
              </label>
              <input
                type="text"
                value={cLocation}
                onChange={(e) => setCLocation(e.target.value)}
                placeholder="e.g. Thembelihle, Fairview"
                className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                Gender
              </label>
              <select
                value={cGender}
                onChange={(e) => setCGender(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              >
                <option value="">Not specified</option>
                <option value="Female">Female</option>
                <option value="Male">Male</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                Inuka Member ID
              </label>
              <input
                type="text"
                value={cInukaId}
                onChange={(e) => setCInukaId(e.target.value)}
                placeholder="Optional Inuka ID"
                className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                Last Perfume / Scent Bought
              </label>
              <input
                type="text"
                value={cPerfume}
                onChange={(e) => setCPerfume(e.target.value)}
                placeholder="e.g. Khamrah 100ml"
                className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                Customer Notes / Preferences
              </label>
              <input
                type="text"
                value={cNotes}
                onChange={(e) => setCNotes(e.target.value)}
                placeholder="e.g. Loves vanilla & oud scents, prefers 10ml decants"
                className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0A0A0A] cursor-pointer">
              <input
                type="checkbox"
                checked={cOptIn}
                onChange={(e) => setCOptIn(e.target.checked)}
                className="w-4 h-4 accent-[#0A0A0A]"
              />
              <span>Customer agreed to receive Thank-You & Special WhatsApp messages</span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="px-4 py-2 rounded-xl border border-[#D4D4D4] text-xs font-semibold text-[#525252] hover:text-[#0A0A0A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCustomer}
                className="px-5 py-2 rounded-xl bg-[#0A0A0A] hover:bg-[#262626] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-50"
              >
                {savingCustomer ? 'Saving...' : 'Save Customer'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* BULK CUSTOMIZED WHATSAPP MESSAGING STUDIO */}
      <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E5E5] pb-4">
          <div>
            <h3 className="text-base font-bold text-[#0A0A0A] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#A16207]" />
              <span>Bulk Customized WhatsApp Message Studio</span>
            </h3>
            <p className="text-xs text-[#525252] mt-0.5">
              Every customer gets their own personal greeting with their name, branch, and last
              perfume automatically filled in.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyPhoneList}
              disabled={activeQueue.length === 0}
              className="px-3.5 py-2 rounded-xl border border-[#D4D4D4] bg-[#FAFAFB] hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {copiedPhoneList ? (
                <Check className="w-3.5 h-3.5 text-[#15803D]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>Copy {activeQueue.length} Numbers</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Composer & Audience Selection */}
          <div className="lg:col-span-7 space-y-4">
            {/* Quick Template Presets */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                1. Choose Message Type
              </p>
              <div className="flex flex-wrap gap-2">
                {TEMPLATE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => handleApplyPreset(preset)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                      campaignTitle === preset.title
                        ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                        : 'bg-[#FAFAFB] text-[#0A0A0A] border-[#D4D4D4] hover:border-[#0A0A0A]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Campaign Title + Special / Promo fields */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                  Campaign Name (for Log)
                </label>
                <input
                  type="text"
                  value={campaignTitle}
                  onChange={(e) => setCampaignTitle(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                  {'Special Name ({special})'}
                </label>
                <input
                  type="text"
                  value={specialTitleOverride}
                  onChange={(e) => setSpecialTitleOverride(e.target.value)}
                  placeholder="e.g. Month-End 20% Special"
                  className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                  {'Promo Code ({code})'}
                </label>
                <input
                  type="text"
                  value={promoCodeOverride}
                  onChange={(e) => setPromoCodeOverride(e.target.value)}
                  placeholder="e.g. Use code AURA10"
                  className="w-full px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                />
              </div>
            </div>

            {/* Message Box + Personalization Buttons */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                  2. Customize Your Message
                </label>
                <span className="text-[11px] text-[#737373]">
                  Tap a field below to insert into your message:
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {PLACEHOLDER_TOKENS.map((item) => (
                  <button
                    key={item.token}
                    type="button"
                    onClick={() =>
                      setMessageTemplate((prev) =>
                        prev.endsWith(' ') || prev === ''
                          ? `${prev}${item.token}`
                          : `${prev} ${item.token}`
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-[#F6F6F7] hover:bg-[#E5E5E5] border border-[#D4D4D4] text-[11px] font-semibold text-[#0A0A0A]"
                  >
                    + {item.label}
                  </button>
                ))}
              </div>

              <textarea
                rows={4}
                value={messageTemplate}
                onChange={(e) => setMessageTemplate(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              />
            </div>

            {/* Audience Filter & Checklist */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                  3. Select Customers ({activeQueue.length} of {audienceCandidates.length} selected)
                </label>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setExcludedIds({});
                      setQueueIndex(0);
                    }}
                    className="font-semibold text-[#0A0A0A] hover:underline"
                  >
                    Select All
                  </button>
                  <span className="text-[#D4D4D4]">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      const next: Record<string, boolean> = {};
                      for (const c of audienceCandidates) next[c.id] = true;
                      setExcludedIds(next);
                    }}
                    className="font-semibold text-[#737373] hover:text-[#0A0A0A]"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              <select
                value={audiencePreset}
                onChange={(e) => {
                  setAudiencePreset(e.target.value as AudiencePreset);
                  setExcludedIds({});
                  setQueueIndex(0);
                }}
                className="w-full sm:w-auto px-3.5 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
              >
                <option value="opted-in">All WhatsApp Opted-In Customers ({stats.optedIn})</option>
                <option value="recent-7d">Bought in the Last 7 Days (Thank-You List)</option>
                <option value="recent-30d">Bought in the Last 30 Days</option>
                <option value="repeat">Repeat Customers (2+ Purchases)</option>
                <option value="manzini">Manzini Customers ({stats.branches.manzini.withWhatsApp} WA)</option>
                <option value="mbabane">Mbabane Customers ({stats.branches.mbabane.withWhatsApp} WA)</option>
                <option value="mhlaleni">Mhlaleni Closed Branch ({stats.branches.mhlaleni.withWhatsApp} WA)</option>
              </select>

              {audienceCandidates.length === 0 ? (
                <p className="text-xs text-[#737373] py-4 border border-dashed border-[#D4D4D4] rounded-xl text-center">
                  No customers match this filter yet. Add customers above or tick "Save customer for
                  WhatsApp updates" when ringing up a sale.
                </p>
              ) : (
                <div className="max-h-44 overflow-y-auto border border-[#E5E5E5] rounded-xl divide-y divide-[#F0F0F0]">
                  {audienceCandidates.map((c) => {
                    const included = !excludedIds[c.id];
                    const sentNow = !!sentInSessionIds[c.id];
                    return (
                      <label
                        key={c.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-[#FAFAFB] cursor-pointer text-xs"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={included}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setExcludedIds((prev) => {
                                const next = { ...prev };
                                if (checked) delete next[c.id];
                                else next[c.id] = true;
                                return next;
                              });
                            }}
                            className="w-4 h-4 accent-[#0A0A0A] shrink-0"
                          />
                          <span className="font-semibold text-[#0A0A0A] truncate">
                            {c.fullName}
                          </span>
                          <span className="text-[#737373] tabular-nums shrink-0">
                            {formatWhatsAppDisplay(c.whatsappNumber)}
                          </span>
                        </span>
                        <span className="flex items-center gap-2 shrink-0 text-[11px] text-[#525252]">
                          <span>{formatCustomerBranchLabel(c.preferredBranch)}</span>
                          {sentNow && (
                            <span className="text-[#15803D] font-bold">Sent</span>
                          )}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Guided Personal WhatsApp Send Queue */}
          <div className="lg:col-span-5 bg-[#FAFAFB] border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                  Guided WhatsApp Queue
                </p>
                <span className="text-xs font-bold text-[#0A0A0A] tabular-nums">
                  {activeQueue.length > 0
                    ? `Customer ${safeQueueIdx + 1} of ${activeQueue.length}`
                    : '0 Selected'}
                </span>
              </div>

              {currentRecipient ? (
                <>
                  <div className="bg-white border border-[#E5E5E5] rounded-xl p-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-[#0A0A0A]">
                        {currentRecipient.fullName}
                      </p>
                      {sentInSessionIds[currentRecipient.id] && (
                        <span className="text-[11px] font-bold text-[#15803D] inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Sent
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#525252] tabular-nums">
                      {formatWhatsAppDisplay(currentRecipient.whatsappNumber)} ·{' '}
                      {formatCustomerBranchLabel(currentRecipient.preferredBranch)}
                    </p>
                    {currentRecipient.lastPurchasedPerfume && (
                      <p className="text-[11px] text-[#737373]">
                        Last bought: {currentRecipient.lastPurchasedPerfume}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#737373]">
                      Live Personal Message Preview
                    </p>
                    <div className="bg-[#DCFCE7] border border-[#BBF7D0] rounded-xl p-3.5 text-xs text-[#0A0A0A] whitespace-pre-wrap leading-relaxed">
                      {currentMessagePreview || 'Type a message on the left to preview.'}
                    </div>
                  </div>
                </>
              ) : (
                <div className="py-10 text-center text-xs text-[#737373]">
                  Select at least 1 customer on the left to start sending personalized WhatsApp
                  messages.
                </div>
              )}
            </div>

            {currentRecipient && (
              <div className="space-y-2.5 pt-2 border-t border-[#E5E5E5]">
                <button
                  type="button"
                  onClick={handleSendCurrentAndAdvance}
                  disabled={!currentMessagePreview.trim()}
                  className="w-full py-3 px-4 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  <span>Open WhatsApp & Next Customer</span>
                </button>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setQueueIndex(Math.max(0, safeQueueIdx - 1))}
                    disabled={safeQueueIdx === 0}
                    className="py-2 px-2 rounded-xl border border-[#D4D4D4] bg-white text-xs font-semibold text-[#0A0A0A] inline-flex items-center justify-center gap-1 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(currentMessagePreview).catch(() => {});
                      setCopiedCurrentMsg(true);
                      window.setTimeout(() => setCopiedCurrentMsg(false), 1800);
                    }}
                    className="py-2 px-2 rounded-xl border border-[#D4D4D4] bg-white text-xs font-semibold text-[#0A0A0A] inline-flex items-center justify-center gap-1"
                  >
                    {copiedCurrentMsg ? (
                      <Check className="w-3.5 h-3.5 text-[#15803D]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedCurrentMsg ? 'Copied' : 'Copy'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setQueueIndex(Math.min(activeQueue.length - 1, safeQueueIdx + 1))
                    }
                    disabled={safeQueueIdx >= activeQueue.length - 1}
                    className="py-2 px-2 rounded-xl border border-[#D4D4D4] bg-white text-xs font-semibold text-[#0A0A0A] inline-flex items-center justify-center gap-1 disabled:opacity-40"
                  >
                    <span>Skip</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-[#525252] tabular-nums">
                    Sent this session: <strong>{sentSessionCount}</strong> / {activeQueue.length}
                  </span>
                  <button
                    type="button"
                    onClick={handleSaveCampaignLog}
                    disabled={loggingCampaign}
                    className="px-3 py-1.5 rounded-lg bg-[#0A0A0A] hover:bg-[#262626] text-white text-[11px] font-bold disabled:opacity-50"
                  >
                    {loggingCampaign ? 'Saving...' : 'Save Campaign Log'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* CUSTOMER DIRECTORY */}
      <div className="bg-white border border-[#E5E5E5] rounded-2xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#E5E5E5] flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Users className="w-4 h-4 text-[#0A0A0A]" />
              <h3 className="text-sm font-bold uppercase tracking-wider text-[#0A0A0A]">
                Customer Directory ({filteredCustomers.length})
              </h3>
              {matchedCustomerCount > 0 && (
                <span className="text-[11px] font-medium text-[#525252] tabular-nums">
                  · {matchedCustomerCount.toLocaleString()} matched to sales
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {pendingSyncCount > 0 && (
                <button
                  type="button"
                  disabled={syncingFromSales}
                  onClick={handleSyncCustomersFromSales}
                  className="px-3 py-1.5 rounded-xl bg-[#0A0A0A] hover:bg-[#262626] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors tabular-nums"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-[#FACC15] ${syncingFromSales ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {syncingFromSales && syncProgress
                      ? `Saving ${syncProgress.written}/${syncProgress.total}...`
                      : syncingFromSales
                        ? 'Saving...'
                        : `Save Matched Perfumes (${pendingSyncCount})`}
                  </span>
                </button>
              )}
              {hasActiveDirectoryControls && (
                <button
                  type="button"
                  onClick={resetDirectoryControls}
                  className="text-xs font-semibold text-[#525252] hover:text-[#0A0A0A] underline underline-offset-2"
                >
                  Reset filters
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
              <Search className="w-4 h-4 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={directorySearch}
                onChange={(e) => {
                  setDirectorySearch(e.target.value);
                  setDirectoryPage(1);
                }}
                placeholder="Search name, phone, perfume, location, Inuka ID..."
                className="w-full pl-9 pr-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              />
            </div>

            <select
              value={directoryBranch}
              onChange={(e) => {
                setDirectoryBranch(e.target.value as 'all' | CustomerBranchId);
                setDirectoryPage(1);
              }}
              aria-label="Filter directory by branch"
              className="px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            >
              <option value="all">All Branches ({stats.total})</option>
              <option value="manzini">Manzini ({stats.branches.manzini.total})</option>
              <option value="mbabane">Mbabane ({stats.branches.mbabane.total})</option>
              <option value="mhlaleni">
                Mhlaleni Closed ({stats.branches.mhlaleni.total})
              </option>
            </select>

            <select
              value={directoryWhatsAppFilter}
              onChange={(e) => {
                setDirectoryWhatsAppFilter(e.target.value as 'all' | 'has-wa' | 'no-wa');
                setDirectoryPage(1);
              }}
              aria-label="Filter directory by WhatsApp availability"
              className="px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            >
              <option value="all">All WhatsApp Status</option>
              <option value="has-wa">Has WhatsApp ({stats.withWhatsApp})</option>
              <option value="no-wa">No WhatsApp ({stats.withoutWhatsApp})</option>
            </select>

            <select
              value={directoryFrequencyFilter}
              onChange={(e) => {
                setDirectoryFrequencyFilter(e.target.value as DirectoryFrequencyFilter);
                setDirectoryPage(1);
              }}
              aria-label="Filter directory by purchase frequency"
              className="px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            >
              <option value="all">All Buyers ({stats.total})</option>
              <option value="repeat">Repeat Buyers 2+ ({stats.repeatBuyers})</option>
              <option value="one-time">One-Time Buyers ({stats.oneTimeBuyers})</option>
              <option value="none">No Orders Yet ({stats.noPurchases})</option>
            </select>

            <select
              value={directorySort}
              onChange={(e) => {
                setDirectorySort(e.target.value as DirectorySortOption);
                setDirectoryPage(1);
              }}
              aria-label="Sort customers by spend or purchase frequency"
              className="px-3 py-2 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-xs font-semibold text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            >
              <option value="recent">Sort: Most Recent</option>
              <option value="spent-desc">Spent: Highest to Lowest</option>
              <option value="spent-asc">Spent: Lowest to Highest</option>
              <option value="orders-desc">Most Frequent Buyers</option>
              <option value="orders-asc">Least Frequent Buyers</option>
              <option value="name-asc">Name: A to Z</option>
            </select>
          </div>
        </div>

        {operationsLoading ? (
          <p className="p-6 text-xs text-[#737373]">Loading saved customers...</p>
        ) : filteredCustomers.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <UserCheck className="w-7 h-7 mx-auto text-[#737373]" />
            <p className="text-sm font-bold text-[#0A0A0A]">No Customers Found</p>
            <p className="text-xs text-[#525252] max-w-md mx-auto">
              Try clearing your filters, import contacts from Arabian Perfume Hut, or add a customer
              above.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E5E5E5] bg-[#FAFAFB] text-[10px] font-bold uppercase tracking-wider text-[#737373]">
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-3">WhatsApp Status</th>
                    <th className="py-3 px-3">Branch · Location</th>
                    <th className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleColumnSort('orders')}
                        className={`inline-flex items-center justify-end gap-1 uppercase tracking-wider transition-colors ${
                          directorySort === 'orders-desc' || directorySort === 'orders-asc'
                            ? 'text-[#0A0A0A]'
                            : 'text-[#737373] hover:text-[#0A0A0A]'
                        }`}
                      >
                        <span>Orders</span>
                        {directorySort === 'orders-desc' ? (
                          <ArrowDown className="w-3 h-3" />
                        ) : directorySort === 'orders-asc' ? (
                          <ArrowUp className="w-3 h-3" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-60" />
                        )}
                      </button>
                    </th>
                    <th className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleColumnSort('spent')}
                        className={`inline-flex items-center justify-end gap-1 uppercase tracking-wider transition-colors ${
                          directorySort === 'spent-desc' || directorySort === 'spent-asc'
                            ? 'text-[#0A0A0A]'
                            : 'text-[#737373] hover:text-[#0A0A0A]'
                        }`}
                      >
                        <span>Total Spent</span>
                        {directorySort === 'spent-desc' ? (
                          <ArrowDown className="w-3 h-3" />
                        ) : directorySort === 'spent-asc' ? (
                          <ArrowUp className="w-3 h-3" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-60" />
                        )}
                      </button>
                    </th>
                    <th className="py-3 px-3">Last Perfume</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E5E5]">
                  {paginatedCustomers.map((c) => {
                    const hasWA = hasWhatsAppNumber(c.whatsappNumber);
                    return (
                      <tr key={c.id} className="hover:bg-[#FAFAFB]">
                        <td className="py-3 px-4">
                          <p className="font-bold text-[#0A0A0A]">{c.fullName}</p>
                          {(c.gender || c.inukaId) && (
                            <p className="text-[11px] text-[#525252]">
                              {[c.gender, c.inukaId ? `Inuka: ${c.inukaId}` : '']
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                          {c.notes && <p className="text-[11px] text-[#737373]">{c.notes}</p>}
                        </td>
                        <td className="py-3 px-3">
                          {hasWA ? (
                            <div>
                              <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-[#15803D]">
                                Has WhatsApp
                              </span>
                              <span className="block tabular-nums font-medium text-[#0A0A0A]">
                                {formatWhatsAppDisplay(c.whatsappNumber)}
                              </span>
                            </div>
                          ) : (
                            <div>
                              <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-[#B45309]">
                                No WhatsApp
                              </span>
                              <span className="block text-[11px] text-[#737373] tabular-nums">
                                {c.whatsappNumber
                                  ? `${formatWhatsAppDisplay(c.whatsappNumber)} · ${getWhatsAppUnavailableReason(c.whatsappNumber)}`
                                  : getWhatsAppUnavailableReason(c.whatsappNumber)}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-[#525252]">
                          <div>
                            <span
                              className={
                                c.preferredBranch === 'mhlaleni'
                                  ? 'text-[#B45309] font-semibold'
                                  : 'text-[#0A0A0A] font-medium'
                              }
                            >
                              {formatCustomerBranchLabel(c.preferredBranch)}
                            </span>{' '}
                            ·{' '}
                            <span
                              className={
                                hasWA && c.whatsappOptIn
                                  ? 'text-[#15803D] font-semibold'
                                  : 'text-[#737373]'
                              }
                            >
                              {hasWA ? (c.whatsappOptIn ? 'Opted In' : 'Paused') : 'No WA'}
                            </span>
                          </div>
                          {c.location && (
                            <span className="block text-[11px] text-[#737373]">{c.location}</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">{c.totalPurchases}</td>
                        <td className="py-3 px-3 text-right font-semibold tabular-nums">
                          {formatPrice(c.totalSpent)}
                        </td>
                        <td className="py-3 px-3 text-[#525252] max-w-[260px]">
                          {(() => {
                            const matchedSale = matchedSalesByCustomerId.get(c.id);
                            const lastDateMs = matchedSale?.lastPurchaseAtMs || c.lastPurchaseAtMs;
                            return (
                              <>
                                <span
                                  className={
                                    c.lastPurchasedPerfume
                                      ? 'font-medium text-[#0A0A0A] block leading-snug'
                                      : 'text-[#A3A3A3]'
                                  }
                                >
                                  {c.lastPurchasedPerfume || '—'}
                                </span>
                                {c.lastPurchasedPerfume && lastDateMs > 0 && (
                                  <span className="block text-[10px] text-[#737373] tabular-nums mt-0.5">
                                    Bought{' '}
                                    {new Date(lastDateMs).toLocaleDateString('en-ZA', {
                                      day: '2-digit',
                                      month: 'short',
                                      year: 'numeric',
                                    })}
                                  </span>
                                )}
                                {c.lastMessagedAtMs > 0 && (
                                  <span className="block text-[10px] text-[#737373]">
                                    Messaged {new Date(c.lastMessagedAtMs).toLocaleDateString()}
                                  </span>
                                )}
                              </>
                            );
                          })()}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setStatementCustomer(c)}
                              title={`View and download PDF statement for ${c.fullName}`}
                              className="px-2.5 py-1.5 rounded-lg bg-[#0A0A0A] hover:bg-[#262626] text-white font-bold inline-flex items-center gap-1 transition-colors"
                            >
                              <FileText className="w-3.5 h-3.5 text-[#FACC15]" />
                              <span>PDF</span>
                            </button>
                            <button
                              type="button"
                              disabled={!hasWA}
                              onClick={() => handleQuickThankYou(c)}
                              title={hasWA ? 'Send Thank-You WhatsApp' : 'No WhatsApp number'}
                              className="px-2.5 py-1.5 rounded-lg bg-[#DCFCE7] hover:bg-[#BBF7D0] disabled:opacity-40 text-[#166534] font-bold inline-flex items-center gap-1"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>Thank You</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditCustomer(c)}
                              aria-label={`Edit ${c.fullName}`}
                              className="p-1.5 rounded-lg border border-[#D4D4D4] text-[#525252] hover:text-[#0A0A0A]"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {confirmDeleteId === c.id ? (
                              <button
                                type="button"
                                disabled={deletingId === c.id}
                                onClick={() => handleDeleteCustomer(c.id)}
                                className="px-2 py-1 rounded-lg bg-[#DC2626] text-white font-bold"
                              >
                                {deletingId === c.id ? '...' : 'Confirm'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(c.id)}
                                aria-label={`Delete ${c.fullName}`}
                                className="p-1.5 rounded-lg border border-[#D4D4D4] text-[#737373] hover:text-[#DC2626]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalDirectoryPages > 1 && (
              <div className="px-4 py-3 border-t border-[#E5E5E5] bg-[#FAFAFB] flex items-center justify-between gap-3 text-xs">
                <span className="text-[#525252] tabular-nums">
                  Showing {(safeDirectoryPage - 1) * DIRECTORY_PAGE_SIZE + 1}–
                  {Math.min(safeDirectoryPage * DIRECTORY_PAGE_SIZE, filteredCustomers.length)} of{' '}
                  {filteredCustomers.length} customers
                </span>
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeDirectoryPage <= 1}
                    onClick={() => setDirectoryPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-lg border border-[#D4D4D4] bg-white hover:border-[#0A0A0A] disabled:opacity-40 font-semibold inline-flex items-center gap-1"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>
                  <span className="px-2 font-bold text-[#0A0A0A] tabular-nums">
                    {safeDirectoryPage} / {totalDirectoryPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeDirectoryPage >= totalDirectoryPages}
                    onClick={() =>
                      setDirectoryPage((p) => Math.min(totalDirectoryPages, p + 1))
                    }
                    className="px-3 py-1.5 rounded-lg border border-[#D4D4D4] bg-white hover:border-[#0A0A0A] disabled:opacity-40 font-semibold inline-flex items-center gap-1"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* RECENT WHATSAPP CAMPAIGNS LOG */}
      {whatsappCampaigns.length > 0 && (
        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#0A0A0A]" />
            <h3 className="text-sm font-bold uppercase tracking-wider text-[#0A0A0A]">
              Recent WhatsApp Campaigns Sent
            </h3>
          </div>
          <div className="divide-y divide-[#E5E5E5]">
            {whatsappCampaigns.slice(0, 8).map((log) => (
              <div
                key={log.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <p className="font-bold text-[#0A0A0A]">{log.title}</p>
                  <p className="text-[#525252] line-clamp-1">{log.messageTemplate}</p>
                </div>
                <div className="text-right shrink-0 text-[11px] text-[#737373] tabular-nums">
                  <p className="font-semibold text-[#0A0A0A]">
                    {log.sentCount} of {log.recipientCount} sent
                  </p>
                  <p>{new Date(log.createdAtMs).toLocaleDateString()}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      <Suspense fallback={null}>
        {importModalOpen && (
          <ArabianCustomersImportModal
            open={importModalOpen}
            existingCount={shopCustomers.length}
            onClose={() => setImportModalOpen(false)}
            onImport={importShopCustomers}
            onNotify={onNotify}
          />
        )}
        {statementCustomer && (
          <CustomerStatementModal
            customer={statementCustomer}
            posSales={posSales}
            onClose={() => setStatementCustomer(null)}
            onNotify={onNotify}
          />
        )}
      </Suspense>
    </div>
  );
};
