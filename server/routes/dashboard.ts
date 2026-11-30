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

router.get('/', requirePermission('viewDashboard'), async (req, res, next) => {
  try {
    const db = getDb();
    const canViewFinancials =
      req.authUser!.role === 'ADMIN' || Boolean(req.authUser!.permissions.viewFinancialMetrics);

    const customerCountRow = await db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM customers');
    const services = await db.query<{
      id: string;
      service_code: string;
      status: string;
      received_at: string;
      assigned_mechanic_name: string;
      complaint: string;
    }>('SELECT id, service_code, status, received_at, assigned_mechanic_name, complaint FROM services');

    const statusCounts: Record<string, number> = {
      'Vehicle Received': 0,
      'Waiting for Inspection': 0,
      'In Progress': 0,
      'Waiting for Spare Parts': 0,
      'Ready for Delivery': 0,
      Delivered: 0,
    };

    for (const s of services) {
      if (s.status in statusCounts) {
        statusCounts[s.status] += 1;
      }
    }

    const totalVehiclesReceived = services.length;
    const readyForDelivery = statusCounts['Ready for Delivery'];
    const vehiclesDelivered = statusCounts.Delivered;
    const currentlyInService =
      statusCounts['Vehicle Received'] +
      statusCounts['Waiting for Inspection'] +
      statusCounts['In Progress'] +
      statusCounts['Waiting for Spare Parts'];

    const activeJobs = await db.query(
      `SELECT
        s.id, s.service_code, s.status, s.complaint, s.received_at,
        s.estimated_delivery_at, s.assigned_mechanic_name,
        c.name AS customer_name, c.mobile AS customer_mobile,
        v.registration_number, v.brand, v.model, v.vehicle_type
       FROM services s
       INNER JOIN customers c ON c.id = s.customer_id
       INNER JOIN vehicles v ON v.id = s.vehicle_id
       WHERE s.status != 'Delivered'
       ORDER BY
         CASE s.status
           WHEN 'Ready for Delivery' THEN 1
           WHEN 'In Progress' THEN 2
           WHEN 'Waiting for Spare Parts' THEN 3
           WHEN 'Waiting for Inspection' THEN 4
           ELSE 5
         END,
         s.received_at DESC
       LIMIT 8`,
    );

    const recentActivity = await db.query(
      'SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 12',
    );

    let todaysCollections: number | null = null;
    let pendingPayments: number | null = null;
    let monthlyRevenue: number | null = null;
    let revenueSeries: { date: string; label: string; amount: number }[] = [];

    if (canViewFinancials) {
      const todayKey = toIstDateKey(new Date());
      const monthPrefix = todayKey.slice(0, 7);

      const payments = await db.query<{ amount: number; received_at: string }>(
        'SELECT amount, received_at FROM payments',
      );
      const pendingRow = await db.get<{ total: number }>(
        'SELECT COALESCE(SUM(balance_amount), 0) AS total FROM invoices WHERE balance_amount > 0',
      );

      let todaySum = 0;
      let monthSum = 0;
      const dailyMap = new Map<string, number>();

      // Initialize last 14 IST calendar days with 0 (real empty baseline, no fake data!)
      for (let i = 13; i >= 0; i -= 1) {
        const dt = new Date(Date.now() - i * 86400000);
        const key = toIstDateKey(dt);
        dailyMap.set(key, 0);
      }

      for (const p of payments) {
        const amt = Number(p.amount || 0);
        const dayKey = toIstDateKey(p.received_at);
        if (dayKey === todayKey) {
          todaySum += amt;
        }
        if (dayKey.startsWith(monthPrefix)) {
          monthSum += amt;
        }
        if (dailyMap.has(dayKey)) {
          dailyMap.set(dayKey, roundMoney((dailyMap.get(dayKey) || 0) + amt));
        }
      }

      todaysCollections = roundMoney(todaySum);
      pendingPayments = roundMoney(Number(pendingRow?.total ?? 0));
      monthlyRevenue = roundMoney(monthSum);
      revenueSeries = Array.from(dailyMap.entries()).map(([date, amount]) => {
        const [, m, d] = date.split('-');
        return { date, label: `${d}/${m}`, amount };
      });
    }

    res.json({
      canViewFinancials,
      metrics: {
        totalCustomers: Number(customerCountRow?.cnt ?? 0),
        totalVehiclesReceived,
        currentlyInService,
        readyForDelivery,
        vehiclesDelivered,
        todaysCollections,
        pendingPayments,
        monthlyRevenue,
      },
      statusBreakdown: Object.entries(statusCounts).map(([status, count]) => ({ status, count })),
      revenueSeries,
      activeJobs,
      recentActivity,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
