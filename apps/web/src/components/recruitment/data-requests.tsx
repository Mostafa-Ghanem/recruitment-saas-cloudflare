import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type SyntheticEvent } from 'react'
import { Panel } from '@/components/page/panel'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  completeAccessServerFn,
  declineRequestServerFn,
  exportPersonServerFn,
  findPeopleServerFn,
  openRequestServerFn,
  previewErasureServerFn,
  runErasureServerFn,
  type DataRequest,
  type Erasure,
  type Person
} from '@/lib/server/privacy'
import { ErasureCounts } from './privacy-settings'
import { privacyQuery } from './privacy-query'
import { privacyWords } from './privacy-words'
import { useAttempt } from './use-attempt'

const reasons = ['unverified', 'withdrawn', 'hired'] as const

function download(json: string, name: string) {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

function OpenRequest({
  workspaceSlug,
  request,
  ar,
  reload
}: {
  workspaceSlug: string
  request: DataRequest
  ar: boolean
  reload: () => Promise<void>
}) {
  const t = ar ? privacyWords.ar : privacyWords.en
  const [verified, setVerified] = useState(false)
  const [erasure, setErasure] = useState<Erasure | null>(null)
  const [reason, setReason] = useState<(typeof reasons)[number]>('unverified')
  const { busy, notice, attempt } = useAttempt(t.failed)
  const data = { workspaceSlug, requestId: request.id }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-2">
      <Label className="flex min-h-11 items-center gap-3">
        <Checkbox checked={verified} onCheckedChange={setVerified} />
        <span>{t.verified}</span>
      </Label>
      {request.kind === 'access' ? (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={busy || !verified}
            onClick={() => {
              void attempt(async () => {
                const { json } = await exportPersonServerFn({
                  data: { ...data, verified }
                })
                download(json, `data-request-${request.id.slice(0, 8)}.json`)
                return ''
              })
            }}
          >
            {t.download}
          </Button>
          <Button
            disabled={busy || !verified}
            onClick={() => {
              void attempt(async () => {
                await completeAccessServerFn({ data: { ...data, verified } })
                await reload()
                return ''
              })
            }}
          >
            {t.delivered}
          </Button>
        </div>
      ) : (
        <>
          <Button
            variant="outline"
            className="w-fit"
            disabled={busy}
            onClick={() => {
              void attempt(async () => {
                setErasure(await previewErasureServerFn({ data }))
                return ''
              })
            }}
          >
            {t.previewDeletion}
          </Button>
          {erasure ? (
            <div className="grid gap-2 rounded-md border border-destructive/40 p-3">
              <p className="text-sm font-medium">{t.willRemove}</p>
              <ErasureCounts counts={erasure.counts} ar={ar} />
              <p className="text-xs text-muted-foreground">{t.kept}</p>
              {erasure.blocked ? (
                <p className="text-sm text-status-warn">{t.results.hired}</p>
              ) : (
                <Button
                  variant="destructive"
                  className="h-auto min-h-11 w-fit whitespace-normal"
                  disabled={busy || !verified}
                  onClick={() => {
                    void attempt(async () => {
                      const result = await runErasureServerFn({
                        data: { ...data, verified, token: erasure.token }
                      })
                      setErasure(null)
                      await reload()
                      return t.results[result]
                    })
                  }}
                >
                  {t.confirmDelete}
                </Button>
              )}
            </div>
          ) : null}
        </>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={t.decline}
          className="h-11 w-full min-w-0 rounded-md border border-input bg-field px-3 text-base sm:text-sm"
          value={reason}
          onChange={(event) => {
            const chosen = reasons.find((item) => item === event.target.value)
            if (chosen) {
              setReason(chosen)
            }
          }}
        >
          {reasons.map((item) => (
            <option key={item} value={item}>
              {t.reasons[item]}
            </option>
          ))}
        </select>
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() => {
            void attempt(async () => {
              await declineRequestServerFn({ data: { ...data, reason } })
              await reload()
              return ''
            })
          }}
        >
          {t.decline}
        </Button>
      </div>
      <output className="text-sm">{notice}</output>
    </div>
  )
}

/** Recorded and handled by an administrator; nothing is sent from here. */
export function DataRequests({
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
  const [people, setPeople] = useState<Array<Person> | null>(null)
  const [received, setReceived] = useState(() => new Date().toISOString().slice(0, 10))
  const { busy, notice, attempt } = useAttempt(t.failed)
  if (!privacy.data) {
    return null
  }
  async function reload() {
    await client.invalidateQueries({ queryKey: options.queryKey })
  }
  const { requests } = privacy.data
  function find(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    const field = event.currentTarget.elements.namedItem('person')
    const search = field instanceof HTMLInputElement ? field.value : ''
    void attempt(async () => {
      setPeople(await findPeopleServerFn({ data: { workspaceSlug, search } }))
      return ''
    })
  }
  function open(candidateId: string, kind: DataRequest['kind']) {
    void attempt(async () => {
      await openRequestServerFn({
        data: { workspaceSlug, candidateId, kind, receivedOn: received }
      })
      setPeople(null)
      await reload()
      return ''
    })
  }

  return (
    <Panel title={t.requests} description={t.requestsHint}>
      <form className="grid max-w-xl gap-3" onSubmit={find}>
        <Label className="grid gap-1.5">
          <span>{t.search}</span>
          <Input name="person" minLength={2} maxLength={150} required />
        </Label>
        <Label className="grid gap-1.5">
          <span>{t.received}</span>
          <Input
            type="date"
            value={received}
            required
            onChange={(event) => setReceived(event.target.value)}
          />
        </Label>
        <Button type="submit" variant="outline" className="w-fit" disabled={busy}>
          {t.find}
        </Button>
      </form>
      <output className="text-sm">{notice}</output>
      {people?.length === 0 ? <p className="text-sm">{t.nobody}</p> : null}
      {people?.map((person) => (
        <div key={person.id} className="grid gap-2 wrap-anywhere">
          <p className="text-sm">
            <bdi>{person.name}</bdi> · <bdi dir="ltr">{person.email}</bdi>{' '}
            <bdi dir="ltr">{person.phone}</bdi>
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => open(person.id, 'access')}
            >
              {t.openAccess}
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => open(person.id, 'deletion')}
            >
              {t.openDeletion}
            </Button>
          </div>
        </div>
      ))}
      {requests.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t.noRequests}</p>
      ) : (
        <ul
          className="grid min-w-0 grid-cols-1 divide-y divide-border"
          aria-label={t.requests}
        >
          {requests.map((request) => (
            <li
              key={request.id}
              className="grid min-w-0 grid-cols-1 gap-2 py-3 wrap-anywhere"
            >
              <p className="text-sm font-medium">
                <bdi>{request.name ?? t.gone}</bdi> · {t[request.kind]} ·{' '}
                {t[request.status]} · {request.receivedOn}
                {request.dueOn ? ` · ${t.due} ${request.dueOn}` : ''}
              </p>
              {request.status === 'open' ? (
                <OpenRequest
                  workspaceSlug={workspaceSlug}
                  request={request}
                  ar={ar}
                  reload={reload}
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
