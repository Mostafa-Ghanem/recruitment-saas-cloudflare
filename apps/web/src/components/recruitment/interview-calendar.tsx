import { useState } from 'react'
import { ClientOnly } from '@tanstack/react-router'
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { type Interview } from '@/lib/server/interviews'
import { viewerTimeZone } from '@/lib/viewer-time-zone'
import { InterviewCard } from './interview-card'
import { InterviewDialog, type InterviewRequest } from './interview-dialog'
import {
  calendarDay,
  shiftDay,
  wallTime,
  weekStart,
  zonedInterviewTime
} from './interview-time'
import { interviewWords } from './interview-words'
import { useInterviews } from './use-interviews'

const WEEK = [0, 1, 2, 3, 4, 5, 6]

type Props = {
  workspaceSlug: string
  actorId: string
  ar: boolean
  onOpen: (applicationId: string) => void
}

/**
 * Interviews by day in the viewer's zone: a day, or a week as columns on wide
 * screens and as an agenda of the days that have interviews on narrow ones.
 * The zone is only known in the browser, so nothing is rendered on the server.
 */
export function InterviewCalendar(props: Props) {
  return (
    <ClientOnly>
      <Calendar {...props} />
    </ClientOnly>
  )
}

function Calendar({ workspaceSlug, actorId, ar, onOpen }: Props) {
  const t = interviewWords[ar ? 'ar' : 'en']
  const timeZone = viewerTimeZone()
  const [week, setWeek] = useState(true)
  const [anchor, setAnchor] = useState(() => calendarDay(timeZone))
  const [request, setRequest] = useState<InterviewRequest | null>(null)
  const today = calendarDay(timeZone)
  const first = week ? weekStart(anchor) : anchor
  const days = (week ? WEEK : [0]).map((offset) => shiftDay(first, offset))
  const after = shiftDay(first, days.length)
  // Midnight in the viewer's zone, so a day with a DST change keeps its hours.
  const query = useInterviews(workspaceSlug, actorId, {
    from: zonedInterviewTime(`${first}T00:00`, timeZone) ?? '',
    to: zonedInterviewTime(`${after}T00:00`, timeZone) ?? ''
  })
  const byDay = new Map<string, Array<Interview>>()
  for (const interview of query.data?.interviews ?? []) {
    // One that began the evening before is listed on the first day shown.
    const started = wallTime(interview.startsAt, timeZone).slice(0, 10)
    const day = started < first ? first : started
    byDay.set(day, [...(byDay.get(day) ?? []), interview])
  }
  function dayName(day: string) {
    return new Date(`${day}T00:00:00Z`).toLocaleDateString(ar ? 'ar' : 'en', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC'
    })
  }
  const Previous = ar ? ChevronRightIcon : ChevronLeftIcon
  const Next = ar ? ChevronLeftIcon : ChevronRightIcon
  return (
    <section
      aria-labelledby="interview-calendar-title"
      dir={ar ? 'rtl' : 'ltr'}
      className="grid min-w-0 gap-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="interview-calendar-title" className="me-auto font-semibold">
          {t.calendar}
        </h2>
        {query.data?.canManage && (
          <Button
            type="button"
            onClick={() =>
              setRequest({ kind: 'book', jobId: null, applicationId: null })
            }
          >
            {t.book}
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={t.previous}
          onClick={() => setAnchor(shiftDay(anchor, week ? -7 : -1))}
        >
          <Previous />
        </Button>
        <Button type="button" variant="outline" onClick={() => setAnchor(today)}>
          {t.today}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={t.next}
          onClick={() => setAnchor(shiftDay(anchor, week ? 7 : 1))}
        >
          <Next />
        </Button>
        <fieldset className="ms-auto inline-flex gap-1">
          <legend className="sr-only">{t.view}</legend>
          {[true, false].map((value) => (
            <Button
              key={String(value)}
              type="button"
              variant={week === value ? 'default' : 'outline'}
              aria-pressed={week === value}
              onClick={() => setWeek(value)}
            >
              {value ? t.week : t.day}
            </Button>
          ))}
        </fieldset>
      </div>
      <p aria-live="polite" className="text-sm text-muted-foreground">
        {dayName(first)}
        {week && ` – ${dayName(shiftDay(first, 6))}`} · <bdi>{timeZone}</bdi>
      </p>
      {query.isPending && <output>{t.loading}</output>}
      {query.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-2">
          {t.loadFailed}
          <Button type="button" variant="outline" onClick={() => void query.refetch()}>
            {t.retry}
          </Button>
        </div>
      )}
      {query.data && byDay.size === 0 && <p>{t.noneInRange}</p>}
      {query.data && (
        <ol className={cn('grid min-w-0 gap-4', week && 'xl:grid-cols-7 xl:gap-2')}>
          {days.map((day) => {
            const interviews = byDay.get(day) ?? []
            return (
              <li
                key={day}
                data-day={day}
                className={cn(
                  'min-w-0 content-start gap-2 xl:grid',
                  interviews.length ? 'grid' : 'hidden'
                )}
              >
                <h3
                  className={cn(
                    'text-sm font-medium',
                    day === today && 'text-primary-ink'
                  )}
                >
                  {dayName(day)}
                  {day === today && ` · ${t.today}`}
                </h3>
                {interviews.map((interview) => (
                  <InterviewCard
                    key={interview.id}
                    interview={interview}
                    ar={ar}
                    t={t}
                    hoursOnly
                    attendance={
                      query.data.canManage
                        ? { workspaceSlug, applicationId: null }
                        : undefined
                    }
                    onAsk={query.data.canManage ? setRequest : undefined}
                    onOpen={onOpen}
                  />
                ))}
              </li>
            )
          })}
        </ol>
      )}
      <InterviewDialog
        workspaceSlug={workspaceSlug}
        request={request}
        ar={ar}
        onClose={() => setRequest(null)}
      />
    </section>
  )
}
