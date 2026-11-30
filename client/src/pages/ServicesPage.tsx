import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Edit3,
  FileText,
  Filter,
  MessageCircle,
  Plus,
  Search,
  Trash2,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  formatIstDateTime,
  formatRupees,
  toLocalDateTimeInputValue,
} from '../lib/format';
import { buildVehicleReadyMessage } from '../lib/whatsapp';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import {
  SERVICE_STATUSES,
  type Customer,
  type ServiceJob,
  type ServiceStatus,
  type ServiceStatusHistoryItem,
  type SparePartItem,
  type Vehicle,
} from '../types';
import { EmptyState } from '../components/EmptyState';
import { RegPlate } from '../components/RegPlate';
import { PaymentStatusBadge, ServiceStatusBadge } from '../components/StatusBadge';
import { WhatsAppModal } from '../components/WhatsAppModal';
import { ConfirmModal } from '../components/ConfirmModal';
import type { AppSection } from '../components/GlobalSearch';

interface MechanicOption {
  id: string;
  name: string;
  role: string;
}

export function ServicesPage({
  focusId,
  onClearFocus,
  prefillIntake,
  onClearPrefill,
  onNavigate,
  onGenerateInvoice,
}: {
  focusId?: string;
  onClearFocus?: () => void;
  prefillIntake?: { customerId: string; vehicleId?: string } | null;
  onClearPrefill?: () => void;
  onNavigate: (section: AppSection, focusId?: string) => void;
  onGenerateInvoice: (service: ServiceJob) => void;
}) {
  const { user, settings, hasPermission } = useAuth();
  const { showToast } = useToast();

  const [services, setServices] = useState<ServiceJob[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [mechanics, setMechanics] = useState<MechanicOption[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [mechanicFilter, setMechanicFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // Intake / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingService, setEditingService] = useState<ServiceJob | null>(null);
  const [customerId, setCustomerId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [complaint, setComplaint] = useState('');
  const [receivedAt, setReceivedAt] = useState(() => toLocalDateTimeInputValue());
  const [assignedMechanicId, setAssignedMechanicId] = useState('');
  const [assignedMechanicName, setAssignedMechanicName] = useState('');
  const [estimatedDeliveryAt, setEstimatedDeliveryAt] = useState('');
  const [odometerKm, setOdometerKm] = useState('');
  const [fuelLevel, setFuelLevel] = useState('');
  const [serviceNotes, setServiceNotes] = useState('');
  const [spareParts, setSpareParts] = useState<SparePartItem[]>([]);
  const [estimatedCost, setEstimatedCost] = useState('0');
  const [saving, setSaving] = useState(false);

  // Detail & Status Drawer
  const [detail, setDetail] = useState<{
    service: ServiceJob;
    history: ServiceStatusHistoryItem[];
  } | null>(null);
  const [nextStatus, setNextStatus] = useState<ServiceStatus>('Vehicle Received');
  const [statusNote, setStatusNote] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // WhatsApp modal
  const [waService, setWaService] = useState<ServiceJob | null>(null);

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<ServiceJob | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canCreate = hasPermission('createServices');
  const canUpdateStatus = hasPermission('updateServiceStatus');
  const canBill = hasPermission('manageBilling');
  const canWhatsapp = hasPermission('sendWhatsapp');
  const isAdmin = user?.role === 'ADMIN';

  const fetchServices = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (query) params.set('q', query);
      if (statusFilter) params.set('status', statusFilter);
      if (mechanicFilter) params.set('mechanic', mechanicFilter);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      const res = await apiRequest<{ services: ServiceJob[] }>(`/api/services?${params.toString()}`);
      setServices(res.services);
    } catch (err: unknown) {
      showToast((err as Error).message || 'Failed to load service records', 'error');
    } finally {
      setLoading(false);
    }
  }, [query, statusFilter, mechanicFilter, dateFrom, dateTo, showToast]);

  const fetchLookupData = useCallback(async () => {
    try {
      const [cRes, vRes, mRes] = await Promise.all([
        apiRequest<{ customers: Customer[] }>('/api/customers'),
        apiRequest<{ vehicles: Vehicle[] }>('/api/vehicles'),
        apiRequest<{ mechanics: MechanicOption[] }>('/api/services/mechanics'),
      ]);
      setCustomers(cRes.customers);
      setVehicles(vRes.vehicles);
      setMechanics(mRes.mechanics);
    } catch {
      // ignore if restricted
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(fetchServices, 150);
    return () => window.clearTimeout(t);
  }, [fetchServices]);

  useEffect(() => {
    fetchLookupData();
  }, [fetchLookupData]);

  const openDetail = useCallback(
    async (id: string) => {
      try {
        const res = await apiRequest<{
          service: ServiceJob;
          history: ServiceStatusHistoryItem[];
        }>(`/api/services/${id}`);
        setDetail(res);
        setNextStatus(res.service.status);
        setStatusNote('');
      } catch (err: unknown) {
        showToast((err as Error).message || 'Failed to load service details', 'error');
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

  useEffect(() => {
    if (prefillIntake) {
      setEditingService(null);
      setCustomerId(prefillIntake.customerId);
      const customerVehicles = vehicles.filter((v) => v.customer_id === prefillIntake.customerId);
      setVehicleId(prefillIntake.vehicleId || customerVehicles[0]?.id || '');
      setComplaint('');
      setReceivedAt(toLocalDateTimeInputValue());
      setAssignedMechanicId('');
      setAssignedMechanicName('');
      const defaultHours = settings?.preferences?.defaultEstimatedHours || 4;
      setEstimatedDeliveryAt(
        toLocalDateTimeInputValue(new Date(Date.now() + defaultHours * 3600000).toISOString()),
      );
      setOdometerKm('');
      setFuelLevel('');
      setServiceNotes('');
      setSpareParts([]);
      setEstimatedCost('0');
      setFormOpen(true);
      onClearPrefill?.();
    }
  }, [prefillIntake, vehicles, settings?.preferences?.defaultEstimatedHours, onClearPrefill]);

  useRealtime(['service:changed', 'invoice:changed', 'customer:changed', 'vehicle:changed'], () => {
    fetchServices();
    fetchLookupData();
    if (detail?.service.id) {
      openDetail(detail.service.id);
    }
  });

  const openIntakeModal = () => {
    setEditingService(null);
    const firstCust = customers[0]?.id || '';
    setCustomerId(firstCust);
    const firstVeh = vehicles.find((v) => v.customer_id === firstCust)?.id || '';
    setVehicleId(firstVeh);
    setComplaint('');
    setReceivedAt(toLocalDateTimeInputValue());
    setAssignedMechanicId('');
    setAssignedMechanicName('');
    const defaultHours = settings?.preferences?.defaultEstimatedHours || 4;
    setEstimatedDeliveryAt(
      toLocalDateTimeInputValue(new Date(Date.now() + defaultHours * 3600000).toISOString()),
    );
    setOdometerKm('');
    setFuelLevel('');
    setServiceNotes('');
    setSpareParts([]);
    setEstimatedCost('0');
    setFormOpen(true);
  };

  const openEditModal = (s: ServiceJob) => {
    setEditingService(s);
    setCustomerId(s.customer_id);
    setVehicleId(s.vehicle_id);
    setComplaint(s.complaint);
    setReceivedAt(toLocalDateTimeInputValue(s.received_at));
    setAssignedMechanicId(s.assigned_mechanic_id || '');
    setAssignedMechanicName(s.assigned_mechanic_name || '');
    setEstimatedDeliveryAt(
      s.estimated_delivery_at ? toLocalDateTimeInputValue(s.estimated_delivery_at) : '',
    );
    setOdometerKm(s.odometer_km || '');
    setFuelLevel(s.fuel_level || '');
    setServiceNotes(s.service_notes || '');
    setSpareParts(s.spare_parts || []);
    setEstimatedCost(String(s.estimated_cost || 0));
    setFormOpen(true);
  };

  const handleCustomerSelect = (nextCid: string) => {
    setCustomerId(nextCid);
    const matching = vehicles.filter((v) => v.customer_id === nextCid);
    setVehicleId(matching[0]?.id || '');
  };

  const addSparePartRow = () => {
    setSpareParts((prev) => [...prev, { name: '', qty: 1, unitPrice: 0 }]);
  };

  const updateSparePart = (idx: number, patch: Partial<SparePartItem>) => {
    setSpareParts((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const removeSparePart = (idx: number) => {
    setSpareParts((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const cleanParts = spareParts.filter((p) => p.name.trim().length > 0);
    try {
      if (editingService) {
        await apiRequest(`/api/services/${editingService.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            complaint,
            assignedMechanicId: assignedMechanicId || null,
            assignedMechanicName,
            estimatedDeliveryAt: estimatedDeliveryAt || null,
            odometerKm,
            fuelLevel,
            serviceNotes,
            spareParts: cleanParts,
            estimatedCost: Number(estimatedCost || 0),
          }),
        });
        showToast('Service job updated', 'success');
      } else {
        await apiRequest('/api/services', {
          method: 'POST',
          body: JSON.stringify({
            customerId,
            vehicleId,
            complaint,
            receivedAt: receivedAt ? new Date(receivedAt).toISOString() : undefined,
            assignedMechanicId: assignedMechanicId || null,
            assignedMechanicName,
            estimatedDeliveryAt: estimatedDeliveryAt
              ? new Date(estimatedDeliveryAt).toISOString()
              : null,
            odometerKm,
            fuelLevel,
            serviceNotes,
            spareParts: cleanParts,
            estimatedCost: Number(estimatedCost || 0),
          }),
        });
        showToast('Vehicle service registered', 'success');
      }
      setFormOpen(false);
      fetchServices();
    } catch (err: unknown) {
      showToast((err as Error).message || 'Could not save service record', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setUpdatingStatus(true);
    try {
      await apiRequest(`/api/services/${detail.service.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, note: statusNote }),
      });
      showToast(`Status updated to ${nextStatus}`, 'success');
      setStatusNote('');
      await openDetail(detail.service.id);
      fetchServices();
    } catch (err: unknown) {
      showToast((err as Error).message || 'Failed to update status', 'error');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/services/${deleteTarget.id}`, { method: 'DELETE' });
      showToast('Service record deleted', 'success');
      if (detail?.service.id === deleteTarget.id) setDetail(null);
      setDeleteTarget(null);
      fetchServices();
    } catch (err: unknown) {
      showToast((err as Error).message || 'Could not delete service record', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const customerVehicles = vehicles.filter((v) => v.customer_id === customerId);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap gap-2">
          <div className="relative flex-1 min-w-[210px] max-w-md">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.6} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search SRV ID, reg no, customer, complaint"
              className="input-control pl-9"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="input-control w-auto min-w-[175px]"
          >
            <option value="">All Statuses</option>
            {SERVICE_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className="btn-secondary text-xs"
          >
            <Filter className="w-3.5 h-3.5" strokeWidth={1.6} />
            Filters
          </button>
        </div>

        {canCreate ? (
          <button
            type="button"
            onClick={openIntakeModal}
            disabled={vehicles.length === 0}
            title={vehicles.length === 0 ? 'Register a customer & vehicle first' : undefined}
            className="btn-primary shrink-0"
          >
            <Plus className="w-4 h-4" strokeWidth={1.75} />
            Register Service
          </button>
        ) : null}
      </div>

      {showFilters ? (
        <div className="surface-card p-3.5 grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">Mechanic</label>
            <input
              type="text"
              value={mechanicFilter}
              onChange={(e) => setMechanicFilter(e.target.value)}
              placeholder="Filter mechanic name"
              className="input-control"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">Received From</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="input-control"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">Received To</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="input-control"
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={() => {
                setStatusFilter('');
                setMechanicFilter('');
                setDateFrom('');
                setDateTo('');
                setQuery('');
              }}
              className="btn-secondary w-full text-xs"
            >
              Reset Filters
            </button>
          </div>
        </div>
      ) : null}

      {/* List */}
      {loading ? (
        <div className="surface-card p-8 text-center text-sm text-[var(--text-secondary)]">
          Loading service jobs...
        </div>
      ) : services.length === 0 ? (
        <EmptyState
          icon={Wrench}
          title={query || statusFilter || mechanicFilter || dateFrom || dateTo ? 'No matching service jobs' : 'No vehicles in service yet'}
          description={
            vehicles.length === 0
              ? 'First register a customer and their two-wheeler, then intake vehicles for servicing.'
              : 'Create a service job card when a customer leaves their bike or scooty at the shop.'
          }
          action={
            canCreate && vehicles.length > 0 && !query && !statusFilter ? (
              <button type="button" onClick={openIntakeModal} className="btn-primary">
                <Plus className="w-4 h-4" strokeWidth={1.75} />
                Register First Service
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {services.map((s) => (
            <div
              key={s.id}
              className="surface-card p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-2 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openDetail(s.id)}
                    className="font-mono-num text-xs font-semibold text-[var(--accent)] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                  >
                    {s.service_code}
                  </button>
                  <RegPlate number={s.registration_number} size="xs" />
                  <ServiceStatusBadge status={s.status} />
                  {s.invoice_number ? (
                    <span className="inline-flex items-center gap-1.5 text-xs">
                      <span className="font-mono-num text-[var(--text-secondary)]">{s.invoice_number}</span>
                      {s.invoice_payment_status ? (
                        <PaymentStatusBadge status={s.invoice_payment_status} />
                      ) : null}
                    </span>
                  ) : null}
                </div>

                <div>
                  <div className="text-sm font-semibold text-[var(--text-primary)]">
                    {s.customer_name} · <span className="font-mono-num font-normal text-xs">{s.customer_mobile}</span> ·{' '}
                    <span className="font-normal text-[var(--text-secondary)]">
                      {s.brand} {s.model}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--text-secondary)] mt-0.5 mb-0 line-clamp-2">
                    {s.complaint}
                  </p>
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" strokeWidth={1.5} />
                    In: {formatIstDateTime(s.received_at)}
                  </span>
                  {s.assigned_mechanic_name ? (
                    <span className="inline-flex items-center gap-1">
                      <UserCheck className="w-3.5 h-3.5" strokeWidth={1.5} />
                      Mechanic: {s.assigned_mechanic_name}
                    </span>
                  ) : null}
                  {s.estimated_delivery_at ? (
                    <span>Est. Delivery: {formatIstDateTime(s.estimated_delivery_at)}</span>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openDetail(s.id)}
                  className="btn-secondary min-h-[36px] text-xs"
                >
                  Track / Update
                </button>

                {canWhatsapp && s.status === 'Ready for Delivery' ? (
                  <button
                    type="button"
                    onClick={() => setWaService(s)}
                    className="btn-secondary min-h-[36px] text-xs text-emerald-700 dark:text-emerald-400"
                  >
                    <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                    Notify Ready
                  </button>
                ) : null}

                {s.invoice_id && canBill ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('billing', s.invoice_id!)}
                    className="btn-secondary min-h-[36px] text-xs"
                  >
                    <FileText className="w-3.5 h-3.5" strokeWidth={1.6} />
                    View Bill
                  </button>
                ) : canBill ? (
                  <button
                    type="button"
                    onClick={() => onGenerateInvoice(s)}
                    className="btn-primary min-h-[36px] text-xs"
                  >
                    <FileText className="w-3.5 h-3.5" strokeWidth={1.6} />
                    Create Bill
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Intake / Edit Modal */}
      {formOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
          <form
            onSubmit={handleSave}
            className="surface-card max-w-2xl w-full p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-hairline)]">
              <h3 className="text-base font-semibold m-0">
                {editingService
                  ? `Edit Service ${editingService.service_code}`
                  : 'Register Vehicle Service Intake'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="text-[var(--text-muted)] bg-transparent border-0 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>

            {!editingService ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Customer *
                  </label>
                  <select
                    required
                    value={customerId}
                    onChange={(e) => handleCustomerSelect(e.target.value)}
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

                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Vehicle *
                  </label>
                  <select
                    required
                    value={vehicleId}
                    onChange={(e) => setVehicleId(e.target.value)}
                    className="input-control"
                  >
                    <option value="">Select vehicle...</option>
                    {customerVehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.registration_number} — {v.brand} {v.model}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : null}

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Vehicle Problem / Complaint *
              </label>
              <textarea
                required
                rows={2}
                value={complaint}
                onChange={(e) => setComplaint(e.target.value)}
                placeholder="Describe engine noise, brake check, oil service, clutch issue, etc."
                className="input-control resize-y"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {!editingService ? (
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Date & Time Received
                  </label>
                  <input
                    type="datetime-local"
                    value={receivedAt}
                    onChange={(e) => setReceivedAt(e.target.value)}
                    className="input-control"
                  />
                </div>
              ) : null}
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Estimated Delivery
                </label>
                <input
                  type="datetime-local"
                  value={estimatedDeliveryAt}
                  onChange={(e) => setEstimatedDeliveryAt(e.target.value)}
                  className="input-control"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Assigned Mechanic
                </label>
                <select
                  value={assignedMechanicId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setAssignedMechanicId(id);
                    const found = mechanics.find((m) => m.id === id);
                    if (found) setAssignedMechanicName(found.name);
                  }}
                  className="input-control"
                >
                  <option value="">Custom / Unassigned</option>
                  {mechanics.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.role})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Mechanic Name (display)
                </label>
                <input
                  type="text"
                  value={assignedMechanicName}
                  onChange={(e) => setAssignedMechanicName(e.target.value)}
                  placeholder="Mechanic name"
                  className="input-control"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Odometer (km)
                </label>
                <input
                  type="text"
                  value={odometerKm}
                  onChange={(e) => setOdometerKm(e.target.value)}
                  className="input-control font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Estimated Cost (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={estimatedCost}
                  onChange={(e) => setEstimatedCost(e.target.value)}
                  className="input-control font-mono-num"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Service Notes
              </label>
              <textarea
                rows={2}
                value={serviceNotes}
                onChange={(e) => setServiceNotes(e.target.value)}
                className="input-control resize-y"
              />
            </div>

            {/* Spare parts required */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  Spare Parts Required
                </label>
                <button
                  type="button"
                  onClick={addSparePartRow}
                  className="btn-secondary min-h-[30px] px-2.5 text-xs"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={1.6} />
                  Add Part
                </button>
              </div>
              {spareParts.length > 0 ? (
                <div className="space-y-2">
                  {spareParts.map((part, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        placeholder="Part name"
                        value={part.name}
                        onChange={(e) => updateSparePart(idx, { name: e.target.value })}
                        className="input-control col-span-6"
                      />
                      <input
                        type="number"
                        min={0.1}
                        step="any"
                        placeholder="Qty"
                        value={part.qty}
                        onChange={(e) => updateSparePart(idx, { qty: Number(e.target.value) })}
                        className="input-control col-span-2 font-mono-num"
                      />
                      <input
                        type="number"
                        min={0}
                        step="any"
                        placeholder="Price ₹"
                        value={part.unitPrice}
                        onChange={(e) =>
                          updateSparePart(idx, { unitPrice: Number(e.target.value) })
                        }
                        className="input-control col-span-3 font-mono-num"
                      />
                      <button
                        type="button"
                        onClick={() => removeSparePart(idx)}
                        className="col-span-1 text-[var(--status-danger)] bg-transparent border-0 p-1 cursor-pointer flex justify-center"
                      >
                        <X className="w-4 h-4" strokeWidth={1.5} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setFormOpen(false)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? 'Saving...' : editingService ? 'Update Service' : 'Register Service'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Detail & Status Tracking Drawer */}
      {detail ? (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex justify-end"
          onClick={() => setDetail(null)}
        >
          <div
            className="w-full max-w-2xl bg-[var(--bg-surface)] h-full overflow-y-auto p-5 sm:p-6 border-l border-[var(--border-strong)] space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="font-mono-num text-sm font-semibold text-[var(--accent)]">
                    {detail.service.service_code}
                  </span>
                  <RegPlate number={detail.service.registration_number} size="sm" />
                  <ServiceStatusBadge status={detail.service.status} />
                </div>
                <h2 className="text-lg font-semibold mt-2 mb-0">
                  {detail.service.brand} {detail.service.model} ({detail.service.vehicle_type})
                </h2>
                <div className="text-xs text-[var(--text-secondary)] mt-1">
                  {detail.service.customer_name} ·{' '}
                  <span className="font-mono-num">{detail.service.customer_mobile}</span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {canUpdateStatus || canCreate ? (
                  <button
                    type="button"
                    onClick={() => openEditModal(detail.service)}
                    className="btn-secondary min-h-[34px] px-2.5 text-xs"
                  >
                    <Edit3 className="w-3.5 h-3.5" strokeWidth={1.6} />
                    Edit
                  </button>
                ) : null}
                {isAdmin && !detail.service.invoice_id ? (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(detail.service)}
                    className="btn-danger min-h-[34px] px-2.5 text-xs"
                  >
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.6} />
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

            {/* Quick Actions */}
            <div className="flex flex-wrap gap-2">
              {canWhatsapp ? (
                <button
                  type="button"
                  onClick={() => setWaService(detail.service)}
                  className="btn-secondary text-xs text-emerald-700 dark:text-emerald-400"
                >
                  <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
                  Notify Customer via WhatsApp
                </button>
              ) : null}
              {detail.service.invoice_id && canBill ? (
                <button
                  type="button"
                  onClick={() => {
                    const invId = detail.service.invoice_id!;
                    setDetail(null);
                    onNavigate('billing', invId);
                  }}
                  className="btn-primary text-xs"
                >
                  <FileText className="w-4 h-4" strokeWidth={1.75} />
                  Open Invoice {detail.service.invoice_number}
                </button>
              ) : canBill ? (
                <button
                  type="button"
                  onClick={() => {
                    const svc = detail.service;
                    setDetail(null);
                    onGenerateInvoice(svc);
                  }}
                  className="btn-primary text-xs"
                >
                  <FileText className="w-4 h-4" strokeWidth={1.75} />
                  Generate Invoice
                </button>
              ) : null}
            </div>

            {/* Complaint & Info */}
            <div className="surface-subtle p-4 space-y-2 text-sm">
              <div>
                <span className="text-xs text-[var(--text-muted)]">Problem / Complaint</span>
                <p className="text-[var(--text-primary)] mt-0.5 mb-0">{detail.service.complaint}</p>
              </div>
              {detail.service.service_notes ? (
                <div>
                  <span className="text-xs text-[var(--text-muted)]">Workshop Notes</span>
                  <p className="text-[var(--text-secondary)] mt-0.5 mb-0 text-xs">
                    {detail.service.service_notes}
                  </p>
                </div>
              ) : null}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-[var(--border-hairline)] text-xs">
                <div>
                  <div className="text-[var(--text-muted)]">Received</div>
                  <div className="font-mono-num">{formatIstDateTime(detail.service.received_at)}</div>
                </div>
                <div>
                  <div className="text-[var(--text-muted)]">Mechanic</div>
                  <div>{detail.service.assigned_mechanic_name || 'Unassigned'}</div>
                </div>
                <div>
                  <div className="text-[var(--text-muted)]">Estimated Cost</div>
                  <div className="font-mono-num">{formatRupees(detail.service.estimated_cost)}</div>
                </div>
              </div>
            </div>

            {/* Spare parts */}
            {detail.service.spare_parts.length > 0 ? (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)] m-0">
                  Spare Parts Listed
                </h3>
                <div className="surface-subtle divide-y divide-[var(--border-hairline)]">
                  {detail.service.spare_parts.map((p, idx) => (
                    <div key={idx} className="px-3 py-2 flex items-center justify-between text-xs">
                      <span>
                        {p.name} <span className="text-[var(--text-muted)]">× {p.qty}</span>
                      </span>
                      <span className="font-mono-num font-medium">
                        {formatRupees(p.qty * p.unitPrice)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Update Service Status */}
            {canUpdateStatus ? (
              <form onSubmit={handleStatusUpdate} className="surface-card p-4 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)] m-0">
                  Update Service Status
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <select
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value as ServiceStatus)}
                    className="input-control"
                  >
                    {SERVICE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={statusNote}
                    onChange={(e) => setStatusNote(e.target.value)}
                    placeholder="Optional status note"
                    className="input-control"
                  />
                </div>
                <button
                  type="submit"
                  disabled={updatingStatus || nextStatus === detail.service.status}
                  className="btn-primary text-xs w-full sm:w-auto"
                >
                  {updatingStatus ? 'Updating...' : 'Save Status Change'}
                </button>
              </form>
            ) : null}

            {/* Status Timeline */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)] m-0">
                Status History & Timestamps
              </h3>
              <div className="space-y-2">
                {detail.history.map((h) => (
                  <div
                    key={h.id}
                    className="surface-subtle px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-medium text-[var(--text-primary)]">{h.to_status}</div>
                      {h.note ? (
                        <div className="text-[var(--text-secondary)] mt-0.5">{h.note}</div>
                      ) : null}
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        By {h.changed_by_name}
                      </div>
                    </div>
                    <span className="font-mono-num text-[11px] text-[var(--text-muted)] shrink-0">
                      {formatIstDateTime(h.changed_at)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <WhatsAppModal
        open={Boolean(waService)}
        customerName={waService?.customer_name || ''}
        mobile={waService?.customer_mobile || ''}
        initialMessage={
          waService ? buildVehicleReadyMessage({ service: waService, settings }) : ''
        }
        title="Notify Customer on WhatsApp"
        onClose={() => setWaService(null)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Service Job"
        description={`Delete service record ${deleteTarget?.service_code}?`}
        confirmLabel="Delete"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
