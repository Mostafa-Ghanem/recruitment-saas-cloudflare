/* oxlint-disable effect/noNodeBuiltinImport, effect/noNewPromise, no-await-in-loop, unicorn/no-await-expression-member, func-style -- The spec reads downloaded files; its steps run one after another. */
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
// Storage failures (orphans, dangling records, swapped or late files) are in
// scripts/recruitment-cv-smoke.mjs.
//
// Reproduce (no scanner):
//   pnpm -C apps/web exec playwright test e2e/recruitment-cv.spec.ts --project=chromium --no-deps --workers=1
// Reproduce (simulated scanner):
//   RECRUITMENT_CV_SCAN_URL=https://scan.invalid/ RECRUITMENT_CV_SCAN_TOKEN=test \
//   NODE_OPTIONS="--import $PWD/apps/web/e2e/provider-stub.mjs" \
//   pnpm -C apps/web exec playwright test e2e/recruitment-cv.spec.ts --project=chromium --no-deps --workers=1

const configured = Boolean(process.env.RECRUITMENT_CV_SCAN_URL)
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
  test.skip(!configured, 'needs the simulated scanner; see the top of this file')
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
  test.skip(configured, 'the configured run covers the scanner')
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
  } finally {
    await db.prepare('DELETE FROM recruitment_cvs WHERE workspace_id=?').run(a)
    await removeSyntheticCompanies(db, [a])
  }
})
