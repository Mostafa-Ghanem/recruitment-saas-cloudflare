// Run: node scripts/recruitment-board-smoke.mjs
// Ways the stage board could fail, each asserted below:
// 1. A column total counts only its first page, or pages skip or repeat cards.
// 2. The shared search filters one column but not its total.
// 3. Another company's cards, or another stage's, appear in a column.
// 4. A move from a stale stage overwrites a newer change made by someone else,
//    or writes a history row for a move that did not happen. A move to
//    Interview saves without its slot, or takes an interviewer's busy one.
// 5. An unknown stage or page is accepted.
// 6. Members without recruiting access, or another company's owner, read or move cards.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { DatabaseSync } from 'node:sqlite'

const db = new DatabaseSync(':memory:')
db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE workspaces(id TEXT PRIMARY KEY, name TEXT DEFAULT 'Demo', slug TEXT, suspensionStatus TEXT DEFAULT 'active');
  CREATE TABLE workspace_members(id TEXT PRIMARY KEY, workspaceId TEXT, userId TEXT, role TEXT);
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
  '20261222110000_recruitment_stage_actions',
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
        './recruitment-today-window',
        './interview-booking',
        './zoned-day-boundary',
        '../recruitment-phone',
        './offer-record'
      ].includes(specifier)
    ) {
      return next(`${specifier}.ts`, context)
    }
    if (
      ['./recruitment', './recruitment-board', './recruitment-today'].includes(
        specifier
      )
    ) {
      return { shortCircuit: true, url: 'data:text/javascript,export {}' }
    }
    return next(specifier, context)
  }
})
const { env } = await import(runtime)
function statement(sql) {
  const stmt = db.prepare(sql)
  return {
    bind: (...args) => ({
      first: () => stmt.get(...args) ?? null,
      all: () => ({ results: stmt.all(...args) }),
      run: () => ({ meta: stmt.run(...args) })
    })
  }
}
env.DB = {
  prepare: statement,
  batch(statements) {
    db.exec('BEGIN')
    const results = statements.map((bound) => bound.run())
    db.exec('COMMIT')
    return results
  }
}
const board = await import('../apps/web/src/lib/server/recruitment-board.effects.ts')
const { moveRecruitmentApplicationHandler } =
  await import('../apps/web/src/lib/server/recruitment.effects.ts')
hooks.deregister()

db.exec(`
  INSERT INTO workspace_members VALUES
    ('m-owner','a','owner','owner'), ('m-rec','a','rec','member'),
    ('m-int','a','int','member'), ('m-b','b','other','owner');
  INSERT INTO recruitment_jobs(id,workspace_id,title,created_at,updated_at) VALUES
    ('j1','a','Designer','2026-01-01','2026-01-01'),
    ('jb','b','Other company','2026-01-01','2026-01-01');
  INSERT INTO recruitment_access VALUES ('m-rec','a','recruiter',NULL), ('m-int','a','interviewer','j1');
`)
let serial = 0
function application(workspace, job, stage, name) {
  serial += 1
  const id = `app-${String(serial).padStart(3, '0')}`
  db.prepare(
    "INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,created_at) VALUES(?,?,?,?,'2026-01-01')"
  ).run(id, workspace, name ?? `Person ${serial}`, `p${serial}@example.invalid`)
  // Same updated_at for many rows: the id tiebreak must keep pages stable.
  db.prepare(
    "INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,?,'2026-01-01','2026-01-02')"
  ).run(id, workspace, job, id, stage)
  return id
}
for (let index = 0; index < 45; index += 1) {
  application('a', 'j1', 'screening')
}
for (let index = 0; index < 3; index += 1) {
  application('a', 'j1', 'offer', `Mona ${index}`)
}
application('a', 'j1', 'screening', 'Mona screening')
application('b', 'jb', 'screening', 'Mona other company')

function as(user, role, workspace = 'a') {
  globalThis.actor = { user, role, workspace }
}
function column(stage, page = 0, search = '', workspaceSlug = 'a') {
  return board.loadRecruitmentBoardColumnHandler({ workspaceSlug, stage, search, page })
}
function move(
  applicationId,
  stage,
  expectedStage,
  { workspaceSlug = 'a', action } = {}
) {
  return moveRecruitmentApplicationHandler({
    workspaceSlug,
    applicationId,
    stage,
    expectedStage,
    action
  })
}

// 1. 46 screening cards in company a: pages of 20, 20, 6, each card once.
as('owner', 'owner')
const seen = new Set()
const pages = [
  await column('screening', 0),
  await column('screening', 1),
  await column('screening', 2)
]
const sizes = pages.map((result) => result.rows.length)
for (const [page, result] of pages.entries()) {
  assert.equal(result.total, 46)
  assert.equal(result.more, page < 2)
  for (const row of result.rows) {
    assert.equal(row.stage, 'screening')
    seen.add(row.id)
  }
}
assert.deepEqual(sizes, [20, 20, 6])
assert.equal(seen.size, 46)

// 2-3. Search narrows rows and totals together, per column, inside company a only.
const offer = await column('offer', 0, 'mona')
assert.equal(offer.total, 3)
assert.equal(offer.rows.length, 3)
const screening = await column('screening', 0, 'mona')
assert.deepEqual(
  screening.rows.map((row) => row.full_name),
  ['Mona screening']
)
assert.equal(screening.total, 1)
const hired = await column('hired')
assert.equal(hired.total, 0)

