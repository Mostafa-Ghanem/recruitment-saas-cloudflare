import { useId, useState, type SyntheticEvent } from 'react'
import { ChevronDownIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'
import { addHiringActivity, loadHiringActivities, type HiringActivity } from '@/lib/server/hiring'

const kinds = ['note', 'interview', 'feedback', 'offer', 'handoff'] as const
const statuses = ['draft', 'sent', 'accepted', 'declined'] as const
type Kind = (typeof kinds)[number]
type Props = {
  applicationId: string
  workspaceSlug: string
  ar: boolean
  stage?: string
}

export function HiringPanel({ applicationId, workspaceSlug, ar, stage }: Props) {
  const id = useId()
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
    const details = String(fields.get('details') ?? '').trim()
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
          scheduledAt:
            kind === 'interview'
              ? new Date(String(fields.get('scheduledAt'))).toISOString()
              : '',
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
            <div role="status" className="text-muted-foreground empty:hidden">
              {message === 'saved' && (ar ? 'تم الحفظ.' : 'Saved.')}
              {busy && (ar ? ' جارٍ التحديث…' : ' Updating…')}
            </div>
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
                        <Label htmlFor={id + '-date'}>
                          {ar ? 'موعد المقابلة بتوقيت جهازك' : 'Interview in local time'}
                        </Label>
                        <Input id={id + '-date'} type="datetime-local" name="scheduledAt" required />
                      </>
                    )}
                    {kind === 'feedback' && (
                      <>
                        <Label htmlFor={id + '-score'}>
                          {ar ? 'التقييم من ١ إلى ٥' : 'Score from 1 to 5'}
                        </Label>
                        <Input id={id + '-score'} name="score" type="number" min={1} max={5} step={1} required />
                      </>
                    )}
                    {kind === 'offer' && (
                      <RadioGroup name="offerStatus" defaultValue="draft" className="flex flex-wrap gap-3" aria-label={ar ? 'حالة العرض' : 'Offer status'}>
                        {statuses.map((status) => (
                          <Label key={status}>
                            <RadioGroupItem value={status} />
                            {labels[status]}
                          </Label>
                        ))}
                      </RadioGroup>
                    )}
                    {kind === 'handoff' ? (
                      <p className="text-muted-foreground">
                        {handedOff
                          ? ar ? 'تمت إحالة هذا الطلب بالفعل.' : 'Already referred to HR.'
                          : blocked
                            ? ar ? 'غيّر المرحلة إلى «تم التوظيف» أولًا.' : 'Move to Hired first.'
                            : ar ? 'تسجّل الإحالة أن الطلب بانتظار مراجعة الموارد البشرية دون إنشاء ملف موظف.' : 'Mark as pending HR review without creating an employee record.'}
                      </p>
                    ) : (
                      <p className="text-muted-foreground">
                        {ar ? 'للاستخدام الداخلي فقط. لن يُرسل أي إشعار للمرشح.' : 'Internal record only. No message will be sent to the candidate.'}
                      </p>
                    )}
                    {!blocked && (
                      <>
                        <Label htmlFor={id + '-details'}>
                          {kind === 'handoff' ? (ar ? 'تفاصيل اختيارية' : 'Optional details') : (ar ? 'التفاصيل' : 'Details')}
                        </Label>
                        <Textarea key={kind} id={id + '-details'} name="details" maxLength={2000} required={kind !== 'handoff'} dir="auto" />
                        {message === 'empty' && <p role="alert">{ar ? 'أدخل التفاصيل.' : 'Enter details.'}</p>}
                        {message === 'failed' && (
                          <p role="alert">{ar ? 'تعذر تأكيد الحفظ. راجع السجل قبل المحاولة مجددًا.' : 'Could not confirm save. Check history before retrying.'}</p>
                        )}
                        <Button type="submit" className="justify-self-start" disabled={busy}>
                          {kind === 'handoff' ? labels.handoff : (ar ? 'حفظ' : 'Save')}
                        </Button>
                      </>
                    )}
                  </fieldset>
                </form>
                <ActivityList activities={activities} labels={labels} ar={ar} />
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function ActivityList({ activities, labels, ar }: {
  activities: Array<HiringActivity>
  labels: Record<Kind | (typeof statuses)[number], string>
  ar: boolean
}) {
  const dates = new Intl.DateTimeFormat(ar ? 'ar' : 'en', {
    dateStyle: 'medium',
    timeStyle: 'short'
  })
  if (!activities.length) {
    return <p className="text-muted-foreground">{ar ? 'لا توجد أنشطة بعد.' : 'No activity yet.'}</p>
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
              {item.score != null && <bdi>{item.score}/5</bdi>}
              <time dateTime={item.createdAt} className="text-muted-foreground ms-auto text-xs">
                {dates.format(new Date(item.createdAt))}
              </time>
            </div>
            {item.scheduledAt && (
              <time dateTime={item.scheduledAt}>
                {ar ? 'الموعد ' : 'Scheduled for '}{dates.format(new Date(item.scheduledAt))}
              </time>
            )}
            {item.details && <p dir="auto" className="whitespace-pre-wrap wrap-anywhere">{item.details}</p>}
          </li>
        )
      })}
    </ol>
  )
}
