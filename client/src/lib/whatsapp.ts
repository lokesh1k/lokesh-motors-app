import { formatRupees } from './format';
import type { Invoice, ServiceJob, ShopSettings } from '../types';

export function formatWhatsAppPhone(mobile: string): string {
  const digits = mobile.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

export function buildWhatsAppUrl(mobile: string, message: string): string {
  const phone = formatWhatsAppPhone(mobile);
  const encoded = encodeURIComponent(message);
  return `https://wa.me/${phone}?text=${encoded}`;
}

export function buildVehicleReadyMessage(params: {
  service: ServiceJob;
  settings: ShopSettings | null;
}): string {
  const { service, settings } = params;
  const shopName = settings?.shopName || 'LOKESH MOTORS';
  const shopPhone = settings?.phone || settings?.whatsappNumber || '';
  const vehicleLabel = [service.brand, service.model].filter(Boolean).join(' ');
  const lines = [
    `Hello ${service.customer_name || 'Customer'},`,
    '',
    `Your two-wheeler (${service.registration_number || ''}${vehicleLabel ? ` - ${vehicleLabel}` : ''}) at *${shopName}* is now *${service.status}*.`,
    `Job ID: ${service.service_code}`,
  ];

  if (service.invoice_number && service.invoice_total !== null && service.invoice_total !== undefined) {
    lines.push(`Invoice No: ${service.invoice_number}`);
    lines.push(`Total Bill Amount: ${formatRupees(service.invoice_total)}`);
    if ((service.invoice_balance ?? 0) > 0) {
      lines.push(`Remaining Balance: ${formatRupees(service.invoice_balance)}`);
    } else {
      lines.push('Payment Status: Paid');
    }
  } else if (service.estimated_cost > 0) {
    lines.push(`Estimated Service Amount: ${formatRupees(service.estimated_cost)}`);
  }

  if (settings?.upiId) {
    lines.push(`Shop UPI ID: ${settings.upiId}`);
  }
  if (shopPhone) {
    lines.push(`Contact: ${shopPhone}`);
  }

  lines.push('', `Thank you,`, shopName);
  return lines.join('\n');
}

export function buildInvoiceShareMessage(params: {
  invoice: Invoice;
  settings: ShopSettings | null;
}): string {
  const { invoice, settings } = params;
  const shopName = settings?.shopName || 'LOKESH MOTORS';
  const shopPhone = settings?.phone || settings?.whatsappNumber || '';
  const vehicleLabel = [invoice.brand, invoice.model].filter(Boolean).join(' ');

  const lines = [
    `Hello ${invoice.customer_name || 'Customer'},`,
    '',
    `Here is your service bill summary from *${shopName}*:`,
    `Invoice No: *${invoice.invoice_number}*`,
    `Vehicle: ${invoice.registration_number || ''}${vehicleLabel ? ` (${vehicleLabel})` : ''}`,
    `Service: ${invoice.service_description}`,
    '',
  ];

  if (invoice.spare_parts.length > 0) {
    lines.push('Spare Parts:');
    for (const part of invoice.spare_parts) {
      const total = part.total ?? part.qty * part.unitPrice;
      lines.push(`- ${part.name} x${part.qty}: ${formatRupees(total)}`);
    }
  }

  lines.push(`Labour Charges: ${formatRupees(invoice.labour_charges)}`);
  if (invoice.additional_charges > 0) {
    lines.push(`Additional Charges: ${formatRupees(invoice.additional_charges)}`);
  }
  if (invoice.discount > 0) {
    lines.push(`Discount: -${formatRupees(invoice.discount)}`);
  }
  lines.push(`*Total Amount: ${formatRupees(invoice.total_amount)}*`);
  lines.push(`Paid: ${formatRupees(invoice.paid_amount)}`);
  lines.push(`*Remaining Balance: ${formatRupees(invoice.balance_amount)}* (${invoice.payment_status})`);

  if (invoice.balance_amount > 0 && settings?.upiId) {
    lines.push('', `UPI Payment ID: ${settings.upiId}`);
  }
  if (shopPhone) {
    lines.push(`Shop Contact: ${shopPhone}`);
  }
  lines.push('', `Thank you for visiting ${shopName}.`);
  return lines.join('\n');
}
