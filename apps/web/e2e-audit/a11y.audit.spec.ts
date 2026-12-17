/* Phase 2D accessibility audit (not part of the product suite).
 * axe-core (WCAG 2.0/2.1 A+AA) on the core screens in Arabic RTL and English LTR,
 * light and dark, plus a keyboard pass: tab order, focus visibility, skip link,
 * dialog focus containment and return, heading outline and landmarks.
 * Writes JSON + screenshots to AUDIT_OUT. */
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
// Installed outside the repo so the lockfile stays untouched.
import AxeBuilder from '@axe-core/playwright'
import {
  openLocalD1,
  recruitmentRoute,
  registerOwner,
  removeSyntheticCompanies,
  seedInTransaction
} from '../e2e/recruitment-fixture'

const out = process.env.AUDIT_OUT ?? '/tmp/a11y-audit'
const companyName = 'شركة الندى للتجارة والمقاولات العامة'
const jobs: Array<[string, string, string]> = [
  ['realty', 'مستشار عقاري', 'published'],
  ['crm', 'مسؤول CRM', 'published'],
  ['design', 'مصمم جرافيك أول للهوية البصرية والحملات الرقمية', 'draft'],
  ['growth', 'Performance Marketer', 'published']
]
const people: Array<[string, string, string]> = [
  ['عبد الرحمن محمد الشهري', 'interview', 'realty'],
  ['Noor Hassan', 'interview', 'design'],
  ['Mohammed Abdulaziz Al-Qahtani', 'screening', 'crm'],
  ['ليلى منصور', 'new', 'growth'],
  ['Mariam Fawzy', 'shortlisted', 'realty'],
  ['يوسف عادل', 'offer', 'design'],
  ['Salma Ibrahim', 'hired', 'crm']
]

type Finding = {
  screen: string
  lang: string
  theme: string
  browser: string
  violations: Array<{
    id: string
    impact: string | null | undefined
    tags: Array<string>
    help: string
    nodes: Array<{ target: string; summary: string; html: string }>
  }>
  incomplete: Array<{ id: string; count: number }>
}

const results: Array<Finding> = []
const keyboard: Array<Record<string, unknown>> = []

async function settle(page: Page) {
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
}

async function scan(page: Page, screen: string, lang: string, theme: string, browser: string) {
  await settle(page)
  const r = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
    .analyze()
  results.push({
    screen,
    lang,
    theme,
    browser,
    violations: r.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      tags: v.tags.filter((t) => t.startsWith('wcag')),
      help: v.help,
      nodes: v.nodes.slice(0, 8).map((n) => ({
        target: n.target.join(' '),
        summary: (n.failureSummary ?? '').slice(0, 300),
        html: n.html.slice(0, 200)
      }))
    })),
    incomplete: r.incomplete.map((v) => ({ id: v.id, count: v.nodes.length }))
  })
  await page.screenshot({
    path: join(out, browser, `${screen}-${lang}-${theme}.png`),
    fullPage: false
  })
}

/** Headings and landmarks as a screen reader would list them. */
async function outline(page: Page) {
  return page.evaluate(() => {
    const visible = (el: Element) => {
      const s = getComputedStyle(el)
      return s.display !== 'none' && s.visibility !== 'hidden'
    }
    const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role=heading]')]
      .filter(visible)
      .map((h) => `${h.tagName}:${(h.textContent ?? '').trim().slice(0, 50)}`)
    const landmarks = [
      ...document.querySelectorAll(
        'main,nav,header,footer,aside,[role=main],[role=navigation],[role=banner],[role=contentinfo],[role=region],section[aria-label],section[aria-labelledby],[role=search],form[aria-label]'
      )
    ].map(
      (l) =>
        `${l.tagName.toLowerCase()}${l.getAttribute('role') ? `[${l.getAttribute('role')}]` : ''}:${l.getAttribute('aria-label') ?? (l.getAttribute('aria-labelledby') ? document.getElementById(l.getAttribute('aria-labelledby') ?? '')?.textContent?.trim().slice(0, 40) : '')}`
    )
    return { headings, landmarks, lang: document.documentElement.lang, dir: document.documentElement.dir, title: document.title }
  })
}

