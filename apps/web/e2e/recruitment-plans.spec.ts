import assert from 'node:assert/strict'
import { expect, test, type Page, type Request } from '@playwright/test'
import { Effect } from 'effect'
import {
  horizontalOverflow,
  openLocalD1,
  recruitmentRoute,
  registerOwner,
  removeSyntheticCompanies,
  seedInTransaction,
  waitForHydration,
  type TestDatabase,
  type Transaction
} from './recruitment-fixture.ts'

// Plan ceilings in recruitment, checked against the compiled Worker and D1.
// The ceilings are PLACEHOLDERS (Starter: 10 jobs not closed, 500 candidates).
// No payment provider is configured: the upgrade is an operator trial row and
// the downgrade is its deadline passing.
//
// Failures looked for: a create, reopen, request-to-job, manual add, import or
// public application passes the ceiling; concurrent requests share one slot; a
// downgrade deletes or hides records; another company spends or reads a slot.
//
// Reproduce (team app):
//   pnpm -C apps/web exec playwright test e2e/recruitment-plans.spec.ts --project=chromium --no-deps --workers=1
// Reproduce (also the public form, with Turnstile configured):
//   RECRUITMENT_PUBLIC_APPLY_ENABLED=true TURNSTILE_SITE_KEY=test-site TURNSTILE_SECRET_KEY=test-secret \
//   NODE_OPTIONS="--import $PWD/apps/web/e2e/provider-stub.mjs" \
//   pnpm -C apps/web exec playwright test e2e/recruitment-plans.spec.ts --project=chromium --no-deps --workers=1

const configured = process.env.RECRUITMENT_PUBLIC_APPLY_ENABLED === 'true'
const stamp = '2026-01-01T00:00:00.000Z'
const FULL_JOBS = 'allows at most 10'
const FULL_PEOPLE = 'allows at most 500'

function addCandidates(tx: Transaction, company: string, from: number, to: number) {
  tx.prepare(`WITH RECURSIVE n(i) AS (SELECT CAST(? AS INTEGER) UNION ALL SELECT i+1 FROM n WHERE i<?)
    INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,phone,created_at)
    SELECT ?||'-c'||i,?,'Synthetic '||i,'c'||i||'@example.org','',? FROM n`).run(
    from,
    to,
    company,
    company,
    stamp
  )
}

async function totals(db: TestDatabase, company: string) {
  const row = await db
    .prepare(`SELECT
      (SELECT count(*) FROM recruitment_jobs WHERE workspace_id=?1) AS jobs,
      (SELECT count(*) FROM recruitment_jobs WHERE workspace_id=?1 AND status<>'closed') AS open,
      (SELECT count(*) FROM recruitment_candidates WHERE workspace_id=?1) AS people,
      (SELECT count(*) FROM recruitment_applications WHERE workspace_id=?1) AS applications`)
    .get(company)
  return {
    jobs: Number(row?.['jobs']),
    open: Number(row?.['open']),
    people: Number(row?.['people']),
    applications: Number(row?.['applications'])
  }
}

/** The server function call a UI action sends, to replay it. */
async function capture(page: Page, marker: string, act: () => Promise<void>) {
  const sent = page.waitForRequest(
    (request) =>
      request.url().includes('/_serverFn/') &&
      (request.postData() ?? '').includes(marker)
  )
  await act()
  return sent
}

async function replay(
  page: Page,
  original: Request,
  change: (body: string) => string,
  headers: Record<string, string> = {}
) {
  const sent = await original.allHeaders()
  const cookies = await page.context().cookies()
  const response = await page.request.post(original.url(), {
    headers: {
      ...sent,
      cookie: cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join('; '),
      ...headers
    },
    data: change(original.postData() ?? '')
  })
  return response.text()
}

/** Turns the captured "add candidate" request into another person. */
function person(n: string) {
  return (body: string) =>
    body
      .replace('Extra Person', `Parallel ${n}`)
      .replace('extra@example.org', `parallel-${n}@example.org`)
}

/** Sends every request at once. */
function atOnce<A>(items: ReadonlyArray<string>, send: (item: string) => Promise<A>) {
  return Effect.runPromise(
    Effect.forEach(items, (item) => Effect.promise(() => send(item)), {
      concurrency: 'unbounded'
    })
  )
}

