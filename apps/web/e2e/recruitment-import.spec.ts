/* oxlint-disable effect/noNodeBuiltinImport -- the spec builds a real .xlsx (zip) file and reads the downloaded report. */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { crc32, deflateRawSync } from 'node:zlib'
import { expect, test, type Page, type Request } from '@playwright/test'
import {
  horizontalOverflow,
  openLocalD1,
  recruitmentRoute,
  registerOwner,
  removeSyntheticCompanies,
  seedInTransaction,
  waitForHydration
} from './recruitment-fixture'

// Reproduce: pnpm -C apps/web exec playwright test e2e/recruitment-import.spec.ts --project=chromium --no-deps --workers=1

/** A zip archive like the ones Excel writes, with deflated parts. */
function zip(parts: Record<string, string>): Buffer {
  const files: Array<Buffer> = []
  const index: Array<Buffer> = []
  let offset = 0
  for (const [path, text] of Object.entries(parts)) {
    const name = Buffer.from(path)
    const content = Buffer.from(text)
    const packed = deflateRawSync(content)
    const fields = Buffer.alloc(26)
    fields.writeUInt16LE(20, 0)
    fields.writeUInt16LE(8, 4)
    fields.writeUInt32LE(crc32(content), 10)
    fields.writeUInt32LE(packed.length, 14)
    fields.writeUInt32LE(content.length, 18)
    fields.writeUInt16LE(name.length, 22)
    files.push(Buffer.from('PK\u0003\u0004'), fields, name, packed)
    const tail = Buffer.alloc(14)
    tail.writeUInt32LE(offset, 10)
    index.push(Buffer.from('PK\u0001\u0002\u0014\u0000'), fields, tail, name)
    offset += 30 + name.length + packed.length
  }
  const directory = Buffer.concat(index)
  const end = Buffer.alloc(22)
  end.write('PK\u0005\u0006')
  end.writeUInt16LE(Object.keys(parts).length, 8)
  end.writeUInt16LE(Object.keys(parts).length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...files, directory, end])
}

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const LINKS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006/relationships'

