/* oxlint-disable effect/noNodeBuiltinImport -- The capture writes review screenshots to a folder on disk. */
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import {
  openLocalD1,
  recruitmentRoute,
  registerOwner,
  removeSyntheticCompanies,
  seedInTransaction
} from './recruitment-fixture'

// Review screenshots of Today, the stage board and the candidate profile in
// English and Arabic, on a desktop and a phone. Only runs on request:
// CAPTURE_SCREENS=<folder> pnpm -C apps/web exec playwright test e2e/recruitment-screens.spec.ts --project=chromium --no-deps --workers=1
const folder = process.env.CAPTURE_SCREENS ?? ''

const people: Array<[string, string, string]> = [
  ['Noor Hassan', 'interview', 'Product designer'],
  ['Omar Khalil', 'interview', 'Product designer'],
  ['Layla Mansour', 'screening', 'Product designer'],
  ['Youssef Adel', 'new', 'Support specialist'],
  ['Mariam Fawzy', 'new', 'Support specialist'],
  ['Karim Saeed', 'new', 'Product designer'],
  ['Hana Tarek', 'shortlisted', 'Support specialist'],
  ['Ali Nabil', 'offer', 'Product designer'],
  ['Salma Ibrahim', 'hired', 'Support specialist'],
  ['Tamer Fathy', 'rejected', 'Support specialist'],
  ['Dina Samir', 'screening', 'Support specialist'],
  ['Rami Aziz', 'withdrawn', 'Product designer']
]

async function settle(page: Page) {
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => document.fonts.ready)
}

test('captures Today, the stage board and the candidate profile for review', async ({
  browser,
  baseURL
}, testInfo) => {
  test.skip(!folder, 'set CAPTURE_SCREENS to a folder to capture review screenshots')
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  mkdirSync(folder, { recursive: true })
  const db = openLocalD1()
  const desktop = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 900 }
  })
  const page = await desktop.newPage()
  const a = `hf-${crypto.randomUUID()}`
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic account and company.
  try {
    await registerOwner(db, page, a, testInfo, baseURL)
    const owner = String(
      db.prepare('SELECT id FROM user WHERE email=?').get(`${a}@example.com`)?.id
    )
    const now = Date.now()
    function iso(offset: number) {
      return new Date(now + offset).toISOString()
    }
    function activity(
      index: number,
      kind: string,
      details: string,
      scheduled: string | null,
      score: number | null,
      created: string
    ) {
      db.prepare(
        `INSERT INTO recruitment_hiring_activities
        (id,workspace_id,application_id,actor_user_id,kind,details,scheduled_at,score,created_at)
        VALUES(?,?,?,?,?,?,?,?,?)`
      ).run(
        crypto.randomUUID(),
        a,
        `${a}-${index}`,
        owner,
        kind,
        details,
        scheduled,
        score,
        created
      )
    }
    seedInTransaction(db, () => {
      for (const [id, title] of [
        [`${a}-design`, 'Product designer'],
        [`${a}-support`, 'Support specialist']
      ]) {
        db.prepare(
          "INSERT INTO recruitment_jobs(id,workspace_id,title,created_at,updated_at) VALUES(?,?,?,'2026-01-01','2026-01-01')"
        ).run(id, a, title)
      }
      people.forEach(([name, stage, title], index) => {
        const id = `${a}-${index}`
        const job = title === 'Product designer' ? `${a}-design` : `${a}-support`
        db.prepare(
          'INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,phone,created_at) VALUES(?,?,?,?,?,?)'
        ).run(
          id,
          a,
          name,
          `${name.split(' ')[0]?.toLowerCase()}@example.org`,
          `+2010000000${String(index).padStart(2, '0')}`,
          iso(-86_400_000 * (index + 2))
        )
        db.prepare(
          'INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,?,?,?)'
        ).run(
          id,
          a,
          job,
          id,
          stage,
          iso(-86_400_000 * (index + 2)),
          iso(-60_000 * index)
        )
      })
      // Noor: interviewed yesterday, evaluated, with a note; another today.
      activity(
        0,
        'interview',
        'Portfolio review',
        iso(-26 * 3_600_000),
        null,
        iso(-3 * 86_400_000)
      )
      activity(
        0,
        'feedback',
        'Clear process, strong research.',
        null,
        5,
        iso(-20 * 3_600_000)
      )
      activity(
        0,
        'note',
        'Prefers a hybrid schedule.',
        null,
        null,
        iso(-19 * 3_600_000)
      )
      activity(
        0,
        'interview',
        'Panel interview',
        iso(2 * 3_600_000),
        null,
        iso(-3_600_000)
      )
      // Omar: interviewed yesterday, still waiting for an evaluation.
      activity(
        1,
        'interview',
        'First interview',
        iso(-25 * 3_600_000),
        null,
        iso(-2 * 86_400_000)
      )
      // Salma: hired and referred to HR for approval.
      activity(8, 'handoff', '', null, null, iso(-3_600_000))
    })

    const labels = {
      en: {
        candidates: 'Candidates',
        board: 'Board',
        open: "Open Noor Hassan's profile"
      },
      ar: { candidates: 'المرشحون', board: 'لوحة', open: 'افتح ملف Noor Hassan' }
    }
    async function capture(view: Page, lang: 'en' | 'ar', device: string) {
      const text = labels[lang]
      function save(feature: string) {
        return view.screenshot({
          path: join(folder, `${feature}-${lang}-${device}.png`)
        })
      }

      await view.goto(recruitmentRoute(a))
      await expect(view.locator('section[lang]').first()).toHaveAttribute('lang', lang)
      const today = view.locator('section[aria-labelledby=ats-today-title]')
      await expect(today).toBeVisible()
      await expect(today).not.toHaveAttribute('aria-busy', 'true')
      await settle(view)
      await today.scrollIntoViewIfNeeded()
      await save('today')

      await view.getByRole('tab', { name: text.candidates }).click()
      await view.getByRole('button', { name: text.board, exact: true }).click()
      const interview = view.locator('li[data-stage=interview]')
      await expect(interview.locator('li[data-application]')).toHaveCount(2)
      await settle(view)
      await view.locator('li[data-stage=new]').scrollIntoViewIfNeeded()
      await view.evaluate(() => window.scrollBy({ top: -120 }))
      await save('board')

      await interview.getByRole('button', { name: text.open }).click()
      const sheet = view.getByRole('dialog')
      await expect(sheet.getByRole('heading', { name: 'Noor Hassan' })).toBeVisible()
      await expect(sheet).toContainText('Portfolio review')
      await settle(view)
      await save('profile')
      await view.keyboard.press('Escape')
      await expect(sheet).toBeHidden()
    }

    // oxlint-disable no-await-in-loop -- Each language is captured after the last one.
    for (const lang of ['en', 'ar'] as const) {
      db.prepare("UPDATE user SET locale=?, timeZone='Africa/Cairo' WHERE email=?").run(
        lang,
        `${a}@example.com`
      )
      await desktop.clearCookies({ name: 'starter_locale' })
      const phone = await browser.newContext({
        baseURL,
        storageState: await desktop.storageState(),
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true
      })
      await capture(page, lang, 'desktop')
      await capture(await phone.newPage(), lang, 'mobile')
      await phone.close()
    }
    // oxlint-enable no-await-in-loop
  } finally {
    await desktop.close()
    removeSyntheticCompanies(db, [a])
    db.close()
  }
})
