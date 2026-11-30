import type { NextFunction, Request, Response } from 'express';
import { getDb } from '../db/adapter.js';
import {
  authenticateToken,
  clearSessionCookie,
  extractTokenFromRequest,
  type AuthUser,
} from './session.js';
import type { StaffPermissions } from '../utils/validation.js';

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
      sessionId?: string;
    }
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractTokenFromRequest(req);
    const db = getDb();
    const result = await authenticateToken(db, token);
    if (!result) {
      if (req.cookies?.lm_session) {
        clearSessionCookie(res);
      }
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    req.authUser = result.user;
    req.sessionId = result.sessionId;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (req.authUser.role !== 'ADMIN') {
    res.status(403).json({ error: 'Administrator access required' });
    return;
  }
  next();
}

export function requirePermission(...keys: (keyof StaffPermissions)[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (user.role === 'ADMIN') {
      next();
      return;
    }
    const allowed = keys.some((k) => Boolean(user.permissions[k]));
    if (!allowed) {
      res.status(403).json({ error: 'You do not have permission to perform this action' });
      return;
    }
    next();
  };
}

// Simple in-memory rate limiter per IP + bucket key
interface RateEntry {
  count: number;
  resetAt: number;
}
const buckets = new Map<string, RateEntry>();

export function createRateLimiter(bucketName: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    const key = `${bucketName}:${ip}`;
    const now = Date.now();
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    if (existing.count >= maxRequests) {
      const retryAfterSec = Math.ceil((existing.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Too many attempts. Please wait ${retryAfterSec} seconds and try again.`,
      });
      return;
    }

    existing.count += 1;
    next();
  };
}
