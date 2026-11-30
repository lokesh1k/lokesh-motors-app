import crypto from 'node:crypto';
import { Router } from 'express';
import { getDb } from '../db/adapter.js';
import { nextSequenceCode } from '../db/schema.js';
import { requireAdmin, requirePermission } from '../auth/middleware.js';
import { realtimeHub } from '../realtime/ws.js';
import { logActivity } from '../utils/activity.js';
import { nowIso, roundMoney } from '../utils/normalize.js';
import { InvoiceCreateSchema, InvoiceUpdateSchema } from '../utils/validation.js';

const router = Router();

function computeInvoiceTotals(params: {
  spareParts: { name: string; qty: number; unitPrice: number }[];
  labourCharges: number;
  additionalCharges: number;
  discount: number;
  paidAmount: number;
}) {
  const normalizedParts = params.spareParts.map((p) => {
    const qty = roundMoney(p.qty);
    const unitPrice = roundMoney(p.unitPrice);
    const total = roundMoney(qty * unitPrice);
    return { name: p.name, qty, unitPrice, total };
  });

  const partsSubtotal = roundMoney(normalizedParts.reduce((acc, p) => acc + p.total, 0));
  const labour = roundMoney(params.labourCharges);
  const additional = roundMoney(params.additionalCharges);
  const discount = roundMoney(params.discount);
  const gross = roundMoney(partsSubtotal + labour + additional);
  const totalAmount = roundMoney(Math.max(0, gross - discount));
  const paidAmount = roundMoney(Math.min(Math.max(0, params.paidAmount), totalAmount));
  const balanceAmount = roundMoney(Math.max(0, totalAmount - paidAmount));
  const paymentStatus: 'Unpaid' | 'Partial' | 'Paid' =
    totalAmount === 0 || balanceAmount === 0
      ? 'Paid'
      : paidAmount > 0
        ? 'Partial'
        : 'Unpaid';

  return {
    normalizedParts,
    partsSubtotal,
    labour,
    additional,
    discount,
    totalAmount,
    paidAmount,
    balanceAmount,
    paymentStatus,
  };
}

