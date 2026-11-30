import React, { useCallback, useEffect, useState } from 'react';
import {
  CreditCard,
  Download,
  Edit3,
  FileText,
  History,
  MessageCircle,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatIstDate, formatIstDateTime, formatRupees } from '../lib/format';
import { buildInvoiceShareMessage } from '../lib/whatsapp';
import { downloadInvoicePdf } from '../lib/export';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import type {
  Customer,
  Invoice,
  InvoiceAuditEntry,
  PaymentMethod,
  PaymentRecord,
  ServiceJob,
  SparePartItem,
  Vehicle,
} from '../types';
import { EmptyState } from '../components/EmptyState';
import { RegPlate } from '../components/RegPlate';
import { PaymentStatusBadge } from '../components/StatusBadge';
import { InvoicePrintView } from '../components/InvoicePrintView';
import { WhatsAppModal } from '../components/WhatsAppModal';
import { ConfirmModal } from '../components/ConfirmModal';
import type { AppSection } from '../components/GlobalSearch';

interface InvoiceDetailResponse {
  invoice: Invoice;
  payments: PaymentRecord[];
  auditHistory: InvoiceAuditEntry[];
}

export function BillingPage({
  focusId,
  onClearFocus,
  prefillService,
  onClearPrefill,
  onNavigate,
}: {
  focusId?: string;
  onClearFocus?: () => void;
  prefillService?: ServiceJob | null;
  onClearPrefill?: () => void;
  onNavigate: (section: AppSection, focusId?: string) => void;
}) {
  const { user, settings, hasPermission } = useAuth();
  const { showToast } = useToast();

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Create / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [linkedServiceId, setLinkedServiceId] = useState<string | null>(null);
  const [customerId, setCustomerId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [serviceDescription, setServiceDescription] = useState('');
  const [spareParts, setSpareParts] = useState<SparePartItem[]>([]);
  const [labourCharges, setLabourCharges] = useState('0');
  const [additionalCharges, setAdditionalCharges] = useState('0');
  const [additionalChargesNote, setAdditionalChargesNote] = useState('');
  const [discount, setDiscount] = useState('0');
  const [advancePayment, setAdvancePayment] = useState('0');
  const [advanceMethod, setAdvanceMethod] = useState<PaymentMethod>('Cash');
  const [advanceReference, setAdvanceReference] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [editReason, setEditReason] = useState('');
  const [saving, setSaving] = useState(false);

  // Invoice View & Print Drawer
  const [detail, setDetail] = useState<InvoiceDetailResponse | null>(null);
  const [showAudit, setShowAudit] = useState(false);
  const [waInvoice, setWaInvoice] = useState<Invoice | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canCreate = hasPermission('manageBilling');
  const canEdit = hasPermission('editInvoices');
  const canPay = hasPermission('managePayments');
  const canWhatsapp = hasPermission('sendWhatsapp');
  const isAdmin = user?.role === 'ADMIN';

  const fetchInvoices = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (query) params.set('q', query);
      if (statusFilter) params.set('paymentStatus', statusFilter);
      const res = await apiRequest<{ invoices: Invoice[] }>(`/api/invoices?${params.toString()}`);
      setInvoices(res.invoices);
    } catch (err: unknown) {
      showToast((err as Error).message || 'Failed to load invoices', 'error');
    } finally {
      setLoading(false);
    }
  }, [query, statusFilter, showToast]);

  const fetchLookups = useCallback(async () => {
    try {
      const [cRes, vRes] = await Promise.all([
        apiRequest<{ customers: Customer[] }>('/api/customers'),
        apiRequest<{ vehicles: Vehicle[] }>('/api/vehicles'),
      ]);
      setCustomers(cRes.customers);
      setVehicles(vRes.vehicles);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(fetchInvoices, 150);
    return () => window.clearTimeout(t);
  }, [fetchInvoices]);

  useEffect(() => {
    fetchLookups();
  }, [fetchLookups]);

  const openDetail = useCallback(
    async (id: string) => {
      try {
        const res = await apiRequest<InvoiceDetailResponse>(`/api/invoices/${id}`);
        setDetail(res);
        setShowAudit(false);
      } catch (err: unknown) {
        showToast((err as Error).message || 'Failed to load invoice', 'error');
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
    if (prefillService) {
      setEditingInvoice(null);
      setLinkedServiceId(prefillService.id);
      setCustomerId(prefillService.customer_id);
      setVehicleId(prefillService.vehicle_id);
      setServiceDescription(
        `${prefillService.complaint}${prefillService.service_notes ? ` — ${prefillService.service_notes}` : ''}`,
      );
      setSpareParts(prefillService.spare_parts || []);
      setLabourCharges('0');
      setAdditionalCharges('0');
      setAdditionalChargesNote('');
      setDiscount('0');
      setAdvancePayment('0');
      setAdvanceMethod('Cash');
      setAdvanceReference('');
      setInvoiceDate(new Date().toISOString().slice(0, 10));
      setNotes(settings?.preferences?.defaultLabourNote || '');
      setEditReason('');
      setFormOpen(true);
      onClearPrefill?.();
    }
  }, [prefillService, settings?.preferences?.defaultLabourNote, onClearPrefill]);

  useRealtime(['invoice:changed', 'payment:changed', 'settings:updated'], () => {
    fetchInvoices();
    if (detail?.invoice.id) {
      openDetail(detail.invoice.id);
    }
  });

  const openCreateModal = () => {
    setEditingInvoice(null);
    setLinkedServiceId(null);
    const firstCust = customers[0]?.id || '';
    setCustomerId(firstCust);
    setVehicleId(vehicles.find((v) => v.customer_id === firstCust)?.id || '');
    setServiceDescription('');
    setSpareParts([]);
    setLabourCharges('0');
    setAdditionalCharges('0');
    setAdditionalChargesNote('');
    setDiscount('0');
    setAdvancePayment('0');
    setAdvanceMethod('Cash');
    setAdvanceReference('');
    setInvoiceDate(new Date().toISOString().slice(0, 10));
    setNotes('');
    setEditReason('');
    setFormOpen(true);
  };

  const openEditModal = (inv: Invoice) => {
    setEditingInvoice(inv);
    setLinkedServiceId(inv.service_id);
    setCustomerId(inv.customer_id);
    setVehicleId(inv.vehicle_id);
    setServiceDescription(inv.service_description);
    setSpareParts(inv.spare_parts || []);
    setLabourCharges(String(inv.labour_charges));
    setAdditionalCharges(String(inv.additional_charges));
    setAdditionalChargesNote(inv.additional_charges_note || '');
    setDiscount(String(inv.discount));
    setAdvancePayment(String(inv.paid_amount));
    setInvoiceDate(String(inv.invoice_date).slice(0, 10));
    setNotes(inv.notes || '');
    setEditReason('');
    setFormOpen(true);
  };

  const partsSum = spareParts.reduce(
    (sum, p) => sum + (Number(p.qty) || 0) * (Number(p.unitPrice) || 0),
    0,
  );
  const grossTotal =
    partsSum +
    (Number(labourCharges) || 0) +
    (Number(additionalCharges) || 0);
  const netTotal = Math.max(0, grossTotal - (Number(discount) || 0));
  const previewPaid = editingInvoice
    ? editingInvoice.paid_amount
    : Math.min(netTotal, Math.max(0, Number(advancePayment) || 0));
  const previewBalance = Math.max(0, netTotal - previewPaid);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const cleanParts = spareParts.filter((p) => p.name.trim().length > 0);
    try {
      if (editingInvoice) {
        await apiRequest(`/api/invoices/${editingInvoice.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            serviceDescription,
            spareParts: cleanParts,
            labourCharges: Number(labourCharges || 0),
            additionalCharges: Number(additionalCharges || 0),
            additionalChargesNote,
            discount: Number(discount || 0),
            invoiceDate: new Date(invoiceDate).toISOString(),
            notes,
            editReason,
          }),
        });
        showToast('Invoice updated and logged in audit history', 'success');
        openDetail(editingInvoice.id);
      } else {
        const res = await apiRequest<{ invoice: Invoice }>('/api/invoices', {
          method: 'POST',
          body: JSON.stringify({
            serviceId: linkedServiceId,
            customerId,
            vehicleId,
            serviceDescription,
            spareParts: cleanParts,
            labourCharges: Number(labourCharges || 0),
            additionalCharges: Number(additionalCharges || 0),
            additionalChargesNote,
            discount: Number(discount || 0),
            advancePayment: Number(advancePayment || 0),
            advanceMethod,
            advanceReference,
            invoiceDate: new Date(invoiceDate).toISOString(),
            notes,
          }),
        });
        showToast(`Invoice ${res.invoice.invoice_number} generated`, 'success');
        openDetail(res.invoice.id);
      }
      setFormOpen(false);
      fetchInvoices();
    } catch (err: unknown) {
      showToast((err as Error).message || 'Could not save invoice', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/invoices/${deleteTarget.id}`, { method: 'DELETE' });
      showToast('Invoice deleted', 'success');
      if (detail?.invoice.id === deleteTarget.id) setDetail(null);
      setDeleteTarget(null);
      fetchInvoices();
    } catch (err: unknown) {
      showToast((err as Error).message || 'Could not delete invoice', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const customerVehicles = vehicles.filter((v) => v.customer_id === customerId);

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.6} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search invoice no, customer, mobile, vehicle"
              className="input-control pl-9"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="input-control w-auto min-w-[140px]"
          >
            <option value="">All Bills</option>
            <option value="Unpaid">Unpaid</option>
            <option value="Partial">Partial</option>
            <option value="Paid">Paid</option>
          </select>
        </div>

        {canCreate ? (
          <button
            type="button"
            onClick={openCreateModal}
            disabled={vehicles.length === 0}
            className="btn-primary shrink-0"
          >
            <Plus className="w-4 h-4" strokeWidth={1.75} />
            Generate Invoice
          </button>
        ) : null}
      </div>

      {loading ? (
        <div className="surface-card p-8 text-center text-sm text-[var(--text-secondary)]">
          Loading invoices...
        </div>
      ) : invoices.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={query || statusFilter ? 'No matching invoices' : 'No invoices generated yet'}
          description="Generate an invoice from a completed service job or create a direct bill."
          action={
            canCreate && vehicles.length > 0 && !query && !statusFilter ? (
              <button type="button" onClick={openCreateModal} className="btn-primary">
                <Plus className="w-4 h-4" strokeWidth={1.75} />
                Create First Invoice
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="no-print space-y-3">
          {invoices.map((inv) => (
            <div
              key={inv.id}
              className="surface-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openDetail(inv.id)}
                    className="font-mono-num text-sm font-semibold text-[var(--accent)] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                  >
                    {inv.invoice_number}
                  </button>
                  <RegPlate number={inv.registration_number} size="xs" />
                  <PaymentStatusBadge status={inv.payment_status} />
                </div>
                <div className="text-sm font-medium text-[var(--text-primary)]">
                  {inv.customer_name} ·{' '}
                  <span className="font-mono-num text-xs text-[var(--text-secondary)]">
                    {inv.customer_mobile}
                  </span>
                </div>
                <div className="text-xs text-[var(--text-muted)]">
                  Date: {formatIstDate(inv.invoice_date)}
                  {inv.service_code ? ` · Job ${inv.service_code}` : ''}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-4">
                <div className="text-left sm:text-right font-mono-num">
                  <div className="text-base font-semibold text-[var(--text-primary)]">
                    {formatRupees(inv.total_amount)}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    {inv.balance_amount > 0 ? (
                      <span className="text-[var(--status-danger)]">
                        Balance: {formatRupees(inv.balance_amount)}
                      </span>
                    ) : (
                      <span className="text-[var(--status-success)]">Settled</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openDetail(inv.id)}
                    className="btn-secondary min-h-[34px] text-xs px-3"
                  >
                    View / Print
                  </button>
                  {canWhatsapp ? (
                    <button
                      type="button"
                      onClick={() => setWaInvoice(inv)}
                      className="btn-secondary min-h-[34px] px-2.5 text-xs text-emerald-700 dark:text-emerald-400"
                      title="Share via WhatsApp"
                    >
                      <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Invoice Modal */}
      {formOpen ? (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
          <form
            onSubmit={handleSave}
            className="surface-card max-w-3xl w-full p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-hairline)]">
              <h3 className="text-base font-semibold m-0">
                {editingInvoice ? `Edit Invoice ${editingInvoice.invoice_number}` : 'Generate Service Invoice'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="text-[var(--text-muted)] bg-transparent border-0 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>

            {!editingInvoice ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Customer *
                  </label>
                  <select
                    required
                    value={customerId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      setCustomerId(cid);
                      setVehicleId(vehicles.find((v) => v.customer_id === cid)?.id || '');
                    }}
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
                        {v.registration_number} ({v.brand} {v.model})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Invoice Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                    className="input-control"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Invoice Date *
                </label>
                <input
                  type="date"
                  required
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  className="input-control max-w-xs"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Service Description *
              </label>
              <textarea
                required
                rows={2}
                value={serviceDescription}
                onChange={(e) => setServiceDescription(e.target.value)}
                placeholder="Periodic service, engine oil replacement, brake pad service..."
                className="input-control resize-y"
              />
            </div>

            {/* Spare Parts */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  Spare Parts & Prices (₹)
                </label>
                <button
                  type="button"
                  onClick={() => setSpareParts((p) => [...p, { name: '', qty: 1, unitPrice: 0 }])}
                  className="btn-secondary min-h-[30px] px-2.5 text-xs"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={1.6} />
                  Add Spare Part
                </button>
              </div>
              {spareParts.map((part, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    placeholder="Part name"
                    value={part.name}
                    onChange={(e) =>
                      setSpareParts((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)),
                      )
                    }
                    className="input-control col-span-5"
                  />
                  <input
                    type="number"
                    min={0.1}
                    step="any"
                    placeholder="Qty"
                    value={part.qty}
                    onChange={(e) =>
                      setSpareParts((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) } : x)),
                      )
                    }
                    className="input-control col-span-2 font-mono-num"
                  />
                  <input
                    type="number"
                    min={0}
                    step="any"
                    placeholder="Rate ₹"
                    value={part.unitPrice}
                    onChange={(e) =>
                      setSpareParts((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, unitPrice: Number(e.target.value) } : x,
                        ),
                      )
                    }
                    className="input-control col-span-2 font-mono-num"
                  />
                  <div className="col-span-2 text-right text-xs font-mono-num font-medium">
                    {formatRupees((Number(part.qty) || 0) * (Number(part.unitPrice) || 0))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSpareParts((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 text-[var(--status-danger)] bg-transparent border-0 p-1 cursor-pointer flex justify-center"
                  >
                    <X className="w-4 h-4" strokeWidth={1.5} />
                  </button>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Labour Charges (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={labourCharges}
                  onChange={(e) => setLabourCharges(e.target.value)}
                  className="input-control font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Additional Charges (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={additionalCharges}
                  onChange={(e) => setAdditionalCharges(e.target.value)}
                  className="input-control font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Discount (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  className="input-control font-mono-num"
                />
              </div>
            </div>

            {Number(additionalCharges) > 0 ? (
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Additional Charges Label
                </label>
                <input
                  type="text"
                  value={additionalChargesNote}
                  onChange={(e) => setAdditionalChargesNote(e.target.value)}
                  placeholder="e.g. Towing, Wash & Polish, Lathe work"
                  className="input-control"
                />
              </div>
            ) : null}

            {!editingInvoice ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 surface-subtle p-3.5">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Advance Received Now (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={advancePayment}
                    onChange={(e) => setAdvancePayment(e.target.value)}
                    className="input-control font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Payment Method
                  </label>
                  <select
                    value={advanceMethod}
                    onChange={(e) => setAdvanceMethod(e.target.value as PaymentMethod)}
                    className="input-control"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Reference / UTR (optional)
                  </label>
                  <input
                    type="text"
                    value={advanceReference}
                    onChange={(e) => setAdvanceReference(e.target.value)}
                    className="input-control font-mono-num"
                  />
                </div>
              </div>
            ) : null}

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Invoice Notes (optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="input-control"
              />
            </div>

            {editingInvoice ? (
              <div>
                <label className="block text-xs font-medium text-[var(--status-warn)] mb-1">
                  Reason for Invoice Edit (recorded in audit trail) *
                </label>
                <input
                  type="text"
                  required
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="e.g. Updated spare part quantity or applied customer discount"
                  className="input-control"
                />
              </div>
            ) : null}

            {/* Live Totals Preview */}
            <div className="surface-subtle p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-num text-xs">
              <div>
                <div className="text-[var(--text-muted)]">Parts Subtotal</div>
                <div className="text-sm font-semibold mt-0.5">{formatRupees(partsSum, true)}</div>
              </div>
              <div>
                <div className="text-[var(--text-muted)]">Total Amount</div>
                <div className="text-sm font-semibold text-[var(--accent)] mt-0.5">
                  {formatRupees(netTotal, true)}
                </div>
              </div>
              <div>
                <div className="text-[var(--text-muted)]">Paid / Advance</div>
                <div className="text-sm font-semibold mt-0.5">{formatRupees(previewPaid, true)}</div>
              </div>
              <div>
                <div className="text-[var(--text-muted)]">Remaining Balance</div>
                <div className="text-sm font-semibold text-[var(--status-danger)] mt-0.5">
                  {formatRupees(previewBalance, true)}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setFormOpen(false)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-primary">
                {saving
                  ? 'Saving...'
                  : editingInvoice
                    ? 'Save Invoice Changes'
                    : 'Generate Invoice'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Invoice Print / Detail Modal */}
      {detail ? (
        <div
          className="fixed inset-0 z-50 bg-black/60 overflow-y-auto p-3 sm:p-6 flex justify-center items-start"
          onClick={() => setDetail(null)}
        >
          <div
            className="w-full max-w-4xl space-y-3 my-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Action Toolbar (hidden when printing) */}
            <div className="no-print surface-card p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="btn-primary min-h-[34px] text-xs px-3"
                >
                  <Printer className="w-3.5 h-3.5" strokeWidth={1.75} />
                  Print Invoice
                </button>
                <button
                  type="button"
                  onClick={() => downloadInvoicePdf(detail.invoice, settings)}
                  className="btn-secondary min-h-[34px] text-xs px-3"
                >
                  <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                  Download PDF
                </button>
                {canWhatsapp ? (
                  <button
                    type="button"
                    onClick={() => setWaInvoice(detail.invoice)}
                    className="btn-secondary min-h-[34px] text-xs px-3 text-emerald-700 dark:text-emerald-400"
                  >
                    <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                    WhatsApp
                  </button>
                ) : null}
                {detail.invoice.balance_amount > 0 && canPay ? (
                  <button
                    type="button"
                    onClick={() => {
                      const invId = detail.invoice.id;
                      setDetail(null);
                      onNavigate('payments', invId);
                    }}
                    className="btn-secondary min-h-[34px] text-xs px-3"
                  >
                    <CreditCard className="w-3.5 h-3.5" strokeWidth={1.75} />
                    Record Payment
                  </button>
                ) : null}
                {canEdit ? (
                  <button
                    type="button"
                    onClick={() => openEditModal(detail.invoice)}
                    className="btn-secondary min-h-[34px] text-xs px-3"
                  >
                    <Edit3 className="w-3.5 h-3.5" strokeWidth={1.6} />
                    Edit
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setShowAudit((v) => !v)}
                  className="btn-secondary min-h-[34px] text-xs px-3"
                >
                  <History className="w-3.5 h-3.5" strokeWidth={1.6} />
                  Audit ({detail.auditHistory.length})
                </button>
                {isAdmin && detail.payments.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(detail.invoice)}
                    className="btn-danger min-h-[34px] text-xs px-2.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.6} />
                  </button>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => setDetail(null)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-transparent border-0 p-1.5 cursor-pointer"
              >
                <X className="w-5 h-5" strokeWidth={1.5} />
              </button>
            </div>

            {showAudit ? (
              <div className="no-print surface-card p-4 space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)] m-0">
                  Invoice Audit History
                </h4>
                {detail.auditHistory.map((a) => (
                  <div
                    key={a.id}
                    className="surface-subtle px-3 py-2 flex items-start justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-[var(--text-primary)]">{a.action}</span>{' '}
                      <span className="text-[var(--text-secondary)]">— {a.reason}</span>
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        By {a.edited_by_name}
                      </div>
                    </div>
                    <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                      {formatIstDateTime(a.edited_at)}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}

            <InvoicePrintView invoice={detail.invoice} settings={settings} />
          </div>
        </div>
      ) : null}

      <WhatsAppModal
        open={Boolean(waInvoice)}
        customerName={waInvoice?.customer_name || ''}
        mobile={waInvoice?.customer_mobile || ''}
        initialMessage={
          waInvoice ? buildInvoiceShareMessage({ invoice: waInvoice, settings }) : ''
        }
        title="Share Invoice via WhatsApp"
        onClose={() => setWaInvoice(null)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Invoice"
        description={`Delete invoice ${deleteTarget?.invoice_number}?`}
        confirmLabel="Delete"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
