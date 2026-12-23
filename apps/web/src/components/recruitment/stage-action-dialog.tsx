import { useId, useRef, useState, type SyntheticEvent } from 'react'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'
import { rejectReasons, type StageAction } from '@/lib/server/recruitment'
import { viewerTimeZone } from '@/lib/viewer-time-zone'
import { InterviewFields } from './interview-fields'
import { readInterviewPlan } from './interview-plan'
import { calendarDay } from './interview-time'
import { interviewWords } from './interview-words'
import { OfferFields } from './offer-fields'
import { readOffer } from './offer-form'
import { offerWords } from './offer-words'
import {
  stageActionWords,
  type AskingStage,
  type StageActionWords,
  type StageRequest
} from './stage-action-words'
import { useInterviewOptions } from './use-interviews'
import { useOfferTemplates } from './use-offers'

/** `busy`: the interview's time is taken. Only `closed` ends the dialog. */
export type StageSaveOutcome = 'closed' | 'busy' | 'failed'

/**
 * The action of the stage an application is moving to. Nothing moves until it
 * is saved: Cancel and Escape leave the application where it is. Rejection
 * starts on the safe choice, so a stray keypress never rejects anyone.
 */
export function StageActionDialog({
  workspaceSlug,
  request,
  ar,
  onSave,
  onClose
}: {
  workspaceSlug: string
  request: StageRequest | null
  ar: boolean
  /** Any outcome but `closed` keeps the entries on screen. */
  onSave: (action: StageAction | undefined) => Promise<StageSaveOutcome>
  onClose: () => void
}) {
  const start = useRef<HTMLDivElement>(null)
  const [saving, setSaving] = useState(false)
  return (
    <AlertDialog
      open={request !== null}
      onOpenChange={(open) => {
        // Closing mid-save would look like a cancelled move that then happens.
        if (!open && !saving) {
          onClose()
        }
      }}
    >
      <AlertDialogContent
        ref={start}
        dir={ar ? 'rtl' : 'ltr'}
        lang={ar ? 'ar' : 'en'}
        className="sm:max-w-md"
        initialFocus={() =>
          start.current?.querySelector<HTMLElement>('[data-autofocus]') ?? true
        }
      >
        {request && (
          <StageForm
            key={request.stage + request.applicationId}
            workspaceSlug={workspaceSlug}
            request={request}
            ar={ar}
            saving={saving}
            onSave={async (action) => {
              setSaving(true)
              const outcome = await onSave(action).finally(() => setSaving(false))
              if (outcome === 'closed') {
                onClose()
              }
              return outcome
            }}
          />
        )}
      </AlertDialogContent>
    </AlertDialog>
  )
}

function text(fields: FormData, key: string) {
  const value = fields.get(key)
  return value instanceof File ? '' : (value ?? '').trim()
}

/** The action the form describes, or null when a time or an amount cannot be read. */
function readAction(
  stage: AskingStage,
  fields: FormData,
  lang: 'ar' | 'en'
): StageAction | undefined | null {
  const details = text(fields, 'stage-details')
  const dueOn = text(fields, 'stage-due')
  if (stage === 'rejected') {
    const reason = rejectReasons.find((item) => item === fields.get('reject-reason'))
    return reason ? { kind: 'reject', reason, note: details } : null
  }
  if (stage === 'hired') {
    // An unchecked box is absent from the form data.
    return fields.has('stage-refer') ? { kind: 'handoff', details } : undefined
  }
  if (dueOn) {
    return { kind: 'postpone', dueOn, lang }
  }
  if (stage === 'offer') {
    const offer = readOffer(fields)
    return offer && { kind: 'offer', offer }
  }
  const plan = readInterviewPlan(fields)
  return plan && { kind: 'interview', plan }
}

