import { ShareOffer, InterviewInvite } from './offer-sharing'
import { useId, useState, type SyntheticEvent } from 'react'
import { ChevronDownIcon } from 'lucide-react'
import { DateTime, Option } from 'effect'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'
import {
  addHiringActivity,
  loadHiringActivities,
  type HiringActivity
} from '@/lib/server/hiring'
import { viewerTimeZone } from '@/lib/viewer-time-zone'

/**
 * Reads a `datetime-local` value as wall-clock time in the viewer's account
 * zone, the same zone the Today window uses, and returns the UTC instant.
 */
function zonedInterviewTime(value: string, timeZone: string) {
  const wall = DateTime.make(`${value}Z`)
  if (Option.isNone(wall)) {
    return null
  }
  const zoned = DateTime.makeZoned(wall.value, {
    timeZone,
    adjustForTimeZone: true,
    disambiguation: 'compatible'
  })
  return Option.isNone(zoned)
    ? null
    : new Date(DateTime.toEpochMillis(zoned.value)).toISOString()
}

const kinds = ['note', 'interview', 'feedback', 'offer', 'handoff'] as const
const statuses = ['draft', 'sent', 'accepted', 'declined'] as const
type Kind = (typeof kinds)[number]
type Props = {
  applicationId: string
  workspaceSlug: string
  ar: boolean
  stage?: string
  email?: string
}

