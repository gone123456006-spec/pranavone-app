interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * Small in-process TTL cache with a size cap (oldest entries evicted first).
 * Used only for non-user-specific data (public catalog, app config, public media URLs),
 * so cached values can never leak between users.
 */
export class TtlCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();

  constructor(private readonly maxEntries = 500) {}

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: T, ttlMs: number): void {
    if (this.store.size >= this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) this.store.delete(oldest);
    }
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  clear(): void {
    this.store.clear();
  }
}

/** Shared cache for public catalog responses; cleared on any successful admin mutation. */
export const publicCatalogCache = new TtlCache<unknown>(50);
