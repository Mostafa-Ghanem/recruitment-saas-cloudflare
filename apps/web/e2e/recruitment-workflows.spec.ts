import assert from 'node:assert/strict'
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

// Reproduce: pnpm -C apps/web exec playwright test e2e/recruitment-workflows.spec.ts --project=chromium --no-deps --workers=1
async function withCompanies(
  {
    browser,
    baseURL
  }: Pick<Parameters<Parameters<typeof test>[2]>[0], 'browser' | 'baseURL'>,
  testInfo: Parameters<typeof registerOwner>[3],
  run: (context: {
    a: string
    db: ReturnType<typeof openLocalD1>
    owner: Page
    phone: Page
  }) => Promise<void>
) {
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  const db = openLocalD1()
  const ownerContext = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 }
  })
  const phoneContext = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 800 }
  })
  const owner = await ownerContext.newPage()
  const phone = await phoneContext.newPage()
  const a = `hf-${crypto.randomUUID()}`
  const b = `hf-${crypto.randomUUID()}`
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
  try {
    await registerOwner(db, owner, a, testInfo, baseURL)
    const member = await registerOwner(db, phone, b, testInfo, baseURL)
    await db
      .prepare("UPDATE user SET locale='en' WHERE email=?")
      .run(`${a}@example.com`)
    await db
      .prepare("UPDATE user SET locale='ar' WHERE email=?")
      .run(`${b}@example.com`)
    await ownerContext.clearCookies({ name: 'starter_locale' })
    await phoneContext.clearCookies({ name: 'starter_locale' })
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'member')"
      ).run(`${a}-member`, a, member)
      // The other company's job must never be offered or assigned here.
      for (const [id, workspace, title] of [
        [`${a}-cairo`, a, 'Cairo sales'],
        [`${a}-riyadh`, a, 'Riyadh sales'],
        [`${a}-closed`, a, 'Closed role'],
        [`${b}-other`, b, 'Other company role']
      ] as const) {
        tx.prepare(
          "INSERT INTO recruitment_jobs(id,workspace_id,title,created_at,updated_at) VALUES(?,?,?,'2026-01-01','2026-01-01')"
        ).run(id, workspace, title)
      }
      tx.prepare("UPDATE recruitment_jobs SET status='closed' WHERE id=?").run(
        `${a}-closed`
      )
      for (const [name, job] of [
        ['Dina Cairo', `${a}-cairo`],
        ['Rami Riyadh', `${a}-riyadh`],
        ['Cleo Closed', `${a}-closed`]
      ] as const) {
        const id = `${job}-person`
        tx.prepare(
          "INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,created_at) VALUES(?,?,?,?,'2026-01-01')"
        ).run(id, a, name, `${id}@example.org`)
        tx.prepare(
          "INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,'new','2026-01-01','2026-01-01')"
        ).run(id, a, job, id)
      }
    })
    await run({ a, db, owner, phone })
  } finally {
    await ownerContext.close()
    await phoneContext.close()
    await removeSyntheticCompanies(db, [a, b])
  }
}

