import crypto from 'node:crypto';
import { Router } from 'express';
import { getDb } from '../db/adapter.js';
import { requirePermission } from '../auth/middleware.js';
import { realtimeHub } from '../realtime/ws.js';
import { logActivity } from '../utils/activity.js';
import {
  formatMobileDisplay,
  formatRegistrationNumber,
  normalizeMobile,
  normalizeRegistrationNumber,
  nowIso,
} from '../utils/normalize.js';
import { CustomerCreateSchema, CustomerUpdateSchema } from '../utils/validation.js';

const router = Router();

// List & search customers (accessible to staff with customer/service/billing/vehicle permissions)
router.get(
  '/',
  requirePermission('manageCustomers', 'manageVehicles', 'createServices', 'updateServiceStatus', 'manageBilling', 'managePayments'),
  async (req, res, next) => {
    try {
      const q = String(req.query.q || '').trim();
      const db = getDb();

      const rows = await db.query<Record<string, unknown>>(
        `SELECT
          c.*,
          COUNT(DISTINCT v.id) AS vehicle_count,
          COUNT(DISTINCT s.id) AS service_count,
          COALESCE(SUM(CASE WHEN i.balance_amount > 0 THEN i.balance_amount ELSE 0 END), 0) AS pending_balance
         FROM customers c
         LEFT JOIN vehicles v ON v.customer_id = c.id
         LEFT JOIN services s ON s.customer_id = c.id
         LEFT JOIN invoices i ON i.customer_id = c.id
         GROUP BY c.id
         ORDER BY c.updated_at DESC`,
      );

      // Attach vehicles for quick scanning & search matching by registration number
      const vehicles = await db.query<{
        id: string;
        customer_id: string;
        registration_number: string;
        registration_normalized: string;
        brand: string;
        model: string;
        vehicle_type: string;
      }>('SELECT id, customer_id, registration_number, registration_normalized, brand, model, vehicle_type FROM vehicles ORDER BY created_at DESC');

      const vehiclesByCustomer = new Map<string, typeof vehicles>();
      for (const v of vehicles) {
        const arr = vehiclesByCustomer.get(v.customer_id) || [];
        arr.push(v);
        vehiclesByCustomer.set(v.customer_id, arr);
      }

      const needle = q.toLowerCase();
      const normNeedle = q.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
      const mobileNeedle = normalizeMobile(q);

      const enriched = rows
        .map((c): Record<string, unknown> => ({
          ...c,
          vehicles: vehiclesByCustomer.get(String(c.id)) || [],
        }))
        .filter((c) => {
          if (!q) return true;
          const nameMatch = String(c.name || '').toLowerCase().includes(needle);
          const mobMatch =
            String(c.mobile || '').includes(q) ||
            (mobileNeedle.length >= 3 && String(c.mobile_normalized || '').includes(mobileNeedle)) ||
            String(c.alt_mobile || '').includes(q);
          const regMatch = (c.vehicles as typeof vehicles).some(
            (v) =>
              v.registration_number.toLowerCase().includes(needle) ||
              (normNeedle.length >= 2 && v.registration_normalized.includes(normNeedle)) ||
              `${v.brand} ${v.model}`.toLowerCase().includes(needle),
          );
          return nameMatch || mobMatch || regMatch;
        });

      res.json({ customers: enriched });
    } catch (err) {
      next(err);
    }
  },
);

