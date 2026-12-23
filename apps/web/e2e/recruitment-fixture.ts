/* oxlint-disable effect/noNodeBuiltinImport -- The fixture seeds interviews with the committed migration's own statements. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { expect, type Page, type TestInfo } from '@playwright/test'
import { Schema } from 'effect'
import {
  BridgeResponse,
  BridgeRow,
  type BridgeStatement,
  type BridgeValue
} from '../scripts/e2e-d1-bridge'
import {
  addVirtualAuthenticator,
  confirmPasswordForEnrollment,
  demoPassword,
  verifyWithPasskey
} from './authentication'
import { isolatedClientIp } from './test-isolation'

export function recruitmentRoute(slug: string) {
  return `/workspaces/${slug}/recruitment`
}

export type Row = Record<string, BridgeValue>

const decodeResponse = Schema.decodeUnknownSync(BridgeResponse)
const decodeRow = Schema.decodeUnknownSync(Schema.UndefinedOr(BridgeRow))
const decodeRows = Schema.decodeUnknownSync(Schema.Array(BridgeRow))

async function bridge(statements: Array<BridgeStatement>, read?: 'first' | 'all') {
  const port = process.env.E2E_D1_BRIDGE_PORT
  const token = process.env.E2E_D1_BRIDGE_TOKEN
  assert(port && token, 'run through playwright.config.ts, which starts the D1 bridge')
  const response = await fetch(`http://127.0.0.1:${port}/`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-e2e-d1-token': token },
    body: JSON.stringify(read ? { statements, read } : { statements })
  })
  const body = decodeResponse(await response.json())
  assert(response.ok, `D1 bridge: ${body.error ?? response.status}`)
  return body.rows ?? null
}

/**
 * The local D1 database of the compiled E2E preview, reached through the
 * preview's own D1 binding (scripts/e2e-d1-bridge.ts). Tests never open the
 * SQLite file: a second connection writing beside workerd's made its
 * requests fail with SQLITE_BUSY whenever two Playwright workers overlapped.
 */
export function openLocalD1() {
  return {
    prepare(sql: string) {
      return {
        async run(...params: Array<BridgeValue>) {
          await bridge([{ sql, params }])
        },
        async get(...params: Array<BridgeValue>): Promise<Row | undefined> {
          const row = await bridge([{ sql, params }], 'first')
          return decodeRow(row ?? undefined)
        },
        async all(...params: Array<BridgeValue>): Promise<ReadonlyArray<Row>> {
          return decodeRows(await bridge([{ sql, params }], 'all'))
        }
      }
    }
  }
}

export type TestDatabase = ReturnType<typeof openLocalD1>

/** Records statements for one transaction; `run` only queues them. */
export type Transaction = {
  prepare(sql: string): { run(...params: Array<BridgeValue>): void }
}

/**
 * Signs up a synthetic owner, gives them a fresh workspace and completes the
 * passkey step-up the workspace guard requires. Returns the user id.
 */
export async function registerOwner(
  db: TestDatabase,
  client: Page,
  slug: string,
  testInfo: TestInfo,
  origin: string
) {
  const email = `${slug}@example.com`
  const headers = {
    origin,
    'cf-connecting-ip': isolatedClientIp(testInfo.testId + slug),
    // Only read by a run that configures Turnstile (recruitment-privacy.spec.ts).
    'x-turnstile-token': 'ok-fixture'
  }
  const signup = await client.request.post('/api/auth/sign-up/email', {
    headers,
    data: { name: 'Synthetic reviewer', email, password: demoPassword }
  })
  await expect(signup).toBeOK()
  const user = await db.prepare('SELECT id FROM user WHERE email=?').get(email)
  const userId = String(user?.id ?? '')
  assert(userId)
  await db
    .prepare('INSERT INTO workspaces(id,name,slug) VALUES(?,?,?)')
    .run(slug, slug, slug)
  await db
    .prepare(
      "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'owner')"
    )
    .run(slug, slug, userId)
  await confirmPasswordForEnrollment(client)
  await client.getByRole('link', { name: 'Open account security', exact: true }).click()
  await client.waitForURL('**/account')
  await client
    .locator('header [data-slot="select-trigger"]:enabled')
    .waitFor({ state: 'attached' })
  await expect(client.getByText(/No passkeys yet/)).toBeVisible()
  await addVirtualAuthenticator(client.context())
  await client.getByLabel('Name a new passkey').fill('Recruitment fixture')
  await client.getByRole('button', { name: 'Add passkey', exact: true }).click()
  await expect(
    client
      .getByRole('region', { name: 'Passkeys' })
      .getByRole('button', { name: /^Remove .*passkey$/i })
  ).toBeVisible({ timeout: 15_000 })
  await verifyWithPasskey(client, '/account')
  return userId
}

