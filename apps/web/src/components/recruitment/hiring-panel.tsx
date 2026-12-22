import { ShareOffer } from './offer-sharing'
import { useId, useState, type SyntheticEvent } from 'react'
import { ChevronDownIcon } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'
import {
  addHiringActivity,
  loadHiringActivities,
  type HiringActivity
} from '@/lib/server/hiring'
import { loadCriteriaServerFn } from '@/lib/server/evaluations'
import { viewerTimeZone } from '@/lib/viewer-time-zone'
import { EvaluationFields } from './evaluation-fields'
import { criteriaLine, readEvaluation } from './evaluation-form'
import { InterviewSection } from './interview-section'
import { interviewWords } from './interview-words'

const kinds = ['note', 'feedback', 'offer', 'handoff'] as const
const statuses = ['draft', 'sent', 'accepted', 'declined'] as const
type Kind = (typeof kinds)[number]
type Props = {
  applicationId: string
  workspaceSlug: string
  actorId: string
  jobId: string
  ar: boolean
  stage: string
  email?: string
}

export function HiringPanel({
  applicationId,
  workspaceSlug,
  actorId,
  jobId,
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
  // A colleague may change the job's criteria; a refused save reloads them.
  const criteriaQuery = useQuery({
    queryKey: ['application-criteria', actorId, workspaceSlug, applicationId],
    enabled: open && kind === 'feedback',
    retry: false,
    queryFn: () =>
      loadCriteriaServerFn({ data: { workspaceSlug, about: { applicationId } } })
  })
  const criteria = criteriaQuery.data?.labels ?? []
  const handedOff = activities?.some((item) => item.kind === 'handoff')
  const blocked = kind === 'handoff' && (handedOff || stage !== 'hired')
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
    const details = detailsValue instanceof File ? '' : (detailsValue ?? '').trim()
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
          ...(kind === 'feedback'
            ? readEvaluation(fields, criteria)
            : { score: 0, criteria: [], details }),
          offerStatus: offerStatus ?? ''
        }
      })
    } catch {
      setBusy(false)
      setMessage('failed')
      void criteriaQuery.refetch()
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
            <InterviewSection
              workspaceSlug={workspaceSlug}
              actorId={actorId}
              application={{ id: applicationId, jobId, stage }}
              email={email}
              ar={ar}
            />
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
                    {kind === 'feedback' && criteriaQuery.isSuccess && (
                      <EvaluationFields labels={criteria} ar={ar} />
                    )}
                    {kind === 'feedback' && criteriaQuery.isError && (
                      <p role="alert">
                        {ar ? 'تعذر تحميل المعايير.' : 'Could not load the criteria.'}
                      </p>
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
                        {kind !== 'feedback' && (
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
                          </>
                        )}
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
                          disabled={
                            busy || (kind === 'feedback' && !criteriaQuery.isSuccess)
                          }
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
  labels: Record<HiringActivity['kind'] | (typeof statuses)[number], string>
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
              {item.interviewEvent && (
                <span>
                  {interviewWords[ar ? 'ar' : 'en'].events[item.interviewEvent]}
                </span>
              )}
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
            {item.criteria.length > 0 && (
              <p dir="auto">{criteriaLine(item.criteria)}</p>
            )}
            {item.details && (
              <p dir="auto" className="whitespace-pre-wrap wrap-anywhere">
                {item.details}
              </p>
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
