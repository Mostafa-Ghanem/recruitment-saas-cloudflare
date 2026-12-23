// Run with node scripts/public-careers-smoke.mjs. No live worker or database required.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { DatabaseSync } from 'node:sqlite'

const db = new DatabaseSync(':memory:')
db.exec(`
  CREATE TABLE workspaces(id TEXT, name TEXT, slug TEXT, suspensionStatus TEXT);
  INSERT INTO workspaces VALUES ('a','Alpha','alpha','active'), ('b','Beta','beta','suspended');
  CREATE TABLE recruitment_application_settings(workspace_id TEXT, accept_applications INTEGER, privacy_policy_url TEXT);
  CREATE TABLE recruitment_privacy_settings(workspace_id TEXT, terms_version TEXT, unsuccessful_months INTEGER);
  CREATE TABLE recruitment_jobs(id TEXT, title TEXT, department TEXT, location TEXT, employment_type TEXT, description TEXT, created_at TEXT, workspace_id TEXT, status TEXT);
  INSERT INTO recruitment_jobs(id,workspace_id,status,created_at) VALUES
    ('draft','a','draft','2026'), ('closed','a','closed','2026'), ('other','b','published','2026');
`)
const insert = db.prepare(
  "INSERT INTO recruitment_jobs(id,workspace_id,status,created_at) VALUES (?,'a','published','2025')"
)
for (let id = 100; id <= 220; id++) {
  insert.run(String(id))
}

// Route only the Worker binding through SQLite, exercising the real public read.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === './public-careers') {
      return { shortCircuit: true, url: 'data:text/javascript,export {}' }
    }
    if (specifier === './public-careers-cache') {
      // Pagination only: no Cache API here, so every read reaches the database.
      // The cache itself is covered by public-careers-cache.live.test.ts.
      return {
        shortCircuit: true,
        url: `data:text/javascript,${encodeURIComponent(
          'export const publicCareersPageSize = 60; export const careersCacheSlot = () => undefined; export const readCachedCareers = async () => undefined; export const writeCachedCareers = async () => {}'
        )}`
      }
    }
    if (specifier === '../privacy-versions') {
      return {
        shortCircuit: true,
        url: new URL('../apps/web/src/lib/privacy-versions.ts', import.meta.url).href
      }
    }
    if (specifier === 'cloudflare:workers') {
      return { shortCircuit: true, url: 'data:text/javascript,export const env = {}' }
    }
    if (specifier === './cv-scan-config') {
      return next(`${specifier}.ts`, context)
    }
    return next(specifier, context)
  }
})
const { env } = await import('cloudflare:workers')
env.DB = {
  prepare(sql) {
    const stmt = db.prepare(sql)
    return {
      bind: (...args) => ({
        first: () => stmt.get(...args) ?? null,
        all: () => ({ results: stmt.all(...args) })
      })
    }
  }
}
const { loadPublicCareersHandler } =
  await import('../apps/web/src/lib/server/public-careers.effects.ts')
hooks.deregister()
function read(page, workspaceSlug = 'alpha') {
  return loadPublicCareersHandler({ workspaceSlug, page })
}
const pages = [await read(1), await read(2), await read(3)]
assert.deepEqual(
  pages.map((data) => data.jobs.length),
  [60, 60, 1]
)
assert.deepEqual(
  pages.flatMap((data) => data.jobs.map((job) => job.id)),
  Array.from({ length: 121 }, (_, i) => String(220 - i))
)
assert.equal(pages[0].totalJobs, 121)
assert.equal(pages[1].pageCount, 3)
const readResult56 = await read(999)
assert.equal(readResult56.page, 3)
const readResult57 = await read(1, 'beta')
assert.equal(readResult57.totalJobs, 0)
db.exec("DELETE FROM recruitment_jobs WHERE id='100'")
const readResult59 = await read(3)
assert.equal(readResult59.pageCount, 2)
db.exec('DELETE FROM recruitment_jobs')
const readResult61 = await read(2)
assert.equal(readResult61.page, 1)
db.close()
console.log('Public careers pagination passed')
