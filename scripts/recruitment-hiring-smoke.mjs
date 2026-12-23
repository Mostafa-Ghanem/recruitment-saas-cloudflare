// Run: node scripts/recruitment-hiring-smoke.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { DatabaseSync } from 'node:sqlite'

const db = new DatabaseSync(':memory:')
db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE workspaces(id TEXT PRIMARY KEY);
  CREATE TABLE workspace_members(id TEXT PRIMARY KEY);
  INSERT INTO workspaces VALUES ('a'), ('b');
`)
for (const folder of [
  '20261102173000_recruitment_mvp',
  '20261102202000_recruitment_application_uniqueness',
  '20261102213000_recruitment_public_intake',
  '20261212180000_recruitment_hiring_activities',
  '20261222400000_recruitment_interview_attendance',
  '20261222500000_recruitment_interviews'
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
    if (['./interviews', './interview-plan', './evaluations'].includes(specifier)) {
      return { shortCircuit: true, url: 'data:text/javascript,export {}' }
    }
    if (specifier === './hiring') {
      return { shortCircuit: true, url: 'data:text/javascript,export {}' }
    }
    if (specifier === './evaluation-record') {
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
const { addHiringActivityHandler, loadHiringActivitiesHandler } =
  await import('../apps/web/src/lib/server/hiring.effects.ts')
hooks.deregister()

const scope = { workspaceSlug: 'a', applicationId: 'app' }
function read(workspaceSlug = 'a') {
  return loadHiringActivitiesHandler({ ...scope, workspaceSlug })
}
function write(kind, values = {}) {
  return addHiringActivityHandler({
    ...scope,
    details: 'Example',
    score: 0,
    criteria: [],
    kind,
    ...values
  })
}

await assert.rejects(write('note', { workspaceSlug: 'b' }), /unavailable/)
await assert.rejects(write('note', { details: ' ' }), /details/)
await assert.rejects(write('feedback', { score: 0 }), /score/)
await assert.rejects(write('feedback', { score: 2.5 }), /score/)
await assert.rejects(write('feedback', { score: 6 }), /score/)
await assert.rejects(write('handoff'), /unavailable/)
assert.deepEqual(await read(), [])

await write('note')
await write('feedback', { score: 5 })
db.exec("UPDATE recruitment_applications SET stage='hired' WHERE id='app'")
await write('handoff', { details: '' })
await assert.rejects(write('handoff'), /already recorded/)
assert.deepEqual(await read('b'), [])
const rows = await read()
assert.deepEqual(
  rows.map((row) => row.kind),
  ['handoff', 'feedback', 'note']
)
assert.equal(rows[1].score, 5)
db.exec("DELETE FROM recruitment_applications WHERE id='app'")
assert.deepEqual(await read(), [])
db.close()
console.log('Hiring activity smoke test passed')
