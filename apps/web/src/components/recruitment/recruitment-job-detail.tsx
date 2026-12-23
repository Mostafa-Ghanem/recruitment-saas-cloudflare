import { useQuery } from '@tanstack/react-query'
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  MapPinIcon
} from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { type ProfileSibling } from './candidate-profile'
import { cn } from '@/lib/utils'
import { JobShare } from './job-share'
import { JobCriteria } from './job-criteria'
import { JobWorkflow } from './job-workflow'
import {
  loadRecruitmentJobServerFn,
  type RecruitmentJob,
  type RecruitmentJobDetail
} from '@/lib/server/recruitment'

const words = {
  ar: {
    back: 'كل الوظائف',
    pipeline: 'مسار هذه الوظيفة',
    pipelineEmpty: 'لا طلبات لهذه الوظيفة بعد.',
    recent: 'أحدث الطلبات',
    more: 'تُعرض أحدث ٢٠ طلبًا. ابحث باسم الوظيفة في قائمة المرشحين لرؤية البقية.',
    description: 'الوصف',
    noDescription: 'لا يوجد وصف بعد.',
    details: 'التفاصيل',
    department: 'القسم',
    location: 'الموقع',
    type: 'نوع التوظيف',
    created: 'أُنشئت',
    updated: 'آخر تعديل',
    total: 'إجمالي الطلبات',
    notFound: 'هذه الوظيفة غير موجودة أو لا تملك صلاحية عرضها.',
    failed: 'تعذر تحميل الوظيفة.',
    loading: 'جارٍ التحميل…',
    edit: 'تعديل الوظيفة',
    addCandidate: 'إضافة مرشح',
    viewPublic: 'الصفحة العامة',
    publish: 'نشر الوظيفة',
    unpublish: 'إيقاف النشر',
    close: 'إغلاق الوظيفة',
    reopen: 'إعادة فتح كمسودة',
    openProfile: (name: string) => `افتح ملف ${name}`,
    employment: new Map(
      Object.entries({
        full_time: 'دوام كامل',
        part_time: 'دوام جزئي',
        contract: 'عقد',
        internship: 'تدريب'
      })
    )
  },
  en: {
    back: 'All jobs',
    pipeline: 'This job’s pipeline',
    pipelineEmpty: 'No applications for this job yet.',
    recent: 'Latest applications',
    more: 'Showing the latest 20. Search the job title in Candidates to see the rest.',
    description: 'Description',
    noDescription: 'No description yet.',
    details: 'Details',
    department: 'Department',
    location: 'Location',
    type: 'Employment type',
    created: 'Created',
    updated: 'Last edited',
    total: 'Applications',
    notFound: 'This job does not exist or you cannot view it.',
    failed: 'The job could not be loaded.',
    loading: 'Loading…',
    edit: 'Edit job',
    addCandidate: 'Add candidate',
    viewPublic: 'Public page',
    publish: 'Publish job',
    unpublish: 'Unpublish',
    close: 'Close job',
    reopen: 'Reopen as draft',
    openProfile: (name: string) => `Open ${name}'s profile`,
    employment: new Map(
      Object.entries({
        full_time: 'Full time',
        part_time: 'Part time',
        contract: 'Contract',
        internship: 'Internship'
      })
    )
  }
}

const STAGE_ORDER = [
  'new',
  'screening',
  'shortlisted',
  'interview',
  'offer',
  'hired',
  'rejected',
  'withdrawn'
]
const button =
  'bg-background text-foreground hover:bg-muted inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border px-3 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'

// Stored timestamps are UTC; a fixed zone keeps server and client output equal.
const dates = {
  ar: new Intl.DateTimeFormat('ar-EG-u-ca-gregory', {
    dateStyle: 'medium',
    timeZone: 'UTC'
  }),
  en: new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' })
}

/**
 * One job at its own URL (`?tab=jobs&job=<id>`): its details, its own
 * pipeline counts and newest applications, and the job actions. The
 * dashboard owns the actions so the list and the detail share one path.
 */
