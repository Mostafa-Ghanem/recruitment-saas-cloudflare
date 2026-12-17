/* oxlint-disable effect/noNodeBuiltinImport -- The capture writes review screenshots to a folder on disk. */
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page
} from '@playwright/test'
import {
  horizontalOverflow,
  openLocalD1,
  recruitmentRoute,
  registerOwner,
  removeSyntheticCompanies,
  reviewJobs,
  seedReviewCompany,
  settle
} from './recruitment-fixture'

// Phase 2D.8 baseline: the real application with synthetic data, every
// primary screen in Arabic and English, light and dark, at every supported
// width. Only runs on request, together with the shell captures of
// workspace-navigation.spec.ts:
//   pnpm -C apps/web capture:baseline
// which writes {screen}-{lang}-{theme}-{width}.png to
// docs/recruitment/design-2d/baseline. A page that scrolls sideways is
// reported as a soft failure after every image has been written.
const folder = process.env.CAPTURE_SCREENS ?? ''

const widths = [320, 360, 390, 768, 1024, 1440] as const
type Lang = 'ar' | 'en'

const labels = {
  en: { open: "Open Noor Hassan's profile", signIn: 'Sign in' },
  ar: { open: 'افتح ملف Noor Hassan', signIn: 'تسجيل الدخول' }
} as const

test('captures the 2D.8 baseline of every primary screen', async ({
  browser,
  baseURL: configuredBaseURL
}, testInfo) => {
  test.skip(!folder, 'set CAPTURE_SCREENS to a folder to capture review screenshots')
  test.setTimeout(1_800_000)
  assert(configuredBaseURL && new URL(configuredBaseURL).hostname === 'localhost')
  const baseURL: string = configuredBaseURL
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
    const ownerId = await registerOwner(db, page, a, testInfo, baseURL)
    await seedReviewCompany(db, a, ownerId)
    const route = recruitmentRoute(a)

    async function save(view: Page, screen: string, lang: Lang, theme: string) {
      const width = view.viewportSize()?.width ?? 0
      expect
        .soft(await horizontalOverflow(view), `${screen} ${lang} ${theme} ${width}px`)
        .toBeLessThanOrEqual(0)
      await view.screenshot({
        animations: 'disabled',
        path: join(folder, `${screen}-${lang}-${theme}-${width}.png`)
      })
    }

    async function signedIn(view: Page, lang: Lang, theme: string) {
      await view.goto(route)
      await expect(view.locator('html')).toHaveAttribute('lang', lang)
      const today = view.locator('section[aria-labelledby=ats-today-title]')
      await expect(today).toBeVisible()
      await expect(today).not.toHaveAttribute('aria-busy', 'true')
      await settle(view)
      // Every Today metric keeps its number and label inside its own tile.
      const metricsFit = await today.locator('[data-metric]').evaluateAll(
        (buttons) =>
          buttons.length > 0 &&
          buttons.every((button) => {
            const box = button.getBoundingClientRect()
            return [...button.children].every((child) => {
              const bounds = child.getBoundingClientRect()
              return (
                bounds.top >= box.top &&
                bounds.bottom <= box.bottom &&
                bounds.left >= box.left &&
                bounds.right <= box.right
              )
            })
          })
      )
      expect.soft(metricsFit, `today metrics ${lang} ${theme}`).toBe(true)
      await save(view, 'today', lang, theme)

      await view.goto(`${route}?tab=jobs`)
      await expect(view.getByRole('link', { name: reviewJobs.support })).toBeVisible()
      await settle(view)
      await save(view, 'jobs', lang, theme)

      await view.goto(`${route}?tab=jobs&job=${a}-design`)
      await expect(
        view
          .locator(`[data-job-detail="${a}-design"]`)
          .getByRole('heading', { level: 2 })
      ).toHaveText(reviewJobs.design)
      await settle(view)
      await save(view, 'job-detail', lang, theme)

      await view.goto(`${route}?tab=candidates`)
      await expect(view.locator('article', { hasText: 'Noor Hassan' })).toBeVisible()
      await settle(view)
      await save(view, 'candidates', lang, theme)

      await view.goto(`${route}?tab=candidates&view=board`)
      const interview = view.locator('li[data-stage=interview]')
      await expect(interview.locator('li[data-application]')).toHaveCount(2)
      await settle(view)
      await save(view, 'pipeline', lang, theme)
      await expect(interview.locator('time').first()).toBeVisible()
      await expect(interview).toContainText(lang === 'ar' ? 'متوسط' : 'Average')

      if ((view.viewportSize()?.width ?? 0) < 768) {
        await view.locator('[data-stage-picker]').selectOption('interview')
        await expect(interview).toBeInViewport()
      }
      await interview.getByRole('button', { name: labels[lang].open }).click()
      const sheet = view.getByRole('dialog')
      await expect(sheet.getByRole('heading', { name: 'Noor Hassan' })).toBeVisible()
      await expect(sheet).toContainText('Portfolio review')
      await settle(view)
      await save(view, 'profile', lang, theme)
      await view.keyboard.press('Escape')
      await expect(sheet).toBeHidden()

      await view.goto(`${route}?action=hires`)
      await expect(view.locator('#ats-hires')).toContainText('Salma Ibrahim')
      await settle(view)
      await save(view, 'approvals', lang, theme)
    }

    async function signedOut(view: Page, lang: Lang, theme: string) {
      await view.goto('/sign-in')
      await expect(view.locator('html')).toHaveAttribute('lang', lang)
      await expect(view.getByRole('heading', { level: 1 })).toBeVisible()
      await settle(view)
      await save(view, 'sign-in', lang, theme)

      await view.goto(`/careers/${a}`)
      await expect(view.locator('html')).toHaveAttribute('lang', lang)
      await expect(view.getByText(reviewJobs.design, { exact: true })).toBeVisible()
      await settle(view)
      await save(view, 'careers', lang, theme)
    }

    async function anonymous(target: Browser, lang: Lang, mobile: boolean) {
      const context = await target.newContext({
        baseURL,
        viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
        isMobile: mobile,
        hasTouch: mobile
      })
      await context.addCookies([{ name: 'starter_locale', value: lang, url: baseURL }])
      return context
    }

    async function setTheme(context: BrowserContext, theme: string) {
      await context.addCookies([{ name: 'hireflow_theme', value: theme, url: baseURL }])
    }

    // oxlint-disable no-await-in-loop -- Captures run one at a time.
    for (const lang of ['ar', 'en'] as const) {
      await db.prepare("UPDATE user SET locale=?, timeZone='Africa/Cairo' WHERE email=?").run(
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
      const mobile = await phone.newPage()
      const guestDesktop = await anonymous(browser, lang, false)
      const guestPhone = await anonymous(browser, lang, true)
      const guests = {
        desktop: await guestDesktop.newPage(),
        phone: await guestPhone.newPage()
      }
      for (const theme of ['light', 'dark'] as const) {
        for (const width of widths) {
          const small = width < 768
          const height = small ? 844 : 900
          const owner = small ? mobile : page
          const guest = small ? guests.phone : guests.desktop
          await setTheme(owner.context(), theme)
          await setTheme(guest.context(), theme)
          await owner.setViewportSize({ width, height })
          await guest.setViewportSize({ width, height })
          await signedIn(owner, lang, theme)
          await signedOut(guest, lang, theme)
        }
      }
      await phone.close()
      await guestDesktop.close()
      await guestPhone.close()
    }
    // oxlint-enable no-await-in-loop
  } finally {
    await desktop.close()
    await removeSyntheticCompanies(db, [a])
  }
})
