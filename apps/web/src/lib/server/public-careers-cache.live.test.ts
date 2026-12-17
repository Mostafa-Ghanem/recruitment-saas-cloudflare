// @vitest-environment node
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vite-plus/test'
import { Effect, ManagedRuntime } from 'effect'
import {
  Miniflare,
  Response as MiniflareResponse,
  convertV4MiniflareOptions
} from 'miniflare'
import {
  TestDatabase,
  TestD1
} from '@b2b-saas-starter/capabilities/testing/live-harness'
import { fixtureAuthModule } from '@/test/fixture-session'
import type * as AuthModule from './auth'
import type * as CareersModule from './public-careers.effects'
import type * as CacheModule from './public-careers-cache'
import { type EdgeCache } from './public-careers-cache'
import type * as RecruitmentModule from './recruitment.effects'

/*
 * The careers edge cache against workerd's own Cache API (Miniflare) and the
 * production loader and mutation handlers on local D1. Only the session lookup
 * and the ambient request are substituted.
 *
 * Ways it could fail, each pinned below:
 * - a hit still reads D1, or a hit is never served (no saving);
 * - an authenticated request reads or fills the shared entry (data breach);
 * - a non-GET, an unknown slug or an out-of-range page fills the cache;
 * - an edit, unpublish or settings change leaves the old payload cached;
 * - one tenant's payload is served for, or purged with, another tenant's slug.
 */
const actor = vi.hoisted(() => ({ userId: 'usr_owner' }))
const ambient: { request: Request | undefined } = vi.hoisted(() => ({
  request: undefined
}))
vi.mock('./auth', async (importOriginal) =>
  fixtureAuthModule(await importOriginal<typeof AuthModule>(), actor)
)
vi.mock('../request-context', () => ({ currentRequest: () => ambient.request }))

const origin = 'https://hireflow.test'
const tenantA = { id: 'wrk_dev_contract', slug: 'dev-contract-lab' }
const tenantB = { id: 'wrk_other', slug: 'other-lab' }
const description =
  'A published role with a description long enough to pass the publish gate for this suite.'

const database = ManagedRuntime.make(TestDatabase)
const miniflare = new Miniflare(
  convertV4MiniflareOptions({
    modules: true,
    script: 'export default { fetch() { return new Response(null) } }',
    compatibilityDate: '2026-01-01'
  })
)
let DB: D1Database
let edgeCache: EdgeCache
let careers: typeof CareersModule.loadPublicCareersHandler
let cacheModule: typeof CacheModule
let recruitment: typeof RecruitmentModule

function execute(sql: string, ...values: ReadonlyArray<string>) {
  return database.runPromise(
    Effect.flatMap(TestD1, (db) =>
      Effect.promise(() =>
        db
          .prepare(sql)
          .bind(...values)
          .run()
      )
    )
  )
}

function anonymous(path: string, init?: RequestInit): Request {
  return new Request(`${origin}${path}`, init)
}

function signedIn(path: string): Request {
  return new Request(`${origin}${path}`, {
    headers: { cookie: '__Secure-better-auth.session_token=tok_usr_owner.sig' }
  })
}

function keyOf(slug: string, page = 1): string {
  return cacheModule.publicCareersCacheKey(origin, slug, page)
}

function titles(data: { jobs: ReadonlyArray<{ title: string }> }) {
  return data.jobs.map((job) => job.title)
}

async function load(request: Request, slug: string, page = 1) {
  ambient.request = request
  return careers({ workspaceSlug: slug, page })
}

async function jobsOf(request: Request, slug: string) {
  const data = await load(request, slug)
  return data.jobs
}

async function cachedBody(key: string) {
  const hit = await edgeCache.match(key)
  return hit?.text()
}

