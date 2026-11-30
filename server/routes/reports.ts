import { Router } from 'express';
import { getDb } from '../db/adapter.js';
import { requirePermission } from '../auth/middleware.js';
import { roundMoney } from '../utils/normalize.js';

const router = Router();

function toIstDateKey(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

router.get('/', requirePermission('viewReports'), async (req, res, next) => {
  try {
    const db = getDb();
    const dateFrom = String(req.query.dateFrom || '').trim();
    const dateTo = String(req.query.dateTo || '').trim();

    const payments = await db.query<{
      id: string;
      payment_code: string;
      amount: number;
      payment_method: string;
      payment_type: string;
      received_at: string;
      invoice_number: string;
      customer_name: string;
      registration_number: string;
    }>(
      `SELECT p.id, p.payment_code, p.amount, p.payment_method, p.payment_type, p.received_at,
              i.invoice_number, c.name AS customer_name, v.registration_number
       FROM payments p
       INNER JOIN invoices i ON i.id = p.invoice_id
       INNER JOIN customers c ON c.id = p.customer_id
       INNER JOIN vehicles v ON v.id = i.vehicle_id
       ORDER BY p.received_at DESC`,
    );

    const todayKey = toIstDateKey(new Date());
    const nowMs = Date.now();
    const weekStartKey = toIstDateKey(new Date(nowMs - 6 * 86400000));
    const monthPrefix = todayKey.slice(0, 7);
    const yearPrefix = todayKey.slice(0, 4);

    let dailyRevenue = 0;
    let weeklyRevenue = 0;
    let monthlyRevenue = 0;
    let yearlyRevenue = 0;
    const methodTotals: Record<string, number> = { Cash: 0, UPI: 0, Other: 0 };
    const monthlyTrendMap = new Map<string, number>();

    const filteredPayments = payments.filter((p) => {
      const dayKey = toIstDateKey(p.received_at);
      if (dateFrom && dayKey < dateFrom) return false;
      if (dateTo && dayKey > dateTo) return false;
      return true;
    });

    for (const p of payments) {
      const amt = Number(p.amount || 0);
      const dayKey = toIstDateKey(p.received_at);
      if (dayKey === todayKey) dailyRevenue += amt;
      if (dayKey >= weekStartKey && dayKey <= todayKey) weeklyRevenue += amt;
      if (dayKey.startsWith(monthPrefix)) monthlyRevenue += amt;
      if (dayKey.startsWith(yearPrefix)) yearlyRevenue += amt;

      const mKey = dayKey.slice(0, 7);
      monthlyTrendMap.set(mKey, roundMoney((monthlyTrendMap.get(mKey) || 0) + amt));
    }

    for (const p of filteredPayments) {
      const amt = Number(p.amount || 0);
      methodTotals[p.payment_method] = roundMoney((methodTotals[p.payment_method] || 0) + amt);
    }

    const pendingPayments = await db.query(
      `SELECT
        i.id, i.invoice_number, i.invoice_date, i.total_amount, i.paid_amount, i.balance_amount, i.payment_status,
        c.name AS customer_name, c.mobile AS customer_mobile,
        v.registration_number, v.brand, v.model
       FROM invoices i
       INNER JOIN customers c ON c.id = i.customer_id
       INNER JOIN vehicles v ON v.id = i.vehicle_id
       WHERE i.balance_amount > 0
       ORDER BY i.invoice_date DESC`,
    );

    const completedServices = await db.query(
      `SELECT
        s.id, s.service_code, s.complaint, s.received_at, s.delivered_at,
        s.assigned_mechanic_name, s.estimated_cost,
        c.name AS customer_name, c.mobile AS customer_mobile,
        v.registration_number, v.brand, v.model, v.vehicle_type,
        i.invoice_number, i.total_amount AS billed_amount, i.payment_status
       FROM services s
       INNER JOIN customers c ON c.id = s.customer_id
       INNER JOIN vehicles v ON v.id = s.vehicle_id
       LEFT JOIN invoices i ON i.service_id = s.id
       WHERE s.status IN ('Ready for Delivery', 'Delivered')
       ORDER BY COALESCE(s.delivered_at, s.updated_at) DESC`,
    );

    const frequentVehicles = await db.query(
      `SELECT
        v.id, v.registration_number, v.brand, v.model, v.vehicle_type,
        c.name AS customer_name, c.mobile AS customer_mobile,
        COUNT(s.id) AS service_count,
        MAX(s.received_at) AS last_visit_at,
        COALESCE(SUM(i.total_amount), 0) AS total_billed
       FROM vehicles v
       INNER JOIN customers c ON c.id = v.customer_id
       LEFT JOIN services s ON s.vehicle_id = v.id
       LEFT JOIN invoices i ON i.vehicle_id = v.id
       GROUP BY v.id, c.name, c.mobile
       HAVING COUNT(s.id) > 0
       ORDER BY service_count DESC, last_visit_at DESC
       LIMIT 20`,
    );

    const customerSummary = await db.query(
      `SELECT
        c.id, c.name, c.mobile,
        COUNT(DISTINCT v.id) AS vehicle_count,
        COUNT(DISTINCT s.id) AS service_count,
        COALESCE(SUM(i.total_amount), 0) AS total_billed,
        COALESCE(SUM(i.paid_amount), 0) AS total_paid,
        COALESCE(SUM(i.balance_amount), 0) AS total_pending
       FROM customers c
       LEFT JOIN vehicles v ON v.customer_id = c.id
       LEFT JOIN services s ON s.customer_id = c.id
       LEFT JOIN invoices i ON i.customer_id = c.id
       GROUP BY c.id
       ORDER BY total_billed DESC, service_count DESC`,
    );

    const vehicleHistory = await db.query(
      `SELECT
        s.id, s.service_code, s.status, s.complaint, s.received_at, s.delivered_at,
        s.assigned_mechanic_name,
        c.name AS customer_name, c.mobile AS customer_mobile,
        v.registration_number, v.brand, v.model, v.vehicle_type,
        i.invoice_number, i.total_amount, i.payment_status
       FROM services s
       INNER JOIN customers c ON c.id = s.customer_id
       INNER JOIN vehicles v ON v.id = s.vehicle_id
       LEFT JOIN invoices i ON i.service_id = s.id
       ORDER BY s.received_at DESC`,
    );

    const monthlyTrend = Array.from(monthlyTrendMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-12)
      .map(([month, revenue]) => ({ month, revenue }));

    res.json({
      revenueSummary: {
        dailyRevenue: roundMoney(dailyRevenue),
        weeklyRevenue: roundMoney(weeklyRevenue),
        monthlyRevenue: roundMoney(monthlyRevenue),
        yearlyRevenue: roundMoney(yearlyRevenue),
        filteredTotal: roundMoney(
          filteredPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0),
        ),
        methodTotals,
        monthlyTrend,
      },
      payments: filteredPayments,
      pendingPayments,
      completedServices,
      frequentVehicles,
      customerSummary,
      vehicleHistory,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