/** Presses Tab n times and records where focus goes and whether it is visible. */
async function tabWalk(page: Page, n: number) {
  const stops: Array<Record<string, unknown>> = []
  for (let i = 0; i < n; i += 1) {
    // oxlint-disable-next-line no-await-in-loop
    await page.keyboard.press('Tab')
    // oxlint-disable-next-line no-await-in-loop
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null
      if (!el || el === document.body) return { tag: 'body' }
      const s = getComputedStyle(el)
      const r = el.getBoundingClientRect()
      const labelled = el.getAttribute('aria-labelledby')
      const name =
        el.getAttribute('aria-label') ??
        (labelled ? document.getElementById(labelled)?.textContent : null) ??
        (el as HTMLInputElement).labels?.[0]?.textContent ??
        el.getAttribute('title') ??
        el.textContent
      return {
        tag: el.tagName.toLowerCase(),
        role: el.getAttribute('role'),
        name: (name ?? '').trim().replace(/\s+/g, ' ').slice(0, 60),
        outline: `${s.outlineStyle} ${s.outlineWidth}`,
        ring: s.boxShadow !== 'none',
        visibleIndicator:
          (s.outlineStyle !== 'none' && s.outlineWidth !== '0px') || s.boxShadow !== 'none',
        inViewport: r.bottom > 0 && r.top < innerHeight && r.width > 0,
        x: Math.round(r.left),
        y: Math.round(r.top)
      }
    })
    stops.push(info)
  }
  return stops
}

async function setPrefs(
  context: BrowserContext,
  db: ReturnType<typeof openLocalD1>,
  baseURL: string,
  email: string,
  lang: string,
  theme: string
) {
  db.prepare('UPDATE user SET locale=? WHERE email=?').run(lang, email)
  await context.clearCookies({ name: 'starter_locale' })
  await context.addCookies([
    { name: 'hireflow_theme', value: theme, url: baseURL },
    { name: 'starter_locale', value: lang, url: baseURL }
  ])
}

