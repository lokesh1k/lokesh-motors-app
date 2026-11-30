import crypto from 'node:crypto';
import { Router } from 'express';
import { getDb } from '../db/adapter.js';
import { nextSequenceCode } from '../db/schema.js';
import { requireAdmin, requirePermission } from '../auth/middleware.js';
import { realtimeHub } from '../realtime/ws.js';
import { logActivity } from '../utils/activity.js';
import { nowIso } from '../utils/normalize.js';
import {
  ServiceCreateSchema,
  ServiceStatusUpdateSchema,
  ServiceUpdateSchema,
} from '../utils/validation.js';

const router = Router();

// Helper list of active mechanics/staff for dropdown assignment
router.get(
  '/mechanics',
  requirePermission('createServices', 'updateServiceStatus', 'viewDashboard'),
  async (_req, res, next) => {
    try {
      const db = getDb();
      const users = await db.query<{ id: string; name: string; role: string }>(
        'SELECT id, name, role FROM users WHERE is_active = 1 ORDER BY name ASC',
      );
      res.json({ mechanics: users });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/',
  requirePermission('createServices', 'updateServiceStatus', 'viewDashboard', 'manageBilling'),
  async (req, res, next) => {
    try {
      const q = String(req.query.q || '').trim().toLowerCase();
      const status = String(req.query.status || '').trim();
      const mechanic = String(req.query.mechanic || '').trim().toLowerCase();
      const dateFrom = String(req.query.dateFrom || '').trim();
      const dateTo = String(req.query.dateTo || '').trim();

      const db = getDb();
      const rows = await db.query<Record<string, unknown>>(
        `SELECT
          s.*,
          c.name AS customer_name,
          c.mobile AS customer_mobile,
          v.registration_number,
          v.registration_normalized,
          v.brand,
          v.model,
          v.vehicle_type,
          i.id AS invoice_id,
          i.invoice_number,
          i.total_amount AS invoice_total,
          i.balance_amount AS invoice_balance,
          i.payment_status AS invoice_payment_status
         FROM services s
         INNER JOIN customers c ON c.id = s.customer_id
         INNER JOIN vehicles v ON v.id = s.vehicle_id
         LEFT JOIN invoices i ON i.service_id = s.id
         ORDER BY s.received_at DESC, s.created_at DESC`,
      );

      const normNeedle = q.replace(/[^a-z0-9]/gi, '').toUpperCase();
      const filtered = rows
        .map((r): Record<string, unknown> => ({
          ...r,
          spare_parts: safeParseArray(r.spare_parts_json),
        }))
        .filter((r) => {
          if (status && r.status !== status) return false;
          if (mechanic && !String(r.assigned_mechanic_name || '').toLowerCase().includes(mechanic)) {
            return false;
          }
          if (dateFrom) {
            const recDate = String(r.received_at || '').slice(0, 10);
            if (recDate < dateFrom) return false;
          }
          if (dateTo) {
            const recDate = String(r.received_at || '').slice(0, 10);
            if (recDate > dateTo) return false;
          }
          if (!q) return true;
          return (
            String(r.service_code || '').toLowerCase().includes(q) ||
            String(r.customer_name || '').toLowerCase().includes(q) ||
            String(r.customer_mobile || '').toLowerCase().includes(q) ||
            String(r.registration_number || '').toLowerCase().includes(q) ||
            (normNeedle.length >= 2 && String(r.registration_normalized || '').includes(normNeedle)) ||
            String(r.complaint || '').toLowerCase().includes(q) ||
            String(r.brand || '').toLowerCase().includes(q) ||
            String(r.model || '').toLowerCase().includes(q)
          );
        });

      res.json({ services: filtered });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/:id',
  requirePermission('createServices', 'updateServiceStatus', 'viewDashboard', 'manageBilling'),
  async (req, res, next) => {
    try {
      const db = getDb();
      const service = await db.get<Record<string, unknown>>(
        `SELECT
          s.*,
          c.name AS customer_name,
          c.mobile AS customer_mobile,
          c.alt_mobile AS customer_alt_mobile,
          c.address AS customer_address,
          v.registration_number,
          v.brand,
          v.model,
          v.vehicle_type,
          i.id AS invoice_id,
          i.invoice_number,
          i.total_amount AS invoice_total,
          i.paid_amount AS invoice_paid,
          i.balance_amount AS invoice_balance,
          i.payment_status AS invoice_payment_status
         FROM services s
         INNER JOIN customers c ON c.id = s.customer_id
         INNER JOIN vehicles v ON v.id = s.vehicle_id
         LEFT JOIN invoices i ON i.service_id = s.id
         WHERE s.id = ?`,
        [req.params.id],
      );

      if (!service) {
        res.status(404).json({ error: 'Service record not found' });
        return;
      }

      const history = await db.query(
        'SELECT * FROM service_status_history WHERE service_id = ? ORDER BY changed_at ASC',
        [req.params.id],
      );

      res.json({
        service: {
          ...service,
          spare_parts: safeParseArray(service.spare_parts_json),
        },
        history,
      });
    } catch (err) {
      next(err);
    }
  },
);

router.post('/', requirePermission('createServices'), async (req, res, next) => {
  try {
    const parsed = ServiceCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid service intake data' });
      return;
    }

    const data = parsed.data;
    const db = getDb();

    const vehicle = await db.get<{
      id: string;
      customer_id: string;
      registration_number: string;
      brand: string;
      model: string;
    }>('SELECT id, customer_id, registration_number, brand, model FROM vehicles WHERE id = ?', [
      data.vehicleId,
    ]);

    if (!vehicle) {
      res.status(404).json({ error: 'Vehicle not found' });
      return;
    }

    if (vehicle.customer_id !== data.customerId) {
      res.status(400).json({ error: 'Selected vehicle does not belong to the selected customer' });
      return;
    }

    let mechanicName = data.assignedMechanicName || '';
    let mechanicId: string | null = data.assignedMechanicId || null;
    if (mechanicId) {
      const mech = await db.get<{ id: string; name: string }>(
        'SELECT id, name FROM users WHERE id = ?',
        [mechanicId],
      );
      if (mech) {
        mechanicName = mechanicName || mech.name;
      } else {
        mechanicId = null;
      }
    }

    const now = nowIso();
    const receivedAt = data.receivedAt ? new Date(data.receivedAt).toISOString() : now;
    const estimatedDeliveryAt = data.estimatedDeliveryAt
      ? new Date(data.estimatedDeliveryAt).toISOString()
      : null;
    const deliveredAt = data.status === 'Delivered' ? now : null;
    const serviceId = crypto.randomUUID();
    let serviceCode = '';

    await db.transaction(async (tx) => {
      serviceCode = await nextSequenceCode(tx, 'service', 'SRV');

      await tx.run(
        `INSERT INTO services (
          id, service_code, customer_id, vehicle_id, complaint, status,
          received_at, assigned_mechanic_id, assigned_mechanic_name,
          estimated_delivery_at, delivered_at, odometer_km, fuel_level,
          service_notes, spare_parts_json, estimated_cost,
          created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          serviceId,
          serviceCode,
          data.customerId,
          data.vehicleId,
          data.complaint,
          data.status,
          receivedAt,
          mechanicId,
          mechanicName,
          estimatedDeliveryAt,
          deliveredAt,
          data.odometerKm || '',
          data.fuelLevel || '',
          data.serviceNotes || '',
          JSON.stringify(data.spareParts || []),
          Number(data.estimatedCost || 0),
          req.authUser!.id,
          now,
          now,
        ],
      );

      await tx.run(
        `INSERT INTO service_status_history (
          id, service_id, from_status, to_status, note, changed_by_id, changed_by_name, changed_at
        ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          serviceId,
          data.status,
          'Service job card registered',
          req.authUser!.id,
          req.authUser!.name,
          receivedAt,
        ],
      );

      await logActivity(tx, {
        entityType: 'service',
        entityId: serviceId,
        action: 'created',
        summary: `${serviceCode} registered for ${vehicle.registration_number} (${vehicle.brand} ${vehicle.model})`,
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
      });
    });

    const created = await db.get('SELECT * FROM services WHERE id = ?', [serviceId]);
    realtimeHub.broadcast('service:changed', { action: 'created', id: serviceId });
    res.status(201).json({ service: created });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', requirePermission('updateServiceStatus', 'createServices'), async (req, res, next) => {
  try {
    const parsed = ServiceUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid service update' });
      return;
    }

    const db = getDb();
    const existing = await db.get<Record<string, unknown>>(
      'SELECT * FROM services WHERE id = ?',
      [req.params.id],
    );
    if (!existing) {
      res.status(404).json({ error: 'Service record not found' });
      return;
    }

    const data = parsed.data;
    let mechanicId =
      data.assignedMechanicId !== undefined
        ? data.assignedMechanicId
        : (existing.assigned_mechanic_id as string | null);
    let mechanicName =
      data.assignedMechanicName !== undefined
        ? data.assignedMechanicName
        : String(existing.assigned_mechanic_name || '');

    if (mechanicId) {
      const mech = await db.get<{ id: string; name: string }>(
        'SELECT id, name FROM users WHERE id = ?',
        [mechanicId],
      );
      if (mech && data.assignedMechanicName === undefined) {
        mechanicName = mech.name;
      } else if (!mech) {
        mechanicId = null;
      }
    }

    const now = nowIso();
    await db.transaction(async (tx) => {
      await tx.run(
        `UPDATE services SET
          complaint = ?,
          assigned_mechanic_id = ?,
          assigned_mechanic_name = ?,
          estimated_delivery_at = ?,
          odometer_km = ?,
          fuel_level = ?,
          service_notes = ?,
          spare_parts_json = ?,
          estimated_cost = ?,
          updated_at = ?
         WHERE id = ?`,
        [
          data.complaint ?? existing.complaint,
          mechanicId,
          mechanicName,
          data.estimatedDeliveryAt !== undefined
            ? data.estimatedDeliveryAt
              ? new Date(data.estimatedDeliveryAt).toISOString()
              : null
            : existing.estimated_delivery_at,
          data.odometerKm ?? existing.odometer_km,
          data.fuelLevel ?? existing.fuel_level,
          data.serviceNotes ?? existing.service_notes,
          data.spareParts !== undefined ? JSON.stringify(data.spareParts) : existing.spare_parts_json,
          data.estimatedCost !== undefined ? Number(data.estimatedCost) : Number(existing.estimated_cost),
          now,
          req.params.id,
        ],
      );

      await logActivity(tx, {
        entityType: 'service',
        entityId: String(req.params.id),
        action: 'updated',
        summary: `${String(existing.service_code)} details updated`,
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
      });
    });

    const updated = await db.get('SELECT * FROM services WHERE id = ?', [req.params.id]);
    realtimeHub.broadcast('service:changed', { action: 'updated', id: req.params.id });
    res.json({ service: updated });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/status', requirePermission('updateServiceStatus'), async (req, res, next) => {
  try {
    const parsed = ServiceStatusUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid service status' });
      return;
    }

    const db = getDb();
    const existing = await db.get<{
      id: string;
      service_code: string;
      status: string;
      delivered_at: string | null;
    }>('SELECT id, service_code, status, delivered_at FROM services WHERE id = ?', [req.params.id]);

    if (!existing) {
      res.status(404).json({ error: 'Service record not found' });
      return;
    }

    const nextStatus = parsed.data.status;
    const now = nowIso();
    const deliveredAt =
      nextStatus === 'Delivered' ? existing.delivered_at || now : null;

    await db.transaction(async (tx) => {
      await tx.run(
        'UPDATE services SET status = ?, delivered_at = ?, updated_at = ? WHERE id = ?',
        [nextStatus, deliveredAt, now, req.params.id],
      );

      await tx.run(
        `INSERT INTO service_status_history (
          id, service_id, from_status, to_status, note, changed_by_id, changed_by_name, changed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          req.params.id,
          existing.status,
          nextStatus,
          parsed.data.note || '',
          req.authUser!.id,
          req.authUser!.name,
          now,
        ],
      );

      await logActivity(tx, {
        entityType: 'service',
        entityId: String(req.params.id),
        action: 'status_changed',
        summary: `${existing.service_code} moved to ${nextStatus}`,
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
      });
    });

    const updated = await db.get('SELECT * FROM services WHERE id = ?', [req.params.id]);
    realtimeHub.broadcast('service:changed', {
      action: 'status_changed',
      id: req.params.id,
      status: nextStatus,
    });
    res.json({ service: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    const db = getDb();
    const existing = await db.get<{ id: string; service_code: string }>(
      'SELECT id, service_code FROM services WHERE id = ?',
      [req.params.id],
    );
    if (!existing) {
      res.status(404).json({ error: 'Service record not found' });
      return;
    }

    const linkedInvoice = await db.get<{ id: string }>(
      'SELECT id FROM invoices WHERE service_id = ?',
      [req.params.id],
    );
    if (linkedInvoice) {
      res.status(409).json({
        error: 'Cannot delete a service record that already has an invoice linked to it',
      });
      return;
    }

    await db.transaction(async (tx) => {
      await tx.run('DELETE FROM service_status_history WHERE service_id = ?', [req.params.id]);
      await tx.run('DELETE FROM services WHERE id = ?', [req.params.id]);
      await logActivity(tx, {
        entityType: 'service',
        entityId: String(req.params.id),
        action: 'deleted',
        summary: `Service record deleted: ${existing.service_code}`,
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
      });
    });

    realtimeHub.broadcast('service:changed', { action: 'deleted', id: req.params.id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

function safeParseArray(raw: unknown): unknown[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default router;
