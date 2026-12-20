import type { D1Database, D1PreparedStatement } from '../types/env.ts';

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

export function buildAuditInsertStmt(
  db: D1Database,
  action: string,
  entityType: string,
  entityId: string,
  actorId: number | null,
  actorName: string,
  details: unknown
): D1PreparedStatement {
  return db
    .prepare(`
      INSERT INTO audit_logs (action, entity_type, entity_id, actor_id, actor_name, details_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    .bind(
      action,
      entityType,
      entityId,
      actorId,
      actorName,
      JSON.stringify(details ?? {}),
      new Date().toISOString()
    );
}

export async function logAuditD1(
  db: D1Database,
  action: string,
  entityType: string,
  entityId: string,
  actorId: number | null,
  actorName: string,
  details: unknown
): Promise<void> {
  await buildAuditInsertStmt(db, action, entityType, entityId, actorId, actorName, details).run();
}

export async function listAuditLogsD1(
  db: D1Database,
  options: {
    entityType?: string;
    action?: string;
    limit?: number;
    offset?: number;
  } = {}
): Promise<{ logs: AuditLogEntry[]; total: number }> {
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
  const countRow = await db
    .prepare(`SELECT COUNT(*) AS cnt FROM audit_logs ${whereSql}`)
    .bind(...params)
    .first<{ cnt: number }>();
  const total = Number(countRow?.cnt || 0);

  const limit = Math.max(1, Math.min(200, Math.round(Number(options.limit) || 50)));
  const offset = Math.max(0, Math.round(Number(options.offset) || 0));

  const res = await db
    .prepare(`SELECT * FROM audit_logs ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`)
    .bind(...params, limit, offset)
    .all<Record<string, unknown>>();

  const logs: AuditLogEntry[] = (res.results || []).map((row) => {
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
