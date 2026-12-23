import { useRef, useState, type SyntheticEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  cancelInterviewServerFn,
  saveInterviewServerFn,
  type Interview,
  type InterviewResult,
  type SaveInterviewInput
} from '@/lib/server/interviews'
import { InterviewFields, PeopleChoice } from './interview-fields'
import { readInterviewPlan } from './interview-plan'
import { interviewWords } from './interview-words'
import { showsInterviews, useInterviewOptions } from './use-interviews'

/** What the interview form opens on; an existing interview is edited. */
export type InterviewRequest =
  | { kind: 'book'; jobId: string | null; applicationId: string | null }
  | { kind: 'edit'; interview: Interview }
  | { kind: 'cancel'; interview: Interview }

/** Saves, reloads what shows interviews, and keeps the form when nothing was saved. */
function useInterviewSave<Input>(
  run: (input: Input) => Promise<InterviewResult>,
  onClose: () => void
) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: run,
    retry: false,
    onSuccess: (result) => {
      if (result.ok || result.reason === 'stale') {
        void client.invalidateQueries({ predicate: showsInterviews })
      }
      if (result.ok) {
        onClose()
      }
    }
  })
}

export function InterviewDialog({
  workspaceSlug,
  request,
  ar,
  onClose
}: {
  workspaceSlug: string
  request: InterviewRequest | null
  ar: boolean
  onClose: () => void
}) {
  const content = useRef<HTMLDivElement>(null)
  return (
    <AlertDialog open={request !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent
        ref={content}
        dir={ar ? 'rtl' : 'ltr'}
        lang={ar ? 'ar' : 'en'}
        className="sm:max-w-md"
        initialFocus={() =>
          content.current?.querySelector<HTMLElement>('[data-autofocus]') ?? true
        }
      >
        {request?.kind === 'cancel' && (
          <CancelForm
            workspaceSlug={workspaceSlug}
            interview={request.interview}
            ar={ar}
            onClose={onClose}
          />
        )}
        {request && request.kind !== 'cancel' && (
          <InterviewForm
            workspaceSlug={workspaceSlug}
            request={request}
            ar={ar}
            onClose={onClose}
          />
        )}
      </AlertDialogContent>
    </AlertDialog>
  )
}

function InterviewForm({
  workspaceSlug,
  request,
  ar,
  onClose
}: {
  workspaceSlug: string
  request: Extract<InterviewRequest, { kind: 'book' | 'edit' }>
  ar: boolean
  onClose: () => void
}) {
  const t = interviewWords[ar ? 'ar' : 'en']
  const current = request.kind === 'edit' ? request.interview : undefined
  const [jobId, setJobId] = useState(
    current?.jobId ?? (request.kind === 'book' ? request.jobId : null)
  )
  const picksJob = request.kind === 'book' && request.jobId === null
  const jobs = useInterviewOptions(workspaceSlug, null)
  const [error, setError] = useState('')
  const save = useInterviewSave(
    (data: SaveInterviewInput) => saveInterviewServerFn({ data }),
    onClose
  )

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const plan = readInterviewPlan(fields)
    const applicationIds = fields.getAll('interview-candidate').map(String)
    const round = Number(fields.get('interview-round'))
    save.reset()
    if (!jobId || !plan) {
      setError(t.invalid)
      return
    }
    if (!applicationIds.length) {
      setError(t.chooseCandidate)
      return
    }
    setError('')
    save.mutate({
      workspaceSlug,
      current: current ? { id: current.id, revision: current.revision } : null,
      jobId,
      applicationIds,
      round: round || null,
      plan
    })
  }

  return (
    <form className="grid min-w-0 gap-4" onSubmit={submit}>
      <AlertDialogTitle className="text-base font-semibold">
        {current ? t.editTitle : t.bookTitle}
      </AlertDialogTitle>
      <AlertDialogDescription className="text-sm">
        {current && (
          <bdi className="block font-medium text-foreground">{current.jobTitle}</bdi>
        )}
        {t.noMessage}
      </AlertDialogDescription>
      {picksJob && (
        <Label className="grid gap-1.5">
          <span>{t.job}</span>
          <select
            name="interview-job"
            required
            data-autofocus=""
            className="h-11 w-full min-w-0 rounded-md border border-input bg-field px-3 text-base sm:text-sm"
            value={jobId ?? ''}
            onChange={(event) => setJobId(event.target.value || null)}
          >
            <option value="">{t.chooseJob}</option>
            {jobs.data?.jobs.map((job) => (
              <option key={job.id} value={job.id}>
                {job.title}
              </option>
            ))}
          </select>
        </Label>
      )}
      {picksJob && jobs.isError && <p role="alert">{t.optionsFailed}</p>}
      {jobId && (
        <InterviewBody
          key={jobId}
          workspaceSlug={workspaceSlug}
          jobId={jobId}
          applicationId={request.kind === 'book' ? request.applicationId : null}
          current={current}
          ar={ar}
        />
      )}
      <SaveError result={save.data} failed={save.isError} error={error} ar={ar} />
      <AlertDialogFooter>
        <AlertDialogCancel disabled={save.isPending}>{t.close}</AlertDialogCancel>
        <Button type="submit" disabled={save.isPending || !jobId}>
          {save.isPending ? t.saving : t.save}
        </Button>
      </AlertDialogFooter>
    </form>
  )
}

