import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import type { DbClient } from '../db/adapter.js';
import { config } from '../config.js';
import { generateOpaqueToken, hashToken } from './password.js';
import { nowIso } from '../utils/normalize.js';
import {
  ADMIN_PERMISSIONS,
  DEFAULT_STAFF_PERMISSIONS,
  StaffPermissionsSchema,
  type StaffPermissions,
} from '../utils/validation.js';

export const SESSION_COOKIE_NAME = 'lm_session';

export interface AuthUser {
  id: string;
  name: string;
  username: string;
  email: string;
  mobile: string;
  role: 'ADMIN' | 'STAFF';
  permissions: StaffPermissions;
  mustChangePassword: boolean;
  isActive: boolean;
}

export interface UserRow {
  id: string;
  name: string;
  username: string;
  email: string;
  mobile: string;
  role: 'ADMIN' | 'STAFF';
  permissions_json: string;
  password_hash: string;
  must_change_password: number;
  is_active: number;
  recovery_key_hash: string;
  failed_login_count: number;
  locked_until: string | null;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export function parseUserPermissions(role: 'ADMIN' | 'STAFF', jsonText: string): StaffPermissions {
  if (role === 'ADMIN') {
    return { ...ADMIN_PERMISSIONS };
  }
  try {
    const parsed = JSON.parse(jsonText);
    return StaffPermissionsSchema.parse({ ...DEFAULT_STAFF_PERMISSIONS, ...parsed });
  } catch {
    return { ...DEFAULT_STAFF_PERMISSIONS };
  }
}

export function mapUserRow(row: UserRow): AuthUser {
  return {
    id: row.id,
    name: row.name,
    username: row.username,
    email: row.email,
    mobile: row.mobile,
    role: row.role,
    permissions: parseUserPermissions(row.role, row.permissions_json),
    mustChangePassword: Number(row.must_change_password) === 1,
    isActive: Number(row.is_active) === 1,
  };
}

export async function createSession(
  db: DbClient,
  userId: string,
  req: Request,
): Promise<{ token: string; sessionId: string; expiresAt: string }> {
  const token = generateOpaqueToken(32);
  const tokenHash = hashToken(token);
  const sessionId = crypto.randomUUID();
  const now = nowIso();
  const expiresAt = new Date(Date.now() + config.sessionTtlMs).toISOString();

  await db.run(
    `INSERT INTO sessions (id, user_id, token_hash, user_agent, ip_address, expires_at, created_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      sessionId,
      userId,
      tokenHash,
      String(req.headers['user-agent'] || '').slice(0, 250),
      String(req.ip || req.socket.remoteAddress || '').slice(0, 64),
      expiresAt,
      now,
      now,
    ],
  );

  return { token, sessionId, expiresAt };
}

export function setSessionCookie(res: Response, token: string, expiresAt: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    expires: new Date(expiresAt),
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
  });
}

export function extractTokenFromRequest(req: Request): string | null {
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.length > 20) {
    return cookieToken;
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer.length > 20) return bearer;
  }
  return null;
}

export function extractTokenFromCookieHeader(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    if (key === SESSION_COOKIE_NAME) {
      const val = decodeURIComponent(part.slice(eq + 1).trim());
      return val.length > 20 ? val : null;
    }
  }
  return null;
}

export async function authenticateToken(
  db: DbClient,
  rawToken: string | null,
): Promise<{ user: AuthUser; sessionId: string } | null> {
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const row = await db.get<
    UserRow & { session_id: string; expires_at: string }
  >(
    `SELECT u.*, s.id AS session_id, s.expires_at
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
    [tokenHash],
  );

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await db.run('DELETE FROM sessions WHERE id = ?', [row.session_id]);
    return null;
  }
  if (Number(row.is_active) !== 1) {
    return null;
  }

  // Sliding refresh of last_seen_at (non-blocking if throttled, simple update here)
  await db.run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', [nowIso(), row.session_id]);

  return {
    user: mapUserRow(row),
    sessionId: row.session_id,
  };
}

export async function revokeSessionById(db: DbClient, sessionId: string): Promise<void> {
  await db.run('DELETE FROM sessions WHERE id = ?', [sessionId]);
}

export async function revokeAllUserSessions(db: DbClient, userId: string, exceptSessionId?: string): Promise<void> {
  if (exceptSessionId) {
    await db.run('DELETE FROM sessions WHERE user_id = ? AND id != ?', [userId, exceptSessionId]);
  } else {
    await db.run('DELETE FROM sessions WHERE user_id = ?', [userId]);
  }
}
