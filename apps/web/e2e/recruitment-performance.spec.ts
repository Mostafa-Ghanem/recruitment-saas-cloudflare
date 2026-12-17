/* oxlint-disable effect/noNodeBuiltinImport -- The measurement writes its results to a JSON file on disk. */
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import {
  openLocalD1,
  recruitmentRoute,
  registerOwner,
  removeSyntheticCompanies,
  seedReviewCompany,
  settle
} from './recruitment-fixture'

// Phase 2D.8 performance: TTFB, FCP, LCP, CLS and TBT of Today and the
// pipeline, and the cost of opening the candidate profile from the pipeline
// (the profile has no URL of its own before 2D.6). Arabic and English, light
// and dark, at 390px (a touch phone) and 1440px. Each load is a new browser
// context, so every load starts with an empty cache. Phones are measured
// twice: unthrottled and with the CPU slowed four times (Chrome DevTools
// Protocol Emulation.setCPUThrottlingRate). Only runs on request:
//   MEASURE_PERF=<file.json> pnpm -C apps/web exec playwright test e2e/recruitment-performance.spec.ts --project=chromium --no-deps --workers=1
const output = process.env.MEASURE_PERF ?? ''
const runs = Number(process.env.MEASURE_RUNS ?? 3)

type Sample = {
  ttfb: number
  fcp: number
  lcp: number
  cls: number
  tbt: number
  scriptKiB: number
  requests: number
}

// In-page code is plain JavaScript: it runs in the browser before the app.
const observe = `(() => {
  const state = { lcp: 0, cls: 0, longTasks: [], events: [] }
  window.hireflowPerf = state
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) state.lcp = entry.startTime
  }).observe({ type: 'largest-contentful-paint', buffered: true })
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) if (!entry.hadRecentInput) state.cls += entry.value
  }).observe({ type: 'layout-shift', buffered: true })
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) state.longTasks.push([entry.startTime, entry.duration])
  }).observe({ type: 'longtask', buffered: true })
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) state.events.push([entry.name, entry.startTime, entry.duration])
  }).observe({ type: 'event', buffered: true, durationThreshold: 16 })
})()`

// TBT: long-task time beyond 50 ms after FCP (load) or after the click.
const readLoad = `(() => {
  const perf = window.hireflowPerf
  const navigation = performance.getEntriesByType('navigation')[0]
  const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0
  const resources = performance.getEntriesByType('resource')
  const scripts = resources.filter((entry) => entry.initiatorType === 'script' || entry.name.endsWith('.js'))
  return {
    ttfb: navigation ? navigation.responseStart - navigation.startTime : 0,
    fcp,
    lcp: perf.lcp,
    cls: perf.cls,
    tbt: perf.longTasks.filter(([start]) => start >= fcp).reduce((sum, [, duration]) => sum + Math.max(0, duration - 50), 0),
    scriptKiB: scripts.reduce((sum, entry) => sum + entry.encodedBodySize, 0) / 1024,
    requests: resources.length
  }
})()`

const markClick = `({ at: performance.now(), cls: window.hireflowPerf.cls })`

const nextFrame = `new Promise((resolve) => requestAnimationFrame(() => resolve(performance.now())))`

function readOpen(at: number, cls: number, shown: number) {
  return `(() => {
    const perf = window.hireflowPerf
    const at = ${at}
    return {
      visibleMs: ${shown} - at,
      clickEventMs: Math.max(0, ...perf.events.filter(([name, start]) => start >= at && /click|pointer/.test(name)).map(([, , duration]) => duration)),
      tbt: perf.longTasks.filter(([start]) => start >= at).reduce((sum, [, duration]) => sum + Math.max(0, duration - 50), 0),
      cls: perf.cls - ${cls}
    }
  })()`
}

/** Reads the page-load metrics once the page is quiet. */
async function loadMetrics(page: Page): Promise<Sample> {
  await settle(page)
  // A quiet second after network idle stands in for Lighthouse's TTI window.
  await page.waitForTimeout(1000)
  const sample: Sample = await page.evaluate(readLoad)
  return sample
}

async function throttle(page: Page, rate: number) {
  if (rate > 1) {
    const session = await page.context().newCDPSession(page)
    await session.send('Emulation.setCPUThrottlingRate', { rate })
  }
}