test('a job changes workflow while an existing application keeps its version', async ({
  browser,
  baseURL
}, testInfo) => {
  await withCompanies(
    { browser, baseURL },
    testInfo,
    async ({ a, db, owner, phone }) => {
      await db
        .prepare("INSERT INTO recruitment_access VALUES(?,?,'recruiter',NULL)")
        .run(`${a}-member`, a)
      const jobUrl = `${recruitmentRoute(a)}?tab=jobs&job=${a}-cairo`
      async function versionOf(name: string) {
        const row = await db
          .prepare(`SELECT w.version,w.template FROM recruitment_applications p
          JOIN recruitment_candidates c ON c.id=p.candidate_id
          LEFT JOIN recruitment_workflows w ON w.id=p.workflow_id
          WHERE p.workspace_id=? AND c.full_name=?`)
          .get(a, name)
        return row
      }

      // The first workflow reaches the application the job already had.
      await owner.goto(jobUrl)
      await waitForHydration(owner)
      const workflow = owner.getByRole('region', { name: 'Hiring workflow' })
      const select = workflow.locator('select[name=job-workflow]')
      await expect(select).toHaveValue('')
      await expect(select.locator('option')).toHaveText([
        'No workflow',
        'Quick',
        'Standard',
        'High volume',
        'Specialist'
      ])
      await select.selectOption('quick')
      await expect(workflow).toContainText('Hold one interview and decide')
      await workflow.getByRole('button', { name: 'Save workflow' }).click()
      await expect(workflow).toContainText('Version 1')
      expect(await versionOf('Dina Cairo')).toEqual({ version: 1, template: 'quick' })
      // Another job is untouched.
      expect(await versionOf('Rami Riyadh')).toEqual({ version: null, template: null })

      // A colleague's page still shows version 1 when the owner saves version 2.
      await phone.goto(jobUrl)
      await waitForHydration(phone)
      const arabic = phone.getByRole('region', { name: 'مسار التوظيف' })
      await expect(arabic).toContainText('الإصدار ١')
      await select.selectOption('specialist')
      await workflow.getByRole('button', { name: 'Save workflow' }).click()
      await expect(workflow).toContainText('Version 2')
      await expect(workflow).toContainText(
        'Applications continuing on an earlier version: 1'
      )
      await arabic.locator('select[name=job-workflow]').selectOption('high_volume')
      await arabic.getByRole('button', { name: 'حفظ المسار' }).click()
      await expect(arabic.getByRole('alert')).toContainText('غيّر شخص آخر المسار قبلك')
      await expect(arabic).toContainText('الإصدار ٢')
      expect(
        await db
          .prepare(
            'SELECT count(*) AS n FROM recruitment_workflows WHERE workspace_id=?'
          )
          .get(a)
      ).toEqual({ n: 2 })
      expect(await horizontalOverflow(phone)).toBeLessThanOrEqual(0)
      await phone.screenshot({ path: testInfo.outputPath('workflow-ar-320.png') })

      // A candidate added now starts on version 2; Dina stays on version 1.
      await owner
        .locator('[data-job-detail]')
        .getByRole('button', { name: 'Add candidate' })
        .click()
      const dialog = owner.locator('dialog[open]')
      await dialog.locator('input[name=candidate-name]').fill('Nour New')
      await dialog.locator('input[name=candidate-email]').fill('nour@example.org')
      await dialog.locator('button[type=submit]').click()
      await expect(dialog).toHaveCount(0)
      expect(await versionOf('Nour New')).toEqual({
        version: 2,
        template: 'specialist'
      })
      expect(await versionOf('Dina Cairo')).toEqual({ version: 1, template: 'quick' })

      // Each profile shows its own version's steps; ticking one is kept.
      const sheet = owner.getByRole('dialog')
      const steps = sheet.getByRole('region', { name: 'Steps in this stage' })
      await owner.getByRole('button', { name: "Open Nour New's profile" }).click()
      await expect(steps).toContainText('Specialist workflow, version 2')
      await expect(steps.getByRole('checkbox')).toHaveCount(2)
      await owner.keyboard.press('Escape')
      await expect(sheet).toBeHidden()
      await owner.getByRole('button', { name: "Open Dina Cairo's profile" }).click()
      await expect(steps).toContainText('Quick workflow, version 1')
      const call = steps.getByRole('checkbox', { name: 'Call the candidate' })
      await call.focus()
      await owner.keyboard.press('Space')
      await expect(call).toBeChecked()
      await expect
        .poll(() =>
          db
            .prepare(
              'SELECT step_key FROM recruitment_application_steps WHERE workspace_id=?'
            )
            .get(a)
        )
        .toEqual({ step_key: 'new.call' })
      await owner.reload()
      await waitForHydration(owner)
      await owner.getByRole('button', { name: "Open Dina Cairo's profile" }).click()
      await expect(call).toBeChecked()
      // The steps follow the stage inside the same version.
      await sheet.getByRole('button', { name: 'Move to Screening' }).click()
      await expect(steps).toContainText('Check the basic criteria')
    }
  )
})

