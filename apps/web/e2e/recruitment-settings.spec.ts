/* oxlint-disable effect/noNodeBuiltinImport -- The optional capture writes review screenshots to disk. */
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import {
  openLocalD1,
  registerOwner,
  removeSyntheticCompanies,
  seedInTransaction
} from './recruitment-fixture'

// Review screenshots (fake data) when CAPTURE_SCREENS names a folder.
const folder = process.env.CAPTURE_SCREENS ?? ''

async function expectNoHorizontalOverflow(page: Page, label: string) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  )
  expect(overflow, label).toBeLessThanOrEqual(0)
}

async function hydrated(page: Page) {
  await page
    .locator('header [data-slot="select-trigger"]:enabled')
    .waitFor({ state: 'attached' })
}

// 2D.7: company settings, public intake, the team and the recruitment roles
// share one page with URL tabs. Each intake condition states why the form is
// closed, a role change explains what the role sees, revoking access asks for
// an in-app confirmation, and a plain member sees none of it.
test('settings and team: URL tabs, intake conditions, roles and member view', async ({
  browser,
  baseURL
}, testInfo) => {
  // Sixteen page loads across languages, themes and tabs, six widths each.
  test.slow()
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
  const colleague = 'ليلى حداد'
  const job = 'مسؤول CRM'
  const settings = `/workspaces/${a}/settings`
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
  try {
    await registerOwner(db, owner, a, testInfo, baseURL)
    const memberId = await registerOwner(db, member, b, testInfo, baseURL)
    seedInTransaction(db, () => {
      db.prepare("UPDATE user SET locale='en' WHERE email=?").run(`${a}@example.com`)
      db.prepare("UPDATE user SET locale='en', name=? WHERE id=?").run(
        colleague,
        memberId
      )
      db.prepare(
        "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'member')"
      ).run(`${a}-second`, a, memberId)
      db.prepare(
        "INSERT INTO recruitment_jobs(id,workspace_id,title,status,created_at,updated_at) VALUES(?,?,?,'published','2026-12-01','2026-12-01')"
      ).run(`${a}-job`, a, job)
    })
    await ownerContext.clearCookies({ name: 'starter_locale' })
    await memberContext.clearCookies({ name: 'starter_locale' })

    // The hub opens on the recruitment tab for an owner.
    await owner.goto(settings)
    await hydrated(owner)
    await expect(
      owner.getByRole('tab', { name: 'Recruitment', exact: true })
    ).toHaveAttribute('aria-selected', 'true')
    await expect(owner.getByRole('tab')).toHaveText([
      'Recruitment',
      'Team',
      'Recruitment roles',
      'Company',
      'Single sign-on',
      'Data export'
    ])
    const sidebar = owner.locator('#workspace-sidebar')
    await expect(sidebar.locator('[data-nav-key=settings]')).toHaveAttribute(
      'aria-current',
      'page'
    )
    await expect(sidebar.locator('[data-nav-key=members]')).toHaveCount(0)

    // Every intake condition carries its state; the form is closed and says so.
    const intake = owner.locator('[data-intake-state]')
    await expect(intake).toHaveAttribute('data-intake-state', 'closed')
    const conditions = owner.getByRole('list', { name: 'Conditions for the form' })
    await expect(conditions.getByRole('listitem')).toHaveCount(5)
    await expect(
      conditions.getByRole('listitem').filter({ hasText: 'Privacy policy link' })
    ).toHaveAttribute('data-condition-state', 'missing')
    await expect(
      conditions.getByRole('listitem').filter({ hasText: 'Company opt-in' })
    ).toHaveAttribute('data-condition-state', 'missing')
    await expect(conditions).toContainText('Turnstile protection')

    // An insecure link is refused before it reaches the server, with focus on it.
    await owner.locator('form[data-hydrated="true"]').waitFor()
    const url = owner.getByLabel('Privacy policy URL (HTTPS)')
    await url.fill('http://company.example/privacy')
    await owner
      .getByRole('checkbox', {
        name: 'Accept applications from the public careers page'
      })
      .check()
    await owner.getByRole('button', { name: 'Save intake settings' }).click()
    await expect(url).toHaveAttribute('aria-invalid', 'true')
    await expect(url).toBeFocused()
    await expect(owner.getByText('Enter a valid public HTTPS link')).toBeVisible()
    await url.fill('https://company.example/privacy')
    await owner.getByRole('button', { name: 'Save intake settings' }).click()
    await expect(owner.getByText('Intake settings saved')).toBeVisible()
    await expect(
      conditions.getByRole('listitem').filter({ hasText: 'Privacy policy link' })
    ).toHaveAttribute('data-condition-state', 'met')
    await expect(
      conditions.getByRole('listitem').filter({ hasText: 'Company opt-in' })
    ).toHaveAttribute('data-condition-state', 'met')
    expect(
      db
        .prepare(
          'SELECT accept_applications,privacy_policy_url FROM recruitment_application_settings WHERE workspace_id=?'
        )
        .get(a)
    ).toEqual({
      accept_applications: 1,
      privacy_policy_url: 'https://company.example/privacy'
    })

    // Tabs live in the URL: a click, a reload and Back all keep the view.
    await owner.getByRole('tab', { name: 'Team', exact: true }).click()
    await expect(owner).toHaveURL(/[?&]tab=team/)
    const roster = owner.getByRole('tabpanel')
    await expect(roster.getByText(`${b}@example.com`, { exact: true })).toBeVisible()
    await owner.reload()
    await hydrated(owner)
    await expect(owner.getByRole('tab', { name: 'Team', exact: true })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    await owner.goBack()
    await expect(owner).not.toHaveURL(/tab=/)
    await expect(
      owner.getByRole('tab', { name: 'Recruitment', exact: true })
    ).toHaveAttribute('aria-selected', 'true')
    // Keyboard: the tab list moves with the arrow keys and activates.
    await owner.getByRole('tab', { name: 'Recruitment', exact: true }).focus()
    await owner.keyboard.press('ArrowRight')
    await expect(owner.getByRole('tab', { name: 'Team', exact: true })).toBeFocused()
    await owner.keyboard.press('Enter')
    await expect(owner).toHaveURL(/[?&]tab=team/)

    // Recruitment roles: each role says what it sees before anything changes.
    await owner.goto(`${settings}?tab=roles`)
    await hydrated(owner)
    const guide = owner.getByRole('list', { name: 'What each role sees' })
    await expect(guide.getByRole('listitem')).toHaveCount(4)
    await expect(guide.getByRole('listitem')).toContainText([
      'Recruiter',
      'Hiring manager',
      'Interviewer',
      'No recruitment role'
    ])
    const row = owner.locator(`[data-recruitment-member="${b}@example.com"]`)
    await expect(row).toContainText('No recruitment role')
    await row.getByRole('button', { name: `Change role for ${colleague}` }).click()
    const editor = owner.getByRole('form', { name: `Change role for ${colleague}` })
    await editor.getByRole('radio', { name: /^Interviewer/ }).check()
    await editor.getByRole('button', { name: 'Save role' }).click()
    await expect(editor.getByText('Choose the job they will work on.')).toBeVisible()
    await expect(editor.getByLabel('Job', { exact: true })).toBeFocused()
    await editor.getByLabel('Job', { exact: true }).selectOption({ label: job })
    await editor.getByRole('button', { name: 'Save role' }).click()
    await expect(owner.getByText(`Role saved for ${colleague}`)).toBeVisible()
    await expect(row).toContainText('Interviewer')
    await expect(row).toContainText(job)
    expect(
      db
        .prepare('SELECT permission,job_id FROM recruitment_access WHERE member_id=?')
        .get(`${a}-second`)
    ).toEqual({ permission: 'interviewer', job_id: `${a}-job` })

    // Revoking access is confirmed in the app; Cancel leaves the role alone.
    await row.getByRole('button', { name: `Change role for ${colleague}` }).click()
    await editor.getByRole('radio', { name: /^No recruitment role/ }).check()
    await editor.getByRole('button', { name: 'Revoke recruitment access' }).click()
    const confirm = owner.getByRole('alertdialog')
    await expect(confirm).toHaveAccessibleName(
      `Revoke recruitment access for ${colleague}?`
    )
    await confirm.getByRole('button', { name: 'Cancel' }).click()
    await expect(confirm).toBeHidden()
    expect(
      db
        .prepare('SELECT permission FROM recruitment_access WHERE member_id=?')
        .get(`${a}-second`)
    ).toEqual({ permission: 'interviewer' })
    await editor.getByRole('button', { name: 'Revoke recruitment access' }).click()
    await confirm.getByRole('button', { name: 'Revoke access' }).click()
    // The open editor also reads "No recruitment role", so wait on the write.
    await expect
      .poll(() =>
        db
          .prepare('SELECT permission FROM recruitment_access WHERE member_id=?')
          .get(`${a}-second`)
      )
      .toBeUndefined()
    await expect(row).toContainText('No recruitment role')

    // A plain member: no settings in the navigation, and the page itself
    // shows no recruitment, team or role tabs (the server still refuses).
    await member.goto(`/workspaces/${a}`)
    await hydrated(member)
    const memberSidebar = member.locator('#workspace-sidebar')
    await expect(memberSidebar.locator('[data-nav-key=members]')).toBeVisible()
    await expect(memberSidebar.locator('[data-nav-key=settings]')).toHaveCount(0)
    await expect(memberSidebar.locator('[data-nav-key=billing]')).toHaveCount(0)
    await member.goto(`/workspaces/${a}/settings?tab=roles`)
    await hydrated(member)
    await expect(member.getByRole('tab')).toHaveCount(0)
    await expect(
      member.getByText(/cannot change or delete the workspace/)
    ).toBeVisible()
    await expect(member.getByText('Recruitment roles')).toHaveCount(0)

    // Both languages and themes at every supported width: no sideways scroll.
    // oxlint-disable no-await-in-loop -- Widths and tabs are inspected one at a time.
    for (const lang of ['ar', 'en'] as const) {
      db.prepare('UPDATE user SET locale=? WHERE email=?').run(lang, `${a}@example.com`)
      for (const theme of ['light', 'dark']) {
        await ownerContext.addCookies([
          { name: 'hireflow_theme', value: theme, url: baseURL }
        ])
        for (const tab of ['recruitment', 'team', 'roles', 'general']) {
          await owner.setViewportSize({ width: 1440, height: 900 })
          await owner.goto(`${settings}?tab=${tab}`)
          await hydrated(owner)
          await expect(owner.locator('html')).toHaveAttribute(
            'dir',
            lang === 'ar' ? 'rtl' : 'ltr'
          )
          if (lang === 'ar' && tab === 'roles') {
            await expect(
              owner.getByRole('tab', { name: 'أدوار التوظيف' })
            ).toHaveAttribute('aria-selected', 'true')
          }
          for (const width of [320, 360, 390, 768, 1024, 1440]) {
            await owner.setViewportSize({ width, height: 900 })
            await expectNoHorizontalOverflow(owner, `${lang} ${theme} ${tab} ${width}`)
            if (folder && (width === 390 || width === 1440)) {
              mkdirSync(folder, { recursive: true })
              await owner.screenshot({
                path: join(folder, `settings-${tab}-${lang}-${theme}-${width}.png`),
                fullPage: true
              })
            }
          }
        }
      }
    }
    // oxlint-enable no-await-in-loop
  } finally {
    await ownerContext.close()
    await memberContext.close()
    removeSyntheticCompanies(db, [a, b])
    db.close()
  }
})
