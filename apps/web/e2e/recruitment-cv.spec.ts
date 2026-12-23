/* oxlint-disable effect/noNodeBuiltinImport, effect/noNewPromise, no-await-in-loop, unicorn/no-await-expression-member, func-style -- The spec reads downloaded files; its steps run one after another. */
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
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

// Ways a quarantined CV could fail:
//  1 a file is previewed or downloaded before a clean verdict, or after a rejection
//  2 a scanner error, timeout, unknown verdict or silence releases it
//  3 with no scanner configured an upload or a verdict is accepted
//  4 an unauthenticated verdict, or one for another object, changes something
//  5 a repeated or later clean verdict changes a settled file
//  6 another company or a member without recruiting access reads the file
//  7 a data copy carries an uncleared file, or deleting the person leaves it
//  8 the local agent's claim hands a file to the wrong caller, or in push mode
//  9 a file waiting for days is claimed but its clean verdict is ignored
// 10 one file that keeps failing starves the ones behind it
// 11 the agent and the app disagree on the protocol
// Storage failures (orphans, dangling records, swapped or late files) are in
// scripts/recruitment-cv-smoke.mjs.
//
// Reproduce (no scanner):
//   pnpm -C apps/web exec playwright test e2e/recruitment-cv.spec.ts --project=chromium --no-deps --workers=1
// Reproduce (simulated scanner):
//   RECRUITMENT_CV_SCAN_URL=https://scan.invalid/ RECRUITMENT_CV_SCAN_TOKEN=test \
//   NODE_OPTIONS="--import $PWD/apps/web/e2e/provider-stub.mjs" \
//   pnpm -C apps/web exec playwright test e2e/recruitment-cv.spec.ts --project=chromium --no-deps --workers=1

// Reproduce (local Defender agent, needs Go; Defender itself is simulated):
//   RECRUITMENT_CV_SCAN_URL=defender://local \
//   RECRUITMENT_CV_SCAN_TOKEN=synthetic-agent-token-0123456789abcdefghijklm \
//   pnpm -C apps/web exec playwright test e2e/recruitment-cv.spec.ts --project=chromium --no-deps --workers=1

const scanUrl = process.env.RECRUITMENT_CV_SCAN_URL ?? ''
const agentToken = process.env.RECRUITMENT_CV_SCAN_TOKEN ?? ''
const pull = scanUrl === 'defender://local'
const push = Boolean(scanUrl) && !pull
const CLAIMS = '/api/recruitment-cv-claim'
const runFile = promisify(execFile)
const held = 'The file is held until a scan finds it clean.'
const VERDICTS = '/api/recruitment-cv-verdict'

function pdf(mark: string) {
  return Buffer.from(`%PDF-1.4\nsynthetic ${mark}\n%%EOF`)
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
  // A refusal travels as a serialized error, not as an HTTP status.
  return { body: await response.text() }
}

