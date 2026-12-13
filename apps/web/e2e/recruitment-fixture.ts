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
