import { AdminRole, AdminTab, StaffAccessRecord } from '../types/fragrance';

export const ALL_ADMIN_TABS: readonly AdminTab[] = [
  'reports',
  'pos',
  'customers',
  'perfumes',
  'stock-purchases',
  'banking',
  'expenses',
  'assets',
  'payroll',
  'my-payslips',
  'tax-compliance',
  'specials',
  'combos',
  'hampers',
  'coupons',
  'referrals',
  'audit',
  'access',
] as const;

export const GRANTABLE_ADMIN_TABS: readonly AdminTab[] = ALL_ADMIN_TABS.filter(
  (tab) => tab !== 'access'
);

export interface AdminTabPermissionMeta {
  id: AdminTab;
  label: string;
  shortDescription: string;
  group: 'Overview' | 'Sales & Stock' | 'Finance & Team' | 'Storefront & Marketing' | 'System';
  sensitive?: boolean;
  ownerOnly?: boolean;
}

export const ADMIN_TAB_PERMISSIONS: readonly AdminTabPermissionMeta[] = [
  {
    id: 'reports',
    label: 'Dashboard Reports',
    shortDescription: 'Quarterly revenue, profit margins, Inuka income, and branch totals.',
    group: 'Overview',
    sensitive: true,
  },
  {
    id: 'pos',
    label: 'POS & Store Stock',
    shortDescription: 'Ring up in-store/online sales and update Manzini & Mbabane bottle counts.',
    group: 'Sales & Stock',
  },
  {
    id: 'customers',
    label: 'Customers & WhatsApp',
    shortDescription: 'Manage shopper contacts and send post-purchase Thank-You or promo messages.',
    group: 'Sales & Stock',
  },
  {
    id: 'perfumes',
    label: 'Perfumes & Pricing',
    shortDescription: 'Add or edit fragrances, bottle sizes, retail prices, and availability.',
    group: 'Sales & Stock',
  },
  {
    id: 'stock-purchases',
    label: 'Restocks & Bottles',
    shortDescription: 'Log supplier restock invoices, empty vials, and inter-branch transfers.',
    group: 'Sales & Stock',
    sensitive: true,
  },
  {
    id: 'banking',
    label: 'Banking & Savings',
    shortDescription: 'View and record cash safe, MoMo vault, and bank account balances.',
    group: 'Finance & Team',
    sensitive: true,
  },
  {
    id: 'expenses',
    label: 'Business Expenses',
    shortDescription: 'Record rent, fuel, bills, and confirm year-end expense closures.',
    group: 'Finance & Team',
    sensitive: true,
  },
  {
    id: 'assets',
    label: 'Company Assets',
    shortDescription: 'Manage store equipment, displays, POS hardware, and vehicles.',
    group: 'Finance & Team',
    sensitive: true,
  },
  {
    id: 'payroll',
    label: 'Payroll & Staff',
    shortDescription: 'View staff salaries, run PAYE/ENPF payroll, and upload payment proofs.',
    group: 'Finance & Team',
    sensitive: true,
  },
  {
    id: 'my-payslips',
    label: 'My Payslips (Read-Only)',
    shortDescription: 'View and download only their own payslips and POP — cannot run payroll or view other staff.',
    group: 'Finance & Team',
  },
  {
    id: 'tax-compliance',
    label: 'Tax Return & Checks',
    shortDescription: 'ERS tax return figures, VAT estimates, and anomaly watchdog checks.',
    group: 'Finance & Team',
    sensitive: true,
  },
  {
    id: 'specials',
    label: 'Specials & Timer',
    shortDescription: 'Toggle promotional campaigns, countdown timers, and Weekly 5ml deals.',
    group: 'Storefront & Marketing',
  },
  {
    id: 'combos',
    label: 'Combos & Layering',
    shortDescription: 'Create and edit fragrance bundles and scent layering ideas.',
    group: 'Storefront & Marketing',
  },
  {
    id: 'hampers',
    label: 'Gift Hampers',
    shortDescription: 'Manage curated gift boxes and hamper pricing.',
    group: 'Storefront & Marketing',
  },
  {
    id: 'coupons',
    label: 'Coupon Codes',
    shortDescription: 'Create, enable, or disable checkout promo discount codes.',
    group: 'Storefront & Marketing',
  },
  {
    id: 'referrals',
    label: 'Influencer Referrals',
    shortDescription: 'Manage creator referral codes, commissions owed, and applications.',
    group: 'Storefront & Marketing',
    sensitive: true,
  },
  {
    id: 'audit',
    label: 'Audit Trail',
    shortDescription: 'Full timestamped log of every admin change across the store.',
    group: 'System',
    sensitive: true,
  },
  {
    id: 'access',
    label: 'Roles & Access',
    shortDescription: 'Assign Owner, Manager, or Teller roles and hide/show admin sections.',
    group: 'System',
    sensitive: true,
    ownerOnly: true,
  },
];

