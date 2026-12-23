// Run: node scripts/recruitment-offers-smoke.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { DatabaseSync } from 'node:sqlite'

const db = new DatabaseSync(':memory:')
db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE workspaces(id TEXT PRIMARY KEY, name TEXT DEFAULT 'Demo', slug TEXT, suspensionStatus TEXT DEFAULT 'active');
  INSERT INTO workspaces(id) VALUES ('a'), ('b');
  CREATE TABLE user(id TEXT PRIMARY KEY, name TEXT);
  CREATE TABLE workspace_members(id TEXT PRIMARY KEY, workspaceId TEXT, userId TEXT, role TEXT);
  INSERT INTO user VALUES ('admin','Aya');
`)
for (const folder of [
  '20261102173000_recruitment_mvp',
  '20261102202000_recruitment_application_uniqueness',
  '20261102213000_recruitment_public_intake',
  '20261212180000_recruitment_hiring_activities',
  '20261212182500_recruitment_offer_links',
  '20261212190000_recruitment_employees',
  '20261222510000_recruitment_offers'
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
  'data:text/javascript,export const context = {}; export const env=context;' +
  'export const clean = (value) => value.trim();' +
  "export const authorizedWorkspace = (workspaceId, action = 'admin') => {" +
  "if (action === 'admin' && context.permission !== 'admin') throw new Error('Administrators only');" +
  'return {...context,workspaceId} }'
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
    if (specifier === './offer-links') {
      return { shortCircuit: true, url: 'data:text/javascript,export {}' }
    }
    if (['./offers', './offer-terms', './onboarding'].includes(specifier)) {
      return { shortCircuit: true, url: 'data:text/javascript,export {}' }
    }
    if (
      ['./recruitment-today-window', './zoned-day-boundary', './offer-record'].includes(
        specifier
      )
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
  batch(statements) {
    db.exec('BEGIN')
    const results = statements.map((bound) => bound.run())
    db.exec('COMMIT')
    return results
  },
  prepare(sql) {
    const statement = db.prepare(sql)
    return {
      bind: (...values) => ({
        first: () => statement.get(...values) ?? null,
        run: () => ({ meta: statement.run(...values) }),
        all: () => ({ results: statement.all(...values) })
      })
    }
  }
}

context.DB = context.db
context.permission = 'admin'
const { issueOffer, lookupOffer, respondOffer } =
  await import('../apps/web/src/lib/server/offer-links.effects.ts')
const {
  answerOfferHandler,
  decideOfferHandler,
  loadOffersHandler,
  loadPendingOffersHandler,
  saveOfferHandler,
  setConditionHandler
} = await import('../apps/web/src/lib/server/offers.effects.ts')
hooks.deregister()
db.exec('UPDATE workspaces SET slug=id')

const scope = { workspaceSlug: 'a', applicationId: 'app' }
const stale = { ok: false, reason: 'stale' }
const terms = {
  currency: 'EGP',
  basic: 1_234_567,
  housing: 300_005,
  transport: 0,
  other: 1,
  startOn: '2027-03-01',
  terms: 'Terms',
  conditions: ['Medical check', ' Medical check ', '', 'Original certificates']
}
async function versions() {
  const loaded = await loadOffersHandler(scope)
  return loaded.offers
}
async function newest() {
  const [offer] = await versions()
  return offer
}
function save(expected, change = {}, slug = 'a') {
  return saveOfferHandler({
    ...scope,
    workspaceSlug: slug,
    expected,
    offer: { ...terms, ...change },
    changeNote: 'Internal reason'
  })
}
function decide(offerId, decision = 'approved', slug = 'a') {
  return decideOfferHandler({
    workspaceSlug: slug,
    offerId,
    decision,
    note: 'Internal'
  })
}

// Nothing is written before the offer stage, for another company or inexactly.
assert.deepEqual(await save(null), stale)
db.exec("UPDATE recruitment_applications SET stage='offer'")
assert.deepEqual(await save(null, {}, 'b'), stale)
await assert.rejects(save(null, { basic: 10.5 }), /exact amounts/)
await assert.rejects(save(null, { other: -1 }), /exact amounts/)
assert.deepEqual(await save(null), { ok: true })
const first = await newest()
assert.deepEqual(
  [first.basic, first.housing, first.other, first.version, first.state],
  [1_234_567, 300_005, 1, 1, 'pending']
)
assert.deepEqual(
  first.conditions.map((condition) => condition.label),
  ['Medical check', 'Original certificates']
)
assert.match(
  db.prepare('SELECT details FROM recruitment_hiring_activities').get().details,
  /15345\.73 EGP/
)

// Only an administrator of the same company approves, once, before any link.
const link = { workspaceSlug: 'a', offerId: first.id }
assert.equal(await issueOffer(link), null)
context.permission = 'recruiter'
await assert.rejects(decide(first.id), /Administrators only/)
await assert.rejects(loadPendingOffersHandler({ workspaceSlug: 'a' }), /Administrators/)
context.permission = 'admin'
const waiting = await loadPendingOffersHandler({ workspaceSlug: 'a' })
assert.equal(waiting.length, 1)
assert.deepEqual(await loadPendingOffersHandler({ workspaceSlug: 'b' }), [])
assert.deepEqual(await decide(first.id, 'approved', 'b'), stale)
assert.deepEqual(await decide(first.id), { ok: true })
assert.deepEqual(await decide(first.id, 'returned'), stale)

assert.equal(await issueOffer({ ...link, workspaceSlug: 'b' }), null)
const replaced = await issueOffer(link)
const issued = await issueOffer(link)
const request = { token: issued.token, workspaceSlug: 'a' }
assert.equal(await lookupOffer({ ...request, token: replaced.token }), null)
assert.equal(await lookupOffer({ ...request, workspaceSlug: 'b' }), null)
const preview = await lookupOffer(request)
assert.equal(preview.basic, 1_234_567)
assert.deepEqual(preview.conditions, ['Medical check', 'Original certificates'])
assert.ok(!JSON.stringify(preview).includes('Internal'))
assert.equal(
  db
    .prepare('SELECT token_hash FROM recruitment_offer_links')
    .get()
    .token_hash.includes(issued.token),
  false
)
db.exec("UPDATE workspaces SET suspensionStatus='suspended'")
assert.equal(await respondOffer({ ...request, decision: 'declined' }), false)
db.exec(
  "UPDATE workspaces SET suspensionStatus='active'; UPDATE recruitment_offer_links SET expires_at='2000'"
)
assert.equal(await lookupOffer(request), null)
const revoked = await issueOffer(link)
db.exec(
  "UPDATE recruitment_applications SET stage='interview'; UPDATE recruitment_applications SET stage='offer'"
)
assert.equal(await lookupOffer({ workspaceSlug: 'a', token: revoked.token }), null)

// A negotiated version ends the earlier link and needs its own approval.
const old = await issueOffer(link)
const oldRequest = { workspaceSlug: 'a', token: old.token }
assert.ok(await lookupOffer(oldRequest))
assert.deepEqual(await save({ version: 1, state: 'pending' }), stale)
assert.deepEqual(await save({ version: 1, state: 'approved' }, { basic: 2_000_000 }), {
  ok: true
})
assert.deepEqual(await save({ version: 1, state: 'approved' }), stale)
assert.equal(await lookupOffer(oldRequest), null)
assert.equal(await respondOffer({ ...oldRequest, decision: 'accepted' }), false)
assert.equal(await issueOffer(link), null)
const kept = await versions()
assert.deepEqual(
  kept.map((offer) => [offer.version, offer.basic, offer.state]),
  [
    [2, 2_000_000, 'pending'],
    [1, 1_234_567, 'approved']
  ]
)

// The candidate answers once, and a version written meanwhile is refused.
const [second] = kept
await decide(second.id)
const next = await issueOffer({ workspaceSlug: 'a', offerId: second.id })
const answer = { workspaceSlug: 'a', token: next.token }
assert.equal(await respondOffer({ ...answer, decision: 'accepted' }), true)
assert.equal(await respondOffer({ ...answer, decision: 'declined' }), false)
assert.equal(await lookupOffer(answer), null)
assert.equal(await issueOffer({ workspaceSlug: 'a', offerId: second.id }), null)
assert.deepEqual(await save({ version: 2, state: 'approved' }), stale)
const byHand = { workspaceSlug: 'a', offerId: second.id, answer: 'declined', note: '' }
assert.deepEqual(await answerOfferHandler(byHand), stale)
assert.equal(
  db
    .prepare(
      "SELECT count(*) AS n FROM recruitment_hiring_activities WHERE offer_status='accepted'"
    )
    .get().n,
  1
)

// Conditions belong to the newest version; only an administrator waives one.
const accepted = await newest()
function follow(target, expected, state) {
  return setConditionHandler({
    workspaceSlug: 'a',
    conditionId: target.id,
    expected,
    state
  })
}
assert.deepEqual(await follow(first.conditions[0], 'open', 'met'), stale)
context.permission = 'recruiter'
assert.deepEqual(await follow(accepted.conditions[0], 'open', 'met'), { ok: true })
assert.deepEqual(await follow(accepted.conditions[0], 'open', 'met'), stale)
await assert.rejects(
  follow(accepted.conditions[1], 'open', 'waived'),
  /Only an administrator/
)
context.permission = 'admin'
assert.deepEqual(await follow(accepted.conditions[1], 'open', 'waived'), {
  ok: true
})

// An answer given outside the link is recorded by the team, once.
await save({ version: 2, state: 'accepted' })
const third = await newest()
assert.deepEqual(await answerOfferHandler({ ...byHand, offerId: third.id }), stale)
await decide(third.id)
assert.deepEqual(await answerOfferHandler({ ...byHand, offerId: third.id }), {
  ok: true
})
const last = await newest()
assert.equal(last.state, 'declined')
db.close()
console.log(
  'Offer versions, approval, link rotation, tenant scope, suspension, expiry, answers and conditions passed'
)