function StageForm({
  workspaceSlug,
  request,
  ar,
  saving,
  onSave
}: {
  workspaceSlug: string
  request: StageRequest
  ar: boolean
  saving: boolean
  onSave: (action: StageAction | undefined) => Promise<StageSaveOutcome>
}) {
  const t = ar ? stageActionWords.ar : stageActionWords.en
  const { stage, name } = request
  const rejecting = stage === 'rejected'
  const submitted = useRef(false)
  const [error, setError] = useState('')

  async function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitted.current) {
      return
    }
    const action = readAction(
      stage,
      new FormData(event.currentTarget),
      ar ? 'ar' : 'en'
    )
    if (action === null) {
      setError(stage === 'offer' ? offerWords[ar ? 'ar' : 'en'].invalid : t.invalidTime)
      return
    }
    submitted.current = true
    setError('')
    const outcome = await onSave(action)
    if (outcome !== 'closed') {
      submitted.current = false
      setError(t[outcome])
    }
  }

  return (
    <form className="grid min-w-0 gap-4" onSubmit={(event) => void submit(event)}>
      {rejecting ? (
        <RejectHeading request={request} ar={ar} />
      ) : (
        <>
          <AlertDialogTitle className="text-base font-semibold">
            <bdi>{name}</bdi>
          </AlertDialogTitle>
          <AlertDialogDescription className="text-sm">
            <bdi className="block font-medium text-foreground">
              {t[stage].title(request.jobTitle)}
            </bdi>
            {t[stage].hint}
          </AlertDialogDescription>
        </>
      )}
      {rejecting && <RejectFields t={t} />}
      {stage === 'hired' && <HiredFields t={t} />}
      {(stage === 'interview' || stage === 'offer') && (
        <TimedFields
          workspaceSlug={workspaceSlug}
          applicationId={request.applicationId}
          stage={stage}
          ar={ar}
          t={t}
        />
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <AlertDialogFooter>
        <AlertDialogCancel
          disabled={saving}
          data-autofocus={rejecting ? '' : undefined}
        >
          {rejecting ? t.keep : t.cancel}
        </AlertDialogCancel>
        <Button
          type="submit"
          disabled={saving}
          variant={rejecting ? 'destructive' : 'default'}
        >
          {saving && t.saving}
          {!saving && rejecting && (
            <span>
              {ar ? 'رفض ' : 'Reject '}
              <bdi>{name}</bdi>
            </span>
          )}
          {!saving && !rejecting && t.save}
        </Button>
      </AlertDialogFooter>
    </form>
  )
}

function RejectHeading({ request, ar }: { request: StageRequest; ar: boolean }) {
  return (
    <>
      <AlertDialogTitle className="text-base font-semibold">
        {ar ? 'رفض طلب ' : 'Reject '}
        <bdi>{request.name}</bdi>
        {ar ? '؟' : '?'}
      </AlertDialogTitle>
      <AlertDialogDescription className="text-sm">
        {ar ? 'سيُغلق الطلب على وظيفة ' : 'The application for '}
        <bdi className="font-medium text-foreground">{request.jobTitle}</bdi>
        {ar
          ? ' وينتقل إلى «مرفوض». يمكن نقله لاحقًا إلى مرحلة أخرى، ويبقى الرفض وسببه في سجل المراحل.'
          : ' closes and moves to Rejected. It can be moved to another stage later, and the rejection and its reason stay in the stage history.'}
      </AlertDialogDescription>
    </>
  )
}

const control =
  'h-11 w-full min-w-0 rounded-md border border-input bg-field px-3 text-base sm:text-sm'

function RejectFields({ t }: { t: StageActionWords }) {
  const [reason, setReason] = useState('')
  const other = reason === 'other'
  return (
    <>
      <Label className="grid gap-1.5">
        <span>{t.reason}</span>
        <select
          name="reject-reason"
          required
          className={control}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        >
          <option value="">{t.chooseReason}</option>
          {rejectReasons.map((item) => (
            <option key={item} value={item}>
              {t.reasons[item]}
            </option>
          ))}
        </select>
      </Label>
      <Label className="grid gap-1.5">
        <span>{other ? t.noteRequired : t.note}</span>
        <Textarea name="stage-details" dir="auto" maxLength={500} required={other} />
      </Label>
    </>
  )
}

function HiredFields({ t }: { t: StageActionWords }) {
  const [refer, setRefer] = useState(true)
  return (
    <>
      <Label className="flex min-h-11 items-center gap-3 font-normal">
        <Checkbox
          name="stage-refer"
          data-autofocus=""
          checked={refer}
          onCheckedChange={(checked) => setRefer(checked)}
        />
        <span className="min-w-0">{t.hired.refer}</span>
      </Label>
      {refer && (
        <Label className="grid gap-1.5">
          <span>{t.hired.details}</span>
          <Textarea name="stage-details" dir="auto" maxLength={2000} />
        </Label>
      )}
    </>
  )
}

/** Record it now, or postpone it, which always needs a date. */
function TimedFields({
  workspaceSlug,
  applicationId,
  stage,
  ar,
  t
}: {
  workspaceSlug: string
  applicationId: string
  ar: boolean
  stage: 'interview' | 'offer'
  t: StageActionWords
}) {
  const id = useId()
  const [later, setLater] = useState(false)
  return (
    <>
      <RadioGroup
        aria-label={t.when}
        className="flex flex-wrap gap-x-5 gap-y-1"
        value={later ? 'later' : 'now'}
        onValueChange={(value) => setLater(value === 'later')}
      >
        <Label className="flex min-h-11 items-center gap-2 font-normal">
          <RadioGroupItem value="now" />
          {t[stage].now}
        </Label>
        <Label className="flex min-h-11 items-center gap-2 font-normal">
          <RadioGroupItem value="later" />
          {t.later}
        </Label>
      </RadioGroup>
      {later && (
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-due`}>{t.dueOn}</Label>
          <Input
            id={`${id}-due`}
            name="stage-due"
            type="date"
            required
            min={calendarDay(viewerTimeZone())}
            max="2100-12-31"
          />
        </div>
      )}
      {!later && stage === 'interview' && (
        <BookingFields
          workspaceSlug={workspaceSlug}
          applicationId={applicationId}
          ar={ar}
        />
      )}
      {!later && stage === 'offer' && (
        <NewOfferFields workspaceSlug={workspaceSlug} ar={ar} />
      )}
    </>
  )
}

/** The offer fields. Templates join when they load, and are never required. */
function NewOfferFields({ workspaceSlug, ar }: { workspaceSlug: string; ar: boolean }) {
  const t = offerWords[ar ? 'ar' : 'en']
  const templates = useOfferTemplates(workspaceSlug)
  return (
    <>
      <OfferFields
        workspaceSlug={workspaceSlug}
        ar={ar}
        t={t}
        templates={templates.data}
      />
      <p className="text-sm text-muted-foreground">{t.waitingAdmin}</p>
    </>
  )
}

/** The interview fields, usable while the interviewers load or when they cannot. */
function BookingFields({
  workspaceSlug,
  applicationId,
  ar
}: {
  workspaceSlug: string
  applicationId: string
  ar: boolean
}) {
  const t = interviewWords[ar ? 'ar' : 'en']
  const options = useInterviewOptions(workspaceSlug, { applicationId })
  return (
    <>
      {options.isError && <p role="alert">{t.optionsFailed}</p>}
      <InterviewFields
        workspaceSlug={workspaceSlug}
        ar={ar}
        t={t}
        interviewers={options.data?.interviewers ?? []}
      />
    </>
  )
}
