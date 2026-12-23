import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { InterviewCard } from './interview-card'
import { InterviewDialog, type InterviewRequest } from './interview-dialog'
import { InterviewInvite } from './offer-sharing'
import { interviewWords } from './interview-words'
import { useInterviews } from './use-interviews'

/** One application's interviews, and for recruiters booking and changing them. */
export function InterviewSection({
  workspaceSlug,
  actorId,
  application,
  email,
  ar
}: {
  workspaceSlug: string
  actorId: string
  application: { id: string; jobId: string; stage: string }
  /** For the invitation draft; only recruiters hold it. */
  email: string | null
  ar: boolean
}) {
  const t = interviewWords[ar ? 'ar' : 'en']
  const [request, setRequest] = useState<InterviewRequest | null>(null)
  const query = useInterviews(workspaceSlug, actorId, {
    applicationId: application.id
  })
  const canManage = query.data?.canManage === true
  const closed = ['hired', 'rejected', 'withdrawn'].includes(application.stage)
  return (
    <div data-interviews className="grid min-w-0 gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-medium">{t.title}</h4>
        {canManage && !closed && (
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() =>
              setRequest({
                kind: 'book',
                jobId: application.jobId,
                applicationId: application.id
              })
            }
          >
            {t.book}
          </Button>
        )}
      </div>
      {query.isPending && <output>{t.loading}</output>}
      {query.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-2">
          {t.loadFailed}
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => void query.refetch()}
          >
            {t.retry}
          </Button>
        </div>
      )}
      {query.data?.interviews.length === 0 && (
        <p className="text-muted-foreground">{t.none}</p>
      )}
      {query.data?.interviews.map((interview) => (
        <div key={interview.id} className="grid gap-1.5">
          <InterviewCard
            interview={interview}
            ar={ar}
            t={t}
            attendance={
              canManage ? { workspaceSlug, applicationId: application.id } : undefined
            }
            onAsk={canManage ? setRequest : undefined}
          />
          {canManage && interview.state === 'scheduled' && (
            <InterviewInvite interview={interview} email={email ?? ''} ar={ar} />
          )}
        </div>
      ))}
      <InterviewDialog
        workspaceSlug={workspaceSlug}
        request={request}
        ar={ar}
        onClose={() => setRequest(null)}
      />
    </div>
  )
}
