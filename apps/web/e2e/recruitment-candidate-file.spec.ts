import assert from 'node:assert/strict'
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
  type TestInfo
} from '@playwright/test'
import {
  bookSeededInterviews,
  openLocalD1,
  recruitmentRoute,
  registerOwner,
  removeSyntheticCompanies,
  seedInTransaction
} from './recruitment-fixture'

function at(minute: number) {
  return new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString()
}

/** Nothing scrolls sideways and nothing inside the sheet spills past its edges. */
async function fits(page: Page, sheet: Locator) {
  // Measure the settled sheet, not a frame of its slide-in.
  await sheet.evaluate((node) =>
    // oxlint-disable-next-line effect/noNewPromise -- the browser's animation promises are the boundary here
    Promise.all(node.getAnimations({ subtree: true }).map((item) => item.finished))
  )
  const pageOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  )
  const spill = await sheet.evaluate((node) => {
    const box = node.getBoundingClientRect()
    const offscreen =
      box.left < -1 || box.right > document.documentElement.clientWidth + 1
        ? [`sheet ${Math.round(box.left)}..${Math.round(box.right)}`]
        : []
    // Visually hidden text is clipped on purpose; everything else must fit.
    const shown = [...node.querySelectorAll<HTMLElement>('*')].filter(
      (child) => !child.closest('.sr-only')
    )
    const scroller = shown.filter(
      (child) => child.scrollWidth > child.clientWidth + 1 && child.clientWidth > 0
    )
    const outside = shown.filter((child) => {
      const bounds = child.getBoundingClientRect()
      return (
        bounds.width > 0 && (bounds.left < box.left - 1 || bounds.right > box.right + 1)
      )
    })
    return [
      ...offscreen,
      ...[...scroller, ...outside]
        .slice(0, 3)
        .map((child) => `${child.tagName} ${child.textContent.slice(0, 30)}`)
    ]
  })
  return { pageOverflow, spill }
}

/**
 * Open a candidate's profile from a freshly loaded list. The rows are drawn
 * on the server, so on a busy runner a click can land before the page is
 * interactive and open nothing: click again until the profile is open.
 */
async function openProfile(page: Page, opener: Locator, name: string) {
  const heading = page.getByRole('dialog').getByRole('heading', { name, exact: true })
  await expect(async () => {
    await opener.click()
    await expect(heading).toBeVisible({ timeout: 2000 })
  }).toPass({ timeout: 30_000 })
}

type Setup = {
  readonly a: string
  readonly app: (name: string) => string
  readonly baseURL: string
  readonly db: ReturnType<typeof openLocalD1>
  readonly mobile: Page
  readonly ownerContext: BrowserContext
  readonly page: Page
  readonly stageOf: (id: string) => Promise<string>
}

/**
 * One workspace per test: an English owner at 1440, an Arabic admin at 390,
 * two jobs, four people and five applications. Each test seeds and removes
 * its own, so a retry repeats one part, not the whole file.
 */
