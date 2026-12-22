import { useQuery } from '@tanstack/react-query'
import { loadMarketSettingsServerFn } from '@/lib/server/market-settings'

/** The company's saved market defaults; forms work without them. */
export function useMarketSettings(workspaceSlug: string) {
  return useQuery({
    queryKey: ['recruitment-market', workspaceSlug],
    retry: false,
    queryFn: () => loadMarketSettingsServerFn({ data: { workspaceSlug } })
  })
}