beforeAll(async () => {
  DB = await database.runPromise(TestD1)
  vi.doMock('cloudflare:workers', () => ({ env: { DB } }))
  // workerd's Cache API speaks Miniflare's own Request/Response classes;
  // convert at this seam so the module under test sees platform shapes.
  const storage = await miniflare.getCaches()
  const workerdCache = storage.default
  edgeCache = {
    async match(key) {
      const hit = await workerdCache.match(key)
      if (hit === undefined) {
        return
      }
      const body = await hit.text()
      return new Response(body, {
        status: hit.status,
        headers: Object.fromEntries(hit.headers)
      })
    },
    async put(key, response) {
      const body = await response.text()
      await workerdCache.put(
        key,
        new MiniflareResponse(body, {
          status: response.status,
          headers: Object.fromEntries(response.headers)
        })
      )
    },
    delete: (key) => workerdCache.delete(key)
  }
  vi.stubGlobal('caches', { default: edgeCache })
  // The recruitment gate needs a persisted, strongly authenticated session.
  await execute(
    `INSERT INTO passkey (id,userId,publicKey,credentialID,counter,deviceType,backedUp,createdAt)
    VALUES ('pk_careers_owner','usr_owner','fixture-public-key','credential_careers_owner',0,'singleDevice',0,strftime('%s','now'))`
  )
  await execute(
    `INSERT INTO session (id,token,userId,expiresAt,createdAt,updatedAt,strongAuthAt,strongAuthMethod,strongAuthCredentialId)
    VALUES ('ses_usr_owner','tok_usr_owner','usr_owner',strftime('%s','now')+3600,strftime('%s','now'),strftime('%s','now'),strftime('%s','now'),'passkey','pk_careers_owner')`
  )
  const cacheExports = await import('./public-careers-cache')
  const careersExports = await import('./public-careers.effects')
  const recruitmentExports = await import('./recruitment.effects')
  cacheModule = cacheExports
  careers = careersExports.loadPublicCareersHandler
  recruitment = recruitmentExports
}, 120_000)

beforeEach(async () => {
  actor.userId = 'usr_owner'
  ambient.request = undefined
  vi.restoreAllMocks()
  await execute('DELETE FROM recruitment_jobs')
  await execute("UPDATE workspaces SET suspensionStatus='active'")
  for (const slug of [tenantA.slug, tenantB.slug, 'missing-lab']) {
    for (const page of [1, 2, 3]) {
      await edgeCache.delete(keyOf(slug, page))
    }
  }
  const now = '2026-12-01T00:00:00.000Z'
  for (const [id, workspace, title, status] of [
    ['job_a_open', tenantA.id, 'A Engineer', 'published'],
    ['job_a_draft', tenantA.id, 'A Secret Draft', 'draft'],
    ['job_b_open', tenantB.id, 'B Designer', 'published']
  ] as const) {
    await execute(
      `INSERT INTO recruitment_jobs (id,workspace_id,title,location,description,status,created_at,updated_at)
      VALUES (?,?,?,'Cairo',?,?,?,?)`,
      id,
      workspace,
      title,
      description,
      status,
      now,
      now
    )
  }
})

afterAll(async () => {
  vi.unstubAllGlobals()
  await miniflare.dispose()
  await database.dispose()
})

