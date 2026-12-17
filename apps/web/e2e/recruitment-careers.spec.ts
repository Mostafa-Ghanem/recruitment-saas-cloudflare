import { expect, test } from '@playwright/test'
import {
  openLocalD1,
  removeSyntheticCompanies,
  seedInTransaction
} from './recruitment-fixture'

// 2D.8: the public careers page of a real company. Only published roles are
// listed, in pages of 60, in Arabic and English; drafts, closed roles,
// candidates and other companies never reach an anonymous visitor, and no
// application form appears while public intake is closed (E2E has no
// Turnstile keys and RECRUITMENT_PUBLIC_APPLY_ENABLED is unset).
// Reproduce: pnpm -C apps/web exec playwright test e2e/recruitment-careers.spec.ts --project=chromium --no-deps --workers=1
test('the public careers page lists only published roles, page by page, in both languages', async ({
  browser,
  baseURL
}) => {
  const db = openLocalD1()
  const a = `hf-${crypto.randomUUID()}`
  const b = `hf-${crypto.randomUUID()}`
  const company = 'شركة الندى للتجارة'
  const candidate = 'Private Applicant Name'
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic companies.
  try {
    await seedInTransaction(db, (tx) => {
      const workspace = tx.prepare('INSERT INTO workspaces(id,name,slug) VALUES(?,?,?)')
      workspace.run(a, company, a)
      workspace.run(b, 'Rival company', b)
      const job = tx.prepare(
        `INSERT INTO recruitment_jobs(id,workspace_id,title,department,location,description,status,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?)`
      )
      // 61 published roles: the newest first, so role 61 opens page one and
      // role 1 is alone on page two.
      for (let index = 1; index <= 61; index += 1) {
        const created = new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString()
        job.run(
          `${a}-${index}`,
          a,
          index === 61 ? 'مسؤول دعم (CRM)' : `Published role ${index}`,
          'خدمة العملاء',
          'الرياض',
          index === 61 ? 'إدارة طلبات العملاء في نظام CRM (Salesforce).' : '',
          'published',
          created,
          created
        )
      }
      job.run(
        `${a}-draft`,
        a,
        'Draft role',
        '',
        '',
        '',
        'draft',
        '2026-02-01',
        '2026-02-01'
      )
      job.run(
        `${a}-closed`,
        a,
        'Closed role',
        '',
        '',
        '',
        'closed',
        '2026-02-01',
        '2026-02-01'
      )
      job.run(
        `${b}-job`,
        b,
        'Rival role',
        '',
        '',
        '',
        'published',
        '2026-02-01',
        '2026-02-01'
      )
      tx.prepare(
        "INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,created_at) VALUES(?,?,?,?,'2026-02-02')"
      ).run(`${a}-person`, a, candidate, `${a}@example.org`)
      tx.prepare(
        "INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,'new','2026-02-02','2026-02-02')"
      ).run(`${a}-person`, a, `${a}-61`, `${a}-person`)
    })

    const context = await browser.newContext(baseURL ? { baseURL } : {})
    await context.addCookies([
      { name: 'starter_locale', value: 'ar', url: baseURL ?? '' }
    ])
    const page = await context.newPage()
    const response = await page.goto(`/careers/${a}`)
    const html = (await response?.text()) ?? ''
    for (const hidden of [candidate, 'Draft role', 'Closed role', 'Rival role']) {
      expect(html).not.toContain(hidden)
    }
    await expect(page).toHaveTitle(`${company} | الوظائف`)
    await expect(page.locator('main')).toHaveAttribute('dir', 'rtl')
    await expect(page.getByRole('heading', { name: 'الوظائف المتاحة' })).toBeVisible()
    const roles = page.locator('main article')
    await expect(roles).toHaveCount(60)
    await expect(roles.first().getByRole('heading', { level: 3 })).toHaveText(
      'مسؤول دعم (CRM)'
    )
    await expect(roles.first()).toContainText('إدارة طلبات العملاء في نظام CRM')
    // Intake is closed: the visitor is told so and no form or button exists.
    await expect(roles.first()).toContainText(
      'التقديم الإلكتروني لهذه الوظيفة لم يُفعّل بعد.'
    )
    await expect(page.getByRole('button', { name: 'قدّم الآن' })).toHaveCount(0)
    await expect(page.locator('form')).toHaveCount(0)
    const pages = page.getByRole('navigation', { name: 'صفحات الوظائف' })
    await expect(pages).toContainText('صفحة 1 من 2')
    await pages.getByRole('link', { name: 'التالي' }).click()
    await expect(page).toHaveURL(/page=2/)
    await expect(roles).toHaveCount(1)
    await expect(roles.first()).toContainText('Published role 1')

    // English, left to right, from the language switcher.
    await page.getByRole('combobox', { name: 'اللغة', exact: true }).click()
    await page.getByRole('option', { name: 'English' }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.locator('main')).toHaveAttribute('dir', 'ltr')
    await expect(page.getByRole('navigation', { name: 'Job pages' })).toContainText(
      'Page 2 of 2'
    )
    await expect(roles.first()).toContainText(
      'Online applications are not enabled for this role yet.'
    )
    await expect(page.getByRole('button', { name: 'Apply now' })).toHaveCount(0)
    await context.close()
  } finally {
    await removeSyntheticCompanies(db, [a, b])
  }
})
