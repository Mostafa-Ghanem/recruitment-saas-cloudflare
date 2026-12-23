// oxlint-disable react-doctor/no-impure-state-updater -- the callbacks given to attempt() are event handlers, not state updater functions.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  exportTalentServerFn,
  loadTalentServerFn,
  previewBulkServerFn,
  runBulkServerFn,
  type BulkAction,
  type BulkRecord,
  type TalentFilter
} from '@/lib/server/talent'
import { TalentActions } from './talent-actions'
import { BulkPreview, BulkResults } from './talent-bulk'
import { TalentFilters } from './talent-filters'
import { TalentRows } from './talent-rows'
import { talentWords } from './talent-words'

const NO_FILTER: TalentFilter = {
  list: 'applications',
  search: '',
  stage: '',
  jobId: ''
}
type Pending = { action: BulkAction; records: Array<BulkRecord> }

function download(csv: string, name: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

/** Recruiters and administrators only: the server refuses everyone else. */
export function TalentPool({
  workspaceSlug,
  actorId,
  ar
}: {
  workspaceSlug: string
  actorId: string
  ar: boolean
}) {
  const t = ar ? talentWords.ar : talentWords.en
  const id = useId()
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState(NO_FILTER)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [bulk, setBulk] = useState<{
    pending: Pending | null
    results: Pending | null
  }>({ pending: null, results: null })
  const { pending, results } = bulk
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const talent = useQuery({
    queryKey: ['talent', actorId, workspaceSlug, filter],
    enabled: open,
    retry: false,
    gcTime: 0,
    queryFn: () => loadTalentServerFn({ data: { workspaceSlug, ...filter } })
  })
  const rows = talent.data?.rows ?? []
  const jobs = talent.data?.jobs ?? []
  const saved = talent.data?.saved ?? []
  const chosen = rows.filter((row) => selected.has(row.id))
  const pool = filter.list === 'pool'

  function show(next: TalentFilter) {
    setFilter(next)
    setSelected(new Set())
    setBulk({ pending: null, results: null })
    setNotice('')
  }
  async function attempt(task: () => Promise<void>) {
    setBusy(true)
    setError('')
    setNotice('')
    // oxlint-disable-next-line effect/noTryCatch -- every server refusal becomes one visible message
    try {
      await task()
    } catch {
      setError(t.failed)
    }
    setBusy(false)
  }
  function preview(action: BulkAction, ids: Array<string>, keep: Pending | null) {
    void attempt(async () => {
      const records = await previewBulkServerFn({
        data: { workspaceSlug, action, ids }
      })
      setBulk({ results: keep, pending: { action, records } })
    })
  }
  function confirm({ action, records }: Pending) {
    void attempt(async () => {
      const ran = await runBulkServerFn({
        data: {
          workspaceSlug,
          action,
          items: records.flatMap((record) =>
            record.status === 'ready'
              ? [{ id: record.id, expected: record.expected }]
              : []
          )
        }
      })
      // A retry replaces only the records it touched; earlier successes stay.
      const merged = new Map(
        [...(results?.records ?? []), ...records, ...ran].map((record) => [
          record.id,
          record
        ])
      )
      setBulk({ pending: null, results: { action, records: [...merged.values()] } })
      setSelected(new Set())
      for (const key of [
        'talent',
        'recruitment',
        'recruitment-today',
        'recruitment-browser',
        'recruitment-board',
        'recruitment-job',
        'candidate-profile'
      ]) {
        void client.invalidateQueries({ queryKey: [key] })
      }
    })
  }
  function exportRows() {
    void attempt(async () => {
      const file = await exportTalentServerFn({
        data: {
          workspaceSlug,
          ...filter,
          ids: chosen.map((row) => row.id),
          lang: ar ? 'ar' : 'en'
        }
      })
      download(file.csv, `${filter.list}-${new Date().toISOString().slice(0, 10)}.csv`)
      setNotice(t.exported(file.count))
    })
  }
  return (
    <section
      aria-label={t.title}
      className="rounded-2xl border border-border bg-card p-4 sm:p-5"
      dir={ar ? 'rtl' : 'ltr'}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">{t.title}</h2>
        <Button
          type="button"
          variant="outline"
          aria-expanded={open}
          aria-controls={id}
          disabled={busy}
          onClick={() => setOpen(!open)}
        >
          {open ? t.close : t.open}
        </Button>
      </div>
      {open && (
        <div id={id} className="mt-4 grid min-w-0 gap-4">
          <fieldset aria-label={t.lists} className="flex flex-wrap gap-2">
            {(['applications', 'pool'] as const).map((list) => (
              <Button
                key={list}
                type="button"
                variant={filter.list === list ? 'default' : 'outline'}
                aria-pressed={filter.list === list}
                disabled={busy}
                onClick={() => show({ ...NO_FILTER, list })}
              >
                {t[list]}
              </Button>
            ))}
          </fieldset>
          <TalentFilters
            workspaceSlug={workspaceSlug}
            filter={filter}
            jobs={jobs}
            saved={saved}
            busy={busy}
            t={t}
            onShow={show}
            attempt={attempt}
            reload={async () => {
              await talent.refetch()
            }}
          />
          {talent.isLoading && <output>{t.loading}</output>}
          {(error || talent.isError) && (
            <p role="alert" className="text-sm text-destructive">
              {error || t.failed}
            </p>
          )}
          {talent.data && rows.length === 0 && (
            <p className="text-sm text-muted-foreground">{t.empty}</p>
          )}
          {rows.length > 0 && (
            <TalentRows
              rows={rows}
              more={talent.data?.more ?? false}
              pool={pool}
              selected={selected}
              t={t}
              onSelect={setSelected}
            />
          )}
          <TalentActions
            pool={pool}
            jobs={jobs}
            chosen={chosen}
            busy={busy}
            listed={rows.length}
            ar={ar}
            onPreview={(action, ids) => preview(action, ids, null)}
            onExport={exportRows}
          />
          {notice && <output className="text-sm">{notice}</output>}
          {pending && (
            <BulkPreview
              records={pending.records}
              invitation={pending.action.kind === 'invite'}
              busy={busy}
              t={t}
              onConfirm={() => confirm(pending)}
              onCancel={() => setBulk({ pending: null, results })}
            />
          )}
          {results && !pending && (
            <BulkResults
              records={results.records}
              invitation={results.action.kind === 'invite'}
              busy={busy}
              t={t}
              onRetry={(ids) => preview(results.action, ids, results)}
            />
          )}
        </div>
      )}
    </section>
  )
}
