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

// Reproduce: pnpm -C apps/web exec playwright test e2e/recruitment-stage-actions.spec.ts --project=chromium --no-deps --workers=1
const people = [
  ['dana', 'Dana Drag', 'shortlisted'],
  ['omar', 'Omar Offer', 'interview'],
  ['rana', 'Rana Reject', 'screening'],
  ['pia', 'Pia Postpone', 'shortlisted'],
  ['cora', 'Cora Conflict', 'shortlisted'],
  ['hana', 'Hana Hired', 'offer'],
  ['adam', 'Adam Access', 'interview'],
  ['omnia', 'Omnia Open', 'interview'],
  ['tarek', 'Tarek Today', 'shortlisted'],
  ['sami', 'Sami Stale', 'shortlisted']
] as const

function moved(
  stage: string,
  record: { reason?: string; note?: string; due_on?: string }
) {
  return [{ to_stage: stage, reason: null, note: '', due_on: null, ...record }]
}

function column(view: Page, stage: string) {
  return view.locator(`li[data-stage=${stage}]`)
}

async function openCandidates(page: Page, workspace: string, view: 'board' | 'list') {
  await page.goto(`${recruitmentRoute(workspace)}?tab=candidates`)
  await waitForHydration(page)
  await page
    .getByRole('button', {
      name: view === 'board' ? /^(Board|لوحة)$/ : /^(List|قائمة)$/
    })
    .click()
}

