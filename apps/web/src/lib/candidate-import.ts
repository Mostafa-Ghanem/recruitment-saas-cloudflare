import { INVISIBLE, normalizePhone } from './recruitment-phone'

/**
 * The rules of a candidate import, shared by the browser preview and the
 * server, which applies them again to every row it is sent.
 */

/** Rows one request may carry. The browser sends a file as several requests. */
export const IMPORT_BATCH = 100

export type RowProblem =
  | 'name'
  | 'name-long'
  | 'contact'
  | 'email'
  | 'phone'
  | 'phone-rounded'
  /** Only the server decides this: the plan has no room for another candidate. */
  | 'limit'

export type RowFields = { fullName: string; email: string; phone: string }

export type Person = RowFields & { id: string }

function tidy(value: string): string {
  return value.normalize('NFC').replaceAll(INVISIBLE, '').replaceAll(/\s+/g, ' ').trim()
}

/** Cleans one row, or names the first thing wrong with it. */
export function readRow(
  input: RowFields
): { ok: true; fields: RowFields } | { ok: false; problem: RowProblem } {
  const fullName = tidy(input.fullName)
  const email = tidy(input.email).toLowerCase()
  const phoneText = tidy(input.phone)
  if (fullName.length < 2) {
    return { ok: false, problem: 'name' }
  }
  if (fullName.length > 150) {
    return { ok: false, problem: 'name-long' }
  }
  if (!email && !phoneText) {
    return { ok: false, problem: 'contact' }
  }
  if (email && (email.length > 250 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return { ok: false, problem: 'email' }
  }
  if (/^\d(?:[.,]\d+)?e\+?\d+$/i.test(phoneText)) {
    return { ok: false, problem: 'phone-rounded' }
  }
  const phone = phoneText ? normalizePhone(phoneText) : ''
  if (phone === null) {
    return { ok: false, problem: 'phone' }
  }
  return { ok: true, fields: { fullName, email, phone } }
}

type PersonMatch<P> = { match: P | undefined; possible: Array<P> }

function sameName(a: string, b: string): boolean {
  return tidy(a).toLowerCase() === tidy(b).toLowerCase()
}

/**
 * The same email is the same person, and so is the same phone with the same
 * name. A phone alone is only a possible match: families share one.
 */
export function findPerson<P extends Person>(
  fields: RowFields,
  people: ReadonlyArray<P>
): PersonMatch<P> {
  const byEmail = fields.email
    ? people.find((person) => person.email.toLowerCase() === fields.email)
    : undefined
  if (byEmail) {
    return { match: byEmail, possible: [] }
  }
  const possible = fields.phone
    ? people.filter((person) => normalizePhone(person.phone) === fields.phone)
    : []
  const match = possible.find((person) => sameName(person.fullName, fields.fullName))
  return match ? { match, possible: [] } : { match: undefined, possible }
}

export function namesDiffer(a: string, b: string): boolean {
  return !sameName(a, b)
}

const FIELDS = ['fullName', 'email', 'phone'] as const
export type ImportField = (typeof FIELDS)[number]
export type ColumnMap = Record<ImportField, number | null>

const TITLES: Record<ImportField, ReadonlySet<string>> = {
  fullName: new Set([
    'name',
    'full name',
    'fullname',
    'candidate',
    'candidate name',
    'applicant name',
    'الاسم',
    'اسم',
    'الاسم الكامل',
    'الاسم بالكامل',
    'الاسم الثلاثي',
    'الاسم الرباعي',
    'اسم المرشح',
    'اسم المتقدم'
  ]),
  email: new Set([
    'email',
    'e mail',
    'mail',
    'email address',
    'e mail address',
    'البريد',
    'البريد الالكتروني',
    'بريد الكتروني',
    'الايميل',
    'ايميل'
  ]),
  phone: new Set([
    'phone',
    'phone number',
    'phone no',
    'mobile',
    'mobile number',
    'mobile no',
    'tel',
    'telephone',
    'whatsapp',
    'whatsapp number',
    'الهاتف',
    'هاتف',
    'رقم الهاتف',
    'الموبايل',
    'موبايل',
    'رقم الموبايل',
    'الجوال',
    'جوال',
    'رقم الجوال',
    'التليفون',
    'تليفون',
    'رقم التليفون',
    'واتساب',
    'رقم الواتساب'
  ])
}

function titleKey(value: string): string {
  return tidy(value)
    .toLowerCase()
    .replaceAll(/[\u0640\u064B-\u0652]/g, '')
    .replaceAll(/[أإآ]/g, 'ا')
    .replaceAll(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** Guesses the columns from the file's first row; the user can change them. */
export function guessColumns(titles: ReadonlyArray<string>): ColumnMap {
  const keys = titles.map(titleKey)
  function column(field: ImportField): number | null {
    const index = keys.findIndex((key) => TITLES[field].has(key))
    return index === -1 ? null : index
  }
  return {
    fullName: column('fullName'),
    email: column('email'),
    phone: column('phone')
  }
}

/**
 * A CSV any spreadsheet opens as text: quoted, with a byte order mark so
 * Arabic survives, and with formulas defused because the cells come from a
 * file someone else may have written.
 */
export function reportCsv(rows: ReadonlyArray<ReadonlyArray<string>>): string {
  const lines = rows.map((cells) =>
    cells
      .map((cell) => {
        const text = /^[\s\p{Cf}]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20|%]/u.test(cell)
          ? `'${cell}`
          : cell
        return `"${text.replaceAll('"', '""')}"`
      })
      .join(',')
  )
  return `\uFEFF${lines.join('\r\n')}\r\n`
}