async function withFile(
  browser: Browser,
  baseURL: string | undefined,
  testInfo: TestInfo,
  run: (setup: Setup) => Promise<void>
) {
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  const db = openLocalD1()
  const ownerContext = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 900 }
  })
  const memberContext = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 }
  })
  const page = await ownerContext.newPage()
  const mobile = await memberContext.newPage()
  const a = `hf-${crypto.randomUUID()}`
  const b = `hf-${crypto.randomUUID()}`
  function app(name: string) {
    return `${a}-${name}`
  }
  async function stageOf(id: string) {
    const row = await db
      .prepare('SELECT stage FROM recruitment_applications WHERE id=?')
      .get(app(id))
    return String(row?.stage)
  }
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
  try {
    const ownerId = await registerOwner(db, page, a, testInfo, baseURL)
    const memberId = await registerOwner(db, mobile, b, testInfo, baseURL)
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
        "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'admin')"
      ).run(`${a}-member`, a, memberId)
      for (const [job, title] of [
        [app('design'), 'Product designer'],
        [app('support'), 'مسؤول دعم (CRM)']
      ] as const) {
        tx.prepare(
          "INSERT INTO recruitment_jobs(id,workspace_id,title,created_at,updated_at) VALUES(?,?,?,'2026-01-01','2026-01-01')"
        ).run(job, a, title)
      }
      const people: Array<[string, string, string, string, string, number]> = [
        ['noor', 'Noor Profile', 'noor@example.org', '+201000000001', 'design', 1],
        ['ahmed', 'Ahmed Nabil', 'ahmed@example.org', '+201000000002', 'design', 4],
        ['sara', 'سارة يوسف', 'sara@example.org', '+201000000003', 'support', 3],
        ['lina', 'Lina Fares', 'lina@example.org', '+201000000004', 'design', 2]
      ]
      for (const [id, name, email, phone] of people) {
        tx.prepare(
          "INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,phone,created_at) VALUES(?,?,?,?,?,'2026-01-01')"
        ).run(app(id), a, name, email, phone)
      }
      const applications: Array<[string, string, string, string, number]> = [
        ['noor-design', 'noor', 'design', 'interview', 1],
        ['noor-support', 'noor', 'support', 'new', 5],
        ['ahmed-design', 'ahmed', 'design', 'new', 4],
        ['sara-support', 'sara', 'support', 'new', 3],
        ['lina-design', 'lina', 'design', 'screening', 2]
      ]
      for (const [id, person, job, stage, minute] of applications) {
        tx.prepare(
          'INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,?,?,?)'
        ).run(app(id), a, app(job), app(person), stage, at(minute), at(minute))
        tx.prepare(
          'INSERT INTO recruitment_stage_history(id,workspace_id,application_id,from_stage,to_stage,actor_user_id,created_at) VALUES(?,?,?,NULL,?,NULL,?)'
        ).run(`${app(id)}-h`, a, app(id), stage, at(minute))
      }
      const activity = tx.prepare(`INSERT INTO recruitment_hiring_activities
        (id,workspace_id,application_id,actor_user_id,kind,details,scheduled_at,score,created_at)
        VALUES(?,?,?,?,?,?,?,?,?)`)
      activity.run(
        crypto.randomUUID(),
        a,
        app('noor-design'),
        ownerId,
        'interview',
        'Portfolio review',
        at(30),
        null,
        at(20)
      )
      activity.run(
        crypto.randomUUID(),
        a,
        app('noor-design'),
        ownerId,
        'note',
        'Private recruiter note',
        null,
        null,
        at(21)
      )
      activity.run(
        crypto.randomUUID(),
        a,
        app('noor-support'),
        ownerId,
        'note',
        'Support application note',
        null,
        null,
        at(22)
      )
      bookSeededInterviews(tx)
    })
    await run({ a, app, baseURL, db, mobile, ownerContext, page, stageOf })
  } finally {
    await ownerContext.close()
    await memberContext.close()
    await removeSyntheticCompanies(db, [a, b])
  }
}

