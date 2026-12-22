import { useId, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  guessColumns,
  IMPORT_BATCH,
  type ColumnMap,
  type ImportField
} from '@/lib/candidate-import'
import { readSpreadsheet, SHEET_LIMITS, type SheetRow } from '@/lib/spreadsheet'
import {
  importCandidatesServerFn,
  loadImportJobsServerFn
} from '@/lib/server/candidate-import'
import {
  isReady,
  localLines,
  requestRow,
  withResult,
  type ImportLine
} from './candidate-import-lines'
import { CandidateImportReview } from './candidate-import-review'
import { importField, importWords, type ImportWords } from './candidate-import-words'

type OpenFile = {
  name: string
  sheet: string
  rows: Array<SheetRow>
  header: boolean
  columns: ColumnMap
}
const FIELDS = ['fullName', 'phone', 'email'] as const
type Progress = { label: string; done: number; total: number }

export function CandidateImport({
  workspaceSlug,
  actorId,
  ar
}: {
  workspaceSlug: string
  actorId: string
  ar: boolean
}) {
  const t = ar ? importWords.ar : importWords.en
  const id = useId()
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const [jobId, setJobId] = useState('')
  const [file, setFile] = useState<OpenFile | null>(null)
  const [lines, setLines] = useState<Array<ImportLine> | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const jobs = useQuery({
    queryKey: ['candidate-import-jobs', actorId, workspaceSlug],
    enabled: open,
    retry: false,
    gcTime: 0,
    queryFn: () => loadImportJobsServerFn({ data: { workspaceSlug } })
  })
  const busy = progress !== null
  const ready = lines?.filter(isReady) ?? []
  const mapped =
    file !== null &&
    file.columns.fullName !== null &&
    (file.columns.phone !== null || file.columns.email !== null)

  /** Any change to the job, file or columns needs a new check. */
  function reset() {
    setLines(null)
    setNotice('')
    setError('')
  }

  async function choose(selected: File) {
    reset()
    setFile(null)
    setProgress({ label: t.reading, done: 0, total: 0 })
    const result = await readSpreadsheet(selected)
    setProgress(null)
    if (!result.ok) {
      setError(t.problems[result.reason])
      return
    }
    const columns = guessColumns(result.rows[0]?.cells ?? [])
    setFile({
      name: selected.name,
      sheet: result.sheet,
      rows: result.rows,
      header: Object.values(columns).some((column) => column !== null),
      columns
    })
  }

  /** Sends rows in order, keeping every answer even when a later request fails. */
  async function send(
    all: Array<ImportLine>,
    selected: ReadonlyArray<ImportLine>,
    commit: boolean
  ): Promise<{ lines: Array<ImportLine>; ok: boolean }> {
    const current = new Map(all.map((line) => [line.row, line]))
    const label = commit ? t.importing : t.checking
    for (let start = 0; start < selected.length; start += IMPORT_BATCH) {
      setProgress({ label, done: start, total: selected.length })
      const rows = selected.slice(start, start + IMPORT_BATCH).map(requestRow)
      // oxlint-disable-next-line effect/noTryCatch -- a failed request keeps the answers already received
      try {
        // oxlint-disable-next-line no-await-in-loop, react-doctor/async-await-in-loop -- one request at a time, so an interruption leaves one clear point to continue from
        const results = await importCandidatesServerFn({
          data: { workspaceSlug, jobId, commit, rows }
        })
        for (const result of results) {
          const line = current.get(result.row)
          if (line) {
            current.set(result.row, withResult(line, result))
          }
        }
      } catch {
        return { lines: [...current.values()], ok: false }
      }
    }
    return { lines: [...current.values()], ok: true }
  }

  async function check(current: OpenFile) {
    reset()
    const { columns } = current
    const checked = localLines(
      current.rows.slice(current.header ? 1 : 0).map(({ row, cells }) => ({
        row,
        fullName: cellAt(cells, columns.fullName),
        email: cellAt(cells, columns.email),
        phone: cellAt(cells, columns.phone)
      }))
    )
    const outcome = await send(
      checked,
      checked.filter((line) => line.status.kind === 'unchecked'),
      false
    )
    setProgress(null)
    if (outcome.ok) {
      setLines(outcome.lines)
    } else {
      setError(t.checkFailed)
    }
  }

  async function add(current: Array<ImportLine>) {
    setNotice('')
    setError('')
    const sent = current.filter(isReady)
    const outcome = await send(current, sent, true)
    setLines(outcome.lines)
    setProgress(null)
    const sentRows = new Set(sent.map((line) => line.row))
    if (outcome.ok) {
      setNotice(
        outcome.lines.some(
          (line) => line.status.kind === 'review' && sentRows.has(line.row)
        )
          ? t.changed
          : t.done
      )
    } else {
      setError(t.importFailed)
    }
    for (const queryKey of [
      ['recruitment', actorId, workspaceSlug],
      ['recruitment-today'],
      ['recruitment-browser'],
      ['recruitment-board'],
      ['recruitment-job'],
      ['candidate-profile']
    ]) {
      void client.invalidateQueries({ queryKey })
    }
  }

  return (
    <section
      id="ats-import"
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
      <div id={id} hidden={!open} className="mt-4 space-y-5">
        <p className="text-sm text-muted-foreground">{t.hint}</p>
        {jobs.isError && (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
            {t.jobsFailed}
            <Button type="button" variant="outline" onClick={() => void jobs.refetch()}>
              {t.retry}
            </Button>
          </div>
        )}
        {jobs.data?.length === 0 && <p className="text-sm">{t.noJobs}</p>}
        {(jobs.data?.length ?? 0) > 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Label className="block min-w-0">
              <span className="mb-2 block text-sm">{t.job} *</span>
              <select
                name="import-job"
                className={importField}
                disabled={busy}
                value={jobId}
                onChange={(event) => {
                  reset()
                  setJobId(event.target.value)
                }}
              >
                <option value="">{t.chooseJob}</option>
                {jobs.data?.map((job) => (
                  <option key={job.id} value={job.id}>
                    {job.title}
                    {job.status === 'draft' && ` (${t.draft})`}
                    {job.status === 'closed' && ` (${t.closed})`}
                  </option>
                ))}
              </select>
            </Label>
            <div className="min-w-0">
              <Label htmlFor={`${id}-file`} className="mb-2 block text-sm">
                {t.file} *
              </Label>
              <Input
                id={`${id}-file`}
                name="import-file"
                type="file"
                accept=".xlsx,.csv,text/csv"
                aria-describedby={`${id}-file-hint`}
                disabled={busy}
                // Choosing the same file again must read it again.
                onClick={(event) => {
                  event.currentTarget.value = ''
                }}
                onChange={(event) => {
                  const selected = event.target.files?.[0]
                  if (selected) {
                    void choose(selected)
                  }
                }}
              />
              <p
                id={`${id}-file-hint`}
                className="mt-1 text-xs text-muted-foreground wrap-anywhere"
              >
                {t.fileHint(SHEET_LIMITS.megabytes, SHEET_LIMITS.rows)}
              </p>
            </div>
          </div>
        )}
        {file && (
          <ColumnForm
            file={file}
            busy={busy}
            ready={jobId !== '' && mapped}
            t={t}
            onChange={(next) => {
              reset()
              setFile(next)
            }}
            onSubmit={() => void check(file)}
          />
        )}
        <output className="block text-sm empty:hidden">
          {progress
            ? `${progress.label}${progress.total ? ` ${progress.done} / ${progress.total}` : ''}`
            : notice}
        </output>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {lines && (
          <>
            <CandidateImportReview
              lines={lines}
              busy={busy}
              t={t}
              onChoice={(row, choice) => {
                setNotice('')
                setLines(
                  lines.map((line) => (line.row === row ? { ...line, choice } : line))
                )
              }}
            />
            {ready.length > 0 && (
              <Button type="button" disabled={busy} onClick={() => void add(lines)}>
                {t.import} ({ready.length})
              </Button>
            )}
          </>
        )}
      </div>
    </section>
  )
}

