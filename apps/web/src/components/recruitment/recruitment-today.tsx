import { useQuery } from '@tanstack/react-query'
import {
  AlarmClockIcon,
  CalendarClockIcon,
  ClipboardCheckIcon,
  ListTodoIcon,
  UserRoundCheckIcon
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { loadRecruitmentTodayServerFn } from '@/lib/server/recruitment-today'
import { cn } from '@/lib/utils'
import { viewerTimeZone } from '@/lib/viewer-time-zone'

// The calendar day is already in the viewer's zone; format it as a plain date.
const dayFormats = {
  ar: new Intl.DateTimeFormat('ar-u-ca-gregory', {
    dateStyle: 'full',
    timeZone: 'UTC'
  }),
  en: new Intl.DateTimeFormat('en', { dateStyle: 'full', timeZone: 'UTC' })
}

export type TodayMetric = 'interviews' | 'evaluations' | 'approvals' | 'overdue' | 'due'

const copy = {
  ar: {
    title: 'اليوم',
    zone: 'التوقيت',
    interviews: 'مقابلات اليوم',
    evaluations: 'تقييمات مطلوبة',
    approvals: 'تعيينات بانتظار الاعتماد',
    overdue: 'متابعات متأخرة',
    due: 'متابعات اليوم',
    loading: 'جارٍ تحميل أعمال اليوم…',
    failed: 'تعذر تحميل أعمال اليوم.',
    retry: 'إعادة المحاولة',
    empty: 'لا مقابلات ولا مهام معلقة اليوم.',
    open: 'افتح القائمة'
  },
  en: {
    title: 'Today',
    zone: 'Time zone',
    interviews: "Today's interviews",
    evaluations: 'Pending evaluations',
    approvals: 'Hires awaiting approval',
    overdue: 'Overdue follow-ups',
    due: 'Follow-ups due today',
    loading: "Loading today's work…",
    failed: "Could not load today's work.",
    retry: 'Retry',
    empty: 'No interviews or pending tasks today.',
    open: 'Open the list'
  }
} as const

const icons = {
  interviews: CalendarClockIcon,
  evaluations: ClipboardCheckIcon,
  approvals: UserRoundCheckIcon,
  overdue: AlarmClockIcon,
  due: ListTodoIcon
}

export function RecruitmentToday({
  workspaceSlug,
  actorId,
  ar,
  onOpen
}: {
  workspaceSlug: string
  actorId: string
  ar: boolean
  onOpen: (metric: TodayMetric) => void
}) {
  const t = copy[ar ? 'ar' : 'en']
  const today = useQuery({
    queryKey: ['recruitment-today', actorId, workspaceSlug],
    retry: false,
    queryFn: () =>
      loadRecruitmentTodayServerFn({
        data: { workspaceSlug, timeZone: viewerTimeZone() }
      })
  })
  const metrics = today.data
    ? (
        [
          ['overdue', today.data.metrics.overdueFollowUps],
          ['due', today.data.metrics.dueFollowUps],
          ['interviews', today.data.metrics.interviewsToday],
          ['evaluations', today.data.metrics.pendingEvaluations],
          ['approvals', today.data.metrics.pendingApprovals]
        ] as const
      ).flatMap(([metric, count]) => (count === null ? [] : [{ metric, count }]))
    : []
  // A role without any Today metric gets no empty panel.
  if (today.isSuccess && metrics.length === 0) {
    return null
  }
  const dayLabel = today.data
    ? dayFormats[ar ? 'ar' : 'en'].format(new Date(`${today.data.day}T12:00:00Z`))
    : ''
  return (
    <section
      aria-labelledby="ats-today-title"
      aria-busy={today.isPending}
      dir={ar ? 'rtl' : 'ltr'}
      className="rounded-2xl border border-border bg-card p-5 sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="ats-today-title" className="text-2xl font-semibold">
          {t.title}
        </h2>
        {today.data && (
          <p className="text-xs text-muted-foreground">
            {dayLabel} · {t.zone} <bdi dir="ltr">{today.data.timeZone}</bdi>
          </p>
        )}
      </div>
      {today.isPending && (
        <div className="grid gap-3 sm:grid-cols-3">
          <output className="sr-only">{t.loading}</output>
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-20 rounded-xl" />
          ))}
        </div>
      )}
      {today.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
          {t.failed}
          <Button type="button" variant="outline" onClick={() => void today.refetch()}>
            {t.retry}
          </Button>
        </div>
      )}
      {today.isSuccess && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {metrics.map(({ metric, count }) => {
              const Icon = icons[metric]
              return (
                <Button
                  key={metric}
                  type="button"
                  variant="outline"
                  data-metric={metric}
                  aria-label={`${t[metric]}: ${count}. ${t.open}`}
                  className="h-auto min-h-16 min-w-0 max-md:h-auto justify-between gap-3 whitespace-normal rounded-xl border-border bg-background/60 px-4 py-3 text-start hover:border-primary/50 sm:min-h-20"
                  onClick={() => onOpen(metric)}
                >
                  <span className="grid gap-1">
                    <span className="text-sm text-muted-foreground">{t[metric]}</span>
                    <span
                      className={cn(
                        'text-2xl font-bold tabular-nums',
                        count > 0 && 'text-primary-ink',
                        count > 0 && metric === 'overdue' && 'text-destructive'
                      )}
                    >
                      {count}
                    </span>
                    {metric === 'interviews' && today.data.nextInterview && (
                      <span className="text-xs text-secondary-foreground">
                        {ar ? 'المقابلة القادمة' : 'Next interview'}{' '}
                        <time dateTime={today.data.nextInterview}>
                          {new Date(today.data.nextInterview).toLocaleTimeString(
                            ar ? 'ar-EG' : 'en',
                            { timeStyle: 'short', timeZone: today.data.timeZone }
                          )}
                        </time>
                      </span>
                    )}
                  </span>
                  <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                </Button>
              )
            })}
          </div>
          {metrics.every(({ count }) => count === 0) && (
            <p className="mt-3 text-sm text-muted-foreground">{t.empty}</p>
          )}
        </>
      )}
    </section>
  )
}