// Reproduce: pnpm -C apps/web exec playwright test e2e/recruitment-candidate-file.spec.ts --project=chromium --workers=1
test('candidate file: one contact block, next step first, previous and next in the list, guarded rejection and wide view', async ({
  browser,
  baseURL
}, testInfo) => {
  test.setTimeout(120_000)
  await withFile(browser, baseURL, testInfo, async ({ a, page, stageOf }) => {
    const sheet = page.getByRole('dialog')
    function heading(name: string) {
      return sheet.getByRole('heading', { name, exact: true })
    }

    // Owner, English, 1440: filter the list to New, open the first row.
    await page.goto(`${recruitmentRoute(a)}?tab=candidates`)
    const newFilter = page.getByRole('button', { name: 'New', exact: true })
    // The button is in the server-rendered page before it listens for clicks.
    await expect(async () => {
      await newFilter.click()
      await expect(newFilter).toHaveAttribute('aria-pressed', 'true', { timeout: 1000 })
    }).toPass()
    const rows = page.locator('#ats-list article')
    await expect(rows).toHaveCount(3)
    await openProfile(
      page,
      rows.first().getByRole('button', { name: "Open Noor Profile's profile" }),
      'Noor Profile'
    )
    // The application opened is the one shown, with its mixed-direction title.
    const description = sheet.locator('[data-slot=sheet-description] bdi')
    await expect(description).toHaveText('مسؤول دعم (CRM)')
    expect(await description.evaluate((node) => getComputedStyle(node).direction)).toBe(
      'rtl'
    )

    // 1. Contact details appear exactly once, in the contact block.
    // Read the text only once the record has loaded, not the sheet's first frame.
    const contact = sheet.getByRole('complementary', { name: 'Contact' })
    await expect(
      contact.getByRole('link', { name: 'noor@example.org' })
    ).toHaveAttribute('href', 'mailto:noor@example.org')
    await expect(sheet).toContainText('Support application note')
    const text = (await sheet.textContent()) ?? ''
    expect(text.split('noor@example.org')).toHaveLength(2)
    expect(text.split('+201000000001')).toHaveLength(2)

    // 2. The next step leads the profile body, before any record.
    const next = sheet.getByRole('region', { name: 'Next step' })
    await expect(next).toContainText('New and not yet reviewed. Start screening.')
    await expect(next.getByRole('button', { name: 'Move to Screening' })).toBeVisible()
    const order = await sheet.evaluate((node) =>
      [...node.querySelectorAll('section[aria-labelledby], aside')].map((element) =>
        element.getAttribute('aria-labelledby')
      )
    )
    expect(order[0]).toBe('profile-next')
    // Both applications of the person, each with its own stage and record.
    const switcher = sheet.getByRole('region', { name: 'Applications' })
    await expect(switcher.getByRole('button')).toHaveCount(2)
    await expect(sheet).toContainText('Support application note')
    await expect(sheet).not.toContainText('Private recruiter note')
    await switcher.getByRole('button', { name: /Product designer/ }).click()
    await expect(sheet).toContainText('Private recruiter note')
    await expect(next).toContainText('Waiting for interview feedback.')
    expect(await fits(page, sheet)).toEqual({ pageOverflow: 0, spill: [] })
    await page.screenshot({ path: testInfo.outputPath('file-en-1440.png') })

    // 4. Previous and next follow the filtered list, by keyboard too.
    await expect(sheet.getByText('1 of 3', { exact: true })).toBeVisible()
    await expect(
      sheet.getByRole('button', { name: 'No previous candidate' })
    ).toBeDisabled()
    const toAhmed = sheet.getByRole('button', { name: 'Next candidate: Ahmed Nabil' })
    await toAhmed.focus()
    await page.keyboard.press('Enter')
    await expect(heading('Ahmed Nabil')).toBeVisible()
    await expect(sheet.getByText('2 of 3', { exact: true })).toBeVisible()
    const toSara = sheet.getByRole('button', { name: 'Next candidate: سارة يوسف' })
    await expect(toSara).toBeFocused()

    // Advancing Ahmed drops him from the New filter; the order stays as seen.
    await next.getByRole('button', { name: 'Move to Screening' }).click()
    await expect(next.getByRole('status')).toHaveText('Moved to Screening.')
    expect(await stageOf('ahmed-design')).toBe('screening')
    await expect(rows).toHaveCount(2)
    await toSara.click()
    await expect(heading('سارة يوسف')).toBeVisible()
    await expect(sheet.getByText('3 of 3', { exact: true })).toBeVisible()
    await expect(
      sheet.getByRole('button', { name: 'No next candidate' })
    ).toBeDisabled()

    // 5. Rejecting asks in the page itself, starts on the safe choice, and
    // Escape keeps the application.
    let nativeDialog = false
    page.on('dialog', (dialog) => {
      nativeDialog = true
      void dialog.dismiss()
    })
    await next.getByRole('button', { name: 'Reject' }).click()
    const confirm = page.getByRole('alertdialog')
    await expect(confirm.getByRole('heading')).toHaveText('Reject سارة يوسف?')
    await expect(confirm).toContainText('مسؤول دعم (CRM)')
    await expect(
      confirm.getByRole('button', { name: 'Keep application' })
    ).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(confirm).toBeHidden()
    await expect(heading('سارة يوسف')).toBeVisible()
    expect(await stageOf('sara-support')).toBe('new')
    await next.getByRole('button', { name: 'Reject' }).click()
    await confirm.getByLabel('Rejection reason').selectOption('skills')
    await confirm.getByRole('button', { name: 'Reject سارة يوسف' }).click()
    await expect(next.getByRole('status')).toHaveText('Application rejected.')
    expect(await stageOf('sara-support')).toBe('rejected')
    expect(nativeDialog).toBe(false)

    // 3. The wide view sets the contact block beside the record.
    const wide = sheet.getByRole('button', { name: 'Wide view' })
    await wide.click()
    await expect(wide).toHaveAttribute('aria-pressed', 'true')
    // The sheet widens with a transition; measure it once it has settled.
    await expect
      .poll(async () => {
        const box = await sheet.boundingBox()
        return box?.width ?? 0
      })
      .toBeGreaterThan(1100)
    await sheet.evaluate((node) =>
      // oxlint-disable-next-line effect/noNewPromise -- the browser's animation promises are the boundary here
      Promise.all(node.getAnimations({ subtree: true }).map((item) => item.finished))
    )
    const nextBox = await next.boundingBox()
    const contactBox = await sheet
      .getByRole('complementary', { name: 'Contact' })
      .boundingBox()
    assert(nextBox && contactBox)
    expect(contactBox.x).toBeGreaterThan(nextBox.x + nextBox.width - 1)
    expect(Math.abs(contactBox.y - nextBox.y)).toBeLessThan(4)
    expect(await fits(page, sheet)).toEqual({ pageOverflow: 0, spill: [] })
    await page.screenshot({ path: testInfo.outputPath('file-en-1440-wide.png') })
    await wide.click()

    // Closing returns to the list as left: the filter, and the row of the
    // candidate the reader ended on when it is still listed, else the opener.
    await sheet.getByRole('button', { name: 'Previous candidate: Ahmed Nabil' }).click()
    await expect(heading('Ahmed Nabil')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(sheet).toBeHidden()
    await expect(newFilter).toHaveAttribute('aria-pressed', 'true')
    await expect(
      rows.first().getByRole('button', { name: "Open Noor Profile's profile" })
    ).toBeFocused()

    // The list's stage control asks before a rejection too.
    await page.getByRole('button', { name: 'All stages', exact: true }).click()
    const lina = page.locator('#ats-list article', { hasText: 'Lina Fares' })
    await lina.locator('select[name=application-stage]').selectOption('rejected')
    await expect(confirm.getByRole('heading')).toHaveText('Reject Lina Fares?')
    await confirm.getByRole('button', { name: 'Keep application' }).click()
    await expect(confirm).toBeHidden()
    await expect(lina.locator('select[name=application-stage]')).toHaveValue(
      'screening'
    )
    expect(await stageOf('lina-design')).toBe('screening')
  })
})

/** Every width in both themes, for one language: nothing scrolls sideways and nothing in the open profile is cut off. */
async function fitsEveryWidth(
  lang: 'en' | 'ar',
  browser: Browser,
  baseURL: string | undefined,
  testInfo: TestInfo
) {
  return withFile(
    browser,
    baseURL,
    testInfo,
    async ({ a, baseURL: origin, db, ownerContext, page }) => {
      const sheet = page.getByRole('dialog')
      await db
        .prepare('UPDATE user SET locale=? WHERE email=?')
        .run(lang, `${a}@example.com`)
      await ownerContext.clearCookies({ name: 'starter_locale' })
      // oxlint-disable no-await-in-loop -- One page walks every theme and width in turn.
      for (const theme of ['light', 'dark']) {
        await ownerContext.addCookies([
          { name: 'hireflow_theme', value: theme, url: origin }
        ])
        for (const width of [320, 360, 390, 768, 1024, 1440]) {
          await page.setViewportSize({ width, height: width < 768 ? 844 : 900 })
          await page.goto(`${recruitmentRoute(a)}?tab=candidates`)
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
          await openProfile(
            page,
            page
              .getByRole('button', {
                name:
                  lang === 'ar'
                    ? 'افتح ملف Noor Profile'
                    : "Open Noor Profile's profile"
              })
              .first(),
            'Noor Profile'
          )
          await expect(sheet).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr')
          await expect(
            sheet.getByRole('region', {
              name: lang === 'ar' ? 'الإجراء التالي' : 'Next step'
            })
          ).toBeVisible()
          expect(await fits(page, sheet), `${lang} ${theme} ${width}`).toEqual({
            pageOverflow: 0,
            spill: []
          })
          if (width === 390 || width === 1440) {
            await page.screenshot({
              path: testInfo.outputPath(`file-${lang}-${theme}-${width}.png`)
            })
          }
          await page.keyboard.press('Escape')
          await expect(sheet).toBeHidden()
        }
      }
      // oxlint-enable no-await-in-loop
    }
  )
}

test('candidate file fits every width in both themes (en)', async ({
  browser,
  baseURL
}, testInfo) => {
  test.setTimeout(120_000)
  await fitsEveryWidth('en', browser, baseURL, testInfo)
})

test('candidate file fits every width in both themes (ar)', async ({
  browser,
  baseURL
}, testInfo) => {
  test.setTimeout(120_000)
  await fitsEveryWidth('ar', browser, baseURL, testInfo)
})

test('candidate file: each role receives only what its access allows', async ({
  browser,
  baseURL
}, testInfo) => {
  test.setTimeout(120_000)
  await withFile(browser, baseURL, testInfo, async ({ a, app, db, mobile }) => {
    // oxlint-disable no-await-in-loop -- One page walks every role in turn.
    const received: Array<string> = []
    mobile.on('response', (response) => {
      const type = response.headers()['content-type'] ?? ''
      if (/json|html|text|javascript-serialized|x-tss/.test(type)) {
        void response
          .text()
          .then((body) => received.push(body))
          .catch(() => undefined)
      }
    })
    const mobileSheet = mobile.getByRole('dialog')
    const recordOnly = [
      'noor@example.org',
      '+201000000001',
      'Private recruiter note',
      'Support application note',
      app('noor-support'),
      `${app('noor-design')}-h`
    ]
    async function openNoor() {
      await mobile.goto(recruitmentRoute(a))
      await openProfile(
        mobile,
        mobile.getByRole('button', { name: 'افتح ملف Noor Profile' }).first(),
        'Noor Profile'
      )
      await expect(
        mobileSheet.getByRole('heading', { name: 'Noor Profile', exact: true })
      ).toBeVisible()
      await expect(mobileSheet).toHaveAttribute('dir', 'rtl')
    }

    // Workspace administrator, then recruiter: the full record and actions.
    for (const role of ['admin', 'recruiter'] as const) {
      if (role === 'recruiter') {
        await db
          .prepare("UPDATE workspace_members SET role='member' WHERE id=?")
          .run(`${a}-member`)
        await db
          .prepare("INSERT INTO recruitment_access VALUES(?,?,'recruiter',NULL)")
          .run(`${a}-member`, a)
      }
      await mobile.goto(`${recruitmentRoute(a)}?tab=candidates`)
      await openProfile(
        mobile,
        mobile.getByRole('button', { name: 'افتح ملف Noor Profile' }).first(),
        'Noor Profile'
      )
      await expect(mobileSheet).toContainText('noor@example.org')
      await expect(mobileSheet.getByRole('button', { name: 'رفض' })).toBeVisible()
      await expect(
        mobileSheet.getByRole('heading', { name: 'سجل المراحل', exact: true })
      ).toBeVisible()
      expect(await fits(mobile, mobileSheet), role).toEqual({
        pageOverflow: 0,
        spill: []
      })
      await mobile.keyboard.press('Escape')
    }

    // Hiring manager, then interviewer, of the design job: no contact, CV,
    // stage history or other application, and no stage actions.
    for (const role of ['manager', 'interviewer'] as const) {
      await db
        .prepare(
          'UPDATE recruitment_access SET permission=?, job_id=? WHERE member_id=?'
        )
        .run(role, app('design'), `${a}-member`)
      received.length = 0
      await openNoor()
      await expect(mobileSheet).toContainText('Product designer')
      await expect(mobileSheet).toContainText('Portfolio review')
      await expect(
        mobileSheet.getByRole('complementary', { name: 'التواصل' })
      ).toContainText('متاحة لفريق التوظيف فقط')
      await expect(
        mobileSheet.getByRole('heading', { name: 'سجل المراحل', exact: true })
      ).toHaveCount(0)
      await expect(mobileSheet.getByRole('button', { name: 'رفض' })).toHaveCount(0)
      await expect(
        mobileSheet.getByRole('button', { name: 'السيرة الذاتية' })
      ).toHaveCount(0)
      await expect(
        mobileSheet.getByRole('region', { name: 'الطلبات', exact: true })
      ).toHaveCount(0)
      await expect(mobileSheet).not.toContainText('مسؤول دعم (CRM)')
      expect(await fits(mobile, mobileSheet), role).toEqual({
        pageOverflow: 0,
        spill: []
      })
      await mobile.screenshot({ path: testInfo.outputPath(`file-ar-${role}-390.png`) })
      await mobile.keyboard.press('Escape')
      await mobile.waitForLoadState('networkidle')
      // The profile's own payload was captured, so the absence below is real.
      expect(received.some((body) => body.includes('Portfolio review'))).toBe(true)
      for (const secret of recordOnly) {
        expect(
          received.some((body) => body.includes(secret)),
          `${role} received ${secret}`
        ).toBe(false)
      }
    }
    // oxlint-enable no-await-in-loop
  })
})
