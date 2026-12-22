import { type AttendanceInput } from './interview-attendance'
import { authorizedWorkspace } from './recruitment.effects'

// Only an interview of this application, in this company, that already started.
const startedInterview = `SELECT h.id FROM recruitment_hiring_activities h
  WHERE h.workspace_id=? AND h.application_id=? AND h.id=? AND h.kind='interview'
  AND h.scheduled_at<=?`

export async function recordAttendanceHandler(
  input: AttendanceInput
): Promise<boolean> {
  const { db, workspaceId, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  const now = new Date().toISOString()
  const interview = [workspaceId, input.applicationId, input.activityId, now]
  let statement: D1PreparedStatement
  if (input.expected === null) {
    if (input.attended === null) {
      return true
    }
    statement = db
      .prepare(`INSERT INTO recruitment_interview_attendance
        (activity_id,workspace_id,attended,recorded_by_user_id,recorded_at)
        SELECT id,?,?,?,? FROM (${startedInterview}) WHERE true
        ON CONFLICT(activity_id) DO NOTHING`)
      .bind(workspaceId, Number(input.attended), actorUserId, now, ...interview)
  } else if (input.attended === null) {
    statement = db
      .prepare(`DELETE FROM recruitment_interview_attendance
        WHERE workspace_id=? AND attended=? AND activity_id IN (${startedInterview})`)
      .bind(workspaceId, Number(input.expected), ...interview)
  } else {
    statement = db
      .prepare(`UPDATE recruitment_interview_attendance
        SET attended=?,recorded_by_user_id=?,recorded_at=?
        WHERE workspace_id=? AND attended=? AND activity_id IN (${startedInterview})`)
      .bind(
        Number(input.attended),
        actorUserId,
        now,
        workspaceId,
        Number(input.expected),
        ...interview
      )
  }
  const result = await statement.run()
  return result.meta.changes === 1
}
