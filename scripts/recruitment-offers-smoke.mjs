// Run: node scripts/recruitment-hiring-smoke.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { DatabaseSync } from 'node:sqlite'

const db = new DatabaseSync(':memory:')
db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE workspaces(id TEXT PRIMARY KEY, name TEXT DEFAULT 'Demo', slug TEXT, suspensionStatus TEXT DEFAULT 'active');
  INSERT INTO workspaces(id) VALUES ('a'), ('b');
`)
for (const folder of [
  '20261102173000_recruitment_mvp',
  '20261102202000_recruitment_application_uniqueness',
  '20261102213000_recruitment_public_intake',
  '20261212180000_recruitment_hiring_activities',
  '20261212182500_recruitment_offer_links'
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
  'export const authorizedWorkspace = workspaceId => ({...context,workspaceId})'
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'cloudflare:workers') {
      return { shortCircuit: true, url: auth }
    }
    if (specifier === './offer-links') {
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
        first: () => statement.get(...values) ?? null,
        run: () => ({ meta: statement.run(...values) }),
        all: () => ({ results: statement.all(...values) })
      })
    }
  }
}

context.DB = context.db
const { issueOffer, lookupOffer, respondOffer } =
  await import('../apps/web/src/lib/server/offer-links.effects.ts')
hooks.deregister()
db.exec(`UPDATE workspaces SET slug=id;
INSERT INTO recruitment_hiring_activities(id,workspace_id,application_id,actor_user_id,kind,details,offer_status,created_at)
VALUES ('draft','a','app','admin','offer','Terms','draft','now');`)
const scope = { workspaceSlug: 'a', applicationId: 'app', activityId: 'draft' }
assert.equal(await issueOffer(scope), null)
db.exec("UPDATE recruitment_applications SET stage='offer'")
assert.equal(await issueOffer({ ...scope, workspaceSlug: 'b' }), null)
const first = await issueOffer(scope)
const issued = await issueOffer(scope)
const request = { token: issued.token, workspaceSlug: 'a' }
assert.equal(await lookupOffer({ ...request, token: first.token }), null)
assert.equal(await lookupOffer({ ...request, workspaceSlug: 'b' }), null)
const lookupOfferResult82 = await lookupOffer(request)
assert.equal(lookupOfferResult82.details, 'Terms')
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
const issueOfferResult96 = await issueOffer(scope)
const revoked = { workspaceSlug: 'a', token: issueOfferResult96.token }
db.exec(
  "UPDATE recruitment_applications SET stage='interview'; UPDATE recruitment_applications SET stage='offer'"
)
assert.equal(await lookupOffer(revoked), null)
const issueOfferResult101 = await issueOffer(scope)
const active = { workspaceSlug: 'a', token: issueOfferResult101.token }
assert.equal(await respondOffer({ ...active, decision: 'accepted' }), true)
assert.equal(await respondOffer({ ...active, decision: 'declined' }), false)
assert.equal(await lookupOffer(active), null)
assert.equal(await issueOffer(scope), null)
assert.equal(
  db
    .prepare(
      "SELECT count(*) AS n FROM recruitment_hiring_activities WHERE offer_status='accepted'"
    )
    .get().n,
  1
)
db.exec(`INSERT INTO recruitment_hiring_activities(id,workspace_id,application_id,actor_user_id,kind,details,offer_status,created_at)
VALUES ('second','a','app','admin','offer','New terms','sent','now');`)
const next = await issueOffer({ ...scope, activityId: 'second' })
assert.equal(
  await respondOffer({ ...request, token: next.token, decision: 'declined' }),
  true
)
assert.equal(
  await respondOffer({ ...request, token: next.token, decision: 'accepted' }),
  false
)
db.close()
console.log(
  'Offer rotation, tenant scope, suspension, expiry, decision and replay passed'
)
