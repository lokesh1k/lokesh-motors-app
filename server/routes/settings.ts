import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { getDb } from '../db/adapter.js';
import { exportDatabaseBackup, restoreDatabaseBackup, type BackupPayload } from '../db/backup.js';
import { DEFAULT_INVOICE_DESIGN, DEFAULT_PREFERENCES } from '../db/schema.js';
import { requireAdmin, requireAuth } from '../auth/middleware.js';
import { realtimeHub } from '../realtime/ws.js';
import { logActivity } from '../utils/activity.js';
import { nowIso } from '../utils/normalize.js';
import { SettingsUpdateSchema } from '../utils/validation.js';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
});

const ALLOWED_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

export async function getFormattedSettings() {
  const db = getDb();
  const row = await db.get<Record<string, unknown>>('SELECT * FROM shop_settings WHERE id = ?', [
    'default',
  ]);
  if (!row) {
    return {
      shopName: 'LOKESH MOTORS',
      tagline: '',
      phone: '',
      whatsappNumber: '',
      address: '',
      gstNumber: '',
      upiId: '',
      upiPayeeName: 'LOKESH MOTORS',
      logoUrl: null,
      qrUrl: null,
      invoicePrefix: 'LM-INV',
      defaultTheme: 'light' as const,
      invoiceDesign: DEFAULT_INVOICE_DESIGN,
      preferences: DEFAULT_PREFERENCES,
      updatedAt: nowIso(),
    };
  }

  return {
    shopName: String(row.shop_name || 'LOKESH MOTORS'),
    tagline: String(row.tagline || ''),
    phone: String(row.phone || ''),
    whatsappNumber: String(row.whatsapp_number || ''),
    address: String(row.address || ''),
    gstNumber: String(row.gst_number || ''),
    upiId: String(row.upi_id || ''),
    upiPayeeName: String(row.upi_payee_name || row.shop_name || 'LOKESH MOTORS'),
    logoUrl: row.logo_asset_id ? `/api/media/${String(row.logo_asset_id)}` : null,
    qrUrl: row.qr_asset_id ? `/api/media/${String(row.qr_asset_id)}` : null,
    invoicePrefix: String(row.invoice_prefix || 'LM-INV'),
    defaultTheme: row.default_theme === 'dark' ? ('dark' as const) : ('light' as const),
    invoiceDesign: safeParse(row.invoice_design_json, DEFAULT_INVOICE_DESIGN),
    preferences: safeParse(row.preferences_json, DEFAULT_PREFERENCES),
    updatedAt: String(row.updated_at || ''),
    dbDialect: db.dialect,
  };
}

