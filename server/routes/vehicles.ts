import crypto from 'node:crypto';
import { Router } from 'express';
import { getDb } from '../db/adapter.js';
import { requireAdmin, requirePermission } from '../auth/middleware.js';
import { realtimeHub } from '../realtime/ws.js';
import { logActivity } from '../utils/activity.js';
import {
  formatRegistrationNumber,
  normalizeRegistrationNumber,
  nowIso,
} from '../utils/normalize.js';
import { VehicleCreateSchema, VehicleUpdateSchema } from '../utils/validation.js';

const router = Router();

router.get(
  '/',
  requirePermission('manageVehicles', 'manageCustomers', 'createServices', 'updateServiceStatus', 'manageBilling'),
  async (req, res, next) => {
    try {
      const q = String(req.query.q || '').trim().toLowerCase();
      const typeFilter = String(req.query.type || '').trim();
      const customerId = String(req.query.customerId || '').trim();

      const db = getDb();
      const rows = await db.query<Record<string, unknown>>(
        `SELECT
          v.*,
          c.name AS customer_name,
          c.mobile AS customer_mobile,
          COUNT(DISTINCT s.id) AS service_count,
          MAX(s.received_at) AS last_service_at
         FROM vehicles v
         INNER JOIN customers c ON c.id = v.customer_id
         LEFT JOIN services s ON s.vehicle_id = v.id
         GROUP BY v.id, c.name, c.mobile
         ORDER BY v.updated_at DESC`,
      );

      const normNeedle = q.replace(/[^a-z0-9]/gi, '').toUpperCase();
      const filtered = rows.filter((r) => {
        if (customerId && r.customer_id !== customerId) return false;
        if (typeFilter && r.vehicle_type !== typeFilter) return false;
        if (!q) return true;
        return (
          String(r.registration_number || '').toLowerCase().includes(q) ||
          (normNeedle.length >= 2 && String(r.registration_normalized || '').includes(normNeedle)) ||
          String(r.brand || '').toLowerCase().includes(q) ||
          String(r.model || '').toLowerCase().includes(q) ||
          String(r.customer_name || '').toLowerCase().includes(q) ||
          String(r.customer_mobile || '').toLowerCase().includes(q)
        );
      });

      res.json({ vehicles: filtered });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/:id',
  requirePermission('manageVehicles', 'manageCustomers', 'createServices', 'updateServiceStatus', 'manageBilling'),
  async (req, res, next) => {
    try {
      const db = getDb();
      const vehicle = await db.get<Record<string, unknown>>(
        `SELECT v.*, c.name AS customer_name, c.mobile AS customer_mobile, c.address AS customer_address
         FROM vehicles v
         INNER JOIN customers c ON c.id = v.customer_id
         WHERE v.id = ?`,
        [req.params.id],
      );
      if (!vehicle) {
        res.status(404).json({ error: 'Vehicle not found' });
        return;
      }

      const services = await db.query(
        'SELECT * FROM services WHERE vehicle_id = ? ORDER BY received_at DESC',
        [req.params.id],
      );
      const invoices = await db.query(
        'SELECT * FROM invoices WHERE vehicle_id = ? ORDER BY invoice_date DESC, created_at DESC',
        [req.params.id],
      );

      res.json({ vehicle, services, invoices });
    } catch (err) {
      next(err);
    }
  },
);

router.post('/', requirePermission('manageVehicles'), async (req, res, next) => {
  try {
    const parsed = VehicleCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid vehicle data' });
      return;
    }

    const data = parsed.data;
    const regNorm = normalizeRegistrationNumber(data.registrationNumber);
    if (regNorm.length < 4) {
      res.status(400).json({ error: 'Please enter a valid vehicle registration number' });
      return;
    }

    const db = getDb();
    const customer = await db.get<{ id: string; name: string }>(
      'SELECT id, name FROM customers WHERE id = ?',
      [data.customerId],
    );
    if (!customer) {
      res.status(404).json({ error: 'Selected customer does not exist' });
      return;
    }

    const existing = await db.get<{ id: string; registration_number: string }>(
      'SELECT id, registration_number FROM vehicles WHERE registration_normalized = ?',
      [regNorm],
    );
    if (existing) {
      res.status(409).json({
        error: `Vehicle ${existing.registration_number} is already registered`,
        existingVehicleId: existing.id,
      });
      return;
    }

    const id = crypto.randomUUID();
    const now = nowIso();
    const registeredAt = data.registeredAt ? new Date(data.registeredAt).toISOString() : now;
    const regDisplay = formatRegistrationNumber(data.registrationNumber);

    await db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO vehicles (
          id, customer_id, registration_number, registration_normalized,
          brand, model, vehicle_type, color, year, registered_at,
          created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          data.customerId,
          regDisplay,
          regNorm,
          data.brand,
          data.model,
          data.vehicleType,
          data.color || '',
          data.year || '',
          registeredAt,
          req.authUser!.id,
          now,
          now,
        ],
      );

      await logActivity(tx, {
        entityType: 'vehicle',
        entityId: id,
        action: 'created',
        summary: `Vehicle registered: ${regDisplay} (${data.brand} ${data.model}) for ${customer.name}`,
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
      });
    });

    const created = await db.get('SELECT * FROM vehicles WHERE id = ?', [id]);
    realtimeHub.broadcast('vehicle:changed', { action: 'created', id });
    res.status(201).json({ vehicle: created });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', requirePermission('manageVehicles'), async (req, res, next) => {
  try {
    const parsed = VehicleUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid vehicle data' });
      return;
    }

    const db = getDb();
    const existing = await db.get<{ id: string }>('SELECT id FROM vehicles WHERE id = ?', [
      req.params.id,
    ]);
    if (!existing) {
      res.status(404).json({ error: 'Vehicle not found' });
      return;
    }

    const data = parsed.data;
    const regNorm = normalizeRegistrationNumber(data.registrationNumber);
    if (regNorm.length < 4) {
      res.status(400).json({ error: 'Please enter a valid vehicle registration number' });
      return;
    }

    const duplicate = await db.get<{ id: string; registration_number: string }>(
      'SELECT id, registration_number FROM vehicles WHERE registration_normalized = ? AND id != ?',
      [regNorm, req.params.id],
    );
    if (duplicate) {
      res.status(409).json({
        error: `Vehicle ${duplicate.registration_number} already exists on another record`,
      });
      return;
    }

    const regDisplay = formatRegistrationNumber(data.registrationNumber);
    const now = nowIso();

    await db.transaction(async (tx) => {
      await tx.run(
        `UPDATE vehicles SET
          customer_id = ?, registration_number = ?, registration_normalized = ?,
          brand = ?, model = ?, vehicle_type = ?, color = ?, year = ?, updated_at = ?
         WHERE id = ?`,
        [
          data.customerId,
          regDisplay,
          regNorm,
          data.brand,
          data.model,
          data.vehicleType,
          data.color || '',
          data.year || '',
          now,
          req.params.id,
        ],
      );

      await logActivity(tx, {
        entityType: 'vehicle',
        entityId: String(req.params.id),
        action: 'updated',
        summary: `Vehicle updated: ${regDisplay} (${data.brand} ${data.model})`,
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
      });
    });

    const updated = await db.get('SELECT * FROM vehicles WHERE id = ?', [req.params.id]);
    realtimeHub.broadcast('vehicle:changed', { action: 'updated', id: req.params.id });
    res.json({ vehicle: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    const db = getDb();
    const vehicle = await db.get<{ id: string; registration_number: string }>(
      'SELECT id, registration_number FROM vehicles WHERE id = ?',
      [req.params.id],
    );
    if (!vehicle) {
      res.status(404).json({ error: 'Vehicle not found' });
      return;
    }

    const serviceCount = await db.get<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM services WHERE vehicle_id = ?',
      [req.params.id],
    );
    const invoiceCount = await db.get<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM invoices WHERE vehicle_id = ?',
      [req.params.id],
    );

    if (Number(serviceCount?.cnt ?? 0) > 0 || Number(invoiceCount?.cnt ?? 0) > 0) {
      res.status(409).json({
        error: 'Cannot delete a vehicle with existing service history or invoices',
      });
      return;
    }

    await db.transaction(async (tx) => {
      await tx.run('DELETE FROM vehicles WHERE id = ?', [req.params.id]);
      await logActivity(tx, {
        entityType: 'vehicle',
        entityId: String(req.params.id),
        action: 'deleted',
        summary: `Vehicle deleted: ${vehicle.registration_number}`,
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
      });
    });

    realtimeHub.broadcast('vehicle:changed', { action: 'deleted', id: req.params.id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