// Complete customer profile + vehicles + services + invoices + payments history
router.get(
  '/:id',
  requirePermission('manageCustomers', 'manageVehicles', 'createServices', 'updateServiceStatus', 'manageBilling', 'managePayments'),
  async (req, res, next) => {
    try {
      const db = getDb();
      const customer = await db.get<Record<string, unknown>>(
        'SELECT * FROM customers WHERE id = ?',
        [req.params.id],
      );
      if (!customer) {
        res.status(404).json({ error: 'Customer not found' });
        return;
      }

      const vehicles = await db.query(
        'SELECT * FROM vehicles WHERE customer_id = ? ORDER BY created_at DESC',
        [req.params.id],
      );
      const services = await db.query(
        `SELECT s.*, v.registration_number, v.brand, v.model, v.vehicle_type
         FROM services s
         INNER JOIN vehicles v ON v.id = s.vehicle_id
         WHERE s.customer_id = ?
         ORDER BY s.received_at DESC`,
        [req.params.id],
      );
      const invoices = await db.query(
        `SELECT i.*, v.registration_number, v.brand, v.model
         FROM invoices i
         INNER JOIN vehicles v ON v.id = i.vehicle_id
         WHERE i.customer_id = ?
         ORDER BY i.invoice_date DESC, i.created_at DESC`,
        [req.params.id],
      );
      const payments = await db.query(
        `SELECT p.*, i.invoice_number
         FROM payments p
         INNER JOIN invoices i ON i.id = p.invoice_id
         WHERE p.customer_id = ?
         ORDER BY p.received_at DESC`,
        [req.params.id],
      );

      res.json({ customer, vehicles, services, invoices, payments });
    } catch (err) {
      next(err);
    }
  },
);

