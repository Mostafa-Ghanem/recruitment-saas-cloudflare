import { env } from 'cloudflare:workers'
import { PROCESSING_TERMS_VERSION } from '../privacy-versions'
import { cvScanConfigured } from './cv-scan-config'
import {
  type PublicCareersData,
  type PublicCareersInput,
  type PublicRecruitmentJob
} from './public-careers'
import {
  careersCacheSlot,
  publicCareersPageSize as pageSize,
  readCachedCareers,
  writeCachedCareers
} from './public-careers-cache'

/**
 * Anonymous read: only public workspace name and published job fields,
 * never an HR user, candidate, application, or other tenant-private data.
 * Draft and closed roles are never disclosed.
 *
 * Anonymous GETs are served from the edge cache (`public-careers-cache.ts`)
 * when an entry exists; only a found, active workspace's in-range page is
 * stored, so unknown slugs, suspended workspaces and clamped page numbers
 * always read D1 and never fill the cache.
 */
export async function loadPublicCareersHandler(
  input: PublicCareersInput
): Promise<PublicCareersData> {
  const slug = input.workspaceSlug.trim()
  const disabled = {
    cvEnabled: false,
    enabled: false,
    siteKey: '',
    privacyPolicyUrl: '',
    retentionMonths: null
  }
  const empty: PublicCareersData = {
    company: '',
    slug,
    jobs: [],
    totalJobs: 0,
    page: 1,
    pageCount: 1,
    applicationConfig: disabled
  }
  if (!slug || slug.length > 120 || !env.DB) {
    return empty
  }
  const slot = careersCacheSlot(slug, input.page)
  const cached = slot && (await readCachedCareers(slot))
  if (cached) {
    return cached
  }
  const workspace = await env.DB.prepare(
    "SELECT id,name FROM workspaces WHERE slug=? AND suspensionStatus='active' LIMIT 1"
  )
    .bind(slug)
    .first<{ id: string; name: string }>()
  if (!workspace) {
    return empty
  }
  const count = await env.DB.prepare(
    "SELECT COUNT(*) AS total FROM recruitment_jobs WHERE workspace_id=? AND status='published'"
  )
    .bind(workspace.id)
    .first<{ total: number }>()
  const totalJobs = count?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(totalJobs / pageSize))
  const page = Math.min(input.page, pageCount)
  const result =
    await env.DB.prepare(`SELECT id,title,department,location,employment_type,description,created_at
    FROM recruitment_jobs
    WHERE workspace_id=? AND status='published'
    ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?`)
      .bind(workspace.id, pageSize, (page - 1) * pageSize)
      .all<PublicRecruitmentJob>()
  const settings =
    await env.DB.prepare(`SELECT s.accept_applications,s.privacy_policy_url,
      p.terms_version,p.unsuccessful_months
    FROM recruitment_application_settings s
    LEFT JOIN recruitment_privacy_settings p ON p.workspace_id=s.workspace_id
    WHERE s.workspace_id=? LIMIT 1`)
      .bind(workspace.id)
      .first<{
        accept_applications: number
        privacy_policy_url: string
        terms_version: string | null
        unsuccessful_months: number | null
      }>()
  const privacyUrl = URL.parse(settings?.privacy_policy_url ?? '')
  const validPrivacy =
    privacyUrl?.protocol === 'https:' &&
    !privacyUrl.username &&
    !privacyUrl.password &&
    !privacyUrl.hash &&
    privacyUrl.hostname.length > 3
  const enabled =
    env.RECRUITMENT_PUBLIC_APPLY_ENABLED === 'true' &&
    Boolean(env.TURNSTILE_SECRET_KEY && env.TURNSTILE_SITE_KEY) &&
    settings?.accept_applications === 1 &&
    settings.terms_version === PROCESSING_TERMS_VERSION &&
    validPrivacy
  const data: PublicCareersData = {
    company: workspace.name,
    slug,
    jobs: result.results,
    page,
    pageCount,
    totalJobs,
    applicationConfig: enabled
      ? {
          enabled: true,
          cvEnabled: Boolean(
            env.RECRUITMENT_CV_BUCKET &&
            cvScanConfigured(env.RECRUITMENT_CV_SCAN_URL, env.RECRUITMENT_CV_SCAN_TOKEN)
          ),
          siteKey: env.TURNSTILE_SITE_KEY || '',
          privacyPolicyUrl: privacyUrl.href,
          retentionMonths: settings.unsuccessful_months
        }
      : disabled
  }
  if (slot && page === input.page) {
    await writeCachedCareers(slot, data)
  }
  return data
}
