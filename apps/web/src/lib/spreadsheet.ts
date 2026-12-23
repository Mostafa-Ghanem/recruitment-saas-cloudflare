/* oxlint-disable effect/noThrowStatement, effect/noNewError -- the archive reader stops through nested async steps by throwing; readSpreadsheet turns every failure into one typed reason. */
/**
 * Reads the first visible sheet of an .xlsx file, or a CSV file, as text
 * cells, in the browser.
 *
 * An .xlsx file is a zip of XML, and the browser can inflate and parse both,
 * so no library is needed. Formulas are never evaluated: a formula cell gives
 * the value the spreadsheet saved with it. File size, unpacked size, rows and
 * columns are all bounded so a hostile file cannot hang the tab.
 */
const MEGABYTE = 1024 * 1024
export const SHEET_LIMITS = { megabytes: 5, rows: 2000 } as const
const MAX_UNPACKED = 25 * MEGABYTE
const MAX_COLUMNS = 100
const MAX_CELL = 1000
const MAX_ENTRIES = 5000

type SheetProblem = 'old-xls' | 'too-big' | 'too-many-rows' | 'unreadable' | 'empty'
/** `row` is the number the spreadsheet itself shows beside the row. */
export type SheetRow = { row: number; cells: Array<string> }
type SheetResult =
  | { ok: true; rows: Array<SheetRow>; sheet: string }
  | { ok: false; reason: SheetProblem }

export async function readSpreadsheet(file: File): Promise<SheetResult> {
  if (file.size > SHEET_LIMITS.megabytes * MEGABYTE) {
    return { ok: false, reason: 'too-big' }
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  // Excel's old binary format; password-protected .xlsx files use it too.
  const binary = bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11
  if (binary || /\.xls$/i.test(file.name)) {
    return { ok: false, reason: 'old-xls' }
  }
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b
  if (!zip) {
    return bounded(parseCsv(decodeText(bytes)), '')
  }
  // oxlint-disable-next-line effect/noTryCatch -- damaged archives fail inside browser decoders; the user gets one clear reason
  try {
    return await readWorkbook(bytes)
  } catch (error) {
    return { ok: false, reason: error === TOO_BIG ? 'too-big' : 'unreadable' }
  }
}

function bounded(rows: Array<SheetRow> | null, sheet: string): SheetResult {
  if (!rows) {
    return { ok: false, reason: 'unreadable' }
  }
  if (rows.length === 0) {
    return { ok: false, reason: 'empty' }
  }
  // One more than the limit, for the row of column titles.
  return rows.length > SHEET_LIMITS.rows + 1
    ? { ok: false, reason: 'too-many-rows' }
    : { ok: true, rows, sheet }
}

/** Adds a row unless it is blank. False once the file is over the row limit. */
function addRow(rows: Array<SheetRow>, row: number, cells: Array<string>): boolean {
  if (cells.some((cell) => cell.trim() !== '')) {
    rows.push({
      row,
      cells: Array.from(cells, (cell: string | undefined) => cell ?? '')
    })
  }
  return rows.length <= SHEET_LIMITS.rows + 1
}

// CSV

/** UTF-8, UTF-16 with a mark, or the Windows Arabic encoding Excel saves. */
function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes)
  }
  // oxlint-disable-next-line effect/noTryCatch -- a fatal decoder reports "not UTF-8" only by throwing
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1256').decode(bytes)
  }
}

function separatorOf(text: string): string {
  const counts = new Map([
    [',', 0],
    [';', 0],
    ['\t', 0]
  ])
  let quoted = false
  for (const char of text.trimStart().slice(0, 20_000)) {
    if (char === '"') {
      quoted = !quoted
    } else if (!quoted && (char === '\n' || char === '\r')) {
      break
    } else if (!quoted) {
      const count = counts.get(char)
      if (count !== undefined) {
        counts.set(char, count + 1)
      }
    }
  }
  const [best] = [...counts].toSorted((a, b) => b[1] - a[1])
  return best?.[0] ?? ','
}

