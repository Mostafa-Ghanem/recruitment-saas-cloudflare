/* oxlint-disable effect/noNodeBuiltinImport -- The E2E preview's loopback test bridge starts before the application Effect runtime. */
import { createServer, type ServerResponse } from 'node:http'
import { type D1Database } from '@cloudflare/workers-types'
import { Schema } from 'effect'

// Browser tests seed and inspect the local D1 database through the preview's
// own D1 binding instead of opening the SQLite file themselves. The binding
// is the database's only connection, so test writes queue behind request
// writes instead of taking the file lock from outside: a second connection
// made workerd fail requests with SQLITE_BUSY whenever Playwright workers
// seeded while another worker's pages were loading.
//
// Only the compiled E2E preview starts it (vite --mode e2e), only when the
// Playwright config passes a port and a per-run token, and only on loopback.

export const BridgeValue = Schema.NullOr(Schema.Union([Schema.String, Schema.Number]))
export type BridgeValue = typeof BridgeValue.Type

export const BridgeRow = Schema.Record(Schema.String, BridgeValue)

const BridgeStatement = Schema.Struct({
  sql: Schema.String,
  params: Schema.Array(BridgeValue)
})
export type BridgeStatement = typeof BridgeStatement.Type

const BridgeRequest = Schema.Struct({
  statements: Schema.Array(BridgeStatement),
  read: Schema.optionalKey(Schema.Literals(['first', 'all']))
})
export type BridgeRequest = typeof BridgeRequest.Type

export const BridgeResponse = Schema.Struct({
  rows: Schema.optionalKey(
    Schema.NullOr(Schema.Union([BridgeRow, Schema.Array(BridgeRow)]))
  ),
  error: Schema.optionalKey(Schema.String)
})
export type BridgeResponse = typeof BridgeResponse.Type

const decodeRequest = Schema.decodeUnknownSync(Schema.fromJsonString(BridgeRequest))

async function execute(db: D1Database, request: BridgeRequest) {
  const prepared = request.statements.map(({ sql, params }) =>
    db.prepare(sql).bind(...params)
  )
  const [single] = prepared
  if (request.read && prepared.length === 1 && single) {
    const { results } = await single.all<Record<string, BridgeValue>>()
    return request.read === 'first' ? (results[0] ?? null) : results
  }
  // D1 runs a batch as one transaction: a seed lands whole or not at all.
  await db.batch(prepared)
  return null
}

function reply(outgoing: ServerResponse, status: number, body: BridgeResponse) {
  outgoing.writeHead(status, { 'content-type': 'application/json' })
  outgoing.end(JSON.stringify(body))
}

export function startE2eD1Bridge(db: D1Database, port: number, token: string) {
  const server = createServer((incoming, outgoing) => {
    const chunks: Array<Buffer> = []
    incoming.on('data', (chunk: Buffer) => chunks.push(chunk))
    incoming.on('end', () => {
      if (incoming.method !== 'POST' || incoming.headers['x-e2e-d1-token'] !== token) {
        reply(outgoing, 403, { error: 'forbidden' })
        return
      }
      // oxlint-disable-next-line effect/noTryCatch -- A malformed test request is answered, not allowed to stop the preview.
      try {
        const request = decodeRequest(Buffer.concat(chunks).toString('utf8'))
        execute(db, request)
          .then((rows) => reply(outgoing, 200, { rows }))
          // oxlint-disable-next-line anti-slop/no-unknown-parameters, starter/no-unknown-error-message -- The test that sent the statement reads D1's own failure text.
          .catch((error: unknown) => reply(outgoing, 500, { error: String(error) }))
      } catch {
        reply(outgoing, 400, {
          error: 'expected { statements: [{ sql, params }], read? }'
        })
      }
    })
  })
  server.listen(port, '127.0.0.1')
  server.unref()
}
