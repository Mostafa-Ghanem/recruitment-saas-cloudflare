import { stageActionWords } from './stage-action-words'

const days = {
  ar: new Intl.DateTimeFormat('ar-u-ca-gregory', {
    dateStyle: 'medium',
    timeZone: 'UTC'
  }),
  en: new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' })
}

/** Why an application was rejected, or the date its action was postponed to. */
export function StageEventNote({
  reason,
  note,
  dueOn,
  ar
}: {
  reason: string | null
  note: string
  dueOn: string | null
  ar: boolean
}) {
  const lang = ar ? 'ar' : 'en'
  const t = stageActionWords[lang]
  const labels: Record<string, string> = t.reasons
  if (!reason && !dueOn) {
    return null
  }
  return (
    <p className="w-full text-muted-foreground wrap-anywhere">
      {reason && (labels[reason] ?? reason)}
      {note && (
        <>
          {': '}
          <bdi>{note}</bdi>
        </>
      )}
      {dueOn && (
        <>
          {t.postponed}{' '}
          <time dateTime={dueOn}>
            {days[lang].format(new Date(`${dueOn}T00:00:00Z`))}
          </time>
        </>
      )}
    </p>
  )
}
