import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'

import { loadRecruitmentPlanServerFn } from '@/lib/server/recruitment-plan'
import { planWords } from './plan-words'

/** The plan and how much of each recruitment ceiling is used. */
export function RecruitmentPlan({
  workspaceSlug,
  actorId,
  ar
}: {
  workspaceSlug: string
  actorId: string
  ar: boolean
}) {
  const t = planWords(ar)
  const usage = useQuery({
    queryKey: ['recruitment-plan', actorId, workspaceSlug],
    retry: false,
    queryFn: () => loadRecruitmentPlanServerFn({ data: { workspaceSlug } })
  }).data
  if (!usage) {
    return null
  }
  const plans: Record<string, string> = t.plans
  const rows = [
    [t.openJobs, usage.openJobs],
    [t.candidates, usage.candidates]
  ] as const
  const full = rows.some(([, row]) => row.limit !== null && row.used >= row.limit)
  return (
    <section
      aria-label={t.title}
      className="bg-card grid gap-2 rounded-xl border p-4 text-sm"
    >
      <h2 className="font-semibold">
        {t.title}: {plans[usage.planId] ?? usage.planId}
      </h2>
      <dl className="flex flex-wrap gap-x-6 gap-y-1">
        {rows.map(([label, row]) => (
          <div key={label} className="flex gap-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd>{row.limit === null ? t.unlimited : t.of(row.used, row.limit)}</dd>
          </div>
        ))}
      </dl>
      {full && <p className="text-destructive">{t.full}</p>}
      <p className="text-muted-foreground text-xs">{t.provisional}</p>
      <Link
        to="/workspaces/$workspaceSlug/billing"
        params={{ workspaceSlug }}
        className="w-fit underline underline-offset-4"
      >
        {t.billing}
      </Link>
    </section>
  )
}
