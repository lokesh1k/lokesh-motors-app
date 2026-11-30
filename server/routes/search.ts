import { Router } from 'express';
import { getDb } from '../db/adapter.js';
import { requireAuth } from '../auth/middleware.js';
import { normalizeMobile, normalizeRegistrationNumber } from '../utils/normalize.js';

const router = Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) {
      res.json({ customers: [], vehicles: [], services: [], invoices: [] });
      return;
    }

    const db = getDb();
    const user = req.authUser!;
    const isAdmin = user.role === 'ADMIN';
    const perms = user.permissions;

    const likeQ = `%${q}%`;
    const normReg = normalizeRegistrationNumber(q);
    const normMob = normalizeMobile(q);

    const customers =
      isAdmin || perms.manageCustomers || perms.createServices || perms.manageBilling
        ? await db.query(
            `SELECT id, name, mobile, alt_mobile, address
             FROM customers
             WHERE LOWER(name) LIKE LOWER(?)
                OR mobile LIKE ?
                OR (? != '' AND mobile_normalized LIKE ?)
             ORDER BY updated_at DESC LIMIT 8`,
            [likeQ, likeQ, normMob, `%${normMob}%`],
          )
        : [];

    const vehicles =
      isAdmin || perms.manageVehicles || perms.createServices || perms.manageCustomers
        ? await db.query(
            `SELECT v.id, v.customer_id, v.registration_number, v.brand, v.model, v.vehicle_type,
                    c.name AS customer_name, c.mobile AS customer_mobile
             FROM vehicles v
             INNER JOIN customers c ON c.id = v.customer_id
             WHERE LOWER(v.registration_number) LIKE LOWER(?)
                OR (? != '' AND v.registration_normalized LIKE ?)
                OR LOWER(v.brand) LIKE LOWER(?)
                OR LOWER(v.model) LIKE LOWER(?)
             ORDER BY v.updated_at DESC LIMIT 8`,
            [likeQ, normReg, `%${normReg}%`, likeQ, likeQ],
          )
        : [];

    const services =
      isAdmin || perms.createServices || perms.updateServiceStatus || perms.viewDashboard
        ? await db.query(
            `SELECT s.id, s.service_code, s.status, s.complaint, s.received_at,
                    c.name AS customer_name, c.mobile AS customer_mobile,
                    v.registration_number, v.brand, v.model
             FROM services s
             INNER JOIN customers c ON c.id = s.customer_id
             INNER JOIN vehicles v ON v.id = s.vehicle_id
             WHERE LOWER(s.service_code) LIKE LOWER(?)
                OR LOWER(c.name) LIKE LOWER(?)
                OR c.mobile LIKE ?
                OR (? != '' AND v.registration_normalized LIKE ?)
             ORDER BY s.received_at DESC LIMIT 8`,
            [likeQ, likeQ, likeQ, normReg, `%${normReg}%`],
          )
        : [];

    const invoices =
      isAdmin || perms.manageBilling || perms.managePayments || perms.viewReports
        ? await db.query(
            `SELECT i.id, i.invoice_number, i.total_amount, i.balance_amount, i.payment_status, i.invoice_date,
                    c.name AS customer_name, c.mobile AS customer_mobile,
                    v.registration_number
             FROM invoices i
             INNER JOIN customers c ON c.id = i.customer_id
             INNER JOIN vehicles v ON v.id = i.vehicle_id
             WHERE LOWER(i.invoice_number) LIKE LOWER(?)
                OR LOWER(c.name) LIKE LOWER(?)
                OR c.mobile LIKE ?
                OR (? != '' AND v.registration_normalized LIKE ?)
             ORDER BY i.invoice_date DESC LIMIT 8`,
            [likeQ, likeQ, likeQ, normReg, `%${normReg}%`],
          )
        : [];

    res.json({ customers, vehicles, services, invoices });
  } catch (err) {
    next(err);
  }
});

export default router;
