import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type SyntheticEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  contractTypes,
  countries,
  marketZones,
  saveMarketSettingsServerFn,
  type Country,
  type Market,
  type MarketSettings as Saved
} from '@/lib/server/market-settings'
import { currencies } from '@/lib/server/offers'
import { marketWords } from './market-words'
import { useMarketSettings } from './use-market'

const control =
  'h-11 w-full min-w-0 rounded-md border border-input bg-field px-3 text-base sm:text-sm'

function starting(country: Country, ar: boolean): Market {
  return {
    currency: country === 'EG' ? 'EGP' : 'SAR',
    timeZone: country === 'EG' ? 'Africa/Cairo' : 'Asia/Riyadh',
    contractType: 'indefinite',
    workingDays: [0, 1, 2, 3, 4],
    documents: marketWords[ar ? 'ar' : 'en'].suggested[country]
  }
}

function Choice<T extends string>({
  label,
  name,
  value,
  options,
  text,
  onChange
}: {
  label: string
  name: string
  value: T
  options: ReadonlyArray<T>
  text: (option: T) => string
  onChange: (value: T) => void
}) {
  return (
    <Label className="grid min-w-0 gap-1.5">
      <span>{label}</span>
      <select
        name={name}
        className={control}
        value={value}
        onChange={(event) => {
          const chosen = options.find((option) => option === event.target.value)
          if (chosen) {
            onChange(chosen)
          }
        }}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {text(option)}
          </option>
        ))}
      </select>
    </Label>
  )
}

function MarketForm({
  workspaceSlug,
  saved,
  ar,
  onSaved
}: {
  workspaceSlug: string
  saved: Saved | null
  ar: boolean
  onSaved: (ok: boolean) => void
}) {
  const t = marketWords[ar ? 'ar' : 'en']
  const client = useQueryClient()
  const [home, setHome] = useState<Country>(saved?.home ?? 'EG')
  const [markets, setMarkets] = useState(
    saved?.markets ?? { EG: starting('EG', ar), SA: starting('SA', ar) }
  )
  // The text as typed; lines are split only when saving.
  const [documents, setDocuments] = useState({
    EG: markets.EG.documents.join('\n'),
    SA: markets.SA.documents.join('\n')
  })
  const save = useMutation({
    mutationFn: () =>
      saveMarketSettingsServerFn({
        data: {
          workspaceSlug,
          home,
          revision: saved?.revision ?? 0,
          markets: {
            EG: { ...markets.EG, documents: documents.EG.split('\n') },
            SA: { ...markets.SA, documents: documents.SA.split('\n') }
          }
        }
      }),
    onSuccess: (result) => onSaved(result.ok),
    onSettled: () =>
      client.invalidateQueries({ queryKey: ['recruitment-market', workspaceSlug] })
  })
  function change(country: Country, part: Partial<Market>) {
    setMarkets({ ...markets, [country]: { ...markets[country], ...part } })
  }
  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    save.mutate()
  }
  return (
    <form onSubmit={submit} className="grid min-w-0 gap-4">
      <div className="max-w-xs">
        <Choice
          label={t.home}
          name="market-home"
          value={home}
          options={countries}
          text={(option) => t.countries[option]}
          onChange={setHome}
        />
      </div>
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        {countries.map((country) => (
          <fieldset
            key={country}
            data-market={country}
            className="grid min-w-0 content-start gap-3 rounded-xl border border-border p-3"
          >
            <legend className="px-1 text-sm font-semibold">
              {t.countries[country]}
            </legend>
            <Choice
              label={t.currency}
              name={`currency-${country}`}
              value={markets[country].currency}
              options={currencies}
              text={(option) => t.currencies[option]}
              onChange={(currency) => change(country, { currency })}
            />
            <Choice
              label={t.zone}
              name={`zone-${country}`}
              value={markets[country].timeZone}
              options={marketZones}
              text={(option) => option}
              onChange={(timeZone) => change(country, { timeZone })}
            />
            <Choice
              label={t.contract}
              name={`contract-${country}`}
              value={markets[country].contractType}
              options={contractTypes}
              text={(option) => t.contracts[option]}
              onChange={(contractType) => change(country, { contractType })}
            />
            <fieldset className="min-w-0">
              <legend className="mb-2 text-sm font-medium">{t.days}</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {t.dayNames.map((name, day) => (
                  <Label key={name} className="flex items-center gap-2">
                    <Checkbox
                      checked={markets[country].workingDays.includes(day)}
                      onCheckedChange={(checked) =>
                        change(country, {
                          workingDays: checked
                            ? [...markets[country].workingDays, day].toSorted(
                                (a, b) => a - b
                              )
                            : markets[country].workingDays.filter(
                                (item) => item !== day
                              )
                        })
                      }
                    />
                    <span>{name}</span>
                  </Label>
                ))}
              </div>
            </fieldset>
            <Label className="grid gap-1.5">
              <span>{t.documents}</span>
              <Textarea
                name={`documents-${country}`}
                dir="auto"
                maxLength={3000}
                value={documents[country]}
                onChange={(event) =>
                  setDocuments({ ...documents, [country]: event.target.value })
                }
              />
              <span className="text-xs font-normal text-muted-foreground">
                {t.documentsHint}
              </span>
            </Label>
          </fieldset>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={save.isPending}>
          {t.save}
        </Button>
        {save.isError && (
          <p role="alert" className="text-sm text-destructive">
            {t.failed}
          </p>
        )}
      </div>
    </form>
  )
}

/** Shown to administrators in the recruitment settings. */
export function MarketSettings({
  workspaceSlug,
  ar
}: {
  workspaceSlug: string
  ar: boolean
}) {
  const t = marketWords[ar ? 'ar' : 'en']
  const settings = useMarketSettings(workspaceSlug)
  const [saved, setSaved] = useState<boolean>()
  return (
    <section
      data-market-settings
      aria-labelledby="market-settings-title"
      className="grid min-w-0 gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5"
    >
      <div className="grid gap-1">
        <h2 id="market-settings-title" className="text-base font-semibold">
          {t.title}
        </h2>
        <p className="text-sm text-muted-foreground">{t.description}</p>
        <p className="text-sm font-medium">{t.notAdvice}</p>
      </div>
      {settings.data !== undefined && (
        // A save from elsewhere starts the form again from the stored values.
        <MarketForm
          key={settings.data?.revision ?? 0}
          workspaceSlug={workspaceSlug}
          saved={settings.data}
          ar={ar}
          onSaved={setSaved}
        />
      )}
      {saved === true && <output className="text-sm">{t.saved}</output>}
      {saved === false && (
        <p role="alert" className="text-sm text-destructive">
          {t.stale}
        </p>
      )}
    </section>
  )
}
