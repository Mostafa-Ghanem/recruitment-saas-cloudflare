/* oxlint-disable effect/noNodeBuiltinImport -- The spec reads the downloaded export. */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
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

// Reproduce: pnpm -C apps/web exec playwright test e2e/recruitment-talent.spec.ts --project=chromium --no-deps --workers=1

const FORMULA = '=HYPERLINK("https://example.invalid","open")'

async function openPanel(page: Page, workspace: string, title: string, open: string) {
  await page.goto(`${recruitmentRoute(workspace)}?tab=candidates`)
  await waitForHydration(page)
  const panel = page.getByRole('region', { name: title, exact: true })
  await panel.getByRole('button', { name: open, exact: true }).click()
  return panel
}

/** Rewrites ids in outgoing server-function calls, as a hostile client would. */
async function tamper(page: Page, from: string, to: string) {
  await page.route('**/_serverFn/**', async (route) => {
    const body = route.request().postData()
    await (body
      ? route.continue({ postData: body.replaceAll(from, to) })
      : route.continue())
  })
}

test('bulk actions report each record, retry only the failed ones and export safely', async ({
  browser,
  baseURL
}, testInfo) => {
  test.setTimeout(180_000)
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
  const page = await ownerContext.newPage()
  const phone = await otherContext.newPage()
  const a = `hf-${crypto.randomUUID()}`
  const b = `hf-${crypto.randomUUID()}`
  async function count(sql: string, ...params: Array<string>) {
    const row = await db.prepare(`SELECT COUNT(*) AS n FROM ${sql}`).get(...params)
    return Number(row?.n)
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
      function job(id: string, company: string, title: string) {
        tx.prepare(
          "INSERT INTO recruitment_jobs(id,workspace_id,title,status,created_at,updated_at) VALUES(?,?,?,'published',?,?)"
        ).run(id, company, title, now, now)
      }
      job(`${a}-sales`, a, 'Sales agent')
      job(`${a}-support`, a, 'Support agent')
      job(`${b}-sales`, b, 'Other company job')
      tx.prepare("INSERT INTO recruitment_access VALUES(?,?,'interviewer',?)").run(
        `${a}-member`,
        a,
        `${a}-sales`
      )
      function apply(
        key: string,
        company: string,
        name: string,
        email: string,
        number: string
      ) {
        tx.prepare(
          'INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,phone,created_at) VALUES(?,?,?,?,?,?)'
        ).run(`${key}-candidate`, company, name, email, number, now)
        tx.prepare(
          "INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,'new',?,?)"
        ).run(key, company, `${company}-sales`, `${key}-candidate`, now, now)
      }
      apply(`${a}-1`, a, FORMULA, 'one@example.com', '')
      apply(`${a}-2`, a, 'Mona Adel', '', '+201000000002')
      apply(`${a}-3`, a, 'No Contact', '', '')
      apply(`${b}-1`, b, 'Foreign Person', 'foreign@example.com', '')
    })

    // A move: the count comes first, and a record changed meanwhile fails alone.
    const panel = await openPanel(page, a, 'Talent pool and bulk actions', 'Open')
    const selectAll = panel.getByRole('checkbox', { name: /Select all listed/ })
    const preview = panel.getByRole('region', { name: 'Before anything changes' })
    const results = panel.getByRole('region', { name: 'Results' })
    await selectAll.click()
    await panel.locator('select[name=talent-target]').selectOption('screening')
    await panel.getByRole('button', { name: 'Preview move' }).click()
    await expect(preview).toContainText('Ready: 3')
    expect(
      await count("recruitment_applications WHERE workspace_id=? AND stage='new'", a)
    ).toBe(3)
    await db
      .prepare("UPDATE recruitment_applications SET stage='shortlisted' WHERE id=?")
      .run(`${a}-2`)
    await preview.getByRole('button', { name: 'Confirm for 3' }).click()
    await expect(results.locator('[data-result=done]')).toHaveCount(2)
    await expect(results.locator('[data-result=failed]')).toContainText(
      'Changed by someone else'
    )
    await results.getByRole('button', { name: 'Retry failed only (1)' }).click()
    await expect(preview).toContainText('Ready: 1')
    await preview.getByRole('button', { name: 'Confirm for 1' }).click()
    await expect(results.locator('[data-result=done]')).toHaveCount(3)
    // The successful moves ran once each.
    expect(
      await count(
        "recruitment_stage_history WHERE workspace_id=? AND to_stage='screening'",
        a
      )
    ).toBe(3)

    // Into the pool, then invitations: one has no contact details yet.
    await selectAll.click()
    await panel.getByRole('button', { name: 'Preview adding to pool' }).click()
    await preview.getByRole('button', { name: 'Confirm for 3' }).click()
    await expect(results.locator('[data-result=done]')).toHaveCount(3)
    await panel.getByRole('button', { name: 'Talent pool', exact: true }).click()
    await selectAll.click()
    await panel.locator('select[name=talent-invite-job]').selectOption(`${a}-support`)
    await panel.getByRole('button', { name: 'Preview invitations' }).click()
    await expect(preview).toContainText('No email or message is sent')
    await expect(preview).toContainText('Ready: 2')
    await preview.getByRole('button', { name: 'Confirm for 2' }).click()
    await expect(results.locator('[data-result=failed]')).toContainText(
      'No email or phone'
    )
    await db
      .prepare('UPDATE recruitment_candidates SET email=? WHERE id=?')
      .run('three@example.com', `${a}-3-candidate`)
    await results.getByRole('button', { name: 'Retry failed only (1)' }).click()
    await preview.getByRole('button', { name: 'Confirm for 1' }).click()
    await expect(results.locator('[data-result=done]')).toHaveCount(3)
    expect(await count('recruitment_job_invitations WHERE workspace_id=?', a)).toBe(3)
    await expect(panel.getByText('(not sent)').first()).toBeVisible()

    // A saved filter comes back after a reload.
    await panel.locator('input[name=talent-search]').fill('Mona')
    await panel.locator('input[name=talent-filter-name]').fill('Mona only')
    await panel.getByRole('button', { name: 'Save filter' }).click()
    await expect(panel.locator('select[name=talent-saved] option')).toHaveCount(2)
    const again = await openPanel(page, a, 'Talent pool and bulk actions', 'Open')
    await again
      .locator('select[name=talent-saved]')
      .selectOption({ label: 'Mona only' })
    await expect(again.locator('input[name=talent-search]')).toHaveValue('Mona')
    await expect(
      again.getByRole('button', { name: 'Talent pool', exact: true })
    ).toHaveAttribute('aria-pressed', 'true')
    await expect(again.getByRole('listitem')).toHaveCount(1)
    await again.locator('input[name=talent-search]').fill('')
    await expect(again.getByRole('listitem')).toHaveCount(3)

    // Export: formulas are text, and no other company's row is in the file.
    async function exported(button: string) {
      const waiting = page.waitForEvent('download')
      await again.getByRole('button', { name: button }).click()
      const download = await waiting
      return readFile(await download.path(), 'utf8')
    }
    const csv = await exported('Export all matching')
    expect(csv).toContain(`"'${FORMULA.replaceAll('"', '""')}"`)
    expect(csv).toContain(`"'+201000000002"`)
    expect(csv).not.toMatch(/(^|,)"[=+\-@]/m)
    expect(csv).not.toContain('Foreign')
    expect(csv.trim().split('\r\n')).toHaveLength(4)

    // Another company's ids, sent by hand, select nothing.
    await again.getByRole('checkbox', { name: /Mona Adel/ }).click()
    await tamper(page, `${a}-2-candidate`, `${b}-1-candidate`)
    const foreign = await exported('Export selected (1)')
    expect(foreign.trim().split('\r\n')).toHaveLength(1)
    await again.getByRole('button', { name: 'Preview removal from pool' }).click()
    await expect(
      again.getByRole('region', { name: 'Before anything changes' })
    ).toContainText('Not available in this company')
    await page.unrouteAll({ behavior: 'wait' })

    // Arabic at 320px, by keyboard; then the interviewer asks for the other company.
    const narrow = await openPanel(phone, b, 'قاعدة المواهب والإجراءات الجماعية', 'فتح')
    await narrow.getByRole('checkbox', { name: /Foreign Person/ }).press('Space')
    await narrow.getByRole('button', { name: 'معاينة النقل' }).press('Enter')
    await expect(narrow.getByRole('region', { name: 'قبل أي تغيير' })).toContainText(
      'جاهز: 1'
    )
    expect(await horizontalOverflow(phone)).toBeLessThanOrEqual(0)
    await narrow.screenshot({ path: testInfo.outputPath('talent-ar-320.png') })
    await tamper(phone, b, a)
    await narrow.locator('input[name=talent-search]').fill('a')
    await expect(narrow.getByRole('alert')).toBeVisible()
    await expect(narrow.getByText('Mona Adel')).toHaveCount(0)
    await phone.unrouteAll({ behavior: 'wait' })
    expect(await count('recruitment_talent_pool WHERE workspace_id=?', a)).toBe(3)
  } finally {
    await ownerContext.close()
    await otherContext.close()
    await removeSyntheticCompanies(db, [a, b])
  }
})
