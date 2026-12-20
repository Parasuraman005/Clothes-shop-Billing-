interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const MAX_CACHE_ENTRIES = 200;
const store = new Map<string, CacheEntry<unknown>>();

export function getCachedOrCompute<T>(key: string, ttlMs: number, compute: () => T): T {
  const now = Date.now();
  const existing = store.get(key) as CacheEntry<T> | undefined;
  if (existing && existing.expiresAt > now) {
    return existing.value;
  }

  const value = compute();
  if (store.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey !== undefined) {
      store.delete(oldestKey);
    }
  }
  store.set(key, { value, expiresAt: now + ttlMs });
  return value;
}

export function invalidateCacheKeys(keys: string[]): void {
  for (const key of keys) {
    store.delete(key);
  }
}

function invalidateCachePrefix(prefix: string): void {
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) {
      store.delete(key);
    }
  }
}

export function invalidateAnalyticsCaches(): void {
  invalidateCacheKeys(['dashboard:summary']);
  invalidateCachePrefix('reports:');
}
