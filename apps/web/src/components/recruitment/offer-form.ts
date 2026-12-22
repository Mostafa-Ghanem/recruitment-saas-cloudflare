import { type OfferTerms } from '@/lib/server/offer-terms'
import { currencies } from '@/lib/server/offers'
import { fromMinor, toMinor } from './offer-money'

/** The offer fields as typed. Forms submit them under the same names. */
export type OfferDraft = {
  currency: OfferTerms['currency']
  basic: string
  housing: string
  transport: string
  other: string
  startOn: string
  terms: string
  conditions: string
}

export function draftOf(offer?: OfferTerms): OfferDraft {
  return {
    currency: offer?.currency ?? 'EGP',
    basic: fromMinor(offer?.basic ?? 0),
    housing: fromMinor(offer?.housing ?? 0),
    transport: fromMinor(offer?.transport ?? 0),
    other: fromMinor(offer?.other ?? 0),
    startOn: offer?.startOn ?? '',
    terms: offer?.terms ?? '',
    conditions: offer?.conditions.join('\n') ?? ''
  }
}

export function fieldText(fields: FormData, name: string): string {
  const value = fields.get(name)
  return value instanceof File ? '' : (value ?? '').trim()
}

/** The offer the form describes, or null when an amount is not exact. */
export function readOffer(fields: FormData): OfferTerms | null {
  const currency = currencies.find((item) => item === fields.get('offer-currency'))
  const basic = toMinor(fieldText(fields, 'offer-basic'))
  const housing = toMinor(fieldText(fields, 'offer-housing'))
  const transport = toMinor(fieldText(fields, 'offer-transport'))
  const other = toMinor(fieldText(fields, 'offer-other'))
  if (!currency || !basic || housing === null || transport === null || other === null) {
    return null
  }
  return {
    currency,
    basic,
    housing,
    transport,
    other,
    startOn: fieldText(fields, 'offer-start'),
    terms: fieldText(fields, 'offer-terms'),
    conditions: fieldText(fields, 'offer-conditions')
      .split('\n')
      .flatMap((line) => line.trim() || [])
  }
}
