import React, { useCallback, useEffect, useState } from 'react';
import {
  Bike,
  Edit3,
  FileText,
  History,
  Phone,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatIstDate, formatRupees } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import type { Customer, Invoice, PaymentRecord, ServiceJob, Vehicle, VehicleType } from '../types';
import { EmptyState } from '../components/EmptyState';
import { RegPlate } from '../components/RegPlate';
import { PaymentStatusBadge, ServiceStatusBadge } from '../components/StatusBadge';
import { ConfirmModal } from '../components/ConfirmModal';
import type { AppSection } from '../components/GlobalSearch';

interface CustomerDetailData {
  customer: Customer;
  vehicles: Vehicle[];
  services: ServiceJob[];
  invoices: Invoice[];
  payments: PaymentRecord[];
}

export function CustomersPage({
  focusId,
  onClearFocus,
  onNavigate,
  onStartService,
}: {
  focusId?: string;
  onClearFocus?: () => void;
  onNavigate: (section: AppSection, focusId?: string) => void;
  onStartService: (customerId: string, vehicleId?: string) => void;
}) {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [saving, setSaving] = useState(false);

  // Customer fields
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [altMobile, setAltMobile] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [includeVehicle, setIncludeVehicle] = useState(true);
  const [regNo, setRegNo] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>('Bike');

  const [detail, setDetail] = useState<CustomerDetailData | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canManage = hasPermission('manageCustomers');
  const canDelete = hasPermission('deleteCustomers');
  const canCreateService = hasPermission('createServices');

  const fetchCustomers = useCallback(async () => {
    try {
      const res = await apiRequest<{ customers: Customer[] }>(
        `/api/customers?q=${encodeURIComponent(query)}`,
      );
      setCustomers(res.customers);
    } catch (err: unknown) {
      showToast((err as Error).message || 'Failed to load customers', 'error');
    } finally {
      setLoading(false);
    }
  }, [query, showToast]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetchCustomers();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [fetchCustomers]);

  const openDetail = useCallback(
    async (customerId: string) => {
      setLoadingDetail(true);
      try {
        const res = await apiRequest<CustomerDetailData>(`/api/customers/${customerId}`);
        setDetail(res);
      } catch (err: unknown) {
        showToast((err as Error).message || 'Failed to load customer history', 'error');
      } finally {
        setLoadingDetail(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    if (focusId) {
      openDetail(focusId);
      onClearFocus?.();
    }
  }, [focusId, openDetail, onClearFocus]);

  useRealtime(['customer:changed', 'vehicle:changed', 'service:changed', 'invoice:changed', 'payment:changed'], () => {
    fetchCustomers();
    if (detail?.customer?.id) {
      openDetail(detail.customer.id);
    }
  });

  const openAddModal = () => {
    setEditingCustomer(null);
    setName('');
    setMobile('');
    setAltMobile('');
    setAddress('');
    setNotes('');
    setIncludeVehicle(true);
    setRegNo('');
    setBrand('');
    setModel('');
    setVehicleType('Bike');
    setFormOpen(true);
  };

  const openEditModal = (c: Customer) => {
    setEditingCustomer(c);
    setName(c.name);
    setMobile(c.mobile);
    setAltMobile(c.alt_mobile || '');
    setAddress(c.address || '');
    setNotes(c.notes || '');
    setIncludeVehicle(false);
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingCustomer) {
        await apiRequest(`/api/customers/${editingCustomer.id}`, {
          method: 'PUT',
          body: JSON.stringify({ name, mobile, altMobile, address, notes }),
        });
        showToast('Customer updated', 'success');
      } else {
        const payload: Record<string, unknown> = { name, mobile, altMobile, address, notes };
        if (includeVehicle && regNo.trim()) {
          payload.vehicle = {
            registrationNumber: regNo,
            brand,
            model,
            vehicleType,
          };
        }
        await apiRequest('/api/customers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Customer registered', 'success');
      }
      setFormOpen(false);
      fetchCustomers();
    } catch (err: unknown) {
      showToast((err as Error).message || 'Could not save customer', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/customers/${deleteTarget.id}`, { method: 'DELETE' });
      showToast('Customer deleted', 'success');
      if (detail?.customer?.id === deleteTarget.id) setDetail(null);
      setDeleteTarget(null);
      fetchCustomers();
    } catch (err: unknown) {
      showToast((err as Error).message || 'Could not delete customer', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.6} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, mobile, or vehicle number"
            className="input-control pl-9"
          />
        </div>

        {canManage ? (
          <button type="button" onClick={openAddModal} className="btn-primary shrink-0">
            <UserPlus className="w-4 h-4" strokeWidth={1.75} />
            Add Customer
          </button>
        ) : null}
      </div>

      {/* Customer List */}
      {loading ? (
        <div className="surface-card p-8 text-center text-sm text-[var(--text-secondary)]">
          Loading customers...
        </div>
      ) : customers.length === 0 ? (
        <EmptyState
          icon={Users}
          title={query ? 'No matching customers' : 'No customers registered yet'}
          description={
            query
              ? 'Try another customer name, mobile number, or vehicle registration.'
              : 'Add your first customer and their two-wheeler to begin managing services and billing.'
          }
          action={
            canManage && !query ? (
              <button type="button" onClick={openAddModal} className="btn-primary">
                <Plus className="w-4 h-4" strokeWidth={1.75} />
                Add First Customer
              </button>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block surface-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs text-[var(--text-secondary)]">
                    <th className="text-left py-3 px-4 font-medium">Customer</th>
                    <th className="text-left py-3 px-4 font-medium">Mobile</th>
                    <th className="text-left py-3 px-4 font-medium">Vehicles</th>
                    <th className="text-right py-3 px-4 font-medium">Services</th>
                    <th className="text-right py-3 px-4 font-medium">Pending</th>
                    <th className="text-right py-3 px-4 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((c) => (
                    <tr
                      key={c.id}
                      className="border-b border-[var(--border-hairline)] last:border-b-0 hover:bg-[var(--bg-subtle)]/70 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => openDetail(c.id)}
                          className="text-left font-medium text-[var(--text-primary)] hover:text-[var(--accent)] bg-transparent border-0 p-0 cursor-pointer"
                        >
                          {c.name}
                        </button>
                        {c.address ? (
                          <div className="text-xs text-[var(--text-muted)] truncate max-w-xs mt-0.5">
                            {c.address}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-3 px-4 font-mono-num text-xs text-[var(--text-primary)]">
                        <div>{c.mobile}</div>
                        {c.alt_mobile ? (
                          <div className="text-[var(--text-muted)]">{c.alt_mobile}</div>
                        ) : null}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1.5">
                          {(c.vehicles || []).length > 0 ? (
                            c.vehicles!.map((v) => (
                              <RegPlate key={v.id} number={v.registration_number} size="xs" />
                            ))
                          ) : (
                            <span className="text-xs text-[var(--text-muted)]">No vehicles</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-[var(--text-secondary)]">
                        {c.service_count ?? 0}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num">
                        <span
                          className={
                            (c.pending_balance ?? 0) > 0
                              ? 'text-[var(--status-danger)] font-medium'
                              : 'text-[var(--text-muted)]'
                          }
                        >
                          {formatRupees(c.pending_balance ?? 0)}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDetail(c.id)}
                            className="btn-secondary min-h-[32px] px-2.5 text-xs"
                          >
                            <History className="w-3.5 h-3.5" strokeWidth={1.6} />
                            History
                          </button>
                          {canCreateService ? (
                            <button
                              type="button"
                              onClick={() => onStartService(c.id, c.vehicles?.[0]?.id)}
                              className="btn-secondary min-h-[32px] px-2.5 text-xs"
                            >
                              <Wrench className="w-3.5 h-3.5" strokeWidth={1.6} />
                              Service
                            </button>
                          ) : null}
                          {canManage ? (
                            <button
                              type="button"
                              onClick={() => openEditModal(c)}
                              className="btn-secondary min-h-[32px] px-2.5 text-xs"
                              title="Edit customer"
                            >
                              <Edit3 className="w-3.5 h-3.5" strokeWidth={1.6} />
                            </button>
                          ) : null}
                          {canDelete ? (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(c)}
                              className="btn-danger min-h-[32px] px-2.5 text-xs"
                              title="Delete customer"
                            >
                              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.6} />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {customers.map((c) => (
              <div key={c.id} className="surface-card p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <button
                      type="button"
                      onClick={() => openDetail(c.id)}
                      className="text-base font-semibold text-[var(--text-primary)] bg-transparent border-0 p-0 text-left cursor-pointer"
                    >
                      {c.name}
                    </button>
                    <div className="flex items-center gap-1.5 text-xs font-mono-num text-[var(--text-secondary)] mt-0.5">
                      <Phone className="w-3 h-3" strokeWidth={1.6} />
                      {c.mobile}
                    </div>
                  </div>
                  {(c.pending_balance ?? 0) > 0 ? (
                    <span className="text-xs font-mono-num font-semibold text-[var(--status-danger)]">
                      Due {formatRupees(c.pending_balance)}
                    </span>
                  ) : null}
                </div>

                {(c.vehicles || []).length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {c.vehicles!.map((v) => (
                      <div key={v.id} className="flex items-center gap-1.5">
                        <RegPlate number={v.registration_number} size="xs" />
                        <span className="text-xs text-[var(--text-secondary)]">
                          {v.brand} {v.model}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--border-hairline)]">
                  <button
                    type="button"
                    onClick={() => openDetail(c.id)}
                    className="btn-secondary flex-1 min-h-[36px] text-xs"
                  >
                    <History className="w-3.5 h-3.5" strokeWidth={1.6} />
                    History ({c.service_count ?? 0})
                  </button>
                  {canCreateService ? (
                    <button
                      type="button"
                      onClick={() => onStartService(c.id, c.vehicles?.[0]?.id)}
                      className="btn-primary flex-1 min-h-[36px] text-xs"
                    >
                      <Wrench className="w-3.5 h-3.5" strokeWidth={1.6} />
                      New Service
                    </button>
                  ) : null}
                  {canManage ? (
                    <button
                      type="button"
                      onClick={() => openEditModal(c)}
                      className="btn-secondary min-h-[36px] px-3 text-xs"
                    >
                      <Edit3 className="w-3.5 h-3.5" strokeWidth={1.6} />
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Add / Edit Customer Modal */}
      {formOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
          <form
            onSubmit={handleSave}
            className="surface-card max-w-xl w-full p-5 sm:p-6 shadow-2xl max-h-[90vh] overflow-y-auto space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-hairline)]">
              <h3 className="text-base font-semibold m-0">
                {editingCustomer ? 'Edit Customer' : 'Register New Customer'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="text-[var(--text-muted)] bg-transparent border-0 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Customer Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="input-control"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Mobile Number *
                </label>
                <input
                  type="tel"
                  required
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="input-control font-mono-num"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Alternative Mobile (optional)
                </label>
                <input
                  type="tel"
                  value={altMobile}
                  onChange={(e) => setAltMobile(e.target.value)}
                  className="input-control font-mono-num"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Address (optional)
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="input-control"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Notes (optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="input-control"
                />
              </div>
            </div>

            {!editingCustomer ? (
              <div className="pt-2 border-t border-[var(--border-hairline)] space-y-3">
                <label className="flex items-center gap-2 text-sm font-medium text-[var(--text-primary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeVehicle}
                    onChange={(e) => setIncludeVehicle(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  Register Two-Wheeler Vehicle Details
                </label>

                {includeVehicle ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 surface-subtle p-3.5">
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                        Registration Number *
                      </label>
                      <input
                        type="text"
                        required={includeVehicle}
                        value={regNo}
                        onChange={(e) => setRegNo(e.target.value.toUpperCase())}
                        placeholder="e.g. KA01AB1234"
                        className="input-control font-mono-num uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                        Vehicle Type *
                      </label>
                      <select
                        value={vehicleType}
                        onChange={(e) => setVehicleType(e.target.value as VehicleType)}
                        className="input-control"
                      >
                        <option value="Bike">Bike</option>
                        <option value="Scooty">Scooty</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                        Brand *
                      </label>
                      <input
                        type="text"
                        required={includeVehicle}
                        value={brand}
                        onChange={(e) => setBrand(e.target.value)}
                        placeholder="Honda, TVS, Bajaj, Royal Enfield"
                        className="input-control"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                        Model *
                      </label>
                      <input
                        type="text"
                        required={includeVehicle}
                        value={model}
                        onChange={(e) => setModel(e.target.value)}
                        placeholder="Activa 6G, Pulsar 150, Splendor+"
                        className="input-control"
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setFormOpen(false)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? 'Saving...' : editingCustomer ? 'Update Customer' : 'Save Customer'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Customer Complete History Drawer */}
      {(detail || loadingDetail) ? (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex justify-end"
          onClick={() => setDetail(null)}
        >
          <div
            className="w-full max-w-2xl bg-[var(--bg-surface)] h-full overflow-y-auto p-5 sm:p-6 border-l border-[var(--border-strong)] space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            {loadingDetail && !detail ? (
              <p className="text-sm text-[var(--text-secondary)]">Loading customer history...</p>
            ) : detail ? (
              <>
                <div className="flex items-start justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
                  <div>
                    <h2 className="text-lg font-semibold m-0">{detail.customer.name}</h2>
                    <div className="text-xs font-mono-num text-[var(--text-secondary)] mt-1">
                      {detail.customer.mobile}
                      {detail.customer.alt_mobile ? ` · Alt: ${detail.customer.alt_mobile}` : ''}
                    </div>
                    {detail.customer.address ? (
                      <div className="text-xs text-[var(--text-muted)] mt-1">
                        {detail.customer.address}
                      </div>
                    ) : null}
                    <div className="text-xs text-[var(--text-muted)] mt-1">
                      Registered: {formatIstDate(detail.customer.registered_at)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {canCreateService ? (
                      <button
                        type="button"
                        onClick={() => {
                          setDetail(null);
                          onStartService(detail.customer.id, detail.vehicles[0]?.id);
                        }}
                        className="btn-primary min-h-[34px] text-xs px-3"
                      >
                        <Wrench className="w-3.5 h-3.5" strokeWidth={1.75} />
                        New Service
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setDetail(null)}
                      className="text-[var(--text-muted)] bg-transparent border-0 p-1.5 cursor-pointer"
                    >
                      <X className="w-5 h-5" strokeWidth={1.5} />
                    </button>
                  </div>
                </div>

                {/* Vehicles */}
                <section className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)] flex items-center gap-1.5 m-0">
                    <Bike className="w-3.5 h-3.5" strokeWidth={1.6} /> Registered Vehicles ({detail.vehicles.length})
                  </h3>
                  {detail.vehicles.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)] m-0">No vehicles registered for this customer.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {detail.vehicles.map((v) => (
                        <div key={v.id} className="surface-subtle p-3 flex items-center justify-between gap-2">
                          <div>
                            <RegPlate number={v.registration_number} size="xs" />
                            <div className="text-xs font-medium text-[var(--text-primary)] mt-1">
                              {v.brand} {v.model}
                            </div>
                          </div>
                          <span className="text-xs text-[var(--text-secondary)]">{v.vehicle_type}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Previous Services */}
                <section className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)] flex items-center gap-1.5 m-0">
                    <Wrench className="w-3.5 h-3.5" strokeWidth={1.6} /> Service History ({detail.services.length})
                  </h3>
                  {detail.services.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)] m-0">No service jobs recorded yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {detail.services.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => {
                            setDetail(null);
                            onNavigate('services', s.id);
                          }}
                          className="w-full text-left surface-subtle p-3 hover:border-[var(--accent)] transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-mono-num font-semibold text-[var(--accent)]">
                                {s.service_code}
                              </span>
                              <RegPlate number={s.registration_number} size="xs" />
                            </div>
                            <ServiceStatusBadge status={s.status} />
                          </div>
                          <div className="text-xs text-[var(--text-primary)] mt-1.5">{s.complaint}</div>
                          <div className="text-[11px] text-[var(--text-muted)] mt-1">
                            Received {formatIstDate(s.received_at)}
                            {s.assigned_mechanic_name ? ` · Mechanic: ${s.assigned_mechanic_name}` : ''}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </section>

                {/* Invoices & Payments */}
                <section className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)] flex items-center gap-1.5 m-0">
                    <FileText className="w-3.5 h-3.5" strokeWidth={1.6} /> Invoices & Payments ({detail.invoices.length})
                  </h3>
                  {detail.invoices.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)] m-0">No invoices generated yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {detail.invoices.map((inv) => (
                        <button
                          key={inv.id}
                          type="button"
                          onClick={() => {
                            setDetail(null);
                            onNavigate('billing', inv.id);
                          }}
                          className="w-full text-left surface-subtle p-3 flex items-center justify-between gap-3 hover:border-[var(--accent)] cursor-pointer"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-mono-num font-semibold text-[var(--text-primary)]">
                                {inv.invoice_number}
                              </span>
                              <PaymentStatusBadge status={inv.payment_status} />
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                              {formatIstDate(inv.invoice_date)} · {inv.registration_number}
                            </div>
                          </div>
                          <div className="text-right font-mono-num">
                            <div className="text-sm font-semibold text-[var(--text-primary)]">
                              {formatRupees(inv.total_amount)}
                            </div>
                            {inv.balance_amount > 0 ? (
                              <div className="text-[11px] text-[var(--status-danger)]">
                                Bal: {formatRupees(inv.balance_amount)}
                              </div>
                            ) : null}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              </>
            ) : null}
          </div>
        </div>
      ) : null}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Customer"
        description={`Delete customer "${deleteTarget?.name}" and their registered vehicles? This action cannot be undone.`}
        confirmLabel="Delete"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
