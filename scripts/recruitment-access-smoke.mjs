import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
const db = new DatabaseSync(':memory:')
db.exec(
  "CREATE TABLE workspaces(id TEXT PRIMARY KEY); INSERT INTO workspaces VALUES('a'),('b'); CREATE TABLE workspace_members(id TEXT PRIMARY KEY,workspaceId TEXT,userId TEXT,role TEXT);INSERT INTO workspace_members VALUES('m','a','u','member');"
)
for (const name of [
  '20261102173000_recruitment_mvp',
  '20261212180000_recruitment_hiring_activities',
  '20261212200000_recruitment_access'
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
const review = db.prepare(src.split('const reviewSql = `')[1].split('`')[0])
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
assert.throws(() => db.exec("UPDATE recruitment_access SET job_id='3'"))
db.exec("UPDATE recruitment_applications SET stage='hired' WHERE id='1'")
assert.equal(read().length, 0)
db.exec("UPDATE recruitment_access SET permission='manager'")
assert.equal(read().length, 1)
db.exec('DELETE FROM workspace_members')
assert.equal(read().length, 0)
console.log('Recruitment access checks passed')
