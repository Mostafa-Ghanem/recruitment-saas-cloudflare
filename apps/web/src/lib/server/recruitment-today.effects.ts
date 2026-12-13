import { type RecruitmentToday } from './recruitment-today'
import {
  assignedSql,
  interviewTodaySql,
  pendingApprovalSql,
  pendingEvaluationSql,
  todayWindow
} from './recruitment-today-window'
import { authorizedWorkspace } from './recruitment.effects'

export async function loadRecruitmentTodayHandler(input: {
  workspaceSlug: string
  timeZone: string
}): Promise<RecruitmentToday> {
  const { db, workspaceId, permission, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug,
    'entry'
  )
  const window = await todayWindow(input.timeZone)
  const base = { timeZone: input.timeZone, day: window.day }
  if (permission === 'none') {
    return {
      ...base,
      metrics: {
        interviewsToday: null,
        pendingEvaluations: null,
        pendingApprovals: null
      }
    }
  }
  const assigned = permission === 'manager' || permission === 'interviewer'
  const scope = assigned ? `AND ${assignedSql}` : ''
  const scopeArgs = assigned ? [actorUserId] : []
  // Workspace roles see any evaluation; an assignee owes their own.
  const evaluator = assigned ? actorUserId : null
  const now = new Date().toISOString()
  const row = await db
    .prepare(`SELECT
      (SELECT count(*) FROM recruitment_applications a
        WHERE a.workspace_id=? AND ${interviewTodaySql} ${scope}) AS interviews,
      (SELECT count(*) FROM recruitment_applications a
        WHERE a.workspace_id=? AND ${pendingEvaluationSql} ${scope}) AS evaluations,
      (SELECT count(*) FROM recruitment_applications a
        WHERE a.workspace_id=? AND ${pendingApprovalSql}) AS approvals`)
    .bind(
      workspaceId,
      window.start,
      window.end,
      ...scopeArgs,
      workspaceId,
      now,
      evaluator,
      evaluator,
      ...scopeArgs,
      workspaceId
    )
    .first<{ interviews: number; evaluations: number; approvals: number }>()
  return {
    ...base,
    metrics: {
      interviewsToday: row?.interviews ?? 0,
      pendingEvaluations: row?.evaluations ?? 0,
      // HR approval requires a workspace owner or administrator.
      pendingApprovals: permission === 'admin' ? (row?.approvals ?? 0) : null
    }
  }
}
