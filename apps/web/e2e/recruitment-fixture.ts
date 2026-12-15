/* oxlint-disable effect/noNodeBuiltinImport -- Playwright owns synthetic rows in the local D1 fixture. */
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, type Page, type TestInfo } from '@playwright/test'
import { localD1Directory } from '../src/lib/local-d1-state'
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

/** Opens the local D1 SQLite file shared with the compiled E2E Worker. */
export function openLocalD1() {
  const filename = readdirSync(localD1Directory).find(
    (name) => name.endsWith('.sqlite') && name !== 'metadata.sqlite'
  )
  assert(filename)
  const db = new DatabaseSync(join(localD1Directory, filename))
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000')
  return db
}

/**
 * Signs up a synthetic owner, gives them a fresh workspace and completes the
 * passkey step-up the workspace guard requires. Returns the user id.
 */
export async function registerOwner(
  db: DatabaseSync,
  client: Page,
  slug: string,
  testInfo: TestInfo,
  origin: string
) {
  const email = `${slug}@example.com`
  const headers = {
    origin,
    'cf-connecting-ip': isolatedClientIp(testInfo.testId + slug)
  }
  const signup = await client.request.post('/api/auth/sign-up/email', {
    headers,
    data: { name: 'Synthetic reviewer', email, password: demoPassword }
  })
  await expect(signup).toBeOK()
  const user = db.prepare('SELECT id FROM user WHERE email=?').get(email)
  const userId = String(user?.id ?? '')
  assert(userId)
  db.prepare('INSERT INTO workspaces(id,name,slug) VALUES(?,?,?)').run(slug, slug, slug)
  db.prepare(
    "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'owner')"
  ).run(slug, slug, userId)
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

/** Removes only the given synthetic companies and their owners. */
/**
 * Writes synthetic rows as one short transaction. The compiled Worker reads
 * this file without a busy timeout, so dozens of separate commits from a test
 * process made its queries fail with SQLITE_BUSY while other workers ran.
 */
export function seedInTransaction(db: DatabaseSync, seed: () => void) {
  db.exec('BEGIN IMMEDIATE')
  // oxlint-disable-next-line effect/noTryCatch -- A failed seed must release the write lock before the test reports it.
  try {
    seed()
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    // oxlint-disable-next-line effect/noThrowStatement -- Playwright reports the original seeding failure.
    throw error
  }
}

export function removeSyntheticCompanies(db: DatabaseSync, slugs: Array<string>) {
  seedInTransaction(db, () => {
    for (const slug of slugs) {
      db.prepare('DELETE FROM workspaces WHERE id=?').run(slug)
      db.prepare(
        'DELETE FROM audit_events WHERE actor_user_id IN (SELECT id FROM user WHERE email=?)'
      ).run(`${slug}@example.com`)
      db.prepare('DELETE FROM user WHERE email=?').run(`${slug}@example.com`)
    }
  })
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
export function seedReviewCompany(db: DatabaseSync, slug: string, ownerId: string) {
  const now = Date.now()
  function iso(offset: number) {
    return new Date(now + offset).toISOString()
  }
  function activity(
    index: number,
    kind: string,
    details: string,
    scheduled: string | null,
    score: number | null,
    created: string
  ) {
    db.prepare(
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
  seedInTransaction(db, () => {
    db.prepare('UPDATE workspaces SET name=? WHERE id=?').run(
      'شركة الندى للتجارة',
      slug
    )
    const job = db.prepare(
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
      db.prepare(
        'INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,phone,created_at) VALUES(?,?,?,?,?,?)'
      ).run(
        id,
        slug,
        name,
        `${name.split(' ')[0]?.toLowerCase()}@example.org`,
        `+2010000000${String(index).padStart(2, '0')}`,
        iso(-86_400_000 * (index + 2))
      )
      db.prepare(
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
      0,
      'interview',
      'Portfolio review',
      iso(-26 * 3_600_000),
      null,
      iso(-3 * 86_400_000)
    )
    activity(
      0,
      'feedback',
      'Clear process, strong research.',
      null,
      5,
      iso(-20 * 3_600_000)
    )
    activity(0, 'note', 'Prefers a hybrid schedule.', null, null, iso(-19 * 3_600_000))
    activity(
      0,
      'interview',
      'Panel interview',
      iso(2 * 3_600_000),
      null,
      iso(-3_600_000)
    )
    // Omar: interviewed yesterday, still waiting for an evaluation.
    activity(
      1,
      'interview',
      'First interview',
      iso(-25 * 3_600_000),
      null,
      iso(-2 * 86_400_000)
    )
    // Salma: hired and referred to HR for approval.
    activity(8, 'handoff', '', null, null, iso(-3_600_000))
  })
}
