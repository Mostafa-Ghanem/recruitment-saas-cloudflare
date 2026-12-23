import assert from 'node:assert/strict'
import { expect, test, type Page, type Route } from '@playwright/test'
import {
  horizontalOverflow,
  openLocalD1,
  recruitmentRoute,
  registerOwner,
  removeSyntheticCompanies,
  seedInTransaction,
  waitForHydration
} from './recruitment-fixture'

// Reproduce: pnpm -C apps/web exec playwright test e2e/recruitment-contact.spec.ts --project=chromium --no-deps --workers=1
// The WhatsApp link is never opened: its href is asserted, its click is cancelled
// before navigation, and any request to wa.me is aborted and fails the test.

const ZONE = 'Africa/Cairo'
// What each stored number must become; null means WhatsApp is not offered.
const numbers: Array<[string, string | null]> = [
  ['01012345678', '201012345678'],
  ['+2001112345678', '201112345678'],
  ['00201212345678', '201212345678'],
  ['201512345678', '201512345678'],
  ['0551234567', '966551234567'],
  ['+9660551234567', '966551234567'],
  ['966551234567', '966551234567'],
  ['+971501234567', '971501234567'],
  // Ambiguous or not a mobile: a local number without its prefix, an unknown
  // operator, a Cairo and a Riyadh landline, and a code without a + sign.
  ['1012345678', null],
  ['01312345678', null],
  ['0223456789', null],
  ['+966112345678', null],
  ['971501234567', null]
]

function dayAhead(days: number) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(
    new Date(Date.now() + days * 86_400_000)
  )
}
async function openContact(page: Page, applicationId: string, name: string) {
  await page.locator(`[data-profile-trigger="${applicationId}"]`).click()
  const panel = page.locator('[data-contact-panel]')
  await panel.getByRole('button', { name }).focus()
  await page.keyboard.press('Enter')
  await expect(panel.locator('form')).toBeVisible()
  return panel
}
async function whatsappText(page: Page) {
  const href = await page.locator('a[href^="https://wa.me/"]').getAttribute('href')
  return new URL(href ?? '').searchParams.get('text')
}

