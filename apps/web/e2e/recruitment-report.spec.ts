import assert from 'node:assert/strict'
import { expect, test, type Page } from '@playwright/test'
import {
  bookSeededInterviews,
  horizontalOverflow,
  openLocalD1,
  recruitmentRoute,
  registerOwner,
  removeSyntheticCompanies,
  seedInTransaction,
  waitForHydration,
  type Transaction
} from './recruitment-fixture'

// Reproduce: pnpm -C apps/web exec playwright test e2e/recruitment-report.spec.ts --project=chromium --no-deps --workers=1
// Known events for May 2026 in Cairo (UTC+3), so every figure below is exact:
//   return   hired; screening twice (2 + 3 days) and interview twice (1 + 1 day)
//   waiting  in screening now; submitted at the first instant of 1 May in Cairo
//   refused  three days new, one day in screening, then rejected
//   old      no stage history; its offer was declined
//   before / after  one instant outside May on each side

const ZONE = 'Africa/Cairo'
type Move = [stage: string, at: string, actor: string | null]

function day(date: number, hour = 9) {
  return new Date(Date.UTC(2026, 4, date, hour)).toISOString()
}

async function openReport(page: Page, slug: string, name: string) {
  await page.goto(`${recruitmentRoute(slug)}?tab=jobs`)
  await waitForHydration(page)
  const report = page.locator('[data-recruitment-report]')
  await report.getByRole('button', { name }).focus()
  await page.keyboard.press('Enter')
  await report.locator('input[name=report-from]').fill('2026-05-01')
  await report.locator('input[name=report-to]').fill('2026-05-31')
  return report
}