test('accessibility audit of the core recruitment screens', async ({ browser, baseURL, browserName }, testInfo) => {
  test.setTimeout(1_200_000)
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  mkdirSync(join(out, browserName), { recursive: true })
  const db = openLocalD1()
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  page.setDefaultTimeout(20_000)
  const a = `hf-${crypto.randomUUID()}`
  const email = `${a}@example.com`
  try {
    await registerOwner(db, page, a, testInfo, baseURL)
    const now = Date.now()
    seedInTransaction(db, () => {
      db.prepare('UPDATE workspaces SET name=? WHERE id=?').run(companyName, a)
      for (const [key, title, status] of jobs) {
        db.prepare(
          "INSERT INTO recruitment_jobs(id,workspace_id,title,department,location,description,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'2026-01-01','2026-01-01')"
        ).run(`${a}-${key}`, a, title, 'المبيعات', 'جدة', 'وصف تجريبي للوظيفة.', status)
      }
      people.forEach(([name, stage, job], index) => {
        const id = `${a}-${index}`
        const created = new Date(now - 86_400_000 * (index + 2)).toISOString()
        db.prepare(
          'INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,phone,created_at) VALUES(?,?,?,?,?,?)'
        ).run(id, a, name, `candidate${index}@example.org`, `+96650000000${index}`, created)
        db.prepare(
          'INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,?,?,?)'
        ).run(id, a, `${a}-${job}`, id, stage, created, created)
      })
    })
    const signedOut = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })
    const guest = await signedOut.newPage()
    const base = recruitmentRoute(a)
    const screens: Array<[string, string]> = [
      ['today', base],
      ['jobs', `${base}?tab=jobs`],
      ['job-detail', `${base}?tab=jobs&job=${a}-realty`],
      ['candidates', `${base}?tab=candidates`],
      ['pipeline', `${base}?tab=candidates&view=board`],
      ['approvals', `${base}?action=hires`]
    ]
    for (const lang of ['ar', 'en']) {
      for (const theme of ['light', 'dark']) {
        await setPrefs(context, db, baseURL, email, lang, theme)
        await signedOut.addCookies([
          { name: 'hireflow_theme', value: theme, url: baseURL },
          { name: 'starter_locale', value: lang, url: baseURL }
        ])
        await guest.goto('/sign-in')
        await guest.locator('form[data-hydrated="true"]').waitFor()
        await scan(guest, 'sign-in', lang, theme, browserName)
        if (theme === 'light') {
          keyboard.push({ screen: 'sign-in', lang, outline: await outline(guest), tabs: await tabWalk(guest, 14) })
          // Empty submit: are the errors announced and tied to the fields?
          await guest.getByRole('button', { name: lang === 'ar' ? /متابعة|استمرار|تابع/ : 'Continue' }).first().click().catch(() => {})
          await guest.waitForTimeout(800)
          keyboard.push({
            screen: 'sign-in-empty-submit',
            lang,
            state: await guest.evaluate(() => ({
              active: document.activeElement?.outerHTML.slice(0, 160),
              invalid: [...document.querySelectorAll('[aria-invalid="true"]')].map((e) => e.outerHTML.slice(0, 160)),
              describedby: [...document.querySelectorAll('input')].map((e) => [e.name || e.id, e.getAttribute('aria-describedby'), e.validationMessage]),
              alerts: [...document.querySelectorAll('[role=alert],[aria-live]')].map((e) => `${e.getAttribute('role') ?? ''}|${e.getAttribute('aria-live') ?? ''}|${(e.textContent ?? '').trim().slice(0, 80)}`)
            }))
          })
          await guest.screenshot({ path: join(out, browserName, `sign-in-empty-submit-${lang}.png`) })
        }
        await guest.goto(`/careers/${a}`)
        await scan(guest, 'careers', lang, theme, browserName)
        if (theme === 'light') {
          keyboard.push({ screen: 'careers', lang, outline: await outline(guest), tabs: await tabWalk(guest, 10) })
        }
        for (const [screen, url] of screens) {
          await page.goto(url)
          await page.locator('#main-content').waitFor()
          await scan(page, screen, lang, theme, browserName)
          if (theme === 'light') {
            keyboard.push({ screen, lang, outline: await outline(page), tabs: await tabWalk(page, screen === 'pipeline' ? 45 : 30) })
          }
        }
        // Candidate profile dialog from the list.
        await page.goto(`${base}?tab=candidates`)
        await settle(page)
        const opener = page.locator(`button[aria-label$="'s profile"], button[aria-label^="افتح ملف"]`).first()
        await expect(opener).toBeVisible()
        const openerName = await opener.getAttribute('aria-label')
        await opener.focus()
        await page.keyboard.press('Enter')
        const sheet = page.getByRole('dialog')
        await expect(sheet).toBeVisible()
        await sheet.getByRole('heading').first().waitFor()
        await scan(page, 'profile', lang, theme, browserName)
        if (theme === 'light') {
          const desc = () => page.evaluate(() => {
            const el = document.activeElement as HTMLElement | null
            if (!el || el === document.body) return 'BODY'
            const inDialog = Boolean(el.closest('[role=dialog],dialog'))
            return `${inDialog ? 'IN' : 'OUT'}:${el.tagName.toLowerCase()}:${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}${el.getAttribute('data-base-ui-focus-guard') !== null ? '[guard]' : ''}`
          })
          const trace: Array<string> = [await desc()]
          for (let i = 0; i < 12; i += 1) {
            await page.keyboard.press('Tab')
            trace.push(await desc())
          }
          await page.screenshot({ path: join(out, browserName, `profile-after-tabs-${lang}.png`) })
          const backTrace: Array<string> = []
          for (let i = 0; i < 6; i += 1) {
            await page.keyboard.press('Shift+Tab')
            backTrace.push(await desc())
          }
          const sheetOutline = await sheet.evaluate((d) => ({
            role: d.getAttribute('role') ?? d.tagName,
            modal: d.getAttribute('aria-modal'),
            name: d.getAttribute('aria-labelledby') ? document.getElementById(d.getAttribute('aria-labelledby') ?? '')?.textContent : d.getAttribute('aria-label'),
            describedby: d.getAttribute('aria-describedby'),
            headings: [...d.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((h) => `${h.tagName}:${(h.textContent ?? '').trim().slice(0, 40)}`),
            outsideInert: Boolean(document.querySelector('#main-content')?.closest('[inert],[aria-hidden=true]'))
          }))
          await page.keyboard.press('Escape')
          await expect(sheet).toBeHidden()
          const returned = await desc()
          keyboard.push({ screen: 'profile', lang, sheetOutline, trace, backTrace, openerName, returnedTo: returned })
        }
        // Create-job dialog (native <dialog>): initial focus, empty submit, trap, close paths.
        if (theme === 'light') {
          const ddesc = () => page.evaluate(() => {
            const el = document.activeElement as HTMLElement | null
            if (!el || el === document.body) return 'BODY'
            return `${el.closest('dialog[open]') ? 'IN' : 'OUT'}:${el.tagName.toLowerCase()}:${(el.getAttribute('aria-label') ?? (el as HTMLInputElement).labels?.[0]?.textContent ?? el.textContent ?? '').trim().slice(0, 40)}`
          })
          await page.goto(`${base}?tab=jobs`)
          await settle(page)
          const create = page.getByRole('button', { name: lang === 'ar' ? 'وظيفة جديدة' : 'New job', exact: true }).first()
          await create.focus()
          await page.keyboard.press('Enter')
          await page.locator('dialog[open]').waitFor({ timeout: 5000 }).catch(() => {})
          await page.waitForTimeout(400)
          const initial = await ddesc()
          const fields = await page.evaluate(() => [...document.querySelectorAll('dialog[open] input,dialog[open] textarea,dialog[open] select')].map((e) => {
            const i = e as HTMLInputElement
            return { name: i.name, type: i.type, required: i.required, labels: [...(i.labels ?? [])].map((l) => l.textContent?.trim()), ariaLabel: i.getAttribute('aria-label'), describedby: i.getAttribute('aria-describedby') }
          }))
          const submit = page.locator('dialog[open] button[type=submit]').first()
          const submitDisabled = await submit.isDisabled().catch(() => null)
          await submit.click({ timeout: 5000 }).catch(() => {})
          await page.waitForTimeout(600)
          const afterSubmit = await page.evaluate(() => ({
            active: document.activeElement?.outerHTML.slice(0, 160),
            invalid: [...document.querySelectorAll('dialog [aria-invalid="true"]')].length,
            alerts: [...document.querySelectorAll('dialog [role=alert]')].map((e) => (e.textContent ?? '').slice(0, 80)),
            validation: [...document.querySelectorAll('dialog input,dialog textarea,dialog select')].map((e) => [(e as HTMLInputElement).name, (e as HTMLInputElement).validationMessage])
          }))
          await page.screenshot({ path: join(out, browserName, `create-job-empty-submit-${lang}.png`) })
          await scan(page, 'create-job-dialog', lang, theme, browserName)
          const trace: Array<string> = []
          for (let i = 0; i < 16; i += 1) {
            await page.keyboard.press('Tab')
            trace.push(await ddesc())
          }
          await page.keyboard.press('Escape')
          await page.waitForTimeout(400)
          const afterEscape = { open: await page.locator('dialog[open]').count(), active: await ddesc() }
          // Close with the X button.
          await create.focus()
          await page.keyboard.press('Enter')
          await page.locator('dialog[open]').waitFor({ timeout: 5000 }).catch(() => {})
          await page.locator('dialog[open] button[aria-label]').first().click({ timeout: 5000 }).catch(() => {})
          await page.waitForTimeout(400)
          const afterCloseButton = { open: await page.locator('dialog[open]').count(), active: await ddesc() }
          keyboard.push({ screen: 'create-job-dialog', lang, initial, fields, submitDisabled, afterSubmit, trace, afterEscape, afterCloseButton })
          // Focus ring samples (light now, dark below via cookie).
          for (const th of ['light', 'dark']) {
            await context.addCookies([{ name: 'hireflow_theme', value: th, url: baseURL }])
            await page.goto(`${base}?tab=candidates&view=board`)
            await settle(page)
            const samples: Array<[string, string]> = [
              ['tab', 'button[role=tab]'],
              ['nav', '#workspace-sidebar a[data-nav-key]'],
              ['move', 'button[aria-label^="نقل"], button[aria-label^="Move"]'],
              ['search', 'input[type=search], main input']
            ]
            for (const [key, sel] of samples) {
              const el = page.locator(sel).first()
              if (!(await el.count())) continue
              await el.focus({ timeout: 5000 }).catch(() => {})
              await page.keyboard.press('Shift+Tab')
              await page.keyboard.press('Tab')
              const box = await el.boundingBox()
              if (box) {
                await page.screenshot({ path: join(out, browserName, `focus-${key}-${lang}-${th}.png`), clip: { x: Math.max(0, box.x - 16), y: Math.max(0, box.y - 16), width: Math.min(box.width + 32, 600), height: box.height + 32 } })
              }
            }
          }
          await context.addCookies([{ name: 'hireflow_theme', value: 'light', url: baseURL }])
          // Skip link
          await page.goto(base)
          await settle(page)
          await page.keyboard.press('Tab')
          const first = await page.evaluate(() => ({ text: document.activeElement?.textContent?.trim(), href: document.activeElement?.getAttribute('href') }))
          await page.keyboard.press('Enter')
          await page.waitForTimeout(200)
          const landed = await page.evaluate(() => document.activeElement?.id)
          keyboard.push({ screen: 'skip-link', lang, first, landed })
        }
      }
    }
    await signedOut.close()
  } finally {
    writeFileSync(join(out, `axe-${browserName}.json`), JSON.stringify(results, null, 1))
    writeFileSync(join(out, `keyboard-${browserName}.json`), JSON.stringify(keyboard, null, 1))
    await context.close()
    removeSyntheticCompanies(db, [a])
    db.close()
  }
})
