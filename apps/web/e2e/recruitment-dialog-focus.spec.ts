import assert from 'node:assert/strict'
import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  openLocalD1,
  recruitmentRoute,
  registerOwner,
  removeSyntheticCompanies,
  seedInTransaction
} from './recruitment-fixture'

/**
 * Keyboard focus in the recruitment dialogs, in every browser project:
 * the candidate profile sheet keeps Tab and Shift+Tab inside and wraps, and
 * every way out of the job and candidate dialogs hands focus back to the
 * control that opened them (WCAG 2.4.3 Focus Order).
 */

/** The focused element, named so a failure says where focus went. */
function focused(page: Page) {
  return page.evaluate(() => {
    const active = document.activeElement
    if (!active || active === document.body) {
      return 'BODY'
    }
    const where = active.closest('[role=dialog], dialog[open]') ? 'in' : 'out'
    const name =
      active.getAttribute('aria-label') ??
      active.getAttribute('name') ??
      active.textContent.trim().slice(0, 40)
    return `${where}:${active.tagName.toLowerCase()}:${name}`
  })
}

/**
 * Presses `key` until focus comes back to where it started and returns the
 * stops. Base UI's focus guards hand focus back on the next animation frame,
 * so each stop is read once focus has left the guard, as it has for a person.
 */
async function cycle(page: Page, key: 'Tab' | 'Shift+Tab') {
  const start = await focused(page)
  const stops: Array<string> = []
  // oxlint-disable no-await-in-loop -- Each key press moves focus from where the last one left it.
  for (let step = 0; step < 20; step += 1) {
    await page.keyboard.press(key)
    await expect
      .poll(() =>
        page.evaluate(() =>
          document.activeElement?.hasAttribute('data-base-ui-focus-guard')
        )
      )
      .toBe(false)
    const stop = await focused(page)
    stops.push(stop)
    if (stop === start) {
      break
    }
  }
  // oxlint-enable no-await-in-loop
  return { start, stops }
}

async function expectTrapped(page: Page, sheet: Locator) {
  await expect
    .poll(() => sheet.evaluate((node) => node.contains(document.activeElement)))
    .toBe(true)
  for (const key of ['Tab', 'Shift+Tab'] as const) {
    // oxlint-disable-next-line no-await-in-loop -- The two directions run one after the other.
    const { start, stops } = await cycle(page, key)
    expect(
      stops.every((stop) => stop.startsWith('in:')),
      `${key}: ${stops.join(' | ')}`
    ).toBe(true)
    // Wrapped: last→first for Tab, first→last for Shift+Tab.
    expect(stops.at(-1), `${key}: ${stops.join(' | ')}`).toBe(start)
    expect(stops.length, `${key}: ${stops.join(' | ')}`).toBeGreaterThan(1)
  }
}

/**
 * Opens the profile with Enter from a freshly loaded list. The rows are drawn
 * on the server, so on a busy runner Enter can land before the page is
 * interactive, and a busy local D1 can answer the whole page with "Temporarily
 * unavailable". Retry both within a bound rather than wait out the test.
 */
async function openWithKeyboard(page: Page, opener: Locator, heading: Locator) {
  const unavailable = page.getByRole('heading', { name: 'Temporarily unavailable' })
  await expect(async () => {
    if (await unavailable.isVisible()) {
      await page.reload()
    }
    await opener.focus({ timeout: 5000 })
    await page.keyboard.press('Enter')
    await expect(heading).toBeVisible({ timeout: 5000 })
  }).toPass({ timeout: 45_000 })
}

// Reproduce: pnpm -C apps/web exec playwright test e2e/recruitment-dialog-focus.spec.ts --project=firefox --no-deps --workers=1
test('recruitment dialogs keep keyboard focus inside and return it to their opener', async ({
  browser,
  baseURL
}, testInfo) => {
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  const db = openLocalD1()
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 800 }
  })
  const page = await context.newPage()
  const a = `hf-${crypto.randomUUID()}`
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
  try {
    await registerOwner(db, page, a, testInfo, baseURL)
    await db
      .prepare("UPDATE user SET locale='en' WHERE email=?")
      .run(`${a}@example.com`)
    await context.clearCookies({ name: 'starter_locale' })
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        "INSERT INTO recruitment_jobs(id,workspace_id,title,status,created_at,updated_at) VALUES(?,?,'Focus designer','published','2026-01-01','2026-01-01')"
      ).run(`${a}-job`, a)
      tx.prepare(
        "INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,created_at) VALUES(?,?,'Rana Focus','rana@example.org','2026-01-01')"
      ).run(`${a}-rana`, a)
      tx.prepare(
        "INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,'new','2026-01-01','2026-01-01')"
      ).run(`${a}-rana`, a, `${a}-job`, `${a}-rana`)
    })

    // Candidate profile sheet: Tab and Shift+Tab wrap inside; Escape returns.
    await page.goto(`${recruitmentRoute(a)}?tab=candidates`)
    const open = page.getByRole('button', { name: "Open Rana Focus's profile" })
    const sheet = page.getByRole('dialog')
    await openWithKeyboard(
      page,
      open,
      sheet.getByRole('heading', { name: 'Rana Focus' })
    )
    await expectTrapped(page, sheet)
    await page.keyboard.press('Escape')
    await expect(sheet).toBeHidden()
    await expect(open).toBeFocused()

    // Job and candidate dialogs: each way out returns focus to the opener.
    const newJob = page.getByRole('button', { name: 'New job', exact: true }).first()
    const addCandidate = page
      .getByRole('button', { name: 'Add candidate', exact: true })
      .first()
    const modal = page.locator('dialog[open]')
    const ways: Array<[string, Locator, (dialog: Locator) => Promise<void>]> = [
      [
        'job: Close',
        newJob,
        (dialog) => dialog.getByRole('button', { name: 'Close' }).press('Enter')
      ],
      [
        'job: Cancel',
        newJob,
        (dialog) => dialog.getByRole('button', { name: 'Cancel' }).press('Enter')
      ],
      ['job: Escape', newJob, () => page.keyboard.press('Escape')],
      ['candidate: Escape', addCandidate, () => page.keyboard.press('Escape')],
      [
        'candidate: Close',
        addCandidate,
        (dialog) => dialog.getByRole('button', { name: 'Close' }).press('Enter')
      ]
    ]
    for (const [way, opener, leave] of ways) {
      // oxlint-disable-next-line no-await-in-loop -- One dialog is open at a time.
      await opener.focus()
      // oxlint-disable-next-line no-await-in-loop
      await page.keyboard.press('Enter')
      // oxlint-disable-next-line no-await-in-loop
      await expect(modal, way).toBeVisible()
      // The first field, not the Close button, takes focus when it opens.
      // oxlint-disable-next-line no-await-in-loop
      await expect
        .poll(() => focused(page), way)
        .toMatch(/^in:input:(job-title|candidate-name)$/)
      // oxlint-disable-next-line no-await-in-loop
      await leave(modal)
      // oxlint-disable-next-line no-await-in-loop
      await expect(modal, way).toBeHidden()
      // oxlint-disable-next-line no-await-in-loop
      await expect(opener, way).toBeFocused()
    }
  } finally {
    await context.close()
    await removeSyntheticCompanies(db, [a])
  }
})
