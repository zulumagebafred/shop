import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { getConfiguredPortalSlug } from '../config/siteConfig';
import { isPrimaryOwnerEmail } from '../lib/firebase';
import { AdminRole, AdminTab, FinanceScope, StaffAccessRecord } from '../types/fragrance';
import {
  ADMIN_PERMISSION_GROUP_ORDER,
  ADMIN_ROLE_PRESETS,
  ADMIN_TAB_PERMISSIONS,
  ALL_ADMIN_TABS,
  GRANTABLE_ADMIN_TABS,
  QUICK_PERMISSION_TEMPLATES,
  emailToStaffAccessId,
  sanitizeAllowedTabs,
} from '../utils/adminPermissions';

export interface RolePreviewConfig {
  label: string;
  role: AdminRole;
  allowedTabs: AdminTab[];
  branchScope?: FinanceScope;
}

interface AdminAccessPanelProps {
  onNotify: (title: string, subtitle: string) => void;
  activePreview: RolePreviewConfig | null;
  onStartPreview: (preview: RolePreviewConfig) => void;
  onStopPreview: () => void;
}

const BRANCH_LABELS: Record<FinanceScope, string> = {
  shared: 'All Branches',
  manzini: 'Manzini Only',
  mbabane: 'Mbabane Only',
};

const ROLE_BADGE_STYLES: Record<AdminRole, string> = {
  owner: 'bg-[#0A0A0A] text-[#FACC15] border-[#0A0A0A]',
  manager: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
  teller: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
};

const TAB_LABEL_MAP: Record<AdminTab, string> = ADMIN_TAB_PERMISSIONS.reduce(
  (acc, item) => {
    acc[item.id] = item.label;
    return acc;
  },
  {} as Record<AdminTab, string>
);

interface ProvisionedLoginSummary {
  displayName: string;
  email: string;
  roleLabel: string;
  status: 'created' | 'linked' | 'already-exists';
  autoVerified: boolean;
  temporaryPassword?: string;
}

function generateTemporaryPassword(length = 10): string {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += charset[bytes[i] % charset.length];
  }
  return out;
}

