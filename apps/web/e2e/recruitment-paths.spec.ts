/* oxlint-disable eslint/no-await-in-loop, eslint/no-console, vitest/prefer-each -- Scripted steps run one after another, and the counts are printed as the spec's output. */
import assert from 'node:assert/strict'
import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  horizontalOverflow,
  openLocalD1,
  recruitmentRoute,
  registerOwner,
  removeSyntheticCompanies,
  seedInTransaction,
  waitForHydration
} from './recruitment-fixture'

// Reproduce: pnpm -C apps/web exec playwright test e2e/recruitment-paths.spec.ts --project=chromium --no-deps --workers=1
//
// Batch 8B: a high-volume sales hiring path in Egypt (Arabic) and a specialist
// path in Saudi Arabia (English), each on a 390px phone and on desktop. The
// output counts the clicks, typed or chosen fields and screens (pages, dialogs
// and side sheets reached) of each goal task. These are counts of a scripted
// run: how long a person takes was NOT measured.

const sizes = {
  phone: { width: 390, height: 844 },
  desktop: { width: 1440, height: 900 }
} as const

const paths = [
  {
    country: 'EG',
    lang: 'ar',
    zone: 'Africa/Cairo',
    job: 'مندوب مبيعات',
    place: 'القاهرة',
    people: [
      ['منى السيد', '+201000000101'],
      ['كريم عادل', '+201000000102'],
      ['سلمى فتحي', '+201000000103']
    ],
    words: {
      newJob: 'وظيفة جديدة',
      saveJob: 'حفظ كمسودة',
      addCandidate: 'إضافة مرشح',
      saveCandidate: 'إضافة المرشح',
      openProfile: (name: string) => `افتح ملف ${name}`,
      newInterview: 'مقابلة جديدة',
      cv: 'السيرة الذاتية',
      cvFailed: 'تعذر تنفيذ الطلب'
    }
  },
  {
    country: 'SA',
    lang: 'en',
    zone: 'Asia/Riyadh',
    job: 'Senior financial analyst',
    place: 'Riyadh',
    people: [['Noura Alharbi', '+966500000101']],
    words: {
      newJob: 'New job',
      saveJob: 'Save as draft',
      addCandidate: 'Add candidate',
      saveCandidate: 'Add candidate',
      openProfile: (name: string) => `Open ${name}'s profile`,
      newInterview: 'New interview',
      cv: 'CV',
      cvFailed: 'Could not complete request'
    }
  }
] as const

type Count = { task: string; clicks: number; fields: number; screens: number }

/** Every interaction of a task goes through these, so the counts cannot drift. */
function counter() {
  const counts: Array<Count> = []
  let current: Count = { task: '', clicks: 0, fields: 0, screens: 0 }
  return {
    counts,
    task(name: string) {
      current = { task: name, clicks: 0, fields: 0, screens: 1 }
      counts.push(current)
    },
    async click(target: Locator) {
      current.clicks += 1
      await target.click()
    },
    async fill(target: Locator, value: string) {
      current.fields += 1
      await target.fill(value)
    },
    async choose(target: Locator, value: string) {
      current.fields += 1
      await target.selectOption(value)
    },
    async screen(shown: Locator) {
      current.screens += 1
      await expect(shown).toBeVisible()
    }
  }
}

async function open(page: Page, url: string) {
  await page.goto(url)
  await waitForHydration(page)
}

