import { getLocale } from '@b2b-saas-starter/i18n/runtime'
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { RecruitmentToday } from './recruitment-today'
import { CandidateProfile } from './candidate-profile'
import { viewerTimeZone } from '@/lib/viewer-time-zone'
import { todayFilters, type TodayFilter } from '@/lib/server/recruitment-today'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { WorkspaceShell } from '@/components/workspace-shell'
import { reviews, evaluateCandidate, type Review } from '@/lib/server/recruitment-team'

const stages = new Map<string, [string, string]>([
  ['new', ['جديد', 'New']],
  ['screening', ['مراجعة', 'Screening']],
  ['shortlisted', ['القائمة المختصرة', 'Shortlisted']],
  ['interview', ['مقابلة', 'Interview']],
  ['offer', ['عرض وظيفي', 'Offer']],
  ['hired', ['تم التوظيف', 'Hired']],
  ['rejected', ['مرفوض', 'Rejected']],
  ['withdrawn', ['انسحب', 'Withdrawn']]
])
function field(fields: FormData, key: string) {
  const value = fields.get(key)
  return value instanceof File ? '' : (value ?? '')
}
export function ReviewQueue({
  workspaceSlug,
  actorId,
  permission
}: {
  workspaceSlug: string
  actorId: string
  permission: string
}) {
  const [page, setPage] = useState(0)
  const [filter, setFilter] = useState<TodayFilter | null>(null)
  const [profileId, setProfileId] = useState<string | null>(null)
  const client = useQueryClient()
  const ar = getLocale() === 'ar'
  const enabled = permission === 'manager' || permission === 'interviewer'
  const queue = useQuery({
    queryKey: ['ats-reviews', workspaceSlug, actorId, permission, page, filter],
    queryFn: () =>
      reviews({
        data: filter
          ? { workspaceSlug, page, filter, timeZone: viewerTimeZone() }
          : { workspaceSlug, page }
      }),
    enabled,
    gcTime: 0,
    retry: false
  })
  const save = useMutation({
    mutationFn: (data: Review) => evaluateCandidate({ data }),
    onSuccess: () => {
      void queue.refetch()
      void client.invalidateQueries({ queryKey: ['recruitment-today'] })
      void client.invalidateQueries({ queryKey: ['candidate-profile'] })
    }
  })
  return (
    <WorkspaceShell
      workspaceSlug={workspaceSlug}
      viewer={{ role: 'member' }}
      layout="wide"
    >
      <section className="mx-auto max-w-3xl space-y-5" dir={ar ? 'rtl' : 'ltr'}>
        <h1 className="text-2xl font-semibold">
          {ar ? 'تقييم المرشحين' : 'Candidate reviews'}
        </h1>
        {enabled && (
          <CandidateProfile
            workspaceSlug={workspaceSlug}
            applicationId={profileId}
            actorId={actorId}
            ar={ar}
            onClose={() => {
              const current = profileId
              setProfileId(null)
              // Back to the row of the candidate the reader ended on.
              requestAnimationFrame(() =>
                document
                  .querySelector<HTMLElement>(
                    `[data-profile-trigger="${CSS.escape(current ?? '')}"]`
                  )
                  ?.focus()
              )
            }}
            siblings={(queue.data ?? [])
              .slice(0, 20)
              .map((row) => ({ id: row.id, name: row.name }))}
            onNavigate={setProfileId}
          />
        )}
        {enabled && (
          <RecruitmentToday
            workspaceSlug={workspaceSlug}
            actorId={actorId}
            ar={ar}
            onOpen={(metric) => {
              if (metric !== 'approvals') {
                setFilter(todayFilters[metric])
              }
              setPage(0)
            }}
          />
        )}
        {enabled && filter && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>
              {filter === 'today' && (ar ? 'مقابلات اليوم' : "Today's interviews")}
              {filter === 'evaluation' &&
                (ar ? 'بانتظار تقييمك' : 'Awaiting your evaluation')}
              {filter === 'overdue' &&
                (ar ? 'متابعاتك المتأخرة' : 'Your overdue follow-ups')}
              {filter === 'due' &&
                (ar ? 'متابعاتك اليوم' : 'Your follow-ups due today')}
            </span>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => {
                setFilter(null)
                setPage(0)
              }}
            >
              {ar ? 'عرض الكل' : 'Show all'}
            </Button>
          </div>
        )}
        {enabled && queue.isPending && <p>…</p>}
        {enabled && queue.isError && (
          <p role="alert">{ar ? 'تعذر التحميل' : 'Unable to load reviews'}</p>
        )}
        {enabled && queue.isSuccess && (
          <>
            {!queue.data.length && (
              <p>{ar ? 'لا توجد طلبات للمراجعة' : 'No applications to review'}</p>
            )}
            {queue.data.slice(0, 20).map((row) => (
              <form
                className="space-y-3 rounded-xl border bg-card p-5"
                key={row.id}
                onSubmit={(e) => {
                  e.preventDefault()
                  const form = e.currentTarget
                  const fields = new FormData(form)
                  save.mutate(
                    {
                      workspaceSlug,
                      applicationId: row.id,
                      score: Number(fields.get('score')),
                      details: field(fields, 'details')
                    },
                    { onSuccess: () => form.reset() }
                  )
                }}
              >
                <h2 className="wrap-anywhere font-semibold">
                  <Button
                    type="button"
                    variant="link"
                    className="h-auto whitespace-normal p-0 text-start text-base font-semibold text-foreground"
                    aria-label={
                      ar ? `افتح ملف ${row.name}` : `Open ${row.name}'s profile`
                    }
                    data-profile-trigger={row.id}
                    onClick={() => setProfileId(row.id)}
                  >
                    <bdi>{row.name}</bdi>
                  </Button>{' '}
                  · <bdi>{row.title}</bdi>
                </h2>
                <p>
                  {stages.get(row.stage)?.[ar ? 0 : 1] ?? '—'} ·{' '}
                  {ar ? 'تقييماتك' : 'Your reviews'} {row.submitted}
                </p>
                <Label>
                  {ar ? 'الدرجة من ٥' : 'Rating out of 5'}{' '}
                  <select
                    className="rounded-sm border bg-background p-2"
                    name="score"
                    defaultValue=""
                    required
                  >
                    <option value="">—</option>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </Label>
                <Textarea
                  aria-label={ar ? 'التقييم' : 'Feedback'}
                  name="details"
                  maxLength={2000}
                  required
                />
                <Button disabled={save.isPending} type="submit">
                  {ar ? 'تسجيل التقييم' : 'Submit feedback'}
                </Button>
                {save.variables?.applicationId === row.id && (
                  <output>
                    {save.isError && (ar ? 'تعذر الحفظ' : 'Save failed')}
                    {save.isSuccess && (ar ? 'تم الحفظ' : 'Saved')}
                  </output>
                )}
              </form>
            ))}
            <Button disabled={!page} onClick={() => setPage(page - 1)}>
              {ar ? 'السابق' : 'Previous'}
            </Button>
            <Button
              disabled={queue.data.length <= 20}
              onClick={() => setPage(page + 1)}
            >
              {ar ? 'التالي' : 'Next'}
            </Button>
          </>
        )}
        {!enabled && (
          <p>
            {ar
              ? 'اطلب من مسؤول الشركة إسناد وظيفة لك.'
              : 'Ask an administrator for a recruitment assignment.'}
          </p>
        )}
      </section>
    </WorkspaceShell>
  )
}