function cellAt(cells: ReadonlyArray<string>, column: number | null): string {
  return column === null ? '' : (cells[column] ?? '')
}

function ColumnForm({
  file,
  busy,
  ready,
  t,
  onChange,
  onSubmit
}: {
  file: OpenFile
  busy: boolean
  ready: boolean
  t: ImportWords
  onChange: (file: OpenFile) => void
  onSubmit: () => void
}) {
  const id = useId()
  const [first, second] = file.rows
  const width = Math.max(...file.rows.slice(0, 50).map((row) => row.cells.length))
  function columnLabel(index: number): string {
    const title = file.header ? first?.cells[index]?.trim() : ''
    const sample = (file.header ? second : first)?.cells[index]?.trim() ?? ''
    const name = title || `${t.column} ${index + 1}`
    return (sample ? `${name}: ${sample}` : name).slice(0, 80)
  }
  function choose(field: ImportField, value: string) {
    const column = value === '' ? null : Number(value)
    onChange({ ...file, columns: { ...file.columns, [field]: column } })
  }
  return (
    <form
      aria-label={t.columns}
      className="space-y-4 border-t border-border pt-4"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      <div>
        <h3 className="text-sm font-semibold">{t.columns}</h3>
        <p className="mt-1 text-xs text-muted-foreground wrap-anywhere">
          <bdi>{file.name}</bdi>
          {file.sheet && (
            <>
              {' · '}
              {t.sheet}: <bdi>{file.sheet}</bdi>
            </>
          )}
          {' · '}
          {t.rowCount}: {file.rows.length - (file.header ? 1 : 0)}
        </p>
      </div>
      <Label htmlFor={`${id}-header`} className="flex items-center gap-2 text-sm">
        <Checkbox
          id={`${id}-header`}
          disabled={busy}
          checked={file.header}
          onCheckedChange={(checked) => onChange({ ...file, header: checked })}
        />
        {t.header}
      </Label>
      <div className="grid gap-4 sm:grid-cols-3">
        {FIELDS.map((field) => (
          <Label key={field} className="block min-w-0">
            <span className="mb-2 block text-sm">{t[field]}</span>
            <select
              name={`import-column-${field}`}
              className={importField}
              disabled={busy}
              value={file.columns[field] ?? ''}
              onChange={(event) => choose(field, event.target.value)}
            >
              <option value="">{t.none}</option>
              {Array.from({ length: width }, (_, index) => (
                <option key={index} value={index}>
                  {columnLabel(index)}
                </option>
              ))}
            </select>
          </Label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{t.mapHint}</p>
      <Button type="submit" disabled={busy || !ready}>
        {t.check}
      </Button>
    </form>
  )
}
