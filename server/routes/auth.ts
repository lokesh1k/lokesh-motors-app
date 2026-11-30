import crypto from 'node:crypto';
import { Router } from 'express';
import nodemailer from 'nodemailer';
import { getDb } from '../db/adapter.js';
import { config } from '../config.js';
import {
  generateOpaqueToken,
  generateRecoveryKey,
  hashPassword,
  hashRecoveryKey,
  hashToken,
  verifyPassword,
} from '../auth/password.js';
import {
  clearSessionCookie,
  createSession,
  mapUserRow,
  revokeAllUserSessions,
  revokeSessionById,
  setSessionCookie,
  type UserRow,
} from '../auth/session.js';
import { createRateLimiter, requireAuth } from '../auth/middleware.js';
import { realtimeHub } from '../realtime/ws.js';
import { nowIso } from '../utils/normalize.js';
import {
  ADMIN_PERMISSIONS,
  ChangePasswordSchema,
  LoginSchema,
  ResetPasswordWithTokenSchema,
  SetupAdminSchema,
} from '../utils/validation.js';

const router = Router();
const authRateLimiter = createRateLimiter('auth', 15, 60 * 1000);
const resetRateLimiter = createRateLimiter('reset', 10, 60 * 1000);

// Public status check: only reveals whether initial setup is still required and non-sensitive public branding
router.get('/status', async (_req, res, next) => {
  try {
    const db = getDb();
    const countRow = await db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM users');
    const needsSetup = Number(countRow?.cnt ?? 0) === 0;
    const settings = await db.get<{
      shop_name: string;
      tagline: string;
      logo_asset_id: string;
      default_theme: string;
    }>('SELECT shop_name, tagline, logo_asset_id, default_theme FROM shop_settings WHERE id = ?', [
      'default',
    ]);

    res.json({
      needsSetup,
      requiresSetupKey: Boolean(config.setupKey),
      branding: {
        shopName: settings?.shop_name || 'LOKESH MOTORS',
        tagline: settings?.tagline || '',
        logoUrl: settings?.logo_asset_id ? `/api/media/${settings.logo_asset_id}` : null,
        defaultTheme: settings?.default_theme === 'dark' ? 'dark' : 'light',
      },
    });
  } catch (err) {
    next(err);
  }
});

// One-time initial ADMIN setup (permanently disabled once any user exists)
router.post('/setup', authRateLimiter, async (req, res, next) => {
  try {
    const parsed = SetupAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid setup input' });
      return;
    }

    const data = parsed.data;
    if (config.setupKey && data.setupKey !== config.setupKey) {
      res.status(403).json({ error: 'Invalid setup key' });
      return;
    }

    const db = getDb();
    const recoveryKey = generateRecoveryKey();
    const recoveryKeyHash = hashRecoveryKey(recoveryKey);
    const adminId = crypto.randomUUID();
    const now = nowIso();
    const usernameNorm = data.username.trim().toLowerCase();

    let createdUserRow: UserRow | null = null;

    await db.transaction(async (tx) => {
      const existing = await tx.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM users');
      if (Number(existing?.cnt ?? 0) > 0) {
        throw Object.assign(new Error('Initial setup has already been completed'), { status: 403 });
      }

      await tx.run(
        `INSERT INTO users (
          id, name, username, email, mobile, role, permissions_json, password_hash,
          must_change_password, is_active, recovery_key_hash, failed_login_count,
          locked_until, last_login_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'ADMIN', ?, ?, 0, 1, ?, 0, NULL, ?, ?, ?)`,
        [
          adminId,
          data.name,
          usernameNorm,
          data.email || '',
          data.mobile || '',
          JSON.stringify(ADMIN_PERMISSIONS),
          hashPassword(data.password),
          recoveryKeyHash,
          now,
          now,
          now,
        ],
      );

      await tx.run(
        `UPDATE shop_settings SET shop_name = ?, upi_payee_name = ?, updated_at = ?, updated_by = ? WHERE id = ?`,
        [data.shopName, data.shopName, now, adminId, 'default'],
      );

      createdUserRow = await tx.get<UserRow>('SELECT * FROM users WHERE id = ?', [adminId]);
    });

    if (!createdUserRow) {
      res.status(500).json({ error: 'Failed to initialize admin account' });
      return;
    }

    const { token, expiresAt } = await createSession(db, adminId, req);
    setSessionCookie(res, token, expiresAt);

    res.status(201).json({
      user: mapUserRow(createdUserRow),
      recoveryKey,
      message: 'Admin account created. Save your Recovery Key safely — it will not be shown again.',
    });
  } catch (err: unknown) {
    const status = (err as { status?: number })?.status;
    if (status === 403) {
      res.status(403).json({ error: (err as Error).message });
      return;
    }
    next(err);
  }
});

