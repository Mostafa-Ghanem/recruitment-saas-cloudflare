/* oxlint-disable effect/noThrowStatement, effect/noNewError -- TanStack server function validation follows recruitment.effects.ts. */
import { type InterviewPlan } from './interview-plan'
import { eligibleMemberSql, isStoredInstant } from './recruitment-today-window'

/**
 * The statements that write an interview, for a stage move and for the interview
 * form alike. The first statement of a save holds every condition, the free slot
 * included; the rest run only when it wrote this save's change id. Two saves at
 * once are therefore settled by the database, never by an earlier read.
 */

/** The history entry of an interview saved without a place, link or note. */
const PLAIN_ENTRY = 'Interview / مقابلة'

export type CheckedPlan = {
  startsAt: string
  endsAt: string
  timeZone: string
  mode: string
  details: string
  /** Member ids as a JSON array. */
  interviewers: string
}

export function checkedPlan(plan: InterviewPlan): CheckedPlan {
  const details = plan.details.trim()
  const interviewers = [...new Set(plan.interviewerIds)]
  if (!isStoredInstant(plan.startsAt)) {
    throw new Error('Validation: the interview needs a time')
  }
  if (!Number.isInteger(plan.minutes) || plan.minutes < 5 || plan.minutes > 480) {
    throw new Error('Validation: an interview lasts from 5 minutes to 8 hours')
  }
  if (details.length > 2000 || interviewers.length > 10) {
    throw new Error('Validation: the interview details are too long')
  }
  // oxlint-disable-next-line effect/noTryCatch -- Intl throws RangeError for unknown zones
  try {
    new Intl.DateTimeFormat('en', { timeZone: plan.timeZone }).format()
  } catch {
    throw new Error('Validation: unsupported time zone')
  }
  return {
    startsAt: plan.startsAt,
    endsAt: new Date(Date.parse(plan.startsAt) + plan.minutes * 60_000).toISOString(),
    timeZone: plan.timeZone,
    mode: plan.mode,
    details,
    interviewers: JSON.stringify(interviewers)
  }
}

/**
 * Whether one of the members has another interview in the slot. ?1 is the
 * interview being saved and ?2 the workspace. Ends that only touch do not
 * overlap, so back-to-back interviews are allowed.
 */
function busySql(members: string, start: string, end: string) {
  return `EXISTS (SELECT 1 FROM recruitment_interviews o
  JOIN recruitment_interview_interviewers v ON v.interview_id=o.id
  WHERE o.workspace_id=?2 AND o.id<>?1 AND o.state='scheduled'
  AND o.starts_at<${end} AND o.ends_at>${start}
  AND v.member_id IN (SELECT value FROM json_each(${members})))`
}

/** True when one of the plan's interviewers has another interview then. */
export async function interviewersBusy(
  db: D1Database,
  interviewId: string,
  workspaceId: string,
  plan: CheckedPlan
): Promise<boolean> {
  const row = await db
    .prepare(`SELECT ${busySql('?3', '?4', '?5')} AS busy`)
    .bind(interviewId, workspaceId, plan.interviewers, plan.startsAt, plan.endsAt)
    .first<{ busy: number }>()
  return row?.busy === 1
}

type Save = {
  interviewId: string
  changeId: string
  workspaceId: string
  jobId: string
  actorUserId: string
  now: string
  round: number | null
  plan: CheckedPlan
}
type Entry = { applicationId: string; activityId: string }

function entries(applicationIds: ReadonlyArray<string>): Array<Entry> {
  return applicationIds.map((applicationId) => ({
    applicationId,
    activityId: crypto.randomUUID()
  }))
}

/** One history entry per candidate, written only by the save that won. */
function eventStatement(
  db: D1Database,
  save: Pick<Save, 'interviewId' | 'changeId' | 'actorUserId' | 'now'>,
  event: 'booked' | 'rescheduled' | 'cancelled',
  at: string,
  details: string,
  list: ReadonlyArray<Entry>
) {
  return db
    .prepare(`INSERT INTO recruitment_hiring_activities
      (id,workspace_id,application_id,actor_user_id,kind,details,scheduled_at,
       interview_id,interview_event,created_at)
      SELECT json_extract(e.value,'$.activityId'),i.workspace_id,
        json_extract(e.value,'$.applicationId'),?,'interview',?,?,i.id,?,?
      FROM recruitment_interviews i JOIN json_each(?) e
      WHERE i.id=? AND i.change_id=?`)
    .bind(
      save.actorUserId,
      details || PLAIN_ENTRY,
      at,
      event,
      save.now,
      JSON.stringify(list),
      save.interviewId,
      save.changeId
    )
}

