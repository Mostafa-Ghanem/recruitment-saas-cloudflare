import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { registerHooks } from 'node:module'

const db = new DatabaseSync(':memory:')
db.exec(`CREATE TABLE recruitment_applications(workspace_id,utm_source,utm_campaign,stage);
  INSERT INTO recruitment_applications VALUES
  ('a','email','Winter','hired'),('a','email','Winter','interview'),
  ('a','email','Winter','rejected'),('a','email','Winter','new'),
  ('a','email','Summer','hired'),('b','email','Winter','hired');`)
const insert = db.prepare(
  "INSERT INTO recruitment_applications VALUES ('a','',?,'new')"
)
for (let i = 0; i < 260; i++) {
  insert.run(i < 240 ? '' : String(i))
}
const url =
  'data:text/javascript,export const binding = {};export const authorizedWorkspace = async slug => ({workspaceId:slug, db:binding})'
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === './recruitment-sources') {
      return { shortCircuit: true, url: 'data:text/javascript,export {}' }
    }
    return specifier === './recruitment.effects'
      ? { shortCircuit: true, url }
      : next(specifier, context)
  }
})
const { binding } = await import(url)
binding.prepare = (sql) => ({
  bind: (...args) => ({ all: () => ({ results: db.prepare(sql).all(...args) }) })
})
const { readRecruitmentSources } =
  await import('../apps/web/src/lib/server/recruitment-sources.effects.ts')
hooks.deregister()
const first = await readRecruitmentSources('a', 0)
const second = await readRecruitmentSources('a', 1)
assert.equal(first.rows.length, 20)
assert.equal(first.more, true)
assert.equal(second.more, false)
assert.equal(second.rows.length, 3)
assert.equal(
  [...first.rows, ...second.rows].reduce((sum, row) => sum + row.applications, 0),
  265
)
assert.deepEqual(
  { ...first.rows[1] },
  {
    source: 'email',
    campaign: 'Winter',
    applications: 4,
    interviewing: 1,
    hired: 1,
    rejected: 1
  }
)
const readRecruitmentSourcesResult52 = await readRecruitmentSources('b', 0)
assert.equal(readRecruitmentSourcesResult52.rows[0].applications, 1)
const readRecruitmentSourcesResult53 = await readRecruitmentSources('c', 0)
assert.equal(readRecruitmentSourcesResult53.rows.length, 0)
db.close()
