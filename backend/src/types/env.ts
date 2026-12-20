import type { AuthUser } from '../../../shared/types.ts';

/**
 * Minimal Web-Standards & Cloudflare binding interfaces so the Worker backend
 * typechecks cleanly both inside Wrangler and under standalone TypeScript.
 */
export interface D1Meta {
  changes: number;
  last_row_id: number;
  duration?: number;
  rows_read?: number;
  rows_written?: number;
}

export interface D1Result<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta: D1Meta;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<Array<D1Result<T>>>;
  exec(query: string): Promise<{ count: number; duration: number }>;
}

export interface KVNamespace {
  get(key: string, options?: { type?: 'text' | 'json' }): Promise<unknown>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
  list(options?: { prefix?: string; limit?: number }): Promise<{ keys: Array<{ name: string }> }>;
}

export interface R2Bucket {
  put(key: string, value: ArrayBuffer | string | ReadableStream, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ text(): Promise<string>; arrayBuffer(): Promise<ArrayBuffer>; httpMetadata?: { contentType?: string } } | null>;
  delete(key: string): Promise<void>;
}

export interface RateLimitBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

export interface ScheduledController {
  cron: string;
  scheduledTime: number;
}

export interface CloudflareEnv {
  // Core managed storage bindings
  DB: D1Database;
  CACHE_KV?: KVNamespace;
  RATE_LIMIT_KV?: KVNamespace;
  ASSETS_R2?: R2Bucket;

  // Optional native Cloudflare Rate Limiting API bindings (configured in wrangler.toml)
  RL_AUTH?: RateLimitBinding;
  RL_BILLING?: RateLimitBinding;
  RL_INVENTORY?: RateLimitBinding;
  RL_REPORTS?: RateLimitBinding;
  RL_READ?: RateLimitBinding;

  // Environment variables (non-secret)
  ENVIRONMENT?: string;
  APP_URL?: string;
  ALLOWED_ORIGINS?: string;
  TEMP_API_KEY_TTL_MINUTES?: string;
  API_TIMEOUT_MS?: string;

  // Cloudflare Secrets (set via `wrangler secret put` — NEVER hardcode or commit)
  SESSION_SECRET?: string;
  ADMIN_PASSCODE?: string;
}

export type RateLimitTier = 'auth' | 'billing' | 'inventory' | 'reports' | 'read';

export interface RateLimitPolicy {
  tier: RateLimitTier;
  windowSeconds: number;
  maxRequests: number;
  violationThreshold: number;
  blockSeconds: number;
  keyByUser: boolean;
  message: string;
}

export interface ApiContext {
  request: Request;
  env: CloudflareEnv;
  ctx: WorkerExecutionContext;
  url: URL;
  params: Record<string, string>;
  requestId: string;
  clientIp: string;
  authUser?: AuthUser;
  responseHeaders: Headers;
  /** Parses & caches JSON body lazily with payload size enforcement */
  jsonBody<T = Record<string, unknown>>(maxBytes?: number): Promise<T>;
}

export type MiddlewareFn = (c: ApiContext, next: () => Promise<Response>) => Promise<Response>;
export type RouteHandler = (c: ApiContext) => Promise<Response>;
