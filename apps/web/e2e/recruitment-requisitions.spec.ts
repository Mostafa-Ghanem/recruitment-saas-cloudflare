import assert from 'node:assert/strict'
import { expect, test, type Page } from '@playwright/test'
import {
  horizontalOverflow,
  openLocalD1,
  recruitmentRoute,
  registerOwner,
  removeSyntheticCompanies,
  seedInTransaction,
  waitForHydration
} from './recruitment-fixture'

// Reproduce: pnpm -C apps/web exec playwright test e2e/recruitment-requisitions.spec.ts --project=chromium --no-deps --workers=1
const DESCRIPTION =
  'Handles inbound sales calls, keeps the pipeline current and closes agreed deals with customers.'

async function openRequests(page: Page, workspace: string, name: string) {
  await page.goto(`${recruitmentRoute(workspace)}?tab=jobs`)
  await waitForHydration(page)
  await page.getByRole('tab', { name, exact: true }).click()
}

test('a hiring request is returned, approved and becomes one job with a tagged link and a template', async ({
  browser,
  baseURL
}, testInfo) => {
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  const db = openLocalD1()
  const ownerContext = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 },
    permissions: ['clipboard-read', 'clipboard-write']
  })
  const recruiterContext = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 800 }
  })
  const page = await ownerContext.newPage()
  const phone = await recruiterContext.newPage()
  const a = `hf-${crypto.randomUUID()}`
  const b = `hf-${crypto.randomUUID()}`
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
  try {
    await registerOwner(db, page, a, testInfo, baseURL)
    const recruiter = await registerOwner(db, phone, b, testInfo, baseURL)
    await db
      .prepare("UPDATE user SET locale='en' WHERE email=?")
      .run(`${a}@example.com`)
    await db
      .prepare("UPDATE user SET locale='ar' WHERE email=?")
      .run(`${b}@example.com`)
    await ownerContext.clearCookies({ name: 'starter_locale' })
    await recruiterContext.clearCookies({ name: 'starter_locale' })
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'member')"
      ).run(`${a}-member`, a, recruiter)
      tx.prepare("INSERT INTO recruitment_access VALUES(?,?,'recruiter',NULL)").run(
        `${a}-member`,
        a
      )
    })
    async function requisition() {
      return db
        .prepare(
          'SELECT status,revision,headcount,budget,currency,owner_member_id FROM recruitment_requisitions WHERE workspace_id=?'
        )
        .get(a)
    }

    // A recruiter on a narrow Arabic phone asks for a role; approval cannot be skipped.
    await openRequests(phone, a, 'الوظائف')
    await phone.getByRole('button', { name: 'عرض الطلبات' }).click()
    await phone.getByRole('button', { name: 'طلب جديد' }).click()
    const form = phone.getByRole('form', { name: 'طلب جديد' })
    await expect(form.getByText('يحتاج اعتماد المدير')).toHaveCount(0)
    await form.locator('input[name=requisition-title]').fill('Sales agent')
    await form.locator('input[name=requisition-branch]').fill('Cairo')
    await form.locator('input[name=requisition-headcount]').fill('3')
    await form.locator('input[name=requisition-budget]').fill('12000')
    await form.locator('select[name=requisition-owner]').selectOption(`${a}-member`)
    await form.getByRole('button', { name: 'حفظ الطلب' }).click()
    const request = phone.locator('li[data-requisition="Sales agent"]')
    await expect(request).toContainText('بانتظار الاعتماد')
    await expect(request.getByRole('button', { name: 'اعتماد' })).toHaveCount(0)
    expect(await horizontalOverflow(phone)).toBeLessThanOrEqual(0)
    await phone.screenshot({
      path: testInfo.outputPath('requisitions-ar-320.png'),
      fullPage: true
    })

    // The owner returns it with a note.
    await openRequests(page, a, 'Jobs')
    await page.getByRole('button', { name: 'View requests' }).click()
    const review = page.locator('li[data-requisition="Sales agent"]')
    await review.getByRole('button', { name: 'Return for changes' }).click()
    await review.locator('input[name=requisition-note]').fill('Two people are enough')
    await review.getByRole('button', { name: 'Send note' }).click()
    await expect(review).toContainText('Returned for changes')

    // The recruiter sees the note, edits and resubmits.
    await openRequests(phone, a, 'الوظائف')
    await phone.getByRole('button', { name: 'عرض الطلبات' }).click()
    await expect(request).toContainText('Two people are enough')
    await request.getByRole('button', { name: 'تعديل' }).click()
    await form.locator('input[name=requisition-headcount]').fill('2')
    await form.getByRole('button', { name: 'حفظ الطلب' }).click()
    await expect(request).toContainText('بانتظار الاعتماد')

    // The owner's list predates the edit, so approving it is refused.
    await db
      .prepare(
        'UPDATE recruitment_requisitions SET revision=revision+1 WHERE workspace_id=?'
      )
      .run(a)
    await openRequests(page, a, 'Jobs')
    await page.getByRole('button', { name: 'View requests' }).click()
    await expect(review.getByRole('button', { name: 'Approve' })).toBeVisible()
    await db
      .prepare(
        'UPDATE recruitment_requisitions SET revision=revision+1 WHERE workspace_id=?'
      )
      .run(a)
    await review.getByRole('button', { name: 'Approve' }).click()
    await expect(page.getByRole('alert')).toContainText('changed since you opened it')
    expect(await requisition()).toMatchObject({ status: 'pending' })
    await review.getByRole('button', { name: 'Approve' }).click()
    await expect(review).toContainText('Approved')
    await expect(review.getByRole('button', { name: 'Edit' })).toHaveCount(0)
    expect(await requisition()).toMatchObject({
      status: 'approved',
      headcount: 2,
      budget: 12_000,
      currency: 'EGP',
      owner_member_id: `${a}-member`
    })

    // The job takes the request's details without retyping them.
    await review.getByRole('button', { name: 'Create job' }).click()
    await expect(
      page.getByRole('heading', { name: 'Sales agent', level: 2 })
    ).toBeVisible()
    const job = await db
      .prepare(
        'SELECT id,title,location,status FROM recruitment_jobs WHERE workspace_id=?'
      )
      .get(a)
    expect(job).toMatchObject({
      title: 'Sales agent',
      location: 'Cairo',
      status: 'draft'
    })

    // Publish it, then copy a link that carries its source and campaign.
    await page.getByRole('button', { name: 'Edit job' }).click()
    await page.locator('textarea[name=job-description]').fill(DESCRIPTION)
    await page.locator('dialog button[type=submit]').click()
    await expect(page.getByText(DESCRIPTION)).toBeVisible()
    await page.getByRole('button', { name: 'Publish job' }).click()
    await page.locator('input[name=link-source]').fill('linkedin')
    await page.locator('input[name=link-campaign]').fill('spring sales')
    await page.getByRole('button', { name: 'Copy link' }).click()
    await expect(page.getByText('Link copied.')).toBeVisible()
    const link = await page.evaluate(() => navigator.clipboard.readText())
    expect(new URL(link).searchParams.get('utm_source')).toBe('linkedin')
    expect(new URL(link).searchParams.get('utm_campaign')).toBe('spring sales')

    // Save it as a template and start another job from the template.
    await page.locator('input[name=template-name]').fill('Sales template')
    await page.getByRole('button', { name: 'Save template' }).click()
    await expect(page.getByText('Template saved.')).toBeVisible()
    await page.getByRole('button', { name: 'Save template' }).click()
    await expect(page.getByText('A template with this name exists.')).toBeVisible()
    await page.screenshot({
      path: testInfo.outputPath('job-share-en.png'),
      fullPage: true
    })

    const candidatePage = await ownerContext.newPage()
    await candidatePage.goto(link)
    await expect(candidatePage.getByText('Sales agent').first()).toBeVisible()
    await candidatePage.close()

    await page.getByRole('button', { name: 'All jobs' }).click()
    await page.getByRole('button', { name: 'New job' }).first().click()
    await page
      .locator('select[name=job-template]')
      .selectOption({ label: 'Sales template' })
    await expect(page.locator('input[name=job-title]')).toHaveValue('Sales agent')
    await expect(page.locator('textarea[name=job-description]')).toHaveValue(
      DESCRIPTION
    )
    await page.getByRole('button', { name: 'Close', exact: true }).click()

    // The request now points at its job and cannot make a second one.
    await page.getByRole('button', { name: 'View requests' }).click()
    await expect(review.getByRole('button', { name: 'Open job' })).toBeVisible()
    await expect(review.getByRole('button', { name: 'Create job' })).toHaveCount(0)

    // The other company sees none of it.
    await openRequests(phone, b, 'الوظائف')
    await phone.getByRole('button', { name: 'عرض الطلبات' }).click()
    await expect(phone.getByText('لا توجد طلبات.')).toBeVisible()
    await expect(phone.getByText('Sales template')).toHaveCount(0)
  } finally {
    await ownerContext.close()
    await recruiterContext.close()
    await removeSyntheticCompanies(db, [a, b])
  }
})
