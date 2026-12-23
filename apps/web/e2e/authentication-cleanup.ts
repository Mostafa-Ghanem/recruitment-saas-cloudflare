/* oxlint-disable effect/noNodeBuiltinImport -- Playwright owns disposable credentials in the local test database. */
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { localD1Directory } from '../src/lib/local-d1-state'

export function removeBrowserTestPasskeys(): void {
  const directory = localD1Directory
  const filename = readdirSync(directory).find(
    (name) => name.endsWith('.sqlite') && name !== 'metadata.sqlite'
  )
  assert(filename, 'Local D1 database was not found')
  const db = new DatabaseSync(join(directory, filename))
  // These names belong to the browser fixture and lifecycle test. The
  // lifecycle test suffixes its names per run, so an interrupted run leaves
  // `E2E key <id>` or `Renamed key <id>`; matching only the bare names kept
  // that key and the next setup no longer started from "No passkeys yet".
  // Human enrollments and every other user's credentials remain untouched.
  db.prepare(
    "DELETE FROM passkey WHERE userId = 'usr_demo' AND (name LIKE 'E2E shared authentication%' OR name IN ('E2E key', 'Renamed key') OR name LIKE 'E2E key %' OR name LIKE 'Renamed key %')"
  ).run()
  db.close()
}
