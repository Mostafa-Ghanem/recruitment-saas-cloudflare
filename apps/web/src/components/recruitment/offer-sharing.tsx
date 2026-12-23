import { Input } from '@/components/ui/input'
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { type Interview } from '@/lib/server/interviews'
import { issueOfferLink } from '@/lib/server/offer-links'
import { interviewHours } from './interview-time'
import { viewerTimeZone } from '@/lib/viewer-time-zone'
import { interviewWords } from './interview-words'
import { offerWords } from './offer-words'

type Recipient = { email: string; ar: boolean }

function emailDraft(email: string, subject: string, body: string) {
  const recipient = /^[^\s@,;]+@[^\s@,;]+$/.test(email) ? encodeURIComponent(email) : ''
  return `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

function stamp(date: Date) {
  return `${date.toISOString().slice(0, 19).replaceAll(/[-:]/g, '')}Z`
}

export function InterviewInvite({
  interview,
  email,
  ar
}: Recipient & { interview: Interview }) {
  const t = interviewWords[ar ? 'ar' : 'en']
  const { startsAt, endsAt, timeZone, details } = interview
  const title = ar ? 'مقابلة عمل' : 'Job interview'
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//HireFlow//Interview//EN',
    'BEGIN:VEVENT',
    `UID:${interview.id}@hireflow.invalid`,
    // A calendar that imported an earlier time replaces it with this one.
    `SEQUENCE:${interview.revision}`,
    `DTSTAMP:${stamp(new Date(interview.updatedAt))}`,
    `DTSTART:${stamp(new Date(startsAt))}`,
    `DTEND:${stamp(new Date(endsAt))}`,
    `SUMMARY:${title}`,
    'END:VEVENT',
    'END:VCALENDAR',
    ''
  ]
  const href = `data:text/calendar;charset=utf-8,${encodeURIComponent(lines.join('\r\n'))}`
  const when = `${interviewHours(interview, timeZone, ar)} (${timeZone})`
  const draft = emailDraft(
    email,
    title,
    [
      ar ? 'ندعوك لمقابلة في الموعد التالي:' : 'We invite you to an interview:',
      when,
      details
    ].join('\r\n')
  )
  return (
    <div className="flex flex-wrap gap-3 text-primary-ink underline">
      <a className="py-0.5" href={href} download="interview.ics">
        {t.download}
      </a>
      <a className="py-0.5" href={draft}>
        {t.draft}
      </a>
    </div>
  )
}

/** One private link for an approved version; creating another replaces it. */
export function ShareOffer({
  workspaceSlug,
  offerId,
  linkExpiresAt,
  email,
  ar
}: Recipient & {
  workspaceSlug: string
  offerId: string
  linkExpiresAt: string | null
}) {
  const client = useQueryClient()
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  async function create() {
    setBusy(true)
    setFailed(false)
    setUrl('')
    // oxlint-disable-next-line effect/noTryCatch -- present safe retry guidance
    try {
      const issued = await issueOfferLink({
        data: { workspaceSlug, offerId }
      })
      if (issued) {
        setUrl(
          `${window.location.origin}/careers/${encodeURIComponent(
            workspaceSlug
          )}#offer=${issued.token}`
        )
        void client.invalidateQueries({ queryKey: ['offers'] })
      } else {
        setFailed(true)
      }
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  const subject = ar ? 'عرض وظيفي' : 'Job offer'
  return (
    <div className="grid gap-2">
      <p>
        {ar
          ? 'الرابط الخاص يعرض هذا الإصدار ويتيح الرد مرة واحدة خلال ٧ أيام. إنشاء رابط جديد يلغي السابق.'
          : 'This private link shows this version and allows one reply within 7 days. Creating another link replaces the previous one.'}
      </p>
      {linkExpiresAt && !url && (
        <p>
          {offerWords[ar ? 'ar' : 'en'].linkOut(
            new Date(linkExpiresAt).toLocaleString(ar ? 'ar' : 'en', {
              dateStyle: 'medium',
              timeStyle: 'short',
              timeZone: viewerTimeZone()
            })
          )}
        </p>
      )}
      <Button
        variant="outline"
        size="xs"
        type="button"
        disabled={busy}
        onClick={() => void create()}
      >
        {ar ? 'إنشاء رابط خاص للرد' : 'Create private response link'}
      </Button>
      {failed && (
        <p role="alert">
          {ar
            ? 'تعذر إنشاء الرابط. حدّث الصفحة وراجع آخر إصدار ومرحلة الطلب.'
            : 'Could not create the link. Refresh and check the newest version and the stage.'}
        </p>
      )}
      {url && (
        <>
          <Input
            aria-label={ar ? 'رابط العرض' : 'Offer link'}
            readOnly
            dir="ltr"
            value={url}
            onFocus={(event) => event.currentTarget.select()}
            className="rounded-sm border p-2"
          />
          <a
            className="text-primary-ink underline"
            href={emailDraft(
              email,
              subject,
              `${
                ar
                  ? 'يرجى مراجعة عرض العمل والرد عليه خلال ٧ أيام. يرجى عدم مشاركة الرابط.'
                  : 'Review and respond within 7 days. Please keep this link private.'
              }\r\n${url}`
            )}
          >
            {ar ? 'تجهيز بريد العرض' : 'Draft offer email'}
          </a>
        </>
      )}
    </div>
  )
}
