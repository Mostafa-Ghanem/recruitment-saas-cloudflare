import { type Currency } from '@/lib/server/offers'

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩'

/**
 * An amount as typed, in whole piastres or halalas, or null when it is not an
 * exact amount. The text is read digit by digit, never as a fraction, so what
 * was typed is what is stored. Arabic digits and the Arabic decimal mark work.
 */
export function toMinor(text: string): number | null {
  const plain = text
    .trim()
    .replaceAll(/[٠-٩]/g, (digit) => String(ARABIC_DIGITS.indexOf(digit)))
    .replace('٫', '.')
  if (!plain) {
    return 0
  }
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(plain)
  return match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : null
}

/** The amount as an editable value; zero is left empty. */
export function fromMinor(minor: number): string {
  if (!minor) {
    return ''
  }
  const rest = minor % 100
  const whole = String((minor - rest) / 100)
  return rest ? `${whole}.${String(rest).padStart(2, '0')}` : whole
}

export function formatMoney(minor: number, currency: Currency, ar: boolean): string {
  return (minor / 100).toLocaleString(ar ? 'ar-EG' : 'en', {
    style: 'currency',
    currency,
    currencyDisplay: ar ? 'name' : 'code',
    minimumFractionDigits: 2
  })
}