export const AdminAccessPanel: React.FC<AdminAccessPanelProps> = ({
  onNotify,
  activePreview,
  onStartPreview,
  onStopPreview,
}) => {
  const {
    user,
    employees,
    staffAccessList,
    staffAccessListLoading,
    saveStaffAccess,
    toggleStaffAccessActive,
    deleteStaffAccess,
    sendOwnerPasswordReset,
  } = useStore();

  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | AdminRole>('all');
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<StaffAccessRecord | null>(null);
  const [emailInput, setEmailInput] = useState('');
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [roleInput, setRoleInput] = useState<AdminRole>('teller');
  const [branchInput, setBranchInput] = useState<FinanceScope>('shared');
  const [allowedTabsInput, setAllowedTabsInput] = useState<AdminTab[]>([
    ...ADMIN_ROLE_PRESETS.teller.defaultTabs,
  ]);
  const [activeInput, setActiveInput] = useState(true);
  const [notesInput, setNotesInput] = useState('');
  const [createLoginAccount, setCreateLoginAccount] = useState(true);
  const [tempPasswordInput, setTempPasswordInput] = useState('');
  const [showTempPassword, setShowTempPassword] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Transient one-time banner after provisioning a staff login (in-memory only)
  const [provisionedLogin, setProvisionedLogin] = useState<ProvisionedLoginSummary | null>(null);
  const [copiedProvisioned, setCopiedProvisioned] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resettingEmail, setResettingEmail] = useState<string | null>(null);

  const configuredIds = useMemo(
    () => new Set(staffAccessList.map((item) => item.id)),
    [staffAccessList]
  );

  // Payroll employees with an email who do not yet have an explicit staffAccess rule
  const unconfiguredEmployees = useMemo(() => {
    return employees.filter((emp) => {
      const cleanEmail = (emp.email ?? '').trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@')) return false;
      return !configuredIds.has(emailToStaffAccessId(cleanEmail));
    });
  }, [employees, configuredIds]);

  const filteredStaff = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return staffAccessList.filter((item) => {
      if (roleFilter !== 'all' && item.role !== roleFilter) return false;
      if (!q) return true;
      return (
        item.displayName.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q) ||
        item.role.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q)
      );
    });
  }, [staffAccessList, roleFilter, searchTerm]);

  const stats = useMemo(() => {
    let activeCount = 0;
    let suspendedCount = 0;
    let owners = 0;
    let managers = 0;
    let tellers = 0;
    for (const s of staffAccessList) {
      if (s.active) activeCount += 1;
      else suspendedCount += 1;
      if (s.role === 'owner') owners += 1;
      else if (s.role === 'manager') managers += 1;
      else tellers += 1;
    }
    return { activeCount, suspendedCount, owners, managers, tellers };
  }, [staffAccessList]);

  const openCreateModal = (presetRole: AdminRole = 'teller', prefill?: {
    email?: string;
    displayName?: string;
    branchScope?: FinanceScope;
  }) => {
    setEditingRecord(null);
    setEmailInput(prefill?.email ?? '');
    setDisplayNameInput(prefill?.displayName ?? '');
    setRoleInput(presetRole);
    setBranchInput(prefill?.branchScope ?? 'shared');
    setAllowedTabsInput([...ADMIN_ROLE_PRESETS[presetRole].defaultTabs]);
    setActiveInput(true);
    setNotesInput('');
    setCreateLoginAccount(true);
    setTempPasswordInput(generateTemporaryPassword(10));
    setShowTempPassword(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (record: StaffAccessRecord) => {
    setEditingRecord(record);
    setEmailInput(record.email);
    setDisplayNameInput(record.displayName);
    setRoleInput(record.role);
    setBranchInput(record.branchScope);
    setAllowedTabsInput(
      record.role === 'owner'
        ? [...ALL_ADMIN_TABS]
        : sanitizeAllowedTabs(record.role, record.allowedTabs)
    );
    setActiveInput(record.active);
    setNotesInput(record.notes);
    setCreateLoginAccount(false);
    setTempPasswordInput('');
    setShowTempPassword(false);
    setFormError(null);
    setModalOpen(true);
  };

  const handleRoleChange = (nextRole: AdminRole) => {
    setRoleInput(nextRole);
    setAllowedTabsInput([...ADMIN_ROLE_PRESETS[nextRole].defaultTabs]);
  };

  const toggleTabPermission = (tabId: AdminTab) => {
    if (roleInput === 'owner') return; // Owners always keep full access
    if (tabId === 'access') return; // Owner-only tab
    setAllowedTabsInput((prev) => {
      if (prev.includes(tabId)) {
        return prev.filter((id) => id !== tabId);
      }
      return [...prev, tabId];
    });
  };

  const toggleGroupPermissions = (group: (typeof ADMIN_PERMISSION_GROUP_ORDER)[number]) => {
    if (roleInput === 'owner') return;
    const groupTabs = ADMIN_TAB_PERMISSIONS.filter(
      (item) => item.group === group && !item.ownerOnly
    ).map((item) => item.id);
    if (groupTabs.length === 0) return;

    setAllowedTabsInput((prev) => {
      const allSelected = groupTabs.every((id) => prev.includes(id));
      if (allSelected) {
        return prev.filter((id) => !groupTabs.includes(id));
      }
      const next = new Set(prev);
      for (const id of groupTabs) next.add(id);
      return Array.from(next);
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanEmail = emailInput.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setFormError('Enter a valid email address for this staff member.');
      return;
    }
    if (roleInput !== 'owner' && allowedTabsInput.length === 0) {
      setFormError('Select at least one admin section this staff member can access.');
      return;
    }

    const shouldProvisionLogin = createLoginAccount && !isPrimaryOwnerEmail(cleanEmail);
    const chosenPassword = shouldProvisionLogin ? tempPasswordInput.trim() : '';
    if (shouldProvisionLogin && chosenPassword.length < 6) {
      setFormError(
        'Enter a temporary login password of at least 6 characters (or uncheck "Create Email & Password Login").'
      );
      return;
    }

    const cleanDisplayName =
      displayNameInput.trim() || cleanEmail.split('@')[0] || 'Staff Member';

    setSaving(true);
    try {
      const result = await saveStaffAccess({
        email: cleanEmail,
        displayName: cleanDisplayName,
        role: roleInput,
        branchScope: branchInput,
        allowedTabs: roleInput === 'owner' ? [...ALL_ADMIN_TABS] : allowedTabsInput,
        active: activeInput,
        notes: notesInput.trim(),
        initialPassword: chosenPassword || undefined,
      });
      setModalOpen(false);
      setTempPasswordInput('');

      if (result.authAccountStatus === 'created' || result.authAccountStatus === 'linked') {
        setProvisionedLogin({
          displayName: cleanDisplayName,
          email: cleanEmail,
          roleLabel: ADMIN_ROLE_PRESETS[roleInput].label,
          status: result.authAccountStatus,
          autoVerified: result.autoVerified,
          temporaryPassword: chosenPassword,
        });
        setCopiedProvisioned(false);
        onNotify(
          result.authAccountStatus === 'created'
            ? 'Staff Login Created & Verified'
            : 'Staff Login Linked & Verified',
          `${cleanDisplayName} can sign straight in as ${ADMIN_ROLE_PRESETS[roleInput].label} — no email verification needed.`
        );
      } else if (result.authAccountStatus === 'already-exists') {
        setProvisionedLogin({
          displayName: cleanDisplayName,
          email: cleanEmail,
          roleLabel: ADMIN_ROLE_PRESETS[roleInput].label,
          status: 'already-exists',
          autoVerified: result.autoVerified,
        });
        setCopiedProvisioned(false);
        onNotify(
          'Permissions Saved',
          `${cleanDisplayName} already has a login account and can sign in with their existing password or Google.`
        );
      } else {
        onNotify(
          editingRecord ? 'Permissions Updated' : 'Staff Access Saved',
          `${cleanDisplayName} is now set as ${ADMIN_ROLE_PRESETS[roleInput].label}.`
        );
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save staff permissions.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendStaffPasswordReset = async (email: string, label: string) => {
    setResettingEmail(email);
    try {
      const sentTo = await sendOwnerPasswordReset(email);
      onNotify(
        'Password Reset Sent',
        `Password reset email sent to ${sentTo} for ${label}.`
      );
    } catch (err) {
      onNotify(
        'Could Not Send Reset',
        err instanceof Error ? err.message : 'Unable to send password reset email.'
      );
    } finally {
      setResettingEmail(null);
    }
  };

  const handleCopyProvisionedDetails = async (summary: ProvisionedLoginSummary) => {
    const slug = getConfiguredPortalSlug() || 'aurahut-vault';
    const portalUrl = `${window.location.origin}/#/${slug}`;
    const lines = [
      `AuraHut Co. Admin Login (${summary.roleLabel})`,
      `Portal Link: ${portalUrl}`,
      `Email: ${summary.email}`,
    ];
    if (summary.temporaryPassword) {
      lines.push(`Temporary Password: ${summary.temporaryPassword}`);
    }
    lines.push(
      'Steps:',
      '1. Open the Portal Link above.',
      '2. Sign in with your email and password (or Continue with Google) — your account is already verified for instant access.',
      '3. Once signed in, you can change your password anytime from your account menu.'
    );
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedProvisioned(true);
      setTimeout(() => setCopiedProvisioned(false), 2600);
      onNotify('Login Details Copied', `Ready to share with ${summary.displayName}.`);
    } catch {
      onNotify('Portal Link', portalUrl);
    }
  };

  const handleToggleActive = async (record: StaffAccessRecord) => {
    setBusyId(record.id);
    try {
      await toggleStaffAccessActive(record.id, !record.active);
      onNotify(
        record.active ? 'Access Suspended' : 'Access Restored',
        `${record.displayName} (${record.email}) ${record.active ? 'can no longer open the admin panel.' : 'can now sign back in.'}`
      );
    } catch (err) {
      onNotify(
        'Action Failed',
        err instanceof Error ? err.message : 'Could not update staff access status.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (record: StaffAccessRecord) => {
    setBusyId(record.id);
    try {
      await deleteStaffAccess(record.id);
      setConfirmDeleteId(null);
      onNotify(
        'Staff Access Removed',
        `${record.displayName} (${record.email}) was removed from Roles & Access.`
      );
    } catch (err) {
      onNotify(
        'Delete Failed',
        err instanceof Error ? err.message : 'Could not remove staff access record.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyStaffInstructions = async () => {
    const slug = getConfiguredPortalSlug() || 'aurahut-vault';
    const portalUrl = `${window.location.origin}/#/${slug}`;
    const msg = [
      'AuraHut Co. Staff Admin Access',
      `Portal Link: ${portalUrl}`,
      'Steps:',
      '1. Open the link above.',
      '2. Sign in with your authorized staff email and password, or use Continue with Google.',
      '3. Accounts created by the Store Owner are pre-verified for immediate access.',
    ].join('\n');

    try {
      await navigator.clipboard.writeText(msg);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2400);
      onNotify('Instructions Copied', 'Share the staff portal login steps via WhatsApp or email.');
    } catch {
      onNotify('Portal Link', portalUrl);
    }
  };

  const isTargetPrimaryOwner = isPrimaryOwnerEmail(emailInput);

  return (
    <div className="space-y-6">
      {/* One-Time Newly Provisioned Login Banner */}
      {provisionedLogin && (
        <div className="bg-[#F0FDF4] border border-[#16A34A] rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#15803D] text-white flex items-center justify-center shrink-0">
                <KeyRound className="w-4 h-4" />
              </div>
              <div className="space-y-1 min-w-0">
                <p className="text-sm font-bold text-[#14532D]">
                  {provisionedLogin.status === 'created' || provisionedLogin.status === 'linked'
                    ? `Login Ready & Verified for ${provisionedLogin.displayName}`
                    : `Permissions Saved for ${provisionedLogin.displayName}`}
                </p>
                <p className="text-xs text-[#166534] leading-relaxed">
                  {provisionedLogin.status === 'created' ? (
                    <>
                      Account created and <strong>automatically verified</strong> as{' '}
                      <strong>{provisionedLogin.roleLabel}</strong>. Share the login details below —
                      they can sign straight in immediately without verifying their email inbox.
                    </>
                  ) : provisionedLogin.status === 'linked' ? (
                    <>
                      Existing login matched and <strong>automatically verified</strong> as{' '}
                      <strong>{provisionedLogin.roleLabel}</strong>. They can sign straight into the
                      admin portal right away.
                    </>
                  ) : (
                    <>
                      <strong>{provisionedLogin.email}</strong> already has a registered login
                      account with a different password. They can sign in with their existing
                      password, Continue with Google, or you can send them a password reset email.
                    </>
                  )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setProvisionedLogin(null)}
              aria-label="Dismiss login details"
              className="p-1.5 rounded-lg text-[#166534] hover:bg-[#DCFCE7] shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="bg-white border border-[#BBF7D0] rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 text-xs text-[#0A0A0A] min-w-0">
              <p className="break-all">
                <span className="font-semibold text-[#525252]">Email: </span>
                <span className="font-mono font-semibold">{provisionedLogin.email}</span>
              </p>
              {provisionedLogin.temporaryPassword && (
                <p className="break-all">
                  <span className="font-semibold text-[#525252]">Temporary Password: </span>
                  <span className="font-mono font-bold bg-[#FEF9C3] px-1.5 py-0.5 rounded">
                    {provisionedLogin.temporaryPassword}
                  </span>
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopyProvisionedDetails(provisionedLogin)}
                className="px-3.5 py-2 rounded-xl bg-[#0A0A0A] hover:bg-[#262626] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                {copiedProvisioned ? (
                  <Check className="w-3.5 h-3.5 text-[#FACC15]" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#FACC15]" />
                )}
                <span>{copiedProvisioned ? 'Copied!' : 'Copy Login Details'}</span>
              </button>
              {provisionedLogin.status === 'already-exists' && (
                <button
                  type="button"
                  disabled={resettingEmail === provisionedLogin.email}
                  onClick={() =>
                    void handleSendStaffPasswordReset(
                      provisionedLogin.email,
                      provisionedLogin.displayName
                    )
                  }
                  className="px-3 py-2 rounded-xl border border-[#16A34A] text-[#15803D] hover:bg-[#DCFCE7] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>
                    {resettingEmail === provisionedLogin.email
                      ? 'Sending...'
                      : 'Send Password Reset'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Top Overview & Instant Role Preview Bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
              Configured Staff Rules
            </span>
            <ShieldCheck className="w-4 h-4 text-[#0A0A0A]" />
          </div>
          <p className="text-2xl font-bold text-[#0A0A0A] tabular-nums">
            {staffAccessList.length}
          </p>
          <p className="text-xs text-[#525252] tabular-nums">
            {stats.activeCount} active · {stats.suspendedCount} suspended
          </p>
        </div>

        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
              Roles Assigned
            </span>
            <Users className="w-4 h-4 text-[#0A0A0A]" />
          </div>
          <p className="text-2xl font-bold text-[#0A0A0A] tabular-nums">
            {stats.tellers} <span className="text-sm font-medium text-[#525252]">Tellers</span>
          </p>
          <p className="text-xs text-[#525252] tabular-nums">
            {stats.managers} Managers · {stats.owners} Owners configured
          </p>
        </div>

        <div className="bg-[#0A0A0A] text-white border border-[#0A0A0A] rounded-2xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#FACC15]">
                Test Restricted View
              </p>
              <p className="text-xs text-white/75 mt-0.5">
                Preview exactly what a Teller or Manager sees in the sidebar.
              </p>
            </div>
            <Eye className="w-4 h-4 text-[#FACC15] shrink-0" />
          </div>
          <div className="flex flex-wrap gap-2">
            {activePreview ? (
              <button
                type="button"
                onClick={onStopPreview}
                className="flex-1 px-3 py-2 rounded-xl bg-[#FACC15] text-[#0A0A0A] text-xs font-bold hover:bg-[#EAB308] transition-colors"
              >
                Exit Preview ({activePreview.label})
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onStartPreview({
                      label: 'Sales Teller Preset',
                      role: 'teller',
                      allowedTabs: [...ADMIN_ROLE_PRESETS.teller.defaultTabs],
                    })
                  }
                  className="flex-1 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  Preview Teller
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onStartPreview({
                      label: 'Store Manager Preset',
                      role: 'manager',
                      allowedTabs: [...ADMIN_ROLE_PRESETS.manager.defaultTabs],
                    })
                  }
                  className="flex-1 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  Preview Manager
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Role Preset Quick Guide */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
        {(['teller', 'manager', 'owner'] as AdminRole[]).map((roleKey) => {
          const preset = ADMIN_ROLE_PRESETS[roleKey];
          return (
            <div
              key={roleKey}
              className="bg-white border border-[#E5E5E5] rounded-2xl p-4 flex flex-col justify-between gap-3.5"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold uppercase tracking-wider ${ROLE_BADGE_STYLES[roleKey]}`}
                  >
                    {roleKey === 'owner' ? (
                      <Crown className="w-3 h-3" />
                    ) : (
                      <Shield className="w-3 h-3" />
                    )}
                    {preset.label}
                  </span>
                  <span className="text-[11px] font-semibold text-[#737373] tabular-nums">
                    {preset.defaultTabs.length} / {ALL_ADMIN_TABS.length} sections
                  </span>
                </div>
                <p className="text-xs text-[#525252] leading-relaxed">{preset.description}</p>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F0F0F0]">
                <span className="text-[11px] text-[#737373] truncate">
                  {roleKey === 'owner'
                    ? 'All features unlocked'
                    : preset.defaultTabs
                        .slice(0, 3)
                        .map((t) => TAB_LABEL_MAP[t])
                        .join(', ') +
                      (preset.defaultTabs.length > 3
                        ? ` +${preset.defaultTabs.length - 3}`
                        : '')}
                </span>
                <button
                  type="button"
                  onClick={() => openCreateModal(roleKey)}
                  className="px-3 py-1.5 rounded-lg bg-[#F4F4F5] hover:bg-[#0A0A0A] hover:text-white text-[#0A0A0A] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  + Add {preset.badgeLabel}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Action Bar & Staff Access List */}
      <div className="bg-white border border-[#E5E5E5] rounded-2xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#F0F0F0] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#737373] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search staff by name, email, or role..."
                className="w-full pl-10 pr-8 py-2 bg-[#F6F6F7] border border-[#E5E5E5] focus:bg-white focus:border-[#0A0A0A] rounded-xl text-xs sm:text-sm text-[#0A0A0A] focus:outline-none"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#737373] hover:text-[#0A0A0A]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {(['all', 'teller', 'manager', 'owner'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRoleFilter(r)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                    roleFilter === r
                      ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                      : 'bg-white text-[#525252] border-[#E5E5E5] hover:border-[#0A0A0A]'
                  }`}
                >
                  {r === 'all' ? 'All' : ADMIN_ROLE_PRESETS[r].badgeLabel + 's'}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyStaffInstructions}
              className="min-h-[38px] px-3.5 py-2 rounded-xl border border-[#D4D4D4] hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5 transition-colors"
            >
              {copiedInvite ? (
                <Check className="w-3.5 h-3.5 text-[#15803D]" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#525252]" />
              )}
              <span>{copiedInvite ? 'Copied Steps' : 'Copy Login Steps'}</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateModal('teller')}
              className="min-h-[38px] px-4 py-2 rounded-xl bg-[#0A0A0A] text-white hover:bg-[#262626] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5 text-[#FACC15]" />
              <span>Add Staff Access</span>
            </button>
          </div>
        </div>

        {/* Helpful Owner Note */}
        <div className="px-4 sm:px-5 py-3 bg-[#FAFAFA] border-b border-[#F0F0F0] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#525252]">
          <p className="leading-relaxed">
            <strong className="text-[#0A0A0A]">How permissions work:</strong> Permissions hide
            restricted tabs in the admin panel <em>and</em> block access at the database level. To
            restrict an existing team email to <strong>Teller</strong>, add their email here and
            choose <strong>Sales Teller</strong>.
          </p>
          {user?.email && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0A0A0A] whitespace-nowrap shrink-0">
              <Lock className="w-3 h-3 text-[#A16207]" />
              <span>Signed in: {user.email}</span>
            </span>
          )}
        </div>

        {staffAccessListLoading ? (
          <div className="p-8 text-center text-xs font-semibold uppercase tracking-wider text-[#737373]">
            Loading staff roles and permissions...
          </div>
        ) : filteredStaff.length === 0 ? (
          <div className="p-8 sm:p-10 text-center space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-[#F4F4F5] text-[#0A0A0A] flex items-center justify-center mx-auto">
              <Shield className="w-5 h-5" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <p className="text-sm font-semibold text-[#0A0A0A]">
                {staffAccessList.length === 0
                  ? 'No custom staff permissions configured yet'
                  : 'No matching staff accounts'}
              </p>
              <p className="text-xs text-[#525252] leading-relaxed">
                {staffAccessList.length === 0
                  ? 'Add a Teller or Manager email below to restrict which sections of the admin dashboard they can see and use.'
                  : 'Try clearing your search or role filter.'}
              </p>
            </div>
            {staffAccessList.length === 0 && (
              <button
                type="button"
                onClick={() => openCreateModal('teller')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0A0A0A] text-white text-xs font-semibold hover:bg-[#262626] transition-colors"
              >
                <Plus className="w-4 h-4 text-[#FACC15]" />
                <span>Add First Teller</span>
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-[#F0F0F0]">
            {filteredStaff.map((record) => {
              const isPrimary = isPrimaryOwnerEmail(record.email);
              const tabsCount =
                record.role === 'owner' ? ALL_ADMIN_TABS.length : record.allowedTabs.length;
              const isBusy = busyId === record.id;

              return (
                <div
                  key={record.id}
                  className={`p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors ${
                    record.active ? 'bg-white' : 'bg-[#FAFAFA] opacity-85'
                  }`}
                >
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#0A0A0A]">
                        {record.displayName}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider ${ROLE_BADGE_STYLES[record.role]}`}
                      >
                        {record.role === 'owner' && <Crown className="w-2.5 h-2.5" />}
                        {ADMIN_ROLE_PRESETS[record.role].badgeLabel}
                      </span>
                      {isPrimary && (
                        <span className="px-2 py-0.5 rounded-md bg-[#FEF9C3] border border-[#FDE047] text-[#854D0E] text-[10px] font-bold uppercase tracking-wider">
                          Primary Owner
                        </span>
                      )}
                      {!isPrimary && record.authUid && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] text-[10px] font-bold uppercase tracking-wider">
                          <Check className="w-2.5 h-2.5" />
                          Verified Login
                        </span>
                      )}
                      {!record.active && (
                        <span className="px-2 py-0.5 rounded-md bg-[#FEE2E2] border border-[#FCA5A5] text-[#991B1B] text-[10px] font-bold uppercase tracking-wider">
                          Suspended
                        </span>
                      )}
                      <span className="text-[11px] text-[#737373] font-medium">
                        · {BRANCH_LABELS[record.branchScope]}
                      </span>
                    </div>

                    <p className="text-xs text-[#525252] break-all">{record.email}</p>

                    {/* Visible sections chips */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="text-[11px] font-semibold text-[#0A0A0A] mr-1">
                        Can access ({tabsCount}/{ALL_ADMIN_TABS.length}):
                      </span>
                      {record.role === 'owner' ? (
                        <span className="px-2 py-0.5 rounded-md bg-[#F4F4F5] text-[#0A0A0A] text-[11px] font-medium">
                          All Admin Sections &amp; Permissions
                        </span>
                      ) : (
                        <>
                          {record.allowedTabs.slice(0, 6).map((tab) => (
                            <span
                              key={tab}
                              className="px-2 py-0.5 rounded-md bg-[#F4F4F5] text-[#404040] text-[11px] font-medium"
                            >
                              {TAB_LABEL_MAP[tab] ?? tab}
                            </span>
                          ))}
                          {record.allowedTabs.length > 6 && (
                            <span className="px-2 py-0.5 rounded-md bg-[#F4F4F5] text-[#737373] text-[11px] font-semibold">
                              +{record.allowedTabs.length - 6} more
                            </span>
                          )}
                        </>
                      )}
                    </div>

                    {record.notes && (
                      <p className="text-[11px] text-[#737373] italic">Note: {record.notes}</p>
                    )}
                  </div>

                  {/* Row Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onStartPreview({
                          label: `${record.displayName} (${ADMIN_ROLE_PRESETS[record.role].badgeLabel})`,
                          role: record.role,
                          allowedTabs:
                            record.role === 'owner'
                              ? [...ALL_ADMIN_TABS]
                              : [...record.allowedTabs],
                          branchScope: record.branchScope,
                        })
                      }
                      className="px-3 py-1.5 rounded-xl border border-[#E5E5E5] hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5 text-[#525252]" />
                      <span>Preview</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(record)}
                      className="px-3 py-1.5 rounded-xl border border-[#E5E5E5] hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-[#525252]" />
                      <span>Edit</span>
                    </button>

                    {!isPrimary && (
                      <button
                        type="button"
                        disabled={resettingEmail === record.email}
                        onClick={() =>
                          void handleSendStaffPasswordReset(record.email, record.displayName)
                        }
                        title="Email a password reset link to this staff member"
                        className="px-3 py-1.5 rounded-xl border border-[#E5E5E5] hover:border-[#0A0A0A] text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-[#525252]" />
                        <span>
                          {resettingEmail === record.email ? 'Sending...' : 'Reset Password'}
                        </span>
                      </button>
                    )}

                    {!isPrimary && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleActive(record)}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
                          record.active
                            ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] hover:border-[#D97706]'
                            : 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] hover:border-[#16A34A]'
                        }`}
                      >
                        {record.active ? (
                          <>
                            <ShieldOff className="w-3.5 h-3.5" />
                            <span>Suspend</span>
                          </>
                        ) : (
                          <>
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Restore</span>
                          </>
                        )}
                      </button>
                    )}

                    {!isPrimary &&
                      (confirmDeleteId === record.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDelete(record)}
                            className="px-3 py-1.5 rounded-xl bg-[#DC2626] text-white text-xs font-semibold hover:bg-[#B91C1C] disabled:opacity-50"
                          >
                            Confirm Remove
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1.5 rounded-xl border border-[#D4D4D4] text-xs font-semibold text-[#525252]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(record.id)}
                          aria-label={`Remove ${record.displayName}`}
                          className="p-2 rounded-xl border border-[#E5E5E5] text-[#737373] hover:text-[#DC2626] hover:border-[#FCA5A5] transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Quick Grant from Payroll Staff Directory */}
      {unconfiguredEmployees.length > 0 && (
        <div className="bg-white border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#0A0A0A]">
                Quick-Setup from Payroll Staff Directory
              </h2>
              <p className="text-xs text-[#525252]">
                These employees already have an email in Payroll &amp; Staff. Assign their admin
                role in one click.
              </p>
            </div>
            <span className="text-[11px] font-semibold text-[#737373] tabular-nums">
              {unconfiguredEmployees.length} ready
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {unconfiguredEmployees.map((emp) => {
              const suggestedRole: AdminRole =
                emp.role === 'Store Manager' ? 'manager' : 'teller';
              return (
                <div
                  key={emp.id}
                  className="p-3 rounded-xl border border-[#E5E5E5] bg-[#FAFAFA] flex items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#0A0A0A] truncate">{emp.fullName}</p>
                    <p className="text-[11px] text-[#525252] truncate">{emp.email}</p>
                    <p className="text-[10px] text-[#737373]">
                      {emp.role} · {BRANCH_LABELS[emp.branchScope]}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      openCreateModal(suggestedRole, {
                        email: emp.email,
                        displayName: emp.fullName,
                        branchScope: emp.branchScope,
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-[#0A0A0A] text-white hover:bg-[#262626] text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors"
                  >
                    Grant Access
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Add / Edit Staff Permissions Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label={editingRecord ? 'Edit staff permissions' : 'Add staff permissions'}
        >
          <div className="bg-white border border-[#E5E5E5] rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-[#0A0A0A] text-white flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2 className="text-base font-bold tracking-tight">
                  {editingRecord ? 'Edit Staff Permissions' : 'Add Staff Role & Permissions'}
                </h2>
                <p className="text-xs text-white/70">
                  Choose a role and toggle exactly which admin sections this account can see.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex-1 min-h-0 flex flex-col">
              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                {formError && (
                  <div className="p-3 bg-[#FEE2E2] border border-[#DC2626] rounded-xl text-xs text-[#991B1B] font-medium">
                    {formError}
                  </div>
                )}

                {isTargetPrimaryOwner && (
                  <div className="p-3 bg-[#FEF9C3] border border-[#FDE047] rounded-xl text-xs text-[#854D0E] font-medium">
                    This is the Primary Store Owner email. Full Owner access stays locked on so you
                    can never be locked out.
                  </div>
                )}

                {/* Identity & Branch */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#0A0A0A]">
                      Staff Email *
                    </label>
                    <input
                      type="email"
                      required
                      disabled={Boolean(editingRecord)}
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="teller@aurahutco.com"
                      className="w-full px-3.5 py-2.5 bg-[#F6F6F7] disabled:opacity-60 border border-[#D4D4D4] rounded-xl text-sm text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#0A0A0A]">
                      Full Name / Label *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={displayNameInput}
                      onChange={(e) => setDisplayNameInput(e.target.value)}
                      placeholder="e.g. Manzini Counter Teller"
                      className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#0A0A0A]">
                      Assigned Branch
                    </label>
                    <select
                      value={branchInput}
                      onChange={(e) => setBranchInput(e.target.value as FinanceScope)}
                      className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                    >
                      <option value="shared">All Branches (Manzini &amp; Mbabane)</option>
                      <option value="manzini">Manzini Store Only</option>
                      <option value="mbabane">Mbabane Store Only</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#0A0A0A]">
                      Account Status
                    </label>
                    <button
                      type="button"
                      disabled={isTargetPrimaryOwner}
                      onClick={() => setActiveInput((prev) => !prev)}
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-semibold text-left flex items-center justify-between transition-colors disabled:opacity-60 ${
                        activeInput
                          ? 'bg-[#F0FDF4] border-[#16A34A] text-[#15803D]'
                          : 'bg-[#FEF2F2] border-[#DC2626] text-[#991B1B]'
                      }`}
                    >
                      <span>{activeInput ? 'Active — Can Sign In' : 'Suspended — Blocked'}</span>
                      <span className="text-xs uppercase tracking-wider">
                        {activeInput ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Staff Login Account Creation */}
                {!isTargetPrimaryOwner && (
                  <div className="border border-[#E5E5E5] bg-[#FAFAFA] rounded-xl p-4 space-y-3">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={createLoginAccount}
                        onChange={(e) => {
                          const next = e.target.checked;
                          setCreateLoginAccount(next);
                          if (next && !tempPasswordInput) {
                            setTempPasswordInput(generateTemporaryPassword(10));
                            setShowTempPassword(true);
                          }
                        }}
                        className="mt-0.5 w-4 h-4 rounded accent-[#0A0A0A] shrink-0"
                      />
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-[#0A0A0A] flex items-center gap-1.5">
                          <KeyRound className="w-3.5 h-3.5 text-[#A16207]" />
                          <span>
                            {editingRecord
                              ? editingRecord.authUid
                                ? 'Re-link Email & Password Login (already auto-verified)'
                                : 'Create or Link Auto-Verified Login'
                              : 'Create & Auto-Verify Staff Login Automatically'}
                          </span>
                        </span>
                        <p className="text-[11px] text-[#525252] mt-0.5 leading-relaxed">
                          Creates their login without signing you out and automatically verifies
                          their email for immediate admin access — no inbox verification step
                          required.
                        </p>
                      </div>
                    </label>

                    {createLoginAccount && (
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between gap-2">
                          <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#0A0A0A]">
                            Temporary Login Password *
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setTempPasswordInput(generateTemporaryPassword(10));
                              setShowTempPassword(true);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0A0A0A] hover:underline"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Generate Password</span>
                          </button>
                        </div>
                        <div className="relative">
                          <input
                            type={showTempPassword ? 'text' : 'password'}
                            required={createLoginAccount}
                            minLength={6}
                            value={tempPasswordInput}
                            onChange={(e) => setTempPasswordInput(e.target.value)}
                            placeholder="Minimum 6 characters"
                            autoComplete="new-password"
                            className="w-full pl-3.5 pr-11 py-2.5 bg-white border border-[#D4D4D4] rounded-xl text-sm font-mono text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowTempPassword((v) => !v)}
                            aria-label={showTempPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#525252] hover:text-[#0A0A0A]"
                          >
                            {showTempPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                        <p className="text-[11px] text-[#737373]">
                          Staff can change this password anytime inside the portal, or sign in with
                          Google if this is a Gmail/Google Workspace email.
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* Role Selector */}
                <div className="space-y-2">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#0A0A0A]">
                    Role Level
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(['teller', 'manager', 'owner'] as AdminRole[]).map((r) => {
                      const preset = ADMIN_ROLE_PRESETS[r];
                      const selected = roleInput === r;
                      return (
                        <button
                          key={r}
                          type="button"
                          disabled={isTargetPrimaryOwner && r !== 'owner'}
                          onClick={() => handleRoleChange(r)}
                          className={`p-3 rounded-xl border text-left transition-all disabled:opacity-40 ${
                            selected
                              ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                              : 'bg-white text-[#0A0A0A] border-[#E5E5E5] hover:border-[#0A0A0A]'
                          }`}
                        >
                          <p className="text-xs font-bold flex items-center justify-between gap-2">
                            <span>{preset.label}</span>
                            {selected && <Check className="w-3.5 h-3.5 text-[#FACC15]" />}
                          </p>
                          <p
                            className={`text-[11px] mt-1 leading-snug ${
                              selected ? 'text-white/75' : 'text-[#525252]'
                            }`}
                          >
                            Default: {preset.defaultTabs.length} sections
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Quick Templates */}
                {!isTargetPrimaryOwner && (
                  <div className="space-y-2">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#737373]">
                      Quick Permission Presets
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_PERMISSION_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => {
                            setRoleInput(tpl.role);
                            setAllowedTabsInput([...tpl.tabs]);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#F4F4F5] hover:bg-[#E5E5E5] text-[11px] font-semibold text-[#0A0A0A] transition-colors"
                        >
                          {tpl.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Granular Per-Section Permissions */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-[#0A0A0A]">
                        Allowed Admin Sections (
                        {roleInput === 'owner'
                          ? ALL_ADMIN_TABS.length
                          : allowedTabsInput.length}
                        /{ALL_ADMIN_TABS.length})
                      </p>
                      <p className="text-[11px] text-[#525252]">
                        Unchecked features will be completely hidden from this user&apos;s sidebar
                        and blocked in Firestore.
                      </p>
                    </div>
                    {roleInput !== 'owner' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setAllowedTabsInput([...GRANTABLE_ADMIN_TABS])}
                          className="text-[11px] font-semibold text-[#0A0A0A] underline underline-offset-2"
                        >
                          Select All
                        </button>
                        <button
                          type="button"
                          onClick={() => setAllowedTabsInput(['pos'])}
                          className="text-[11px] font-semibold text-[#737373] hover:text-[#0A0A0A] underline underline-offset-2"
                        >
                          POS Only
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="space-y-3.5">
                    {ADMIN_PERMISSION_GROUP_ORDER.map((groupName) => {
                      const groupItems = ADMIN_TAB_PERMISSIONS.filter(
                        (item) => item.group === groupName
                      );
                      const grantableInGroup = groupItems.filter((i) => !i.ownerOnly);
                      const allGroupChecked =
                        roleInput === 'owner' ||
                        (grantableInGroup.length > 0 &&
                          grantableInGroup.every((i) => allowedTabsInput.includes(i.id)));

                      return (
                        <div
                          key={groupName}
                          className="border border-[#E5E5E5] rounded-xl overflow-hidden"
                        >
                          <div className="px-3.5 py-2 bg-[#FAFAFA] border-b border-[#F0F0F0] flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-[#525252]">
                              {groupName}
                            </span>
                            {roleInput !== 'owner' && grantableInGroup.length > 0 && (
                              <button
                                type="button"
                                onClick={() => toggleGroupPermissions(groupName)}
                                className="text-[11px] font-semibold text-[#0A0A0A] hover:underline"
                              >
                                {allGroupChecked ? 'Hide group' : 'Allow group'}
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:gap-px bg-[#F0F0F0]">
                            {groupItems.map((item) => {
                              const checked =
                                roleInput === 'owner' || allowedTabsInput.includes(item.id);
                              const locked = roleInput === 'owner' || Boolean(item.ownerOnly);
                              return (
                                <label
                                  key={item.id}
                                  className={`p-3 bg-white flex items-start gap-2.5 transition-colors ${
                                    locked
                                      ? 'opacity-75 cursor-not-allowed'
                                      : 'cursor-pointer hover:bg-[#FAFAFA]'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={locked}
                                    onChange={() => toggleTabPermission(item.id)}
                                    className="mt-0.5 w-4 h-4 rounded accent-[#0A0A0A] shrink-0"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-xs font-semibold text-[#0A0A0A]">
                                        {item.label}
                                      </span>
                                      {item.ownerOnly && (
                                        <span className="px-1.5 py-0.5 rounded bg-[#0A0A0A] text-[#FACC15] text-[9px] font-bold uppercase tracking-wider">
                                          Owner Only
                                        </span>
                                      )}
                                      {!item.ownerOnly && item.sensitive && (
                                        <span className="px-1.5 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] text-[9px] font-bold uppercase tracking-wider">
                                          Sensitive
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-[#737373] leading-snug mt-0.5">
                                      {item.shortDescription}
                                    </p>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Notes */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#0A0A0A]">
                    Optional Note
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={notesInput}
                    onChange={(e) => setNotesInput(e.target.value)}
                    placeholder="e.g. Weekend shift teller at Manzini Liqaga Center"
                    className="w-full px-3.5 py-2.5 bg-[#F6F6F7] border border-[#D4D4D4] rounded-xl text-sm text-[#0A0A0A] focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                  />
                </div>
              </div>

              <div className="px-5 py-3.5 border-t border-[#E5E5E5] bg-[#FAFAFA] flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-[#D4D4D4] text-xs font-semibold text-[#525252] hover:border-[#0A0A0A] hover:text-[#0A0A0A]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-[#0A0A0A] text-white hover:bg-[#262626] disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#FACC15]" />
                  <span>
                    {saving
                      ? createLoginAccount && !isTargetPrimaryOwner
                        ? 'Saving & Creating Login...'
                        : 'Saving...'
                      : createLoginAccount && !isTargetPrimaryOwner
                        ? 'Save & Create Login'
                        : 'Save Permissions'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