test('a CV stays in quarantine until an authenticated clean verdict for that file', async ({
  browser,
  baseURL
}, testInfo) => {
  test.skip(!push, 'needs the simulated scanner; see the top of this file')
  test.setTimeout(240_000)
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  const db = openLocalD1()
  const a = `hf-${crypto.randomUUID()}`
  const b = `hf-${crypto.randomUUID()}`
  const ownerContext = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 },
    acceptDownloads: true
  })
  const otherContext = await browser.newContext({ baseURL })
  const page = await ownerContext.newPage()
  const other = await otherContext.newPage()
  const calls: Array<Request> = []
  page.on('request', (request) => {
    if (request.url().includes('/_serverFn/') && request.method() === 'POST') {
      calls.push(request)
    }
  })
  const dialog = page.getByRole('dialog')
  const cvButton = dialog.getByRole('button', { name: /^CV/ })
  const download = dialog.getByRole('button', { name: /^Download PDF/ })
  const record = () =>
    db
      .prepare(
        'SELECT status,sha256,scan_id,scanned_at FROM recruitment_cvs WHERE workspace_id=?'
      )
      .get(a)
  async function upload(mark: string) {
    await dialog.locator('input[type=file]').setInputFiles({
      name: 'cv.pdf',
      mimeType: 'application/pdf',
      buffer: pdf(mark)
    })
  }
  async function remove() {
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click()
    await dialog.getByRole('button', { name: 'Permanently delete' }).click()
    await expect(dialog.locator('input[type=file]')).toBeVisible()
    expect(await record()).toBeUndefined()
  }
  async function verdict(data: Record<string, string>, token = 'test') {
    const response = await page.request.post(VERDICTS, {
      headers: { authorization: `Bearer ${token}` },
      data
    })
    return response.status()
  }
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
  try {
    await registerOwner(db, page, a, testInfo, baseURL)
    const outsider = await registerOwner(db, other, b, testInfo, baseURL)
    await db
      .prepare("UPDATE user SET locale='en' WHERE email=?")
      .run(`${a}@example.com`)
    await ownerContext.clearCookies({ name: 'starter_locale' })
    const now = new Date().toISOString()
    await seedInTransaction(db, (tx) => {
      // The other company's owner is here only an ordinary member.
      tx.prepare(
        "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'member')"
      ).run(`${a}-member`, a, outsider)
      tx.prepare(
        "INSERT INTO recruitment_jobs(id,workspace_id,title,status,created_at,updated_at) VALUES(?,?,'Sales agent','published',?,?)"
      ).run(`${a}-job`, a, now, now)
      tx.prepare(
        "INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,created_at) VALUES(?,?,'Noor Held','noor.held@example.com',?)"
      ).run(`${a}-person`, a, now)
      tx.prepare(
        "INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,'new',?,?)"
      ).run(`${a}-app`, a, `${a}-job`, `${a}-person`, now, now)
    })
    async function openFile(name: string) {
      await page.goto(recruitmentRoute(a))
      await waitForHydration(page)
      await page.locator('#workspace-sidebar [data-nav-key=candidates]').click()
      await page.getByRole('button', { name }).click()
    }
    await openFile("Open Noor Held's profile")
    await cvButton.click()

    // Error, timeout and an unknown verdict all leave the file held.
    for (const mark of ['scan:error', 'scan:timeout', 'scan:maybe']) {
      await upload(mark)
      await expect(dialog.getByText(held)).toBeVisible()
      await expect(download).toHaveCount(0)
      await expect(dialog.getByRole('button', { name: 'Preview' })).toHaveCount(0)
      expect((await record())?.status).toBe('pending')
      const sent = calls.findLast((call) => call.postData()?.includes('upload'))
      assert(sent)
      const forced = await replay(page, sent, [['upload', 'download']])
      expect(forced.body).not.toContain(pdf(mark).toString('base64'))
      expect(forced.body).toContain('Document not cleared')
      await dialog.getByRole('button', { name: 'Scan again' }).click()
      await expect(dialog.getByRole('button', { name: 'Scan again' })).toBeEnabled()
      expect((await record())?.status).toBe('pending')
      await remove()
    }

    await upload('scan:infected')
    await expect(dialog.getByText('The scan rejected this file.')).toBeVisible()
    await expect(download).toHaveCount(0)
    await remove()

    // A scanner that answers later, through the authenticated endpoint.
    await upload('scan:later')
    await expect(dialog.getByText(held)).toBeVisible()
    // Only pull mode hands files out.
    const claim = await page.request.post(CLAIMS, {
      headers: { authorization: 'Bearer test' }
    })
    expect(claim.status()).toBe(503)
    const row = await record()
    const good = {
      scanId: String(row?.scan_id),
      sha256: String(row?.sha256),
      verdict: 'clean'
    }
    expect(await verdict(good, 'wrong')).toBe(401)
    expect(await verdict({ ...good, sha256: '0'.repeat(64) })).toBe(404)
    expect(await verdict({ ...good, scanId: crypto.randomUUID() })).toBe(404)
    expect(await verdict({ ...good, verdict: 'probably' })).toBe(400)
    expect((await record())?.status).toBe('pending')
    expect(await verdict(good)).toBe(204)
    const first = await record()
    expect(await verdict(good)).toBe(204)
    expect(await record()).toEqual(first)
    expect(first?.status).toBe('clean')

    const [saved] = await Promise.all([page.waitForEvent('download'), cvButton.click()])
    expect(await readFile(await saved.path())).toEqual(pdf('scan:later'))
    await dialog.getByRole('button', { name: 'Preview' }).press('Enter')
    await expect(dialog.locator('iframe[title="CV preview"]')).toHaveAttribute(
      'src',
      /^blob:/
    )
    await dialog.getByRole('button', { name: 'Close preview' }).press('Enter')

    // Only this company's recruiting team gets the file.
    const sent = calls.findLast((call) => call.postData()?.includes('download'))
    assert(sent)
    const encoded = pdf('scan:later').toString('base64')
    expect((await replay(page, sent)).body).toContain(encoded)
    const swaps: Array<Array<[string, string]>> = [[], [[a, b]]]
    for (const swap of swaps) {
      const refused = await replay(other, sent, swap)
      expect(refused.body).toContain('$TSR/Error')
      expect(refused.body).not.toContain(encoded)
    }

    // A later rejection withdraws the file, and nothing brings it back.
    expect(await verdict({ ...good, verdict: 'infected' })).toBe(204)
    expect(await verdict(good)).toBe(204)
    expect((await record())?.status).toBe('rejected')
    const withdrawn = await replay(page, sent)
    expect(withdrawn.body).toContain('Document not cleared')
    await openFile("Open Noor Held's profile")
    await cvButton.click()
    await expect(dialog.getByText('The scan rejected this file.')).toBeVisible()
    await remove()

    // The same panel in Arabic at 320px, by keyboard.
    await upload('scan:later')
    await expect(dialog.getByText(held)).toBeVisible()
    await db
      .prepare("UPDATE user SET locale='ar' WHERE email=?")
      .run(`${a}@example.com`)
    await ownerContext.clearCookies({ name: 'starter_locale' })
    await page.setViewportSize({ width: 320, height: 800 })
    await page.goto(recruitmentRoute(a))
    await waitForHydration(page)
    await page.locator('nav.fixed [data-nav-key=candidates]').click()
    await page.getByRole('button', { name: 'افتح ملف Noor Held' }).press('Enter')
    await dialog.getByRole('button', { name: /^السيرة الذاتية/ }).press('Enter')
    const notice = dialog.getByText('الملف محجوز حتى يثبت الفحص سلامته.')
    await expect(notice).toBeVisible()
    await notice.scrollIntoViewIfNeeded()
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
    expect(
      await dialog.evaluate((node) => node.scrollWidth - node.clientWidth)
    ).toBeLessThanOrEqual(1)
    await page.screenshot({ path: testInfo.outputPath('cv-held-ar-320.png') })
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()

    // The data copy withholds the held file; deleting the person removes it.
    await db
      .prepare("UPDATE user SET locale='en' WHERE email=?")
      .run(`${a}@example.com`)
    await ownerContext.clearCookies({ name: 'starter_locale' })
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(`/workspaces/${a}/settings?tab=recruitment`)
    await waitForHydration(page)
    const requests = page.getByRole('list', { name: 'Data-subject requests' })
    async function request(button: string) {
      await page.getByLabel('Search by name, email or phone').fill('Noor Held')
      await page.getByLabel('Search by name, email or phone').press('Enter')
      await page.getByRole('button', { name: button }).click()
    }
    await request('Record access request')
    await requests.getByRole('checkbox').click()
    const [copy] = await Promise.all([
      page.waitForEvent('download'),
      requests.getByRole('button', { name: 'Download a copy of the data' }).click()
    ])
    const exported = await readFile(await copy.path(), 'utf8')
    expect(exported).toContain('pending')
    expect(exported).not.toContain(encoded)
    await requests
      .getByRole('button', { name: 'Copy delivered, close the request' })
      .click()
    await request('Record deletion request')
    await requests.getByRole('button', { name: 'Preview deletion' }).click()
    await expect(requests).toContainText('CV files: 1')
    await requests.getByRole('checkbox').click()
    await requests.getByRole('button', { name: 'Permanently delete the data' }).click()
    await expect(requests).toContainText('Deleted person')
    expect(await record()).toBeUndefined()
  } finally {
    await db.prepare('DELETE FROM recruitment_cvs WHERE workspace_id=?').run(a)
    await removeSyntheticCompanies(db, [a, b])
    await ownerContext.close()
    await otherContext.close()
  }
})

