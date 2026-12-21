import { type RecruitmentToday } from './recruitment-today'
import {
  assignedSql,
  dueFollowUpSql,
  interviewTodaySql,
  overdueFollowUpSql,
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
      nextInterview: null,
      metrics: {
        interviewsToday: null,
        pendingEvaluations: null,
        pendingApprovals: null,
        overdueFollowUps: null,
        dueFollowUps: null
      }
    }
  }
  const assigned = permission === 'manager' || permission === 'interviewer'
  const scope = assigned ? `AND ${assignedSql}` : ''
  const scopeArgs = assigned ? [actorUserId] : []
  // Workspace roles see any evaluation or follow-up; an assignee owes their own.
  const evaluator = assigned ? actorUserId : null
  const now = new Date().toISOString()
  const row = await db
    .prepare(`SELECT
      (SELECT min(t.scheduled_at) FROM recruitment_applications a
        JOIN recruitment_hiring_activities t ON t.application_id=a.id AND t.workspace_id=a.workspace_id
        WHERE a.workspace_id=? AND a.stage NOT IN ('rejected','withdrawn') AND t.kind='interview'
        AND t.scheduled_at>? AND t.scheduled_at<=? ${scope}) AS upcoming,
      (SELECT count(*) FROM recruitment_applications a
        WHERE a.workspace_id=? AND ${interviewTodaySql} ${scope}) AS interviews,
      (SELECT count(*) FROM recruitment_applications a
        WHERE a.workspace_id=? AND ${pendingEvaluationSql} ${scope}) AS evaluations,
      (SELECT count(*) FROM recruitment_applications a
        WHERE a.workspace_id=? AND ${pendingApprovalSql}) AS approvals,
      (SELECT count(*) FROM recruitment_applications a
        WHERE a.workspace_id=? AND ${overdueFollowUpSql} ${scope}) AS overdue,
      (SELECT count(*) FROM recruitment_applications a
        WHERE a.workspace_id=? AND ${dueFollowUpSql} ${scope}) AS due`)
    .bind(
      workspaceId,
      now,
      window.end,
      ...scopeArgs,
      workspaceId,
      window.start,
      window.end,
      ...scopeArgs,
      workspaceId,
      now,
      evaluator,
      evaluator,
      ...scopeArgs,
      workspaceId,
      workspaceId,
      window.day,
      evaluator,
      evaluator,
      ...scopeArgs,
      workspaceId,
      window.day,
      evaluator,
      evaluator,
      ...scopeArgs
    )
    .first<{
      upcoming: string | null
      interviews: number
      evaluations: number
      approvals: number
      overdue: number
      due: number
    }>()
  return {
    ...base,
    nextInterview: row?.upcoming ?? null,
    metrics: {
      interviewsToday: row?.interviews ?? 0,
      pendingEvaluations: row?.evaluations ?? 0,
      // HR approval requires a workspace owner or administrator.
      pendingApprovals: permission === 'admin' ? (row?.approvals ?? 0) : null,
      overdueFollowUps: row?.overdue ?? 0,
      dueFollowUps: row?.due ?? 0
    }
  }
}
