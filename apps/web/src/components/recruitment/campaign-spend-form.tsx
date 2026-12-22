import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  saveSpendServerFn,
  spendCurrencies,
  type SaveSpendInput,
  type SpendEntry
} from '@/lib/server/campaign-spend'
import { isReportPeriod } from '@/lib/report-period'
import { requisitionField } from './requisition-words'
import { type SpendWords } from './spend-words'
import { useMarketSettings } from './use-market'

function text(fields: FormData, key: string) {
  const value = fields.get(key)
  return value instanceof File ? '' : (value ?? '').trim()
}

export function CampaignSpendForm({
  workspaceSlug,
  entry,
  t,
  onClose
}: {
  workspaceSlug: string
  entry: SpendEntry | null
  t: SpendWords
  onClose: (saved: boolean) => void
}) {
  const id = useId()
  const client = useQueryClient()
  const first = useRef<HTMLInputElement>(null)
  useEffect(() => first.current?.focus(), [])
  const [invalid, setInvalid] = useState(false)
  const save = useMutation({
    mutationFn: (data: SaveSpendInput) => saveSpendServerFn({ data }),
    onSuccess: (saved) => {
      if (saved) {
        onClose(true)
      }
    },
    onSettled: () => client.invalidateQueries({ queryKey: ['recruitment-report'] })
  })

  const market = useMarketSettings(workspaceSlug).data
  const homeCurrency = market?.markets[market.home].currency ?? 'EGP'

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const source = text(fields, 'spend-source')
    const amountMinor = Math.round(Number(text(fields, 'spend-amount')) * 100)
    const startsOn = text(fields, 'spend-from')
    const endsOn = text(fields, 'spend-to')
    const currency = spendCurrencies.find(
      (value) => value === text(fields, 'spend-currency')
    )
    if (
      !source ||
      !currency ||
      !(amountMinor > 0) ||
      !isReportPeriod(startsOn, endsOn)
    ) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    save.mutate({
      workspaceSlug,
      entry: entry && { id: entry.id, revision: entry.revision },
      source,
      campaign: text(fields, 'spend-campaign'),
      currency,
      amountMinor,
      startsOn,
      endsOn
    })
  }

  return (
    <form onSubmit={submit} noValidate data-spend-form>
      <fieldset
        disabled={save.isPending}
        className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3"
      >
        <legend className="sr-only">{entry ? t.edit : t.add}</legend>
        <div className="grid min-w-0 content-start gap-1">
          <Label htmlFor={`${id}-source`}>{t.source}</Label>
          <Input
            id={`${id}-source`}
            name="spend-source"
            className="h-11"
            dir="auto"
            maxLength={120}
            ref={first}
            required
            defaultValue={entry?.source}
          />
        </div>
        <div className="grid min-w-0 content-start gap-1">
          <Label htmlFor={`${id}-campaign`}>{t.campaignField}</Label>
          <Input
            id={`${id}-campaign`}
            name="spend-campaign"
            className="h-11"
            dir="auto"
            maxLength={120}
            defaultValue={entry?.campaign}
          />
        </div>
        <div className="grid min-w-0 content-start gap-1">
          <Label htmlFor={`${id}-amount`}>{t.amount}</Label>
          <Input
            id={`${id}-amount`}
            name="spend-amount"
            className="h-11"
            type="number"
            inputMode="decimal"
            min={0.01}
            max={1_000_000_000}
            step={0.01}
            required
            defaultValue={entry ? entry.amountMinor / 100 : undefined}
          />
        </div>
        <div className="grid min-w-0 content-start gap-1">
          <Label htmlFor={`${id}-currency`}>{t.currency}</Label>
          <select
            id={`${id}-currency`}
            key={homeCurrency}
            name="spend-currency"
            className={requisitionField}
            defaultValue={entry?.currency ?? homeCurrency}
          >
            {spendCurrencies.map((currency) => (
              <option key={currency}>{currency}</option>
            ))}
          </select>
        </div>
        <div className="grid min-w-0 content-start gap-1">
          <Label htmlFor={`${id}-from`}>{t.from}</Label>
          <Input
            id={`${id}-from`}
            name="spend-from"
            className="h-11"
            type="date"
            required
            defaultValue={entry?.startsOn}
          />
        </div>
        <div className="grid min-w-0 content-start gap-1">
          <Label htmlFor={`${id}-to`}>{t.to}</Label>
          <Input
            id={`${id}-to`}
            name="spend-to"
            className="h-11"
            type="date"
            required
            defaultValue={entry?.endsOn}
          />
        </div>
        <p className="text-sm text-muted-foreground sm:col-span-2 lg:col-span-3">
          {t.entryHint}
        </p>
        {invalid && (
          <p role="alert" className="sm:col-span-2 lg:col-span-3">
            {t.invalid}
          </p>
        )}
        {!invalid && save.isError && (
          <p role="alert" className="sm:col-span-2 lg:col-span-3">
            {t.failed}
          </p>
        )}
        {!invalid && save.data === false && (
          <p role="alert" className="sm:col-span-2 lg:col-span-3">
            {t.stale}
          </p>
        )}
        <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
          <Button type="submit">{t.save}</Button>
          <Button type="button" variant="outline" onClick={() => onClose(false)}>
            {t.cancel}
          </Button>
        </div>
      </fieldset>
    </form>
  )
}
