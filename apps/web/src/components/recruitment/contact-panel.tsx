import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import {
  loadContactLogServerFn,
  recordContactServerFn,
  type ContactChannel,
  type ContactLog
} from '@/lib/server/contact-attempts'
import { viewerTimeZone } from '@/lib/viewer-time-zone'
import { ContactComposer } from './contact-composer'
import { ContactOutcomeForm, type ContactReport } from './contact-outcome-form'
import { contactWords, type ContactWords } from './contact-words'
import { formatDay } from './follow-up-words'
import { showsFollowUp, useFollowUp } from './use-follow-up'

const instants = {
  ar: new Intl.DateTimeFormat('ar-u-ca-gregory', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }),
  en: new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' })
}

/**
 * Manual contact by phone or WhatsApp for one application. The caller renders it
 * only for viewers who receive the phone number; the server refuses the rest.
 */
export function ContactPanel({
  workspaceSlug,
  actorId,
  applicationId,
  name,
  job,
  phone,
  ar
}: {
  workspaceSlug: string
  actorId: string
  applicationId: string
  name: string
  job: string
  phone: string
  ar: boolean
}) {
  const t = contactWords[ar ? 'ar' : 'en']
  const id = useId()
  const [open, setOpen] = useState(false)
  const [channel, setChannel] = useState<ContactChannel>('phone')
  // Remounts the outcome form empty after each recorded attempt.
  const [recorded, setRecorded] = useState(0)
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null)
  const client = useQueryClient()
  const followUp = useFollowUp(workspaceSlug, actorId, applicationId)
  const log = useQuery({
    queryKey: ['contact-log', actorId, workspaceSlug, applicationId],
    retry: false,
    queryFn: () => loadContactLogServerFn({ data: { workspaceSlug, applicationId } })
  })
  const record = useMutation({
    mutationFn: (report: ContactReport) => {
      const task = followUp.data?.open
      return recordContactServerFn({
        data: {
          workspaceSlug,
          applicationId,
          timeZone: viewerTimeZone(),
          channel,
          ...report,
          callBackAction: t.callBackAction,
          followUp: task ? { id: task.id, revision: task.revision } : null
        }
      })
    },
    retry: false,
    onMutate: () => setMessage(null),
    onError: () => setMessage({ text: t.failed, failed: true }),
    onSuccess: (result) => {
      setMessage(
        result.ok ? { text: t.saved, failed: false } : { text: t.stale, failed: true }
      )
      if (result.ok) {
        setRecorded((count) => count + 1)
      }
    },
    onSettled: () =>
      client.invalidateQueries({
        predicate: (query) =>
          query.queryKey[0] === 'contact-log' || showsFollowUp(query)
      })
  })
  return (
    <section
      aria-labelledby={`${id}-title`}
      data-contact-panel
      className="grid min-w-0 content-start gap-3 rounded-xl border border-border p-3 sm:p-4"
    >
      <h3 id={`${id}-title`} className="text-base font-semibold">
        {t.title}
      </h3>
      <Button
        type="button"
        variant="outline"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {open ? t.close : t.open}
      </Button>
      {(log.isError || followUp.isError) && (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          {t.loadFailed}
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              void log.refetch()
              void followUp.refetch()
            }}
          >
            {t.retry}
          </Button>
        </div>
      )}
      <div id={id} hidden={!open} className={open ? 'grid gap-3' : undefined}>
        {log.isPending && <output>{t.loading}</output>}
        {log.data && followUp.data && (
          <>
            <ContactComposer
              phone={phone}
              fill={{ name, job, company: log.data.companyName }}
              ar={ar}
              t={t}
              onOpen={setChannel}
            />
            <ContactOutcomeForm
              key={recorded}
              channel={channel}
              followUp={followUp.data}
              busy={record.isPending}
              t={t}
              onChannel={setChannel}
              onSubmit={(report) => record.mutate(report)}
            />
          </>
        )}
      </div>
      <p
        role={message?.failed ? 'alert' : 'status'}
        className={cn(
          message ? 'text-sm' : 'sr-only',
          message?.failed ? 'text-destructive' : 'text-muted-foreground'
        )}
      >
        {message?.text}
      </p>
      {log.data && <Attempts attempts={log.data.attempts} ar={ar} t={t} />}
    </section>
  )
}

function Attempts({
  attempts,
  ar,
  t
}: {
  attempts: ContactLog['attempts']
  ar: boolean
  t: ContactWords
}) {
  if (attempts.length === 0) {
    return null
  }
  return (
    <div className="grid gap-2">
      <h4 className="font-medium">{t.log}</h4>
      <ul className="grid gap-1.5 border-s ps-3 text-xs">
        {attempts.map((attempt) => (
          <li key={attempt.id} className="flex flex-wrap items-baseline gap-x-2">
            <span>
              {t.channels[attempt.channel]} · {t.outcomes[attempt.outcome]}
              {attempt.callBackOn && (
                <>
                  {' '}
                  <time dateTime={attempt.callBackOn}>
                    {formatDay(attempt.callBackOn, ar)}
                  </time>
                </>
              )}
            </span>
            <time
              dateTime={attempt.createdAt}
              className="ms-auto text-muted-foreground"
            >
              {instants[ar ? 'ar' : 'en'].format(new Date(attempt.createdAt))}
            </time>
          </li>
        ))}
      </ul>
    </div>
  )
}
