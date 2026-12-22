/* oxlint-disable effect/noThrowStatement, effect/noNewError -- TanStack server-function boundary serializes failures as thrown errors; the permission gate runs before D1 access. */
import { MAX_CRITERIA } from './evaluation-record'
import {
  type AddTestInput,
  type CriteriaInput,
  type JobCriteria,
  type RemoveTestInput,
  type SaveCriteriaInput,
  type SaveResult,
  type TestResult,
  type TestsInput
} from './evaluations'
import { authorizedWorkspace, clean } from './recruitment.effects'

export async function loadCriteriaHandler(input: CriteriaInput): Promise<JobCriteria> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const { about } = input
  const row = await db
    .prepare(`SELECT labels,revision FROM recruitment_job_criteria
      WHERE workspace_id=?1 AND job_id=${
        'jobId' in about
          ? '?2'
          : '(SELECT job_id FROM recruitment_applications WHERE workspace_id=?1 AND id=?2)'
      }`)
    .bind(workspaceId, 'jobId' in about ? about.jobId : about.applicationId)
    .first<{ labels: string; revision: number }>()
  if (!row) {
    return { labels: [], revision: 0 }
  }
  const labels: Array<string> = JSON.parse(row.labels)
  return { labels, revision: row.revision }
}

/** New wording applies to new evaluations; earlier ones keep what they scored. */
export async function saveCriteriaHandler(
  input: SaveCriteriaInput
): Promise<SaveResult> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const labels = [...new Set(input.labels.flatMap((label) => clean(label, 80) || []))]
  if (labels.length > MAX_CRITERIA) {
    throw new Error(`Validation: use at most ${MAX_CRITERIA} criteria`)
  }
  const now = new Date().toISOString()
  const write =
    input.revision === 0
      ? db
          .prepare(`INSERT INTO recruitment_job_criteria(workspace_id,job_id,labels,updated_at)
            SELECT j.workspace_id,j.id,?,? FROM recruitment_jobs j
            WHERE j.workspace_id=? AND j.id=?
            ON CONFLICT(workspace_id,job_id) DO NOTHING`)
          .bind(JSON.stringify(labels), now, workspaceId, input.jobId)
      : db
          .prepare(`UPDATE recruitment_job_criteria
            SET labels=?,revision=revision+1,updated_at=?
            WHERE workspace_id=? AND job_id=? AND revision=?`)
          .bind(JSON.stringify(labels), now, workspaceId, input.jobId, input.revision)
  const result = await write.run()
  return result.meta.changes === 0 ? { ok: false, reason: 'stale' } : { ok: true }
}

/** Test results are the recruiters' record; interviewers never receive them. */
export async function loadTestsHandler(input: TestsInput): Promise<Array<TestResult>> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const { results } = await db
    .prepare(`SELECT id,name,score,max_score AS maxScore,created_at AS createdAt
      FROM recruitment_test_results WHERE workspace_id=? AND application_id=?
      ORDER BY created_at DESC,id DESC LIMIT 100`)
    .bind(workspaceId, input.applicationId)
    .all<TestResult>()
  return results
}

export async function addTestHandler(input: AddTestInput): Promise<void> {
  const { db, workspaceId, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  const name = clean(input.name, 120)
  const { score, maxScore } = input
  if (
    !name ||
    !Number.isFinite(score) ||
    !Number.isFinite(maxScore) ||
    score < 0 ||
    maxScore <= 0 ||
    maxScore > 10_000 ||
    score > maxScore
  ) {
    throw new Error('Validation: a test needs a name and a score within its maximum')
  }
  const result = await db
    .prepare(`INSERT INTO recruitment_test_results
      (id,workspace_id,application_id,name,score,max_score,recorded_by_user_id,created_at)
      SELECT ?,workspace_id,id,?,?,?,?,? FROM recruitment_applications
      WHERE workspace_id=? AND id=?`)
    .bind(
      crypto.randomUUID(),
      name,
      score,
      maxScore,
      actorUserId,
      new Date().toISOString(),
      workspaceId,
      input.applicationId
    )
    .run()
  if (result.meta.changes === 0) {
    throw new Error('Application not found in this workspace')
  }
}

/** Removes a mistyped result; the correct one is added again. */
export async function removeTestHandler(input: RemoveTestInput): Promise<void> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  await db
    .prepare('DELETE FROM recruitment_test_results WHERE workspace_id=? AND id=?')
    .bind(workspaceId, input.testId)
    .run()
}
