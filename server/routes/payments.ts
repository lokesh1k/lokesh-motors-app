import crypto from 'node:crypto';
import { Router } from 'express';
import { getDb } from '../db/adapter.js';
import { nextSequenceCode } from '../db/schema.js';
import { requirePermission } from '../auth/middleware.js';
import { realtimeHub } from '../realtime/ws.js';
import { logActivity } from '../utils/activity.js';
import { nowIso, roundMoney } from '../utils/normalize.js';
import { PaymentCreateSchema } from '../utils/validation.js';

const router = Router();

router.get(
  '/',
  requirePermission('managePayments', 'manageBilling', 'viewDashboard', 'viewReports'),
  async (req, res, next) => {
    try {
      const q = String(req.query.q || '').trim().toLowerCase();
      const method = String(req.query.method || '').trim();
      const dateFrom = String(req.query.dateFrom || '').trim();
      const dateTo = String(req.query.dateTo || '').trim();

      const db = getDb();
      const payments = await db.query<Record<string, unknown>>(
        `SELECT
          p.*,
          i.invoice_number,
          i.total_amount AS invoice_total,
          i.paid_amount AS invoice_paid,
          i.balance_amount AS invoice_balance,
          i.payment_status AS invoice_status,
          c.name AS customer_name,
          c.mobile AS customer_mobile,
          v.registration_number,
          v.brand,
          v.model
         FROM payments p
         INNER JOIN invoices i ON i.id = p.invoice_id
         INNER JOIN customers c ON c.id = p.customer_id
         INNER JOIN vehicles v ON v.id = i.vehicle_id
         ORDER BY p.received_at DESC, p.created_at DESC`,
      );

      const filtered = payments.filter((p) => {
        if (method && p.payment_method !== method) return false;
        if (dateFrom && String(p.received_at || '').slice(0, 10) < dateFrom) return false;
        if (dateTo && String(p.received_at || '').slice(0, 10) > dateTo) return false;
        if (!q) return true;
        return (
          String(p.payment_code || '').toLowerCase().includes(q) ||
          String(p.invoice_number || '').toLowerCase().includes(q) ||
          String(p.customer_name || '').toLowerCase().includes(q) ||
          String(p.customer_mobile || '').toLowerCase().includes(q) ||
          String(p.registration_number || '').toLowerCase().includes(q) ||
          String(p.reference_number || '').toLowerCase().includes(q)
        );
      });

      const pendingInvoices = await db.query<Record<string, unknown>>(
        `SELECT
          i.*,
          c.name AS customer_name,
          c.mobile AS customer_mobile,
          v.registration_number,
          v.brand,
          v.model
         FROM invoices i
         INNER JOIN customers c ON c.id = i.customer_id
         INNER JOIN vehicles v ON v.id = i.vehicle_id
         WHERE i.balance_amount > 0
         ORDER BY i.invoice_date DESC`,
      );

      const settings = await db.get<{
        upi_id: string;
        upi_payee_name: string;
        qr_asset_id: string;
        shop_name: string;
      }>('SELECT upi_id, upi_payee_name, qr_asset_id, shop_name FROM shop_settings WHERE id = ?', [
        'default',
      ]);

      res.json({
        payments: filtered,
        pendingInvoices,
        upiConfig: {
          shopName: settings?.shop_name || 'LOKESH MOTORS',
          upiId: settings?.upi_id || '',
          upiPayeeName: settings?.upi_payee_name || settings?.shop_name || 'LOKESH MOTORS',
          qrUrl: settings?.qr_asset_id ? `/api/media/${settings.qr_asset_id}` : null,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

router.post('/', requirePermission('managePayments'), async (req, res, next) => {
  try {
    const parsed = PaymentCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid payment details' });
      return;
    }

    const data = parsed.data;
    const db = getDb();
    const paymentAmount = roundMoney(data.amount);
    const now = nowIso();
    const receivedAt = data.receivedAt ? new Date(data.receivedAt).toISOString() : now;
    const paymentId = crypto.randomUUID();
    let paymentCode = '';

    await db.transaction(async (tx) => {
      const invoice = await tx.get<{
        id: string;
        invoice_number: string;
        customer_id: string;
        total_amount: number;
        paid_amount: number;
        balance_amount: number;
        payment_status: string;
      }>(
        'SELECT id, invoice_number, customer_id, total_amount, paid_amount, balance_amount, payment_status FROM invoices WHERE id = ?',
        [data.invoiceId],
      );

      if (!invoice) {
        throw Object.assign(new Error('Invoice not found'), { status: 404 });
      }

      const balance = roundMoney(Number(invoice.balance_amount));
      if (balance <= 0) {
        throw Object.assign(new Error('This invoice is already fully paid'), { status: 400 });
      }
      if (paymentAmount > balance + 0.01) {
        throw Object.assign(
          new Error(`Payment amount (₹${paymentAmount}) exceeds remaining balance (₹${balance})`),
          { status: 400 },
        );
      }

      const actualAmount = Math.min(paymentAmount, balance);
      const nextPaid = roundMoney(Number(invoice.paid_amount) + actualAmount);
      const nextBalance = roundMoney(Math.max(0, Number(invoice.total_amount) - nextPaid));
      const nextStatus: 'Unpaid' | 'Partial' | 'Paid' =
        nextBalance <= 0 ? 'Paid' : nextPaid > 0 ? 'Partial' : 'Unpaid';

      paymentCode = await nextSequenceCode(tx, 'payment', 'PAY');

      await tx.run(
        `INSERT INTO payments (
          id, payment_code, invoice_id, customer_id, amount,
          payment_type, payment_method, reference_number, notes,
          received_at, confirmed_by_id, confirmed_by_name, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          paymentId,
          paymentCode,
          invoice.id,
          invoice.customer_id,
          actualAmount,
          data.paymentType,
          data.paymentMethod,
          data.referenceNumber || '',
          data.notes || '',
          receivedAt,
          req.authUser!.id,
          req.authUser!.name,
          now,
        ],
      );

      await tx.run(
        `UPDATE invoices SET paid_amount = ?, balance_amount = ?, payment_status = ?, updated_at = ? WHERE id = ?`,
        [nextPaid, nextBalance, nextStatus, now, invoice.id],
      );

      await tx.run(
        `INSERT INTO invoice_audit_logs (
          id, invoice_id, action, reason, before_json, after_json, edited_by_id, edited_by_name, edited_at
        ) VALUES (?, ?, 'PAYMENT_APPLIED', ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          invoice.id,
          `${data.paymentMethod} payment confirmed (${paymentCode})`,
          JSON.stringify({
            paidAmount: invoice.paid_amount,
            balanceAmount: invoice.balance_amount,
            paymentStatus: invoice.payment_status,
          }),
          JSON.stringify({
            paidAmount: nextPaid,
            balanceAmount: nextBalance,
            paymentStatus: nextStatus,
            paymentCode,
            amount: actualAmount,
            method: data.paymentMethod,
          }),
          req.authUser!.id,
          req.authUser!.name,
          now,
        ],
      );

      await logActivity(tx, {
        entityType: 'payment',
        entityId: paymentId,
        action: 'confirmed',
        summary: `Payment ${paymentCode} of ₹${actualAmount.toLocaleString('en-IN')} (${data.paymentMethod}) confirmed for ${invoice.invoice_number}`,
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
      });
    });

    const created = await db.get('SELECT * FROM payments WHERE id = ?', [paymentId]);
    realtimeHub.broadcast('payment:changed', { action: 'created', id: paymentId, invoiceId: data.invoiceId });
    realtimeHub.broadcast('invoice:changed', { action: 'updated', id: data.invoiceId });

    res.status(201).json({ payment: created });
  } catch (err: unknown) {
    const status = (err as { status?: number })?.status;
    if (status) {
      res.status(status).json({ error: (err as Error).message });
      return;
    }
    next(err);
  }
});

export default router;