describe('public careers edge cache', () => {
  it('serves a repeat anonymous view from the cache without touching D1', async () => {
    const first = await load(
      anonymous(`/careers/${tenantA.slug}?utm_source=linkedin`),
      tenantA.slug
    )
    expect(titles(first)).toEqual(['A Engineer'])
    const stored = await edgeCache.match(keyOf(tenantA.slug))
    expect(stored?.headers.get('cache-control')).toBe('public, max-age=60')

    // Changed behind the cache's back: only a cache hit can still say "A Engineer".
    await execute("UPDATE recruitment_jobs SET title='A Renamed' WHERE id='job_a_open'")
    const reads = vi.spyOn(DB, 'prepare')
    const second = await load(
      anonymous(`/careers/${tenantA.slug}?utm_source=x&utm_campaign=y`),
      tenantA.slug
    )
    expect(titles(second)).toEqual(['A Engineer'])
    expect(second).toEqual(first)
    expect(reads).not.toHaveBeenCalled()
  })

  it('bypasses the cache entirely for authenticated and non-GET requests', async () => {
    await load(anonymous(`/careers/${tenantA.slug}`), tenantA.slug)
    await execute("UPDATE recruitment_jobs SET title='A Renamed' WHERE id='job_a_open'")

    // Never served the shared entry...
    for (const request of [
      signedIn(`/careers/${tenantA.slug}`),
      anonymous(`/careers/${tenantA.slug}`, { headers: { authorization: 'Bearer t' } }),
      anonymous(`/careers/${tenantA.slug}`, {
        headers: { cookie: 'better-auth.session_data=x' }
      }),
      anonymous(`/careers/${tenantA.slug}`, { method: 'POST' })
    ]) {
      expect(titles(await load(request, tenantA.slug))).toEqual(['A Renamed'])
    }

    // ...and never fills one.
    await edgeCache.delete(keyOf(tenantA.slug))
    await load(signedIn(`/careers/${tenantA.slug}`), tenantA.slug)
    await load(
      anonymous(`/careers/${tenantA.slug}`, { headers: { authorization: 'Bearer t' } }),
      tenantA.slug
    )
    await load(anonymous(`/careers/${tenantA.slug}`, { method: 'POST' }), tenantA.slug)
    expect(await edgeCache.match(keyOf(tenantA.slug))).toBeUndefined()
  })

  it('never caches unknown tenants, suspended tenants, drafts or clamped pages', async () => {
    const unknown = await load(anonymous('/careers/missing-lab'), 'missing-lab')
    expect(unknown.jobs).toEqual([])
    expect(await edgeCache.match(keyOf('missing-lab'))).toBeUndefined()

    await execute(
      "UPDATE workspaces SET suspensionStatus='suspended' WHERE id=?",
      tenantB.id
    )
    expect(await jobsOf(anonymous(`/careers/${tenantB.slug}`), tenantB.slug)).toEqual(
      []
    )
    expect(await edgeCache.match(keyOf(tenantB.slug))).toBeUndefined()

    const clamped = await load(
      anonymous(`/careers/${tenantA.slug}?page=3`),
      tenantA.slug,
      3
    )
    expect(clamped.page).toBe(1)
    expect(await edgeCache.match(keyOf(tenantA.slug, 3))).toBeUndefined()

    const listed = await load(anonymous(`/careers/${tenantA.slug}`), tenantA.slug)
    expect(titles(listed)).not.toContain('A Secret Draft')
    const body = await cachedBody(keyOf(tenantA.slug))
    expect(body).not.toContain('A Secret Draft')
  })

  it('purges the tenant entry when a job is edited, unpublished, or settings change', async () => {
    const hr = signedIn(`/workspaces/${tenantA.slug}/recruitment`)
    await load(anonymous(`/careers/${tenantA.slug}`), tenantA.slug)

    ambient.request = hr
    await recruitment.editRecruitmentJobHandler({
      workspaceSlug: tenantA.slug,
      jobId: 'job_a_open',
      title: 'A Staff Engineer',
      department: '',
      location: 'Cairo',
      description,
      employmentType: 'full_time'
    })
    expect(await edgeCache.match(keyOf(tenantA.slug))).toBeUndefined()
    expect(
      titles(await load(anonymous(`/careers/${tenantA.slug}`), tenantA.slug))
    ).toEqual(['A Staff Engineer'])

    ambient.request = hr
    await recruitment.updateRecruitmentJobStatusHandler({
      workspaceSlug: tenantA.slug,
      jobId: 'job_a_open',
      status: 'closed'
    })
    expect(await jobsOf(anonymous(`/careers/${tenantA.slug}`), tenantA.slug)).toEqual(
      []
    )

    ambient.request = hr
    await recruitment.saveRecruitmentApplicationSettingsHandler({
      workspaceSlug: tenantA.slug,
      privacyPolicyUrl: 'https://example.com/privacy',
      acceptApplications: false
    })
    expect(await edgeCache.match(keyOf(tenantA.slug))).toBeUndefined()
  })

  it('keeps tenants apart: distinct keys, own jobs only, and purges stay in their tenant', async () => {
    const a = await load(anonymous(`/careers/${tenantA.slug}`), tenantA.slug)
    const b = await load(anonymous(`/careers/${tenantB.slug}`), tenantB.slug)
    expect(titles(a)).toEqual(['A Engineer'])
    expect(titles(b)).toEqual(['B Designer'])
    expect(keyOf(tenantA.slug)).not.toBe(keyOf(tenantB.slug))

    // Served from cache, each slug still answers with its own tenant.
    const reads = vi.spyOn(DB, 'prepare')
    expect(
      titles(await load(anonymous(`/careers/${tenantB.slug}`), tenantB.slug))
    ).toEqual(['B Designer'])
    expect(
      titles(await load(anonymous(`/careers/${tenantA.slug}`), tenantA.slug))
    ).toEqual(['A Engineer'])
    expect(reads).not.toHaveBeenCalled()

    // A slug cannot spell another tenant's key.
    for (const crafted of [
      `${tenantA.slug}/../${tenantB.slug}`,
      `${tenantB.slug}?page=1`,
      `../v1/${tenantB.slug}`
    ]) {
      expect(keyOf(crafted)).not.toBe(keyOf(tenantB.slug))
      expect(await jobsOf(anonymous('/careers/x'), crafted)).toEqual([])
    }

    ambient.request = signedIn(`/workspaces/${tenantA.slug}/recruitment`)
    await recruitment.editRecruitmentJobHandler({
      workspaceSlug: tenantA.slug,
      jobId: 'job_a_open',
      title: 'A Edited',
      department: '',
      location: 'Cairo',
      description,
      employmentType: 'full_time'
    })
    expect(await edgeCache.match(keyOf(tenantA.slug))).toBeUndefined()
    expect(await edgeCache.match(keyOf(tenantB.slug))).toBeDefined()
  })
})