for (const path of paths) {
  for (const size of ['phone', 'desktop'] as const) {
    test(`${path.country} hiring path on ${size}`, async ({
      page,
      baseURL
    }, testInfo) => {
      test.setTimeout(150_000)
      assert(baseURL)
      page.setDefaultTimeout(20_000)
      const db = openLocalD1()
      const slug = `path-${path.country.toLowerCase()}-${size}-${Date.now()}`
      const t = path.words
      const n = counter()
      // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic account and company.
      try {
        const owner = await registerOwner(db, page, slug, testInfo, baseURL)
        await db
          .prepare('UPDATE user SET locale=?, timeZone=? WHERE id=?')
          .run(path.lang, path.zone, owner)
        await page.context().clearCookies({ name: 'starter_locale' })
        await seedInTransaction(db, (tx) => {
          tx.prepare(
            `INSERT INTO recruitment_job_templates(id,workspace_id,name,title,department,location,employment_type,description,created_at)
            VALUES(?,?,?,?,'',?,'full_time','Synthetic role','2026-01-01')`
          ).run(slug, slug, path.job, path.job, path.place)
        })
        if (path.country === 'SA') {
          // Company setup, done once and not part of a measured task.
          await open(page, `/workspaces/${slug}/settings?tab=recruitment`)
          const settings = page.locator('[data-market-settings]')
          await settings.locator('select[name=market-home]').selectOption('SA')
          await settings.getByRole('button', { name: 'Save country settings' }).click()
          await expect(settings.getByRole('status')).toBeVisible()
        }
        await page.setViewportSize(sizes[size])
        await open(page, recruitmentRoute(slug))
        await expect(page.locator('html')).toHaveAttribute('lang', path.lang)
        const dialog = page.getByRole('dialog')

        n.task('create a job from a template')
        await n.click(page.getByRole('button', { name: t.newJob, exact: true }))
        await n.screen(dialog)
        await n.choose(dialog.locator('select[name=job-template]'), slug)
        await expect(dialog.locator('input[name=job-title]')).toHaveValue(path.job)
        await n.click(dialog.getByRole('button', { name: t.saveJob }))
        await expect(dialog).toBeHidden()

        for (const [index, [name, phone]] of path.people.entries()) {
          await open(page, recruitmentRoute(slug))
          const add = page.getByRole('button', { name: t.addCandidate, exact: true })
          if (index === 0) {
            n.task('add a candidate')
            await n.click(add)
            await n.screen(dialog)
            await n.fill(dialog.locator('input[name=candidate-name]'), name)
            const save = dialog.getByRole('button', { name: t.saveCandidate })
            // Failure path: no way to reach the person, nothing to save.
            await expect(save).toBeDisabled()
            await n.fill(dialog.locator('input[name=candidate-phone]'), phone)
            await n.click(save)
          } else {
            // The volume path: the same dialog, from the keyboard.
            await add.press('Enter')
            await expect(dialog.locator('input[name=candidate-name]')).toBeFocused()
            await page.keyboard.type(name)
            await dialog.locator('input[name=candidate-phone]').fill(phone)
            await page.keyboard.press('Enter')
          }
          await expect(dialog).toBeHidden()
        }

        const [first] = path.people[0]
        const applications = await db
          .prepare(
            `SELECT a.id,c.full_name FROM recruitment_applications a
            JOIN recruitment_candidates c ON c.id=a.candidate_id WHERE a.workspace_id=?`
          )
          .all(slug)
        expect(applications).toHaveLength(path.people.length)
        const firstId = String(applications.find((row) => row.full_name === first)?.id)
        // An attached CV record. This local Worker has no CV storage, so the
        // download itself can only be seen to be asked for and refused.
        await db
          .prepare(
            "INSERT INTO recruitment_cvs(workspace_id,application_id,object_key,bytes,created_at) VALUES(?,?,?,1024,'2026-01-01')"
          )
          .run(slug, firstId, `${slug}/synthetic.pdf`)

        await open(page, recruitmentRoute(slug))
        const nav =
          size === 'phone'
            ? page.locator('nav.fixed')
            : page.locator('#workspace-sidebar')
        n.task('schedule an interview')
        await n.click(nav.locator('[data-nav-key=candidates]'))
        await n.screen(page.locator('#ats-list'))
        await n.click(page.getByRole('button', { name: t.openProfile(first) }))
        await n.screen(dialog)
        await n.click(dialog.getByRole('button', { name: t.newInterview }))
        const booking = page.getByRole('alertdialog')
        await n.screen(booking)
        const people = booking.locator(
          '[role=checkbox]:has(+ input[name=interview-candidate])'
        )
        await expect(people).toHaveCount(path.people.length)
        // Sales volume: one group interview holds every candidate.
        for (let index = 0; index < path.people.length; index += 1) {
          const person = people.nth(index)
          if (!(await person.isChecked())) {
            await n.click(person)
          }
        }
        const save = booking.locator('button[type=submit]')
        // Failure path: an interview without a time is not booked.
        await save.click()
        await expect(booking).toBeVisible()
        await expect(booking.locator('select[name=stage-zone]')).toHaveValue(path.zone)
        await n.fill(booking.locator('input[name=stage-time]'), '2027-03-01T10:00')
        await n.click(save)
        await expect(booking).toBeHidden()
        await expect(dialog.locator('[data-interviews]')).not.toContainText('…')
        const booked = await db
          .prepare(
            'SELECT count(DISTINCT interview_id) AS interviews, count(*) AS people FROM recruitment_hiring_activities WHERE workspace_id=? AND interview_id IS NOT NULL'
          )
          .get(slug)
        expect(booked).toMatchObject({
          interviews: 1,
          people: path.people.length
        })

        n.task('open the CV from the candidate file')
        const cv = dialog.getByRole('button', { name: t.cv, exact: true })
        await n.click(cv)
        // Only the download can fail here, so the one click did ask for it.
        await expect(dialog.getByText(t.cvFailed)).toBeVisible()

        if (size === 'phone' && path.lang === 'ar') {
          await page.setViewportSize({ width: 320, height: 800 })
          expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
          expect(
            await dialog.evaluate((node) => node.scrollWidth - node.clientWidth)
          ).toBeLessThanOrEqual(1)
          await page.screenshot({ path: testInfo.outputPath('file-ar-320.png') })
          await page.keyboard.press('Escape')
          await expect(dialog).toBeHidden()
          await open(page, recruitmentRoute(slug))
          expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
          await page.getByRole('button', { name: t.addCandidate, exact: true }).click()
          expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
          await page.keyboard.press('Escape')
          await expect(dialog).toBeHidden()
        }

        const report = [
          `${path.country} ${size} ${sizes[size].width}px (human time not measured)`,
          ...n.counts.map(
            (row) =>
              `${row.task}: ${row.clicks} clicks, ${row.fields} fields, ${row.screens} screens`
          )
        ].join('\n')
        console.log(report)
        await testInfo.attach('task-counts', {
          body: report,
          contentType: 'text/plain'
        })
      } finally {
        // A CV record keeps its company until the file is dealt with.
        await db.prepare('DELETE FROM recruitment_cvs WHERE workspace_id=?').run(slug)
        await removeSyntheticCompanies(db, [slug])
      }
    })
  }
}