/**
 * Writes synthetic rows as one D1 batch, which D1 runs as one transaction on
 * the preview's single connection: a seed lands whole or not at all.
 */
export async function seedInTransaction(
  _db: TestDatabase,
  seed: (tx: Transaction) => void
) {
  const statements: Array<BridgeStatement> = []
  seed({
    prepare(sql) {
      return {
        run(...params) {
          statements.push({ sql, params })
        }
      }
    }
  })
  if (statements.length > 0) {
    await bridge(statements)
  }
}

const interviewMigration = readFileSync(
  new URL(
    '../../../packages/db/migrations/20261222500000_recruitment_interviews/migration.sql',
    import.meta.url
  ),
  'utf8'
)

/**
 * Gives every seeded interview entry its interview (30 minutes, one candidate),
 * with the statements that converted the entries of existing companies.
 */
export function bookSeededInterviews(tx: Transaction) {
  for (const statement of interviewMigration.split('--> statement-breakpoint')) {
    if (statement.includes('interview_id IS NULL;')) {
      tx.prepare(statement).run()
    }
  }
}

/** Removes only the given synthetic companies and their owners. */
export async function removeSyntheticCompanies(db: TestDatabase, slugs: Array<string>) {
  await seedInTransaction(db, (tx) => {
    for (const slug of slugs) {
      tx.prepare('DELETE FROM workspaces WHERE id=?').run(slug)
      tx.prepare(
        'DELETE FROM audit_events WHERE actor_user_id IN (SELECT id FROM user WHERE email=?)'
      ).run(`${slug}@example.com`)
      tx.prepare('DELETE FROM user WHERE email=?').run(`${slug}@example.com`)
    }
  })
}

/**
 * Waits for hydration: the header's language select is disabled until React
 * attaches. Server-rendered controls look ready before that, and a choice
 * made then never reaches its change handler.
 */
export async function waitForHydration(page: Page) {
  await page
    .locator('header [data-slot="select-trigger"]:enabled')
    .waitFor({ state: 'attached' })
}

/** Waits until the page is quiet and its web fonts are ready. */
export async function settle(page: Page) {
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => document.fonts.ready)
}

/** How far the page scrolls sideways; zero at every supported width. */
export function horizontalOverflow(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  )
}

/** The realistic review dataset: two jobs, twelve applications, one pending hire. */
export const reviewJobs = {
  design: 'Product designer',
  support: 'مسؤول دعم (CRM)'
} as const

const reviewPeople: Array<[string, string, keyof typeof reviewJobs]> = [
  ['Noor Hassan', 'interview', 'design'],
  ['Omar Khalil', 'interview', 'design'],
  ['Layla Mansour', 'screening', 'design'],
  ['يوسف عادل', 'new', 'support'],
  ['Mariam Fawzy', 'new', 'support'],
  ['Karim Saeed', 'new', 'design'],
  ['Hana Tarek', 'shortlisted', 'support'],
  ['Ali Nabil', 'offer', 'design'],
  ['Salma Ibrahim', 'hired', 'support'],
  ['Tamer Fathy', 'rejected', 'support'],
  ['دينا سمير', 'screening', 'support'],
  ['Rami Aziz', 'withdrawn', 'design']
]