test('with no scanner configured nothing is accepted or released', async ({
  page,
  baseURL
}, testInfo) => {
  test.skip(Boolean(scanUrl), 'the configured runs cover the scanner')
  test.setTimeout(120_000)
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  const db = openLocalD1()
  const a = `hf-${crypto.randomUUID()}`
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic account and company.
  try {
    await registerOwner(db, page, a, testInfo, baseURL)
    await db
      .prepare("UPDATE user SET locale='en' WHERE email=?")
      .run(`${a}@example.com`)
    await page.context().clearCookies({ name: 'starter_locale' })
    const now = new Date().toISOString()
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        "INSERT INTO recruitment_jobs(id,workspace_id,title,status,created_at,updated_at) VALUES(?,?,'Sales agent','published',?,?)"
      ).run(`${a}-job`, a, now, now)
      for (const key of ['held', 'empty']) {
        tx.prepare(
          'INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,created_at) VALUES(?,?,?,?,?)'
        ).run(`${a}-${key}`, a, `Person ${key}`, `${key}@example.com`, now)
        tx.prepare(
          "INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,'new',?,?)"
        ).run(`${a}-app-${key}`, a, `${a}-job`, `${a}-${key}`, now, now)
      }
      tx.prepare(
        'INSERT INTO recruitment_cvs(workspace_id,application_id,object_key,bytes,created_at) VALUES(?,?,?,10,?)'
      ).run(a, `${a}-app-held`, `${a}/held.pdf`, now)
    })
    const dialog = page.getByRole('dialog')
    async function openCv(name: string) {
      await page.goto(recruitmentRoute(a))
      await waitForHydration(page)
      await page.locator('#workspace-sidebar [data-nav-key=candidates]').click()
      await page.getByRole('button', { name: `Open ${name}'s profile` }).click()
      await dialog.getByRole('button', { name: /^CV/ }).click()
    }
    await openCv('Person held')
    await expect(dialog.getByText(held)).toBeVisible()
    await expect(
      dialog.getByRole('button', { name: /Download|Preview|Scan/ })
    ).toHaveCount(0)
    await openCv('Person empty')
    await expect(dialog.getByText('Uploads are disabled.')).toBeVisible()
    await expect(dialog.locator('input[type=file]')).toHaveCount(0)
    const answer = await page.request.post(VERDICTS, {
      headers: { authorization: 'Bearer ' },
      data: { scanId: 'x', sha256: 'x', verdict: 'clean' }
    })
    expect(answer.status()).toBe(503)
    const claim = await page.request.post(CLAIMS, {
      headers: { authorization: 'Bearer ' }
    })
    expect(claim.status()).toBe(503)
  } finally {
    await db.prepare('DELETE FROM recruitment_cvs WHERE workspace_id=?').run(a)
    await removeSyntheticCompanies(db, [a])
  }
})

