import assert from 'node:assert/strict'
import { expect, test, type Page } from '@playwright/test'
import {
  openLocalD1,
  recruitmentRoute,
  registerOwner,
  removeSyntheticCompanies
} from './recruitment-fixture'

// Reproduce: pnpm -C apps/web exec playwright test e2e/recruitment-lifecycle.spec.ts --project=chromium --no-deps --workers=1
const copy = {
  en: {
    newJob: 'New job',
    allJobs: 'All jobs',
    publish: 'Publish job',
    published: 'Published',
    addCandidate: 'Add candidate',
    saved: 'Saved successfully',
    duplicate: 'This candidate already applied to this job. No duplicate was created.',
    candidates: 'Candidates',
    activity: 'Hiring activity',
    history: 'Add to application history',
    offer: 'Offer',
    handoff: 'HR handoff',
    details: 'Details',
    save: 'Save',
    link: 'Create private response link',
    linkField: 'Offer link',
    reviewHires: 'Review hires',
    startDate: 'Start date',
    approve: 'Approve and create employee',
    approved: 'Record created under New employees.',
    employees: 'New employees'
  },
  ar: {
    newJob: 'وظيفة جديدة',
    allJobs: 'كل الوظائف',
    publish: 'نشر الوظيفة',
    published: 'منشورة',
    addCandidate: 'إضافة مرشح',
    saved: 'تم الحفظ بنجاح',
    duplicate: 'المرشح متقدم بالفعل للوظيفة، لم يتم تكرار طلبه.',
    candidates: 'المرشحون',
    activity: 'متابعة طلب التوظيف',
    history: 'إضافة إلى سجل الطلب',
    offer: 'عرض وظيفي',
    handoff: 'إحالة للموارد البشرية',
    details: 'التفاصيل',
    save: 'حفظ',
    link: 'إنشاء رابط خاص للرد',
    linkField: 'رابط العرض',
    reviewHires: 'مراجعة التعيينات',
    startDate: 'تاريخ المباشرة',
    approve: 'اعتماد وإنشاء ملف الموظف',
    approved: 'تم إنشاء الملف في الموظفين الجدد.',
    employees: 'الموظفون الجدد'
  }
} as const

const variants = [
  { lang: 'en', dir: 'ltr', viewport: { width: 1280, height: 900 } },
  { lang: 'ar', dir: 'rtl', viewport: { width: 390, height: 844 } }
] as const

