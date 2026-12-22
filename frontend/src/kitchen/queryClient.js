/**
 * queryClient.js — global TanStack Query client + shared query descriptors.
 *
 * Single source of truth for cache keys and fetchers so pages and the
 * nav-hover prefetch (Layout) always hit the same cache entries.
 *
 * Cache policy:
 *   staleTime 30 s  — data considered fresh; navigating back is instant
 *   gcTime   10 min  — kept in memory after unmount
 *   refetch stale observers on focus; refetch on reconnect; 1 retry
 */

import { QueryClient } from "@tanstack/react-query";
import { apiRequest } from "./api.js";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000,
      gcTime: 10 * 60 * 1000,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      networkMode: "always",
      retry: (count, error) => count < 1 && (!error.status || error.status >= 500),
    },
  },
});

// ── Query descriptors (key + fetcher pairs) ─────────────────────────────────

export const cacheScope = user => [user?.id ?? null, user?.activeHouseholdId || user?.householdId || null];

export const planningQuery = (weekStart, user) => ({
  staleTime: 0,
  queryKey: [...(["planning", weekStart]), ...cacheScope(user)],
  queryFn: ({ signal }) => apiRequest(`/api/kitchen/weeks/${weekStart}`, { signal }),
});

export const dishesQuery = (isDinner, user) => ({
  queryKey: [...(isDinner === undefined ? ["kitchen", "dishes"] : ["kitchen", "dishes", { isDinner }]), ...cacheScope(user)],
  queryFn: ({ signal }) =>
    apiRequest(isDinner === undefined ? "/api/kitchen/dishes" : `/api/kitchen/dishes?isDinner=${isDinner}`, { signal }),
});

export const shoppingQuery = (weekStart, user) => ({
  staleTime: 0,
  queryKey: [...(["shopping", weekStart]), ...cacheScope(user)],
  queryFn: ({ signal }) => apiRequest(`/api/kitchen/shopping/${weekStart}`, { signal }),
});

export const catalogQuery = (user) => ({
  queryKey: [...(["catalog"]), ...cacheScope(user)],
  queryFn: ({ signal }) => apiRequest("/api/kitchen/catalog/packs", { signal }),
});

/** Household summary — shared by Planning and Settings. */
export const userQuery = (userId, user) => ({
  queryKey: [...(["user", userId || "me"]), ...cacheScope(user)],
  queryFn: ({ signal }) => apiRequest("/api/kitchen/household/summary", { signal }),
});

export const membersQuery = (user) => ({
  queryKey: [...(["user", "members"]), ...cacheScope(user)],
  queryFn: ({ signal }) => apiRequest("/api/kitchen/users/members", { signal }),
});

// ── Page helpers ─────────────────────────────────────────────────────────────

/**
 * Cached fetch: returns fresh-enough cached data instantly,
 * otherwise fetches and caches. Drop-in for read paths.
 */
export function fetchCached(descriptor) {
  return queryClient.fetchQuery(descriptor);
}

/** Write a server payload into a cache entry (applyPayload flows). */
export function primeCache(descriptor, payload) {
  if (payload === undefined) return;
  queryClient.setQueryData(descriptor.queryKey, payload);
}

/**
 * Drop-in replacement for apiRequest that keeps the cache honest:
 * non-GET calls invalidate the given key prefixes after success, so the
 * next navigation refetches fresh data. GET calls pass straight through.
 */
export function createSyncedApi(keyPrefixes) {
  return async function apiSync(path, options) {
    const data = await apiRequest(path, options);
    const method = String(options?.method || "GET").toUpperCase();
    if (method !== "GET") {
      for (const queryKey of keyPrefixes) {
        queryClient.invalidateQueries({ queryKey });
      }
    }
    return data;
  };
}
