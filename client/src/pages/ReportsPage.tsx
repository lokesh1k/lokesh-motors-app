import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download, FileSpreadsheet } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatIstDate, formatRupees } from '../lib/format';
import { exportReportExcel, exportReportPdf } from '../lib/export';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { EmptyState } from '../components/EmptyState';
import { RegPlate } from '../components/RegPlate';
import { PaymentStatusBadge } from '../components/StatusBadge';

type ReportTab =
  | 'revenue'
  | 'pending'
  | 'completed'
  | 'customers'
  | 'vehicles'
  | 'frequent';

interface ReportsPayload {
  revenueSummary: {
    dailyRevenue: number;
    weeklyRevenue: number;
    monthlyRevenue: number;
    yearlyRevenue: number;
    filteredTotal: number;
    methodTotals: Record<string, number>;
    monthlyTrend: { month: string; revenue: number }[];
  };
  payments: {
    id: string;
    payment_code: string;
    amount: number;
    payment_method: string;
    payment_type: string;
    received_at: string;
    invoice_number: string;
    customer_name: string;
    registration_number: string;
  }[];
  pendingPayments: {
    id: string;
    invoice_number: string;
    invoice_date: string;
    total_amount: number;
    paid_amount: number;
    balance_amount: number;
    payment_status: 'Unpaid' | 'Partial' | 'Paid';
    customer_name: string;
    customer_mobile: string;
    registration_number: string;
    brand: string;
    model: string;
  }[];
  completedServices: {
    id: string;
    service_code: string;
    complaint: string;
    received_at: string;
    delivered_at: string | null;
    assigned_mechanic_name: string;
    customer_name: string;
    registration_number: string;
    brand: string;
    model: string;
    invoice_number: string | null;
    billed_amount: number | null;
  }[];
  frequentVehicles: {
    id: string;
    registration_number: string;
    brand: string;
    model: string;
    vehicle_type: string;
    customer_name: string;
    customer_mobile: string;
    service_count: number;
    last_visit_at: string;
    total_billed: number;
  }[];
  customerSummary: {
    id: string;
    name: string;
    mobile: string;
    vehicle_count: number;
    service_count: number;
    total_billed: number;
    total_paid: number;
    total_pending: number;
  }[];
  vehicleHistory: {
    id: string;
    service_code: string;
    status: string;
    complaint: string;
    received_at: string;
    delivered_at: string | null;
    assigned_mechanic_name: string;
    customer_name: string;
    registration_number: string;
    brand: string;
    model: string;
    invoice_number: string | null;
    total_amount: number | null;
  }[];
}

