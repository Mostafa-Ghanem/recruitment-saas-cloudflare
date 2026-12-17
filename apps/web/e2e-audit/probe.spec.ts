import assert from 'node:assert/strict'
import { expect, test } from '@playwright/test'
import { openLocalD1, recruitmentRoute, registerOwner, removeSyntheticCompanies, seedInTransaction } from '../e2e/recruitment-fixture'

test('probe sheet focus', async ({ browser, baseURL }, testInfo) => {
  assert(baseURL)
  const db = openLocalD1()
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  page.setDefaultTimeout(20_000)
  const a = `hf-${crypto.randomUUID()}`
  try {
    await registerOwner(db, page, a, testInfo, baseURL)
    db.prepare("UPDATE user SET locale='en' WHERE email=?").run(`${a}@example.com`)
    await context.clearCookies({ name: 'starter_locale' })
    seedInTransaction(db, () => {
      db.prepare("INSERT INTO recruitment_jobs(id,workspace_id,title,status,created_at,updated_at) VALUES(?,?,?,'published','2026-01-01','2026-01-01')").run(`${a}-j`, a, 'Designer')
      db.prepare("INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,created_at) VALUES(?,?,'Noor X','n@example.org','2026-01-01')").run(`${a}-c`, a)
      db.prepare("INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,'new','2026-01-01','2026-01-01')").run(`${a}-c`, a, `${a}-j`, `${a}-c`)
    })
    await page.goto(`${recruitmentRoute(a)}?tab=candidates`)
    await page.waitForLoadState('networkidle')
    const opener = page.locator(`button[aria-label$="'s profile"]`).first()
    await opener.focus()
    await page.keyboard.press('Enter')
    const sheet = page.getByRole('dialog')
    await expect(sheet).toBeVisible()
    await page.waitForTimeout(1000)
    const dump = await page.evaluate(() => {
      const d = document.querySelector('[role=dialog]')!
      const chain: string[] = []
      for (let n: Element | null = d; n; n = n.parentElement) chain.push(`${n.tagName}${n.id ? '#' + n.id : ''} ${[...n.attributes].filter(a => a.name !== 'class' && a.name !== 'style').map(a => `${a.name}=${a.value.slice(0, 30)}`).join(' ')}`)
      const body = [...document.body.children].map(n => `${n.tagName} ${[...n.attributes].filter(a => a.name !== 'class' && a.name !== 'style').map(a => `${a.name}=${a.value.slice(0, 30)}`).join(' ')}`)
      const guards = [...document.querySelectorAll('[data-base-ui-focus-guard]')].map(g => `${g.getAttribute('data-type')} parent=${g.parentElement?.tagName}.${g.parentElement?.getAttribute('data-slot') ?? g.parentElement?.getAttribute('role')}`)
      return { chain, body, guards, active: document.activeElement?.outerHTML.slice(0, 120) }
    })
    console.log('DUMP', JSON.stringify(dump, null, 1))
    const desc = () => page.evaluate(() => { const el = document.activeElement as HTMLElement; if (!el || el === document.body) return 'BODY'; return `${el.closest('[role=dialog]') ? 'IN' : 'OUT'}:${el.tagName}:${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}${el.hasAttribute('data-base-ui-focus-guard') ? '[guard ' + el.getAttribute('data-type') + ']' : ''}` })
    for (const wait of [0, 20]) {
      await page.locator('[data-slot=sheet-close]').focus()
      const q: string[] = []
      for (let i = 0; i < 8; i++) { await page.keyboard.press('Tab'); if (wait) await page.waitForTimeout(wait); q.push(await desc()) }
      console.log('TABWAIT' + wait, q.join(' | '))
    }
    const frames = await page.evaluate(() => new Promise<number>((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 500) requestAnimationFrame(f); else r(n) }; requestAnimationFrame(f) }))
    console.log('RAF in 500ms', frames)
    await page.locator('[data-slot=sheet-close]').focus()
    const tr: string[] = []
    for (let i = 0; i < 10; i++) { await page.keyboard.press('Tab'); await page.waitForTimeout(150); tr.push(await desc()) }
    console.log('TAB', tr.join(' | '))
    const bt: string[] = []
    for (let i = 0; i < 10; i++) { await page.keyboard.press('Shift+Tab'); await page.waitForTimeout(150); bt.push(await desc()) }
    console.log('SHIFT', bt.join(' | '))
  } finally {
    await context.close()
    removeSyntheticCompanies(db, [a])
    db.close()
  }
})
