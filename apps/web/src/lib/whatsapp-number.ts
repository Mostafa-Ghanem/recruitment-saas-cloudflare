// Mobile numbers only: WhatsApp has no use for an Egyptian or Saudi landline.
// The optional 0 covers "+20 010…", a trunk prefix kept after the country code.
const EGYPT = /^200?(1[0125]\d{8})$/
const SAUDI = /^9660?(5\d{8})$/

/**
 * The digits wa.me expects, or null when the country cannot be told safely: a
 * message about a job application must not reach a stranger. Local Egyptian
 * (01…) and Saudi (05…) mobiles resolve by their shape; any other country needs
 * its code written with + or 00.
 */
export function whatsappNumber(raw: string): string | null {
  const compact = raw.replaceAll(/[\s().-]/g, '')
  if (!/^\+?\d+$/.test(compact)) {
    return null
  }
  if (/^01[0125]\d{8}$/.test(compact)) {
    return `20${compact.slice(1)}`
  }
  if (/^05\d{8}$/.test(compact)) {
    return `966${compact.slice(1)}`
  }
  const explicit = compact.startsWith('+') || compact.startsWith('00')
  const digits = compact.replace(/^(?:\+|00)/, '')
  const egypt = EGYPT.exec(digits)?.[1]
  if (egypt) {
    return `20${egypt}`
  }
  const saudi = SAUDI.exec(digits)?.[1]
  if (saudi) {
    return `966${saudi}`
  }
  if (!explicit || digits.startsWith('20') || digits.startsWith('966')) {
    return null
  }
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null
}