test('a short menu is not the permission check', async ({
  page,
  browser,
  baseURL
}, testInfo) => {
  test.setTimeout(150_000)
  assert(baseURL)
  const db = openLocalD1()
  const suffix = Date.now()
  const a = `path-a-${suffix}`
  const b = `path-b-${suffix}`
  const context = await browser.newContext({ baseURL })
  const member = await context.newPage()
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
  try {
    await registerOwner(db, page, a, testInfo, baseURL)
    const memberId = await registerOwner(db, member, b, testInfo, baseURL)
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        "INSERT INTO recruitment_jobs(id,workspace_id,title,created_at,updated_at) VALUES(?,?,'Private role','2026-01-01','2026-01-01')"
      ).run(b, b)
      tx.prepare(
        "INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,created_at) VALUES(?,?,'Other Company Person','other@example.org','2026-01-01')"
      ).run(b, b)
      tx.prepare(
        "INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,'new','2026-01-01','2026-01-01')"
      ).run(b, b, b, b)
      tx.prepare(
        "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'member')"
      ).run(`${a}-second`, a, memberId)
      tx.prepare(
        "INSERT INTO recruitment_access(member_id,workspace_id,permission) VALUES(?,?,'recruiter')"
      ).run(`${a}-second`, a)
    })
    await open(member, recruitmentRoute(a))
    await expect(
      member.locator('#workspace-sidebar [data-nav-key=members]')
    ).toHaveCount(0)
    // Left out of the menu, still theirs to open: the server decides.
    await open(member, `/workspaces/${a}/members`)
    await expect(member.locator('#main-content')).toContainText(`${a}@example.com`)
    // Never theirs, whatever the menu shows.
    await member.goto(`/workspaces/${a}/audit`)
    await expect(member.locator('#main-content')).not.toContainText('recruitment.')
    // Another company stays closed to this company's owner.
    await page.goto(`${recruitmentRoute(b)}?tab=candidates`)
    await expect(page.getByText('Other Company Person')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Add candidate' })).toHaveCount(0)
  } finally {
    await context.close()
    await removeSyntheticCompanies(db, [a, b])
  }
})
