/**
 * CSV for spreadsheets. Candidates type their own names, so a cell that a
 * spreadsheet could run as a formula gets a leading apostrophe, which shows it
 * as text. Leading blanks do not hide the sign, and full-width signs count.
 */
// oxlint-disable-next-line eslint/no-control-regex -- control characters in front of a sign are what is being caught
const FORMULA = /^[\s\u0000-\u001F]*[=+\-@＝＋－＠]|^[\t\r\n]/

function cell(value: string): string {
  const safe = FORMULA.test(value) ? `'${value}` : value
  return `"${safe.replaceAll('"', '""')}"`
}

/** The byte order mark makes Excel read Arabic as UTF-8. */
export function csvDocument(rows: ReadonlyArray<ReadonlyArray<string>>): string {
  return `\uFEFF${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`
}
