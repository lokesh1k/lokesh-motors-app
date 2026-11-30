import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Plus, Shield, Trash2, UserCog, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatIstDateTime } from '../lib/format';
import { useRealtime } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import type { AuthUser, StaffPermissions } from '../types';
import { ConfirmModal } from '../components/ConfirmModal';

const DEFAULT_STAFF_PERMS: StaffPermissions = {
  viewDashboard: true,
  viewFinancialMetrics: false,
  manageCustomers: true,
  deleteCustomers: false,
  manageVehicles: true,
  createServices: true,
  updateServiceStatus: true,
  manageBilling: true,
  editInvoices: false,
  managePayments: true,
  sendWhatsapp: true,
  viewReports: false,
};

const PERMISSION_LABELS: { key: keyof StaffPermissions; label: string; hint: string }[] = [
  { key: 'viewDashboard', label: 'View Dashboard', hint: 'Access workshop summary & active jobs' },
  { key: 'viewFinancialMetrics', label: 'View Revenue Stats', hint: 'See daily/monthly collections & pending totals' },
  { key: 'manageCustomers', label: 'Manage Customers', hint: 'Add and edit customer records' },
  { key: 'deleteCustomers', label: 'Delete Customers', hint: 'Remove customers without services/bills' },
  { key: 'manageVehicles', label: 'Manage Vehicles', hint: 'Add and edit bike/scooty details' },
  { key: 'createServices', label: 'Register Services', hint: 'Create new service job cards' },
  { key: 'updateServiceStatus', label: 'Update Service Status', hint: 'Change bay status, mechanic & spare parts' },
  { key: 'manageBilling', label: 'Create Invoices', hint: 'Generate and print customer bills' },
  { key: 'editInvoices', label: 'Edit Existing Invoices', hint: 'Modify invoices with audit reason' },
  { key: 'managePayments', label: 'Confirm Payments', hint: 'Record Cash, UPI, and advance payments' },
  { key: 'sendWhatsapp', label: 'WhatsApp Notifications', hint: 'Prepare and send WhatsApp updates' },
  { key: 'viewReports', label: 'View & Export Reports', hint: 'Access revenue analytics & exports' },
];

