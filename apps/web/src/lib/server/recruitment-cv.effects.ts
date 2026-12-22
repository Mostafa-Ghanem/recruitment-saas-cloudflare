/* oxlint-disable effect/noThrowStatement, effect/noNewError, effect/noTryCatch -- Worker server function boundaries */
import { Schema } from 'effect'
import { env } from 'cloudflare:workers'
import { authorizedWorkspace } from './recruitment.effects'
import { type CvInput } from './recruitment-cv'

const verified = Schema.is(Schema.Struct({ clean: Schema.Literal(true) }))
const maxBytes = 2_097_152
function localScanner(workspaceId: string) {
  return env.RECRUITMENT_CV_SCAN_URL === `defender://local/${encodeURIComponent(workspaceId)}`
}

async function digest(bytes: Uint8Array<ArrayBuffer>) {
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')
}

export async function stageCv(
  db: D1Database,
  workspaceId: string,
  applicationId: string,
  cv: string
) {
  const bucket = env.RECRUITMENT_CV_BUCKET
  const local = localScanner(workspaceId)
  const url = URL.parse(env.RECRUITMENT_CV_SCAN_URL ?? '')
  const token = env.RECRUITMENT_CV_SCAN_TOKEN?.trim()
  if (
    !bucket ||
    !url ||
    (!local && (url.protocol !== 'https:' || url.username || url.password)) ||
    !token ||
    cv.length > Math.ceil(maxBytes / 3) * 4
  ) {
    throw new Error('CV unavailable')
  }
  const raw = atob(cv)
  if (
    raw.length > maxBytes ||
    !raw.startsWith('%PDF-') ||
    !raw.trimEnd().endsWith('%%EOF')
  ) {
    throw new Error('Invalid PDF')
  }
  const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0))
  if (!local) {
    const response = await fetch(url.href, {
      method: 'POST',
      body: bytes,
      redirect: 'error',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/pdf' },
      signal: AbortSignal.timeout(15_000)
    })
    const verdict: unknown = response.ok ? await response.json() : null
    if (!verified(verdict)) {
      throw new Error('File not cleared')
    }
  }
  const prefix = local ? '/defender/' : ''
  const key = `${prefix}${encodeURIComponent(workspaceId)}/${crypto.randomUUID()}.pdf`
  const insert = db
    .prepare(
      'INSERT INTO recruitment_cvs(workspace_id,application_id,object_key,bytes,created_at,scan_state,scan_digest) VALUES(?,?,?,?,?,?,?)'
    )
    .bind(
      workspaceId, applicationId, key, bytes.length, new Date().toISOString(),
      local ? 'pending' : 'external', local ? await digest(bytes) : null
    )
  await bucket.put(key, bytes, {
    httpMetadata: { contentType: 'application/pdf', cacheControl: 'private, no-store' }
  })
  return { insert, key, discard: () => bucket.delete(key), size: bytes.length }
}

export async function handleCv(input: CvInput) {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const bucket = env.RECRUITMENT_CV_BUCKET
  const ready = Boolean(
    bucket &&
    (localScanner(workspaceId) || env.RECRUITMENT_CV_SCAN_URL?.startsWith('https://')) &&
    env.RECRUITMENT_CV_SCAN_TOKEN?.trim()
  )
  const id = input.applicationId
  const row = await db
    .prepare(`SELECT c.object_key,c.bytes,c.scan_state,c.scan_digest FROM recruitment_applications a
    LEFT JOIN recruitment_cvs c ON c.workspace_id=a.workspace_id AND c.application_id=a.id
    WHERE a.workspace_id=? AND a.id=?`)
    .bind(workspaceId, id)
    .first<{ object_key: string | null; bytes: number | null; scan_state: string | null; scan_digest: string | null }>()
  if (!row) {
    throw new Error('Application unavailable')
  }
  const result = { ready, scan: row.scan_state ?? 'none', bytes: row.bytes ?? 0, cv: '' }
  if (input.action === 'status') {
    return result
  }
  if (!bucket) {
    throw new Error('Storage unavailable')
  }
  if (input.action === 'upload') {
    if (row.object_key) {
      throw new Error('Document exists')
    }
    const staged = await stageCv(db, workspaceId, id, input.cv)
    try {
      await staged.insert.run()
    } catch {
      const saved = await db
        .prepare(
          'SELECT object_key FROM recruitment_cvs WHERE workspace_id=? AND application_id=?'
        )
        .bind(workspaceId, id)
        .first<{ object_key: string }>()
      if (saved?.object_key !== staged.key) {
        await staged.discard()
      }
      throw new Error('Unable to confirm upload')
    }
    return { ...result, scan: localScanner(workspaceId) ? 'pending' : 'external', bytes: staged.size }
  }
  const localKey = row.object_key?.startsWith(`/defender/${encodeURIComponent(workspaceId)}/`)
  if (
    !row.object_key ||
    !localKey && !row.object_key.startsWith(`${encodeURIComponent(workspaceId)}/`)
  ) {
    throw new Error('Document unavailable')
  }
  if (input.action === 'delete') {
    await bucket.delete(row.object_key)
    await db
      .prepare(
        'DELETE FROM recruitment_cvs WHERE workspace_id=? AND application_id=? AND object_key=?'
      )
      .bind(workspaceId, id, row.object_key)
      .run()
    return { ...result, scan: 'none', bytes: 0 }
  }
  if (localKey ? row.scan_state !== 'clean' : row.scan_state !== 'external') {
    throw new Error('Document unavailable')
  }
  const file = await bucket.get(row.object_key)
  if (!file) {
    throw new Error('Document unavailable')
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (localKey && (bytes.length !== row.bytes || await digest(bytes) !== row.scan_digest)) {
    throw new Error('Document unavailable')
  }
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  }
  return { ...result, cv: btoa(binary) }
}
