import { env } from 'cloudflare:workers'
import {
  type PublicCareersData,
  type PublicCareersInput,
  type PublicRecruitmentJob
} from './public-careers'

const pageSize = 60

/**
 * Anonymous read: only public workspace name and published job fields,
 * never an HR user, candidate, application, or other tenant-private data.
 * Draft and closed roles are never disclosed.
 */
export async function loadPublicCareersHandler(
  input: PublicCareersInput
): Promise<PublicCareersData> {
  const slug = input.workspaceSlug.trim()
  const disabled = {
    cvEnabled: false,
    enabled: false,
    siteKey: '',
    privacyPolicyUrl: ''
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
  const settings = await env.DB.prepare(`SELECT accept_applications,privacy_policy_url
    FROM recruitment_application_settings WHERE workspace_id=? LIMIT 1`)
    .bind(workspace.id)
    .first<{ accept_applications: number; privacy_policy_url: string }>()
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
    validPrivacy
  return {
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
            env.RECRUITMENT_CV_SCAN_URL?.startsWith('https://') &&
            env.RECRUITMENT_CV_SCAN_TOKEN?.trim()
          ),
          siteKey: env.TURNSTILE_SITE_KEY || '',
          privacyPolicyUrl: privacyUrl.href
        }
      : disabled
  }
}
