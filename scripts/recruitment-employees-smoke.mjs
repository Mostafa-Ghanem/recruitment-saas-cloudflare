// Run: node scripts/recruitment-employees-smoke.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { DatabaseSync } from 'node:sqlite'

const db = new DatabaseSync(':memory:')
db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE workspaces(id TEXT PRIMARY KEY);
  INSERT INTO workspaces VALUES ('a'), ('b');
`)
for (const folder of [
  '20261102173000_recruitment_mvp',
  '20261102202000_recruitment_application_uniqueness',
  '20261102213000_recruitment_public_intake',
  '20261212180000_recruitment_hiring_activities',
  '20261212190000_recruitment_employees'
]) {
  const url = new URL(
    `../packages/db/migrations/${folder}/migration.sql`,
    import.meta.url
  )
  db.exec(readFileSync(url, 'utf8'))
}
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
  'export const authorizedWorkspace = workspaceId => ({...context,workspaceId})'
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === './pending-hires') {
      return { shortCircuit: true, url: 'data:text/javascript,export {}' }
    }
    if (['./recruitment-today-window', './zoned-day-boundary'].includes(specifier)) {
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
  prepare(sql) {
    const statement = db.prepare(sql)
    return {
      bind: (...values) => ({
        run: () => ({ meta: statement.run(...values) }),
        all: () => ({ results: statement.all(...values) })
      })
    }
  }
}
context.role = 'admin'
const { loadHires, convertHire, setOnboardingTask } =
  await import('../apps/web/src/lib/server/pending-hires.effects.ts')
hooks.deregister()
function list(employees = false, workspaceSlug = 'a') {
  return loadHires({ workspaceSlug, employees, page: 0 })
}
function convert(workspaceSlug = 'a', startDate = '2027-01-03') {
  return convertHire({ workspaceSlug, startDate, applicationId: 'app' })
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
assert.equal(record.documents, 0)
function change(task, done, workspaceSlug = 'a') {
  return setOnboardingTask({ employeeId: record.id, workspaceSlug, task, done })
}
await assert.rejects(change('documents', true, 'b'))
await change('documents', true)
await change('access', true)
await change('orientation', true)
await change('access', false)
db.exec("DELETE FROM recruitment_applications WHERE id='app'")
const listResult99 = await list(true)
const [updated] = listResult99.rows
assert.deepEqual([updated.documents, updated.access, updated.orientation], [1, 0, 1])
db.exec("DELETE FROM workspaces WHERE id='a'")
const listResult102 = await list(true)
assert.equal(listResult102.rows.length, 0)
db.close()
console.log(
  'PASS employee approval, onboarding, tenant isolation and independent lifecycle'
)
