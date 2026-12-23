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

// Reproduce: pnpm -C apps/web exec playwright test e2e/recruitment-offers.spec.ts --project=chromium --no-deps --workers=1

/** Opens a new private link as the candidate, and returns its page. */
async function openLink(recruiter: Page, candidate: Page) {
  const sheet = recruiter.getByRole('dialog')
  await sheet.getByRole('button', { name: 'إنشاء رابط خاص للرد' }).click()
  const link = await sheet.getByLabel('رابط العرض').inputValue()
  // The path is the same for every link; only the private part differs.
  await candidate.goto('about:blank')
  await candidate.goto(link)
  return link
}

test('an offer is versioned, approved, answered once, and followed to onboarding', async ({
  browser,
  baseURL
}, testInfo) => {
  test.setTimeout(240_000)
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  const db = openLocalD1()
  const adminContext = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 }
  })
  const phoneContext = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 800 }
  })
  const candidateContext = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    locale: 'ar-SA'
  })
  for (const context of [adminContext, phoneContext, candidateContext]) {
    context.setDefaultTimeout(15_000)
  }
  const page = await adminContext.newPage()
  const phone = await phoneContext.newPage()
  const candidate = await candidateContext.newPage()
  const a = `hf-${crypto.randomUUID()}`
  const b = `hf-${crypto.randomUUID()}`
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
  try {
    const owner = await registerOwner(db, page, a, testInfo, baseURL)
    const recruiter = await registerOwner(db, phone, b, testInfo, baseURL)
    await db
      .prepare(
        "UPDATE user SET name='Aya Admin',locale='en',timeZone='Africa/Cairo' WHERE id=?"
      )
      .run(owner)
    await db
      .prepare(
        "UPDATE user SET name='Rana Recruiter',locale='ar',timeZone='Asia/Riyadh' WHERE id=?"
      )
      .run(recruiter)
    await adminContext.clearCookies({ name: 'starter_locale' })
    await phoneContext.clearCookies({ name: 'starter_locale' })
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'member')"
      ).run(`${a}-rana`, a, recruiter)
      tx.prepare("INSERT INTO recruitment_access VALUES(?,?,'recruiter',NULL)").run(
        `${a}-rana`,
        a
      )
      tx.prepare(
        "INSERT INTO recruitment_jobs(id,workspace_id,title,status,created_at,updated_at) VALUES(?,?,'Nile accountant','published','2026-01-01','2026-01-01')"
      ).run(a, a)
      tx.prepare(
        "INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,created_at) VALUES(?,?,'Noor Offer','noor@example.org','2026-01-01')"
      ).run(a, a)
      tx.prepare(
        "INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,'interview','2026-01-01','2026-01-01')"
      ).run(a, a, a, a)
    })
    async function stored() {
      return db
        .prepare(
          'SELECT version,currency,basic,housing,transport,other,state FROM recruitment_offers WHERE workspace_id=? ORDER BY version'
        )
        .all(a)
    }
    async function openProfile(view: Page, name: string) {
      await view.goto(`${recruitmentRoute(a)}?tab=candidates`)
      await waitForHydration(view)
      await view.getByRole('button', { name }).click()
      await expect(
        view.getByRole('dialog').getByRole('heading', { name: 'Noor Offer' })
      ).toBeVisible()
    }
    const sheet = page.getByRole('dialog')
    const dialog = page.getByRole('alertdialog')
    const phoneSheet = phone.getByRole('dialog')
    const phoneDialog = phone.getByRole('alertdialog')

    // 1. The administrator keeps a template in Settings.
    await page.goto(`/workspaces/${a}/settings?tab=recruitment`)
    await waitForHydration(page)
    const templates = page.locator('[data-offer-templates]')
    await templates.getByRole('button', { name: 'New template' }).click()
    await templates.getByLabel('Template name').fill('Riyadh office')
    await templates.locator('select[name=offer-currency]').selectOption('SAR')
    await templates.getByLabel('Basic salary').fill('9000')
    await templates.getByLabel('Housing allowance').fill('2250')
    await templates.getByLabel('Transport allowance').fill('900.25')
    await templates
      .locator('textarea[name=offer-conditions]')
      .fill('Medical check\nأصل الشهادة الجامعية')
    await expect(templates.locator('[data-offer-total]')).toContainText('12,150.25')
    await templates.getByRole('button', { name: 'Save template' }).click()
    await expect(
      templates.getByRole('button', { name: 'Edit: Riyadh office' })
    ).toBeVisible()

    // 2. A recruiter on a phone, in Arabic, starts the offer from it. An amount
    // that is not exact is refused with the entries kept.
    const openNoor = 'افتح ملف Noor Offer'
    await openProfile(phone, openNoor)
    await phoneSheet.getByRole('button', { name: 'انقل إلى «عرض»' }).click()
    await phoneDialog.getByLabel('ابدأ من قالب').selectOption('Riyadh office')
    const basic = phoneDialog.getByLabel('الراتب الأساسي')
    await expect(basic).toHaveValue('9000')
    await basic.fill('10000.005')
    const saveMove = phoneDialog.getByRole('button', { name: 'حفظ ونقل' })
    await saveMove.click()
    await expect(phoneDialog.getByRole('alert')).toContainText('خانتين عشريتين')
    expect(await stored()).toEqual([])
    await basic.fill('١٠٠٠٠٫٥٠')
    await phoneDialog.locator('input[name=offer-start]').fill('2027-02-01')
    expect(await horizontalOverflow(phone)).toBeLessThanOrEqual(0)
    await phone.screenshot({ path: testInfo.outputPath('offer-form-ar-320.png') })
    // A double submit saves one version.
    await saveMove.dblclick()
    await expect(phoneDialog).toBeHidden()
    const version = { currency: 'SAR', housing: 225_000, transport: 90_025, other: 0 }
    expect(await stored()).toEqual([
      { ...version, version: 1, basic: 1_000_050, state: 'pending' }
    ])
    const offer = phoneSheet.locator('[data-offer]')
    await expect(offer).toContainText('بانتظار اعتماد مدير الشركة')
    await expect(offer).toContainText('ليس عقد عمل موثقًا')
    await expect(offer.getByRole('button', { name: 'اعتماد العرض' })).toHaveCount(0)
    await expect(
      offer.getByRole('button', { name: 'إنشاء رابط خاص للرد' })
    ).toHaveCount(0)

    // 3. It counts in the administrator's day, and is approved from there. The
    // same request sent by the recruiter for the next version is refused below.
    await page.goto(recruitmentRoute(a))
    await waitForHydration(page)
    const approvals = page.locator('[data-metric=approvals]')
    await expect(approvals).toContainText('1')
    await approvals.click()
    const waiting = page.locator('[data-pending-offers]')
    await expect(waiting).toContainText('SAR')
    await expect(waiting).toContainText('13,150.75')
    const [approval] = await waitForBoth(
      page.waitForRequest(
        (request) => request.postData()?.includes('approved') === true
      ),
      page
        .getByRole('button', { name: 'Approve the offer to Noor Offer' })
        .press('Enter')
    )
    await expect(waiting).toHaveCount(0)
    await expect(approvals).toContainText('0')

    // 4. The candidate reads the terms, and that this is not the contract.
    await openProfile(phone, openNoor)
    const firstLink = await openLink(phone, candidate)
    const preview = candidate.locator('section', {
      has: candidate.getByRole('heading', { name: 'العرض الوظيفي' })
    })
    await expect(preview).toContainText('Nile accountant')
    await expect(preview).toContainText('Medical check')
    await expect(preview).toContainText('ليس عقد عمل موثقًا')
    // Without the private part of the link, nothing about the offer is shown.
    const bare = new URL(firstLink)
    bare.hash = ''
    bare.search = ''
    const stranger = await candidateContext.newPage()
    await stranger.goto(bare.href)
    await waitForHydration(stranger)
    // The careers page stays public; the offer and its terms do not appear.
    await expect(stranger.getByRole('heading', { name: 'العرض الوظيفي' })).toHaveCount(
      0
    )
    await expect(stranger.locator('body')).not.toContainText('Medical check')
    await stranger.close()

    // 5. Negotiation, while the administrator has the old version open to edit
    // and the candidate has the old link open: only the new version counts.
    await openProfile(page, "Open Noor Offer's profile")
    await sheet.getByRole('button', { name: 'New version' }).click()
    await dialog.getByLabel('Basic salary').fill('1')
    await dialog.getByLabel('What changed?').fill('Stale change')
    await phoneSheet.getByRole('button', { name: 'إصدار جديد' }).click()
    await phoneDialog.getByLabel('الراتب الأساسي').fill('11000')
    await phoneDialog.getByLabel('ما الذي تغيّر؟').fill('طلب المرشح زيادة')
    const [save] = await waitForBoth(
      phone.waitForRequest(
        (request) => request.postData()?.includes('changeNote') === true
      ),
      phoneDialog.getByRole('button', { name: 'حفظ الإصدار' }).click()
    )
    await expect(phoneDialog).toBeHidden()
    await dialog.getByRole('button', { name: 'Save version' }).click()
    await expect(dialog.getByRole('alert')).toContainText('Nothing was saved')
    await page.keyboard.press('Escape')
    await expect(sheet.locator('[data-offer="2"]')).toContainText(
      'Waiting for an administrator'
    )
    const versions = [
      { ...version, version: 1, basic: 1_000_050, state: 'approved' },
      { ...version, version: 2, basic: 1_100_000, state: 'pending' }
    ]
    expect(await stored()).toEqual(versions)
    await candidate.getByRole('button', { name: 'قبول العرض', exact: true }).click()
    await candidate.getByRole('button', { name: /تأكيد/ }).click()
    await expect(preview).toContainText('هذا الرابط لم يعد صالحًا')
    await candidate.reload()
    await expect(preview).toContainText('هذا الرابط لم يعد صالحًا')
    await expect(preview).not.toContainText('Nile accountant')
    await expect(preview).not.toContainText('Medical check')
    expect(await stored()).toEqual(versions)

    // The approval request, replayed with the recruiter's own session.
    const second = await db
      .prepare('SELECT id FROM recruitment_offers WHERE workspace_id=? AND version=2')
      .get(a)
    const first = await db
      .prepare('SELECT id FROM recruitment_offers WHERE workspace_id=? AND version=1')
      .get(a)
    const body = approval.postData()
    assert(body?.includes(String(first?.id)))
    const replay = await phoneContext.request.post(approval.url(), {
      headers: {
        'content-type': approval.headers()['content-type'] ?? '',
        'x-tsr-serverfn': 'true',
        origin: baseURL
      },
      data: body.replace(String(first?.id), String(second?.id))
    })
    expect(await replay.text()).toContain('ForbiddenError')
    expect(await stored()).toEqual(versions)
    // The same person as administrator of another company cannot reach it.
    const elsewhere = await phoneContext.request.post(approval.url(), {
      headers: {
        'content-type': approval.headers()['content-type'] ?? '',
        'x-tsr-serverfn': 'true',
        origin: baseURL
      },
      data: body.replaceAll(a, b).replace(String(first?.id), String(second?.id))
    })
    expect(await elsewhere.text()).toContain('stale')
    expect(await stored()).toEqual(versions)
    // The same save sent again adds no further version.
    await phoneContext.request.post(save.url(), {
      headers: {
        'content-type': save.headers()['content-type'] ?? '',
        'x-tsr-serverfn': 'true',
        origin: baseURL
      },
      data: save.postData() ?? ''
    })
    expect(await stored()).toEqual(versions)

    // 6. Approved on the application, answered through its new link, once.
    await sheet.getByRole('button', { name: 'Approve offer' }).click()
    await expect(sheet.locator('[data-offer="2"]')).toContainText(
      'Reviewed by Aya Admin'
    )
    await openProfile(phone, openNoor)
    await phoneSheet.getByText('الإصدارات السابقة').click()
    await expect(phoneSheet.locator('[data-earlier-offer="1"]')).toContainText(
      'حل محله إصدار أحدث'
    )
    const secondLink = await openLink(phone, candidate)
    expect(secondLink).not.toBe(firstLink)
    await candidate.getByRole('button', { name: 'قبول العرض', exact: true }).click()
    await candidate.getByRole('button', { name: /تأكيد/ }).click()
    await expect(preview).toContainText('تم تسجيل قبولك للعرض')
    await expect(preview).toContainText('ليس عقد عمل موثقًا')
    await candidate.reload()
    await expect(preview).toContainText('هذا الرابط لم يعد صالحًا')
    const [, answered] = await stored()
    expect(answered?.state).toBe('accepted')

    // 7. The recruiter follows the conditions but cannot waive one.
    await openProfile(phone, openNoor)
    const conditions = phoneSheet.locator('[data-conditions]')
    await conditions.getByRole('button', { name: 'تم: Medical check' }).click()
    await expect(
      conditions.getByRole('button', { name: 'إعادة فتح: Medical check' })
    ).toBeVisible()
    await expect(conditions.getByRole('button', { name: /إعفاء/ })).toHaveCount(0)
    expect(await horizontalOverflow(phone)).toBeLessThanOrEqual(0)
    await conditions.scrollIntoViewIfNeeded()
    await phone.screenshot({ path: testInfo.outputPath('offer-ar-320.png') })
    await phoneSheet.getByRole('button', { name: 'انقل إلى «تم التوظيف»' }).click()
    await phoneDialog.getByRole('button', { name: 'حفظ ونقل' }).click()
    await expect(phoneDialog).toBeHidden()

    // 8. The open condition holds the hire back until an administrator waives it.
    async function openApprovals() {
      await page.goto(recruitmentRoute(a))
      await waitForHydration(page)
      await approvals.click()
    }
    const approve = page.getByRole('button', { name: 'Approve and create employee' })
    await openApprovals()
    await expect(
      page.getByText('Conditions before joining still open: 1')
    ).toBeVisible()
    await expect(approve).toBeDisabled()
    await openProfile(page, "Open Noor Offer's profile")
    await sheet.getByRole('button', { name: 'Waive: أصل الشهادة الجامعية' }).click()
    await expect(
      sheet.getByRole('button', { name: 'Reopen: أصل الشهادة الجامعية' })
    ).toBeVisible()
    await openApprovals()
    // The offer proposed the start date; a person still approves the hire.
    await expect(page.getByLabel('Start date')).toHaveValue('2027-02-01')
    await approve.click()
    await expect(page.getByText('Record created under New employees.')).toBeVisible()

    // 9. Onboarding: three first tasks, each with an owner and a due date.
    await page.getByRole('button', { name: 'New employees', exact: true }).click()
    const onboarding = page.locator('[data-onboarding]')
    await expect(onboarding.getByRole('listitem')).toHaveCount(3)
    await expect(onboarding.getByRole('listitem').first()).toContainText(
      'Aya Admin · 2027-02-01'
    )
    await onboarding.getByRole('button', { name: 'Add task' }).click()
    await onboarding.getByLabel('Task', { exact: true }).fill('Order a laptop')
    // Only people who can open the employee record can own a task.
    await expect(onboarding.locator('select[name=task-owner] option')).toHaveText([
      'Choose the owner',
      'Aya Admin'
    ])
    await onboarding.locator('select[name=task-owner]').selectOption('Aya Admin')
    await onboarding.locator('input[name=task-due]').fill('2027-01-25')
    await onboarding.getByRole('button', { name: 'Save task' }).press('Enter')
    await expect(onboarding.getByRole('listitem')).toHaveCount(4)
    await onboarding.getByRole('checkbox', { name: 'Order a laptop' }).click()
    await expect(onboarding).toContainText('1/4')
    // A colleague changed this one since: the older edit does not replace it.
    await onboarding.getByRole('button', { name: 'Edit: Orientation' }).click()
    await db
      .prepare(
        "UPDATE hr_onboarding_tasks SET due_on='2027-03-03',revision=revision+1 WHERE workspace_id=? AND title='Orientation'"
      )
      .run(a)
    await onboarding.locator('input[name=task-due]').fill('2027-09-09')
    await onboarding.getByRole('button', { name: 'Save task' }).click()
    await expect(onboarding.getByRole('alert')).toContainText('was not saved')
    await expect(onboarding.locator('input[name=task-due]')).toHaveValue('2027-03-03')
    await page.screenshot({ path: testInfo.outputPath('onboarding-en.png') })

    // 10. A hiring manager of the job receives nothing about pay.
    await db
      .prepare(
        "UPDATE recruitment_access SET permission='manager',job_id=? WHERE member_id=?"
      )
      .run(a, `${a}-rana`)
    const received: Array<string> = []
    phone.on('response', async (response) => {
      if (response.url().includes('_serverFn')) {
        received.push(await response.text().catch(() => ''))
      }
    })
    await phone.goto(recruitmentRoute(a))
    await waitForHydration(phone)
    await phone.getByRole('button', { name: openNoor }).click()
    await expect(phoneSheet).toContainText('Nile accountant')
    await phone.waitForLoadState('networkidle')
    await expect(phoneSheet.locator('[data-offers]')).toHaveCount(0)
    expect(received.some((text) => text.includes('Nile accountant'))).toBe(true)
    for (const secret of ['1100000', '11000.00', 'Medical check']) {
      expect(received.some((text) => text.includes(secret))).toBe(false)
    }
  } finally {
    await adminContext.close()
    await phoneContext.close()
    await candidateContext.close()
    await removeSyntheticCompanies(db, [a, b])
  }
})

/** Starts listening before acting, and waits for both. */
function waitForBoth<Seen>(seen: Promise<Seen>, act: Promise<void>) {
  // oxlint-disable-next-line effect/noNewPromise -- the request is caused by the action, so both are awaited together
  return Promise.all([seen, act])
}
