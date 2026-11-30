import React from 'react';
import type { PaymentStatus, ServiceStatus } from '../types';
import { getPaymentStatusMeta, getServiceStatusMeta } from '../lib/format';

export function ServiceStatusBadge({ status }: { status: ServiceStatus }) {
  const meta = getServiceStatusMeta(status);
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap"
      style={{ backgroundColor: meta.bg, color: meta.text }}
    >
      <span
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: meta.dot }}
      />
      {status}
    </span>
  );
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const meta = getPaymentStatusMeta(status);
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium whitespace-nowrap"
      style={{ backgroundColor: meta.bg, color: meta.text }}
    >
      <span
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: meta.dot }}
      />
      {status}
    </span>
  );
}
