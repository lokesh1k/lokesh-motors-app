import crypto from 'node:crypto';
import { config } from '../config.js';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, KEY_LEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;
  const expected = Buffer.from(hexDigest, 'hex');
  const actual = crypto.scryptSync(password, salt, expected.length, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function generateRecoveryKey(): string {
  // Formatted 24-char grouped recovery key e.g. XXXX-XXXX-XXXX-XXXX-XXXX-XXXX
  const raw = crypto.randomBytes(15).toString('base64url').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 20);
  const padded = (raw + crypto.randomBytes(8).toString('hex').toUpperCase()).slice(0, 20);
  return padded.match(/.{1,4}/g)!.join('-');
}

export function hashToken(token: string): string {
  return crypto
    .createHmac('sha256', config.sessionSecret)
    .update(token)
    .digest('hex');
}

export function hashRecoveryKey(key: string): string {
  const normalized = key.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return crypto
    .createHmac('sha256', config.sessionSecret)
    .update(`recovery:${normalized}`)
    .digest('hex');
}
