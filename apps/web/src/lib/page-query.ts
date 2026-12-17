import {
  CancelledError,
  queryOptions,
  type DefaultError,
  type QueryClient,
  type QueryExecuteOptions,
  type QueryKey
} from '@tanstack/react-query'

/** Loaders use staleTime: 0 to refresh on router.invalidate(). Observers reuse
 * that read, including hydration, until the next route refresh. */
export function pageQueryOptions<T>(queryKey: QueryKey, queryFn: () => Promise<T>) {
  return queryOptions({ queryKey, queryFn, staleTime: Infinity, retry: false })
}

const SUPERSEDED_READ_ATTEMPTS = 3

/** Route-loader read of a page query. An invalidation that lands while the
 * loader awaits (a board move's overview refresh, say) cancels the in-flight
 * fetch silently and starts a newer one; `query()` still rejects with that
 * CancelledError, which would render the route error. Rejoin the newer fetch
 * instead, so the loader resolves with the latest data. */
export async function loadPageQuery<TData, TQueryKey extends QueryKey = QueryKey>(
  queryClient: QueryClient,
  options: QueryExecuteOptions<TData, DefaultError, TData, TData, TQueryKey>,
  attempt = 0
): Promise<TData> {
  // oxlint-disable-next-line effect/noTryCatch -- React Query signals a superseded fetch only by rejecting the awaited promise
  try {
    return await queryClient.query({ ...options, staleTime: 0 })
  } catch (error) {
    if (
      !(error instanceof CancelledError && error.silent) ||
      attempt >= SUPERSEDED_READ_ATTEMPTS
    ) {
      // oxlint-disable-next-line effect/noThrowStatement -- a loader rejection is how TanStack Router surfaces a real read failure
      throw error
    }
    return loadPageQuery(queryClient, options, attempt + 1)
  }
}
