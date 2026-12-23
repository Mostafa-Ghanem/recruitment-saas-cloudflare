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

// Reproduce: pnpm -C apps/web exec playwright test e2e/recruitment-market.spec.ts --project=chromium --no-deps --workers=1

async function openSettings(view: Page, slug: string) {
  await view.goto(`/workspaces/${slug}/settings?tab=recruitment`)
  await waitForHydration(view)
  return view.locator('[data-market-settings]')
}

test('country settings fill new records in both countries and change no stored one', async ({
  page,
  browser,
  baseURL
}, testInfo) => {
  test.setTimeout(150_000)
  assert(baseURL)
  const db = openLocalD1()
  const suffix = `${testInfo.workerIndex}-${Date.now()}`
  const a = `market-a-${suffix}`
  const b = `market-b-${suffix}`
  const other = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 800 }
  })
  const phone = await other.newPage()
  other.setDefaultTimeout(15_000)
  page.setDefaultTimeout(15_000)
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
  try {
    const first = await registerOwner(db, page, a, testInfo, baseURL)
    const second = await registerOwner(db, phone, b, testInfo, baseURL)
    await db.prepare("UPDATE user SET locale='ar' WHERE id=?").run(second)
    await other.clearCookies({ name: 'starter_locale' })
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        "INSERT INTO recruitment_jobs(id,workspace_id,title,created_at,updated_at) VALUES(?,?,'Market Job','2026-01-01','2026-01-01')"
      ).run(a, a)
      for (const [key, name] of [
        ['one', 'Mona Market'],
        ['two', 'Sami Market']
      ]) {
        tx.prepare(
          "INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,created_at) VALUES(?,?,?,?,'2026-01-01')"
        ).run(`${a}-${key}`, a, name, `${key}@example.org`)
        tx.prepare(
          "INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,'interview','2026-01-01','2026-01-01')"
        ).run(`${a}-${key}`, a, a, `${a}-${key}`)
      }
      tx.prepare(
        "INSERT INTO recruitment_campaign_spend(id,workspace_id,source,campaign,currency,amount_minor,starts_on,ends_on,recorded_by_user_id,created_at,updated_at) VALUES(?,?,'LinkedIn','Launch','SAR',12345,'2026-05-01','2026-05-31','synthetic','2026-05-01','2026-05-01')"
      ).run(a, a)
    })

    const settings = await openSettings(page, a)
    await expect(settings).toContainText('not legal advice')
    const egypt = settings.locator('[data-market=EG]')
    const saudi = settings.locator('[data-market=SA]')
    await expect(egypt.locator('select[name=currency-EG]')).toHaveValue('EGP')
    await expect(saudi.locator('select[name=zone-SA]')).toHaveValue('Asia/Riyadh')
    await egypt.locator('textarea').fill('National ID copy\nDegree certificate')
    await saudi.locator('textarea').fill('Iqama copy')
    await saudi.locator('select[name=contract-SA]').selectOption('fixed_term')
    await settings.getByRole('button', { name: 'Save country settings' }).click()
    await expect(settings.getByRole('status')).toHaveText('Country settings saved.')

    // An Egyptian company starts a Saudi offer: the other country's defaults.
    async function offerTo(name: string, country: 'EG' | 'SA') {
      await page.goto(`${recruitmentRoute(a)}?tab=candidates`)
      await waitForHydration(page)
      await page.getByRole('button', { name: `Open ${name}'s profile` }).click()
      await page
        .getByRole('dialog')
        .getByRole('button', { name: 'Move to Offer' })
        .click()
      const dialog = page.getByRole('alertdialog')
      const conditions = dialog.locator('textarea[name=offer-conditions]')
      await expect(conditions).toHaveValue('National ID copy\nDegree certificate')
      await expect(dialog.locator('select[name=offer-currency]')).toHaveValue('EGP')
      await dialog.locator('select[name=offer-country]').selectOption(country)
      await dialog.locator('input[name=offer-basic]').fill('5000')
      return dialog
    }
    const saudiOffer = await offerTo('Mona Market', 'SA')
    await expect(saudiOffer.locator('select[name=offer-currency]')).toHaveValue('SAR')
    await expect(saudiOffer.locator('textarea[name=offer-conditions]')).toHaveValue(
      'Iqama copy'
    )
    await expect(saudiOffer.locator('textarea[name=offer-terms]')).toHaveValue(
      /Contract type: Fixed-term\nWorking days: Sunday, /
    )
    await saudiOffer.getByRole('button', { name: 'Save and move' }).click()
    await expect(saudiOffer).toBeHidden()

    async function stored() {
      return {
        offers: await db
          .prepare(
            'SELECT application_id,currency,basic,terms FROM recruitment_offers WHERE workspace_id=? ORDER BY application_id'
          )
          .all(a),
        conditions: await db
          .prepare(
            'SELECT label FROM recruitment_offer_conditions WHERE workspace_id=? ORDER BY label'
          )
          .all(a),
        spend: await db
          .prepare(
            'SELECT currency,amount_minor FROM recruitment_campaign_spend WHERE workspace_id=?'
          )
          .all(a)
      }
    }
    const before = await stored()
    expect(before.offers).toMatchObject([{ currency: 'SAR', basic: 500_000 }])
    expect(before.conditions).toEqual([{ label: 'Iqama copy' }])

    // Saudi becomes the default, and Egypt's currency and zone change.
    const again = await openSettings(page, a)
    await again.locator('select[name=market-home]').selectOption('SA')
    await again.locator('select[name=currency-EG]').selectOption('SAR')
    await again.locator('select[name=zone-EG]').selectOption('Asia/Riyadh')
    await again.getByRole('button', { name: 'Save country settings' }).click()
    await expect(again.getByRole('status')).toHaveText('Country settings saved.')
    expect(await stored()).toEqual(before)

    // New records follow: the interview zone of the new default country.
    await page.goto(`${recruitmentRoute(a)}?tab=candidates`)
    await waitForHydration(page)
    await page.getByRole('button', { name: "Open Sami Market's profile" }).click()
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'New interview' })
      .click()
    await expect(
      page.getByRole('alertdialog').locator('select[name=stage-zone]')
    ).toHaveValue('Asia/Riyadh')

    // Another company sees none of it, and saves its own, in Arabic at 320px.
    const theirs = await openSettings(phone, b)
    await expect(theirs).toContainText('ليست استشارة قانونية')
    await expect(theirs.locator('select[name=currency-EG]')).toHaveValue('EGP')
    await expect(theirs.locator('[data-market=SA] textarea')).not.toHaveValue(
      'Iqama copy'
    )
    await theirs.getByRole('button', { name: 'حفظ إعدادات الدول' }).focus()
    await phone.keyboard.press('Enter')
    await expect(theirs.getByRole('status')).toHaveText('تم حفظ إعدادات الدول.')
    expect(await horizontalOverflow(phone)).toBeLessThanOrEqual(0)
    await theirs.screenshot({ path: testInfo.outputPath('market-ar-320.png') })

    // A recruiter cannot change them: the server refuses the open form.
    // A company keeps an owner, so another one is added first.
    await db
      .prepare(
        "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'owner')"
      )
      .run(`${b}-owner`, b, first)
    await db.prepare("UPDATE workspace_members SET role='member' WHERE id=?").run(b)
    await db
      .prepare(
        "INSERT INTO recruitment_access(workspace_id,member_id,permission) VALUES(?,?,'recruiter')"
      )
      .run(b, b)
    await theirs.locator('select[name=market-home]').selectOption('SA')
    await theirs.getByRole('button', { name: 'حفظ إعدادات الدول' }).click()
    await expect(theirs.getByRole('alert')).toHaveText('لم تُحفظ الإعدادات.')
    expect(
      await db
        .prepare(
          'SELECT home,revision FROM recruitment_market_settings WHERE workspace_id=?'
        )
        .get(b)
    ).toEqual({ home: 'EG', revision: 1 })
  } finally {
    await other.close()
    await removeSyntheticCompanies(db, [b, a])
  }
})