/** Null when a quote is never closed, which would swallow the rows after it. */
function parseCsv(text: string): Array<SheetRow> | null {
  if (text.includes('\0')) {
    return null
  }
  const separator = separatorOf(text)
  const rows: Array<SheetRow> = []
  let cells: Array<string> = []
  let cell = ''
  let row = 1
  let quoted = false
  function endCell() {
    if (cells.length < MAX_COLUMNS) {
      cells.push(cell.slice(0, MAX_CELL))
    }
    cell = ''
  }
  for (let index = 0; index < text.length; index += 1) {
    const char = text.charAt(index)
    if (quoted) {
      if (char !== '"') {
        cell += char
      } else if (text.charAt(index + 1) === '"') {
        cell += '"'
        index += 1
      } else {
        quoted = false
      }
    } else if (char === '"' && cell.trim() === '') {
      cell = ''
      quoted = true
    } else if (char === separator) {
      endCell()
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text.charAt(index + 1) === '\n') {
        index += 1
      }
      endCell()
      if (!addRow(rows, row, cells)) {
        return rows
      }
      cells = []
      row += 1
    } else {
      cell += char
    }
  }
  if (quoted) {
    return null
  }
  endCell()
  addRow(rows, row, cells)
  return rows
}

// XLSX

const TOO_BIG = new Error('Unpacked file is too big')
const UNREADABLE = new Error('Not a readable workbook')

type Entry = { start: number; size: number; deflated: boolean }

/** The zip's own index, at its end, says where each part is. */
function zipEntries(bytes: Uint8Array): Map<string, Entry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let end = bytes.length - 22
  const lowest = Math.max(0, end - 0xff_ff)
  while (end >= lowest && view.getUint32(end, true) !== 0x06_05_4b_50) {
    end -= 1
  }
  if (end < lowest) {
    throw UNREADABLE
  }
  const count = view.getUint16(end + 10, true)
  if (count > MAX_ENTRIES) {
    throw TOO_BIG
  }
  const entries = new Map<string, Entry>()
  let at = view.getUint32(end + 16, true)
  for (let index = 0; index < count; index += 1) {
    const method = view.getUint16(at + 10, true)
    const nameLength = view.getUint16(at + 28, true)
    const header = view.getUint32(at + 42, true)
    if (view.getUint32(at, true) !== 0x02_01_4b_50 || ![0, 8].includes(method)) {
      throw UNREADABLE
    }
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength))
    entries.set(name.toLowerCase(), {
      start:
        header +
        30 +
        view.getUint16(header + 26, true) +
        view.getUint16(header + 28, true),
      size: view.getUint32(at + 20, true),
      deflated: method === 8
    })
    at +=
      46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
  }
  return entries
}

/** Reads parts as XML against one budget, so a zip bomb stops while inflating. */
function partReader(bytes: Uint8Array) {
  const entries = zipEntries(bytes)
  let budget = MAX_UNPACKED
  async function unpack(entry: Entry): Promise<string> {
    const packed = bytes.slice(entry.start, entry.start + entry.size)
    const source = new Blob([packed]).stream()
    const reader = (
      entry.deflated
        ? source.pipeThrough(new DecompressionStream('deflate-raw'))
        : source
    ).getReader()
    const decoder = new TextDecoder()
    let text = ''
    for (;;) {
      // oxlint-disable-next-line no-await-in-loop -- chunks arrive in order and each one is checked against the budget
      const chunk = await reader.read()
      if (chunk.done) {
        return text + decoder.decode()
      }
      budget -= chunk.value.length
      if (budget < 0) {
        void reader.cancel()
        throw TOO_BIG
      }
      text += decoder.decode(chunk.value, { stream: true })
    }
  }
  return async (path: string): Promise<Document | null> => {
    const entry = entries.get(path.toLowerCase())
    if (!entry) {
      return null
    }
    const text = await unpack(entry)
    // Workbooks never declare a document type; only entity attacks do.
    if (text.includes('<!DOCTYPE')) {
      throw UNREADABLE
    }
    const xml = new DOMParser().parseFromString(text, 'application/xml')
    if (xml.querySelector('parsererror')) {
      throw UNREADABLE
    }
    return xml
  }
}

