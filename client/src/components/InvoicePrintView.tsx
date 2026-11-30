import React from 'react';
import { formatIstDate, formatRupees } from '../lib/format';
import type { Invoice, ShopSettings } from '../types';
import { PaymentStatusBadge } from './StatusBadge';

export function InvoicePrintView({
  invoice,
  settings,
}: {
  invoice: Invoice;
  settings: ShopSettings | null;
}) {
  const shopName = settings?.shopName || 'LOKESH MOTORS';
  const design = settings?.invoiceDesign;
  const accent = design?.accentColor || '#D97706';
  const showLogo = design?.showLogo !== false && Boolean(settings?.logoUrl);
  const showQr = design?.showQrOnInvoice !== false && Boolean(settings?.qrUrl) && invoice.balance_amount > 0;
  const isCompact = design?.layoutStyle === 'compact';

  return (
    <div
      className={`print-container bg-white text-zinc-900 rounded-xl border border-zinc-200 ${
        isCompact ? 'p-4 sm:p-5' : 'p-6 sm:p-8'
      }`}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-zinc-200">
        <div className="flex items-start gap-3.5">
          {showLogo && settings?.logoUrl ? (
            <img
              src={settings.logoUrl}
              alt={shopName}
              className="w-14 h-14 object-contain rounded-lg border border-zinc-200 bg-white shrink-0"
            />
          ) : null}
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-zinc-900 m-0">{shopName}</h2>
            {settings?.tagline ? (
              <p className="text-xs text-zinc-600 mt-0.5 mb-0">{settings.tagline}</p>
            ) : null}
            {settings?.address ? (
              <p className="text-xs text-zinc-600 mt-1 mb-0 max-w-sm">{settings.address}</p>
            ) : null}
            <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-zinc-600 mt-1">
              {settings?.phone ? <span>Ph: {settings.phone}</span> : null}
              {settings?.whatsappNumber ? <span>WhatsApp: {settings.whatsappNumber}</span> : null}
              {settings?.gstNumber ? <span>GSTIN: {settings.gstNumber}</span> : null}
            </div>
          </div>
        </div>

        <div className="sm:text-right">
          <div className="text-xs font-semibold tracking-wider uppercase" style={{ color: accent }}>
            Service Invoice
          </div>
          <div className="text-lg font-mono-num font-semibold text-zinc-900 mt-0.5">
            {invoice.invoice_number}
          </div>
          <div className="text-xs text-zinc-600 mt-1">
            Date: <span className="font-mono-num">{formatIstDate(invoice.invoice_date)}</span>
          </div>
          <div className="mt-1.5">
            <PaymentStatusBadge status={invoice.payment_status} />
          </div>
        </div>
      </div>

      {/* Customer & Vehicle */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 border-b border-zinc-200 text-sm">
        <div>
          <div className="text-xs font-medium text-zinc-500 mb-1">Billed To</div>
          <div className="font-semibold text-zinc-900">{invoice.customer_name || 'Customer'}</div>
          <div className="text-xs text-zinc-600 font-mono-num mt-0.5">{invoice.customer_mobile}</div>
          {invoice.customer_address ? (
            <div className="text-xs text-zinc-600 mt-0.5">{invoice.customer_address}</div>
          ) : null}
        </div>
        <div className="sm:text-right">
          <div className="text-xs font-medium text-zinc-500 mb-1">Vehicle Details</div>
          <div className="font-mono-num font-semibold text-zinc-900">{invoice.registration_number}</div>
          <div className="text-xs text-zinc-600 mt-0.5">
            {[invoice.brand, invoice.model].filter(Boolean).join(' ')} ({invoice.vehicle_type})
          </div>
          {invoice.service_code ? (
            <div className="text-xs text-zinc-500 font-mono-num mt-0.5">
              Service Job: {invoice.service_code}
            </div>
          ) : null}
        </div>
      </div>

      {/* Service description */}
      <div className="py-3 border-b border-zinc-200">
        <div className="text-xs font-medium text-zinc-500">Service Description</div>
        <p className="text-sm text-zinc-900 mt-1 mb-0">{invoice.service_description}</p>
      </div>

      {/* Line items table */}
      <div className="overflow-x-auto mt-4">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="border-b border-zinc-300 text-xs text-zinc-600">
              <th className="text-left py-2 font-medium">#</th>
              <th className="text-left py-2 font-medium">Particulars / Spare Parts</th>
              <th className="text-right py-2 font-medium">Qty</th>
              <th className="text-right py-2 font-medium">Rate</th>
              <th className="text-right py-2 font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            {invoice.spare_parts.map((part, idx) => {
              const lineTotal = part.total ?? part.qty * part.unitPrice;
              return (
                <tr key={`${part.name}-${idx}`} className="border-b border-zinc-100">
                  <td className="py-2 text-zinc-500 font-mono-num">{idx + 1}</td>
                  <td className="py-2 text-zinc-900">{part.name}</td>
                  <td className="py-2 text-right font-mono-num text-zinc-700">{part.qty}</td>
                  <td className="py-2 text-right font-mono-num text-zinc-700">
                    {formatRupees(part.unitPrice, true)}
                  </td>
                  <td className="py-2 text-right font-mono-num font-medium text-zinc-900">
                    {formatRupees(lineTotal, true)}
                  </td>
                </tr>
              );
            })}
            {invoice.labour_charges > 0 ? (
              <tr className="border-b border-zinc-100">
                <td className="py-2 text-zinc-500">—</td>
                <td className="py-2 text-zinc-900">Labour & Service Charges</td>
                <td className="py-2 text-right font-mono-num text-zinc-700">1</td>
                <td className="py-2 text-right font-mono-num text-zinc-700">
                  {formatRupees(invoice.labour_charges, true)}
                </td>
                <td className="py-2 text-right font-mono-num font-medium text-zinc-900">
                  {formatRupees(invoice.labour_charges, true)}
                </td>
              </tr>
            ) : null}
            {invoice.additional_charges > 0 ? (
              <tr className="border-b border-zinc-100">
                <td className="py-2 text-zinc-500">—</td>
                <td className="py-2 text-zinc-900">
                  {invoice.additional_charges_note || 'Additional Charges'}
                </td>
                <td className="py-2 text-right font-mono-num text-zinc-700">1</td>
                <td className="py-2 text-right font-mono-num text-zinc-700">
                  {formatRupees(invoice.additional_charges, true)}
                </td>
                <td className="py-2 text-right font-mono-num font-medium text-zinc-900">
                  {formatRupees(invoice.additional_charges, true)}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {/* Totals & UPI QR */}
      <div className="mt-5 flex flex-col sm:flex-row justify-between gap-6 items-start">
        <div className="flex items-start gap-3">
          {showQr && settings?.qrUrl ? (
            <img
              src={settings.qrUrl}
              alt="Shop UPI QR"
              className="w-24 h-24 object-contain rounded-lg border border-zinc-200 p-1 bg-white"
            />
          ) : null}
          <div className="text-xs text-zinc-600 space-y-1">
            {settings?.upiId ? (
              <div>
                <div className="font-medium text-zinc-800">UPI Payment ID</div>
                <div className="font-mono-num">{settings.upiId}</div>
              </div>
            ) : null}
            {invoice.notes ? (
              <div className="pt-1">
                <span className="font-medium text-zinc-800">Notes:</span> {invoice.notes}
              </div>
            ) : null}
          </div>
        </div>

        <div className="w-full sm:w-72 space-y-1.5 text-sm">
          <div className="flex justify-between text-zinc-600">
            <span>Parts Subtotal</span>
            <span className="font-mono-num">{formatRupees(invoice.parts_subtotal, true)}</span>
          </div>
          <div className="flex justify-between text-zinc-600">
            <span>Labour Charges</span>
            <span className="font-mono-num">{formatRupees(invoice.labour_charges, true)}</span>
          </div>
          {invoice.additional_charges > 0 ? (
            <div className="flex justify-between text-zinc-600">
              <span>Additional Charges</span>
              <span className="font-mono-num">{formatRupees(invoice.additional_charges, true)}</span>
            </div>
          ) : null}
          {invoice.discount > 0 ? (
            <div className="flex justify-between text-emerald-700">
              <span>Discount</span>
              <span className="font-mono-num">- {formatRupees(invoice.discount, true)}</span>
            </div>
          ) : null}
          <div className="flex justify-between pt-2 border-t border-zinc-300 font-semibold text-base text-zinc-900">
            <span>Total Amount</span>
            <span className="font-mono-num">{formatRupees(invoice.total_amount, true)}</span>
          </div>
          <div className="flex justify-between text-zinc-600">
            <span>Advance / Paid</span>
            <span className="font-mono-num">{formatRupees(invoice.paid_amount, true)}</span>
          </div>
          <div
            className="flex justify-between pt-1.5 border-t border-zinc-200 font-semibold"
            style={{ color: invoice.balance_amount > 0 ? '#b91c1c' : '#15803d' }}
          >
            <span>Remaining Balance</span>
            <span className="font-mono-num">{formatRupees(invoice.balance_amount, true)}</span>
          </div>
        </div>
      </div>

      {/* Footer */}
      {(design?.footerNote || design?.termsText) ? (
        <div className="mt-6 pt-4 border-t border-zinc-200 text-xs text-zinc-500 space-y-1">
          {design?.footerNote ? <div className="font-medium text-zinc-700">{design.footerNote}</div> : null}
          {design?.termsText ? <div>{design.termsText}</div> : null}
        </div>
      ) : null}
    </div>
  );
}