async function openJobsTab(page: Page, company: string) {
  await page.goto(`${recruitmentRoute(company)}?tab=jobs`)
  await waitForHydration(page)
}

async function newJob(page: Page, title: string) {
  await page.getByRole('button', { name: 'New job' }).first().click()
  await page.locator('input[name=job-title]').fill(title)
  await page.locator('dialog button[type=submit]').click()
}

async function newCandidate(page: Page, job: string, name: string, email: string) {
  await page.getByRole('button', { name: 'Add candidate', exact: true }).first().click()
  await page.locator('input[name=candidate-name]').fill(name)
  await page.locator('select[name=candidate-job]').selectOption(job)
  await page.locator('input[name=candidate-email]').fill(email)
  await page.locator('dialog button[type=submit]').click()
}

async function closeDialog(page: Page) {
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog[open]')).toHaveCount(0)
}

test('plan ceilings block new records on every path and delete nothing', async ({
  browser,
  baseURL
}, testInfo) => {
  test.setTimeout(240_000)
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  const db = openLocalD1()
  const ownerContext = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 }
  })
  const otherContext = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 800 }
  })
  const visitorContext = await browser.newContext({
    baseURL,
    locale: 'ar-EG',
    extraHTTPHeaders: { 'cf-connecting-ip': '203.0.113.90' }
  })
  await visitorContext.addCookies([
    { name: 'starter_locale', value: 'ar', url: baseURL }
  ])
  await visitorContext.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `window.turnstile={ready:(f)=>f(),render:(_,o)=>{setTimeout(()=>o.callback('ok'),50);window.__o=o;return 'w'},
        reset:()=>setTimeout(()=>window.__o.callback('ok'),50),remove(){},getResponse:()=>'ok',isExpired:()=>false,execute(){}};
        window.onloadTurnstileCallback&&window.onloadTurnstileCallback()`
    })
  )
  const page = await ownerContext.newPage()
  const phone = await otherContext.newPage()
  const a = `hf-${crypto.randomUUID()}`
  const b = `hf-${crypto.randomUUID()}`
  async function trial(end: string) {
    await db
      .prepare(`INSERT INTO workspace_subscriptions(workspace_id,stripe_customer_id,status,
        subscribed_plan_id,trial_end,updated_at) VALUES(?,?,'trialing','team',?,?)
        ON CONFLICT(workspace_id) DO UPDATE SET trial_end=excluded.trial_end`)
      .run(a, `cus_${a}`, end, stamp)
  }
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
  try {
    await registerOwner(db, page, a, testInfo, baseURL)
    await registerOwner(db, phone, b, testInfo, baseURL)
    await db
      .prepare("UPDATE user SET locale='en' WHERE email=?")
      .run(`${a}@example.com`)
    await db
      .prepare("UPDATE user SET locale='ar' WHERE email=?")
      .run(`${b}@example.com`)
    await ownerContext.clearCookies({ name: 'starter_locale' })
    await otherContext.clearCookies({ name: 'starter_locale' })
    await seedInTransaction(db, (tx) => {
      // Ten openings that count, one closed one that does not.
      for (let i = 1; i <= 11; i += 1) {
        let status = i === 1 ? 'published' : 'draft'
        if (i === 11) {
          status = 'closed'
        }
        tx.prepare(
          `INSERT INTO recruitment_jobs(id,workspace_id,title,description,location,status,created_at,updated_at)
           VALUES(?,?,?,?,'Cairo',?,?,?)`
        ).run(`${a}-j${i}`, a, `Role ${i}`, 'x'.repeat(90), status, stamp, stamp)
      }
      tx.prepare(
        `INSERT INTO recruitment_requisitions(id,workspace_id,title,headcount,status,created_at,updated_at)
         VALUES(?,?,'Approved request',1,'approved',?,?)`
      ).run(`${a}-req`, a, stamp, stamp)
      addCandidates(tx, a, 1, 500)
    })
    const atLimit = await totals(db, a)

    // Starter, full: visible, and every UI creation path is refused.
    await openJobsTab(page, a)
    const panel = page.getByRole('region', { name: 'Company plan' })
    await expect(panel).toContainText('10 of 10')
    await expect(panel).toContainText('500 of 500')
    await expect(panel).toContainText('placeholders')
    await newJob(page, 'Refused role')
    await expect(page.getByRole('alert').first()).toContainText(FULL_JOBS)
    await closeDialog(page)
    await newCandidate(page, `${a}-j1`, 'Refused Person', 'refused@example.org')
    await expect(page.getByRole('alert').first()).toContainText(FULL_PEOPLE)
    await closeDialog(page)
    await page.getByRole('button', { name: 'View requests' }).click()
    await page.getByRole('button', { name: 'Create job' }).click()
    await expect(page.getByText(FULL_JOBS).last()).toBeVisible()
    expect(await totals(db, a)).toEqual(atLimit)

    // Upgrade: the same actions pass, and their requests are kept for replay.
    await trial('2099-01-01T00:00:00.000Z')
    await openJobsTab(page, a)
    await expect(panel).toContainText('No limit')
    const createJob = await capture(page, 'Extra role', () =>
      newJob(page, 'Extra role')
    )
    await expect(page.locator('dialog[open]')).toHaveCount(0)
    await openJobsTab(page, a)
    const addPerson = await capture(page, 'Extra Person', () =>
      newCandidate(page, `${a}-j1`, 'Extra Person', 'extra@example.org')
    )
    await expect(page.locator('dialog[open]')).toHaveCount(0)

    // Downgrade by the trial ending: over both ceilings, nothing is lost.
    const upgraded = await totals(db, a)
    expect(upgraded).toMatchObject({ open: 11, people: 501 })
    await trial('2020-01-01T00:00:00.000Z')
    await openJobsTab(page, a)
    await expect(panel).toContainText('11 of 10')
    await expect(panel).toContainText('501 of 500')
    await expect(page.getByText('Extra role').first()).toBeVisible()
    expect(await replay(page, createJob, (body) => body)).toContain('plan_limit')
    expect(await replay(page, addPerson, person('over'))).toContain('plan_limit')
    expect(await totals(db, a)).toEqual(upgraded)
    // Another company's administrator cannot create here with a copied request.
    expect(await replay(phone, addPerson, person('foreign'))).not.toContain(
      'alreadyExists'
    )
    expect(await totals(db, a)).toEqual(upgraded)

    // Two free candidate slots and one free job slot, six requests each at once.
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        "DELETE FROM recruitment_candidates WHERE workspace_id=? AND id IN (?||'-c1',?||'-c2',?||'-c3')"
      ).run(a, a, a, a)
      tx.prepare(
        "UPDATE recruitment_jobs SET status='closed' WHERE workspace_id=? AND id IN (?||'-j2',?||'-j3')"
      ).run(a, a, a)
    })
    const six = ['1', '2', '3', '4', '5', '6']
    await atOnce(six, (n) => replay(page, addPerson, person(n)))
    expect(await totals(db, a)).toMatchObject({ people: 500 })
    await atOnce(six, () => replay(page, createJob, (body) => body))
    expect(await totals(db, a)).toMatchObject({ open: 10 })

    // Reopening takes a slot too; closing and publishing a draft never need one.
    await page.goto(`${recruitmentRoute(a)}?tab=jobs&job=${a}-j4`)
    await waitForHydration(page)
    const publish = await capture(page, `${a}-j4`, () =>
      page.getByRole('button', { name: 'Publish job' }).click()
    )
    await expect
      .poll(async () =>
        db.prepare('SELECT status FROM recruitment_jobs WHERE id=?').get(`${a}-j4`)
      )
      .toMatchObject({ status: 'published' })
    expect(
      await replay(page, publish, (body) => body.replace(`${a}-j4`, `${a}-j11`))
    ).toContain('plan_limit')
    expect(await totals(db, a)).toMatchObject({ open: 10 })

    // Import with one free slot: one row enters, the rest and its repeat do not.
    await db.prepare('DELETE FROM recruitment_candidates WHERE id=?').run(`${a}-c4`)
    await page.goto(`${recruitmentRoute(a)}?tab=candidates`)
    await waitForHydration(page)
    await page.getByRole('button', { name: 'Import from Excel or CSV' }).click()
    await page.locator('select[name=import-job]').selectOption(`${a}-j1`)
    await page.locator('input[name=import-file]').setInputFiles({
      name: 'people.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        [
          'Name,Phone,Email',
          'First Row,,first@example.org',
          'Second Row,,second@example.org',
          'Third Row,,third@example.org',
          'Second Row,,second@example.org',
          'Synthetic 9,,c9@example.org'
        ].join('\n')
      )
    })
    await page.getByRole('button', { name: 'Check rows' }).click()
    const before = await totals(db, a)
    await page.getByRole('button', { name: /^Add candidates/ }).click()
    await expect(page.locator('[data-import-count=added] dd')).toHaveText('2')
    await expect(page.getByText('reached its candidate limit').first()).toBeVisible()
    expect(await totals(db, a)).toMatchObject({
      people: 500,
      applications: before.applications + 2
    })

    // The other company has its own count, in Arabic at 320px.
    await openJobsTab(phone, b)
    const own = phone.getByRole('region', { name: 'خطة الشركة' })
    await expect(own).toContainText('0 من 10')
    await expect(own).toContainText('0 من 500')
    expect(await horizontalOverflow(phone)).toBeLessThanOrEqual(0)
    await own.screenshot({ path: testInfo.outputPath('plan-ar-320.png') })

    if (!configured) {
      return
    }
    // The public form: one free slot, then concurrent applicants.
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        "DELETE FROM recruitment_candidates WHERE workspace_id=? AND id IN (?||'-c5',?||'-c6')"
      ).run(a, a, a)
      tx.prepare(
        "INSERT INTO recruitment_application_settings VALUES(?,1,'https://company.example/privacy',?)"
      ).run(a, stamp)
      tx.prepare(
        'INSERT INTO recruitment_privacy_settings(workspace_id,terms_version,updated_at) VALUES(?,?,?)'
      ).run(a, 'draft-2026-12-22', stamp)
    })
    const visitor = await visitorContext.newPage()
    await visitor.goto(`/careers/${a}`)
    await waitForHydration(visitor)
    await visitor.getByRole('button', { name: 'قدّم الآن' }).first().click()
    await visitor.getByLabel('الاسم الكامل').fill('Public Applicant')
    await visitor.getByLabel('الجوال').fill('+201000000010')
    await visitor.getByRole('checkbox').click()
    const submit = await capture(visitor, 'Public Applicant', () =>
      visitor.getByRole('button', { name: 'إرسال طلب التوظيف' }).click()
    )
    await expect(visitor.getByText('تم استلام طلبك بنجاح')).toBeVisible()
    const beforeRush = await totals(db, a)
    expect(beforeRush).toMatchObject({ people: 499 })
    const answers = await atOnce(six, (n) =>
      replay(
        visitor,
        submit,
        (body) =>
          body
            .replace('Public Applicant', `Rush ${n}`)
            .replace('+201000000010', `+20100000002${n}`)
            .replaceAll(
              /[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[\da-f]{4}-[\da-f]{12}/g,
              (id) => (a.includes(id) ? id : crypto.randomUUID())
            ),
        { 'cf-connecting-ip': `203.0.113.${100 + Number(n)}` }
      )
    )
    expect(await totals(db, a)).toMatchObject({
      people: 500,
      applications: beforeRush.applications + 1
    })
    const refused = answers.filter((answer) =>
      answer.includes('Applications for this job are unavailable')
    )
    expect(refused).toHaveLength(5)
    const consents = await db
      .prepare(
        'SELECT count(*) AS total FROM recruitment_consents WHERE workspace_id=?'
      )
      .get(a)
    expect(Number(consents?.['total'])).toBe(2)
  } finally {
    // A live subscription blocks workspace deletion: drop the synthetic one first.
    await db.prepare('DELETE FROM workspace_subscriptions WHERE workspace_id=?').run(a)
    await removeSyntheticCompanies(db, [a, b])
    await ownerContext.close()
    await otherContext.close()
    await visitorContext.close()
  }
})
