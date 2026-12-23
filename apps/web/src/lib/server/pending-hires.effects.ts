/* oxlint-disable effect/noThrowStatement, effect/noNewError -- Server function errors are serialized at the TanStack boundary. */
import {
  type QueueInput,
  type ConversionInput,
  type Hire,
  type HireQueue
} from './pending-hires'
import { type OnboardingTask, type TaskOwner } from './onboarding'
import { newestOfferSql } from './offer-record'
import { authorizedWorkspace } from './recruitment.effects'
import { pendingApprovalSql } from './recruitment-today-window'

async function hrWorkspace(slug: string) {
  const context = await authorizedWorkspace(slug)
  if (context.role !== 'owner' && context.role !== 'admin') {
    throw new Error('HR approval requires an administrator')
  }
  return context
}

const FIRST_TASKS = {
  ar: ['مراجعة المستندات', 'تجهيز الحسابات', 'جلسة التعريف'],
  en: ['Check documents', 'Set up accounts', 'Orientation']
}

/** Conditions of the newest offer still open. Expects `a`, the application. */
const openConditionsSql = `(SELECT count(*) FROM recruitment_offer_conditions n
  JOIN recruitment_offers o ON o.id=n.offer_id
  WHERE o.workspace_id=a.workspace_id AND o.application_id=a.id
  AND ${newestOfferSql} AND n.state='open')`

export async function loadHires(input: QueueInput): Promise<HireQueue> {
  const { workspaceId, db } = await hrWorkspace(input.workspaceSlug)
  if (!Number.isSafeInteger(input.page) || input.page < 0 || input.page > 1_000_000) {
    throw new Error('Invalid page')
  }
  const query = input.employees
    ? `SELECT e.id,e.full_name AS name,e.email,e.phone,e.title,e.department,
      e.start_date AS startDate,0 AS openConditions,
      (SELECT json_group_array(json_object('id',t.id,'title',t.title,'ownerId',t.owner_member_id,
          'ownerName',t.ownerName,'dueOn',t.due_on,'done',t.done_at IS NOT NULL,'revision',t.revision))
        FROM (SELECT k.*,u.name AS ownerName FROM hr_onboarding_tasks k
          LEFT JOIN workspace_members m ON m.id=k.owner_member_id AND m.workspaceId=k.workspace_id
          LEFT JOIN user u ON u.id=m.userId
          WHERE k.workspace_id=e.workspace_id AND k.employee_id=e.id
          ORDER BY k.due_on,k.created_at,k.rowid) t) AS taskList
      FROM hr_employees e WHERE e.workspace_id=?
      ORDER BY e.start_date DESC,e.id DESC LIMIT 21 OFFSET ?`
    : `SELECT a.id,c.full_name AS name,c.email,c.phone,j.title,j.department,
       coalesce((SELECT o.start_on FROM recruitment_offers o
         WHERE o.workspace_id=a.workspace_id AND o.application_id=a.id
         AND ${newestOfferSql} AND o.state='accepted'),'') AS startDate,
       ${openConditionsSql} AS openConditions,'[]' AS taskList
      FROM recruitment_hiring_activities h
      JOIN recruitment_applications a ON a.workspace_id=h.workspace_id AND a.id=h.application_id
      JOIN recruitment_candidates c ON c.workspace_id=a.workspace_id AND c.id=a.candidate_id
      JOIN recruitment_jobs j ON j.workspace_id=a.workspace_id AND j.id=a.job_id
      WHERE h.workspace_id=? AND h.kind='handoff' AND ${pendingApprovalSql}
      ORDER BY h.created_at,h.id LIMIT 21 OFFSET ?`
  const { results } = await db
    .prepare(query)
    .bind(workspaceId, input.page * 20)
    .all<Omit<Hire, 'tasks'> & { taskList: string }>()
  const owners = input.employees
    ? await db
        .prepare(`SELECT m.id,u.name FROM workspace_members m JOIN user u ON u.id=m.userId
          WHERE m.workspaceId=? AND m.role IN ('owner','admin') ORDER BY u.name,m.id LIMIT 100`)
        .bind(workspaceId)
        .all<TaskOwner>()
    : { results: [] }
  return {
    rows: results.slice(0, 20).map(({ taskList, ...row }) => {
      const tasks: Array<Omit<OnboardingTask, 'done'> & { done: number }> =
        JSON.parse(taskList)
      return Object.assign(row, {
        tasks: tasks.map((task) => Object.assign(task, { done: task.done === 1 }))
      })
    }),
    more: results.length > 20,
    owners: owners.results
  }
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
  const employeeId = crypto.randomUUID()
  const now = new Date().toISOString()
  // Snapshot only the approved fields. Stage, handoff and open conditions are
  // checked in the write itself, and unique constraints prevent concurrent
  // duplicate hires. The first tasks are added only with the new employee.
  const [created] = await db.batch([
    db
      .prepare(`INSERT INTO hr_employees
    (id,workspace_id,application_id,candidate_id,full_name,email,phone,title,department,start_date,approved_by,created_at)
    SELECT ?,a.workspace_id,a.id,c.id,c.full_name,c.email,c.phone,j.title,j.department,?,?,?
    FROM recruitment_applications a
    JOIN recruitment_candidates c ON c.workspace_id=a.workspace_id AND c.id=a.candidate_id
    JOIN recruitment_jobs j ON j.workspace_id=a.workspace_id AND j.id=a.job_id
    JOIN recruitment_hiring_activities h ON h.workspace_id=a.workspace_id AND h.application_id=a.id
    WHERE a.workspace_id=? AND a.id=? AND h.kind='handoff' AND a.stage='hired'
    AND ${openConditionsSql}=0
    ON CONFLICT DO NOTHING`)
      .bind(
        employeeId,
        input.startDate,
        actorUserId,
        now,
        workspaceId,
        input.applicationId
      ),
    db
      .prepare(`INSERT INTO hr_onboarding_tasks
      (id,workspace_id,employee_id,title,owner_member_id,due_on,created_at,updated_at)
      SELECT e.id||'-'||task.key,e.workspace_id,e.id,task.value,
        (SELECT m.id FROM workspace_members m WHERE m.workspaceId=e.workspace_id AND m.userId=?),
        e.start_date,e.created_at,e.created_at
      FROM hr_employees e JOIN json_each(?) task WHERE e.id=?`)
      .bind(actorUserId, JSON.stringify(FIRST_TASKS[input.lang]), employeeId)
  ])
  if (created?.meta.changes !== 1) {
    throw new Error('Hire unavailable, already approved, or conditions still open')
  }
}
