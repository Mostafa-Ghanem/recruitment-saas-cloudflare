import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { type Interview } from '@/lib/server/interviews'
import { viewerTimeZone } from '@/lib/viewer-time-zone'
import { InterviewAttendance } from './interview-attendance'
import { type InterviewRequest } from './interview-dialog'
import { interviewHours } from './interview-time'
import { type InterviewWords } from './interview-words'

/**
 * One interview: its time for the viewer, and in its own zone when that reads
 * differently, who attends, and what a recruiter can change.
 */
export function InterviewCard({
  interview,
  ar,
  t,
  hoursOnly = false,
  attendance,
  onAsk,
  onOpen
}: {
  interview: Interview
  ar: boolean
  t: InterviewWords
  /** Under a day heading the date is already said. */
  hoursOnly?: boolean
  /** Whose attendance is recorded here; absent for viewers who cannot. */
  attendance?: { workspaceSlug: string; applicationId: string | null } | undefined
  /** Absent for viewers who cannot change interviews. */
  onAsk?: ((request: InterviewRequest) => void) | undefined
  /** Absent inside the candidate's own profile. */
  onOpen?: ((applicationId: string) => void) | undefined
}) {
  const viewerZone = viewerTimeZone()
  const mine = interviewHours(interview, viewerZone, ar)
  const there = interviewHours(interview, interview.timeZone, ar)
  const names = interview.participants
    .map((person) => person.name)
    .join(ar ? '، ' : ', ')
  const count = interview.participants.length
  // Once someone's attendance is recorded, the interview stays as it happened.
  const recorded = interview.participants.some((person) => person.attended !== null)
  function number(value: number) {
    return value.toLocaleString(ar ? 'ar-EG' : 'en')
  }
  return (
    <article
      data-interview={interview.id}
      className="grid min-w-0 gap-1.5 rounded-xl border border-border bg-card p-3 text-sm wrap-anywhere"
    >
      <p className="font-medium">
        <time dateTime={interview.startsAt}>
          {hoursOnly ? interviewHours(interview, viewerZone, ar, true) : mine}
        </time>
      </p>
      {mine !== there && (
        <p data-interview-zone className="text-xs text-muted-foreground">
          {there} {t.inZone} <bdi>{interview.timeZone}</bdi>
        </p>
      )}
      {onOpen ? (
        <ul className="grid gap-0.5">
          {interview.participants.map((person) => (
            <li key={person.applicationId}>
              <Button
                type="button"
                variant="link"
                className="h-auto min-h-6 max-w-full whitespace-normal p-0 text-start font-semibold text-foreground"
                aria-label={t.open(person.name)}
                data-profile-trigger={person.applicationId}
                onClick={() => onOpen(person.applicationId)}
              >
                <bdi>{person.name}</bdi>
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        count > 1 && (
          <p>
            <bdi>{names}</bdi>
          </p>
        )
      )}
      {onOpen && (
        <p className="text-muted-foreground">
          <bdi>{interview.jobTitle}</bdi>
        </p>
      )}
      <p className="flex flex-wrap gap-1.5">
        {interview.state === 'cancelled' && <Badge variant="warn">{t.cancelled}</Badge>}
        <Badge variant="neutral">{t.round(number(interview.round))}</Badge>
        {count > 1 && <Badge variant="info">{t.group(number(count))}</Badge>}
        <Badge variant="outline">{t.modes[interview.mode]}</Badge>
      </p>
      <p className="text-muted-foreground">
        {interview.interviewers.length ? (
          <>
            {t.interviewers}:{' '}
            <bdi>
              {interview.interviewers
                .map((member) => member.name)
                .join(ar ? '، ' : ', ')}
            </bdi>
          </>
        ) : (
          t.noInterviewer
        )}
      </p>
      {interview.details && (
        <p dir="auto" className="whitespace-pre-wrap">
          {interview.details}
        </p>
      )}
      {attendance &&
        interview.state === 'scheduled' &&
        interview.participants.flatMap((person) =>
          attendance.applicationId === null ||
          attendance.applicationId === person.applicationId
            ? [
                <InterviewAttendance
                  key={person.applicationId}
                  workspaceSlug={attendance.workspaceSlug}
                  interview={interview}
                  person={person}
                  named={count > 1}
                  ar={ar}
                />
              ]
            : []
        )}
      {onAsk && interview.state === 'scheduled' && !recorded && (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="xs"
            className="h-auto min-h-8 max-w-full whitespace-normal"
            aria-label={t.editNamed(names)}
            onClick={() => onAsk({ kind: 'edit', interview })}
          >
            {t.edit}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="h-auto min-h-8 max-w-full whitespace-normal"
            aria-label={t.cancelNamed(names)}
            onClick={() => onAsk({ kind: 'cancel', interview })}
          >
            {t.cancel}
          </Button>
        </div>
      )}
    </article>
  )
}
