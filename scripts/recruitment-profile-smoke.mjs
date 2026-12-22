// Run: node scripts/recruitment-profile-smoke.mjs
// Ways the unified candidate profile could fail, each asserted below:
// 1. Contact details (email, phone) reach a manager or an interviewer.
// 2. A manager sees the person's application on a job they are not assigned
//    to, or an interviewer sees one outside the interview stage.
// 3. An interviewer can open a profile from an application on their job that
//    is not at the interview stage, or keeps access after it leaves that stage.
// 4. Assignees receive notes, offers, handoffs or a colleague's feedback, or
//    lose their own feedback or the count of interviews still on.
// 5. Administrators or recruiters miss an application, activity kind or stage
//    history entry, or applications bleed into each other's sections.
// 6. CV presence is reported to assignees, or wrongly reported to recruiters.
// 7. The HR employee record reaches a recruiter or an assignee, or is missing
//    for an owner or administrator.
// 8. Another company's application opens through either slug, a member without
//    recruitment access opens anything, or a missing row leaks a distinct error.
// 9. Separation per application (2D.6): an assignee receives the private stage
//    timeline or the date the person entered the candidate pool (which tells
//    of applications elsewhere), or any application but the one they opened.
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
  INSERT INTO workspaces(id,slug) VALUES ('a','a'), ('b','b');
`)
for (const folder of [
  '20261102173000_recruitment_mvp',
  '20261102202000_recruitment_application_uniqueness',
  '20261102213000_recruitment_public_intake',
  '20261212180000_recruitment_hiring_activities',
  '20261212182000_recruitment_cvs',
  '20261222090000_recruitment_cv_quarantine',
  '20261212182500_recruitment_offer_links',
  '20261212190000_recruitment_employees',
  '20261212200000_recruitment_access',
  '20261222110000_recruitment_stage_actions',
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
    if (['./recruitment', './recruitment-profile'].includes(specifier)) {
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
const { loadCandidateProfileHandler } =
  await import('../apps/web/src/lib/server/recruitment-profile.effects.ts')
hooks.deregister()

// Company a: owner, administrator, recruiter, a manager and an interviewer for
// job one, and a member without access. Company b has its own owner and data.
db.exec(`
  INSERT INTO workspace_members VALUES
    ('m-owner','a','owner','owner'), ('m-adm','a','adm','admin'),
    ('m-rec','a','rec','member'), ('m-mgr','a','mgr','member'),
    ('m-int','a','int','member'), ('m-none','a','none','member'),
    ('m-b','b','other','owner');
  INSERT INTO recruitment_jobs(id,workspace_id,title,created_at,updated_at) VALUES
    ('j1','a','Job one','2026-01-01','2026-01-01'),
    ('j2','a','Job two','2026-01-01','2026-01-01'),
    ('jb','b','Other company job','2026-01-01','2026-01-01');
  INSERT INTO recruitment_access VALUES
    ('m-rec','a','recruiter',NULL), ('m-mgr','a','manager','j1'),
    ('m-int','a','interviewer','j1');
  INSERT INTO recruitment_candidates(id,workspace_id,full_name,email,phone,created_at) VALUES
    ('c1','a','Synthetic Person','person@example.invalid','+201000000000','2026-02-01T00:00:00.000Z'),
    ('c2','a','Second Person','second@example.invalid','','2026-02-02T00:00:00.000Z'),
    ('cb','b','Other Person','other@example.invalid','','2026-02-03T00:00:00.000Z');
  INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES
    ('app1','a','j1','c1','interview','2026-03-01T00:00:00.000Z','2026-03-01'),
    ('app2','a','j2','c1','hired','2026-03-02T00:00:00.000Z','2026-03-02'),
    ('app3','a','j1','c2','screening','2026-03-03T00:00:00.000Z','2026-03-03'),
    ('appb','b','jb','cb','interview','2026-03-04T00:00:00.000Z','2026-03-04');
  INSERT INTO recruitment_stage_history
    (id,workspace_id,application_id,from_stage,to_stage,actor_user_id,created_at) VALUES
    ('h1','a','app1',NULL,'new',NULL,'2026-03-01T00:00:00.000Z'),
    ('h2','a','app1','new','interview','rec','2026-03-05T00:00:00.000Z'),
    ('h3','a','app2',NULL,'new','rec','2026-03-02T00:00:00.000Z'),
    ('h4','a','app2','new','hired','rec','2026-03-06T00:00:00.000Z'),
    ('hb','b','appb',NULL,'new',NULL,'2026-03-04T00:00:00.000Z');
  INSERT INTO recruitment_cvs(workspace_id,application_id,object_key,bytes,created_at) VALUES ('a','app2','a/synthetic.pdf',1024,'2026-03-02');
  INSERT INTO hr_employees(id,workspace_id,application_id,candidate_id,full_name,email,phone,title,department,start_date,approved_by,created_at)
    VALUES ('e1','a','app2','c1','Synthetic Person','person@example.invalid','+201000000000','Job two','Ops','2027-01-03','owner','2026-03-07');
