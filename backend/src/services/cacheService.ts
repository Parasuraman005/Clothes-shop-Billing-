import type { CloudflareEnv } from '../types/env.ts';

/**
 * Cloudflare KV-backed cache helper for read-heavy, non-sensitive endpoints
 * (store settings, categories, dashboard summary, and date-range reports).
 * Gracefully bypasses caching when CACHE_KV is not bound (e.g. unit tests).
 */
export async function getKvCachedOrCompute<T>(
  env: CloudflareEnv,
  key: string,
  ttlSeconds: number,
  compute: () => Promise<T>
): Promise<T> {
  const kv = env.CACHE_KV;
  if (kv) {
    try {
      const hit = await kv.get(key, { type: 'json' });
      if (hit !== null && hit !== undefined) {
        return hit as T;
      }
    } catch {
      // Cache read failure must never break POS requests
    }
  }

  const value = await compute();

  if (kv) {
    try {
      const safeTtl = Math.max(60, Math.round(ttlSeconds));
      await kv.put(key, JSON.stringify(value), { expirationTtl: safeTtl });
    } catch {
      // Cache write failure is non-fatal
    }
  }

  return value;
}

export async function invalidateKvKeys(env: CloudflareEnv, keys: string[]): Promise<void> {
  const kv = env.CACHE_KV;
  if (!kv) return;
  await Promise.allSettled(keys.map((key) => kv.delete(key)));
}

export async function invalidateKvPrefix(env: CloudflareEnv, prefix: string): Promise<void> {
  const kv = env.CACHE_KV;
  if (!kv) return;
  try {
    const listed = await kv.list({ prefix, limit: 200 });
    await Promise.allSettled(listed.keys.map((k) => kv.delete(k.name)));
  } catch {
    // Non-fatal
  }
}

export async function invalidateAnalyticsCaches(env: CloudflareEnv): Promise<void> {
  await invalidateKvKeys(env, ['dashboard:summary']);
  await invalidateKvPrefix(env, 'reports:');
}
