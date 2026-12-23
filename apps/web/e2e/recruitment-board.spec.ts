import assert from 'node:assert/strict'
import { expect, test, type Page } from '@playwright/test'
import {
  openLocalD1,
  recruitmentRoute,
  registerOwner,
  removeSyntheticCompanies,
  seedInTransaction,
  type Transaction,
  waitForHydration
} from './recruitment-fixture'

// Reproduce: pnpm -C apps/web exec playwright test e2e/recruitment-board.spec.ts --project=chromium --no-deps --workers=1
function column(page: Page, stage: string) {
  return page.locator(`li[data-stage=${stage}]`)
}

function card(page: Page, name: string) {
  return page.locator('li[data-application]', { hasText: name })
}

test('stage board pages columns, moves by drag, keyboard and phone, and never overwrites a newer stage', async ({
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
    viewport: { width: 390, height: 844 }
  })
  const page = await ownerContext.newPage()
  const mobile = await memberContext.newPage()
  const a = `hf-${crypto.randomUUID()}`
  const b = `hf-${crypto.randomUUID()}`
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
  try {
    await registerOwner(db, page, a, testInfo, baseURL)
    const member = await registerOwner(db, mobile, b, testInfo, baseURL)
    await db
      .prepare("UPDATE user SET locale='en' WHERE email=?")
      .run(`${a}@example.com`)
    await db
      .prepare("UPDATE user SET locale='ar' WHERE email=?")
      .run(`${b}@example.com`)
    await ownerContext.clearCookies({ name: 'starter_locale' })
    await memberContext.clearCookies({ name: 'starter_locale' })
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
    })
    const ids = new Map<string, string>()
    let serial = 0
    function application(
      tx: Transaction,
      stage: string,
      name = `Applicant ${serial + 1}`
    ) {
      serial += 1
      const id = `${a}-${serial}`
      ids.set(name, id)
      tx.prepare(
        "INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,created_at) VALUES(?,?,?,?,'2026-01-01')"
      ).run(id, a, name, `${id}@example.org`)
      const at = new Date(Date.UTC(2026, 0, 1, 0, 0, serial)).toISOString()
      tx.prepare(
        'INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,?,?,?)'
      ).run(id, a, a, id, stage, at, at)
    }
    async function stageOf(name: string) {
      const row = await db
        .prepare('SELECT stage FROM recruitment_applications WHERE id=?')
        .get(ids.get(name) ?? '')
      return String(row?.stage)
    }
    await seedInTransaction(db, (tx) => {
      // 22 new applications: one more page than a column shows.
      for (let i = 0; i < 22; i += 1) {
        application(tx, 'new')
      }
      for (const name of ['Dana Drag', 'Kim Keys', 'Fay Fail', 'Cy Conflict']) {
        application(tx, 'screening', name)
      }
      application(tx, 'shortlisted', 'Lina Phone')
    })

    await page.goto(recruitmentRoute(a))
    await waitForHydration(page)
    await page.locator('#workspace-sidebar [data-nav-key=candidates]').click()
    await page.getByRole('button', { name: 'Board' }).click()

    // Each column counts every matching card and pages on its own.
    await expect(column(page, 'new').locator('h3')).toContainText('22')
    await expect(column(page, 'new').locator('li[data-application]')).toHaveCount(20)
    await expect(column(page, 'screening').locator('li[data-application]')).toHaveCount(
      4
    )
    await column(page, 'new').getByRole('button', { name: 'Next: New' }).click()
    await expect(column(page, 'new').locator('li[data-application]')).toHaveCount(2)
    await expect(column(page, 'screening').locator('li[data-application]')).toHaveCount(
      4
    )

    await page.getByRole('button', { name: 'List', exact: true }).click()
    await page.getByRole('button', { name: 'Board', exact: true }).click()
    await expect(column(page, 'new').locator('li[data-application]')).toHaveCount(2)

    // Drag a card to a visible neighbouring column with the pointer.
    await column(page, 'new').getByRole('button', { name: 'Previous: New' }).click()
    await card(page, 'Dana Drag').dragTo(column(page, 'new'), {
      targetPosition: { x: 40, y: 16 }
    })
    await expect(page.getByText('Moved Dana Drag to New.')).toBeVisible()
    await expect(column(page, 'new')).toContainText('Dana Drag')
    await expect(column(page, 'new').locator('h3')).toContainText('23')
    await expect(column(page, 'screening').locator('h3')).toContainText('3')
    expect(await stageOf('Dana Drag')).toBe('new')

    // Keyboard only: focus the Move button, open the menu, pick a stage.
    await page.getByRole('button', { name: 'Move: Kim Keys' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menu')).toBeVisible()
    await page.getByRole('menuitem', { name: 'Offer' }).press('Enter')
    // The offer stage records its pay with the move (6B).
    const basic = page.getByRole('alertdialog').getByLabel('Basic salary')
    await expect(basic).toBeFocused()
    await page.keyboard.type('12000')
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Save and move' })
      .press('Enter')
    await expect(column(page, 'offer')).toContainText('Kim Keys')
    await expect.poll(() => stageOf('Kim Keys')).toBe('offer')

    // Drag to a column that starts off-screen: holding the card near the
    // strip's edge scrolls the strip until the column can take the drop.
    const strip = page.getByRole('list', { name: 'Stage board' })
    const withdrawn = column(page, 'withdrawn')
    const source = card(page, 'Applicant 21')
    await source.scrollIntoViewIfNeeded()
    const stripBox = await strip.boundingBox()
    const sourceBox = await source.boundingBox()
    assert(stripBox && sourceBox)
    const stripRight = stripBox.x + stripBox.width
    const offscreen = await withdrawn.boundingBox()
    expect(offscreen?.x).toBeGreaterThan(stripRight)
    const y = sourceBox.y + sourceBox.height / 2
    await page.mouse.move(sourceBox.x + sourceBox.width / 2, y)
    await page.mouse.down()
    await page.mouse.move(stripRight - 30, y, { steps: 8 })
    // The drag has started: snapping is off while a card is held.
    await expect(strip).not.toHaveClass(/snap-mandatory/)
    // One more dragover at the edge, then the pointer rests: the strip keeps
    // scrolling on its own until the last column is fully in view.
    await page.mouse.move(stripRight - 10, y)
    await expect
      .poll(async () => {
        const box = await withdrawn.boundingBox()
        return box ? box.x + box.width <= stripRight + 1 : false
      })
      .toBe(true)
    await page.screenshot({ path: testInfo.outputPath('board-drag-edge.png') })
    const target = await withdrawn.boundingBox()
    assert(target)
    expect(target.x + target.width).toBeLessThanOrEqual(stripRight + 1)
    // Drop on the column at the card's height, clear of the edge zone.
    await page.mouse.move(target.x + target.width / 2, y, { steps: 4 })
    await page.mouse.up()
    await expect(page.getByText('Moved Applicant 21 to Withdrawn.')).toBeVisible()
    await expect(withdrawn).toContainText('Applicant 21')
    await expect.poll(() => stageOf('Applicant 21')).toBe('withdrawn')
    await strip.evaluate((element) => element.scrollTo({ left: 0 }))

    // A failed save returns the card and says why.
    await page.route('**/_serverFn/**', (route) =>
      route.request().method() === 'POST' &&
      route
        .request()
        .postData()
        ?.includes(ids.get('Fay Fail') ?? 'missing')
        ? route.fulfill({ status: 500, body: 'synthetic failure' })
        : route.fallback()
    )
    await page.getByRole('button', { name: 'Move: Fay Fail' }).click()
    await expect(page.getByRole('menu')).toBeVisible()
    await page.getByRole('menuitem', { name: 'Shortlisted' }).click()
    await expect(
      page.getByRole('alert').filter({ hasText: 'Fay Fail was not moved' })
    ).toBeVisible()
    await expect(column(page, 'screening')).toContainText('Fay Fail')
    await expect(column(page, 'shortlisted')).not.toContainText('Fay Fail')
    expect(await stageOf('Fay Fail')).toBe('screening')
    await page.unroute('**/_serverFn/**')

    // A recruiter on a phone in Arabic rejects Cy first, from their own board.
    await expect(column(page, 'screening')).toContainText('Cy Conflict')
    await mobile.goto(recruitmentRoute(a))
    await waitForHydration(mobile)
    await mobile.locator('nav.fixed [data-nav-key=candidates]').click()
    await mobile.getByRole('button', { name: 'لوحة' }).click()
    await expect(mobile.locator('section[dir=rtl]').first()).toBeVisible()
    await mobile.getByRole('button', { name: 'نقل: Cy Conflict' }).click()
    await expect(mobile.getByRole('menu')).toBeVisible()
    await mobile.getByRole('menuitem', { name: 'مرفوض' }).click()
    // A rejection waits for an in-app confirmation (2D.6).
    const confirm = mobile.getByRole('alertdialog')
    await expect(confirm.getByRole('button', { name: 'تراجع' })).toBeFocused()
    expect(await stageOf('Cy Conflict')).toBe('screening')
    await confirm.getByLabel('سبب الرفض').selectOption('experience')
    await confirm.getByRole('button', { name: 'رفض Cy Conflict' }).click()
    await expect.poll(() => stageOf('Cy Conflict')).toBe('rejected')

    // The owner's board still shows Cy in screening: the stale move is refused.
    await page.getByRole('button', { name: 'Move: Cy Conflict' }).click()
    await expect(page.getByRole('menu')).toBeVisible()
    await page.getByRole('menuitem', { name: 'Shortlisted' }).click()
    await expect(
      page.getByRole('alert').filter({ hasText: 'someone else changed the stage' })
    ).toBeVisible()
    await expect(column(page, 'rejected')).toContainText('Cy Conflict')
    expect(await stageOf('Cy Conflict')).toBe('rejected')

    // The list's search also filters the board.
    await page.locator('input[name=recruitment-search]').fill('Dana')
    await expect(column(page, 'new').locator('h3')).toContainText('1')
    await expect(column(page, 'new').locator('li[data-application]')).toHaveCount(1)
    await expect(column(page, 'screening').locator('h3')).toContainText('0')
    await page.screenshot({ path: testInfo.outputPath('board-en.png'), fullPage: true })

    // The Arabic phone recruiter moves another card with the Move button.
    await mobile.getByRole('button', { name: 'نقل: Lina Phone' }).click()
    await expect(mobile.getByRole('menu')).toBeVisible()
    await mobile.getByRole('menuitem', { name: 'مقابلة' }).click()
    await confirm.getByLabel('موعد المقابلة بتوقيت').fill('2027-01-10T14:30')
    await confirm.getByRole('button', { name: 'حفظ ونقل' }).click()
    await expect(mobile.getByText('نُقل Lina Phone', { exact: false })).toBeVisible()
    await expect.poll(() => stageOf('Lina Phone')).toBe('interview')
    await mobile.screenshot({ path: testInfo.outputPath('board-ar-mobile.png') })
  } finally {
    await ownerContext.close()
    await memberContext.close()
    await removeSyntheticCompanies(db, [a, b])
  }
})
