import { useRef, useState, type SyntheticEvent } from 'react'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'
import {
  answerOfferServerFn,
  decideOfferServerFn,
  saveOfferServerFn,
  type Offer,
  type OfferResult,
  type SaveOfferInput
} from '@/lib/server/offers'
import { OfferFields } from './offer-fields'
import { fieldText, readOffer } from './offer-form'
import { offerWords, type OfferWords } from './offer-words'
import { useOfferSave, useOfferTemplates } from './use-offers'

/** What the offer form opens on. */
export type OfferRequest =
  | { kind: 'version'; applicationId: string; current: Offer | undefined }
  | { kind: 'return'; offerId: string }
  | { kind: 'answer'; offerId: string }

type FormProps<Kind extends OfferRequest['kind']> = {
  workspaceSlug: string
  request: Extract<OfferRequest, { kind: Kind }>
  ar: boolean
  onClose: () => void
}

export function OfferDialog({
  workspaceSlug,
  request,
  ar,
  onClose
}: {
  workspaceSlug: string
  request: OfferRequest | null
  ar: boolean
  onClose: () => void
}) {
  const content = useRef<HTMLDivElement>(null)
  const shared = { workspaceSlug, ar, onClose }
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
        {request?.kind === 'version' && <VersionForm {...shared} request={request} />}
        {request?.kind === 'return' && <ReturnForm {...shared} request={request} />}
        {request?.kind === 'answer' && <AnswerForm {...shared} request={request} />}
      </AlertDialogContent>
    </AlertDialog>
  )
}

function Actions({
  save,
  error = '',
  label,
  t
}: {
  save: { data: OfferResult | undefined; isError: boolean; isPending: boolean }
  error?: string
  label: string
  t: OfferWords
}) {
  const refused = save.data && !save.data.ok ? t.stale : ''
  const text = error || refused || (save.isError ? t.failed : '')
  return (
    <>
      {text && (
        <p role="alert" className="text-sm text-destructive">
          {text}
        </p>
      )}
      <AlertDialogFooter>
        <AlertDialogCancel disabled={save.isPending}>{t.close}</AlertDialogCancel>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? t.saving : label}
        </Button>
      </AlertDialogFooter>
    </>
  )
}

function VersionForm({ workspaceSlug, request, ar, onClose }: FormProps<'version'>) {
  const t = offerWords[ar ? 'ar' : 'en']
  // Held by the caller since the form opened: a newer one is not replaced unseen.
  const current = request.current
  const [error, setError] = useState('')
  const templates = useOfferTemplates(workspaceSlug)
  const save = useOfferSave(
    (input: Pick<SaveOfferInput, 'offer' | 'changeNote'>) =>
      saveOfferServerFn({
        data: {
          workspaceSlug,
          applicationId: request.applicationId,
          expected: current ? { version: current.version, state: current.state } : null,
          ...input
        }
      }),
    onClose
  )
  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const offer = readOffer(fields)
    save.reset()
    setError(offer ? '' : t.invalid)
    if (offer) {
      save.mutate({ offer, changeNote: fieldText(fields, 'offer-change') })
    }
  }
  return (
    <form className="grid min-w-0 gap-4" onSubmit={submit}>
      <AlertDialogTitle className="text-base font-semibold">
        {t.versionTitle}
      </AlertDialogTitle>
      <AlertDialogDescription className="text-sm">
        {t.versionHint}
      </AlertDialogDescription>
      {current?.state === 'accepted' && <p className="text-sm">{t.overAccepted}</p>}
      <OfferFields
        workspaceSlug={workspaceSlug}
        ar={ar}
        t={t}
        templates={templates.data}
        offer={
          current && {
            ...current,
            startOn: current.startOn ?? '',
            conditions: current.conditions.map((condition) => condition.label)
          }
        }
      />
      {current && (
        <Label className="grid gap-1.5">
          <span>{t.changeNote}</span>
          <Textarea name="offer-change" dir="auto" maxLength={500} required />
        </Label>
      )}
      <Actions save={save} error={error} label={t.save} t={t} />
    </form>
  )
}

function ReturnForm({ workspaceSlug, request, ar, onClose }: FormProps<'return'>) {
  const t = offerWords[ar ? 'ar' : 'en']
  const save = useOfferSave(
    (note: string) =>
      decideOfferServerFn({
        data: { workspaceSlug, offerId: request.offerId, decision: 'returned', note }
      }),
    onClose
  )
  return (
    <form
      className="grid min-w-0 gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate(fieldText(new FormData(event.currentTarget), 'offer-note'))
      }}
    >
      <AlertDialogTitle className="text-base font-semibold">
        {t.returnTitle}
      </AlertDialogTitle>
      <AlertDialogDescription className="text-sm">
        {t.returnHint}
      </AlertDialogDescription>
      <Label className="grid gap-1.5">
        <span>{t.returnNote}</span>
        <Textarea
          name="offer-note"
          dir="auto"
          maxLength={500}
          required
          data-autofocus=""
        />
      </Label>
      <Actions save={save} label={t.returnIt} t={t} />
    </form>
  )
}

function AnswerForm({ workspaceSlug, request, ar, onClose }: FormProps<'answer'>) {
  const t = offerWords[ar ? 'ar' : 'en']
  const [answer, setAnswer] = useState<'accepted' | 'declined'>('accepted')
  const save = useOfferSave(
    (note: string) =>
      answerOfferServerFn({
        data: { workspaceSlug, offerId: request.offerId, answer, note }
      }),
    onClose
  )
  return (
    <form
      className="grid min-w-0 gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate(fieldText(new FormData(event.currentTarget), 'offer-note'))
      }}
    >
      <AlertDialogTitle className="text-base font-semibold">
        {t.answerTitle}
      </AlertDialogTitle>
      <AlertDialogDescription className="text-sm">
        {t.answerHint} {t.notContract}
      </AlertDialogDescription>
      <RadioGroup
        aria-label={t.answerTitle}
        className="flex flex-wrap gap-x-5 gap-y-1"
        value={answer}
        onValueChange={(value) =>
          setAnswer(value === 'declined' ? 'declined' : 'accepted')
        }
      >
        {(['accepted', 'declined'] as const).map((value) => (
          <Label key={value} className="flex min-h-11 items-center gap-2 font-normal">
            <RadioGroupItem value={value} />
            {t[value]}
          </Label>
        ))}
      </RadioGroup>
      <Label className="grid gap-1.5">
        <span>{t.answerNote}</span>
        <Textarea name="offer-note" dir="auto" maxLength={400} />
      </Label>
      <Actions save={save} label={t.saveAnswer} t={t} />
    </form>
  )
}
