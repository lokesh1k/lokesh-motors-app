import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bike,
  CheckCircle2,
  Clock,
  CreditCard,
  IndianRupee,
  Plus,
  TrendingUp,
  Users,
  Wrench,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatIstDateTime, formatNumberIN, formatRupees, getServiceStatusMeta } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import type { DashboardData } from '../types';
import { RegPlate } from '../components/RegPlate';
import { ServiceStatusBadge } from '../components/StatusBadge';
import type { AppSection } from '../components/GlobalSearch';

export function DashboardPage({
  onNavigate,
}: {
  onNavigate: (section: AppSection, focusId?: string) => void;
}) {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);

  const fetchDashboard = useCallback(async () => {
    try {
      const res = await apiRequest<DashboardData>('/api/dashboard');
      setData(res);
    } catch (err: unknown) {
      showToast((err as Error).message || 'Failed to load dashboard', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  useRealtime(
    ['customer:changed', 'vehicle:changed', 'service:changed', 'invoice:changed', 'payment:changed', 'settings:updated'],
    fetchDashboard,
  );

  if (loading && !data) {
    return (
      <div className="surface-card p-8 text-center text-sm text-[var(--text-secondary)]">
        Loading workshop overview...
      </div>
    );
  }

  if (!data) return null;

  const { metrics, statusBreakdown, revenueSeries, activeJobs, recentActivity, canViewFinancials } = data;
  const maxRevenue = Math.max(1, ...revenueSeries.map((d) => d.amount));
  const totalStatusCount = Math.max(
    1,
    statusBreakdown.reduce((sum, s) => sum + s.count, 0),
  );

  const canCreateService = hasPermission('createServices');
  const canCreateCustomer = hasPermission('manageCustomers');
  const canCreateBill = hasPermission('manageBilling');

  const activePoint =
    hoveredBarIdx !== null && revenueSeries[hoveredBarIdx]
      ? revenueSeries[hoveredBarIdx]
      : revenueSeries[revenueSeries.length - 1];

  return (
    <div className="space-y-5">
      {/* Quick Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[var(--text-secondary)]">
          Live centralized workshop metrics from database
        </div>
        <div className="flex flex-wrap gap-2">
          {canCreateCustomer ? (
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="btn-secondary min-h-[36px] text-xs px-3"
            >
              <Users className="w-3.5 h-3.5" strokeWidth={1.6} />
              Customers
            </button>
          ) : null}
          {canCreateService ? (
            <button
              type="button"
              onClick={() => onNavigate('services')}
              className="btn-primary min-h-[36px] text-xs px-3"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
              New Service Job
            </button>
          ) : null}
          {canCreateBill ? (
            <button
              type="button"
              onClick={() => onNavigate('billing')}
              className="btn-secondary min-h-[36px] text-xs px-3"
            >
              Billing
            </button>
          ) : null}
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <StatCard
          label="Total customers"
          value={formatNumberIN(metrics.totalCustomers)}
          sub="Registered clients"
          icon={Users}
          onClick={() => onNavigate('customers')}
        />
        <StatCard
          label="Total vehicles received"
          value={formatNumberIN(metrics.totalVehiclesReceived)}
          sub="All service entries"
          icon={Bike}
          onClick={() => onNavigate('services')}
        />
        <StatCard
          label="Currently in service"
          value={formatNumberIN(metrics.currentlyInService)}
          sub="Active workshop bays"
          icon={Wrench}
          accent
          onClick={() => onNavigate('services')}
        />
        <StatCard
          label="Ready for delivery"
          value={formatNumberIN(metrics.readyForDelivery)}
          sub={`${formatNumberIN(metrics.vehiclesDelivered)} delivered total`}
          icon={CheckCircle2}
          onClick={() => onNavigate('services')}
        />
      </div>

      {canViewFinancials ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <StatCard
            label="Today's collections"
            value={formatRupees(metrics.todaysCollections ?? 0)}
            sub="Confirmed payments today (IST)"
            icon={IndianRupee}
            onClick={() => onNavigate('payments')}
          />
          <StatCard
            label="Pending payments"
            value={formatRupees(metrics.pendingPayments ?? 0)}
            sub="Outstanding invoice balances"
            icon={CreditCard}
            tone={Number(metrics.pendingPayments ?? 0) > 0 ? 'danger' : 'default'}
            onClick={() => onNavigate('payments')}
          />
          <StatCard
            label="Monthly revenue"
            value={formatRupees(metrics.monthlyRevenue ?? 0)}
            sub="Collections this month"
            icon={TrendingUp}
            onClick={() => onNavigate('reports')}
          />
        </div>
      ) : null}

      {/* Main Chart + Service Bay Pipeline (asymmetric 7/5 layout per craft spec) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {canViewFinancials ? (
          <div className="lg:col-span-7 surface-card p-5 flex flex-col justify-between gap-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold m-0">14-Day Collections</h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5 mb-0">
                  Daily confirmed Cash, UPI, and other receipts
                </p>
              </div>
              {activePoint ? (
                <div className="text-right font-mono-num">
                  <div className="text-xs text-[var(--text-muted)]">{activePoint.label}</div>
                  <div className="text-base font-semibold text-[var(--accent)]">
                    {formatRupees(activePoint.amount)}
                  </div>
                </div>
              ) : null}
            </div>

            {revenueSeries.every((r) => r.amount === 0) ? (
              <div className="h-44 surface-subtle flex items-center justify-center text-xs text-[var(--text-muted)] px-4 text-center">
                No payment collections recorded in the last 14 days yet. Confirmed payments will chart here automatically.
              </div>
            ) : (
              <div className="pt-2">
                <div className="h-44 flex items-end gap-1.5 sm:gap-2 border-b border-[var(--border-hairline)] pb-2">
                  {revenueSeries.map((point, idx) => {
                    const pct = Math.max(point.amount > 0 ? 6 : 2, (point.amount / maxRevenue) * 100);
                    const isLatest = idx === revenueSeries.length - 1;
                    const isHovered = hoveredBarIdx === idx;
                    return (
                      <div
                        key={point.date}
                        onMouseEnter={() => setHoveredBarIdx(idx)}
                        onMouseLeave={() => setHoveredBarIdx(null)}
                        onClick={() => setHoveredBarIdx(idx)}
                        className="flex-1 h-full flex flex-col justify-end items-center group cursor-pointer"
                        title={`${point.label}: ${formatRupees(point.amount)}`}
                      >
                        <div
                          className="w-full rounded-t transition-colors"
                          style={{
                            height: `${pct}%`,
                            backgroundColor:
                              isHovered || isLatest
                                ? 'var(--accent)'
                                : point.amount > 0
                                  ? 'var(--text-secondary)'
                                  : 'var(--border-hairline)',
                            opacity: isHovered || isLatest ? 1 : point.amount > 0 ? 0.45 : 0.7,
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
                <div className="flex justify-between text-[10px] font-mono-num text-[var(--text-muted)] mt-1.5">
                  <span>{revenueSeries[0]?.label}</span>
                  <span>{revenueSeries[Math.floor(revenueSeries.length / 2)]?.label}</span>
                  <span>{revenueSeries[revenueSeries.length - 1]?.label} (Today)</span>
                </div>
              </div>
            )}
          </div>
        ) : null}

        {/* 6-Stage Service Pipeline */}
        <div
          className={`${
            canViewFinancials ? 'lg:col-span-5' : 'lg:col-span-12'
          } surface-card p-5 flex flex-col justify-between gap-4`}
        >
          <div>
            <h2 className="text-base font-semibold m-0">Service Bay Pipeline</h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5 mb-0">
              Live count across all 6 workshop stages
            </p>
          </div>

          <div className="space-y-3">
            {statusBreakdown.map((row) => {
              const meta = getServiceStatusMeta(row.status);
              const pct = row.count > 0 ? Math.max(4, Math.round((row.count / totalStatusCount) * 100)) : 0;
              return (
                <div key={row.status} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-[var(--text-primary)]">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: meta.dot }}
                      />
                      {row.status}
                    </span>
                    <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                      {row.count}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: meta.dot }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Active Workshop Jobs & Real Activity Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 surface-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold m-0">Active Vehicles in Shop</h2>
            <button
              type="button"
              onClick={() => onNavigate('services')}
              className="text-xs text-[var(--accent)] hover:underline bg-transparent border-0 p-0 cursor-pointer"
            >
              View all
            </button>
          </div>

          {activeJobs.length === 0 ? (
            <div className="surface-subtle p-6 text-center text-xs text-[var(--text-muted)]">
              No vehicles currently waiting or in progress.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {activeJobs.map((job) => (
                <button
                  key={job.id}
                  type="button"
                  onClick={() => onNavigate('services', job.id)}
                  className="w-full text-left py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-transparent border-0 cursor-pointer hover:opacity-85"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono-num text-xs font-semibold text-[var(--accent)]">
                        {job.service_code}
                      </span>
                      <RegPlate number={job.registration_number} size="xs" />
                      <span className="text-xs font-medium text-[var(--text-primary)]">
                        {job.customer_name}
                      </span>
                    </div>
                    <div className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                      {job.brand} {job.model} — {job.complaint}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <ServiceStatusBadge status={job.status} />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 surface-card p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[var(--text-muted)]" strokeWidth={1.6} />
            <h2 className="text-base font-semibold m-0">Recent Activity</h2>
          </div>

          {recentActivity.length === 0 ? (
            <div className="surface-subtle p-6 text-center text-xs text-[var(--text-muted)]">
              No workshop activity recorded yet.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {recentActivity.map((act) => (
                <div key={act.id} className="surface-subtle px-3 py-2.5 text-xs space-y-0.5">
                  <div className="text-[var(--text-primary)] font-medium">{act.summary}</div>
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                    <span>{act.actor_name}</span>
                    <span className="font-mono-num inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" strokeWidth={1.5} />
                      {formatIstDateTime(act.created_at)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  accent = false,
  tone = 'default',
  onClick,
}: {
  label: string;
  value: string;
  sub: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  accent?: boolean;
  tone?: 'default' | 'danger';
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="surface-card p-4 sm:p-5 text-left hover:border-[var(--border-strong)] transition-colors cursor-pointer flex flex-col justify-between gap-2 w-full"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--text-secondary)]">{label}</span>
        <Icon
          className={`w-4 h-4 shrink-0 ${
            accent ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
          }`}
          strokeWidth={1.6}
        />
      </div>
      <div
        className={`text-2xl font-mono-num font-semibold tracking-tight ${
          tone === 'danger'
            ? 'text-[var(--status-danger)]'
            : accent
              ? 'text-[var(--accent)]'
              : 'text-[var(--text-primary)]'
        }`}
      >
        {value}
      </div>
      <div className="text-[11px] text-[var(--text-muted)]">{sub}</div>
    </button>
  );
}
