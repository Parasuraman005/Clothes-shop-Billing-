import { db } from '../config/connection.ts';

export interface AuditLogEntry {
  id: number;
  action: string;
  entityType: string;
  entityId: string;
  actorId: number | null;
  actorName: string;
  details: unknown;
  createdAt: string;
}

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

export function listAuditLogs(options: {
  entityType?: string;
  action?: string;
  limit?: number;
  offset?: number;
} = {}): { logs: AuditLogEntry[]; total: number } {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (options.entityType && options.entityType.trim()) {
    clauses.push('entity_type = ?');
    params.push(options.entityType.trim());
  }
  if (options.action && options.action.trim()) {
    clauses.push('action = ?');
    params.push(options.action.trim());
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const total = (
    db.prepare(`SELECT COUNT(*) AS cnt FROM audit_logs ${whereSql}`).get(...params) as { cnt: number }
  ).cnt;

  const limit = Math.max(1, Math.min(200, Math.round(Number(options.limit) || 50)));
  const offset = Math.max(0, Math.round(Number(options.offset) || 0));

  const rows = db
    .prepare(`SELECT * FROM audit_logs ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, offset) as Record<string, unknown>[];

  const logs: AuditLogEntry[] = rows.map((row) => {
    let details: unknown = {};
    try {
      details = JSON.parse(String(row.details_json || '{}'));
    } catch {
      details = {};
    }
    return {
      id: Number(row.id),
      action: String(row.action),
      entityType: String(row.entity_type),
      entityId: String(row.entity_id),
      actorId: row.actor_id !== null && row.actor_id !== undefined ? Number(row.actor_id) : null,
      actorName: String(row.actor_name),
      details,
      createdAt: String(row.created_at),
    };
  });

  return { logs, total };
}
