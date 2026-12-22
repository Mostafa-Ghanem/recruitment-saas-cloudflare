import { campaignKeySql, reportCohort } from './recruitment-cohort'
import {
  type RecruitmentReport,
  type ReportFilters,
  type TeamMemberReport
} from './recruitment-report'
import { authorizedWorkspace } from './recruitment.effects'

function rank(column: string) {
  return `CASE ${column} WHEN 'screening' THEN 1 WHEN 'shortlisted' THEN 2
    WHEN 'interview' THEN 3 WHEN 'offer' THEN 4 WHEN 'hired' THEN 5 ELSE 0 END`
}

/**
 * How far each application got at any time, once each. `recorded` needs the
 * event that created it: without it, earlier stages are unknown, not absent.
 */
const reachSql = `reach AS (
  SELECT c.id,c.stage,c.created_at,
    COALESCE(MAX(h.from_stage IS NULL AND h.id IS NOT NULL),0) AS recorded,
    MAX(${rank('c.stage')},COALESCE(MAX(${rank('h.to_stage')}),0),
      COALESCE(MAX(${rank('h.from_stage')}),0)) AS furthest,
    MAX(CASE WHEN h.to_stage='hired' THEN h.created_at END) AS hired_at,
    MIN(CASE WHEN h.from_stage IS NOT NULL AND h.actor_user_id IS NOT NULL
      THEN h.created_at END) AS moved_at
  FROM cohort c LEFT JOIN recruitment_stage_history h
    ON h.workspace_id=c.workspace_id AND h.application_id=c.id
  GROUP BY c.id)`

type Total = number | null
type TotalsRow = {
  applications: number
  unrecorded: Total
  hired: Total
  hiredRecorded: Total
  rejected: Total
  withdrawn: Total
  screening: Total
  shortlisted: Total
  interview: Total
  offer: Total
  hireCount: Total
  hireDays: number | null
}
type InterviewRow = Record<keyof RecruitmentReport['interviews'], Total>
type OfferRow = Record<keyof RecruitmentReport['offers'], Total>

/**
 * Reads are bounded by the chosen period: each statement walks the cohort by
 * index, then those applications' own events by theirs. CROSS JOIN fixes that
 * order; left to choose, SQLite may scan a whole event table instead.
 */
