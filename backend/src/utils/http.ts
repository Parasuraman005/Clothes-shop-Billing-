import type { ApiContext } from '../types/env.ts';

export class HttpError extends Error {
  status: number;
  extra?: Record<string, unknown>;
  constructor(status: number, message: string, extra?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export function jsonResponse(
  data: unknown,
  status = 200,
  baseHeaders?: Headers
): Response {
  const headers = new Headers(baseHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(data), { status, headers });
}

export function errorResponse(
  status: number,
  message: string,
  baseHeaders?: Headers,
  extra?: Record<string, unknown>
): Response {
  return jsonResponse({ error: message, ...(extra || {}) }, status, baseHeaders);
}

export function parsePositiveIntId(raw: string | undefined, entityLabel = 'record'): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, `Invalid ${entityLabel} ID.`);
  }
  return id;
}

export function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function parsePaginationQuery(url: URL): {
  paginated: boolean;
  page: number;
  limit?: number;
  offset?: number;
} {
  const hasPage = url.searchParams.has('page');
  const hasLimit = url.searchParams.has('limit');
  if (!hasPage && !hasLimit) {
    return { paginated: false, page: 1 };
  }
  const page = Math.max(1, Math.round(Number(url.searchParams.get('page')) || 1));
  const limit = Math.max(1, Math.min(200, Math.round(Number(url.searchParams.get('limit')) || 50)));
  const offset = (page - 1) * limit;
  return { paginated: true, page, limit, offset };
}

export const DEFAULT_MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB

export async function readJsonBodyWithLimit<T>(
  request: Request,
  maxBytes = DEFAULT_MAX_BODY_BYTES
): Promise<T> {
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new HttpError(413, 'Request payload is too large.');
  }

  const rawText = await request.text();
  if (new TextEncoder().encode(rawText).byteLength > maxBytes) {
    throw new HttpError(413, 'Request payload is too large.');
  }

  if (!rawText.trim()) {
    return {} as T;
  }

  try {
    return JSON.parse(rawText) as T;
  } catch {
    throw new HttpError(400, 'Invalid JSON request payload.');
  }
}

export function getIdempotencyKey(c: ApiContext, body?: Record<string, unknown>): string | null {
  const headerKey = c.request.headers.get('x-idempotency-key');
  if (headerKey && headerKey.trim()) {
    return headerKey.trim().slice(0, 128);
  }
  if (body && typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()) {
    return body.idempotencyKey.trim().slice(0, 128);
  }
  return null;
}

export function isD1UniqueError(err: unknown): boolean {
  return err instanceof Error && err.message.includes('UNIQUE constraint failed');
}

export function isD1ForeignKeyError(err: unknown): boolean {
  return err instanceof Error && err.message.includes('FOREIGN KEY constraint failed');
}

export function isD1CheckError(err: unknown): boolean {
  return err instanceof Error && err.message.includes('CHECK constraint failed');
}
