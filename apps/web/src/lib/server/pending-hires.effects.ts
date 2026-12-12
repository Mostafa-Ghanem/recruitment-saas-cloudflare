/* oxlint-disable effect/noThrowStatement, effect/noNewError -- Server function errors are serialized at the TanStack boundary. */
import {
  type QueueInput,
  type ConversionInput,
  type ChecklistInput,
  type Hire
} from './pending-hires'
import { authorizedWorkspace } from './recruitment.effects'

async function hrWorkspace(slug: string) {
  const context = await authorizedWorkspace(slug)
  if (context.role !== 'owner' && context.role !== 'admin') {
    throw new Error('HR approval requires an administrator')
  }
  return context
}

export async function loadHires(input: QueueInput) {
  const { workspaceId, db } = await hrWorkspace(input.workspaceSlug)
  if (!Number.isSafeInteger(input.page) || input.page < 0 || input.page > 1_000_000) {
    throw new Error('Invalid page')
  }
  const query = input.employees
    ? `SELECT id,full_name AS name,email,phone,title,department,start_date AS startDate,
      documents,access,orientation FROM hr_employees WHERE workspace_id=?
      ORDER BY start_date DESC,id DESC LIMIT 21 OFFSET ?`
    : `SELECT a.id,c.full_name AS name,c.email,c.phone,j.title,j.department,
       '' AS startDate,0 AS documents,0 AS access,0 AS orientation
      FROM recruitment_hiring_activities h
      JOIN recruitment_applications a ON a.workspace_id=h.workspace_id AND a.id=h.application_id
      JOIN recruitment_candidates c ON c.workspace_id=a.workspace_id AND c.id=a.candidate_id
      JOIN recruitment_jobs j ON j.workspace_id=a.workspace_id AND j.id=a.job_id
      WHERE h.workspace_id=? AND h.kind='handoff' AND a.stage='hired'
        AND NOT EXISTS (SELECT 1 FROM hr_employees e
          WHERE e.workspace_id=a.workspace_id AND e.candidate_id=a.candidate_id)
      ORDER BY h.created_at,h.id LIMIT 21 OFFSET ?`
  const { results } = await db
    .prepare(query)
    .bind(workspaceId, input.page * 20)
    .all<Hire>()
  return { rows: results.slice(0, 20), more: results.length > 20 }
}

export async function convertHire(input: ConversionInput): Promise<void> {
  const { workspaceId, actorUserId, db } = await hrWorkspace(input.workspaceSlug)
  const date = new Date(input.startDate)
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== input.startDate
  ) {
    throw new Error('Invalid start date')
  }
  // Snapshot only the approved fields. Stage and handoff eligibility are checked
  // in the write itself. Unique constraints prevent concurrent duplicate hires.
  const result = await db
    .prepare(`INSERT INTO hr_employees
    (id,workspace_id,application_id,candidate_id,full_name,email,phone,title,department,start_date,approved_by,created_at)
    SELECT ?,a.workspace_id,a.id,c.id,c.full_name,c.email,c.phone,j.title,j.department,?,?,?
    FROM recruitment_applications a
    JOIN recruitment_candidates c ON c.workspace_id=a.workspace_id AND c.id=a.candidate_id
    JOIN recruitment_jobs j ON j.workspace_id=a.workspace_id AND j.id=a.job_id
    JOIN recruitment_hiring_activities h ON h.workspace_id=a.workspace_id AND h.application_id=a.id
    WHERE a.workspace_id=? AND a.id=? AND h.kind='handoff' AND a.stage='hired'
    ON CONFLICT DO NOTHING`)
    .bind(
      crypto.randomUUID(),
      input.startDate,
      actorUserId,
      new Date().toISOString(),
      workspaceId,
      input.applicationId
    )
    .run()
  if (result.meta.changes !== 1) {
    throw new Error('Hire unavailable or already approved')
  }
}

export async function setOnboardingTask(input: ChecklistInput): Promise<void> {
  const { workspaceId, db } = await hrWorkspace(input.workspaceSlug)
  const result = await db
    .prepare(`UPDATE hr_employees SET
      documents=CASE WHEN ?='documents' THEN ? ELSE documents END,
      access=CASE WHEN ?='access' THEN ? ELSE access END,
      orientation=CASE WHEN ?='orientation' THEN ? ELSE orientation END
      WHERE workspace_id=? AND id=?`)
    .bind(
      input.task,
      Number(input.done),
      input.task,
      Number(input.done),
      input.task,
      Number(input.done),
      workspaceId,
      input.employeeId
    )
    .run()
  if (result.meta.changes !== 1) {
    throw new Error('Employee unavailable')
  }
}
