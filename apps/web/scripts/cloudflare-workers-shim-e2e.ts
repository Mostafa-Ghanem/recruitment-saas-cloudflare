import type * as LocalWorkerRuntime from './local-worker-runtime.mjs'
/* oxlint-disable effect/noNodeBuiltinImport -- Node preview startup precedes the application Effect runtime. */
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { env as baseEnv } from '../src/lib/cloudflare-workers-shim.ts'
import { startE2eD1Bridge } from './e2e-d1-bridge.ts'

const moduleUrl = pathToFileURL(
  resolve(process.cwd(), 'scripts/local-worker-runtime.mjs')
).href
const runtime: typeof LocalWorkerRuntime = await import(/* @vite-ignore */ moduleUrl)
const bindings = await runtime.localWorkerBindings()
if (bindings === undefined) {
  // oxlint-disable-next-line effect/noThrowStatement, effect/noNewError -- fail before serving requests against absent test state
  throw new Error(
    'Built E2E preview requires migrated local D1. Run pnpm run db:migrate:local first.'
  )
}
// Playwright seeds through this binding, never through the SQLite file.
const bridgePort = Number(process.env.E2E_D1_BRIDGE_PORT)
const bridgeToken = process.env.E2E_D1_BRIDGE_TOKEN
if (bridgePort > 0 && bridgeToken) {
  startE2eD1Bridge(bindings.DB, bridgePort, bridgeToken)
}
export const env = { ...baseEnv, ...bindings }
