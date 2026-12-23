import assert from 'node:assert/strict'
import { expect, test, type Page, type Route } from '@playwright/test'
import {
  bookSeededInterviews,
  openLocalD1,
  recruitmentRoute,
  registerOwner,
  removeSyntheticCompanies,
  seedInTransaction,
  type Transaction
} from './recruitment-fixture'

// Reproduce: pnpm -C apps/web exec playwright test e2e/recruitment-today.spec.ts --project=chromium --no-deps --workers=1
function isTodayRequest(route: Route) {
  const url = decodeURIComponent(route.request().url())
  return (
    url.includes('/_serverFn/') && url.includes('timeZone') && !url.includes('page')
  )
}

function metric(page: Page, name: 'interviews' | 'evaluations' | 'approvals') {
  return page.locator(`[data-metric=${name}]`)
}

test('today metrics follow role, time zone and open matching lists across pages', async ({
  browser,
  baseURL
}, testInfo) => {
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  const db = openLocalD1()
  const ownerContext = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 }
  })
  const memberContext = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 }
  })
  const page = await ownerContext.newPage()
  const mobile = await memberContext.newPage()
  const a = `hf-${crypto.randomUUID()}`
  const b = `hf-${crypto.randomUUID()}`
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
  try {
    await registerOwner(db, page, a, testInfo, baseURL)
    const member = await registerOwner(db, mobile, b, testInfo, baseURL)
    await db
      .prepare("UPDATE user SET locale='en', timeZone='Africa/Cairo' WHERE email=?")
      .run(`${a}@example.com`)
    await db
      .prepare("UPDATE user SET locale='ar', timeZone='Asia/Riyadh' WHERE email=?")
      .run(`${b}@example.com`)
    await ownerContext.clearCookies({ name: 'starter_locale' })
    await memberContext.clearCookies({ name: 'starter_locale' })
    await db
      .prepare(
        "INSERT INTO recruitment_jobs(id,workspace_id,title,created_at,updated_at) VALUES(?,?,'Synthetic role','2026-01-01','2026-01-01')"
      )
      .run(a, a)
    const now = Date.now()
    function iso(offset: number) {
      return new Date(now + offset).toISOString()
    }
    let serial = 0
    function application(tx: Transaction, stage: string) {
      serial += 1
      const id = `${a}-${serial}`
      tx.prepare(
        "INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,created_at) VALUES(?,?,?,?,'2026-01-01')"
      ).run(id, a, `Applicant ${serial}`, `${id}@example.org`)
      tx.prepare(
        'INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,?,?,?)'
      ).run(id, a, a, id, stage, iso(serial), iso(serial))
      return id
    }
    function activity(tx: Transaction, id: string, kind: string, at: string) {
      tx.prepare(
        `INSERT INTO recruitment_hiring_activities
        (id,workspace_id,application_id,actor_user_id,kind,details,scheduled_at,score,created_at)
        VALUES(?,?,?,'owner',?,'Synthetic',?,?,?)`
      ).run(
        crypto.randomUUID(),
        a,
        id,
        kind,
        kind === 'interview' ? at : null,
        kind === 'feedback' ? 4 : null,
        kind === 'feedback' ? at : iso(0)
      )
    }
    await seedInTransaction(db, (tx) => {
      // 41 interviews a minute ago, already evaluated: one more than a page.
      for (let i = 0; i < 41; i += 1) {
        const id = application(tx, 'interview')
        activity(tx, id, 'interview', iso(-60_000))
        activity(tx, id, 'feedback', iso(0))
      }
      // Two interviews yesterday without evaluation, one hire awaiting HR.
      for (let i = 0; i < 2; i += 1) {
        activity(tx, application(tx, 'interview'), 'interview', iso(-30 * 3_600_000))
      }
      activity(tx, application(tx, 'hired'), 'handoff', '')
      bookSeededInterviews(tx)
    })

    // Loading then a failed request: an alert with Retry, no stale numbers.
    // The request is held until the loading state has been observed.
    let sawLoading = false
    await page.route('**/_serverFn/**', async (route) => {
      if (!isTodayRequest(route)) {
        return route.fallback()
      }
      await expect(
        page.locator('section[aria-labelledby=ats-today-title]')
      ).toHaveAttribute('aria-busy', 'true')
      sawLoading = true
      return route.fulfill({ status: 500, body: 'synthetic failure' })
    })
    await page.goto(recruitmentRoute(a))
    await expect(page.getByRole('alert')).toContainText("Could not load today's work.")
    expect(sawLoading).toBe(true)
    await page.unroute('**/_serverFn/**')
    await page.getByRole('button', { name: 'Retry' }).click()

    // Owner: three metrics and the Cairo day.
    await expect(metric(page, 'interviews')).toContainText('41')
    await expect(metric(page, 'evaluations')).toContainText('2')
    await expect(metric(page, 'approvals')).toContainText('1')
    await expect(page.getByText('Africa/Cairo')).toBeVisible()

    // Each metric opens a list whose rows across pages equal the number.
    const rows = page.locator('#ats-list article')
    await metric(page, 'interviews').click()
    await expect(
      page.getByRole('button', { name: "Today's interviews", exact: true })
    ).toHaveAttribute('aria-pressed', 'true')
    await expect(rows).toHaveCount(40)
    await page.getByRole('button', { name: 'Next', exact: true }).click()
    await expect(rows).toHaveCount(1)
    await metric(page, 'evaluations').click()
    await expect(rows).toHaveCount(2)
    await metric(page, 'approvals').click()
    await expect(
      page.getByRole('button', { name: 'Approve and create employee' })
    ).toHaveCount(1)
    await page.screenshot({ path: testInfo.outputPath('today-en.png') })
    // The panel is already open on New employees: the metric still returns
    // to the pending approvals it counts.
    const pendingTab = page.getByRole('button', {
      name: 'Pending approval',
      exact: true
    })
    await page.getByRole('button', { name: 'New employees', exact: true }).click()
    await expect(pendingTab).toHaveAttribute('aria-pressed', 'false')
    await expect(
      page.getByRole('button', { name: 'Approve and create employee' })
    ).toHaveCount(0)
    await metric(page, 'approvals').click()
    await expect(pendingTab).toHaveAttribute('aria-pressed', 'true')
    await expect(
      page.getByRole('button', { name: 'Approve and create employee' })
    ).toHaveCount(1)

    // Recruiter on a phone in Arabic: no HR approval metric.
    await db
      .prepare(
        "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'member')"
      )
      .run(`${a}-member`, a, member)
    await db
      .prepare("INSERT INTO recruitment_access VALUES(?,?,'recruiter',NULL)")
      .run(`${a}-member`, a)
    await mobile.goto(recruitmentRoute(a))
    await expect(
      mobile.locator('section[aria-labelledby=ats-today-title]')
    ).toHaveAttribute('dir', 'rtl')
    await expect(mobile.getByRole('heading', { name: 'اليوم' })).toBeVisible()
    await expect(metric(mobile, 'interviews')).toContainText('41')
    await expect(metric(mobile, 'evaluations')).toContainText('2')
    await expect(metric(mobile, 'approvals')).toHaveCount(0)
    await expect(mobile.getByText('Asia/Riyadh')).toBeVisible()

    // Interviewer: only their job at interview stage, and their own reviews owed.
    await db
      .prepare(
        "UPDATE recruitment_access SET permission='interviewer', job_id=? WHERE member_id=?"
      )
      .run(a, `${a}-member`)
    await mobile.reload()
    await expect(metric(mobile, 'interviews')).toContainText('41')
    await expect(metric(mobile, 'evaluations')).toContainText('43')
    await expect(metric(mobile, 'approvals')).toHaveCount(0)
    await metric(mobile, 'evaluations').click()
    await expect(mobile.getByText('بانتظار تقييمك')).toBeVisible()
    await expect(mobile.locator('form:has(select[name=score])')).toHaveCount(20)
    await mobile.screenshot({ path: testInfo.outputPath('today-ar-interviewer.png') })

    // A company with nothing scheduled shows zeros and an empty message.
    await mobile.goto(recruitmentRoute(b))
    await expect(mobile.getByText('لا مقابلات ولا مهام معلقة اليوم.')).toBeVisible()
    await expect(metric(mobile, 'interviews')).toContainText('0')
  } finally {
    await ownerContext.close()
    await memberContext.close()
    await removeSyntheticCompanies(db, [a, b])
  }
})
