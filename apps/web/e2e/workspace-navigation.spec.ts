/* oxlint-disable effect/noNodeBuiltinImport -- The review capture writes screenshots to a folder on disk. */
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import {
  horizontalOverflow,
  openLocalD1,
  recruitmentRoute,
  registerOwner,
  removeSyntheticCompanies,
  seedInTransaction,
  settle
} from './recruitment-fixture'

// Phase 2D.2/2D.3: the themed, role-based workspace shell. One synthetic
// company with realistic (long, mixed-script) names; a second synthetic user
// is moved through admin, recruiter, interviewer and manager in it. The test
// asserts what each role's navigation offers, deep links and history, the
// collapsible sidebar and the cookie-painted theme. With CAPTURE_SCREENS set
// it also writes the role, More-sheet, collapsed-rail and developer captures
// of the 2D.8 baseline (see recruitment-screens.spec.ts).
const folder = process.env.CAPTURE_SCREENS ?? ''

const companyName = 'شركة الندى للتجارة والمقاولات العامة'
const jobs: Array<[string, string]> = [
  ['realty', 'مستشار عقاري'],
  ['crm', 'مسؤول CRM'],
  ['design', 'مصمم جرافيك أول للهوية البصرية والحملات الرقمية'],
  ['growth', 'Performance Marketer']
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

/** No page may scroll sideways at any supported width. */
async function expectNoHorizontalOverflow(page: Page) {
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
}

async function navKeys(page: Page, scope: string) {
  return page
    .locator(`${scope} [data-nav-key]`)
    .evaluateAll((links) => links.map((link) => link.getAttribute('data-nav-key')))
}

async function setTheme(context: BrowserContext, baseURL: string, theme: string) {
  await context.addCookies([{ name: 'hireflow_theme', value: theme, url: baseURL }])
}

test('the workspace shell follows the role, the URL and the display preferences', async ({
  browser,
  baseURL
}, testInfo) => {
  test.setTimeout(folder ? 900_000 : 240_000)
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  const db = openLocalD1()
  const ownerContext = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 900 }
  })
  const memberContext = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 900 }
  })
  const owner = await ownerContext.newPage()
  const member = await memberContext.newPage()
  const a = `hf-${crypto.randomUUID()}`
  const b = `hf-${crypto.randomUUID()}`
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
  try {
    await registerOwner(db, owner, a, testInfo, baseURL)
    const memberId = await registerOwner(db, member, b, testInfo, baseURL)
    const now = Date.now()
    await seedInTransaction(db, (tx) => {
      tx.prepare('UPDATE workspaces SET name=? WHERE id=?').run(companyName, a)
      for (const [key, title] of jobs) {
        tx.prepare(
          "INSERT INTO recruitment_jobs(id,workspace_id,title,created_at,updated_at) VALUES(?,?,?,'2026-01-01','2026-01-01')"
        ).run(`${a}-${key}`, a, title)
      }
      people.forEach(([name, stage, job], index) => {
        const id = `${a}-${index}`
        const created = new Date(now - 86_400_000 * (index + 2)).toISOString()
        tx.prepare(
          'INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,phone,created_at) VALUES(?,?,?,?,?,?)'
        ).run(
          id,
          a,
          name,
          `candidate${index}@example.org`,
          `+96650000000${index}`,
          created
        )
        tx.prepare(
          'INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,?,?,?)'
        ).run(id, a, `${a}-${job}`, id, stage, created, created)
      })
      tx.prepare(
        "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'admin')"
      ).run(`${a}-second`, a, memberId)
    })
    await seedInTransaction(db, (tx) => {
      for (const email of [`${a}@example.com`, `${b}@example.com`]) {
        tx.prepare(
          "UPDATE user SET locale='ar', timeZone='Asia/Riyadh' WHERE email=?"
        ).run(email)
      }
    })
    await ownerContext.clearCookies({ name: 'starter_locale' })
    await memberContext.clearCookies({ name: 'starter_locale' })

    // Owner: the recruitment rows, the decisions row, company administration
    // and the developer tools folded away.
    await owner.goto('/workspaces?landing=today')
    await expect(owner).toHaveURL(new RegExp(`${recruitmentRoute(a)}$`))
    const sidebar = owner.locator('#workspace-sidebar')
    await expect(sidebar).toContainText(companyName)
    expect(await navKeys(owner, '#workspace-sidebar')).toEqual([
      'my-day',
      'jobs',
      'candidates',
      'pipeline',
      'approvals',
      'overview',
      'assistant',
      'settings',
      'billing',
      'audit',
      'api-tokens',
      'webhooks'
    ])
    await expect(sidebar.locator('details')).not.toHaveAttribute('open', '')
    await expect(sidebar.locator('[data-nav-key=api-tokens]')).toBeHidden()
    await expect(sidebar.locator('[data-nav-key=my-day]')).toHaveAttribute(
      'aria-current',
      'page'
    )

    // Deep links and history: a sidebar row addresses a view of the page,
    // Back returns to the previous view and the current row follows.
    await sidebar.locator('[data-nav-key=pipeline]').click()
    await expect(owner).toHaveURL(/tab=candidates/)
    await expect(owner).toHaveURL(/view=board/)
    await expect(owner.locator('li[data-stage=interview]')).toBeVisible()
    await expect(sidebar.locator('[data-nav-key=pipeline]')).toHaveAttribute(
      'aria-current',
      'page'
    )
    await sidebar.locator('[data-nav-key=jobs]').click()
    await expect(owner).toHaveURL(/tab=jobs/)
    await expect(sidebar.locator('[data-nav-key=jobs]')).toHaveAttribute(
      'aria-current',
      'page'
    )
    await owner.goBack()
    await expect(owner).toHaveURL(/view=board/)
    await expect(owner.locator('li[data-stage=interview]')).toBeVisible()
    await expect(sidebar.locator('[data-nav-key=pipeline]')).toHaveAttribute(
      'aria-current',
      'page'
    )
    await owner.reload()
    await expect(owner.locator('li[data-stage=interview]')).toBeVisible()
    await sidebar.locator('[data-nav-key=approvals]').click()
    await expect(owner).toHaveURL(/action=hires/)
    await expect(owner.locator('#ats-hires')).toBeVisible()

    // The collapsed rail persists through a reload, painted by the server.
    await sidebar.getByRole('button', { name: 'طي القائمة الجانبية' }).click()
    await expect(owner.locator('html')).toHaveAttribute('data-sidebar', 'collapsed')
    const collapsedResponse = await owner.request.get(recruitmentRoute(a))
    const collapsedHtml = await collapsedResponse.text()
    expect(collapsedHtml).toContain('data-sidebar="collapsed"')
    await owner.reload()
    await expect(
      sidebar.getByRole('button', { name: 'توسيع القائمة الجانبية' })
    ).toHaveAttribute('aria-expanded', 'false')
    await expect(sidebar.locator('[data-nav-key=jobs]')).toHaveAttribute(
      'title',
      'الوظائف'
    )
    await sidebar.getByRole('button', { name: 'توسيع القائمة الجانبية' }).click()
    await expect(owner.locator('html')).toHaveAttribute('data-sidebar', 'expanded')

    // The theme is painted from the cookie on the first byte: no flash.
    await setTheme(ownerContext, baseURL, 'dark')
    const darkResponse = await owner.request.get(recruitmentRoute(a))
    const darkHtml = await darkResponse.text()
    expect(darkHtml).toContain('data-theme="dark"')
    await owner.reload()
    const background = await owner.evaluate(
      () => getComputedStyle(document.body).backgroundColor
    )
    expect(background).toBe('rgb(21, 21, 20)')
    await setTheme(ownerContext, baseURL, 'light')

    // The accent is chosen from the account menu and painted by the server.
    await owner.reload()
    await owner
      .locator('header [data-slot="select-trigger"]:enabled')
      .waitFor({ state: 'attached' })
    await owner.getByRole('button', { name: 'فتح قائمة المستخدم' }).click()
    await owner.getByRole('menuitem', { name: 'لون الواجهة' }).click()
    await owner.getByRole('menuitemradio', { name: 'أزرق' }).click()
    await expect(owner.locator('html')).toHaveAttribute('data-accent', 'blue')
    const blueResponse = await owner.request.get(recruitmentRoute(a))
    expect(await blueResponse.text()).toContain('data-accent="blue"')

    // Keyboard: the skip link is the first stop in tab order and lands on
    // the main region. Tab order is read from the DOM rather than from a Tab
    // press, whose starting point depends on whatever the browser last
    // focused (Chromium resumes after a blurred element), which differs
    // between CI and local runs.
    await owner.reload()
    await owner
      .locator('header [data-slot="select-trigger"]:enabled')
      .waitFor({ state: 'attached' })
    const firstStop = await owner.evaluate(() => {
      const focusable = document.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]'
      )
      return [...focusable].find((element) => element.tabIndex >= 0)?.textContent ?? ''
    })
    expect(firstStop).toBe('انتقل إلى المحتوى')
    const skipLink = owner.getByRole('link', { name: 'انتقل إلى المحتوى' })
    await skipLink.focus()
    await expect(skipLink).toBeFocused()
    await owner.keyboard.press('Enter')
    await expect(owner.locator('#main-content')).toBeFocused()

    // Each role sees only what it can use; developer tools never reach a
    // recruiter, and nobody but owners and admins sees company administration.
    const expected = {
      admin: [
        'my-day',
        'jobs',
        'candidates',
        'pipeline',
        'approvals',
        'overview',
        'assistant',
        'settings',
        'billing',
        'audit',
        'api-tokens',
        'webhooks'
      ],
      recruiter: ['my-day', 'jobs', 'candidates', 'pipeline'],
      interviewer: ['my-day'],
      manager: ['my-day'],
      none: ['overview', 'assistant', 'members']
    }
    for (const [role, keys] of Object.entries(expected)) {
      // oxlint-disable-next-line no-await-in-loop -- Each role is applied, then inspected.
      await seedInTransaction(db, (tx) => {
        tx.prepare('DELETE FROM recruitment_access WHERE member_id=?').run(
          `${a}-second`
        )
        tx.prepare('UPDATE workspace_members SET role=? WHERE id=?').run(
          role === 'admin' ? 'admin' : 'member',
          `${a}-second`
        )
        if (role !== 'admin' && role !== 'none') {
          tx.prepare('INSERT INTO recruitment_access VALUES(?,?,?,?)').run(
            `${a}-second`,
            a,
            role,
            role === 'recruiter' ? null : `${a}-realty`
          )
        }
      })
      // oxlint-disable-next-line no-await-in-loop -- Each role is applied, then inspected.
      await member.goto(`/workspaces/${a}`)
      // oxlint-disable-next-line no-await-in-loop -- Each role is applied, then inspected.
      expect(await navKeys(member, '#workspace-sidebar'), role).toEqual(keys)
      if (folder) {
        mkdirSync(folder, { recursive: true })
        // oxlint-disable-next-line no-await-in-loop -- Captures run one at a time.
        await member.goto(role === 'none' ? `/workspaces/${a}` : recruitmentRoute(a))
        // oxlint-disable-next-line no-await-in-loop -- Captures run one at a time.
        await settle(member)
        // oxlint-disable-next-line no-await-in-loop -- Captures run one at a time.
        await member.screenshot({
          path: join(folder, `role-${role}-ar-light-1440.png`)
        })
        // oxlint-disable-next-line no-await-in-loop -- Captures run one at a time.
        await member.setViewportSize({ width: 390, height: 844 })
        // oxlint-disable-next-line no-await-in-loop -- Captures run one at a time.
        await settle(member)
        // oxlint-disable-next-line no-await-in-loop -- Captures run one at a time.
        await expectNoHorizontalOverflow(member)
        // oxlint-disable-next-line no-await-in-loop -- Captures run one at a time.
        await member.screenshot({ path: join(folder, `role-${role}-ar-light-390.png`) })
        // oxlint-disable-next-line no-await-in-loop -- Captures run one at a time.
        await member.setViewportSize({ width: 1440, height: 900 })
      }
    }

    // Phones and tablets: the bottom bar carries the role's primary
    // destinations and "More" opens the full navigation.
    await owner.setViewportSize({ width: 390, height: 844 })
    await owner.goto(recruitmentRoute(a))
    const bottom = owner.getByRole('navigation', { name: 'التنقل السريع' })
    expect(await navKeys(owner, 'nav[aria-label="التنقل السريع"]')).toEqual([
      'my-day',
      'candidates',
      'pipeline',
      'approvals'
    ])
    await expectNoHorizontalOverflow(owner)
    await bottom.getByRole('button', { name: 'المزيد' }).click()
    const sheet = owner.getByRole('dialog')
    await sheet.locator('summary', { hasText: 'المزيد' }).click()
    await expect(sheet.locator('[data-nav-key=settings]')).toBeVisible()
    await owner.keyboard.press('Escape')
    await expect(sheet).toBeHidden()

    if (!folder) {
      return
    }
    // Shell captures the 2D.8 baseline (recruitment-screens.spec.ts) does not
    // cover: the More sheet, the collapsed rail and the developer pages.
    // oxlint-disable no-await-in-loop -- Captures run one at a time.
    for (const lang of ['ar', 'en'] as const) {
      await db
        .prepare('UPDATE user SET locale=? WHERE email=?')
        .run(lang, `${a}@example.com`)
      await ownerContext.clearCookies({ name: 'starter_locale' })
      await setTheme(ownerContext, baseURL, 'light')
      await owner.setViewportSize({ width: 390, height: 844 })
      await owner.goto(`${recruitmentRoute(a)}?tab=candidates&view=board`)
      await settle(owner)
      await owner
        .getByRole('navigation', {
          name: lang === 'ar' ? 'التنقل السريع' : 'Quick navigation'
        })
        .getByRole('button')
        .click()
      await expect(owner.getByRole('dialog')).toBeVisible()
      await settle(owner)
      await expect
        .poll(() =>
          owner
            .locator('[data-slot="sheet-content"]')
            .evaluate((panel) => panel.getAnimations().length)
        )
        .toBe(0)
      await owner.screenshot({ path: join(folder, `more-sheet-${lang}-light-390.png`) })
      await owner.keyboard.press('Escape')
      await owner.setViewportSize({ width: 1440, height: 900 })
      await owner
        .context()
        .addCookies([{ name: 'hireflow_sidebar', value: 'collapsed', url: baseURL }])
      await owner.goto(`${recruitmentRoute(a)}?tab=candidates&view=board`)
      await settle(owner)
      await owner.screenshot({ path: join(folder, `collapsed-${lang}-light-1440.png`) })
      await owner
        .context()
        .addCookies([{ name: 'hireflow_sidebar', value: 'expanded', url: baseURL }])
      await owner.goto(`/workspaces/${a}/webhooks`)
      await settle(owner)
      await expect(owner.locator('main nav').first()).toContainText(companyName)
      await owner.screenshot({ path: join(folder, `developer-${lang}-light-1440.png`) })
    }
    // oxlint-enable no-await-in-loop
  } finally {
    await ownerContext.close()
    await memberContext.close()
    await removeSyntheticCompanies(db, [a, b])
  }
})