export function StaffPage() {
  const { showToast } = useToast();
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [editUser, setEditUser] = useState<AuthUser | null>(null);

  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mustChangePassword, setMustChangePassword] = useState(true);
  const [isActive, setIsActive] = useState(true);
  const [permissions, setPermissions] = useState<StaffPermissions>(DEFAULT_STAFF_PERMS);
  const [saving, setSaving] = useState(false);

  // Password reset modal for staff
  const [resetTarget, setResetTarget] = useState<AuthUser | null>(null);
  const [tempPassword, setTempPassword] = useState('');
  const [generatedCode, setGeneratedCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<AuthUser | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchStaff = useCallback(async () => {
    try {
      const res = await apiRequest<{ staff: AuthUser[] }>('/api/staff');
      setUsers(res.staff);
    } catch (err: unknown) {
      showToast((err as Error).message || 'Failed to load staff accounts', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchStaff();
  }, [fetchStaff]);

  useRealtime(['staff:changed'], fetchStaff);

  const openCreate = () => {
    setEditUser(null);
    setName('');
    setUsername('');
    setMobile('');
    setEmail('');
    setPassword('');
    setMustChangePassword(true);
    setIsActive(true);
    setPermissions({ ...DEFAULT_STAFF_PERMS });
    setCreateOpen(true);
  };

  const openEdit = (u: AuthUser) => {
    setEditUser(u);
    setName(u.name);
    setUsername(u.username);
    setMobile(u.mobile || '');
    setEmail(u.email || '');
    setIsActive(u.isActive);
    setPermissions({ ...DEFAULT_STAFF_PERMS, ...u.permissions });
    setCreateOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editUser) {
        await apiRequest(`/api/staff/${editUser.id}`, {
          method: 'PUT',
          body: JSON.stringify({ name, mobile, email, isActive, permissions }),
        });
        showToast('Staff account updated', 'success');
      } else {
        await apiRequest('/api/staff', {
          method: 'POST',
          body: JSON.stringify({
            name,
            username,
            mobile,
            email,
            password,
            mustChangePassword,
            permissions,
          }),
        });
        showToast('Staff account created', 'success');
      }
      setCreateOpen(false);
      fetchStaff();
    } catch (err: unknown) {
      showToast((err as Error).message || 'Could not save staff account', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateResetCode = async (u: AuthUser) => {
    try {
      const res = await apiRequest<{ resetCode: string }>(`/api/staff/${u.id}/reset-code`, {
        method: 'POST',
      });
      setGeneratedCode(res.resetCode);
      setCopiedCode(false);
    } catch (err: unknown) {
      showToast((err as Error).message || 'Failed to issue reset code', 'error');
    }
  };

  const handleSetTempPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await apiRequest(`/api/staff/${resetTarget.id}/set-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: tempPassword, mustChangePassword: true }),
      });
      showToast('Temporary password applied', 'success');
      setTempPassword('');
      setResetTarget(null);
    } catch (err: unknown) {
      showToast((err as Error).message || 'Failed to update password', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/staff/${deleteTarget.id}`, { method: 'DELETE' });
      showToast('Staff account deleted', 'success');
      setDeleteTarget(null);
      fetchStaff();
    } catch (err: unknown) {
      showToast((err as Error).message || 'Could not delete staff account', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold m-0">Staff Accounts & Permissions</h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5 mb-0">
            Create staff logins and control feature permissions in real time across devices
          </p>
        </div>
        <button type="button" onClick={openCreate} className="btn-primary shrink-0">
          <Plus className="w-4 h-4" strokeWidth={1.75} />
          Add Staff Account
        </button>
      </div>

      {loading ? (
        <div className="surface-card p-8 text-center text-sm text-[var(--text-secondary)]">
          Loading accounts...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {users.map((u) => {
            const isStaff = u.role === 'STAFF';
            const enabledCount = Object.values(u.permissions).filter(Boolean).length;
            return (
              <div key={u.id} className="surface-card p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center justify-center shrink-0">
                      {u.role === 'ADMIN' ? (
                        <Shield className="w-5 h-5 text-[var(--accent)]" strokeWidth={1.75} />
                      ) : (
                        <UserCog className="w-5 h-5 text-[var(--text-secondary)]" strokeWidth={1.6} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[var(--text-primary)] truncate">
                          {u.name}
                        </span>
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-ink)] font-medium">
                          {u.role}
                        </span>
                        {!u.isActive ? (
                          <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--status-danger-bg)] text-[var(--status-danger)] font-medium">
                            Disabled
                          </span>
                        ) : null}
                      </div>
                      <div className="text-xs font-mono-num text-[var(--text-muted)]">
                        @{u.username}
                        {u.mobile ? ` · ${u.mobile}` : ''}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="text-xs text-[var(--text-secondary)] flex flex-wrap gap-x-4 gap-y-1">
                  <span>
                    Last login: {u.lastLoginAt ? formatIstDateTime(u.lastLoginAt) : 'Never'}
                  </span>
                  <span>
                    Active sessions: <strong className="font-mono-num">{u.activeSessions ?? 0}</strong>
                  </span>
                  {isStaff ? <span>Permissions: {enabledCount}/{PERMISSION_LABELS.length}</span> : null}
                </div>

                {isStaff ? (
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--border-hairline)]">
                    <button
                      type="button"
                      onClick={() => openEdit(u)}
                      className="btn-secondary min-h-[34px] text-xs px-3"
                    >
                      Edit Permissions
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setResetTarget(u);
                        setGeneratedCode(null);
                        setTempPassword('');
                      }}
                      className="btn-secondary min-h-[34px] text-xs px-3"
                    >
                      <KeyRound className="w-3.5 h-3.5" strokeWidth={1.6} />
                      Reset Password
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(u)}
                      className="btn-danger min-h-[34px] text-xs px-2.5 ml-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.6} />
                    </button>
                  </div>
                ) : (
                  <div className="text-xs text-[var(--text-muted)] pt-2 border-t border-[var(--border-hairline)]">
                    Full administrator privileges enabled
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Staff Modal */}
      {createOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
          <form
            onSubmit={handleSave}
            className="surface-card max-w-2xl w-full p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-hairline)]">
              <h3 className="text-base font-semibold m-0">
                {editUser ? `Manage Staff: ${editUser.name}` : 'Create Staff Account'}
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="text-[var(--text-muted)] bg-transparent border-0 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="input-control"
                />
              </div>

              {!editUser ? (
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Username *
                  </label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="input-control"
                  />
                </div>
              ) : (
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    Account Active (can log in)
                  </label>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Mobile (optional)
                </label>
                <input
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  className="input-control font-mono-num"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Email (optional)
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="input-control"
                />
              </div>
            </div>

            {!editUser ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Initial Password (min 8 characters) *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="input-control"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] pt-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mustChangePassword}
                    onChange={(e) => setMustChangePassword(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  Require password change on first login
                </label>
              </div>
            ) : null}

            <div className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
              <div className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Staff Permissions
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {PERMISSION_LABELS.map((item) => (
                  <label
                    key={item.key}
                    className="surface-subtle p-2.5 flex items-start gap-2.5 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(permissions[item.key])}
                      onChange={(e) =>
                        setPermissions((prev) => ({
                          ...prev,
                          [item.key]: e.target.checked,
                        }))
                      }
                      className="mt-0.5 accent-[var(--accent)]"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[var(--text-primary)]">{item.label}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">{item.hint}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? 'Saving...' : editUser ? 'Save Permissions' : 'Create Staff'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Staff Password Reset Modal */}
      {resetTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
          <div className="surface-card max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-hairline)]">
              <h3 className="text-base font-semibold m-0">Reset Password: {resetTarget.name}</h3>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="text-[var(--text-muted)] bg-transparent border-0 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-[var(--text-secondary)]">
                Option 1: Issue a 30-minute one-time reset code
              </div>
              <button
                type="button"
                onClick={() => handleGenerateResetCode(resetTarget)}
                className="btn-secondary w-full text-xs"
              >
                Generate Reset Code
              </button>
              {generatedCode ? (
                <div className="surface-subtle p-3 flex items-center justify-between gap-2">
                  <code className="font-mono-num text-sm font-semibold">{generatedCode}</code>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(generatedCode);
                      setCopiedCode(true);
                    }}
                    className="btn-secondary min-h-[28px] px-2 text-xs"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              ) : null}
            </div>

            <form
              onSubmit={handleSetTempPassword}
              className="space-y-3 pt-3 border-t border-[var(--border-hairline)]"
            >
              <div className="text-xs font-medium text-[var(--text-secondary)]">
                Option 2: Set a temporary password directly
              </div>
              <input
                type="password"
                required
                minLength={8}
                value={tempPassword}
                onChange={(e) => setTempPassword(e.target.value)}
                placeholder="New temporary password (min 8 chars)"
                className="input-control"
              />
              <button type="submit" className="btn-primary w-full text-xs">
                Set Temporary Password & Logout Staff
              </button>
            </form>
          </div>
        </div>
      ) : null}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Remove Staff Account"
        description={`Permanently delete staff account "${deleteTarget?.name}" (@${deleteTarget?.username})?`}
        confirmLabel="Delete Staff"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