// oxlint-disable-next-line vitest/prefer-each -- Playwright has no test.each; each variant is an independent browser test.
for (const variant of variants) {
  test(`recruitment lifecycle from job creation to one employee (${variant.lang}, ${variant.viewport.width}px)`, async ({
    browser,
    baseURL
  }, testInfo) => {
    assert(baseURL && new URL(baseURL).hostname === 'localhost')
    const t = copy[variant.lang]
    const db = openLocalD1()
    const owner = await browser.newContext({ baseURL, viewport: variant.viewport })
    const rival = await browser.newContext({ baseURL })
    const applicantBrowser = await browser.newContext({
      baseURL,
      viewport: { width: 390, height: 844 }
    })
    const page = await owner.newPage()
    const a = `hf-${crypto.randomUUID()}`
    const b = `hf-${crypto.randomUUID()}`
    const jobTitle = `Synthetic analyst ${variant.lang}`
    const person = `Example Person ${variant.lang}`
    const email = `${a}@example.org`
    function count(sql: string) {
      const row = db.prepare(sql).get(a)
      return Number(row?.n)
    }
    function storedStage() {
      return db
        .prepare('SELECT stage FROM recruitment_applications WHERE workspace_id=?')
        .get(a)?.stage
    }
    async function moveTo(stage: string) {
      const select = page.locator('select[name=application-stage]')
      // The compiled Worker opens the local D1 file without a busy timeout,
      // and other tests seed the same file directly. A move that meets their
      // write lock fails with SQLITE_BUSY (CI run 49112252237: the stage
      // stayed "new"), the dashboard reports the failure and keeps the old
      // stage. Choosing the stage again is safe: each move carries the stage
      // it expects, so a late first attempt cannot apply twice.
      await expect(async () => {
        if (storedStage() !== stage) {
          await expect(select).toBeEnabled()
          await select.selectOption(stage)
        }
        await expect.poll(storedStage, { timeout: 4000 }).toBe(stage)
      }).toPass({ timeout: 20_000 })
      await expect(select).toBeEnabled()
      await expect(select).toHaveValue(stage)
    }
    async function addCandidate(client: Page, submit: 'click' | 'dblclick') {
      await client.getByRole('button', { name: t.addCandidate }).first().click()
      const dialog = client.locator('dialog[open]')
      await dialog.locator('input[name=candidate-name]').fill(person)
      await dialog.locator('input[name=candidate-email]').fill(email)
      await dialog.locator('button[type=submit]')[submit]()
      await expect(dialog).toHaveCount(0)
    }
    // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
    try {
      await registerOwner(db, page, a, testInfo, baseURL)
      await registerOwner(db, await rival.newPage(), b, testInfo, baseURL)
      // The saved account language applies on the next request.
      db.prepare("UPDATE user SET locale=?, timeZone='Africa/Cairo' WHERE email=?").run(
        variant.lang,
        `${a}@example.com`
      )
      await owner.clearCookies({ name: 'starter_locale' })
      await page.goto(recruitmentRoute(a))
      await expect(page.locator('html')).toHaveAttribute('lang', variant.lang)
      await expect(page.locator(`section[dir=${variant.dir}]`).first()).toBeVisible()

      // 1. Job: create a draft, then publish it.
      await page.getByRole('button', { name: t.newJob }).first().click()
      const jobDialog = page.locator('dialog[open]')
      await jobDialog.locator('input[name=job-title]').fill(jobTitle)
      await jobDialog.locator('input[name=job-department]').fill('Sales')
      await jobDialog.locator('input[name=job-location]').fill('Cairo')
      await jobDialog
        .locator('textarea[name=job-description]')
        .fill(
          'Synthetic job description for an automated browser lifecycle test. '.repeat(
            2
          )
        )
      await jobDialog.locator('button[type=submit]').click()
      await expect(page.getByText(t.saved)).toBeVisible()
      // A new job opens its own detail (2D.5); the lifecycle continues from the list.
      await expect(
        page.locator('[data-job-detail]').getByRole('heading', { name: jobTitle })
      ).toBeVisible()
      await page.getByRole('button', { name: t.allJobs }).click()
      await expect(page.getByText(jobTitle, { exact: true })).toBeVisible()
      await page.getByRole('button', { name: t.publish }).click()
      await expect(
        page
          .locator('article', { hasText: jobTitle })
          .getByText(t.published, { exact: true })
      ).toBeVisible()
      expect(
        count(
          "SELECT count(*) n FROM recruitment_jobs WHERE workspace_id=? AND status='published'"
        )
      ).toBe(1)

      // 2. Candidate: a double submit and a later repeat create one application.
      await addCandidate(page, 'dblclick')
      await expect(page.getByText(t.saved)).toBeVisible()
      await addCandidate(page, 'click')
      await expect(page.getByText(t.duplicate)).toBeVisible()
      expect(
        count('SELECT count(*) n FROM recruitment_applications WHERE workspace_id=?')
      ).toBe(1)
      expect(
        count('SELECT count(*) n FROM recruitment_candidates WHERE workspace_id=?')
      ).toBe(1)

      // 3. Stages through offer.
      await page.getByRole('tab', { name: t.candidates }).click()
      const application = page.locator('article', { hasText: person })
      await expect(application).toBeVisible()
      for (const stage of ['screening', 'shortlisted', 'interview', 'offer']) {
        // oxlint-disable-next-line no-await-in-loop -- Stage moves are sequential by design.
        await moveTo(stage)
      }

      // 4. Offer record and one private response link.
      await application.getByRole('button', { name: t.activity }).click()
      const history = application.getByRole('group', { name: t.history })
      await history.getByRole('button', { name: t.offer, exact: true }).click()
      await history.getByLabel(t.details).fill('Synthetic offer terms')
      await history.getByRole('button', { name: t.save, exact: true }).click()
      await application.getByRole('button', { name: t.link }).click()
      const link = await application.getByLabel(t.linkField).inputValue()
      expect(link).toContain(`/careers/${a}#offer=`)

      // 5. Candidate accepts once; the same link cannot answer again.
      const reply = await applicantBrowser.newPage()
      await reply.goto(link)
      await reply.getByRole('button', { name: 'Accept offer', exact: true }).click()
      await reply.getByRole('button', { name: /Confirm .*Accept offer/ }).click()
      await expect(reply.getByText('Your acceptance was recorded.')).toBeVisible()
      const replay = await applicantBrowser.newPage()
      await replay.goto(link)
      await expect(replay.getByText('Checking…')).toHaveCount(0)
      await expect(replay.getByRole('button', { name: 'Accept offer' })).toHaveCount(0)
      expect(
        count(
          "SELECT count(*) n FROM recruitment_hiring_activities WHERE workspace_id=? AND offer_status='accepted'"
        )
      ).toBe(1)

      // 6. Hired, then one HR handoff.
      await page.reload()
      await page.getByRole('tab', { name: t.candidates }).click()
      await moveTo('hired')
      await application.getByRole('button', { name: t.activity }).click()
      await history.getByRole('button', { name: t.handoff, exact: true }).click()
      await history.locator('button[type=submit]').click()
      await expect
        .poll(() =>
          count(
            "SELECT count(*) n FROM recruitment_hiring_activities WHERE workspace_id=? AND kind='handoff'"
          )
        )
        .toBe(1)

      // 7. A double approval creates one employee record.
      await page.getByRole('button', { name: t.reviewHires }).click()
      const pending = page.locator('article', { hasText: person }).filter({
        has: page.getByRole('button', { name: t.approve })
      })
      await pending.getByLabel(t.startDate).fill('2027-01-03')
      await pending.getByRole('button', { name: t.approve }).dblclick()
      await expect(page.getByText(t.approved)).toBeVisible()
      expect(count('SELECT count(*) n FROM hr_employees WHERE workspace_id=?')).toBe(1)
      await page.getByRole('button', { name: t.employees, exact: true }).click()
      await expect(page.getByText('2027-01-03')).toBeVisible()

      // 8. Another company's owner cannot open this company's records.
      const rivalPage = rival.pages()[0]
      assert(rivalPage)
      const denied = await rivalPage.goto(recruitmentRoute(a))
      assert(denied)
      expect(denied.status()).toBe(404)
      expect(await denied.text()).not.toContain(person)
      await rivalPage.goto(recruitmentRoute(b))
      await expect(rivalPage.getByText(jobTitle)).toHaveCount(0)
      await page.screenshot({
        path: testInfo.outputPath(`lifecycle-${variant.lang}.png`),
        fullPage: true
      })
    } finally {
      await owner.close()
      await rival.close()
      await applicantBrowser.close()
      removeSyntheticCompanies(db, [a, b])
      db.close()
    }
  })
}