// 4. A fresh move succeeds and writes one history row; replaying the same
// stale expectation, or a racing colleague's older view, is refused.
const target = screening.rows[0].id
const scheduledAt = '2027-01-10T12:30:00.000Z'
const plan = {
  startsAt: scheduledAt,
  minutes: 45,
  timeZone: 'Africa/Cairo',
  mode: 'in_person',
  details: 'Room 2',
  interviewerIds: []
}
const offerTerms = {
  currency: 'SAR',
  basic: 1_000_050,
  housing: 250_000,
  transport: 0,
  other: 0,
  startOn: '2027-02-01',
  terms: 'Demo terms',
  conditions: ['Medical check']
}
const interviewAction = { kind: 'interview', plan }
// The server asks for the stage's own action, whichever screen sent the move.
for (const [stage, action, message] of [
  ['interview', undefined, /needs its action/],
  ['offer', undefined, /needs its action/],
  ['rejected', undefined, /needs its action/],
  [
    'rejected',
    { kind: 'postpone', dueOn: '2099-01-01', lang: 'en' },
    /does not belong/
  ],
  ['rejected', { kind: 'reject', reason: 'other', note: '  ' }, /reason/],
  ['shortlisted', interviewAction, /does not belong/],
  // Expanded years round-trip through toISOString but sort wrongly as text.
  ...[
    '2027-01-10',
    '+010000-01-01T00:00:00.000Z',
    '1999-12-31T23:59:59.999Z',
    '2101-01-01T00:00:00.000Z',
    '2030-01-01T12:00:00Z'
  ].map((startsAt) => [
    'interview',
    { kind: 'interview', plan: { ...plan, startsAt } },
    /time/
  ]),
  [
    'interview',
    { kind: 'interview', plan: { ...plan, timeZone: 'Mars/Olympus' } },
    /zone/
  ],
  ['interview', { kind: 'interview', plan: { ...plan, minutes: 0 } }, /minutes/],
  ['interview', { kind: 'postpone', dueOn: '', lang: 'en' }, /date/],
  ['interview', { kind: 'postpone', dueOn: '2027-02-30', lang: 'en' }, /date/],
  ['interview', { kind: 'postpone', dueOn: '2020-01-01', lang: 'en' }, /date/],
  ['offer', { kind: 'offer', offer: { ...offerTerms, basic: 0 } }, /basic salary/],
  ['offer', { kind: 'offer', offer: { ...offerTerms, housing: 0.5 } }, /exact/],
  ['offer', { kind: 'offer', offer: { ...offerTerms, startOn: '2027-02-30' } }, /date/]
]) {
  // oxlint-disable-next-line no-await-in-loop -- One database; each refusal is checked alone.
  await assert.rejects(move(target, stage, 'screening', { action }), message)
}
// Two saves at once: one moves and records, the other records nothing.
// oxlint-disable-next-line effect/noNewPromise -- a Node smoke script starts both saves together on purpose
const race = await Promise.all([
  move(target, 'interview', 'screening', { action: interviewAction }),
  move(target, 'interview', 'screening', { action: interviewAction })
])
assert.equal(race.filter((result) => result.ok).length, 1)
assert.deepEqual(
  db
    .prepare(
      'SELECT kind,scheduled_at FROM recruitment_hiring_activities WHERE application_id=?'
    )
    .all(target)
    .map(({ kind, scheduled_at }) => ({ kind, scheduled_at })),
  [{ kind: 'interview', scheduled_at: scheduledAt }]
)
const interview = await column('interview', 0, 'mona')
assert.equal(interview.total, 1)
assert.deepEqual(await move(target, 'rejected', 'screening'), {
  ok: false,
  reason: 'conflict'
})
assert.equal(
  db.prepare('SELECT stage FROM recruitment_applications WHERE id=?').get(target).stage,
  'interview'
)
assert.equal(
  db
    .prepare(
      'SELECT count(*) AS n FROM recruitment_stage_history WHERE application_id=?'
    )
    .get(target).n,
  1
)
assert.deepEqual(await move(target, 'interview', 'interview'), { ok: true })
assert.equal(
  db
    .prepare(
      'SELECT count(*) AS n FROM recruitment_stage_history WHERE application_id=?'
    )
    .get(target).n,
  1
)

// 5. Unknown stages and pages are rejected.
await assert.rejects(column('archived'), /stage/i)
await assert.rejects(column('new', -1), /page/i)
await assert.rejects(column('new', 1.5), /page/i)
await assert.rejects(move(target, 'archived', 'interview'), /stage/i)

// 6. A recruiter works the board; an interviewer cannot; nobody crosses companies.
as('rec', 'member')
const recruiterOffer = await column('offer')
assert.equal(recruiterOffer.total, 3)
as('int', 'member')
await assert.rejects(column('offer'), /permission|access|forbidden/i)
await assert.rejects(move(target, 'offer', 'interview'), /permission|access|forbidden/i)
as('other', 'owner', 'b')
const otherCompany = await column('screening', 0, '', 'b')
assert.equal(otherCompany.total, 1)
await assert.rejects(
  move(target, 'offer', 'interview', { workspaceSlug: 'b' }),
  /not found/i
)
await assert.rejects(column('screening', 0, '', 'a'), /not found/i)
assert.equal(
  db.prepare('SELECT stage FROM recruitment_applications WHERE id=?').get(target).stage,
  'interview'
)

console.log('recruitment board smoke passed')
