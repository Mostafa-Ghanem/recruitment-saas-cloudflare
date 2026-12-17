import assert from 'node:assert/strict'
import { expect, test } from '@playwright/test'
import {
  openLocalD1,
  recruitmentRoute as route,
  registerOwner,
  removeSyntheticCompanies,
  seedInTransaction,
  type Transaction,
  waitForHydration
} from './recruitment-fixture'

test('recruitment isolates owners and rejects a stale interviewer submission', async ({
  page,
  browser,
  baseURL
}, testInfo) => {
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  const origin = baseURL
  const db = openLocalD1()
  const other = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 }
  })
  const mobile = await other.newPage()
  const a = `hf-${crypto.randomUUID()}`
  const b = `hf-${crypto.randomUUID()}`
  async function register(client: typeof page, slug: string) {
    const id = await registerOwner(db, client, slug, testInfo, origin)
    await db
      .prepare(
        "INSERT INTO recruitment_jobs(id,workspace_id,title,created_at,updated_at) VALUES(?,?,?,'2026-01-01','2026-01-01')"
      )
      .run(slug, slug, `Vacancy ${slug}`)
    return id
  }
  function applicant(tx: Transaction, id: string, stage: string) {
    tx.prepare(
      "INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,created_at) VALUES(?,?,?,?,'2026-01-01')"
    ).run(id, a, `Applicant ${id}`, `${id}@example.org`)
    tx.prepare(
      "INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,?,'2026-01-01','2026-01-01')"
    ).run(id, a, a, id, stage)
  }
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
  try {
    await register(page, a)
    const reviewer = await register(mobile, b)
    await seedInTransaction(db, (tx) => {
      applicant(tx, a, 'interview')
      applicant(tx, b, 'new')
    })
    await page.goto(`${route(a)}?tab=jobs`)
    await expect(page.getByText(`Vacancy ${a}`, { exact: true }).first()).toBeVisible()
    // The tab is server markup until React hydrates; a click before that is lost.
    await waitForHydration(page)
    await page.getByRole('tab', { name: 'Candidates' }).click()
    await expect(page.getByText(`Applicant ${a}`, { exact: true })).toBeVisible()
    await expect(page.getByText(`Applicant ${b}`, { exact: true })).toBeVisible()
    await mobile.goto(`${route(b)}?tab=jobs`)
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
    await db
      .prepare(
        "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'member')"
      )
      .run(a + b, a, reviewer)
    await db
      .prepare("INSERT INTO recruitment_access VALUES(?,?,'interviewer',?)")
      .run(a + b, a, a)
    await mobile.reload()
    await expect(mobile.getByText(`Applicant ${a}`, { exact: true })).toBeVisible()
    await expect(mobile.getByText(`Applicant ${b}`)).toHaveCount(0)
    await expect(mobile.getByText(`${a}@example.org`)).toHaveCount(0)
    await mobile.locator('select[name=score]').selectOption('4')
    await mobile.getByLabel('Feedback').fill('Synthetic feedback')
    await db.prepare('DELETE FROM recruitment_access WHERE member_id=?').run(a + b)
    await mobile.getByRole('button', { name: 'Submit feedback' }).click()
    await expect(mobile.getByText('Save failed')).toBeVisible()
    expect(
      await db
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
    await removeSyntheticCompanies(db, [a, b])
  }
})
