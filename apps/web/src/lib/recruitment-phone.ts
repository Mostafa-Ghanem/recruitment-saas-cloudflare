/** Invisible direction marks that Arabic spreadsheets often carry inside a cell. */
export const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g

const ARABIC_ZEROS = [0x06_60, 0x06_f0] as const

function latinDigits(value: string): string {
  return value.replaceAll(/[\u0660-\u0669\u06F0-\u06F9]/g, (digit) => {
    const code = digit.charCodeAt(0)
    const zero = code >= ARABIC_ZEROS[1] ? ARABIC_ZEROS[1] : ARABIC_ZEROS[0]
    return String(code - zero)
  })
}

/**
 * One spelling per phone number, or null when it cannot be a phone number.
 *
 * Egyptian and Saudi mobiles written locally, without their leading zero (a
 * spreadsheet number cell drops it) or with a country code all become
 * `+20…` / `+966…`. A local landline does not say which country it is in, so
 * it is kept as written rather than guessed.
 */
export function normalizePhone(value: string): string | null {
  const text = latinDigits(value)
    .replaceAll(INVISIBLE, '')
    .trim()
    // A number cell exported as text: "1012345678.0".
    .replace(/^(\d+)\.0+$/, '$1')
    .replaceAll(/[\s().\-\u2010-\u2015\u2212]/g, '')
    // Right-to-left typing can leave the plus sign at the end.
    .replace(/^(\d+)\+$/, '+$1')
    .replace(/^00/, '+')
  const egypt = /^(?:\+?20)?0?(1[0125]\d{8})$/.exec(text)
  if (egypt) {
    return `+20${egypt[1]}`
  }
  const saudi = /^(?:\+?966)?0?(5\d{8})$/.exec(text)
  if (saudi) {
    return `+966${saudi[1]}`
  }
  // A mobile prefix with a missing or extra digit.
  if (/^(?:\+201|\+2001|\+9665|\+96605|010|05)/.test(text)) {
    return null
  }
  const phone = text.replace(/^\+(20|966)0/, '+$1')
  return /^(?:\+[1-9]\d{6,14}|\d{7,15})$/.test(phone) ? phone : null
}

/**
 * Every spelling under which this number may already be stored. Existing
 * candidates keep the phone as it was typed, without spaces or punctuation.
 */
export function phoneSpellings(phone: string): Array<string> {
  const normalized = normalizePhone(phone)
  if (normalized === null) {
    return phone ? [phone] : []
  }
  if (!normalized.startsWith('+')) {
    return [normalized]
  }
  const digits = normalized.slice(1)
  const spellings = [normalized, digits, `00${digits}`]
  const local = /^(20|966)(\d+)$/.exec(digits)
  if (local) {
    const [, country, number] = local
    spellings.push(
      `0${number}`,
      `${number}`,
      `+${country}0${number}`,
      `${country}0${number}`,
      `00${country}0${number}`
    )
  }
  return spellings
}
