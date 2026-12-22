// Run: node scripts/recruitment-hiring-smoke.mjs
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
  '20261222160000_recruitment_defender'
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
  'data:text/javascript,export const context = {};export const env = {};' +
  'export const levels = [];' +
  'export const authorizedWorkspace = (workspaceId, level) => (levels.push(level), {...context,workspaceId})'
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'cloudflare:workers') {
      return { shortCircuit: true, url: auth }
    }
    if (specifier === './recruitment-cv') {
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
        first: () => statement.get(...values),
        run: () => ({ meta: statement.run(...values) }),
        all: () => ({ results: statement.all(...values) })
      })
    }
  }
}

const { env, levels } = await import(auth)
const { handleCv } =
  await import('../apps/web/src/lib/server/recruitment-cv.effects.ts')
hooks.deregister()
const objects = new Map()
function call(action, workspaceSlug = 'a', cv = '') {
  return handleCv({ action, workspaceSlug, applicationId: 'app', cv })
}
const pdf = btoa('%PDF-1.4\nsynthetic document\n%%EOF')
await assert.rejects(call('upload', 'a', pdf))
env.RECRUITMENT_CV_BUCKET = {
  put: (key, value) => objects.set(key, value),
  get: (key) => ({ size: objects.get(key).length, body: objects.get(key), arrayBuffer: () => objects.get(key).buffer }),
  delete: (key) => objects.delete(key)
}
env.RECRUITMENT_CV_SCAN_URL = 'https://scanner.invalid/'
env.RECRUITMENT_CV_SCAN_TOKEN = 'synthetic'
globalThis.fetch = () => Response.json({ clean: false })
await assert.rejects(call('upload', 'a', pdf))
assert.equal(objects.size, 0)
globalThis.fetch = () => Response.json({ clean: true })
await assert.rejects(call('upload', 'a', btoa('text')))
await assert.rejects(call('upload', 'b', pdf))
await call('upload', 'a', pdf)
await assert.rejects(call('upload', 'a', pdf))
assert.equal(objects.size, 1)
await assert.rejects(call('download', 'b'))
const callResult90 = await call('download')
assert.equal(callResult90.cv, pdf)
await call('delete')
assert.equal(objects.size, 0)
const callResult93 = await call('status')
assert.equal(callResult93.bytes, 0)
// Every CV action asks for recruiting access, which interviewers and
// hiring managers lack (the board smoke proves that refusal).
assert.ok(levels.length >= 10)
assert.deepEqual(new Set(levels), new Set(['recruit']))
const { default: scanner } = await import('../tools/defender/worker.mjs')
const agent = {
  DB: context.db,
  CVS: env.RECRUITMENT_CV_BUCKET,
  WORKSPACE_ID: 'a',
  AGENT_TOKEN: 'x'.repeat(48)
}
function post(path, headers = {}, config = agent) {
  return scanner.fetch(new Request('https://test.invalid/' + path, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + agent.AGENT_TOKEN, ...headers }
  }), config)
}
function verdict(response, value) {
  return {
    'X-Lease': response.headers.get('X-Lease'),
    'X-Digest': response.headers.get('X-Digest'),
    'X-Verdict': value
  }
}
env.RECRUITMENT_CV_SCAN_URL = 'defender://local/a'
globalThis.fetch = () => assert.fail('local mode must never call external scanner')
assert.equal((await call('upload', 'a', pdf)).scan, 'pending')
await assert.rejects(call('download'))
assert.equal((await post('claim', { Authorization: 'wrong' })).status, 403)
assert.equal((await post('claim', {}, { ...agent, WORKSPACE_ID: 'b' })).status, 204)
const first = await post('claim')
assert.equal(first.status, 200)
assert.equal(btoa(await first.text()), pdf)
assert.equal((await post('claim')).status, 204)
const clean = verdict(first, 'clean')
assert.equal((await post('result', { ...clean, 'X-Digest': '0'.repeat(64) })).status, 409)
db.exec('UPDATE recruitment_cvs SET scan_after=0')
assert.equal((await post('result', clean)).status, 409)
const second = await post('claim')
assert.equal((await post('result', clean)).status, 409)
assert.equal((await post('result', verdict(second, 'blocked'))).status, 204)
await assert.rejects(call('download'))
await call('delete')
await call('upload', 'a', pdf)
const third = await post('claim')
await call('delete')
await call('upload', 'a', pdf)
assert.equal((await post('result', verdict(third, 'clean'))).status, 409)
const fourth = await post('claim')
const accepted = verdict(fourth, 'clean')
assert.equal((await post('result', accepted)).status, 204)
assert.equal((await post('result', accepted)).status, 409)
assert.equal((await call('download')).cv, pdf)
objects.values().next().value[6] ^= 1
await assert.rejects(call('download'))
await call('delete')
db.close()
console.log('CV smoke passed')
