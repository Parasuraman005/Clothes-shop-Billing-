import { db } from '../config/connection.ts';

export function logAudit(
  action: string,
  entityType: string,
  entityId: string,
  actorId: number | null,
  actorName: string,
  details: unknown
): void {
  db.prepare(`
    INSERT INTO audit_logs (action, entity_type, entity_id, actor_id, actor_name, details_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(action, entityType, entityId, actorId, actorName, JSON.stringify(details), new Date().toISOString());
}
