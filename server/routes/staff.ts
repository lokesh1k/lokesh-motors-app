import crypto from 'node:crypto';
import { Router } from 'express';
import { getDb } from '../db/adapter.js';
import { generateOpaqueToken, hashPassword, hashToken } from '../auth/password.js';
import { mapUserRow, revokeAllUserSessions, type UserRow } from '../auth/session.js';
import { requireAdmin } from '../auth/middleware.js';
import { realtimeHub } from '../realtime/ws.js';
import { logActivity } from '../utils/activity.js';
import { nowIso } from '../utils/normalize.js';
import { StaffCreateSchema, StaffUpdateSchema } from '../utils/validation.js';

const router = Router();

router.use(requireAdmin);

router.get('/', async (_req, res, next) => {
  try {
    const db = getDb();
    const rows = await db.query<UserRow>(
      `SELECT id, name, username, email, mobile, role, permissions_json,
              must_change_password, is_active, last_login_at, created_at, updated_at
       FROM users
       ORDER BY CASE WHEN role = 'ADMIN' THEN 0 ELSE 1 END, created_at ASC`,
    );

    const sessionCounts = await db.query<{ user_id: string; cnt: number }>(
      'SELECT user_id, COUNT(*) AS cnt FROM sessions WHERE expires_at > ? GROUP BY user_id',
      [nowIso()],
    );
    const sessionMap = new Map(sessionCounts.map((s) => [s.user_id, Number(s.cnt)]));

    const users = rows.map((row) => ({
      ...mapUserRow(row),
      lastLoginAt: row.last_login_at,
      createdAt: row.created_at,
      activeSessions: sessionMap.get(row.id) || 0,
    }));

    res.json({ staff: users });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = StaffCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid staff account data' });
      return;
    }

    const data = parsed.data;
    const usernameNorm = data.username.trim().toLowerCase();
    const db = getDb();

    const duplicate = await db.get<{ id: string }>(
      'SELECT id FROM users WHERE LOWER(username) = ?',
      [usernameNorm],
    );
    if (duplicate) {
      res.status(409).json({ error: 'An account with this username already exists' });
      return;
    }

    const staffId = crypto.randomUUID();
    const now = nowIso();

    await db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO users (
          id, name, username, email, mobile, role, permissions_json, password_hash,
          must_change_password, is_active, recovery_key_hash, failed_login_count,
          locked_until, last_login_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'STAFF', ?, ?, ?, 1, '', 0, NULL, NULL, ?, ?)`,
        [
          staffId,
          data.name,
          usernameNorm,
          data.email || '',
          data.mobile || '',
          JSON.stringify(data.permissions),
          hashPassword(data.password),
          data.mustChangePassword ? 1 : 0,
          now,
          now,
        ],
      );

      await logActivity(tx, {
        entityType: 'staff',
        entityId: staffId,
        action: 'created',
        summary: `Staff account created for ${data.name} (@${usernameNorm})`,
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
      });
    });

    const createdRow = await db.get<UserRow>('SELECT * FROM users WHERE id = ?', [staffId]);
    realtimeHub.broadcast('staff:changed', { action: 'created', id: staffId }, { adminOnly: true });

    res.status(201).json({
      staff: createdRow ? mapUserRow(createdRow) : null,
    });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const parsed = StaffUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid staff update' });
      return;
    }

    const db = getDb();
    const existing = await db.get<UserRow>('SELECT * FROM users WHERE id = ?', [req.params.id]);
    if (!existing) {
      res.status(404).json({ error: 'Staff member not found' });
      return;
    }

    const data = parsed.data;
    if (existing.role === 'ADMIN' && !data.isActive) {
      res.status(400).json({ error: 'The primary administrator account cannot be deactivated' });
      return;
    }

    const now = nowIso();
    await db.transaction(async (tx) => {
      await tx.run(
        `UPDATE users SET
          name = ?, email = ?, mobile = ?, is_active = ?,
          permissions_json = ?, updated_at = ?
         WHERE id = ?`,
        [
          data.name,
          data.email || '',
          data.mobile || '',
          data.isActive ? 1 : 0,
          existing.role === 'ADMIN'
            ? existing.permissions_json
            : JSON.stringify(data.permissions),
          now,
          req.params.id,
        ],
      );

      await logActivity(tx, {
        entityType: 'staff',
        entityId: String(req.params.id),
        action: 'updated',
        summary: `Staff permissions/profile updated for ${data.name}`,
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
      });
    });

    const updatedRow = await db.get<UserRow>('SELECT * FROM users WHERE id = ?', [req.params.id]);
    if (updatedRow) {
      const mapped = mapUserRow(updatedRow);
      if (!mapped.isActive) {
        await revokeAllUserSessions(db, mapped.id);
        realtimeHub.revokeUserConnections(mapped.id);
      } else {
        realtimeHub.updateConnectedUser(mapped);
      }
    }

    realtimeHub.broadcast('staff:changed', { action: 'updated', id: req.params.id }, { adminOnly: true });
    res.json({ staff: updatedRow ? mapUserRow(updatedRow) : null });
  } catch (err) {
    next(err);
  }
});

// Admin issues a one-time reset code (valid 30 minutes) for a staff member
router.post('/:id/reset-code', async (req, res, next) => {
  try {
    const db = getDb();
    const target = await db.get<UserRow>('SELECT * FROM users WHERE id = ?', [req.params.id]);
    if (!target) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    if (target.role === 'ADMIN' && target.id !== req.authUser!.id) {
      res.status(403).json({ error: 'Cannot generate reset code for another admin' });
      return;
    }

    const rawCode = generateOpaqueToken(12).toUpperCase().match(/.{1,4}/g)!.join('-');
    const tokenHash = hashToken(rawCode);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

    await db.run(
      `INSERT INTO password_resets (id, user_id, token_hash, created_by, expires_at, used_at, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?)`,
      [crypto.randomUUID(), target.id, tokenHash, req.authUser!.id, expiresAt, nowIso()],
    );

    await logActivity(db, {
      entityType: 'staff',
      entityId: target.id,
      action: 'reset_code_issued',
      summary: `Password reset code issued for ${target.name}`,
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
    });

    res.json({
      resetCode: rawCode,
      expiresAt,
      username: target.username,
    });
  } catch (err) {
    next(err);
  }
});

// Admin directly sets a temporary password for a staff user
router.post('/:id/set-password', async (req, res, next) => {
  try {
    const newPassword = String(req.body?.newPassword || '');
    const mustChangePassword = req.body?.mustChangePassword !== false;
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters' });
      return;
    }

    const db = getDb();
    const target = await db.get<UserRow>('SELECT * FROM users WHERE id = ?', [req.params.id]);
    if (!target || target.role !== 'STAFF') {
      res.status(404).json({ error: 'Staff account not found' });
      return;
    }

    await db.transaction(async (tx) => {
      await tx.run(
        `UPDATE users SET password_hash = ?, must_change_password = ?, failed_login_count = 0, locked_until = NULL, updated_at = ? WHERE id = ?`,
        [hashPassword(newPassword), mustChangePassword ? 1 : 0, nowIso(), target.id],
      );
      await tx.run('DELETE FROM sessions WHERE user_id = ?', [target.id]);
      await logActivity(tx, {
        entityType: 'staff',
        entityId: target.id,
        action: 'password_reset',
        summary: `Temporary password set by admin for ${target.name}`,
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
      });
    });

    realtimeHub.revokeUserConnections(target.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const db = getDb();
    const target = await db.get<UserRow>('SELECT * FROM users WHERE id = ?', [req.params.id]);
    if (!target) {
      res.status(404).json({ error: 'Staff account not found' });
      return;
    }
    if (target.role === 'ADMIN') {
      res.status(400).json({ error: 'Administrator accounts cannot be deleted' });
      return;
    }

    await db.transaction(async (tx) => {
      await tx.run('UPDATE services SET assigned_mechanic_id = NULL WHERE assigned_mechanic_id = ?', [
        target.id,
      ]);
      await tx.run('DELETE FROM password_resets WHERE user_id = ?', [target.id]);
      await tx.run('DELETE FROM sessions WHERE user_id = ?', [target.id]);
      await tx.run('DELETE FROM users WHERE id = ?', [target.id]);
      await logActivity(tx, {
        entityType: 'staff',
        entityId: target.id,
        action: 'deleted',
        summary: `Staff account removed: ${target.name} (@${target.username})`,
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
      });
    });

    realtimeHub.revokeUserConnections(target.id);
    realtimeHub.broadcast('staff:changed', { action: 'deleted', id: target.id }, { adminOnly: true });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
