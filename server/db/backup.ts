import crypto from 'node:crypto';
import type { DbClient } from './adapter.js';
import { nowIso } from '../utils/normalize.js';

const BACKUP_TABLES = [
  'users',
  'shop_settings',
  'media_assets',
  'customers',
  'vehicles',
  'services',
  'service_status_history',
  'invoices',
  'invoice_audit_logs',
  'payments',
  'activity_logs',
  'sequences',
] as const;

export interface BackupPayload {
  format: 'lokesh-motors-backup-v1';
  exportedAt: string;
  dialect: string;
  checksum: string;
  tables: Record<string, Record<string, unknown>[]>;
}

function computeTablesChecksum(tables: Record<string, Record<string, unknown>[]>): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(tables))
    .digest('hex');
}

export async function exportDatabaseBackup(db: DbClient): Promise<BackupPayload> {
  const tables: Record<string, Record<string, unknown>[]> = {};
  for (const table of BACKUP_TABLES) {
    tables[table] = await db.query<Record<string, unknown>>(`SELECT * FROM ${table}`);
  }
  const checksum = computeTablesChecksum(tables);
  return {
    format: 'lokesh-motors-backup-v1',
    exportedAt: nowIso(),
    dialect: db.dialect,
    checksum,
    tables,
  };
}

export async function restoreDatabaseBackup(
  db: DbClient,
  payload: BackupPayload,
  options?: { preserveSessionId?: string; preserveUserId?: string },
): Promise<{ counts: Record<string, number> }> {
  if (!payload || payload.format !== 'lokesh-motors-backup-v1' || typeof payload.tables !== 'object') {
    throw new Error('Invalid backup file format');
  }
  const expectedChecksum = computeTablesChecksum(payload.tables);
  if (payload.checksum !== expectedChecksum) {
    throw new Error('Backup integrity verification failed (checksum mismatch)');
  }

  const usersRows = payload.tables.users || [];
  const hasAdmin = usersRows.some((u) => u.role === 'ADMIN' && Number(u.is_active) === 1);
  if (!hasAdmin) {
    throw new Error('Backup does not contain an active ADMIN account and cannot be restored');
  }

  const shouldPreserveCurrentSession =
    Boolean(options?.preserveSessionId && options?.preserveUserId) &&
    usersRows.some((u) => u.id === options!.preserveUserId && Number(u.is_active) === 1);

  const counts: Record<string, number> = {};

  await db.transaction(async (tx) => {
    let preservedSession: Record<string, unknown> | null = null;
    if (shouldPreserveCurrentSession && options?.preserveSessionId) {
      preservedSession = await tx.get<Record<string, unknown>>(
        'SELECT * FROM sessions WHERE id = ?',
        [options.preserveSessionId],
      );
    }

    // Delete in reverse dependency order
    const deleteOrder = [...BACKUP_TABLES].reverse();
    await tx.run('DELETE FROM password_resets');
    await tx.run('DELETE FROM sessions');
    for (const table of deleteOrder) {
      await tx.run(`DELETE FROM ${table}`);
    }

    for (const table of BACKUP_TABLES) {
      const rows = Array.isArray(payload.tables[table]) ? payload.tables[table] : [];
      counts[table] = rows.length;
      for (const row of rows) {
        const cols = Object.keys(row).filter((c) => /^[a-zA-Z0-9_]+$/.test(c));
        if (cols.length === 0) continue;
        const placeholders = cols.map(() => '?').join(', ');
        const values = cols.map((c) => row[c] ?? null);
        await tx.run(
          `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`,
          values,
        );
      }
    }

    if (preservedSession) {
      await tx.run(
        `INSERT INTO sessions (id, user_id, token_hash, user_agent, ip_address, expires_at, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          preservedSession.id,
          preservedSession.user_id,
          preservedSession.token_hash,
          preservedSession.user_agent,
          preservedSession.ip_address,
          preservedSession.expires_at,
          preservedSession.created_at,
          preservedSession.last_seen_at,
        ],
      );
    }
  });

  return { counts };
}
