import type { KVNamespace } from '../../backend/src/types/env.ts';

interface StoredEntry {
  value: string;
  expiresAt: number | null;
}

/**
 * In-memory Cloudflare KVNamespace mock with TTL expiration and prefix listing.
 */
export class MockKVNamespace implements KVNamespace {
  private readonly store = new Map<string, StoredEntry>();

  private getValid(key: string): string | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && Date.now() >= entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  async get(key: string, options?: { type?: 'text' | 'json' }): Promise<unknown> {
    const raw = this.getValid(key);
    if (raw === null) return null;
    if (options?.type === 'json') {
      return JSON.parse(raw);
    }
    return raw;
  }

  async put(
    key: string,
    value: string,
    options?: { expirationTtl?: number }
  ): Promise<void> {
    const expiresAt =
      options?.expirationTtl && options.expirationTtl > 0
        ? Date.now() + options.expirationTtl * 1000
        : null;
    this.store.set(key, { value, expiresAt });
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }

  async list(options?: {
    prefix?: string;
    limit?: number;
  }): Promise<{ keys: Array<{ name: string }> }> {
    const prefix = options?.prefix || '';
    const limit = options?.limit ?? 1000;
    const keys: Array<{ name: string }> = [];
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix) && this.getValid(key) !== null) {
        keys.push({ name: key });
        if (keys.length >= limit) break;
      }
    }
    return { keys };
  }
}
