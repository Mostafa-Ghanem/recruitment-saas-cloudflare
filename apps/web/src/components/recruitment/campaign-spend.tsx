import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import {
  listSpendServerFn,
  removeSpendServerFn,
  type SpendEntry
} from '@/lib/server/campaign-spend'
import { CampaignSpendForm } from './campaign-spend-form'
import { formatDay } from './follow-up-words'
import { moneyText, type SpendWords } from './spend-words'

/** The hand-entered spend behind the cost table, newest first. */
export function CampaignSpend({
  workspaceSlug,
  actorId,
  ar,
  t
}: {
  workspaceSlug: string
  actorId: string
  ar: boolean
  t: SpendWords
}) {
  const [page, setPage] = useState(0)
  // The entry as it was opened: a refetch must not refresh its revision.
  const [draft, setDraft] = useState<SpendEntry | 'new' | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const [saved, setSaved] = useState(false)
  const entries = useQuery({
    queryKey: ['recruitment-report', actorId, 'spend', workspaceSlug, page],
    retry: false,
    queryFn: () => listSpendServerFn({ data: { workspaceSlug, page } })
  })
  return (
    <div className="grid gap-3 rounded-xl border border-border p-3" data-spend-entries>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 ref={heading} tabIndex={-1} className="font-medium">
          {t.entries}
        </h4>
        {draft === null && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setSaved(false)
              setDraft('new')
            }}
          >
            {t.add}
          </Button>
        )}
      </div>
      {draft && (
        <CampaignSpendForm
          key={draft === 'new' ? 'new' : draft.id}
          workspaceSlug={workspaceSlug}
          entry={draft === 'new' ? null : draft}
          t={t}
          onClose={(done) => {
            setSaved(done)
            setDraft(null)
            // The form had the focus and is gone; keep the reader's place.
            heading.current?.focus()
          }}
        />
      )}
      {saved && <output className="text-sm">{t.saved}</output>}
      {entries.isPending && <output>{t.loading}</output>}
      {entries.isError && <p role="alert">{t.loadFailed}</p>}
      {entries.data?.rows.length === 0 && <p className="text-sm">{t.empty}</p>}
      <ul className="divide-y divide-border text-sm empty:hidden">
        {entries.data?.rows.map((entry) => (
          <li key={entry.id} className="grid gap-2 py-3">
            <p className="break-words">
              <bdi>{entry.source}</bdi> · <bdi>{entry.campaign || t.noCampaign}</bdi> ·{' '}
              <bdi className="font-semibold tabular-nums">
                {moneyText(entry.amountMinor, entry.currency)}
              </bdi>{' '}
              · {formatDay(entry.startsOn, ar)} – {formatDay(entry.endsOn, ar)}
            </p>
            <EntryActions
              key={entry.revision}
              workspaceSlug={workspaceSlug}
              entry={entry}
              t={t}
              onEdit={() => {
                setSaved(false)
                setDraft(entry)
              }}
            />
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2 empty:hidden">
        {page > 0 && (
          <Button type="button" variant="outline" onClick={() => setPage(page - 1)}>
            {t.previous}
          </Button>
        )}
        {entries.data?.more && (
          <Button type="button" variant="outline" onClick={() => setPage(page + 1)}>
            {t.next}
          </Button>
        )}
      </div>
    </div>
  )
}

function EntryActions({
  workspaceSlug,
  entry,
  t,
  onEdit
}: {
  workspaceSlug: string
  entry: SpendEntry
  t: SpendWords
  onEdit: () => void
}) {
  const client = useQueryClient()
  const [asking, setAsking] = useState(false)
  const remove = useMutation({
    mutationFn: () =>
      removeSpendServerFn({
        data: { workspaceSlug, id: entry.id, revision: entry.revision }
      }),
    onSettled: () => client.invalidateQueries({ queryKey: ['recruitment-report'] })
  })
  return (
    <div className="flex flex-wrap items-center gap-2">
      {asking ? (
        <>
          <Button
            type="button"
            size="xs"
            variant="destructive"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            {t.confirmRemove}
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => setAsking(false)}
          >
            {t.cancel}
          </Button>
        </>
      ) : (
        <>
          <Button type="button" size="xs" variant="outline" onClick={onEdit}>
            {t.edit}
          </Button>
          <Button
            type="button"
            size="xs"
            variant="ghost"
            onClick={() => setAsking(true)}
          >
            {t.remove}
          </Button>
        </>
      )}
      {remove.isError && <p role="alert">{t.failed}</p>}
      {remove.data === false && <p role="alert">{t.stale}</p>}
    </div>
  )
}
