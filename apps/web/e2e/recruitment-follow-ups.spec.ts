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

// Reproduce: pnpm -C apps/web exec playwright test e2e/recruitment-follow-ups.spec.ts --project=chromium --no-deps --workers=1

// These zones are 25 hours apart, so their calendar days always differ.
const WEST = 'Pacific/Pago_Pago'
const EAST = 'Pacific/Kiritimati'

function dayIn(timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date())
}
function metric(page: Page, name: 'overdue' | 'due') {
  return page.locator(`[data-metric=${name}] [data-count]`)
}
async function open(page: Page, path: string) {
  await page.goto(path)
  await waitForHydration(page)
}

test('a follow-up has an owner and a due day, alerts when overdue and clears once when done', async ({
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
    viewport: { width: 320, height: 800 }
  })
  const page = await ownerContext.newPage()
  const phone = await memberContext.newPage()
  const a = `hf-${crypto.randomUUID()}`
  const b = `hf-${crypto.randomUUID()}`
  const member = `${a}-member`
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
  try {
    await registerOwner(db, page, a, testInfo, baseURL)
    const colleague = await registerOwner(db, phone, b, testInfo, baseURL)
    await db
      .prepare("UPDATE user SET locale='en', timeZone=? WHERE email=?")
      .run(WEST, `${a}@example.com`)
    await db
      .prepare(
        "UPDATE user SET locale='ar', timeZone=?, name='Colleague' WHERE email=?"
      )
      .run(EAST, `${b}@example.com`)
    await ownerContext.clearCookies({ name: 'starter_locale' })
    await memberContext.clearCookies({ name: 'starter_locale' })
    // 41 overdue tasks, one more than a page, and one application without any.
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'member')"
      ).run(member, a, colleague)
      tx.prepare(
        "INSERT INTO recruitment_jobs(id,workspace_id,title,created_at,updated_at) VALUES(?,?,'Sales agent','2026-01-01','2026-01-01')"
      ).run(a, a)
      for (let i = 0; i <= 41; i += 1) {
        const id = `${a}-${i}`
        const at = new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString()
        tx.prepare(
          'INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,created_at) VALUES(?,?,?,?,?)'
        ).run(id, a, i === 41 ? 'Mona Adel' : `Applicant ${i}`, `${id}@example.org`, at)
        tx.prepare(
          'INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,?,?,?)'
        ).run(id, a, a, id, i === 0 ? 'interview' : 'screening', at, at)
        if (i < 41) {
          tx.prepare(
            "INSERT INTO recruitment_follow_ups(id,workspace_id,application_id,owner_member_id,next_action,due_on,created_at,updated_at) VALUES(?,?,?,?,'Call back','2026-01-02',?,?)"
          ).run(id, a, id, a, at, at)
        }
      }
    })
    const mona = `${a}-41`
    async function task(applicationId: string) {
      return db
        .prepare(
          'SELECT owner_member_id,due_on,outcome,completed_at IS NOT NULL AS closed FROM recruitment_follow_ups WHERE application_id=?'
        )
        .get(applicationId)
    }

    // Plan a follow-up due today. A member without access is not offered.
    const candidates = `${recruitmentRoute(a)}?tab=candidates`
    await open(page, candidates)
    await page.locator(`[data-profile-trigger="${mona}"]`).click()
    const panel = page.locator('[data-follow-up-panel]')
    await panel.getByRole('button', { name: 'Add a follow-up' }).click()
    const owner = panel.locator('select[name=follow-up-owner]')
    await expect(owner.locator('option')).toHaveCount(2)
    await expect(owner.locator(`option[value="${member}"]`)).toHaveCount(0)
    await panel.getByRole('button', { name: 'Cancel' }).click()

    // The access is revoked between opening the form and saving it.
    await db
      .prepare("INSERT INTO recruitment_access VALUES(?,?,'recruiter',NULL)")
      .run(member, a)
    await open(page, candidates)
    await page.locator(`[data-profile-trigger="${mona}"]`).click()
    await panel.getByRole('button', { name: 'Add a follow-up' }).click()
    await panel.locator('input[name=follow-up-action]').fill('Confirm the salary')
    await expect(panel.locator('input[name=follow-up-due]')).toHaveValue(dayIn(WEST))
    await owner.selectOption(member)
    await db.prepare('DELETE FROM recruitment_access WHERE member_id=?').run(member)
    await panel.getByRole('button', { name: 'Save follow-up' }).click()
    await expect(panel.getByRole('alert')).toContainText('Could not save')
    expect(await task(mona)).toBeUndefined()
    await db
      .prepare("INSERT INTO recruitment_access VALUES(?,?,'recruiter',NULL)")
      .run(member, a)
    await panel.getByRole('button', { name: 'Save follow-up' }).click()
    await expect(panel.getByText('Follow-up saved.')).toBeVisible()
    await expect(panel.getByText('Today', { exact: true })).toBeVisible()
    expect(await task(mona)).toMatchObject({
      owner_member_id: member,
      due_on: dayIn(WEST),
      closed: 0
    })

    // Today counts each application once, and each number opens its own list.
    await open(page, recruitmentRoute(a))
    await expect(metric(page, 'overdue')).toHaveText('41')
    await expect(metric(page, 'due')).toHaveText('1')
    await page.screenshot({ path: testInfo.outputPath('today-follow-ups-en.png') })
    const rows = page.locator('#ats-list article')
    await page.locator('[data-metric=overdue]').click()
    await expect(rows).toHaveCount(40)
    await page.getByRole('button', { name: 'Next', exact: true }).click()
    await expect(rows).toHaveCount(1)
    await page.locator('[data-metric=due]').click()
    await expect(rows).toHaveCount(1)
    await expect(rows).toContainText('Confirm the salary')
    await expect(rows).toContainText('Colleague')

    // Where the day has already turned, the same task is overdue.
    await open(phone, recruitmentRoute(a))
    await expect(metric(phone, 'overdue')).toHaveText('42')
    await expect(metric(phone, 'due')).toHaveText('0')

    // A task changed by someone else is not completed over their change.
    await rows.locator(`[data-profile-trigger="${mona}"]`).click()
    await expect(panel).toContainText('Confirm the salary')
    await db
      .prepare(
        "UPDATE recruitment_follow_ups SET next_action='Send the contract',revision=revision+1 WHERE application_id=?"
      )
      .run(mona)
    await panel.locator('select[name=follow-up-outcome]').selectOption('reached')
    await panel.getByRole('button', { name: 'Complete follow-up' }).click()
    await expect(panel.getByRole('alert')).toContainText('changed since you opened it')
    await expect(panel).toContainText('Send the contract')
    expect(await task(mona)).toMatchObject({ closed: 0 })
    await panel.locator('select[name=follow-up-outcome]').selectOption('reached')
    await panel.getByRole('button', { name: 'Complete follow-up' }).click()
    await expect(panel.getByText('Follow-up completed.')).toBeVisible()
    await expect(panel.getByRole('listitem')).toContainText('Reached')
    expect(await task(mona)).toMatchObject({ closed: 1, outcome: 'reached' })
    await page.keyboard.press('Escape')
    await expect(metric(page, 'due')).toHaveText('0')
    await expect(rows).toHaveCount(0)

    // An interviewer sees only the overdue task they own, and closes it.
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        "UPDATE recruitment_access SET permission='interviewer',job_id=? WHERE member_id=?"
      ).run(a, member)
      tx.prepare('UPDATE recruitment_follow_ups SET owner_member_id=? WHERE id=?').run(
        member,
        `${a}-0`
      )
    })
    await open(phone, recruitmentRoute(a))
    await expect(metric(phone, 'overdue')).toHaveText('1')
    await phone.locator('[data-metric=overdue]').click()
    await expect(phone.getByText('متابعاتك المتأخرة')).toBeVisible()
    await phone.locator(`[data-profile-trigger="${a}-0"]`).click()
    const mine = phone.locator('[data-follow-up-panel]')
    await expect(mine.getByText('متأخرة', { exact: true })).toBeVisible()
    await expect(mine.locator('select')).toHaveCount(0)
    await expect(mine.getByRole('button', { name: 'تعديل' })).toHaveCount(0)
    expect(await horizontalOverflow(phone)).toBeLessThanOrEqual(0)
    await phone.screenshot({ path: testInfo.outputPath('follow-up-ar-320.png') })
    await mine.getByRole('button', { name: 'إنجاز المتابعة' }).focus()
    await phone.keyboard.press('Enter')
    await expect(mine.getByText('أُنجزت المتابعة.')).toBeVisible()
    expect(await task(`${a}-0`)).toMatchObject({ closed: 1, outcome: 'done' })
    await phone.keyboard.press('Escape')
    await expect(metric(phone, 'overdue')).toHaveText('0')

    // The other company counts none of it.
    await open(phone, recruitmentRoute(b))
    await expect(metric(phone, 'overdue')).toHaveText('0')
  } finally {
    await ownerContext.close()
    await memberContext.close()
    await removeSyntheticCompanies(db, [a, b])
  }
})
