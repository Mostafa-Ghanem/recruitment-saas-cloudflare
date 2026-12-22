import assert from 'node:assert/strict'
import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  horizontalOverflow,
  openLocalD1,
  recruitmentRoute,
  registerOwner,
  removeSyntheticCompanies,
  seedInTransaction,
  waitForHydration
} from './recruitment-fixture'

// Reproduce: pnpm -C apps/web exec playwright test e2e/recruitment-spend.spec.ts --project=chromium --no-deps --workers=1
// Known numbers, May 2026 in Cairo (UTC+3). LinkedIn / Spring Hiring is paid
// EGP 1,000.00 for 1-20 May and EGP 500.50 for 10-31 May, so ten days overlap:
//   five applicants 300.10 each, four qualified 375.13 each, two hired 750.25 each.
// The same campaign also has SAR 200.00 for 1-10 May: three applicants, 66.67 each.

const ZONE = 'Africa/Cairo'
const people: Array<{
  key: string
  at: string
  source: string
  campaign: string
  path: Array<string>
}> = [
  {
    key: 'first',
    // The first instant of 1 May in Cairo.
    at: '2026-04-30T21:00:00.000Z',
    source: 'LinkedIn',
    campaign: 'Spring Hiring',
    path: ['new', 'screening', 'interview', 'offer', 'hired']
  },
  {
    key: 'second',
    at: '2026-05-05T09:00:00.000Z',
    source: ' linkedin',
    campaign: 'spring  hiring',
    // Returned to New and rejected: still qualified, once.
    path: ['new', 'screening', 'new', 'rejected']
  },
  {
    key: 'overlap',
    at: '2026-05-10T09:00:00.000Z',
    source: 'LINKEDIN',
    campaign: 'Spring Hiring ',
    path: ['new', 'screening', 'offer', 'hired']
  },
  {
    key: 'refused',
    at: '2026-05-15T09:00:00.000Z',
    source: 'linkedin',
    campaign: 'Spring Hiring',
    path: ['new', 'rejected']
  },
  {
    key: 'last',
    // The last instant of 31 May in Cairo.
    at: '2026-05-31T20:59:59.999Z',
    source: 'linkedin',
    campaign: 'spring hiring',
    path: ['new', 'screening']
  },
  {
    key: 'late',
    at: '2026-05-31T21:00:00.000Z',
    source: 'linkedin',
    campaign: 'spring hiring',
    path: ['new', 'hired']
  },
  {
    key: 'unpaid',
    at: '2026-05-06T09:00:00.000Z',
    source: 'google',
    campaign: 'brand',
    path: ['new', 'screening']
  },
  // Like an imported application: no campaign source at all.
  {
    key: 'imported',
    at: '2026-05-07T09:00:00.000Z',
    source: '',
    campaign: '',
    path: ['new', 'hired']
  }
]

async function openReport(page: Page, slug: string, name: string) {
  await page.goto(`${recruitmentRoute(slug)}?tab=jobs`)
  await waitForHydration(page)
  const report = page.locator('[data-recruitment-report]')
  await report.getByRole('button', { name }).click()
  await report.locator('input[name=report-from]').fill('2026-05-01')
  await report.locator('input[name=report-to]').fill('2026-05-31')
  return report
}

async function cells(line: Locator) {
  return line.getByRole('cell').allTextContents()
}

/** Fills the spend form from the keyboard's own focus and submits with Enter. */
async function enterSpend(
  costs: Locator,
  add: string,
  values: {
    source: string
    campaign: string
    amount: string
    currency: string
    from: string
    to: string
  }
) {
  await costs.getByRole('button', { name: add, exact: true }).click()
  const form = costs.locator('[data-spend-form]')
  await expect(form.locator('input[name=spend-source]')).toBeFocused()
  await form.locator('input[name=spend-source]').fill(values.source)
  await form.locator('input[name=spend-campaign]').fill(values.campaign)
  await form.locator('select[name=spend-currency]').selectOption(values.currency)
  await form.locator('input[name=spend-from]').fill(values.from)
  await form.locator('input[name=spend-to]').fill(values.to)
  await form.locator('input[name=spend-amount]').fill(values.amount)
  await form.locator('input[name=spend-amount]').press('Enter')
}