`)
const insertActivity = db.prepare(`INSERT INTO recruitment_hiring_activities
  (id,workspace_id,application_id,actor_user_id,kind,details,scheduled_at,score,offer_status,created_at)
  VALUES(?,?,?,?,?,?,?,?,?,?)`)
for (const [id, workspace, app, actor, kind, details, at, score, offer, created] of [
  [
    'n1',
    'a',
    'app1',
    'owner',
    'note',
    'Private note one',
    null,
    null,
    null,
    '2026-03-05T01:00:00.000Z'
  ],
  [
    'i1',
    'a',
    'app1',
    'rec',
    'interview',
    'Panel interview',
    '2026-03-08T09:00:00.000Z',
    null,
    null,
    '2026-03-05T02:00:00.000Z'
  ],
  [
    'f-int',
    'a',
    'app1',
    'int',
    'feedback',
    'Interviewer own review',
    null,
    4,
    null,
    '2026-03-08T10:00:00.000Z'
  ],
  [
    'f-mgr',
    'a',
    'app1',
    'mgr',
    'feedback',
    'Manager own review',
    null,
    3,
    null,
    '2026-03-08T11:00:00.000Z'
  ],
  [
    'f-own',
    'a',
    'app1',
    'owner',
    'feedback',
    'Owner review',
    null,
    5,
    null,
    '2026-03-08T12:00:00.000Z'
  ],
  [
    'n2',
    'a',
    'app2',
    'rec',
    'note',
    'Private note two',
    null,
    null,
    null,
    '2026-03-02T01:00:00.000Z'
  ],
  [
    'o2',
    'a',
    'app2',
    'rec',
    'offer',
    'Private offer terms',
    null,
    null,
    'accepted',
    '2026-03-03T01:00:00.000Z'
  ],
  [
    'x2',
    'a',
    'app2',
    'rec',
    'handoff',
    'Private handoff',
    null,
    null,
    null,
    '2026-03-06T01:00:00.000Z'
  ],
  [
    'i3',
    'a',
    'app3',
    'rec',
    'interview',
    'Screening call',
    '2026-03-09T09:00:00.000Z',
    null,
    null,
    '2026-03-03T01:00:00.000Z'
  ],
  [
    'ib',
    'b',
    'appb',
    'other',
    'interview',
    'Other company interview',
    '2026-03-09T09:00:00.000Z',
    null,
    null,
    '2026-03-04T01:00:00.000Z'
  ]
]) {
  insertActivity.run(
    id,
    workspace,
    app,
    actor,
    kind,
    details,
    at,
    score,
    offer,
    created
  )
}
db.exec(bookSeededInterviewsSql)

const NOT_FOUND = /^Error: Application not found in this workspace$/
function as(user, role, workspace = 'a') {
  globalThis.actor = { user, role, workspace }
}
function profile(applicationId, workspaceSlug = 'a') {
  return loadCandidateProfileHandler({ workspaceSlug, applicationId })
}
function visibleApplications(result) {
  return result.applications.map((application) => ({
    id: application.id,
    kinds: application.activities.map((activity) => activity.kind),
    cv: application.cv
  }))
}
function hidden(result, ...secrets) {
  const text = JSON.stringify(result)
  for (const secret of secrets) {
    assert.ok(!text.includes(secret), `leaked ${secret}`)
  }
}
const privateText = [
  'person@example.invalid',
  '+201000000000',
  'Private note one',
  'Private note two',
  'Private offer terms',
  'Private handoff',
  'Owner review'
]

// 1, 5-7. Owner: everything, applications separated, newest first.
as('owner', 'owner')
const owner = await profile('app1')
assert.equal(owner.access, 'admin')
assert.deepEqual(owner.person, {
  id: 'c1',
  fullName: 'Synthetic Person',
  createdAt: '2026-02-01T00:00:00.000Z',
  email: 'person@example.invalid',
  phone: '+201000000000'
})
assert.deepEqual(visibleApplications(owner), [
  { id: 'app2', kinds: ['handoff', 'offer', 'note'], cv: true },
  {
    id: 'app1',
    kinds: ['feedback', 'feedback', 'feedback', 'interview', 'note'],
    cv: false
  }
])
const [ownerApp2, ownerApp1] = owner.applications
assert.equal(ownerApp1.jobTitle, 'Job one')
assert.equal(ownerApp1.stage, 'interview')
assert.equal(ownerApp2.jobTitle, 'Job two')
assert.deepEqual(ownerApp1.history, [
  {
    id: 'h2',
    fromStage: 'new',
    toStage: 'interview',
    changedByTeam: true,
    createdAt: '2026-03-05T00:00:00.000Z',
    reason: null,
    note: '',
    dueOn: null
  },
  {
    id: 'h1',
    fromStage: null,
    toStage: 'new',
    changedByTeam: false,
    createdAt: '2026-03-01T00:00:00.000Z',
    reason: null,
    note: '',
    dueOn: null
  }
])
assert.deepEqual(
  ownerApp2.history.map((event) => event.id),
  ['h4', 'h3']
)
assert.deepEqual(
  ownerApp1.activities
    .filter((activity) => activity.mine)
    .map((activity) => activity.id),
  ['f-own', 'n1']
)
assert.equal(
  ownerApp2.activities.find((activity) => activity.kind === 'offer')?.offerStatus,
  'accepted'
)
assert.deepEqual(owner.employee, {
  id: 'e1',
  applicationId: 'app2',
  title: 'Job two',
  department: 'Ops',
  startDate: '2027-01-03',
  createdAt: '2026-03-07',
  tasksDone: 0,
  tasks: 0
})
// The same person through their other application yields the same profile.
assert.deepEqual(await profile('app2'), owner)

// 7. A workspace administrator also receives the employee record.
as('adm', 'admin')
const administrator = await profile('app2')
assert.equal(administrator.employee?.id, 'e1')

// 1, 5-7. Recruiter: everything except the HR employee record.
as('rec', 'member')
const recruiter = await profile('app2')
assert.equal(recruiter.access, 'recruiter')
assert.equal(recruiter.person.email, 'person@example.invalid')
assert.equal(recruiter.person.phone, '+201000000000')
assert.deepEqual(visibleApplications(recruiter), visibleApplications(owner))
assert.equal(recruiter.employee, null)
assert.deepEqual(
  recruiter.applications[1].activities
    .filter((activity) => activity.mine)
    .map((activity) => activity.id),
  ['i1']
)

// 1-2, 4, 6-7. Manager of job one: that application only, at any stage.
as('mgr', 'member')
const manager = await profile('app1')
assert.equal(manager.access, 'manager')
assert.equal(manager.person.fullName, 'Synthetic Person')
assert.equal(manager.person.email, null)
assert.equal(manager.person.phone, null)
assert.deepEqual(visibleApplications(manager), [
  { id: 'app1', kinds: ['feedback'], cv: null }
])
assert.equal(manager.applications[0].interviews, 1)
assert.deepEqual(
  manager.applications[0].activities.map((activity) => [activity.id, activity.mine]),
  [['f-mgr', true]]
)
// 9. The stage timeline and the pool date stay with recruiters.
assert.deepEqual(manager.applications[0].history, [])
assert.equal(manager.person.createdAt, null)
assert.equal(manager.employee, null)
hidden(manager, ...privateText, 'Interviewer own review', 'Job two', 'app2')
await assert.rejects(profile('app2'), NOT_FOUND)
const otherCandidate = await profile('app3')
assert.deepEqual(visibleApplications(otherCandidate), [
  { id: 'app3', kinds: [], cv: null }
])

// 1-4. Interviewer of job one: interview-stage applications only, own feedback.
as('int', 'member')
const interviewer = await profile('app1')
assert.equal(interviewer.access, 'interviewer')
assert.equal(interviewer.person.email, null)
assert.equal(interviewer.person.phone, null)
assert.deepEqual(visibleApplications(interviewer), [
  { id: 'app1', kinds: ['feedback'], cv: null }
])
assert.deepEqual(
  interviewer.applications[0].activities.map((activity) => [
    activity.id,
    activity.mine
  ]),
  [['f-int', true]]
)
assert.deepEqual(interviewer.applications[0].history, [])
assert.equal(interviewer.person.createdAt, null)
assert.equal(interviewer.employee, null)
hidden(interviewer, ...privateText, 'Manager own review', 'Job two', 'app2')
await assert.rejects(profile('app2'), NOT_FOUND)
await assert.rejects(profile('app3'), NOT_FOUND)
// 3. Leaving the interview stage closes the profile; returning reopens it.
db.exec("UPDATE recruitment_applications SET stage='offer' WHERE id='app1'")
await assert.rejects(profile('app1'), NOT_FOUND)
as('mgr', 'member')
const managerAfterMove = await profile('app1')
assert.equal(managerAfterMove.applications[0].stage, 'offer')
db.exec("UPDATE recruitment_applications SET stage='interview' WHERE id='app1'")
as('int', 'member')
const interviewerAgain = await profile('app1')
assert.equal(interviewerAgain.applications.length, 1)

// 8. No recruitment access, missing rows, and other companies: one opaque error.
as('none', 'member')
await assert.rejects(profile('app1'), NOT_FOUND)
as('owner', 'owner')
await assert.rejects(profile('missing'), NOT_FOUND)
await assert.rejects(profile('appb'), NOT_FOUND)
as('other', 'owner', 'b')
await assert.rejects(profile('app1'), /not found/i)
await assert.rejects(profile('app1', 'b'), NOT_FOUND)
const other = await profile('appb', 'b')
assert.equal(other.person.id, 'cb')
assert.deepEqual(visibleApplications(other), [
  { id: 'appb', kinds: ['interview'], cv: false }
])
assert.equal(other.employee, null)
hidden(other, 'Synthetic Person', 'Job one', 'app1')

db.close()
console.log(
  'PASS candidate profile: contact, applications, activities, CV and employee record are role-scoped and tenant-isolated'
)
