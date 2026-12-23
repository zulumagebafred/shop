import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  Calculator,
  FileText,
  Flame,
  Gift,
  History,
  Landmark,
  Layers,
  MessageCircle,
  Package,
  Receipt,
  Share2,
  ShieldCheck,
  Tag,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { AdminTab } from '../types/fragrance';
import { formatPrice } from '../config/siteConfig';

interface AdminOwnerHomeProps {
  username: string;
  canAccessTab: (tab: AdminTab) => boolean;
  onSelectTab: (tab: AdminTab, options?: { lowStockOnly?: boolean }) => void;
  simpleNavMode: boolean;
  onToggleSimpleNavMode: () => void;
}

interface QuickTaskCard {
  tab: AdminTab;
  title: string;
  description: string;
  metricLabel: string;
  icon: typeof Receipt;
  accent?: 'primary' | 'warning';
}

export const AdminOwnerHome: React.FC<AdminOwnerHomeProps> = ({
  username,
  canAccessTab,
  onSelectTab,
  simpleNavMode,
  onToggleSimpleNavMode,
}) => {
  const {
    livePerfumes,
    campaign,
    coupons,
    referrals,
    partnerApplications,
    referralSales,
    shopCustomers,
    posSales,
    businessExpenses,
    bankAccounts,
    bankTransactions,
  } = useStore();

  const stats = useMemo(() => {
    const now = new Date();
    const currentYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    let manziniUnits = 0;
    let mbabaneUnits = 0;
    let lowStockCount = 0;
    let specialCount = 0;

    for (const p of livePerfumes) {
      manziniUnits += Math.max(0, Math.floor(p.branchStock?.manzini ?? 0));
      mbabaneUnits += Math.max(0, Math.floor(p.branchStock?.mbabane ?? 0));
      if (p.availability === 'Low Stock' || p.availability === 'Out of Stock') {
        lowStockCount += 1;
      }
      if (p.onSpecial) specialCount += 1;
    }

    let monthOrdersCount = 0;
    let monthSalesTotal = 0;
    for (const sale of posSales) {
      if (sale.status === 'cancelled') continue;
      const d = new Date(sale.createdAtMs || 0);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (ym === currentYm) {
        monthOrdersCount += 1;
        monthSalesTotal += sale.totalAmount || 0;
      }
    }

    let monthExpensesCount = 0;
    let monthExpensesTotal = 0;
    for (const exp of businessExpenses) {
      const ym =
        exp.expenseDate && /^\d{4}-\d{2}/.test(exp.expenseDate)
          ? exp.expenseDate.slice(0, 7)
          : (() => {
              const d = new Date(exp.createdAtMs || 0);
              return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            })();
      if (ym === currentYm) {
        monthExpensesCount += 1;
        monthExpensesTotal += exp.amount || 0;
      }
    }

    let bankBalanceTotal = 0;
    for (const acc of bankAccounts) {
      if (!acc.active) continue;
      let bal = acc.openingBalance;
      for (const tx of bankTransactions) {
        if (tx.accountId !== acc.id) continue;
        if (tx.type === 'withdrawal') bal -= tx.amount;
        else bal += tx.amount;
      }
      bankBalanceTotal += bal;
    }

    const referralsOwed = referralSales
      .filter((rs) => rs.commissionStatus === 'pending' || rs.commissionStatus === 'confirmed')
      .reduce((sum, rs) => sum + (rs.commissionAmount || 0), 0);
    const referralsPendingCount = partnerApplications.filter((a) => a.status === 'pending').length;

    return {
      livePerfumesCount: livePerfumes.length,
      lowStockCount,
      manziniUnits,
      mbabaneUnits,
      specialCount,
      campaignEnabled: campaign.enabled,
      customersCount: shopCustomers.length,
      activeCouponsCount: coupons.filter((c) => c.active).length,
      activeReferralsCount: referrals.filter((r) => r.active).length,
      referralsOwed,
      referralsPendingCount,
      monthExpensesTotal,
      monthExpensesCount,
      monthSalesTotal,
      monthOrdersCount,
      bankBalanceTotal,
    };
  }, [
    livePerfumes,
    posSales,
    businessExpenses,
    bankAccounts,
    bankTransactions,
    referralSales,
    partnerApplications,
    campaign.enabled,
    shopCustomers.length,
    coupons,
    referrals,
  ]);

  const allDailyTasks: QuickTaskCard[] = [
    {
      tab: 'pos',
      title: 'Sell a Perfume (POS)',
      description: 'Ring up a walk-in or WhatsApp sale and check shop bottles.',
      metricLabel: `${stats.manziniUnits + stats.mbabaneUnits} bottles in shops · ${stats.monthOrdersCount} sales this month`,
      icon: Receipt,
      accent: 'primary',
    },
    {
      tab: 'expenses',
      title: 'Record an Expense',
      description: 'Log rent, fuel, bills or upload a proof of payment slip.',
      metricLabel: `${formatPrice(stats.monthExpensesTotal)} spent this month (${stats.monthExpensesCount})`,
      icon: Wallet,
    },
    {
      tab: 'customers',
      title: 'Customers & WhatsApp',
      description: 'Find customer records, print statements and send WhatsApp messages.',
      metricLabel: `${stats.customersCount} saved customers`,
      icon: MessageCircle,
    },
    {
      tab: 'perfumes',
      title: 'Perfumes & Prices',
      description: 'Add a new perfume, change a price or update shop stock.',
      metricLabel:
        stats.lowStockCount > 0
          ? `${stats.lowStockCount} need restocking · ${stats.livePerfumesCount} perfumes`
          : `${stats.livePerfumesCount} live perfumes`,
      icon: Package,
      accent: stats.lowStockCount > 0 ? 'warning' : undefined,
    },
    {
      tab: 'specials',
      title: 'Specials & Sales',
      description: 'Put perfumes on special, set discount % and control the sale timer.',
      metricLabel: `${stats.specialCount} on special · ${stats.campaignEnabled ? 'Sale live' : 'Paused'}`,
      icon: Flame,
    },
    {
      tab: 'banking',
      title: 'Money & Banking',
      description: 'Log cash safe, MoMo vault or bank deposits and withdrawals.',
      metricLabel: `${formatPrice(stats.bankBalanceTotal)} across accounts`,
      icon: Landmark,
    },
    {
      tab: 'stock-purchases',
      title: 'Restocks & Deliveries',
      description: 'Log supplier stock deliveries or move bottles between Manzini & Mbabane.',
      metricLabel: `Mz ${stats.manziniUnits} · Mb ${stats.mbabaneUnits} bottles`,
      icon: Truck,
    },
    {
      tab: canAccessTab('payroll') ? 'payroll' : 'my-payslips',
      title: canAccessTab('payroll') ? 'Staff & Salaries' : 'My Payslips',
      description: canAccessTab('payroll')
        ? 'Run monthly staff salaries and print or download payslips.'
        : 'View and download your personal payslips.',
      metricLabel: canAccessTab('payroll') ? 'Monthly pay & slips' : 'Personal slips',
      icon: canAccessTab('payroll') ? Users : FileText,
    },
  ];
  const dailyTasks = allDailyTasks.filter((item) => canAccessTab(item.tab));

  const allExtraTools: Array<{
    tab: AdminTab;
    label: string;
    note?: string;
    icon: typeof Tag;
  }> = [
    {
      tab: 'coupons',
      label: 'Discount Codes',
      note: `${stats.activeCouponsCount} active`,
      icon: Tag,
    },
    { tab: 'hampers', label: 'Gift Hampers', icon: Gift },
    { tab: 'combos', label: 'Combo Bundles', icon: Layers },
    {
      tab: 'referrals',
      label: 'Influencers',
      note:
        stats.referralsOwed > 0
          ? `${formatPrice(stats.referralsOwed)} owed`
          : stats.referralsPendingCount > 0
            ? `${stats.referralsPendingCount} pending`
            : `${stats.activeReferralsCount} active`,
      icon: Share2,
    },
    { tab: 'assets', label: 'Shop Equipment', icon: Briefcase },
    { tab: 'tax-compliance', label: 'Tax & Checks', icon: Calculator },
    { tab: 'access', label: 'Staff Permissions', icon: ShieldCheck },
    { tab: 'audit', label: 'Activity History', icon: History },
  ];
  const extraTools = allExtraTools.filter((tool) => canAccessTab(tool.tab));

  return (
    <section
      aria-label="Quick everyday tasks"
      className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F0F0F0] pb-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#737373]">
            Quick Start · @{username}
          </p>
          <h2 className="text-lg sm:text-xl font-bold text-[#0A0A0A] tracking-tight mt-0.5">
            What would you like to do today?
          </h2>
          <p className="text-xs text-[#525252] mt-0.5">
            Tap any task card below to open it right away.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {stats.lowStockCount > 0 && canAccessTab('perfumes') && (
            <button
              type="button"
              onClick={() => onSelectTab('perfumes', { lowStockOnly: true })}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] hover:border-[#DC2626] text-xs font-semibold text-[#B91C1C] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span className="tabular-nums">
                {stats.lowStockCount} Low Stock Alert{stats.lowStockCount === 1 ? '' : 's'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleSimpleNavMode}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D4D4D4] bg-[#FAFAFB] hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A] transition-colors whitespace-nowrap"
          >
            {simpleNavMode ? 'Menu: Simple View' : 'Menu: All Tools'}
          </button>
        </div>
      </div>

      {/* Main Big Everyday Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {dailyTasks.map((task) => {
          const Icon = task.icon;
          const isPrimary = task.accent === 'primary';
          const isWarning = task.accent === 'warning';
          return (
            <button
              key={task.tab}
              type="button"
              onClick={() =>
                onSelectTab(task.tab, isWarning ? { lowStockOnly: true } : undefined)
              }
              className={`group text-left rounded-xl border p-4 transition-colors flex flex-col justify-between gap-3 min-h-[124px] ${
                isPrimary
                  ? 'bg-[#0A0A0A] text-white border-[#0A0A0A] hover:bg-[#171717]'
                  : isWarning
                    ? 'bg-[#FFFBEB] text-[#0A0A0A] border-[#FDE68A] hover:border-[#D97706]'
                    : 'bg-[#FAFAFB] text-[#0A0A0A] border-[#E5E5E5] hover:border-[#0A0A0A] hover:bg-white'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    isPrimary
                      ? 'bg-[#FACC15] text-[#0A0A0A]'
                      : isWarning
                        ? 'bg-[#FEF3C7] text-[#B45309]'
                        : 'bg-white border border-[#E5E5E5] text-[#0A0A0A]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <ArrowRight
                  className={`w-4 h-4 shrink-0 transition-transform group-hover:translate-x-0.5 ${
                    isPrimary ? 'text-[#FACC15]' : 'text-[#737373] group-hover:text-[#0A0A0A]'
                  }`}
                />
              </div>

              <div className="space-y-1">
                <h3
                  className={`text-sm font-bold leading-snug ${
                    isPrimary ? 'text-white' : 'text-[#0A0A0A]'
                  }`}
                >
                  {task.title}
                </h3>
                <p
                  className={`text-xs leading-relaxed ${
                    isPrimary ? 'text-white/75' : 'text-[#525252]'
                  }`}
                >
                  {task.description}
                </p>
              </div>

              <p
                className={`text-[11px] font-semibold tabular-nums pt-1 border-t ${
                  isPrimary
                    ? 'text-[#FACC15] border-white/15'
                    : isWarning
                      ? 'text-[#B45309] border-[#FDE68A]'
                      : 'text-[#525252] border-[#ECECEC]'
                }`}
              >
                {task.metricLabel}
              </p>
            </button>
          );
        })}
      </div>

      {/* Quiet Secondary Row for Occasional Office / Promo Tools */}
      {extraTools.length > 0 && (
        <div className="pt-2 border-t border-[#F0F0F0] space-y-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#737373]">
            More Promo &amp; Office Tools
          </p>
          <div className="flex flex-wrap gap-2">
            {extraTools.map((tool) => {
              const Icon = tool.icon;
              return (
                <button
                  key={tool.tab}
                  type="button"
                  onClick={() => onSelectTab(tool.tab)}
                  className="min-h-[40px] px-3 py-2 rounded-xl border border-[#E5E5E5] bg-white hover:border-[#0A0A0A] text-xs font-medium text-[#0A0A0A] inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Icon className="w-3.5 h-3.5 text-[#525252] shrink-0" />
                  <span>{tool.label}</span>
                  {tool.note && (
                    <span className="text-[11px] font-semibold text-[#737373] tabular-nums">
                      · {tool.note}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
