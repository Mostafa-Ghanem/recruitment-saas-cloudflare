import { erasureKinds, type ErasureKind } from '@/lib/erasure-kinds'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type SyntheticEvent } from 'react'
import { Panel } from '@/components/page/panel'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  acceptTermsServerFn,
  previewRetentionServerFn,
  runRetentionServerFn,
  saveRetentionServerFn,
  type PrivacySettings as Saved,
  type RetentionPreview,
  type RetentionResult
} from '@/lib/server/privacy'
import { privacyQuery } from './privacy-query'
import { privacyWords } from './privacy-words'
import { useAttempt } from './use-attempt'

export function ErasureCounts({
  counts,
  ar
}: {
  counts: Record<ErasureKind, number>
  ar: boolean
}) {
  const t = ar ? privacyWords.ar : privacyWords.en
  return (
    <ul className="grid gap-1 text-sm">
      {erasureKinds.map((kind) =>
        counts[kind] > 0 ? (
          <li key={kind}>
            {t.counts[kind]}: {counts[kind]}
          </li>
        ) : null
      )}
    </ul>
  )
}

function number(form: HTMLFormElement, name: string): number | null {
  const field = form.elements.namedItem(name)
  const value = field instanceof HTMLInputElement ? field.value.trim() : ''
  return value ? Number(value) : null
}

function Periods({
  workspaceSlug,
  settings,
  ar,
  reload
}: {
  workspaceSlug: string
  settings: Saved
  ar: boolean
  reload: () => Promise<void>
}) {
  const t = ar ? privacyWords.ar : privacyWords.en
  const [confirmed, setConfirmed] = useState(false)
  const { busy, notice, attempt } = useAttempt(t.failed)
  function save(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    void attempt(async () => {
      const saved = await saveRetentionServerFn({
        data: {
          workspaceSlug,
          unsuccessfulMonths: number(form, 'months'),
          poolMonths: number(form, 'pool'),
          responseDays: number(form, 'days'),
          revision: settings.revision,
          confirmed
        }
      })
      setConfirmed(false)
      await reload()
      return saved ? t.saved : t.stale
    })
  }
  const fields = [
    { name: 'months', label: t.months, value: settings.unsuccessfulMonths, max: 120 },
    { name: 'pool', label: t.pool, value: settings.poolMonths, max: 120 },
    { name: 'days', label: t.days, value: settings.responseDays, max: 365 }
  ]
  return (
    <form key={settings.revision} className="grid max-w-xl gap-3" onSubmit={save}>
      <h3 className="text-sm font-semibold">{t.periods}</h3>
      <p className="text-xs text-muted-foreground">
        {t.periodsHint} {t.poolHint}
      </p>
      {fields.map((field) => (
        <Label key={field.name} className="grid gap-1.5">
          <span>{field.label}</span>
          <Input
            type="number"
            name={field.name}
            min={1}
            max={field.max}
            inputMode="numeric"
            defaultValue={field.value ?? ''}
          />
        </Label>
      ))}
      <Label className="flex min-h-11 items-center gap-3">
        <Checkbox checked={confirmed} onCheckedChange={setConfirmed} />
        <span>{t.confirmPeriods}</span>
      </Label>
      <Button type="submit" className="w-fit" disabled={busy}>
        {t.save}
      </Button>
      <output className="text-sm">{notice}</output>
    </form>
  )
}

