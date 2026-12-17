/* oxlint-disable effect/noThrowStatement, effect/noNewError -- TanStack server-function boundary serializes failures as thrown errors; the permission gate runs before D1 access. */
import { type RecruitmentJob, type RecruitmentJobDetail } from './recruitment'
import { authorizedWorkspace } from './recruitment.effects'

/**
 * One job with its own pipeline: stage counts and the newest applications.
 * Same gate as the jobs list (administrators and recruiters); every statement
 * is scoped to the resolved workspace id, so another company's job id reads
 * as not found.
 */
export async function loadRecruitmentJobHandler(input: {
  workspaceSlug: string
  jobId: string
}): Promise<RecruitmentJobDetail> {
  const { workspaceId, db } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const job = await db
    .prepare(`SELECT j.id,j.title,j.department,j.location,j.employment_type,j.description,
      j.status,j.created_at,j.updated_at,
      CASE WHEN j.status='published' THEN 1 + (
        SELECT COUNT(*) / 60 FROM recruitment_jobs newer
        WHERE newer.workspace_id=j.workspace_id AND newer.status='published'
        AND (newer.created_at,newer.id) > (j.created_at,j.id)
      ) ELSE 1 END AS public_page,
      (SELECT COUNT(*) FROM recruitment_applications a
        WHERE a.workspace_id=j.workspace_id AND a.job_id=j.id) AS application_count
      FROM recruitment_jobs j WHERE j.workspace_id=? AND j.id=? LIMIT 1`)
    .bind(workspaceId, input.jobId)
    .first<RecruitmentJob>()
  if (!job) {
    throw new Error('Job not found')
  }
  // oxlint-disable-next-line effect/noNewPromise -- D1 read-only queries run concurrently; Promise.all is the Cloudflare API boundary
  const [stageRows, applicationRows] = await Promise.all([
    db
      .prepare(`SELECT stage,COUNT(*) AS count FROM recruitment_applications
        WHERE workspace_id=? AND job_id=? GROUP BY stage`)
      .bind(workspaceId, job.id)
      .all<{ stage: string; count: number }>(),
    db
      .prepare(`SELECT a.id,c.full_name,a.stage,a.created_at
        FROM recruitment_applications a
        JOIN recruitment_candidates c ON c.id=a.candidate_id AND c.workspace_id=a.workspace_id
        WHERE a.workspace_id=? AND a.job_id=?
        ORDER BY a.created_at DESC,a.id DESC LIMIT 21`)
      .bind(workspaceId, job.id)
      .all<RecruitmentJobDetail['applications'][number]>()
  ])
  const applications = applicationRows.results
  return {
    job,
    stages: Object.fromEntries(stageRows.results.map((row) => [row.stage, row.count])),
    applications: applications.slice(0, 20),
    moreApplications: applications.length > 20
  }
}
