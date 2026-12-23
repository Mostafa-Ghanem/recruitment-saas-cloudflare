import { loadPrivacyServerFn } from '@/lib/server/privacy'

export function privacyQuery(actorId: string, workspaceSlug: string) {
  return {
    queryKey: ['privacy', actorId, workspaceSlug],
    retry: false,
    queryFn: () => loadPrivacyServerFn({ data: { workspaceSlug } })
  }
}