test('the local Defender agent claims a held CV and only its verdict releases it', async ({
  page,
  baseURL
}, testInfo) => {
  test.skip(!pull, 'needs defender://local; see the top of this file')
  test.setTimeout(240_000)
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  const db = openLocalD1()
  const a = `hf-${crypto.randomUUID()}`
  const record = (key: string) =>
    db
      .prepare(
        'SELECT status,sha256,scan_id,submitted_at FROM recruitment_cvs WHERE workspace_id=? AND application_id=?'
      )
      .get(a, `${a}-app-${key}`)
  const claim = (token = agentToken) =>
    page.request.post(CLAIMS, { headers: { authorization: `Bearer ${token}` } })
  /** The real agent: one claim and its verdict, with Defender simulated. */
  const agent = (scan: 'clean' | 'infected' | 'error') =>
    runFile('go', ['test', '-count=1', '-run', 'AgainstApp', '.'], {
      cwd: resolve(testInfo.config.rootDir, '../../../tools/defender'),
      env: {
        ...process.env,
        HIREFLOW_TEST_APP: baseURL,
        HIREFLOW_TEST_TOKEN: agentToken,
        HIREFLOW_TEST_SCAN: scan
      }
    })
  const dialog = page.getByRole('dialog')
  async function openCv(key: string) {
    await page.goto(recruitmentRoute(a))
    await waitForHydration(page)
    await page.locator('#workspace-sidebar [data-nav-key=candidates]').click()
    await page.getByRole('button', { name: `Open Person ${key}'s profile` }).click()
    await dialog.getByRole('button', { name: /^CV/ }).click()
  }
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic account and company.
  try {
    await registerOwner(db, page, a, testInfo, baseURL)
    await db
      .prepare("UPDATE user SET locale='en' WHERE email=?")
      .run(`${a}@example.com`)
    await page.context().clearCookies({ name: 'starter_locale' })
    const now = new Date().toISOString()
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        "INSERT INTO recruitment_jobs(id,workspace_id,title,status,created_at,updated_at) VALUES(?,?,'Sales agent','published',?,?)"
      ).run(`${a}-job`, a, now, now)
      for (const key of ['first', 'second']) {
        tx.prepare(
          'INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,created_at) VALUES(?,?,?,?,?)'
        ).run(`${a}-${key}`, a, `Person ${key}`, `${key}@example.com`, now)
        tx.prepare(
          "INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,'new',?,?)"
        ).run(`${a}-app-${key}`, a, `${a}-job`, `${a}-${key}`, now, now)
      }
    })
    expect((await claim()).status()).toBe(204)
    for (const key of ['first', 'second']) {
      await openCv(key)
      await dialog.locator('input[type=file]').setInputFiles({
        name: 'cv.pdf',
        mimeType: 'application/pdf',
        buffer: pdf(key)
      })
      await expect(dialog.getByText(held)).toBeVisible()
      expect((await record(key))?.status).toBe('pending')
    }

    expect((await claim('wrong')).status()).toBe(401)
    // The PC was off for days.
    const stale = '2000-01-01T00:00:00.000Z'
    await db
      .prepare(
        'UPDATE recruitment_cvs SET submitted_at=? WHERE workspace_id=? AND application_id=?'
      )
      .run(stale, a, `${a}-app-first`)
    const first = await claim()
    expect(first.status()).toBe(200)
    expect(await first.body()).toEqual(pdf('first'))
    const row = await record('first')
    expect(first.headers()['x-scan-id']).toBe(row?.scan_id)
    expect(first.headers()['x-content-sha256']).toBe(row?.sha256)
    expect(row?.submitted_at).not.toBe(stale)
    // No verdict for it: the next claim moves on to the other file.
    const second = await claim()
    expect(await second.body()).toEqual(pdf('second'))
    const wrong = await page.request.post(VERDICTS, {
      headers: { authorization: `Bearer ${agentToken}` },
      data: {
        scanId: second.headers()['x-scan-id'],
        sha256: String(row?.sha256),
        verdict: 'clean'
      }
    })
    expect(wrong.status()).toBe(404)

    await agent('error')
    expect((await record('first'))?.status).toBe('pending')
    expect((await record('second'))?.status).toBe('pending')
    // The failed one went to the back, so the agent now gets the second file.
    await agent('infected')
    expect((await record('second'))?.status).toBe('rejected')
    await agent('clean')
    expect((await record('first'))?.status).toBe('clean')
    expect((await claim()).status()).toBe(204)

    await openCv('second')
    await expect(dialog.getByText('The scan rejected this file.')).toBeVisible()
    await expect(dialog.getByRole('button', { name: /Download|Preview/ })).toHaveCount(
      0
    )
    await page.goto(recruitmentRoute(a))
    await waitForHydration(page)
    await page.locator('#workspace-sidebar [data-nav-key=candidates]').click()
    await page.getByRole('button', { name: "Open Person first's profile" }).click()
    const [saved] = await Promise.all([
      page.waitForEvent('download'),
      dialog.getByRole('button', { name: /^CV/ }).click()
    ])
    expect(await readFile(await saved.path())).toEqual(pdf('first'))
  } finally {
    await db.prepare('DELETE FROM recruitment_cvs WHERE workspace_id=?').run(a)
    await removeSyntheticCompanies(db, [a])
  }
})
