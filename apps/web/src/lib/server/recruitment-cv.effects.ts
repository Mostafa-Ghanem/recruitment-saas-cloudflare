/* oxlint-disable effect/noThrowStatement, effect/noNewError, effect/noTryCatch -- Worker server function boundaries */
import { Schema } from 'effect'
import { env } from 'cloudflare:workers'
import { auditStatement } from './audit-statement'
import { authorizedWorkspace } from './recruitment.effects'
import { type CvInput } from './recruitment-cv'

const verified = Schema.is(Schema.Struct({ clean: Schema.Literal(true) }))
const maxBytes = 2_097_152
export async function stageCv(
  db: D1Database,
  workspaceId: string,
  applicationId: string,
  cv: string
) {
  const bucket = env.RECRUITMENT_CV_BUCKET
  const url = URL.parse(env.RECRUITMENT_CV_SCAN_URL ?? '')
  const token = env.RECRUITMENT_CV_SCAN_TOKEN?.trim()
  if (
    !bucket ||
    url?.protocol !== 'https:' ||
    url.username ||
    url.password ||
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
  const key = `${encodeURIComponent(workspaceId)}/${crypto.randomUUID()}.pdf`
  const insert = db
    .prepare(
      'INSERT INTO recruitment_cvs(workspace_id,application_id,object_key,bytes,created_at) VALUES(?,?,?,?,?)'
    )
    .bind(workspaceId, applicationId, key, bytes.length, new Date().toISOString())
  await bucket.put(key, bytes, {
    httpMetadata: { contentType: 'application/pdf', cacheControl: 'private, no-store' }
  })
  return { insert, key, discard: () => bucket.delete(key), size: bytes.length }
}

export async function handleCv(input: CvInput) {
  const { db, workspaceId, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  const bucket = env.RECRUITMENT_CV_BUCKET
  const ready = Boolean(
    bucket &&
    env.RECRUITMENT_CV_SCAN_URL?.startsWith('https://') &&
    env.RECRUITMENT_CV_SCAN_TOKEN?.trim()
  )
  const id = input.applicationId
  const row = await db
    .prepare(`SELECT c.object_key,c.bytes FROM recruitment_applications a
    LEFT JOIN recruitment_cvs c ON c.workspace_id=a.workspace_id AND c.application_id=a.id
    WHERE a.workspace_id=? AND a.id=?`)
    .bind(workspaceId, id)
    .first<{ object_key: string | null; bytes: number | null }>()
  if (!row) {
    throw new Error('Application unavailable')
  }
  const result = { ready, bytes: row.bytes ?? 0, cv: '' }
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
    return { ...result, bytes: staged.size }
  }
  if (
    !row.object_key ||
    !row.object_key.startsWith(`${encodeURIComponent(workspaceId)}/`)
  ) {
    throw new Error('Document unavailable')
  }
  if (input.action === 'delete') {
    await bucket.delete(row.object_key)
    await db.batch([
      db
        .prepare(
          'DELETE FROM recruitment_cvs WHERE workspace_id=? AND application_id=? AND object_key=?'
        )
        .bind(workspaceId, id, row.object_key),
      auditStatement(
        db,
        {
          workspaceId,
          actorUserId,
          type: 'recruitment.cv_deleted',
          targetType: 'recruitment_application',
          targetId: id
        },
        { sql: 'changes()=1', params: [] }
      )
    ])
    return { ...result, bytes: 0 }
  }
  const file = await bucket.get(row.object_key)
  if (!file) {
    throw new Error('Document unavailable')
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  }
  return { ...result, cv: btoa(binary) }
}