export function HiringPanel({
  applicationId,
  workspaceSlug,
  ar,
  stage,
  email = ''
}: Props) {
  const id = useId()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [activities, setActivities] = useState<Array<HiringActivity>>()
  const [kind, setKind] = useState<Kind>('note')
  const [message, setMessage] = useState<'saved' | 'failed' | 'empty' | null>(null)
  const labels = {
    note: ar ? 'ملاحظة' : 'Note',
    interview: ar ? 'مقابلة' : 'Interview',
    feedback: ar ? 'تقييم' : 'Feedback',
    offer: ar ? 'عرض وظيفي' : 'Offer',
    handoff: ar ? 'إحالة للموارد البشرية' : 'HR handoff',
    draft: ar ? 'مسودة' : 'Draft',
    sent: ar ? 'تم الإرسال' : 'Sent',
    accepted: ar ? 'مقبول' : 'Accepted',
    declined: ar ? 'مرفوض' : 'Declined'
  }
  const handedOff = activities?.some((item) => item.kind === 'handoff')
  const blocked = kind === 'handoff' && (handedOff || (stage && stage !== 'hired'))
  const scope = { workspaceSlug, applicationId }

  const saveLabel = ar ? 'حفظ' : 'Save'
  const detailsLabel = ar ? 'التفاصيل' : 'Details'
  const optionalLabel = ar ? 'تفاصيل اختيارية' : 'Optional details'
  function handoffGuidance() {
    if (handedOff) {
      return ar ? 'تمت إحالة هذا الطلب بالفعل.' : 'Already referred to HR.'
    }
    if (blocked) {
      return ar ? 'غيّر المرحلة إلى «تم التوظيف» أولًا.' : 'Move to Hired first.'
    }
    return ar
      ? 'ستتم إحالة الطلب لمراجعة الموارد البشرية.'
      : 'Mark as pending HR review.'
  }

  async function refresh() {
    setBusy(true)
    setActivities(undefined)
    // oxlint-disable-next-line effect/noTryCatch -- keep a failed read distinct from a failed write
    try {
      setActivities(await loadHiringActivities({ data: scope }))
    } catch {
      setActivities(undefined)
    } finally {
      setBusy(false)
    }
  }

  async function save(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || blocked) {
      return
    }
    const form = event.currentTarget
    const fields = new FormData(form)
    const detailsValue = fields.get('details')
    const scheduled = fields.get('scheduledAt')
    const details = detailsValue instanceof File ? '' : (detailsValue ?? '').trim()
    const scheduledAt =
      kind === 'interview' && scheduled && !(scheduled instanceof File)
        ? zonedInterviewTime(scheduled, viewerTimeZone())
        : null
    if (kind === 'interview' && !scheduledAt) {
      setMessage('empty')
      return
    }
    if (!details && kind !== 'handoff') {
      setMessage('empty')
      return
    }
    const offerStatus = statuses.find((status) => status === fields.get('offerStatus'))
    setBusy(true)
    setMessage(null)
    // oxlint-disable-next-line effect/noTryCatch -- preserve the form and hide server diagnostics
    try {
      await addHiringActivity({
        data: {
          ...scope,
          kind,
          details,
          scheduledAt: scheduledAt ?? '',
          score: Number(fields.get('score')),
          offerStatus: offerStatus ?? ''
        }
      })
    } catch {
      setBusy(false)
      setMessage('failed')
      return
    }
    form.reset()
    setKind('note')
    setMessage('saved')
    // Today counts and the lists they open must change together.
    for (const queryKey of [
      ['recruitment-today'],
      ['recruitment-browser'],
      ['pending-hires'],
      ['candidate-profile']
    ]) {
      void queryClient.invalidateQueries({ queryKey })
    }
    await refresh()
  }

  return (
    <div className="w-full min-w-0 text-start text-sm" dir={ar ? 'rtl' : 'ltr'}>
      <Button
        type="button"
        variant="ghost"
        size="xs"
        aria-expanded={open}
        aria-controls={id}
        disabled={busy}
        onClick={() => {
          if (!open) {
            setMessage(null)
            void refresh()
          }
          setOpen(!open)
        }}
      >
        <ChevronDownIcon aria-hidden className={open ? 'rotate-180' : ''} />
        {ar ? 'متابعة طلب التوظيف' : 'Hiring activity'}
      </Button>
      <div id={id} hidden={!open}>
        {open && (
          <div className="mt-2 grid gap-4 rounded-xl border p-3 sm:p-4">
            <output className="text-muted-foreground empty:hidden">
              {message === 'saved' && (ar ? 'تم الحفظ.' : 'Saved.')}
              {busy && (ar ? ' جارٍ التحديث…' : ' Updating…')}
            </output>
            {!activities && !busy && (
              <div className="flex flex-wrap items-center gap-2" role="alert">
                {ar ? 'تعذر تحميل السجل.' : 'Could not load activity.'}
                <Button type="button" variant="outline" onClick={() => void refresh()}>
                  {ar ? 'إعادة المحاولة' : 'Retry'}
                </Button>
              </div>
            )}
            {activities && (
              <>
                <form onSubmit={(event) => void save(event)}>
                  <fieldset disabled={busy} className="grid min-w-0 gap-3">
                    <legend className="mb-2 font-medium">
                      {ar ? 'إضافة إلى سجل الطلب' : 'Add to application history'}
                    </legend>
                    <div className="flex flex-wrap gap-1.5">
                      {kinds.map((value) => (
                        <Button
                          key={value}
                          type="button"
                          size="xs"
                          aria-pressed={value === kind}
                          variant={value === kind ? 'default' : 'outline'}
                          onClick={() => {
                            setKind(value)
                            setMessage(null)
                          }}
                        >
                          {labels[value]}
                        </Button>
                      ))}
                    </div>
                    {kind === 'interview' && (
                      <>
                        <Label htmlFor={`${id}-date`}>
                          {ar ? 'موعد المقابلة بتوقيت ' : 'Interview time in '}
                          <bdi>{viewerTimeZone()}</bdi>
                        </Label>
                        <Input
                          id={`${id}-date`}
                          type="datetime-local"
                          name="scheduledAt"
                          required
                        />
                      </>
                    )}
                    {kind === 'feedback' && (
                      <>
                        <Label htmlFor={`${id}-score`}>
                          {ar ? 'التقييم من ١ إلى ٥' : 'Score from 1 to 5'}
                        </Label>
                        <Input
                          id={`${id}-score`}
                          name="score"
                          type="number"
                          min={1}
                          max={5}
                          step={1}
                          required
                        />
                      </>
                    )}
                    {kind === 'offer' && (
                      <RadioGroup
                        name="offerStatus"
                        defaultValue="draft"
                        className="flex flex-wrap gap-3"
                        aria-label={ar ? 'حالة العرض' : 'Offer status'}
                      >
                        {statuses.map((status) => (
                          <Label key={status}>
                            <RadioGroupItem value={status} />
                            {labels[status]}
                          </Label>
                        ))}
                      </RadioGroup>
                    )}
                    {kind === 'handoff' ? (
                      <p className="text-muted-foreground">{handoffGuidance()}</p>
                    ) : (
                      <p className="text-muted-foreground">
                        {ar
                          ? 'للاستخدام الداخلي فقط. لن يُرسل أي إشعار للمرشح.'
                          : 'Internal record only. No message will be sent to the candidate.'}
                      </p>
                    )}
                    {!blocked && (
                      <>
                        <Label htmlFor={`${id}-details`}>
                          {kind === 'handoff' ? optionalLabel : detailsLabel}
                        </Label>
                        <Textarea
                          key={kind}
                          id={`${id}-details`}
                          name="details"
                          maxLength={2000}
                          required={kind !== 'handoff'}
                          dir="auto"
                        />
                        {message === 'empty' && (
                          <p role="alert">{ar ? 'أدخل التفاصيل.' : 'Enter details.'}</p>
                        )}
                        {message === 'failed' && (
                          <p role="alert">
                            {ar
                              ? 'تعذر تأكيد الحفظ. راجع السجل قبل المحاولة مجددًا.'
                              : 'Could not confirm save. Check history before retrying.'}
                          </p>
                        )}
                        <Button
                          type="submit"
                          className="justify-self-start"
                          disabled={busy}
                        >
                          {kind === 'handoff' ? labels.handoff : saveLabel}
                        </Button>
                      </>
                    )}
                  </fieldset>
                </form>
                <ActivityList
                  activities={activities}
                  labels={labels}
                  ar={ar}
                  workspaceSlug={workspaceSlug}
                  applicationId={applicationId}
                  email={email}
                  canShare={stage === 'offer'}
                />
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function ActivityList({
  activities,
  labels,
  ar,
  workspaceSlug,
  applicationId,
  email,
  canShare
}: {
  workspaceSlug: string
  applicationId: string
  email: string
  canShare: boolean
  activities: Array<HiringActivity>
  labels: Record<Kind | (typeof statuses)[number], string>
  ar: boolean
}) {
  const latestOffer = activities.find((item) => item.kind === 'offer')
  // Rendered only after the panel opens on the client, so the zone is known.
  const timeZone = viewerTimeZone()
  const dates = {
    format: (date: Date) =>
      date.toLocaleString(ar ? 'ar' : 'en', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone
      })
  }
  if (!activities.length) {
    return (
      <p className="text-muted-foreground">
        {ar ? 'لا توجد أنشطة بعد.' : 'No activity yet.'}
      </p>
    )
  }
  return (
    <ol className="max-h-80 divide-y overflow-y-auto border-t">
      {activities.map((item) => {
        const status = statuses.find((value) => value === item.offerStatus)
        return (
          <li key={item.id} className="grid gap-1 py-3">
            <div className="flex flex-wrap items-baseline gap-2">
              <strong>{labels[item.kind]}</strong>
              {status && <span>{labels[status]}</span>}
              {item.score !== null && <bdi>{item.score}/5</bdi>}
              <time
                dateTime={item.createdAt}
                className="text-muted-foreground ms-auto text-xs"
              >
                {dates.format(new Date(item.createdAt))}
              </time>
            </div>
            {item.scheduledAt && (
              <time dateTime={item.scheduledAt}>
                {ar ? 'الموعد ' : 'Scheduled for '}
                {dates.format(new Date(item.scheduledAt))}
              </time>
            )}
            {item.details && (
              <p dir="auto" className="whitespace-pre-wrap wrap-anywhere">
                {item.details}
              </p>
            )}
            {item.scheduledAt && (
              <InterviewInvite
                ar={ar}
                id={item.id}
                scheduledAt={item.scheduledAt}
                createdAt={item.createdAt}
                email={email}
              />
            )}
            {latestOffer?.id === item.id &&
              (status === 'draft' || status === 'sent') &&
              (canShare ? (
                <ShareOffer
                  workspaceSlug={workspaceSlug}
                  applicationId={applicationId}
                  activityId={item.id}
                  ar={ar}
                  email={email}
                />
              ) : (
                <p>
                  {ar
                    ? 'أولًا انقل الطلب إلى مرحلة العرض لمشاركة رابط الرد.'
                    : 'Move to Offer to share a response link.'}
                </p>
              ))}
          </li>
        )
      })}
    </ol>
  )
}