function Expired({
  workspaceSlug,
  settings,
  ar
}: {
  workspaceSlug: string
  settings: Saved
  ar: boolean
}) {
  const t = ar ? privacyWords.ar : privacyWords.en
  const [preview, setPreview] = useState<RetentionPreview | null>(null)
  const [results, setResults] = useState<Array<RetentionResult & { name: string }>>([])
  const [confirmed, setConfirmed] = useState(false)
  const { busy, notice, attempt } = useAttempt(t.failed)
  const current = preview?.revision === settings.revision ? preview : null
  function look() {
    void attempt(async () => {
      setResults([])
      setConfirmed(false)
      setPreview(await previewRetentionServerFn({ data: { workspaceSlug } }))
      return ''
    })
  }
  function remove(shown: RetentionPreview) {
    void attempt(async () => {
      const done = await runRetentionServerFn({
        data: {
          workspaceSlug,
          revision: shown.revision,
          items: shown.people.map((person) => ({
            id: person.id,
            token: person.token
          })),
          confirmed
        }
      })
      const names = new Map(shown.people.map((person) => [person.id, person.name]))
      setResults(
        done.map((row) => ({
          id: row.id,
          result: row.result,
          name: names.get(row.id) ?? ''
        }))
      )
      setPreview(null)
      return ''
    })
  }
  return (
    <section className="grid min-w-0 gap-3" aria-label={t.expired}>
      <h3 className="text-sm font-semibold">{t.expired}</h3>
      {settings.unsuccessfulMonths === null ? (
        <p className="text-sm text-muted-foreground">{t.noPeriod}</p>
      ) : (
        <Button variant="outline" className="w-fit" disabled={busy} onClick={look}>
          {t.preview}
        </Button>
      )}
      {current && current.people.length === 0 ? (
        <p className="text-sm">{t.none}</p>
      ) : null}
      {current && current.people.length > 0 ? (
        <>
          <ul className="divide-y divide-border">
            {current.people.map((person) => (
              <li key={person.id} className="grid gap-1 py-2 wrap-anywhere">
                <p className="text-sm font-medium">
                  <bdi>{person.name}</bdi> · {t.closedOn} {person.closedOn}
                </p>
                <ErasureCounts counts={person.counts} ar={ar} />
              </li>
            ))}
          </ul>
          {current.more ? <p className="text-sm">{t.more}</p> : null}
          <p className="text-xs text-muted-foreground">{t.kept}</p>
          <Label className="flex min-h-11 items-center gap-3">
            <Checkbox checked={confirmed} onCheckedChange={setConfirmed} />
            <span>{t.irreversible}</span>
          </Label>
          <Button
            variant="destructive"
            className="w-fit"
            disabled={busy || !confirmed}
            onClick={() => remove(current)}
          >
            {t.remove}
          </Button>
        </>
      ) : null}
      <output className="text-sm">
        {notice}
        {results.map((row) => (
          <span key={row.id} className="block">
            <bdi>{row.name}</bdi>: {t.results[row.result]}
          </span>
        ))}
      </output>
    </section>
  )
}

/** Administrators only; the server refuses everyone else. */
export function PrivacySettings({
  workspaceSlug,
  actorId,
  ar
}: {
  workspaceSlug: string
  actorId: string
  ar: boolean
}) {
  const t = ar ? privacyWords.ar : privacyWords.en
  const client = useQueryClient()
  const options = privacyQuery(actorId, workspaceSlug)
  const privacy = useQuery(options)
  const { busy, notice, attempt } = useAttempt(t.failed)
  const settings = privacy.data?.settings
  if (!settings) {
    return null
  }
  async function reload() {
    await client.invalidateQueries({ queryKey: options.queryKey })
  }
  return (
    <Panel title={t.title} description={t.draft}>
      <section className="grid gap-2" aria-label={t.termsTitle}>
        <h3 className="text-sm font-semibold">{t.termsTitle}</h3>
        <ul className="list-disc space-y-1 ps-5 text-sm text-muted-foreground">
          {t.terms.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        {settings.termsAccepted ? (
          <p className="text-sm text-status-ok">
            {t.accepted} {settings.termsAcceptedAt?.slice(0, 10)}
          </p>
        ) : (
          <>
            <p className="text-sm text-status-warn">{t.notAccepted}</p>
            <Button
              className="h-auto min-h-11 w-fit whitespace-normal"
              disabled={busy}
              onClick={() => {
                void attempt(async () => {
                  await acceptTermsServerFn({ data: { workspaceSlug } })
                  await reload()
                  // The intake conditions above come from the page's loader.
                  window.location.reload()
                  return ''
                })
              }}
            >
              {t.accept}
            </Button>
          </>
        )}
        <output className="text-sm">{notice}</output>
      </section>
      <Periods
        workspaceSlug={workspaceSlug}
        settings={settings}
        ar={ar}
        reload={reload}
      />
      <Expired workspaceSlug={workspaceSlug} settings={settings} ar={ar} />
    </Panel>
  )
}