router.get('/', requireAuth, async (_req, res, next) => {
  try {
    const settings = await getFormattedSettings();
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

router.put('/', requireAdmin, async (req, res, next) => {
  try {
    const parsed = SettingsUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings data' });
      return;
    }

    const d = parsed.data;
    const db = getDb();
    const now = nowIso();

    await db.transaction(async (tx) => {
      await tx.run(
        `UPDATE shop_settings SET
          shop_name = ?, tagline = ?, phone = ?, whatsapp_number = ?,
          address = ?, gst_number = ?, upi_id = ?, upi_payee_name = ?,
          invoice_prefix = ?, invoice_design_json = ?, default_theme = ?,
          preferences_json = ?, updated_at = ?, updated_by = ?
         WHERE id = 'default'`,
        [
          d.shopName,
          d.tagline,
          d.phone,
          d.whatsappNumber,
          d.address,
          d.gstNumber,
          d.upiId,
          d.upiPayeeName || d.shopName,
          d.invoicePrefix.toUpperCase(),
          JSON.stringify(d.invoiceDesign),
          d.defaultTheme,
          JSON.stringify(d.preferences),
          now,
          req.authUser!.id,
        ],
      );

      await logActivity(tx, {
        entityType: 'settings',
        entityId: 'default',
        action: 'updated',
        summary: 'Business settings updated',
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
      });
    });

    const settings = await getFormattedSettings();
    realtimeHub.broadcast('settings:updated', { settings });
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

router.post('/media/:kind', requireAdmin, upload.single('file'), async (req, res, next) => {
  try {
    const kind = req.params.kind;
    if (kind !== 'logo' && kind !== 'upi_qr') {
      res.status(400).json({ error: 'Invalid media kind' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Image file is required' });
      return;
    }
    if (!ALLOWED_IMAGE_MIME.has(req.file.mimetype)) {
      res.status(400).json({ error: 'Only PNG, JPG, and WEBP images are supported' });
      return;
    }

    const db = getDb();
    const assetId = crypto.randomUUID();
    const now = nowIso();
    const base64 = req.file.buffer.toString('base64');

    const currentSettings = await db.get<{ logo_asset_id: string; qr_asset_id: string }>(
      'SELECT logo_asset_id, qr_asset_id FROM shop_settings WHERE id = ?',
      ['default'],
    );
    const oldAssetId =
      kind === 'logo' ? currentSettings?.logo_asset_id : currentSettings?.qr_asset_id;

    await db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO media_assets (id, kind, mime_type, file_name, data_base64, size_bytes, created_at, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          assetId,
          kind,
          req.file!.mimetype,
          req.file!.originalname.slice(0, 120),
          base64,
          req.file!.size,
          now,
          req.authUser!.id,
        ],
      );

      const col = kind === 'logo' ? 'logo_asset_id' : 'qr_asset_id';
      await tx.run(`UPDATE shop_settings SET ${col} = ?, updated_at = ?, updated_by = ? WHERE id = 'default'`, [
        assetId,
        now,
        req.authUser!.id,
      ]);

      if (oldAssetId) {
        await tx.run('DELETE FROM media_assets WHERE id = ?', [oldAssetId]);
      }

      await logActivity(tx, {
        entityType: 'settings',
        entityId: assetId,
        action: 'media_uploaded',
        summary: kind === 'logo' ? 'Shop logo updated' : 'UPI payment QR code updated',
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
      });
    });

    const settings = await getFormattedSettings();
    realtimeHub.broadcast('settings:updated', { settings });
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

router.delete('/media/:kind', requireAdmin, async (req, res, next) => {
  try {
    const kind = req.params.kind;
    if (kind !== 'logo' && kind !== 'upi_qr') {
      res.status(400).json({ error: 'Invalid media kind' });
      return;
    }

    const db = getDb();
    const currentSettings = await db.get<{ logo_asset_id: string; qr_asset_id: string }>(
      'SELECT logo_asset_id, qr_asset_id FROM shop_settings WHERE id = ?',
      ['default'],
    );
    const oldAssetId =
      kind === 'logo' ? currentSettings?.logo_asset_id : currentSettings?.qr_asset_id;

    await db.transaction(async (tx) => {
      const col = kind === 'logo' ? 'logo_asset_id' : 'qr_asset_id';
      await tx.run(`UPDATE shop_settings SET ${col} = '', updated_at = ?, updated_by = ? WHERE id = 'default'`, [
        nowIso(),
        req.authUser!.id,
      ]);
      if (oldAssetId) {
        await tx.run('DELETE FROM media_assets WHERE id = ?', [oldAssetId]);
      }
    });

    const settings = await getFormattedSettings();
    realtimeHub.broadcast('settings:updated', { settings });
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

router.get('/backup/export', requireAdmin, async (req, res, next) => {
  try {
    const db = getDb();
    const backup = await exportDatabaseBackup(db);
    await logActivity(db, {
      entityType: 'backup',
      entityId: 'export',
      action: 'exported',
      summary: 'Full JSON database backup downloaded',
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
    });

    const dateStamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="lokesh-motors-backup-${dateStamp}.json"`,
    );
    res.send(JSON.stringify(backup, null, 2));
  } catch (err) {
    next(err);
  }
});

router.get('/backup/sqlite', requireAdmin, async (req, res, next) => {
  try {
    const db = getDb();
    if (db.dialect !== 'sqlite') {
      res.status(400).json({
        error: 'SQLite binary backup is only applicable when running SQLite. Use JSON backup for PostgreSQL.',
      });
      return;
    }

    const tmpFile = path.join(os.tmpdir(), `lokesh-motors-snapshot-${Date.now()}.db`);
    await db.backupSqliteTo(tmpFile);
    await logActivity(db, {
      entityType: 'backup',
      entityId: 'sqlite-export',
      action: 'exported',
      summary: 'SQLite binary database snapshot downloaded',
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
    });

    const dateStamp = new Date().toISOString().slice(0, 10);
    res.download(tmpFile, `lokesh-motors-${dateStamp}.db`, () => {
      if (fs.existsSync(tmpFile)) {
        fs.unlinkSync(tmpFile);
      }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/backup/restore', requireAdmin, async (req, res, next) => {
  try {
    const payload = req.body as BackupPayload;
    const db = getDb();
    const result = await restoreDatabaseBackup(db, payload, {
      preserveSessionId: req.sessionId,
      preserveUserId: req.authUser!.id,
    });

    await logActivity(db, {
      entityType: 'backup',
      entityId: 'restore',
      action: 'restored',
      summary: 'Database restored from verified backup snapshot',
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
    });

    realtimeHub.broadcast('backup:restored', { restoredAt: nowIso() });
    res.json({ ok: true, counts: result.counts });
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message || 'Backup restore failed' });
  }
});

function safeParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return fallback;
  try {
    return { ...fallback, ...JSON.parse(raw) };
  } catch {
    return fallback;
  }
}

export default router;