// Login (supports username, email, or mobile matched cleanly; generic error on bad credentials)
router.post('/login', authRateLimiter, async (req, res, next) => {
  try {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Username and password are required' });
      return;
    }

    const db = getDb();
    const identifier = parsed.data.username.trim().toLowerCase();
    const userRow = await db.get<UserRow>(
      `SELECT * FROM users WHERE LOWER(username) = ? OR (email != '' AND LOWER(email) = ?) OR (mobile != '' AND mobile = ?) LIMIT 1`,
      [identifier, identifier, parsed.data.username.trim()],
    );

    if (!userRow) {
      res.status(401).json({ error: 'Invalid username or password' });
      return;
    }

    if (userRow.locked_until && new Date(userRow.locked_until).getTime() > Date.now()) {
      const minsLeft = Math.max(
        1,
        Math.ceil((new Date(userRow.locked_until).getTime() - Date.now()) / 60000),
      );
      res.status(423).json({
        error: `Account temporarily locked due to repeated failed attempts. Try again in ${minsLeft} minute(s).`,
      });
      return;
    }

    const validPassword = verifyPassword(parsed.data.password, userRow.password_hash);
    if (!validPassword) {
      const nextCount = Number(userRow.failed_login_count || 0) + 1;
      const lockedUntil =
        nextCount >= 5 ? new Date(Date.now() + 10 * 60 * 1000).toISOString() : null;
      await db.run(
        'UPDATE users SET failed_login_count = ?, locked_until = ?, updated_at = ? WHERE id = ?',
        [nextCount, lockedUntil, nowIso(), userRow.id],
      );
      res.status(401).json({ error: 'Invalid username or password' });
      return;
    }

    if (Number(userRow.is_active) !== 1) {
      res.status(403).json({ error: 'This account has been deactivated. Contact the shop admin.' });
      return;
    }

    await db.run(
      'UPDATE users SET failed_login_count = 0, locked_until = NULL, last_login_at = ?, updated_at = ? WHERE id = ?',
      [nowIso(), nowIso(), userRow.id],
    );

    const { token, expiresAt } = await createSession(db, userRow.id, req);
    setSessionCookie(res, token, expiresAt);

    res.json({
      user: mapUserRow(userRow),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    if (req.sessionId) {
      await revokeSessionById(db, req.sessionId);
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/logout-all', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    await revokeAllUserSessions(db, req.authUser!.id);
    realtimeHub.revokeUserConnections(req.authUser!.id);
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res) => {
  res.json({ user: req.authUser });
});

router.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    const parsed = ChangePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password input' });
      return;
    }

    const db = getDb();
    const userRow = await db.get<UserRow>('SELECT * FROM users WHERE id = ?', [req.authUser!.id]);
    if (!userRow || !verifyPassword(parsed.data.currentPassword, userRow.password_hash)) {
      res.status(400).json({ error: 'Current password is incorrect' });
      return;
    }

    if (parsed.data.currentPassword === parsed.data.newPassword) {
      res.status(400).json({ error: 'New password must be different from the current password' });
      return;
    }

    const now = nowIso();
    await db.run(
      'UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?',
      [hashPassword(parsed.data.newPassword), now, userRow.id],
    );

    // Revoke other active sessions for security, keep current one
    await revokeAllUserSessions(db, userRow.id, req.sessionId);
    realtimeHub.revokeUserConnections(userRow.id, req.sessionId);

    const updatedRow = await db.get<UserRow>('SELECT * FROM users WHERE id = ?', [userRow.id]);
    res.json({
      ok: true,
      user: updatedRow ? mapUserRow(updatedRow) : req.authUser,
      message: 'Password updated successfully',
    });
  } catch (err) {
    next(err);
  }
});

// Regenerate admin's private recovery key (requires current password)
router.post('/regenerate-recovery-key', requireAuth, async (req, res, next) => {
  try {
    if (req.authUser!.role !== 'ADMIN') {
      res.status(403).json({ error: 'Administrator access required' });
      return;
    }
    const currentPassword = String(req.body?.currentPassword || '');
    const db = getDb();
    const userRow = await db.get<UserRow>('SELECT * FROM users WHERE id = ?', [req.authUser!.id]);
    if (!userRow || !verifyPassword(currentPassword, userRow.password_hash)) {
      res.status(400).json({ error: 'Current password is incorrect' });
      return;
    }

    const recoveryKey = generateRecoveryKey();
    await db.run('UPDATE users SET recovery_key_hash = ?, updated_at = ? WHERE id = ?', [
      hashRecoveryKey(recoveryKey),
      nowIso(),
      userRow.id,
    ]);

    res.json({
      recoveryKey,
      message: 'New recovery key generated. Save it privately — your previous key is no longer valid.',
    });
  } catch (err) {
    next(err);
  }
});

