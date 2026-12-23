import assert from 'node:assert/strict'
import { expect, test, type Locator } from '@playwright/test'
import {
  bookSeededInterviews,
  openLocalD1,
  recruitmentRoute,
  registerOwner,
  removeSyntheticCompanies,
  seedInTransaction,
  type Transaction
} from './recruitment-fixture'

function at(second: number) {
  return new Date(Date.UTC(2026, 0, 1, 0, 0, second)).toISOString()
}

/** Where focus is relative to the sheet, named so a failure says where it went. */
function focusIn(sheet: Locator) {
  return sheet.evaluate((node) => {
    const active = document.activeElement
    if (active && node.contains(active)) {
      return 'inside'
    }
    return `${active?.tagName ?? 'none'} ${active?.getAttribute('aria-label') ?? active?.textContent.slice(0, 40) ?? ''}`
  })
}

// Reproduce: pnpm -C apps/web exec playwright test e2e/recruitment-profile.spec.ts --project=chromium --no-deps --workers=1
test('candidate profile opens beside the list and board, keeps the place, and shows only what each role may see', async ({
  browser,
  baseURL
}, testInfo) => {
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  const db = openLocalD1()
  const ownerContext = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 800 }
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
    const owner = await registerOwner(db, page, a, testInfo, baseURL)
    const member = await registerOwner(db, mobile, b, testInfo, baseURL)
    await db
      .prepare("UPDATE user SET locale='en' WHERE email=?")
      .run(`${a}@example.com`)
    await db
      .prepare("UPDATE user SET locale='ar' WHERE email=?")
      .run(`${b}@example.com`)
    await ownerContext.clearCookies({ name: 'starter_locale' })
    await memberContext.clearCookies({ name: 'starter_locale' })
    const noor = `${a}-noor`
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'member')"
      ).run(`${a}-member`, a, member)
      for (const [job, title] of [
        [`${a}-design`, 'Product designer'],
        [`${a}-sales`, 'Sales lead']
      ] as const) {
        tx.prepare(
          "INSERT INTO recruitment_jobs(id,workspace_id,title,created_at,updated_at) VALUES(?,?,?,'2026-01-01','2026-01-01')"
        ).run(job, a, title)
      }
      tx.prepare("INSERT INTO recruitment_access VALUES(?,?,'interviewer',?)").run(
        `${a}-member`,
        a,
        `${a}-design`
      )
      // Noor applied first, so she sits low on the first page of 40.
      tx.prepare(
        "INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,phone,created_at) VALUES(?,?,'Noor Profile','noor@example.org','+201000000001','2026-01-01')"
      ).run(noor, a)
      tx.prepare(
        'INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,?,?,?)'
      ).run(`${noor}-design`, a, `${a}-design`, noor, 'interview', at(1), at(1))
      tx.prepare(
        'INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,?,?,?)'
      ).run(`${noor}-sales`, a, `${a}-sales`, noor, 'rejected', at(2), at(2))
      for (let i = 0; i < 30; i += 1) {
        const id = `${a}-${i}`
        tx.prepare(
          "INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,created_at) VALUES(?,?,?,?,'2026-01-01')"
        ).run(id, a, `Applicant ${i}`, `${id}@example.org`)
        tx.prepare(
          "INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,'new',?,?)"
        ).run(id, a, `${a}-sales`, id, at(10 + i), at(10 + i))
      }
    })
    function activity(
      tx: Transaction,

      application: string,
      actor: string,
      kind: string,
      details: string,
      score: number | null = null
    ) {
      tx.prepare(
        `INSERT INTO recruitment_hiring_activities
        (id,workspace_id,application_id,actor_user_id,kind,details,scheduled_at,score,created_at)
        VALUES(?,?,?,?,?,?,?,?,?)`
      ).run(
        crypto.randomUUID(),
        a,
        application,
        actor,
        kind,
        details,
        kind === 'interview' ? at(100) : null,
        score,
        at(200)
      )
    }
    await seedInTransaction(db, (tx) => {
      activity(tx, `${noor}-design`, owner, 'interview', 'Portfolio review')
      activity(tx, `${noor}-design`, owner, 'note', 'Private recruiter note')
      activity(tx, `${noor}-design`, owner, 'feedback', 'Owner feedback', 4)
      activity(tx, `${noor}-design`, member, 'feedback', 'Interviewer feedback', 5)
      activity(tx, `${noor}-sales`, owner, 'note', 'Sales note')
      bookSeededInterviews(tx)
    })

    // Owner: open from the list, see both applications and everything.
    await page.goto(recruitmentRoute(a))
    await page.locator('#workspace-sidebar [data-nav-key=candidates]').click()
    const open = page
      .locator('#ats-list article', { hasText: 'Product designer' })
      .getByRole('button', { name: "Open Noor Profile's profile" })
    await open.scrollIntoViewIfNeeded()
    const before = await page.evaluate(() => window.scrollY)
    expect(before).toBeGreaterThan(300)
    await open.click()
    const sheet = page.getByRole('dialog')
    await expect(sheet.getByRole('heading', { name: 'Noor Profile' })).toBeVisible()
    await expect(sheet).toContainText('noor@example.org')
    await expect(sheet).toContainText('Product designer')
    await expect(sheet).toContainText('Sales lead')
    await expect(sheet).toContainText('Private recruiter note')
    await expect(sheet).toContainText('Interviewer feedback')
    await expect(sheet).toContainText('Portfolio review')
    await page.screenshot({ path: testInfo.outputPath('profile-en.png') })

    // The owner reaches each application's CV from the profile. This local
    // Worker has no CV bucket, so the control reports that honestly.
    await sheet.getByRole('button', { name: 'CV', exact: true }).first().click()
    await expect(sheet.getByText('No CV attached. Uploads are disabled.')).toBeVisible()

    // Closing returns to the same place in the list and to the same button.
    await page.keyboard.press('Escape')
    await expect(sheet).toBeHidden()
    await expect(open).toBeInViewport()
    const after = await page.evaluate(() => window.scrollY)
    expect(Math.abs(after - before)).toBeLessThan(80)
    await expect(open).toBeFocused()

    // Keyboard only: Enter opens it, focus moves into the sheet and stays
    // there while tabbing, Escape returns focus to the same name.
    await page.keyboard.press('Enter')
    await expect(sheet.getByRole('heading', { name: 'Noor Profile' })).toBeVisible()
    await expect.poll(() => focusIn(sheet)).toBe('inside')
    // oxlint-disable no-await-in-loop -- Each Tab moves focus from where the last one left it.
    for (let step = 0; step < 12; step += 1) {
      await page.keyboard.press('Tab')
      // The dialog's focus guard hands focus back on the next frame.
      await expect
        .poll(async () => `${step}: ${await focusIn(sheet)}`)
        .toBe(`${step}: inside`)
    }
    // oxlint-enable no-await-in-loop
    await page.keyboard.press('Escape')
    await expect(sheet).toBeHidden()
    await expect(open).toBeFocused()

    // The board opens the same profile.
    await page.getByRole('button', { name: 'Board' }).click()
    await page
      .locator('li[data-stage=interview]')
      .getByRole('button', { name: "Open Noor Profile's profile" })
      .click()
    await expect(sheet.getByRole('heading', { name: 'Noor Profile' })).toBeVisible()
    await page.keyboard.press('Escape')

    // Interviewer on a phone in Arabic: only the assigned application, no
    // contact details, no recruiter notes, only their own feedback.
    await mobile.goto(recruitmentRoute(a))
    await mobile.getByRole('button', { name: 'افتح ملف Noor Profile' }).click()
    const mobileSheet = mobile.getByRole('dialog')
    await expect(
      mobileSheet.getByRole('heading', { name: 'Noor Profile' })
    ).toBeVisible()
    await expect(mobileSheet).toHaveAttribute('dir', 'rtl')
    await expect(mobileSheet).toContainText('Product designer')
    await expect(mobileSheet).toContainText('Portfolio review')
    await expect(mobileSheet).toContainText('Interviewer feedback')
    await expect(mobileSheet).not.toContainText(
      /noor@example\.org|\+201000000001|Sales lead|Private recruiter note|Owner feedback|Sales note/
    )
    // No CV control for an interviewer; the CV server refuses them too.
    await expect(
      mobileSheet.getByRole('button', { name: 'السيرة الذاتية' })
    ).toHaveCount(0)
    // The sheet fits the phone: nothing scrolls sideways.
    const box = await mobileSheet.boundingBox()
    expect(box?.width).toBeLessThanOrEqual(391)
    expect(
      await mobileSheet.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)
    ).toBe(true)
    await mobile.screenshot({ path: testInfo.outputPath('profile-ar-interviewer.png') })
  } finally {
    await ownerContext.close()
    await memberContext.close()
    await removeSyntheticCompanies(db, [a, b])
  }
})