function participantStatement(db: D1Database, save: Save, list: ReadonlyArray<Entry>) {
  return db
    .prepare(`INSERT INTO recruitment_interview_participants
      (interview_id,application_id,workspace_id,activity_id)
      SELECT i.id,json_extract(e.value,'$.applicationId'),i.workspace_id,
        json_extract(e.value,'$.activityId')
      FROM recruitment_interviews i JOIN json_each(?) e
      WHERE i.id=? AND i.change_id=?`)
    .bind(JSON.stringify(list), save.interviewId, save.changeId)
}

function interviewerStatement(db: D1Database, save: Save) {
  return db
    .prepare(`INSERT INTO recruitment_interview_interviewers(interview_id,member_id)
      SELECT i.id,e.value FROM recruitment_interviews i JOIN json_each(?) e
      WHERE i.id=? AND i.change_id=?`)
    .bind(save.plan.interviewers, save.interviewId, save.changeId)
}

/** Someone's attendance is recorded: the interview took place as it stands. */
const attendedSql = `EXISTS (SELECT 1 FROM recruitment_interview_attendance w
  JOIN recruitment_interview_participants q ON q.activity_id=w.activity_id
  WHERE q.interview_id=recruitment_interviews.id)`

/**
 * Books a new interview. `fromStage` is the stage a move starts from, checked in
 * the same statement; without it every application only has to be open. The first
 * statement comes back apart, so a stage move can run its own update after it.
 */
export function bookingStatements(
  db: D1Database,
  save: Save & { applicationIds: ReadonlyArray<string>; fromStage: string | null }
) {
  const { plan } = save
  const list = entries(save.applicationIds)
  const claim = db
    .prepare(`INSERT INTO recruitment_interviews
      (id,workspace_id,job_id,round,starts_at,ends_at,time_zone,mode,details,
       change_id,created_by_user_id,created_at,updated_at)
      SELECT ?1,?2,?3,coalesce(?7,(SELECT coalesce(max(o.round),0)+1
          FROM recruitment_interviews o
          JOIN recruitment_interview_participants q ON q.interview_id=o.id
          WHERE o.workspace_id=?2 AND o.state='scheduled'
          AND q.application_id IN (SELECT value FROM json_each(?8)))),
        ?5,?6,?9,?10,?11,?12,?13,?14,?14
      WHERE (SELECT count(*) FROM recruitment_applications a
        WHERE a.workspace_id=?2 AND a.job_id=?3
        AND a.id IN (SELECT value FROM json_each(?8))
        AND CASE WHEN ?15 IS NULL THEN a.stage NOT IN ('hired','rejected','withdrawn')
          ELSE a.stage=?15 END)=json_array_length(?8)
      AND (SELECT count(*) FROM workspace_members m
        WHERE m.workspaceId=?2 AND m.id IN (SELECT value FROM json_each(?4))
        AND ${eligibleMemberSql('?3')})=json_array_length(?4)
      AND NOT ${busySql('?4', '?5', '?6')}`)
    .bind(
      save.interviewId,
      save.workspaceId,
      save.jobId,
      plan.interviewers,
      plan.startsAt,
      plan.endsAt,
      save.round,
      JSON.stringify(save.applicationIds),
      plan.timeZone,
      plan.mode,
      plan.details,
      save.changeId,
      save.actorUserId,
      save.now,
      save.fromStage
    )
  return {
    claim,
    record: [
      eventStatement(db, save, 'booked', plan.startsAt, plan.details, list),
      participantStatement(db, save, list),
      interviewerStatement(db, save)
    ]
  }
}

/**
 * Saves an edited interview over the revision the viewer saw. The current
 * candidates were read with that revision, so they hold whenever the update wins.
 */
