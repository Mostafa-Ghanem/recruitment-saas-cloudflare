/* oxlint-disable effect/noNodeBuiltinImport, effect/noNewPromise, no-await-in-loop, unicorn/no-await-expression-member -- The spec reads the downloaded copy; its steps run one after another. */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page, type Request } from '@playwright/test'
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
} from './recruitment-fixture'

// Consent, deletion completeness, tenant isolation, permission and audit.
//
// Ways this could fail, written before the code:
//  1 another company's id deletes or reads something here
//  2 a member (even a recruiter) reaches an administrator action
//  3 something is deleted with no period set, or without preview and confirm
//  4 a failed file removal is reported as done, or records are removed anyway
//  5 the person survives in some table, or someone else is removed with them
//  6 a repeated run deletes or records something twice
//  7 a hired person, a recent applicant or a pool member expires
//  8 an application is accepted without the current consent, or with a failed
//    security check, or past the rate limit
//
// Reproduce (administration):
//   pnpm -C apps/web exec playwright test e2e/recruitment-privacy.spec.ts --project=chromium --no-deps --workers=1
// Reproduce (public form, with Turnstile and the CV scanner configured):
//   RECRUITMENT_PUBLIC_APPLY_ENABLED=true TURNSTILE_SITE_KEY=test-site TURNSTILE_SECRET_KEY=test-secret \
//   RECRUITMENT_CV_SCAN_URL=https://scan.invalid/ RECRUITMENT_CV_SCAN_TOKEN=test \
//   NODE_OPTIONS="--import $PWD/apps/web/e2e/provider-stub.mjs" \
//   pnpm -C apps/web exec playwright test e2e/recruitment-privacy.spec.ts --project=chromium --no-deps --workers=1

const configured = process.env.RECRUITMENT_PUBLIC_APPLY_ENABLED === 'true'
const long = '2023-01-10T09:00:00.000Z'
const later = '2023-01-10T09:30:00.000Z'
const MARK = 'Zeinab Marker'
const EMAIL = 'zeinab.marker@example.com'
const PHONE = '+201009998877'

/** Every row of every recruitment, employee and audit table, as one string each. */
async function rows(db: TestDatabase) {
  const tables = await db
    .prepare(
      `SELECT name FROM sqlite_master WHERE type='table'
       AND (name LIKE 'recruitment%' OR name LIKE 'hr_%' OR name='audit_events')`
    )
    .all()
  const found: Array<string> = []
  for (const { name } of tables) {
    for (const row of await db.prepare(`SELECT * FROM ${String(name)}`).all()) {
      found.push(`${String(name)} ${JSON.stringify(row)}`)
    }
  }
  return found
}

async function count(db: TestDatabase, sql: string, ...params: Array<string>) {
  const row = await db.prepare(`SELECT COUNT(*) AS n FROM ${sql}`).get(...params)
  return Number(row?.n)
}

function person(
  tx: Transaction,
  company: string,
  key: string,
  name: string,
  stage: string,
  at: string,
  contact?: { email: string; phone: string }
) {
  tx.prepare(
    'INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,phone,created_at) VALUES(?,?,?,?,?,?)'
  ).run(
    `${key}-candidate`,
    company,
    name,
    contact?.email ?? `${key}@example.com`,
    contact?.phone ?? '',
    at
  )
  tx.prepare(
    'INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,?,?,?)'
  ).run(key, company, `${company}-job`, `${key}-candidate`, stage, at, at)
}

/** Sends a captured server call again, from any signed-in browser. */
async function replay(
  page: Page,
  call: Request,
  swap: ReadonlyArray<[string, string]> = []
) {
  let data = call.postData() ?? ''
  for (const [from, to] of swap) {
    data = data.replaceAll(from, to)
  }
  const headers = await call.allHeaders()
  delete headers.cookie
  delete headers['content-length']
  const response = await page.request.post(call.url(), { data, headers })
  return { ok: response.ok(), body: await response.text() }
}

