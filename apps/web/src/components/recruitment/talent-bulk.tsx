import { Button } from '@/components/ui/button'
import { type BulkRecord } from '@/lib/server/talent'
import { type talentWords } from './talent-words'

type Words = (typeof talentWords)['en']

function Records({ records, t }: { records: ReadonlyArray<BulkRecord>; t: Words }) {
  return (
    <ul className="grid max-h-72 gap-1 overflow-y-auto text-sm">
      {records.map((record) => (
        <li
          key={record.id}
          data-result={record.status}
          className="wrap-anywhere border-b border-border/70 py-1"
        >
          <bdi className="font-medium">{record.name || t.unknown}</bdi>
          {' · '}
          {t.status[record.status]}
          {(record.status === 'failed' || record.status === 'unchanged') &&
            ` · ${t.why[record.reason]}`}
        </li>
      ))}
    </ul>
  )
}

/** The count and every record, before anything is written. */
export function BulkPreview({
  records,
  invitation,
  busy,
  t,
  onConfirm,
  onCancel
}: {
  records: ReadonlyArray<BulkRecord>
  invitation: boolean
  busy: boolean
  t: Words
  onConfirm: () => void
  onCancel: () => void
}) {
  function count(status: BulkRecord['status']) {
    return records.filter((record) => record.status === status).length
  }
  const ready = count('ready')
  return (
    <section aria-label={t.preview} className="grid gap-2 rounded-xl border p-3">
      <h3 className="text-sm font-semibold">{t.preview}</h3>
      <output className="text-sm">
        {t.counts(ready, count('unchanged'), count('failed'))}
      </output>
      {invitation && <p className="text-sm text-muted-foreground">{t.inviteNotice}</p>}
      <Records records={records} t={t} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={busy || ready === 0} onClick={onConfirm}>
          {t.confirm(ready)}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
          {t.cancel}
        </Button>
      </div>
    </section>
  )
}

export function BulkResults({
  records,
  invitation,
  busy,
  t,
  onRetry
}: {
  records: ReadonlyArray<BulkRecord>
  invitation: boolean
  busy: boolean
  t: Words
  onRetry: (ids: Array<string>) => void
}) {
  const failed = records.flatMap((record) =>
    record.status === 'failed' ? [record.id] : []
  )
  return (
    <section aria-label={t.results} className="grid gap-2 rounded-xl border p-3">
      <h3 className="text-sm font-semibold">{t.results}</h3>
      {invitation && <p className="text-sm text-muted-foreground">{t.inviteNotice}</p>}
      <Records records={records} t={t} />
      {failed.length > 0 && (
        <Button
          type="button"
          variant="outline"
          className="justify-self-start"
          disabled={busy}
          onClick={() => onRetry(failed)}
        >
          {t.retry(failed.length)}
        </Button>
      )}
    </section>
  )
}
