// The Workers runtime's `caches.default` (the zone's shared cache), which the
// DOM `CacheStorage` this project's lib set resolves to does not declare. Only
// present inside workerd: `lib/server/public-careers-cache.ts` checks for
// `caches` before reading it, since Node SSR and the E2E preview have none.
interface CacheStorage {
  readonly default: Cache
}