router.get(
  '/',
  requirePermission('manageBilling', 'managePayments', 'viewDashboard', 'viewReports'),
  async (req, res, next) => {
    try {
      const q = String(req.query.q || '').trim().toLowerCase();
      const paymentStatus = String(req.query.paymentStatus || '').trim();
      const dateFrom = String(req.query.dateFrom || '').trim();
      const dateTo = String(req.query.dateTo || '').trim();

      const db = getDb();
      const rows = await db.query<Record<string, unknown>>(
        `SELECT
          i.*,
          c.name AS customer_name,
          c.mobile AS customer_mobile,
          c.address AS customer_address,
          v.registration_number,
          v.registration_normalized,
          v.brand,
          v.model,
          v.vehicle_type,
          s.service_code
         FROM invoices i
         INNER JOIN customers c ON c.id = i.customer_id
         INNER JOIN vehicles v ON v.id = i.vehicle_id
         LEFT JOIN services s ON s.id = i.service_id
         ORDER BY i.invoice_date DESC, i.created_at DESC`,
      );

      const normNeedle = q.replace(/[^a-z0-9]/gi, '').toUpperCase();
      const filtered = rows
        .map((r): Record<string, unknown> => ({
          ...r,
          spare_parts: safeParseParts(r.spare_parts_json),
        }))
        .filter((r) => {
          if (paymentStatus && r.payment_status !== paymentStatus) return false;
          if (dateFrom && String(r.invoice_date || '').slice(0, 10) < dateFrom) return false;
          if (dateTo && String(r.invoice_date || '').slice(0, 10) > dateTo) return false;
          if (!q) return true;
          return (
            String(r.invoice_number || '').toLowerCase().includes(q) ||
            String(r.customer_name || '').toLowerCase().includes(q) ||
            String(r.customer_mobile || '').toLowerCase().includes(q) ||
            String(r.registration_number || '').toLowerCase().includes(q) ||
            (normNeedle.length >= 2 && String(r.registration_normalized || '').includes(normNeedle)) ||
            String(r.service_code || '').toLowerCase().includes(q)
          );
        });

      res.json({ invoices: filtered });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/:id',
  requirePermission('manageBilling', 'managePayments', 'viewDashboard', 'viewReports'),
  async (req, res, next) => {
    try {
      const db = getDb();
      const invoice = await db.get<Record<string, unknown>>(
        `SELECT
          i.*,
          c.name AS customer_name,
          c.mobile AS customer_mobile,
          c.alt_mobile AS customer_alt_mobile,
          c.address AS customer_address,
          v.registration_number,
          v.brand,
          v.model,
          v.vehicle_type,
          s.service_code,
          s.status AS service_status
         FROM invoices i
         INNER JOIN customers c ON c.id = i.customer_id
         INNER JOIN vehicles v ON v.id = i.vehicle_id
         LEFT JOIN services s ON s.id = i.service_id
         WHERE i.id = ?`,
        [req.params.id],
      );

      if (!invoice) {
        res.status(404).json({ error: 'Invoice not found' });
        return;
      }

      const payments = await db.query(
        'SELECT * FROM payments WHERE invoice_id = ? ORDER BY received_at DESC',
        [req.params.id],
      );
      const auditHistory = await db.query(
        'SELECT * FROM invoice_audit_logs WHERE invoice_id = ? ORDER BY edited_at DESC',
        [req.params.id],
      );

      res.json({
        invoice: {
          ...invoice,
          spare_parts: safeParseParts(invoice.spare_parts_json),
        },
        payments,
        auditHistory,
      });
    } catch (err) {
      next(err);
    }
  },
);

router.post('/', requirePermission('manageBilling'), async (req, res, next) => {
  try {
    const parsed = InvoiceCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid invoice data' });
      return;
    }

    const data = parsed.data;
    const db = getDb();

    const vehicle = await db.get<{
      id: string;
      customer_id: string;
      registration_number: string;
    }>('SELECT id, customer_id, registration_number FROM vehicles WHERE id = ?', [data.vehicleId]);
    if (!vehicle) {
      res.status(404).json({ error: 'Vehicle not found' });
      return;
    }
    if (vehicle.customer_id !== data.customerId) {
      res.status(400).json({ error: 'Vehicle does not belong to selected customer' });
      return;
    }

    if (data.serviceId) {
      const svc = await db.get<{ id: string }>('SELECT id FROM services WHERE id = ?', [
        data.serviceId,
      ]);
      if (!svc) {
        res.status(404).json({ error: 'Linked service job not found' });
        return;
      }
      const existingSvcInvoice = await db.get<{ id: string; invoice_number: string }>(
        'SELECT id, invoice_number FROM invoices WHERE service_id = ?',
        [data.serviceId],
      );
      if (existingSvcInvoice) {
        res.status(409).json({
          error: `An invoice (${existingSvcInvoice.invoice_number}) already exists for this service job`,
          existingInvoiceId: existingSvcInvoice.id,
        });
        return;
      }
    }

    const settings = await db.get<{ invoice_prefix: string }>(
      'SELECT invoice_prefix FROM shop_settings WHERE id = ?',
      ['default'],
    );
    const prefix = settings?.invoice_prefix || 'LM-INV';

    const requestedAdvance = roundMoney(data.advancePayment || 0);
    const totals = computeInvoiceTotals({
      spareParts: data.spareParts,
      labourCharges: data.labourCharges,
      additionalCharges: data.additionalCharges,
      discount: data.discount,
      paidAmount: requestedAdvance,
    });

    if (requestedAdvance > totals.totalAmount) {
      res.status(400).json({
        error: 'Advance payment cannot exceed the total invoice amount',
      });
      return;
    }

    const now = nowIso();
    const invoiceDate = data.invoiceDate ? new Date(data.invoiceDate).toISOString() : now;
    const invoiceId = crypto.randomUUID();
    let invoiceNumber = '';

    await db.transaction(async (tx) => {
      invoiceNumber = await nextSequenceCode(tx, 'invoice', prefix);

      await tx.run(
        `INSERT INTO invoices (
          id, invoice_number, service_id, customer_id, vehicle_id,
          service_description, spare_parts_json, parts_subtotal,
          labour_charges, additional_charges, additional_charges_note,
          discount, total_amount, paid_amount, balance_amount,
          payment_status, invoice_date, notes,
          created_by_id, created_by_name, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          invoiceId,
          invoiceNumber,
          data.serviceId || null,
          data.customerId,
          data.vehicleId,
          data.serviceDescription,
          JSON.stringify(totals.normalizedParts),
          totals.partsSubtotal,
          totals.labour,
          totals.additional,
          data.additionalChargesNote || '',
          totals.discount,
          totals.totalAmount,
          totals.paidAmount,
          totals.balanceAmount,
          totals.paymentStatus,
          invoiceDate,
          data.notes || '',
          req.authUser!.id,
          req.authUser!.name,
          now,
          now,
        ],
      );

      if (totals.paidAmount > 0) {
        const payCode = await nextSequenceCode(tx, 'payment', 'PAY');
        await tx.run(
          `INSERT INTO payments (
            id, payment_code, invoice_id, customer_id, amount,
            payment_type, payment_method, reference_number, notes,
            received_at, confirmed_by_id, confirmed_by_name, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            crypto.randomUUID(),
            payCode,
            invoiceId,
            data.customerId,
            totals.paidAmount,
            totals.balanceAmount === 0 ? 'Final' : 'Advance',
            data.advanceMethod || 'Cash',
            data.advanceReference || '',
            'Recorded at invoice generation',
            now,
            req.authUser!.id,
            req.authUser!.name,
            now,
          ],
        );
      }

      const afterSnapshot = {
        invoiceNumber,
        partsSubtotal: totals.partsSubtotal,
        labourCharges: totals.labour,
        additionalCharges: totals.additional,
        discount: totals.discount,
        totalAmount: totals.totalAmount,
        paidAmount: totals.paidAmount,
        balanceAmount: totals.balanceAmount,
        paymentStatus: totals.paymentStatus,
        spareParts: totals.normalizedParts,
      };

      await tx.run(
        `INSERT INTO invoice_audit_logs (
          id, invoice_id, action, reason, before_json, after_json, edited_by_id, edited_by_name, edited_at
        ) VALUES (?, ?, 'CREATED', 'Initial invoice generated', NULL, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          invoiceId,
          JSON.stringify(afterSnapshot),
          req.authUser!.id,
          req.authUser!.name,
          now,
        ],
      );

      await logActivity(tx, {
        entityType: 'invoice',
        entityId: invoiceId,
        action: 'created',
        summary: `Invoice ${invoiceNumber} generated for ${vehicle.registration_number} (₹${totals.totalAmount.toLocaleString('en-IN')})`,
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
      });
    });

    const created = await db.get('SELECT * FROM invoices WHERE id = ?', [invoiceId]);
    realtimeHub.broadcast('invoice:changed', { action: 'created', id: invoiceId });
    if (totals.paidAmount > 0) {
      realtimeHub.broadcast('payment:changed', { action: 'created', invoiceId });
    }

    res.status(201).json({ invoice: created });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', requirePermission('editInvoices'), async (req, res, next) => {
  try {
    const parsed = InvoiceUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid invoice update' });
      return;
    }

    const db = getDb();
    const existing = await db.get<Record<string, unknown>>(
      'SELECT * FROM invoices WHERE id = ?',
      [req.params.id],
    );
    if (!existing) {
      res.status(404).json({ error: 'Invoice not found' });
      return;
    }

    const data = parsed.data;
    const actualPaid = roundMoney(Number(existing.paid_amount || 0));
    const totals = computeInvoiceTotals({
      spareParts: data.spareParts,
      labourCharges: data.labourCharges,
      additionalCharges: data.additionalCharges,
      discount: data.discount,
      paidAmount: actualPaid,
    });

    if (totals.totalAmount < actualPaid) {
      res.status(400).json({
        error: `New total (₹${totals.totalAmount}) cannot be less than already received payments (₹${actualPaid})`,
      });
      return;
    }

    const now = nowIso();
    const invoiceDate = data.invoiceDate
      ? new Date(data.invoiceDate).toISOString()
      : String(existing.invoice_date);

    const beforeSnapshot = {
      serviceDescription: existing.service_description,
      partsSubtotal: existing.parts_subtotal,
      labourCharges: existing.labour_charges,
      additionalCharges: existing.additional_charges,
      discount: existing.discount,
      totalAmount: existing.total_amount,
      paidAmount: existing.paid_amount,
      balanceAmount: existing.balance_amount,
      paymentStatus: existing.payment_status,
      spareParts: safeParseParts(existing.spare_parts_json),
    };

    const afterSnapshot = {
      serviceDescription: data.serviceDescription,
      partsSubtotal: totals.partsSubtotal,
      labourCharges: totals.labour,
      additionalCharges: totals.additional,
      discount: totals.discount,
      totalAmount: totals.totalAmount,
      paidAmount: actualPaid,
      balanceAmount: roundMoney(totals.totalAmount - actualPaid),
      paymentStatus:
        totals.totalAmount - actualPaid <= 0
          ? 'Paid'
          : actualPaid > 0
            ? 'Partial'
            : 'Unpaid',
      spareParts: totals.normalizedParts,
    };

    await db.transaction(async (tx) => {
      await tx.run(
        `UPDATE invoices SET
          service_description = ?,
          spare_parts_json = ?,
          parts_subtotal = ?,
          labour_charges = ?,
          additional_charges = ?,
          additional_charges_note = ?,
          discount = ?,
          total_amount = ?,
          balance_amount = ?,
          payment_status = ?,
          invoice_date = ?,
          notes = ?,
          updated_at = ?
         WHERE id = ?`,
        [
          data.serviceDescription,
          JSON.stringify(totals.normalizedParts),
          totals.partsSubtotal,
          totals.labour,
          totals.additional,
          data.additionalChargesNote || '',
          totals.discount,
          totals.totalAmount,
          afterSnapshot.balanceAmount,
          afterSnapshot.paymentStatus,
          invoiceDate,
          data.notes || '',
          now,
          req.params.id,
        ],
      );

      await tx.run(
        `INSERT INTO invoice_audit_logs (
          id, invoice_id, action, reason, before_json, after_json, edited_by_id, edited_by_name, edited_at
        ) VALUES (?, ?, 'UPDATED', ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          req.params.id,
          data.editReason,
          JSON.stringify(beforeSnapshot),
          JSON.stringify(afterSnapshot),
          req.authUser!.id,
          req.authUser!.name,
          now,
        ],
      );

      await logActivity(tx, {
        entityType: 'invoice',
        entityId: String(req.params.id),
        action: 'updated',
        summary: `Invoice ${String(existing.invoice_number)} edited: ${data.editReason}`,
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
      });
    });

    const updated = await db.get('SELECT * FROM invoices WHERE id = ?', [req.params.id]);
    realtimeHub.broadcast('invoice:changed', { action: 'updated', id: req.params.id });
    res.json({ invoice: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    const db = getDb();
    const existing = await db.get<{ id: string; invoice_number: string }>(
      'SELECT id, invoice_number FROM invoices WHERE id = ?',
      [req.params.id],
    );
    if (!existing) {
      res.status(404).json({ error: 'Invoice not found' });
      return;
    }

    const payCount = await db.get<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM payments WHERE invoice_id = ?',
      [req.params.id],
    );
    if (Number(payCount?.cnt ?? 0) > 0) {
      res.status(409).json({
        error: 'Cannot delete an invoice that has recorded payments',
      });
      return;
    }

    await db.transaction(async (tx) => {
      await tx.run('DELETE FROM invoice_audit_logs WHERE invoice_id = ?', [req.params.id]);
      await tx.run('DELETE FROM invoices WHERE id = ?', [req.params.id]);
      await logActivity(tx, {
        entityType: 'invoice',
        entityId: String(req.params.id),
        action: 'deleted',
        summary: `Invoice deleted: ${existing.invoice_number}`,
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
      });
    });

    realtimeHub.broadcast('invoice:changed', { action: 'deleted', id: req.params.id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

function safeParseParts(raw: unknown): unknown[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default router;