export function ReportsPage() {
  const { settings } = useAuth();
  const { showToast } = useToast();
  const [data, setData] = useState<ReportsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<ReportTab>('revenue');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const fetchReports = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      const res = await apiRequest<ReportsPayload>(`/api/reports?${params.toString()}`);
      setData(res);
    } catch (err: unknown) {
      showToast((err as Error).message || 'Failed to load reports', 'error');
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, showToast]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  useRealtime(['payment:changed', 'invoice:changed', 'service:changed', 'customer:changed'], fetchReports);

  const handleExport = async (kind: 'pdf' | 'excel') => {
    if (!data) return;
    const shopName = settings?.shopName || 'LOKESH MOTORS';
    let title = '';
    let headers: string[] = [];
    let rows: (string | number)[][] = [];
    let filename = '';

    switch (tab) {
      case 'revenue':
        title = 'Revenue & Payment Collections Report';
        filename = 'lokesh-motors-revenue-report';
        headers = ['Receipt', 'Invoice', 'Customer', 'Vehicle', 'Method', 'Date', 'Amount (INR)'];
        rows = data.payments.map((p) => [
          p.payment_code,
          p.invoice_number,
          p.customer_name,
          p.registration_number,
          p.payment_method,
          formatIstDate(p.received_at),
          Number(p.amount),
        ]);
        break;
      case 'pending':
        title = 'Pending Payments Report';
        filename = 'lokesh-motors-pending-payments';
        headers = ['Invoice', 'Date', 'Customer', 'Mobile', 'Vehicle', 'Total (INR)', 'Paid (INR)', 'Balance (INR)'];
        rows = data.pendingPayments.map((p) => [
          p.invoice_number,
          formatIstDate(p.invoice_date),
          p.customer_name,
          p.customer_mobile,
          p.registration_number,
          Number(p.total_amount),
          Number(p.paid_amount),
          Number(p.balance_amount),
        ]);
        break;
      case 'completed':
        title = 'Completed Services Report';
        filename = 'lokesh-motors-completed-services';
        headers = ['Service ID', 'Customer', 'Vehicle', 'Model', 'Mechanic', 'Completed', 'Invoice', 'Amount (INR)'];
        rows = data.completedServices.map((s) => [
          s.service_code,
          s.customer_name,
          s.registration_number,
          `${s.brand} ${s.model}`,
          s.assigned_mechanic_name || '—',
          formatIstDate(s.delivered_at || s.received_at),
          s.invoice_number || 'Not billed',
          Number(s.billed_amount || 0),
        ]);
        break;
      case 'customers':
        title = 'Customer History & Summary Report';
        filename = 'lokesh-motors-customer-summary';
        headers = ['Customer', 'Mobile', 'Vehicles', 'Services', 'Billed (INR)', 'Paid (INR)', 'Pending (INR)'];
        rows = data.customerSummary.map((c) => [
          c.name,
          c.mobile,
          Number(c.vehicle_count),
          Number(c.service_count),
          Number(c.total_billed),
          Number(c.total_paid),
          Number(c.total_pending),
        ]);
        break;
      case 'vehicles':
        title = 'Vehicle Service History Report';
        filename = 'lokesh-motors-vehicle-history';
        headers = ['Service ID', 'Vehicle', 'Model', 'Customer', 'Status', 'Received', 'Invoice', 'Amount (INR)'];
        rows = data.vehicleHistory.map((v) => [
          v.service_code,
          v.registration_number,
          `${v.brand} ${v.model}`,
          v.customer_name,
          v.status,
          formatIstDate(v.received_at),
          v.invoice_number || '—',
          Number(v.total_amount || 0),
        ]);
        break;
      case 'frequent':
        title = 'Most Frequently Serviced Vehicles';
        filename = 'lokesh-motors-frequent-vehicles';
        headers = ['Vehicle', 'Brand & Model', 'Type', 'Owner', 'Visits', 'Last Visit', 'Total Billed (INR)'];
        rows = data.frequentVehicles.map((v) => [
          v.registration_number,
          `${v.brand} ${v.model}`,
          v.vehicle_type,
          v.customer_name,
          Number(v.service_count),
          formatIstDate(v.last_visit_at),
          Number(v.total_billed),
        ]);
        break;
    }

    if (kind === 'pdf') {
      await exportReportPdf({
        title,
        subtitle: `Generated ${formatIstDate(new Date().toISOString())}`,
        headers,
        rows,
        filename,
        shopName,
      });
    } else {
      await exportReportExcel({
        sheetName: tab,
        title: `${shopName} — ${title}`,
        headers,
        rows,
        filename,
      });
    }
  };

  if (loading && !data) {
    return (
      <div className="surface-card p-8 text-center text-sm text-[var(--text-secondary)]">
        Generating business analytics...
      </div>
    );
  }

  if (!data) return null;

  const { revenueSummary } = data;

  return (
    <div className="space-y-5">
      {/* Revenue Period Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="surface-card p-4">
          <div className="text-xs text-[var(--text-secondary)]">Daily Revenue (Today)</div>
          <div className="text-xl font-mono-num font-semibold text-[var(--text-primary)] mt-1">
            {formatRupees(revenueSummary.dailyRevenue)}
          </div>
        </div>
        <div className="surface-card p-4">
          <div className="text-xs text-[var(--text-secondary)]">Weekly Revenue (7 Days)</div>
          <div className="text-xl font-mono-num font-semibold text-[var(--text-primary)] mt-1">
            {formatRupees(revenueSummary.weeklyRevenue)}
          </div>
        </div>
        <div className="surface-card p-4">
          <div className="text-xs text-[var(--text-secondary)]">Monthly Revenue</div>
          <div className="text-xl font-mono-num font-semibold text-[var(--accent)] mt-1">
            {formatRupees(revenueSummary.monthlyRevenue)}
          </div>
        </div>
        <div className="surface-card p-4">
          <div className="text-xs text-[var(--text-secondary)]">Yearly Revenue</div>
          <div className="text-xl font-mono-num font-semibold text-[var(--text-primary)] mt-1">
            {formatRupees(revenueSummary.yearlyRevenue)}
          </div>
        </div>
      </div>

      {/* Monthly Revenue Chart */}
      {revenueSummary.monthlyTrend.length > 0 ? (
        <div className="surface-card p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold m-0">Monthly Revenue Trend</h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5 mb-0">
                Actual confirmed collections by month
              </p>
            </div>
          </div>
          <div className="h-36 flex items-end gap-2 sm:gap-3 border-b border-[var(--border-hairline)] pb-2 pt-2">
            {(() => {
              const maxM = Math.max(1, ...revenueSummary.monthlyTrend.map((m) => m.revenue));
              return revenueSummary.monthlyTrend.map((m, idx) => {
                const h = Math.max(8, Math.round((m.revenue / maxM) * 100));
                const isLatest = idx === revenueSummary.monthlyTrend.length - 1;
                return (
                  <div
                    key={m.month}
                    className="flex-1 h-full flex flex-col justify-end items-center gap-1"
                    title={`${m.month}: ${formatRupees(m.revenue)}`}
                  >
                    <div
                      className="w-full max-w-[44px] rounded-t"
                      style={{
                        height: `${h}%`,
                        backgroundColor: isLatest ? 'var(--accent)' : 'var(--text-secondary)',
                        opacity: isLatest ? 1 : 0.45,
                      }}
                    />
                  </div>
                );
              });
            })()}
          </div>
          <div className="flex justify-between gap-2 text-[10px] font-mono-num text-[var(--text-muted)]">
            {revenueSummary.monthlyTrend.map((m) => (
              <span key={m.month} className="flex-1 text-center truncate">
                {m.month}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {/* Controls & Tabs */}
      <div className="surface-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['revenue', 'Revenue'],
                ['pending', `Pending (${data.pendingPayments.length})`],
                ['completed', `Completed (${data.completedServices.length})`],
                ['customers', 'Customer History'],
                ['vehicles', 'Vehicle History'],
                ['frequent', 'Frequent Vehicles'],
              ] as [ReportTab, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer border ${
                  tab === id
                    ? 'bg-[var(--accent)] text-white border-transparent'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleExport('pdf')}
              className="btn-secondary min-h-[34px] text-xs px-3"
            >
              <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
              Export PDF
            </button>
            <button
              type="button"
              onClick={() => handleExport('excel')}
              className="btn-secondary min-h-[34px] text-xs px-3"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" strokeWidth={1.75} />
              Export Excel
            </button>
          </div>
        </div>

        {tab === 'revenue' ? (
          <div className="flex flex-wrap items-end gap-3 pt-2 border-t border-[var(--border-hairline)]">
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">From Date</label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="input-control min-h-[34px]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">To Date</label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="input-control min-h-[34px]"
              />
            </div>
            {(dateFrom || dateTo) ? (
              <button
                type="button"
                onClick={() => {
                  setDateFrom('');
                  setDateTo('');
                }}
                className="btn-secondary min-h-[34px] text-xs"
              >
                Clear Dates
              </button>
            ) : null}
            <div className="ml-auto flex flex-wrap gap-4 text-xs font-mono-num">
              <span>Cash: {formatRupees(revenueSummary.methodTotals.Cash || 0)}</span>
              <span>UPI: {formatRupees(revenueSummary.methodTotals.UPI || 0)}</span>
              <span>Other: {formatRupees(revenueSummary.methodTotals.Other || 0)}</span>
            </div>
          </div>
        ) : null}
      </div>

      {/* Report Data Tables */}
      {tab === 'revenue' ? (
        data.payments.length === 0 ? (
          <EmptyState
            icon={BarChart3}
            title="No revenue collections yet"
            description="Recorded payments will appear here with method breakdown and downloadable PDF/Excel reports."
          />
        ) : (
          <div className="surface-card overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs text-[var(--text-secondary)]">
                  <th className="text-left py-3 px-4 font-medium">Receipt</th>
                  <th className="text-left py-3 px-4 font-medium">Invoice</th>
                  <th className="text-left py-3 px-4 font-medium">Customer</th>
                  <th className="text-left py-3 px-4 font-medium">Vehicle</th>
                  <th className="text-left py-3 px-4 font-medium">Method</th>
                  <th className="text-left py-3 px-4 font-medium">Date</th>
                  <th className="text-right py-3 px-4 font-medium">Amount</th>
                </tr>
              </thead>
              <tbody>
                {data.payments.map((p) => (
                  <tr key={p.id} className="border-b border-[var(--border-hairline)] last:border-b-0">
                    <td className="py-2.5 px-4 font-mono-num text-xs">{p.payment_code}</td>
                    <td className="py-2.5 px-4 font-mono-num text-xs">{p.invoice_number}</td>
                    <td className="py-2.5 px-4">{p.customer_name}</td>
                    <td className="py-2.5 px-4">
                      <RegPlate number={p.registration_number} size="xs" />
                    </td>
                    <td className="py-2.5 px-4 text-xs">{p.payment_method}</td>
                    <td className="py-2.5 px-4 font-mono-num text-xs text-[var(--text-muted)]">
                      {formatIstDate(p.received_at)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold">
                      {formatRupees(p.amount, true)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}

      {tab === 'pending' ? (
        <div className="surface-card overflow-x-auto">
          {data.pendingPayments.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--text-muted)]">
              No pending payments found.
            </div>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs text-[var(--text-secondary)]">
                  <th className="text-left py-3 px-4 font-medium">Invoice</th>
                  <th className="text-left py-3 px-4 font-medium">Customer</th>
                  <th className="text-left py-3 px-4 font-medium">Vehicle</th>
                  <th className="text-left py-3 px-4 font-medium">Status</th>
                  <th className="text-right py-3 px-4 font-medium">Total</th>
                  <th className="text-right py-3 px-4 font-medium">Balance Due</th>
                </tr>
              </thead>
              <tbody>
                {data.pendingPayments.map((p) => (
                  <tr key={p.id} className="border-b border-[var(--border-hairline)] last:border-b-0">
                    <td className="py-2.5 px-4 font-mono-num text-xs">{p.invoice_number}</td>
                    <td className="py-2.5 px-4">
                      {p.customer_name}{' '}
                      <span className="font-mono-num text-xs text-[var(--text-muted)]">
                        {p.customer_mobile}
                      </span>
                    </td>
                    <td className="py-2.5 px-4">
                      <RegPlate number={p.registration_number} size="xs" />
                    </td>
                    <td className="py-2.5 px-4">
                      <PaymentStatusBadge status={p.payment_status} />
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num">
                      {formatRupees(p.total_amount)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-[var(--status-danger)]">
                      {formatRupees(p.balance_amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : null}

      {tab === 'completed' ? (
        <div className="surface-card overflow-x-auto">
          {data.completedServices.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--text-muted)]">
              No completed services recorded yet.
            </div>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs text-[var(--text-secondary)]">
                  <th className="text-left py-3 px-4 font-medium">Service ID</th>
                  <th className="text-left py-3 px-4 font-medium">Customer</th>
                  <th className="text-left py-3 px-4 font-medium">Vehicle</th>
                  <th className="text-left py-3 px-4 font-medium">Mechanic</th>
                  <th className="text-left py-3 px-4 font-medium">Date</th>
                  <th className="text-right py-3 px-4 font-medium">Billed</th>
                </tr>
              </thead>
              <tbody>
                {data.completedServices.map((s) => (
                  <tr key={s.id} className="border-b border-[var(--border-hairline)] last:border-b-0">
                    <td className="py-2.5 px-4 font-mono-num text-xs">{s.service_code}</td>
                    <td className="py-2.5 px-4">{s.customer_name}</td>
                    <td className="py-2.5 px-4">
                      <RegPlate number={s.registration_number} size="xs" />
                    </td>
                    <td className="py-2.5 px-4 text-xs">{s.assigned_mechanic_name || '—'}</td>
                    <td className="py-2.5 px-4 font-mono-num text-xs text-[var(--text-muted)]">
                      {formatIstDate(s.delivered_at || s.received_at)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-medium">
                      {s.billed_amount !== null ? formatRupees(s.billed_amount) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : null}

      {tab === 'customers' ? (
        <div className="surface-card overflow-x-auto">
          {data.customerSummary.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--text-muted)]">
              No customer records yet.
            </div>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs text-[var(--text-secondary)]">
                  <th className="text-left py-3 px-4 font-medium">Customer</th>
                  <th className="text-left py-3 px-4 font-medium">Mobile</th>
                  <th className="text-right py-3 px-4 font-medium">Vehicles</th>
                  <th className="text-right py-3 px-4 font-medium">Services</th>
                  <th className="text-right py-3 px-4 font-medium">Total Billed</th>
                  <th className="text-right py-3 px-4 font-medium">Pending</th>
                </tr>
              </thead>
              <tbody>
                {data.customerSummary.map((c) => (
                  <tr key={c.id} className="border-b border-[var(--border-hairline)] last:border-b-0">
                    <td className="py-2.5 px-4 font-medium">{c.name}</td>
                    <td className="py-2.5 px-4 font-mono-num text-xs">{c.mobile}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{c.vehicle_count}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{c.service_count}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{formatRupees(c.total_billed)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-[var(--status-danger)]">
                      {formatRupees(c.total_pending)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : null}

      {tab === 'vehicles' ? (
        <div className="surface-card overflow-x-auto">
          {data.vehicleHistory.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--text-muted)]">
              No vehicle service history recorded yet.
            </div>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs text-[var(--text-secondary)]">
                  <th className="text-left py-3 px-4 font-medium">Service ID</th>
                  <th className="text-left py-3 px-4 font-medium">Vehicle</th>
                  <th className="text-left py-3 px-4 font-medium">Customer</th>
                  <th className="text-left py-3 px-4 font-medium">Complaint</th>
                  <th className="text-left py-3 px-4 font-medium">Status</th>
                  <th className="text-left py-3 px-4 font-medium">Date</th>
                </tr>
              </thead>
              <tbody>
                {data.vehicleHistory.map((v) => (
                  <tr key={v.id} className="border-b border-[var(--border-hairline)] last:border-b-0">
                    <td className="py-2.5 px-4 font-mono-num text-xs">{v.service_code}</td>
                    <td className="py-2.5 px-4">
                      <RegPlate number={v.registration_number} size="xs" />
                      <div className="text-xs text-[var(--text-muted)] mt-0.5">
                        {v.brand} {v.model}
                      </div>
                    </td>
                    <td className="py-2.5 px-4">{v.customer_name}</td>
                    <td className="py-2.5 px-4 text-xs max-w-xs truncate">{v.complaint}</td>
                    <td className="py-2.5 px-4 text-xs">{v.status}</td>
                    <td className="py-2.5 px-4 font-mono-num text-xs text-[var(--text-muted)]">
                      {formatIstDate(v.received_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : null}

      {tab === 'frequent' ? (
        <div className="surface-card overflow-x-auto">
          {data.frequentVehicles.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--text-muted)]">
              No serviced vehicles recorded yet.
            </div>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs text-[var(--text-secondary)]">
                  <th className="text-left py-3 px-4 font-medium">Vehicle</th>
                  <th className="text-left py-3 px-4 font-medium">Model</th>
                  <th className="text-left py-3 px-4 font-medium">Owner</th>
                  <th className="text-right py-3 px-4 font-medium">Service Visits</th>
                  <th className="text-left py-3 px-4 font-medium">Last Visit</th>
                  <th className="text-right py-3 px-4 font-medium">Total Billed</th>
                </tr>
              </thead>
              <tbody>
                {data.frequentVehicles.map((v) => (
                  <tr key={v.id} className="border-b border-[var(--border-hairline)] last:border-b-0">
                    <td className="py-2.5 px-4">
                      <RegPlate number={v.registration_number} size="xs" />
                    </td>
                    <td className="py-2.5 px-4">
                      {v.brand} {v.model} ({v.vehicle_type})
                    </td>
                    <td className="py-2.5 px-4">{v.customer_name}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold">
                      {v.service_count}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num text-xs text-[var(--text-muted)]">
                      {formatIstDate(v.last_visit_at)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num">
                      {formatRupees(v.total_billed)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : null}
    </div>
  );
}
