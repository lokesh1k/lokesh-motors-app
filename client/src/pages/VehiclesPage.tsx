import React, { useCallback, useEffect, useState } from 'react';
import { Bike, Edit3, History, Plus, Search, Trash2, Wrench, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatIstDate, formatRupees } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import type { Customer, Invoice, ServiceJob, Vehicle, VehicleType } from '../types';
import { EmptyState } from '../components/EmptyState';
import { RegPlate } from '../components/RegPlate';
import { PaymentStatusBadge, ServiceStatusBadge } from '../components/StatusBadge';
import { ConfirmModal } from '../components/ConfirmModal';
import type { AppSection } from '../components/GlobalSearch';

interface VehicleDetail {
  vehicle: Vehicle;
  services: ServiceJob[];
  invoices: Invoice[];
}

export function VehiclesPage({
  focusId,
  onClearFocus,
  onNavigate,
  onStartService,
}: {
  focusId?: string;
  onClearFocus?: () => void;
  onNavigate: (section: AppSection, focusId?: string) => void;
  onStartService: (customerId: string, vehicleId: string) => void;
}) {
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();

  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Vehicle | null>(null);
  const [customerId, setCustomerId] = useState('');
  const [regNo, setRegNo] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>('Bike');
  const [color, setColor] = useState('');
  const [year, setYear] = useState('');
  const [saving, setSaving] = useState(false);

  const [detail, setDetail] = useState<VehicleDetail | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Vehicle | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canManage = hasPermission('manageVehicles');
  const canCreateService = hasPermission('createServices');
  const isAdmin = user?.role === 'ADMIN';

  const fetchVehicles = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (query) params.set('q', query);
      if (typeFilter) params.set('type', typeFilter);
      const res = await apiRequest<{ vehicles: Vehicle[] }>(`/api/vehicles?${params.toString()}`);
      setVehicles(res.vehicles);
    } catch (err: unknown) {
      showToast((err as Error).message || 'Failed to load vehicles', 'error');
    } finally {
      setLoading(false);
    }
  }, [query, typeFilter, showToast]);

  const fetchCustomers = useCallback(async () => {
    try {
      const res = await apiRequest<{ customers: Customer[] }>('/api/customers');
      setCustomers(res.customers);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(fetchVehicles, 150);
    return () => window.clearTimeout(t);
  }, [fetchVehicles]);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  const openDetail = useCallback(
    async (id: string) => {
      try {
        const res = await apiRequest<VehicleDetail>(`/api/vehicles/${id}`);
        setDetail(res);
      } catch (err: unknown) {
        showToast((err as Error).message || 'Failed to load vehicle history', 'error');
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

  useRealtime(['vehicle:changed', 'customer:changed', 'service:changed'], () => {
    fetchVehicles();
    fetchCustomers();
    if (detail?.vehicle?.id) {
      openDetail(detail.vehicle.id);
    }
  });

  const openAdd = () => {
    setEditing(null);
    setCustomerId(customers[0]?.id || '');
    setRegNo('');
    setBrand('');
    setModel('');
    setVehicleType('Bike');
    setColor('');
    setYear('');
    setFormOpen(true);
  };

  const openEdit = (v: Vehicle) => {
    setEditing(v);
    setCustomerId(v.customer_id);
    setRegNo(v.registration_number);
    setBrand(v.brand);
    setModel(v.model);
    setVehicleType(v.vehicle_type);
    setColor(v.color || '');
    setYear(v.year || '');
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const body = {
        customerId,
        registrationNumber: regNo,
        brand,
        model,
        vehicleType,
        color,
        year,
      };
      if (editing) {
        await apiRequest(`/api/vehicles/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        });
        showToast('Vehicle updated', 'success');
      } else {
        await apiRequest('/api/vehicles', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        showToast('Vehicle registered', 'success');
      }
      setFormOpen(false);
      fetchVehicles();
    } catch (err: unknown) {
      showToast((err as Error).message || 'Could not save vehicle', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/vehicles/${deleteTarget.id}`, { method: 'DELETE' });
      showToast('Vehicle deleted', 'success');
      if (detail?.vehicle.id === deleteTarget.id) setDetail(null);
      setDeleteTarget(null);
      fetchVehicles();
    } catch (err: unknown) {
      showToast((err as Error).message || 'Could not delete vehicle', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.6} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search registration no, brand, model, owner"
              className="input-control pl-9"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="input-control w-auto min-w-[130px]"
          >
            <option value="">All Types</option>
            <option value="Bike">Bike</option>
            <option value="Scooty">Scooty</option>
          </select>
        </div>

        {canManage ? (
          <button
            type="button"
            onClick={openAdd}
            disabled={customers.length === 0}
            title={customers.length === 0 ? 'Add a customer first' : undefined}
            className="btn-primary shrink-0"
          >
            <Plus className="w-4 h-4" strokeWidth={1.75} />
            Register Vehicle
          </button>
        ) : null}
      </div>

      {loading ? (
        <div className="surface-card p-8 text-center text-sm text-[var(--text-secondary)]">
          Loading vehicles...
        </div>
      ) : vehicles.length === 0 ? (
        <EmptyState
          icon={Bike}
          title={query || typeFilter ? 'No matching vehicles' : 'No vehicles registered yet'}
          description={
            customers.length === 0
              ? 'Register a customer first, then attach their bike or scooty.'
              : 'Add a two-wheeler vehicle to track its workshop visits and service history.'
          }
          action={
            canManage && customers.length > 0 && !query ? (
              <button type="button" onClick={openAdd} className="btn-primary">
                <Plus className="w-4 h-4" strokeWidth={1.75} />
                Register Vehicle
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {vehicles.map((v) => (
            <div key={v.id} className="surface-card p-4 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <RegPlate number={v.registration_number} size="md" />
                  <span className="text-xs px-2 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-secondary)]">
                    {v.vehicle_type}
                  </span>
                </div>
                <div>
                  <div className="text-base font-semibold text-[var(--text-primary)]">
                    {v.brand} {v.model}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Owner: <strong className="font-medium text-[var(--text-primary)]">{v.customer_name}</strong> ·{' '}
                    <span className="font-mono-num">{v.customer_mobile}</span>
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)] pt-1">
                  <span>Visits: <strong className="font-mono-num text-[var(--text-primary)]">{v.service_count ?? 0}</strong></span>
                  <span>Last visit: {v.last_service_at ? formatIstDate(v.last_service_at) : 'Never'}</span>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-[var(--border-hairline)]">
                <button
                  type="button"
                  onClick={() => openDetail(v.id)}
                  className="btn-secondary flex-1 min-h-[34px] text-xs"
                >
                  <History className="w-3.5 h-3.5" strokeWidth={1.6} />
                  History
                </button>
                {canCreateService ? (
                  <button
                    type="button"
                    onClick={() => onStartService(v.customer_id, v.id)}
                    className="btn-primary flex-1 min-h-[34px] text-xs"
                  >
                    <Wrench className="w-3.5 h-3.5" strokeWidth={1.6} />
                    Service
                  </button>
                ) : null}
                {canManage ? (
                  <button
                    type="button"
                    onClick={() => openEdit(v)}
                    className="btn-secondary min-h-[34px] px-2.5 text-xs"
                    title="Edit vehicle"
                  >
                    <Edit3 className="w-3.5 h-3.5" strokeWidth={1.6} />
                  </button>
                ) : null}
                {isAdmin ? (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(v)}
                    className="btn-danger min-h-[34px] px-2.5 text-xs"
                    title="Delete vehicle"
                  >
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.6} />
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Modal */}
      {formOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
          <form onSubmit={handleSave} className="surface-card max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-hairline)]">
              <h3 className="text-base font-semibold m-0">
                {editing ? 'Edit Vehicle' : 'Register Two-Wheeler'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="text-[var(--text-muted)] bg-transparent border-0 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Customer *
                </label>
                <select
                  required
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="input-control"
                >
                  <option value="">Select customer...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.mobile})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Registration Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={regNo}
                    onChange={(e) => setRegNo(e.target.value.toUpperCase())}
                    placeholder="KA01AB1234"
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
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Brand *
                  </label>
                  <input
                    type="text"
                    required
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder="Honda, Hero, Bajaj, TVS..."
                    className="input-control"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Model *
                  </label>
                  <input
                    type="text"
                    required
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="Activa 6G, Shine, Apache..."
                    className="input-control"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Color (optional)
                  </label>
                  <input
                    type="text"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="input-control"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Year (optional)
                  </label>
                  <input
                    type="text"
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    placeholder="2023"
                    className="input-control font-mono-num"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setFormOpen(false)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? 'Saving...' : editing ? 'Update Vehicle' : 'Register Vehicle'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Vehicle History Drawer */}
      {detail ? (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex justify-end"
          onClick={() => setDetail(null)}
        >
          <div
            className="w-full max-w-xl bg-[var(--bg-surface)] h-full overflow-y-auto p-5 sm:p-6 border-l border-[var(--border-strong)] space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
              <div>
                <RegPlate number={detail.vehicle.registration_number} size="md" />
                <h2 className="text-lg font-semibold mt-2 mb-0">
                  {detail.vehicle.brand} {detail.vehicle.model} ({detail.vehicle.vehicle_type})
                </h2>
                <div className="text-xs text-[var(--text-secondary)] mt-1">
                  Owner: {detail.vehicle.customer_name} · {detail.vehicle.customer_mobile}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="text-[var(--text-muted)] bg-transparent border-0 p-1.5 cursor-pointer"
              >
                <X className="w-5 h-5" strokeWidth={1.5} />
              </button>
            </div>

            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)] m-0">
                Service Visits ({detail.services.length})
              </h3>
              {detail.services.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] m-0">No service jobs recorded for this vehicle yet.</p>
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
                      className="w-full text-left surface-subtle p-3 hover:border-[var(--accent)] cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono-num font-semibold text-[var(--accent)]">
                          {s.service_code}
                        </span>
                        <ServiceStatusBadge status={s.status} />
                      </div>
                      <div className="text-xs text-[var(--text-primary)] mt-1">{s.complaint}</div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-1">
                        {formatIstDate(s.received_at)}
                        {s.assigned_mechanic_name ? ` · ${s.assigned_mechanic_name}` : ''}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)] m-0">
                Invoices ({detail.invoices.length})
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
                      className="w-full text-left surface-subtle p-3 flex items-center justify-between hover:border-[var(--accent)] cursor-pointer"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono-num font-semibold">{inv.invoice_number}</span>
                          <PaymentStatusBadge status={inv.payment_status} />
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                          {formatIstDate(inv.invoice_date)}
                        </div>
                      </div>
                      <span className="text-sm font-mono-num font-semibold">
                        {formatRupees(inv.total_amount)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      ) : null}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Vehicle"
        description={`Remove vehicle ${deleteTarget?.registration_number}?`}
        confirmLabel="Delete"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
