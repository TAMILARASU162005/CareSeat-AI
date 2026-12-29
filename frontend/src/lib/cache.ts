const STORAGE_PREFIX = "careseat:v1:";
export const DEFAULT_CLIENT_CACHE_TTL_MS = 8 * 60 * 1000;

interface CacheEnvelope<T> {
  expiresAt: number;
  data: T;
}

const memoryCache = new Map<string, CacheEnvelope<unknown>>();

export function getCached<T>(key: string): T | null {
  const now = Date.now();
  const mem = memoryCache.get(key) as CacheEnvelope<T> | undefined;
  if (mem) {
    if (now < mem.expiresAt) {
      return mem.data;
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
    if (!parsed || typeof parsed.expiresAt !== "number" || now >= parsed.expiresAt) {
      window.localStorage.removeItem(`${STORAGE_PREFIX}${key}`);
      return null;
    }
    memoryCache.set(key, parsed);
    return parsed.data;
  } catch {
    return null;
  }
}

export function setCached<T>(
  key: string,
  data: T,
  ttlMs: number = DEFAULT_CLIENT_CACHE_TTL_MS
): void {
  const envelope: CacheEnvelope<T> = {
    expiresAt: Date.now() + ttlMs,
    data,
  };
  memoryCache.set(key, envelope);

  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(envelope));
  } catch {
    // Ignore storage quota / private browsing restrictions safely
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