test('every way to move an application records the target stage action once, or moves nothing', async ({
  browser,
  baseURL
}, testInfo) => {
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  const db = openLocalD1()
  const ownerContext = await browser.newContext({
    baseURL,
    // Wide enough that the drag's target is clear of the board's scrolling edge.
    viewport: { width: 1920, height: 1000 }
  })
  const phoneContext = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 800 }
  })
  const page = await ownerContext.newPage()
  const phone = await phoneContext.newPage()
  const a = `hf-${crypto.randomUUID()}`
  const b = `hf-${crypto.randomUUID()}`
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
  try {
    const owner = await registerOwner(db, page, a, testInfo, baseURL)
    const member = await registerOwner(db, phone, b, testInfo, baseURL)
    await db
      .prepare("UPDATE user SET locale='en',timeZone='Africa/Cairo' WHERE email=?")
      .run(`${a}@example.com`)
    await db
      .prepare("UPDATE user SET locale='ar',timeZone='Africa/Cairo' WHERE email=?")
      .run(`${b}@example.com`)
    await ownerContext.clearCookies({ name: 'starter_locale' })
    await phoneContext.clearCookies({ name: 'starter_locale' })
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        "INSERT INTO recruitment_jobs(id,workspace_id,title,created_at,updated_at) VALUES(?,?,'Synthetic role','2026-01-01','2026-01-01')"
      ).run(a, a)
      tx.prepare(
        "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'member')"
      ).run(`${a}-member`, a, member)
      tx.prepare("INSERT INTO recruitment_access VALUES(?,?,'recruiter',NULL)").run(
        `${a}-member`,
        a
      )
      for (const [key, name, stage] of people) {
        const id = `${a}-${key}`
        tx.prepare(
          "INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,created_at) VALUES(?,?,?,?,'2026-01-01')"
        ).run(id, a, name, `${key}@example.org`)
        tx.prepare(
          "INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,?,'2026-01-01','2026-01-01')"
        ).run(id, a, a, id, stage)
      }
      tx.prepare(
        "INSERT INTO recruitment_follow_ups(id,workspace_id,application_id,owner_member_id,next_action,due_on,created_at,updated_at) VALUES(?,?,?,?,'Call about notice period','2027-03-01','2026-01-01','2026-01-01')"
      ).run(`${a}-task`, a, `${a}-omnia`, `${a}-member`)
    })
    async function followUp(key: (typeof people)[number][0]) {
      return db
        .prepare(`SELECT p.next_action,p.due_on,m.userId AS owner,p.revision
          FROM recruitment_follow_ups p JOIN workspace_members m ON m.id=p.owner_member_id
          WHERE p.application_id=?`)
        .get(`${a}-${key}`)
    }
    async function stageOf(key: (typeof people)[number][0]) {
      const { stage } = await stored(key)
      return stage
    }
    /** Stage, moves and activities of one application, as stored. */
    async function stored(key: (typeof people)[number][0]) {
      const id = `${a}-${key}`
      const application = await db
        .prepare('SELECT stage FROM recruitment_applications WHERE id=?')
        .get(id)
      const history = await db
        .prepare(
          'SELECT to_stage,reason,note,due_on FROM recruitment_stage_history WHERE application_id=?'
        )
        .all(id)
      const activities = await db
        .prepare(
          'SELECT kind,details,scheduled_at,offer_status FROM recruitment_hiring_activities WHERE application_id=?'
        )
        .all(id)
      return { stage: application?.stage, history, activities }
    }
    const dialog = page.getByRole('alertdialog')
    const save = dialog.getByRole('button', { name: 'Save and move' })

    // 1. Board drag. Cancelling leaves the card where it was.
    await openCandidates(page, a, 'board')
    const dana = page.locator('li[data-application]', { hasText: 'Dana Drag' })
    async function dragDana() {
      await dana.dragTo(column(page, 'interview'), { targetPosition: { x: 40, y: 16 } })
      await expect(dialog.getByRole('heading')).toHaveText('Dana Drag')
    }
    await dragDana()
    await dialog.getByRole('button', { name: 'Cancel, do not move' }).click()
    await expect(dialog).toBeHidden()
    await expect(column(page, 'shortlisted')).toContainText('Dana Drag')
    expect(await stored('dana')).toEqual({
      stage: 'shortlisted',
      history: [],
      activities: []
    })
    await dragDana()
    // An interview without a time is not saved.
    await save.click()
    await expect(dialog).toBeVisible()
    await dialog.getByLabel('Interview time in').fill('2027-01-10T14:30')
    await dialog.getByLabel('Place, link or notes (optional)').fill('Meeting room 2')
    await save.dblclick()
    await expect(dialog).toBeHidden()
    await expect(column(page, 'interview')).toContainText('Dana Drag')
    // Cairo wall time, stored as UTC, once.
    expect(await stored('dana')).toEqual({
      stage: 'interview',
      history: moved('interview', {}),
      activities: [
        {
          kind: 'interview',
          details: 'Meeting room 2',
          scheduled_at: '2027-01-10T12:30:00.000Z',
          offer_status: null
        }
      ]
    })

    // 2. Move menu, keyboard only. A failed save keeps the dialog and its text.
    async function offerOmar() {
      await page.getByRole('button', { name: 'Move: Omar Offer' }).focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('menu')).toBeVisible()
      await page.getByRole('menuitem', { name: 'Offer' }).press('Enter')
      await expect(dialog.getByLabel('Basic salary')).toBeFocused()
    }
    await offerOmar()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    expect(await stored('omar')).toEqual({
      stage: 'interview',
      history: [],
      activities: []
    })
    await offerOmar()
    await page.keyboard.type('12000.50')
    await page.route('**/_serverFn/**', (route) =>
      route.request().method() === 'POST' &&
      route.request().postData()?.includes(`${a}-omar`)
        ? route.fulfill({ status: 500, body: 'synthetic failure' })
        : route.fallback()
    )
    await save.press('Enter')
    await expect(dialog.getByRole('alert')).toContainText('was not moved')
    await expect(dialog.getByLabel('Basic salary')).toHaveValue('12000.50')
    expect(await stageOf('omar')).toBe('interview')
    await page.unroute('**/_serverFn/**')
    await save.press('Enter')
    await expect(dialog).toBeHidden()
    await expect(column(page, 'offer')).toContainText('Omar Offer')
    expect(await stored('omar')).toEqual({
      stage: 'offer',
      history: moved('offer', {}),
      activities: [
        {
          kind: 'offer',
          details: 'الإصدار 1 / Version 1 · 12000.50 EGP',
          scheduled_at: null,
          offer_status: 'draft'
        }
      ]
    })

    // 3. A colleague moves Cora while this dialog is open: the newer stage wins
    // and the interview typed here is not recorded.
    await page.getByRole('button', { name: 'Move: Cora Conflict' }).click()
    await page.getByRole('menuitem', { name: 'Interview' }).click()
    await dialog.getByLabel('Interview time in').fill('2027-01-11T10:00')
    await openCandidates(phone, a, 'board')
    await phone.getByRole('button', { name: 'نقل: Cora Conflict' }).click()
    await phone.getByRole('menuitem', { name: 'مراجعة' }).click()
    await expect.poll(() => stageOf('cora')).toBe('screening')
    await save.click()
    await expect(dialog).toBeHidden()
    await expect(
      page.getByRole('alert').filter({ hasText: 'someone else changed the stage' })
    ).toBeVisible()
    await expect(column(page, 'screening')).toContainText('Cora Conflict')
    expect(await stored('cora')).toEqual({
      stage: 'screening',
      history: moved('screening', {}),
      activities: []
    })

    // 4. List. A rejection needs a reason, and "other" needs it in writing.
    await page.getByRole('button', { name: 'List', exact: true }).click()
    const rana = page.locator('#ats-list article', { hasText: 'Rana Reject' })
    const select = rana.locator('select[name=application-stage]')
    await select.selectOption('rejected')
    const reject = dialog.getByRole('button', { name: 'Reject Rana Reject' })
    await expect(dialog.getByRole('button', { name: 'Keep application' })).toBeFocused()
    await reject.click()
    await expect(dialog.getByLabel('Rejection reason')).toBeFocused()
    await dialog.getByLabel('Rejection reason').selectOption('other')
    await reject.click()
    await expect(dialog.getByLabel('Write the reason')).toBeFocused()
    await expect(select).toHaveValue('screening')
    expect(await stageOf('rana')).toBe('screening')
    await dialog.getByLabel('Write the reason').fill('Moved abroad')
    await reject.click()
    await expect(dialog).toBeHidden()
    await expect(select).toHaveValue('rejected')
    expect(await stored('rana')).toEqual({
      stage: 'rejected',
      history: moved('rejected', { reason: 'other', note: 'Moved abroad' }),
      activities: []
    })

    // 5. Profile. Postponing needs a date, and the history shows it.
    await page.getByRole('button', { name: "Open Pia Postpone's profile" }).click()
    const sheet = page.getByRole('dialog')
    await sheet.getByRole('button', { name: 'Move to Interview' }).click()
    await dialog.getByRole('radio', { name: 'Postpone to a date' }).click()
    await save.click()
    await expect(dialog.getByLabel('Follow-up date')).toBeFocused()
    expect(await stageOf('pia')).toBe('shortlisted')
    await dialog.getByLabel('Follow-up date').fill('2027-02-01')
    await save.click()
    await expect(dialog).toBeHidden()
    await expect(sheet).toContainText('Postponed to Feb 1, 2027')
    expect(await stored('pia')).toEqual({
      stage: 'interview',
      history: moved('interview', { due_on: '2027-02-01' }),
      activities: []
    })
    // The postponed interview is now the mover's task for that day.
    expect(await followUp('pia')).toEqual({
      next_action: 'Schedule the postponed interview',
      due_on: '2027-02-01',
      owner,
      revision: 1
    })
    await expect(sheet.getByText('Schedule the postponed interview')).toBeVisible()
    // A stage with no action of its own still moves in one step.
    await sheet.getByRole('button', { name: 'Other stage' }).click()
    await page.getByRole('menuitem', { name: 'Shortlisted' }).click()
    await expect.poll(() => stageOf('pia')).toBe('shortlisted')
    await expect(dialog).toBeHidden()

    // An open follow-up keeps its words and owner; its day only moves earlier.
    await page.keyboard.press('Escape')
    await expect(sheet).toBeHidden()
    const omnia = page.locator('#ats-list article', { hasText: 'Omnia Open' })
    async function postponeOmnia(stage: string, day: string) {
      await omnia.locator('select[name=application-stage]').selectOption(stage)
      await dialog.getByRole('radio', { name: 'Postpone to a date' }).click()
      await dialog.getByLabel('Follow-up date').fill(day)
      await save.click()
      await expect(dialog).toBeHidden()
      await expect.poll(() => stageOf('omnia')).toBe(stage)
    }
    const planned = { next_action: 'Call about notice period', owner: member }
    await postponeOmnia('offer', '2027-05-01')
    expect(await followUp('omnia')).toEqual({
      ...planned,
      due_on: '2027-03-01',
      revision: 1
    })
    await postponeOmnia('interview', '2027-02-10')
    expect(await followUp('omnia')).toEqual({
      ...planned,
      due_on: '2027-02-10',
      revision: 2
    })

    // Postponed to today by the Arabic recruiter: it is on their Today at once.
    // A postponement refused as stale opens no follow-up.
    const ask = phone.getByRole('alertdialog')
    async function postponeOnPhone(name: string, day: string) {
      await phone.getByRole('button', { name: `نقل: ${name}` }).click()
      await phone.getByRole('menuitem', { name: 'مقابلة' }).click()
      await ask.getByRole('radio', { name: 'تأجيل إلى تاريخ' }).click()
      await ask.getByLabel('تاريخ المتابعة').fill(day)
    }
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo'
    }).format(new Date())
    await openCandidates(phone, a, 'board')
    await postponeOnPhone('Sami Stale', today)
    await db
      .prepare("UPDATE recruitment_applications SET stage='screening' WHERE id=?")
      .run(`${a}-sami`)
    await ask.getByRole('button', { name: 'حفظ ونقل' }).click()
    await expect(ask).toBeHidden()
    await expect(
      phone.getByRole('alert').filter({ hasText: 'Sami Stale' })
    ).toBeVisible()
    expect(await followUp('sami')).toBeUndefined()
    await postponeOnPhone('Tarek Today', today)
    await ask.getByRole('button', { name: 'حفظ ونقل' }).click()
    await expect(ask).toBeHidden()
    await expect.poll(() => stageOf('tarek')).toBe('interview')
    expect(await followUp('tarek')).toEqual({
      next_action: 'تحديد موعد المقابلة المؤجلة',
      due_on: today,
      owner: member,
      revision: 1
    })
    await phone.goto(recruitmentRoute(a))
    await waitForHydration(phone)
    await expect(phone.locator('[data-metric=due]')).toContainText('1')
    await openCandidates(phone, a, 'board')

    // 6. Arabic at 320px. Hiring refers to HR; it never creates the employee.
    await phone.getByRole('button', { name: 'نقل: Hana Hired' }).click()
    await phone.getByRole('menuitem', { name: 'تم التوظيف' }).click()
    await expect(ask).toContainText('بعد أن يعتمد المالك أو مدير الشركة')
    await expect(ask.getByRole('checkbox')).toBeChecked()
    await ask.getByRole('button', { name: 'حفظ ونقل' }).click()
    await expect(ask).toBeHidden()
    expect(await stored('hana')).toEqual({
      stage: 'hired',
      history: moved('hired', {}),
      activities: [
        { kind: 'handoff', details: '', scheduled_at: null, offer_status: null }
      ]
    })
    expect(
      await db
        .prepare('SELECT count(*) AS n FROM hr_employees WHERE workspace_id=?')
        .get(a)
    ).toEqual({ n: 0 })

    // 7. The recruiter loses access with the dialog open: nothing is saved.
    await phone.getByRole('button', { name: 'نقل: Adam Access' }).click()
    await phone.getByRole('menuitem', { name: 'مرفوض' }).click()
    await ask.getByLabel('سبب الرفض').selectOption('skills')
    expect(await horizontalOverflow(phone)).toBeLessThanOrEqual(0)
    const box = await ask.boundingBox()
    assert(box)
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(320)
    expect(
      await ask.evaluate((node) => node.scrollWidth - node.clientWidth)
    ).toBeLessThanOrEqual(0)
    await phone.screenshot({ path: testInfo.outputPath('reject-ar-320.png') })
    await db
      .prepare('DELETE FROM recruitment_access WHERE member_id=?')
      .run(`${a}-member`)
    await ask.getByRole('button', { name: 'رفض Adam Access' }).click()
    await expect(ask.getByRole('alert')).toContainText('تعذر الحفظ')
    expect(await stored('adam')).toEqual({
      stage: 'interview',
      history: [],
      activities: []
    })
  } finally {
    await ownerContext.close()
    await phoneContext.close()
    await removeSyntheticCompanies(db, [a, b])
  }
})
