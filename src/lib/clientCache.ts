"use client";

import { useEffect, useState } from "react";

interface CacheEntry<T> {
  data: T;
  updatedAt: number;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
let currentCacheOwnerId: string | null = null;

/**
 * Bind cache lifetime to the authenticated user so switching accounts never leaks data.
 */
export function setClientCacheOwner(userId: string | null) {
  if (userId !== currentCacheOwnerId) {
    memoryCache.clear();
    currentCacheOwnerId = userId;
  }
}

export function getCached<T>(key: string, maxAgeMs = 5 * 60_000): T | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.updatedAt > maxAgeMs) {
    memoryCache.delete(key);
    return null;
  }
  return entry.data as T;
}

export function setCached<T>(key: string, data: T): void {
  memoryCache.set(key, { data, updatedAt: Date.now() });
}

export function invalidateCached(prefix: string): void {
  for (const key of memoryCache.keys()) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }
}

export function clearClientCache(): void {
  memoryCache.clear();
  currentCacheOwnerId = null;
}

export function useDebouncedValue<T>(value: T, delayMs = 220): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
