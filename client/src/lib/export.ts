import type { Invoice, ShopSettings } from '../types';
import { formatIstDate } from './format';

function pdfMoney(value: number): string {
  const num = Number(value ?? 0);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isNaN(num) ? 0 : num);
  return `Rs. ${formatted}`;
}

async function fetchImageAsDataUrl(url: string): Promise<string | null> {
  try {
    const resp = await fetch(url, { credentials: 'include' });
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function downloadInvoicePdf(invoice: Invoice, settings: ShopSettings | null) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const shopName = settings?.shopName || 'LOKESH MOTORS';
  const showLogo = settings?.invoiceDesign?.showLogo !== false && Boolean(settings?.logoUrl);

  let headerY = 16;
  let textStartX = 14;

  if (showLogo && settings?.logoUrl) {
    const logoData = await fetchImageAsDataUrl(settings.logoUrl);
    if (logoData) {
      try {
        doc.addImage(logoData, 'PNG', 14, 12, 18, 18);
        textStartX = 36;
      } catch {
        // ignore unsupported image formats
      }
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(24, 24, 27);
  doc.text(shopName, textStartX, headerY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(82, 82, 91);
  if (settings?.tagline) {
    headerY += 5;
    doc.text(settings.tagline, textStartX, headerY);
  }
  if (settings?.address) {
    headerY += 4.5;
    doc.text(settings.address, textStartX, headerY);
  }
  const contactParts = [
    settings?.phone ? `Ph: ${settings.phone}` : '',
    settings?.gstNumber ? `GSTIN: ${settings.gstNumber}` : '',
  ].filter(Boolean);
  if (contactParts.length > 0) {
    headerY += 4.5;
    doc.text(contactParts.join('  |  '), textStartX, headerY);
  }

  // Right-aligned invoice metadata box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(217, 119, 6);
  doc.text('SERVICE INVOICE', pageW - 14, 16, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(24, 24, 27);
  doc.text(`Invoice No: ${invoice.invoice_number}`, pageW - 14, 22, { align: 'right' });
  doc.text(`Date: ${formatIstDate(invoice.invoice_date)}`, pageW - 14, 27, { align: 'right' });
  doc.text(`Status: ${invoice.payment_status.toUpperCase()}`, pageW - 14, 32, { align: 'right' });

  const dividerY = Math.max(headerY + 6, 38);
  doc.setDrawColor(212, 212, 216);
  doc.line(14, dividerY, pageW - 14, dividerY);

  // Customer & Vehicle details
  const infoY = dividerY + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(113, 113, 122);
  doc.text('BILLED TO', 14, infoY);
  doc.text('VEHICLE DETAILS', pageW / 2 + 4, infoY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(24, 24, 27);
  doc.text(invoice.customer_name || 'Customer', 14, infoY + 5.5);
  doc.text(invoice.registration_number || '—', pageW / 2 + 4, infoY + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(63, 63, 70);
  doc.text(`Mobile: ${invoice.customer_mobile || '—'}`, 14, infoY + 10.5);
  if (invoice.customer_address) {
    doc.text(invoice.customer_address.slice(0, 55), 14, infoY + 15.5);
  }
  doc.text(
    `${[invoice.brand, invoice.model].filter(Boolean).join(' ')} (${invoice.vehicle_type || 'Two-Wheeler'})`,
    pageW / 2 + 4,
    infoY + 10.5,
  );
  if (invoice.service_code) {
    doc.text(`Service Job ID: ${invoice.service_code}`, pageW / 2 + 4, infoY + 15.5);
  }

  const descY = infoY + 23;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(113, 113, 122);
  doc.text('SERVICE DESCRIPTION', 14, descY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(24, 24, 27);
  const descLines = doc.splitTextToSize(invoice.service_description, pageW - 28);
  doc.text(descLines, 14, descY + 5);

  const tableStartY = descY + 7 + descLines.length * 4.5;
  const rows: (string | number)[][] = invoice.spare_parts.map((part, i) => [
    i + 1,
    part.name,
    part.qty,
    pdfMoney(part.unitPrice),
    pdfMoney(part.total ?? part.qty * part.unitPrice),
  ]);

  if (invoice.labour_charges > 0) {
    rows.push(['—', 'Labour & Service Charges', 1, pdfMoney(invoice.labour_charges), pdfMoney(invoice.labour_charges)]);
  }
  if (invoice.additional_charges > 0) {
    rows.push([
      '—',
      invoice.additional_charges_note || 'Additional Charges',
      1,
      pdfMoney(invoice.additional_charges),
      pdfMoney(invoice.additional_charges),
    ]);
  }

  autoTable(doc, {
    startY: tableStartY,
    head: [['#', 'Particulars / Spare Part', 'Qty', 'Unit Price', 'Amount']],
    body: rows.length > 0 ? rows : [['1', invoice.service_description, 1, pdfMoney(invoice.total_amount), pdfMoney(invoice.total_amount)]],
    theme: 'grid',
    headStyles: { fillColor: [24, 24, 27], textColor: 255, fontSize: 9 },
    styles: { fontSize: 9, cellPadding: 3, textColor: [24, 24, 27] },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
      2: { cellWidth: 16, halign: 'right' },
      3: { cellWidth: 32, halign: 'right' },
      4: { cellWidth: 34, halign: 'right' },
    },
  });

  const afterTableY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  const sumX = pageW - 14;
  const labelX = pageW - 68;

  const summaryRows: [string, string, boolean?][] = [
    ['Parts Subtotal', pdfMoney(invoice.parts_subtotal)],
    ['Labour Charges', pdfMoney(invoice.labour_charges)],
  ];
  if (invoice.additional_charges > 0) {
    summaryRows.push(['Additional Charges', pdfMoney(invoice.additional_charges)]);
  }
  if (invoice.discount > 0) {
    summaryRows.push(['Discount', `- ${pdfMoney(invoice.discount)}`]);
  }
  summaryRows.push(['Total Amount', pdfMoney(invoice.total_amount), true]);
  summaryRows.push(['Paid / Advance', pdfMoney(invoice.paid_amount)]);
  summaryRows.push(['Remaining Balance', pdfMoney(invoice.balance_amount), true]);

  let y = afterTableY;
  for (const [label, val, bold] of summaryRows) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 10 : 9.5);
    doc.text(label, labelX, y);
    doc.text(val, sumX, y, { align: 'right' });
    y += 5.5;
  }

  if (settings?.upiId) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(82, 82, 91);
    doc.text(`UPI Payment ID: ${settings.upiId}`, 14, afterTableY + 4);
  }

  const footerY = Math.max(y + 10, 260);
  doc.setDrawColor(228, 228, 231);
  doc.line(14, footerY - 4, pageW - 14, footerY - 4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(113, 113, 122);
  if (settings?.invoiceDesign?.footerNote) {
    doc.text(settings.invoiceDesign.footerNote, 14, footerY + 1);
  }
  if (settings?.invoiceDesign?.termsText) {
    const termLines = doc.splitTextToSize(settings.invoiceDesign.termsText, pageW - 28);
    doc.text(termLines, 14, footerY + 6);
  }

  doc.save(`${invoice.invoice_number}.pdf`);
}

export async function exportReportPdf(params: {
  title: string;
  subtitle: string;
  headers: string[];
  rows: (string | number)[][];
  filename: string;
  shopName?: string;
}) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF({ orientation: params.headers.length > 6 ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(24, 24, 27);
  doc.text(params.shopName || 'LOKESH MOTORS', 14, 15);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(217, 119, 6);
  doc.text(params.title, 14, 22);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(82, 82, 91);
  doc.text(params.subtitle, 14, 27);

  autoTable(doc, {
    startY: 32,
    head: [params.headers],
    body: params.rows,
    theme: 'striped',
    headStyles: { fillColor: [24, 24, 27], textColor: 255, fontSize: 8.5 },
    styles: { fontSize: 8, cellPadding: 2.5 },
  });

  doc.save(params.filename.endsWith('.pdf') ? params.filename : `${params.filename}.pdf`);
}

export async function exportReportExcel(params: {
  sheetName: string;
  title: string;
  headers: string[];
  rows: (string | number)[][];
  filename: string;
}) {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Lokesh Motors';
  workbook.created = new Date();
  const sheet = workbook.addWorksheet(params.sheetName.slice(0, 31));

  sheet.addRow([params.title]);
  sheet.getRow(1).font = { bold: true, size: 13 };
  sheet.addRow([`Exported: ${formatIstDate(new Date().toISOString())}`]);
  sheet.addRow([]);

  const headerRow = sheet.addRow(params.headers);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF18181B' },
  };

  for (const r of params.rows) {
    sheet.addRow(r);
  }

  sheet.columns.forEach((col, i) => {
    const headerLen = params.headers[i]?.length || 12;
    const maxDataLen = params.rows.reduce((max, row) => Math.max(max, String(row[i] ?? '').length), 0);
    col.width = Math.min(42, Math.max(12, headerLen + 4, maxDataLen + 3));
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = params.filename.endsWith('.xlsx') ? params.filename : `${params.filename}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