test('an administrator handles consent terms, requests, retention and deletion', async ({
  browser,
  baseURL
}, testInfo) => {
  test.skip(configured, 'the configured run exercises the public form only')
  test.setTimeout(240_000)
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  const db = openLocalD1()
  const ownerContext = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 },
    acceptDownloads: true
  })
  const otherContext = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 800 }
  })
  const page = await ownerContext.newPage()
  const phone = await otherContext.newPage()
  const a = `hf-${crypto.randomUUID()}`
  const b = `hf-${crypto.randomUUID()}`
  const calls: Array<Request> = []
  page.on('request', (request) => {
    if (request.url().includes('/_serverFn/') && request.method() === 'POST') {
      calls.push(request)
    }
  })
  /** The captured call whose body carries this text. */
  function sent(...needles: Array<string>) {
    const call = calls.findLast((request) =>
      needles.every((needle) => request.postData()?.includes(needle))
    )
    assert(call, `no call with ${needles.join(' ')}`)
    return call
  }
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
  try {
    await registerOwner(db, page, a, testInfo, baseURL)
    const other = await registerOwner(db, phone, b, testInfo, baseURL)
    await db
      .prepare("UPDATE user SET locale='en' WHERE email=?")
      .run(`${a}@example.com`)
    await db
      .prepare("UPDATE user SET locale='ar' WHERE email=?")
      .run(`${b}@example.com`)
    await ownerContext.clearCookies({ name: 'starter_locale' })
    await otherContext.clearCookies({ name: 'starter_locale' })
    const now = new Date().toISOString()
    const [erase, peer, hired, recent, old, broken] = [
      'erase',
      'peer',
      'hired',
      'recent',
      'old',
      'broken'
    ].map((key) => `${a}-${key}`)
    assert(erase && peer && hired && recent && old && broken)
    await seedInTransaction(db, (tx) => {
      // The other company's owner is this company's recruiter: a member.
      tx.prepare(
        "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'member')"
      ).run(`${a}-member`, a, other)
      tx.prepare("INSERT INTO recruitment_access VALUES(?,?,'recruiter',NULL)").run(
        `${a}-member`,
        a
      )
      for (const company of [a, b]) {
        tx.prepare(
          "INSERT INTO recruitment_jobs(id,workspace_id,title,status,created_at,updated_at) VALUES(?,?,'Sales agent','published',?,?)"
        ).run(`${company}-job`, company, now, now)
      }
      person(tx, a, erase, MARK, 'rejected', long, { email: EMAIL, phone: PHONE })
      person(tx, a, peer, 'Peer Stays', 'interview', now)
      person(tx, a, hired, 'Hired Hana', 'hired', long)
      person(tx, a, recent, 'Recent Rami', 'rejected', now)
      person(tx, a, old, 'Old Omar', 'withdrawn', long)
      person(tx, a, broken, 'Broken File', 'rejected', long)
      person(tx, b, `${b}-one`, 'Foreign Person', 'rejected', long)
      tx.prepare(
        "INSERT INTO recruitment_stage_history(id,workspace_id,application_id,from_stage,to_stage,note,created_at) VALUES(?,?,?,'new','rejected',?,?)"
      ).run(`${erase}-history`, a, erase, `${MARK} was late`, long)
      tx.prepare(
        "INSERT INTO recruitment_interviews(id,workspace_id,job_id,round,starts_at,ends_at,time_zone,mode,details,change_id,created_by_user_id,created_at,updated_at) VALUES(?,?,?,1,?,?,'Africa/Cairo','phone','Group call','c','u',?,?)"
      ).run(`${a}-shared`, a, `${a}-job`, long, later, long, long)
      tx.prepare(
        "INSERT INTO recruitment_interviews(id,workspace_id,job_id,round,starts_at,ends_at,time_zone,mode,details,change_id,created_by_user_id,created_at,updated_at) VALUES(?,?,?,2,?,?,'Africa/Cairo','phone',?,'c','u',?,?)"
      ).run(`${a}-solo`, a, `${a}-job`, long, later, `Call ${PHONE}`, long, long)
      for (const [interview, application] of [
        [`${a}-shared`, erase],
        [`${a}-shared`, peer],
        [`${a}-solo`, erase]
      ] as const) {
        const activity = `${interview}-${application}`
        tx.prepare(
          "INSERT INTO recruitment_hiring_activities(id,workspace_id,application_id,actor_user_id,kind,details,interview_id,interview_event,scheduled_at,created_at) VALUES(?,?,?,'u','interview','Booked',?,'booked',?,?)"
        ).run(activity, a, application, interview, long, long)
        tx.prepare(
          'INSERT INTO recruitment_interview_participants VALUES(?,?,?,?)'
        ).run(interview, application, a, activity)
      }
      tx.prepare(
        "INSERT INTO recruitment_hiring_activities(id,workspace_id,application_id,actor_user_id,kind,details,created_at) VALUES(?,?,?,'u','note',?,?)"
      ).run(`${erase}-note`, a, erase, `Note about ${MARK}`, long)
      tx.prepare(
        "INSERT INTO recruitment_follow_ups(id,workspace_id,application_id,next_action,due_on,created_at,updated_at) VALUES(?,?,?,?,'2023-02-01',?,?)"
      ).run(`${erase}-follow`, a, erase, `Call ${MARK}`, long, long)
      tx.prepare(
        "INSERT INTO recruitment_contact_attempts(id,workspace_id,application_id,actor_user_id,channel,outcome,created_at) VALUES(?,?,?,'u','phone','reached',?)"
      ).run(`${erase}-contact`, a, erase, long)
      tx.prepare(
        "INSERT INTO recruitment_offers(id,workspace_id,application_id,version,currency,basic,terms,state,created_by_user_id,created_at) VALUES(?,?,?,1,'EGP',1000,?,'declined','u',?)"
      ).run(`${erase}-offer`, a, erase, `For ${MARK}`, long)
      tx.prepare(
        'INSERT INTO recruitment_offer_conditions(id,workspace_id,offer_id,position,label,updated_at) VALUES(?,?,?,1,?,?)'
      ).run(`${erase}-condition`, a, `${erase}-offer`, `Papers of ${MARK}`, long)
      tx.prepare("INSERT INTO recruitment_offer_links VALUES(?,?,?,?,?,'u')").run(
        a,
        erase,
        `${erase}-offer`,
        `${erase}-hash`,
        long
      )
      tx.prepare(
        "INSERT INTO recruitment_test_results(id,workspace_id,application_id,name,score,max_score,recorded_by_user_id,created_at) VALUES(?,?,?,'Sales test',5,10,'u',?)"
      ).run(`${erase}-test`, a, erase, long)
      tx.prepare(
        "INSERT INTO recruitment_consents VALUES(?,?,'v','https://x.example',?)"
      ).run(a, erase, long)
      // A correct key with no object behind it; removing it succeeds.
      tx.prepare(
        "INSERT INTO recruitment_cvs(workspace_id,application_id,object_key,bytes,created_at,status) VALUES(?,?,?,10,?,'clean')"
      ).run(a, erase, `${a}/${erase}.pdf`, long)
      // A key outside the company's own folder is never removed.
      tx.prepare(
        "INSERT INTO recruitment_cvs(workspace_id,application_id,object_key,bytes,created_at,status) VALUES(?,?,?,10,?,'clean')"
      ).run(a, broken, `elsewhere/${broken}.pdf`, long)
      tx.prepare(
        "INSERT INTO recruitment_job_invitations(workspace_id,job_id,candidate_id,invited_by_user_id,created_at) VALUES(?,?,?,'u',?)"
      ).run(a, `${a}-job`, `${erase}-candidate`, long)
      tx.prepare(
        "INSERT INTO recruitment_saved_filters(id,workspace_id,user_id,name,list,search,created_at) SELECT ?,?,userId,'Mine','applications',?,? FROM workspace_members WHERE id=?"
      ).run(`${a}-filter`, a, 'zeinab', long, a)
    })

    // Terms, then periods: nothing expires until an administrator confirms one.
    await page.goto(`/workspaces/${a}/settings?tab=recruitment`)
    await waitForHydration(page)
    const privacy = page.getByRole('region', { name: 'Records past the period' })
    await expect(privacy).toContainText('Set a retention period first.')
    await expect(page.getByText('Draft awaiting legal review.').first()).toBeVisible()
    await page
      .getByRole('button', { name: 'Accept the processing terms for the company' })
      .click()
    await expect(
      page.getByText(/The company accepted the current draft on/)
    ).toBeVisible()
    await waitForHydration(page)
    const months = page.getByLabel('After an unsuccessful application closes (months)')
    await months.fill('12')
    await page.getByRole('button', { name: 'Save retention periods' }).click()
    await expect(page.getByText('The action could not be completed')).toBeVisible()
    expect(
      await count(
        db,
        'recruitment_privacy_settings WHERE workspace_id=? AND unsuccessful_months=12',
        a
      )
    ).toBe(0)
    await months.fill('12')
    await page.getByLabel('Time to answer data requests (days)').fill('10')
    await page
      .getByRole('checkbox', { name: 'I confirm these retention periods' })
      .click()
    await page.getByRole('button', { name: 'Save retention periods' }).click()
    await expect(page.getByText('Periods saved')).toBeVisible()

    // Access: verified identity, a copy with the records, then closed.
    const requests = page.getByRole('list', { name: 'Data-subject requests' })
    async function record(button: string) {
      await page.getByLabel('Search by name, email or phone').fill(MARK)
      await page.getByLabel('Search by name, email or phone').press('Enter')
      await page.getByRole('button', { name: button }).click()
    }
    await record('Record access request')
    await expect(requests).toContainText('Answer by')
    const download = requests.getByRole('button', {
      name: 'Download a copy of the data'
    })
    await expect(download).toBeDisabled()
    await requests.getByRole('checkbox').click()
    // The seeded CV has no file behind it, so the copy fails rather than omit it.
    await download.click()
    await expect(requests).toContainText('The action could not be completed')
    await db.prepare('DELETE FROM recruitment_cvs WHERE application_id=?').run(erase)
    const [copy] = await Promise.all([page.waitForEvent('download'), download.click()])
    const json = await readFile(await copy.path(), 'utf8')
    expect(json).toContain(`Note about ${MARK}`)
    expect(json).toContain(PHONE)
    expect(json).not.toContain('Peer Stays')
    expect(json).not.toContain('actor_user_id')
    await requests
      .getByRole('button', { name: 'Copy delivered, close the request' })
      .click()
    await expect(requests).toContainText('Completed')
    await db
      .prepare(
        "INSERT INTO recruitment_cvs(workspace_id,application_id,object_key,bytes,created_at,status) VALUES(?,?,?,10,?,'clean')"
      )
      .run(a, erase, `${a}/${erase}.pdf`, long)

    // Deletion: preview, verified identity, and everything about them goes.
    await record('Record deletion request')
    await expect(requests).toContainText('Deletion')
    await requests.getByRole('button', { name: 'Preview deletion' }).click()
    await expect(requests).toContainText('CV files: 1')
    await expect(requests).toContainText('Interviews, notes and evaluations: 3')
    const remove = requests.getByRole('button', { name: 'Permanently delete the data' })
    await expect(remove).toBeDisabled()
    const open = await db
      .prepare(
        "SELECT id FROM recruitment_data_requests WHERE workspace_id=? AND kind='deletion'"
      )
      .get(a)
    const requestId = String(open?.id)
    // A member and another company cannot use the same calls.
    const preview = sent(requestId)
    const load = calls.find((request) => request.postData()?.includes(a))
    assert(load)
    const member = await replay(phone, preview)
    expect(member.body).toContain('forbidden')
    expect(member.body).not.toContain('Zeinab')
    const foreign = await replay(phone, preview, [[a, b]])
    expect(foreign.body).toContain('error')
    expect(foreign.body).not.toContain('Zeinab')
    expect((await replay(phone, sent(MARK, a), [[a, b]])).body).not.toContain(EMAIL)
    expect((await replay(phone, sent(MARK, a))).body).not.toContain(EMAIL)
    await requests.getByRole('checkbox').click()
    await remove.click()
    await expect(requests).toContainText('Deleted person')
    const left = (await rows(db)).filter((row) => row.includes(a))
    for (const needle of [MARK, EMAIL, PHONE, 'zeinab']) {
      expect(left.filter((row) => row.includes(needle))).toEqual([])
    }
    // No record still hangs off the deleted application.
    expect(
      left.filter(
        (row) => row.includes(`"${erase}"`) && !row.startsWith('audit_events')
      )
    ).toEqual([])
    expect(await count(db, 'recruitment_interviews WHERE id=?', `${a}-solo`)).toBe(0)
    expect(
      await count(db, 'recruitment_interview_participants WHERE application_id=?', peer)
    ).toBe(1)
    // Running the same deletion again does nothing.
    const run = sent(requestId)
    const again = await replay(page, run)
    expect(again.ok).toBe(true)
    expect(again.body).toContain('gone')
    expect(
      await count(
        db,
        "audit_events WHERE event_type='recruitment.person_deleted' AND workspace_id=?",
        a
      )
    ).toBeGreaterThanOrEqual(1)

    // Retention: only the long-closed, unhired, unpooled; a bad file stays.
    await privacy.getByRole('button', { name: 'Preview what would be deleted' }).click()
    await expect(privacy).toContainText('Old Omar')
    await expect(privacy).toContainText('Broken File')
    for (const kept of ['Hired Hana', 'Recent Rami', 'Peer Stays']) {
      await expect(privacy).not.toContainText(kept)
    }
    const removeAll = privacy.getByRole('button', {
      name: 'Permanently delete those listed'
    })
    await expect(removeAll).toBeDisabled()
    await privacy.getByRole('checkbox').click()
    await removeAll.click()
    await expect(privacy).toContainText('Old Omar: Deleted')
    await expect(privacy).toContainText('a CV file could not be removed')
    expect(
      await count(db, 'recruitment_candidates WHERE id=?', `${old}-candidate`)
    ).toBe(0)
    expect(await count(db, 'recruitment_applications WHERE id=?', broken)).toBe(1)
    expect(await count(db, 'recruitment_cvs WHERE application_id=?', broken)).toBe(1)
    expect(await count(db, 'recruitment_candidates WHERE workspace_id=?', b)).toBe(1)
    const settingsCall = sent(a, 'confirmed')
    const refused = await replay(phone, settingsCall)
    expect(refused.body).toContain('forbidden')

    // Exporting candidates is recorded.
    await page.goto(`${recruitmentRoute(a)}?tab=candidates`)
    await waitForHydration(page)
    const pool = page.getByRole('region', {
      name: 'Talent pool and bulk actions',
      exact: true
    })
    await pool.getByRole('button', { name: 'Open', exact: true }).click()
    await Promise.all([
      page.waitForEvent('download'),
      pool.getByRole('button', { name: /Export/ }).click()
    ])
    const events = await db
      .prepare('SELECT event_type,metadata FROM audit_events WHERE workspace_id=?')
      .all(a)
    const types = events.map((event) => String(event.event_type))
    for (const type of [
      'terms_accepted',
      'retention_changed',
      'data_request_opened',
      'data_request_closed',
      'person_exported',
      'person_deleted',
      'candidates_exported'
    ]) {
      expect(types).toContain(`recruitment.${type}`)
    }
    expect(types.filter((type) => type === 'recruitment.person_deleted')).toHaveLength(
      2
    )
    expect(JSON.stringify(events)).not.toContain('Omar')

    // Arabic at 320px, from the keyboard, in the other company.
    await phone.goto(`/workspaces/${b}/settings?tab=recruitment`)
    await waitForHydration(phone)
    const accept = phone.getByRole('button', {
      name: 'أوافق على شروط المعالجة باسم الشركة'
    })
    await accept.focus()
    await phone.keyboard.press('Enter')
    await expect(
      phone.getByText(/وافقت الشركة على المسودة الحالية بتاريخ/)
    ).toBeVisible()
    await waitForHydration(phone)
    await phone.getByLabel('ابحث بالاسم أو البريد أو الهاتف').fill('Foreign')
    await phone.keyboard.press('Enter')
    await phone.getByRole('button', { name: 'تسجيل طلب حذف' }).press('Enter')
    const own = phone.getByRole('list', { name: 'طلبات أصحاب البيانات' })
    await own.getByRole('button', { name: 'معاينة الحذف' }).press('Enter')
    await expect(own).toContainText('سيُحذف نهائيًا')
    expect(await horizontalOverflow(phone)).toBe(0)
    await own.screenshot({ path: testInfo.outputPath('privacy-ar-320.png') })
  } finally {
    await db.prepare('DELETE FROM recruitment_cvs WHERE workspace_id=?').run(a)
    await removeSyntheticCompanies(db, [a, b])
    await ownerContext.close()
    await otherContext.close()
  }
})

