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

// Reproduce: pnpm -C apps/web exec playwright test e2e/recruitment-interviews.spec.ts --project=chromium --no-deps --workers=1
const people = [
  ['noor', 'Noor Nile', 'shortlisted'],
  ['omar', 'Omar Oasis', 'interview'],
  ['lina', 'Lina Lotus', 'interview'],
  ['sara', 'Sara Sand', 'interview']
] as const
type Key = (typeof people)[number][0]

/** Fills the interview dialog's own fields; the stage dialog shares them. */
async function fillSlot(
  page: Page,
  slot: { time: string; minutes?: string; interviewer?: string }
) {
  const dialog = page.getByRole('alertdialog')
  await dialog.locator('input[name=stage-time]').fill(slot.time)
  if (slot.minutes) {
    await dialog.locator('input[name=stage-minutes]').fill(slot.minutes)
  }
  if (slot.interviewer) {
    await dialog.getByRole('checkbox', { name: slot.interviewer }).check()
  }
}

test('interviews keep their instant across zones, one interviewer per slot, and private evaluations', async ({
  browser,
  baseURL
}, testInfo) => {
  test.setTimeout(240_000)
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  const db = openLocalD1()
  const ownerContext = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 1000 }
  })
  const phoneContext = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 800 }
  })
  ownerContext.setDefaultTimeout(15_000)
  phoneContext.setDefaultTimeout(15_000)
  const page = await ownerContext.newPage()
  const phone = await phoneContext.newPage()
  const a = `hf-${crypto.randomUUID()}`
  const b = `hf-${crypto.randomUUID()}`
  const karim = `${a}-karim`
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
  try {
    const owner = await registerOwner(db, page, a, testInfo, baseURL)
    const reem = await registerOwner(db, phone, b, testInfo, baseURL)
    await db
      .prepare(
        "UPDATE user SET name='Aya Admin',locale='en',timeZone='Africa/Cairo' WHERE id=?"
      )
      .run(owner)
    await db
      .prepare(
        "UPDATE user SET name='Reem Riyadh',locale='ar',timeZone='Asia/Riyadh' WHERE id=?"
      )
      .run(reem)
    await ownerContext.clearCookies({ name: 'starter_locale' })
    await phoneContext.clearCookies({ name: 'starter_locale' })
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        "INSERT INTO user(id,email,name,createdAt,updatedAt) VALUES(?,?,'Karim Colleague',0,0)"
      ).run(karim, `${karim}@example.com`)
      for (const [id, workspace, title] of [
        [`${a}-job`, a, 'Nile sales'],
        [`${b}-job`, b, 'Other company role']
      ] as const) {
        tx.prepare(
          "INSERT INTO recruitment_jobs(id,workspace_id,title,created_at,updated_at) VALUES(?,?,?,'2026-01-01','2026-01-01')"
        ).run(id, workspace, title)
      }
      for (const [member, user] of [
        [`${a}-reem`, reem],
        [karim, karim]
      ] as const) {
        tx.prepare(
          "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'member')"
        ).run(member, a, user)
        tx.prepare("INSERT INTO recruitment_access VALUES(?,?,'interviewer',?)").run(
          member,
          a,
          `${a}-job`
        )
      }
      for (const [key, name, stage] of people) {
        const id = `${a}-${key}`
        tx.prepare(
          "INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,created_at) VALUES(?,?,?,?,'2026-01-01')"
        ).run(id, a, name, `${key}@example.org`)
        tx.prepare(
          "INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,?,'2026-01-01','2026-01-01')"
        ).run(id, a, `${a}-job`, id, stage)
      }
    })
    /** The interviews of one candidate, as stored. */
    async function stored(key: Key) {
      return db
        .prepare(`SELECT t.starts_at,t.ends_at,t.time_zone,t.round,t.state,t.revision
          FROM recruitment_interviews t
          JOIN recruitment_interview_participants q ON q.interview_id=t.id
          WHERE q.application_id=? ORDER BY t.starts_at`)
        .all(`${a}-${key}`)
    }
    async function events(key: Key) {
      const rows = await db
        .prepare(`SELECT interview_event,scheduled_at FROM recruitment_hiring_activities
          WHERE application_id=? AND kind='interview' ORDER BY rowid`)
        .all(`${a}-${key}`)
      return rows.map((row) => `${row.interview_event} ${row.scheduled_at}`)
    }
    const list = `${recruitmentRoute(a)}?tab=candidates`
    const calendar = `${list}&view=calendar`
    const dialog = page.getByRole('alertdialog')
    const sheet = page.getByRole('dialog')
    const save = dialog.getByRole('button', { name: 'Save interview' })
    async function openProfile(view: Page, name: string) {
      await view.goto(list)
      await waitForHydration(view)
      await view.getByRole('button', { name: `Open ${name}'s profile` }).click()
      await expect(
        view.getByRole('dialog').getByRole('heading', { name })
      ).toBeVisible()
    }
    async function book(view: Page, name: string) {
      await openProfile(view, name)
      await view
        .getByRole('dialog')
        .getByRole('button', { name: 'New interview' })
        .click()
      await expect(
        view.getByRole('alertdialog').getByRole('checkbox', { name })
      ).toBeChecked()
    }

    // 1. A stage move books the interview: 2 pm in Cairo the day before its
    // clocks change is 12:00 UTC.
    await openProfile(page, 'Noor Nile')
    await sheet.getByRole('button', { name: 'Move to Interview' }).click()
    await fillSlot(page, {
      time: '2027-04-29T14:00',
      minutes: '60',
      interviewer: 'Karim Colleague'
    })
    await dialog.getByRole('button', { name: 'Save and move' }).click()
    await expect(dialog).toBeHidden()
    await expect(sheet.locator('[data-interview]')).toContainText('Karim Colleague')
    // WCAG 2.2 2.5.8: the calendar file link is a 24px target.
    const calendarFile = sheet.locator('a[download="interview.ics"]')
    const box = await calendarFile.boundingBox()
    expect(box?.height).toBeGreaterThanOrEqual(24)
    expect(await stored('noor')).toEqual([
      {
        starts_at: '2027-04-29T12:00:00.000Z',
        ends_at: '2027-04-29T13:00:00.000Z',
        time_zone: 'Africa/Cairo',
        round: 1,
        state: 'scheduled',
        revision: 1
      }
    ])

    // 2. The same wall-clock hour a day later is 11:00 UTC: Cairo is on
    // daylight saving, Riyadh never is. Escape books nothing.
    await book(page, 'Omar Oasis')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    expect(await stored('omar')).toEqual([])
    await sheet.getByRole('button', { name: 'New interview' }).focus()
    await page.keyboard.press('Enter')
    await fillSlot(page, { time: '2027-04-30T14:00', interviewer: 'Reem Riyadh' })
    await save.press('Enter')
    await expect(dialog).toBeHidden()
    expect(await stored('omar')).toMatchObject([
      { starts_at: '2027-04-30T11:00:00.000Z', ends_at: '2027-04-30T11:30:00.000Z' }
    ])

    // 3. Karim is taken from 2 to 3 pm: an overlap is refused with the entries
    // kept, and starting as the other one ends is allowed.
    await book(page, 'Lina Lotus')
    await fillSlot(page, { time: '2027-04-29T14:30', interviewer: 'Karim Colleague' })
    await save.click()
    await expect(dialog.getByRole('alert')).toContainText(
      'already has another interview'
    )
    expect(await stored('lina')).toEqual([])
    await fillSlot(page, { time: '2027-04-29T15:00' })
    await save.click()
    await expect(dialog).toBeHidden()
    expect(await stored('lina')).toMatchObject([{ round: 1, state: 'scheduled' }])

    // 4. Two saves at the same moment for the same interviewer: one wins.
    const second = await ownerContext.newPage()
    const slot = { time: '2027-05-03T10:00', interviewer: 'Karim Colleague' }
    await book(page, 'Omar Oasis')
    await fillSlot(page, slot)
    await book(second, 'Sara Sand')
    await fillSlot(second, slot)
    const secondDialog = second.getByRole('alertdialog')
    // oxlint-disable-next-line effect/noNewPromise -- both saves are sent together on purpose
    await Promise.all([
      save.click(),
      secondDialog.getByRole('button', { name: 'Save interview' }).click()
    ])
    await expect
      .poll(async () => {
        const [mine, theirs] = [await dialog.count(), await secondDialog.count()]
        return mine + theirs
      })
      .toBe(1)
    const omarWon = (await dialog.count()) === 0
    const [loser, loserKey, winner]: [Page, Key, string] = omarWon
      ? [second, 'sara', 'Omar Oasis']
      : [page, 'omar', 'Sara Sand']
    await expect(loser.getByRole('alertdialog').getByRole('alert')).toContainText(
      'already has another interview'
    )
    const race = await db
      .prepare(
        "SELECT count(*) AS n FROM recruitment_interviews WHERE workspace_id=? AND starts_at='2027-05-03T07:00:00.000Z'"
      )
      .get(a)
    expect(race).toEqual({ n: 1 })

    // 5. Cancelling the winner frees Karim, and the waiting form then saves.
    const canceller = omarWon ? page : second
    await openProfile(canceller, winner)
    await canceller
      .locator('[data-interview]', { hasText: 'May 3' })
      .getByRole('button', { name: `Cancel the interview with ${winner}` })
      .click()
    const cancelDialog = canceller.getByRole('alertdialog')
    await expect(cancelDialog.getByRole('button', { name: 'Back' })).toBeFocused()
    await cancelDialog.getByLabel('Reason (optional)').fill('Candidate asked')
    await cancelDialog.getByRole('button', { name: 'Confirm cancellation' }).click()
    await expect(cancelDialog).toBeHidden()
    await loser
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Save interview' })
      .click()
    await expect(loser.getByRole('alertdialog')).toBeHidden()
    const retried = await stored(loserKey)
    expect(retried.map((row) => row.starts_at)).toContain('2027-05-03T07:00:00.000Z')

    // 6. A group interview from the calendar: one slot, two candidates.
    await page.clock.setFixedTime(new Date('2027-05-04T08:00:00Z'))
    await page.goto(calendar)
    await waitForHydration(page)
    await page.getByRole('button', { name: 'New interview' }).click()
    await dialog.locator('select[name=interview-job]').selectOption('Nile sales')
    await fillSlot(page, { time: '2027-05-05T09:00', interviewer: 'Aya Admin' })
    await dialog.getByRole('checkbox', { name: 'Noor Nile' }).check()
    await dialog.getByRole('checkbox', { name: 'Lina Lotus' }).check()
    await save.click()
    await expect(dialog).toBeHidden()
    const group = page.locator('[data-day="2027-05-05"] [data-interview]')
    await expect(group).toContainText('Group · 2')
    await expect(group).toContainText('Round 2')
    await page.screenshot({ path: testInfo.outputPath('calendar-en.png') })

    // 7. Rescheduled while a colleague still has the old time open: the newer
    // time stays, the stale save changes nothing, and history keeps both times.
    await second.clock.setFixedTime(new Date('2027-05-04T08:00:00Z'))
    await second.goto(calendar)
    await waitForHydration(second)
    await second
      .locator('[data-day="2027-05-05"]')
      .getByRole('button', { name: /^Edit the interview/ })
      .click()
    await fillSlot(second, { time: '2027-05-06T09:00' })
    await group.getByRole('button', { name: /^Edit the interview/ }).click()
    await expect(dialog.locator('input[name=stage-time]')).toHaveValue(
      '2027-05-05T09:00'
    )
    await fillSlot(page, { time: '2027-05-05T11:00' })
    await save.click()
    await expect(dialog).toBeHidden()
    await secondDialog.getByRole('button', { name: 'Save interview' }).click()
    await expect(secondDialog.getByRole('alert')).toContainText('Nothing was saved')
    expect(await events('lina')).toEqual([
      'booked 2027-04-29T13:00:00.000Z',
      'booked 2027-05-05T06:00:00.000Z',
      'rescheduled 2027-05-05T08:00:00.000Z'
    ])
    await second.close()

    // 8. Criteria for the job and a test result, both entered by the recruiter.
    await page.goto(`${recruitmentRoute(a)}?tab=jobs&job=${a}-job`)
    await waitForHydration(page)
    const criteria = page.getByRole('region', { name: 'Evaluation criteria' })
    await criteria.locator('textarea').fill('Negotiation\nالتواصل')
    await criteria.getByRole('button', { name: 'Save criteria' }).click()
    await expect(criteria.getByRole('status')).toHaveText('Criteria saved.')
    await openProfile(page, 'Omar Oasis')
    const tests = sheet.locator('[data-tests]')
    await tests.getByLabel('Test name').fill('Excel test')
    await tests.getByLabel('Result').fill('21')
    await tests.getByLabel('Maximum').fill('20')
    await tests.getByRole('button', { name: 'Add result' }).click()
    await expect(tests.getByRole('listitem')).toHaveCount(0)
    await tests.getByLabel('Result').fill('17.5')
    await tests.getByRole('button', { name: 'Add result' }).click()
    await expect(tests.getByRole('listitem')).toContainText('17.5 of 20')
    await db
      .prepare(`INSERT INTO recruitment_hiring_activities
        (id,workspace_id,application_id,actor_user_id,kind,details,score,created_at)
        VALUES(?,?,?,?,'feedback','Karim private review',2,'2026-01-02')`)
      .run(crypto.randomUUID(), a, `${a}-omar`, karim)

    // 9. The interviewer, in Arabic at 320px from Riyadh. Both days read in
    // their own zone; Cairo's is added only while the two differ.
    const received: Array<string> = []
    phone.on('response', async (response) => {
      if (response.url().includes('_serverFn')) {
        received.push(await response.text().catch(() => ''))
      }
    })
    await phone.clock.setFixedTime(new Date('2027-04-28T08:00:00Z'))
    await phone.goto(recruitmentRoute(a))
    await waitForHydration(phone)
    const agenda = phone.getByRole('region', { name: 'تقويم المقابلات' })
    const reems = agenda.locator('[data-day="2027-04-30"] [data-interview]')
    await expect(reems).toContainText('Omar Oasis')
    await expect(reems).toContainText('Reem Riyadh')
    await expect(reems.locator('[data-interview-zone]')).toHaveCount(0)
    // Karim's interviews are his: Reem's calendar does not list them.
    await expect(agenda.locator('[data-interview]')).toHaveCount(1)
    await expect(agenda.getByRole('button', { name: 'مقابلة جديدة' })).toHaveCount(0)
    await db
      .prepare(
        'DELETE FROM recruitment_interview_interviewers WHERE member_id=? AND interview_id IN (SELECT id FROM recruitment_interviews WHERE starts_at=?)'
      )
      .run(karim, '2027-04-29T12:00:00.000Z')
    await phone.reload()
    await waitForHydration(phone)
    // Nobody is named on Noor's any more, so everyone on the job sees it.
    const noors = agenda.locator('[data-day="2027-04-29"] [data-interview]')
    const hours = new Intl.DateTimeFormat('ar', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'Asia/Riyadh'
    })
    await expect(noors.locator('time')).toHaveText(
      hours.formatRange(
        new Date('2027-04-29T12:00:00Z'),
        new Date('2027-04-29T13:00:00Z')
      )
    )
    await expect(noors.locator('[data-interview-zone]')).toContainText('Africa/Cairo')
    expect(await horizontalOverflow(phone)).toBeLessThanOrEqual(0)
    await agenda.screenshot({ path: testInfo.outputPath('agenda-ar-320.png') })

    // 10. Reem scores the job's criteria; a colleague's evaluation and the test
    // result never reach her, before or after she submits hers.
    const form = phone.locator('form', { hasText: 'Omar Oasis' })
    await form.getByLabel('Negotiation').selectOption('5')
    await form.getByLabel('التواصل').selectOption('2')
    await form.getByLabel('التقييم').fill('Reem own review')
    await form.getByRole('button', { name: 'تسجيل التقييم' }).click()
    await expect(form.locator('output')).toHaveText('تم الحفظ')
    expect(
      await db
        .prepare(
          'SELECT score,criteria FROM recruitment_hiring_activities WHERE actor_user_id=?'
        )
        .get(reem)
    ).toEqual({
      score: 4,
      criteria: JSON.stringify([
        { label: 'Negotiation', score: 5 },
        { label: 'التواصل', score: 2 }
      ])
    })
    await form.getByRole('button', { name: 'افتح ملف Omar Oasis' }).click()
    const phoneSheet = phone.getByRole('dialog')
    await expect(phoneSheet).toContainText('Reem own review')
    await expect(phoneSheet).toContainText('Negotiation 5/5')
    await expect(phoneSheet.locator('[data-tests]')).toHaveCount(0)
    expect(await horizontalOverflow(phone)).toBeLessThanOrEqual(0)
    await phone.screenshot({ path: testInfo.outputPath('profile-ar-320.png') })
    expect(received.some((body) => body.includes('Reem own review'))).toBe(true)
    for (const secret of ['Karim private review', 'Excel test']) {
      expect(received.some((body) => body.includes(secret))).toBe(false)
    }

    // The criteria change while Reem's form is open: her scores for the old
    // wording are refused and the form shows the new ones.
    await db
      .prepare(
        `UPDATE recruitment_job_criteria SET labels='["Closing"]',revision=2 WHERE job_id=?`
      )
      .run(`${a}-job`)
    await phone.keyboard.press('Escape')
    await form.getByLabel('Negotiation').selectOption('1')
    await form.getByLabel('التواصل').selectOption('1')
    await form.getByLabel('التقييم').fill('Second review')
    await form.getByRole('button', { name: 'تسجيل التقييم' }).click()
    await expect(form.locator('output')).toContainText('ربما تغيّرت المعايير')
    await expect(form.getByLabel('Closing')).toBeVisible()

    // The other company's calendar holds none of this.
    await phone.goto(`${recruitmentRoute(b)}?tab=candidates&view=calendar`)
    await waitForHydration(phone)
    await expect(agenda).toContainText('لا توجد مقابلات في هذه الفترة')

    // 11. A recruiter sees every evaluation. Rejecting Omar cancels what is ahead.
    await page.clock.setFixedTime(new Date())
    await openProfile(page, 'Omar Oasis')
    await expect(sheet).toContainText('Karim private review')
    await expect(sheet).toContainText('Reem own review')
    await sheet.getByRole('button', { name: 'Reject', exact: true }).click()
    await dialog.getByLabel('Rejection reason').selectOption('skills')
    await dialog.getByRole('button', { name: 'Reject Omar Oasis' }).click()
    await expect(dialog).toBeHidden()
    const states = await stored('omar')
    expect(new Set(states.map((row) => row.state))).toEqual(new Set(['cancelled']))
    // The group interview goes on for Noor and Lina.
    expect(await stored('lina')).toMatchObject([
      { state: 'scheduled' },
      { state: 'scheduled', revision: 2 }
    ])

    // 12. A group round that already took place: each candidate has their own
    // attendance, "not recorded" is no answer, and once one is recorded an edit
    // left open elsewhere cannot move or cancel what happened.
    await page.clock.setFixedTime(new Date('2026-12-02T08:00:00Z'))
    await page.goto(calendar)
    await waitForHydration(page)
    await page.getByRole('button', { name: 'New interview' }).click()
    await dialog.locator('select[name=interview-job]').selectOption('Nile sales')
    await fillSlot(page, { time: '2026-12-01T09:00', interviewer: 'Aya Admin' })
    await dialog.getByRole('checkbox', { name: 'Noor Nile' }).check()
    await dialog.getByRole('checkbox', { name: 'Lina Lotus' }).check()
    await save.click()
    await expect(dialog).toBeHidden()
    const past = page.locator('[data-day="2026-12-01"] [data-interview]')
    const attended = past.getByLabel('Did the candidate attend?')
    await expect(attended).toHaveCount(2)
    const waiting = await ownerContext.newPage()
    await waiting.clock.setFixedTime(new Date('2026-12-02T08:00:00Z'))
    await waiting.goto(calendar)
    await waitForHydration(waiting)
    await waiting
      .locator('[data-day="2026-12-01"]')
      .getByRole('button', { name: /^Edit the interview/ })
      .click()
    await fillSlot(waiting, { time: '2026-12-03T09:00' })
    await past.getByLabel(/attend\? Lina Lotus/).selectOption('no')
    await expect(past.getByLabel(/attend\? Lina Lotus/)).toHaveValue('no')
    await expect(past.getByLabel(/attend\? Noor Nile/)).toHaveValue('none')
    await expect(past.getByRole('button', { name: /^Edit the interview/ })).toHaveCount(
      0
    )
    const lateDialog = waiting.getByRole('alertdialog')
    await lateDialog.getByRole('button', { name: 'Save interview' }).click()
    await expect(lateDialog.getByRole('alert')).toContainText('Nothing was saved')
    expect(await stored('noor')).toContainEqual(
      expect.objectContaining({ starts_at: '2026-12-01T07:00:00.000Z', revision: 1 })
    )
    await openProfile(page, 'Lina Lotus')
    await expect(sheet.getByLabel('Did the candidate attend?')).toHaveValue('no')
  } finally {
    await ownerContext.close()
    await phoneContext.close()
    await removeSyntheticCompanies(db, [a, b])
    await db.prepare('DELETE FROM user WHERE id=?').run(karim)
  }
})
