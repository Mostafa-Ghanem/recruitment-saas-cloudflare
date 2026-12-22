// Run: node scripts/recruitment-today-smoke.mjs
// Ways the Today screen could fail, each asserted below:
// 1. A day boundary is computed in UTC instead of Cairo or Riyadh, or breaks on
//    Cairo's daylight-saving start (23-hour day) and end (25-hour day).
// 2. An invalid time zone silently falls back to UTC.
// 3. A metric counts only the first page, so the number differs from the list.
// 4. Rejected or withdrawn applications, other companies or other days leak in.
// 5. Evaluated interviews stay pending; an interviewer's own evaluation is
//    confused with a colleague's.
// 6. Recruiters see HR approvals; interviewers see jobs or stages outside
//    their assignment; members without access see any number.
// 7. Pending approvals differ from the HR approval queue.
// 8. An overdue follow-up is counted in the wrong time zone, twice, after it is
//    completed, on a closed application, or to an assignee who does not own it.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { bookSeededInterviewsSql } from './recruitment-interview-seed.mjs'

const db = new DatabaseSync(':memory:')
db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE workspaces(id TEXT PRIMARY KEY, name TEXT DEFAULT 'Demo', slug TEXT, suspensionStatus TEXT DEFAULT 'active');
  CREATE TABLE workspace_members(id TEXT PRIMARY KEY, workspaceId TEXT, userId TEXT, role TEXT);
  CREATE TABLE user(id TEXT PRIMARY KEY, name TEXT);
  INSERT INTO workspaces(id,slug) VALUES ('a','a'), ('b','b');
`)
for (const folder of [
  '20261102173000_recruitment_mvp',
  '20261102202000_recruitment_application_uniqueness',
  '20261102213000_recruitment_public_intake',
  '20261212180000_recruitment_hiring_activities',
  '20261212182500_recruitment_offer_links',
  '20261212190000_recruitment_employees',
  '20261212200000_recruitment_access',
  '20261222200000_recruitment_follow_ups',
  '20261222500000_recruitment_interviews',
  '20261222510000_recruitment_offers'
]) {
  const url = new URL(
    `../packages/db/migrations/${folder}/migration.sql`,
    import.meta.url
  )
  db.exec(readFileSync(url, 'utf8'))
}

// Only the Worker bindings, identity and capability runtime are synthetic.
const runtime = `data:text/javascript,${encodeURIComponent(`
  export const env = {}
  export const requireRequestSession = () => ({user:{id:globalThis.actor.user}})
  export const runWorkspaceCapabilities = slug => {
    if (globalThis.actor.workspace !== slug) throw new Error('Workspace not found')
    return {workspaceId:slug,role:globalThis.actor.role}
  }
  export const WorkspaceContext = {}, requireWorkspaceAccess = {}, requireWorkspacePermission = {}
`)}`
const mocks = new Set([
  'cloudflare:workers',
  './auth',
  './authorize',
  '../capabilities',
  '@b2b-saas-starter/capabilities/workspace-context'
])
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '../capability-error') {
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export class PlanLimitError extends Error {}'
      }
    }
    if (specifier === './recruitment-limits') {
      return next(`${specifier}.ts`, context)
    }
    if (specifier === './recruitment-plan-limits') {
      // Plan ceilings are covered by e2e/recruitment-plans.spec.ts.
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export const recruitmentLimits = async () => ({ openJobs: null, candidates: null })'
      }
    }
    if (
      [
        './interviews',
        './interview-plan',
        './evaluations',
        './offers',
        './offer-terms',
        './onboarding'
      ].includes(specifier)
    ) {
      return { shortCircuit: true, url: 'data:text/javascript,export {}' }
    }
    if (specifier === './public-careers-cache') {
      // No Cache API in this smoke; the purge is covered by public-careers-cache.live.test.ts.
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export const purgePublicCareers = async () => {}'
      }
    }
    if (mocks.has(specifier)) {
      return { shortCircuit: true, url: runtime }
    }
    if (
      [
        './recruitment.effects',
        './recruitment-today.effects',
        './recruitment-today-window',
        './interview-booking',
        './offer-record',
        './evaluation-record',
        './zoned-day-boundary',
        '../recruitment-phone'
      ].includes(specifier)
    ) {
      return next(`${specifier}.ts`, context)
    }
    if (
      [
        './recruitment',
        './recruitment-today',
        './recruitment-team',
        './pending-hires'
      ].includes(specifier)
    ) {
      return { shortCircuit: true, url: 'data:text/javascript,export {}' }
    }
    return next(specifier, context)
  }
})
const { env } = await import(runtime)
env.DB = {
  prepare(sql) {
    const stmt = db.prepare(sql)
    return {
      bind: (...args) => ({
        first: () => stmt.get(...args) ?? null,
        all: () => ({ results: stmt.all(...args) }),
        run: () => ({ meta: stmt.run(...args) })
      })
    }
  }
}
const today = await import('../apps/web/src/lib/server/recruitment-today.effects.ts')
const dayWindow = await import('../apps/web/src/lib/server/recruitment-today-window.ts')
const { loadRecruitmentHandler } =
  await import('../apps/web/src/lib/server/recruitment.effects.ts')
const team = await import('../apps/web/src/lib/server/recruitment-team.effects.ts')
const { loadHires } =
  await import('../apps/web/src/lib/server/pending-hires.effects.ts')
hooks.deregister()

// 1-2. Fixed instants: Cairo and Riyadh calendar days, both DST edges.
function windowAt(zone, iso) {
  return dayWindow.todayWindow(zone, new Date(iso))
}
assert.deepEqual(await windowAt('Africa/Cairo', '2026-12-13T21:30:00.000Z'), {
  day: '2026-12-13',
  start: '2026-12-12T22:00:00.000Z',
  end: '2026-12-13T21:59:59.999Z'
})
assert.deepEqual(await windowAt('Asia/Riyadh', '2026-12-13T21:30:00.000Z'), {
  day: '2026-12-14',
  start: '2026-12-13T21:00:00.000Z',
  end: '2026-12-14T20:59:59.999Z'
})
assert.deepEqual(await windowAt('Africa/Cairo', '2026-04-24T12:00:00.000Z'), {
  day: '2026-04-24',
  start: '2026-04-23T22:00:00.000Z',
  end: '2026-04-24T20:59:59.999Z'
})
assert.deepEqual(await windowAt('Africa/Cairo', '2026-10-29T12:00:00.000Z'), {
  day: '2026-10-29',
  start: '2026-10-28T21:00:00.000Z',
  end: '2026-10-29T21:59:59.999Z'
})
await assert.rejects(windowAt('Mars/Olympus', '2026-12-13T00:00:00.000Z'), /time zone/i)

// Synthetic company: owner, recruiter, an interviewer for one job, and a
// member without access. Company b holds data that must never be counted.
db.exec(`
  INSERT INTO workspace_members VALUES
    ('m-owner','a','owner','owner'), ('m-rec','a','rec','member'),
    ('m-int','a','int','member'), ('m-none','a','none','member'),
    ('m-b','b','other','owner');
  INSERT INTO recruitment_jobs(id,workspace_id,title,created_at,updated_at) VALUES
    ('j1','a','Job one','2026-01-01','2026-01-01'),
    ('j2','a','Job two','2026-01-01','2026-01-01'),
    ('jb','b','Other company','2026-01-01','2026-01-01');
  INSERT INTO recruitment_access VALUES ('m-rec','a','recruiter',NULL), ('m-int','a','interviewer','j1');