type PartReader = ReturnType<typeof partReader>

function tags(node: Document | Element, name: string): Array<Element> {
  return [...node.getElementsByTagNameNS('*', name)]
}

function childTags(node: Element, name: string): Array<Element> {
  return [...node.children].filter((child) => child.localName === name)
}

/** A part's links to other parts, with their paths resolved. */
async function links(read: PartReader, part: string) {
  const slash = part.lastIndexOf('/') + 1
  const folder = part.slice(0, slash)
  const xml = await read(`${folder}_rels/${part.slice(slash)}.rels`)
  return (xml ? tags(xml, 'Relationship') : []).map((link) => ({
    id: link.getAttribute('Id') ?? '',
    type: (link.getAttribute('Type') ?? '').split('/').pop() ?? '',
    path: new URL(
      link.getAttribute('Target') ?? '',
      `https://workbook.invalid/${folder}`
    ).pathname.slice(1)
  }))
}

/** Text runs of a string item, without the phonetic guides some files carry. */
function richText(item: Element): string {
  let text = ''
  for (const run of tags(item, 't')) {
    if (run.parentElement?.localName !== 'rPh') {
      text += run.textContent
    }
  }
  return text.slice(0, MAX_CELL)
}

function cellText(cell: Element, shared: ReadonlyArray<string>): string {
  const type = cell.getAttribute('t') ?? 'n'
  if (type === 'inlineStr') {
    return richText(cell)
  }
  const value = childTags(cell, 'v')[0]?.textContent ?? ''
  if (type === 's') {
    return shared[Number(value)] ?? ''
  }
  if (type === 'e') {
    return ''
  }
  // A long phone number can be saved as 9.66501234567E+11.
  if (type === 'n' && /e/i.test(value) && Number.isSafeInteger(Number(value))) {
    return String(Number(value))
  }
  return value.slice(0, MAX_CELL)
}

/** "AB12" is column 27. */
function columnOf(reference: string): number | null {
  const letters = /^[A-Z]{1,3}/.exec(reference)?.[0]
  if (!letters) {
    return null
  }
  let column = 0
  for (const letter of letters) {
    column = column * 26 + letter.charCodeAt(0) - 64
  }
  return column - 1
}

async function readWorkbook(bytes: Uint8Array): Promise<SheetResult> {
  const read = partReader(bytes)
  const roots = await links(read, '')
  const book = roots.find((link) => link.type === 'officeDocument')
  const workbook = book ? await read(book.path) : null
  if (!book || !workbook) {
    return { ok: false, reason: 'unreadable' }
  }
  const parts = await links(read, book.path)
  const sheet = tags(workbook, 'sheet').find(
    (item) => (item.getAttribute('state') ?? 'visible') === 'visible'
  )
  const sheetId = [...(sheet?.attributes ?? [])].find(
    (attribute) => attribute.localName === 'id' && attribute.prefix !== null
  )?.value
  const sheetPart = parts.find((part) => part.id === sheetId)
  const stringsPart = parts.find((part) => part.type === 'sharedStrings')
  const strings = stringsPart ? await read(stringsPart.path) : null
  const xml = sheetPart ? await read(sheetPart.path) : null
  if (!xml) {
    return { ok: false, reason: 'unreadable' }
  }
  const shared = strings ? tags(strings, 'si').map(richText) : []
  const rows: Array<SheetRow> = []
  let number = 0
  for (const row of tags(xml, 'row')) {
    number = Number(row.getAttribute('r')) || number + 1
    const cells: Array<string> = []
    let column = -1
    for (const cell of childTags(row, 'c')) {
      column = columnOf(cell.getAttribute('r') ?? '') ?? column + 1
      if (column < MAX_COLUMNS) {
        cells[column] = cellText(cell, shared)
      }
    }
    if (!addRow(rows, number, cells)) {
      break
    }
  }
  return bounded(rows, sheet?.getAttribute('name') ?? '')
}