router.post('/', requirePermission('manageCustomers'), async (req, res, next) => {
  try {
    const parsed = CustomerCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid customer data' });
      return;
    }

    const data = parsed.data;
    const mobileNorm = normalizeMobile(data.mobile);
    if (mobileNorm.length < 10) {
      res.status(400).json({ error: 'Please enter a valid 10-digit mobile number' });
      return;
    }

    const db = getDb();
    const existingCustomer = await db.get<{ id: string; name: string }>(
      'SELECT id, name FROM customers WHERE mobile_normalized = ?',
      [mobileNorm],
    );
    if (existingCustomer) {
      res.status(409).json({
        error: `A customer (${existingCustomer.name}) is already registered with this mobile number`,
        existingCustomerId: existingCustomer.id,
      });
      return;
    }

    if (data.vehicle) {
      const regNorm = normalizeRegistrationNumber(data.vehicle.registrationNumber);
      if (regNorm.length < 4) {
        res.status(400).json({ error: 'Invalid vehicle registration number' });
        return;
      }
      const existingVehicle = await db.get<{ id: string; registration_number: string }>(
        'SELECT id, registration_number FROM vehicles WHERE registration_normalized = ?',
        [regNorm],
      );
      if (existingVehicle) {
        res.status(409).json({
          error: `Vehicle ${existingVehicle.registration_number} is already registered in the system`,
          existingVehicleId: existingVehicle.id,
        });
        return;
      }
    }

    const now = nowIso();
    const registeredAt = data.registeredAt ? new Date(data.registeredAt).toISOString() : now;
    const customerId = crypto.randomUUID();
    let vehicleId: string | null = null;

    await db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO customers (
          id, name, mobile, mobile_normalized, alt_mobile, address, notes,
          registered_at, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          customerId,
          data.name,
          formatMobileDisplay(data.mobile),
          mobileNorm,
          data.altMobile ? formatMobileDisplay(data.altMobile) : '',
          data.address || '',
          data.notes || '',
          registeredAt,
          req.authUser!.id,
          now,
          now,
        ],
      );

      if (data.vehicle) {
        vehicleId = crypto.randomUUID();
        const regDisplay = formatRegistrationNumber(data.vehicle.registrationNumber);
        const regNorm = normalizeRegistrationNumber(data.vehicle.registrationNumber);
        await tx.run(
          `INSERT INTO vehicles (
            id, customer_id, registration_number, registration_normalized, brand, model,
            vehicle_type, color, year, registered_at, created_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            vehicleId,
            customerId,
            regDisplay,
            regNorm,
            data.vehicle.brand,
            data.vehicle.model,
            data.vehicle.vehicleType,
            data.vehicle.color || '',
            data.vehicle.year || '',
            registeredAt,
            req.authUser!.id,
            now,
            now,
          ],
        );
      }

      await logActivity(tx, {
        entityType: 'customer',
        entityId: customerId,
        action: 'created',
        summary: `Customer added: ${data.name} (${formatMobileDisplay(data.mobile)})`,
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
      });
    });

    const created = await db.get('SELECT * FROM customers WHERE id = ?', [customerId]);
    realtimeHub.broadcast(
      'customer:changed',
      { action: 'created', id: customerId },
      { requiredPermissions: ['manageCustomers', 'viewDashboard', 'createServices', 'manageBilling'] },
    );
    if (vehicleId) {
      realtimeHub.broadcast(
        'vehicle:changed',
        { action: 'created', id: vehicleId },
        { requiredPermissions: ['manageVehicles', 'viewDashboard', 'createServices', 'manageBilling'] },
      );
    }

    res.status(201).json({ customer: created, vehicleId });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', requirePermission('manageCustomers'), async (req, res, next) => {
  try {
    const parsed = CustomerUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid customer data' });
      return;
    }

    const db = getDb();
    const existing = await db.get<{ id: string }>('SELECT id FROM customers WHERE id = ?', [
      req.params.id,
    ]);
    if (!existing) {
      res.status(404).json({ error: 'Customer not found' });
      return;
    }

    const data = parsed.data;
    const mobileNorm = normalizeMobile(data.mobile);
    if (mobileNorm.length < 10) {
      res.status(400).json({ error: 'Please enter a valid 10-digit mobile number' });
      return;
    }

    const duplicate = await db.get<{ id: string; name: string }>(
      'SELECT id, name FROM customers WHERE mobile_normalized = ? AND id != ?',
      [mobileNorm, req.params.id],
    );
    if (duplicate) {
      res.status(409).json({
        error: `Another customer (${duplicate.name}) already uses this mobile number`,
      });
      return;
    }

    const now = nowIso();
    await db.transaction(async (tx) => {
      await tx.run(
        `UPDATE customers SET
          name = ?, mobile = ?, mobile_normalized = ?, alt_mobile = ?,
          address = ?, notes = ?, updated_at = ?
         WHERE id = ?`,
        [
          data.name,
          formatMobileDisplay(data.mobile),
          mobileNorm,
          data.altMobile ? formatMobileDisplay(data.altMobile) : '',
          data.address || '',
          data.notes || '',
          now,
          req.params.id,
        ],
      );

      await logActivity(tx, {
        entityType: 'customer',
        entityId: String(req.params.id),
        action: 'updated',
        summary: `Customer updated: ${data.name}`,
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
      });
    });

    const updated = await db.get('SELECT * FROM customers WHERE id = ?', [req.params.id]);
    realtimeHub.broadcast(
      'customer:changed',
      { action: 'updated', id: req.params.id },
      { requiredPermissions: ['manageCustomers', 'viewDashboard', 'createServices', 'manageBilling'] },
    );

    res.json({ customer: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requirePermission('deleteCustomers'), async (req, res, next) => {
  try {
    const db = getDb();
    const customer = await db.get<{ id: string; name: string }>(
      'SELECT id, name FROM customers WHERE id = ?',
      [req.params.id],
    );
    if (!customer) {
      res.status(404).json({ error: 'Customer not found' });
      return;
    }

    const serviceCount = await db.get<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM services WHERE customer_id = ?',
      [req.params.id],
    );
    const invoiceCount = await db.get<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM invoices WHERE customer_id = ?',
      [req.params.id],
    );

    if (Number(serviceCount?.cnt ?? 0) > 0 || Number(invoiceCount?.cnt ?? 0) > 0) {
      res.status(409).json({
        error: 'Cannot delete a customer with existing service records or invoices',
      });
      return;
    }

    await db.transaction(async (tx) => {
      await tx.run('DELETE FROM vehicles WHERE customer_id = ?', [req.params.id]);
      await tx.run('DELETE FROM customers WHERE id = ?', [req.params.id]);
      await logActivity(tx, {
        entityType: 'customer',
        entityId: String(req.params.id),
        action: 'deleted',
        summary: `Customer deleted: ${customer.name}`,
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
      });
    });

    realtimeHub.broadcast('customer:changed', { action: 'deleted', id: req.params.id });
    realtimeHub.broadcast('vehicle:changed', { action: 'deleted' });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
