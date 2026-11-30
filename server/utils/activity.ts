import crypto from 'node:crypto';
import type { DbClient } from '../db/adapter.js';
import { nowIso } from './normalize.js';

export async function logActivity(
  db: DbClient,
  params: {
    entityType:
      | 'customer'
      | 'vehicle'
      | 'service'
      | 'invoice'
      | 'payment'
      | 'staff'
      | 'settings'
      | 'backup';
    entityId: string;
    action: string;
    summary: string;
    actorId?: string | null;
    actorName: string;
  },
): Promise<void> {
  await db.run(
    `INSERT INTO activity_logs (id, entity_type, entity_id, action, summary, actor_id, actor_name, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      params.entityType,
      params.entityId,
      params.action,
      params.summary,
      params.actorId ?? null,
      params.actorName,
      nowIso(),
    ],
  );
}
