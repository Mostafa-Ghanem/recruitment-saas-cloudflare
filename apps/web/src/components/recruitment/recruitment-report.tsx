import { type ReportFilters } from '@/lib/server/report-filters'
import { useId, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  loadRecruitmentReportServerFn,
  type RecruitmentReport as Report
} from '@/lib/server/recruitment-report'
import { isReportPeriod } from '@/lib/report-period'
import { viewerTimeZone } from '@/lib/viewer-time-zone'
import { CampaignCosts } from './campaign-costs'
import { RecruitmentSources } from './recruitment-sources'
import { ReportResults } from './report-results'
import { ReportTeam } from './report-team'
import { reportWords, type ReportWords } from './report-words'
import { requisitionField } from './requisition-words'

const DAY = 86_400_000

/** The last 90 days in the viewer's zone. Called on the client, on opening. */
function firstFilters(workspaceSlug: string): ReportFilters {
  const timeZone = viewerTimeZone()
  const to = new Date().toLocaleDateString('en-CA', { timeZone })
  return {
    workspaceSlug,
    timeZone,
    from: new Date(Date.parse(to) - 89 * DAY).toISOString().slice(0, 10),
    to,
    jobId: '',
    source: null
  }
}

export function RecruitmentReport({
  workspaceSlug,
  actorId,
  admin,
  ar
}: {
  workspaceSlug: string
  actorId: string
  /** Team performance names colleagues, so only administrators open it. */
  admin: boolean
  ar: boolean
}) {
  const t = reportWords[ar ? 'ar' : 'en']
  const id = useId()
  const [open, setOpen] = useState(false)
  const [filters, setFilters] = useState<ReportFilters>()
  return (
    <section
      className="rounded-2xl border border-border bg-card p-5"
      aria-labelledby={`${id}-title`}
      dir={ar ? 'rtl' : 'ltr'}
      data-recruitment-report
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={`${id}-title`} className="font-semibold">
          {t.title}
        </h2>
        <Button
          type="button"
          aria-controls={id}
          aria-expanded={open}
          onClick={() => {
            setFilters((current) => current ?? firstFilters(workspaceSlug))
            setOpen(!open)
          }}
        >
          {open ? t.close : t.open}
        </Button>
      </div>
      <div hidden={!open} id={id} className="mt-4">
        {open && filters && (
          <ReportBody
            filters={filters}
            onFilters={setFilters}
            actorId={actorId}
            admin={admin}
            t={t}
            ar={ar}
          />
        )}
      </div>
    </section>
  )
}

function ReportBody({
  filters,
  onFilters,
  actorId,
  admin,
  ar,
  t
}: {
  filters: ReportFilters
  onFilters: (filters: ReportFilters) => void
  actorId: string
  admin: boolean
  ar: boolean
  t: ReportWords
}) {
  const valid = isReportPeriod(filters.from, filters.to)
  const report = useQuery({
    queryKey: ['recruitment-report', actorId, 'results', filters],
    enabled: valid,
    retry: false,
    // Keeps the filter choices in place; the figures themselves wait.
    placeholderData: keepPreviousData,
    queryFn: () => loadRecruitmentReportServerFn({ data: filters })
  })
  const data = valid && !report.isPlaceholderData ? report.data : undefined
  return (
    <div className="grid gap-6">
      <p className="text-sm text-muted-foreground">{t.scope}</p>
      <Filters filters={filters} onFilters={onFilters} choices={report.data} t={t} />
      {!valid && <p role="alert">{t.badPeriod}</p>}
      {valid && report.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-2">
          {t.failed}
          <Button type="button" variant="outline" onClick={() => void report.refetch()}>
            {t.retry}
          </Button>
        </div>
      )}
      {valid && !report.isError && !data && <output>{t.loading}</output>}
      {data?.applications === 0 && <p>{t.empty}</p>}
      {data && data.applications > 0 && (
        <>
          <ReportResults data={data} t={t} />
          <RecruitmentSources
            key={JSON.stringify(filters)}
            filters={filters}
            actorId={actorId}
            t={t}
          />
          {admin && <ReportTeam filters={filters} actorId={actorId} t={t} />}
        </>
      )}
      {/* Money may be spent while nobody applied, so this needs no applications. */}
      {valid && (report.data || !report.isError) && (
        <CampaignCosts filters={filters} actorId={actorId} ar={ar} />
      )}
    </div>
  )
}

function Filters({
  filters,
  onFilters,
  choices,
  t
}: {
  filters: ReportFilters
  onFilters: (filters: ReportFilters) => void
  choices: Report | undefined
  t: ReportWords
}) {
  const id = useId()
  const sources = choices?.sources ?? []
  const chosen = filters.source
  return (
    <fieldset className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <legend className="sr-only">{t.filters}</legend>
      {(['from', 'to'] as const).map((edge) => (
        <div key={edge} className="grid min-w-0 content-start gap-1">
          <Label htmlFor={`${id}-${edge}`}>{t[edge]}</Label>
          <Input
            id={`${id}-${edge}`}
            name={`report-${edge}`}
            type="date"
            className="h-11"
            value={filters[edge]}
            onChange={(event) => onFilters({ ...filters, [edge]: event.target.value })}
          />
        </div>
      ))}
      <div className="grid min-w-0 content-start gap-1">
        <Label htmlFor={`${id}-job`}>{t.job}</Label>
        <select
          id={`${id}-job`}
          name="report-job"
          className={requisitionField}
          value={filters.jobId}
          onChange={(event) => onFilters({ ...filters, jobId: event.target.value })}
        >
          <option value="">{t.everyJob}</option>
          {choices?.jobs.map((job) => (
            <option key={job.id} value={job.id}>
              {job.title}
            </option>
          ))}
        </select>
        {choices?.moreJobs && (
          <p className="text-xs text-muted-foreground">{t.jobsLimited}</p>
        )}
      </div>
      <div className="grid min-w-0 content-start gap-1">
        <Label htmlFor={`${id}-source`}>{t.source}</Label>
        {/* "=" marks a chosen source, so an empty one differs from "all". */}
        <select
          id={`${id}-source`}
          name="report-source"
          className={requisitionField}
          value={chosen === null ? '' : `=${chosen}`}
          onChange={(event) => {
            const { value } = event.target
            onFilters({ ...filters, source: value ? value.slice(1) : null })
          }}
        >
          <option value="">{t.everySource}</option>
          {sources.map((source) => (
            <option key={source.key} value={`=${source.key}`}>
              {source.label || t.noSource}
            </option>
          ))}
          {chosen !== null && !sources.some((source) => source.key === chosen) && (
            <option value={`=${chosen}`}>{chosen || t.noSource}</option>
          )}
        </select>
      </div>
      <p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-4">
        {t.zone} <bdi>{filters.timeZone}</bdi>
      </p>
    </fieldset>
  )
}
