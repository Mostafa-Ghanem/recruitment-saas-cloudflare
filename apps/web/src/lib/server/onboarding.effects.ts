/* oxlint-disable effect/noThrowStatement, effect/noNewError -- Server function errors are serialized at the TanStack boundary. */
import { isCalendarDay } from './offer-record'
import {
  type RemoveTaskInput,
  type SaveTaskInput,
  type TaskDoneInput,
  type TaskResult
} from './onboarding'
import { authorizedWorkspace, clean } from './recruitment.effects'

const MAX_TASKS = 50

function outcome(result: D1Result): TaskResult {
  return result.meta.changes ? { ok: true } : { ok: false, reason: 'stale' }
}

/** Adds or changes a task. Its owner must be able to open the employee record. */
export async function saveTaskHandler(input: SaveTaskInput): Promise<TaskResult> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug)
  const title = clean(input.title, 200)
  if (!title || !isCalendarDay(input.dueOn)) {
    throw new Error('Validation: a task needs a title and a due date')
  }
  const owner = await db
    .prepare(`SELECT id FROM workspace_members
      WHERE id=? AND workspaceId=? AND role IN ('owner','admin')`)
    .bind(input.ownerId, workspaceId)
    .first()
  if (!owner) {
    throw new Error('Validation: the owner must be an administrator of this company')
  }
  const now = new Date().toISOString()
  const { current } = input
  if (current) {
    return outcome(
      await db
        .prepare(`UPDATE hr_onboarding_tasks
          SET title=?,owner_member_id=?,due_on=?,revision=revision+1,updated_at=?
          WHERE workspace_id=? AND employee_id=? AND id=? AND revision=?`)
        .bind(
          title,
          input.ownerId,
          input.dueOn,
          now,
          workspaceId,
          input.employeeId,
          current.id,
          current.revision
        )
        .run()
    )
  }
  const added = await db
    .prepare(`INSERT INTO hr_onboarding_tasks
      (id,workspace_id,employee_id,title,owner_member_id,due_on,created_at,updated_at)
      SELECT ?,e.workspace_id,e.id,?,?,?,?,? FROM hr_employees e
      WHERE e.workspace_id=? AND e.id=? AND ${MAX_TASKS}>(
        SELECT count(*) FROM hr_onboarding_tasks t WHERE t.employee_id=e.id)`)
    .bind(
      crypto.randomUUID(),
      title,
      input.ownerId,
      input.dueOn,
      now,
      now,
      workspaceId,
      input.employeeId
    )
    .run()
  if (!added.meta.changes) {
    throw new Error(`Employee unavailable, or already has ${MAX_TASKS} tasks`)
  }
  return { ok: true }
}

export async function setTaskDoneHandler(input: TaskDoneInput): Promise<TaskResult> {
  const { db, workspaceId, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug
  )
  const now = new Date().toISOString()
  return outcome(
    await db
      .prepare(`UPDATE hr_onboarding_tasks
        SET done_at=?,done_by_user_id=?,revision=revision+1,updated_at=?
        WHERE workspace_id=? AND id=? AND revision=?`)
      .bind(
        input.done ? now : null,
        input.done ? actorUserId : null,
        now,
        workspaceId,
        input.current.id,
        input.current.revision
      )
      .run()
  )
}

export async function removeTaskHandler(input: RemoveTaskInput): Promise<TaskResult> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug)
  return outcome(
    await db
      .prepare(
        'DELETE FROM hr_onboarding_tasks WHERE workspace_id=? AND id=? AND revision=?'
      )
      .bind(workspaceId, input.current.id, input.current.revision)
      .run()
  )
}