// Optional SMTP email reset request (only sends if SMTP configured; never leaks account existence)
router.post('/request-password-reset', resetRateLimiter, async (req, res, next) => {
  try {
    const identifier = String(req.body?.username || '').trim().toLowerCase();
    if (!identifier) {
      res.status(400).json({ error: 'Username or email is required' });
      return;
    }

    const smtpConfigured = Boolean(config.smtp.host && config.smtp.user && config.smtp.from);
    if (!smtpConfigured) {
      res.status(200).json({
        emailSent: false,
        message:
          'Email recovery is not configured on this server. Staff should ask the Shop Admin for a one-time reset code; Admins can use their private Recovery Key or server CLI reset.',
      });
      return;
    }

    const db = getDb();
    const userRow = await db.get<UserRow>(
      `SELECT * FROM users WHERE LOWER(username) = ? OR (email != '' AND LOWER(email) = ?) LIMIT 1`,
      [identifier, identifier],
    );

    if (userRow && userRow.email && Number(userRow.is_active) === 1) {
      const rawToken = generateOpaqueToken(16);
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
      await db.run(
        `INSERT INTO password_resets (id, user_id, token_hash, created_by, expires_at, used_at, created_at)
         VALUES (?, ?, ?, 'email', ?, NULL, ?)`,
        [crypto.randomUUID(), userRow.id, tokenHash, expiresAt, nowIso()],
      );

      const transporter = nodemailer.createTransport({
        host: config.smtp.host,
        port: config.smtp.port,
        secure: config.smtp.port === 465,
        auth: { user: config.smtp.user, pass: config.smtp.pass },
      });

      await transporter.sendMail({
        from: config.smtp.from,
        to: userRow.email,
        subject: 'Lokesh Motors - Password Reset Code',
        text: `Your password reset code is: ${rawToken}\n\nThis code expires in 30 minutes. Open ${config.appBaseUrl}/forgot-password to set a new password.`,
      });
    }

    res.json({
      emailSent: true,
      message: 'If an active account with an email address matches, a reset code has been sent.',
    });
  } catch (err) {
    next(err);
  }
});

// Complete password reset using either Admin's private Recovery Key OR one-time Reset Code
router.post('/reset-password', resetRateLimiter, async (req, res, next) => {
  try {
    const parsed = ResetPasswordWithTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset request' });
      return;
    }

    const db = getDb();
    const identifier = parsed.data.username.trim().toLowerCase();
    const userRow = await db.get<UserRow>(
      `SELECT * FROM users WHERE LOWER(username) = ? OR (email != '' AND LOWER(email) = ?) LIMIT 1`,
      [identifier, identifier],
    );

    if (!userRow || Number(userRow.is_active) !== 1) {
      res.status(400).json({ error: 'Invalid username or recovery/reset code' });
      return;
    }

    const candidate = parsed.data.tokenOrRecoveryKey.trim();
    let verified = false;
    let usedResetId: string | null = null;

    // 1. Check Admin Recovery Key if user is ADMIN
    if (userRow.role === 'ADMIN' && userRow.recovery_key_hash) {
      const candidateHash = hashRecoveryKey(candidate);
      if (
        candidateHash.length === userRow.recovery_key_hash.length &&
        crypto.timingSafeEqual(Buffer.from(candidateHash), Buffer.from(userRow.recovery_key_hash))
      ) {
        verified = true;
      }
    }

    // 2. Check active one-time password_resets token
    if (!verified) {
      const tokenHash = hashToken(candidate);
      const resetRow = await db.get<{
        id: string;
        expires_at: string;
        used_at: string | null;
      }>(
        `SELECT id, expires_at, used_at FROM password_resets
         WHERE user_id = ? AND token_hash = ? AND used_at IS NULL`,
        [userRow.id, tokenHash],
      );

      if (resetRow && new Date(resetRow.expires_at).getTime() > Date.now()) {
        verified = true;
        usedResetId = resetRow.id;
      }
    }

    if (!verified) {
      res.status(400).json({ error: 'Invalid or expired recovery/reset code' });
      return;
    }

    const now = nowIso();
    await db.transaction(async (tx) => {
      await tx.run(
        `UPDATE users SET password_hash = ?, must_change_password = 0, failed_login_count = 0, locked_until = NULL, updated_at = ? WHERE id = ?`,
        [hashPassword(parsed.data.newPassword), now, userRow.id],
      );
      if (usedResetId) {
        await tx.run('UPDATE password_resets SET used_at = ? WHERE id = ?', [now, usedResetId]);
      }
      await tx.run('DELETE FROM sessions WHERE user_id = ?', [userRow.id]);
    });

    realtimeHub.revokeUserConnections(userRow.id);

    res.json({
      ok: true,
      message: 'Password reset successful. You can now log in with your new password.',
    });
  } catch (err) {
    next(err);
  }
});

export default router;
