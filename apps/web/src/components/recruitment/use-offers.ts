import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { loadOfferTemplatesServerFn } from '@/lib/server/offer-templates'
import { loadOffersServerFn, type OfferResult } from '@/lib/server/offers'

// Every view that shows an offer, or counts what waits for a decision.
const VIEWS = new Set([
  'offers',
  'pending-offers',
  'pending-hires',
  'candidate-profile',
  'recruitment-today',
  'hiring-activity'
])

export function useOffers(
  workspaceSlug: string,
  actorId: string,
  applicationId: string
) {
  return useQuery({
    queryKey: ['offers', actorId, workspaceSlug, applicationId],
    retry: false,
    queryFn: () => loadOffersServerFn({ data: { workspaceSlug, applicationId } })
  })
}

/** Read afresh for each form. An offer can always be written without one. */
export function useOfferTemplates(workspaceSlug: string) {
  return useQuery({
    queryKey: ['offer-templates', workspaceSlug],
    retry: false,
    gcTime: 0,
    queryFn: () => loadOfferTemplatesServerFn({ data: { workspaceSlug } })
  })
}

/** Saves, then reloads what shows offers; a refused save reloads them too. */
export function useOfferSave<Input>(
  run: (input: Input) => Promise<OfferResult>,
  onSaved?: () => void
) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: run,
    retry: false,
    onSuccess: (result) => {
      void client.invalidateQueries({
        predicate: (query) => VIEWS.has(String(query.queryKey[0]))
      })
      if (result.ok) {
        onSaved?.()
      }
    }
  })
}
