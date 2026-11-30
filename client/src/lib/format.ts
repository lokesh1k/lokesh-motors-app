import type { PaymentStatus, ServiceStatus } from '../types';

export function formatRupees(amount: number | string | null | undefined, showDecimals = false): string {
  const num = Number(amount ?? 0);
  if (Number.isNaN(num)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 2,
  }).format(num);
}

export function formatNumberIN(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  if (Number.isNaN(num)) return '0';
  return new Intl.NumberFormat('en-IN').format(num);
}

export function formatIstDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function formatIstDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

export function toLocalDateTimeInputValue(iso?: string | null): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function getServiceStatusMeta(status: ServiceStatus): {
  dot: string;
  bg: string;
  text: string;
  shortLabel: string;
} {
  switch (status) {
    case 'Vehicle Received':
      return {
        dot: '#64748b',
        bg: 'rgba(100, 116, 139, 0.14)',
        text: 'var(--text-secondary)',
        shortLabel: 'Received',
      };
    case 'Waiting for Inspection':
      return {
        dot: '#0284c7',
        bg: 'var(--status-info-bg)',
        text: 'var(--status-info)',
        shortLabel: 'Inspection',
      };
    case 'In Progress':
      return {
        dot: '#d97706',
        bg: 'var(--status-warn-bg)',
        text: 'var(--status-warn)',
        shortLabel: 'In Progress',
      };
    case 'Waiting for Spare Parts':
      return {
        dot: '#dc2626',
        bg: 'var(--status-danger-bg)',
        text: 'var(--status-danger)',
        shortLabel: 'Waiting Parts',
      };
    case 'Ready for Delivery':
      return {
        dot: '#16a34a',
        bg: 'var(--status-success-bg)',
        text: 'var(--status-success)',
        shortLabel: 'Ready',
      };
    case 'Delivered':
      return {
        dot: '#15803d',
        bg: 'rgba(21, 128, 61, 0.08)',
        text: 'var(--status-success)',
        shortLabel: 'Delivered',
      };
  }
}

export function getPaymentStatusMeta(status: PaymentStatus): {
  dot: string;
  bg: string;
  text: string;
} {
  switch (status) {
    case 'Paid':
      return {
        dot: '#16a34a',
        bg: 'var(--status-success-bg)',
        text: 'var(--status-success)',
      };
    case 'Partial':
      return {
        dot: '#d97706',
        bg: 'var(--status-warn-bg)',
        text: 'var(--status-warn)',
      };
    case 'Unpaid':
      return {
        dot: '#dc2626',
        bg: 'var(--status-danger-bg)',
        text: 'var(--status-danger)',
      };
  }
}