export async function loadRecruitmentReportHandler(
  input: ReportFilters
): Promise<RecruitmentReport> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const cohort = await reportCohort(input, workspaceId)
  const everySource = await reportCohort({ ...input, source: null }, workspaceId)
  const now = new Date().toISOString()
  const [totals, times, firstAction, interviews, offers, jobs, sources] =
    // oxlint-disable-next-line effect/noNewPromise -- D1 read-only queries run concurrently; Promise.all is the Cloudflare API boundary
    await Promise.all([
      db
        .prepare(`WITH ${cohort.sql},${reachSql}
          SELECT COUNT(*) AS applications,SUM(recorded=0) AS unrecorded,
          SUM(stage='hired') AS hired,SUM(stage='hired' AND recorded) AS hiredRecorded,
          SUM(stage='rejected') AS rejected,SUM(stage='withdrawn') AS withdrawn,
          SUM(recorded AND furthest>=1) AS screening,
          SUM(recorded AND furthest>=2) AS shortlisted,
          SUM(recorded AND furthest>=3) AS interview,
          SUM(recorded AND furthest>=4) AS offer,
          SUM(stage='hired' AND recorded AND hired_at IS NOT NULL) AS hireCount,
          AVG(CASE WHEN stage='hired' AND recorded
            THEN julianday(hired_at)-julianday(created_at) END) AS hireDays
          FROM reach`)
        .bind(...cohort.args)
        .first<TotalsRow>(),
      db
        .prepare(`WITH ${cohort.sql},${reachSql},visits AS (
            SELECT r.id,r.stage AS now,h.to_stage AS stage,
              julianday(LEAD(h.created_at) OVER (PARTITION BY r.id
                ORDER BY h.created_at,h.rowid))-julianday(h.created_at) AS days
            FROM reach r CROSS JOIN recruitment_stage_history h
              ON h.workspace_id=? AND h.application_id=r.id
            WHERE r.recorded),
          spent AS (SELECT id,stage,SUM(days) AS days,now=stage AS current
            FROM visits GROUP BY id,stage)
          SELECT stage,SUM(current=0) AS finished,SUM(current) AS current,
          AVG(CASE WHEN current=0 THEN days END) AS days
          FROM spent GROUP BY stage`)
        .bind(...cohort.args, workspaceId)
        .all<RecruitmentReport['stageTimes'][number]>(),
      // '~' sorts after every ISO instant, so a missing event never wins.
      db
        .prepare(`WITH ${cohort.sql},${reachSql},acted AS (
            SELECT r.created_at,MIN(
              COALESCE(r.moved_at,'~'),
              COALESCE((SELECT MIN(t.created_at) FROM recruitment_contact_attempts t
                WHERE t.workspace_id=? AND t.application_id=r.id),'~'),
              COALESCE((SELECT MIN(h.created_at) FROM recruitment_hiring_activities h
                WHERE h.workspace_id=? AND h.application_id=r.id
                AND h.actor_user_id NOT LIKE 'candidate:%'),'~')) AS acted_at
            FROM reach r)
          SELECT COUNT(*) AS count,AVG(julianday(acted_at)-julianday(created_at)) AS days
          FROM acted WHERE acted_at<>'~'`)
        .bind(...cohort.args, workspaceId, workspaceId)
        .first<RecruitmentReport['firstAction']>(),
      db
        // Each candidate's place counts once, wherever the interview was moved to.
        .prepare(`WITH ${cohort.sql}
          SELECT SUM(t.attended=1) AS attended,SUM(t.attended=0) AS absent,
          SUM(t.attended IS NULL AND i.starts_at<=?) AS unrecorded,
          SUM(t.attended IS NULL AND i.starts_at>?) AS upcoming
          FROM cohort c CROSS JOIN recruitment_interview_participants q
            ON q.workspace_id=c.workspace_id AND q.application_id=c.id
          CROSS JOIN recruitment_interviews i ON i.id=q.interview_id
          LEFT JOIN recruitment_interview_attendance t
            ON t.activity_id=q.activity_id AND t.workspace_id=q.workspace_id
          WHERE i.state='scheduled'`)
        .bind(...cohort.args, now, now)
        .first<InterviewRow>(),
      // The newest offer record of each application is its answer.
      db
        .prepare(`WITH ${cohort.sql},latest AS (
            SELECT h.offer_status,ROW_NUMBER() OVER (PARTITION BY c.id
              ORDER BY h.created_at DESC,h.rowid DESC) AS position
            FROM cohort c CROSS JOIN recruitment_hiring_activities h
              ON h.workspace_id=c.workspace_id AND h.application_id=c.id
            WHERE h.kind='offer')
          SELECT SUM(offer_status='accepted') AS accepted,
          SUM(offer_status='declined') AS declined,
          SUM(offer_status NOT IN ('accepted','declined')) AS waiting
          FROM latest WHERE position=1`)
        .bind(...cohort.args)
        .first<OfferRow>(),
      db
        .prepare(`SELECT id,title FROM recruitment_jobs WHERE workspace_id=?
          ORDER BY created_at DESC,id DESC LIMIT 201`)
        .bind(workspaceId)
        .all<RecruitmentReport['jobs'][number]>(),
      db
        .prepare(`WITH ${everySource.sql}
          SELECT ${campaignKeySql('utm_source')} AS key,MIN(trim(utm_source)) AS label
          FROM cohort GROUP BY 1 ORDER BY COUNT(*) DESC,1 LIMIT 50`)
        .bind(...everySource.args)
        .all<RecruitmentReport['sources'][number]>()
    ])
  return {
    applications: totals?.applications ?? 0,
    unrecorded: totals?.unrecorded ?? 0,
    hired: totals?.hired ?? 0,
    hiredRecorded: totals?.hiredRecorded ?? 0,
    rejected: totals?.rejected ?? 0,
    withdrawn: totals?.withdrawn ?? 0,
    reached: {
      screening: totals?.screening ?? 0,
      shortlisted: totals?.shortlisted ?? 0,
      interview: totals?.interview ?? 0,
      offer: totals?.offer ?? 0
    },
    stageTimes: times.results,
    firstAction: firstAction ?? { count: 0, days: null },
    timeToHire: { count: totals?.hireCount ?? 0, days: totals?.hireDays ?? null },
    interviews: {
      attended: interviews?.attended ?? 0,
      absent: interviews?.absent ?? 0,
      unrecorded: interviews?.unrecorded ?? 0,
      upcoming: interviews?.upcoming ?? 0
    },
    offers: {
      accepted: offers?.accepted ?? 0,
      declined: offers?.declined ?? 0,
      waiting: offers?.waiting ?? 0
    },
    jobs: jobs.results.slice(0, 200),
    moreJobs: jobs.results.length > 200,
    sources: sources.results
  }
}

/** What each colleague recorded on the cohort. Names people: administrators only. */
export async function loadTeamReportHandler(
  input: ReportFilters
): Promise<Array<TeamMemberReport>> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug, 'admin')
  const cohort = await reportCohort(input, workspaceId)
  const { results } = await db
    .prepare(`WITH ${cohort.sql},work AS (
        SELECT h.actor_user_id AS actor,c.id AS application,'move' AS kind,
          h.to_stage='hired' AND c.stage='hired' AS hire
        FROM cohort c CROSS JOIN recruitment_stage_history h
          ON h.workspace_id=c.workspace_id AND h.application_id=c.id
        WHERE h.actor_user_id IS NOT NULL AND h.from_stage IS NOT NULL
        UNION ALL
        SELECT h.actor_user_id,c.id,CASE WHEN h.interview_event<>'booked'
          THEN 'interview-change' ELSE h.kind END,0
        FROM cohort c CROSS JOIN recruitment_hiring_activities h
          ON h.workspace_id=c.workspace_id AND h.application_id=c.id
        WHERE h.actor_user_id NOT LIKE 'candidate:%'
        UNION ALL
        SELECT t.actor_user_id,c.id,'contact',0
        FROM cohort c CROSS JOIN recruitment_contact_attempts t
          ON t.workspace_id=c.workspace_id AND t.application_id=c.id)
      SELECT w.actor AS id,u.name,COUNT(DISTINCT w.application) AS applications,
        SUM(w.kind='move') AS moves,SUM(w.kind='contact') AS contacts,
        SUM(w.kind='interview') AS interviews,SUM(w.kind='feedback') AS evaluations,
        COUNT(DISTINCT CASE WHEN w.hire THEN w.application END) AS hires
      FROM work w LEFT JOIN user u ON u.id=w.actor
      GROUP BY w.actor ORDER BY u.name IS NULL,lower(u.name),w.actor`)
    .bind(...cohort.args)
    .all<TeamMemberReport>()
  return results
}
