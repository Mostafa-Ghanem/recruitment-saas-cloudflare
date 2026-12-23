/* oxlint-disable effect/noNodeBuiltinImport, no-await-in-loop, func-style -- The spec reads the stub's mailbox; its steps run one after another. */
import assert from 'node:assert/strict'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { expect, test, type Page, type Request } from '@playwright/test'
import {
  horizontalOverflow,
  openLocalD1,
  recruitmentRoute,
  registerOwner,
  removeSyntheticCompanies,
  seedInTransaction,
  waitForHydration
} from './recruitment-fixture'

// Ways recruitment email could fail:
//  1 one invitation is emailed twice: a second click, a replayed call, a retry
//  2 a crash between send and record, or a timeout, is resent
//  3 a provider outage loses the message, marks it sent, or retries at once
//  4 a scheduled message leaves early, or after the person withdrew, was
//    deleted, or the team cancelled it
//  5 another company or a member without recruiting access sends or reads
//  6 with no key something is sent, or the screen does not say nothing is
//
// Reproduce (no key):
//   pnpm -C apps/web exec playwright test e2e/recruitment-email.spec.ts --project=chromium --no-deps --workers=1
// Reproduce (stub Brevo; nothing leaves the machine):
//   BREVO_API_KEY=test BREVO_SENDER_EMAIL=jobs@example.com BREVO_STUB_MAILBOX=/tmp/mailbox.jsonl \
//   NODE_OPTIONS="--import $PWD/apps/web/e2e/provider-stub.mjs" \
//   pnpm -C apps/web exec playwright test e2e/recruitment-email.spec.ts --project=chromium --no-deps --workers=1

const configured = Boolean(process.env.BREVO_API_KEY)
const mailbox = process.env.BREVO_STUB_MAILBOX ?? ''
const PAST = '2020-01-01T00:00:00.000Z'

function delivered(): Array<string> {
  return existsSync(mailbox) ? readFileSync(mailbox, 'utf8').trim().split('\n') : []
}
function mailTo(address: string) {
  return delivered().filter((line) => line.includes(`"${address}"`)).length
}

async function openMail(page: Page, slug: string, title: string, show: string) {
  await page.goto(`${recruitmentRoute(slug)}?tab=candidates`)
  await waitForHydration(page)
  const panel = page.getByRole('region', { name: title, exact: true })
  await panel.getByRole('button', { name: show, exact: true }).press('Enter')
  return panel
}

/** Sends a captured server call again, optionally with another company's ids. */
async function replay(page: Page, call: Request, from = '', to = '') {
  const data = (call.postData() ?? '').replaceAll(from || ' ', to || ' ')
  const headers = await call.allHeaders()
  delete headers.cookie
  delete headers['content-length']
  const response = await page.request.post(call.url(), { data, headers })
  return response.text()
}

