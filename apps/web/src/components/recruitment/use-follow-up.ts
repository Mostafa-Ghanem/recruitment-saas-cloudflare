import { useQuery, type Query } from '@tanstack/react-query'
import { loadFollowUpServerFn } from '@/lib/server/follow-ups'
import { viewerTimeZone } from '@/lib/viewer-time-zone'

// Every view that shows a follow-up or counts it reloads after a change.
const VIEWS = new Set([
  'follow-up',
  'recruitment',
  'recruitment-browser',
  'recruitment-today',
  'ats-reviews'
])

export function showsFollowUp(query: Query): boolean {
  return VIEWS.has(String(query.queryKey[0]))
}

/** One application's follow-up as the viewer may see it. */
export function useFollowUp(
  workspaceSlug: string,
  actorId: string,
  applicationId: string
) {
  return useQuery({
    queryKey: ['follow-up', actorId, workspaceSlug, applicationId],
    retry: false,
    queryFn: () =>
      loadFollowUpServerFn({
        data: { workspaceSlug, applicationId, timeZone: viewerTimeZone() }
      })
  })
}