test('a recruiter prepares a call or WhatsApp message and records only the outcome they report', async ({
  browser,
  baseURL
}, testInfo) => {
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  const db = openLocalD1()
  const ownerContext = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 }
  })
  const memberContext = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 800 }
  })
  let opened = 0
  function refuseWhatsapp(route: Route) {
    opened += 1
    return route.abort()
  }
  await ownerContext.route(/wa\.me|whatsapp\.com/, refuseWhatsapp)
  await memberContext.route(/wa\.me|whatsapp\.com/, refuseWhatsapp)
  const page = await ownerContext.newPage()
  const phone = await memberContext.newPage()
  const a = `hf-${crypto.randomUUID()}`
  const b = `hf-${crypto.randomUUID()}`
  const member = `${a}-member`
  const mona = `${a}-0`
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
  try {
    await registerOwner(db, page, a, testInfo, baseURL)
    const recruiter = await registerOwner(db, phone, b, testInfo, baseURL)
    await db
      .prepare("UPDATE user SET locale='en', timeZone=? WHERE email=?")
      .run(ZONE, `${a}@example.com`)
    await db
      .prepare("UPDATE user SET locale='ar', timeZone=? WHERE email=?")
      .run(ZONE, `${b}@example.com`)
    await ownerContext.clearCookies({ name: 'starter_locale' })
    await memberContext.clearCookies({ name: 'starter_locale' })
    await seedInTransaction(db, (tx) => {
      tx.prepare("UPDATE workspaces SET name='Nile & Sons' WHERE id=?").run(a)
      tx.prepare(
        "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'member')"
      ).run(member, a, recruiter)
      tx.prepare("INSERT INTO recruitment_access VALUES(?,?,'recruiter',NULL)").run(
        member,
        a
      )
      tx.prepare(
        "INSERT INTO recruitment_jobs(id,workspace_id,title,created_at,updated_at) VALUES(?,?,'مندوب مبيعات','2026-01-01','2026-01-01')"
      ).run(a, a)
      for (const [index, [number]] of numbers.entries()) {
        const id = `${a}-${index}`
        const at = new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString()
        tx.prepare(
          'INSERT INTO recruitment_candidates(id,workspace_id,full_name,phone,created_at) VALUES(?,?,?,?,?)'
        ).run(id, a, index === 0 ? 'منى عادل' : `Applicant ${index}`, number, at)
        tx.prepare(
          "INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,'interview',?,?)"
        ).run(id, a, a, id, at, at)
      }
    })
    async function attempts() {
      return db
        .prepare(
          'SELECT channel,outcome,call_back_on FROM recruitment_contact_attempts WHERE workspace_id=? ORDER BY created_at'
        )
        .all(a)
    }
    async function openTask() {
      return db
        .prepare(
          'SELECT owner_member_id,next_action,due_on FROM recruitment_follow_ups WHERE workspace_id=? AND completed_at IS NULL'
        )
        .get(a)
    }

    // Every stored number resolves to the right country or offers no WhatsApp.
    const candidates = `${recruitmentRoute(a)}?tab=candidates`
    await page.goto(candidates)
    await waitForHydration(page)
    for (const [index, [stored, expected]] of numbers.entries()) {
      /* oxlint-disable no-await-in-loop -- one profile sheet at a time */
      const panel = await openContact(page, `${a}-${index}`, 'Contact the candidate')
      const link = panel.locator('a[href^="https://wa.me/"]')
      if (expected) {
        await expect(link).toHaveAttribute(
          'href',
          new RegExp(`^https://wa\\.me/${expected}\\?text=`)
        )
        await expect(panel.locator('a[href^="tel:"]')).toHaveAttribute(
          'href',
          `tel:+${expected}`
        )
      } else {
        await expect(panel.getByText('WhatsApp is unavailable')).toBeVisible()
        await expect(link).toHaveCount(0)
        await expect(panel.locator('a[href^="tel:"]')).toHaveAttribute(
          'href',
          `tel:${stored}`
        )
      }
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      /* oxlint-enable no-await-in-loop */
    }

    // Arabic at 320px: the filled template, an edit and the other language.
    await phone.goto(candidates)
    await waitForHydration(phone)
    const panel = await openContact(phone, mona, 'تواصل مع المرشح')
    const text = panel.locator('textarea[name=message-text]')
    await expect(text).toHaveValue(
      'مرحبًا منى عادل، معك فريق التوظيف في Nile & Sons بخصوص طلبك على وظيفة مندوب مبيعات. هل الوقت مناسب للحديث؟'
    )
    expect(await whatsappText(phone)).toBe(await text.inputValue())
    await panel.locator('select[name=message-template]').selectOption('interview')
    await expect(text).toHaveValue(/نود دعوتك إلى مقابلة/)
    await panel.locator('select[name=message-language]').selectOption('en')
    await expect(text).toHaveValue(
      'Hello منى عادل, we would like to invite you to an interview for مندوب مبيعات at Nile & Sons. Which times suit you this week?'
    )
    await text.fill('Hello Mona & team?\nSunday at 10 #1')
    expect(await whatsappText(phone)).toBe('Hello Mona & team?\nSunday at 10 #1')
    expect(await horizontalOverflow(phone)).toBeLessThanOrEqual(0)
    await panel.scrollIntoViewIfNeeded()
    await phone.screenshot({ path: testInfo.outputPath('contact-ar-320.png') })

    // Using the link selects the channel but records nothing.
    const link = panel.locator('a[href^="https://wa.me/"]')
    await link.evaluate((element) =>
      element.addEventListener('click', (event) => event.preventDefault())
    )
    await link.click()
    await expect(panel.locator('select[name=contact-channel]')).toHaveValue('whatsapp')
    await expect(panel.locator('select[name=contact-outcome]')).toHaveValue('')
    await panel.getByRole('button', { name: 'حفظ النتيجة' }).click()
    expect(await attempts()).toEqual([])

    // The reported outcome is recorded once, with nothing else changed.
    await panel.locator('select[name=contact-outcome]').selectOption('no_answer')
    await panel.getByRole('button', { name: 'حفظ النتيجة' }).click()
    await expect(panel.getByText('سُجلت النتيجة.')).toBeVisible()
    await expect(panel.getByRole('listitem')).toContainText('واتساب · لم يرد')
    expect(await attempts()).toMatchObject([
      { channel: 'whatsapp', outcome: 'no_answer', call_back_on: null }
    ])
    expect(await openTask()).toBeUndefined()

    // Call back later needs a day, and opens the recruiter's follow-up for it.
    await panel.locator('select[name=contact-channel]').selectOption('phone')
    await panel.locator('select[name=contact-outcome]').selectOption('call_later')
    await panel.getByRole('button', { name: 'حفظ النتيجة' }).click()
    expect(await attempts()).toHaveLength(1)
    await panel.locator('input[name=contact-call-back]').fill(dayAhead(3))
    await panel.getByRole('button', { name: 'حفظ النتيجة' }).click()
    await expect(panel.getByRole('listitem')).toHaveCount(2)
    expect(await openTask()).toMatchObject({
      owner_member_id: member,
      next_action: 'معاودة الاتصال',
      due_on: dayAhead(3)
    })

    // The follow-up changed meanwhile: neither it nor the log is written.
    await expect(phone.locator('[data-follow-up-panel]')).toContainText('معاودة الاتصال')
    await db
      .prepare(
        'UPDATE recruitment_follow_ups SET revision=revision+1 WHERE workspace_id=?'
      )
      .run(a)
    await panel.locator('select[name=contact-outcome]').selectOption('call_later')
    await panel.locator('input[name=contact-call-back]').fill(dayAhead(5))
    await panel.getByRole('button', { name: 'حفظ النتيجة' }).click()
    await expect(panel.getByRole('alert')).toContainText('لم يُسجل شيء')
    expect(await attempts()).toHaveLength(2)
    expect(await openTask()).toMatchObject({ due_on: dayAhead(3) })
    await panel.getByRole('button', { name: 'حفظ النتيجة' }).click()
    await expect(panel.getByRole('listitem')).toHaveCount(3)
    expect(await openTask()).toMatchObject({ due_on: dayAhead(5) })

    // Reached: the open follow-up closes only because the recruiter says so.
    await panel.locator('select[name=contact-outcome]').selectOption('reached')
    await panel.getByRole('checkbox').click()
    await panel.getByRole('button', { name: 'حفظ النتيجة' }).click()
    await expect(panel.getByRole('listitem')).toHaveCount(4)
    expect(await openTask()).toBeUndefined()

    // Access removed with the profile still open: the server refuses the write.
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        "UPDATE recruitment_access SET permission='manager',job_id=? WHERE member_id=?"
      ).run(a, member)
    })
    await panel.locator('select[name=contact-outcome]').selectOption('reached')
    await panel.getByRole('button', { name: 'حفظ النتيجة' }).click()
    await expect(panel.getByText('تعذر الحفظ. لم يُسجل شيء.')).toBeVisible()
    expect(await attempts()).toHaveLength(4)

    // A manager sees the application without contact details or the log.
    await phone.goto(recruitmentRoute(a))
    await waitForHydration(phone)
    await phone.locator(`[data-profile-trigger="${mona}"]`).click()
    await expect(phone.getByRole('dialog')).toContainText('متاحة لفريق التوظيف فقط')
    await expect(phone.locator('[data-contact-panel]')).toHaveCount(0)
    await expect(phone.locator('a[href^="tel:"]')).toHaveCount(0)
    expect(opened).toBe(0)
  } finally {
    await ownerContext.close()
    await memberContext.close()
    await removeSyntheticCompanies(db, [a, b])
  }
})