/** A workbook whose first sheet is hidden, so the second one must be read. */
function workbook(rows: string): Buffer {
  function sheet(content: string) {
    return `<worksheet xmlns="${MAIN}"><sheetData>${content}</sheetData></worksheet>`
  }
  return zip({
    '[Content_Types].xml':
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    '_rels/.rels': `<Relationships xmlns="${PACKAGE}"><Relationship Id="rId1" Type="${LINKS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${MAIN}" xmlns:r="${LINKS}"><sheets><sheet name="Lists" sheetId="1" state="hidden" r:id="rId1"/><sheet name="Applicants" sheetId="2" r:id="rId2"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${PACKAGE}"><Relationship Id="rId1" Type="${LINKS}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${LINKS}/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${LINKS}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    'xl/sharedStrings.xml': `<sst xmlns="${MAIN}"><si><t>Full name</t></si><si><t>Mobile</t></si><si><t>E-mail</t></si><si><r><t>Omar </t></r><r><t>Sheet</t></r></si></sst>`,
    'xl/worksheets/sheet1.xml': sheet(
      '<row r="1"><c r="A1" t="inlineStr"><is><t>Hidden list</t></is></c></row>'
    ),
    'xl/worksheets/sheet2.xml': sheet(rows)
  })
}

const XLSX_ROWS = [
  '<row r="1"><c r="B1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c><c r="D1" t="s"><v>2</v></c></row>',
  // A number cell dropped the leading zero.
  '<row r="2"><c r="B2" t="s"><v>3</v></c><c r="C2"><v>1198765432</v></c></row>',
  '<row r="3"/>',
  // A formula is never evaluated: its saved value is used.
  '<row r="4"><c r="B4" t="str"><f>CONCAT("Wrong"," value")</f><v>Rania Formula</v></c><c r="C4"><v>9.66501234567E+11</v></c></row>',
  '<row r="5"><c r="B5" t="inlineStr"><is><t>Yara Inline</t></is></c><c r="D5" t="inlineStr"><is><t>Yara@Example.org</t></is></c></row>'
].join('')

// Semicolons, a byte order mark, Arabic-Indic digits, a quoted semicolon and line
// break, a blank row, repeats, and rows that cannot be imported.
const CSV = `\uFEFF${[
  'الاسم;رقم الموبايل;البريد الإلكتروني',
  '"سارة; محمود";٠١١١٢٣٤٥٦٧٨;',
  '"ليلى\nحسن";055 123 4567;',
  ';;',
  'karim  adel;1012345678;',
  'Hoda Adel;+20 101 234 5678;',
  'Another Name;;KNOWN@example.org',
  'نور حسن;+966 (0)55-123-4567;',
  '"سارة; محمود";0020 111 234 5678;',
  ';01200000000;',
  '"=HYPERLINK(""https://example.org"")";12;',
  'Rounded Phone;9.66501E+11;'
].join('\r\n')}`

async function openImport(page: Page, workspace: string, ar: boolean) {
  await page.goto(`${recruitmentRoute(workspace)}?tab=candidates`)
  await waitForHydration(page)
  await page
    .getByRole('button', {
      name: ar ? 'استيراد من Excel أو CSV' : 'Import from Excel or CSV'
    })
    .click()
  await page.locator('select[name=import-job]').selectOption({ index: 1 })
}

async function chooseFile(page: Page, name: string, buffer: Buffer) {
  await page
    .locator('input[name=import-file]')
    .setInputFiles({ name, mimeType: 'application/octet-stream', buffer })
}

async function expectCounts(
  page: Page,
  counts: Record<'ready' | 'review' | 'problem' | 'added', number>
) {
  for (const [key, count] of Object.entries(counts)) {
    // oxlint-disable-next-line no-await-in-loop -- sequential assertions on one page
    await expect(page.locator(`[data-import-count=${key}] dd`)).toHaveText(
      String(count)
    )
  }
}

/** Sends a captured import request again, optionally changed; returns the answer. */
async function replay(page: Page, original: Request, change = (body: string) => body) {
  const response = await page.request.post(original.url(), {
    headers: {
      'x-tsr-serverFn': 'true',
      'content-type': 'application/json',
      origin: new URL(page.url()).origin
    },
    data: change(original.postData() ?? '')
  })
  return response.text()
}

function isImport(request: Request) {
  return (
    request.url().includes('/_serverFn/') &&
    (request.postData() ?? '').includes('"commit"')
  )
}

test('spreadsheet candidates are checked, reviewed and imported once', async ({
  browser,
  baseURL
}, testInfo) => {
  test.setTimeout(240_000)
  assert(baseURL && new URL(baseURL).hostname === 'localhost')
  const db = openLocalD1()
  const ownerContext = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 }
  })
  const recruiterContext = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 800 }
  })
  const page = await ownerContext.newPage()
  const phone = await recruiterContext.newPage()
  const a = `hf-${crypto.randomUUID()}`
  const b = `hf-${crypto.randomUUID()}`
  async function applied() {
    const rows = await stored()
    return rows.applications
  }
  async function stored() {
    const people = await db
      .prepare(
        'SELECT full_name,phone,email FROM recruitment_candidates WHERE workspace_id=? ORDER BY full_name'
      )
      .all(a)
    const applications = await db
      .prepare(`SELECT c.full_name,a.stage,
        (SELECT COUNT(*) FROM recruitment_stage_history h WHERE h.application_id=a.id
          AND h.to_stage='new' AND h.from_stage IS NULL AND h.actor_user_id<>'') AS history
        FROM recruitment_applications a JOIN recruitment_candidates c ON c.id=a.candidate_id
        WHERE a.workspace_id=? ORDER BY c.full_name`)
      .all(a)
    return { people, applications }
  }
  // oxlint-disable-next-line effect/noTryCatch -- Always remove only this run's synthetic accounts and companies.
  try {
    await registerOwner(db, page, a, testInfo, baseURL)
    const recruiter = await registerOwner(db, phone, b, testInfo, baseURL)
    await db
      .prepare("UPDATE user SET locale='en' WHERE email=?")
      .run(`${a}@example.com`)
    await db
      .prepare("UPDATE user SET locale='ar' WHERE email=?")
      .run(`${b}@example.com`)
    await ownerContext.clearCookies({ name: 'starter_locale' })
    await recruiterContext.clearCookies({ name: 'starter_locale' })
    await seedInTransaction(db, (tx) => {
      tx.prepare(
        "INSERT INTO workspace_members(id,workspaceId,userId,role) VALUES(?,?,?,'member')"
      ).run(`${a}-member`, a, recruiter)
      tx.prepare("INSERT INTO recruitment_access VALUES(?,?,'recruiter',NULL)").run(
        `${a}-member`,
        a
      )
      tx.prepare(
        "INSERT INTO recruitment_jobs(id,workspace_id,title,status,created_at,updated_at) VALUES(?,?,'Sales agent','published','2026-01-01','2026-01-01')"
      ).run(a, a)
      // Stored before numbers were normalised: a local Egyptian spelling.
      for (const [id, name, email, number] of [
        [`${a}-karim`, 'Karim Adel', '', '01012345678'],
        [`${a}-known`, 'Known Person', 'known@example.org', '']
      ] as const) {
        tx.prepare(
          "INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,phone,created_at) VALUES(?,?,?,?,?,'2026-01-01')"
        ).run(id, a, name, email, number)
      }
    })

    // A recruiter on a narrow Arabic phone previews the CSV; columns are guessed.
    await openImport(phone, a, true)
    await chooseFile(phone, 'candidates.csv', Buffer.from(CSV))
    await expect(phone.locator('select[name=import-column-fullName]')).toHaveValue('0')
    await expect(phone.locator('select[name=import-column-phone]')).toHaveValue('1')
    await expect(phone.locator('select[name=import-column-email]')).toHaveValue('2')
    await phone.getByRole('button', { name: 'فحص الصفوف' }).click()
    await expectCounts(phone, { ready: 4, review: 2, problem: 4, added: 0 })
    expect(await applied()).toHaveLength(0)
    expect(await horizontalOverflow(phone)).toBeLessThanOrEqual(0)
    await phone.screenshot({
      path: testInfo.outputPath('import-review-ar-320.png'),
      fullPage: true
    })

    // The report gives each row's number and reason, and defuses formulas.
    const downloading = phone.waitForEvent('download')
    await phone.getByRole('button', { name: 'تنزيل تقرير الأخطاء CSV' }).click()
    const download = await downloading
    const report = await readFile(await download.path(), 'utf8')
    expect(report.startsWith('\uFEFF"صف","الاسم","السبب"\r\n')).toBe(true)
    expect(report).toContain('"9","سارة; محمود","مكرر للصف 2 في الملف"')
    expect(report).toContain('"10","","الاسم ناقص"')
    expect(report).toContain(
      `"11","'=HYPERLINK(""https://example.org"")","رقم الهاتف غير صحيح"`
    )
    expect(report).toContain('"12","Rounded Phone","اختصر Excel رقم الهاتف')
    expect(report).toContain('"6","Hoda Adel","تشابه لم تتخذ فيه قرارًا"')

    // A shared phone is the user's decision, from the keyboard.
    const shared = phone.getByRole('combobox', { name: 'القرار للصف 6', exact: true })
    await expect(shared.locator('option')).toContainText([
      'اختر قرارًا',
      'شخص مختلف',
      'نفس الشخص: Karim Adel',
      'مكرر للصف 5',
      'لا تضفه'
    ])
    await shared.focus()
    await phone.keyboard.press('ArrowDown')
    await expect(shared).toHaveValue('new')
    await phone
      .getByRole('combobox', { name: 'القرار للصف 8', exact: true })
      .selectOption('new')
    await expect(
      phone.getByRole('combobox', { name: 'القرار للصف 7', exact: true })
    ).toHaveValue('')
    await expectCounts(phone, { ready: 6, review: 0, problem: 4, added: 0 })

    // The server saves the rows but the answer is lost; continuing adds nothing twice.
    let lost: Request | undefined
    await phone.route('**/_serverFn/**', async (route) => {
      if (lost || !isImport(route.request())) {
        await route.fallback()
        return
      }
      lost = route.request()
      await route.fetch()
      await route.abort()
    })
    const add = phone.getByRole('button', { name: /^إضافة المرشحين/ })
    await add.click()
    await expect(phone.getByRole('alert')).toContainText('توقفت الإضافة')
    const afterFirst = await stored()
    await add.click()
    await expect(phone.getByText('انتهى الاستيراد.')).toBeVisible()
    await phone.unroute('**/_serverFn/**')
    await expectCounts(phone, { ready: 0, review: 0, problem: 10, added: 0 })
    expect(await stored()).toEqual(afterFirst)
    expect(afterFirst.applications).toEqual(
      [
        'Hoda Adel',
        'Karim Adel',
        'Known Person',
        'سارة; محمود',
        'ليلى حسن',
        'نور حسن'
      ].map((full_name) => ({ full_name, stage: 'new', history: 1 }))
    )
    expect(afterFirst.people.map((person) => [person.full_name, person.phone])).toEqual(
      [
        ['Hoda Adel', '+201012345678'],
        ['Karim Adel', '01012345678'],
        ['Known Person', ''],
        ['سارة; محمود', '+201112345678'],
        ['ليلى حسن', '+966551234567'],
        ['نور حسن', '+966551234567']
      ]
    )

    // Importing the same file again finds everyone already in the job.
    await chooseFile(phone, 'candidates.csv', Buffer.from(CSV))
    await phone.getByRole('button', { name: 'فحص الصفوف' }).click()
    await expectCounts(phone, { ready: 0, review: 0, problem: 10, added: 0 })
    await expect(phone.locator('[data-import-row="6"]')).toContainText(
      'متقدم للوظيفة بالفعل'
    )
    await expect(add).toHaveCount(0)
    expect(await stored()).toEqual(afterFirst)

    // The owner imports a real workbook in English.
    await openImport(page, a, false)
    const book = workbook(XLSX_ROWS)
    await chooseFile(page, 'applicants.xlsx', book)
    await expect(page.getByText('Sheet: Applicants')).toBeVisible()
    await page.getByRole('button', { name: 'Check rows' }).click()
    await expectCounts(page, { ready: 3, review: 0, problem: 0, added: 0 })
    const importing = page.waitForRequest(
      (request) => isImport(request) && (request.postData() ?? '').includes('Omar')
    )
    await page.getByRole('button', { name: 'Add candidates (3)' }).click()
    const imported = await importing
    await expectCounts(page, { ready: 0, review: 0, problem: 0, added: 3 })
    await expect(
      page.locator('#ats-list').getByText('Omar Sheet', { exact: true })
    ).toBeVisible()
    await page.screenshot({
      path: testInfo.outputPath('import-done-en.png'),
      fullPage: true
    })
    const afterBook = await stored()
    expect(afterBook.applications).toHaveLength(9)
    expect(afterBook.people).toEqual(
      expect.arrayContaining([
        { full_name: 'Omar Sheet', phone: '+201198765432', email: '' },
        { full_name: 'Rania Formula', phone: '+966501234567', email: '' },
        { full_name: 'Yara Inline', phone: '', email: 'yara@example.org' }
      ])
    )
    await chooseFile(page, 'applicants.xlsx', book)
    await page.getByRole('button', { name: 'Check rows' }).click()
    await expectCounts(page, { ready: 0, review: 0, problem: 3, added: 0 })

    // Old and hostile files stop with a clear reason.
    await chooseFile(page, 'old.xls', Buffer.from('d0cf11e0a1b11ae1', 'hex'))
    await expect(page.getByRole('alert')).toContainText('old .xls file')
    await chooseFile(page, 'bomb.xlsx', workbook(' '.repeat(40 * 1024 * 1024)))
    await expect(page.getByRole('alert')).toContainText('too big')
    await chooseFile(page, 'open-quote.csv', Buffer.from('Name,Phone\n"Omar,010\n'))
    await expect(page.getByRole('alert')).toContainText('could not be read')
    await chooseFile(
      page,
      'long.csv',
      Buffer.from(`Name,Phone\n${'Omar,01012345678\n'.repeat(2001)}`)
    )
    await expect(page.getByRole('alert')).toContainText('too many rows')

    // Adding someone by hand finds them however their phone was stored.
    await page.getByRole('button', { name: 'Add candidate', exact: true }).click()
    await page.locator('input[name=candidate-name]').fill('Karim Adel')
    await page.locator('select[name=candidate-job]').selectOption(a)
    await page.locator('input[name=candidate-phone]').fill('+20 101 234 5678')
    await page.locator('dialog button[type=submit]').click()
    await expect(page.locator('dialog[open]')).toHaveCount(0)
    expect(await stored()).toEqual(afterBook)

    // The server applies the rules itself, whatever the browser sends.
    const replayed = await replay(page, imported)
    expect(replayed.match(/"s":"applied"/g)).toHaveLength(3)
    expect(await stored()).toEqual(afterBook)
    const invalid = await replay(page, imported, (body) =>
      body.replace('+201198765432', '12').replace('yara@example.org', 'not-an-email')
    )
    expect(invalid.match(/"s":"invalid"/g)).toHaveLength(2)
    expect(await stored()).toEqual(afterBook)
    const oversized = await replay(page, imported, (body) => {
      const item = /\{"t":10,"i":3,.*?"o":0\},/.exec(body)?.[0] ?? ''
      assert(item.includes('Omar Sheet'))
      return body.replace(item, item.repeat(101))
    })
    expect(oversized).toContain('too many rows in one request')
    expect(await stored()).toEqual(afterBook)
    // Another company's own administrator cannot import into this job.
    const foreign = await replay(phone, imported, (body) => {
      const moved = body.replace(`"${a}"`, `"${b}"`)
      assert(moved !== body && moved.includes(`"${a}"`))
      return moved
    })
    expect(foreign).toContain('the selected job is unavailable')
    expect(
      await db
        .prepare('SELECT id FROM recruitment_candidates WHERE workspace_id=?')
        .all(b)
    ).toHaveLength(0)

    // An interviewer has no import, on screen or on the server.
    await db
      .prepare(
        "UPDATE recruitment_access SET permission='interviewer',job_id=? WHERE member_id=?"
      )
      .run(a, `${a}-member`)
    await phone.goto(`${recruitmentRoute(a)}?tab=candidates`)
    await waitForHydration(phone)
    await expect(
      phone.getByRole('button', { name: 'استيراد من Excel أو CSV' })
    ).toHaveCount(0)
    const denied = await replay(phone, imported, (body) =>
      body
        .replaceAll('Omar Sheet', 'Denied Person')
        .replace('+201198765432', '+201198765433')
    )
    expect(denied).toContain('Recruitment access required')
    expect(await stored()).toEqual(afterBook)
  } finally {
    await ownerContext.close()
    await recruiterContext.close()
    await removeSyntheticCompanies(db, [a, b])
  }
})
