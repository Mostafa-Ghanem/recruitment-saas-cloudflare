/* oxlint-disable unicorn/no-await-expression-member, func-style -- A linear script of assertions. */
// Run: node scripts/recruitment-cv-smoke.mjs
// Storage failures the browser spec (e2e/recruitment-cv.spec.ts) cannot inject.
// Ways it could fail: a failed put or insert leaves a record or a file behind;
// a failed delete is reported as done; a record removed while its file is
// written leaves an orphan; a swapped file is served on an old verdict; a late
// clean verdict releases a file.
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
  '20261212182000_recruitment_cvs',
  '20261222090000_recruitment_cv_quarantine'
]) {
  const url = new URL(
    `../packages/db/migrations/${folder}/migration.sql`,
    import.meta.url
  )
  db.exec(readFileSync(url, 'utf8'))
}
db.exec(`
  CREATE TABLE audit_events(id TEXT,workspace_id TEXT,actor_user_id TEXT,actor_type TEXT,event_type TEXT,target_type TEXT,target_id TEXT,metadata TEXT,created_at TEXT);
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
  'data:text/javascript,export const context = {};export const env = {};' +
  'export const levels = [];' +
  'export const authorizedWorkspace = (workspaceId, level) => (levels.push(level), {...context,workspaceId})'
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
    if (specifier === 'cloudflare:workers') {
      return { shortCircuit: true, url: auth }
    }
    if (specifier === './recruitment-cv') {
      return { shortCircuit: true, url: 'data:text/javascript,export {}' }
    }
    if (
      [
        './recruitment-today-window',
        './zoned-day-boundary',
        './audit-statement',
        './cv-scan-config'
      ].includes(specifier)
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
  batch: (statements) => statements.map((statement) => statement.run()),
  prepare(sql) {
    const statement = db.prepare(sql)
    return {
      bind: (...values) => ({
        first: () => statement.get(...values),
        run: () => ({ meta: statement.run(...values) }),
        all: () => ({ results: statement.all(...values) })
      })
    }
  }
}

const { env, levels } = await import(auth)
const { handleCv, receiveVerdict } =
  await import('../apps/web/src/lib/server/recruitment-cv.effects.ts')
hooks.deregister()
const objects = new Map()
const fail = {}
function call(action, workspaceSlug = 'a', cv = '') {
  return handleCv({ action, workspaceSlug, applicationId: 'app', cv })
}
function records() {
  return db.prepare('SELECT COUNT(*) AS n FROM recruitment_cvs').get().n
}
const pdf = btoa('%PDF-1.4\nsynthetic document\n%%EOF')
await assert.rejects(call('upload', 'a', pdf))
env.RECRUITMENT_CV_BUCKET = {
  put: (key, value) => {
    assert.ok(!fail.put, 'put failed')
    objects.set(key, value)
    fail.afterPut?.()
  },
  get: (key) =>
    objects.has(key)
      ? { arrayBuffer: () => new Uint8Array(objects.get(key)).buffer }
      : null,
  delete: (key) => {
    assert.ok(!fail.delete, 'delete failed')
    objects.delete(key)
  }
}
env.RECRUITMENT_CV_SCAN_URL = 'https://scanner.invalid/'
env.RECRUITMENT_CV_SCAN_TOKEN = 'synthetic'
env.DB = context.db
let reply = () => new Response(null, { status: 202 })
let sent
globalThis.fetch = (_url, init) => {
  sent = init.headers
  return reply()
}
await assert.rejects(call('upload', 'a', btoa('text')))
await assert.rejects(call('upload', 'b', pdf))

fail.put = true
await assert.rejects(call('upload', 'a', pdf))
assert.deepEqual([records(), objects.size], [0, 0])
fail.put = false
fail.afterPut = () => db.exec('DELETE FROM recruitment_cvs')
await assert.rejects(call('upload', 'a', pdf))
assert.deepEqual([records(), objects.size], [0, 0])
fail.afterPut = undefined

// A verdict after the deadline releases nothing.
assert.equal((await call('upload', 'a', pdf)).status, 'pending')
db.exec("UPDATE recruitment_cvs SET submitted_at='2000-01-01T00:00:00.000Z'")
const late = await receiveVerdict(
  new Request('https://app.invalid/', {
    method: 'POST',
    headers: { Authorization: 'Bearer synthetic' },
    body: JSON.stringify({
      scanId: sent['X-Scan-Id'],
      sha256: sent['X-Content-SHA256'],
      verdict: 'clean'
    })
  })
)
assert.equal(late.status, 204)
assert.equal((await call('status')).status, 'pending')
await assert.rejects(call('download'))

reply = () => Response.json({ verdict: 'clean' })
assert.equal((await call('rescan')).status, 'clean')
await assert.rejects(call('upload', 'a', pdf))
await assert.rejects(call('download', 'b'))
assert.equal((await call('download')).cv, pdf)
const [key] = objects.keys()
const original = objects.get(key)
objects.set(key, new TextEncoder().encode('%PDF-1.4\nswapped\n%%EOF'))
await assert.rejects(call('download'))
objects.set(key, original)

fail.delete = true
await assert.rejects(call('delete'))
assert.deepEqual([records(), objects.size], [1, 1])
fail.delete = false
await call('delete')
assert.deepEqual([records(), objects.size], [0, 0])

// A record whose upload never arrived is removed once the grace time passes.
reply = () => new Response(null, { status: 202 })
await call('upload', 'a', pdf)
objects.clear()
db.exec("UPDATE recruitment_cvs SET submitted_at='2000-01-01T00:00:00.000Z'")
assert.equal((await call('rescan')).status, 'none')

// Every CV action asks for recruiting access, which interviewers and
// hiring managers lack (the board smoke proves that refusal).
assert.deepEqual(new Set(levels), new Set(['recruit']))
db.close()
console.log('CV smoke passed')
