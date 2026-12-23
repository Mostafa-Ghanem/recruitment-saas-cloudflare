import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { type ContactChannel, type ContactOutcome } from '@/lib/server/contact-attempts'
import { type FollowUpBoard } from '@/lib/server/follow-ups'
import { type ContactWords } from './contact-words'
import { requisitionField as field } from './requisition-words'

const OUTCOMES = ['reached', 'no_answer', 'wrong_number', 'call_later'] as const

export type ContactReport = {
  outcome: ContactOutcome
  callBackOn: string | null
  closeFollowUp: boolean
}

/** What actually happened, chosen by the reader; nothing is assumed for them. */
export function ContactOutcomeForm({
  channel,
  followUp,
  busy,
  t,
  onChannel,
  onSubmit
}: {
  channel: ContactChannel
  followUp: FollowUpBoard
  busy: boolean
  t: ContactWords
  onChannel: (channel: ContactChannel) => void
  onSubmit: (report: ContactReport) => void
}) {
  const [outcome, setOutcome] = useState<ContactOutcome | ''>('')
  const [callBackOn, setCallBackOn] = useState('')
  const [close, setClose] = useState(false)
  const task = followUp.open
  const later = outcome === 'call_later'
  return (
    <form
      aria-label={t.report}
      className="grid gap-3 border-t border-border pt-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (outcome) {
          onSubmit({
            outcome,
            callBackOn: later ? callBackOn : null,
            closeFollowUp: !later && task !== null && close
          })
        }
      }}
    >
      <h4 className="font-medium">{t.report}</h4>
      <Label className="block min-w-0">
        <span className="mb-2 block text-sm">{t.channel}</span>
        <select
          name="contact-channel"
          className={field}
          value={channel}
          onChange={(event) =>
            onChannel(event.target.value === 'whatsapp' ? 'whatsapp' : 'phone')
          }
        >
          <option value="phone">{t.channels.phone}</option>
          <option value="whatsapp">{t.channels.whatsapp}</option>
        </select>
      </Label>
      <Label className="block min-w-0">
        <span className="mb-2 block text-sm">{t.outcome} *</span>
        <select
          name="contact-outcome"
          className={field}
          value={outcome}
          required
          onChange={(event) =>
            setOutcome(OUTCOMES.find((value) => value === event.target.value) ?? '')
          }
        >
          <option value="">{t.choose}</option>
          {OUTCOMES.map((value) => (
            <option key={value} value={value}>
              {t.outcomes[value]}
            </option>
          ))}
        </select>
      </Label>
      {later && (
        <div className="grid gap-2">
          <Label className="block min-w-0">
            <span className="mb-2 block text-sm">{t.callBackOn} *</span>
            <Input
              name="contact-call-back"
              type="date"
              className={field}
              value={callBackOn}
              min={followUp.today}
              max="2100-12-31"
              required
              onChange={(event) => setCallBackOn(event.target.value)}
            />
          </Label>
          <p className="text-sm text-muted-foreground wrap-anywhere">
            {task ? (
              <>
                {t.moves} <bdi dir="auto">{task.nextAction}</bdi>
              </>
            ) : (
              t.opens
            )}
          </p>
        </div>
      )}
      {!later && task && (
        <Label className="flex items-start gap-2">
          <Checkbox checked={close} onCheckedChange={(checked) => setClose(checked)} />
          <span className="min-w-0 text-sm wrap-anywhere">
            {t.closes} <bdi dir="auto">{task.nextAction}</bdi>
          </span>
        </Label>
      )}
      <Button type="submit" disabled={busy} className="min-h-11">
        {t.save}
      </Button>
    </form>
  )
}
