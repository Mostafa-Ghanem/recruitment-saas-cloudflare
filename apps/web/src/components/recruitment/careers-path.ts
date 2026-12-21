import { type RecruitmentJob } from '@/lib/server/recruitment'

/** Relative careers URL for one job; the intake records both UTM values. */
export function careersPath(
  workspaceSlug: string,
  job: Pick<RecruitmentJob, 'id' | 'public_page'>,
  source: string,
  campaign: string
) {
  const query = new URLSearchParams({ page: String(job.public_page) })
  if (source.trim()) {
    query.set('utm_source', source.trim())
  }
  if (campaign.trim()) {
    query.set('utm_campaign', campaign.trim())
  }
  return `/careers/${encodeURIComponent(workspaceSlug)}?${query}#job-${encodeURIComponent(job.id)}`
}
