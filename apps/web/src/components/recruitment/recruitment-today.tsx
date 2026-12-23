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
import { authClient } from '@/lib/auth-client'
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
    morning: 'صباح الخير',
    evening: 'مساء الخير',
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
    clear: 'لا شيء يحتاج إجراءك الآن.',
    action: 'يحتاج إجراءك',
    counts: 'أرقام اليوم',
    open: 'افتح القائمة',
    next: 'المقابلة القادمة',
    items: {
      approval: ['بانتظار اعتمادك', 'راجع الاعتماد'],
      overdue: ['متابعة متأخرة', 'تابع'],
      evaluation: ['تقييم مطلوب', 'قيّم'],
      interview: ['مقابلة اليوم', 'جهّز المقابلة'],
      due: ['متابعة اليوم', 'تابع'],
      new: ['طلب جديد', 'راجع الطلب']
    }
  },
  en: {
    title: 'Today',
    morning: 'Good morning',
    evening: 'Good evening',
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
    clear: 'Nothing needs your action right now.',
    action: 'Needs your action',
    counts: "Today's numbers",
    open: 'Open the list',
    next: 'Next interview',
    items: {
      approval: ['Awaiting your approval', 'Review approval'],
      overdue: ['Follow-up overdue', 'Follow up'],
      evaluation: ['Evaluation owed', 'Evaluate'],
      interview: ['Interview today', 'Prepare'],
      due: ['Follow-up due today', 'Follow up'],
      new: ['New application', 'Review']
    }
  }
} as const

const icons = {
  interviews: CalendarClockIcon,
  evaluations: ClipboardCheckIcon,
  approvals: UserRoundCheckIcon,
  overdue: AlarmClockIcon,
  due: ListTodoIcon
}

/** A count the dashboard already holds, shown in the same strip. */
export type TodayCount = { label: string; count: number; onSelect: () => void }

const noCounts: ReadonlyArray<TodayCount> = []

const stripClasses =
  'h-auto min-h-11 max-md:h-auto min-w-0 max-w-full shrink flex-wrap justify-start gap-2 whitespace-normal rounded-md px-2.5 py-1.5 text-start text-sm font-normal'

export function RecruitmentToday({
  workspaceSlug,
  actorId,
  ar,
  onOpen,
  overview,
  more = noCounts
}: {
  workspaceSlug: string
  actorId: string
  ar: boolean
  onOpen: (metric: TodayMetric) => void
  /** The Today page itself: greeting and the list of waiting applications. */
  overview?: { onOpenItem: (applicationId: string) => void } | undefined
  more?: ReadonlyArray<TodayCount>
}) {
  const t = copy[ar ? 'ar' : 'en']
  const session = authClient.useSession()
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
  const name = session.data?.user.name
  const hello = (today.data?.hour ?? 0) < 12 ? t.morning : t.evening
  const greeting = name ? `${hello}${ar ? '،' : ','} ${name}` : hello
  const items = today.data?.items ?? []
  return (
    <section
      aria-labelledby="ats-today-title"
      aria-busy={today.isPending}
      dir={ar ? 'rtl' : 'ltr'}
      className="grid min-w-0 gap-4"
    >
      <header className="grid gap-1">
        {overview && today.data && (
          <p className="text-2xl font-semibold bidi-plaintext">{greeting}</p>
        )}
        <div className="flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
          <h2 id="ats-today-title" className="font-medium">
            {t.title}
          </h2>
          {today.data && (
            <p>
              {dayLabel} · {t.zone} <bdi dir="ltr">{today.data.timeZone}</bdi>
            </p>
          )}
        </div>
      </header>
      {today.isPending && (
        <div className="grid gap-2">
          <output className="sr-only">{t.loading}</output>
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-12" />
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
      {overview && today.isSuccess && (
        <div className="min-w-0 rounded-lg border border-border bg-card">
          <h3 className="border-b border-border px-4 py-2.5 text-sm font-semibold">
            {t.action}
          </h3>
          {items.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">
              {metrics.every(({ count }) => count === 0) ? t.empty : t.clear}
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {items.map((item) => {
                const [reason, verb] = t.items[item.kind]
                return (
                  <li
                    key={item.applicationId}
                    className="flex items-center gap-3 px-4 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        <bdi>{item.name}</bdi>
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        <span
                          className={cn(item.kind === 'overdue' && 'text-destructive')}
                        >
                          {reason}
                        </span>{' '}
                        · <bdi>{item.jobTitle}</bdi>
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11 shrink-0 sm:min-h-8"
                      aria-label={`${verb}: ${item.name}`}
                      onClick={() =>
                        item.kind === 'approval'
                          ? onOpen('approvals')
                          : overview.onOpenItem(item.applicationId)
                      }
                    >
                      {verb}
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
      <ul
        aria-label={t.counts}
        className="flex flex-wrap gap-1 border-y border-border py-1"
      >
        {metrics.map(({ metric, count }) => {
          const Icon = icons[metric]
          return (
            <li key={metric} className="flex min-w-0">
              <Button
                type="button"
                variant="ghost"
                data-metric={metric}
                aria-label={`${t[metric]}: ${count}. ${t.open}`}
                className={stripClasses}
                onClick={() => onOpen(metric)}
              >
                <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <span className="text-muted-foreground">{t[metric]}</span>
                <span
                  data-count
                  className={cn(
                    'font-semibold tabular-nums',
                    count > 0 && metric === 'overdue' && 'text-destructive'
                  )}
                >
                  {count}
                </span>
                {metric === 'interviews' && today.data?.nextInterview && (
                  <span className="text-xs text-muted-foreground">
                    {t.next}{' '}
                    <time dateTime={today.data.nextInterview}>
                      {new Date(today.data.nextInterview).toLocaleTimeString(
                        ar ? 'ar-EG' : 'en',
                        { timeStyle: 'short', timeZone: today.data.timeZone }
                      )}
                    </time>
                  </span>
                )}
              </Button>
            </li>
          )
        })}
        {more.map((item) => (
          <li key={item.label} className="flex min-w-0">
            <Button
              type="button"
              variant="ghost"
              className={stripClasses}
              onClick={item.onSelect}
            >
              <span className="text-muted-foreground">{item.label}</span>
              <span className="font-semibold tabular-nums">{item.count}</span>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}
