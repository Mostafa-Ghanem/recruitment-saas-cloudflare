/* oxlint-disable effect/noNodeBuiltinImport -- The optional capture writes review screenshots to disk. */
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import {
  openLocalD1,
  recruitmentRoute as route,
  registerOwner,
  removeSyntheticCompanies,
  seedInTransaction
} from './recruitment-fixture'

// Review screenshots (fake data) when CAPTURE_SCREENS names a folder.
const folder = process.env.CAPTURE_SCREENS ?? ''

// 2D.5: a job opens at its own URL with its own pipeline, mixed-direction
// titles keep their order, another company's job reads as not found, and a
// new job opens its detail right after it is created.
test('job detail has its own URL, pipeline and mixed-direction titles', async ({
  browser,
  baseURL
}, testInfo) => {
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  const db = openLocalD1()
  const arabicContext = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 900 }
  })
  const englishContext = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 }
  })
  const arabic = await arabicContext.newPage()
  const english = await englishContext.newPage()
  const a = `hf-${crypto.randomUUID()}`
  const b = `hf-${crypto.randomUUID()}`
  const crm = 'مسؤول دعم (CRM)'
  const latin = 'Support lead (دعم فني)'
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
  try {
    await registerOwner(db, arabic, a, testInfo, baseURL)
    await registerOwner(db, english, b, testInfo, baseURL)
    seedInTransaction(db, () => {
      db.prepare("UPDATE user SET locale='ar' WHERE email=?").run(`${a}@example.com`)
      db.prepare("UPDATE user SET locale='en' WHERE email=?").run(`${b}@example.com`)
      const job = db.prepare(
        `INSERT INTO recruitment_jobs(id,workspace_id,title,department,location,description,status,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,'2026-12-01T09:00:00.000Z','2026-12-02T09:00:00.000Z')`
      )
      job.run(
        `${a}-crm`,
        a,
        crm,
        'Customer Success',
        'القاهرة',
        'إدارة نظام CRM (Salesforce) والرد على العملاء.',
        'published'
      )
      job.run(`${a}-latin`, a, latin, 'دعم العملاء', 'Remote', '', 'draft')
      job.run(`${b}-job`, b, `Vacancy ${b}`, '', '', '', 'draft')
      const stages = ['new', 'new', 'screening', 'interview', 'rejected']
      for (const [index, stage] of stages.entries()) {
        const id = `${a}-${index}`
        db.prepare(
          "INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,created_at) VALUES(?,?,?,?,'2026-12-03')"
        ).run(
          id,
          a,
          index % 2 ? `Applicant ${index}` : `متقدم ${index}`,
          `${id}@example.org`
        )
        db.prepare(
          'INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,?,?,?)'
        ).run(
          id,
          a,
          `${a}-crm`,
          id,
          stage,
          `2026-12-0${index + 3}`,
          `2026-12-0${index + 3}`
        )
      }
    })
    await arabicContext.clearCookies({ name: 'starter_locale' })
    await englishContext.clearCookies({ name: 'starter_locale' })

    // The list links each title to its detail URL.
    await arabic.goto(`${route(a)}?tab=jobs`)
    await arabic.getByRole('link', { name: crm, exact: true }).click()
    await expect(arabic).toHaveURL(new RegExp(`job=${a}-crm`))
    const detail = arabic.locator(`[data-job-detail="${a}-crm"]`)
    const heading = detail.getByRole('heading', { level: 2 })
    await expect(heading).toHaveText(crm)
    await expect(heading).toBeFocused()
    // The title is isolated and keeps its Arabic base direction, so the
    // parenthesised Latin word stays at the end of the line.
    expect(
      await heading.evaluate((node) => ({
        bidi: getComputedStyle(node).unicodeBidi,
        rtl: node.querySelector('bdi')?.matches(':dir(rtl)')
      }))
    ).toEqual({ bidi: 'plaintext', rtl: true })
    const pipeline = detail.getByRole('region', { name: 'مسار هذه الوظيفة' })
    await expect(pipeline).toContainText('إجمالي الطلبات · ٥')
    await expect(
      pipeline.getByRole('listitem').filter({ hasText: 'جديد' })
    ).toContainText('٢')
    await expect(pipeline.getByRole('listitem')).toHaveCount(4)
    await expect(detail.getByRole('button', { name: /^افتح ملف/ })).toHaveCount(5)
    await expect(detail).toContainText('Customer Success')
    await expect(detail).toContainText('إدارة نظام CRM (Salesforce)')
    if (folder) {
      mkdirSync(folder, { recursive: true })
      await arabic.screenshot({
        path: join(folder, 'job-detail-ar-1440.png'),
        fullPage: true
      })
      await arabic.setViewportSize({ width: 390, height: 844 })
      await arabic.screenshot({
        path: join(folder, 'job-detail-ar-390.png'),
        fullPage: true
      })
      await arabic.setViewportSize({ width: 1440, height: 900 })
    }
    // A reload keeps the detail; Back returns to the list.
    await arabic.reload()
    await expect(heading).toHaveText(crm)
    await arabic.getByRole('button', { name: 'كل الوظائف' }).click()
    await expect(arabic).not.toHaveURL(/job=/)
    // A Latin-first title in the Arabic interface reads left to right.
    await arabic.getByRole('link', { name: latin, exact: true }).click()
    const latinHeading = arabic
      .locator(`[data-job-detail="${a}-latin"]`)
      .getByRole('heading', { level: 2 })
    await expect(latinHeading).toHaveText(latin)
    expect(
      await latinHeading.evaluate((node) =>
        node.querySelector('bdi')?.matches(':dir(ltr)')
      )
    ).toBe(true)
    await expect(arabic.getByText('لا طلبات لهذه الوظيفة بعد.')).toBeVisible()

    // Another company's job id reads as not found.
    await arabic.goto(`${route(a)}?tab=jobs&job=${b}-job`)
    await expect(arabic.getByRole('alert')).toHaveText(
      'هذه الوظيفة غير موجودة أو لا تملك صلاحية عرضها.'
    )
    await expect(arabic.getByText(`Vacancy ${b}`)).toHaveCount(0)

    // Creating a job opens its detail, on a phone without sideways scroll.
    await english.goto(`${route(b)}?tab=jobs`)
    await english.getByRole('button', { name: 'New job' }).click()
    await english.getByLabel('Job title').fill('Data analyst (تحليل البيانات)')
    await english.getByRole('button', { name: 'Save as draft' }).click()
    await expect(english).toHaveURL(/job=/)
    await expect(
      english.locator('[data-job-detail]').getByRole('heading', { level: 2 })
    ).toHaveText('Data analyst (تحليل البيانات)')
    if (folder) {
      await english.screenshot({
        path: join(folder, 'job-detail-en-390.png'),
        fullPage: true
      })
      await arabic.goto(`${route(a)}?tab=jobs`)
      await arabic.screenshot({
        path: join(folder, 'jobs-list-ar-1440.png'),
        fullPage: true
      })
    }
    expect(
      await english.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    ).toBe(true)
    expect(
      db
        .prepare('SELECT COUNT(*) AS count FROM recruitment_jobs WHERE workspace_id=?')
        .get(b)?.count
    ).toBe(2)
  } finally {
    await arabicContext.close()
    await englishContext.close()
    removeSyntheticCompanies(db, [a, b])
    db.close()
  }
})