test('a manager works several jobs, and losing one leaves the others', async ({
  browser,
  baseURL
}, testInfo) => {
  await withCompanies(
    { browser, baseURL },
    testInfo,
    async ({ a, db, owner, phone }) => {
      // Assigned to a closed job already: saving must not drop it silently.
      await db
        .prepare("INSERT INTO recruitment_access VALUES(?,?,'manager',?)")
        .run(`${a}-member`, a, `${a}-closed`)
      async function assigned() {
        const rows = await db
          .prepare(
            'SELECT permission,job_id FROM recruitment_access WHERE member_id=? ORDER BY job_id'
          )
          .all(`${a}-member`)
        return rows.map(
          (row) => `${row.permission} ${String(row.job_id).slice(a.length + 1)}`
        )
      }
      async function openEditor() {
        await owner.goto(`/workspaces/${a}/settings?tab=roles`)
        await waitForHydration(owner)
        await owner.getByRole('button', { name: /^Change role for/ }).click()
      }
      const editor = owner.getByRole('form', { name: /^Change role for/ })
      const jobs = editor.getByRole('group', { name: 'Jobs' })
      await openEditor()
      await expect(jobs.getByRole('checkbox')).toHaveCount(3)
      await expect(jobs.getByRole('checkbox', { name: /Closed role/ })).toBeChecked()
      await expect(jobs).not.toContainText('Other company role')
      await jobs.getByRole('checkbox', { name: /Cairo sales/ }).check()
      await jobs.getByRole('checkbox', { name: /Riyadh sales/ }).check()
      await editor.getByRole('button', { name: 'Save role' }).click()
      await expect(editor).toHaveCount(0)
      expect(await assigned()).toEqual([
        'manager cairo',
        'manager closed',
        'manager riyadh'
      ])

      // The manager sees each candidate once and evaluates in both jobs.
      const forms = phone.locator('form:has(select[name=score])')
      await phone.goto(recruitmentRoute(a))
      await waitForHydration(phone)
      await expect(forms).toHaveCount(3)
      const riyadh = forms.filter({ hasText: 'Rami Riyadh' })
      const cairo = forms.filter({ hasText: 'Dina Cairo' })
      async function evaluate(form: typeof cairo, text: string) {
        await form.locator('select[name=score]').selectOption('4')
        await form.locator('textarea').fill(text)
        await form.getByRole('button', { name: 'تسجيل التقييم' }).click()
      }
      await evaluate(riyadh, 'Good fit')
      await expect(riyadh).toContainText('تم الحفظ')
      await phone.getByRole('button', { name: 'افتح ملف Dina Cairo' }).click()
      const sheet = phone.getByRole('dialog')
      await expect(sheet.getByRole('heading', { name: 'Dina Cairo' })).toBeVisible()
      // No workflow record, contact details or second job for a manager.
      await expect(sheet).not.toContainText(/example\.org|خطوات المرحلة|Riyadh/)
      await phone.keyboard.press('Escape')
      await expect(sheet).toBeHidden()

      // Two administrators: the later save from an older page is refused.
      await openEditor()
      await db
        .prepare('DELETE FROM recruitment_access WHERE member_id=? AND job_id=?')
        .run(`${a}-member`, `${a}-closed`)
      await jobs.getByRole('checkbox', { name: /Cairo sales/ }).uncheck()
      await editor.getByRole('button', { name: 'Save role' }).click()
      await expect(
        owner.getByText('Another administrator changed this role')
      ).toBeVisible()
      expect(await assigned()).toEqual(['manager cairo', 'manager riyadh'])

      // Remove Cairo only, with the keyboard. The manager's open page is refused
      // for Cairo at once, and Riyadh still works.
      await openEditor()
      await jobs.getByRole('checkbox', { name: /Cairo sales/ }).focus()
      await owner.keyboard.press('Space')
      await editor.getByRole('button', { name: 'Save role' }).press('Enter')
      await expect(editor).toHaveCount(0)
      expect(await assigned()).toEqual(['manager riyadh'])
      await evaluate(cairo, 'Too late')
      await expect(cairo).toContainText('تعذر الحفظ')
      await evaluate(riyadh, 'Second opinion')
      await expect(riyadh).toContainText('تم الحفظ')
      await phone.reload()
      await waitForHydration(phone)
      await expect(forms).toHaveCount(1)
      await expect(riyadh).toBeVisible()
      expect(
        await db
          .prepare(`SELECT count(*) AS n FROM recruitment_hiring_activities
          WHERE workspace_id=? AND kind='feedback' AND application_id=?`)
          .get(a, `${a}-riyadh-person`)
      ).toEqual({ n: 2 })
      expect(await horizontalOverflow(phone)).toBeLessThanOrEqual(0)
      await phone.screenshot({ path: testInfo.outputPath('manager-ar-320.png') })
    }
  )
})
