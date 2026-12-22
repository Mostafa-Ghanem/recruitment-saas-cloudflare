import { recruitmentTemplates } from '@b2b-saas-starter/email/recruitment-copy'
import { useQuery } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  cancelRecruitmentMailServerFn,
  loadRecruitmentMailServerFn,
  queueRecruitmentMailServerFn,
  sendDueRecruitmentMailServerFn
} from '@/lib/server/recruitment-mail'
import { mailWords } from './recruitment-mail-words'

const field = 'h-10 w-full min-w-0 rounded-md border border-input bg-background px-2'

/** Recruiters and administrators only: the server refuses everyone else. */
export function RecruitmentMail({
  workspaceSlug,
  actorId,
  ar
}: {
  workspaceSlug: string
  actorId: string
  ar: boolean
}) {
  const t = ar ? mailWords.ar : mailWords.en
  const id = useId()
  const [open, setOpen] = useState(false)
  const [locale, setLocale] = useState<'ar' | 'en'>(ar ? 'ar' : 'en')
  const [when, setWhen] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const mail = useQuery({
    queryKey: ['recruitment-mail', actorId, workspaceSlug],
    enabled: open,
    retry: false,
    gcTime: 0,
    staleTime: 0,
    queryFn: () => loadRecruitmentMailServerFn({ data: { workspaceSlug } })
  })
  const configured = mail.data?.configured === true
  const reasons = new Map<string, string>(Object.entries(t.reasons))
  const copy = recruitmentTemplates.job_invitation[locale]
  const company = mail.data?.company ?? ''

  async function attempt(task: () => Promise<boolean>) {
    setBusy(true)
    setError(false)
    // oxlint-disable-next-line effect/noTryCatch -- every server refusal becomes one visible message
    try {
      await task()
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
    await mail.refetch()
  }
  function queue(candidateId: string, jobId: string) {
    void attempt(() =>
      queueRecruitmentMailServerFn({
        data: {
          workspaceSlug,
          candidateId,
          jobId,
          locale,
          sendAt: when ? new Date(when).toISOString() : ''
        }
      })
    )
  }
  function time(value: string) {
    return new Date(value).toLocaleString(ar ? 'ar-EG' : 'en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short'
    })
  }
  return (
    <section
      aria-label={t.title}
      className="rounded-2xl border border-border bg-card p-4 sm:p-5"
      dir={ar ? 'rtl' : 'ltr'}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">{t.title}</h2>
        <Button
          type="button"
          variant="outline"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          {open ? t.close : t.open}
        </Button>
      </div>
      {open && (
        <div id={id} className="mt-4 grid min-w-0 gap-4 text-sm">
          {mail.isLoading && <output>{t.loading}</output>}
          {(error || mail.isError) && (
            <p role="alert" className="text-destructive">
              {t.failed}
            </p>
          )}
          {mail.data && !configured && (
            <p role="note" className="font-medium">
              {t.off}
            </p>
          )}
          {mail.data && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Label className="grid gap-1">
                  {t.language}
                  <select
                    className={field}
                    value={locale}
                    onChange={(event) =>
                      setLocale(event.target.value === 'ar' ? 'ar' : 'en')
                    }
                  >
                    <option value="ar">العربية</option>
                    <option value="en">English</option>
                  </select>
                </Label>
                <Label className="grid gap-1">
                  {t.when}
                  <Input
                    type="datetime-local"
                    value={when}
                    onChange={(event) => setWhen(event.target.value)}
                  />
                </Label>
              </div>
              <details>
                <summary className="cursor-pointer">{t.preview}</summary>
                <div
                  className="mt-2 grid gap-1 border-s-2 border-border ps-3 wrap-anywhere"
                  dir={locale === 'ar' ? 'rtl' : 'ltr'}
                  lang={locale}
                >
                  <strong>{copy.subject(t.sampleJob, company)}</strong>
                  {copy.body(t.sampleName, t.sampleJob, company).map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                </div>
              </details>
              <h3 className="font-semibold">{t.waiting}</h3>
              {mail.data.invitees.length === 0 && <p>{t.nobody}</p>}
              <ul aria-label={t.waiting} className="grid gap-2">
                {mail.data.invitees.map((person) => (
                  <li
                    key={`${person.candidateId}:${person.jobId}`}
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 py-1"
                  >
                    <span className="min-w-0 wrap-anywhere">
                      <bdi className="font-medium">{person.name}</bdi>
                      {' · '}
                      <bdi>{person.job}</bdi>
                      {' · '}
                      <bdi>{person.email || t.noAddress}</bdi>
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy || !configured || !person.email}
                      aria-label={`${t.send}: ${person.name}`}
                      onClick={() => queue(person.candidateId, person.jobId)}
                    >
                      {t.send}
                    </Button>
                  </li>
                ))}
              </ul>
              <h3 className="font-semibold">{t.log}</h3>
              {mail.data.log.length === 0 && <p>{t.empty}</p>}
              <ul aria-label={t.log} className="grid gap-2">
                {mail.data.log.map((entry) => (
                  <li
                    key={entry.id}
                    data-status={entry.status}
                    className="grid gap-1 border-b border-border/70 py-1 wrap-anywhere"
                  >
                    <span>
                      <bdi className="font-medium">{entry.name}</bdi>
                      {' · '}
                      <bdi>{entry.job}</bdi>
                      {' · '}
                      <bdi>{entry.email}</bdi>
                    </span>
                    <span>
                      {t.status[entry.status]}
                      {reasons.has(entry.reason ?? '') &&
                        ` · ${reasons.get(entry.reason ?? '')}`}
                      {' · '}
                      {t.attempts(entry.attempts)}
                    </span>
                    <span className="text-muted-foreground">
                      {entry.sentAt
                        ? `${t.sentAt}: ${time(entry.sentAt)}`
                        : `${t.scheduled}: ${time(entry.sendAt)}`}
                      {entry.retryAt && ` · ${t.retryAt}: ${time(entry.retryAt)}`}
                    </span>
                    {entry.status === 'pending' && (
                      <Button
                        type="button"
                        variant="outline"
                        className="justify-self-start"
                        disabled={busy}
                        aria-label={`${t.cancel}: ${entry.name}`}
                        onClick={() =>
                          void attempt(() =>
                            cancelRecruitmentMailServerFn({
                              data: { workspaceSlug, messageId: entry.id }
                            })
                          )
                        }
                      >
                        {t.cancel}
                      </Button>
                    )}
                    {(entry.status === 'failed' || entry.status === 'cancelled') && (
                      <Button
                        type="button"
                        variant="outline"
                        className="justify-self-start"
                        disabled={busy || !configured}
                        aria-label={`${t.again}: ${entry.name}`}
                        onClick={() => queue(entry.candidateId, entry.jobId)}
                      >
                        {t.again}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
              <Button
                type="button"
                className="justify-self-start"
                disabled={busy || !configured}
                onClick={() =>
                  void attempt(() =>
                    sendDueRecruitmentMailServerFn({ data: { workspaceSlug } })
                  )
                }
              >
                {t.sendDue}
              </Button>
            </>
          )}
        </div>
      )}
    </section>
  )
}
