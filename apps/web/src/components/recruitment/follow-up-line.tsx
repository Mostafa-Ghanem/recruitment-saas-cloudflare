import { type RecruitmentApplication } from '@/lib/server/recruitment'
import { followUpWords, formatDay } from './follow-up-words'

/** The open follow-up of a candidate in the list: what, when and who. */
export function FollowUpLine({
  app,
  ar
}: {
  app: RecruitmentApplication
  ar: boolean
}) {
  const t = followUpWords[ar ? 'ar' : 'en']
  if (!app.follow_up_action || !app.follow_up_due) {
    return null
  }
  return (
    <p className="mt-1 text-xs text-secondary-foreground" data-follow-up={app.id}>
      {t.title}: <bdi dir="auto">{app.follow_up_action}</bdi> ·{' '}
      <time dateTime={app.follow_up_due}>{formatDay(app.follow_up_due, ar)}</time> ·{' '}
      <bdi dir="auto">{app.follow_up_owner ?? t.unassigned}</bdi>
    </p>
  )
}
