const STORAGE_PREFIX = "careseat:v4:";
export const DEFAULT_CLIENT_CACHE_TTL_MS = 10 * 60 * 1000;
export const STALE_WHILE_REVALIDATE_MS = 24 * 60 * 60 * 1000;

interface CacheEnvelope<T> {
  updatedAt: number;
  expiresAt: number;
  staleUntil: number;
  data: T;
}

export interface CacheSnapshot<T> {
  data: T;
  isFresh: boolean;
}

const memoryCache = new Map<string, CacheEnvelope<unknown>>();

export function getCacheSnapshot<T>(key: string): CacheSnapshot<T> | null {
  const now = Date.now();
  const mem = memoryCache.get(key) as CacheEnvelope<T> | undefined;
  if (mem) {
    if (now < mem.staleUntil) {
      return {
        data: mem.data,
        isFresh: now < mem.expiresAt,
      };
    }
    memoryCache.delete(key);
  }

  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    if (!parsed || typeof parsed.staleUntil !== "number" || now >= parsed.staleUntil) {
      window.localStorage.removeItem(`${STORAGE_PREFIX}${key}`);
      return null;
    }
    memoryCache.set(key, parsed);
    return {
      data: parsed.data,
      isFresh: now < parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

export function getCached<T>(key: string): T | null {
  const snap = getCacheSnapshot<T>(key);
  return snap && snap.isFresh ? snap.data : null;
}

export function peekCached<T>(key: string): T | null {
  const snap = getCacheSnapshot<T>(key);
  return snap ? snap.data : null;
}

export function setCached<T>(
  key: string,
  data: T,
  ttlMs: number = DEFAULT_CLIENT_CACHE_TTL_MS
): void {
  const now = Date.now();
  const envelope: CacheEnvelope<T> = {
    updatedAt: now,
    expiresAt: now + ttlMs,
    staleUntil: now + Math.max(ttlMs, STALE_WHILE_REVALIDATE_MS),
    data,
  };
  memoryCache.set(key, envelope);

  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(envelope));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function invalidateCacheByPrefix(prefix: string): void {
  for (const key of Array.from(memoryCache.keys())) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }

  if (typeof window === "undefined") {
    return;
  }

  try {
    const fullPrefix = `${STORAGE_PREFIX}${prefix}`;
    const keysToDelete: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(fullPrefix)) {
        keysToDelete.push(k);
      }
    }
    for (const k of keysToDelete) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearClientCaches(): void {
  invalidateCacheByPrefix("");
}

export function purgeLegacyClientCaches(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    const legacyKeys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith("careseat:") && !k.startsWith(STORAGE_PREFIX)) {
        legacyKeys.push(k);
      }
    }
    for (const k of legacyKeys) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage access errors
  }
}
