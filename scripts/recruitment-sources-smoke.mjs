import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { registerHooks } from 'node:module'

const db = new DatabaseSync(':memory:')
db.exec(`CREATE TABLE recruitment_campaign_spend(
    workspace_id,source,campaign,starts_on,ends_on);
  INSERT INTO recruitment_campaign_spend VALUES
    ('a','Email','WINTER ','2026-05-31','2026-06-30'),
    ('b','email','Summer','2026-05-01','2026-05-31');
  CREATE TABLE recruitment_applications(
    workspace_id,utm_source,utm_campaign,stage,id,job_id,
    created_at DEFAULT '2026-05-10T10:00:00.000Z');
  INSERT INTO recruitment_applications(workspace_id,utm_source,utm_campaign,stage) VALUES
  ('a','email','Winter','hired'),('a','email','Winter','interview'),
  ('a','email','Winter','rejected'),('a','email','Winter','new'),
  ('a','email','Summer','hired'),('b','email','Winter','hired');`)
const insert = db.prepare(
  "INSERT INTO recruitment_applications(workspace_id,utm_source,utm_campaign,stage) VALUES ('a','',?,'new')"
)
for (let i = 0; i < 260; i++) {
  insert.run(i < 240 ? '' : String(i))
}
// One campaign written with other letter case and spaces, and rows no filter admits.
db.exec(`UPDATE recruitment_applications SET utm_source=' EMAIL ',utm_campaign='winter'
    WHERE workspace_id='a' AND utm_campaign='Winter' AND stage='new';
  INSERT INTO recruitment_applications(workspace_id,utm_source,utm_campaign,stage,created_at)
    VALUES ('a','email','Winter','hired','2026-04-30T20:59:59.999Z'),
    ('a','email','Winter','hired','2026-05-31T21:00:00.000Z');`)
const url =
  'data:text/javascript,export const binding = {};export const authorizedWorkspace = async slug => ({workspaceId:slug, db:binding})'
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
      ['./recruitment-sources', './recruitment-report', './report-filters'].includes(
        specifier
      )
    ) {
      return { shortCircuit: true, url: 'data:text/javascript,export {}' }
    }
    if (specifier === '@/lib/report-period') {
      return next('../report-period.ts', context)
    }
    if (specifier === './recruitment-cohort' || specifier === './zoned-day-boundary') {
      return next(`${specifier}.ts`, context)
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
function read(workspaceSlug, page) {
  return readRecruitmentSources({
    workspaceSlug,
    page,
    timeZone: 'Africa/Cairo',
    from: '2026-05-01',
    to: '2026-05-31',
    jobId: '',
    source: null
  })
}
const first = await read('a', 0)
const second = await read('a', 1)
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
    // The first of the stored spellings names the row.
    source: 'EMAIL',
    campaign: 'Winter',
    applications: 4,
    interviewing: 1,
    hired: 1,
    rejected: 1,
    spend: 1
  }
)
// Another company's spend never marks this company's campaign.
assert.equal(
  [...first.rows, ...second.rows].find((row) => row.campaign === 'Summer')?.spend,
  0
)
const readRecruitmentSourcesResult52 = await read('b', 0)
assert.equal(readRecruitmentSourcesResult52.rows[0].applications, 1)
const readRecruitmentSourcesResult53 = await read('c', 0)
assert.equal(readRecruitmentSourcesResult53.rows.length, 0)
db.close()
