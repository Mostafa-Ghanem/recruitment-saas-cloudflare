// Run: node scripts/recruitment-search-smoke.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

const db = new DatabaseSync(':memory:')
db.exec(`
  CREATE TABLE workspaces(id TEXT PRIMARY KEY);
  CREATE TABLE workspace_members(id TEXT PRIMARY KEY, workspaceId TEXT, userId TEXT);
  CREATE TABLE user(id TEXT PRIMARY KEY, name TEXT);
  INSERT INTO workspaces VALUES ('a'), ('b');
`)
for (const folder of [
  '20261102173000_recruitment_mvp',
  '20261222200000_recruitment_follow_ups'
]) {
  const migration = new URL(
    `../packages/db/migrations/${folder}/migration.sql`,
    import.meta.url
  )
  db.exec(readFileSync(migration, 'utf8'))
}
db.exec(`
  WITH RECURSIVE ids(i) AS (VALUES(0) UNION ALL SELECT i+1 FROM ids WHERE i<301)
  INSERT INTO recruitment_jobs(id,workspace_id,title,status,created_at,updated_at)
  SELECT printf('%03d',i), CASE WHEN i=301 THEN 'b' ELSE 'a' END,
    CASE WHEN i IN (0,301) THEN 'Engineer' ELSE 'Other' END,
    CASE WHEN i=0 THEN 'published' ELSE 'draft' END,'2024','2024' FROM ids;
  INSERT INTO recruitment_candidates(id,workspace_id,full_name,created_at)
    SELECT id,workspace_id,CASE WHEN title='Engineer' THEN 'أحمد' ELSE 'Test' END,'2024'
    FROM recruitment_jobs;
  INSERT INTO recruitment_applications(id,workspace_id,job_id,candidate_id,created_at,updated_at)
    SELECT id,workspace_id,id,id,'2024','2024' FROM recruitment_jobs;
`)
const handler = readFileSync(
  new URL('../apps/web/src/lib/server/recruitment.effects.ts', import.meta.url),
  'utf8'
)
const sql = [...handler.matchAll(/\.prepare\(\s*`(SELECT [ja]\.id,[^`]+)`/g)].map(
  (match) => [match[0], match[1].replace(/\$\{filterSql\}/, '')]
)
const jobs = db.prepare(sql[0][1])
const apps = db.prepare(sql[1][1])
function readJobs(offset, term = '', status = 'all') {
  return jobs.all('a', status, status, term, 41, offset)
}
function readApps(offset, term = '', stage = 'all') {
  return apps.all('a', stage, 0, stage, stage, '2025', term, 41, offset)
}
for (const read of [readJobs, readApps]) {
  const ids = []
  for (let i = 0; i < 8; i++) {
    const rows = read(i * 40)
    assert.equal(rows.length, i === 7 ? 21 : 41)
    ids.push(...rows.slice(0, 40).map((row) => row.id))
  }
  assert.equal(new Set(ids).size, 301)
  assert.equal(ids[0], '300')
  assert.equal(ids.at(-1), '000')
  assert.equal(read(0, 'ENGINEER').length, 1)
  assert.equal(read(0, '%').length, 0)
}
assert.equal(readJobs(0, 'engineer', 'draft').length, 0)
assert.equal(readApps(0, 'أحمد', 'stale')[0].id, '000')
assert.equal(readApps(0, 'أحمد', 'interview').length, 0)
db.exec("UPDATE recruitment_jobs SET status='published' WHERE workspace_id='a'")
assert.equal(readJobs(0, 'Engineer')[0].public_page, 6)
db.close()
console.log('PASS recruitment search, filters and pagination')
