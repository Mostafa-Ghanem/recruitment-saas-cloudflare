import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { backup, DatabaseSync } from 'node:sqlite'
const db = new DatabaseSync(':memory:')
db.exec(
  "CREATE TABLE workspaces(id TEXT PRIMARY KEY); INSERT INTO workspaces VALUES('a'),('b'); CREATE TABLE workspace_members(id TEXT PRIMARY KEY,workspaceId TEXT,userId TEXT,role TEXT);INSERT INTO workspace_members VALUES('m','a','u','member');"
)
for (const name of [
  '20261102173000_recruitment_mvp',
  '20261212180000_recruitment_hiring_activities',
  '20261212200000_recruitment_access',
  '20261222500000_recruitment_interviews'
]) {
  db.exec(
    readFileSync(
      new URL(`../packages/db/migrations/${name}/migration.sql`, import.meta.url),
      'utf8'
    )
  )
}
for (const [id, w] of [
  ['1', 'a'],
  ['2', 'a'],
  ['3', 'b']
]) {
  db.prepare(
    "INSERT INTO recruitment_jobs(id,workspace_id,title,created_at,updated_at) VALUES(?,?,'Sales','now','now')"
  ).run(id, w)
  db.prepare(
    "INSERT INTO recruitment_candidates(id,workspace_id,full_name,created_at) VALUES(?,?,'Test','now')"
  ).run(id, w)
  db.prepare(
    "INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,stage,created_at,updated_at) VALUES(?,?,?,?,'interview','now','now')"
  ).run(id, w, id, id)
}
const src = readFileSync(
  new URL('../apps/web/src/lib/server/recruitment-team.effects.ts', import.meta.url),
  'utf8'
)
const [, sameCriteriaSql] = readFileSync(
  new URL('../apps/web/src/lib/server/evaluation-record.ts', import.meta.url),
  'utf8'
).match(/sameCriteriaSql = `([^`]+)`/)
// A stale assignment, a different job or a different tenant must never allow feedback.
// Restoring a snapshot must preserve the same visibility and feedback attribution.
const feedbackSql = src
  .split('export async function evaluate(')[1]
  .split('.prepare(`')[1]
  .split('`')[0]
  .replace(/\$\{sameCriteriaSql\}/, sameCriteriaSql)
const feedback = db.prepare(feedbackSql)
function submit(user, workspace, application, criteria = []) {
  return feedback.run(
    crypto.randomUUID(),
    'Synthetic',
    4,
    criteria.length ? JSON.stringify(criteria) : null,
    'now',
    user,
    workspace,
    application,
    JSON.stringify(criteria.map(({ label }) => label))
  ).changes
}
// The handler appends optional Today filters, then this order and page.
const review = db.prepare(
  `${src.split('const reviewSql = `')[1].split('`')[0]} ORDER BY a.created_at DESC,a.id DESC LIMIT 21 OFFSET ?`
)
function read() {
  return review.all('u', 'a', 0)
}
assert.equal(read().length, 0)
db.exec("INSERT INTO recruitment_access VALUES ('m','a','interviewer','1')")
assert.deepEqual(
  read().map((r) => r.id),
  ['1']
)
assert.equal(review.all('u', 'b', 0).length, 0)
db.exec("INSERT INTO workspace_members VALUES('n','b','v','member')")
db.exec("INSERT INTO recruitment_access VALUES ('n','b','manager','3')")
assert.equal(submit('u', 'a', '2'), 0)
assert.equal(submit('u', 'a', '3'), 0)
assert.equal(submit('u', 'b', '3'), 0)
assert.equal(submit('v', 'a', '1'), 0)
assert.equal(submit('u', 'a', '1'), 1)
// An evaluation must score exactly the job's current criteria.
db.exec("INSERT INTO recruitment_job_criteria VALUES('a','1','[\"Skills\"]',1,'now')")
assert.equal(submit('u', 'a', '1'), 0)
assert.equal(submit('u', 'a', '1', [{ label: 'Old', score: 4 }]), 0)
assert.equal(submit('u', 'a', '1', [{ label: 'Skills', score: 4 }]), 1)
db.exec('DELETE FROM recruitment_job_criteria')
assert.equal(submit('v', 'b', '3'), 1)
assert.equal(read()[0].submitted, 2)
assert.deepEqual(Object.keys(read()[0]).toSorted(), [
  'id',
  'labels',
  'name',
  'permission',
  'stage',
  'submitted',
  'title'
])

const directory = mkdtempSync(join(tmpdir(), 'hireflow-access-'))
try {
  const path = join(directory, 'snapshot.sqlite')
  await backup(db, path)
  const restored = new DatabaseSync(path, { readOnly: true })
  try {
    assert.equal(restored.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
    assert.deepEqual(restored.prepare('PRAGMA foreign_key_check').all(), [])
    const snapshot = restored.prepare(review.sourceSQL)
    assert.deepEqual(snapshot.all('u', 'a', 0), read())
    assert.deepEqual(snapshot.all('v', 'b', 0), review.all('v', 'b', 0))
    assert.deepEqual(snapshot.all('v', 'a', 0), [])
    assert.deepEqual(snapshot.all('u', 'b', 0), [])
  } finally {
    restored.close()
  }
} finally {
  rmSync(directory, { recursive: true, force: true })
}
assert.throws(() => db.exec("UPDATE recruitment_access SET job_id='3'"))
db.exec("UPDATE recruitment_applications SET stage='hired' WHERE id='1'")
assert.equal(read().length, 0)
assert.equal(submit('u', 'a', '1'), 0)
db.exec("UPDATE recruitment_access SET permission='manager' WHERE member_id='m'")
assert.equal(read().length, 1)
assert.equal(submit('u', 'a', '1'), 1)
db.exec("DELETE FROM workspace_members WHERE id='m'")
assert.equal(submit('u', 'a', '1'), 0)
assert.equal(review.all('v', 'b', 0)[0].submitted, 1)
assert.equal(read().length, 0)
console.log('Recruitment access checks passed')