`)
const zone = 'Africa/Cairo'
const window = await dayWindow.todayWindow(zone)
function ms(iso, delta) {
  return new Date(Date.parse(iso) + delta).toISOString()
}
let serial = 0
function application(workspace, job, stage) {
  serial += 1
  const id = `app-${serial}`
  db.prepare(
    "INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,created_at) VALUES(?,?,?,?,'2026-01-01')"
  ).run(id, workspace, `Person ${serial}`, `p${serial}@example.invalid`)
  db.prepare(
    "INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,?,?,'2026-01-01')"
  ).run(id, workspace, job, id, stage, ms('2026-01-01T00:00:00.000Z', serial))
  return id
}
function activity(workspace, id, kind, at, actor = 'owner') {
  db.prepare(
    `INSERT INTO recruitment_hiring_activities
    (id,workspace_id,application_id,actor_user_id,kind,details,scheduled_at,score,created_at)
    VALUES(?,?,?,?,?,'Synthetic',?,?,?)`
  ).run(
    crypto.randomUUID(),
    workspace,
    id,
    actor,
    kind,
    kind === 'interview' ? at : null,
    kind === 'feedback' ? 4 : null,
    kind === 'feedback' ? at : '2026-01-01T00:00:00.000Z'
  )
  db.exec(bookSeededInterviewsSql)
}
// 41 interviews today, each already evaluated by the owner.
const scheduledToday = []
for (let i = 0; i < 41; i += 1) {
  const id = application('a', 'j1', 'interview')
  const at = ms(window.start, i * 60_000)
  scheduledToday.push(at)
  activity('a', id, 'interview', at)
  activity('a', id, 'feedback', window.end)
}
// Same day edges, rejected, and the other company: never "today".
for (const [stage, at, workspace, job] of [
  ['interview', ms(window.end, 1), 'a', 'j1'],
  ['rejected', ms(window.start, 60_000), 'a', 'j1'],
  ['interview', ms(window.start, 60_000), 'b', 'jb']
]) {
  const id = application(workspace, job, stage)
  activity(workspace, id, 'interview', at)
  activity(workspace, id, 'feedback', ms(window.end, 2))
}
// 45 past interviews without feedback (44 at j1, 1 at j2). Two at j1 are
// evaluated by the owner after the interview, one before it.
const past = ms(window.start, -3_600_000)
const pending = []
for (let i = 0; i < 45; i += 1) {
  const id = application('a', i === 44 ? 'j2' : 'j1', 'interview')
  pending.push(id)
  activity('a', id, 'interview', past)
}
activity('a', pending[0], 'feedback', ms(past, 1))
activity('a', pending[1], 'feedback', ms(past, 2))
activity('a', pending[2], 'feedback', ms(past, -1))
// HR: three hired with handoff, one already approved; one hired without handoff.
const hired = [0, 1, 2, 3].map(() => application('a', 'j2', 'hired'))
for (const id of hired.slice(0, 3)) {
  activity('a', id, 'handoff', '')
}
db.prepare(
  `INSERT INTO hr_employees(id,workspace_id,application_id,candidate_id,full_name,email,phone,title,department,start_date,approved_by,created_at)
  VALUES('e1','a',?,?,'Person','p@example.invalid','','Job two','', '2027-01-03','owner','2026-01-01')`
).run(hired[0], hired[0])

// 42 overdue follow-ups at j1, two of them the interviewer's; one due today and
// one tomorrow. Completed, closed and other-company tasks raise nothing.
function followUp(workspace, id, dueOn, owner, completed = false) {
  db.prepare(
    `INSERT INTO recruitment_follow_ups
    (id,workspace_id,application_id,owner_member_id,next_action,due_on,outcome,completed_at,created_at,updated_at)
    VALUES(?,?,?,?,'Call',?,?,?,'2026-01-01','2026-01-01')`
  ).run(
    crypto.randomUUID(),
    workspace,
    id,
    owner,
    dueOn,
    completed ? 'reached' : null,
    completed ? '2026-01-02' : null
  )
}
function dayFrom(days) {
  return ms(`${window.day}T00:00:00.000Z`, days * 86_400_000).slice(0, 10)
}
for (let i = 0; i < 42; i += 1) {
  followUp('a', pending[i], dayFrom(-1), i < 2 ? 'm-int' : 'm-rec')
  followUp('a', pending[i], dayFrom(-2), 'm-rec', true)
}
followUp('a', pending[42], window.day, 'm-int')
followUp('a', pending[43], dayFrom(1), 'm-rec')
followUp('a', pending[44], dayFrom(-9), 'm-rec', true)
followUp('a', application('a', 'j1', 'rejected'), dayFrom(-1), 'm-rec')
followUp('b', application('b', 'jb', 'screening'), dayFrom(-1), 'm-b')
assert.throws(() => followUp('a', pending[0], window.day, null), /UNIQUE/)
assert.throws(() => followUp('b', pending[43], window.day, null), /FOREIGN KEY/)

function as(user, role, workspace = 'a') {
  globalThis.actor = { user, role, workspace }
}
async function listed(filter, page = 0) {
  return loadRecruitmentHandler({
    workspaceSlug: 'a',
    stage: filter,
    timeZone: zone,
    applicantPage: page
  })
}
async function allPages(filter) {
  const first = await listed(filter)
  const second = await listed(filter, 1)
  assert.equal(first.moreApplications, true)
  assert.equal(second.moreApplications, false)
  return [...first.applications, ...second.applications]
}

// 3-5, 7. Owner: every metric matches the full filtered list across pages.
as('owner', 'owner')
const owner = await today.loadRecruitmentTodayHandler({
  workspaceSlug: 'a',
  timeZone: zone
})
assert.equal(owner.timeZone, zone)
assert.equal(owner.day, window.day)
assert.deepEqual(owner.metrics, {
  interviewsToday: 41,
  pendingEvaluations: 43,
  pendingApprovals: 2,
  overdueFollowUps: 42,
  dueFollowUps: 1
})
const todayRows = await allPages('today')
assert.equal(todayRows.length, owner.metrics.interviewsToday)
assert.equal(new Set(todayRows.map((row) => row.id)).size, 41)
const evaluationRows = await allPages('evaluation')
assert.equal(evaluationRows.length, owner.metrics.pendingEvaluations)
assert.ok(!evaluationRows.some((row) => [pending[0], pending[1]].includes(row.id)))
assert.ok(evaluationRows.some((row) => row.id === pending[2]))
const overdueRows = await allPages('overdue')
assert.equal(new Set(overdueRows.map((row) => row.id)).size, 42)
assert.equal(overdueRows.length, owner.metrics.overdueFollowUps)
const dueRows = await listed('due')
assert.deepEqual(
  dueRows.applications.map((row) => row.id),
  [pending[42]]
)
const queue = await loadHires({ workspaceSlug: 'a', employees: false, page: 0 })
assert.equal(queue.rows.length, owner.metrics.pendingApprovals)

// 1. Riyadh counts interviews by its own calendar day (independent oracle).
const riyadh = await today.loadRecruitmentTodayHandler({
  workspaceSlug: 'a',
  timeZone: 'Asia/Riyadh'
})
const riyadhDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(
  new Date()
)
const interviews = db
  .prepare(
    `SELECT DISTINCT a.id, i.starts_at AS at FROM recruitment_interviews i
    JOIN recruitment_interview_participants p ON p.interview_id=i.id
    JOIN recruitment_applications a ON a.id=p.application_id
    WHERE i.workspace_id='a' AND a.stage NOT IN ('rejected','withdrawn')`
  )
  .all()
const riyadhIds = new Set(
  interviews
    .filter(
      (row) =>
        new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(
          new Date(row.at)
        ) === riyadhDay
    )
    .map((row) => row.id)
)
const expectedRiyadh = riyadhIds.size
assert.equal(riyadh.metrics.interviewsToday, expectedRiyadh)
await assert.rejects(
  today.loadRecruitmentTodayHandler({ workspaceSlug: 'a', timeZone: 'Nowhere/Zone' }),
  /time zone/i
)

// 6. Recruiter: same workspace counts, approvals hidden.
as('rec', 'member')
const recruiter = await today.loadRecruitmentTodayHandler({
  workspaceSlug: 'a',
  timeZone: zone
})
assert.deepEqual(recruiter.metrics, {
  interviewsToday: 41,
  pendingEvaluations: 43,
  pendingApprovals: null,
  overdueFollowUps: 42,
  dueFollowUps: 1
})

// 5-6. Interviewer on j1: interview stage only, their own evaluations only.
as('int', 'member')
const interviewer = await today.loadRecruitmentTodayHandler({
  workspaceSlug: 'a',
  timeZone: zone
})
// Today's interviews that already started still owe this interviewer's review.
const started = scheduledToday.filter((at) => at <= new Date().toISOString()).length
assert.deepEqual(interviewer.metrics, {
  interviewsToday: 41,
  pendingEvaluations: 44 + started,
  pendingApprovals: null,
  overdueFollowUps: 2,
  dueFollowUps: 1
})
const reviewPages = []
for (let page = 0; page < 10; page += 1) {
  // oxlint-disable-next-line no-await-in-loop -- pages are read in order
  const rows = await team.list('a', page, { filter: 'evaluation', timeZone: zone })
  reviewPages.push(...rows.slice(0, 20))
  if (rows.length <= 20) {
    break
  }
}
assert.equal(reviewPages.length, interviewer.metrics.pendingEvaluations)
assert.ok(reviewPages.every((row) => row.stage === 'interview'))
const own = await team.list('a', 0, { filter: 'overdue', timeZone: zone })
assert.deepEqual(own.map((row) => row.id).toSorted(), pending.slice(0, 2).toSorted())

// 6. No assignment: no numbers at all. 4. Another company: refused.
as('none', 'member')
const none = await today.loadRecruitmentTodayHandler({
  workspaceSlug: 'a',
  timeZone: zone
})
assert.equal(none.nextInterview, null)
assert.deepEqual(none.metrics, {
  interviewsToday: null,
  pendingEvaluations: null,
  pendingApprovals: null,
  overdueFollowUps: null,
  dueFollowUps: null
})
// Unassigned jobs and another company must not leak calendar times.
const soon = ms(new Date().toISOString(), 120_000)
const later = ms(soon, 60_000)
activity('a', pending[44], 'interview', soon)
activity('a', pending[0], 'interview', later)
as('int', 'member')
const scoped = await today.loadRecruitmentTodayHandler({
  workspaceSlug: 'a',
  timeZone: zone
})
const nextTimes = [...scheduledToday, later].filter(
  (at) => at > new Date().toISOString() && at <= window.end
)
assert.equal(scoped.nextInterview, nextTimes.toSorted()[0] ?? null)
as('other', 'owner', 'b')
await assert.rejects(
  today.loadRecruitmentTodayHandler({ workspaceSlug: 'a', timeZone: zone }),
  /not found/
)
const otherCompany = await today.loadRecruitmentTodayHandler({
  workspaceSlug: 'b',
  timeZone: zone
})
assert.equal(otherCompany.metrics.interviewsToday, 1)
db.close()
console.log(
  'PASS today metrics match role-scoped lists across pages in Cairo and Riyadh'
)
