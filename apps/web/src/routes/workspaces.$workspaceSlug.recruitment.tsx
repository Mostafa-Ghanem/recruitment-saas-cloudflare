import { getLocale } from '@b2b-saas-starter/i18n/runtime'
import { accessForViewer } from '@/lib/server/recruitment-team'
import { ReviewQueue } from '@/components/recruitment/recruitment-team'
import { createFileRoute } from '@tanstack/react-router'
import { loadPageQuery, pageQueryOptions } from '@/lib/page-query'
import { RoutePending } from '@/components/route-pending'
import { RecruitmentDashboard } from '@/components/recruitment/recruitment-dashboard'
import { loadRecruitmentServerFn } from '@/lib/server/recruitment'
import { useSuspenseQuery } from '@tanstack/react-query'

function recruitmentQuery(actorId: string, workspaceSlug: string) {
  return pageQueryOptions(['recruitment', actorId, workspaceSlug], async () => {
    const permission = await accessForViewer({ data: { workspaceSlug } })
    if (permission === 'admin' || permission === 'recruiter') {
      return {
        permission,
        overview: await loadRecruitmentServerFn({ data: { workspaceSlug } })
      }
    }
    return { permission, overview: null }
  })
}

export const Route = createFileRoute('/workspaces/$workspaceSlug/recruitment')({
  loader: ({ params, context }) =>
    loadPageQuery(
      context.queryClient,
      recruitmentQuery(context.session.user.id, params.workspaceSlug)
    ),
  pendingComponent: RoutePending,
  component: RecruitmentRoute,
  head: () => ({
    meta: [
      { title: getLocale() === 'ar' ? 'التوظيف | HireFlow' : 'Recruitment | HireFlow' }
    ]
  })
})

function RecruitmentRoute() {
  const { workspaceSlug } = Route.useParams()
  const session = Route.useRouteContext().session
  const { data } = useSuspenseQuery(recruitmentQuery(session.user.id, workspaceSlug))
  if (!data.overview) {
    return (
      <ReviewQueue
        key={workspaceSlug}
        workspaceSlug={workspaceSlug}
        actorId={session.user.id}
        permission={data.permission}
      />
    )
  }
  return (
    <RecruitmentDashboard
      key={workspaceSlug}
      actorId={session.user.id}
      workspaceSlug={workspaceSlug}
      data={data.overview}
      systemRole={session.user.role}
    />
  )
}
