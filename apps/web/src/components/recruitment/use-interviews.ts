import { useQuery, type Query } from '@tanstack/react-query'
import {
  loadInterviewOptionsServerFn,
  loadInterviewsServerFn,
  type InterviewOptionsInput,
  type ListInterviewsInput
} from '@/lib/server/interviews'

// Every view that shows an interview or counts it reloads after a change.
const VIEWS = new Set([
  'interviews',
  'candidate-profile',
  'recruitment-today',
  'recruitment-browser',
  'hiring-activity',
  'ats-reviews'
])

export function showsInterviews(query: Query): boolean {
  return VIEWS.has(String(query.queryKey[0]))
}

export function useInterviews(
  workspaceSlug: string,
  actorId: string,
  show: ListInterviewsInput['show']
) {
  return useQuery({
    queryKey: ['interviews', actorId, workspaceSlug, show],
    retry: false,
    queryFn: () => loadInterviewsServerFn({ data: { workspaceSlug, show } })
  })
}

/** Read afresh for each form: who is open or has access changes. */
export function useInterviewOptions(
  workspaceSlug: string,
  about: InterviewOptionsInput['about']
) {
  return useQuery({
    queryKey: ['interview-options', workspaceSlug, about],
    retry: false,
    gcTime: 0,
    queryFn: () => loadInterviewOptionsServerFn({ data: { workspaceSlug, about } })
  })
}