test('recruitment email is sent once, survives an outage and respects the person', async ({
  browser,
  baseURL
}, testInfo) => {
  test.setTimeout(240_000)
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  const db = openLocalD1()
  const a = `hf-${crypto.randomUUID()}`
  const b = `hf-${crypto.randomUUID()}`
  const ownerContext = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 }
  })
  const otherContext = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 800 }
  })
  const page = await ownerContext.newPage()
  const phone = await otherContext.newPage()
  const people = ['outage', 'timeout', 'crash', 'withdrawn', 'cancelled', 'erased']
  const id = (name: string) => `${a}-${name}`
  const address = (name: string) => `${name}-${a}@example.org`
  async function message(name: string) {
    return db
      .prepare(
        'SELECT id,status,reason,generation FROM recruitment_messages WHERE candidate_id=?'
      )
      .get(id(name))
  }
  async function count(table: string) {
    const row = await db
      .prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE workspace_id=?`)
      .get(a)
    return Number(row?.n)
  }
  if (mailbox) {
    rmSync(mailbox, { force: true })
    rmSync(`${mailbox}.down`, { force: true })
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
    await seedInTransaction(db, (tx) => {
      // The other company's owner is also this company's interviewer.
      tx.prepare(
        "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'member')"
      ).run(`${a}-member`, a, other)
      for (const [job, company] of [
        [`${a}-job`, a],
        [`${a}-old`, a],
        [`${b}-job`, b]
      ] as const) {
        tx.prepare(
          "INSERT INTO recruitment_jobs(id,workspace_id,title,status,created_at,updated_at) VALUES(?,?,'Sales agent','published',?,?)"
        ).run(job, company, now, now)
      }
      tx.prepare("INSERT INTO recruitment_access VALUES(?,?,'interviewer',?)").run(
        `${a}-member`,
        a,
        `${a}-job`
      )
      for (const name of people) {
        tx.prepare(
          'INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,phone,created_at) VALUES(?,?,?,?,?,?)'
        ).run(id(name), a, `Person ${name}`, address(name), '', now)
        tx.prepare(
          'INSERT INTO recruitment_job_invitations(workspace_id,job_id,candidate_id,invited_by_user_id,created_at) VALUES(?,?,?,?,?)'
        ).run(a, `${a}-job`, id(name), 'seed', now)
      }
    })

    const panel = await openMail(page, a, 'Invitation emails', 'Show')
    const log = panel.getByRole('list', { name: 'Delivery log' })
    const entry = (name: string) =>
      log.getByRole('listitem').filter({ hasText: `Person ${name}` })
    const send = (name: string) =>
      panel.getByRole('button', { name: `Email: Person ${name}` })
    const sendDue = panel.getByRole('button', { name: 'Send due messages now' })
    const when = panel.getByLabel('Send at (empty: now)')

    if (configured) {
      assert(mailbox, 'set BREVO_STUB_MAILBOX')
      const calls: Array<Request> = []
      page.on('request', (request) => {
        if (request.url().includes('/_serverFn/') && request.method() === 'POST') {
          calls.push(request)
        }
      })

      // Outage: kept and counted, not retried before its time, then sent once.
      writeFileSync(`${mailbox}.down`, '')
      await send('outage').click()
      await expect(entry('outage')).toContainText('Waiting · Attempts: 1')
      await expect(entry('outage')).toContainText('Will retry after')
      const queued = calls.find((call) => call.postData()?.includes(id('outage')))
      assert(queued)
      rmSync(`${mailbox}.down`)
      await sendDue.click()
      await expect(sendDue).toBeEnabled()
      expect(delivered()).toHaveLength(0)
      await db
        .prepare('UPDATE email_deliveries SET next_attempt_at=? WHERE workspace_id=?')
        .run(PAST, a)
      await sendDue.click()
      await expect(entry('outage')).toContainText('Sent · Attempts: 2')
      await sendDue.click()
      await expect(sendDue).toBeEnabled()
      await replay(page, queued)
      expect(mailTo(address('outage'))).toBe(1)

      // No answer from the provider: unconfirmed and never sent again.
      await send('timeout').click()
      await expect(entry('timeout')).toContainText('Unconfirmed')
      await db
        .prepare('UPDATE email_deliveries SET next_attempt_at=? WHERE workspace_id=?')
        .run(PAST, a)
      await sendDue.click()
      await expect(sendDue).toBeEnabled()
      expect(mailTo(address('timeout'))).toBe(1)

      // Scheduled messages wait for their time.
      await when.fill('2999-01-01T10:00')
      await send('crash').click()
      await expect(panel.getByRole('alert')).toContainText('did not work')
      const soon = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 16)
      await when.fill(soon)
      for (const name of ['crash', 'withdrawn', 'cancelled', 'erased']) {
        await send(name).click()
        await expect(entry(name)).toContainText('Scheduled for')
      }
      await sendDue.click()
      await expect(sendDue).toBeEnabled()
      expect(delivered()).toHaveLength(2)

      // A claim that was never answered (crash between send and record).
      const crashed = await message('crash')
      await db
        .prepare(
          `INSERT INTO email_deliveries(id,purpose,recipient,workspace_id,status,token,retry_until,next_attempt_at,created_at,updated_at,attempt_count,uncertain,revision)
          VALUES(?,'recruitment',?,?,'queued','lost','2999-01-01',?,?,?,1,0,0)`
        )
        .run(`${String(crashed?.id)}:1`, address('crash'), a, PAST, now, now)
      // Withdrawn after scheduling.
      await db
        .prepare(
          "INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,'withdrawn',?,?)"
        )
        .run(id('application'), a, `${a}-old`, id('withdrawn'), now, now)
      await entry('cancelled')
        .getByRole('button', { name: 'Cancel: Person cancelled' })
        .press('Enter')
      await expect(entry('cancelled')).toContainText('Cancelled by the team')
      await db
        .prepare(
          "UPDATE recruitment_messages SET send_at=? WHERE workspace_id=? AND status='pending' AND candidate_id<>?"
        )
        .run(new Date(Date.now() - 1000).toISOString(), a, id('erased'))
      await sendDue.click()
      await expect(entry('crash')).toContainText('Unconfirmed')
      await expect(entry('withdrawn')).toContainText('withdrew or declined')
      expect(delivered()).toHaveLength(2)

      // A cancelled message can be sent again, once.
      await when.fill('')
      await entry('cancelled')
        .getByRole('button', { name: 'Send again: Person cancelled' })
        .click()
      await expect(entry('cancelled')).toContainText('Sent')
      expect(mailTo(address('cancelled'))).toBe(1)

      // Another company cannot send or read with this company's ids.
      await db
        .prepare('UPDATE recruitment_messages SET send_at=? WHERE candidate_id=?')
        .run(PAST, id('erased'))
      const call = calls.find((request) => request.postData()?.includes(id('outage')))
      assert(call)
      const before = await count('recruitment_messages')
      await replay(phone, call)
      await replay(phone, call, a, b)
      expect(await count('recruitment_messages')).toBe(before)
      const untouched = await message('erased')
      expect(untouched?.status).toBe('pending')

      // Deleting the person removes the pending message and the send evidence.
      await page.goto(`/workspaces/${a}/settings?tab=recruitment`)
      await waitForHydration(page)
      const search = page.getByLabel('Search by name, email or phone')
      const requests = page.getByRole('list', { name: 'Data-subject requests' })
      for (const name of ['erased', 'outage']) {
        await search.fill(address(name))
        await search.press('Enter')
        await page.getByRole('button', { name: 'Record deletion request' }).click()
        const row = requests.getByRole('listitem').filter({ hasText: `Person ${name}` })
        await row.getByRole('button', { name: 'Preview deletion' }).click()
        await expect(row).toContainText('Emails and their delivery status: 1')
        await row.getByRole('checkbox').click()
        await row.getByRole('button', { name: 'Permanently delete the data' }).click()
        await expect.poll(async () => (await message(name)) ?? null).toBeNull()
      }
      const evidence = await db
        .prepare('SELECT COUNT(*) AS n FROM email_deliveries WHERE recipient IN (?,?)')
        .get(address('erased'), address('outage'))
      expect(Number(evidence?.n)).toBe(0)
      expect(delivered()).toHaveLength(3)
    } else {
      await expect(panel.getByRole('note')).toHaveText(
        'Email is not connected. Messages are not sent.'
      )
      await expect(send('outage')).toBeDisabled()
      await expect(sendDue).toBeDisabled()
      expect(await count('recruitment_messages')).toBe(0)
    }

    // Arabic at 320px, by keyboard; then the interviewer asks for company A.
    const narrow = await openMail(phone, b, 'رسائل الدعوة بالبريد', 'إظهار')
    await expect(narrow.getByText('لا توجد دعوات منتظرة.')).toBeVisible()
    if (!configured) {
      await expect(narrow.getByRole('note')).toContainText('الرسائل لا تُرسل')
    }
    await narrow.getByText('معاينة الرسالة').press('Enter')
    expect(await horizontalOverflow(phone)).toBeLessThanOrEqual(0)
    await narrow.screenshot({ path: testInfo.outputPath('email-ar-320.png') })
    await phone.route('**/_serverFn/**', async (route) => {
      const url = route.request().url().replaceAll(b, a)
      await route.continue({ url })
    })
    const foreign = await openMail(phone, b, 'رسائل الدعوة بالبريد', 'إظهار')
    await expect(foreign.getByRole('alert')).toBeVisible()
    await expect(foreign.getByText('Person crash')).toHaveCount(0)
    await phone.unrouteAll({ behavior: 'wait' })
  } finally {
    await ownerContext.close()
    await otherContext.close()
    await removeSyntheticCompanies(db, [a, b])
  }
})
