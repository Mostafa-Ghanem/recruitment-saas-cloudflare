// Run: node scripts/recruitment-employees-smoke.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { DatabaseSync } from 'node:sqlite'

const db = new DatabaseSync(':memory:')
db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE workspaces(id TEXT PRIMARY KEY);
  CREATE TABLE user(id TEXT PRIMARY KEY, name TEXT);
  CREATE TABLE workspace_members(id TEXT PRIMARY KEY, workspaceId TEXT, userId TEXT, role TEXT);
  INSERT INTO user VALUES ('admin','Aya'), ('rec','Rana'), ('far','Fay');
  INSERT INTO workspaces VALUES ('a'), ('b');
  INSERT INTO workspace_members VALUES ('ma','a','admin','owner'), ('mr','a','rec','member'), ('mb','b','far','owner');
`)
for (const folder of [
  '20261102173000_recruitment_mvp',
  '20261102202000_recruitment_application_uniqueness',
  '20261102213000_recruitment_public_intake',
  '20261212180000_recruitment_hiring_activities',
  '20261212182500_recruitment_offer_links',
  '20261212190000_recruitment_employees'
]) {
  const url = new URL(
    `../packages/db/migrations/${folder}/migration.sql`,
    import.meta.url
  )
  db.exec(readFileSync(url, 'utf8'))
}
// An employee from before the change keeps what was ticked, now as tasks.
db.exec(`INSERT INTO hr_employees VALUES
  ('old','a','gone','gone','Earlier','','','Clerk','','2026-01-05','admin','2026-01-01',1,0,1)`)
db.exec(
  readFileSync(
    new URL(
      '../packages/db/migrations/20261222510000_recruitment_offers/migration.sql',
      import.meta.url
    ),
    'utf8'
  )
)
db.exec(`
  INSERT INTO recruitment_jobs(id,workspace_id,title,created_at,updated_at)
    VALUES ('job','a','Engineer','now','now');
  INSERT INTO recruitment_candidates(id,workspace_id,full_name,created_at)
    VALUES ('person','a','Example','now');
  INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,created_at,updated_at)
    VALUES ('app','a','job','person','now','now');
