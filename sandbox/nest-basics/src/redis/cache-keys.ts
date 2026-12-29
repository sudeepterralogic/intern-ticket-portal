// Names of the keys we store in Redis, in one place.

// The dashboard is saved once PER DATE RANGE:
//   dashboard:stats:2026-12-02:2026-12-08   (last 7 days)
//   dashboard:stats:2026-11-09:2026-12-08   (last 30 days)
// so "last 7 days" never gets the saved "last 30 days" answer.
export const DASHBOARD_CACHE_PREFIX = 'dashboard:stats';

export const dashboardCacheKey = (from: string, to: string) =>
  `${DASHBOARD_CACHE_PREFIX}:${from}:${to}`;
