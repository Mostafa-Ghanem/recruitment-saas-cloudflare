// Run: node scripts/recruitment-lifecycle-smoke.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { DatabaseSync } from 'node:sqlite'

const db = new DatabaseSync(':memory:')
db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE workspaces(id TEXT PRIMARY KEY, name TEXT DEFAULT 'Demo', slug TEXT, suspensionStatus TEXT DEFAULT 'active');
  CREATE TABLE workspace_members(id TEXT PRIMARY KEY, workspaceId TEXT, userId TEXT, role TEXT);
  CREATE TABLE user(id TEXT PRIMARY KEY, name TEXT);
  INSERT INTO workspaces(id,slug) VALUES ('a','a'), ('b','b');
`)
for (const folder of [
  '20261102173000_recruitment_mvp',
  '20261102202000_recruitment_application_uniqueness',
  '20261102213000_recruitment_public_intake',
  '20261212180000_recruitment_hiring_activities',
  '20261222400000_recruitment_interview_attendance',
  '20261212182500_recruitment_offer_links',
  '20261212190000_recruitment_employees',
  '20261222110000_recruitment_stage_actions',
  '20261222200000_recruitment_follow_ups',
  '20261222500000_recruitment_interviews',
  '20261222510000_recruitment_offers'
]) {
  const url = new URL(
    `../packages/db/migrations/${folder}/migration.sql`,
    import.meta.url
  )
  db.exec(readFileSync(url, 'utf8'))
}

// Only the Worker bindings, identity and capability runtime are synthetic.
const runtime = `data:text/javascript,${encodeURIComponent(`
  export const env = {}
  export const requireRequestSession = () => ({user:{id:'owner'}})
  export const runWorkspaceCapabilities = workspaceId => ({workspaceId,role:'owner'})
  export const WorkspaceContext = {}, requireWorkspaceAccess = {}, requireWorkspacePermission = {}
`)}`
const mocks = new Set([
  'cloudflare:workers',
  './auth',
  './authorize',
  '../capabilities',
  '@b2b-saas-starter/capabilities/workspace-context'
])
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
      [
        './interviews',
        './interview-plan',
        './evaluations',
        './offers',
        './offer-terms',
        './onboarding'
      ].includes(specifier)
    ) {
      return { shortCircuit: true, url: 'data:text/javascript,export {}' }
    }
    if (specifier === './public-careers-cache') {
      // No Cache API in this smoke; the purge is covered by public-careers-cache.live.test.ts.
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export const purgePublicCareers = async () => {}'
      }
    }
    if (mocks.has(specifier)) {
      return { shortCircuit: true, url: runtime }
    }
    if (
      [
        './recruitment-today-window',
        './zoned-day-boundary',
        './interview-booking',
        './evaluation-record',
        '../recruitment-phone',
        './offer-record'
      ].includes(specifier)
    ) {
      return next(`${specifier}.ts`, context)
    }
    if (specifier === './recruitment-today') {
      return { shortCircuit: true, url: 'data:text/javascript,export {}' }
    }
    if (specifier === './recruitment.effects') {
      return next('./recruitment.effects.ts', context)
    }
    if (
      ['./hiring', './recruitment', './pending-hires', './offer-links'].includes(
        specifier
      )
    ) {
      return { shortCircuit: true, url: 'data:text/javascript,export {}' }
    }
    return next(specifier, context)
  }
})
const { env } = await import(runtime)
env.DB = {
  prepare(sql) {
    const stmt = db.prepare(sql)
    return {
      bind: (...args) => ({
        first: () => stmt.get(...args) ?? null,
        all: () => ({ results: stmt.all(...args) }),
        run: () => ({ meta: stmt.run(...args) })
      })
    }
  },
  batch(statements) {
    db.exec('BEGIN')
    try {
      const results = statements.map((s) => s.run())
      db.exec('COMMIT')
      return results
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
}
const jobs = await import('../apps/web/src/lib/server/recruitment.effects.ts')
const { addHiringActivityHandler: add, loadHiringActivitiesHandler: read } =
  await import('../apps/web/src/lib/server/hiring.effects.ts')
const { issueOffer, respondOffer } =
  await import('../apps/web/src/lib/server/offer-links.effects.ts')
const { decideOfferHandler, loadOffersHandler, setConditionHandler } =
  await import('../apps/web/src/lib/server/offers.effects.ts')
const { convertHire, loadHires } =
  await import('../apps/web/src/lib/server/pending-hires.effects.ts')
hooks.deregister()

const workspaceSlug = 'a'
const { id: jobId } = await jobs.createRecruitmentJobHandler({
  workspaceSlug,
  title: 'Engineer',
  location: 'Cairo',
  department: 'Sales',
  description: 'Synthetic role for a recruitment lifecycle test. '.repeat(2),
  employmentType: 'full_time'
})
await jobs.updateRecruitmentJobStatusHandler({
  workspaceSlug,
  jobId,
  status: 'published'
})
const candidate = {
  workspaceSlug,
  jobId,
  fullName: 'Example Person',
  email: 'test@example.invalid',
  phone: ''
}
assert.deepEqual(await jobs.addRecruitmentCandidateHandler(candidate), {
  alreadyExists: false
})
assert.deepEqual(await jobs.addRecruitmentCandidateHandler(candidate), {
  alreadyExists: true
})
const applications = db.prepare('SELECT id FROM recruitment_applications').all()
assert.equal(applications.length, 1)
const scope = { workspaceSlug, applicationId: applications[0].id }
let current = 'new'
async function move(stage, action) {
  const result = await jobs.moveRecruitmentApplicationHandler({
    ...scope,
    stage,
    expectedStage: current,
    action
  })
  assert.deepEqual(result, { ok: true })
  current = stage
}
const stages = ['screening', 'shortlisted', 'interview', 'offer', 'hired']
await move('screening')
await move('shortlisted')
await move('interview', { kind: 'postpone', dueOn: '2099-01-01', lang: 'en' })
const offerTerms = {
  currency: 'SAR',
  basic: 1_000_050,
  housing: 250_000,
  transport: 0,
  other: 0,
  startOn: '2027-02-01',
  terms: 'Demo terms',
  conditions: ['Medical check']
}
await move('offer', { kind: 'offer', offer: offerTerms })
const written = await loadOffersHandler(scope)
const [draft] = written.offers
assert.equal(draft.basic, 1_000_050)
const offer = { ...scope, offerId: draft.id }
// Nobody outside the company, and no link, before an administrator approves.
assert.equal(await issueOffer(offer), null)
assert.deepEqual(
  await decideOfferHandler({ ...offer, decision: 'approved', note: '' }),
  {
    ok: true
  }
)
const { token } = await issueOffer(offer)
const decision = { workspaceSlug, token, decision: 'accepted' }
assert.equal(await respondOffer({ ...decision, workspaceSlug: 'b' }), false)
assert.equal(await respondOffer(decision), true)
assert.equal(await respondOffer(decision), false)
assert.equal(await issueOffer(offer), null)
const activities = await read(scope)
assert.equal(activities.filter((x) => x.offerStatus === 'accepted').length, 1)
function approve(slug = workspaceSlug) {
  return convertHire({
    ...scope,
    workspaceSlug: slug,
    startDate: '2027-01-03',
    lang: 'en'
  })
}
function handoff() {
  return add({ ...scope, kind: 'handoff', score: 0, criteria: [], details: '' })
}
await assert.rejects(handoff(), /unavailable/)
await move('hired')
await assert.rejects(approve(), /unavailable/)
await handoff()
await assert.rejects(handoff(), /already recorded/)
await assert.rejects(approve('b'), /unavailable/)
async function employees(slug) {
  const result = await loadHires({ workspaceSlug: slug, employees: true, page: 0 })
  return result.rows
}
assert.deepEqual(await employees('a'), [])
// An open condition holds the approval back until it is met.
await assert.rejects(approve(), /conditions still open/)
assert.deepEqual(
  await setConditionHandler({
    workspaceSlug,
    conditionId: draft.conditions[0].id,
    expected: 'open',
    state: 'met'
  }),
  { ok: true }
)
await approve()
await assert.rejects(approve(), /already approved/)
const rows = await employees('a')
assert.equal(rows.length, 1)
assert.equal(rows[0].name, candidate.fullName)
assert.equal(rows[0].tasks.length, 3)
assert.deepEqual(await employees('b'), [])
assert.deepEqual(
  db
    .prepare('SELECT to_stage FROM recruitment_stage_history ORDER BY rowid')
    .all()
    .map((x) => x.to_stage),
  ['new', ...stages]
)
assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
db.close()
console.log('PASS job publication through unique employee approval')