function median(values: Array<number>) {
  const sorted = values.toSorted((x, y) => x - y)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

function summarize(samples: Array<Record<string, number>>): Record<string, number> {
  const first = samples[0]
  assert(first)
  return Object.fromEntries(
    Object.keys(first).map((key) => [
      key,
      Math.round(median(samples.map((sample) => sample[key] ?? 0)) * 1000) / 1000
    ])
  )
}

test('measures load and interaction performance of Today, the pipeline and the profile', async ({
  browser,
  baseURL: configuredBaseURL
}, testInfo) => {
  test.skip(!output, 'set MEASURE_PERF to a JSON file to measure performance')
  test.setTimeout(1_800_000)
  assert(configuredBaseURL && new URL(configuredBaseURL).hostname === 'localhost')
  const baseURL: string = configuredBaseURL
  const db = openLocalD1()
  const desktop = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 900 }
  })
  const a = `hf-${crypto.randomUUID()}`
  const results: Array<Record<string, string | number>> = []
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic account and company.
  try {
    const ownerId = await registerOwner(
      db,
      await desktop.newPage(),
      a,
      testInfo,
      baseURL
    )
    await seedReviewCompany(db, a, ownerId)
    const route = recruitmentRoute(a)
    const screens = {
      today: route,
      pipeline: `${route}?tab=candidates&view=board`
    }

    async function fresh(width: number, theme: string): Promise<BrowserContext> {
      const phone = width < 768
      const context = await browser.newContext({
        baseURL,
        storageState: await desktop.storageState(),
        viewport: { width, height: phone ? 844 : 900 },
        isMobile: phone,
        hasTouch: phone
      })
      await context.addCookies([{ name: 'hireflow_theme', value: theme, url: baseURL }])
      await context.addInitScript(observe)
      return context
    }

    // oxlint-disable no-await-in-loop -- Measurements must not overlap.
    for (const lang of ['ar', 'en'] as const) {
      await db.prepare("UPDATE user SET locale=?, timeZone='Africa/Cairo' WHERE email=?").run(
        lang,
        `${a}@example.com`
      )
      await desktop.clearCookies({ name: 'starter_locale' })
      for (const theme of ['light', 'dark'] as const) {
        for (const [width, cpu] of [
          [390, 1],
          [390, 4],
          [1440, 1]
        ] as const) {
          for (const [screen, url] of Object.entries(screens)) {
            const samples: Array<Sample> = []
            for (let run = 0; run < runs; run += 1) {
              const context = await fresh(width, theme)
              const page = await context.newPage()
              await throttle(page, cpu)
              await page.goto(url)
              await expect(page.locator('html')).toHaveAttribute('lang', lang)
              samples.push(await loadMetrics(page))
              await context.close()
            }
            results.push({
              screen,
              lang,
              theme,
              width,
              cpu,
              runs,
              ...summarize(samples)
            })
          }

          // Opening the profile from the loaded pipeline.
          const samples: Array<Record<string, number>> = []
          for (let run = 0; run < runs; run += 1) {
            const context = await fresh(width, theme)
            const page = await context.newPage()
            await throttle(page, cpu)
            await page.goto(screens.pipeline)
            const interview = page.locator('li[data-stage=interview]')
            await expect(interview.locator('li[data-application]')).toHaveCount(2)
            await settle(page)
            if (width < 768) {
              await page.locator('[data-stage-picker]').selectOption('interview')
            }
            const before: { at: number; cls: number } = await page.evaluate(markClick)
            await interview
              .getByRole('button', {
                name:
                  lang === 'ar' ? 'افتح ملف Noor Hassan' : "Open Noor Hassan's profile"
              })
              .click()
            const sheet = page.getByRole('dialog')
            await expect(sheet).toContainText('Portfolio review')
            const shownAt: number = await page.evaluate(nextFrame)
            await settle(page)
            await page.waitForTimeout(500)
            const opened: Record<string, number> = await page.evaluate(
              readOpen(before.at, before.cls, shownAt)
            )
            samples.push(opened)
            await context.close()
          }
          results.push({
            screen: 'profile-open',
            lang,
            theme,
            width,
            cpu,
            runs,
            ...summarize(samples)
          })
        }
      }
    }
    // oxlint-enable no-await-in-loop
    mkdirSync(dirname(output), { recursive: true })
    writeFileSync(
      output,
      JSON.stringify(
        {
          measuredAt: new Date().toISOString(),
          baseURL,
          browser: `${browser.browserType().name()} ${browser.version()}`,
          results
        },
        null,
        2
      )
    )
  } finally {
    await desktop.close()
    await removeSyntheticCompanies(db, [a])
  }
})
