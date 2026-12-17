import { createFileRoute } from '@tanstack/react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { loadPageQuery, pageQueryOptions } from '@/lib/page-query'
import { pageTitle } from '@/components/page/page-title'
import { RoutePending } from '@/components/route-pending'
import { WorkspaceSettingsPage } from '@/components/workspace-settings-page'
import { loadSettingsHubServerFn } from '@/lib/server/settings-hub'
import { m } from '@b2b-saas-starter/i18n/messages'

// The auth gate lives on the /workspaces layout route (workspaces.tsx);
// `context.session` arrives from there.
function settingsQuery(actorId: string, workspaceSlug: string) {
  return pageQueryOptions(['workspace-settings', actorId, workspaceSlug], () =>
    loadSettingsHubServerFn({ data: { workspaceSlug } })
  )
}

export const Route = createFileRoute('/workspaces/$workspaceSlug/settings')({
  // The loader assembles the payload per actor: a segment the actor may not
  // read is never read, so it arrives as `null` rather than as data the
  // component has to remember to hide.
  loader: ({ params, context }) =>
    loadPageQuery(
      context.queryClient,
      settingsQuery(context.session.user.id, params.workspaceSlug)
    ),
  pendingComponent: RoutePending,
  component: WorkspaceSettingsRoute,
  head: ({ params }) => ({
    meta: [{ title: pageTitle(m.public_meta_settings(), params.workspaceSlug) }]
  })
})

/**
 * The route's thin wrapper: reads the params and loader data the router
 * resolved, and hands them to the page. Keeping the two apart is what lets the
 * page be rendered from a test with plain props — no route tree, no loader,
 * and no mocked router. The page itself lives in
 * `components/workspace-settings-page.tsx` — a page exported from the route
 * file would pin its import graph into the route tree every page preloads.
 */
function WorkspaceSettingsRoute() {
  const { workspaceSlug } = Route.useParams()
  const { data } = useSuspenseQuery(
    settingsQuery(Route.useRouteContext().session.user.id, workspaceSlug)
  )
  const session = Route.useRouteContext().session
  return (
    <WorkspaceSettingsPage
      workspaceSlug={workspaceSlug}
      data={data.settings}
      team={data.team}
      recruitment={data.recruitment}
      systemRole={session.user.role}
      actorUserId={session.user.id}
    />
  )
}
