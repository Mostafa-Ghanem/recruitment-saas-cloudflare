import { type OfferTerms } from '@/lib/server/offer-terms'
import { amountKeys } from '@/lib/server/offers'
import { formatMoney } from './offer-money'
import { type OfferWords } from './offer-words'

// A start date is a calendar day; format it without shifting the zone.
function day(value: string, ar: boolean) {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString(
    ar ? 'ar-u-ca-gregory' : 'en',
    { dateStyle: 'medium', timeZone: 'UTC' }
  )
}

/** One version's pay and terms, as the candidate and the company both read them. */
export function OfferDetails({
  offer,
  ar,
  t
}: {
  offer: Pick<OfferTerms, 'currency' | 'terms' | (typeof amountKeys)[number]> & {
    startOn: string | null
  }
  ar: boolean
  t: OfferWords
}) {
  const total = amountKeys.reduce((sum, key) => sum + offer[key], 0)
  // An allowance the offer does not include is left out, not shown as zero.
  const paid = amountKeys.filter((key) => key === 'basic' || offer[key] > 0)
  return (
    <div className="grid min-w-0 gap-2">
      <dl className="grid min-w-0 gap-1">
        {paid.map((key) => (
          <div key={key} className="flex flex-wrap justify-between gap-x-3">
            <dt className="text-muted-foreground">{t.amounts[key]}</dt>
            <dd className="tabular-nums">
              {formatMoney(offer[key], offer.currency, ar)}
            </dd>
          </div>
        ))}
        <div className="flex flex-wrap justify-between gap-x-3 border-t border-border pt-1 font-semibold">
          <dt>{t.total}</dt>
          <dd className="tabular-nums">{formatMoney(total, offer.currency, ar)}</dd>
        </div>
        {offer.startOn && (
          <div className="flex flex-wrap justify-between gap-x-3">
            <dt className="text-muted-foreground">{t.startOn}</dt>
            <dd>{day(offer.startOn, ar)}</dd>
          </div>
        )}
      </dl>
      {offer.terms && (
        <p dir="auto" className="whitespace-pre-wrap wrap-anywhere">
          {offer.terms}
        </p>
      )}
    </div>
  )
}