test('hand-entered spend gives a cost per applicant, qualified and hire without counting anyone twice', async ({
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
    const recruiter = await registerOwner(db, phone, b, testInfo, baseURL)
    await db
      .prepare("UPDATE user SET locale='en',timeZone=? WHERE id=?")
      .run(ZONE, owner)
    await db
      .prepare("UPDATE user SET locale='ar',timeZone=? WHERE id=?")
      .run(ZONE, recruiter)
    await ownerContext.clearCookies({ name: 'starter_locale' })
    await memberContext.clearCookies({ name: 'starter_locale' })
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'member')"
      ).run(member, a, recruiter)
      tx.prepare("INSERT INTO recruitment_access VALUES(?,?,'recruiter',NULL)").run(
        member,
        a
      )
      // The other company runs the same campaign: neither may see the other's.
      for (const company of [a, b]) {
        tx.prepare(
          "INSERT INTO recruitment_jobs(id,workspace_id,title,created_at,updated_at) VALUES(?,?,'Sales lead','2026-01-01','2026-01-01')"
        ).run(company, company)
        for (const person of people) {
          const id = `${company}-${person.key}`
          tx.prepare(
            'INSERT INTO recruitment_candidates(id,workspace_id,full_name,created_at) VALUES(?,?,?,?)'
          ).run(id, company, `Applicant ${person.key}`, person.at)
          tx.prepare(
            'INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,utm_source,utm_campaign,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)'
          ).run(
            id,
            company,
            company,
            id,
            person.path.at(-1) ?? '',
            person.source,
            person.campaign,
            person.at,
            person.at
          )
          person.path.forEach((stage, index) => {
            tx.prepare(
              'INSERT INTO recruitment_stage_history(id,workspace_id,application_id,from_stage,to_stage,actor_user_id,created_at) VALUES(?,?,?,?,?,?,?)'
            ).run(
              crypto.randomUUID(),
              company,
              id,
              person.path[index - 1] ?? null,
              stage,
              index ? owner : null,
              new Date(Date.parse(person.at) + index * 3_600_000).toISOString()
            )
          })
        }
      }
      tx.prepare(
        `INSERT INTO recruitment_campaign_spend
        (id,workspace_id,source,campaign,currency,amount_minor,starts_on,ends_on,recorded_by_user_id,created_at,updated_at)
        VALUES(?,?,'linkedin','spring hiring','EGP',99900,'2026-05-01','2026-05-31',?,'2026-05-01','2026-05-01')`
      ).run(crypto.randomUUID(), b, recruiter)
    })

    // English: before any entry the cost is missing, not zero.
    const report = await openReport(page, a, 'View report')
    const costs = report.locator('[data-report=costs]')
    await expect(costs).toContainText('No spend recorded in this period.')
    await expect(costs).toContainText('No spend entries yet.')
    const sources = report.locator('[data-report=sources]')
    await expect(sources.getByRole('row', { name: /linkedin/i })).toHaveText(
      /Not recorded$/
    )

    // A zero amount is refused in the form and nothing is stored.
    await enterSpend(costs, 'Add spend', {
      source: 'LinkedIn',
      campaign: 'Spring Hiring',
      amount: '0',
      currency: 'EGP',
      from: '2026-05-01',
      to: '2026-05-20'
    })
    await expect(costs.getByRole('alert')).toContainText('an amount above zero')
    await costs.locator('input[name=spend-amount]').fill('1000')
    await costs.locator('input[name=spend-amount]').press('Enter')
    await expect(costs.getByText('Spend saved.')).toBeVisible()
    await enterSpend(costs, 'Add spend', {
      source: 'linkedin ',
      campaign: 'spring  HIRING',
      amount: '500.50',
      currency: 'EGP',
      from: '2026-05-10',
      to: '2026-05-31'
    })
    await enterSpend(costs, 'Add spend', {
      source: 'LinkedIn',
      campaign: 'Spring Hiring',
      amount: '200',
      currency: 'SAR',
      from: '2026-05-01',
      to: '2026-05-10'
    })
    // Paid, but nobody applied: there is nobody to divide by.
    await enterSpend(costs, 'Add spend', {
      source: 'Wuzzuf',
      campaign: '',
      amount: '75',
      currency: 'SAR',
      from: '2026-05-01',
      to: '2026-05-31'
    })
    const table = costs.getByRole('table')
    await expect(table.getByRole('row')).toHaveCount(4)
    function row(currency: string) {
      return table.getByRole('row', { name: /linkedin/i }).filter({ hasText: currency })
    }
    await expect(row('EGP')).toContainText('1,500.50 EGP')
    expect(await cells(row('EGP'))).toEqual([
      'Spring Hiring',
      '1,500.50 EGP',
      'May 1, 2026 – May 31, 2026',
      '5',
      '300.10 EGP',
      '4',
      '375.13 EGP',
      '2',
      '750.25 EGP'
    ])
    expect(await cells(row('SAR'))).toEqual([
      'Spring Hiring',
      '200.00 SAR',
      'May 1, 2026 – May 10, 2026',
      '3',
      '66.67 SAR',
      '3',
      '66.67 SAR',
      '2',
      '100.00 SAR'
    ])
    expect(await cells(table.getByRole('row', { name: /Wuzzuf/ }))).toEqual([
      'No campaign name',
      '75.00 SAR',
      'May 1, 2026 – May 31, 2026',
      '0',
      'No data',
      '0',
      'No data',
      '0',
      'No data'
    ])
    await expect(costs).toContainText('reached Screening or a later stage')

    // A campaign without spend says so; an imported application has no source.
    await expect(sources.getByRole('row', { name: /linkedin/i })).toHaveText(
      /Recorded$/
    )
    await expect(sources.getByRole('row', { name: /google/ })).toHaveText(
      /Not recorded$/
    )
    await expect(sources.getByRole('row', { name: 'No source recorded' })).toHaveText(
      /—$/
    )

    // The period picks whole entries; a job filter has no cost to show.
    await report.locator('input[name=report-from]').fill('2026-05-21')
    await expect(row('EGP')).toContainText('500.50 EGP')
    const later = await cells(row('EGP'))
    expect(later.slice(1, 5)).toEqual([
      '500.50 EGP',
      'May 10, 2026 – May 31, 2026',
      '3',
      '166.83 EGP'
    ])
    await expect(row('SAR')).toHaveCount(0)
    await report.locator('input[name=report-from]').fill('2026-05-01')
    await report.locator('select[name=report-job]').selectOption(a)
    await expect(costs).toContainText('not for a job')
    await expect(costs.getByRole('table')).toHaveCount(0)
    await report.locator('select[name=report-job]').selectOption('')
    await report.screenshot({ path: testInfo.outputPath('spend-en.png') })

    // Arabic at 320px: the recruiter corrects an entry the owner changes first.
    const arabic = await openReport(phone, a, 'عرض التقرير')
    const arabicCosts = arabic.locator('[data-report=costs]')
    await expect(arabicCosts.getByRole('table')).toContainText('300.10 EGP')
    const riyals = arabicCosts.getByRole('listitem').filter({ hasText: '200.00 SAR' })
    await riyals.getByRole('button', { name: 'تعديل' }).click()
    await db
      .prepare(
        'UPDATE recruitment_campaign_spend SET amount_minor=30000,revision=revision+1 WHERE workspace_id=? AND amount_minor=20000'
      )
      .run(a)
    await arabicCosts.locator('input[name=spend-amount]').fill('999')
    await arabicCosts.getByRole('button', { name: 'حفظ الإنفاق' }).click()
    await expect(arabicCosts.getByRole('alert')).toContainText('فلم يُحفظ شيء')
    const changed = arabicCosts.getByRole('listitem').filter({ hasText: '300.00 SAR' })
    await expect(changed).toBeVisible()
    expect(await horizontalOverflow(phone)).toBeLessThanOrEqual(0)
    await arabicCosts.screenshot({ path: testInfo.outputPath('spend-ar-320.png') })
    await arabicCosts
      .locator('[data-spend-form]')
      .getByRole('button', { name: 'إلغاء' })
      .click()
    await changed.getByRole('button', { name: 'تعديل' }).click()
    await arabicCosts.locator('input[name=spend-amount]').fill('150')
    await arabicCosts.getByRole('button', { name: 'حفظ الإنفاق' }).click()
    await expect(arabicCosts.getByRole('table')).toContainText('50.00 SAR')

    // Deleting asks once more, and removes only this company's entry.
    const fixed = arabicCosts.getByRole('listitem').filter({ hasText: '150.00 SAR' })
    await fixed.getByRole('button', { name: 'حذف' }).click()
    await fixed.getByRole('button', { name: 'تأكيد الحذف' }).click()
    await expect(fixed).toHaveCount(0)
    async function stored(company: string) {
      const rows = await db
        .prepare(
          'SELECT amount_minor FROM recruitment_campaign_spend WHERE workspace_id=? ORDER BY amount_minor'
        )
        .all(company)
      return rows.map((entry) => entry.amount_minor)
    }
    expect(await stored(a)).toEqual([7500, 50_050, 100_000])
    expect(await stored(b)).toEqual([99_900])

    // Access reduced to one job with the form open: the server refuses the write.
    await arabicCosts.getByRole('button', { name: 'إضافة إنفاق' }).click()
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        "UPDATE recruitment_access SET permission='manager',job_id=? WHERE member_id=?"
      ).run(a, member)
    })
    await arabicCosts.locator('input[name=spend-source]').fill('x')
    await arabicCosts.locator('input[name=spend-amount]').fill('1')
    await arabicCosts.locator('input[name=spend-from]').fill('2026-05-01')
    await arabicCosts.locator('input[name=spend-to]').fill('2026-05-02')
    await arabicCosts.getByRole('button', { name: 'حفظ الإنفاق' }).click()
    await expect(arabicCosts.getByText('تعذر الحفظ. لم يتغير شيء.')).toBeVisible()
    expect(await stored(a)).toHaveLength(3)
  } finally {
    await ownerContext.close()
    await memberContext.close()
    await removeSyntheticCompanies(db, [a, b])
  }
})