/**
 * Seeds the review dataset into the synthetic company `slug`, owned by
 * `ownerId`: both jobs published with details, Noor Hassan interviewed and
 * evaluated with another interview today, Omar waiting for an evaluation and
 * Salma hired and referred to HR. Used by the review captures and the
 * performance measurements so both look at the same screens.
 */
export async function seedReviewCompany(
  db: TestDatabase,
  slug: string,
  ownerId: string
) {
  const now = Date.now()
  function iso(offset: number) {
    return new Date(now + offset).toISOString()
  }
  function activity(
    tx: Transaction,
    index: number,
    kind: string,
    details: string,
    scheduled: string | null,
    score: number | null,
    created: string
  ) {
    tx.prepare(
      `INSERT INTO recruitment_hiring_activities
      (id,workspace_id,application_id,actor_user_id,kind,details,scheduled_at,score,created_at)
      VALUES(?,?,?,?,?,?,?,?,?)`
    ).run(
      crypto.randomUUID(),
      slug,
      `${slug}-${index}`,
      ownerId,
      kind,
      details,
      scheduled,
      score,
      created
    )
  }
  await seedInTransaction(db, (tx) => {
    tx.prepare('UPDATE workspaces SET name=? WHERE id=?').run(
      'شركة الندى للتجارة',
      slug
    )
    const job = tx.prepare(
      `INSERT INTO recruitment_jobs(id,workspace_id,title,department,location,description,status,created_at,updated_at)
      VALUES(?,?,?,?,?,?,'published','2026-01-01','2026-01-01')`
    )
    job.run(
      `${slug}-design`,
      slug,
      reviewJobs.design,
      'Product',
      'Cairo · Hybrid',
      'Design end-to-end flows for an Arabic-first hiring product. Portfolio required.'
    )
    job.run(
      `${slug}-support`,
      slug,
      reviewJobs.support,
      'خدمة العملاء',
      'الرياض',
      'إدارة طلبات العملاء في نظام CRM (Salesforce) والرد خلال يوم عمل.'
    )
    reviewPeople.forEach(([name, stage, key], index) => {
      const id = `${slug}-${index}`
      tx.prepare(
        'INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,phone,created_at) VALUES(?,?,?,?,?,?)'
      ).run(
        id,
        slug,
        name,
        `${name.split(' ')[0]?.toLowerCase()}@example.org`,
        `+2010000000${String(index).padStart(2, '0')}`,
        iso(-86_400_000 * (index + 2))
      )
      tx.prepare(
        'INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,?,?,?)'
      ).run(
        id,
        slug,
        `${slug}-${key}`,
        id,
        stage,
        iso(-86_400_000 * (index + 2)),
        iso(-60_000 * index)
      )
    })
    // Noor: interviewed yesterday, evaluated, with a note; another today.
    activity(
      tx,
      0,
      'interview',
      'Portfolio review',
      iso(-26 * 3_600_000),
      null,
      iso(-3 * 86_400_000)
    )
    activity(
      tx,
      0,
      'feedback',
      'Clear process, strong research.',
      null,
      5,
      iso(-20 * 3_600_000)
    )
    activity(
      tx,
      0,
      'note',
      'Prefers a hybrid schedule.',
      null,
      null,
      iso(-19 * 3_600_000)
    )
    activity(
      tx,
      0,
      'interview',
      'Panel interview',
      iso(2 * 3_600_000),
      null,
      iso(-3_600_000)
    )
    // Omar: interviewed yesterday, still waiting for an evaluation.
    activity(
      tx,
      1,
      'interview',
      'First interview',
      iso(-25 * 3_600_000),
      null,
      iso(-2 * 86_400_000)
    )
    // Salma: hired and referred to HR for approval.
    activity(tx, 8, 'handoff', '', null, null, iso(-3_600_000))
    bookSeededInterviews(tx)
  })
}
