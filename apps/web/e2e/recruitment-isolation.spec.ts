/* oxlint-disable effect/noNodeBuiltinImport -- Playwright owns synthetic rows in the local D1 fixture. */
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, test, type Page } from '@playwright/test'
import { localD1Directory } from '../src/lib/local-d1-state'
import {
  demoPassword,
  confirmPasswordForEnrollment,
  addVirtualAuthenticator,
  verifyWithPasskey
} from './authentication'
import { isolatedClientIp } from './test-isolation'

function route(slug: string) {
  return `/workspaces/${slug}/recruitment`
}
test('recruitment isolates owners and rejects a stale interviewer submission', async ({
  page,
  browser,
  baseURL
}, testInfo) => {
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  const origin = baseURL
  const filename = readdirSync(localD1Directory).find(
    (name) => name.endsWith('.sqlite') && name !== 'metadata.sqlite'
  )
  assert(filename)
  const db = new DatabaseSync(join(localD1Directory, filename))
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000')
  const other = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 }
  })
  const mobile = await other.newPage()
  const a = `hf-${crypto.randomUUID()}`
  const b = `hf-${crypto.randomUUID()}`
  async function register(client: Page, slug: string) {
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
    assert(user?.id)
    db.prepare('INSERT INTO workspaces(id,name,slug) VALUES(?,?,?)').run(
      slug,
      slug,
      slug
    )
    db.prepare(
      "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'owner')"
    ).run(slug, slug, user.id)
    db.prepare(
      "INSERT INTO recruitment_jobs(id,workspace_id,title,created_at,updated_at) VALUES(?,?,?,'2026-01-01','2026-01-01')"
    ).run(slug, slug, `Vacancy ${slug}`)
    await confirmPasswordForEnrollment(client)
    await client
      .getByRole('link', { name: 'Open account security', exact: true })
      .click()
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
    return user.id
  }
  function applicant(id: string, stage: string) {
    db.prepare(
      "INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,created_at) VALUES(?,?,?,?,'2026-01-01')"
    ).run(id, a, `Applicant ${id}`, `${id}@example.org`)
    db.prepare(
      "INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,?,'2026-01-01','2026-01-01')"
    ).run(id, a, a, id, stage)
  }
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
  try {
    await register(page, a)
    const reviewer = await register(mobile, b)
    applicant(a, 'interview')
    applicant(b, 'new')
    await page.goto(route(a))
    await expect(page.getByText(`Vacancy ${a}`, { exact: true }).first()).toBeVisible()
    await page.getByRole('tab', { name: 'Candidates' }).click()
    await expect(page.getByText(`Applicant ${a}`, { exact: true })).toBeVisible()
    await expect(page.getByText(`Applicant ${b}`, { exact: true })).toBeVisible()
    await mobile.goto(route(b))
    await expect(
      mobile.getByText(`Vacancy ${b}`, { exact: true }).first()
    ).toBeVisible()
    const denied = await mobile.goto(route(a))
    assert(denied)
    expect(await denied.text()).not.toContain(`Vacancy ${a}`)
    expect(await denied.text()).not.toContain(`Applicant ${a}`)
    expect(denied.status()).toBe(404)
    await expect(mobile.getByText(`Vacancy ${a}`)).toHaveCount(0)
    await expect(mobile.getByText(`Applicant ${a}`)).toHaveCount(0)
    db.prepare(
      "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'member')"
    ).run(a + b, a, reviewer)
    db.prepare("INSERT INTO recruitment_access VALUES(?,?,'interviewer',?)").run(
      a + b,
      a,
      a
    )
    await mobile.reload()
    await expect(mobile.getByText(`Applicant ${a}`, { exact: true })).toBeVisible()
    await expect(mobile.getByText(`Applicant ${b}`)).toHaveCount(0)
    await expect(mobile.getByText(`${a}@example.org`)).toHaveCount(0)
    await mobile.locator('select[name=score]').selectOption('4')
    await mobile.getByLabel('Feedback').fill('Synthetic feedback')
    db.prepare('DELETE FROM recruitment_access WHERE member_id=?').run(a + b)
    await mobile.getByRole('button', { name: 'Submit feedback' }).click()
    await expect(mobile.getByText('Save failed')).toBeVisible()
    expect(
      db
        .prepare('SELECT id FROM recruitment_hiring_activities WHERE workspace_id=?')
        .all(a)
    ).toHaveLength(0)
    await mobile.reload()
    await expect(
      mobile.getByText('Ask an administrator for a recruitment assignment.')
    ).toBeVisible()
    await expect(mobile.getByText(`Applicant ${a}`)).toHaveCount(0)
    await expect(mobile.getByRole('button', { name: 'Submit feedback' })).toHaveCount(0)
  } finally {
    await other.close()
    db.prepare('DELETE FROM workspaces WHERE id IN (?,?)').run(a, b)
    db.prepare(
      'DELETE FROM audit_events WHERE actor_user_id IN (SELECT id FROM user WHERE email IN (?,?))'
    ).run(`${a}@example.com`, `${b}@example.com`)
    db.prepare('DELETE FROM user WHERE email IN (?,?)').run(
      `${a}@example.com`,
      `${b}@example.com`
    )
    db.close()
  }
})
