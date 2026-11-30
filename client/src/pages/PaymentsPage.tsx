import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Plus,
  QrCode,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatIstDateTime, formatRupees, toLocalDateTimeInputValue } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import type { Invoice, PaymentMethod, PaymentRecord } from '../types';
import { EmptyState } from '../components/EmptyState';
import { RegPlate } from '../components/RegPlate';
import { PaymentStatusBadge } from '../components/StatusBadge';
import type { AppSection } from '../components/GlobalSearch';

interface PaymentsResponse {
  payments: PaymentRecord[];
  pendingInvoices: Invoice[];
  upiConfig: {
    shopName: string;
    upiId: string;
    upiPayeeName: string;
    qrUrl: string | null;
  };
}

export function PaymentsPage({
  focusInvoiceId,
  onClearFocus,
  onNavigate,
}: {
  focusInvoiceId?: string;
  onClearFocus?: () => void;
  onNavigate: (section: AppSection, focusId?: string) => void;
}) {
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();

  const [data, setData] = useState<PaymentsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);

  // Record Payment Modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentType, setPaymentType] = useState<'Advance' | 'Partial' | 'Final' | 'Settlement'>('Final');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [receivedAt, setReceivedAt] = useState(() => toLocalDateTimeInputValue());
  const [submitting, setSubmitting] = useState(false);

  const canPay = hasPermission('managePayments');
  const isAdmin = user?.role === 'ADMIN';

  const fetchPayments = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (query) params.set('q', query);
      if (methodFilter) params.set('method', methodFilter);
      const res = await apiRequest<PaymentsResponse>(`/api/payments?${params.toString()}`);
      setData(res);
    } catch (err: unknown) {
      showToast((err as Error).message || 'Failed to load payments', 'error');
    } finally {
      setLoading(false);
    }
  }, [query, methodFilter, showToast]);

  useEffect(() => {
    const t = window.setTimeout(fetchPayments, 150);
    return () => window.clearTimeout(t);
  }, [fetchPayments]);

  useRealtime(['payment:changed', 'invoice:changed', 'settings:updated'], fetchPayments);

  const openPaymentModalForInvoice = useCallback((inv?: Invoice) => {
    if (inv) {
      setSelectedInvoiceId(inv.id);
      setAmount(String(inv.balance_amount));
      setPaymentType(inv.paid_amount > 0 ? 'Settlement' : 'Final');
    } else if (data?.pendingInvoices[0]) {
      const first = data.pendingInvoices[0];
      setSelectedInvoiceId(first.id);
      setAmount(String(first.balance_amount));
      setPaymentType(first.paid_amount > 0 ? 'Settlement' : 'Final');
    }
    setPaymentMethod('UPI');
    setReferenceNumber('');
    setNotes('');
    setReceivedAt(toLocalDateTimeInputValue());
    setPayModalOpen(true);
  }, [data?.pendingInvoices]);

  useEffect(() => {
    if (focusInvoiceId && data?.pendingInvoices) {
      const target = data.pendingInvoices.find((i) => i.id === focusInvoiceId);
      if (target) {
        openPaymentModalForInvoice(target);
      }
      onClearFocus?.();
    }
  }, [focusInvoiceId, data?.pendingInvoices, openPaymentModalForInvoice, onClearFocus]);

  const copyUpi = async () => {
    if (!data?.upiConfig.upiId) return;
    try {
      await navigator.clipboard.writeText(data.upiConfig.upiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          invoiceId: selectedInvoiceId,
          amount: Number(amount),
          paymentType,
          paymentMethod,
          referenceNumber,
          notes,
          receivedAt: receivedAt ? new Date(receivedAt).toISOString() : undefined,
        }),
      });
      showToast('Payment confirmed and recorded', 'success');
      setPayModalOpen(false);
      fetchPayments();
    } catch (err: unknown) {
      showToast((err as Error).message || 'Could not record payment', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedInvoice = data?.pendingInvoices.find((i) => i.id === selectedInvoiceId);

  return (
    <div className="space-y-5">
      {/* Top Grid: UPI QR Card & Pending Bills */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Shop UPI QR Code Card */}
        <div className="lg:col-span-5 surface-card p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold m-0">Shop UPI & QR Code</h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5 mb-0">
                Verify payment receipt on your bank/UPI app before confirming below
              </p>
            </div>
            {isAdmin ? (
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="btn-secondary min-h-[32px] px-2.5 text-xs shrink-0"
              >
                <Settings className="w-3.5 h-3.5" strokeWidth={1.6} />
                Update QR
              </button>
            ) : null}
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-4">
            {data?.upiConfig.qrUrl ? (
              <div className="p-2.5 rounded-xl bg-white border border-[var(--border-strong)] shrink-0">
                <img
                  src={data.upiConfig.qrUrl}
                  alt="Shop UPI Payment QR"
                  className="w-36 h-36 object-contain"
                />
              </div>
            ) : (
              <div className="w-36 h-36 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)] flex flex-col items-center justify-center text-center p-3 shrink-0">
                <QrCode className="w-7 h-7 text-[var(--text-muted)] mb-1.5" strokeWidth={1.5} />
                <span className="text-xs text-[var(--text-muted)]">No QR uploaded yet</span>
              </div>
            )}

            <div className="flex-1 w-full space-y-2.5">
              <div>
                <div className="text-xs text-[var(--text-muted)]">Payee Name</div>
                <div className="text-sm font-medium text-[var(--text-primary)]">
                  {data?.upiConfig.upiPayeeName || 'LOKESH MOTORS'}
                </div>
              </div>
              <div>
                <div className="text-xs text-[var(--text-muted)]">UPI Payment ID</div>
                {data?.upiConfig.upiId ? (
                  <div className="flex items-center gap-2 mt-0.5">
                    <code className="font-mono-num text-sm font-semibold text-[var(--text-primary)] break-all">
                      {data.upiConfig.upiId}
                    </code>
                    <button
                      type="button"
                      onClick={copyUpi}
                      className="btn-secondary min-h-[28px] px-2 text-xs shrink-0"
                    >
                      {copiedUpi ? <Check className="w-3.5 h-3.5" strokeWidth={1.75} /> : <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />}
                    </button>
                  </div>
                ) : (
                  <div className="text-xs text-[var(--text-secondary)]">
                    Not configured yet {isAdmin ? '(configure in Settings)' : ''}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Pending Bills Queue */}
        <div className="lg:col-span-7 surface-card p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold m-0">
                Pending Balances ({data?.pendingInvoices.length ?? 0})
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5 mb-0">
                Invoices with unpaid or partial remaining balance
              </p>
            </div>
            {canPay && (data?.pendingInvoices.length ?? 0) > 0 ? (
              <button
                type="button"
                onClick={() => openPaymentModalForInvoice()}
                className="btn-primary min-h-[34px] text-xs px-3"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                Record Payment
              </button>
            ) : null}
          </div>

          {!data || data.pendingInvoices.length === 0 ? (
            <div className="surface-subtle p-6 text-center text-xs text-[var(--text-muted)]">
              No pending invoice balances at the moment.
            </div>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {data.pendingInvoices.map((inv) => (
                <div
                  key={inv.id}
                  className="surface-subtle p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono-num text-xs font-semibold text-[var(--accent)]">
                        {inv.invoice_number}
                      </span>
                      <RegPlate number={inv.registration_number} size="xs" />
                      <PaymentStatusBadge status={inv.payment_status} />
                    </div>
                    <div className="text-xs text-[var(--text-primary)] mt-1">
                      {inv.customer_name} · <span className="font-mono-num">{inv.customer_mobile}</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <div className="text-right font-mono-num">
                      <div className="text-xs text-[var(--text-muted)]">
                        Total {formatRupees(inv.total_amount)}
                      </div>
                      <div className="text-sm font-semibold text-[var(--status-danger)]">
                        Due {formatRupees(inv.balance_amount)}
                      </div>
                    </div>
                    {canPay ? (
                      <button
                        type="button"
                        onClick={() => openPaymentModalForInvoice(inv)}
                        className="btn-primary min-h-[32px] px-3 text-xs"
                      >
                        Receive
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Payment History Ledger */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-semibold m-0">Payment History</h2>
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-[210px]">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.6} />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search receipt, invoice, customer, UTR"
                className="input-control pl-9"
              />
            </div>
            <select
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value)}
              className="input-control w-auto"
            >
              <option value="">All Methods</option>
              <option value="Cash">Cash</option>
              <option value="UPI">UPI</option>
              <option value="Other">Other</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="surface-card p-8 text-center text-sm text-[var(--text-secondary)]">
            Loading payments...
          </div>
        ) : !data || data.payments.length === 0 ? (
          <EmptyState
            icon={CreditCard}
            title="No payment transactions recorded yet"
            description="Confirmed Cash, UPI, and advance payments will appear here with timestamps and staff confirmation."
          />
        ) : (
          <div className="surface-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs text-[var(--text-secondary)]">
                    <th className="text-left py-3 px-4 font-medium">Receipt</th>
                    <th className="text-left py-3 px-4 font-medium">Customer & Vehicle</th>
                    <th className="text-left py-3 px-4 font-medium">Method</th>
                    <th className="text-left py-3 px-4 font-medium">Confirmed By</th>
                    <th className="text-left py-3 px-4 font-medium">Received At</th>
                    <th className="text-right py-3 px-4 font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {data.payments.map((p) => (
                    <tr
                      key={p.id}
                      className="border-b border-[var(--border-hairline)] last:border-b-0"
                    >
                      <td className="py-3 px-4 font-mono-num text-xs">
                        <div className="font-semibold text-[var(--text-primary)]">{p.payment_code}</div>
                        <button
                          type="button"
                          onClick={() => onNavigate('billing', p.invoice_id)}
                          className="text-[var(--accent)] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                        >
                          {p.invoice_number}
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[var(--text-primary)]">{p.customer_name}</div>
                        <div className="mt-0.5">
                          <RegPlate number={p.registration_number} size="xs" />
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <div className="font-medium">{p.payment_method} · {p.payment_type}</div>
                        {p.reference_number ? (
                          <div className="font-mono-num text-[var(--text-muted)]">
                            Ref: {p.reference_number}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-3 px-4 text-xs text-[var(--text-secondary)]">
                        {p.confirmed_by_name}
                      </td>
                      <td className="py-3 px-4 font-mono-num text-xs text-[var(--text-muted)]">
                        {formatIstDateTime(p.received_at)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold text-[var(--status-success)]">
                        {formatRupees(p.amount, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Confirm Payment Modal */}
      {payModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
          <form
            onSubmit={handleConfirmPayment}
            className="surface-card max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-hairline)]">
              <h3 className="text-base font-semibold m-0">Confirm Payment Received</h3>
              <button
                type="button"
                onClick={() => setPayModalOpen(false)}
                className="text-[var(--text-muted)] bg-transparent border-0 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Invoice *
                </label>
                <select
                  required
                  value={selectedInvoiceId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedInvoiceId(id);
                    const inv = data?.pendingInvoices.find((i) => i.id === id);
                    if (inv) {
                      setAmount(String(inv.balance_amount));
                    }
                  }}
                  className="input-control"
                >
                  <option value="">Select pending invoice...</option>
                  {data?.pendingInvoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoice_number} — {inv.customer_name} (Due {formatRupees(inv.balance_amount)})
                    </option>
                  ))}
                </select>
              </div>

              {selectedInvoice ? (
                <div className="surface-subtle p-3 flex items-center justify-between text-xs font-mono-num">
                  <span>Bill Total: {formatRupees(selectedInvoice.total_amount)}</span>
                  <span className="text-[var(--status-danger)] font-semibold">
                    Remaining: {formatRupees(selectedInvoice.balance_amount)}
                  </span>
                </div>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Amount Received (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={selectedInvoice ? selectedInvoice.balance_amount : undefined}
                    step="any"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="input-control font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Payment Method *
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="input-control"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Payment Type
                  </label>
                  <select
                    value={paymentType}
                    onChange={(e) =>
                      setPaymentType(e.target.value as 'Advance' | 'Partial' | 'Final' | 'Settlement')
                    }
                    className="input-control"
                  >
                    <option value="Final">Final</option>
                    <option value="Advance">Advance</option>
                    <option value="Partial">Partial</option>
                    <option value="Settlement">Settlement</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Received Date & Time
                  </label>
                  <input
                    type="datetime-local"
                    value={receivedAt}
                    onChange={(e) => setReceivedAt(e.target.value)}
                    className="input-control"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  UPI UTR / Transaction Reference (optional)
                </label>
                <input
                  type="text"
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="Enter UPI transaction ID if paid via QR"
                  className="input-control font-mono-num"
                />
              </div>

              <div>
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

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPayModalOpen(false)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={submitting} className="btn-primary">
                <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />
                {submitting ? 'Confirming...' : 'Confirm Payment'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