test('the public form needs consent, passes the security check and is rate limited', async ({
  browser,
  baseURL
}, testInfo) => {
  test.skip(!configured, 'needs the configured server; see the top of this file')
  test.setTimeout(240_000)
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  const db = openLocalD1()
  const a = `hf-${crypto.randomUUID()}`
  const ownerContext = await browser.newContext({ baseURL, acceptDownloads: true })
  const visitorContext = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    locale: 'ar-EG',
    extraHTTPHeaders: { 'cf-connecting-ip': '203.0.113.77' }
  })
  await visitorContext.addCookies([
    { name: 'starter_locale', value: 'ar', url: baseURL }
  ])
  // The widget is replaced; the token it hands over is what the page chooses.
  await visitorContext.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `window.turnstile={ready:(f)=>f(),render:(_,o)=>{setTimeout(()=>o.callback(window.__token||'ok'),50);window.__o=o;return 'w'},
        reset:()=>setTimeout(()=>window.__o.callback(window.__token||'ok'),50),remove(){},getResponse:()=>'ok',isExpired:()=>false,execute(){}};
        window.onloadTurnstileCallback&&window.onloadTurnstileCallback()`
    })
  )
  const page = await visitorContext.newPage()
  const admin = await ownerContext.newPage()
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic account and company.
  try {
    await registerOwner(db, admin, a, testInfo, baseURL)
    await db
      .prepare("UPDATE user SET locale='en' WHERE email=?")
      .run(`${a}@example.com`)
    await ownerContext.clearCookies({ name: 'starter_locale' })
    const now = new Date().toISOString()
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        "INSERT INTO recruitment_jobs(id,workspace_id,title,status,created_at,updated_at) VALUES(?,?,'Sales agent','published',?,?)"
      ).run(`${a}-job`, a, now, now)
      tx.prepare(
        "INSERT INTO recruitment_application_settings VALUES(?,1,'https://company.example/privacy',?)"
      ).run(a, now)
    })
    const apply = page.getByRole('button', { name: 'قدّم الآن' })
    // Without the company's acceptance of the terms the form stays closed.
    await page.goto(`/careers/${a}`)
    await expect(page.getByText('Sales agent')).toBeVisible()
    await expect(apply).toHaveCount(0)

    await admin.goto(`/workspaces/${a}/settings?tab=recruitment`)
    await waitForHydration(admin)
    await admin
      .getByRole('button', { name: 'Accept the processing terms for the company' })
      .click()
    await expect(admin.getByText(/The company accepted/)).toBeVisible()

    const submit = page.getByRole('button', { name: 'إرسال طلب التوظيف' })
    async function fill(name: string, number: string) {
      await page.goto(`/careers/${a}`)
      await waitForHydration(page)
      await apply.click()
      await page.getByLabel('الاسم الكامل').fill(name)
      await page.getByLabel('الجوال').fill(number)
    }
    await fill('Public Applicant', '+201000000010')
    const notice = page.getByRole('region', { name: 'إشعار الخصوصية' })
    await expect(notice).toContainText('مسودة بانتظار المراجعة القانونية')
    await expect(submit).toBeDisabled()
    await page.getByLabel('السيرة الذاتية').setInputFiles({
      name: 'cv.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\nsynthetic\n%%EOF')
    })
    await notice.getByRole('checkbox').click()
    expect(await horizontalOverflow(page)).toBe(0)
    await notice.screenshot({ path: testInfo.outputPath('notice-ar-390.png') })

    // A failed security check saves nothing.
    await page.evaluate("window.__token='bad'")
    await page.evaluate('window.turnstile.reset()')
    await page.waitForTimeout(300)
    await submit.click()
    await expect(page.getByRole('alert')).toBeVisible()
    expect(await count(db, 'recruitment_applications WHERE workspace_id=?', a)).toBe(0)
    await page.evaluate("window.__token='ok'")
    await page.evaluate('window.turnstile.reset()')
    await page.waitForTimeout(300)
    await submit.click()
    await expect(page.getByText('تم استلام طلبك بنجاح')).toBeVisible()
    const consent = await db
      .prepare(
        'SELECT notice_version,policy_url,consented_at FROM recruitment_consents WHERE workspace_id=?'
      )
      .get(a)
    expect(String(consent?.notice_version)).toMatch(/^draft-/)
    expect(consent?.policy_url).toBe('https://company.example/privacy')
    expect(Date.parse(String(consent?.consented_at))).toBeGreaterThanOrEqual(
      Date.parse(now)
    )

    // Ten attempts an hour from one address; two are used above.
    let refused = 0
    for (let attempt = 3; attempt <= 11; attempt += 1) {
      await fill(`Applicant ${attempt}`, `+2010000001${10 + attempt}`)
      await page.getByRole('checkbox').click()
      await submit.click()
      const done = page.getByText('تم استلام طلبك بنجاح')
      await expect(done.or(page.getByRole('alert'))).toBeVisible()
      refused += (await done.isVisible()) ? 0 : 1
    }
    expect(refused).toBe(1)
    expect(await count(db, 'recruitment_consents WHERE workspace_id=?', a)).toBe(9)

    // The uploaded file is in the copy, and goes with the person.
    await admin.reload()
    await waitForHydration(admin)
    const requests = admin.getByRole('list', { name: 'Data-subject requests' })
    async function record(button: string) {
      await admin.getByLabel('Search by name, email or phone').fill('Public Applicant')
      await admin.getByLabel('Search by name, email or phone').press('Enter')
      await admin.getByRole('button', { name: button }).click()
    }
    await record('Record access request')
    await requests.getByRole('checkbox').click()
    const [copy] = await Promise.all([
      admin.waitForEvent('download'),
      requests.getByRole('button', { name: 'Download a copy of the data' }).click()
    ])
    expect(await readFile(await copy.path(), 'utf8')).toContain(
      Buffer.from('%PDF-1.4\nsynthetic\n%%EOF').toString('base64')
    )
    await requests
      .getByRole('button', { name: 'Copy delivered, close the request' })
      .click()
    await record('Record deletion request')
    await requests.getByRole('button', { name: 'Preview deletion' }).click()
    await expect(requests).toContainText('CV files: 1')
    await requests.getByRole('checkbox').click()
    await requests.getByRole('button', { name: 'Permanently delete the data' }).click()
    await expect(requests).toContainText('Deleted person')
    expect(await count(db, 'recruitment_cvs WHERE workspace_id=?', a)).toBe(0)
    expect(await count(db, 'recruitment_consents WHERE workspace_id=?', a)).toBe(8)
  } finally {
    await db.prepare('DELETE FROM recruitment_cvs WHERE workspace_id=?').run(a)
    await removeSyntheticCompanies(db, [a])
    await ownerContext.close()
    await visitorContext.close()
  }
})
