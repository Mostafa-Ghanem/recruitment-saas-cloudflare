import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { type OfferTemplate } from '@/lib/server/offer-templates'
import { type OfferTerms } from '@/lib/server/offer-terms'
import { countries, type Country } from '@/lib/server/market-settings'
import { amountKeys, currencies } from '@/lib/server/offers'
import { marketTerms, marketWords } from './market-words'
import { draftOf } from './offer-form'
import { formatMoney, toMinor } from './offer-money'
import { type OfferWords } from './offer-words'
import { useMarketSettings } from './use-market'

const control =
  'h-11 w-full min-w-0 rounded-md border border-input bg-field px-3 text-base sm:text-sm'

/**
 * Pay, allowances, terms and conditions: the same fields for a stage move, a
 * new version and a template, read by `readOffer`. A template fills them all
 * and stays editable.
 */
export function OfferFields({
  workspaceSlug,
  ar,
  t,
  offer,
  templates,
  forTemplate = false
}: {
  workspaceSlug: string
  ar: boolean
  t: OfferWords
  /** What the fields start from. */
  offer?: OfferTerms | undefined
  templates?: ReadonlyArray<OfferTemplate> | undefined
  /** A template has no start date. */
  forTemplate?: boolean
}) {
  const market = useMarketSettings(workspaceSlug).data
  const [picked, setPicked] = useState<Country>()
  const country = picked ?? market?.home
  // A new offer starts from the country's defaults; one that exists keeps its own.
  function fromMarket(code: Country) {
    const chosen = market?.markets[code]
    return (
      chosen && {
        currency: chosen.currency,
        terms: marketTerms(chosen, ar),
        conditions: chosen.documents.join('\n')
      }
    )
  }
  function startingDraft() {
    const base = draftOf(offer)
    return !offer && country ? Object.assign(base, fromMarket(country)) : base
  }
  const [edited, setEdited] = useState<ReturnType<typeof draftOf>>()
  const draft = edited ?? startingDraft()
  const amounts = amountKeys.map((key) => toMinor(draft[key]))
  const total = amounts.includes(null)
    ? null
    : amounts.reduce<number>((sum, amount) => sum + (amount ?? 0), 0)
  function set(change: Partial<typeof draft>) {
    setEdited({ ...draft, ...change })
  }
  return (
    <>
      {templates && templates.length > 0 && (
        <Label className="grid gap-1.5">
          <span>{t.template}</span>
          <select
            className={control}
            defaultValue=""
            onChange={(event) => {
              const chosen = templates.find((item) => item.id === event.target.value)
              if (chosen) {
                setEdited({ ...draftOf(chosen.offer), startOn: draft.startOn })
              }
            }}
          >
            <option value="">{t.noTemplate}</option>
            {templates.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Label>
      )}
      {!offer && country && (
        <Label className="grid gap-1.5">
          <span>{marketWords[ar ? 'ar' : 'en'].country}</span>
          <select
            name="offer-country"
            className={control}
            value={country}
            onChange={(event) => {
              const chosen = countries.find((item) => item === event.target.value)
              if (chosen) {
                setPicked(chosen)
                set(fromMarket(chosen) ?? {})
              }
            }}
          >
            {countries.map((item) => (
              <option key={item} value={item}>
                {marketWords[ar ? 'ar' : 'en'].countries[item]}
              </option>
            ))}
          </select>
        </Label>
      )}
      <Label className="grid gap-1.5">
        <span>{t.currency}</span>
        <select
          name="offer-currency"
          className={control}
          value={draft.currency}
          onChange={(event) => {
            const currency = currencies.find((item) => item === event.target.value)
            if (currency) {
              set({ currency })
            }
          }}
        >
          {currencies.map((item) => (
            <option key={item} value={item}>
              {t.currencies[item]}
            </option>
          ))}
        </select>
      </Label>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        {amountKeys.map((key, index) => (
          <Label key={key} className="grid min-w-0 gap-1.5">
            <span>{t.amounts[key]}</span>
            <Input
              name={`offer-${key}`}
              inputMode="decimal"
              autoComplete="off"
              dir="ltr"
              maxLength={12}
              required={key === 'basic'}
              aria-invalid={amounts[index] === null}
              data-autofocus={key === 'basic' ? '' : undefined}
              value={draft[key]}
              onChange={(event) => set({ [key]: event.target.value })}
            />
          </Label>
        ))}
      </div>
      <p className="text-sm">
        {t.total}:{' '}
        <strong data-offer-total className="tabular-nums">
          {total === null ? '—' : formatMoney(total, draft.currency, ar)}
        </strong>
      </p>
      {!forTemplate && (
        <Label className="grid gap-1.5">
          <span>{t.startOptional}</span>
          <Input
            name="offer-start"
            type="date"
            max="2100-12-31"
            value={draft.startOn}
            onChange={(event) => set({ startOn: event.target.value })}
          />
        </Label>
      )}
      <Label className="grid gap-1.5">
        <span>{t.termsOptional}</span>
        <Textarea
          name="offer-terms"
          dir="auto"
          maxLength={2000}
          value={draft.terms}
          onChange={(event) => set({ terms: event.target.value })}
        />
      </Label>
      <Label className="grid gap-1.5">
        <span>{t.conditionsField}</span>
        <Textarea
          name="offer-conditions"
          dir="auto"
          maxLength={3000}
          value={draft.conditions}
          onChange={(event) => set({ conditions: event.target.value })}
        />
        <span className="text-xs font-normal text-muted-foreground">
          {t.conditionsHint}
        </span>
      </Label>
    </>
  )
}
