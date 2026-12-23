import { Effect } from 'effect'
import { type TodayItem, type RecruitmentToday } from './recruitment-today'
import {
  assignedSql,
  dueFollowUpSql,
  interviewTodaySql,
  overdueFollowUpSql,
  ownInterviewSql,
  pendingApprovalSql,
  pendingEvaluationSql,
  pendingOfferSql,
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
  const hour = Number(
    new Intl.DateTimeFormat('en', {
      hour: 'numeric',
      hourCycle: 'h23',
      timeZone: input.timeZone
    }).format(new Date())
  )
  const base = { timeZone: input.timeZone, day: window.day, hour }
  if (permission === 'none') {
    return {
      ...base,
      nextInterview: null,
      items: [],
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
      (SELECT min(t.starts_at) FROM recruitment_interviews t
        JOIN recruitment_interview_participants q ON q.interview_id=t.id
        JOIN recruitment_applications a ON a.workspace_id=q.workspace_id AND a.id=q.application_id
        WHERE t.workspace_id=? AND a.stage NOT IN ('rejected','withdrawn')
        AND t.state='scheduled' AND t.starts_at>? AND t.starts_at<=?
        AND ${ownInterviewSql} ${scope}) AS upcoming,
      (SELECT count(*) FROM recruitment_applications a
        WHERE a.workspace_id=? AND ${interviewTodaySql} ${scope}) AS interviews,
      (SELECT count(*) FROM recruitment_applications a
        WHERE a.workspace_id=? AND ${pendingEvaluationSql} ${scope}) AS evaluations,
      (SELECT count(*) FROM recruitment_applications a
        WHERE a.workspace_id=? AND ((${pendingApprovalSql}) OR (${pendingOfferSql}))) AS approvals,
      (SELECT count(*) FROM recruitment_applications a
        WHERE a.workspace_id=? AND ${overdueFollowUpSql} ${scope}) AS overdue,
      (SELECT count(*) FROM recruitment_applications a
        WHERE a.workspace_id=? AND ${dueFollowUpSql} ${scope}) AS due`)
    .bind(
      workspaceId,
      now,
      window.end,
      evaluator,
      evaluator,
      ...scopeArgs,
      workspaceId,
      window.start,
      window.end,
      evaluator,
      evaluator,
      ...scopeArgs,
      workspaceId,
      now,
      evaluator,
      evaluator,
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
  // The rows behind the counts, most urgent first, under the same predicates
  // and the same role scope. New applications are recruiting work only, and
  // approvals belong to owners and administrators.
  const queues: Array<[TodayItem['kind'], string, Array<string | null>]> = [
    ['overdue', overdueFollowUpSql, [window.day, evaluator, evaluator]],
    [
      'evaluation',
      pendingEvaluationSql,
      [now, evaluator, evaluator, evaluator, evaluator]
    ],
    ['interview', interviewTodaySql, [window.start, window.end, evaluator, evaluator]],
    ['due', dueFollowUpSql, [window.day, evaluator, evaluator]]
  ]
  if (permission === 'admin') {
    queues.unshift([
      'approval',
      `((${pendingApprovalSql}) OR (${pendingOfferSql}))`,
      []
    ])
  }
  if (!assigned) {
    queues.push(['new', "a.stage='new'", []])
  }
  const found = await Effect.runPromise(
    Effect.all(
      queues.map(([, predicate, args]) =>
        Effect.promise(async () =>
          db
            .prepare(`SELECT a.id AS applicationId, c.full_name AS name, j.title AS jobTitle
          FROM recruitment_applications a
          JOIN recruitment_candidates c ON c.workspace_id=a.workspace_id AND c.id=a.candidate_id
          JOIN recruitment_jobs j ON j.workspace_id=a.workspace_id AND j.id=a.job_id
          WHERE a.workspace_id=? AND ${predicate} ${scope}
          ORDER BY a.updated_at, a.id LIMIT 5`)
            .bind(workspaceId, ...args, ...scopeArgs)
            .all<Omit<TodayItem, 'kind'>>()
        )
      ),
      { concurrency: 'unbounded' }
    )
  )
  const items = new Map<string, TodayItem>()
  for (const [index, [kind]] of queues.entries()) {
    for (const item of found[index]?.results ?? []) {
      if (!items.has(item.applicationId)) {
        items.set(item.applicationId, { ...item, kind })
      }
    }
  }
  return {
    ...base,
    items: [...items.values()].slice(0, 8),
    nextInterview: row?.upcoming ?? null,
    metrics: {
      interviewsToday: row?.interviews ?? 0,
      pendingEvaluations: row?.evaluations ?? 0,
      // Hires and offers alike are approved by a workspace owner or administrator.
      pendingApprovals: permission === 'admin' ? (row?.approvals ?? 0) : null,
      overdueFollowUps: row?.overdue ?? 0,
      dueFollowUps: row?.due ?? 0
    }
  }
}