export function RecruitmentJobDetailView({
  workspaceSlug,
  actorId,
  jobId,
  ar,
  busy,
  statusLabel,
  stageLabel,
  onBack,
  onEdit,
  onAddCandidate,
  onStatus,
  onOpenProfile
}: {
  workspaceSlug: string
  actorId: string
  jobId: string
  ar: boolean
  busy: boolean
  statusLabel: (status: RecruitmentJob['status']) => string
  stageLabel: (stage: string) => string
  onBack: () => void
  onEdit: (job: RecruitmentJob) => void
  onAddCandidate: (jobId: string) => void
  onStatus: (jobId: string, status: RecruitmentJob['status']) => void
  onOpenProfile: (
    applicationId: string,
    siblings: ReadonlyArray<ProfileSibling>
  ) => void
}) {
  const t = ar ? words.ar : words.en
  const locale = ar ? 'ar-EG' : 'en'
  const date = ar ? dates.ar : dates.en
  function number(value: number) {
    return value.toLocaleString(locale)
  }
  const query = useQuery<RecruitmentJobDetail>({
    queryKey: ['recruitment-job', actorId, workspaceSlug, jobId],
    retry: false,
    queryFn: () => loadRecruitmentJobServerFn({ data: { workspaceSlug, jobId } })
  })
  const headingRef = useRef<HTMLHeadingElement>(null)
  const loaded = query.isSuccess
  useEffect(() => {
    if (loaded) {
      headingRef.current?.focus({ preventScroll: true })
    }
  }, [loaded])
  const BackIcon = ar ? ArrowRightIcon : ArrowLeftIcon
  const back = (
    <Button
      type="button"
      variant="ghost"
      className="min-h-10 gap-2 px-2"
      onClick={onBack}
    >
      <BackIcon className="size-4" aria-hidden />
      {t.back}
    </Button>
  )
  if (query.isPending) {
    return (
      <div className="space-y-4 p-4 sm:p-5">
        {back}
        <output className="block text-sm text-muted-foreground">{t.loading}</output>
      </div>
    )
  }
  if (query.isError) {
    const missing = String(query.error).includes('not found')
    return (
      <div className="space-y-4 p-4 sm:p-5">
        {back}
        <p role="alert" className="text-sm">
          {missing ? t.notFound : t.failed}
        </p>
      </div>
    )
  }
  const { job, stages, applications, moreApplications } = query.data
  const meta: Array<[string, string, boolean]> = [
    [t.department, job.department, true],
    [t.location, job.location, true],
    [t.type, t.employment.get(job.employment_type) ?? job.employment_type, false],
    [t.created, date.format(new Date(job.created_at)), false],
    [t.updated, date.format(new Date(job.updated_at)), false]
  ]
  const stageCounts = STAGE_ORDER.filter((stage) => (stages[stage] ?? 0) > 0)
  return (
    <div className="space-y-6 p-4 sm:p-5" data-job-detail={job.id}>
      {back}
      <header className="flex min-w-0 flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h2
            ref={headingRef}
            tabIndex={-1}
            dir="auto"
            className="bidi-plaintext text-2xl font-semibold wrap-anywhere outline-none"
          >
            <bdi>{job.title}</bdi>
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <span
              className={cn(
                'rounded-full px-2.5 py-1 text-xs font-semibold',
                job.status === 'published'
                  ? 'bg-status-ok-soft text-status-ok'
                  : 'bg-muted text-muted-foreground'
              )}
            >
              {statusLabel(job.status)}
            </span>
            {job.department && <bdi>{job.department}</bdi>}
            {job.location && (
              <span className="inline-flex min-w-0 items-center gap-1">
                <MapPinIcon className="size-3.5 shrink-0" aria-hidden />
                <bdi>{job.location}</bdi>
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={busy}
            className={button}
            onClick={() => onEdit(job)}
          >
            {t.edit}
          </Button>
          {job.status !== 'closed' && (
            <Button
              type="button"
              disabled={busy}
              className={button}
              onClick={() => onAddCandidate(job.id)}
            >
              {t.addCandidate}
            </Button>
          )}
          {job.status === 'published' && (
            <a
              target="_blank"
              rel="noopener noreferrer"
              className={button}
              href={`/careers/${encodeURIComponent(workspaceSlug)}?page=${job.public_page}#job-${encodeURIComponent(job.id)}`}
            >
              {t.viewPublic} <ArrowUpRightIcon className="size-3.5" aria-hidden />
            </a>
          )}
          {job.status !== 'closed' && (
            <Button
              type="button"
              disabled={busy}
              className={button}
              onClick={() =>
                onStatus(job.id, job.status === 'published' ? 'draft' : 'published')
              }
            >
              {job.status === 'published' ? t.unpublish : t.publish}
            </Button>
          )}
          {job.status === 'closed' ? (
            <Button
              type="button"
              disabled={busy}
              className={button}
              onClick={() => onStatus(job.id, 'draft')}
            >
              {t.reopen}
            </Button>
          ) : (
            <Button
              type="button"
              disabled={busy}
              variant="ghost"
              className="min-h-10 text-destructive hover:text-destructive"
              onClick={() => onStatus(job.id, 'closed')}
            >
              {t.close}
            </Button>
          )}
        </div>
      </header>

      <JobShare workspaceSlug={workspaceSlug} actorId={actorId} job={job} ar={ar} />
      <JobWorkflow
        workspaceSlug={workspaceSlug}
        actorId={actorId}
        jobId={job.id}
        ar={ar}
        stageLabel={stageLabel}
      />

      <JobCriteria
        workspaceSlug={workspaceSlug}
        actorId={actorId}
        jobId={job.id}
        ar={ar}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <section aria-labelledby="job-pipeline-title">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h3 id="job-pipeline-title" className="text-lg font-semibold">
                {t.pipeline}
              </h3>
              <span className="text-sm text-muted-foreground">
                {t.total} ·{' '}
                <span className="tabular-nums">{number(job.application_count)}</span>
              </span>
            </div>
            {stageCounts.length ? (
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {stageCounts.map((stage) => (
                  <li
                    key={stage}
                    className="rounded-xl border border-border bg-background/60 px-3 py-2"
                  >
                    <span className="block text-xs text-muted-foreground">
                      {stageLabel(stage)}
                    </span>
                    <span className="block text-xl font-semibold tabular-nums">
                      {number(stages[stage] ?? 0)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{t.pipelineEmpty}</p>
            )}
          </section>
          {applications.length > 0 && (
            <section aria-labelledby="job-recent-title">
              <h3 id="job-recent-title" className="mb-3 text-lg font-semibold">
                {t.recent}
              </h3>
              <ul className="divide-y divide-border rounded-xl border border-border">
                {applications.map((app) => (
                  <li key={app.id}>
                    <Button
                      type="button"
                      variant="ghost"
                      aria-label={t.openProfile(app.full_name)}
                      data-profile-trigger={app.id}
                      onClick={() =>
                        onOpenProfile(
                          app.id,
                          applications.map((row) => ({
                            id: row.id,
                            name: row.full_name
                          }))
                        )
                      }
                      className="h-auto min-h-11 w-full min-w-0 justify-between gap-3 rounded-none px-3 py-2 text-start font-normal"
                    >
                      <bdi className="min-w-0 truncate font-medium">
                        {app.full_name}
                      </bdi>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {stageLabel(app.stage)} ·{' '}
                        {date.format(new Date(app.created_at))}
                      </span>
                    </Button>
                  </li>
                ))}
              </ul>
              {moreApplications && (
                <p className="mt-2 text-xs text-muted-foreground">{t.more}</p>
              )}
            </section>
          )}
          <section aria-labelledby="job-description-title">
            <h3 id="job-description-title" className="mb-2 text-lg font-semibold">
              {t.description}
            </h3>
            {job.description ? (
              <p
                dir="auto"
                className="whitespace-pre-line text-sm leading-relaxed wrap-anywhere"
              >
                {job.description}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">{t.noDescription}</p>
            )}
          </section>
        </div>
        <JobDetails title={t.details} meta={meta} />
      </div>
    </div>
  )
}

/** Label, value and whether the value is user text that needs isolation. */
function JobDetails({
  title,
  meta
}: {
  title: string
  meta: Array<[string, string, boolean]>
}) {
  return (
    <section aria-labelledby="job-details-title" className="min-w-0">
      <h3 id="job-details-title" className="mb-2 text-lg font-semibold">
        {title}
      </h3>
      <dl className="divide-y divide-border rounded-xl border border-border text-sm">
        {meta.map(([label, value, user]) =>
          value ? (
            <div key={label} className="flex min-w-0 justify-between gap-3 px-3 py-2">
              <dt className="shrink-0 text-muted-foreground">{label}</dt>
              <dd className="min-w-0 text-end wrap-anywhere">
                {user ? <bdi>{value}</bdi> : value}
              </dd>
            </div>
          ) : null
        )}
      </dl>
    </section>
  )
}