export function editStatements(
  db: D1Database,
  save: Save & {
    revision: number
    applicationIds: ReadonlyArray<string>
    before: { startsAt: string; endsAt: string; applicationIds: ReadonlyArray<string> }
  }
): Array<D1PreparedStatement> {
  const { plan, before } = save
  const wanted = new Set(save.applicationIds)
  const had = new Set(before.applicationIds)
  const added = entries(save.applicationIds.filter((id) => !had.has(id)))
  const removed = entries(before.applicationIds.filter((id) => !wanted.has(id)))
  const kept = entries(before.applicationIds.filter((id) => wanted.has(id)))
  const moved = before.startsAt !== plan.startsAt || before.endsAt !== plan.endsAt
  return [
    db
      .prepare(`UPDATE recruitment_interviews SET round=coalesce(?7,round),
        starts_at=?5,ends_at=?6,time_zone=?9,mode=?10,details=?11,change_id=?12,
        revision=revision+1,updated_at=?13
        WHERE id=?1 AND workspace_id=?2 AND job_id=?3 AND state='scheduled'
        AND revision=?14 AND NOT ${attendedSql}
        AND (SELECT count(*) FROM recruitment_applications a
          WHERE a.workspace_id=?2 AND a.job_id=?3
          AND a.id IN (SELECT value FROM json_each(?8))
          AND (a.stage NOT IN ('hired','rejected','withdrawn')
            OR EXISTS (SELECT 1 FROM recruitment_interview_participants q
              WHERE q.interview_id=?1 AND q.application_id=a.id)))=json_array_length(?8)
        AND (SELECT count(*) FROM workspace_members m
          WHERE m.workspaceId=?2 AND m.id IN (SELECT value FROM json_each(?4))
          AND (${eligibleMemberSql('?3')}
            OR EXISTS (SELECT 1 FROM recruitment_interview_interviewers k
              WHERE k.interview_id=?1 AND k.member_id=m.id)))=json_array_length(?4)
        AND NOT ${busySql('?4', '?5', '?6')}`)
      .bind(
        save.interviewId,
        save.workspaceId,
        save.jobId,
        plan.interviewers,
        plan.startsAt,
        plan.endsAt,
        save.round,
        JSON.stringify(save.applicationIds),
        plan.timeZone,
        plan.mode,
        plan.details,
        save.changeId,
        save.now,
        save.revision
      ),
    db
      .prepare(`DELETE FROM recruitment_interview_participants
        WHERE interview_id=?1 AND application_id NOT IN (SELECT value FROM json_each(?3))
        AND EXISTS (SELECT 1 FROM recruitment_interviews WHERE id=?1 AND change_id=?2)`)
      .bind(save.interviewId, save.changeId, JSON.stringify(save.applicationIds)),
    eventStatement(db, save, 'cancelled', before.startsAt, '', removed),
    eventStatement(
      db,
      save,
      'rescheduled',
      plan.startsAt,
      plan.details,
      moved ? kept : []
    ),
    eventStatement(db, save, 'booked', plan.startsAt, plan.details, added),
    participantStatement(db, save, added),
    db
      .prepare(`DELETE FROM recruitment_interview_interviewers WHERE interview_id=?1
        AND EXISTS (SELECT 1 FROM recruitment_interviews WHERE id=?1 AND change_id=?2)`)
      .bind(save.interviewId, save.changeId),
    interviewerStatement(db, save)
  ]
}

/** Cancels the revision the viewer saw, which frees its interviewers. */
export function cancelStatements(
  db: D1Database,
  save: Omit<Save, 'jobId' | 'round' | 'plan'> & {
    revision: number
    reason: string
    startsAt: string
    applicationIds: ReadonlyArray<string>
  }
): Array<D1PreparedStatement> {
  return [
    db
      .prepare(`UPDATE recruitment_interviews SET state='cancelled',change_id=?,
        revision=revision+1,updated_at=?
        WHERE id=? AND workspace_id=? AND state='scheduled' AND revision=?
        AND NOT ${attendedSql}`)
      .bind(save.changeId, save.now, save.interviewId, save.workspaceId, save.revision),
    eventStatement(
      db,
      save,
      'cancelled',
      save.startsAt,
      save.reason,
      entries(save.applicationIds)
    )
  ]
}

/**
 * A rejected or withdrawn candidate will not come: their coming interviews are
 * cancelled with the move, unless someone still open is in the same slot. Runs
 * only when the move wrote the given stage history row.
 */
export function closingStatements(
  db: D1Database,
  move: {
    historyId: string
    workspaceId: string
    applicationId: string
    actorUserId: string
    now: string
  }
): Array<D1PreparedStatement> {
  const changeId = crypto.randomUUID()
  return [
    db
      .prepare(`UPDATE recruitment_interviews SET state='cancelled',change_id=?1,
        revision=revision+1,updated_at=?2
        WHERE workspace_id=?3 AND state='scheduled' AND starts_at>?2
        AND EXISTS (SELECT 1 FROM recruitment_stage_history WHERE id=?5)
        AND id IN (SELECT interview_id FROM recruitment_interview_participants
          WHERE workspace_id=?3 AND application_id=?4)
        AND NOT EXISTS (SELECT 1 FROM recruitment_interview_participants q
          JOIN recruitment_applications a ON a.workspace_id=q.workspace_id AND a.id=q.application_id
          WHERE q.interview_id=recruitment_interviews.id AND a.id<>?4
          AND a.stage NOT IN ('rejected','withdrawn'))`)
      .bind(changeId, move.now, move.workspaceId, move.applicationId, move.historyId),
    db
      .prepare(`INSERT INTO recruitment_hiring_activities
        (id,workspace_id,application_id,actor_user_id,kind,details,scheduled_at,
         interview_id,interview_event,created_at)
        SELECT lower(hex(randomblob(16))),i.workspace_id,?1,?2,'interview',?3,
          i.starts_at,i.id,'cancelled',?4
        FROM recruitment_interviews i WHERE i.workspace_id=?5 AND i.change_id=?6`)
      .bind(
        move.applicationId,
        move.actorUserId,
        PLAIN_ENTRY,
        move.now,
        move.workspaceId,
        changeId
      )
  ]
}
