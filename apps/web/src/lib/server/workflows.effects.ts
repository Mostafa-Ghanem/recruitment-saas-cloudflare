/* oxlint-disable effect/noThrowStatement, effect/noNewError -- TanStack server-function boundary serializes failures as thrown errors; the permission gate runs before D1 access. */
import { Schema } from 'effect'
import { type WorkflowKey, workflowSteps } from '@/lib/workflow-templates'
import { authorizedWorkspace } from './recruitment.effects'
import {
  type ApplicationWorkflow,
  type JobWorkflow,
  type SetWorkflowInput,
  type StepInput,
  type WorkflowResult
} from './workflows'

const decodeSteps = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.mutable(
      Schema.Array(
        Schema.Struct({
          key: Schema.String,
          stage: Schema.String,
          ar: Schema.String,
          en: Schema.String
        })
      )
    )
  )
)

type VersionRow = { id: string; version: number; template: WorkflowKey; steps: string }

/** Recruiters and administrators, like every handler here. */
export async function loadJobWorkflowHandler(input: {
  workspaceSlug: string
  jobId: string
}): Promise<JobWorkflow> {
  const { workspaceId, db } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const current = await db
    .prepare(`SELECT id,version,template,steps FROM recruitment_workflows
      WHERE workspace_id=? AND job_id=? ORDER BY version DESC LIMIT 1`)
    .bind(workspaceId, input.jobId)
    .first<VersionRow>()
  if (!current) {
    return { version: 0, template: null, steps: [], onEarlier: 0 }
  }
  const earlier = await db
    .prepare(`SELECT count(*) AS n FROM recruitment_applications
      WHERE workspace_id=? AND job_id=? AND workflow_id<>?`)
    .bind(workspaceId, input.jobId, current.id)
    .first<{ n: number }>()
  return {
    version: current.version,
    template: current.template,
    steps: decodeSteps(current.steps),
    onEarlier: earlier?.n ?? 0
  }
}

/**
 * Adds the next version. Applications keep the version they already have; those
 * received before the job had any workflow take its first one.
 */
export async function setJobWorkflowHandler(
  input: SetWorkflowInput
): Promise<WorkflowResult> {
  const { workspaceId, db } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const id = crypto.randomUUID()
  const [insert] = await db.batch([
    db
      .prepare(`INSERT INTO recruitment_workflows
        (id,workspace_id,job_id,version,template,steps,created_at)
        SELECT ?,j.workspace_id,j.id,?,?,?,? FROM recruitment_jobs j
        WHERE j.workspace_id=? AND j.id=? AND ?=(
          SELECT coalesce(max(w.version),0) FROM recruitment_workflows w
          WHERE w.workspace_id=j.workspace_id AND w.job_id=j.id)`)
      .bind(
        id,
        input.expectedVersion + 1,
        input.template,
        JSON.stringify(workflowSteps(input.template)),
        new Date().toISOString(),
        workspaceId,
        input.jobId,
        input.expectedVersion
      ),
    db
      .prepare(`UPDATE recruitment_applications SET workflow_id=?
        WHERE changes()=1 AND workspace_id=? AND job_id=? AND workflow_id IS NULL`)
      .bind(id, workspaceId, input.jobId)
  ])
  return insert?.meta.changes ? { ok: true } : { ok: false, reason: 'stale' }
}

export async function loadApplicationWorkflowHandler(input: {
  workspaceSlug: string
  applicationId: string
}): Promise<ApplicationWorkflow | null> {
  const { workspaceId, db } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const row = await db
    .prepare(`SELECT w.id,w.version,w.template,w.steps FROM recruitment_applications a
      JOIN recruitment_workflows w ON w.id=a.workflow_id AND w.workspace_id=a.workspace_id
      WHERE a.workspace_id=? AND a.id=?`)
    .bind(workspaceId, input.applicationId)
    .first<VersionRow>()
  if (!row) {
    return null
  }
  const done = await db
    .prepare(`SELECT step_key FROM recruitment_application_steps
      WHERE workspace_id=? AND application_id=?`)
    .bind(workspaceId, input.applicationId)
    .all<{ step_key: string }>()
  return {
    version: row.version,
    template: row.template,
    steps: decodeSteps(row.steps),
    done: done.results.map((step) => step.step_key)
  }
}

export async function setWorkflowStepHandler(input: StepInput): Promise<void> {
  const { workspaceId, actorUserId, db } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  if (!input.done) {
    await db
      .prepare(`DELETE FROM recruitment_application_steps
        WHERE workspace_id=? AND application_id=? AND step_key=?`)
      .bind(workspaceId, input.applicationId, input.stepKey)
      .run()
    return
  }
  // Only a step of the application's own version can be recorded. A repeat keeps
  // the first record of who did it and when.
  const insert = await db
    .prepare(`INSERT INTO recruitment_application_steps
      (workspace_id,application_id,step_key,actor_user_id,done_at)
      SELECT a.workspace_id,a.id,?,?,? FROM recruitment_applications a
      JOIN recruitment_workflows w ON w.id=a.workflow_id AND w.workspace_id=a.workspace_id
      WHERE a.workspace_id=? AND a.id=? AND EXISTS (
        SELECT 1 FROM json_each(w.steps) s WHERE json_extract(s.value,'$.key')=?)
      ON CONFLICT DO UPDATE SET step_key=excluded.step_key`)
    .bind(
      input.stepKey,
      actorUserId,
      new Date().toISOString(),
      workspaceId,
      input.applicationId,
      input.stepKey
    )
    .run()
  if (insert.meta.changes === 0) {
    throw new Error('Step not found on this application')
  }
}