/** The fields that need the job: its candidates and who may interview for it. */
function InterviewBody({
  workspaceSlug,
  jobId,
  applicationId,
  current,
  ar
}: {
  workspaceSlug: string
  jobId: string
  applicationId: string | null
  current: Interview | undefined
  ar: boolean
}) {
  const t = interviewWords[ar ? 'ar' : 'en']
  const options = useInterviewOptions(workspaceSlug, { jobId })
  if (options.isPending) {
    return <output>{t.loading}</output>
  }
  if (options.isError) {
    return <p role="alert">{t.optionsFailed}</p>
  }
  const { candidates, interviewers } = options.data
  // A candidate already in the slot stays listed after their application closes.
  const people = [
    ...candidates,
    ...(current?.participants ?? []).flatMap((person) =>
      candidates.some((item) => item.id === person.applicationId)
        ? []
        : [{ id: person.applicationId, name: person.name }]
    )
  ]
  const chosen = new Set(
    current?.participants.map((person) => person.applicationId) ?? [applicationId ?? '']
  )
  return (
    <>
      <InterviewFields
        workspaceSlug={workspaceSlug}
        ar={ar}
        t={t}
        interviewers={interviewers}
        current={current}
      />
      {people.length ? (
        <PeopleChoice
          legend={t.candidates}
          hint={t.candidatesHint}
          name="interview-candidate"
          people={people}
          chosen={chosen}
        />
      ) : (
        <p>{t.noCandidates}</p>
      )}
      {current && (
        <Label className="grid gap-1.5">
          <span>{t.roundLabel}</span>
          <Input
            name="interview-round"
            type="number"
            inputMode="numeric"
            min={1}
            max={20}
            required
            defaultValue={current.round}
          />
        </Label>
      )}
    </>
  )
}

function SaveError({
  result,
  failed,
  error,
  ar
}: {
  result: InterviewResult | undefined
  failed: boolean
  error: string
  ar: boolean
}) {
  const t = interviewWords[ar ? 'ar' : 'en']
  const refused = result && !result.ok ? t[result.reason] : ''
  const text = error || refused || (failed ? t.failed : '')
  return text ? (
    <p role="alert" className="text-sm text-destructive">
      {text}
    </p>
  ) : null
}

function CancelForm({
  workspaceSlug,
  interview,
  ar,
  onClose
}: {
  workspaceSlug: string
  interview: Interview
  ar: boolean
  onClose: () => void
}) {
  const t = interviewWords[ar ? 'ar' : 'en']
  const cancel = useInterviewSave(
    (reason: string) =>
      cancelInterviewServerFn({
        data: {
          workspaceSlug,
          current: { id: interview.id, revision: interview.revision },
          reason
        }
      }),
    onClose
  )
  return (
    <form
      className="grid min-w-0 gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        const reason = new FormData(event.currentTarget).get('reason')
        cancel.mutate(reason instanceof File ? '' : (reason ?? ''))
      }}
    >
      <AlertDialogTitle className="text-base font-semibold">
        {t.cancelTitle}
      </AlertDialogTitle>
      <AlertDialogDescription className="text-sm">
        <bdi className="block font-medium text-foreground">
          {interview.participants.map((person) => person.name).join(ar ? '، ' : ', ')}
        </bdi>
        {t.cancelHint}
      </AlertDialogDescription>
      <Label className="grid gap-1.5">
        <span>{t.reason}</span>
        <Textarea name="reason" dir="auto" maxLength={500} />
      </Label>
      <SaveError result={cancel.data} failed={cancel.isError} error="" ar={ar} />
      <AlertDialogFooter>
        <AlertDialogCancel data-autofocus="" disabled={cancel.isPending}>
          {t.close}
        </AlertDialogCancel>
        <Button type="submit" variant="destructive" disabled={cancel.isPending}>
          {t.confirmCancel}
        </Button>
      </AlertDialogFooter>
    </form>
  )
}