export const ADMIN_PERMISSION_GROUP_ORDER = [
  'Overview',
  'Sales & Stock',
  'Finance & Team',
  'Storefront & Marketing',
  'System',
] as const;

export interface AdminRolePreset {
  role: AdminRole;
  label: string;
  badgeLabel: string;
  description: string;
  defaultTabs: AdminTab[];
}

export const ADMIN_ROLE_PRESETS: Record<AdminRole, AdminRolePreset> = {
  owner: {
    role: 'owner',
    label: 'Store Owner',
    badgeLabel: 'Owner',
    description:
      'Full access to every workspace section including banking, payroll, tax returns, audit trail, and staff permissions.',
    defaultTabs: [...ALL_ADMIN_TABS],
  },
  manager: {
    role: 'manager',
    label: 'Store Manager',
    badgeLabel: 'Manager',
    description:
      'Daily store operations, stock, catalogue, promotions, and reports. Banking, expenses, payroll, tax, and access settings stay hidden unless enabled.',
    defaultTabs: [
      'reports',
      'pos',
      'customers',
      'perfumes',
      'stock-purchases',
      'my-payslips',
      'specials',
      'combos',
      'hampers',
      'coupons',
      'referrals',
    ],
  },
  teller: {
    role: 'teller',
    label: 'Sales Teller',
    badgeLabel: 'Teller',
    description:
      'Front-counter POS register, live branch stock lookup, customer WhatsApp list, and their own read-only payslips. Running payroll, finance, reports, and settings stay hidden.',
    defaultTabs: ['pos', 'customers', 'my-payslips'],
  },
};

export interface QuickPermissionTemplate {
  id: string;
  label: string;
  role: AdminRole;
  tabs: AdminTab[];
}

export const QUICK_PERMISSION_TEMPLATES: readonly QuickPermissionTemplate[] = [
  {
    id: 'teller-basic',
    label: 'Counter Teller (POS + Customers + My Payslips)',
    role: 'teller',
    tabs: ['pos', 'customers', 'my-payslips'],
  },
  {
    id: 'teller-pos-only',
    label: 'Counter Teller (POS + Customers Only)',
    role: 'teller',
    tabs: ['pos', 'customers'],
  },
  {
    id: 'teller-catalogue',
    label: 'Senior Teller (+ Perfumes + My Payslips)',
    role: 'teller',
    tabs: ['pos', 'customers', 'perfumes', 'my-payslips'],
  },
  {
    id: 'stock-clerk',
    label: 'Stock Clerk (POS + Perfumes + Restocks)',
    role: 'teller',
    tabs: ['pos', 'perfumes', 'stock-purchases', 'my-payslips'],
  },
  {
    id: 'store-manager',
    label: 'Store Manager (Ops & Marketing)',
    role: 'manager',
    tabs: [...ADMIN_ROLE_PRESETS.manager.defaultTabs],
  },
  {
    id: 'full-owner',
    label: 'Full Owner (All Features)',
    role: 'owner',
    tabs: [...ALL_ADMIN_TABS],
  },
];

/**
 * Deterministic, Firestore-rule-compatible document ID derived from an email address.
 * MUST stay 100% in sync with `emailToStaffAccessId` in `firestore.rules`.
 */
export function emailToStaffAccessId(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/_/g, '__u__')
    .replace(/@/g, '__at__')
    .replace(/\./g, '__dot__')
    .replace(/\+/g, '__plus__')
    .replace(/-/g, '__h__')
    .replace(/[^a-z0-9_]/g, '_')
    .slice(0, 128);
}

export function sanitizeAllowedTabs(
  role: AdminRole,
  rawTabs: readonly string[] | undefined
): AdminTab[] {
  if (role === 'owner') {
    return [...ALL_ADMIN_TABS];
  }
  const grantableSet = new Set<string>(GRANTABLE_ADMIN_TABS);
  const unique: AdminTab[] = [];
  for (const tab of rawTabs ?? []) {
    if (grantableSet.has(tab) && !unique.includes(tab as AdminTab)) {
      unique.push(tab as AdminTab);
    }
  }
  return unique.length > 0 ? unique : [...ADMIN_ROLE_PRESETS[role].defaultTabs];
}

export function getRoleLabel(role: AdminRole | null | undefined): string {
  if (!role) return 'Staff';
  return ADMIN_ROLE_PRESETS[role]?.label ?? 'Staff';
}

export function getDefaultLandingTab(allowedTabs: readonly AdminTab[]): AdminTab {
  if (allowedTabs.includes('reports')) return 'reports';
  if (allowedTabs.includes('pos')) return 'pos';
  return allowedTabs[0] ?? 'pos';
}

export function getEffectiveTabsForStaffRecord(
  record: Pick<StaffAccessRecord, 'role' | 'allowedTabs' | 'active'>
): AdminTab[] {
  if (!record.active) return [];
  if (record.role === 'owner') return [...ALL_ADMIN_TABS];
  return sanitizeAllowedTabs(record.role, record.allowedTabs);
}