`)

// Substitute only the authenticated workspace and D1 adapter. All validation,
// binding order, persistence, and readback run through the real handlers.
const auth =
  'data:text/javascript,export const context = {};' +
  'export const clean = (value) => value.trim();' +
  "export const authorizedWorkspace = (workspaceId, action = 'admin') => {" +
  "if (action === 'admin' && context.permission !== 'admin') throw new Error('Administrators only');" +
  'return {...context,workspaceId} }'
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
    if (specifier === './pending-hires') {
      return { shortCircuit: true, url: 'data:text/javascript,export {}' }
    }
    if (['./offers', './offer-terms', './onboarding'].includes(specifier)) {
      return { shortCircuit: true, url: 'data:text/javascript,export {}' }
    }
    if (
      ['./recruitment-today-window', './zoned-day-boundary', './offer-record'].includes(
        specifier
      )
    ) {
      return next(`${specifier}.ts`, context)
    }
    if (specifier === './recruitment-today') {
      return { shortCircuit: true, url: 'data:text/javascript,export {}' }
    }
    if (specifier === './recruitment.effects') {
      return { shortCircuit: true, url: auth }
    }
    return next(specifier, context)
  }
})
const { context } = await import(auth)
context.actorUserId = 'admin'
context.db = {
  batch(statements) {
    db.exec('BEGIN')
    const results = statements.map((bound) => bound.run())
    db.exec('COMMIT')
    return results
  },
  prepare(sql) {
    const statement = db.prepare(sql)
    return {
      bind: (...values) => ({
        run: () => ({ meta: statement.run(...values) }),
        all: () => ({ results: statement.all(...values) }),
        first: () => statement.get(...values) ?? null
      })
    }
  }
}
context.role = 'admin'
context.permission = 'admin'
const { loadHires, convertHire } =
  await import('../apps/web/src/lib/server/pending-hires.effects.ts')
const { saveTaskHandler, setTaskDoneHandler, removeTaskHandler } =
  await import('../apps/web/src/lib/server/onboarding.effects.ts')
hooks.deregister()
function list(employees = false, workspaceSlug = 'a') {
  return loadHires({ workspaceSlug, employees, page: 0 })
}
function convert(workspaceSlug = 'a', startDate = '2027-01-03') {
  return convertHire({ workspaceSlug, startDate, applicationId: 'app', lang: 'en' })
}
const listResult69 = await list()
assert.deepEqual(listResult69.rows, [])
await assert.rejects(convert())
db.exec("UPDATE recruitment_applications SET stage='hired'")
await assert.rejects(convert())
db.exec(`INSERT INTO recruitment_hiring_activities
  (id,workspace_id,application_id,actor_user_id,kind,details,created_at)
  VALUES ('ref','a','app','user','handoff','private','now')`)
const listResult76 = await list()
assert.equal(listResult76.rows.length, 1)
const listResult77 = await list(false, 'b')
assert.equal(listResult77.rows.length, 0)
await assert.rejects(convert('b'))
await assert.rejects(convert('a', '2027-02-29'))
context.role = 'member'
await assert.rejects(convert())
await assert.rejects(list())
context.role = 'owner'
await convert()
await assert.rejects(convert())
const listResult86 = await list()
assert.deepEqual(listResult86.rows, [])
const listResult87 = await list(true)
const [record] = listResult87.rows
assert.equal(record.title, 'Engineer')
assert.equal(record.name, 'Example')
assert.equal(record.startDate, '2027-01-03')
assert.deepEqual(
  record.tasks.map((task) => [task.title, task.ownerName, task.dueOn, task.done]),
  ['Check documents', 'Set up accounts', 'Orientation'].map((title) => [
    title,
    'Aya',
    '2027-01-03',
    false
  ])
)
const earlier = listResult87.rows.find((row) => row.id === 'old')
// The migration cannot know a locale, so carried-over tasks name both languages.
assert.deepEqual(
  earlier.tasks.map((task) => task.title),
  [
    'مراجعة المستندات / Check documents',
    'تجهيز الحسابات / Set up accounts',
    'جلسة التعريف / Orientation'
  ]
)
assert.deepEqual(
  earlier.tasks.map((task) => task.done),
  [true, false, true]
)
assert.deepEqual(
  listResult87.owners.map((owner) => owner.id),
  ['ma']
)
const stale = { ok: false, reason: 'stale' }
const [first, second] = record.tasks
function save(values = {}) {
  return saveTaskHandler({
    workspaceSlug: 'a',
    employeeId: record.id,
    current: null,
    title: 'Order a laptop',
    ownerId: 'ma',
    dueOn: '2027-01-10',
    ...values
  })
}
// Only an administrator of this company can own a task.
await assert.rejects(save({ ownerId: 'mr' }), /administrator/)
await assert.rejects(save({ ownerId: 'mb' }), /administrator/)
await assert.rejects(save({ dueOn: '2027-02-30' }), /due date/)
await assert.rejects(save({ title: '  ' }), /title/)
await assert.rejects(save({ workspaceSlug: 'b', ownerId: 'mb' }), /unavailable/)
await save()
assert.deepEqual(
  await setTaskDoneHandler({ workspaceSlug: 'b', current: first, done: true }),
  stale
)
await setTaskDoneHandler({ workspaceSlug: 'a', current: first, done: true })
// The same task from a screen that still shows it open.
assert.deepEqual(await save({ current: first, title: 'Overwrite' }), stale)
assert.deepEqual(await removeTaskHandler({ workspaceSlug: 'a', current: first }), stale)
await removeTaskHandler({ workspaceSlug: 'a', current: second })
context.permission = 'recruiter'
await assert.rejects(save(), /Administrators only/)
context.permission = 'admin'
db.exec("DELETE FROM recruitment_applications WHERE id='app'")
const listResult99 = await list(true)
const [updated] = listResult99.rows
assert.deepEqual(
  updated.tasks.map((task) => [task.title, task.done]),
  [
    ['Check documents', true],
    ['Orientation', false],
    ['Order a laptop', false]
  ]
)
db.exec("DELETE FROM workspaces WHERE id='a'")
const listResult102 = await list(true)
assert.equal(listResult102.rows.length, 0)
db.close()
console.log(
  'PASS employee approval, onboarding, tenant isolation and independent lifecycle'
)
