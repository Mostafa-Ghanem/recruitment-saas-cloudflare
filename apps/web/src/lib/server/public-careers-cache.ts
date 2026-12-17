import { currentRequest } from '../request-context'
import { type PublicCareersData } from './public-careers'

/**
 * Edge cache for the anonymous careers payload (`/careers/$workspaceSlug`).
 *
 * What is cached: the loader's JSON result, never the HTML document. The
 * document varies by locale, theme and session cookies; the payload does not:
 * it is the workspace name, its published jobs and the public apply config,
 * byte-identical for every visitor. A hit skips all four D1 reads.
 *
 * Cloudflare's Cache API is colo-local and does not honour
 * `stale-while-revalidate`, so entries carry a plain 60 s `max-age`. The
 * mutation path deletes the keys in the editor's colo; other colos can serve
 * the previous payload until their entry expires (at most 60 s); a global
 * purge would need the zone purge-by-URL API. Cloudflare documents
 * functional cache operations for custom domains. Without a runtime `caches`
 * (Node SSR, the E2E preview) every call is a miss and nothing is stored.
 */
export const publicCareersPageSize = 60
export const publicCareersCacheTtlSeconds = 60
/**
 * Pages past this one are never cached, so the purge below, which walks page
 * keys up to this bound, always reaches every key that can exist.
 */
export const publicCareersMaxCachedPage = 50

/** The slice of `caches.default` this module uses; keys are always URL strings. */
export type EdgeCache = {
  match(key: string): Promise<Response | undefined>
  put(key: string, response: Response): Promise<void>
  delete(key: string): Promise<boolean>
}

function edgeCache(): EdgeCache | undefined {
  // Workers declare `caches` globally; Node SSR and the E2E preview have none.
  return typeof caches === 'undefined' ? undefined : caches.default
}

/**
 * Better Auth names every cookie it sets `better-auth.*` (`__Secure-`
 * prefixed behind TLS): session token, cached session data, two-factor and
 * remember-me state. Any of them, or any Authorization header, marks the
 * request as authenticated and the cache is bypassed in both directions.
 */
const authCookieMarker = 'better-auth.'

export function isAnonymousCacheableRequest(
  request: Request | undefined
): request is Request {
  if (request?.method !== 'GET') {
    return false
  }
  if (request.headers.has('authorization')) {
    return false
  }
  return !(request.headers.get('cookie') ?? '').includes(authCookieMarker)
}

/**
 * One key per tenant slug and page, on the request's own origin. The slug is
 * the workspace's unique public identifier (the `workspaces.slug` unique
 * index), percent-encoded so no slug can spell another key's path or query.
 * Tracking parameters and every other query value are dropped: they never
 * change the payload.
 */
export function publicCareersCacheKey(
  origin: string,
  workspaceSlug: string,
  page: number
): string {
  const key = new URL(
    `/_edge-cache/public-careers/v1/${encodeURIComponent(workspaceSlug)}`,
    origin
  )
  key.searchParams.set('page', String(page))
  return key.href
}

/** The cache and the key for this request, or nothing when it must not touch the cache. */
export function careersCacheSlot(
  workspaceSlug: string,
  page: number
): { cache: EdgeCache; key: string } | undefined {
  const cache = edgeCache()
  const request = currentRequest()
  if (
    cache === undefined ||
    page > publicCareersMaxCachedPage ||
    !isAnonymousCacheableRequest(request)
  ) {
    return undefined
  }
  return {
    cache,
    key: publicCareersCacheKey(new URL(request.url).origin, workspaceSlug, page)
  }
}

export async function readCachedCareers(slot: {
  cache: EdgeCache
  key: string
}): Promise<PublicCareersData | undefined> {
  const hit = await slot.cache.match(slot.key).catch(() => undefined)
  if (hit === undefined || !hit.ok) {
    return undefined
  }
  return hit.json<PublicCareersData>().catch(() => undefined)
}

export async function writeCachedCareers(
  slot: { cache: EdgeCache; key: string },
  data: PublicCareersData
): Promise<void> {
  const response = new Response(JSON.stringify(data), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': `public, max-age=${publicCareersCacheTtlSeconds}`
    }
  })
  await slot.cache.put(slot.key, response).catch(() => undefined)
}

/**
 * Removes every cached page of one tenant's careers payload in this colo,
 * after a mutation that changes what that payload shows (a job's fields or
 * status, or the tenant's application settings). The published count is read
 * after the write; one mutation moves it by at most one, so pages up to one
 * past the current last page cover every key a listing could still hold.
 */
export async function purgePublicCareers(
  db: D1Database,
  workspaceId: string,
  workspaceSlug: string
): Promise<void> {
  const cache = edgeCache()
  const request = currentRequest()
  if (cache === undefined || request === undefined) {
    return
  }
  const count = await db
    .prepare(
      "SELECT COUNT(*) AS total FROM recruitment_jobs WHERE workspace_id=? AND status='published'"
    )
    .bind(workspaceId)
    .first<{ total: number }>()
  const origin = new URL(request.url).origin
  const pages = Math.min(
    publicCareersMaxCachedPage,
    Math.max(1, Math.ceil((count?.total ?? 0) / publicCareersPageSize)) + 1
  )
  // oxlint-disable-next-line effect/noNewPromise -- independent Cache API deletes run concurrently; Promise.all is the Workers runtime boundary
  await Promise.all(
    Array.from({ length: pages }, (_, index) =>
      cache
        .delete(publicCareersCacheKey(origin, workspaceSlug, index + 1))
        .catch(() => false)
    )
  )
}