test('the report counts each application once, sums its visits and never guesses missing data', async ({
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
    const owner = await registerOwner(db, page, a, testInfo, baseURL)
    const colleague = await registerOwner(db, phone, b, testInfo, baseURL)
    await db
      .prepare("UPDATE user SET name='Omar Owner',locale='en',timeZone=? WHERE id=?")
      .run(ZONE, owner)
    await db
      .prepare(
        "UPDATE user SET name='Rana Recruiter',locale='ar',timeZone=? WHERE id=?"
      )
      .run(ZONE, colleague)
    await ownerContext.clearCookies({ name: 'starter_locale' })
    await memberContext.clearCookies({ name: 'starter_locale' })

    function application(
      tx: Transaction,
      company: string,
      key: string,
      details: {
        job: string
        created: string
        source: string
        campaign: string
        moves: Array<Move>
        stage: string
      }
    ) {
      const id = `${company}-${key}`
      tx.prepare(
        'INSERT INTO recruitment_candidates(id,workspace_id,full_name,created_at) VALUES(?,?,?,?)'
      ).run(id, company, `Applicant ${key}`, details.created)
      tx.prepare(
        'INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,utm_source,utm_campaign,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)'
      ).run(
        id,
        company,
        details.job,
        id,
        details.stage,
        details.source,
        details.campaign,
        details.created,
        details.created
      )
      details.moves.forEach(([stage, at, actor], index) => {
        tx.prepare(
          'INSERT INTO recruitment_stage_history(id,workspace_id,application_id,from_stage,to_stage,actor_user_id,created_at) VALUES(?,?,?,?,?,?,?)'
        ).run(
          crypto.randomUUID(),
          company,
          id,
          details.moves[index - 1]?.[0] ?? null,
          stage,
          actor,
          at
        )
      })
    }
    function activity(
      tx: Transaction,
      key: string,
      [kind, actor, at, scheduled, status]: [
        string,
        string,
        string,
        string | null,
        string | null
      ]
    ) {
      tx.prepare(
        'INSERT INTO recruitment_hiring_activities(id,workspace_id,application_id,actor_user_id,kind,details,scheduled_at,offer_status,created_at) VALUES(?,?,?,?,?,?,?,?,?)'
      ).run(
        crypto.randomUUID(),
        a,
        `${a}-${key}`,
        actor,
        kind,
        `${kind} ${at}`,
        scheduled,
        status,
        at
      )
    }
    const firstInstant = '2026-04-30T21:00:00.000Z'
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'admin')"
      ).run(member, a, colleague)
      for (const [id, company, title] of [
        [`${a}-sales`, a, 'Sales lead'],
        [`${a}-design`, a, 'مصمم'],
        [`${b}-sales`, b, 'Other company job']
      ] as const) {
        tx.prepare(
          "INSERT INTO recruitment_jobs(id,workspace_id,title,created_at,updated_at) VALUES(?,?,?,'2026-01-01','2026-01-01')"
        ).run(id, company, title)
      }
      application(tx, a, 'return', {
        job: `${a}-sales`,
        created: day(10),
        source: 'LinkedIn',
        campaign: 'Spring Hiring',
        stage: 'hired',
        moves: [
          ['new', day(10), null],
          ['screening', day(11), owner],
          ['interview', day(13), owner],
          ['screening', day(14), owner],
          ['interview', day(17), owner],
          ['offer', day(18), owner],
          ['hired', day(20), owner]
        ]
      })
      application(tx, a, 'waiting', {
        job: `${a}-sales`,
        created: firstInstant,
        source: ' linkedin ',
        campaign: 'spring   hiring',
        stage: 'screening',
        moves: [
          ['new', firstInstant, null],
          ['screening', '2026-05-01T21:00:00.000Z', colleague]
        ]
      })
      application(tx, a, 'refused', {
        job: `${a}-sales`,
        created: day(12),
        source: '',
        campaign: '',
        stage: 'rejected',
        moves: [
          ['new', day(12), owner],
          ['screening', day(15), owner],
          ['rejected', day(16), owner]
        ]
      })
      application(tx, a, 'old', {
        job: `${a}-design`,
        created: day(15),
        source: 'google',
        campaign: 'brand',
        stage: 'offer',
        moves: []
      })
      for (const [key, at] of [
        ['before', '2026-04-30T20:59:59.999Z'],
        ['after', '2026-05-31T21:00:00.000Z']
      ] as const) {
        application(tx, a, key, {
          job: `${a}-sales`,
          created: at,
          source: 'linkedin',
          campaign: 'spring hiring',
          stage: 'hired',
          moves: [['hired', at, owner]]
        })
      }
      application(tx, b, 'other', {
        job: `${b}-sales`,
        created: day(12),
        source: 'linkedin',
        campaign: 'spring hiring',
        stage: 'hired',
        moves: [['hired', day(12), colleague]]
      })
      activity(tx, 'return', ['interview', owner, day(13, 10), day(13, 11), null])
      activity(tx, 'return', ['interview', owner, day(17, 10), day(17, 11), null])
      activity(tx, 'return', ['offer', owner, day(18, 10), null, 'sent'])
      activity(tx, 'return', ['offer', 'candidate:x', day(19), null, 'accepted'])
      activity(tx, 'old', ['interview', owner, day(17), day(18), null])
      activity(tx, 'old', ['offer', owner, day(19), null, 'declined'])
      activity(tx, 'waiting', [
        'interview',
        colleague,
        day(3),
        new Date(Date.now() + 2 * 86_400_000).toISOString(),
        null
      ])
      activity(tx, 'refused', ['interview', colleague, day(15, 12), day(15, 14), null])
      bookSeededInterviews(tx)
      // One was cancelled and one moved: neither is another interview.
      tx.prepare(
        "UPDATE recruitment_interviews SET state='cancelled' WHERE workspace_id=? AND starts_at=?"
      ).run(a, day(15, 14))
      tx.prepare(
        `INSERT INTO recruitment_hiring_activities
        (id,workspace_id,application_id,actor_user_id,kind,details,scheduled_at,interview_id,interview_event,created_at)
        SELECT ?,workspace_id,application_id,actor_user_id,kind,details,scheduled_at,interview_id,'rescheduled',created_at
        FROM recruitment_hiring_activities WHERE workspace_id=? AND scheduled_at=?`
      ).run(crypto.randomUUID(), a, day(17, 11))
      // Half a day after "waiting" was submitted, before its first move.
      tx.prepare(
        "INSERT INTO recruitment_contact_attempts(id,workspace_id,application_id,actor_user_id,channel,outcome,created_at) VALUES(?,?,?,?,'phone','reached','2026-05-01T09:00:00.000Z')"
      ).run(crypto.randomUUID(), a, `${a}-waiting`, colleague)
    })

    // English, owner: exact figures, with the sample beside every rate.
    const report = await openReport(page, a, 'View report')
    function step(key: string) {
      return report.locator(`[data-step=${key}]`)
    }
    await expect(step('new')).toContainText('100% (3 of 3)')
    await expect(step('screening')).toContainText('100% (3 of 3)')
    for (const key of ['shortlisted', 'interview', 'offer', 'hired']) {
      // oxlint-disable-next-line no-await-in-loop -- one step after another
      await expect(step(key)).toContainText('33.3% (1 of 3)')
    }
    const funnel = report.locator('[data-report=funnel]')
    await expect(funnel).toContainText('left out of conversion and time: 1')
    await expect(funnel).toContainText('Hired 1 · Rejected 1 · Withdrawn 0')
    const durations = report.locator('[data-report=durations]')
    function time(stage: string) {
      return durations.getByRole('row', { name: new RegExp(`^${stage}`) })
    }
    await expect(time('New')).toHaveText(/1\.7 days\s*3\s*0$/)
    await expect(time('Screening')).toHaveText(/3 days\s*2\s*1$/)
    await expect(time('Shortlisted')).toHaveText(/No data\s*0\s*0$/)
    await expect(time('Interview')).toHaveText(/2 days\s*1\s*0$/)
    await expect(time('Offer')).toHaveText(/2 days\s*1\s*0$/)
    await expect(durations).toContainText('1.6 days (Sample: 4)')
    await expect(durations).toContainText('10 days (Sample: 1)')
    const interviews = report.locator('[data-report=interviews]')
    await expect(interviews).toContainText('No data')
    await expect(interviews).toContainText('Not recorded: 3')
    await expect(interviews).toContainText('Upcoming: 1')
    await expect(report.locator('[data-report=offers]')).toContainText('50% (1 of 2)')

    // Spellings of one campaign are one row; no source is named as such.
    const sources = report.locator('[data-report=sources]')
    await expect(sources.getByRole('row')).toHaveCount(4)
    await expect(sources.getByRole('row', { name: /linkedin/i })).toHaveText(
      /2\s*0\s*0\s*1\s*50\.0%Not recorded$/
    )
    await expect(sources.getByRole('row', { name: 'No source recorded' })).toHaveText(
      /1\s*0\s*1\s*0\s*0\.0%—$/
    )

    const team = report.locator('[data-report=team]')
    await expect(team.getByRole('row', { name: /^Omar Owner/ })).toHaveText(
      /Omar Owner\s*3\s*8\s*0\s*3\s*0\s*1$/
    )
    await expect(team.getByRole('row', { name: /^Rana Recruiter/ })).toHaveText(
      /Rana Recruiter\s*2\s*1\s*1\s*2\s*0\s*0$/
    )
    await expect(team.getByRole('row')).toHaveCount(3)

    // Filters: one source, then a job whose only application has no history.
    const source = report.locator('select[name=report-source]')
    await expect(source.locator('option')).toHaveCount(4)
    await source.selectOption('=linkedin')
    await expect(step('hired')).toContainText('50% (1 of 2)')
    await source.selectOption('=')
    await expect(step('hired')).toContainText('0% (0 of 1)')
    await source.selectOption('')
    await report.locator('select[name=report-job]').selectOption(`${a}-design`)
    await expect(step('hired')).toContainText('No data')
    await expect(report.locator('[data-report=offers]')).toContainText('0% (0 of 1)')
    await report.locator('select[name=report-job]').selectOption('')
    await report.locator('input[name=report-from]').fill('2026-06-30')
    await expect(report.getByRole('alert')).toContainText('one day to one year')
    await report.locator('input[name=report-to]').fill('2026-07-31')
    await expect(report.getByText('No applications in this period.')).toBeVisible()
    await report.locator('input[name=report-from]').fill('2026-05-01')
    await report.locator('input[name=report-to]').fill('2026-05-31')

    // Arabic at 320px: the second administrator records who came.
    await phone.goto(`${recruitmentRoute(a)}?tab=candidates`)
    await waitForHydration(phone)
    const card = phone.getByRole('article').filter({ hasText: 'Applicant return' })
    await card.getByRole('button', { name: 'متابعة طلب التوظيف' }).click()
    const attendance = card.getByLabel('هل حضر المرشح؟')
    await expect(attendance).toHaveCount(2)
    await expect(attendance.nth(1)).toHaveValue('none')
    await attendance.nth(1).selectOption('yes')
    await expect(attendance.nth(1)).toHaveValue('yes')
    // A colleague answered the other one meanwhile: theirs stays.
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        `INSERT INTO recruitment_interview_attendance
        SELECT id,workspace_id,0,?,'2026-05-13' FROM recruitment_hiring_activities
        WHERE workspace_id=? AND scheduled_at=?`
      ).run(owner, a, day(13, 11))
    })
    await attendance.first().selectOption('yes')
    await expect(card.getByRole('alert')).toContainText('سجّل زميل نتيجة أخرى')
    await expect(attendance.first()).toHaveValue('no')
    expect(
      await db
        .prepare(
          'SELECT attended FROM recruitment_interview_attendance WHERE workspace_id=? ORDER BY attended'
        )
        .all(a)
    ).toMatchObject([{ attended: 0 }, { attended: 1 }])
    expect(await horizontalOverflow(phone)).toBeLessThanOrEqual(0)

    const arabic = await openReport(phone, a, 'عرض التقرير')
    await expect(arabic.locator('[data-report=interviews]')).toContainText(
      '50% (1 من 2)'
    )
    await expect(arabic.locator('[data-report=interviews]')).toContainText(
      'غير مسجل: 1'
    )
    await expect(arabic.locator('[data-report=team]')).toContainText('Omar Owner')
    expect(await horizontalOverflow(phone)).toBeLessThanOrEqual(0)
    await arabic.scrollIntoViewIfNeeded()
    await phone.screenshot({ path: testInfo.outputPath('report-ar-320.png') })
    await arabic.screenshot({ path: testInfo.outputPath('report-ar-full.png') })
    await report.screenshot({ path: testInfo.outputPath('report-en-full.png') })

    // Demoted to recruiter with the report open: the server refuses the names.
    await seedInTransaction(db, (tx) => {
      tx.prepare("UPDATE workspace_members SET role='member' WHERE id=?").run(member)
      tx.prepare("INSERT INTO recruitment_access VALUES(?,?,'recruiter',NULL)").run(
        member,
        a
      )
    })
    await arabic.locator('select[name=report-source]').selectOption('=linkedin')
    await expect(arabic.locator('[data-report=team]').getByRole('alert')).toBeVisible()
    await expect(arabic.locator('[data-report=team]')).not.toContainText('Omar Owner')
    await expect(arabic.locator('[data-step=hired]')).toContainText('50% (1 من 2)')
    const asRecruiter = await openReport(phone, a, 'عرض التقرير')
    await expect(asRecruiter.locator('[data-step=hired]')).toContainText('33.3%')
    await expect(asRecruiter.locator('[data-report=team]')).toHaveCount(0)

    // A manager is refused by the server, and has no such screen.
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        "UPDATE recruitment_access SET permission='manager',job_id=? WHERE member_id=?"
      ).run(`${a}-sales`, member)
    })
    await asRecruiter.locator('select[name=report-source]').selectOption('=linkedin')
    await expect(asRecruiter.getByText('تعذر تحميل التقرير.')).toBeVisible()
    await expect(asRecruiter.locator('[data-step]')).toHaveCount(0)
    await phone.goto(recruitmentRoute(a))
    await waitForHydration(phone)
    await expect(phone.locator('[data-recruitment-report]')).toHaveCount(0)
  } finally {
    await ownerContext.close()
    await memberContext.close()
    await removeSyntheticCompanies(db, [a, b])
  }
})
